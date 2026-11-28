//! conn.rs — one socket's life: the handshake (its Origin read), a writer task that drains the outbox with a
//! send timeout, and a reader that pings, screens the Origin, answers each frame and cleans up on close.
//! What a reader gets wrong: tungstenite answers a peer's ping and close only when something is written, so the
//! writer flushes the sink when it ends; a peer that answers no ping for a whole interval is closed.
//! A peer of another machine not yet trusted reads through `Capped` and is closed when it stays unpaired too long.

use super::ctx::{Client, Ctx};
use super::dispatch;
use super::handlers::HandlerTable;
use super::outbox::Frame;
use crate::log::say;
use crate::pairing::gate::MAX_UNTRUSTED_BYTES;
use futures_util::{SinkExt, StreamExt};
use std::io;
use std::pin::Pin;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll};
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};
use tokio::net::TcpStream;
use tokio::sync::watch;
use tokio::time::{Instant, interval_at, timeout};
use tokio_tungstenite::accept_hdr_async_with_config;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::tungstenite::protocol::frame::CloseFrame;
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;

/// The handshake must finish within this.
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(3);
/// A message larger than this closes the socket: a frame is buffered whole before it is read, a project is megabytes.
const MAX_MESSAGE_BYTES: usize = 64 * 1024 * 1024;
/// What a peer not yet trusted may send between two whole messages, the handshake's headers included.
const PRE_PAIR_BYTES: usize = 2 * MAX_UNTRUSTED_BYTES;

/// The timers of a socket: a peer silent for a whole ping interval is closed, and one send may wait this long.
#[derive(Clone, Copy)]
pub struct Timers {
    pub ping_interval: Duration,
    pub send_timeout: Duration,
    /// A peer of another machine still not trusted after this is closed: a pairing request lives two minutes.
    pub unpaired_timeout: Duration,
    /// Tests only: the peer address the server sees in place of the socket's own.
    #[doc(hidden)]
    pub peer_as: Option<&'static str>,
}

impl Default for Timers {
    fn default() -> Self {
        Timers {
            ping_interval: Duration::from_secs(10),
            send_timeout: Duration::from_secs(5),
            unpaired_timeout: Duration::from_secs(150),
            peer_as: None,
        }
    }
}

/// The bytes a peer not yet trusted has left before its read fails, refilled at each whole message.
struct Budget {
    left: AtomicUsize,
    lifted: AtomicBool,
}

/// The socket as tungstenite reads it: a frame is buffered whole before it is read, so the cap is on the bytes.
struct Capped {
    inner: TcpStream,
    budget: Arc<Budget>,
}

impl AsyncRead for Capped {
    fn poll_read(
        self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<io::Result<()>> {
        let this = self.get_mut();
        if this.budget.lifted.load(Ordering::SeqCst) {
            return Pin::new(&mut this.inner).poll_read(cx, buf);
        }
        let left = this.budget.left.load(Ordering::SeqCst);
        if left == 0 {
            return Poll::Ready(Err(io::Error::other(
                "a frame too large for a peer not paired",
            )));
        }
        let mut part = buf.take(left);
        let polled = Pin::new(&mut this.inner).poll_read(cx, &mut part);
        let n = part.filled().len();
        // SAFETY: the inner read initialized and filled these `n` bytes of `buf`'s unfilled part.
        unsafe { buf.assume_init(n) };
        buf.advance(n);
        this.budget.left.fetch_sub(n, Ordering::SeqCst);
        polled
    }
}

impl AsyncWrite for Capped {
    fn poll_write(self: Pin<&mut Self>, cx: &mut Context<'_>, b: &[u8]) -> Poll<io::Result<usize>> {
        Pin::new(&mut self.get_mut().inner).poll_write(cx, b)
    }
    fn poll_flush(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.get_mut().inner).poll_flush(cx)
    }
    fn poll_shutdown(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.get_mut().inner).poll_shutdown(cx)
    }
}

/// Accepts `stream` as a WebSocket and serves it until it closes.
// The handshake callback's error type is the library's own, and large.
#[allow(clippy::result_large_err)]
pub async fn serve_socket(
    stream: TcpStream,
    ctx: Arc<Ctx>,
    table: Arc<HandlerTable>,
    timers: Timers,
    mut stop: watch::Receiver<bool>,
) {
    let ip = match timers.peer_as {
        Some(ip) => ip.to_string(),
        None => stream
            .peer_addr()
            .map(|a| a.ip().to_string())
            .unwrap_or_default(),
    };
    // Another machine's socket, or a loopback one while loopback pairs: capped and timed until trusted.
    let remote = !ctx.gate.trusts_address(&ip);
    let Some(client) = ctx.register(ip) else {
        return;
    };
    let budget = Arc::new(Budget {
        left: AtomicUsize::new(PRE_PAIR_BYTES),
        lifted: AtomicBool::new(!remote),
    });
    let stream = Capped {
        inner: stream,
        budget: budget.clone(),
    };
    let origin = Arc::new(Mutex::new(None::<String>));
    let seen = origin.clone();
    let config = WebSocketConfig::default()
        .max_message_size(Some(MAX_MESSAGE_BYTES))
        .max_frame_size(Some(MAX_MESSAGE_BYTES));
    let shake = accept_hdr_async_with_config(
        stream,
        move |req: &tokio_tungstenite::tungstenite::handshake::server::Request, resp| {
            let value = req.headers().get("origin").and_then(|v| v.to_str().ok());
            *seen.lock().unwrap_or_else(|e| e.into_inner()) = value.map(str::to_owned);
            Ok(resp)
        },
        Some(config),
    );
    let Ok(Ok(ws)) = timeout(HANDSHAKE_TIMEOUT, shake).await else {
        ctx.forget(&client);
        return;
    };
    let (mut sink, mut source) = ws.split();

    let writer = tokio::spawn({
        let client = client.clone();
        async move {
            while let Some(frame) = client.outbox.next().await {
                let (message, last) = match frame {
                    Frame::Text(t) => (Message::text(&*t), false),
                    Frame::Binary(b) => (Message::Binary(b.to_vec().into()), false),
                    Frame::Ping => (Message::Ping(Default::default()), false),
                    Frame::Close(code, reason) => (
                        Message::Close(Some(CloseFrame {
                            code: CloseCode::from(code),
                            reason: reason.into(),
                        })),
                        true,
                    ),
                };
                match timeout(timers.send_timeout, sink.send(message)).await {
                    Ok(Ok(())) if !last => {}
                    _ => break,
                }
            }
            // Flushes what the library queued itself: the answer to a peer's ping or close.
            let _ = timeout(timers.send_timeout, sink.close()).await;
            client.outbox.shutdown();
        }
    });

    if ctx.gate.refuse_origin(
        client.id,
        origin.lock().unwrap_or_else(|e| e.into_inner()).as_deref(),
    ) {
        client.close(1008, "origin not allowed");
    }

    let mut announced = false;
    let mut closed_with = (1006u16, String::new());
    let mut tick = interval_at(Instant::now() + timers.ping_interval, timers.ping_interval);
    let mut awaiting_pong = false;
    let unpaired = tokio::time::sleep(timers.unpaired_timeout);
    tokio::pin!(unpaired);
    let mut timed_out = false;
    loop {
        tokio::select! {
            () = client.outbox.gone() => break,
            () = &mut unpaired, if remote && !timed_out && !ctx.gate.is_trusted(client.id) => {
                timed_out = true;
                client.close(1008, "not paired in time");
            }
            Ok(()) = stop.changed() => client.close(1001, "going away"),
            _ = tick.tick() => {
                // A peer that answered nothing since the last ping is gone.
                if awaiting_pong {
                    break;
                }
                awaiting_pong = true;
                client.outbox.ping();
            }
            next = source.next() => {
                let Some(Ok(message)) = next else { break };
                awaiting_pong = false;
                match message {
                    Message::Text(t) if !ctx.gate.is_refused(client.id) => {
                        dispatch::handle(&ctx, &table, &client, t.as_str(), &mut announced);
                    }
                    Message::Binary(b) if !ctx.gate.is_refused(client.id) => match std::str::from_utf8(&b) {
                        Ok(t) => dispatch::handle(&ctx, &table, &client, t, &mut announced),
                        Err(e) => {
                            client.send(&serde_json::json!({
                                "type": "error",
                                "message": format!("bad json: [json.exception.parse_error.101] {e}"),
                            }));
                        }
                    },
                    Message::Close(frame) => {
                        if let Some(f) = frame {
                            closed_with = (u16::from(f.code), f.reason.to_string());
                        } else {
                            closed_with = (1005, String::new());
                        }
                        break;
                    }
                    _ => {}
                }
                // A whole message answered: the cap is refilled, or lifted for good once the peer is trusted.
                if ctx.gate.is_trusted(client.id) {
                    budget.lifted.store(true, Ordering::SeqCst);
                } else {
                    budget.left.store(PRE_PAIR_BYTES, Ordering::SeqCst);
                }
            }
        }
    }
    finish(&ctx, &client, announced, &closed_with);
    // Gives the writer its moment to flush the answer to the peer's close.
    let _ = timeout(Duration::from_secs(1), writer).await;
}

/// The socket is over: what it was bound to goes, and the engine is told what it no longer serves.
fn finish(ctx: &Ctx, client: &Client, announced: bool, closed_with: &(u16, String)) {
    // The engine's side of a leaving listener or driver is posted by the milestone that owns it.
    ctx.forget(client);
    super::transport::release_held(ctx, client);
    if announced {
        let (code, reason) = closed_with;
        let reason = if reason.is_empty() {
            String::new()
        } else {
            format!(", {reason}")
        };
        say!("[client] disconnected (code {code}{reason})");
    }
}

// fixed.rs — the four entries every ring carries: what each does for the thing clicked, and where K7 cannot do it.
// A reader would get wrong that copy and paste are commands: they act on the caret and the selection, so the page drives them.

use super::Slot;
use super::def::Fixed;
use crate::ui::menu::{Item, MenuCtx};
use serde::Serialize;

/// A shell action the page performs where a command line cannot say it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Copy,
    Paste,
}

/// The verb of the entity's own delete row, per context; none where the thing has no delete.
fn delete_verb(ctx: &MenuCtx) -> Option<&'static str> {
    Some(match ctx {
        MenuCtx::Track { .. } => "track delete",
        MenuCtx::Module { .. } => "node delete",
        MenuCtx::Clip { .. } => "event remove",
        MenuCtx::Assembly { .. } => "assembly delete",
        MenuCtx::Marker { .. } => "project marker delete",
        MenuCtx::CurvePoint { .. } => "curve point remove",
        MenuCtx::PictureShot { .. } => "picture delete",
        MenuCtx::PictureLane { .. } => "picture lane delete",
        MenuCtx::Note { .. } => "sequence note remove",
        MenuCtx::Tap { .. } => "node tap remove",
        MenuCtx::WarpPoint { .. } => "clip warp remove",
        _ => return None,
    })
}

/// Whether K7 can copy what was clicked: a placement or a note, which `selection copy` reads off the caret.
fn can_copy(ctx: &MenuCtx) -> bool {
    matches!(ctx, MenuCtx::Clip { .. } | MenuCtx::Note { .. })
}

/// Whether K7 can paste at what was clicked: a lane position, a placement's start, or a note's start.
fn can_paste(ctx: &MenuCtx) -> bool {
    matches!(
        ctx,
        MenuCtx::TrackLane { .. } | MenuCtx::Clip { .. } | MenuCtx::Note { .. }
    )
}

/// What the prompt writes: the word naming the thing clicked, then a space, so the bar is on its first argument.
fn prompt_line(ctx: &MenuCtx) -> String {
    let head = match ctx.clicked_head() {
        "" => match ctx {
            MenuCtx::Param { .. } => "node param",
            MenuCtx::Tap { .. } => "node tap",
            MenuCtx::CurveCard { .. } => "curve",
            _ => "",
        },
        h => h,
    };
    if head.is_empty() {
        String::new()
    } else {
        format!("{head} ")
    }
}

pub(super) fn entry(id: Fixed, ctx: &MenuCtx, items: &[Item]) -> Slot {
    let at = |enabled, item, line, action| Slot::Fixed {
        id,
        enabled,
        item,
        line,
        action,
    };
    match id {
        Fixed::Prompt => at(true, None, Some(prompt_line(ctx)), None),
        Fixed::Delete => {
            let item = delete_verb(ctx)
                .and_then(|v| items.iter().find(|i| i.verb == v))
                .cloned();
            at(item.is_some(), item, None, None)
        }
        Fixed::Copy => at(can_copy(ctx), None, None, Some(Action::Copy)),
        Fixed::Paste => at(can_paste(ctx), None, None, Some(Action::Paste)),
    }
}

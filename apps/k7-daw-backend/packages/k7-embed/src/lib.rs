//! k7-embed — the front as a C library for the phones: `k7_front_start(config JSON)`, `k7_front_stop()` and
//! `k7_roam_install(list, put)` over `k7_front::embedded`, plus the JNI names Android looks up (`apps/k7-daw-backend/docs/embed.md`).
//! On iOS it also carries the supervisor's three C calls (`supervisor.rs`).
//! A Rust host (the tray) links `k7-front` itself and never builds this crate's C outputs.
//! What a reader gets wrong: every door runs inside `door`, so a panic is a code to the app, never an abort.

#[cfg(target_os = "android")]
mod jni;
#[cfg(target_os = "android")]
mod logcat;
#[cfg(target_os = "ios")]
mod supervisor;

use std::ffi::{CStr, c_char};
use std::panic::{AssertUnwindSafe, catch_unwind};

/// `f`'s answer, or `failed` when it panics: unwinding out of a C door would abort the app.
pub(crate) fn door<T>(name: &str, failed: T, f: impl FnOnce() -> T) -> T {
    catch_unwind(AssertUnwindSafe(f)).unwrap_or_else(|_| {
        eprintln!("[embed] {name} panicked; the app is told it failed");
        failed
    })
}

/// Starts the front from a JSON `Config`, a NUL-terminated UTF-8 string; returns its port, or a negative code.
// The safety contract is the one line above; a multi-line `# Safety` section breaks the repo's comment rule.
#[allow(clippy::missing_safety_doc)]
#[unsafe(no_mangle)]
pub unsafe extern "C" fn k7_front_start(config: *const c_char) -> i32 {
    door("k7_front_start", -3, || unsafe { front_start(config) })
}

/// `k7_front_start`'s body, which `door` runs.
unsafe fn front_start(config: *const c_char) -> i32 {
    // On Android stdout and stderr go nowhere: the front's lines go to logcat, its last words written there directly.
    #[cfg(target_os = "android")]
    {
        logcat::capture();
        k7_front::exit::watch(Some(logcat::line));
    }
    if config.is_null() {
        return -1;
    }
    let Ok(text) = (unsafe { CStr::from_ptr(config) }).to_str() else {
        return -1;
    };
    let Ok(config) = serde_json::from_str::<k7_front::Config>(text) else {
        return -2;
    };
    match k7_front::embedded::start(config) {
        Ok(port) => i32::from(port),
        Err(code) => code,
    }
}

/// Stops the running front and waits for it; returns 0, or -1 when none runs.
#[unsafe(no_mangle)]
pub extern "C" fn k7_front_stop() -> i32 {
    door("k7_front_stop", -1, || {
        if k7_front::embedded::stop() { 0 } else { -1 }
    })
}

/// Installs the host's list store as two callbacks, before `k7_front_start` (`apps/k7-daw-backend/docs/roam.md`).
#[unsafe(no_mangle)]
pub extern "C" fn k7_roam_install(list: k7_roam::ffi::List, put: k7_roam::ffi::Put) {
    door("k7_roam_install", (), || {
        k7_roam::ffi::install_callbacks(list, put)
    });
}

/// Installs the host's advertiser before `k7_front_start`; the host then pushes what it browses with `k7_lan_peers` (`apps/k7-daw-backend/docs/lan.md`).
#[unsafe(no_mangle)]
pub extern "C" fn k7_lan_install(advertise: k7_lan::AdvertiseFn) {
    door("k7_lan_install", (), || {
        k7_lan::HostBridge::install(advertise);
    });
}

/// The host's browse result, a NUL-terminated JSON array of peers; returns 1 when it was taken, 0 when it was not.
// The safety contract is the one line above; a multi-line `# Safety` section breaks the repo's comment rule.
#[allow(clippy::missing_safety_doc)]
#[unsafe(no_mangle)]
pub unsafe extern "C" fn k7_lan_peers(json: *const c_char) -> i32 {
    if json.is_null() {
        return 0;
    }
    let Ok(text) = (unsafe { CStr::from_ptr(json) }).to_str() else {
        return 0;
    };
    door("k7_lan_peers", 0, || {
        i32::from(k7_lan::HostBridge::installed().is_some_and(|b| b.push(text)))
    })
}

/// The host's word on its LAN switch, for a phone whose supervisor the front cannot read.
#[unsafe(no_mangle)]
pub extern "C" fn k7_lan_set_open(open: i32) {
    door("k7_lan_set_open", (), || k7_lan::set_host_open(open != 0));
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_panic_in_a_door_is_its_failure_code() {
        assert_eq!(super::door("test", -3, || -> i32 { panic!("boom") }), -3);
        assert_eq!(super::door("test", -3, || 7), 7);
    }
}

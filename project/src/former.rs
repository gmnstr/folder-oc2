//! The names this daemon answered to before the folder rename, and how each is
//! still read.
//!
//! Three things outlive a process and may carry a former name: an environment
//! variable in somebody's launch script, the default state directory, and the
//! header line of a stored log. The rule for all three is the same: the current
//! name wins, the former one is still read, and only the current one is written.
//! Nothing else in the daemon spells a former name for these.

use std::collections::BTreeSet;
use std::ffi::OsString;
use std::path::Path;
use std::sync::Mutex;

/// The state directory a daemon opens when it is given none, and its former name.
pub const STATE_DIR: &str = ".folder-oc2";
pub const FORMER_STATE_DIR: &str = ".acp-oc2";

/// The `format` a held-row log names, before the rename.
pub const HELD_FORMAT: &str = "acp-oc2-held";
/// The first line of a lineage record log, before the rename.
pub const LINEAGE_HEADER: &str = r#"{"format":"acp-oc2-lineage","version":2}"#;

/// An environment variable by its current name, else by its former one.
///
/// A former name that is honoured is reported once per process, so a launch script
/// that still sets it keeps working and says that it needs an edit. Both names are
/// whole literals at the call site: `checks/crash-matrix.ts` proves a switch is
/// absent from a build by looking for its name in the binary.
pub fn var_os(name: &'static str, former: &'static str) -> Option<OsString> {
    static REPORTED: Mutex<BTreeSet<&'static str>> = Mutex::new(BTreeSet::new());
    if let Some(value) = std::env::var_os(name) {
        return Some(value);
    }
    let value = std::env::var_os(former)?;
    let mut reported = REPORTED.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if reported.insert(former) {
        eprintln!("[folder-oc2d] {former} is the former name of {name}; it is honoured, set {name} instead");
    }
    Some(value)
}

/// `var_os` as text; a value that is not UTF-8 reads as unset, as `std::env::var` has it.
pub fn var(name: &'static str, former: &'static str) -> Option<String> {
    var_os(name, former)?.into_string().ok()
}

/// Move a state directory from its former name to its current one.
///
/// `Ok(true)` when it was moved, `Ok(false)` when there was nothing to move: no
/// former directory, or a current one already there, which is then the authority
/// and is never merged into. The former directory's own lock is held across the
/// rename, so a daemon that is still running in it is refused by name
/// (`state_dir_locked`) instead of losing its files from under it. The rename is
/// one step within one parent, so an interruption leaves one name or the other.
pub fn adopt_state_dir(former: &Path, current: &Path) -> Result<bool, String> {
    let taken = |path: &Path| path.symlink_metadata().is_ok();
    if taken(current) || !former.is_dir() {
        return Ok(false);
    }
    let _lock = match crate::lock_in(former) {
        Ok(lock) => lock,
        // Another process moved it between the look and the lock.
        Err(_) if taken(current) => return Ok(false),
        Err(detail) => return Err(detail),
    };
    if taken(current) {
        return Ok(false);
    }
    std::fs::rename(former, current).map_err(|error| {
        format!("the state directory {} cannot be moved to {}: {error}", former.display(), current.display())
    })?;
    eprintln!("[folder-oc2d] moved the state directory {} to {}", former.display(), current.display());
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("folder-oc2-former-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch directory");
        dir
    }

    #[test]
    fn a_former_state_directory_is_moved_whole() {
        let root = scratch("moved");
        let (former, current) = (root.join(FORMER_STATE_DIR), root.join(STATE_DIR));
        fs::create_dir(&former).expect("former");
        fs::write(former.join("ses_a.held"), "rows").expect("state");
        assert_eq!(adopt_state_dir(&former, &current), Ok(true));
        assert!(!former.exists(), "the former name is gone");
        assert_eq!(fs::read_to_string(current.join("ses_a.held")).expect("state"), "rows");
        assert_eq!(adopt_state_dir(&former, &current), Ok(false), "a second call has nothing to do");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_current_directory_is_never_replaced() {
        let root = scratch("both");
        let (former, current) = (root.join(FORMER_STATE_DIR), root.join(STATE_DIR));
        fs::create_dir(&former).expect("former");
        fs::write(former.join("ses_a.held"), "old").expect("state");
        // Empty on purpose: rename(2) would replace an empty directory without a word.
        fs::create_dir(&current).expect("current");
        assert_eq!(adopt_state_dir(&former, &current), Ok(false));
        assert!(former.join("ses_a.held").exists() && !current.join("ses_a.held").exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_directory_a_daemon_holds_is_not_moved() {
        let root = scratch("held");
        let (former, current) = (root.join(FORMER_STATE_DIR), root.join(STATE_DIR));
        fs::create_dir(&former).expect("former");
        let lock = crate::lock_in(&former).expect("the running daemon's lock");
        let refusal = adopt_state_dir(&former, &current).expect_err("refused while it is held");
        assert!(refusal.starts_with("state_dir_locked: "), "{refusal}");
        assert!(former.exists() && !current.exists());
        drop(lock);
        assert_eq!(adopt_state_dir(&former, &current), Ok(true), "and moved once it is free");
        let _ = fs::remove_dir_all(&root);
    }
}

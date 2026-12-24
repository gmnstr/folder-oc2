// Fail the build when the kernel revision cannot be verified. `folder` is a
// path dependency, not a vendored copy: a checkout at any commit builds silently,
// and every check keeps passing while testing a kernel nobody pinned. So a
// missing revision file, a missing sibling checkout, a sibling that is not a git
// checkout, a HEAD that is not the pinned commit, and a checkout with tracked
// modifications all fail the build with the command that fixes it.
//
// `FOLDER_OC2_ALLOW_DIRTY=1` downgrades the dirty-tree check alone to a warning: a
// developer mid-change in the sibling can still build, but the pin itself is
// never forgiven.

use std::path::{Path, PathBuf};
use std::process::Command;

const SIBLING: &str = "../../folder";

fn main() {
    let expected = match std::fs::read_to_string("folder.rev") {
        Ok(text) => text.trim().to_string(),
        Err(error) => panic!(
            "cannot read folder.rev: {error}\n  \
             the kernel revision is unknown, so the build cannot be verified"
        ),
    };
    if expected.is_empty() {
        panic!("folder.rev is empty: it must name the folder commit the kernel is built from");
    }
    println!("cargo:rerun-if-changed=folder.rev");

    let sibling = Path::new(SIBLING);
    if !sibling.is_dir() {
        panic!(
            "no folder checkout at {SIBLING}\n  \
             the kernel is a path dependency and the pinned revision cannot be verified:\n  \
             git clone <folder> {SIBLING} && git -C {SIBLING} checkout {expected}"
        );
    }

    // Where this checkout keeps its git data. In a linked worktree `.git` is a
    // file naming the real gitdir, so reading `.git/HEAD` directly would find
    // nothing and the pin would silently stop being re-verified.
    let git_dir = match git_dir(sibling) {
        Some(path) => path,
        None => panic!(
            "{SIBLING}/.git is neither a directory nor a gitdir pointer:\n  \
             the kernel revision cannot be verified, so the build is refused"
        ),
    };

    // Watch the ref the sibling is checked out on, not only `folder.rev`:
    // moving that checkout to another commit rewrites the ref file, and without
    // this cargo keeps the previous verdict until something else forces a rerun.
    println!("cargo:rerun-if-changed={}", git_dir.join("HEAD").display());
    if let Some(reference) = sibling_ref(&git_dir) {
        println!("cargo:rerun-if-changed={}", reference.display());
    }
    // Refs may be packed, including in the common directory of a worktree.
    if let Some(path) = git_path("packed-refs") {
        println!("cargo:rerun-if-changed={}", path.display());
    }

    // The ref file changes on checkout, not on edit, so also watch what an edit
    // touches: every kernel source file and the index git reads to answer
    // `status`. Watching the directories alone is not enough — cargo records the
    // directory's own mtime, which a file edit inside it does not change.
    watch_tree(&sibling.join("src"));
    watch_tree(&sibling.join("tests"));
    for watched in ["Cargo.toml", "Cargo.lock"] {
        let path = sibling.join(watched);
        if path.exists() {
            println!("cargo:rerun-if-changed={}", path.display());
        }
    }
    let index = git_dir.join("index");
    if index.exists() {
        println!("cargo:rerun-if-changed={}", index.display());
    }

    let output = Command::new("git")
        .args(["-C", SIBLING, "rev-parse", "HEAD"])
        .output();
    let actual = match output {
        Ok(output) if output.status.success() => {
            String::from_utf8_lossy(&output.stdout).trim().to_string()
        }
        Ok(output) => panic!(
            "{SIBLING} is not a git checkout that can be read: git rev-parse HEAD failed with {}\n  \
             the kernel revision cannot be verified, so the build is refused",
            output.status
        ),
        Err(error) => panic!("cannot run git to verify {SIBLING}: {error}"),
    };

    if actual != expected {
        panic!(
            "folder is at {actual}, but folder.rev pins {expected}:\n  \
             git -C {SIBLING} checkout {expected}"
        );
    }

    // Tracked modifications only: an untracked scratch file cannot change what
    // the kernel compiles, a modified tracked file can. This is the one condition
    // with an escape hatch, and the escape is explicit and per-build.
    let dirty = Command::new("git")
        .args(["-C", SIBLING, "status", "--porcelain", "--untracked-files=no"])
        .output();
    let dirty_list = match dirty {
        Ok(output) if output.status.success() => {
            String::from_utf8_lossy(&output.stdout).trim().to_string()
        }
        Ok(output) => panic!(
            "git status failed in {SIBLING} with {}: the working tree of the kernel cannot be verified",
            output.status
        ),
        Err(error) => panic!("cannot run git to inspect {SIBLING}: {error}"),
    };
    if !dirty_list.is_empty() {
        let paths = dirty_list
            .lines()
            .map(|line| line.trim().to_string())
            .collect::<Vec<_>>()
            .join("\n  ");
        // The former name, `ACP_OC2_ALLOW_DIRTY`, is still honoured.
        let allowed = std::env::var("FOLDER_OC2_ALLOW_DIRTY").or_else(|_| std::env::var("ACP_OC2_ALLOW_DIRTY"));
        if allowed.as_deref() == Ok("1") {
            println!(
                "cargo:warning=folder has tracked modifications and FOLDER_OC2_ALLOW_DIRTY=1 is set:\n  {paths}"
            );
        } else {
            panic!(
                "folder has tracked modifications at {expected}:\n  {paths}\n  \
                 the kernel that builds is not the kernel the checks name:\n  \
                 git -C {SIBLING} stash    (or set FOLDER_OC2_ALLOW_DIRTY=1 for a deliberate local build)"
            );
        }
    }
}

/// The directory holding a checkout's git data.
///
/// An ordinary checkout has a `.git` directory. A linked worktree has a `.git`
/// *file* containing `gitdir: <path>`, and its refs, index and HEAD live there —
/// with the `.git/HEAD`-shaped assumptions this script used to make, a worktree
/// silently disabled both the ref watch and the index watch.
fn git_dir(sibling: &Path) -> Option<PathBuf> {
    let dot = sibling.join(".git");
    let meta = std::fs::metadata(&dot).ok()?;
    if meta.is_dir() {
        return Some(dot);
    }
    let text = std::fs::read_to_string(&dot).ok()?;
    let target = text.trim().strip_prefix("gitdir:")?.trim();
    if target.is_empty() {
        return None;
    }
    let target = Path::new(target);
    Some(if target.is_absolute() { target.to_path_buf() } else { sibling.join(target) })
}

/// Watch every file under a directory. `rerun-if-changed` on a directory tracks
/// the directory's mtime, so an edit to a file inside it would not force a rerun.
fn watch_tree(root: &Path) {
    let mut pending = vec![root.to_path_buf()];
    while let Some(dir) = pending.pop() {
        let entries = match std::fs::read_dir(&dir) {
            Ok(entries) => entries,
            Err(_) => continue,
        };
        for entry in entries.flatten() {
            let path = entry.path();
            // A build script that watched its own target directory would rerun for
            // every artefact it produces.
            if path.file_name().is_some_and(|name| name == "target") {
                continue;
            }
            match entry.file_type() {
                Ok(kind) if kind.is_dir() => pending.push(path),
                Ok(_) => println!("cargo:rerun-if-changed={}", path.display()),
                Err(_) => continue,
            }
        }
    }
}

/// The file a sibling checkout's commit is recorded in: `HEAD` holds either the
/// ref name or, when detached, the commit itself.
fn sibling_ref(git_dir: &Path) -> Option<PathBuf> {
    let head = std::fs::read_to_string(git_dir.join("HEAD")).ok()?;
    let head = head.trim();
    match head.strip_prefix("ref: ") {
        Some(reference) => git_path(reference),
        None => Some(git_dir.join("HEAD")),
    }
}

fn git_path(name: &str) -> Option<PathBuf> {
    let output = Command::new("git").args(["-C", SIBLING, "rev-parse", "--path-format=absolute", "--git-path", name]).output().ok()?;
    if !output.status.success() { return None; }
    let path = String::from_utf8(output.stdout).ok()?;
    Some(PathBuf::from(path.trim()))
}

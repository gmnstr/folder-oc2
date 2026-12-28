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
//
// The kernel checkout is resolved, in order: `FOLDER_OC2_KERNEL_DIR` (the legacy
// `ACP_OC2_KERNEL_DIR` is still honoured), then the layouts at every checkout
// depth — `../../../folder-angle` / `../../../folder` (this manifest in a Vault
// worktree: the kernel sits three levels above `project/`), `../../folder-angle`
// / `../../folder` (classic sibling of the repository root), `../folder`
// (kernel nested in this repository) — all relative to this manifest's
// directory, so the tree verifies from any checkout depth. A layout that
// exists but is not at the pinned revision is skipped, never accepted.
// `checks/pin.ts` resolves the same layouts from the repository root; the two
// resolvers are kept condition-for-condition.

use std::path::{Path, PathBuf};
use std::process::Command;

/// Layouts tried, relative to this manifest's directory, when no override names
/// the kernel checkout. Mirrors the candidates in `checks/pin.ts`.
fn kernel_candidates(manifest_dir: &Path) -> Vec<PathBuf> {
    [
        "../../../folder-angle",
        "../../../folder",
        "../../folder-angle",
        "../../folder",
        "../folder",
    ]
    .iter()
    .map(|relative| manifest_dir.join(relative))
    .collect()
}

/// HEAD of a candidate checkout, or `None` when it cannot be read as one.
fn git_head(dir: &Path) -> Option<String> {
    let output = Command::new("git").arg("-C").arg(dir).args(["rev-parse", "HEAD"]).output().ok()?;
    if !output.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

/// The kernel checkout to verify: the env override when set, else the first
/// candidate layout that exists AND is at the pinned revision, else the first
/// candidate (so the refusal names the expected place). A layout at any other
/// revision is skipped: worktree depths put a different `folder` checkout
/// nearby, and first-existing would compile a kernel nobody pinned.
fn kernel_dir(expected: &str) -> PathBuf {
    if let Ok(dir) = std::env::var("FOLDER_OC2_KERNEL_DIR").or_else(|_| std::env::var("ACP_OC2_KERNEL_DIR")) {
        if !dir.is_empty() {
            return PathBuf::from(dir);
        }
    }
    let manifest_dir = PathBuf::from(std::env::var_os("CARGO_MANIFEST_DIR").unwrap_or_default());
    let candidates = kernel_candidates(&manifest_dir);
    for candidate in &candidates {
        if candidate.is_dir() && git_head(candidate).as_deref() == Some(expected) {
            return candidate.clone();
        }
    }
    candidates.first().cloned().unwrap_or_else(|| PathBuf::from("../../../folder-angle"))
}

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
    println!("cargo:rerun-if-env-changed=FOLDER_OC2_KERNEL_DIR");
    println!("cargo:rerun-if-env-changed=ACP_OC2_KERNEL_DIR");

    let sibling = kernel_dir(&expected);
    let sibling_display = sibling.display().to_string();
    if !sibling.is_dir() {
        let manifest_dir = PathBuf::from(std::env::var_os("CARGO_MANIFEST_DIR").unwrap_or_default());
        let tried = kernel_candidates(&manifest_dir)
            .iter()
            .map(|path| path.display().to_string())
            .collect::<Vec<_>>()
            .join(", ");
        panic!(
            "no folder checkout at {sibling_display} (tried: {tried}; or set FOLDER_OC2_KERNEL_DIR)\n  \
             the kernel is a path dependency and the pinned revision cannot be verified:\n  \
             git clone <folder> {sibling_display} && git -C {sibling_display} checkout {expected}"
        );
    }

    // The checkout verified here and the checkout Cargo compiles must be the
    // same directory. Cargo reads the path dependency through `project/.kernel`
    // (see Cargo.toml); this script (re)points that link at the verified
    // checkout, so an override naming a different checkout repoints the link
    // instead of verifying one tree and compiling another. A link that exists
    // but cannot be canonicalized is a broken link, never a silent pass.
    let manifest_dir = PathBuf::from(std::env::var_os("CARGO_MANIFEST_DIR").unwrap_or_default());
    let link = manifest_dir.join(".kernel");
    ensure_kernel_link(&link, &sibling);
    match (std::fs::canonicalize(&sibling), std::fs::canonicalize(&link)) {
        (Ok(checked), Ok(compiled)) if checked == compiled => {}
        (Ok(checked), Ok(compiled)) => panic!(
            "the verified kernel checkout {checked:?} differs from the compiled path dependency {compiled:?} (.kernel): \
             FOLDER_OC2_KERNEL_DIR must not verify a different checkout than Cargo compiles; unset it or point it at {compiled:?}"
        ),
        (checked, compiled) => panic!(
            "cannot canonicalize the kernel checkout ({checked:?}) or the .kernel link ({compiled:?}): \
             the compiled kernel cannot be verified, so the build is refused; \
             fix the link with `ln -sfn {} {}` and rebuild",
            sibling.display(),
            link.display()
        ),
    }

    // Where this checkout keeps its git data. In a linked worktree `.git` is a
    // file naming the real gitdir, so reading `.git/HEAD` directly would find
    // nothing and the pin would silently stop being re-verified.
    let git_dir = match git_dir(&sibling) {
        Some(path) => path,
        None => panic!(
            "{sibling_display}/.git is neither a directory nor a gitdir pointer:\n  \
             the kernel revision cannot be verified, so the build is refused"
        ),
    };

    // Watch the ref the sibling is checked out on, not only `folder.rev`:
    // moving that checkout to another commit rewrites the ref file, and without
    // this cargo keeps the previous verdict until something else forces a rerun.
    println!("cargo:rerun-if-changed={}", git_dir.join("HEAD").display());
    if let Some(reference) = sibling_ref(&sibling, &git_dir) {
        println!("cargo:rerun-if-changed={}", reference.display());
    }
    // Refs may be packed, including in the common directory of a worktree.
    if let Some(path) = git_path(&sibling, "packed-refs") {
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
        .args(["-C", sibling_display.as_str(), "rev-parse", "HEAD"])
        .output();
    let actual = match output {
        Ok(output) if output.status.success() => {
            String::from_utf8_lossy(&output.stdout).trim().to_string()
        }
        Ok(output) => panic!(
            "{sibling_display} is not a git checkout that can be read: git rev-parse HEAD failed with {}\n  \
             the kernel revision cannot be verified, so the build is refused",
            output.status
        ),
        Err(error) => panic!("cannot run git to verify {sibling_display}: {error}"),
    };

    if actual != expected {
        panic!(
            "folder is at {actual}, but folder.rev pins {expected}:\n  \
             git -C {sibling_display} checkout {expected}"
        );
    }

    // Tracked modifications only: an untracked scratch file cannot change what
    // the kernel compiles, a modified tracked file can. This is the one condition
    // with an escape hatch, and the escape is explicit and per-build.
    let dirty = Command::new("git")
        .args(["-C", sibling_display.as_str(), "status", "--porcelain", "--untracked-files=no"])
        .output();
    let dirty_list = match dirty {
        Ok(output) if output.status.success() => {
            String::from_utf8_lossy(&output.stdout).trim().to_string()
        }
        Ok(output) => panic!(
            "git status failed in {sibling_display} with {}: the working tree of the kernel cannot be verified",
            output.status
        ),
        Err(error) => panic!("cannot run git to inspect {sibling_display}: {error}"),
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
                 git -C {sibling_display} stash    (or set FOLDER_OC2_ALLOW_DIRTY=1 for a deliberate local build)"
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
fn sibling_ref(sibling: &Path, git_dir: &Path) -> Option<PathBuf> {
    let head = std::fs::read_to_string(git_dir.join("HEAD")).ok()?;
    let head = head.trim();
    match head.strip_prefix("ref: ") {
        Some(reference) => git_path(sibling, reference),
        None => Some(git_dir.join("HEAD")),
    }
}

/// (Re)point `project/.kernel` at the verified kernel checkout. A relative
/// link (`../../../folder-angle`, the Vault worktree layout — created-but-
/// uncommitted in a dirty tree; `bun checks/pin.ts --link` (re)creates it in
/// any layout) keeps a fresh tree buildable before this script runs — Cargo
/// reads the path
/// dependency's manifest through the link before any build script executes —
/// and once the pin is verified here the link is made to name exactly the
/// verified directory, so what compiles is what was checked.
#[cfg(unix)]
fn ensure_kernel_link(link: &Path, sibling: &Path) {
    let target = std::fs::canonicalize(sibling).unwrap_or_else(|_| sibling.to_path_buf());
    let already = std::fs::read_link(link).is_ok_and(|pointed| {
        let resolved = if pointed.is_absolute() {
            pointed.clone()
        } else {
            link.parent().unwrap_or(link).join(pointed)
        };
        std::fs::canonicalize(&resolved).ok().as_ref() == Some(&target)
    });
    if already {
        return;
    }
    if link.exists() || link.is_symlink() {
        if let Err(error) = std::fs::remove_file(link) {
            panic!("cannot replace the .kernel link at {}: {error}", link.display());
        }
    }
    if let Err(error) = std::os::unix::fs::symlink(&target, link) {
        panic!("cannot create the .kernel link at {} -> {}: {error}", link.display(), target.display());
    }
}

#[cfg(not(unix))]
fn ensure_kernel_link(_link: &Path, _sibling: &Path) {}

fn git_path(sibling: &Path, name: &str) -> Option<PathBuf> {
    let output = Command::new("git").arg("-C").arg(sibling).args(["rev-parse", "--path-format=absolute", "--git-path", name]).output().ok()?;
    if !output.status.success() { return None; }
    let path = String::from_utf8(output.stdout).ok()?;
    Some(PathBuf::from(path.trim()))
}

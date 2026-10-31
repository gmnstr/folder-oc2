// Fail the build when the kernel revision cannot be verified. `acp-rust` is a
// path dependency, not a vendored copy: a checkout at any commit builds silently,
// and every check keeps passing while testing a kernel nobody pinned. So a
// missing revision file, a missing sibling checkout, a sibling that is not a git
// checkout, a HEAD that is not the pinned commit, and a checkout with tracked
// modifications all fail the build with the command that fixes it.
//
// `ACP_OC2_ALLOW_DIRTY=1` downgrades the dirty-tree check alone to a warning: a
// developer mid-change in the sibling can still build, but the pin itself is
// never forgiven.

use std::path::Path;
use std::process::Command;

const SIBLING: &str = "../../acp-rust";

fn main() {
    let expected = match std::fs::read_to_string("acp-rust.rev") {
        Ok(text) => text.trim().to_string(),
        Err(error) => panic!(
            "cannot read acp-rust.rev: {error}\n  \
             the kernel revision is unknown, so the build cannot be verified"
        ),
    };
    if expected.is_empty() {
        panic!("acp-rust.rev is empty: it must name the acp-rust commit the kernel is built from");
    }
    println!("cargo:rerun-if-changed=acp-rust.rev");

    let sibling = Path::new(SIBLING);
    if !sibling.is_dir() {
        panic!(
            "no acp-rust checkout at {SIBLING}\n  \
             the kernel is a path dependency and the pinned revision cannot be verified:\n  \
             git clone <acp-rust> {SIBLING} && git -C {SIBLING} checkout {expected}"
        );
    }

    // Watch the ref the sibling is checked out on, not only `acp-rust.rev`:
    // moving that checkout to another commit rewrites the ref file, and without
    // this cargo keeps the previous verdict until something else forces a rerun.
    if let Some(reference) = sibling_ref(Path::new("../../acp-rust/.git")) {
        println!("cargo:rerun-if-changed={}", reference.display());
    }

    // The ref file changes on checkout, not on edit, so also watch what an edit
    // touches: the kernel's sources and the index git reads to answer `status`.
    // Without this a dirty tree is only caught when something else forces a rerun,
    // and a stale target directory would keep a dirty verdict out of the build.
    for watched in ["src", "tests", "Cargo.toml", ".git/index"] {
        println!("cargo:rerun-if-changed={SIBLING}/{watched}");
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
            "acp-rust is at {actual}, but acp-rust.rev pins {expected}:\n  \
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
        if std::env::var("ACP_OC2_ALLOW_DIRTY").as_deref() == Ok("1") {
            println!(
                "cargo:warning=acp-rust has tracked modifications and ACP_OC2_ALLOW_DIRTY=1 is set:\n  {paths}"
            );
        } else {
            panic!(
                "acp-rust has tracked modifications at {expected}:\n  {paths}\n  \
                 the kernel that builds is not the kernel the checks name:\n  \
                 git -C {SIBLING} stash    (or set ACP_OC2_ALLOW_DIRTY=1 for a deliberate local build)"
            );
        }
    }
}

/// The file a sibling checkout's commit is recorded in: `.git/HEAD` holds either
/// the ref name or, when detached, the commit itself.
fn sibling_ref(git_dir: &Path) -> Option<std::path::PathBuf> {
    let head = std::fs::read_to_string(git_dir.join("HEAD")).ok()?;
    let head = head.trim();
    match head.strip_prefix("ref: ") {
        Some(reference) => Some(git_dir.join(reference)),
        None => Some(git_dir.join("HEAD")),
    }
}

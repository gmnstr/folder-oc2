// Fail the build when the sibling `acp-rust` checkout is not the revision
// `acp-rust.rev` names. The kernel is a path dependency, so without this a
// checkout at any commit builds silently and the checks stop meaning what they
// say. A consumer without the sibling beside it still builds — there is nothing
// to compare against, so the mismatch is a warning rather than an error.

use std::path::Path;
use std::process::Command;

fn main() {
    let rev_file = Path::new("acp-rust.rev");
    println!("cargo:rerun-if-changed=acp-rust.rev");

    let expected = match std::fs::read_to_string(rev_file) {
        Ok(text) => text.trim().to_string(),
        Err(error) => {
            println!("cargo:warning=cannot read acp-rust.rev: {error}");
            return;
        }
    };

    let sibling = Path::new("../../acp-rust");
    if !sibling.is_dir() {
        println!(
            "cargo:warning=no acp-rust checkout at {}; the kernel revision is unverified",
            sibling.display()
        );
        return;
    }

    // Watch the ref the sibling is checked out on, not only `acp-rust.rev`:
    // moving that checkout to another commit rewrites the ref file, and without
    // this cargo keeps the previous verdict until something else forces a rerun.
    if let Some(reference) = sibling_ref(Path::new("../../acp-rust/.git")) {
        println!("cargo:rerun-if-changed={}", reference.display());
    }

    let output = Command::new("git")
        .args(["-C", "../../acp-rust", "rev-parse", "HEAD"])
        .output();
    let actual = match output {
        Ok(output) if output.status.success() => {
            String::from_utf8_lossy(&output.stdout).trim().to_string()
        }
        Ok(output) => {
            println!("cargo:warning=git rev-parse HEAD failed: {}", output.status);
            return;
        }
        Err(error) => {
            println!("cargo:warning=cannot run git: {error}");
            return;
        }
    };

    if actual != expected {
        panic!(
            "acp-rust is at {actual}, but acp-rust.rev pins {expected}:\n  \
             git -C ../../acp-rust checkout {expected}"
        );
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

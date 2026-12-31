#!/usr/bin/env bash
# folder-oc2 installer.
#
# Packages the plugin, its sibling tools, the settings profiles and the
# daemon binary into a versioned release directory under a prefix, points
# an OpenCode config at that release, and can roll the config and the
# release pointer back from the backups it makes. It never restarts or
# kills anything; restart the OpenCode host yourself to load a new plugin.
#
# Written for Bash 3.2 (stock macOS bash) portability: no associative
# arrays and no GNU-only flags. JSON editing, hashing,
# path resolution and atomic renames go through python3 (stdlib only).

set -eu
set -o pipefail

# ---------------------------------------------------------------------------
# Globals (all initialised so `set -u` is safe)
# ---------------------------------------------------------------------------

mode="install"
dry_run=0
uninstall_seen=0
rollback_seen=0
purge_state=0
allow_dirty=0
fetch=0
pin_release=0
pin_value=""
kernel_verified_flag=0

prefix_input=""
config_input=""
state_input=""
profile_input=""
handoff_input=""
wait_ms_input=""
wait_answer_input=""
context_limit_input=""
settings_file_input=""
replace_plugin=""
replace_seen=0
binary_input=""
source_input=""
source_seen=0

prefix_abs=""
config_abs=""
state_abs=""
binary_abs=""
settings_file_abs=""

repo_root=""
script_abs=""

version=""
version_pkg=""
version_cargo=""
oc2_sha=""
folder_rev=""
source_dirty="false"

KERNEL_DIR=""
KERNEL_SOURCE=""

STAGING_DIR=""

installer_built="false"
explicit_attestation="false"
binary_source=""
source_binary=""
source_binary_sha=""
kernel_verified="false"
installed_at=""

sidecar_json=""
sc_present="false"
sc_binary_matches="unknown"
sc_oc2_matches="unknown"
sc_rev_matches="unknown"
sc_kernel_head=""
sc_kernel_head_matches="unknown"
sc_kernel_verified_field="absent"
sc_target=""
sc_target_matches="unknown"
sc_parse_error="false"
sc_qualifies="false"

CFG_ACTION="install"
CFG_CHECK=0
CFG_LABEL="install"
CFG_PATH=""
CFG_PACKAGE=""
CFG_BACKEND=""
CFG_STATE_DIR=""
CFG_PROFILE=""
CFG_HANDOFF=""
CFG_WAIT_MS=""
CFG_WAIT_ANSWER=""
CFG_SETTINGS_FILE=""
CFG_CONTEXT_LIMIT=""
CFG_REPLACE_NAME=""
CFG_PREFIX=""
CFG_BACKUP_SOURCE=""

# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

die() {
    printf 'install.sh: error: %s\n' "$1" >&2
    exit 1
}

die_usage() {
    printf 'install.sh: error: %s\n' "$1" >&2
    usage >&2
    exit 2
}

warn() {
    printf 'install.sh: warning: %s\n' "$1" >&2
}

log() {
    printf 'install.sh: %s\n' "$1"
}

cleanup_staging() {
    if [ -n "$STAGING_DIR" ] && [ -d "$STAGING_DIR" ]; then
        case "$STAGING_DIR" in
            */releases/.staging.*)
                rm -rf "$STAGING_DIR"
                ;;
            *)
                warn "refusing to clean unexpected staging path: $STAGING_DIR"
                ;;
        esac
    fi
}
trap cleanup_staging EXIT

require_python() {
    command -v python3 >/dev/null 2>&1 || die "python3 is required (standard library only) but was not found in PATH; refusing to continue"
}

resolve_path() {
    python3 -c 'import os,sys; print(os.path.realpath(os.path.abspath(sys.argv[1])))' "$1"
}

rel_path() {
    python3 -c 'import os.path,sys; print(os.path.relpath(sys.argv[1], sys.argv[2]))' "$1" "$2"
}

link_target() {
    python3 -c 'import os,sys; print(os.readlink(sys.argv[1]))' "$1"
}

sha256_of() {
    python3 - "$1" <<'PYEOF'
import hashlib
import sys

digest = hashlib.sha256()
with open(sys.argv[1], "rb") as handle:
    for chunk in iter(lambda: handle.read(1048576), b""):
        digest.update(chunk)
print(digest.hexdigest())
PYEOF
}

symlink_replace() {
    # Atomically replace a symlink (portable alternative to force-link flags):
    # build a fresh symlink beside the destination, then rename over it.
    python3 - "$1" "$2" <<'PYEOF'
import os
import sys
import tempfile

target = sys.argv[1]
link = sys.argv[2]
directory = os.path.dirname(link) or "."
fd, tmp = tempfile.mkstemp(prefix=".link.", dir=directory)
os.close(fd)
os.unlink(tmp)
os.symlink(target, tmp)
try:
    os.replace(tmp, link)
except OSError:
    try:
        os.unlink(tmp)
    except OSError:
        pass
    raise
PYEOF
}

resolve_link_from_prefix() {
    python3 - "$prefix_abs" "$1" <<'PYEOF'
import os
import sys

prefix = sys.argv[1]
raw = sys.argv[2]
path = raw if os.path.isabs(raw) else os.path.join(prefix, raw)
print(os.path.realpath(path))
PYEOF
}

darwin_guard() {
    # $1 = absolute path, $2 = flag label. On macOS, refuse paths under the
    # container-only vault mount: they do not exist for a host-side process
    # even when a container mapping makes them look plausible.
    if [ "$(uname -s)" != "Darwin" ]; then
        return 0
    fi
    local guarded_path='/'mnt'/vault'
    case "$1" in
        "$guarded_path"|"$guarded_path"/*)
            die "$2 must not be a container-only vault mount path on macOS: $1"
            ;;
    esac
}

is_uint() {
    case "$1" in
        ''|*[!0-9]*)
            return 1
            ;;
    esac
    # 15 digits stays below 2^53, i.e. a safe JavaScript integer.
    if [ "${#1}" -gt 15 ]; then
        return 1
    fi
    return 0
}

# ---------------------------------------------------------------------------
# Usage
# ---------------------------------------------------------------------------

usage() {
    cat <<'EOF'
Folder OC2 installer

Packages plugin/, tools/, the settings profiles and the folder-oc2d daemon
binary into <prefix>/releases/<version>-<revision>/ and points an OpenCode
config at it:

    <prefix>/releases/<version>-<revision>/
      app/plugin/             <- config "package" points here
      app/tools/
      app/package.json
      app/project/profiles/default.json
      app/project/settings-v3.json
      bin/folder-oc2d         <- config option "backend" points here
      manifest.json           (same content as app/manifest.json)

<prefix>/current is a symlink to the active release; <prefix>/previous
records the release before it, for --rollback.

Usage:
  ./install.sh [options]                install (build or package a binary)
  ./install.sh --uninstall [options]    remove config entries + releases
  ./install.sh --rollback [options]     restore latest config backup + previous release

Install options:
  --prefix <dir>            install prefix holding releases/, current, state
                            (default: $XDG_DATA_HOME/folder-oc2, else
                             ~/.local/share/folder-oc2)
  --config <path>           OpenCode config to patch
                            (default: $XDG_CONFIG_HOME/opencode/opencode.json,
                             else ~/.config/opencode/opencode.json)
  --state-dir <dir>         daemon state directory passed as stateDir;
                            created with mode 0700
                            (default: <prefix>/state)
  --profile <name>          plugin profile: default | pressure
                            (default profile sets fold_range_tokens to 45000,
                             not 20000)
  --handoff <mode>          handoff mode: on | off | view
  --wait-limit-ms <n>       non-negative integer for waitLimitMs
                            (aliases: --wait-limit, --waitLimitMs)
  --wait-limit-answer-tokens <n>
                            non-negative integer for waitLimitAnswerTokens
  --context-limit <n>       non-negative integer for contextLimit
  --settings-file <path>    absolute settings file passed as settingsFile
  --replace-plugin <name>   replace the single plugins entry whose package
                            equals <name> or ends with /<name>; refuses when
                            zero or several entries match. The legacy
                            singular plugin key and any compaction settings
                            are never touched.
  --binary <path>           package this prebuilt folder-oc2d binary instead
                            of building or using project/target
  --source <dir>            source checkout/worktree to package instead of
                            the directory containing install.sh
                            (default: directory of install.sh; env:
                            FOLDER_OC2_SOURCE)
  --pin-release [<name>]    pin the release identity to <version>-<revision>:
                            create it, or reuse it if it already exists.
                            With a <name> value, point the config and
                            <prefix>/current at the existing release
                            <prefix>/releases/<name> (recovery path).
  --allow-dirty             allow a kernel checkout with tracked changes
                            (same as FOLDER_OC2_ALLOW_DIRTY=1)
  --fetch                   when no checkout matches the pinned kernel
                            revision, clone the kernel into an isolated
                            cache under the prefix at the pinned revision
  --kernel-verified         attest that a supplied --binary was built from
                            the pinned kernel (see provenance below)
  --dry-run                 validate and print the plan; change nothing
  --help, -h                show this help

Uninstall / rollback options:
  --uninstall               remove this installer's entries from the config
                            (with a config backup) and delete releases/ +
                            current/previous under the prefix
  --purge-state             with --uninstall only: also delete the state
                            directory (otherwise state is kept)
  --rollback                restore the newest <config>.bak-* backup and
                            switch current back to the previous release
                            (config backup only when no previous release exists)

Environment:
  FOLDER_OC2_KERNEL_DIR     kernel checkout to use (must be at the exact
                            revision in project/folder.rev)
  FOLDER_OC2_ALLOW_DIRTY=1  same as --allow-dirty
  FOLDER_OC2_SHA            revision recorded instead of git HEAD (takes
                            precedence over git when set; leave unset for
                            provenance-grade installs)
  FOLDER_OC2_PREFIX, FOLDER_OC2_CONFIG, FOLDER_OC2_STATE_DIR
                            defaults for --prefix/--config/--state-dir
  FOLDER_OC2_KERNEL_VERIFIED=1 / FOLDER_OC2_BUILD_PROVENANCE=<text>
                            same as --kernel-verified

How it works:
  * Versions are read from BOTH package.json and project/Cargo.toml and
    must agree, or the install refuses before changing anything.
  * The kernel pin mirrors checks/pin.ts and project/build.rs: a checkout
    at FOLDER_OC2_KERNEL_DIR, else ../../folder, ../folder or ./folder
    relative to this repo, must be exactly at project/folder.rev with a
    tracked-clean tree (unless --allow-dirty). A non-symlink
    project/.kernel is refused. When building, the verified checkout is
    linked and passed to the build.
  * The daemon binary is execution-checked on this host: it is run with
    --print-settings against the staged release's own default profile
    when available (exit 0 + settings JSON for the real daemon), else bare
    (the real daemon exits 2 asking for --settings). Exec-format and
    loader failures are refused; exit 2 from the daemon itself is fine.
  * Release manifest.json records version, folder_oc2_sha, folder_rev,
    binary_sha256, target (rustc target triple when available, else
    uname-style), kernel_verified, binary source and timestamps.
    kernel_verified is false for supplied or previously built
    binaries unless provenance is explicitly supplied: the installer built
    it this run after the pin check, you pass --kernel-verified (or the
    environment equivalents), or a <binary>.provenance.json sidecar next
    to a supplied binary matches the binary hash, this revision, the
    pinned kernel revision (folder_rev and observed kernel head) and the
    detected target, AND itself records kernel_verified true.
    Sidecar facts are recorded either way, without upgrading the claim.
  * Existing release directories are never overwritten, and a release is
    published by renaming a fully staged, layout-checked directory.
  * The config is edited with a strict JSON parser (python3 stdlib only):
    formatting/indent, file mode and ownership are preserved best-effort,
    the write is atomic in the same directory, and the previous config is
    backed up as <config>.bak-<label>-<timestamp> (label: install,
    uninstall or rollback). All paths written into the config are absolute.
  * Validation of every option value happens before any config mutation.
  * On macOS, paths under the container-only vault mount are refused.

After installing, restart your OpenCode host to load the plugin. This
installer never restarts or kills any process.
EOF
}

# ---------------------------------------------------------------------------
# Option validation (runs before require_python / any mutation)
# ---------------------------------------------------------------------------

validate_options() {
    if [ "$uninstall_seen" = 1 ] && [ "$rollback_seen" = 1 ]; then
        die_usage "--uninstall and --rollback cannot be combined"
    fi
    if [ "$purge_state" = 1 ] && [ "$mode" != "uninstall" ]; then
        die_usage "--purge-state is only valid together with --uninstall"
    fi
    if [ "$pin_release" = 1 ] && [ "$mode" != "install" ]; then
        die_usage "--pin-release is only valid for install"
    fi
    if [ "$fetch" = 1 ] && [ "$mode" != "install" ]; then
        die_usage "--fetch is only valid for install"
    fi
    if [ "$replace_seen" = 1 ] && [ "$mode" != "install" ]; then
        die_usage "--replace-plugin is only valid for install"
    fi
    if [ "$source_seen" = 1 ] && [ "$mode" != "install" ]; then
        die_usage "--source is only valid for install"
    fi
    if [ -n "$profile_input" ]; then
        case "$profile_input" in
            default|pressure) ;;
            *) die_usage "invalid --profile '$profile_input': expected 'default' or 'pressure'" ;;
        esac
    fi
    if [ -n "$handoff_input" ]; then
        case "$handoff_input" in
            on|off|view) ;;
            *) die_usage "invalid --handoff '$handoff_input': expected 'on', 'off' or 'view'" ;;
        esac
    fi
    if [ -n "$wait_ms_input" ] && ! is_uint "$wait_ms_input"; then
        die_usage "invalid --wait-limit-ms '$wait_ms_input': expected a non-negative integer"
    fi
    if [ -n "$wait_answer_input" ] && ! is_uint "$wait_answer_input"; then
        die_usage "invalid --wait-limit-answer-tokens '$wait_answer_input': expected a non-negative integer"
    fi
    if [ -n "$context_limit_input" ] && ! is_uint "$context_limit_input"; then
        die_usage "invalid --context-limit '$context_limit_input': expected a non-negative integer"
    fi
    if [ -n "$profile_input" ] && [ -n "$settings_file_input" ]; then
        die_usage "--profile and --settings-file name one policy source only; give one, not both"
    fi
    if [ -n "$pin_value" ]; then
        case "$pin_value" in
            ''|.*|*..*|*[!A-Za-z0-9._-]*)
                die_usage "invalid --pin-release value '$pin_value': expected a plain release name"
                ;;
        esac
    fi
}

# ---------------------------------------------------------------------------
# Path / source resolution
# ---------------------------------------------------------------------------

resolve_repo_root() {
    local script_path="$0"
    case "$script_path" in
        */*) ;;
        *)
            local found_path
            found_path=$(command -v "$script_path" 2>/dev/null || printf '%s' "$script_path")
            script_path="$found_path"
            ;;
    esac
    script_abs=$(resolve_path "$script_path")
    if [ -z "$source_input" ] && [ -n "${FOLDER_OC2_SOURCE:-}" ]; then
        source_input="$FOLDER_OC2_SOURCE"
    fi
    if [ -n "$source_input" ]; then
        if [ ! -d "$source_input" ]; then
            die "--source is not a directory: $source_input"
        fi
        repo_root=$(resolve_path "$source_input")
    else
        repo_root=$(dirname "$script_abs")
    fi
}

resolve_install_paths() {
    if [ -z "$prefix_input" ] && [ -n "${FOLDER_OC2_PREFIX:-}" ]; then
        prefix_input="$FOLDER_OC2_PREFIX"
    fi
    if [ -z "$config_input" ] && [ -n "${FOLDER_OC2_CONFIG:-}" ]; then
        config_input="$FOLDER_OC2_CONFIG"
    fi
    if [ -z "$state_input" ] && [ -n "${FOLDER_OC2_STATE_DIR:-}" ]; then
        state_input="$FOLDER_OC2_STATE_DIR"
    fi
    if [ -z "$prefix_input" ]; then
        if [ -n "${XDG_DATA_HOME:-}" ]; then
            prefix_input="$XDG_DATA_HOME/folder-oc2"
        elif [ -n "${HOME:-}" ]; then
            prefix_input="$HOME/.local/share/folder-oc2"
        else
            die "--prefix is required (HOME is unset)"
        fi
    fi
    prefix_abs=$(resolve_path "$prefix_input")
    if [ -z "$config_input" ]; then
        if [ -n "${XDG_CONFIG_HOME:-}" ]; then
            config_input="$XDG_CONFIG_HOME/opencode/opencode.json"
        elif [ -n "${HOME:-}" ]; then
            config_input="$HOME/.config/opencode/opencode.json"
        else
            die "--config is required (HOME is unset)"
        fi
    fi
    config_abs=$(resolve_path "$config_input")
    if [ -z "$state_input" ]; then
        state_input="$prefix_abs/state"
    fi
    state_abs=$(resolve_path "$state_input")
    if [ -n "$binary_input" ]; then
        binary_abs=$(resolve_path "$binary_input")
    else
        binary_abs=""
    fi
    if [ -n "$settings_file_input" ]; then
        settings_file_abs=$(resolve_path "$settings_file_input")
    else
        settings_file_abs=""
    fi
}

guard_all_paths() {
    darwin_guard "$prefix_abs" "--prefix"
    darwin_guard "$config_abs" "--config"
    darwin_guard "$state_abs" "--state-dir"
    if [ -n "$binary_abs" ]; then
        darwin_guard "$binary_abs" "--binary"
    fi
    if [ -n "${FOLDER_OC2_KERNEL_DIR:-}" ]; then
        darwin_guard "$(resolve_path "$FOLDER_OC2_KERNEL_DIR")" "FOLDER_OC2_KERNEL_DIR"
    fi
}

require_file() {
    if [ ! -f "$1" ]; then
        die "required source file is missing: $1"
    fi
}

check_kernel_link_path() {
    local link_path="$repo_root/project/.kernel"
    if [ -L "$link_path" ]; then
        return 0
    fi
    if [ -e "$link_path" ]; then
        die "project/.kernel exists and is not a symlink ($link_path); refusing (fix the checkout by hand)"
    fi
    return 0
}

load_source_facts() {
    require_file "$repo_root/package.json"
    require_file "$repo_root/project/Cargo.toml"
    require_file "$repo_root/project/folder.rev"
    require_file "$repo_root/plugin/index.ts"
    require_file "$repo_root/tools/checkpoint-signal.ts"
    require_file "$repo_root/tools/auto-compress.ts"
    require_file "$repo_root/tools/ledger-store.ts"
    require_file "$repo_root/tools/ledger-adapter.ts"
    require_file "$repo_root/tools/ledger-replacement.ts"
    require_file "$repo_root/project/profiles/default.json"
    require_file "$repo_root/project/settings-v3.json"

    folder_rev=$(awk 'NR==1 {print $1}' "$repo_root/project/folder.rev" | tr -d '\r')
    if [ -z "$folder_rev" ]; then
        die "project/folder.rev is empty"
    fi

    version_pkg=$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1],encoding="utf-8")); v=d.get("version",""); print(v if isinstance(v,str) else "")' "$repo_root/package.json") || die "cannot read a version from package.json (invalid JSON?)"
    version_cargo=$(grep -E '^version[[:space:]]*=' "$repo_root/project/Cargo.toml" | head -n 1 | sed -E 's/^version[[:space:]]*=[[:space:]]*"([^"]+)".*/\1/') || version_cargo=""
    if [ -z "$version_pkg" ]; then
        die "package.json has no string version"
    fi
    if [ -z "$version_cargo" ]; then
        die "project/Cargo.toml has no package version"
    fi
    if [ "$version_pkg" != "$version_cargo" ]; then
        die "version mismatch: package.json=$version_pkg project/Cargo.toml=$version_cargo; refusing to install"
    fi
    version="$version_pkg"

    if [ -n "${FOLDER_OC2_SHA:-}" ]; then
        oc2_sha="$FOLDER_OC2_SHA"
        warn "FOLDER_OC2_SHA is set: folder_oc2_sha $oc2_sha comes from the environment, not git (the release identity will use this revision)"
    else
        oc2_sha=$(git -C "$repo_root" rev-parse HEAD 2>/dev/null) || die "cannot determine the folder-oc2 revision (git rev-parse HEAD failed in $repo_root); set FOLDER_OC2_SHA or run inside the checkout"
    fi
    case "$oc2_sha" in
        ''|*[!0-9a-fA-F]*)
            die "folder-oc2 revision is not a hex revision: $oc2_sha"
            ;;
    esac

    local tracked_status
    tracked_status=$(git -C "$repo_root" status --porcelain --untracked-files=no 2>/dev/null) || tracked_status=""
    if [ -n "$tracked_status" ]; then
        source_dirty="true"
    else
        source_dirty="false"
    fi
}

# ---------------------------------------------------------------------------
# Kernel pin (mirrors checks/pin.ts and project/build.rs)
# ---------------------------------------------------------------------------

git_head() {
    git -C "$1" rev-parse HEAD 2>/dev/null
}

kernel_tried_list() {
    printf '%s, %s, %s' "$repo_root/../../folder" "$repo_root/../folder" "$repo_root/folder"
}

check_kernel_clean() {
    local k_status
    k_status=$(git -C "$1" status --porcelain --untracked-files=no 2>/dev/null) || die "cannot inspect kernel checkout with git status: $1"
    if [ -n "$k_status" ]; then
        if [ "$allow_dirty" = 1 ] || [ "${FOLDER_OC2_ALLOW_DIRTY:-}" = "1" ]; then
            warn "kernel checkout $1 has tracked modifications (allowed)"
        else
            die "kernel checkout $1 has tracked modifications; refusing (clean the tracked tree, or pass --allow-dirty)"
        fi
    fi
}

find_kernel_at_pin() {
    KERNEL_DIR=""
    KERNEL_SOURCE=""
    local kernel_env_dir="${FOLDER_OC2_KERNEL_DIR:-}"
    local cand=""
    local k_head=""
    if [ -n "$kernel_env_dir" ]; then
        if [ ! -d "$kernel_env_dir" ]; then
            return 1
        fi
        k_head=$(git_head "$kernel_env_dir") || return 1
        if [ "$k_head" != "$folder_rev" ]; then
            return 1
        fi
        KERNEL_DIR=$(resolve_path "$kernel_env_dir")
        KERNEL_SOURCE="FOLDER_OC2_KERNEL_DIR"
        return 0
    fi
    for cand in "$repo_root/../../folder" "$repo_root/../folder" "$repo_root/folder"; do
        if [ ! -d "$cand" ]; then
            continue
        fi
        k_head=$(git_head "$cand") || continue
        if [ "$k_head" = "$folder_rev" ]; then
            KERNEL_DIR=$(resolve_path "$cand")
            KERNEL_SOURCE="layout candidate $cand"
            return 0
        fi
    done
    return 1
}

require_kernel_at_pin() {
    if find_kernel_at_pin; then
        check_kernel_clean "$KERNEL_DIR"
        return 0
    fi
    if [ -n "${FOLDER_OC2_KERNEL_DIR:-}" ]; then
        die "FOLDER_OC2_KERNEL_DIR does not name a checkout at the pinned revision $folder_rev: ${FOLDER_OC2_KERNEL_DIR}"
    fi
    die "no folder checkout at pinned revision $folder_rev (tried: $(kernel_tried_list)); set FOLDER_OC2_KERNEL_DIR, place a checkout at one of those paths, or re-run with --fetch"
}

fetch_kernel() {
    local fetch_dest="$prefix_abs/.cache/folder-$folder_rev"
    local fetch_src=""
    local cand=""
    local f_head=""
    for cand in "$repo_root/../../folder" "$repo_root/../folder" "$repo_root/folder"; do
        if [ -d "$cand" ] && git_head "$cand" >/dev/null 2>&1; then
            fetch_src=$(resolve_path "$cand")
            break
        fi
    done
    if [ -z "$fetch_src" ]; then
        fetch_src="https://github.com/gmnstr/folder.git"
    fi
    if [ "$dry_run" = 1 ]; then
        log "dry-run: would clone $fetch_src into isolated cache $fetch_dest and detach at $folder_rev"
        KERNEL_DIR="$fetch_dest"
        KERNEL_SOURCE="fetch (planned)"
        return 0
    fi
    mkdir -p "$(dirname "$fetch_dest")"
    if [ -e "$fetch_dest" ] || [ -L "$fetch_dest" ]; then
        f_head=$(git_head "$fetch_dest") || die "fetch cache exists but is not a git checkout: $fetch_dest (remove it by hand to re-fetch)"
        if [ "$f_head" != "$folder_rev" ]; then
            die "fetch cache $fetch_dest is at $f_head, not pinned $folder_rev; refusing to overwrite (remove it by hand to re-fetch)"
        fi
        KERNEL_DIR=$(resolve_path "$fetch_dest")
        KERNEL_SOURCE="fetch cache"
        check_kernel_clean "$KERNEL_DIR"
        return 0
    fi
    log "fetch: cloning $fetch_src into isolated cache $fetch_dest"
    git clone --no-checkout -- "$fetch_src" "$fetch_dest"
    git -C "$fetch_dest" checkout --detach "$folder_rev"
    KERNEL_DIR=$(resolve_path "$fetch_dest")
    KERNEL_SOURCE="fetch clone"
    check_kernel_clean "$KERNEL_DIR"
}

acquire_kernel_for_build() {
    if find_kernel_at_pin; then
        check_kernel_clean "$KERNEL_DIR"
        log "kernel: using $KERNEL_DIR ($KERNEL_SOURCE) at $folder_rev"
        return 0
    fi
    if [ -n "${FOLDER_OC2_KERNEL_DIR:-}" ]; then
        require_kernel_at_pin
        return 0
    fi
    if [ "$fetch" = 1 ]; then
        fetch_kernel
        log "kernel: using $KERNEL_DIR ($KERNEL_SOURCE) at $folder_rev"
        return 0
    fi
    require_kernel_at_pin
}

link_kernel() {
    local link_path="$repo_root/project/.kernel"
    local rel_target=""
    local linked_abs=""
    rel_target=$(rel_path "$KERNEL_DIR" "$repo_root/project")
    symlink_replace "$rel_target" "$link_path"
    linked_abs=$(resolve_path "$link_path")
    if [ "$linked_abs" != "$KERNEL_DIR" ]; then
        die "project/.kernel does not resolve to the verified kernel ($linked_abs != $KERNEL_DIR)"
    fi
}

# ---------------------------------------------------------------------------
# Config editor (python3 stdlib only; strict, atomic, backup-first)
# ---------------------------------------------------------------------------

cfg_reset() {
    CFG_ACTION="install"
    CFG_CHECK=0
    CFG_LABEL="install"
    CFG_PATH=""
    CFG_PACKAGE=""
    CFG_BACKEND=""
    CFG_STATE_DIR=""
    CFG_PROFILE=""
    CFG_HANDOFF=""
    CFG_WAIT_MS=""
    CFG_WAIT_ANSWER=""
    CFG_SETTINGS_FILE=""
    CFG_CONTEXT_LIMIT=""
    CFG_REPLACE_NAME=""
    CFG_PREFIX=""
    CFG_BACKUP_SOURCE=""
}

config_editor() {
    env CFG_ACTION="$CFG_ACTION" CFG_CHECK="$CFG_CHECK" CFG_LABEL="$CFG_LABEL" CFG_PATH="$CFG_PATH" CFG_PACKAGE="$CFG_PACKAGE" CFG_BACKEND="$CFG_BACKEND" CFG_STATE_DIR="$CFG_STATE_DIR" CFG_PROFILE="$CFG_PROFILE" CFG_HANDOFF="$CFG_HANDOFF" CFG_WAIT_MS="$CFG_WAIT_MS" CFG_WAIT_ANSWER="$CFG_WAIT_ANSWER" CFG_SETTINGS_FILE="$CFG_SETTINGS_FILE" CFG_CONTEXT_LIMIT="$CFG_CONTEXT_LIMIT" CFG_REPLACE_NAME="$CFG_REPLACE_NAME" CFG_PREFIX="$CFG_PREFIX" CFG_BACKUP_SOURCE="$CFG_BACKUP_SOURCE" python3 - <<'PYEOF'
import copy
import json
import os
import shutil
import stat
import sys
import tempfile
from datetime import datetime


def fail(message):
    print("install.sh: config: " + message, file=sys.stderr)
    sys.exit(1)


def env(name):
    return os.environ.get(name, "")


path = env("CFG_PATH")
action = env("CFG_ACTION") or "install"
check_only = env("CFG_CHECK") == "1"
label = env("CFG_LABEL") or "install"
package_new = env("CFG_PACKAGE")
backend = env("CFG_BACKEND")
state_dir_value = env("CFG_STATE_DIR")
profile = env("CFG_PROFILE")
handoff = env("CFG_HANDOFF")
wait_ms = env("CFG_WAIT_MS")
wait_answer = env("CFG_WAIT_ANSWER")
settings_file = env("CFG_SETTINGS_FILE")
context_limit = env("CFG_CONTEXT_LIMIT")
replace_name = env("CFG_REPLACE_NAME")
prefix = env("CFG_PREFIX")
backup_source = env("CFG_BACKUP_SOURCE")

if not path:
    fail("config path is missing")
if not os.path.isabs(path):
    fail("config path must be absolute: " + path)
for flag_name, flag_value in (
    ("waitLimitMs", wait_ms),
    ("waitLimitAnswerTokens", wait_answer),
    ("contextLimit", context_limit),
):
    if flag_value and (not flag_value.isascii() or not flag_value.isdigit()):
        fail(flag_name + " must be a non-negative integer")
if settings_file and not os.path.isabs(settings_file):
    fail("settingsFile must be absolute before writing JSON: " + settings_file)
if action == "install":
    for field_name, field_value in (
        ("package", package_new),
        ("backend", backend),
        ("stateDir", state_dir_value),
    ):
        if not field_value:
            fail("missing " + field_name + " for the new plugins entry")
        if not os.path.isabs(field_value):
            fail(field_name + " must be absolute before writing JSON: " + field_value)


def detect_indent(text):
    lines = text.splitlines()
    for line in lines:
        if line.startswith("\t"):
            return "\t"
    for line in lines:
        stripped = line.lstrip(" ")
        if stripped and stripped != line:
            return " " * (len(line) - len(stripped))
    return "  "


def object_no_duplicates(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate key " + repr(key))
        result[key] = value
    return result


def reject_constant(value):
    raise ValueError("non-strict JSON constant " + value)


def load_strict(candidate):
    try:
        with open(candidate, "rb") as handle:
            raw = handle.read()
    except FileNotFoundError:
        return None, "", "  ", True, False
    except OSError as error:
        fail("cannot read " + candidate + ": " + str(error))
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as error:
        fail(candidate + " is not valid UTF-8: " + str(error))
    try:
        data = json.loads(text, object_pairs_hook=object_no_duplicates, parse_constant=reject_constant)
    except Exception as error:
        fail("invalid JSON in " + candidate + ": " + str(error))
    if not isinstance(data, dict):
        fail("top-level JSON in " + candidate + " must be an object")
    return data, text, detect_indent(text), text.endswith("\n"), True


def entry_package(entry):
    if isinstance(entry, str):
        return entry
    if isinstance(entry, dict):
        package = entry.get("package")
        if isinstance(package, str) and package:
            return package
        fail("plugins entry object has no string package: " + json.dumps(entry)[:200])
    fail("plugins entry must be a string or an object: " + repr(entry)[:200])


def to_int(flag_name, flag_value):
    if not flag_value:
        return None
    try:
        number = int(flag_value, 10)
    except ValueError:
        fail(flag_name + " must be a non-negative integer: " + flag_value)
    if number < 0:
        fail(flag_name + " must be a non-negative integer: " + flag_value)
    return number


def build_options(existing):
    if existing is None:
        options = {}
    elif isinstance(existing, dict):
        options = dict(existing)
    else:
        fail("existing plugin options must be an object")
    options["backend"] = backend
    options["stateDir"] = state_dir_value
    options["nativeCompaction"] = "off"
    if profile:
        options["profile"] = profile
    if handoff:
        options["handoff"] = handoff
    number = to_int("waitLimitMs", wait_ms)
    if number is not None:
        options["waitLimitMs"] = number
    number = to_int("waitLimitAnswerTokens", wait_answer)
    if number is not None:
        options["waitLimitAnswerTokens"] = number
    number = to_int("contextLimit", context_limit)
    if number is not None:
        options["contextLimit"] = number
    if settings_file:
        options["settingsFile"] = settings_file
    if "profile" in options and "settingsFile" in options:
        fail("plugin options must name a settings profile or a settings file, not both (profile and settingsFile are both set); refusing")
    return options


def make_entry(existing):
    if isinstance(existing, dict):
        entry = dict(existing)
        entry["package"] = package_new
        entry["options"] = build_options(entry.get("options"))
        return entry
    return {"package": package_new, "options": build_options(None)}


def make_backup(candidate, backup_label):
    stamp = datetime.now().strftime("%Y%m%dT%H%M%S")
    base = candidate + ".bak-" + backup_label + "-" + stamp
    dest = base
    counter = 1
    while os.path.lexists(dest):
        dest = base + "-" + str(counter)
        counter += 1
    shutil.copy2(candidate, dest)
    return dest


def fsync_dir(directory):
    try:
        fd = os.open(directory, os.O_RDONLY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    except OSError:
        pass


def write_bytes(raw):
    directory = os.path.dirname(path) or "."
    existed = os.path.lexists(path)
    previous_stat = os.stat(path) if existed else None
    backup = None
    if existed:
        backup = make_backup(path, label)
    fd, tmp = tempfile.mkstemp(prefix=".folder-oc2-", suffix=".tmp", dir=directory)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(raw)
            handle.flush()
            os.fsync(handle.fileno())
        if previous_stat is not None:
            os.chmod(tmp, stat.S_IMODE(previous_stat.st_mode))
            try:
                os.chown(tmp, previous_stat.st_uid, previous_stat.st_gid)
            except OSError:
                pass
        else:
            os.chmod(tmp, 0o644)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    fsync_dir(directory)
    return backup


def write_data(data, indent, trailing_newline):
    text = json.dumps(data, indent=indent, ensure_ascii=False, sort_keys=False)
    if trailing_newline:
        text += "\n"
    return write_bytes(text.encode("utf-8"))


if action == "restore":
    if not backup_source:
        fail("missing backup source for restore")
    _backup_data, backup_text, _bi, _bt, backup_existed = load_strict(backup_source)
    if not backup_existed:
        fail("backup not found: " + backup_source)
    if check_only:
        print("config: restore would replace " + path + " with " + backup_source)
        sys.exit(0)
    raw_backup = backup_text.encode("utf-8")
    current_raw = None
    if os.path.isfile(path):
        with open(path, "rb") as handle:
            current_raw = handle.read()
    if current_raw == raw_backup:
        print("backup=")
        print("changed=0")
        sys.exit(0)
    made = write_bytes(raw_backup)
    print("backup=" + (made or ""))
    print("changed=1")
    sys.exit(0)

data, _text, indent, trailing, existed = load_strict(path)
if data is None:
    data = {}
if "plugins" in data:
    plugins_value = data["plugins"]
    if not isinstance(plugins_value, list):
        fail('"plugins" in ' + path + " must be a list")
    plugins = plugins_value
else:
    plugins = []
for entry in plugins:
    entry_package(entry)

if action == "install":
    original_plugins = copy.deepcopy(plugins)
    had_plugins_key = "plugins" in data
    detail = ""
    def is_prefix_release_package(package):
        if not prefix:
            return False
        if os.path.isabs(package):
            normalised = os.path.normpath(package)
        else:
            normalised = os.path.normpath(os.path.join(os.path.dirname(path), package))
        root = os.path.normpath(prefix)
        return normalised.startswith(root + "/releases/") and normalised.endswith("/app/plugin")

    if replace_name:
        found = []
        for index, entry in enumerate(plugins):
            package = entry_package(entry)
            trimmed = package.rstrip("/")
            if (
                package == replace_name
                or trimmed == replace_name
                or trimmed.endswith("/" + replace_name)
            ):
                found.append(index)
        if len(found) == 0:
            fail('--replace-plugin "' + replace_name + '" matches no plugins entry; refusing to guess (no change made)')
        if len(found) > 1:
            fail('--replace-plugin "' + replace_name + '" is ambiguous: ' + str(len(found)) + ' plugins entries match; refusing to guess (no change made)')
        index = found[0]
        detail = "replace plugins[" + str(index) + "] (" + entry_package(plugins[index]) + ")"
        plugins[index] = make_entry(plugins[index])
    else:
        exact = [i for i, entry in enumerate(plugins) if entry_package(entry) == package_new]
        if len(exact) > 1:
            fail("ambiguous: " + str(len(exact)) + " plugins entries already use " + package_new + "; refusing to guess (no change made)")
        if exact:
            detail = "update plugins[" + str(exact[0]) + "]"
            plugins[exact[0]] = make_entry(plugins[exact[0]])
        else:
            same_prefix = [
                i for i, entry in enumerate(plugins)
                if is_prefix_release_package(entry_package(entry))
            ]
            if len(same_prefix) > 1:
                fail(
                    "ambiguous: "
                    + str(len(same_prefix))
                    + " plugins entries already point under "
                    + prefix
                    + "/releases/*/app/plugin; pass --replace-plugin to choose one"
                )
            if same_prefix:
                index = same_prefix[0]
                detail = "replace plugins[" + str(index) + "] (" + entry_package(plugins[index]) + ")"
                plugins[index] = make_entry(plugins[index])
            else:
                detail = "append new plugins entry"
                plugins.append(make_entry(None))
    data["plugins"] = plugins
    if check_only:
        print("config: ok " + path)
        print("config: would " + detail)
        print("config: package=" + package_new)
        print("config: backend=" + backend)
        print("config: stateDir=" + state_dir_value)
        sys.exit(0)
    if existed and had_plugins_key and plugins == original_plugins:
        print("backup=")
        print("changed=0")
        sys.exit(0)
    made = write_data(data, indent, trailing)
    print("backup=" + (made or ""))
    print("changed=1")
    sys.exit(0)

if action == "remove":
    def removable(package):
        if package_new and package == package_new:
            return True
        if prefix:
            if os.path.isabs(package):
                normalised = os.path.normpath(package)
            else:
                normalised = os.path.normpath(os.path.join(os.path.dirname(path), package))
            root = os.path.normpath(prefix)
            if normalised.startswith(root + "/releases/") and normalised.endswith("/app/plugin"):
                return True
        return False

    kept = []
    removed = 0
    for entry in plugins:
        if removable(entry_package(entry)):
            removed += 1
        else:
            kept.append(entry)
    if check_only:
        word = "entry" if removed == 1 else "entries"
        print("config: uninstall would remove " + str(removed) + " plugins " + word + " from " + path)
        sys.exit(0)
    if removed == 0:
        print("backup=")
        print("changed=0")
        sys.exit(0)
    data["plugins"] = kept
    made = write_data(data, indent, trailing)
    print("backup=" + (made or ""))
    print("changed=1")
    sys.exit(0)

fail("unknown config action: " + action)
PYEOF
}

editor_backup_of() {
    printf '%s\n' "$1" | awk -F= '/^backup=/{sub(/^backup=/,""); print; exit}'
}

# ---------------------------------------------------------------------------
# Layout assertion, binary probe, provenance sidecar, manifest
# ---------------------------------------------------------------------------

assert_layout() {
    python3 - "$1" <<'PYEOF'
import json
import os
import re
import sys

root = sys.argv[1]
required = [
    "plugin/index.ts",
    "package.json",
    "project/profiles/default.json",
    "project/settings-v3.json",
    "tools/checkpoint-signal.ts",
    "tools/auto-compress.ts",
    "tools/ledger-store.ts",
    "tools/ledger-adapter.ts",
    "tools/ledger-replacement.ts",
]
missing = [rel for rel in required if not os.path.isfile(os.path.join(root, rel))]
if missing:
    print("install.sh: layout: missing files under " + root + ": " + ", ".join(missing), file=sys.stderr)
    sys.exit(1)
for rel in ("project/profiles/default.json", "project/settings-v3.json"):
    try:
        with open(os.path.join(root, rel), encoding="utf-8") as handle:
            json.load(handle)
    except Exception as error:
        print("install.sh: layout: " + rel + " is not valid JSON: " + str(error), file=sys.stderr)
        sys.exit(1)

quote = chr(34) + chr(39)
pattern = re.compile(r"(?:from|import)\s*[" + quote + r"](\.[^" + quote + r"]+)[" + quote + r"]")
seen = set()
queue = [os.path.join(root, "plugin", "index.ts")]
while queue:
    current = os.path.normpath(queue.pop())
    if current in seen:
        continue
    seen.add(current)
    try:
        with open(current, encoding="utf-8") as handle:
            text = handle.read()
    except OSError as error:
        print("install.sh: layout: cannot read " + current + ": " + str(error), file=sys.stderr)
        sys.exit(1)
    for spec in pattern.findall(text):
        candidate = os.path.normpath(os.path.join(os.path.dirname(current), spec))
        if candidate.endswith(".ts"):
            options = [candidate]
        else:
            options = [candidate + ".ts", os.path.join(candidate, "index.ts"), candidate]
        found = ""
        for option in options:
            if os.path.isfile(option):
                found = option
                break
        if not found:
            print(
                "install.sh: layout: unresolved import " + spec + " in " + os.path.relpath(current, root),
                file=sys.stderr,
            )
            sys.exit(1)
        queue.append(found)
print("install.sh: layout ok: " + root + " (" + str(len(seen)) + " reachable files)")
PYEOF
}

probe_binary() {
    # $1 = executable, $2 = settings file for --print-settings or empty.
    # Preferred probe: --print-settings against a settings file (the real
    # daemon exits 0 with one JSON line and touches no state). Fallback:
    # bare invocation (the real daemon exits 2 asking for --settings).
    # Exec-format / loader failures (OSError, 126/127, loader text) fail;
    # any other exit proves the file executed on this target.
    python3 - "$1" "$2" <<'PYEOF'
import json
import os
import subprocess
import sys

exe = sys.argv[1]
settings = sys.argv[2] if len(sys.argv) > 2 else ""
args = [exe]
mode = "bare"
if settings and os.path.isfile(settings):
    args = [exe, "--print-settings", "--settings", settings]
    mode = "print-settings"
try:
    proc = subprocess.run(
        args,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=5,
    )
except OSError as error:
    print("install.sh: binary probe failed: cannot execute " + exe + ": " + str(error), file=sys.stderr)
    sys.exit(1)
except subprocess.TimeoutExpired:
    print("install.sh: binary probe ok: " + exe + " started and kept running (" + mode + "); treating as executed", file=sys.stderr)
    sys.exit(0)
out = (proc.stdout + proc.stderr).decode("utf-8", "replace")
needles = [
    "Exec format error",
    "cannot execute binary file",
    "error while loading shared libraries",
    "Bad CPU type",
]
for needle in needles:
    if needle in out:
        print(
            "install.sh: binary probe failed: "
            + exe
            + " does not execute on this target ("
            + mode
            + ", rc="
            + str(proc.returncode)
            + "): "
            + out.strip()[:300],
            file=sys.stderr,
        )
        sys.exit(1)
if proc.returncode in (126, 127):
    print(
        "install.sh: binary probe failed: "
        + exe
        + " exited "
        + str(proc.returncode)
        + " ("
        + mode
        + "): "
        + out.strip()[:300],
        file=sys.stderr,
    )
    sys.exit(1)
note = ""
if mode == "print-settings" and proc.returncode == 0:
    try:
        parsed = json.loads(proc.stdout.decode("utf-8", "replace"))
        if isinstance(parsed, dict):
            note = "settings JSON ok"
        else:
            note = "settings output parsed but is not an object"
    except Exception:
        note = "exit 0 without settings JSON (non-daemon executable?)"
suffix = (" - " + note) if note else ""
print(
    "install.sh: binary probe ok: " + exe + " (" + mode + ", rc=" + str(proc.returncode) + ")" + suffix,
    file=sys.stderr,
)
sys.exit(0)
PYEOF
}

assess_sidecar() {
    # $1 binary path, $2 folder-oc2 sha, $3 folder rev, $4 binary sha256.
    # Prints one JSON line of safe, extracted facts (never the raw sidecar).
    python3 - "$1" "$2" "$3" "$4" "${5:-}" <<'PYEOF'
import json
import os
import sys

binary_path = sys.argv[1]
oc2_sha = sys.argv[2]
folder_rev = sys.argv[3]
expected_sha = sys.argv[4]
expected_target = sys.argv[5] if len(sys.argv) > 5 else ""
sidecar = binary_path + ".provenance.json"

result = {
    "present": "false",
    "parse_error": "false",
    "binary_sha256_matches": "unknown",
    "folder_oc2_sha_matches": "unknown",
    "folder_rev_matches": "unknown",
    "kernel_head_observed": "",
    "kernel_head_matches": "unknown",
    "kernel_verified_field": "absent",
    "target_triple": "",
    "target_triple_matches": "unknown",
    "qualifies": "false",
}
if os.path.isfile(sidecar):
    result["present"] = "true"
    try:
        with open(sidecar, encoding="utf-8") as handle:
            data = json.load(handle)
        if not isinstance(data, dict):
            raise ValueError("sidecar is not an object")
    except Exception:
        result["parse_error"] = "true"
        print(json.dumps(result, sort_keys=True))
        sys.exit(0)

    def compare(key, expected):
        value = data.get(key)
        if not isinstance(value, str) or not value:
            return "unknown"
        return "true" if value.lower() == expected.lower() else "false"

    result["binary_sha256_matches"] = compare("binary_sha256", expected_sha)
    result["folder_oc2_sha_matches"] = compare("folder_oc2_sha", oc2_sha)
    result["folder_rev_matches"] = compare("folder_rev", folder_rev)
    kernel_head = data.get("kernel_head_observed", "")
    if isinstance(kernel_head, str):
        result["kernel_head_observed"] = kernel_head
        if kernel_head:
            result["kernel_head_matches"] = "true" if kernel_head.lower() == folder_rev.lower() else "false"
    verified_field = data.get("kernel_verified", "absent")
    if verified_field is True:
        result["kernel_verified_field"] = "true"
    elif verified_field is False:
        result["kernel_verified_field"] = "false"
    def norm_arch(value):
        if value in ("x86_64", "amd64"):
            return "x86_64"
        if value in ("aarch64", "arm64"):
            return "arm64"
        return value

    def parse_os_arch(value):
        low = value.lower()
        parts = low.split("-")
        # rustc target triple: <arch>-<vendor>-<os>[-<env>]
        if len(parts) >= 3:
            arch = norm_arch(parts[0])
            rest = parts[1:]
            if "linux" in rest:
                return ("linux", arch, True)
            if "darwin" in rest:
                return ("darwin", arch, True)
            return ("", arch, True)
        # uname fallback: <OS>-<arch> (e.g. Linux-x86_64, Darwin-arm64)
        if len(parts) == 2:
            os_name = parts[0]
            if os_name in ("linux", "darwin"):
                return (os_name, norm_arch(parts[1]), False)
        return ("", "", False)

    def targets_match(sidecar_val, expected_val):
        if sidecar_val.lower() == expected_val.lower():
            return True
        s_os, s_arch, s_is_triple = parse_os_arch(sidecar_val)
        e_os, e_arch, e_is_triple = parse_os_arch(expected_val)
        # Only fall back to (os, arch) matching when at least one side is a
        # uname-style target (i.e. rustc is unavailable on the host). When both
        # sides are rustc triples, require an exact match.
        if (not s_is_triple or not e_is_triple) and s_os and s_arch and s_os == e_os and s_arch == e_arch:
            return True
        return False

    target = data.get("target_triple", "")
    if isinstance(target, str):
        result["target_triple"] = target
        if target and expected_target:
            result["target_triple_matches"] = (
                "true" if targets_match(target, expected_target) else "false"
            )
    if (
        result["binary_sha256_matches"] == "true"
        and result["folder_oc2_sha_matches"] == "true"
        and result["folder_rev_matches"] == "true"
        and result["kernel_head_matches"] == "true"
        and result["target_triple_matches"] == "true"
        and result["kernel_verified_field"] == "true"
    ):
        result["qualifies"] = "true"
print(json.dumps(result, sort_keys=True))
PYEOF
}

sc_get() {
    python3 -c 'import json,sys; d=json.loads(sys.argv[1]); v=d.get(sys.argv[2],""); print("" if v is None else v)' "$sidecar_json" "$1"
}

assess_binary_sidecar() {
    # Sets sc_* globals from a <binary>.provenance.json sidecar, if any.
    sc_present="false"
    sc_binary_matches="unknown"
    sc_oc2_matches="unknown"
    sc_rev_matches="unknown"
    sc_kernel_head=""
    sc_kernel_head_matches="unknown"
    sc_kernel_verified_field="absent"
    sc_target=""
    sc_target_matches="unknown"
    sc_parse_error="false"
    sc_qualifies="false"
    sidecar_json=""
    if [ ! -f "$source_binary.provenance.json" ]; then
        return 0
    fi
    sidecar_json=$(assess_sidecar "$source_binary" "$oc2_sha" "$folder_rev" "$source_binary_sha" "$(detect_target)") || sidecar_json=""
    if [ -z "$sidecar_json" ]; then
        return 0
    fi
    local tmp_value=""
    tmp_value=$(sc_get present) && sc_present="$tmp_value"
    tmp_value=$(sc_get binary_sha256_matches) && sc_binary_matches="$tmp_value"
    tmp_value=$(sc_get folder_oc2_sha_matches) && sc_oc2_matches="$tmp_value"
    tmp_value=$(sc_get folder_rev_matches) && sc_rev_matches="$tmp_value"
    tmp_value=$(sc_get kernel_head_observed) && sc_kernel_head="$tmp_value"
    tmp_value=$(sc_get kernel_head_matches) && sc_kernel_head_matches="$tmp_value"
    tmp_value=$(sc_get kernel_verified_field) && sc_kernel_verified_field="$tmp_value"
    tmp_value=$(sc_get target_triple) && sc_target="$tmp_value"
    tmp_value=$(sc_get target_triple_matches) && sc_target_matches="$tmp_value"
    tmp_value=$(sc_get parse_error) && sc_parse_error="$tmp_value"
    tmp_value=$(sc_get qualifies) && sc_qualifies="$tmp_value"
    return 0
}

detect_target() {
    local detected=""
    if command -v rustc >/dev/null 2>&1; then
        detected=$(rustc -vV 2>/dev/null | awk '/^host:/{print $2; exit}')
        if [ -n "$detected" ]; then
            printf '%s' "$detected"
            return 0
        fi
    fi
    printf '%s-%s' "$(uname -s)" "$(uname -m)"
}

write_manifest() {
    # $1 dest, $2 dest2 (may be empty), $3 binary sha256, $4 target, $5 timestamp
    env M_VERSION="$version" M_OC2_SHA="$oc2_sha" M_FOLDER_REV="$folder_rev" M_KERNEL_VERIFIED="$kernel_verified" M_KERNEL_DIR="$KERNEL_DIR" M_BINARY_SOURCE="$binary_source" M_BUILT_BY_INSTALLER="$installer_built" M_EXPLICIT_ATTESTATION="$explicit_attestation" M_SOURCE_DIRTY="$source_dirty" M_PROFILE_INPUT="$profile_input" M_SIDECAR_PRESENT="$sc_present" M_SIDECAR_BINARY_MATCHES="$sc_binary_matches" M_SIDECAR_OC2_MATCHES="$sc_oc2_matches" M_SIDECAR_REV_MATCHES="$sc_rev_matches" M_SIDECAR_KERNEL_HEAD="$sc_kernel_head" M_SIDECAR_KERNEL_HEAD_MATCHES="$sc_kernel_head_matches" M_SIDECAR_KERNEL_VERIFIED_FIELD="$sc_kernel_verified_field" M_SIDECAR_TARGET="$sc_target" M_SIDECAR_TARGET_MATCHES="$sc_target_matches" M_SIDECAR_PARSE_ERROR="$sc_parse_error" python3 - "$1" "$2" "$3" "$4" "$5" <<'PYEOF'
import json
import os
import sys


def env_or_none(name):
    value = os.environ.get(name, "")
    return value if value else None


def tri_state(name):
    value = os.environ.get(name, "")
    if value == "true":
        return True
    if value == "false":
        return False
    return None


profile_value = os.environ.get("M_PROFILE_INPUT", "") or "default"
data = {
    "version": os.environ.get("M_VERSION", ""),
    "folder_oc2_sha": os.environ.get("M_OC2_SHA", ""),
    "folder_rev": os.environ.get("M_FOLDER_REV", ""),
    "binary_sha256": sys.argv[3],
    "target": sys.argv[4],
    "kernel_verified": os.environ.get("M_KERNEL_VERIFIED", "") == "true",
    "kernel_dir": env_or_none("M_KERNEL_DIR"),
    "binary_source": os.environ.get("M_BINARY_SOURCE", ""),
    "built_by_installer": os.environ.get("M_BUILT_BY_INSTALLER", "") == "true",
    "explicit_attestation": os.environ.get("M_EXPLICIT_ATTESTATION", "") == "true",
    "source_dirty": os.environ.get("M_SOURCE_DIRTY", "") == "true",
    "profile": profile_value,
    "installed_at": sys.argv[5],
    "provenance": {
        "sidecar_present": os.environ.get("M_SIDECAR_PRESENT", "") == "true",
        "sidecar_parse_error": os.environ.get("M_SIDECAR_PARSE_ERROR", "") == "true",
        "sidecar_binary_sha256_matches": tri_state("M_SIDECAR_BINARY_MATCHES"),
        "sidecar_folder_oc2_sha_matches": tri_state("M_SIDECAR_OC2_MATCHES"),
        "sidecar_folder_rev_matches": tri_state("M_SIDECAR_REV_MATCHES"),
        "sidecar_kernel_head_observed": env_or_none("M_SIDECAR_KERNEL_HEAD"),
        "sidecar_kernel_head_matches": tri_state("M_SIDECAR_KERNEL_HEAD_MATCHES"),
        "sidecar_kernel_verified_field": tri_state("M_SIDECAR_KERNEL_VERIFIED_FIELD"),
        "sidecar_target_triple": env_or_none("M_SIDECAR_TARGET"),
        "sidecar_target_triple_matches": tri_state("M_SIDECAR_TARGET_MATCHES"),
    },
}
text = json.dumps(data, indent=2, sort_keys=False) + "\n"
for dest in sys.argv[1:3]:
    if dest:
        with open(dest, "w", encoding="utf-8") as handle:
            handle.write(text)
PYEOF
}

# ---------------------------------------------------------------------------
# Release pointer handling
# ---------------------------------------------------------------------------

record_previous_from_current() {
    if [ -L "$prefix_abs/current" ]; then
        local old_raw=""
        old_raw=$(link_target "$prefix_abs/current")
        symlink_replace "$old_raw" "$prefix_abs/previous"
        return 0
    fi
    if [ -e "$prefix_abs/current" ]; then
        die "prefix/current exists and is not a symlink: $prefix_abs/current (refusing)"
    fi
    return 0
}

switch_current_to() {
    local rel_target=""
    record_previous_from_current
    rel_target=$(rel_path "$1" "$prefix_abs")
    symlink_replace "$rel_target" "$prefix_abs/current"
}

restore_current_pointer() {
    local prev_raw=""
    if [ -L "$prefix_abs/previous" ]; then
        prev_raw=$(link_target "$prefix_abs/previous")
        symlink_replace "$prev_raw" "$prefix_abs/current"
    elif [ -L "$prefix_abs/current" ]; then
        python3 -c 'import os,sys; os.unlink(sys.argv[1])' "$prefix_abs/current"
    fi
}

# ---------------------------------------------------------------------------
# Install
# ---------------------------------------------------------------------------

set_install_cfg() {
    # $1 check flag, $2 package, $3 backend
    cfg_reset
    CFG_ACTION="install"
    CFG_CHECK="$1"
    CFG_LABEL="install"
    CFG_PATH="$config_abs"
    CFG_PACKAGE="$2"
    CFG_BACKEND="$3"
    CFG_STATE_DIR="$state_abs"
    CFG_PROFILE="$profile_input"
    CFG_HANDOFF="$handoff_input"
    CFG_WAIT_MS="$wait_ms_input"
    CFG_WAIT_ANSWER="$wait_answer_input"
    CFG_SETTINGS_FILE="$settings_file_abs"
    CFG_CONTEXT_LIMIT="$context_limit_input"
    CFG_REPLACE_NAME="$replace_plugin"
    CFG_PREFIX="$prefix_abs"
    CFG_BACKUP_SOURCE=""
}

apply_config_install() {
    # $1 package, $2 backend. Returns editor stdout via globals.
    local editor_out=""
    set_install_cfg 0 "$1" "$2"
    if ! editor_out=$(config_editor); then
        return 1
    fi
    editor_backup_value=$(editor_backup_of "$editor_out")
    return 0
}
editor_backup_value=""

do_pin_existing() {
    local pinned_name="$1"
    local final_release=""
    local pinned_binary=""
    case "$pinned_name" in
        ''|.*|*..*|*[!A-Za-z0-9._-]*)
            die "invalid pinned release name: $pinned_name"
            ;;
    esac
    require_python
    resolve_repo_root
    resolve_install_paths
    guard_all_paths
    darwin_guard "$repo_root" "install.sh location"
    final_release="$prefix_abs/releases/$pinned_name"
    darwin_guard "$final_release" "--pin-release"
    if [ ! -d "$final_release" ]; then
        die "pinned release does not exist: $final_release"
    fi
    assert_layout "$final_release/app" || die "pinned release layout check failed: $final_release"
    pinned_binary="$final_release/bin/folder-oc2d"
    if [ ! -f "$pinned_binary" ]; then
        die "pinned release has no binary at bin/folder-oc2d: $pinned_binary"
    fi
    probe_binary "$pinned_binary" "$final_release/app/project/profiles/default.json" || die "binary execution check failed for pinned release binary: $pinned_binary"
    set_install_cfg 1 "$final_release/app/plugin" "$pinned_binary"
    config_editor
    if [ "$dry_run" = 1 ]; then
        log "dry-run: would ensure $state_abs (mode 0700), switch $prefix_abs/current to $final_release, and patch $config_abs (backup .bak-install-<timestamp>)"
        log "dry-run: package=$final_release/app/plugin backend=$pinned_binary stateDir=$state_abs"
        log "dry-run: no files were changed"
        return 0
    fi
    mkdir -p "$state_abs"
    chmod 700 "$state_abs"
    switch_current_to "$final_release"
    if ! apply_config_install "$final_release/app/plugin" "$pinned_binary"; then
        warn "config update failed; restoring previous current pointer"
        restore_current_pointer
        die "config update failed for pinned release $pinned_name; current pointer restored where a previous release existed"
    fi
    log "pinned existing release $pinned_name"
    log "package: $final_release/app/plugin"
    log "backend: $pinned_binary"
    log "stateDir: $state_abs"
    if [ -n "$editor_backup_value" ]; then
        log "config backup: $editor_backup_value"
    fi
    log "restart your OpenCode host to load the plugin (the installer does not restart or kill anything)"
}

do_install() {
    require_python
    resolve_repo_root
    resolve_install_paths
    guard_all_paths
    if [ -n "$source_input" ]; then
        darwin_guard "$repo_root" "--source"
    else
        darwin_guard "$repo_root" "install.sh location"
    fi
    load_source_facts

    local release_name="$version-$oc2_sha"
    local final_release="$prefix_abs/releases/$release_name"
    local package_path="$final_release/app/plugin"
    local backend_path="$final_release/bin/folder-oc2d"

    if [ "$pin_release" = 1 ] && [ -z "$pin_value" ] && [ -d "$final_release" ]; then
        log "pin-release: release $release_name already exists; pointing config at it instead of overwriting"
        do_pin_existing "$release_name"
        return 0
    fi
    if [ -e "$final_release" ] || [ -L "$final_release" ]; then
        die "release already exists, refusing to overwrite: $final_release (use --pin-release $release_name to reuse it)"
    fi

    # Preflight the config (strict parse + replace matching) before any
    # build, clone or copy, so a bad config fails with nothing changed.
    set_install_cfg 1 "$package_path" "$backend_path"
    config_editor

    # Decide provenance attestation up front.
    explicit_attestation="false"
    if [ "$kernel_verified_flag" = 1 ]; then
        explicit_attestation="true"
    fi
    if [ -n "${FOLDER_OC2_KERNEL_VERIFIED:-}" ] && [ "${FOLDER_OC2_KERNEL_VERIFIED:-}" != "0" ]; then
        explicit_attestation="true"
    fi
    if [ -n "${FOLDER_OC2_BUILD_PROVENANCE:-}" ]; then
        explicit_attestation="true"
    fi

    installer_built="false"
    binary_source=""
    source_binary=""
    local planned_build=0
    if [ -n "$binary_abs" ]; then
        if [ ! -f "$binary_abs" ]; then
            die "--binary is not a regular file: $binary_abs"
        fi
        source_binary="$binary_abs"
        binary_source="supplied --binary"
    elif [ -f "$repo_root/project/target/release/folder-oc2d" ]; then
        source_binary="$repo_root/project/target/release/folder-oc2d"
        binary_source="existing release build"
    elif [ -f "$repo_root/project/target/debug/folder-oc2d" ]; then
        source_binary="$repo_root/project/target/debug/folder-oc2d"
        binary_source="existing debug build"
    else
        binary_source="built by installer"
    fi

    local source_settings="$repo_root/project/profiles/default.json"
    if [ -n "$source_binary" ]; then
        if [ -n "${FOLDER_OC2_KERNEL_DIR:-}" ]; then
            require_kernel_at_pin
            log "kernel: $KERNEL_DIR ($KERNEL_SOURCE) at $folder_rev (explicit environment)"
        elif find_kernel_at_pin; then
            log "kernel: found $KERNEL_DIR ($KERNEL_SOURCE) at $folder_rev (advisory for a supplied binary)"
        else
            warn "no kernel checkout at pinned revision $folder_rev found; continuing with a supplied binary (kernel_verified will be false without explicit provenance)"
        fi
        probe_binary "$source_binary" "$source_settings" || die "binary execution check failed: $source_binary"
    else
        check_kernel_link_path
        if [ "$dry_run" = 1 ]; then
            acquire_kernel_for_build
            log "dry-run: would link project/.kernel to $KERNEL_DIR and run: cargo build --release --manifest-path project/Cargo.toml"
            log "dry-run: would probe project/target/release/folder-oc2d with --print-settings before packaging"
            source_binary="$repo_root/project/target/release/folder-oc2d"
            planned_build=1
        else
            acquire_kernel_for_build
            if ! command -v cargo >/dev/null 2>&1; then
                die "cargo was not found in PATH and no usable binary exists; build out of band and pass --binary <path>, or install cargo"
            fi
            link_kernel
            if [ "$allow_dirty" = 1 ]; then
                export FOLDER_OC2_ALLOW_DIRTY=1
            fi
            ( cd "$repo_root" && FOLDER_OC2_KERNEL_DIR="$KERNEL_DIR" cargo build --release --manifest-path project/Cargo.toml )
            source_binary="$repo_root/project/target/release/folder-oc2d"
            if [ ! -f "$source_binary" ]; then
                die "cargo build finished but the binary is missing: $source_binary"
            fi
            installer_built="true"
            probe_binary "$source_binary" "$source_settings" || die "binary execution check failed for the freshly built binary: $source_binary"
        fi
    fi

    # Provenance sidecar assessment for externally supplied binaries.
    source_binary_sha=""
    if [ "$installer_built" != "true" ] && [ -n "$source_binary" ] && [ -f "$source_binary" ]; then
        source_binary_sha=$(sha256_of "$source_binary")
        assess_binary_sidecar
    fi
    kernel_verified="false"
    if [ "$installer_built" = "true" ]; then
        kernel_verified="true"
    elif [ "$explicit_attestation" = "true" ]; then
        kernel_verified="true"
    elif [ "$sc_qualifies" = "true" ]; then
        kernel_verified="true"
    fi

    if [ "$dry_run" = 1 ]; then
        assert_layout "$repo_root" || die "source layout check failed"
        if [ "$planned_build" = 1 ]; then
            log "dry-run: manifest kernel_verified would be true (built here after the pin check)"
        else
            log "dry-run: manifest kernel_verified would be $kernel_verified (binary source: $binary_source)"
        fi
        log "dry-run: would create $prefix_abs/releases and $state_abs (mode 0700)"
        log "dry-run: would stage release $release_name at $final_release, copy plugin/, tools/, package.json, profiles and settings, place bin/folder-oc2d, write manifest.json, assert the layout, then switch current and patch $config_abs (backup .bak-install-<timestamp>)"
        log "dry-run: package=$package_path backend=$backend_path stateDir=$state_abs"
        if [ "$pin_release" = 1 ]; then
            log "dry-run: release pinned to $release_name"
        fi
        log "dry-run: no files were changed"
        return 0
    fi

    mkdir -p "$prefix_abs/releases"
    mkdir -p "$state_abs"
    chmod 700 "$state_abs"

    local staging_dir=""
    staging_dir=$(mktemp -d "$prefix_abs/releases/.staging.XXXXXX")
    STAGING_DIR="$staging_dir"
    chmod 755 "$staging_dir"
    mkdir -p "$staging_dir/app/plugin" "$staging_dir/app/tools" "$staging_dir/app/project/profiles" "$staging_dir/bin"
    cp -R "$repo_root/plugin/." "$staging_dir/app/plugin/"
    cp -R "$repo_root/tools/." "$staging_dir/app/tools/"
    cp "$repo_root/project/profiles/default.json" "$staging_dir/app/project/profiles/default.json"
    cp "$repo_root/project/settings-v3.json" "$staging_dir/app/project/settings-v3.json"
    cp "$repo_root/package.json" "$staging_dir/app/package.json"
    cp "$source_binary" "$staging_dir/bin/folder-oc2d"
    chmod 755 "$staging_dir/bin/folder-oc2d"

    probe_binary "$staging_dir/bin/folder-oc2d" "$staging_dir/app/project/profiles/default.json" || die "staged binary execution check failed: $staging_dir/bin/folder-oc2d"
    local staged_sha=""
    staged_sha=$(sha256_of "$staging_dir/bin/folder-oc2d")
    local target_triple=""
    target_triple=$(detect_target)
    installed_at=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
    write_manifest "$staging_dir/manifest.json" "$staging_dir/app/manifest.json" "$staged_sha" "$target_triple" "$installed_at"
    assert_layout "$staging_dir/app" || die "post-copy layout assertion failed; release was not published"

    if [ -e "$final_release" ] || [ -L "$final_release" ]; then
        die "release appeared during install, refusing to overwrite: $final_release"
    fi
    mv "$staging_dir" "$final_release"
    STAGING_DIR=""

    assert_layout "$final_release/app" || die "post-install layout assertion failed for $final_release (current pointer was not switched)"
    if [ ! -x "$final_release/bin/folder-oc2d" ]; then
        die "post-install check failed: packaged binary is not executable: $final_release/bin/folder-oc2d (current pointer was not switched)"
    fi

    switch_current_to "$final_release"

    if ! apply_config_install "$package_path" "$backend_path"; then
        warn "config update failed; restoring the previous current pointer"
        restore_current_pointer
        die "config update failed after publishing $final_release; fix the config and re-run with --pin-release $release_name to finish pointing it at this release"
    fi

    log "installed release $release_name"
    log "package: $package_path"
    log "backend: $backend_path"
    log "stateDir: $state_abs"
    if [ -n "$editor_backup_value" ]; then
        log "config backup: $editor_backup_value"
    fi
    log "manifest: $final_release/manifest.json"
    log "restart your OpenCode host to load the plugin (the installer does not restart or kill anything)"
}

# ---------------------------------------------------------------------------
# Uninstall / rollback
# ---------------------------------------------------------------------------

latest_config_backup() {
    python3 -c 'import glob,os,sys; items=[p for p in glob.glob(glob.escape(sys.argv[1])+".bak-*") if os.path.isfile(p)]; items.sort(key=lambda p: (os.path.getmtime(p), p)); print(items[-1] if items else "")' "$config_abs"
}

newest_other_release() {
    python3 - "$prefix_abs" "$1" <<'PYEOF'
import os
import sys

prefix = sys.argv[1]
current = sys.argv[2]
base = os.path.join(prefix, "releases")
best = ""
best_mtime = -1.0
if os.path.isdir(base):
    for name in os.listdir(base):
        if name.startswith(".staging"):
            continue
        candidate = os.path.join(base, name)
        if not os.path.isdir(candidate):
            continue
        resolved = os.path.realpath(candidate)
        if resolved == current:
            continue
        mtime = os.path.getmtime(candidate)
        if mtime > best_mtime:
            best_mtime = mtime
            best = resolved
print(best)
PYEOF
}

do_uninstall() {
    require_python
    resolve_install_paths
    guard_all_paths

    local guess_package=""
    local current_raw=""
    local current_abs=""
    if [ -L "$prefix_abs/current" ]; then
        current_raw=$(link_target "$prefix_abs/current")
        current_abs=$(resolve_link_from_prefix "$current_raw")
        guess_package="$current_abs/app/plugin"
    else
        guess_package="$prefix_abs/current/app/plugin"
    fi

    cfg_reset
    CFG_ACTION="remove"
    CFG_CHECK=1
    CFG_LABEL="uninstall"
    CFG_PATH="$config_abs"
    CFG_PACKAGE="$guess_package"
    CFG_PREFIX="$prefix_abs"
    config_editor

    local releases_dir="$prefix_abs/releases"
    if [ "$prefix_abs" = "/" ]; then
        die "refusing to uninstall with --prefix /"
    fi
    case "$releases_dir" in
        "$prefix_abs"/releases) ;;
        *) die "internal safety check failed for releases path: $releases_dir" ;;
    esac

    if [ "$dry_run" = 1 ]; then
        log "dry-run: would remove this installer's plugins entries from $config_abs (backup .bak-uninstall-<timestamp>)"
        log "dry-run: would remove $prefix_abs/current and $prefix_abs/previous and delete $releases_dir"
        if [ "$purge_state" = 1 ]; then
            log "dry-run: would also delete the state directory $state_abs"
        else
            log "dry-run: would keep the state directory $state_abs (pass --purge-state to delete it)"
        fi
        log "dry-run: no files were changed"
        return 0
    fi

    cfg_reset
    CFG_ACTION="remove"
    CFG_CHECK=0
    CFG_LABEL="uninstall"
    CFG_PATH="$config_abs"
    CFG_PACKAGE="$guess_package"
    CFG_PREFIX="$prefix_abs"
    local editor_out=""
    if ! editor_out=$(config_editor); then
        die "config update failed; no installer files were removed"
    fi
    editor_backup_value=$(editor_backup_of "$editor_out")

    if [ -L "$prefix_abs/current" ]; then
        rm -f "$prefix_abs/current"
    fi
    if [ -L "$prefix_abs/previous" ]; then
        rm -f "$prefix_abs/previous"
    fi
    if [ -d "$releases_dir" ]; then
        rm -rf "$releases_dir"
    fi

    if [ "$purge_state" = 1 ]; then
        if [ -z "$state_abs" ] || [ "$state_abs" = "/" ] || [ "$state_abs" = "$prefix_abs" ]; then
            die "refusing to purge an unsafe state path: $state_abs"
        fi
        case "$prefix_abs" in
            "$state_abs"/*)
                die "refusing to purge a state directory that contains the prefix: $state_abs"
                ;;
        esac
        if [ -e "$state_abs" ] || [ -L "$state_abs" ]; then
            rm -rf "$state_abs"
            log "purged state directory: $state_abs"
        fi
    else
        log "state kept at $state_abs (pass --purge-state to delete it)"
    fi

    python3 -c 'import os,sys
try:
    os.rmdir(sys.argv[1])
except OSError:
    pass' "$prefix_abs"

    if [ -n "$editor_backup_value" ]; then
        log "config backup: $editor_backup_value"
    fi
    log "uninstalled from $prefix_abs (config entries removed under backup, releases deleted)"
}

do_rollback() {
    require_python
    resolve_install_paths
    guard_all_paths

    local latest_backup=""
    latest_backup=$(latest_config_backup)
    if [ -z "$latest_backup" ]; then
        die "no config backup found matching $config_abs.bak-*; nothing changed"
    fi

    local prev_abs=""
    local cur_abs=""
    local raw_link=""
    if [ -L "$prefix_abs/previous" ]; then
        raw_link=$(link_target "$prefix_abs/previous")
        prev_abs=$(resolve_link_from_prefix "$raw_link")
    fi
    if [ -L "$prefix_abs/current" ]; then
        raw_link=$(link_target "$prefix_abs/current")
        cur_abs=$(resolve_link_from_prefix "$raw_link")
    fi
    if [ -z "$prev_abs" ] || [ ! -d "$prev_abs" ]; then
        prev_abs=$(newest_other_release "$cur_abs")
    fi
    if [ -n "$cur_abs" ] && [ "$prev_abs" = "$cur_abs" ]; then
        prev_abs=""
    fi
    if [ -z "$prev_abs" ] || [ ! -d "$prev_abs" ]; then
        warn "no previous release found under $prefix_abs/releases; rollback will restore the config backup only and leave the release pointer unchanged"
        prev_abs=""
    else
        assert_layout "$prev_abs/app" || die "previous release layout check failed; nothing changed"
    fi

    cfg_reset
    CFG_ACTION="restore"
    CFG_CHECK=1
    CFG_LABEL="rollback"
    CFG_PATH="$config_abs"
    CFG_BACKUP_SOURCE="$latest_backup"
    config_editor

    if [ "$dry_run" = 1 ]; then
        log "dry-run: would restore $config_abs from $latest_backup (keeping a .bak-rollback-<timestamp> of the current config)"
        if [ -n "$prev_abs" ]; then
            log "dry-run: would switch $prefix_abs/current back to $prev_abs"
        else
            log "dry-run: no previous release exists; would leave $prefix_abs/current unchanged"
        fi
        log "dry-run: no files were changed"
        return 0
    fi

    cfg_reset
    CFG_ACTION="restore"
    CFG_CHECK=0
    CFG_LABEL="rollback"
    CFG_PATH="$config_abs"
    CFG_BACKUP_SOURCE="$latest_backup"
    local editor_out=""
    if ! editor_out=$(config_editor); then
        die "config restore failed; release pointers were not changed"
    fi
    editor_backup_value=$(editor_backup_of "$editor_out")

    if [ -n "$prev_abs" ]; then
        local prev_rel=""
        prev_rel=$(rel_path "$prev_abs" "$prefix_abs")
        symlink_replace "$prev_rel" "$prefix_abs/current"
        if [ -n "$cur_abs" ]; then
            local cur_rel=""
            cur_rel=$(rel_path "$cur_abs" "$prefix_abs")
            symlink_replace "$cur_rel" "$prefix_abs/previous"
        elif [ -L "$prefix_abs/previous" ]; then
            rm -f "$prefix_abs/previous"
        fi
    fi

    if [ -n "$editor_backup_value" ]; then
        log "config backup before restore: $editor_backup_value"
    fi
    log "rolled back: config restored from $latest_backup"
    if [ -n "$prev_abs" ]; then
        log "rolled back: current now points at $prev_abs"
    else
        log "rolled back: no previous release existed; release pointer left unchanged"
    fi
    log "restart your OpenCode host to load the rolled-back plugin (the installer does not restart or kill anything)"
}

# ---------------------------------------------------------------------------
# Argument parsing
# ---------------------------------------------------------------------------

while [ "$#" -gt 0 ]; do
    case "$1" in
        --help|-h)
            usage
            exit 0
            ;;
        --dry-run)
            dry_run=1
            shift
            ;;
        --uninstall)
            mode="uninstall"
            uninstall_seen=1
            shift
            ;;
        --rollback)
            mode="rollback"
            rollback_seen=1
            shift
            ;;
        --purge-state)
            purge_state=1
            shift
            ;;
        --allow-dirty)
            allow_dirty=1
            shift
            ;;
        --fetch)
            fetch=1
            shift
            ;;
        --kernel-verified)
            kernel_verified_flag=1
            shift
            ;;
        --pin-release)
            pin_release=1
            if [ "$#" -ge 2 ]; then
                case "$2" in
                    -*) ;;
                    *)
                        pin_value="$2"
                        shift
                        ;;
                esac
            fi
            shift
            ;;
        --pin-release=*)
            pin_release=1
            pin_value="${1#*=}"
            if [ -z "$pin_value" ]; then
                die_usage "--pin-release value must not be empty (omit =<name> to pin the current release)"
            fi
            shift
            ;;
        --prefix|--install-prefix|--install-dir)
            if [ "$#" -lt 2 ]; then die_usage "--prefix needs a value"; fi
            prefix_input="$2"
            shift 2
            ;;
        --prefix=*|--install-prefix=*|--install-dir=*)
            prefix_input="${1#*=}"
            if [ -z "$prefix_input" ]; then die_usage "--prefix needs a value"; fi
            shift
            ;;
        --config|--config-file)
            if [ "$#" -lt 2 ]; then die_usage "--config needs a value"; fi
            config_input="$2"
            shift 2
            ;;
        --config=*|--config-file=*)
            config_input="${1#*=}"
            if [ -z "$config_input" ]; then die_usage "--config needs a value"; fi
            shift
            ;;
        --state-dir|--stateDir|--state-directory)
            if [ "$#" -lt 2 ]; then die_usage "--state-dir needs a value"; fi
            state_input="$2"
            shift 2
            ;;
        --state-dir=*|--stateDir=*|--state-directory=*)
            state_input="${1#*=}"
            if [ -z "$state_input" ]; then die_usage "--state-dir needs a value"; fi
            shift
            ;;
        --profile)
            if [ "$#" -lt 2 ]; then die_usage "--profile needs a value"; fi
            profile_input="$2"
            shift 2
            ;;
        --profile=*)
            profile_input="${1#*=}"
            if [ -z "$profile_input" ]; then die_usage "--profile needs a value"; fi
            shift
            ;;
        --handoff)
            if [ "$#" -lt 2 ]; then die_usage "--handoff needs a value"; fi
            handoff_input="$2"
            shift 2
            ;;
        --handoff=*)
            handoff_input="${1#*=}"
            if [ -z "$handoff_input" ]; then die_usage "--handoff needs a value"; fi
            shift
            ;;
        --wait-limit-ms|--wait-limit|--waitLimitMs)
            if [ "$#" -lt 2 ]; then die_usage "--wait-limit-ms needs a value"; fi
            wait_ms_input="$2"
            shift 2
            ;;
        --wait-limit-ms=*|--wait-limit=*|--waitLimitMs=*)
            wait_ms_input="${1#*=}"
            if [ -z "$wait_ms_input" ]; then die_usage "--wait-limit-ms needs a value"; fi
            shift
            ;;
        --wait-limit-answer-tokens|--wait-limit-answer|--waitLimitAnswerTokens)
            if [ "$#" -lt 2 ]; then die_usage "--wait-limit-answer-tokens needs a value"; fi
            wait_answer_input="$2"
            shift 2
            ;;
        --wait-limit-answer-tokens=*|--wait-limit-answer=*|--waitLimitAnswerTokens=*)
            wait_answer_input="${1#*=}"
            if [ -z "$wait_answer_input" ]; then die_usage "--wait-limit-answer-tokens needs a value"; fi
            shift
            ;;
        --context-limit|--contextLimit)
            if [ "$#" -lt 2 ]; then die_usage "--context-limit needs a value"; fi
            context_limit_input="$2"
            shift 2
            ;;
        --context-limit=*|--contextLimit=*)
            context_limit_input="${1#*=}"
            if [ -z "$context_limit_input" ]; then die_usage "--context-limit needs a value"; fi
            shift
            ;;
        --settings-file|--settingsFile)
            if [ "$#" -lt 2 ]; then die_usage "--settings-file needs a value"; fi
            settings_file_input="$2"
            shift 2
            ;;
        --settings-file=*|--settingsFile=*)
            settings_file_input="${1#*=}"
            if [ -z "$settings_file_input" ]; then die_usage "--settings-file needs a value"; fi
            shift
            ;;
        --replace-plugin)
            if [ "$#" -lt 2 ]; then die_usage "--replace-plugin needs a value"; fi
            case "$2" in
                -*) die_usage "--replace-plugin needs a value" ;;
            esac
            replace_plugin="$2"
            replace_seen=1
            shift 2
            ;;
        --replace-plugin=*)
            replace_plugin="${1#*=}"
            if [ -z "$replace_plugin" ]; then die_usage "--replace-plugin needs a value"; fi
            replace_seen=1
            shift
            ;;
        --binary)
            if [ "$#" -lt 2 ]; then die_usage "--binary needs a value"; fi
            binary_input="$2"
            shift 2
            ;;
        --binary=*)
            binary_input="${1#*=}"
            if [ -z "$binary_input" ]; then die_usage "--binary needs a value"; fi
            shift
            ;;
        --source|--source-dir)
            if [ "$#" -lt 2 ]; then die_usage "--source needs a value"; fi
            source_input="$2"
            source_seen=1
            shift 2
            ;;
        --source=*|--source-dir=*)
            source_input="${1#*=}"
            if [ -z "$source_input" ]; then die_usage "--source needs a value"; fi
            source_seen=1
            shift
            ;;
        --)
            shift
            break
            ;;
        -*)
            die_usage "unknown option: $1"
            ;;
        *)
            die_usage "unexpected argument: $1 (this installer takes options only)"
            ;;
    esac
done

if [ "$#" -gt 0 ]; then
    die_usage "unexpected argument: $1 (this installer takes options only)"
fi

validate_options

case "$mode" in
    install)
        if [ "$pin_release" = 1 ] && [ -n "$pin_value" ]; then
            do_pin_existing "$pin_value"
        else
            do_install
        fi
        ;;
    uninstall)
        do_uninstall
        ;;
    rollback)
        do_rollback
        ;;
    *)
        die_usage "unknown mode: $mode"
        ;;
esac

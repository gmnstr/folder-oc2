// A settings fixture states the version 3 fields in one `json!` literal,
// which expands past the default macro recursion limit.
#![recursion_limit = "256"]

//! `folder-oc2d` — the ACP host for OpenCode v2 sessions.
//!
//! One long-lived process, one JSON request per stdin line, one JSON reply per
//! stdout line. Every ACP decision (which span to fold, what the summary prompt
//! says, when a fold is due, what is durable) is made here. The plugin on the
//! OpenCode side only forwards the session's persisted rows and applies the
//! answer it gets back.
//!
//! The contract with the kernel is the one in `src/lib.rs`: history is
//! authoritative inside an epoch, `prepare` is pure, `accept` revalidates and
//! commits at most once, and `DurableHost` is the only writer. This adapter adds
//! no authority of its own — it maps OpenCode's message rows onto kernel messages
//! and translates `Rendered` back into keep/drop instructions.
//!
//! Row identity. Kernel message ids are minted by the kernel, so each stored
//! message's content carries the OpenCode message id as its first field
//! (`<oc2id>\u{1f}<raw_json>`). Prefix comparison during recovery therefore checks
//! the same thing the kernel checks — that the bytes it bound are still the bytes
//! the host has — including that the row at that position is the same row.
//!
//! What is stored is the row as OC2 holds it, not a rendering of it. The shim used
//! to flatten each message into text before sending it, and that rendering lost
//! most of a tool result to a 4 000-character cap and dropped reasoning entirely;
//! a change past the cap was invisible to drift detection and cost budget that was
//! never counted. The daemon now keeps the source JSON and renders from it on
//! demand: [`rows::render`] is the single place that decides what the model reads,
//! so drift, excerpts and token accounting all see the same bytes.
//!
//! A monotonic lease bounds how long an abandoned in-memory proposal pins a session.
//! The wall clock is only used to name a stale journal aside on operator reset.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::fs;
use std::io::{self, BufRead, Read, Write};
use std::os::unix::io::AsRawFd;
use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
#[cfg(any(test, debug_assertions))]
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

// The one libc call this crate makes: an advisory lock on the state directory.
// Declared here rather than pulled in as a dependency, because the daemon has no
// third-party crates and this is the whole of what it needs from the C library.
extern "C" {
    fn flock(fd: i32, operation: i32) -> i32;
}

/// `LOCK_EX` and `LOCK_NB` from `<sys/file.h>`: exclusive, and do not wait.
const LOCK_EX: i32 = 2;
const LOCK_NB: i32 = 4;

use folder_core::identity::RecoveryPoint;
use folder_core::history::{Authored, History, Message};
use folder_core::kernel::{
    Accounted, AcceptOutcome, Binding, BlockRef, Disposition, FrontierPart, Kernel, MsgRef,
    Op, Prepared, ProposalDef, RangePoint, Reconciliation, Rendered, RenderSlot,
    RenderView,
};
use folder_core::reestablish::{Detached, ReestablishError};
use folder_core::economic::{plan_economic, EconomicPlan, EconomicPolicy, NotDue};
use folder_core::selection::{
    rollup_when_due, Rollup, RollupDue, RollupGate, RollupPolicy, SelectedSpan, Selection, SourceMessage,
};
use folder_core::store::{DurableHost, FloorFile};
use folder_core::{
    budget, policy, settings, tiers, BlockId, CommitRev, GroupId, Incarnation, MsgId, ProposalId,
    Seq, StoreId, ViewId,
};

mod behind_search;
mod block_title;
mod config;
// The digest is the model-free leaf move: `digest_oversized` reaches it from
// `structure()` when a row is larger than a summary prompt should carry.
mod digest;
mod expand_range;
mod fold_gate;
mod fold_prompt;
mod former;
// The projection digest names the materialised projection as one string, so two
// readers can tell they hold the same entries without comparing the entries.
mod projection_digest;
mod proto;
mod rows;
// Coverage-aware sectioning: a read whose lines the model can still see is sent
// as the lines it has not seen plus a handle for the rest, so a re-read costs
// what is new rather than what is already on the wire.
mod section;

/// The protocol version this build speaks. Every reply states it, and a request
/// that states a different one — or none at all — is answered once with
/// `version_mismatch`; the connection stays open, so the caller can see the code
/// and speak again correctly.
const PROTOCOL: u64 = 2;

/// Messages kept verbatim at the tail of every projection. The policy also
/// refuses to cut a group, so this is the minimum, not the exact result. Only the
/// tests pin the number: the daemon reads `selection.keep_recent` from the settings
/// file.
#[cfg(test)]
const KEEP_RECENT: usize = 8;

/// The smallest gross release a fold may promise once the projection is over its
/// pressure band.
///
/// Inside the band the file's growth, tier and mass gates are bypassed — they
/// answer "is it time for any fold?", and reaching the band has already answered
/// that. What still has to be true is that the fold pays for itself: a model call
/// and the cache turn its summary invalidates. 1 024 tokens is a summary's worth
/// of text at the shipped 4 000-token ceiling; below it the reusable prefix is
/// churned for a reduction no caller can measure. It is a floor on the *gross*
/// release of the span, the same quantity the plan gates have always compared,
/// so the search and the gate cannot disagree about what counts as progress.
const PRESSURE_FLOOR_TOKENS: u64 = 1024;
/// The window-relative half of the pressure floor: 0.2 % of the target.
///
/// Stated as a ratio so the rule travels with the window instead of being three
/// hard-coded numbers. At the supported windows it does not bind — 0.2 % of
/// 60 000 is 120, of 128 000 is 256, of 200 000 is 400, all below
/// `PRESSURE_FLOOR_TOKENS` — so 1 024 is the floor there; it overtakes the
/// constant above a 512 000-token target, which keeps a very large window from
/// folding for a rounding error. Windows below 60 000 are not narrowed: the floor
/// is the constant, exactly as it is at 60 000.
const PRESSURE_FLOOR_SHARE: settings::Ratio = settings::Ratio::new(2, 1000);
/// The tier a block made from plain rows stands at.
///
/// Leaves sit below `tiers::SUMMARY`, so the first merge of two leaves lands on
/// `SUMMARY` and every merge after that is exactly one level above its children —
/// the kernel recomputes the tier of a rollup from its children and refuses a
/// jump, and a leaf that claimed `SUMMARY` itself would make a second merge look
/// like a skip.
const LEAF_TIER: u8 = 0;

// Structural moves one sync may take is not a constant: each move either omits rows
// that can never render again or shrinks the projection, and both are bounded by the
// rows and blocks the session holds, so `structure` counts its own bound out of the
// state it starts from. A constant would be a claim about exhaustion the daemon cannot
// keep — five shrinking candidates would leave the fifth for the next turn while the
// report said nothing legal was left.

/// Longest session id kept verbatim in a file name. OpenCode ids are far shorter,
/// so a longer one is capped rather than trusted to fit a file system.
const NAME_LIMIT: usize = 96;

/// Element operations one lineage replay may spend. Both the append count and the
/// rewrite count come from the lineage file, so a corrupt pair would otherwise turn
/// a single `sync` into an unbounded loop.
const REPLAY_WORK_LIMIT: u128 = 50_000_000;

/// Sessions kept resident at once. Past this the least recently used one is
/// dropped; its state is on disk, so the next request reopens it.
const SESSION_CAP: usize = 32;
/// Longer than the shim's 120-second generation timeout, including transport slack.
const FOLD_LEASE: Duration = Duration::from_secs(180);

/// Marker left behind when a rewrite has started and the state it produces may
/// not be recorded yet. A sync that finds it finishes the transition instead of
/// trusting the append-only comparison, which would otherwise read the rows the
/// crashed rewrite never bound as a plain append.
const INFLIGHT_STAGE: &str = "rewrite";

/// Field separator between the OpenCode row id and the row text inside a kernel
/// message. Unit separator: never appears in ids, roles or model text.
const SEP: char = '\u{1f}';

/// The path a `--settings` argument names.
///
/// An empty (or blank) argument is refused rather than read as "no file": the
/// option was stated, and quietly falling back to the shipped policy would leave
/// the daemon running numbers nobody chose without ever saying so.
fn settings_path(argument: &str) -> Result<PathBuf, String> {
    if argument.trim().is_empty() {
        return Err("the settingsFile path is empty".to_string());
    }
    Ok(PathBuf::from(argument))
}

/// The state directory, the settings file, and whether to print the policy instead.
///
/// The first bare argument is the state directory, as it always was; `--settings`
/// may stand before or after it. Anything else is refused rather than read as a
/// directory, because a mistyped flag would otherwise become a second state
/// directory and the daemon would start empty while looking healthy.
///
/// `--settings` is required. There is no compiled policy a daemon can fall back to:
/// every number this process decides by comes from the file, so a process that was
/// given none is refused before a state directory is opened rather than run on
/// constants nobody chose. The refusal names the flag and exits 2, the same shape
/// `--settings needs a file path` already had for a missing value.
///
/// `--print-settings` is a diagnostic: it prints the policy the file states, every
/// ratio as an exact pair, and exits before the state directory is touched.
/// `checks/settings.ts` compares that printout against the policy the shim read from
/// the same file, which is the only way to prove the two loaders agree on values and
/// not only on verdicts.
fn arguments() -> (Option<PathBuf>, PathBuf, bool) {
    let mut state_dir: Option<PathBuf> = None;
    let mut settings_file: Option<PathBuf> = None;
    let mut print_settings = false;
    let mut argv = std::env::args().skip(1);
    while let Some(argument) = argv.next() {
        if argument == "--print-settings" {
            print_settings = true;
            continue;
        }
        if argument == "--settings" {
            let Some(path) = argv.next() else {
                eprintln!("[folder-oc2d] refusing to start: --settings needs a file path");
                std::process::exit(2);
            };
            match settings_path(&path) {
                Ok(path) => settings_file = Some(path),
                Err(detail) => {
                    eprintln!("[folder-oc2d] refusing to start: {detail}");
                    std::process::exit(2);
                }
            }
            continue;
        }
        if argument.starts_with("--") {
            eprintln!("[folder-oc2d] refusing to start: unknown option {argument}");
            std::process::exit(2);
        }
        if state_dir.is_some() {
            eprintln!(
                "[folder-oc2d] refusing to start: unexpected argument {argument}; the state directory is already set"
            );
            std::process::exit(2);
        }
        state_dir = Some(PathBuf::from(argument));
    }
    let Some(settings_file) = settings_file else {
        // Stated as two sentences because they are two mistakes: a diagnostic asked
        // for without a file, and a daemon asked to run without a policy. Both are
        // refused here, before anything is created, and both name the flag.
        if print_settings {
            eprintln!("[folder-oc2d] refusing to start: --print-settings needs --settings <path>");
        } else {
            eprintln!("[folder-oc2d] refusing to start: --settings needs a file path");
        }
        std::process::exit(2);
    };
    (state_dir, settings_file, print_settings)
}

/// `--adopt-state-dir <former> <current>`: move a state directory and exit.
///
/// The shim asks for this before it resolves its default directory, because the shim
/// writes its own event log there and cannot take the daemon's lock to move it
/// safely itself. Exit 3 is the lock and nothing else, as it is for a start.
fn adopt_and_exit(mut argv: impl Iterator<Item = String>) -> ! {
    let (Some(old), Some(new), None) = (argv.next(), argv.next(), argv.next()) else {
        eprintln!("[folder-oc2d] refusing to start: --adopt-state-dir needs the former and the current path");
        std::process::exit(2);
    };
    match former::adopt_state_dir(Path::new(&old), Path::new(&new)) {
        Ok(_) => std::process::exit(0),
        Err(detail) => {
            eprintln!("[folder-oc2d] refusing to move the state directory: {detail}");
            std::process::exit(if detail.starts_with("state_dir_locked") { 3 } else { 2 });
        }
    }
}

/// Take the state directory's exclusive advisory lock, or say who holds it.
///
/// Two daemons on one state directory would interleave journal writes, and a
/// journal that two processes append to is not a log. The lock is advisory and
/// per-process: it is released when this process exits, including on EOF and
/// SIGTERM, and nothing has to clean it up first.
///
/// The lock file carries the pid that took it, which is diagnostic only — the
/// file's content is never read to decide anything, because a file a crashed
/// process left behind says nothing about whether that process is still alive.
fn state_dir_lock(dir: &Path) -> Result<std::fs::File, String> {
    if let Err(error) = std::fs::create_dir_all(dir) {
        return Err(format!("the state directory {} cannot be created: {error}", dir.display()));
    }
    lock_in(dir)
}

/// `state_dir_lock` for a directory that has to be there already.
fn lock_in(dir: &Path) -> Result<std::fs::File, String> {
    let path = dir.join(".lock");
    let file = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(&path)
        .map_err(|error| format!("the lock file {} cannot be opened: {error}", path.display()))?;
    // LOCK_EX | LOCK_NB: exclusive, and an answer immediately rather than a wait.
    // A daemon that waited here would look alive to whoever spawned it and answer
    // nothing, which is the failure mode this refusal exists to avoid.
    let taken = unsafe { flock(file.as_raw_fd(), LOCK_EX | LOCK_NB) } == 0;
    if !taken {
        return Err(format!("state_dir_locked: {}", dir.display()));
    }
    let note = format!("pid {} started {}\n", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0));
    let _ = std::fs::write(&path, note);
    Ok(file)
}

fn main() {
    let mut argv = std::env::args().skip(1);
    if argv.next().as_deref() == Some("--adopt-state-dir") {
        adopt_and_exit(argv);
    }
    let (state_dir, settings_file, print_settings) = arguments();
    // Read before the loop, and before any session exists: a file this build
    // cannot read is not a policy to run with, and a daemon that started anyway
    // would be answering requests under numbers nobody chose. There is no `None`
    // arm: `arguments()` refuses a start with no `--settings`, so every session
    // this process creates carries a file, and no expression that reads a `Policy`
    // can select a compiled constant.
    let policy_file = match config::load(&settings_file) {
        Ok(config) => config,
        Err(detail) => {
            eprintln!("[folder-oc2d] refusing to start: {detail}");
            std::process::exit(2);
        }
    };
    // A policy printed on request, and nothing else started: the diagnostic answers
    // with the numbers this build holds, then exits before a state directory exists.
    if print_settings {
        println!("{}", policy_file.to_json());
        return;
    }
    // The state directory's lock, taken before the journal is opened and held for
    // the life of the process: `_lock` is bound here so it is dropped on every
    // return path, including the end of the stdin loop.
    // Only the default directory has a former name; a path the caller states is opened
    // as stated.
    let opened = match state_dir {
        Some(dir) => Ok(dir),
        None => {
            let current = PathBuf::from(former::STATE_DIR);
            former::adopt_state_dir(Path::new(former::FORMER_STATE_DIR), &current).map(|_| current)
        }
    };
    let (_lock, state_dir) = match opened.and_then(|dir| state_dir_lock(&dir).map(|file| (file, dir))) {
        Ok(held) => held,
        Err(detail) => {
            eprintln!("[folder-oc2d] refusing to start: {detail}");
            std::process::exit(3);
        }
    };
    let mut daemon = Daemon::new(state_dir, policy_file);
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let (reply, close) = daemon.handle(&line);
        daemon.trace(&line, &reply);
        if writeln!(stdout, "{}", reply).is_err() {
            break;
        }
        let _ = stdout.flush();
        if close {
            break;
        }
    }
}

struct Daemon {
    dir: PathBuf,
    /// The state directory as an absolute path, for `status`: a caller that names a
    /// relative directory has no way to tell which one the daemon opened.
    abs: PathBuf,
    sessions: HashMap<String, Session>,
    /// Monotonic access counter. Sessions are kept least-recently-used first, so a
    /// long-lived daemon does not accumulate a history for every id it has seen.
    tick: u64,
    /// The settings file, already validated. Held here rather than read per session:
    /// the file is the daemon's policy for its whole life, and a session that
    /// started under one file must not silently continue under another. There is no
    /// `None`: `main` refuses to start without `--settings`, and the tests construct
    /// a session from the shipped file explicitly.
    settings: config::Config,
    /// The trace file the loop appends to, when `FOLDER_OC2_TRACE` asked for one, and
    /// how many entries have been written to it. `status` publishes both so a caller
    /// can line its own view up with the file without reading it.
    events: Option<Trace>,
}

/// The trace file and the sequence number of its last written entry.
struct Trace {
    path: PathBuf,
    seq: u64,
}

impl Daemon {
    fn new(dir: PathBuf, settings: config::Config) -> Daemon {
        let abs = std::fs::canonicalize(&dir).unwrap_or_else(|_| match std::env::current_dir() {
            Ok(here) if dir.is_relative() => here.join(&dir),
            _ => dir.clone(),
        });
        let events = former::var_os("FOLDER_OC2_TRACE", "ACP_OC2_TRACE")
            .map(|_| Trace { path: abs.join("trace.log"), seq: 0 });
        Daemon { dir, abs, sessions: HashMap::new(), tick: 0, settings, events }
    }

    /// A daemon that traces to `path`, for the tests: the environment variable is
    /// process-wide and no test may set it under its neighbours.
    #[cfg(test)]
    fn traced(mut self, path: PathBuf) -> Daemon {
        self.events = Some(Trace { path, seq: 0 });
        self
    }

    /// Append one request/reply line to the trace, when the trace is on.
    ///
    /// The sequence number counts the entries this process has actually written, so
    /// `status` never claims an entry the file does not hold: a failed write leaves
    /// the number where it was. The console note is the daemon's own, and says only
    /// which verb it answered.
    fn trace(&mut self, line: &str, reply: &str) {
        let Some(events) = self.events.as_mut() else { return };
        let op = serde_json::from_str::<serde_json::Value>(line)
            .ok()
            .and_then(|v| {
                ["verb"]
                    .iter()
                    .find_map(|key| v.get(*key).and_then(|word| word.as_str()))
                    .map(|word| word.to_string())
            })
            .unwrap_or_else(|| "?".to_string());
        let shown: String = reply.chars().take(2000).collect();
        let entry = format!("{op} -> {shown}\n");
        if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(&events.path) {
            if file.write_all(entry.as_bytes()).is_ok() {
                events.seq += 1;
            }
        }
        eprintln!("[folder-oc2d] {op}");
    }

    /// One request, one reply, and whether the connection should close after it.
    ///
    /// A request that states no protocol version, or one other than [`PROTOCOL`],
    /// is answered exactly once with `version_mismatch` and the connection stays
    /// open: the caller sees the code, and a request that does state this build's
    /// version is answered normally on the same process. An absent version is not
    /// a shape this daemon accepts — a request that names no version has not said
    /// what its fields mean, and reading it anyway is the fail-open shape that
    /// guessing buys.
    fn handle(&mut self, line: &str) -> (String, bool) {
        let req = match serde_json::from_str::<serde_json::Value>(line) {
            Ok(req) => req,
            Err(error) => {
                let failure = Failure::new("bad_json", &error.to_string());
                return (Self::refuse(&failure, None), false);
            }
        };
        match req.get("version") {
            Some(stated) if stated.as_u64() == Some(PROTOCOL) => {}
            Some(stated) => {
                let detail = format!(
                    "this daemon speaks protocol version {PROTOCOL}; the request states {stated}"
                );
                let failure = Failure::new("version_mismatch", &detail);
                return (Self::refuse(&failure, None), false);
            }
            None => {
                let detail = format!(
                    "this daemon speaks protocol version {PROTOCOL}; the request states none"
                );
                let failure = Failure::new("version_mismatch", &detail);
                return (Self::refuse(&failure, None), false);
            }
        }
        let verb = req
            .get("verb")
            .and_then(|v| v.as_str())

            .map(|word| word.to_string());
        let result = match verb.as_deref() {
            Some("sync") => self.sync(&req),
            Some("commit") => self.commit(&req),
            Some("abandon") => self.abandon(&req),
            Some("adopt") => self.adopt(&req),
            // Retrieval is read-only: it answers from what the projection already
            // holds and neither proposes nor commits.
            Some("expand") => self.retrieve(&req, false),
            Some("search") => self.retrieve(&req, true),
            Some("status") => self.status(&req),
            // The only verb that may retire a journal. Recovery failures are
            // reported, not repaired: a human decides to reset.
            Some("reset") => self.reset(&req),
            Some(other) => Err(Failure::new("unknown_verb", other)),
            None => Err(Failure::new("no_verb", "request has no verb")),
        };
        match result {
            Ok(value) => (Self::answer(value, verb.as_deref()), false),
            Err(failure) => (Self::refuse(&failure, verb.as_deref()), false),
        }
    }

    /// A successful reply in the negotiated envelope: the fields this build's
    /// callers already read, plus `version`, `ok` and the verb that was answered.
    fn answer(mut value: serde_json::Value, verb: Option<&str>) -> String {
        if let Some(object) = value.as_object_mut() {
            object.insert("version".into(), serde_json::Value::from(PROTOCOL));
            // A body that already states `ok: false` is an honest refusal that is
            // not an error (C10a's `resync`): the envelope must not overwrite it.
            object
                .entry("ok")
                .or_insert_with(|| serde_json::Value::from(true));
            if let Some(verb) = verb {
                object.insert("verb".into(), serde_json::Value::from(verb));
            }
        }
        value.to_string()
    }

    /// A refusal in both vocabularies at once: `op`/`kind`/`detail` for the older
    /// callers that read them, and `ok: false` with `error.code` for the shim.
    fn refuse(failure: &Failure, verb: Option<&str>) -> String {
        let mut value = failure.to_json();
        if let Some(object) = value.as_object_mut() {
            object.insert("version".into(), serde_json::Value::from(PROTOCOL));
            object.insert("ok".into(), serde_json::Value::from(false));
            object.insert("error".into(), failure.to_json());
            if let Some(verb) = verb {
                object.insert("verb".into(), serde_json::Value::from(verb));
            }
        }
        value.to_string()
    }

    /// A read-only report about a state directory, so a caller can decide whether
    /// to adopt a store another process left behind.
    ///
    /// It opens no host, mints no store, writes no file and takes no lock: the
    /// question has to be answerable while somebody else owns the store. A state
    /// directory with no journal is adoptable and empty — there is nothing to
    /// adopt over, and nothing this report could destroy.
    fn adopt(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let name = name_of(req)?;
        let rows = if req.get("rows").is_some() { rows_of(req)? } else { Vec::new() };
        let journal = self.dir.join(format!("{name}.journal"));
        let meta = self.dir.join(format!("{name}.store"));
        let ids: Vec<String> = rows.iter().map(|row| row.id.clone()).collect();
        if !journal.exists() {
            return Ok(serde_json::json!({
                "session": name,
                "row_count": rows.len(),
                "journaled": 0,
                "unaccounted_rows": rows.len(),
                "unaccounted": ids,
                "adoptable": true,
                "reason": "no journal in the state directory: there is nothing to adopt over",
            }));
        }
        // A journal with no store id is not adoptable at all: without the namespace
        // it was written under its states cannot be read, and a fresh id would make
        // the file unreadable to the store that owns it.
        let Some(store) = read_store(&meta) else {
            return Ok(serde_json::json!({
                "session": name,
                "row_count": rows.len(),
                "journaled": 0,
                "unaccounted_rows": rows.len(),
                "unaccounted": ids,
                "adoptable": false,
                "reason": format!("the journal exists but {} holds no store id, so its states cannot be read", meta.display()),
            }));
        };
        let scan = folder_core::store::Journal::read_latest(&journal, store)
            .map_err(|e| Failure::new("adopt", &format!("journal unreadable: {e:?}")))?;
        let Some(state) = scan.state else {
            return Ok(serde_json::json!({
                "session": name,
                "row_count": rows.len(),
                "journaled": 0,
                "unaccounted_rows": rows.len(),
                "unaccounted": ids,
                "adoptable": true,
                "reason": "the journal holds no committed state yet",
            }));
        };
        // A row the journal accounts for is one a block already stands for; a row it
        // does not account for is one an adopting daemon would plan over afresh.
        let covered: BTreeSet<MsgId> = state
            .accounting
            .iter()
            .filter(|(_, seen)| seen.cover.is_some())
            .map(|(message, _)| *message)
            .collect();
        let history = history_from_binding(&state.binding)?;
        let journaled: BTreeSet<String> = history
            .items()
            .iter()
            .filter(|item| covered.contains(&item.id))
            .map(|item| id_of(&item.content))
            .collect();
        let unaccounted: Vec<String> =
            rows.iter().filter(|row| !journaled.contains(&row.id)).map(|row| row.id.clone()).collect();
        Ok(serde_json::json!({
            "session": name,
            "row_count": rows.len(),
            "journaled": journaled.len(),
            "unaccounted_rows": unaccounted.len(),
            "unaccounted": unaccounted,
            "adoptable": unaccounted.is_empty(),
            "reason": if unaccounted.is_empty() {
                "every row the caller holds is accounted for by a block".to_string()
            } else {
                format!("{} row(s) are not covered by any block yet", unaccounted.len())
            },
        }))
    }

    fn session(&mut self, req: &serde_json::Value) -> Result<&mut Session, Failure> {
        self.session_allowing_eviction(req, true)
    }

    /// `may_evict = false` is for a caller that only wants to look: an
    /// observability request must not displace a live session to answer.
    fn session_allowing_eviction(
        &mut self,
        req: &serde_json::Value,
        may_evict: bool,
    ) -> Result<&mut Session, Failure> {
        let id = name_of(req)?;
        let id = id.as_str();
        if !self.sessions.contains_key(id) && self.sessions.len() >= SESSION_CAP {
            if !may_evict {
                return Err(Failure::new(
                    "session_capacity",
                    "status would have to evict a resident session to look at this one; sync it first",
                ));
            }
            // A client can disappear before sending abandonment. Expiry affects only
            // ephemeral proposals, never a durable or already-accepted fold.
            for session in self.sessions.values_mut() {
                session.expire_pending();
            }
            // A session holding a proposal is not reclaimable: the fold it names
            // may already be being summarised, and dropping its state here would
            // make a commit that follows arrive as an ordinary lost reply. When
            // every resident session holds one, capacity fails closed.
            let oldest = self.sessions.iter().filter(|(_, s)| s.pending.is_none())
                .min_by_key(|(_, s)| s.last_used).map(|(id, _)| id.clone());
            match oldest {
                Some(id) => { self.sessions.remove(&id); }
                None => return Err(Failure::new(
                    "session_capacity",
                    "all resident sessions have pending folds; commit or abandon one before starting another",
                )),
            }
        }
        let dir = self.dir.clone();
        let limit = Self::window_of(req).unwrap_or(0);
        let settings = self.settings.clone();
        self.tick += 1;
        let tick = self.tick;
        {
            let entry = self
                .sessions
                .entry(id.to_string())
                .or_insert_with(|| Session::new(dir, id, limit, settings));
            entry.last_used = tick;
        }
        self.sessions
            .get_mut(id)
            .ok_or_else(|| Failure::new("internal", "the session disappeared while it was being acquired"))
    }

    /// The window a request states.
    ///
    /// Protocol v1 and the daemon's own direct checks say `limit`; protocol v2 says
    /// `target_tokens`, the budget the shim computed for this turn. Both name the
    /// same number — the most the request may spend — so either is read, and
    /// `target_tokens` wins when a request states both because it is the newer
    /// statement of the same fact.
    fn window_of(req: &serde_json::Value) -> Option<u64> {
        req.get("target_tokens")
            .or_else(|| req.get("limit"))
            .and_then(|value| value.as_u64())
    }

    /// The augmentation set one request states, parsed and put in slot order.
    ///
    /// Present is a whole set, not an addition: the caller states the ledger and
    /// operational state it wants carried this turn, and the set is the current
    /// one. Absent is not the empty set — [`Session::augmentation`] says why — so
    /// this is only reached when the key is there. Every refusal is a refusal of
    /// the whole request: a set half of which was understood is a projection whose
    /// head the shim cannot predict, and the caller would be told nothing about
    /// which entries it had lost.
    fn augmentation_of(stated: &serde_json::Value) -> Result<Vec<Augmentation>, Failure> {
        let items = stated.as_array().ok_or_else(|| {
            Failure::new(
                "augmentation",
                "the augmentation set is not an array; a sync that carries none omits the key, and a caller that has none sends []",
            )
        })?;
        let mut set: Vec<Augmentation> = Vec::with_capacity(items.len());
        for (index, item) in items.iter().enumerate() {
            let object = item.as_object().ok_or_else(|| {
                Failure::new("augmentation", &format!("augmentation entry {index} is not an object"))
            })?;
            let kind = object.get("kind").and_then(|value| value.as_str());
            if kind != Some("augmentation") {
                return Err(Failure::new(
                    "augmentation",
                    &format!(
                        "augmentation entry {index} names kind {kind:?}; the one kind this wire carries beside the transcript is \"augmentation\""
                    ),
                ));
            }
            if object.len() != 3 {
                return Err(Failure::new(
                    "augmentation",
                    &format!(
                        "augmentation entry {index} carries {} keys; an entry is exactly kind, slot and text",
                        object.len()
                    ),
                ));
            }
            let slot = object.get("slot").and_then(|value| value.as_u64()).ok_or_else(|| {
                Failure::new(
                    "augmentation",
                    &format!("augmentation entry {index} states no slot; entries are ordered by a non-negative integer slot"),
                )
            })?;
            let slot = u32::try_from(slot).map_err(|_| {
                Failure::new(
                    "augmentation",
                    &format!("augmentation entry {index} states slot {slot}, past the head this wire can order"),
                )
            })?;
            let text = object.get("text").and_then(|value| value.as_str()).ok_or_else(|| {
                Failure::new("augmentation", &format!("augmentation entry {index} carries no text string"))
            })?;
            if text.trim().is_empty() {
                return Err(Failure::new(
                    "augmentation",
                    &format!(
                        "augmentation entry {index} is blank; an empty entry is a slot with nothing in it, and the shim would refuse the projection"
                    ),
                ));
            }
            set.push(Augmentation { slot, text: text.to_string() });
        }
        // Stable, so two entries stated at one slot keep the order they were
        // stated in: the caller's order is the tie-break, which is the only thing
        // it could be, since nothing else about the entries is comparable.
        set.sort_by_key(|entry| entry.slot);
        Ok(set)
    }

    fn sync(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let session = self.session(req)?;
        if let Some(limit) = Self::window_of(req) {
            if limit > 0 {
                session.limit = limit;
            }
        }
        // C10a: a shim may send only the rows that are new or changed, naming the
        // prefix it believes the daemon already holds. The prefix is verified there
        // and the plan is made over `held prefix ++ sent rows`, so full and
        // incremental syncs plan over the same history. A mismatch is answered
        // with the prefix the daemon actually holds and `resync: true`; the shim
        // then sends everything, which always converges. The kernel's binding check
        // stays the judge of whether the resulting history matches the journal.
        //
        // Which of `base`, `held` and `rows` this request names — and the resync
        // reply two of them can answer with instead of rows — is
        // [`Session::ingest_rows`]'s. Everything below is the same for every
        // ingress: the same turn, the same pricing, the same reconciliation.
        //
        // I1: `want_base` asks for the row list to be kept, so the next sync can
        // name it as `base`. It is read here because the insertion below owns it,
        // and the list itself is taken by the ingress, which is the only reader.
        let wants_base = req.get("want_base").and_then(|value| value.as_bool()).unwrap_or(false);
        let rows = match session.ingest_rows(req)? {
            Ingress::Rows(rows) => rows,
            Ingress::Resync(reply) => return Ok(reply),
        };
        // The augmentation set is the caller's, not the transcript's: it is read
        // after the ingress (a resync reply carries no projection, so it says
        // nothing about this either) and before the sync, because the report this
        // turn returns is built from the set as it stands. Absent means this
        // request says nothing about it and the session keeps what it holds — a
        // sync carrying only a `fold_token` is a question about a lost commit, not
        // a statement that the ledger state is gone. Present is the whole set, so
        // it replaces rather than appends, and `[]` is how a caller says there is
        // none now.
        if let Some(stated) = req.get("augmentation") {
            if !stated.is_null() {
                session.augmentation = Self::augmentation_of(stated)?;
            }
        }
        // Taken before the sync, because the sync may mint a new proposal and the
        // proposal record holds the newest token: an answer looked up afterwards
        // would compare the token the shim carried against a record this same
        // request had already overwritten, and a fold that is in the journal would
        // be reported as not applied.
        let landed = req
            .get("fold_token")
            .and_then(|v| v.as_str())
            .map(|token| (token, session.reconciled(token)));
        let mut reply = if landed.is_some() {
            // A request that carries a token is a question about a commit reply
            // the shim lost, and the answer may not carry a new move: this entry
            // point skips the structural pass and the proposal pass
            // (PROTOCOL-V2.md:31, :69).
            session.sync_reconciling(&rows)?
        } else {
            session.sync_with(
                &rows,
                req.get("measured"),
                req.get("overhead"),
                req.get("deficit"),
                req.get("evidence"),
            )?
        };
        // N10: the held record is not rewritten here. It used to be — every sync
        // re-serialised the whole history and wrote it with an fsync, which made a
        // turn's cost linear in the session and the session's cost quadratic (733 MB
        // written over 56 turns of a 1.75 MB row set). Nothing needs it per step:
        // the reply's `held` is computed from the history in memory, and a daemon
        // that has to answer for rows it is not holding reads the journal, which is
        // append-only and already carries the same rows. The record is still written
        // when a fold commits, which is the only point the stored rows change
        // without the history being in memory.
        // A sync that carries a token from a reply the shim lost must learn
        // whether that fold landed before any new move is planned. The record is
        // the daemon's own: a token it applied answers `applied: true` with the
        // revision it committed, and a token it never applied answers
        // `applied: false` — neither is an error, because the shim cannot know
        // and the next reply tells it what to do.
        // A daemon that has just started holds no host when the snapshot above is
        // taken, so the committed state could not be read then. Now that recovery
        // has attached the history, ask again — the record is a list, so this
        // second look cannot be misled by a proposal minted during this request.
        session.complete_owed_stamps();
        let landed = landed.map(|(token, rev)| {
            let rev = rev.or_else(|| session.reconciled(&token));
            (token, rev)
        });
        if let Some((token, landed)) = landed {
            // A commit can be durable with its stamp missing, after a failed write or a
            // crash before it. Reconciling the token is where that is completed. A stamp
            // that still cannot be written is named in the answer and stops nothing: the
            // fold stands, and a refusal here would stop the session on its metadata.
            let unstamped = landed.and_then(|_| session.complete_stamps(&token).err());
            if unstamped.is_some() {
                session.owe_stamp(&token);
            }
            let mut reconciliation = match landed {
                Some(rev) => serde_json::json!({
                    "fold_token": token,
                    "applied": true,
                    "commit_rev": rev,
                }),
                None => serde_json::json!({
                    "fold_token": token,
                    "applied": false,
                }),
            };
            if let Some(failure) = unstamped {
                reconciliation["stamp_missing"] = serde_json::Value::from(failure.detail);
            }
            if let Some(object) = reply.as_object_mut() {
                object.insert("reconciliation".to_string(), reconciliation);
            }
        }
        if wants_base {
            let token = proto::rows_token();
            if let Some(object) = reply.as_object_mut() {
                object.insert("rows_base".into(), serde_json::json!({ "token": token, "count": rows.len() }));
            }
            session.rows_base = Some((token, rows));
        }
        Ok(reply)
    }

    fn commit(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        // A session the daemon chose to reclaim had its proposal dropped with it,
        // and a dropped proposal was never applied: nothing durable is written
        // until a commit is accepted. The token therefore never existed as far as
        // this daemon can say, and `PROTOCOL-V2.md:67` answers a token that never
        // existed with `bad_request` — not with `applied: false`, which would tell
        // a shim the fold is in the journal and let it continue on a summary that
        // is not there.
        if let Some(name) = req.get("session").and_then(|v| v.as_str()) {
            if !self.sessions.contains_key(name) && self.sessions.len() >= SESSION_CAP {
                return Err(Failure::new(
                    "bad_request",
                    "the session was reclaimed before this commit arrived; no fold of that token was applied — sync to establish a new proposal",
                ));
            }
        }
        let session = self.session(req)?;
        // A repeat of a token from before a restart is answered from the store on disk,
        // so that store is attached first. Nothing is created for a session with none.
        session.attach_existing()?;
        let summary = req
            .get("summary")
            .and_then(|v| v.as_str())
            .ok_or_else(|| Failure::new("no_summary", "commit has no summary"))?;
        let proposal = req.get("fold").and_then(|v| v.as_str())
            .ok_or_else(|| Failure::new("no_fold", "commit needs a fold token"))?;
        // A commit that arrives twice — because the reply was lost on the way
        // back, or because the shim retried — is answered from committed state:
        // `applied: false` says nothing was written again, and the reconciliation
        // says the fold itself is in the journal. The reply repeats the
        // projection the first attempt produced, because a shim that lost the
        // first reply needs the state, not an acknowledgement.
        if let Some(rev) = session.reconciled(proposal) {
            let mut reply = session.report()?;
            if let Some(object) = reply.as_object_mut() {
                object.insert("applied".into(), serde_json::Value::from(false));
                object.insert("commit_rev".into(), serde_json::Value::from(rev));
                object.insert("unresolved".into(), serde_json::Value::from(false));
                object.insert(
                    "reconciliation".into(),
                    serde_json::json!({ "fold_token": proposal, "applied": true, "commit_rev": rev }),
                );
                object.insert(
                    "detail".into(),
                    serde_json::Value::from("this fold was already applied; the reply is repeated and nothing was written again"),
                );
            }
            return Ok(reply);
        }
        let mut reply = session.commit(summary, proposal)?;
        // Protocol v2 states the durability answer in one word: `applied` is true
        // exactly when the fold is in the journal, which is what `commit_rev`
        // already proves. A refusal never reaches here — it is an `Err` that the
        // envelope turns into `{ok:false, error:{code,detail}}` — so the reply is
        // always an accepted commit and there is nothing to test. A `duplicate` answer
        // is a repeat of a fold applied earlier, so it is `applied: false`, as a repeat
        // is everywhere else, and nothing new is recorded.
        let duplicate = reply.get("duplicate").and_then(|v| v.as_bool()).unwrap_or(false);
        if let Some(object) = reply.as_object_mut() {
            object.insert("applied".into(), serde_json::Value::from(!duplicate));
        }
        if let Some(rev) = reply.get("commit_rev").and_then(|v| v.as_u64()).filter(|_| !duplicate) {
            // The commit is durable before this write, so a failure here is reported
            // as `post_commit`: the fold landed, and a repeated commit or a sync with
            // this token answers from the kernel's own record (`reconciled`).
            session.record_applied(proposal, rev).map_err(|e| after_commit(Some(rev), e))?;
        }
        Ok(reply)
    }

    /// The two read-only verbs share the session lookup: neither may evict, and
    /// neither opens the state directory for writing.
    fn retrieve(
        &mut self,
        req: &serde_json::Value,
        search: bool,
    ) -> Result<serde_json::Value, Failure> {
        let session = self.session_allowing_eviction(req, false)?;
        session.attach_existing()?;
        if search {
            session.search(req)
        } else {
            session.expand(req)
        }
    }

    fn abandon(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let id = req.get("session").and_then(|v| v.as_str())
            .ok_or_else(|| Failure::new("no_session", "request has no session"))?;
        let token = req.get("fold").and_then(|v| v.as_str())
            .ok_or_else(|| Failure::new("no_fold", "abandon needs a fold token"))?;
        // `reason` is the shim's optional word for why it is giving the proposal
        // back, and only one of its words is answered: `empty` (the summariser
        // returned nothing) is an attempt that failed where a retry could still
        // answer, so the refusal is recorded against the rows the proposal covers and
        // those rows are offered once more as a single summary before being stood
        // down. `cancelled` and `superseded` are about the caller's intent, not the
        // model's answer, and record nothing: the rows may be offered again on their
        // own merits. So does an absent field — that is the old behaviour — and so
        // does any word this daemon does not know, because an unrecognised reason is
        // not evidence about the model and guessing would turn a cancellation into a
        // refusal.
        //
        // `timeout` is not answered either, and a shim that sends it is old: a turn
        // that stops waiting now leaves the proposal standing for the rest of its
        // lease so the paid answer can still land, and nothing about a silence is
        // remembered against the rows. Were such a request to arrive the proposal is
        // dropped like any other unclassified abandonment.
        let refused = matches!(req.get("reason").and_then(|v| v.as_str()), Some("empty"));
        // Never create or evict a session merely to abandon an obsolete proposal.
        // Only the proposal this request names is cleared: a shim abandoning one
        // fold must not cancel a live proposal it did not name (`lease_tests`
        // pins that), and the session then becomes evictable because it holds
        // nothing. A proposal that has expired is cleared by `expire_pending`
        // before this point, so a stale token cannot pin a session either.
        let mut cleared = false;
        if let Some(session) = self.sessions.get_mut(id) {
            if session.pending.as_ref().is_some_and(|pending| pending.token == token) {
                cleared = true;
                if refused {
                    session.refuse_pending(0, RefusalKind::Empty);
                }
                session.pending = None;
            }
        }
        // `dropped` is the protocol's word for this outcome (`PROTOCOL-V2.md:81`),
        // and the reply says nothing else: the shim reads no other field, and a
        // second spelling of the same fact is a second vocabulary to keep in step.
        Ok(serde_json::json!({"dropped": cleared}))
    }


    fn status(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let mut reply = {
            // Looking is not using: a status request never evicts another session.
            let session = self.session_allowing_eviction(req, false)?;
            session.attach_existing()?;
            session.status()?
        };
        // How many sessions this daemon is holding: the value the eviction cap acts
        // on, so an operator can see the bound rather than infer it.
        if let Some(object) = reply.as_object_mut() {
            object.insert("open".into(), serde_json::json!(self.sessions.len()));
            // Protocol v2's status surface: where the daemon's state lives, and the
            // lock that keeps a second daemon out of it. `held` is true because this
            // reply can only be written by the process holding the lock.
            object.insert(
                "state_dir".into(),
                serde_json::json!(self.abs.to_string_lossy()),
            );
            object.insert(
                "lock".into(),
                serde_json::json!({
                    "path": self.abs.join(".lock").to_string_lossy(),
                    "held": true,
                }),
            );
            // The trace log, when the daemon keeps one, and how far it has got. A
            // caller that cannot see the file still learns whether tracing is on
            // (`path` null) and whether anything has been answered since it looked.
            object.insert(
                "events".into(),
                match self.events.as_ref() {
                    Some(events) => serde_json::json!({
                        "path": events.path.to_string_lossy(),
                        "seq": events.seq,
                    }),
                    None => serde_json::json!({"path": serde_json::Value::Null, "seq": 0}),
                },
            );
        }
        Ok(reply)
    }

    /// Explicit reset: retire whatever journal is here and bootstrap a fresh store.
    /// Rows are optional — a reset is usually asked for precisely when the state on
    /// disk is suspect, so the caller need not have a projection to offer.
    fn reset(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let session = self.session(req)?;
        let rows = match req.get("rows") {
            Some(_) => rows_of(req)?,
            None => Vec::new(),
        };
        session.reset(&rows)
    }
}

/// One OpenCode message as OC2 holds it: stable id, the row type, and the row
/// itself. The plugin forwards the row unchanged — it does not choose the text,
/// clip it or drop a part — so identity, drift and rendering are all decided here.
#[derive(Clone)]
struct Row {
    id: String,
    raw: serde_json::Value,
}

impl Row {
    /// The bytes this row contributes to the kernel history: its id, then the row
    /// as OC2 stored it. Comparing these bytes is drift detection; nothing about
    /// the rendering can hide a change from it.
    fn content(&self) -> String {
        encode(&self.id, &raw_json(&self.raw))
    }
}

/// The session id a request names, refused when it would not be a safe filename.
///
/// Only the original, reversible filename namespace is accepted. An unsafe id must
/// never be mapped onto an existing journal belonging to another session.
fn name_of(req: &serde_json::Value) -> Result<String, Failure> {
    let id = req
        .get("session")
        .and_then(|v| v.as_str())
        .ok_or_else(|| Failure::new("no_session", "request has no session"))?;
    let legacy_digest_name = id.len() >= 17
        && id.as_bytes()[id.len() - 17] == b'-'
        && id.as_bytes()[id.len() - 16..].iter().all(|c| c.is_ascii_hexdigit());
    if id.is_empty()
        || id.len() > NAME_LIMIT
        || !id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
        || legacy_digest_name
    {
        return Err(Failure::new(
            "invalid_session",
            "session id is unsafe, too long, or ambiguous with a legacy mapped filename",
        ));
    }
    Ok(id.to_string())
}

fn rows_of(req: &serde_json::Value) -> Result<Vec<Row>, Failure> {
    let rows = req
        .get("rows")
        .and_then(|v| v.as_array())
        .ok_or_else(|| Failure::new("no_rows", "request has no rows"))?;
    let mut out = Vec::with_capacity(rows.len());
    for (index, row) in rows.iter().enumerate() {
        let id = row
            .get("id")
            .and_then(|v| v.as_str())
            .ok_or_else(|| Failure::new("bad_row", &format!("row {index} has no id")))?;
        let raw = row
            .get("raw")
            .ok_or_else(|| Failure::new("bad_row", &format!("row {index} has no raw message")))?;
        if !raw.is_object() {
            return Err(Failure::new("bad_row", &format!("row {index} raw is not an object")));
        }
        // The row type lives in the row itself, so nothing about it is carried
        // beside the bytes the kernel binds: `render` and `kind_of` read it back
        // out of the stored content.
        out.push(Row { id: id.to_string(), raw: raw.clone() });
    }
    Ok(out)
}


/// One checkpoint a fold leaves behind: a run of the planned span its own summary
/// stands for.
///
/// Units are never stored and never named on disk. They are cut from the span and
/// the rows on every plan, so a restart, a rewrite or a recovered session derives
/// the same ones from the same rows — there is no second source of truth for what
/// a checkpoint covers, and nothing to migrate. `bound` is what the unit's summary
/// is accepted under and `target` is the share of the prompt's ask it is written
/// to; both are per-unit, because a unit is a leaf like any other.
#[derive(Clone)]
struct Unit {
    covered: Vec<MsgId>,
    /// Tokens of projection this unit replaces, the number its bound is taken from.
    replaced: u64,
    bound: u64,
    target: u64,
}

#[derive(Clone)]
struct Pending {
    proposal: u64,
    token: String,
    issued: Instant,
    /// What the commit will ask the kernel to do. The plugin only carries text
    /// back, so the shape of the transaction is decided here, before the model
    /// call, and the commit path has no policy left in it.
    plan: Plan,
    /// Ceiling, in `chars / 4` tokens, on the summary this proposal asks for.
    /// A plan that needs more than this is refused at commit instead of quietly
    /// making the projection worse than the one it replaced.
    bound: u64,
    /// The number the prompt asks the summariser to write to, always at or under
    /// [`Pending::bound`]. The bound is an acceptance limit, not a target: an
    /// answer written to the limit sits exactly on the edge the daemon refuses at.
    target: u64,
    /// The checkpoints this proposal commits, in the order the prompt presents them.
    /// A batched fold carries several and is accepted and refused as one transaction;
    /// a rollup carries none, because the text it sends names blocks rather than
    /// rows.
    units: Vec<Unit>,
    /// The fold JSON this proposal was offered as, kept whole. A standing proposal is
    /// re-offered from this value, so the token, the prompt and the bounds are the ones
    /// the summariser was first asked with, and no second record is written for them.
    offered: serde_json::Value,
    /// The material each unit stands for, captured when the proposal was made: one
    /// entry per unit of a batch, or one for a rollup. The commit re-establishes each
    /// on a fresh view with `Detached::reestablish`, so rows appended meanwhile stay
    /// verbatim and a fold whose own material moved is refused. `None` when a unit's
    /// rows could not be read at planning time.
    detached: Option<Vec<Detached>>,
    /// What minted this proposal. An economic proposal is re-offered while the
    /// projection is under the band, because the trigger that minted it still holds.
    trigger: FoldTrigger,
    /// The provenance the commit's stamps carry, as the proposal record holds it.
    stamp: serde_json::Value,
}

/// Why a fold was proposed: the projection reached the pressure band, or the eligible
/// history reached the economic range (`fold_range_tokens`) while it did not.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum FoldTrigger {
    Pressure,
    Economic,
}

impl FoldTrigger {
    /// The `trigger` field of the fold JSON.
    fn code(self) -> &'static str {
        match self {
            FoldTrigger::Pressure => "pressure",
            FoldTrigger::Economic => "economic",
        }
    }
}

/// The economic trigger's settings, read once per turn from the file. `gate` is the
/// merge gate `rollup_when_due` judges tier thresholds and tier mass share with.
#[derive(Clone, Copy, Debug)]
struct EconomicLimits {
    range: u64,
    tail: u64,
    target: u64,
    gate: RollupGate,
}

/// The transaction a proposal will commit: exactly the moves that need replacement
/// text, which the model writes unless an opted-in host resolves it from the
/// ledger ([`Session::span_facts`]).
/// Structural moves that carry no text — excluding a payload row,
/// splitting an oversized rollup — are committed inline by [`Session::structure`]
/// and never reach a pending proposal.
#[derive(Clone)]
enum Plan {
    /// Fold a run of rows, optionally consuming the block that heads it.
    Fold { span: Span },
    /// Merge adjacent blocks into one rollup. No rows are shown to the model,
    /// because the children already hold the text it would be summarising.
    Rollup { rollup: Rollup },
}

/// The numbers of the plan the last planning pass chose, read by `gate_facts`.
#[derive(Clone, Copy)]
struct PlanRelease {
    eligible: u64,
    min_release: u64,
    floor: u64,
    rollup: bool,
}

/// What the last budget decision was. The plugin acts on `due` alone; the other
/// arms exist so a caller can tell "nothing to fold" from "a fold was possible
/// but the summariser is not reducing the projection".
enum FoldState {
    Idle,
    Due,
    /// The planner found nothing worth proposing: no span and no rollup can be
    /// formed at all. `terminal` reports this as `irreducible`, because there is
    /// nothing left that a fold could take.
    NoSpan,
    /// A plan existed and this turn declined to make it — because the configured
    /// gates said the plan was not worth a model call, or because the last summary
    /// gained nothing and another fold of the same material cannot gain either.
    /// The token names which of the two, and `terminal` publishes it under
    /// `not_converged`: the turn is over target with something left to try, which
    /// is a different fact from "nothing left to fold".
    Declined(&'static str),
}

/// What a sync's rows resolved to: either the rows this turn plans over, or the
/// `resync` reply that tells the shim to send everything again.
///
/// The two are one value because a refused prefix is not an error — it is an
/// answer, and a complete one. Returning `Result<Vec<Row>, Failure>` would have
/// had to turn `resync` into a `Failure` the caller reconstructs, which is how a
/// reply and an error come to differ in a field.
enum Ingress {
    Rows(Vec<Row>),
    Resync(serde_json::Value),
}

/// The token a declined turn publishes in its terminal certificate.
const DECLINED_STALLED: &str = "stalled_summary_gain";
const DECLINED_NUDGE: &str = "nudge_declined";
const DECLINED_BENEFIT: &str = "benefit_below_floor";
/// A plan existed, released enough, and was still not worth making: the fold's
/// break-even lifetime is longer than the lifetime the caller's own observations
/// predict. See [`Session::lifetime_decline`].
const DECLINED_LIFETIME: &str = "lifetime_below_break_even";

/// The fixed-point scale survival times are carried in: one turn is `1e6`.
///
/// The expected lifetime is a quotient of one survival curve by another, so it is
/// carried as an integer in millionths of a turn and every step of the Kaplan–Meier
/// product is floored. A floor can only understate the expectation, which is the
/// safe direction: an understated lifetime defers a fold that would have paid off,
/// where an overstated one makes a promise about a saving that does not exist.
const SURVIVAL_MICRO: u128 = 1_000_000;

/// The price of one token on the route the caller's request is billed by.
///
/// `cached` is what a token read back from a warm prefix costs (`p_c`) and `write`
/// is what a token written fresh costs (`p_w`): the two are equal on a two-price
/// route (`p_w = p_f`), and `write > cached` where the route surcharges cache
/// creation. Whole numbers in whatever unit the caller is billed in — the gate only
/// ever compares a ratio, so the unit cancels and the daemon never guesses one.
///
/// These are the caller's numbers and nobody else's. There is no tariff anywhere in
/// this daemon or its settings file, and none is invented here: a route the caller
/// did not describe is a route whose break-even floor is unknown, and the gate stands
/// down rather than assuming a price.
#[derive(Clone, Copy, Debug)]
struct Prices {
    cached: u64,
    write: u64,
}

/// One observable work seam the caller reports on a `sync`.
///
/// A seam is an occasion, not a measurement: the work reached a boundary the caller
/// can see — a checkpoint was taken, the ledger revision moved — and a reduction
/// taken at a boundary costs less than one taken in the middle of a step. It is a
/// new reading beside the caller's stated pressure and the capacity band, never a
/// replacement for either: the band keeps its own rule at all times.
#[derive(Clone, Copy, Debug)]
enum Seam {
    /// The caller took a checkpoint: a natural point to fold behind.
    Checkpoint,
    /// The caller's ledger revision advanced: the state the projection describes
    /// changed, so the projection is being rebuilt anyway.
    LedgerRevision,
}

/// One right-censored observation of how long a checked-out prefix stayed useful,
/// in calls.
///
/// `censored` is the whole point: an observation ends where the session ended or
/// where a later checkpoint truncated it, and that is a *lower bound* on the lifetime
/// that would have been observed had the measure kept running. Treating those as
/// ordinary deaths would pull the expectation down and make every fold look
/// unaffordable; treating them as complete would do the opposite. They are carried as
/// censored and the count is reported with the deferral.
#[derive(Clone, Copy, Debug)]
struct Observation {
    turns: u64,
    censored: bool,
}

/// The expected useful lifetime the observations support, with the censoring that
/// produced it.
///
/// What a caller states on `sync.evidence` lands in three places on the session —
/// [`Prices`], a `Vec<Seam>` and one of these — because each is read by a different
/// decision. The statement is never kept as a whole: an evidence value that states
/// none of the three takes exactly the path it took before the field existed, since
/// no price and no history leaves the break-even gate with nothing to decide on and
/// the reply with no key it did not carry before. That is what makes the addition
/// backwards compatible rather than a version.
#[derive(Clone, Copy, Debug)]
struct Survival {
    /// Restricted mean survival, in millionths of a turn.
    micro: u128,
    censored: u64,
    observed: u64,
}

/// The Kaplan–Meier restricted mean of a set of observed lifetimes, or `None` when
/// there are none.
///
/// The spec asks for a stochastic, right-censored survival expectation "rather
/// than a point estimate of remaining session length, because session termination
/// and later checkpoints truncate earlier ones". That is this: the product-limit
/// estimate of the survival curve over the observed turn counts, integrated from
/// zero to the largest observed turn. A censored observation leaves the risk set
/// at its own time without counting as a death, so it ends the observation without
/// ending the lifetime — which is exactly the truncation the spec names.
fn survival(observations: &[Observation]) -> Option<Survival> {
    if observations.is_empty() {
        return None;
    }
    let mut sorted = observations.to_vec();
    sorted.sort_by_key(|observed| observed.turns);
    let total = sorted.len() as u128;
    let censored = sorted.iter().filter(|observed| observed.censored).count() as u64;
    let mut curve: u128 = SURVIVAL_MICRO;
    let mut expectation: u128 = 0;
    let mut at = 0usize;
    let mut last: u64 = 0;
    while at < sorted.len() {
        let time = sorted[at].turns;
        let mut deaths: u128 = 0;
        let mut next = at;
        while next < sorted.len() && sorted[next].turns == time {
            if !sorted[next].censored {
                deaths += 1;
            }
            next += 1;
        }
        // The stretch since the previous observed time is lived at the survival the
        // curve had reached, before this time's events are taken out of it.
        expectation =
            expectation.saturating_add(curve.saturating_mul(time.saturating_sub(last) as u128));
        let risk = total - at as u128;
        if deaths > 0 && risk > 0 {
            // Floored, so the curve can only come out at or below the true one.
            curve = curve.saturating_mul(risk - deaths) / risk;
        }
        last = time;
        at = next;
    }
    Some(Survival { micro: expectation, censored, observed: sorted.len() as u64 })
}

/// Why a fold was deferred for its own economics, in the counts the caller can check.
///
/// Published only when the break-even gate alone deferred: a turn that proposed, that
/// made a structural move, or that deferred for one of the older reasons carries no
/// `deferred` key, so the key can never contradict the move the reply describes.
#[derive(Clone, Copy, Debug)]
struct Deferral {
    /// Expected useful lifetime, whole turns, floored.
    expected: u64,
    /// The lifetime this fold needs before it saves anything, whole turns, ceilinged;
    /// `None` when the fold cannot shrink the projection at all and no finite
    /// lifetime would pay for it.
    needed: Option<u64>,
    censored: u64,
    observed: u64,
}

impl Deferral {
    fn to_json(self) -> serde_json::Value {
        serde_json::json!({
            "reason": DECLINED_LIFETIME,
            "expected_turns": self.expected,
            "needed_turns": self.needed,
            "censored": self.censored,
            "observed": self.observed,
        })
    }
}

/// The numbers one proposal is decided by, whichever way they were chosen.
///
/// Both modes resolve to this: the shipped constants, or the fields of a validated
/// settings file. Every decision that used to read a constant now reads a value
/// from here, so "configured" and "shipped" differ in where a number came from and
/// not in the code path that uses it.
/// Characters the summariser prompt may carry when no settings file states a
/// budget: `min(summary_prompt_chars, floor(summary_input_share x
/// summariser_input_tokens) x 4)` over the shipped values, i.e.
/// `min(120_000, floor(0.75 x 200_000) x 4) = 120_000`.
///
/// Both factors matter. The share leaves room in the summariser's input window
/// for the instructions, the section headings and the answer the model writes;
/// the cap keeps a prompt from growing just because a model advertises a large
/// window. A planner bounded by the whole window (200_000 tokens = 800_000
/// characters) would hand the summariser a prompt it cannot answer, and the turn
/// would end as `summariser_unavailable` — the fold would be refused by the model
/// rather than being planned within what the model can read. Only the tests pin the
/// shipped figure; the daemon reads `limits.summary_prompt_chars`.
#[cfg(test)]
const PROMPT_CHARS: u64 = 120_000;

/// The same bound the shipped constants state, computed from a settings file:
/// `min(summary_prompt_chars, floor(summary_input_share x summariser_input_tokens)
/// x 4)`. C2 states the bound as the smaller of a configured cap and a share of
/// the summariser's input window, so neither factor may be dropped: the cap is a
/// policy decision, the share is what keeps the prompt answerable.
fn prompt_chars_of(settings: &crate::config::Config) -> u64 {
    let share = settings.limits.summary_input_share;
    let share_chars = settings
        .limits
        .summariser_input_tokens
        .saturating_mul(share.numerator())
        .checked_div(share.denominator())
        .unwrap_or(u64::MAX)
        .saturating_mul(4);
    settings.limits.summary_prompt_chars.min(share_chars)
}

#[derive(Clone, Copy, Debug)]
struct Policy {
    /// Tokens the projection is held to — three quarters of the window, or the
    /// configured share of it.
    ceiling: u64,
    /// Projection slots at the tail that are never proposed.
    keep_recent: usize,
    /// Rows a span must replace to be worth a summary.
    min_covered: usize,
    /// Gross tokens a span must release before it is worth a model call.
    min_release: u64,
    /// Divisor turning `max(limit, replaced)` into a fold's summary bound.
    leaf_divisor: u64,
    /// Divisor turning `limit` into a merge's summary bound, and into the size at
    /// which a standing block is called oversized.
    rollup_divisor: u64,
    /// Standing blocks at which merging comes before folding.
    frontier_cap: usize,
    /// Characters the summariser prompt may carry, instructions included. A span
    /// is cut to it: the rows go to the model verbatim, so a fold larger than the
    /// budget is a request the summariser cannot be handed.
    prompt_chars: u64,
    /// Characters one row may contribute to that prompt. A single lowered tool
    /// result can be larger than the whole budget (a 500 000-character answer
    /// against a 120 000-character prompt); each row is clipped to this many
    /// characters before it is sent, so the span is measured by what the prompt
    /// will actually carry instead of by the size of the row behind it.
    row_chars: u64,
    /// Gross tokens one span may release, so a fold cannot take the projection
    /// below the floor the policy protects (the recent tail plus the smallest
    /// coverable span). `u64::MAX` when the caller has no floor to state — the
    /// planner then cuts only by the prompt budget, which is every case that has
    /// no protected tail configured.
    release_cap: u64,
    /// `limits.summary_max_tokens`: the most the prompt may ask a summariser to
    /// write. `bound` is what the daemon accepts; asking for the whole of it
    /// invites the answer that gets refused, and a longer answer is a longer model
    /// call, so this caps the ask on top of the headroom [`summary_target`] keeps.
    summary_max: u64,
    /// `limits.fold_target_tokens`: the writing target of every fold on its first
    /// ask, as a ceiling. Zero states none, and the bound and `summary_max` decide.
    fold_target: u64,
    /// `limits.span_target_tokens`: tokens of history one checkpoint of a batched
    /// fold stands for. Zero proposes the selected span as a single unit, which is
    /// the unbatched shape; a positive value cuts the span at the cut points the
    /// rows already carry, so a fold that replaces a quarter of the window leaves
    /// several small checkpoints instead of one block too large to expand in a
    /// page. See [`cut_span`].
    span_target: u64,
    /// `limits.wide_merge_width`: the most neighbouring blocks one merge proposal
    /// may consume. One is the frozen rule, which the planner runs as its own
    /// search: the oldest adjacent equal-tier pair in row order, two blocks, no
    /// wider run tried. Above one the planner searches runs of two through this
    /// width, lowest tier first, and it also puts eager merging back — the merge
    /// moves ahead of the leaf fold and is taken whenever the frontier is at the
    /// cap, instead of standing down while span folds are available (see
    /// [`summariser_plan`] and `eager` there). The shipped default is one, so
    /// the daemon's behaviour is the frozen behaviour.
    wide_merge: usize,
    /// `limits.shared_guidance`: 0 leaves the retrieval guidance inside every
    /// envelope, 1 hoists it into one element per projection. A presentation
    /// choice, so it changes what a block is billed and nothing about which rows
    /// a fold may cover.
    shared: bool,
    /// `limits.auto_compression`: 0 keeps every fold proposal on the summariser
    /// path; 1 lets the planner prefer a fold whose replacement the host can
    /// resolve from the canonical ledger. A switch, not a measurement — it
    /// selects who writes the replacement text, never how much of it is allowed —
    /// and the shipped value is 0. [`Session::span_facts`] is its only reader, so
    /// the choice between the two producers lives in one function: with the
    /// switch off, not one byte of a proposal changes.
    auto_compression: bool,
}

/// One external-augmentation entry: caller-owned text the projection carries
/// beside the transcript rather than in place of it.
///
/// `slot` orders the entries among themselves and nothing else reads it. Two
/// entries may share a slot — the sort is stable, so the order they were stated
/// in survives — and the materialiser accepts equal anchors, so a whole set can
/// stand at the head of the conversation.
struct Augmentation {
    slot: u32,
    text: String,
}

struct Session {
    dir: PathBuf,
    name: String,
    /// The store the journal in `dir` belongs to, once one is attached. The receipt
    /// files (`.applied`, `.proposal`) are read as proof only when they name this
    /// store; see [`Session::receipts`].
    store: Option<StoreId>,
    /// Tokens of commits whose stamps are still missing. The daemon completes them
    /// itself: at attach, on every sync, and it never evicts the record of one of
    /// them, since that record is the only place the stamp's provenance survives.
    stamp_owed: Vec<String>,
    limit: u64,
    host: Option<DurableHost>,
    floor: Option<FloorFile>,
    /// The caller's external augmentation for this session, in the order it
    /// was stated. Absent from a sync means the sync says nothing about it and
    /// this keeps its value; `[]` is a statement that there is now none.
    augmentation: Vec<Augmentation>,
    ids: Vec<String>,
    pending: Option<Pending>,
    /// The last standing proposal a structural move ended, with the reason it was ended. A
    /// later commit of its token is answered with that reason rather than `no_fold`.
    ended_proposal: Option<(String, String)>,
    next_proposal: u64,
    fold_state: FoldState,
    /// Tokens before minus tokens after the last committed fold. Negative means
    /// the summary was larger than what it replaced.
    summary_gain: Option<i64>,
    /// Projection size right after the last fold that gained nothing. While the
    /// projection is no larger than this, folding again would buy another model
    /// call and the same request; once a turn makes it larger there is new
    /// material to try on.
    stalled_at: Option<u64>,
    /// The release numbers of the plan the last planning pass chose. Cleared at the start of
    /// each pass, so it only ever describes the last sync's own plan.
    plan_release: Option<PlanRelease>,
    /// The id the kernel will mint next. `History` keeps this privately and exposes
    /// no getter, so the adapter counts it: it is the one value the lineage file has
    /// to record to reopen a store without re-deriving ids the kernel never bound.
    next_id: u64,
    /// Set when recovery found a marker whose transition was already recorded and
    /// cleared it, so the first reply can say so instead of leaving the operator to
    /// wonder why the store reopened without a rewrite.
    cleared_transition: bool,
    /// How many render views this session has asked the kernel for. Not persisted
    /// and not a policy input: it exists so a check can see that a quiet turn — one
    /// that fits its window and decides nothing — issues no view at all.
    views_issued: u64,
    /// Access stamp for the daemon's least-recently-used eviction. Not persisted:
    /// it orders in-memory entries only.
    last_used: u64,
    /// The covered sets a split or a refused merge has already been planned for,
    /// under the history they were recorded against. Both are the same rule seen
    /// from two sides: a block that was taken apart must not be put back together
    /// by the merge that recreates it, and a merge the model answered over its
    /// bound must not be asked for again. Neither may return until the host's rows
    /// change, so the record is keyed by the history it was made under rather than
    /// by block identity — a split retires its children and the merge that would
    /// recreate them names fresh blocks, which is exactly what an identity key
    /// cannot see. See [`Suppression`].
    suppressed: Suppression,
    /// Covered sets whose summary came back over the bound, and the size it came
    /// back at, under the history they were refused for. Bounds how long a leaf
    /// span may keep costing a model call it cannot satisfy. See [`LeafRefusals`].
    leaf_refusals: LeafRefusals,
    /// The payload rows withheld from the projection under the history they were
    /// withheld for. Written ahead of the reply that leaves them out, so a crash
    /// between the record and the reply leaves the same projection, never one the
    /// shim was not told about. See [`Obligations`].
    obligations: Obligations,
    /// Commits appended since the journal was last rewritten as one checkpoint.
    /// In-memory only: after a restart the journal is long again, so recovery sets
    /// it to one short of the cadence and the first commit compacts.
    commits_since_compact: u32,
    /// A hard bound on the moves one `structure()` pass may take, overriding the
    /// bound derived from the rows and blocks the session started with. Nothing in
    /// production sets it: the derived bound is what ships, and the override
    /// exists so a test can prove the pass stops when the bound bites instead of
    /// spinning.
    move_cap: Option<usize>,
    /// What the last checkpoint attempt did, for `status`. A failed attempt is
    /// recorded rather than thrown: it costs disk, not correctness.
    compaction: Option<serde_json::Value>,
    /// Views issued for one commit and waiting to be released at the start of the
    /// next one.
    ///
    /// `D15` drops a view as soon as its commit is durable, because a retained
    /// view is serialised in full into every later payload. Dropping it *inside*
    /// the commit that wrote that payload makes the in-memory state stop encoding
    /// to what the journal holds, and `Store::compact` refuses a checkpoint whose
    /// candidate differs from the committed bytes by so much as one byte — the
    /// `TipMismatch` that stopped every checkpoint from landing. So the drop is
    /// deferred by one turn: the payload and the state agree at the moment the
    /// checkpoint is taken, and the view is gone before the next payload is
    /// written. The set is bounded by the moves one turn may take.
    retired_views: Vec<ViewId>,
    /// The validated settings file this session runs under. Copied from the daemon
    /// when the session is opened, so the policy cannot change under a store that
    /// was recovered against it. There is no `None`: `main` refuses to start without
    /// `--settings`, so the binary has no path to the compiled constants, and the
    /// only way to build a `Session` is with a parsed file (the tests parse the
    /// shipped one explicitly).
    settings: config::Config,
    /// Projection size at the last committed fold — the baseline a configured
    /// growth gate counts from. `None` means no fold has been accepted yet, or the
    /// lineage predates the field, and the whole projection counts as growth: a
    /// recovered session must not wait for a threshold it has already passed.
    growth: Option<u64>,
    /// The `deficit` the caller stated on this request: how far the request it
    /// actually dispatched was over `target_tokens`, by the caller's own count.
    /// `0` means the caller is inside or said nothing.
    ///
    /// N12: the daemon used to accept this field and discard it, so a shim that
    /// looped "sync again with the measured deficit" got byte-identical answers
    /// forever. It is evidence of pressure the daemon cannot see for itself — its
    /// own estimate is of the projection, not of what the shim put on the wire —
    /// and it is read only there (see [`Session::pressure_reached`]): it never
    /// restates `target_tokens` and never changes what a fold must release.
    deficit: u64,
    /// The caller's own measurement of the request it dispatched on the previous
    /// turn (`measured.tokens`) plus the non-row bytes it adds (`overhead.chars`
    /// in the daemon's `chars/4` basis). `None` when the caller sent neither.
    ///
    /// N12: accepted for the daemon's cost model and used in the pressure
    /// predicate only, exactly as `PROTOCOL-V2.md:142-147` describes.
    measured: Option<u64>,
    /// The projection size this session last answered with. Two syncs that report
    /// the same size while the caller adds bytes the daemon cannot see mean the
    /// daemon has nothing new to work with and would answer identically — the state
    /// the caller's repeat check turns into an `over_budget` refusal. Read only by
    /// [`Session::pressure_reached`].
    seen: Option<u64>,
    /// The non-row bytes the caller states it adds on top of the rows
    /// (`overhead.chars / 4`), kept apart from `measured` so the band question can
    /// be asked of the whole request even on a turn whose row measurement the
    /// caller did not restate.
    ///
    /// N12/O2: the daemon's projection is not the request. A request carries the
    /// system prompt and tool schemas the shim adds (14 327 chars in the tools-60k
    /// arm), and the daemon's own `chars/4` measure of its rows therefore sits
    /// below the size the caller will actually dispatch. Counting the stated
    /// overhead into the band closes that dead zone: without it the daemon reports
    /// `pressured false` at 34 421 of a 34 634 ceiling while the caller is one
    /// token over its 45 058 budget and has nothing to ask for, so the turn is
    /// refused `over_budget` on a repeated answer.
    overhead: u64,
    /// The route's prices as the caller stated them on this request, or `None` when
    /// it stated none or stated no break-even it could pay. Carried, never derived:
    /// see [`Prices`].
    prices: Option<Prices>,
    /// The work seams this turn reported. Per-turn like the three fields above: a
    /// seam is an occasion, and an occasion that has passed is not pressure on the
    /// next turn.
    seams: Vec<Seam>,
    /// This turn's right-censored lifetime expectation, or `None` when the caller
    /// stated no history. Also per-turn: the caller restates the history it wants the
    /// expectation computed over, and a daemon that accumulated them would be
    /// averaging repeats of the same observation.
    survival: Option<Survival>,
    /// Why the break-even gate deferred this turn, if it did. Set only by
    /// [`Session::lifetime_decline`] on the gate-alone path and cleared at the head of
    /// every turn, so a reply can never publish a deferral for a turn whose fold it
    /// dispatched.
    deferred: Option<Deferral>,
    /// What the lineage file on disk already states. Read once when the session
    /// opens, then advanced by each append, so the ordinary sync path never reads
    /// the file it is about to extend. See [`LineageLog`].
    lineage: RefCell<Option<LineageLog>>,
    /// Perf prototype: resumable digest of the held prefix (see `proto.rs`).
    held_digest: RefCell<proto::PrefixDigest>,
    /// Perf prototype: what the held-row file states, trusted only under its stamp.
    held_mirror: RefCell<Option<proto::HeldMirror>>,
    /// Perf prototype: `raw_json` of the rows the last reconcile saw.
    raw_cache: RefCell<proto::RawCache>,
    /// Perf prototype: journal size right after the last checkpoint.
    last_compacted: Option<u64>,
    /// Perf prototype (I1): the rows the last successful `want_base` sync planned over.
    rows_base: Option<(String, Vec<Row>)>,
    /// Perf prototype (I1): leading rows of this sync known identical to the last one.
    known_prefix: usize,
    /// F1: the next lineage append skips its flush (append-only sync path).
    lineage_defer: std::cell::Cell<bool>,
    /// F1: the lineage has appended bytes that are not yet flushed.
    lineage_dirty: std::cell::Cell<bool>,
    /// The section a row was delivered with, once one was.
    ///
    /// A section is not a function of the history — it is a function of what the
    /// model can still see — so it is kept here rather than derived at each
    /// report: the turn that carried it is part of the conversation, and a later
    /// report must not rewrite what an earlier turn already sent. Keyed by row,
    /// never by row name, so a name that moves takes its section with it. A
    /// section whose pointers no longer name presented rows is not reused: the
    /// coverage it claimed is unknown, so the row is decided again.
    ///
    /// Nothing here is written to the lineage or the journal. A restarted daemon
    /// starts with no sections, which means every row is decided from scratch —
    /// the conservative direction, since a section is only ever used when it is
    /// strictly shorter than the row.
    sections: HashMap<MsgId, section::Section>,
    /// Test only: the lineage bytes that are durable as of the last flush.
    #[cfg(test)]
    durable_lineage: std::cell::RefCell<Option<Vec<u8>>>,
}

/// How many covered sets are remembered for one history before the daemon stops
/// taking structural moves that would need a new one.
///
/// Overlap between sets is legitimate: a refusal key is a rollup's covered span
/// and can cross several blocks, and coverage can be redistributed between blocks
/// without the host's rows changing, so a later split can name rows an earlier
/// snapshot already named. Only an exactly equal set is a duplicate; nothing here
/// treats overlap as corruption, and nothing here evicts to make room. At the cap
/// the daemon fails closed instead: no split is taken (so nothing is mutated
/// without a written record) and no merge is offered (so no refusal can arise that
/// there would be no room to remember). The turn then stays over its known budget
/// and the harness hook refuses it, which is why the cap is a bound on structural
/// work and not a dispatch path.
const SUPPRESSED_CAP: usize = 64;

/// How many commits may be appended before the journal is rewritten as a single
/// checkpoint.
///
/// `Journal::append` writes the whole state with every commit, so an uncompacted
/// journal costs one state per commit: the store grows with the number of folds a
/// session has seen, not with the size of the conversation in play. A checkpoint
/// is written at any point once a commit is durable — it replaces the journal with
/// one committed pair holding exactly the tip the kernel holds, writes it to a
/// temporary file, reads it back and renames it, so an interruption leaves either
/// the old journal or the new checkpoint and both recover to the same state. What
/// the cadence buys is a journal bounded by roughly this many states instead of by
/// the session's lifetime; it changes no state and moves no revision, so a fold
/// that lands between two checkpoints is no less durable for it.
///
/// The number is small on purpose: a checkpoint costs one write the size of the
/// state and one read-back, so amortised over this many commits it is well under
/// what the appends it replaces cost. Eight is what keeps the journal near two
/// states' worth of a long session rather than thirty-two: the state of a
/// 600-turn session is a few hundred kilobytes of covered rows, so the cadence
/// multiplied by that is the journal's real ceiling.
const COMPACT_EVERY: u32 = 8;

/// The first line of a lineage record log. A file whose first line is not exactly
/// this is a version 1 snapshot: one JSON object, as `Lineage::to_json` writes it —
/// or a record log under the format's former name, `former::LINEAGE_HEADER`, which
/// replays by the same rules and is converted by the same first write.
/// Reading never rewrites: the snapshot is converted on the first write that has to
/// change it, and that conversion is the last whole-file write of that shape.
const LINEAGE_HEADER: &str = r#"{"format":"folder-oc2-lineage","version":2}"#;

/// The format this daemon writes, and the highest one it reads.
///
/// Three added the positional facts — `{"append":[…]}` and `{"keep":N}` — that a
/// version 2 reader does not know: it skips those lines and replays the file as
/// empty, then answers from the journal. The number is what makes that difference
/// visible instead of a silent short reading, and this daemon refuses a file that
/// declares anything above it rather than appending to facts it cannot see. A
/// version 2 file still replays under the rules it was written with, and the first
/// write that changes it converts it whole.
const HELD_VERSION: u64 = 3;

/// The first line of the held-row log.
///
/// The record used to be one JSON array rewritten in full on every sync, which made
/// a session's writes quadratic in its length: 733 MB written over 56 turns of a
/// 1.75 MB row set (N10). It is a log now. Each later line states one fact about
/// the row list — rows to append, a prefix to keep, rows to drop, or a reset — so a
/// sync appends only what changed, and a fold appends the rows it retired instead
/// of rewriting every row that survived.
const HELD_HEADER: &str = r#"{"format":"folder-oc2-held","version":3}"#;

/// The size at which the held-row log is rewritten rather than appended to.
///
/// The log only grows, so without a bound a long session leaves every row it ever
/// held in the file it reads on start. Rewriting is one atomic replace of the rows
/// held now; the floor keeps a small session (`desktop` runs of a few hundred rows)
/// from paying that rewrite for a file that is already smaller than a page of them.
const HELD_COMPACT_BYTES: usize = 4 << 20;

/// The journal size below which a checkpoint is not worth its write.
///
/// Below this the file holds a handful of states; rewriting it reclaims almost
/// nothing. The floor also keeps a fresh session from checkpointing a journal it
/// has only just created.
const COMPACT_FLOOR: u64 = 256 * 1024;

/// The journal size that asks for a checkpoint on its own.
///
/// A commit count is not a size bound. Each commit appends the whole state, and
/// the state grows with the history it covers, so eight commits of a long
/// session can hold megabytes while eight commits of a short one hold hundreds
/// of kilobytes — and a session that commits rarely (few folds, many quiet
/// turns) may never reach the count at all. The file's own length is what the
/// bound is about, so it is also a trigger: past this, the next commit
/// checkpoints whatever the count says.
///
/// What the bound promises is a shape, not a number: a store is two states plus
/// this much plus the records of the turn in flight, so it does not grow with the
/// turn count. The magnitude follows the window, because a state is a projection
/// of the window it was built for -- at a two-hundred-thousand-token window one
/// state measures about thirteen megabytes and two of those are already past any
/// single-digit-megabyte figure, while an eight-thousand-token window keeps the
/// same bound inside a couple of megabytes.
const COMPACT_BYTES: u64 = 2 * 1024 * 1024;

/// A covered-set memory bound to one history.
///
/// `epoch` and `len` identify the history: every conforming mutation changes one
/// of them (`append*` lengthens the history, `rewrite` advances the epoch even
/// when the length is unchanged), so a record made under one history stops
/// applying the moment the host's rows change and starts applying again only if
/// the same history is somehow restored. The epoch is also what the lineage file
/// already persists and what `Lineage::replay` re-derives, so the mark survives a
/// restart without a new identity scheme.
///
/// This record holds the *splitter's* statement — these rows are not worth
/// merging, they came apart on purpose — and that statement is about the rows
/// themselves, so it is right for an append to retire it: new material beside the
/// rows can make merging them worth it again. A refused *answer* is a different
/// statement, and it lives in `LeafRefusals`, keyed by the epoch alone, because
/// the summary that came back too long says nothing about the rows that arrived
/// afterwards. Merges used to be recorded here too, and the cost was measured: a
/// merge refused as over bound was asked again at the identical ask on the next
/// turn, and an append cleared the record, so one pair was asked five and another
/// seven times (pilot: 12 refusals, 489.6 s, no commits). So `epoch`/`len` stays
/// exactly as it is, and the refused size that makes a retry cheaper is read from
/// `LeafRefusals` — the divergence is deliberate, not an oversight.
#[derive(Clone, Debug, Default)]
struct Suppression {
    epoch: u64,
    len: usize,
    covers: Vec<BTreeSet<MsgId>>,
}

impl Suppression {
    fn same_history(&self, history: &History) -> bool {
        self.epoch == history.epoch().0 && self.len == history.items().len()
    }

    /// Whether `covered` was already split under this history.
    fn holds(&self, history: &History, covered: &BTreeSet<MsgId>) -> bool {
        self.same_history(history) && self.covers.iter().any(|set| set == covered)
    }

    /// Whether remembering one more set would need room this record does not have.
    fn full(&self, history: &History) -> bool {
        self.same_history(history) && self.covers.len() >= SUPPRESSED_CAP
    }

    /// Record `covered` for `history`, or explain why it cannot be recorded.
    ///
    /// A different history replaces the whole record: the suppressions were about
    /// a set of rows that no longer is what they were, and the user rule ends them
    /// at exactly that point. The same covered set twice is one record, since the
    /// second split of a block already taken apart cannot happen — but the same
    /// *rows* in a different set is a new record and is kept.
    fn record(&mut self, history: &History, covered: BTreeSet<MsgId>) -> Result<(), Failure> {
        if !self.same_history(history) {
            self.epoch = history.epoch().0;
            self.len = history.items().len();
            self.covers.clear();
        }
        if self.covers.iter().any(|set| *set == covered) {
            return Ok(());
        }
        if self.covers.len() >= SUPPRESSED_CAP {
            return Err(Failure::new(
                "merge_memory",
                &format!(
                    "{} covered sets are already remembered for this history, which is the cap; \
                     the rows are left as they are rather than evicting a set the rule still applies to",
                    self.covers.len()
                ),
            ));
        }
        self.covers.push(covered);
        Ok(())
    }

    /// The record as the lineage file stores it.
    fn document(&self, history: &History) -> Option<SuppressDocument> {
        if !self.same_history(history) || self.covers.is_empty() {
            return None;
        }
        Some(SuppressDocument {
            epoch: self.epoch,
            len: self.len as u64,
            covers: self
                .covers
                .iter()
                .map(|set| set.iter().map(|id| id.0).collect())
                .collect(),
        })
    }
}

/// The suppression record in the form the lineage file carries.
///
/// Optional in the file: a store written before this was recorded replays with no
/// suppressions, which is correct for it — the rule it enforces starts from the
/// first split a daemon with the field takes.
#[derive(Clone)]
struct SuppressDocument {
    epoch: u64,
    len: u64,
    covers: Vec<Vec<u64>>,
}

impl SuppressDocument {
    fn suppression(&self) -> Suppression {
        Suppression {
            epoch: self.epoch,
            len: self.len as usize,
            covers: self
                .covers
                .iter()
                .map(|set| set.iter().copied().map(MsgId).collect())
                .collect(),
        }
    }
}

/// Leaf spans whose summary came back over the bound, under this history.
///
/// A refusal is about the answer, not about the rows, so the span is worth one more
/// try with a smaller ask, measured against the size that actually came back. This
/// record also decides when the retries are spent and the span stops being offered
/// at all (`LeafRefusals::exhausted`, consulted by [`plan_for`]). It is deliberately
/// not `Suppression`: that record means "these rows are not worth folding", and a
/// leaf refusal says nothing about the rows. Appending unrelated rows leaves the
/// covered span unchanged, so its refusal survives appends. A history rewrite
/// advances the epoch and invalidates the lesson.
const LEAF_REFUSAL_RETRIES: u8 = 1;

#[derive(Clone, Debug, Default)]
struct LeafRefusals {
    epoch: u64,
    entries: Vec<LeafRefusal>,
}

#[derive(Clone, Debug)]
struct LeafRefusal {
    covered: BTreeSet<MsgId>,
    /// Size, in tokens, of the summary the daemon refused.
    size: u64,
    /// What was refused, or that the call was merely silent.
    kind: RefusalKind,
    /// How many summaries this covered set has had refused. A silence is not one.
    attempts: u8,
}

/// Why a fold produced nothing, as far as the daemon can tell.
///
/// The first three are judgements about the answer: it overshot the bound it was
/// given, the strict section parse refused it, or it carried no text. They are the
/// only kinds that may spend a span's retry and shrink its next ask.
///
/// `Timeout` is not that judgement. It is the shim's own bound expiring on a call the
/// daemon did make, which says nothing about these rows, so it is recorded for the
/// disposition and is invisible to `refused_size` and `exhausted`: latency never
/// halves an ask and never retires a span.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum RefusalKind {
    Overshoot,
    Sections,
    Empty,
    Timeout,
}

impl RefusalKind {
    /// Whether this kind is a judgement about the answer rather than about latency.
    fn refuses(self) -> bool {
        !matches!(self, RefusalKind::Timeout)
    }
}

/// What a history mark is: the pair `Suppression` compares, taken by value so a
/// record can be updated while the host itself is only borrowed.
fn history_marks(history: &History) -> (u64, usize) {
    (history.epoch().0, history.items().len())
}

impl LeafRefusals {
    fn same_history(&self, marks: (u64, usize)) -> bool {
        self.epoch == marks.0
    }

    /// The size of the summary refused for `covered` under this history, if one was.
    ///
    /// A silence is not a refused summary and never surfaces here: a timeout would
    /// otherwise halve the next ask for a span nobody has learned anything about.
    fn refused_size(&self, marks: (u64, usize), covered: &BTreeSet<MsgId>) -> Option<u64> {
        if !self.same_history(marks) {
            return None;
        }
        self.entries
            .iter()
            .find(|entry| &entry.covered == covered && entry.kind.refuses())
            .map(|entry| entry.size)
    }

    /// Whether `covered` has used up its retry under this history.
    ///
    /// One re-offer at a smaller ask, then nothing: a span that keeps coming back
    /// is a model call per turn that cannot land, which is how the live pilot
    /// spent two minutes on rows it had already refused twice. Only a refusal about
    /// the answer counts, so no number of timeouts can retire a span.
    fn exhausted(&self, marks: (u64, usize), covered: &BTreeSet<MsgId>) -> bool {
        if !self.same_history(marks) {
            return false;
        }
        self.entries.iter().any(|entry| {
            &entry.covered == covered && entry.kind.refuses() && entry.attempts > LEAF_REFUSAL_RETRIES
        })
    }

    /// Record one disposition for `covered` and report how many summaries that span
    /// has had refused.
    ///
    /// A refusal about the answer replaces whatever the span knew, because the newer
    /// summary is the one that was judged. A silence never does: it leaves an existing
    /// refusal's kind, size and retry count exactly as they were, so a timeout neither
    /// spends the retry nor forgets how much was asked last time.
    fn record(&mut self, marks: (u64, usize), covered: BTreeSet<MsgId>, size: u64, kind: RefusalKind) -> u8 {
        if !self.same_history(marks) {
            self.epoch = marks.0;
            self.entries.clear();
        }
        if let Some(entry) = self.entries.iter_mut().find(|entry| entry.covered == covered) {
            if !kind.refuses() {
                return entry.attempts;
            }
            entry.attempts = entry.attempts.saturating_add(1);
            entry.size = size;
            entry.kind = kind;
            return entry.attempts;
        }
        let attempts = u8::from(kind.refuses());
        self.entries.push(LeafRefusal { covered, size, kind, attempts });
        if self.entries.len() > SUPPRESSED_CAP {
            // Bounded like the suppression record: the oldest lesson goes, never a
            // newer one. Losing one costs an extra ask, not a promise.
            self.entries.remove(0);
        }
        attempts
    }
}

/// How many payload sets one history may withhold before the daemon stops
/// withholding at all.
///
/// An obligation costs no kernel state and no proposal id, but it is still a
/// promise the shim has to honour, so the number is bounded: at the cap the daemon
/// takes no further omission, the turn stays over its known budget, and the hook
/// refuses it. That is the same fail-closed shape the suppression cap uses, and
/// for the same reason — a bound that silently dropped a record would hand the
/// shim a projection it cannot check against anything.
const OBLIGATION_CAP: usize = 32;

/// Rows the daemon has withheld from the projection under one history.
///
/// An obligation is not a suppression: a suppression is a structural decision the
/// kernel must not revisit, while this is the daemon's promise that a row the
/// kernel still renders will not be sent. The kernel's `Op::Exclude` is what removes
/// a row from the store's projection for good, and that is more than a budget
/// decision may do — a payload is withheld to fit this turn, and if the host sends
/// more material and the window sits differently the row may be sent after all. So
/// the record lives here, keyed by the history it was made under exactly like
/// [`Suppression`], written ahead of the reply that relies on it, and it expires the
/// moment the host's rows change.
#[derive(Clone, Debug, Default)]
struct Obligations {
    epoch: u64,
    len: usize,
    /// Each withheld payload set with what it cost while it was rendered.
    sets: Vec<(BTreeSet<MsgId>, u64)>,
}

impl Obligations {
    fn same_history(&self, history: &History) -> bool {
        self.epoch == history.epoch().0 && self.len == history.items().len()
    }

    /// Every row withheld under this history.
    fn rows(&self, history: &History) -> BTreeSet<MsgId> {
        if !self.same_history(history) {
            return BTreeSet::new();
        }
        self.sets.iter().flat_map(|(rows, _)| rows.iter().copied()).collect()
    }

    /// Record one withheld set for `history`.
    ///
    /// A different history replaces the whole record: rows were withheld to fit a
    /// projection the host has since changed, and the promise does not outlive the
    /// rows it was about. Recording the same set twice is one record; the caller
    /// has already priced it, and the cap is explained rather than evaded.
    ///
    /// There is no `full` companion to `Suppression::full`: the cap is enforced
    /// here, by refusing the set, and a caller that wants to know whether it is at
    /// the cap learns it from that refusal. The count is not a policy input
    /// anywhere else.
    fn record(&mut self, history: &History, rows: BTreeSet<MsgId>, tokens: u64) -> Result<(), Failure> {
        if !self.same_history(history) {
            self.epoch = history.epoch().0;
            self.len = history.items().len();
            self.sets.clear();
        }
        if self.sets.iter().any(|(set, _)| *set == rows) {
            return Ok(());
        }
        if self.sets.len() >= OBLIGATION_CAP {
            return Err(Failure::new(
                "obligations",
                &format!(
                    "{} payload sets are already withheld for this history, which is the cap; \
                     the turn keeps its rows rather than evicting a record the shim is checking against",
                    self.sets.len()
                ),
            ));
        }
        self.sets.push((rows, tokens));
        Ok(())
    }

    /// Drop rows from the record because a block now stands for them.
    ///
    /// A withheld row is left out of the projection, and a summary may not reach
    /// it (`report` refuses that state). So the moment a row becomes covered —
    /// by a digest, a split or a merge — the promise about it has to go: the row
    /// no longer renders, and the block's text is the daemon's own bounded
    /// rendering rather than the material the obligation was made about. The
    /// count is re-priced from what is still withheld, so a set whose rows have
    /// all been released disappears instead of lingering as a stale record.
    fn release(&mut self, history: &History, rows: &BTreeSet<MsgId>) {
        if !self.same_history(history) {
            return;
        }
        for (set, tokens) in self.sets.iter_mut() {
            if !set.iter().any(|id| rows.contains(id)) {
                continue;
            }
            set.retain(|id| !rows.contains(id));
            *tokens = set
                .iter()
                .filter_map(|id| {
                    history
                        .position(*id)
                        .map(|position| budget::estimate_tokens(stored_text(&history.items()[position].content)))
                })
                .sum();
        }
        self.sets.retain(|(set, _)| !set.is_empty());
    }

    /// The record as the lineage file stores it.
    fn document(&self, history: &History) -> Option<ObligationDocument> {
        if !self.same_history(history) || self.sets.is_empty() {
            return None;
        }
        Some(ObligationDocument {
            epoch: self.epoch,
            len: self.len as u64,
            sets: self
                .sets
                .iter()
                .map(|(rows, tokens)| (rows.iter().map(|id| id.0).collect(), *tokens))
                .collect(),
        })
    }
}

/// The withheld sets in the form the lineage file carries.
///
/// Optional in the file, like the merge memory: a store written before this
/// existed replays with nothing withheld, which is right for it — no reply ever
/// promised the shim those rows were gone.
#[derive(Clone)]
struct ObligationDocument {
    epoch: u64,
    len: u64,
    sets: Vec<(Vec<u64>, u64)>,
}

impl ObligationDocument {
    fn obligations(&self) -> Obligations {
        Obligations {
            epoch: self.epoch,
            len: self.len as usize,
            sets: self
                .sets
                .iter()
                .map(|(rows, tokens)| (rows.iter().copied().map(MsgId).collect(), *tokens))
                .collect(),
        }
    }
}

/// The two-element bound of a proposal's `sources`: first and last handle, or
/// null when there is nothing to name. A one-row leaf therefore states the same id
/// twice, which is what the pair means for a leaf (PROTOCOL-V2.md:41).
fn proposal_span(shown: &[String]) -> serde_json::Value {
    match (shown.first(), shown.last()) {
        (Some(first), Some(last)) => serde_json::json!([first, last]),
        _ => serde_json::Value::Null,
    }
}

impl Session {
    /// Releases a proposal whose lease has run out.
    ///
    /// The lease is longer than the shim's own timeout on purpose: a turn that stops
    /// waiting leaves its proposal standing, so the answer it already paid for can
    /// still be committed. Past the lease the answer can no longer land, and the
    /// span's disposition is recorded as a silence — visible, and unable to spend the
    /// retry or shrink the next ask.
    fn expire_pending(&mut self) {
        if self.pending.as_ref().is_some_and(|pending| !lease_running(pending)) {
            self.refuse_pending(0, RefusalKind::Timeout);
            self.pending = None;
        }
    }

    /// Records a disposition against the rows the pending proposal covers.
    ///
    /// The refusals are one rule with three ways in — a batch the strict parse
    /// refused, a section or a leaf over its bound, and an answer that carried no
    /// text (`reason: "empty"` on `abandon`). Recording one is what makes the next
    /// plan offer those rows as a single summary (`batch` cuts nothing for a span
    /// with a refused answer) and what stands them down after the second refusal
    /// (`LeafRefusals::exhausted`): one fallback, then no more asking. The refusal
    /// is keyed by the union of covered rows, so a batch and its single-summary
    /// fallback are the same attempt under a different shape.
    ///
    /// A [`RefusalKind::Timeout`] is the fourth way in and is not a refusal: the
    /// shim stopped waiting on a call the daemon did make, which says nothing about
    /// these rows, so it is recorded and remembered by nothing else.
    fn refuse_pending(&mut self, size: u64, kind: RefusalKind) {
        let Some(covered) = self.pending.as_ref().and_then(|pending| pending.plan.covered_set()) else {
            return;
        };
        let Some(marks) = self.host.as_ref().map(|host| history_marks(&host.history)) else {
            return;
        };
        self.leaf_refusals.record(marks, covered, size, kind);
    }

    /// Drops the pending proposal and records why it produced nothing.
    fn drop_pending(&mut self, size: u64, kind: RefusalKind) {
        self.refuse_pending(size, kind);
        self.pending = None;
        self.fold_state = FoldState::Idle;
    }

    fn new(dir: PathBuf, id: &str, limit: u64, settings: config::Config) -> Session {
        Session::named(dir, sanitize(id), limit, settings)
    }

    /// A session with no history, under a name that is already sanitized. Every field
    /// that is derived from a history starts empty here, so a reset that rebuilds from
    /// this constructor cannot leave one behind.
    fn named(dir: PathBuf, name: String, limit: u64, settings: config::Config) -> Session {
        Session {
            dir,
            name,
            store: None,
            stamp_owed: Vec::new(),
            limit,
            host: None,
            floor: None,
            augmentation: Vec::new(),
            ids: Vec::new(),
            pending: None,
            ended_proposal: None,
            next_proposal: 1,
            fold_state: FoldState::Idle,
            summary_gain: None,
            stalled_at: None,
            plan_release: None,
            next_id: 1,
            cleared_transition: false,
            last_used: 0,
            suppressed: Suppression::default(),
            leaf_refusals: LeafRefusals::default(),
            obligations: Obligations::default(),
            commits_since_compact: 0,
            move_cap: None,
            compaction: None,
            retired_views: Vec::new(),
            views_issued: 0,
            settings,
            growth: None,
            deficit: 0,
            measured: None,
            seen: None,
            overhead: 0,
            prices: None,
            seams: Vec::new(),
            survival: None,
            deferred: None,
            lineage: RefCell::new(None),
            held_digest: RefCell::new(proto::PrefixDigest::default()),
            held_mirror: RefCell::new(None),
            raw_cache: RefCell::new(proto::RawCache::default()),
            sections: HashMap::new(),
            last_compacted: None,
            rows_base: None,
            known_prefix: 0,
            lineage_defer: std::cell::Cell::new(false),
            lineage_dirty: std::cell::Cell::new(false),
            #[cfg(test)]
            durable_lineage: std::cell::RefCell::new(None),
        }
    }

    /// Replace the policy a test session was opened with. Test-only: the binary has
    /// exactly one policy, the file named on the command line.
    #[cfg(test)]
    fn configured(mut self, settings: config::Config) -> Session {
        self.settings = settings;
        self
    }

    /// The economic trigger's settings, as the file states them.
    fn economic_limits(&self) -> EconomicLimits {
        let limits = &self.settings.limits;
        EconomicLimits {
            range: limits.fold_range_tokens,
            tail: limits.fold_keep_tail_tokens,
            target: limits.fold_target_tokens,
            gate: RollupGate {
                thresholds: self.settings.settings.tier_nudge_tokens,
                tier_mass_share: limits.tier_mass_share,
                // This store writes a leaf at tier 0, so a merge of leaves is judged by `t1`.
                leaf_tier: 0,
            },
        }
    }

    /// The numbers one proposal is decided by, resolved once per decision.
    ///
    /// Every one of them comes from the file this session was opened with. There is
    /// no second branch: a compiled constant is not reachable from a running
    /// daemon, so a `Policy` cannot differ from the file because a file was absent.
    fn policy(&self) -> Policy {
        let settings = &self.settings;
        Policy {
            ceiling: self.ceiling_tokens(),
            keep_recent: settings.settings.selection.keep_recent,
            min_covered: settings.settings.selection.min_covered,
            min_release: settings.settings.selection.min_release,
            leaf_divisor: settings.leaf_bound_divisor,
            rollup_divisor: settings.rollup_bound_divisor,
            frontier_cap: settings.frontier_cap,
            prompt_chars: prompt_chars_of(settings),
            row_chars: self.summary_row_chars(),
            // Set per turn in `maybe_propose`, where the projection size is known;
            // the policy alone cannot say how much room is left above the floor.
            release_cap: u64::MAX,
            summary_max: settings.limits.summary_max_tokens,
            fold_target: settings.limits.fold_target_tokens,
            span_target: settings.limits.span_target_tokens,
            wide_merge: settings.limits.wide_merge_width,
            shared: settings.limits.shared_guidance,
            auto_compression: settings.limits.auto_compression,
        }
    }

    /// The token budget the projection is held to.
    ///
    /// A configured band is the whole point of stating one, so it replaces the
    /// shipped three quarters rather than capping it: a file that asks for half the
    /// window is not asking for the smaller of half and three quarters.
    ///
    /// This is where a *fold* stops being generous, not where the conversation has
    /// to end: a summary may take at most this share of the window, and the recent
    /// tail is measured against it. Where the projection has to come back to is the
    /// target the caller stated (`Session::limit`) — see `pressure_reached`.
    /// The largest projection this session should end a turn with.
    ///
    /// `target_tokens` is the caller's number (`PROTOCOL-V2.md:31`), and the
    /// caller applies `max_context_pressure` to *its* window before stating it:
    /// with a 1 027 743-token window and `max_context_pressure = 0.1` the shim
    /// sends 102 774, not 1 027 743. Applying the band a second time here turned
    /// that into 10 277 — a tenth of a tenth — and every number derived from it
    /// shrank with it: a fold was asked for a summary no larger than 10 277
    /// tokens over a span of thirty thousand, so the projection fell to 5 630
    /// daemon tokens, below the 16 799 floor the protected tail and the smallest
    /// coverable span impose, and the live session could not hold its budget.
    fn ceiling_tokens(&self) -> u64 {
        self.limit
    }

    /// Whether the projection has reached the budget it is held to.
    ///
    /// Two readings, asked in this order. The capacity rule — the caller's own
    /// evidence of pressure ([`Session::caller_evidence_reached`]) first, because it
    /// counts bytes the daemon cannot see, then the file's own band
    /// ([`Session::over_capacity`]) — comes first and answers on its own. The work
    /// seam the caller reported ([`Session::seam_reached`]) is one more reading beside
    /// those two, never inside either of them.
    ///
    /// The order is load-bearing twice over. `capacity_reached` is exactly the
    /// expression this function used to be, so a caller that reports nothing new gets
    /// the same answer from the same short-circuit as before. And a seam can only ever
    /// *add* an occasion to fold: it is asked last, and it is never asked to justify
    /// suppressing a fold the band demanded, because the band's answer has already
    /// returned by then.
    ///
    /// This is the one place an eligibility decision is made (see
    /// [`Session::capacity_reached`] for the capacity policy itself).
    fn pressure_reached(&self, tokens: u64) -> bool {
        self.capacity_reached(tokens) || self.seam_reached()
    }

    /// The capacity policy: the band and the caller's stated pressure, unchanged.
    ///
    /// This is the mandatory, unconditional fallback the spec keeps "active at all
    /// times", split out from [`Session::pressure_reached`] so that everything which
    /// needs to know whether capacity fired — most importantly the break-even gate in
    /// [`Session::lifetime_decline`], which must stand down when it did — can ask the
    /// capacity question without the seam reading attached. Its body is exactly the
    /// expression `pressure_reached` had before the seam existed, order and
    /// short-circuit preserved.
    fn capacity_reached(&self, tokens: u64) -> bool {
        self.caller_evidence_reached() || self.over_capacity(tokens)
    }

    /// Whether the caller reported a work seam on this turn.
    ///
    /// A seam is an occasion the caller can see and the daemon cannot: a checkpoint
    /// was taken, or the ledger revision advanced, and a reduction taken at that
    /// boundary costs the caller less than one taken mid-step. It is a reason to
    /// reduce that is neither the caller's statement of size nor the band, and it is
    /// exactly what this function's sibling doc invited here.
    ///
    /// It is a *permission*, not a mandate, and that asymmetry is the whole of its
    /// safety: the band still fires on its own always, and a seam only adds the
    /// occasions on which the daemon will look for a fold early. Nothing that the
    /// band demanded can be withheld because a seam was absent.
    fn seam_reached(&self) -> bool {
        !self.seams.is_empty()
    }

    /// Whether the caller has stated that what it dispatched was over its target.
    ///
    /// `deficit` is how far the request the shim actually dispatched was over
    /// `target_tokens`, and `measured` is the shim's count of that request plus the
    /// non-row bytes it adds. Either says the conversation is over its budget even
    /// when the daemon's estimate of the projection is under the band, which is the
    /// case the shim used to loop on: it asked again "with the measured deficit" and
    /// got the same answer, because the daemon had accepted the fields and thrown
    /// them away (N12).
    ///
    /// This is the only use of them. They never restate `target_tokens`
    /// (`PROTOCOL-V2.md:31`), never change what a fold must release, and never
    /// change the reported `state`, which stays measured against the caller's own
    /// target.
    fn caller_evidence_reached(&self) -> bool {
        if self.deficit > 0 {
            return true;
        }
        // A measurement over the target is the caller's strongest evidence and
        // needs no repeat to be trusted: it counts bytes the daemon cannot see, so
        // a projection under the band next to a request over the target is exactly
        // the disagreement this field exists to settle.
        if let Some(measured) = self.measured {
            if measured > self.limit {
                return true;
            }
        }
        false
    }

    /// Whether the file's own band says the projection has to come back down.
    ///
    /// The capacity rule, and only it: the request the caller would dispatch
    /// compared against `ceiling_tokens`, then the projection against
    /// `fold_start`. Nothing here reads evidence the caller stated — that is
    /// [`Session::caller_evidence_reached`] — so a reason to reduce that is neither
    /// of the two can be added at [`Session::pressure_reached`] without touching
    /// this rule.
    fn over_capacity(&self, tokens: u64) -> bool {
        // The request, not the projection: the caller's own count of the rows when
        // it stated one, never less than the daemon's (the daemon cannot see the
        // id-less rows a lowering carries), plus the non-row bytes the caller adds.
        // Compared against the band — the same 0.75 x target the file states — so a
        // request that is over budget while the projection sits just inside the
        // band is still treated as pressured (N12/O2, PROTOCOL-V2.md:142-147).
        let request = tokens
            .max(self.measured.unwrap_or(0))
            .saturating_add(self.overhead);
        // Only on a repeat: the first time a large exchange lands the projection
        // may sit a whole row's worth above the band and the daemon is still not the
        // thing that has to move. What it must never do is answer the second sync
        // with the same size and the same silence while the whole request is over
        // the band — that is the answer the caller's repeat check refuses.
        if request > self.ceiling_tokens() && self.seen == Some(tokens) {
            return true;
        }
        // The number the caller stated is where the projection has to come back to.
        //
        // This used to ask `max_context_pressure` again — the band applied to a
        // `target_tokens` that already had it applied. A caller that sends the
        // pressure target (`0.1 x admission` in the live session) then had the
        // daemon divide by ten once more: it folded an 82 700-token projection of a
        // 102 774-token target four times down to 10 735, spending four model calls
        // to destroy material the caller had already asked it to keep, and a
        // history whose remaining summaries outgrew the target could not be
        // brought under it at all — the blocks a fold writes are bounded by the
        // band, so folding more left the projection above the target while every
        // foldable row was gone. The band still bounds a summary and the recent
        // tail (`ceiling_tokens`), and the request clause above still treats a
        // caller-reported overshoot as pressure; what it may not do is restate the
        // target, because `PROTOCOL-V2.md:31` makes `target_tokens` the caller's
        // number.
        tokens > self.fold_start()
    }

    /// The size at which this session starts folding: three quarters of the target.
    ///
    /// A fold cannot shrink the turn that asks for it. The rows it would condense
    /// are still in the projection the caller dispatches — the summary only exists
    /// after a commit — so a daemon that waits until the projection *crosses*
    /// `target_tokens` guarantees that the crossing turn dispatches something wider
    /// than the window it was given, and that the first fold lands over material
    /// large enough to have been folded earlier. Reserving the last quarter of the
    /// target as headroom keeps every dispatch inside the window while leaving the
    /// target itself as the line the projection has to come back under.
    ///
    /// It is a quarter of the *target*, not `max_context_pressure` of it: the
    /// caller's `target_tokens` in a pressure-aware setup is already
    /// `max_context_pressure × window`, so asking the file again would shrink the
    /// trigger to a fraction of a fraction — the live session at a 1 048 576-token
    /// window sends 102 774 and the daemon folded a 82 700-token projection down to
    /// 10 735. And it is not `min_pressure_benefit_tokens` either, because a
    /// 5 000-token step against a 1 600-token window saturates the trigger to zero
    /// and every turn folds; the step stays where it belongs, as the slack a
    /// converged fold may stop within.
    fn fold_start(&self) -> u64 {
        self.limit.saturating_mul(3) / 4
    }

    /// Whether the projection is inside the target the caller stated.
    ///
    /// This is the advisory `state` v2 publishes, and it is measured against the
    /// number the caller gave — `target_tokens` on a sync, kept as the session's
    /// window — not against the daemon's own tighter folding band. The two differ by
    /// design: the band is where the daemon starts reducing, the target is where the
    /// caller wanted the window to sit, and a caller that reads `over` from a
    /// projection inside its own target is being told about the daemon's policy
    /// rather than about its window.
    ///
    /// Nothing refuses on this. The shim's own count of what it dispatches is the
    /// only size proof v2 accepts, and this number is a report, not a gate.
    fn state_of(&self, tokens: u64) -> &'static str {
        if tokens <= self.limit {
            "within"
        } else {
            "over"
        }
    }

    /// The tier a plan distils, as the kernel policy names it.
    ///
    /// Stored tiers are what the file writes and what the kernel keeps: a leaf is
    /// tier 0. The policy speaks one level up — its first distillation rung is
    /// `tiers::SUMMARY` — so the mapping happens here, at the boundary, and no
    /// stored number is renumbered. A frontier deeper than the policy names is
    /// judged by the deepest number it does name, so a deep branch stays mergeable
    /// instead of being stranded by a rung the file never mentions. Only the tests
    /// call it.
    #[cfg(test)]
    fn policy_rung(tier: u8) -> u8 {
        tier.saturating_add(1).min(tiers::ARCHIVE)
    }

    fn journal_path(&self) -> PathBuf {
        self.dir.join(format!("{}.journal", self.name))
    }

    fn floor_path(&self) -> PathBuf {
        self.dir.join(format!("{}.floor", self.name))
    }

    fn meta_path(&self) -> PathBuf {
        self.dir.join(format!("{}.store", self.name))
    }

    /// The history the kernel bound, as the adapter built it: ids, order, epoch and
    /// revision. The journal holds the kernel's view; this holds the lineage the
    /// kernel's binding is compared against, which is not recoverable from rows once
    /// a rewrite has renumbered or reordered them.
    fn lineage_path(&self) -> PathBuf {
        self.dir.join(format!("{}.lineage", self.name))
    }

    /// Present while a rewrite has begun and its state may not be recorded yet.
    fn inflight_path(&self) -> PathBuf {
        self.dir.join(format!("{}.inflight", self.name))
    }

    /// The rows one sync plans over, resolved from whichever of `base`, `held` and
    /// `rows` the request names — or the `resync` reply that answers a prefix this
    /// daemon cannot honour.
    ///
    /// This is the whole of the ingress: C10a's incremental prefix, I1's kept row
    /// list, and the resync replies both of them can produce. The turn that
    /// follows is the same for every one of them, which is why the reply is a
    /// value here rather than an early return in [`Daemon::sync`].
    ///
    /// C10a: a shim may send only the rows that are new or changed, naming the
    /// prefix it believes the daemon already holds. The prefix is verified here
    /// and the plan is made over `held prefix ++ sent rows`, so full and
    /// incremental syncs plan over the same history. A mismatch is answered
    /// with the prefix the daemon actually holds and `resync: true`; the shim
    /// then sends everything, which always converges. The kernel's binding check
    /// stays the judge of whether the resulting history matches the journal.
    fn ingest_rows(&mut self, req: &serde_json::Value) -> Result<Ingress, Failure> {
        let mut rows = Vec::new();
        // I1: `base` names a prefix of the rows this daemon kept from the previous
        // `want_base` sync of this session. Only an exact token and a count within
        // that list are honoured; anything else is `resync`, which the shim answers
        // by sending every row. The list is taken either way, so a token is good once.
        let kept = self.rows_base.take();
        let mut known_prefix = 0usize;
        if let Some(base) = req.get("base") {
            if req.get("held").is_some() {
                return Err(Failure::new("bad_request", "a sync names either `held` or `base`, not both"));
            }
            let token = base.get("token").and_then(|value| value.as_str()).unwrap_or("");
            let count = base.get("count").and_then(|value| value.as_u64());
            match (kept, count) {
                (Some((held_token, mut held_rows)), Some(count))
                    if held_token == token && (count as usize) <= held_rows.len() =>
                {
                    held_rows.truncate(count as usize);
                    known_prefix = held_rows.len();
                    rows = held_rows;
                }
                _ => {
                    return Ok(Ingress::Resync(serde_json::json!({
                        "ok": false,
                        "resync": true,
                        "error": {
                            "code": "resync",
                            "detail": "the rows `base` names are not the ones this daemon kept; send every row again",
                        },
                    })));
                }
            }
        }
        self.known_prefix = known_prefix;
        if let Some(held) = req.get("held") {
            let claimed = held.get("count").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            let stated = held.get("digest").and_then(|v| v.as_str()).unwrap_or("");
            let (count, prefix) = self.held_prefix(claimed)?;
            if claimed > count || stated != prefix {
                let (_, current) = self.held_prefix(count)?;
                return Ok(Ingress::Resync(serde_json::json!({
                    "ok": false,
                    "resync": true,
                    "held": { "count": count, "digest": current },
                    "error": {
                        "code": "resync",
                        "detail": format!(
                            "the daemon holds {count} rows and this shim names {claimed}; send every row again"
                        ),
                    },
                })));
            }
            rows = match self.held_rows(claimed) {
                Ok(rows) => rows,
                // A prefix the daemon cannot rebuild is not a prefix it holds: one
                // of the stored rows will not read back, so any plan made over the
                // rest would be a plan over fewer rows than the digest promised.
                // The shim knows one recovery from `resync` — send every row again
                // — so this answers the same way a prefix mismatch does. A format
                // the daemon cannot read is not that: resending cannot help, so it
                // is answered as the error it is.
                Err(failure) if failure.kind == "resync" => {
                    let (_, current) = self.held_prefix(count)?;
                    return Ok(Ingress::Resync(serde_json::json!({
                        "ok": false,
                        "resync": true,
                        "held": { "count": count, "digest": current },
                        "error": {
                            "code": "resync",
                            "detail": failure.detail,
                        },
                    })));
                }
                Err(failure) => return Err(failure),
            };
        }
        rows.extend(rows_of(req)?);
        Ok(Ingress::Rows(rows))
    }

    /// One turn's sync without a deficit: the shape every test fixture drives.
    #[cfg(test)]
    fn sync(
        &mut self,
        rows: &[Row],
        measured: Option<&serde_json::Value>,
        overhead: Option<&serde_json::Value>,
    ) -> Result<serde_json::Value, Failure> {
        self.sync_turn(rows, measured, overhead, None, None, true)
    }

    /// Read everything this turn's request states about pressure and about the
    /// economics of relieving it, replacing every slot rather than merging into it.
    ///
    /// N12: `measured` and `deficit` used to be read into `let _ = …` and discarded,
    /// which is what made the shim's "sync again with the measured deficit" loop
    /// return the same answer for ever. They are kept now as the caller's own
    /// evidence about the request it dispatched: `measured.tokens` is its count of
    /// that request, `overhead.chars` the non-row bytes it adds, which the daemon
    /// reads in its own `chars/4` basis. Neither restates `target_tokens`.
    ///
    /// `evidence` is the T7 addition and is entirely optional. It carries the route's
    /// two prices, the work seams this turn observed, and the right-censored history
    /// of how long a checked-out prefix stayed useful. A request that omits it — every
    /// caller written before this field existed, and every caller that has no price to
    /// state — leaves all three slots empty, and an empty slot makes the break-even
    /// gate stand down rather than guess. That is the whole of the backwards
    /// compatibility: absent evidence is not defaulted to a number, it is absent.
    ///
    /// Malformed evidence is a refusal, not a silent skip: a caller that states a
    /// price or an event the daemon does not understand has a bug on its side of the
    /// wire, and answering the turn as if it had stated nothing would hide it.
    fn observe_evidence(
        &mut self,
        measured: Option<&serde_json::Value>,
        overhead: Option<&serde_json::Value>,
        deficit: Option<&serde_json::Value>,
        evidence: Option<&serde_json::Value>,
    ) -> Result<(), Failure> {
        self.deficit = deficit.and_then(|value| value.as_u64()).unwrap_or(0);
        self.measured = measured
            .and_then(|value| value.get("tokens"))
            .and_then(|value| value.as_u64());
        self.overhead = overhead
            .and_then(|value| value.get("chars"))
            .and_then(|value| value.as_u64())
            .unwrap_or(0)
            / 4;
        self.prices = None;
        self.seams.clear();
        self.survival = None;
        self.deferred = None;
        let Some(evidence) = evidence else {
            return Ok(());
        };
        let object = evidence
            .as_object()
            .ok_or_else(|| Failure::new("bad_request", "evidence must be an object"))?;
        if let Some(route) = object.get("route") {
            let route = route
                .as_object()
                .ok_or_else(|| Failure::new("bad_request", "evidence.route must be an object"))?;
            let price = |name: &str| -> Result<u64, Failure> {
                let value = route
                    .get(name)
                    .and_then(|value| value.as_u64())
                    .ok_or_else(|| Failure::new("bad_request", &format!("evidence.route.{name} must be a whole number of units")))?;
                if value == 0 {
                    return Err(Failure::new(
                        "bad_request",
                        &format!("evidence.route.{name} must be positive"),
                    ));
                }
                Ok(value)
            };
            // Both prices or neither: a route described by one number is not the route
            // the caller is billed by, and the ratio between them is the whole input.
            self.prices = Some(Prices { cached: price("cached")?, write: price("write")? });
        }
        if let Some(events) = object.get("events") {
            let events = events
                .as_array()
                .ok_or_else(|| Failure::new("bad_request", "evidence.events must be an array"))?;
            for event in events {
                let kind = event
                    .get("kind")
                    .and_then(|value| value.as_str())
                    .ok_or_else(|| Failure::new("bad_request", "each evidence.events entry needs a string kind"))?;
                self.seams.push(match kind {
                    "checkpoint" => Seam::Checkpoint,
                    "ledger_revision" => Seam::LedgerRevision,
                    other => {
                        return Err(Failure::new(
                            "bad_request",
                            &format!("unknown evidence.events kind `{other}`; expected `checkpoint` or `ledger_revision`"),
                        ))
                    }
                });
            }
        }
        if let Some(lifetime) = object.get("lifetime") {
            let lifetime = lifetime
                .as_object()
                .ok_or_else(|| Failure::new("bad_request", "evidence.lifetime must be an object"))?;
            let observed = lifetime
                .get("observed")
                .and_then(|value| value.as_array())
                .ok_or_else(|| Failure::new("bad_request", "evidence.lifetime.observed must be an array"))?;
            let mut observations = Vec::with_capacity(observed.len());
            for entry in observed {
                let turns = entry
                    .get("turns")
                    .and_then(|value| value.as_u64())
                    .ok_or_else(|| Failure::new("bad_request", "each evidence.lifetime.observed entry needs a whole number of turns"))?;
                // `censored` is required, not defaulted: whether an observation ended
                // because the prefix stopped being useful or because the measure
                // stopped is the one thing the estimate cannot infer, and a caller
                // that is silent about it would have its silence read as a death.
                let censored = entry
                    .get("censored")
                    .and_then(|value| value.as_bool())
                    .ok_or_else(|| Failure::new("bad_request", "each evidence.lifetime.observed entry must state `censored` as a boolean"))?;
                observations.push(Observation { turns, censored });
            }
            self.survival = survival(&observations);
        }
        Ok(())
    }

    /// A sync that also carries the caller's `deficit` — how far the request it
    /// dispatched on the previous turn was over `target_tokens`.
    ///
    /// `deficit` is not a second budget: it is evidence of a pressure the daemon
    /// cannot see, because the daemon measures the projection it holds while the
    /// caller measures the bytes it puts on the wire (`PROTOCOL-V2.md:31`,
    /// `:142-147`). It feeds [`Session::pressure_reached`] and nothing else.
    fn sync_with(
        &mut self,
        rows: &[Row],
        measured: Option<&serde_json::Value>,
        overhead: Option<&serde_json::Value>,
        deficit: Option<&serde_json::Value>,
        evidence: Option<&serde_json::Value>,
    ) -> Result<serde_json::Value, Failure> {
        self.sync_turn(rows, measured, overhead, deficit, evidence, true)
    }

    /// The sync a shim sends while it carries a `fold_token`: reconcile, report
    /// the projection the daemon now holds, and start no new move.
    ///
    /// `PROTOCOL-V2.md:31` — "The daemon answers in `reconciliation` and starts no
    /// new move in that reply" — and `:69`, which wants `reconciliation` answered
    /// "before any new move", are one rule: this entry point runs no `structure()`
    /// and no `maybe_propose()`, so the reply carries the held projection and
    /// nothing the shim has not already been told about. The shim treats a commit
    /// reply's projection as authoritative (R5) and budgets one move per turn; a
    /// reply to a lost-commit question that also proposed or committed would be a
    /// move planned against a state the shim never saw.
    fn sync_reconciling(&mut self, rows: &[Row]) -> Result<serde_json::Value, Failure> {
        self.sync_turn(rows, None, None, None, None, false)
    }

    fn sync_turn(
        &mut self,
        rows: &[Row],
        measured: Option<&serde_json::Value>,
        overhead: Option<&serde_json::Value>,
        deficit: Option<&serde_json::Value>,
        evidence: Option<&serde_json::Value>,
        moves_allowed: bool,
    ) -> Result<serde_json::Value, Failure> {
        self.ensure_open(rows)?;
        // `D15`: release the views the commits since the last sync issued. Each was
        // kept through its own commit so that the state at that moment still encoded
        // to the payload the journal holds — `Store::compact` compares the two byte
        // for byte and refuses a checkpoint of anything else, which is the
        // `TipMismatch { commit_rev }` that kept every checkpoint from landing. No
        // payload is written before the next sync reaches a commit, so releasing them
        // here cannot break that comparison, and the view is gone before the payload
        // that would otherwise carry it again.
        if !self.retired_views.is_empty() {
            let retired = std::mem::take(&mut self.retired_views);
            if let Some(host) = self.host.as_mut() {
                for view in retired {
                    host.kernel.drop_view(view);
                }
            }
        }
        // Stamped before `reconcile`, which can commit a rewrite and move the
        // revision: a size measured against a history that was rewritten since is a
        // size of a request that no longer exists, and the revision stamp drops it.
        //
        // Everything the caller states about pressure and about the economics of
        // reducing it arrives through this one door, so there is one place a turn's
        // evidence is read and one place it is cleared. An evidence field a caller
        // does not send leaves its slot empty, which is exactly the state a daemon
        // that never heard of the field is in — that is what makes the extension
        // backwards compatible.
        self.observe_evidence(measured, overhead, deficit, evidence)?;
        let rewrite = self.reconcile(rows)?;
        // Structural moves that need no text happen before the projection is read,
        // so the report describes the state the request will actually be built
        // from: one exclusion or one split per sync, at most, and only while the
        // projection is over budget.
        let structural = if moves_allowed { self.structure()? } else { None };
        let report = self.report()?;
        let fold = if moves_allowed { self.maybe_propose()? } else { None };
        let mut out = report;
        // `maybe_propose` decides the fold state after the report was built, so
        // the budget block is rewritten to describe the decision the caller is
        // about to act on.
        let tokens = out.get("tokens").and_then(|value| value.as_u64()).unwrap_or(0);
        // `state` is the daemon's own verdict on the projection it just measured.
        // It is advisory: the shim bills the array it actually dispatches, and a
        // checkpoint envelope it adds can push a `within` over.
        let state = self.state_of(tokens);
        // `est_tokens` is the daemon's estimate for the projection it is returning:
        // `tokens`, the same number, under the name protocol v2 promises. It is
        // equal to `tokens` by construction, because the daemon has no second
        // estimate to offer — the shim's own count of the array it dispatches is
        // what decides a dispatch, and this key exists so that a reader has the
        // projection estimate the shim can compare against its count.
        // The window this session was opened with, which is `target_tokens` as the
        // shim stated it; the reply restates it so a reader can see which target the
        // verdict was measured against without holding the request.
        let target = self.limit;
        let moved = structural.is_some();
        // A reconciliation turn makes no plan at all, so it has no verdict to
        // give: it reports what the daemon holds and leaves the next plain sync to
        // say whether the conversation is within target. `irreducible` here would
        // claim "no plan can be formed" from a turn that never looked for one.
        let terminal = if !moves_allowed {
            None
        } else if tokens <= target {
            Some(serde_json::json!({ "kind": "within" }))
        } else if fold.is_none() && !moved {
            // Over target, nothing proposed and nothing done. Two different facts
            // live here and the reply must not merge them: a turn that declined a
            // plan it could have made (a stall, or a configured gate) is
            // `not_converged`, while a turn with no plan to make at all is
            // `irreducible`. Both name what stood in the way, in counts.
            match self.fold_state {
                FoldState::Declined(reason) => {
                    let mut certificate = self.irreducibility();
                    if let Some(object) = certificate.as_object_mut() {
                        object.insert("reason".into(), serde_json::Value::from(reason));
                    }
                    Some(serde_json::json!({
                        "kind": "not_converged",
                        "certificate": certificate,
                    }))
                }
                _ => Some(serde_json::json!({
                    "kind": "irreducible",
                    "certificate": self.irreducibility(),
                })),
            }
        } else {
            None
        };
        // R11 / C10a: every successful sync states what the daemon already holds,
        // so a shim can name the prefix it believes is journalled and a differential
        // test has the daemon's own byte witness. The digest covers the rows this
        // session stores — `<id>\u{1f}<stored content>` per row, in order — and
        // nothing about tokens or the projection.
        let (held_count, held_digest) = self.held_prefix(usize::MAX)?;
        if let Some(object) = out.as_object_mut() {
            object.insert("state".into(), serde_json::Value::from(state));
            object.insert(
                "held".into(),
                serde_json::json!({"count": held_count, "digest": held_digest}),
            );
            object.insert("est_tokens".into(), serde_json::Value::from(tokens));
            object.insert("target_tokens".into(), serde_json::Value::from(target));
            if let Some(terminal) = terminal {
                object.insert("terminal".into(), terminal);
            }
            // `PROTOCOL-V2.md:52`: `moves` lists the moves the daemon is willing to
            // make next, in order, without committing state — the shim reads it for
            // progress and diagnostics only. So it is the plan, not a transcript: the
            // structural moves this turn planned plus the fold it offers, and it is
            // stated whenever there is at least one of them. A list that only
            // appeared from the second move on left a single planned move unreported,
            // which is the case a reader most needs to see.
            let mut planned_moves: Vec<serde_json::Value> = Vec::new();
            if let Some(list) = structural
                .as_ref()
                .and_then(|structural| structural.get("structural_moves"))
                .and_then(|list| list.as_array())
            {
                planned_moves.extend(list.iter().cloned());
            }
            if let Some(fold) = fold.as_ref() {
                planned_moves.push(serde_json::json!({
                    "kind": "fold",
                    "span": fold.get("span").cloned().unwrap_or(serde_json::Value::Null),
                }));
            }
            if !planned_moves.is_empty() {
                object.insert("moves".into(), serde_json::Value::from(planned_moves));
            }
            if let Some(fold) = fold {
                object.insert("fold".into(), fold);
            }
            if let Some(rewrite) = rewrite {
                object.insert("rewrite".into(), rewrite);
            }
            if let Some(mut structural) = structural {
                // `structural` stays the last move's own descriptor, which is the
                // shape the direct checks already read; the plan is `moves` above.
                if let Some(inner) = structural.as_object_mut() {
                    inner.remove("structural_moves");
                }
                object.insert("structural".into(), structural);
            }
            // `PROTOCOL-V2.md:57`: `views` counts the render views this session has
            // asked the kernel for, ever. `report` wrote its copy before this turn
            // planned anything, so the number it carried left out the view the fold
            // proposal has just taken; the reply states the count as it stands when
            // the reply is written.
            object.insert("views".into(), serde_json::Value::from(self.views_issued));
            // Recovery cleared a marker whose transition was already recorded, so
            // the caller learns that this open finished an interrupted transition
            // rather than replaying one.
            if std::mem::replace(&mut self.cleared_transition, false) {
                object.insert(
                    "transition".into(),
                    serde_json::json!({
                        "marker": "cleared",
                        "reason": "the journal and the lineage agree: the rewrite the marker announced is already recorded",
                    }),
                );
            }
            // The break-even gate stood the fold down, and the caller can see the
            // arithmetic that did it. Written only by [`Session::lifetime_decline`],
            // which is reached only after the token floors above have already
            // admitted the plan and only when capacity did not fire — so this key
            // never accompanies a proposed fold, never stands in for a
            // `nudge_declined`/`benefit_below_floor` verdict, and never contradicts
            // the mandatory capacity fallback. `expected_turns` and `needed_turns`
            // are the two numbers whose comparison is `L < L*`.
            if let Some(deferral) = self.deferred.take() {
                object.insert("deferred".into(), deferral.to_json());
            }
        }
        self.seen = Some(tokens);
        // `N10`: the held-row log records what this sync left the daemon holding, so
        // an incremental claim can be judged after a restart. The write appends only
        // the rows that are new, restated or retired — a sync that changed nothing
        // writes nothing.
        self.remember_held()?;
        Ok(out)
    }

    /// Open the durable host for this session.
    ///
    /// Nothing on disk and nothing recovered are different states, not two flavours
    /// of "start again": only an absent journal bootstraps here. A journal that is
    /// present but does not recover is a `recovery` failure naming the step that
    /// refused, and it leaves the journal, the floor and the store id exactly as
    /// they were — the files are the only copy of this session's blocks, and an
    /// adapter that silently renamed them would destroy the evidence of what went
    /// wrong. `reset` is the explicit way past a damaged store.
    ///
    /// The history handed to recovery is the lineage file, not a rebuild from the
    /// rows the caller happens to be holding. Rows are content; the lineage is
    /// identity. After a rewrite has reordered or renumbered the history, rebuilding
    /// from rows produces a history the kernel never bound, and the only honest
    /// answers are the recorded lineage or a refusal.
    fn ensure_open(&mut self, rows: &[Row]) -> Result<(), Failure> {
        if self.host.is_some() {
            return Ok(());
        }
        fs::create_dir_all(&self.dir).map_err(|e| Failure::new("io", &e.to_string()))?;
        if self.journal_path().exists() {
            return self.recover_existing();
        }
        let history = build_history(rows)?;
        self.bootstrap(&history, rows)
    }

    /// Attaches the store this session already has on disk, so that a request which
    /// answers about a token or the history can read the journal. It never creates a
    /// store: with no journal on disk there is nothing to attach, and the caller answers
    /// from what it holds, which is nothing.
    fn attach_existing(&mut self) -> Result<(), Failure> {
        if self.host.is_some() || !self.journal_path().exists() {
            return Ok(());
        }
        self.recover_existing()
    }

    /// Recovers the store on disk into this session. Shared by the first sync after a
    /// restart and by the reads that attach without a sync.
    fn recover_existing(&mut self) -> Result<(), Failure> {
        let store = self.read_meta()?;
        let lineage = self.read_lineage()?;
        let history = lineage.replay()?;
        self.next_id = lineage.next_id;
        self.ids = lineage.items.iter().map(|item| id_of(&item.content)).collect();
        // A split or a refused merge under this history is still in force after a
        // restart: the rule ends when the host's rows change, not when the
        // process does. The epoch and length in the record say whether the
        // replayed history is the one it was written against.
        self.suppressed = lineage.suppression();
        // The same holds for the payload rows withheld from the projection: a
        // crash between the record and the reply must not leave a projection the
        // shim was told about and then never received, nor one it was not told
        // about at all.
        self.obligations = lineage.obligations();
        // The growth baseline a configured gate counts from. A lineage written
        // before the field existed has none, and `None` is the honest reading:
        // the whole projection counts as growth, so a recovered session proposes
        // on its first over-budget turn instead of waiting for a threshold it may
        // already have passed.
        self.growth = lineage.growth();
        let host = self.try_recover(store, &history)?;
        self.attach(host, store)?;
        // The lineage is the record a restart trusts; protocol v2 has no
        // second copy for a hook to read, so nothing else has to be brought
        // in step here.
        Ok(())
    }

    /// What stands between the projection and its target, in counts.
    ///
    /// Protocol v2 lets the daemon say `terminal: irreducible` when it is still
    /// over target and has nothing left it may do. A sentence would be an assertion;
    /// these counts are what a reader can check. `reason` names the obstruction the
    /// counts point at, and is chosen in the same order the planner gives up in:
    /// an unsettled row blocks every span it touches, an opaque row cannot be
    /// digested, the protected tail is never folded, and a withheld row is left out
    /// on purpose.
    fn irreducibility(&self) -> serde_json::Value {
        let policy = self.policy();
        let keep = policy.keep_recent;
        let mut rows = 0usize;
        let mut open = 0usize;
        let mut opaque = 0usize;
        let mut unsettled = 0usize;
        let mut withheld = 0usize;
        let mut blocks = 0usize;
        if let Some(host) = &self.host {
            let covered: HashSet<MsgId> = host
                .kernel
                .state()
                .accounting
                .iter()
                .filter(|(_, accounted)| accounted.cover.is_some())
                .map(|(msg, _)| *msg)
                .collect();
            let held = self.obligations.rows(&host.history);
            for message in host.history.items() {
                rows += 1;
                if covered.contains(&message.id) {
                    continue;
                }
                open += 1;
                if held.contains(&message.id) {
                    withheld += 1;
                }
                if let Some(raw) = parse_raw(stored_text(&message.content)) {
                    let class = rows::classify(&raw);
                    if class.is_opaque() {
                        opaque += 1;
                    }
                    if !class.settled {
                        unsettled += 1;
                    }
                }
            }
            let state = host.kernel.state();
            blocks = state.blocks.values().filter(|block| block.epoch == state.epoch).count();
        }
        let protected = open.min(keep);
        let reason = if unsettled > 0 {
            "an unsettled tool row blocks every span it touches"
        } else if open > 0 && opaque >= open {
            "every row still open is opaque to the row model"
        } else if open > 0 && open <= keep {
            "the rows still open are the protected recent tail"
        } else if withheld > 0 {
            "the rows still open are withheld from the request"
        } else if open == 0 {
            "every row is already covered by a block"
        } else {
            "no group of rows is left that a fold could take whole"
        };
        serde_json::json!({
            "rows": rows,
            "open": open,
            "protected": protected,
            "opaque": opaque,
            "unsettled": unsettled,
            "withheld": withheld,
            "blocks": blocks,
            "keep_recent": keep,
            "reason": reason,
        })
    }

    /// The store namespace the journal belongs to. A journal without a readable
    /// store id is a recovery failure, not an invitation to mint one: a fresh id
    /// would make the journal unreadable to the store that wrote it, and the next
    /// recovery would have no way to tell that from corruption.
    fn read_meta(&self) -> Result<StoreId, Failure> {
        let path = self.meta_path();
        read_store(&path).ok_or_else(|| {
            Failure::new(
                "recovery",
                &format!("identity missing while the journal exists: no store id in {}", path.display()),
            )
        })
    }

    fn bootstrap(&mut self, history: &History, rows: &[Row]) -> Result<(), Failure> {
        let path = self.journal_path();
        let store = fresh_store()?;
        let incarnation = fresh_incarnation()?;
        self.next_id = history.len() as u64 + 1;
        self.ids = rows.iter().map(|r| r.id.clone()).collect();
        // The two files that make the journal interpretable are written before it
        // exists: the lineage says which history the kernel will be bound to, and the
        // store id says which namespace it belongs to. `Journal::create` leaves a
        // preamble-only file behind if the process dies before the first pair is
        // appended, and neither half of that file can be read back afterwards.
        write_atomic(&self.lineage_path(), Lineage::of(history, self.next_id, &self.suppressed, &self.obligations, self.growth).to_json().as_bytes())?;
        #[cfg(test)]
        note_durable(&self.durable_lineage, &self.lineage_path());
        write_store(&self.meta_path(), store)?;
        let host = DurableHost::bootstrap(&path, store, history.clone(), incarnation)
            .map_err(|e| Failure::new("bootstrap", &format!("{e:?}")))?;
        self.attach(host, store)?;
        self.remember_held()
    }

    /// Recover the durable host, or report the first step that refused. Every arm
    /// fails closed: nothing is deleted, renamed or rewritten, so the operator can
    /// read the journal afterwards and decide. The one file that may be removed is
    /// the `.inflight` marker, and only when the transition it announced is already
    /// recorded — see the arm below.
    fn try_recover(&mut self, store: StoreId, history: &History) -> Result<DurableHost, Failure> {
        let scan = folder_core::store::Journal::read_latest(&self.journal_path(), store)
            .map_err(|e| Failure::new("recovery", &format!("journal unreadable: {e:?}")))?;
        // A torn tail is recovered past, not repaired: the append path drops the
        // bytes when it next writes. Say so once, on stderr, so a reader of the
        // transcript can tell "recovered the last committed state" from "recovered
        // and silently discarded what a crash left behind".
        if let Some(tail) = &scan.tail {
            let name = self
                .journal_path()
                .file_name()
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or_else(|| "journal".to_string());
            eprintln!(
                "[folder-oc2d] dropping {} uninterpreted bytes at {} in {}",
                tail.len, tail.at, name
            );
        }
        let Some(state) = scan.state else {
            return Err(Failure::new("recovery", "no committed state in the journal"));
        };
        let kernel = Kernel::from_state(state)
            .map_err(|e| Failure::new("recovery", &format!("committed state rejected: {e:?}")))?;
        // The lineage replay reproduces the ids, order, epoch and revision the
        // kernel bound, so this is the same check the kernel makes on itself: any
        // divergence is a mismatch between the two files, and neither is rewritten.
        //
        // The single exception is an unfinished transition. The `.inflight` marker
        // says a rewrite started and did not finish recording: the journal may hold
        // the state of a rewrite whose lineage write never happened, and then the
        // lineage is stale rather than wrong. In that case, and only then, the
        // history is rebuilt from the journal's own binding and the kernel is asked
        // again; a journal that does not describe a coherent history is still
        // refused, and the files are still left exactly as they were.
        let history = match kernel.check_binding(history) {
            Ok(()) => {
                // The journal and the lineage agree, so the transition whose marker
                // is on disk finished: the rewrite it announced is the state the
                // kernel is bound to. Keeping the marker would force the next sync
                // through the rewrite path for rows that are already bound — an
                // epoch, a journal commit and a re-projection bought for nothing —
                // so the marker is cleared here, which is the transition's real end.
                // A crash between the lineage write and this removal is exactly the
                // case this arm is for.
                if self.inflight_path().exists() {
                    self.clear_inflight()?;
                    self.cleared_transition = true;
                }
                history.clone()
            }
            Err(mismatch) if self.inflight_path().exists() => {
                let rebuilt = history_from_binding(&kernel.state().binding)?;
                kernel.check_binding(&rebuilt).map_err(|error| {
                    Failure::new(
                        "recovery",
                        &format!(
                            "binding mismatch after an interrupted transition: lineage says {mismatch:?}, the rebuilt history says {error:?} (lineage {} vs journal {})",
                            self.lineage_path().display(),
                            self.journal_path().display()
                        ),
                    )
                })?;
                rebuilt
            }
            Err(error) => {
                return Err(Failure::new(
                    "recovery",
                    &format!(
                        "binding mismatch: {error:?} (lineage {} vs journal {})",
                        self.lineage_path().display(),
                        self.journal_path().display()
                    ),
                ));
            }
        };
        let floor = FloorFile::new(&self.floor_path(), store);
        let position = floor
            .read()
            .map_err(|e| Failure::new("recovery", &format!("floor unreadable: {e}")))?;
        let point = RecoveryPoint::new(store, position);
        DurableHost::recover(&self.journal_path(), point, history, fresh_incarnation()?)
            .map_err(|e| Failure::new("recovery", &format!("recover refused: {e:?}")))
    }

    fn attach(&mut self, host: DurableHost, store: StoreId) -> Result<(), Failure> {
        self.store = Some(store);
        self.floor = Some(FloorFile::new(&self.floor_path(), store));
        // A proposal token is spent for the lifetime of the store, and the kernel
        // refuses a reused one (`Fault::TokenReused`). The counter therefore has to
        // resume above every receipt the journal already holds, or the next fold
        // after a restart would present a token the kernel has already seen.
        let applied = host.kernel.state().applied.keys().map(|id| id.0 + 1).max().unwrap_or(1);
        // The journal holds only the proposals that committed. An offer that was
        // outstanding or abandoned when the daemon stopped left no entry there, so the
        // counter also resumes above every id the proposal record holds: that record is
        // written before each offer is answered, and its newest entry carries the
        // largest id issued, because ids only grow.
        let offered = self
            .remembered_proposals()
            .iter()
            .filter_map(|entry| entry.get("proposal")?.as_u64())
            .max()
            .map_or(1, |id| id + 1);
        self.next_proposal = self.next_proposal.max(applied).max(offered);
        // The next id the kernel will mint is one past the highest it holds: ids are
        // minted consecutively and never reused. The lineage says the same thing, but
        // a transition that was interrupted after the journal recorded its rewrite
        // leaves the lineage behind, and a stale counter would let a later replay
        // renumber messages the journal already knows.
        let next = host.history.items().iter().map(|message| message.id.0).max().unwrap_or(0) + 1;
        self.next_id = self.next_id.max(next);
        // The journal that was just opened is as long as the session's whole life,
        // and the counter is in memory only. Starting it one short of the cadence
        // means the first commit after a reopen writes a checkpoint, so a store is
        // compacted once per process rather than once per 32 commits across all of
        // them.
        self.commits_since_compact = COMPACT_EVERY.saturating_sub(1);
        self.host = Some(host);
        self.recover_owed_stamps();
        Ok(())
    }

    /// Explicit reset: the one path that retires a journal.
    ///
    /// The old journal is moved aside rather than deleted — it is the only copy of
    /// the blocks the session had, and a human may want to know why they went — and
    /// the floor and store id that belonged to it are dropped, so the fresh store is
    /// not fenced by another namespace's position. The reply names the side file.
    fn reset(&mut self, rows: &[Row]) -> Result<serde_json::Value, Failure> {
        fs::create_dir_all(&self.dir).map_err(|e| Failure::new("io", &e.to_string()))?;
        let aside = self.retire(&self.journal_path())?;
        // A reset is a new history, so the session is rebuilt from its constructor:
        // withholding, refusals, pending and paid work, caches, counters of positions
        // and the lineage cache all start over, and a field added later is reset too.
        // Only configuration and identity carry over: the directory, the name, the
        // window, the policy, the test-only move cap, and the daemon's own bookkeeping.
        let (last_used, views_issued, move_cap) = (self.last_used, self.views_issued, self.move_cap);
        *self = Session::named(self.dir.clone(), self.name.clone(), self.limit, self.settings.clone());
        (self.last_used, self.views_issued, self.move_cap) = (last_used, views_issued, move_cap);
        let history = build_history(rows)?;
        self.bootstrap(&history, rows)?;
        Ok(serde_json::json!({
            "ok": true,
            "stale": aside.map(|path| path.display().to_string()),
            "messages": rows.len(),
        }))
    }

    /// Move an unmatched journal aside instead of deleting it, and drop the files
    /// that described the store it belonged to. The stamps and both receipt files go
    /// too: block numbers start over in the new store, and an old stamp or receipt must
    /// not describe a new block or a new token. The session's own state is not touched
    /// here; the reset that calls this rebuilds it.
    fn retire(&mut self, path: &Path) -> Result<Option<PathBuf>, Failure> {
        let mut aside = None;
        if path.exists() {
            let stamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0);
            let target = path.with_extension(format!("stale-{stamp}"));
            if let Err(error) = fs::rename(path, &target) {
                return Err(Failure::new(
                    "io",
                    &format!("cannot move {} aside: {error}", path.display()),
                ));
            }
            aside = Some(target);
        }
        for side in [
            self.floor_path(),
            self.meta_path(),
            self.lineage_path(),
            self.inflight_path(),
            self.stamps_path(),
            self.applied_path(),
            self.proposal_path(),
        ] {
            match fs::remove_file(&side) {
                Ok(()) => {}
                Err(error) if error.kind() == io::ErrorKind::NotFound => {}
                Err(error) => {
                    return Err(Failure::new(
                        "io",
                        &format!("cannot drop {}: {error}", side.display()),
                    ))
                }
            }
        }
        Ok(aside)
    }

    /// Read the recorded lineage, or refuse.
    ///
    /// The journal's namespace is written before the journal and the lineage only
    /// after the first bootstrap, so a journal without a lineage means either a
    /// bootstrap that died between the two or a file someone removed. Both are
    /// reported and neither is repaired by guessing: the history the kernel bound
    /// cannot be reconstructed from rows once a rewrite has renumbered them.
    fn read_lineage(&self) -> Result<Lineage, Failure> {
        let path = self.lineage_path();
        let text = fs::read_to_string(&path).map_err(|error| {
            Failure::new(
                "recovery",
                &format!(
                    "lineage missing while the journal exists: cannot read {}: {error}. \
                     The journal holds a binding that rows cannot rebuild; reset is the explicit way past this",
                    path.display()
                ),
            )
        })?;
        let log = lineage_read(&text, &path)?;
        let state = log.state.clone();
        self.lineage.replace(Some(log));
        Ok(state)
    }

    /// Record what the kernel now holds, as a record appended to the log. Called
    /// after every successful change to the history — bootstrap, append, rewrite —
    /// and never in place of one: the file describes a state the journal already
    /// carries.
    ///
    /// The log costs what changed, not what exists: a growing history appends one
    /// line naming the new rows, a re-authoring appends only the rows it withdraws or
    /// replaces, and an unchanged state appends nothing. A version 1 snapshot is
    /// converted once, on the first write that has to change it.
    fn write_lineage(&self) -> Result<(), Failure> {
        let path = self.lineage_path();
        if self.lineage.borrow().is_none() {
            let text = match fs::read_to_string(&path) {
                Ok(text) => text,
                Err(_) => String::new(),
            };
            let log = if text.is_empty() {
                LineageLog { state: Lineage::empty(), records: 0, bytes: 0, log: true }
            } else {
                lineage_read(&text, &path)?
            };
            self.lineage.replace(Some(log));
        }
        let host = self
            .host
            .as_ref()
            .ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let target = Lineage::of(
            &host.history,
            self.next_id,
            &self.suppressed,
            &self.obligations,
            self.growth,
        );
        let known = self.lineage.borrow();
        let Some(log) = known.as_ref() else {
            return Err(Failure::new("lineage", "the lineage cache is missing after a read"));
        };
        if !log.log || log.bytes == 0 {
            // A version 1 snapshot, or no file yet: the header plus one record that
            // captures everything. This is the last whole-file write of that shape.
            let mut text = String::from(LINEAGE_HEADER);
            text.push('\n');
            text.push_str(&lineage_base_record(&target));
            text.push('\n');
            write_atomic(&path, text.as_bytes())?;
            self.lineage_dirty.set(false);
        #[cfg(test)]
        note_durable(&self.durable_lineage, &lineage_durable_path(&self.dir, &self.name));
            let bytes = text.len() as u64;
            drop(known);
            self.lineage
                .replace(Some(LineageLog { state: target, records: 1, bytes, log: true }));
            return Ok(());
        }
        let Some(record) = lineage_record(&log.state, &target) else {
            return Ok(());
        };
        let bytes = log.bytes + record.len() as u64 + 1;
        let records = log.records + 1;
        drop(known);
        let failure = |detail: String| Failure::new("lineage", &detail);
        let mut file = fs::OpenOptions::new().append(true).open(&path).map_err(|error| {
            failure(format!("lineage {} cannot be opened to append: {error}", path.display()))
        })?;
        let mut line = String::with_capacity(record.len() + 1);
        line.push_str(&record);
        line.push('\n');
        file.write_all(line.as_bytes()).map_err(|error| {
            failure(format!("lineage {} cannot be appended: {error}", path.display()))
        })?;
        // The newline is the commit marker, so the record is durable only after a
        // synchronous write that returned. A reader discards a last line without one.
        if self.lineage_defer.get() {
            self.lineage_dirty.set(true);
        } else {
            file.sync_data().map_err(|error| {
                failure(format!("lineage {} cannot be flushed: {error}", path.display()))
            })?;
            self.lineage_dirty.set(false);
        #[cfg(test)]
        note_durable(&self.durable_lineage, &lineage_durable_path(&self.dir, &self.name));
        }
        drop(file);
        self.lineage
            .replace(Some(LineageLog { state: target, records, bytes, log: true }));
        Ok(())
    }

    /// Rewrite the log as a header, the current state and one base record — the only
    /// whole-file write the ordinary path does not make. Called at a journal
    /// checkpoint, never per step, and immediately on a reset.
    /// F1: make every deferred lineage append durable before a journal write.
    fn flush_lineage(&self) -> Result<(), Failure> {
        if !self.lineage_dirty.get() {
            return Ok(());
        }
        let path = self.lineage_path();
        let file = fs::OpenOptions::new().append(true).open(&path).map_err(|error| {
            Failure::new("lineage", &format!("lineage {} cannot be opened to flush: {error}", path.display()))
        })?;
        file.sync_data().map_err(|error| {
            Failure::new("lineage", &format!("lineage {} cannot be flushed: {error}", path.display()))
        })?;
        self.lineage_dirty.set(false);
        #[cfg(test)]
        note_durable(&self.durable_lineage, &lineage_durable_path(&self.dir, &self.name));
        Ok(())
    }

    fn compact_lineage(&self) -> Result<(), Failure> {
        let host = self
            .host
            .as_ref()
            .ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let current = Lineage::of(
            &host.history,
            self.next_id,
            &self.suppressed,
            &self.obligations,
            self.growth,
        );
        let path = self.lineage_path();
        let mut text = String::from(LINEAGE_HEADER);
        text.push('\n');
        let mut state = serde_json::Map::new();
        state.insert("kind".into(), serde_json::json!("state"));
        state.insert("rev".into(), serde_json::json!(current.rev));
        state.insert("next_id".into(), serde_json::json!(current.next_id));
        if let Some(fields) = lineage_meta(&current).as_object() {
            for (key, value) in fields {
                state.insert(key.clone(), value.clone());
            }
        }
        text.push_str(&serde_json::Value::Object(state).to_string());
        text.push('\n');
        text.push_str(&lineage_base_record(&current));
        text.push('\n');
        write_atomic(&path, text.as_bytes())?;
        self.lineage_dirty.set(false);
        #[cfg(test)]
        note_durable(&self.durable_lineage, &lineage_durable_path(&self.dir, &self.name));
        let bytes = text.len() as u64;
        self.lineage
            .replace(Some(LineageLog { state: current, records: 2, bytes, log: true }));
        Ok(())
    }
    /// a repeated sync would otherwise pay a full atomic write for no new
    /// information. A changed history still rewrites the whole file, which is the
    /// price of being able to rebuild the identity map exactly; the README records
    /// the measured cost.
    /// Where the tokens this session has already applied are remembered.
    fn applied_path(&self) -> PathBuf {
        self.dir.join(format!("{}.applied", self.name))
    }

    /// The stamps file: one JSON line per block a commit created. A session that has
    /// never committed under this build has no file, and reads as having no stamps.
    fn stamps_path(&self) -> PathBuf {
        self.dir.join(format!("{}.stamps", self.name))
    }

    fn stamps(&self) -> Vec<serde_json::Value> {
        let Ok(text) = fs::read_to_string(self.stamps_path()) else {
            return Vec::new();
        };
        text.lines().filter_map(|line| serde_json::from_str(line).ok()).collect()
    }

    /// The stamp of a block, if a commit made it under this build.
    fn stamp_of(&self, block: BlockId) -> Option<serde_json::Value> {
        self.stamps().into_iter().rev().find(|stamp| stamp["block"].as_u64() == Some(block.0))
    }

    /// Appends one line per created block: the block, the revision of the commit that
    /// made it, the template version and digest the prompt was written from, and the
    /// digest of the policy in force (SHA-256 of the canonical printed settings).
    fn write_stamps(&self, blocks: &[BlockId], commit_rev: u64, provenance: &serde_json::Value) -> Result<(), Failure> {
        if blocks.is_empty() {
            return Ok(());
        }
        let mut text = String::new();
        for block in blocks {
            let line = serde_json::json!({
                "block": block.0,
                "commit_rev": commit_rev,
                "template_version": provenance["template_version"],
                "template_digest": provenance["template_digest"],
                "policy_digest": provenance["policy_digest"],
            });
            text.push_str(&line.to_string());
            text.push('\n');
        }
        let path = self.stamps_path();
        let mut file = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&path)
            .map_err(|error| Failure::new("stamps", &format!("cannot open {}: {error}", path.display())))?;
        file.write_all(text.as_bytes())
            .map_err(|error| Failure::new("stamps", &format!("cannot write {}: {error}", path.display())))
    }

    /// The fold tokens this session has applied, oldest first, with the
    /// `commit_rev` each one landed at. A commit reply that is lost and sent
    /// again must answer `applied: false` with the revision the first attempt
    /// committed; only the journal can say nothing was applied, so this record
    /// is written after the journal, never before it.
    fn applied(&self) -> Vec<(String, u64)> {
        self.receipts(&self.applied_path())
            .iter()
            .filter_map(|entry| {
                let token = entry.get(0)?.as_str()?.to_string();
                let rev = entry.get(1)?.as_u64()?;
                Some((token, rev))
            })
            .collect()
    }

    /// The entries of a receipt file, but only when the file names this session's
    /// store. A file from another store is not proof of anything, and neither is one
    /// written before receipts named a store: both read as empty, and the journal
    /// answers instead. Reset deletes both files, so this check is a second guard
    /// against a file that survived.
    fn receipts(&self, path: &Path) -> Vec<serde_json::Value> {
        let Some(store) = self.store else {
            return Vec::new();
        };
        let Ok(text) = fs::read_to_string(path) else {
            return Vec::new();
        };
        let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) else {
            return Vec::new();
        };
        if value.get("store").and_then(|named| named.as_str()) != Some(store_tag(store).as_str()) {
            return Vec::new();
        }
        match value.get("entries") {
            Some(serde_json::Value::Array(entries)) => entries.clone(),
            _ => Vec::new(),
        }
    }

    /// Writes a receipt file naming the store it belongs to.
    fn write_receipts(&self, path: &Path, entries: Vec<serde_json::Value>) -> Result<(), Failure> {
        let store = self
            .store
            .ok_or_else(|| Failure::new("io", "no store is attached, so a receipt cannot name one"))?;
        let body = serde_json::json!({ "store": store_tag(store), "entries": entries });
        write_atomic(path, body.to_string().as_bytes())
    }

    fn proposal_path(&self) -> PathBuf {
        self.dir.join(format!("{}.proposal", self.name))
    }

    /// The proposal this session last offered: its wire token, the rows it would
    /// fold, and the id its commit will carry.
    ///
    /// Written when the proposal is minted, before it is returned, because a
    /// daemon that dies between the journal write and the reply must still be able
    /// to answer whether that fold landed. The `.applied` record cannot: it is
    /// written after the journal, so a crash in that window leaves none. The id is
    /// what makes the answer about *this* token: the committed state's applied map
    /// is keyed by it, and a re-minted id is refused by the range check in
    /// `reconciled`.
    fn remember_proposal(
        &self,
        token: &str,
        span: &[MsgId],
        children: &[BlockId],
        units: &[(MsgId, MsgId)],
        stamp: &serde_json::Value,
        proposal: u64,
    ) -> Result<(), Failure> {
        let span: Vec<serde_json::Value> = span.iter().map(|id| serde_json::Value::from(id.0)).collect();
        // The ordered unit boundaries, first and last row of each. A batch commits one
        // operation per unit, so the reconciliation of a lost reply has to match the
        // whole sequence; a record without them reads as a single span.
        let units: Vec<serde_json::Value> = units
            .iter()
            .map(|(first, last)| serde_json::Value::Array(vec![first.0.into(), last.0.into()]))
            .collect();
        // A rollup folds blocks, not a row range: the ids it names are the children
        // the journal entry will carry, and the span is the rows those children
        // stand for. Both are recorded so the replay can match the op that the
        // commit actually wrote (`Op::Fold` over children, `Op::FoldRange` over a
        // span) without guessing from coverage.
        let children: Vec<serde_json::Value> = children.iter().map(|id| serde_json::Value::from(id.0)).collect();
        // A list, not a slot: a sync that mints a new proposal must not erase the
        // record of the one whose reply the shim lost, because the reconciliation
        // answer for that token is looked up afterwards. Capped like `.applied`,
        // for the same reason: a token older than the last sixty-four proposals
        // cannot still be in flight.
        let mut kept = self.remembered_proposals();
        kept.push(serde_json::json!({
            "token": token,
            "span": span,
            "children": children,
            "units": units,
            "proposal": proposal,
            "provenance": stamp,
        }));
        // The limit of sixty-four counts only disposable records. A record whose commit
        // still owes its stamp is kept beside them, and the record just written is always
        // kept, so the proposal being offered is never the one evicted.
        let newest = kept.len() - 1;
        let disposable: Vec<usize> = (0..newest).filter(|&index| !self.owes_stamp(&kept[index])).collect();
        let evicted: BTreeSet<usize> = disposable[..disposable.len().saturating_sub(64)].iter().copied().collect();
        let kept: Vec<serde_json::Value> = kept
            .into_iter()
            .enumerate()
            .filter(|(index, _)| !evicted.contains(index))
            .map(|(_, entry)| entry)
            .collect();
        self.write_receipts(&self.proposal_path(), kept).map_err(|error| {
            Failure::new("proposal_record", &format!("the proposal record could not be written: {}", error.detail))
        })
    }

    /// Every proposal this session still remembers, oldest first.
    fn remembered_proposals(&self) -> Vec<serde_json::Value> {
        self.receipts(&self.proposal_path())
    }

    /// The span a remembered proposal stated, the children it named (empty for a
    /// leaf fold), with the id its commit will carry, if this session minted that
    /// token.
    ///
    /// A record written by an earlier build names only the token and the span, so
    /// it cannot prove that this token's own proposal is the one in the journal;
    /// it answers `None` rather than guessing from coverage. The same legacy record
    /// reads as a leaf fold, which is what that build could mint.
    fn remembered_proposal(&self, token: &str) -> Option<(Vec<MsgId>, Vec<BlockId>, u64)> {
        let entries = self.remembered_proposals();
        let entry = entries.iter().find(|entry| entry.get("token").and_then(|v| v.as_str()) == Some(token))?;
        let span = entry
            .get("span")?
            .as_array()?
            .iter()
            .filter_map(|id| id.as_u64().map(MsgId))
            .collect::<Vec<MsgId>>();
        let children = entry
            .get("children")
            .and_then(|value| value.as_array())
            .map(|ids| ids.iter().filter_map(|id| id.as_u64().map(BlockId)).collect::<Vec<BlockId>>())
            .unwrap_or_default();
        let proposal = entry.get("proposal")?.as_u64()?;
        (!span.is_empty()).then_some((span, children, proposal))
    }

    /// Whether the committed state says `token` was applied, and at which
    /// revision.
    ///
    /// Two records can answer, and neither is the coverage of the rows the token
    /// named. The `.applied` record answers the ordinary replay. After a crash in
    /// the window between the journal write and the reply there is no such record,
    /// so the answer comes from the journal itself: the proposal record names the
    /// id this token's commit carried, and the committed state's applied map says
    /// whether that proposal is in the journal — with its folded range equal to the
    /// span the token was minted for, because an unapplied id can be re-minted
    /// after a restart.
    ///
    /// Span coverage is deliberately not consulted. A later fold may cover the same
    /// rows while this token's own fold never landed, and answering `applied: true`
    /// from that would tell a shim to stop retrying a fold that is not in the
    /// journal (M3 in the review register).
    fn reconciled(&self, token: &str) -> Option<u64> {
        if let Some((_, rev)) = self.applied().iter().find(|(seen, _)| seen == token) {
            return Some(*rev);
        }
        let (span, children, proposal) = self.remembered_proposal(token)?;
        let host = self.host.as_ref()?;
        let applied = host.kernel.state().applied.get(&ProposalId(proposal))?;
        let (start, end) = (span.first()?, span.last()?);
        // Two shapes reach the journal and each names its own material: a leaf fold
        // is `Op::FoldRange` whose endpoints are the remembered span, and a rollup is
        // `Op::Fold` whose `children` are the remembered blocks. Matching the wrong
        // one is not a near miss — a merge's commit would answer `no_fold` on the
        // replay, and the shim's only reading of `no_fold` is that its fold never
        // landed.
        // A record that names its units is answered by the whole sequence of them: a
        // batch commits one `FoldRange` per unit, so no single operation spans the rows.
        // A record without units, or a rollup, keeps the single-operation match.
        let units = self.remembered_units(token);
        let folds_this_span = if units.is_empty() {
            applied.proposal.ops.iter().any(|op| match op {
                Op::FoldRange { range, .. } => match (&range.start, &range.end) {
                    (RangePoint::Msg(first), RangePoint::Msg(last)) => first.id == *start && last.id == *end,
                    _ => false,
                },
                Op::Fold { children: folded, .. } => !children.is_empty() && folded == &children,
                _ => false,
            })
        } else {
            commits_units(&applied.proposal.ops, &units)
        };
        folds_this_span.then_some(applied.commit_rev.0)
    }

    /// The record entry for one token, if this session still remembers it.
    fn remembered_entry(&self, token: &str) -> Option<serde_json::Value> {
        self.remembered_proposals()
            .into_iter()
            .find(|entry| entry.get("token").and_then(|v| v.as_str()) == Some(token))
    }

    /// The provenance a commit's stamps carry, fixed when the proposal is made: the
    /// template version and digest the prompt of this kind is written from, the digest
    /// of the policy in force, and the first block id the commit will allocate. The
    /// record keeps it, so a stamp written after a crash is the one this would have
    /// written, whatever the settings or the binary say by then.
    fn stamp_provenance(&self, kind: fold_prompt::PromptKind, first_block: u64) -> serde_json::Value {
        serde_json::json!({
            "template_version": fold_prompt::TEMPLATE_VERSION,
            "template_digest": fold_prompt::template_digest(kind),
            "policy_digest": digest::sha256(self.settings.to_json().to_string().as_bytes()),
            "first_block": first_block,
        })
    }

    /// Marks the stamp of a landed commit as owed: the record of its token is kept, and
    /// the next sync (or the next attach) writes the stamp from that record.
    fn owe_stamp(&mut self, token: &str) {
        if !self.stamp_owed.iter().any(|owed| owed == token) {
            self.stamp_owed.push(token.to_string());
        }
    }

    /// Whether a proposal record belongs to a commit whose stamp is still owed.
    fn owes_stamp(&self, entry: &serde_json::Value) -> bool {
        entry
            .get("token")
            .and_then(|value| value.as_str())
            .is_some_and(|token| self.stamp_owed.iter().any(|owed| owed == token))
    }

    /// Attempts every owed stamp once. One that still cannot be written stays owed. One whose
    /// blocks the journal cannot tell apart is given up: no later attempt could write it, and
    /// its record would be held for ever.
    fn complete_owed_stamps(&mut self) {
        for token in std::mem::take(&mut self.stamp_owed) {
            if self.complete_stamps(&token).is_err_and(|failure| failure.kind != "stamps_unknown") {
                self.owe_stamp(&token);
            }
        }
    }

    /// At attach, a record with provenance whose commit has no complete stamp is owed
    /// and completed. This is what recovers a commit whose stamps were lost in a crash:
    /// the daemon's in-memory state is gone, and the record is what remains.
    fn recover_owed_stamps(&mut self) {
        let tokens: Vec<String> = self
            .remembered_proposals()
            .iter()
            .filter(|entry| entry.get("provenance").is_some_and(|value| value.is_object()))
            .filter_map(|entry| entry.get("token")?.as_str().map(str::to_string))
            .collect();
        for token in tokens {
            self.owe_stamp(&token);
        }
        self.complete_owed_stamps();
    }

    /// Writes the stamp of every block a landed commit made and that has no stamp yet.
    ///
    /// A commit allocates one block per fold operation, in order and next to each other,
    /// at or above the record's first block. Not always at it: a structural move may make
    /// blocks of its own while the proposal stands. So the run is found by what the
    /// operations wrote, and a commit whose run cannot be told is left without a stamp
    /// rather than given another block's. A block that is already
    /// stamped is skipped, so a stamp is written once however many times the token is
    /// reconciled. A record without provenance, written by an earlier build, has
    /// nothing to complete from and is left alone.
    fn complete_stamps(&self, token: &str) -> Result<(), Failure> {
        let Some(entry) = self.remembered_entry(token) else { return Ok(()) };
        let Some(provenance) = entry.get("provenance").filter(|value| value.is_object()) else { return Ok(()) };
        let (Some(first), Some(proposal)) = (
            provenance.get("first_block").and_then(|v| v.as_u64()),
            entry.get("proposal").and_then(|v| v.as_u64()),
        ) else {
            return Ok(());
        };
        let Some(host) = self.host.as_ref() else { return Ok(()) };
        let Some(applied) = host.kernel.state().applied.get(&ProposalId(proposal)) else { return Ok(()) };
        let state = host.kernel.state();
        let written: Vec<(&String, u8)> = applied
            .proposal
            .ops
            .iter()
            .filter_map(|op| match op {
                Op::FoldRange { summary, tier, .. } | Op::Fold { summary, tier, .. } => Some((summary, *tier)),
                _ => None,
            })
            .collect();
        let made_by_this = |start: u64| {
            written.iter().zip(start..).all(|((summary, tier), id)| {
                state
                    .blocks
                    .get(&BlockId(id))
                    .is_some_and(|block| block.refolds == 0 && block.tier == *tier && &block.summary == *summary)
            })
        };
        let Some(start) = (first..state.next_block).find(|start| made_by_this(*start)) else {
            return Err(Failure::new("stamps_unknown", "the blocks this commit made cannot be told apart in the journal"));
        };
        let created: Vec<BlockId> = (start..).take(written.len()).map(BlockId).collect();
        let unstamped: Vec<BlockId> = created.into_iter().filter(|block| self.stamp_of(*block).is_none()).collect();
        self.write_stamps(&unstamped, applied.commit_rev.0, provenance)
    }

    /// The first and last row of each unit the remembered proposal named, in the order
    /// its prompt presented them. Empty for a record written before units were kept,
    /// and for a rollup, which names blocks rather than rows.
    fn remembered_units(&self, token: &str) -> Vec<(MsgId, MsgId)> {
        let entries = self.remembered_proposals();
        let Some(entry) = entries.iter().find(|entry| entry.get("token").and_then(|v| v.as_str()) == Some(token)) else {
            return Vec::new();
        };
        entry
            .get("units")
            .and_then(|value| value.as_array())
            .map(|units| {
                units
                    .iter()
                    .filter_map(|pair| {
                        let pair = pair.as_array()?;
                        Some((MsgId(pair.first()?.as_u64()?), MsgId(pair.get(1)?.as_u64()?)))
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    /// The prefix this session holds, as C10a names it: how many rows the journal
    /// already has, and a hash over their ids and stored bytes in order. The shim
    /// computes the same thing over the rows it believes the daemon holds.
    fn held_prefix(&self, upto: usize) -> Result<(usize, String), Failure> {
        if let Some(host) = &self.host {
            let history = host.history.items();
            let digest = self
                .held_digest
                .borrow_mut()
                .digest(history.iter().take(upto).map(|message| message.content.as_str()));
            if proto::verify() {
                let expected = self.held_prefix_original(upto)?;
                assert_eq!(expected, (history.len(), digest.clone()), "proto: held_prefix drifted");
            }
            return Ok((history.len(), digest));
        }
        self.held_prefix_original(upto)
    }

    /// The pre-prototype computation, kept for the closed-host path and for verification.
    fn held_prefix_original(&self, upto: usize) -> Result<(usize, String), Failure> {
        let items = self.held_items()?;
        let mut text = String::new();
        for (id, content) in items.iter().take(upto) {
            text.push_str(id);
            text.push('\u{1f}');
            text.push_str(content);
            text.push('\n');
        }
        Ok((items.len(), digest::sha256(text.as_bytes())))
    }

    /// The rows behind `held.count`, rebuilt as the caller would have sent them,
    /// so an incremental sync plans over the same history a full sync would.
    ///
    /// A stored row that will not read back is refused rather than skipped: the
    /// digest in `held` is computed over the stored bytes, so the shim's prefix
    /// check passes and a plan built from the rows that did decode would stand for
    /// fewer rows than the daemon said it held (`PROTOCOL-V2.md:58`). The shim has
    /// exactly one recovery from `resync` — send every row again — so the caller
    /// answers that, not a shorter history.
    fn held_rows(&self, upto: usize) -> Result<Vec<Row>, Failure> {
        self.held_items()?
            .into_iter()
            .take(upto)
            .map(|(id, content)| {
                serde_json::from_str(&decode(&content))
                    .map(|raw| Row { id: id.clone(), raw })
                    .map_err(|error| {
                        Failure::new(
                            "resync",
                            &format!("row {id} is stored but does not read back as a row ({error}); send every row again"),
                        )
                    })
            })
            .collect()
    }

    /// The file that records the rows this session holds between runs.
    fn held_path(&self) -> PathBuf {
        self.dir.join(format!("{}.held", self.name))
    }

    /// The stored rows this session holds, id and stored content, in history order.
    ///
    /// While the session is live the host is asked. A daemon that has just started
    /// has no host yet, so the held-row log answers instead: an incremental sync
    /// must be judged against the rows the daemon actually holds, not against an
    /// empty in-memory history. The log comes first because it is written on the
    /// sync that made the rows current, while the journal only records the states
    /// that came from a commit — a sync that is merely within budget commits
    /// nothing, so its binding is still the bootstrap one (`history_from_binding`
    /// refuses a binding in its first epoch, which is exactly that state). The
    /// journal is the fallback for a directory whose log predates this shape.
    ///
    /// A log this daemon cannot read is refused here rather than read as empty: an
    /// empty answer would send the caller to the journal, which holds fewer rows
    /// than the log does, so the daemon would state a prefix the file contradicts.
    fn held_items(&self) -> Result<Vec<(String, String)>, Failure> {
        if let Some(host) = &self.host {
            return Ok(host
                .history
                .items()
                .iter()
                .map(|item| (id_of(&item.content), item.content.clone()))
                .collect());
        }
        if let Some(held) = self.held_from_disk()? {
            if !held.is_empty() {
                return Ok(held);
            }
        }
        let journal = self.dir.join(format!("{}.journal", self.name));
        let meta = self.dir.join(format!("{}.store", self.name));
        if let Some(store) = read_store(&meta) {
            if let Ok(scan) = folder_core::store::Journal::read_latest(&journal, store) {
                if let Some(state) = scan.state {
                    return Ok(state
                        .binding
                        .items
                        .iter()
                        .map(|message| (id_of(&message.content), message.content.clone()))
                        .collect());
                }
            }
        }
        Ok(Vec::new())
    }

    /// Replay a held-row file into the rows it stands for.
    ///
    /// Two formats share this path. A version 1 file is one JSON array of
    /// `{id, content}`. A version 2 file is a log: the header line names it, an
    /// `{id, content}` line appends a row or restates one already present (keeping
    /// its place), a `{"drop":[…]}` line removes rows, and a `{"reset":true}` line
    /// empties the list before the next snapshot. A line that does not parse is
    /// skipped: writes append one line at a time, so a crash can leave a torn final
    /// line, and a torn line can only understate what is held — a shorter count
    /// makes the caller resend, which converges, where a wrong row would not.
    ///
    /// A row is a position, not an id. Rows the kernel holds without a `Row` id —
    /// tool payloads, whose content carries no `\u{1f}` separator and whose id is
    /// therefore empty — repeat by value, and three of them are three positions.
    /// The `{id, content}` line addresses rows by id and so cannot say that: it
    /// updates one position per id, and every unnamed row collapses onto a single
    /// one. `{"append":[…]}` states positions instead — it appends each entry in
    /// order without looking at ids at all — and `{"keep":N}` truncates to the
    /// first N, so a writer can hand over the tail of a known prefix. A file that
    /// uses them still replays under the older rules for the older lines, so a
    /// version 2 log written before they existed reads as it always did.
    ///
    /// A file that declares a format version this daemon does not know yields
    /// `None`, not a shorter reading: its facts would be skipped silently and the
    /// rows they stand for would look absent, so the caller refuses the file.
    fn held_replay(text: &str) -> Option<Vec<(String, String)>> {
        let body = text.trim_start();
        if body.starts_with('[') {
            let serde_json::Value::Array(entries) = serde_json::from_str(body).ok()? else {
                return None;
            };
            return Some(
                entries
                    .iter()
                    .filter_map(|entry| {
                        Some((
                            entry.get("id")?.as_str()?.to_string(),
                            entry.get("content")?.as_str()?.to_string(),
                        ))
                    })
                    .collect(),
            );
        }
        let mut rows: Vec<(String, String)> = Vec::new();
        let mut at: HashMap<String, usize> = HashMap::new();
        for line in body.lines() {
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            let Ok(fact) = serde_json::from_str::<serde_json::Value>(line) else {
                continue;
            };
            if fact.get("format").is_some() {
                if fact
                    .get("version")
                    .and_then(|version| version.as_u64())
                    .unwrap_or(0)
                    > HELD_VERSION
                {
                    return None;
                }
                continue;
            }
            if fact.get("reset").and_then(|reset| reset.as_bool()).unwrap_or(false) {
                rows.clear();
                at.clear();
                continue;
            }
            if let Some(drop) = fact.get("drop").and_then(|drop| drop.as_array()) {
                let gone: HashSet<String> = drop
                    .iter()
                    .filter_map(|id| id.as_str().map(str::to_string))
                    .collect();
                rows.retain(|(id, _)| !gone.contains(id));
                at = Session::held_index(&rows);
                continue;
            }
            if let Some(keep) = fact.get("keep").and_then(|keep| keep.as_u64()) {
                rows.truncate((keep as usize).min(rows.len()));
                at = Session::held_index(&rows);
                continue;
            }
            if let Some(append) = fact.get("append").and_then(|append| append.as_array()) {
                for entry in append {
                    let (Some(id), Some(content)) = (
                        entry.get("id").and_then(|id| id.as_str()),
                        entry.get("content").and_then(|content| content.as_str()),
                    ) else {
                        continue;
                    };
                    // Every entry states a position of its own, whatever its id: a
                    // repeated name is two positions here, and a restated position is
                    // what `{"keep":N}` and this line's tail already say. `at` still
                    // follows the last position of each id, so a later `{id, content}`
                    // line in an older file addresses what it addressed before.
                    at.insert(id.to_string(), rows.len());
                    rows.push((id.to_string(), content.to_string()));
                }
                continue;
            }
            let (Some(id), Some(content)) = (
                fact.get("id").and_then(|id| id.as_str()),
                fact.get("content").and_then(|content| content.as_str()),
            ) else {
                continue;
            };
            match at.get(id) {
                Some(&index) => rows[index].1 = content.to_string(),
                None => {
                    at.insert(id.to_string(), rows.len());
                    rows.push((id.to_string(), content.to_string()));
                }
            }
        }
        Some(rows)
    }

    /// Where each named row sits, for the log lines that address rows by id.
    ///
    /// Every unnamed row shares the one empty id, so this map gives them a single
    /// slot between them: that is what makes an id-addressed line unable to say
    /// that three unnamed rows are three positions. `{"append":…}` does not consult
    /// this map, and is how such rows are stated.
    fn held_index(rows: &[(String, String)]) -> HashMap<String, usize> {
        rows.iter()
            .enumerate()
            .map(|(index, (id, _))| (id.clone(), index))
            .collect()
    }

    /// One `{"append":…}` line carrying `rows` in order, empty for no rows.
    fn held_snapshot(rows: &[(String, String)]) -> String {
        if rows.is_empty() {
            return String::new();
        }
        let entries: Vec<serde_json::Value> = rows
            .iter()
            .map(|(id, content)| serde_json::json!({ "id": id, "content": content }))
            .collect();
        let mut line = serde_json::json!({ "append": entries }).to_string();
        line.push('\n');
        line
    }

    /// The facts that turn the replayed `disk` into `now`, empty when they agree.
    ///
    /// Both lists are positions in order, so the difference is the common prefix
    /// and the rest: `{"keep":n}` drops what the prefix does not keep, and one
    /// `{"append":…}` carries the rows that follow it. A row repeated by value is
    /// written once per position, which is what makes a later sync find the file
    /// already equal to the rows it holds instead of appending them again.
    fn held_facts(disk: &[(String, String)], now: &[(String, String)]) -> String {
        let mut pre = 0;
        while pre < disk.len() && pre < now.len() && disk[pre] == now[pre] {
            pre += 1;
        }
        let mut body = String::new();
        if pre < disk.len() {
            body.push_str(&serde_json::json!({ "keep": pre }).to_string());
            body.push('\n');
        }
        body.push_str(&Session::held_snapshot(&now[pre..]));
        body
    }

    /// Whether the held-row file has to be rewritten whole instead of appended to.
    /// An appended file only grows, so past four megabytes — or past four times the
    /// row set it stands for, once that is larger — a replay costs more than the rows
    /// it holds, and the log is compacted.
    fn held_oversized(existing: usize, snapshot: usize) -> bool {
        existing > HELD_COMPACT_BYTES.max(4 * snapshot)
    }

    /// The rows the held-row file on disk stands for, or `None` when it cannot be
    /// read at all.
    ///
    /// A file that declares a version this daemon does not read is refused, not
    /// answered short: replay skips facts it does not know, so the rows those facts
    /// stand for would look absent, and every caller below would then speak for
    /// fewer rows than the file holds — the shim would be told it holds less than
    /// it does, and `{"keep":n}` on the next write would cut the difference.
    fn held_from_disk(&self) -> Result<Option<Vec<(String, String)>>, Failure> {
        let Ok(text) = std::fs::read_to_string(self.held_path()) else {
            return Ok(None);
        };
        Session::held_refuse_newer(Session::held_declared_version(&text))?;
        Ok(Session::held_replay(&text))
    }

    /// Remember the rows this session holds, so a daemon that is asked what it
    /// holds can answer after a restart without the shim resending everything.
    ///
    /// The journal cannot answer this on its own: it records the states that came
    /// from a commit, and a sync that is merely within budget commits nothing, so
    /// the rows after it are held but not journalled.
    ///
    /// Only the difference is written (`N10`), and the difference is a prefix: the
    /// rows the file already stands for are compared by position against the rows
    /// held now, and one `{"keep":n}` plus one `{"append":…}` line carry the rest
    /// (`N11`). Before `N11` the difference was per id, which could not express
    /// repeated unnamed rows: a sync holding 120 tool payloads compared each
    /// against the last unnamed row the file stood for and appended the other 119
    /// every time, so the same rows were written 298 times — 226 MB of a 1.75 MB
    /// row set. A file missing, version 1, declaring an older version, or grown past
    /// `HELD_COMPACT_BYTES` is rewritten whole instead, which is also what bounds it
    /// and what converts a version 2 file to the facts this daemon writes.
    fn remember_held(&self) -> Result<(), Failure> {
        let Some(host) = &self.host else {
            return Ok(());
        };
        self.held_write_mirrored(&self.held_path(), host.history.items())
    }

    /// `held_write` with the file's contents remembered between calls.
    ///
    /// The original re-read and re-parsed the whole log on every sync to diff it
    /// against the rows held now, and serialised the whole row set to size the
    /// compaction test. Here the replayed rows, the declared version and the byte
    /// length are kept in memory under the file's stamp, so an unchanged file is not
    /// read; any other stamp (another writer, a rename, a failed write) re-reads it
    /// exactly as before. The facts and whole-file bodies written are the same bytes
    /// the original writes for the same file and rows.
    fn held_write_mirrored(&self, path: &Path, items: &[Message]) -> Result<(), Failure> {
        let build_now = || -> Vec<(String, String)> {
            items.iter().map(|item| (id_of(&item.content), item.content.clone())).collect()
        };
        let current = proto::stamp(path);
        let mut slot = self.held_mirror.borrow_mut();
        let trusted = matches!((slot.as_ref(), current), (Some(mirror), Some(now)) if mirror.stamp == Some(now));
        if !trusted {
            *slot = None;
            let existing = std::fs::read_to_string(path).unwrap_or_default();
            let declared = Session::held_declared_version(&existing);
            Session::held_refuse_newer(declared)?;
            let disk = Session::held_replay(&existing).unwrap_or_default();
            *slot = Some(proto::HeldMirror {
                stamp: current,
                is_log: existing.trim_start().starts_with('{'),
                declared,
                former: Session::held_former_name(&existing),
                ends_nl: existing.is_empty() || existing.ends_with('\n'),
                existing_len: existing.len(),
                disk,
            });
        }
        let Some(mirror) = slot.as_mut() else {
            return Err(Failure::new("internal", "the held-row mirror is missing after a read"));
        };
        Session::held_refuse_newer(mirror.declared)?;
        let upgrade = mirror.former || matches!(mirror.declared, Some(version) if version < HELD_VERSION);
        let same = mirror.disk.len() == items.len()
            && mirror
                .disk
                .iter()
                .zip(items)
                .all(|((id, content), item)| content == &item.content && id == proto::id_ref(&item.content));
        // `held_oversized` is `existing > max(HELD_COMPACT_BYTES, 4 * snapshot)`, so the
        // snapshot only has to be built once the file is past the fixed threshold.
        let oversized = mirror.existing_len > HELD_COMPACT_BYTES
            && Session::held_oversized(mirror.existing_len, Session::held_snapshot(&build_now()).len());
        if mirror.is_log && !upgrade && !oversized && same {
            drop(slot);
            self.held_verify(path, items);
            return Ok(());
        }
        let now = build_now();
        if !mirror.is_log || upgrade || oversized {
            let snapshot = Session::held_snapshot(&now);
            let whole = format!("{HELD_HEADER}\n{snapshot}");
            if let Err(error) = write_atomic(path, whole.as_bytes()) {
                *slot = None;
                return Err(Failure::new(
                    "held_record",
                    &format!("the held-row log could not be written: {}", error.detail),
                ));
            }
            *slot = Some(proto::HeldMirror {
                stamp: proto::stamp(path),
                is_log: whole.trim_start().starts_with('{'),
                declared: Session::held_declared_version(&whole),
                former: false,
                ends_nl: whole.is_empty() || whole.ends_with('\n'),
                existing_len: whole.len(),
                disk: Session::held_replay(&whole).unwrap_or_default(),
            });
            drop(slot);
            self.held_verify(path, items);
            return Ok(());
        }
        let facts = Session::held_facts(&mirror.disk, &now);
        if facts.is_empty() {
            drop(slot);
            self.held_verify(path, items);
            return Ok(());
        }
        let body = if mirror.existing_len == 0 || mirror.ends_nl { facts } else { format!("\n{facts}") };
        let mut file = match fs::OpenOptions::new().create(true).append(true).open(path) {
            Ok(file) => file,
            Err(error) => {
                *slot = None;
                return Err(Failure::new(
                    "held_record",
                    &format!("the held-row log could not be opened: {error}"),
                ));
            }
        };
        if let Err(error) = file.write_all(body.as_bytes()) {
            *slot = None;
            return Err(Failure::new(
                "held_record",
                &format!("the held-row log could not be written: {error}"),
            ));
        }
        drop(file);
        // `held_facts` states `keep` for the common prefix and appends the rest, so
        // the file now replays to exactly `now`; a torn line closed by the leading
        // newline was already skipped by the replay `disk` came from.
        mirror.existing_len += body.len();
        mirror.ends_nl = body.ends_with('\n');
        mirror.disk = now;
        mirror.stamp = proto::stamp(path);
        drop(slot);
        self.held_verify(path, items);
        Ok(())
    }

    /// `FOLDER_OC2_PROTO_VERIFY`: the mirror must say what a fresh read of the file says.
    fn held_verify(&self, path: &Path, items: &[Message]) {
        if !proto::verify() {
            return;
        }
        let text = std::fs::read_to_string(path).unwrap_or_default();
        let slot = self.held_mirror.borrow();
        let mirror = slot.as_ref().expect("proto: held mirror missing");
        let now: Vec<(String, String)> =
            items.iter().map(|item| (id_of(&item.content), item.content.clone())).collect();
        assert_eq!(Session::held_replay(&text).unwrap_or_default(), now, "proto: held file does not replay to the rows held");
        assert_eq!(mirror.disk, now, "proto: held mirror rows drifted");
        assert_eq!(mirror.existing_len, text.len(), "proto: held mirror length drifted");
        assert_eq!(mirror.ends_nl, text.is_empty() || text.ends_with('\n'), "proto: held mirror newline drifted");
        assert_eq!(mirror.declared, Session::held_declared_version(&text), "proto: held mirror version drifted");
        assert_eq!(mirror.former, Session::held_former_name(&text), "proto: held mirror name drifted");
        assert_eq!(mirror.is_log, text.trim_start().starts_with('{'), "proto: held mirror shape drifted");
        assert_eq!(mirror.stamp, proto::stamp(path), "proto: held mirror stamp drifted");
    }

    /// The highest format version a held-row file declares.
    ///
    /// A version 1 file is a JSON array, which names no format, so it answers `None`
    /// here and is recognised by its shape where the file is written. Every line is
    /// read, not only the first: a file whose header an older daemon wrote but whose
    /// later lines declare a version this one cannot read is not an old file, and
    /// treating it as one would rewrite facts that daemon still owns.
    fn held_declared_version(text: &str) -> Option<u64> {
        text.lines()
            .filter(|line| line.contains("\"format\""))
            .filter_map(|line| serde_json::from_str::<serde_json::Value>(line.trim()).ok())
            .filter(|fact| fact.get("format").is_some())
            .filter_map(|fact| fact.get("version").and_then(|version| version.as_u64()))
            .max()
    }

    /// Whether a held-row file still carries the format name from before the rename.
    ///
    /// The facts are the same, so it replays as it always did; the first write takes
    /// the whole-file path an older version takes, which leaves the current name.
    fn held_former_name(text: &str) -> bool {
        text.lines()
            .filter(|line| line.contains(former::HELD_FORMAT))
            .filter_map(|line| serde_json::from_str::<serde_json::Value>(line.trim()).ok())
            .any(|fact| fact.get("format").and_then(|name| name.as_str()) == Some(former::HELD_FORMAT))
    }

    /// Refuse a file whose facts this daemon cannot read.
    ///
    /// Reading such a file yields none of them — the lines are unknown, so replay
    /// skips them and the rows they stand for look absent. Answering from that
    /// shorter reading, or appending to it, would lose rows the newer daemon holds,
    /// so both the read and the write path stop here instead.
    fn held_refuse_newer(declared: Option<u64>) -> Result<(), Failure> {
        match declared {
            Some(version) if version > HELD_VERSION => Err(Failure::new(
                "held_format",
                &format!(
                    "the held-row log declares format version {version} and this daemon reads up to {HELD_VERSION}; run the daemon that wrote it, or start this session in a new directory"
                ),
            )),
            _ => Ok(()),
        }
    }

    /// Write `now` as the rows this session holds, at `path`.
    ///
    /// A file that is missing, is the old array, declares a version older than this
    /// one, or has grown past `HELD_COMPACT_BYTES` is replaced whole — atomically, so
    /// a crash leaves either the file that was there or the new one. Otherwise only
    /// the facts that turn the file's rows into `now` are appended, and nothing is
    /// written when the file already stands for them. A torn final line is closed
    /// before those facts are appended, so a crash mid-write cannot swallow them.
    ///
    /// Only tests call this. Production writes through `held_write_mirrored`, which
    /// keeps the file's contents between calls; it has to produce exactly the facts
    /// and whole-file bodies pinned here, and `FOLDER_OC2_PROTO_VERIFY` re-reads the
    /// file to check that it does.
    #[cfg(test)]
    fn held_write(path: &Path, now: &[(String, String)]) -> Result<(), Failure> {
        let existing = std::fs::read_to_string(path).unwrap_or_default();
        let is_log = existing.trim_start().starts_with('{');
        let declared = Session::held_declared_version(&existing);
        Session::held_refuse_newer(declared)?;
        let disk = Session::held_replay(&existing).unwrap_or_default();
        let snapshot = Session::held_snapshot(now);
        let upgrade = Session::held_former_name(&existing)
            || matches!(declared, Some(version) if version < HELD_VERSION);
        let oversized = Session::held_oversized(existing.len(), snapshot.len());
        if is_log && !upgrade && !oversized && disk == now {
            return Ok(());
        }
        if !is_log || upgrade || oversized {
            let whole = format!("{HELD_HEADER}\n{snapshot}");
            return write_atomic(path, whole.as_bytes()).map_err(|error| {
                Failure::new(
                    "held_record",
                    &format!("the held-row log could not be written: {}", error.detail),
                )
            });
        }
        let facts = Session::held_facts(&disk, now);
        if facts.is_empty() {
            return Ok(());
        }
        // A crash can leave a partial final line. Replay already ignored it, so the
        // rows it would have stated are in `facts`; the damaged line is closed here
        // instead of being glued to the next one, and it stays as one unparseable
        // line until the log is compacted.
        let body = if existing.is_empty() || existing.ends_with('\n') {
            facts
        } else {
            format!("\n{facts}")
        };
        let mut file = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(path)
            .map_err(|error| {
                Failure::new(
                    "held_record",
                    &format!("the held-row log could not be opened: {error}"),
                )
            })?;
        file.write_all(body.as_bytes())
            .and_then(|()| file.sync_all())
            .map_err(|error| {
                Failure::new(
                    "held_record",
                    &format!("the held-row log could not be written: {error}"),
                )
            })
    }

    /// Remember that `token` was applied at `rev`. The list is capped at sixty-four:
    /// an older token can no longer be replayed by a shim that is still speaking to
    /// this daemon, and the journal remains the authority for what the daemon cannot
    /// say here.
    fn record_applied(&self, token: &str, rev: u64) -> Result<(), Failure> {
        let mut entries = self.applied();
        if entries.iter().any(|(seen, _)| seen == token) {
            return Ok(());
        }
        entries.push((token.to_string(), rev));
        while entries.len() > 64 {
            entries.remove(0);
        }
        let body: Vec<serde_json::Value> = entries
            .iter()
            .map(|(token, rev)| serde_json::json!([token, rev]))
            .collect();
        self.write_receipts(&self.applied_path(), body)
            .map_err(|error| Failure::new("applied_record", &format!("the applied-fold record could not be written: {}", error.detail)))
    }

    /// Remember that `covered` was split, and record it before anything that
    /// depends on the record happens.
    ///
    /// This is the write-ahead half of the rule: a split that is not recorded must
    /// not exist, so the caller records first and prepares the decompose only
    /// afterwards. A failure here leaves the store exactly as it was — the lineage
    /// is atomic, and nothing in the kernel has moved yet. Refused answers are not
    /// this record's business: they are measured, not decided, and live in
    /// `LeafRefusals` (`Session::commit`'s over-bound branch).
    fn remember(&mut self, covered: BTreeSet<MsgId>) -> Result<(), Failure> {
        {
            let host = self
                .host
                .as_ref()
                .ok_or_else(|| Failure::new("closed", "session is not open"))?;
            self.suppressed.record(&host.history, covered)?;
        }
        self.write_lineage()
    }

    /// Announce that a rewrite has begun. Present while the transition is partial:
    /// the kernel history in memory may have advanced while nothing has been
    /// recorded, and an append-only comparison would then treat the rows the
    /// rewrite never bound as plain appends.
    fn clear_inflight(&self) -> Result<(), Failure> {
        match fs::remove_file(self.inflight_path()) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(Failure::new(
                "io",
                &format!("cannot clear {}: {error}", self.inflight_path().display()),
            )),
        }
    }

    /// Bring the kernel history up to what OpenCode reports.
    ///
    /// Identity is not enough to call two histories equal. OC2 rewrites an
    /// assistant or tool row's text under the same `msg_…` id as the turn
    /// progresses, and the kernel is bound to bytes: a summary written over stale
    /// bytes describes a conversation that no longer exists, and `view_tokens`
    /// sizes a request that is not the one being sent. The comparison is therefore
    /// on `(oc2 id, text)` pairs, read from the kernel's own history.
    ///
    /// An unchanged prefix with new trailing rows is an append. Any other
    /// difference — drift, reordering, shrink, a row that vanished — is a declared
    /// rewrite: every row still present keeps its identity and takes its current
    /// bytes, genuinely new rows are appended, ids the host no longer reports are
    /// dropped, and the kernel invalidates exactly the blocks bound to changed
    /// sources. Nothing here retires a journal.
    fn reconcile(&mut self, rows: &[Row]) -> Result<Option<serde_json::Value>, Failure> {
        let lineage_path = self.lineage_path();
        // Paths are resolved before the host is borrowed: the marker and the lineage
        // are written while the kernel history is being changed, and the borrow of
        // the host lasts most of this function.
        let inflight_path = self.inflight_path();
        let host = self.host.as_mut().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let current: Vec<(String, String)> = host
            .history
            .items()
            .iter()
            .map(|message| (id_of(&message.content), decode(&message.content)))
            .collect();
        // Rows are compared as the bytes OC2 holds, not as a rendering of them. The
        // shim no longer clips a tool result at 4 000 characters or drops reasoning,
        // so a change past the old cap is drift like any other change.
        let incoming: Vec<(String, String)> = {
            let raws: Vec<&serde_json::Value> = rows.iter().map(|row| &row.raw).collect();
            let texts = self.raw_cache.borrow_mut().strings_known(&raws, self.known_prefix, raw_json);
            if proto::verify() {
                for (row, text) in rows.iter().zip(&texts) {
                    assert_eq!(&raw_json(&row.raw), text, "proto: raw cache drifted");
                }
            }
            rows.iter().zip(texts).map(|(row, text)| (row.id.clone(), text)).collect()
        };
        // A marker from an unfinished rewrite means the history in memory may not be
        // the one the journal holds: the rows have to go through the rewrite path
        // again, because that is the path that records the state they describe.
        let inflight = inflight_path.exists();
        let shared = current.len().min(incoming.len());
        // Groups are computed over the whole snapshot, because a tool result can
        // pair with a call that arrived in an earlier turn.
        let groups = tool_groups(rows);
        // A new row that belongs to a group history already holds cannot be
        // appended: the kernel builds a group once and refuses to extend it, so
        // the exchange has to be re-authored through the rewrite path instead.
        let extends_group = incoming.len() >= current.len()
            && groups[current.len()..].iter().flatten().any(|group| {
                host.history.items().iter().any(|message| message.group == Some(*group))
            });
        let appends_only = !inflight
            && !extends_group
            && incoming.len() >= current.len()
            && incoming[..shared] == current[..shared];
        if appends_only {
            let batch: Vec<(String, Option<GroupId>)> = rows[current.len()..]
                .iter()
                .zip(&groups[current.len()..])
                .map(|(row, group)| (row.content(), *group))
                .collect();
            let appended = host
                .history
                .append_grouped(batch)
                .map_err(|error| Failure::new("reconcile", &format!("the new rows could not be appended: {error:?}")))?;
            if let Some(id) = appended.last() {
                self.next_id = id.0 + 1;
            }
            for row in &rows[current.len()..] {
                self.ids.push(row.id.clone());
            }
            self.lineage_defer.set(true);
            let written = self.write_lineage();
            self.lineage_defer.set(false);
            return written.map(|()| None);
        }

        // Carry every identity the kernel already knows, under its current text.
        // An id-less row (an OC2 synthetic message) has nothing to carry and is
        // appended fresh; a second occurrence of an id is appended fresh too,
        // because the kernel refuses a duplicate carry.
        let mut available: HashMap<String, (MsgId, Option<GroupId>, String)> = HashMap::new();
        for message in host.history.items() {
            let id = id_of(&message.content);
            if id.is_empty() {
                continue;
            }
            available
                .entry(id)
                .or_insert_with(|| (message.id, message.group, decode(&message.content)));
        }
        let mut authored: Vec<Authored> = Vec::with_capacity(rows.len());
        let mut changed = 0usize;
        let mut carried = 0usize;
        let mut fresh = 0usize;
        for (index, row) in rows.iter().enumerate() {
            let content = row.content();
            let raw = raw_json(&row.raw);
            let group = groups[index];
            let carry = if row.id.is_empty() { None } else { available.remove(&row.id) };
            match carry {
                Some((id, _, previous)) => {
                    if previous != raw {
                        changed += 1;
                    }
                    carried += 1;
                    authored.push(Authored { carry: Some(id), content, group });
                }
                None => {
                    fresh += 1;
                    authored.push(Authored { carry: None, content, group })
                }
            }
        }
        let dropped = current.len().saturating_sub(carried);
        let reproposal = self.next_proposal;

        // Durable before the first change: if the process dies between here and the
        // lineage write, the next sync has to treat these rows as a rewrite rather
        // than as an append whose bytes it never bound.
        if self.lineage_dirty.get() {
            let file = fs::OpenOptions::new().append(true).open(&lineage_path)
                .and_then(|file| file.sync_data().map(|()| file))
                .map_err(|error| Failure::new("lineage", &format!("lineage {} cannot be flushed: {error}", lineage_path.display())))?;
            drop(file);
            self.lineage_dirty.set(false);
        #[cfg(test)]
        note_durable(&self.durable_lineage, &lineage_durable_path(&self.dir, &self.name));
        }
        write_atomic(&inflight_path, inflight_body().as_bytes())?;
        host.history.rewrite(&authored).map_err(|e| Failure::new("rewrite", &format!("{e:?}")))?;
        // Ids the rewrite minted are spent whether or not its state is ever recorded,
        // so the counter moves with the history that mints them.
        self.next_id += fresh as u64;
        if fault_once(&FAULT_RECONCILE) {
            return Err(Failure::new(
                "reconcile",
                "injected fault: the rewrite is in memory and nothing is recorded (FOLDER_OC2_FAULT=reconcile)",
            ));
        }
        let (outcome, commit_rev) =
            host.reconcile().map_err(|e| Failure::new("reconcile", &format!("{e:?}")))?;
        let (kept, invalidated, to) = match outcome {
            Reconciliation::Reconciled { kept, invalidated, to, .. } => (kept, invalidated, to),
            Reconciliation::Rejected(reject) => {
                return Err(Failure::new("reconcile", &format!("rejected: {reject:?}")));
            }
        };
        // The rollback floor may only advance once the state it describes is
        // durable, so a floor that did not advance is a failed rewrite rather
        // than a warning: a later rollback would otherwise replay a position
        // the journal never reached. The repair below still has to run — the
        // rewrite already invalidated blocks — so the failure is held and
        // reported once the session is consistent again.
        let mut floor_failure: Option<Failure> = None;
        if let (Some(rev), Some(floor)) = (commit_rev, self.floor.as_ref()) {
            if let Err(error) = host.persist_floor(floor) {
                floor_failure = Some(Failure::new(
                    "floor",
                    &format!("floor not advanced after {rev:?}: {error}; the rewrite is applied and the floor lags it"),
                ));
            }
        }
        // An invalidated block leaves the rows it covered with no accepted
        // disposition, and the kernel then refuses to render rather than present an
        // incomplete view (`Unaccounted`). A rewrite also binds rows the kernel never
        // accounted for: reconcile rebinds the whole history but keeps only the
        // dispositions it already had. Re-account both cases in the same sync: carry
        // every message still in history, which keeps the covers of surviving blocks
        // and turns the orphaned rows back into plain retained ones. The proposal is
        // an ordinary commit — `Kernel::accept` publishes an all-retain re-projection
        // over an emptied accounting since `59b78bc`, so the kernel writes the rows
        // back and folding resumes without a reset.
        //
        // A rewrite that drops the block which consumed a survivor cannot reach the
        // re-projection with that survivor still in place: since `8c1187d` reconcile
        // closes invalidation over the consumption edge and drops the retired child
        // when the consumer goes, so what arrives here is a state every block of
        // which the kernel still holds.
        let gaps = Self::unaccounted_rows(host);
        let mut reprojection: Option<serde_json::Value> = None;
        if !invalidated.is_empty() || gaps > 0 {
            let messages = host.history.items().len();
            if fault_once(&FAULT_REPROJECT) {
                return Err(Failure::new(
                    "reproject",
                    "injected fault: the blocks are invalidated and the rows are unaccounted (FOLDER_OC2_FAULT=reproject)",
                ));
            }
            let retired = &mut self.retired_views;
            match Self::reproject(host, ProposalId(reproposal), self.floor.as_ref(), &mut floor_failure, retired)? {
                Some(rev) => {
                    self.next_proposal = reproposal + 1;
                    reprojection = Some(serde_json::json!({
                        "messages": messages,
                        "commit_rev": rev,
                        "mode": "committed",
                    }));
                }
                // Nothing was published, so the proposal token is still free.
                // The kernel commits every re-projection it can (since
                // `59b78bc` an all-retain re-projection over an emptied accounting
                // is a commit, not a `NoOp`), so a `None` answer here means it
                // accepted nothing while rows are still unaccounted. Serving a
                // projection the kernel never accepted would hide that; fail instead.
                None if Self::unaccounted(host) => {
                    return Err(Failure::new(
                        "reproject",
                        "the kernel accepted no re-projection and the rows are still unaccounted",
                    ));
                }
                // The kernel answered that the accounting already matched what
                // the re-projection would write, so nothing needed committing.
                None => {
                    reprojection = Some(serde_json::json!({
                        "messages": messages,
                        "commit_rev": serde_json::Value::Null,
                        "mode": "unchanged",
                    }));
                }
            }
        }
        // Any fold proposed against the old bytes is gone with them. The id map is
        // replaced only here, once the rewrite is recorded: an earlier failure leaves
        // it pointing at the history the daemon still holds, which is exactly what the
        // next sync compares the rows against.
        self.ids = rows.iter().map(|row| row.id.clone()).collect();
        self.pending = None;
        self.summary_gain = None;
        // Record the history the kernel now holds before reporting anything. The
        // rewrite is committed at this point, so the lineage is the file a reopen
        // will be checked against; a lagging floor does not change it. Clearing the
        // marker is the transition's end: until it is gone, a sync treats the same
        // rows as a rewrite again.
        self.write_lineage()?;
        self.clear_inflight()?;
        // The rewrite is recorded and the rows are re-accounted; a floor that could
        // not be written is reported now rather than in the middle of the repair,
        // where returning early would leave the kernel unaccounted and every later
        // sync unable to render. `persist_floor` derives its value from the journal,
        // so the next successful write catches the lagging file up.
        if let Some(failure) = floor_failure {
            return Err(failure);
        }
        let mut rewrite = serde_json::json!({
            "changed": changed,
            "dropped": dropped,
            "blocks_dropped": invalidated.len(),
            "blocks_kept": kept.len(),
            "epoch": to.0,
        });
        if let (Some(object), Some(reprojection)) = (rewrite.as_object_mut(), reprojection) {
            object.insert("reproject".into(), reprojection);
        }
        Ok(Some(rewrite))
    }

    /// Re-account the rows a rewrite orphaned, in one commit.
    ///
    /// `Kernel::reconcile` drops a block whose sources changed and clears the
    /// coverage of every row it held, leaving those rows with no accepted
    /// disposition — the kernel refuses to render that rather than present an
    /// incomplete view. Carrying every message in history is the smallest commit
    /// that restores a complete accounting: rows still covered keep their cover,
    /// the orphaned ones fall back to `retain`.
    fn reproject(
        host: &mut DurableHost,
        proposal: ProposalId,
        floor: Option<&FloorFile>,
        floor_failure: &mut Option<Failure>,
        retired: &mut Vec<ViewId>,
    ) -> Result<Option<u64>, Failure> {
        let base = host
            .kernel
            .issue_view(&host.history)
            .map_err(|e| Failure::new("view", &format!("{e:?}")))?;
        let dispositions = host
            .history
            .items()
            .iter()
            .map(|message| Disposition::carry(message.id))
            .collect();
        let def = ProposalDef { id: proposal, base_view: base, ops: Vec::new(), dispositions };
        let prepared = prepare(host, def)?;
        let (outcome, commit_rev) =
            host.accept(&prepared).map_err(|e| Failure::new("accept", &format!("{e:?}")))?;
        // `D15`: the view was issued for this one commit and nothing else reads it.
        // A retained view is serialised in full on every later commit, so leaving it
        // behind makes each durable move carry another copy of the whole history.
        // Released at the start of the next sync rather than here: dropping it now
        // would leave the in-memory state encoding differently from the payload the
        // commit just wrote, and the next checkpoint compares the two byte for byte.
        retired.push(base);
        let committed = match outcome {
            AcceptOutcome::Committed { .. } => commit_rev.map(|rev| rev.0),
            AcceptOutcome::Duplicate { .. } | AcceptOutcome::NoOp => None,
        };
        if let (Some(rev), Some(floor)) = (commit_rev, floor) {
            if let Err(error) = host.persist_floor(floor) {
                // The re-projection is published; only the floor lagged. Report it
                // through the caller so the reconcile that invoked us can finish its
                // repair before returning the failure.
                if floor_failure.is_none() {
                    *floor_failure = Some(Failure::new(
                        "floor",
                        &format!("floor not advanced after {rev:?}: {error}; the re-projection is applied and the floor lags it"),
                    ));
                }
            }
        }
        Ok(committed)
    }

    /// True when the kernel holds no accepted disposition for a history it has
    /// already committed.
    ///
    /// `Kernel::accept` publishes an all-retain re-projection over an emptied
    /// accounting since the kernel fix at `59b78bc`, so a rewrite normally leaves
    /// `accounting` populated and `view` renders. If a re-projection is still
    /// answered `NoOp` or `Duplicate`, the rows would be retained in fact but
    /// unaccounted in the kernel and `view` would refuse to render; `sync` reports
    /// that as a failure rather than present a projection the kernel never accepted.
    fn unaccounted(host: &DurableHost) -> bool {
        let state = host.kernel.state();
        state.accounting.is_empty() && state.commit_rev.0 > 0 && !host.history.items().is_empty()
    }

    /// How many messages the committed binding holds without an accepted
    /// disposition. `Kernel::reconcile` binds the whole rewritten history but only
    /// keeps the accounting it had, so a rewrite that adds rows (or that runs after
    /// every block was already dropped) leaves the tail unaccounted and `render`
    /// then refuses with `Unaccounted`. A pristine history needs no accounting.
    fn unaccounted_rows(host: &DurableHost) -> usize {
        let state = host.kernel.state();
        if state.commit_rev.0 == 0 {
            return 0;
        }
        host.history
            .items()
            .iter()
            .filter(|message| !state.accounting.contains_key(&message.id))
            .count()
    }

    /// Each rendered row as the request will carry it: a section where a read's
    /// lines are already in front of the model, the row itself everywhere else.
    ///
    /// The coverage question is asked here rather than in `report` because the
    /// fit question (`rendered_sent`) is about the same request: a turn priced on
    /// whole rows would think it is over its window when the sections it would
    /// send fit, and would then ask the kernel for a fold it does not need.
    ///
    /// A row is covered only by a row that is visible, is in this very rendering,
    /// and shows the same text at the same line of the same path. Anything else —
    /// a fold, a withheld row, a row the host never named — is unknown coverage,
    /// and unknown coverage confirms nothing.
    fn shown(
        &self,
        host: &DurableHost,
        rendered: &[Rendered],
        withheld: &BTreeSet<MsgId>,
    ) -> Result<Vec<Option<section::Section>>, Failure> {
        let mut visible: HashSet<MsgId> = HashSet::with_capacity(rendered.len());
        for item in rendered.iter() {
            let Rendered::Message { msg, .. } = item else { continue };
            if withheld.contains(msg) || self.oc2_id(host, *msg)?.is_empty() {
                continue;
            }
            visible.insert(*msg);
        }
        // Decided in rendering order, so a row is only ever covered by a row that
        // is already in front of the model when it arrives. A row that was
        // delivered as a section keeps it while its pointers still name presented
        // rows; everything else is decided afresh from what is visible now.
        let mut sectioner = section::Sectioner::new();
        let mut shown: Vec<Option<section::Section>> = Vec::with_capacity(rendered.len());
        for item in rendered.iter() {
            let Rendered::Message { msg, seq, content } = item else {
                shown.push(None);
                continue;
            };
            shown.push(sectioner.present(*msg, seq.0, stored_text(content), &visible, self.sections.get(msg)));
        }
        Ok(shown)
    }

    /// The committed projection.
    ///
    /// The kernel renders only a history whose every row has an accepted
    /// disposition, and `sync` re-accounts in the same pass that a rewrite invalidates
    /// blocks, so an incomplete accounting cannot outlive a sync. If it ever does,
    /// the kernel's own refusal is the honest answer: the rows are there, but nothing
    /// was accepted for them and inventing a fallback view would hide that.
    fn view(&mut self) -> Result<RenderView, Failure> {
        let host = self.host.as_mut().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let view = host
            .kernel
            .issue_render_view(&host.history)
            .map_err(|e| Failure::new("projection", &format!("{e:?}")))?;
        // Counted only once the kernel has issued it. `PROTOCOL-V2.md:57` counts the
        // render views "this session has asked the kernel for, ever", and a session
        // that is not open, or a render the kernel refused, asked for nothing —
        // counting it made the number report work the daemon never did.
        self.views_issued = self.views_issued.saturating_add(1);
        Ok(view)
    }

    /// The ordered projection the model should see, derived from the committed
    /// kernel rendering rather than from any local guess about what was folded.
    ///
    /// A projection is a sequence, not a prefix plus one blob. The kernel renders
    /// each block at the position of the earliest row it covers and leaves the
    /// rest verbatim, so the reply carries that sequence as it came: `message`
    /// entries naming a host id, `summary` entries carrying a block's text and the
    /// ids it stands in for. The shim splices them back together in order.
    ///
    /// An earlier version refused a rendering with more than one summary. That
    /// threw away exactly the ordering the kernel had computed, and it made a
    /// projection that had blocks on both sides of a live run unrepresentable, so
    /// the policy could only ever extend the head block.
    ///
    /// The reply also states `projection_digest`, a canonical digest over that
    /// whole sequence (see `projection_digest.rs`). It is computed from the very
    /// list this function sends and from nothing else, so it covers every entry
    /// kind the projection happens to carry — a projection with no augmentation
    /// entry, one augmentation, or several all digest the same way. It is not the
    /// `held` digest: that one names the stored rows the session already holds,
    /// this one names what the model is shown.
    fn report(&mut self) -> Result<serde_json::Value, Failure> {
        let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        // One name per row, in the same order: the map is only rebuilt when a
        // rewrite is recorded, and a projection is only meaningful while the two
        // agree. A length mismatch means one of the two moved without the other,
        // and every id after the gap would name the wrong row — refuse before any
        // of them is sent.
        if self.ids.len() != host.history.items().len() {
            return Err(Failure::new(
                "id_gap",
                &format!(
                    "the id map holds {} names for {} rows; the projection cannot be named across a drift",
                    self.ids.len(),
                    host.history.items().len()
                ),
            ));
        }
        // A name that two rows answer to is not a name, it is a position the
        // projection never gave. The shim would have to guess which copy the
        // entry meant, and guessing on the request is the one thing this wire
        // exists to prevent, so the projection is refused here instead.
        let mut seen: HashSet<&str> = HashSet::with_capacity(self.ids.len());
        for name in self.ids.iter().map(String::as_str) {
            if !name.is_empty() && !seen.insert(name) {
                return Err(Failure::new(
                    "id_gap",
                    &format!("two rows answer to the host id {name}; the projection would be ambiguous"),
                ));
            }
        }
        // A report is a report: it is priced and described from a pure rendering,
        // so nothing about the sequence is retained for having been looked at.
        let rendered = host
            .kernel
            .render(&host.history)
            .map_err(|e| Failure::new("projection", &format!("{e:?}")))?;
        // The payload rows this history has promised to leave out. They are still
        // rendered — the kernel was never told to forget them — so the promise is
        // kept here, by not naming them, and the projection the shim builds simply
        // does not carry them. Nothing is committed, which is why an obligation can
        // be dropped the moment the host's rows change and why the kernel keeps no
        // state that would have to be unwound.
        let withheld = self.obligations.rows(&host.history);
        let sections = self.shown(host, &rendered, &withheld)?;
        let presented = presented_from(&rendered, &sections);
        let (projection, kept) = self.projection_entries(host, &presented, &withheld)?;
        let (keep, drop) = self.keep_drop(host, &kept)?;
        // Only once the rendering is past is the session's record of what it
        // delivered replaced: a section nothing revisits any more is not reused.
        self.sections = rendered
            .iter()
            .zip(sections.iter())
            .filter_map(|(item, shown)| match (item, shown) {
                (Rendered::Message { msg, .. }, Some(section)) => Some((*msg, section.clone())),
                _ => None,
            })
            .collect();
        // Withheld rows are not sent, so they are not part of what this turn costs.
        // The number stays: the shim acts on "how much of the request is
        // withheld", but v2 does not publish the names (PROTOCOL-V2.md:89-92 removed
        // the v1 `withheld` object); a check reads the absence from the projection.
        let tokens = turn_tokens(
            &presented,
            &withheld,
            self.settings.limits.shared_guidance,
            &self.augmentation,
        );
        // The digest names the entries this reply sends, computed before the list
        // is moved into the reply, so the two can never describe different lists.
        // It reads the projection itself, so an augmentation entry is inside the
        // frame: the digest moves when that text moves, and a cleared set returns
        // it to the value the same history had without one.
        let projection_name = projection_digest::of(&projection);
        let mut out = serde_json::json!({
            "projection": projection,
            "projection_digest": projection_name,
            "keep": keep,
            "drop": drop,
            "tokens": tokens,
            // How many render views this session has asked the kernel for, ever.
            // A view is a reference a decision holds, and the report itself holds
            // none, so a turn that only asks "does this fit?" leaves this number
            // where it was. It is here so a check can see that.
            "views": self.views_issued,
        });
        if let Some(object) = out.as_object_mut() {
            object.insert("fold".into(), serde_json::Value::Null);
        }
        Ok(out)
    }

    /// The projection entries for one rendering: withheld markers, `message`
    /// entries naming a host id, `section` entries standing where a read's lines
    /// are already in front of the model, and `summary` entries carrying a
    /// block's text and the ids it stands in for — in the kernel's order, and
    /// with each group's markers standing in front of the row they were anchored
    /// on.
    ///
    /// Returns the entries and the rows they kept, so `report` can split the
    /// history without walking the rendering a second time.
    fn projection_entries(
        &self,
        host: &DurableHost,
        presented: &[Presented],
        withheld: &BTreeSet<MsgId>,
    ) -> Result<(Vec<serde_json::Value>, HashSet<MsgId>), Failure> {
        let mut kept: HashSet<MsgId> = HashSet::new();
        // N8: a withheld row still owns the tool call whose result the host
        // lowered into a row of its own, and the shim carries every id-less row
        // verbatim — so a projection that simply omits the owner leaves that
        // result stranded and the shim refuses the whole arrangement instead of
        // shipping a request with a tool result nobody asked for. Each withheld
        // set therefore gets one marker entry: it names the rows it stands for in
        // `covers` (they are absent from the projection by design) and carries a
        // handle that reads them back.
        //
        // The marker is anchored on a row that is still in the projection — the
        // first retained row after the group, or the last retained row before it
        // when the group runs to the end of the history — because a marker with
        // no surviving neighbour has no place to stand that the shim could name.
        // A covered row is not a candidate: its id arrives, but the projection
        // places the summary there rather than the row itself.
        let covered: HashSet<MsgId> = presented
            .iter()
            .flat_map(|item| match item {
                Presented::Summary { covers, .. } => *covers,
                Presented::Message { .. } | Presented::Section { .. } => &[],
            })
            .copied()
            .collect();
        let mut markers: HashMap<MsgId, Vec<serde_json::Value>> = HashMap::new();
        if self.obligations.same_history(&host.history) {
            for (rows, _) in self.obligations.sets.iter() {
                let Some(first) = rows.iter().next().copied() else { continue };
                let last = rows.iter().next_back().copied().unwrap_or(first);
                let standing = |index: usize| {
                    let row = &host.history.items()[index];
                    !withheld.contains(&row.id)
                        && !covered.contains(&row.id)
                        && self.ids.get(index).map(|name| !name.is_empty()).unwrap_or(false)
                };
                let after = host.history.position(last).map(|at| at + 1).unwrap_or(0);
                let mut anchor = (after..host.history.items().len()).find(|index| standing(*index));
                if anchor.is_none() {
                    let before = host.history.position(first).unwrap_or(0).min(host.history.items().len());
                    anchor = (0..before).rev().find(|index| standing(*index));
                }
                let Some(anchor) = anchor else { continue };
                let at = host.history.items()[anchor].id;
                let seq = host
                    .history
                    .position(first)
                    .map(|index| host.history.items()[index].seq.0)
                    .unwrap_or(0);
                let label = self.oc2_id(host, first)?;
                let label = if label.is_empty() {
                    format!("the exchange at order {seq}")
                } else {
                    label
                };
                let mut covers = Vec::with_capacity(rows.len());
                for row in rows.iter() {
                    covers.push(self.oc2_id(host, *row)?);
                }
                markers.entry(at).or_default().push(serde_json::json!({
                    "kind": "marker",
                    "at": self.oc2_id(host, at)?,
                    "covers": covers,
                    "text": format!(
                        "the daemon withheld this exchange ({label}) from the projection here: {} row{} kept, not discarded. This marker carries none of its text; expand(row:{seq}) reads the stored rows back verbatim.",
                        rows.len(),
                        if rows.len() == 1 { "" } else { "s" },
                    ),
                }));
            }
        }
        let mut projection: Vec<serde_json::Value> = Vec::with_capacity(presented.len() + self.augmentation.len());
        // The caller's augmentation stands at the head of the request, in slot
        // order, before any row the transcript names. It is placed here rather
        // than inside the loop because it is not a row and has no position in the
        // history: `kept` below is the only channel to `keep_drop`, so nothing
        // here can move a row between the two lists.
        for entry in &self.augmentation {
            projection.push(serde_json::json!({
                "kind": "augmentation",
                "slot": entry.slot,
                "text": entry.text,
            }));
        }
        for item in presented {
            match item {
                Presented::Message { msg, .. } => {
                    if withheld.contains(msg) {
                        // Withheld, so it is named in `drop` below and in no entry:
                        // the shim sends what the projection lists and nothing else.
                        continue;
                    }
                    kept.insert(*msg);
                    let name = self.oc2_id(host, *msg)?;
                    // A row the host never named cannot be addressed by the
                    // shim, so it is not an entry: the shim carries it where it
                    // stood. Naming it empty would be worse than saying nothing —
                    // an empty name is the one thing the shim must refuse.
                    if name.is_empty() {
                        continue;
                    }
                    // The markers that stand in front of this row, in the order
                    // their groups were recorded.
                    if let Some(list) = markers.remove(msg) {
                        projection.extend(list);
                    }
                    projection.push(serde_json::json!({
                        "kind": "message",
                        "id": name,
                    }));
                }
                Presented::Section { msg, section } => {
                    // A section stands exactly where the row stood: it names the
                    // row it replaces as its anchor and as its only cover, so the
                    // shim places it there and carries no `message` entry for the
                    // row itself. The pointers it states are handles into rows
                    // that are still in the projection, so `fold_expand` reads the
                    // covered text back verbatim.
                    if withheld.contains(msg) {
                        continue;
                    }
                    kept.insert(*msg);
                    let name = self.oc2_id(host, *msg)?;
                    if name.is_empty() {
                        continue;
                    }
                    if let Some(list) = markers.remove(msg) {
                        projection.extend(list);
                    }
                    let pointers: Vec<serde_json::Value> = section
                        .pointers
                        .iter()
                        .map(|pointer| {
                            serde_json::json!({
                                "handle": format!("row:{}", pointer.seq),
                                "from": pointer.from,
                                "to": pointer.to,
                            })
                        })
                        .collect();
                    projection.push(serde_json::json!({
                        "kind": "section",
                        "at": name.clone(),
                        "covers": [name],
                        "text": section.text,
                        "pointers": pointers,
                    }));
                }
                Presented::Summary { block, summary, covers, at } => {
                    // A summary may not stand for a row this history promised to
                    // leave out: its text would carry what the obligation says was
                    // not sent. Spans never cover a withheld row, so this is a
                    // guard against a state that should not exist, not a case the
                    // policy produces.
                    if covers.iter().any(|msg| withheld.contains(msg)) {
                        return Err(Failure::new(
                            "obligation",
                            "a summary covers a row this history is withholding; the projection would carry text it promised to leave out",
                        ));
                    }
                    let mut ids: Vec<String> = Vec::with_capacity(covers.len());
                    for msg in covers.iter() {
                        // A row with no host id — a lowered tool result standing
                        // inside the span — cannot be a projection entry name. The
                        // block still covers it, so it is left out of `covers`
                        // rather than named by an empty string the shim would
                        // reject as a foreign id.
                        let name = self.oc2_id(host, *msg)?;
                        if !name.is_empty() {
                            ids.push(name);
                        }
                    }
                    // The kernel names the slot it renders the summary at: the order
                    // token of the earliest row the block covers. That token becomes
                    // a row name here rather than a positional convention the shim
                    // has to infer from `covers` order, and the two are checked
                    // against each other — a summary whose stated position is not
                    // the first row it covers would place id-less material on the
                    // wrong side of it, so it is refused rather than reconciled.
                    let slot = host.history.items().iter().find(|row| row.seq == *at).map(|row| row.id);
                    let Some(slot) = slot else {
                        return Err(Failure::new(
                            "projection",
                            "the summary renders at an order token no row carries",
                        ));
                    };
                    let place = self.oc2_id(host, slot)?;
                    // The kernel states the earliest row the block covers, and that
                    // row may be one with no host id (the lowered half of an
                    // exchange). Such a row is carried by every projection anyway,
                    // so the summary is placed at the first row it covers that does
                    // have a name — and that row must be the first of `covers`.
                    let place = if place.is_empty() { ids.first().cloned().unwrap_or_default() } else { place };
                    if ids.first() != Some(&place) {
                        return Err(Failure::new(
                            "projection",
                            "the summary's render position is not the first row it covers",
                        ));
                    }
                    projection.push(serde_json::json!({
                        "kind": "summary",
                        "block": block.0,
                        "at": place,
                        "text": summary,
                        "covers": ids,
                    }));
                }
            }
        }
        Ok((projection, kept))
    }

    /// The history split into the rows the projection kept and the rows it left
    /// out, in host order. Both lists are over `folder` history rows only: a
    /// row the host never named is carried verbatim by the shim and is neither,
    /// so it appears in no list.
    fn keep_drop(
        &self,
        host: &DurableHost,
        kept: &HashSet<MsgId>,
    ) -> Result<(Vec<String>, Vec<String>), Failure> {
        let mut keep = Vec::new();
        let mut drop = Vec::new();
        for (index, message) in host.history.items().iter().enumerate() {
            // `self.ids` was checked against the history above, so every row has
            // one; the empty string is never a name this daemon hands out.
            let Some(oc2) = self.ids.get(index).cloned() else {
                return Err(Failure::new(
                    "id_gap",
                    &format!("history row {index} has no host id; the projection cannot name it"),
                ));
            };
            // Neither list can name an unnamed row: it is carried verbatim by
            // the shim and is not something the projection decided about.
            if oc2.is_empty() {
                continue;
            }
            if kept.contains(&message.id) {
                keep.push(oc2);
            } else {
                drop.push(oc2);
            }
        }
        Ok((keep, drop))
    }



    /// Read-only retrieval: what a handle stands for.
    ///
    /// `depth: "full"` returns the rows a block covers, rendered from the stored
    /// bytes by the same function the projection uses, so a caller can compare it
    /// with the original row rendering byte for byte. Anything else returns the
    /// block's own text one rung down (its children when it has them, its summary
    /// when it does not). Nothing here writes: no proposal, no commit, no view
    /// that outlives the call.
    fn expand(&self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let handle = req
            .get("handle")
            .and_then(|value| value.as_str())
            .ok_or_else(|| Failure::new("bad_request", "expand needs a handle"))?;
        let full = req.get("depth").map(|d| d.as_str() == Some("full")).unwrap_or(false);
        let page = req.get("page").and_then(|v| v.as_u64()).unwrap_or(1).max(1) as usize;
        let max_tokens = req.get("max_tokens").and_then(|v| v.as_u64()).unwrap_or(8_000).max(1) as usize;
        // The host row ids a block is cut to. Absent on both sides is the whole block.
        let start_id = optional_row_id(req, "start_id")?;
        let end_id = optional_row_id(req, "end_id")?;
        let ranged = start_id.is_some() || end_id.is_some();
        let Some(host) = self.host.as_ref() else {
            return Ok(serde_json::json!({
                "items": [],
                "reason": "no longer available: this session holds no history yet",
            }));
        };
        let state = host.kernel.state();
        let mut entries: Vec<serde_json::Value> = Vec::new();
        let mut why: Option<String> = None;
        // The block whose rows this answer actually reads, when the handle named a
        // block that a rollup has since absorbed. Named in the reply so a growing
        // page count is a stated fact rather than a silent widening.
        let mut served: Option<String> = None;

        // Every handle the system renders or documents is accepted (R9): `blk:<n>`
        // and `b<n>` name a block; `row:<n>`, `m<n>` (the projection's slot label)
        // and a bare decimal name a row sequence number — the digest leaf's
        // `retrieve:` line puts a bare seq in front of the model. A form that names
        // neither is answered with the empty page and a reason, never an error.
        // Precedence: the block prefixes own their namespace outright, `row:<n>` is
        // always the sequence, and `m<n>`/bare decimals are readings that yield to an
        // exact host-id match (register L1).
        let block_number = handle
            .strip_prefix("blk:")
            .or_else(|| handle.strip_prefix('b'))
            .and_then(|rest| rest.parse::<u64>().ok());
        // A range selects rows of a block. On a row handle it has no meaning, so it is
        // refused rather than ignored: the model would otherwise read the whole row as
        // if the bounds had been applied.
        if ranged && block_number.is_none() {
            return Err(Failure::new(
                "bad_request",
                "start_id and end_id select rows of a block: give the block's handle (b<n>) with them, not a row handle",
            ));
        }
        if let Some(mut number) = block_number {
            // A retirement is not a disappearance. When a rollup takes two blocks
            // into one, the leaves stop being active, and every handle the model
            // was shown for them — the checkpoint envelopes in its own history —
            // would answer "retired" from then on. The rows are still here, held
            // by the block that replaced them, so the handle is followed up the
            // provenance chain to the nearest active block that still covers it.
            // Bounded: each hop moves to a strictly later block, and the loop
            // stops at the first active one.
            //
            // The chain is longer than one hop as soon as a rollup is itself rolled
            // up: b1 under a retired b3 under the standing b7. Looking only for an
            // *active* parent stopped at the first retired link and called the rows
            // retired while b7 was still holding them, so each hop takes the nearest
            // parent whether or not it is active — preferring an active one when a
            // block has both, and always a later block, which is what makes the
            // bound a bound and not a guess.
            let addressed = number;
            for _ in 0..32 {
                let active = state
                    .blocks
                    .get(&BlockId(number))
                    .is_some_and(|block| block.is_active());
                if active {
                    break;
                }
                let parent = state
                    .blocks
                    .values()
                    .filter(|candidate| {
                        candidate.id.0 > number
                            && candidate.children.iter().any(|child| child.0 == number)
                    })
                    .min_by_key(|candidate| (!candidate.is_active(), candidate.id.0))
                    .map(|candidate| candidate.id.0);
                match parent {
                    Some(next) => number = next,
                    None => break,
                }
            }
            if number != addressed
                && state
                    .blocks
                    .get(&BlockId(number))
                    .is_some_and(|block| block.is_active())
            {
                served = Some(format!("b{number}"));
            }
            match state.blocks.get(&BlockId(number)) {
                None => {
                    why = Some(format!(
                        "block {number} is not in this projection; {}",
                        active_blocks_for(host)
                    ))
                }
                Some(block) if !block.is_active() => {
                    why = Some(format!(
                        "block {number} has been retired; {}",
                        active_blocks_for(host)
                    ))
                }
                Some(block) if ranged => {
                    // The covered rows, cut to the range. Each bound is a host row id that
                    // must be one of the rows this block covers; a range that starts after
                    // it ends is refused by `select` with the block's own sequence span.
                    let rows: Vec<(u64, (String, String))> = covered_rows(host, block.id)
                        .into_iter()
                        .map(|(seq, id, text)| (seq, (id, text)))
                        .collect();
                    let seq_of = |id: &str| {
                        if let Some((seq, _)) = rows.iter().find(|(_, (row_id, _))| row_id == id) {
                            return Ok(*seq);
                        }
                        let message = if live_rows(host).iter().any(|item| id_of(&item.content) == id) {
                            format!("`{id}` is a row, but not one block b{} covers", block.id.0)
                        } else {
                            format!("`{id}` names no row in this history")
                        };
                        Err(Failure::new("bad_request", &message))
                    };
                    let span = expand_range::RowSpan {
                        start: start_id.as_deref().map(|id| seq_of(id)).transpose()?,
                        end: end_id.as_deref().map(|id| seq_of(id)).transpose()?,
                    };
                    let picked = expand_range::select(&rows, &span)
                        .map_err(|message| Failure::new("bad_request", &message))?;
                    for (seq, (_, text)) in picked {
                        entries.push(serde_json::json!({
                            "handle": format!("row:{seq}"),
                            "kind": "row",
                            "tier": serde_json::Value::Null,
                            "text": text,
                        }));
                    }
                }
                Some(block) if full => {
                    // The rows a block stands for are the ones the projection says
                    // it covers, not the rows named in its `sources`: a part of a
                    // decomposed block is built with no sources at all (the kernel's
                    // `Decompose` states coverage through dispositions, so its blocks
                    // carry `sources: Vec::new()`), and a host told to split a block
                    // must be able to read the halves back. Accounting is the same
                    // record the projection is built from, so this is the covered set
                    // for a fold block and for a part alike.
                    for item in host.history.items() {
                        let covered = state
                            .accounting
                            .get(&item.id)
                            .is_some_and(|seen| seen.cover == Some(block.id));
                        if !covered {
                            continue;
                        }
                        entries.push(serde_json::json!({
                            "handle": format!("row:{}", item.seq.0),
                            "kind": "row",
                            "tier": serde_json::Value::Null,
                            "text": render_content(&item.content),
                        }));
                    }
                }
                Some(block) if !block.children.is_empty() => {
                    // A block's children are one rung down in the same
                    // projection. Which of them may be named is `child_entry`'s
                    // rule; here they are offered in the order the block holds
                    // them, and one child that may not be named refuses the page.
                    for child in &block.children {
                        match child_entry(&state.blocks, *child, number) {
                            Ok(entry) => entries.push(entry),
                            Err(reason) => why = Some(reason),
                        }
                    }
                }
                Some(block) => {
                    let mut entry = serde_json::json!({
                        "handle": format!("b{}", block.id.0),
                        "kind": "block",
                        "tier": block.tier,
                        "text": block.summary,
                    });
                    if let Some(stamp) = self.stamp_of(block.id) {
                        entry["stamp"] = stamp;
                    }
                    entries.push(entry);
                }
            }
        } else {
            // A row handle is `row:<seq>`, `m<seq>`, a bare seq (the digest leaf's
            // `retrieve: expand(<seq>)`) or the caller's own id for the row. The
            // prefix decides the namespace; a form that names neither is answered
            // with the empty page and a reason, never an error.
            //
            // `m<seq>` and a bare decimal are *readings*, not namespaces: a host
            // may mint a row id that is the literal string `m3` or `7`, so an exact
            // id match is tried first and only a handle no row is called by falls
            // back to the sequence reading (register L1). `row:<seq>` stays
            // explicit — it is the one form that always means the sequence.
            //
            // Handles are read against the live rows, the same rows the
            // projection lists: a row a sync appended is answerable here at
            // once, without waiting for a commit to move the binding.
            let rows = live_rows(host);
            let named = rows.iter().find(|item| id_of(&item.content) == handle);
            let by_seq = |seq: u64| {
                rows.iter()
                    .find(|item| item.seq.0 == seq)
                    .map(|item| (item.seq.0, item.content.clone()))
            };
            let found = match handle.strip_prefix("row:").and_then(|rest| rest.parse::<u64>().ok()) {
                Some(seq) => by_seq(seq),
                None => named.map(|item| (item.seq.0, item.content.clone())).or_else(|| {
                    handle
                        .strip_prefix('m')
                        .and_then(|rest| rest.parse::<u64>().ok())
                        .or_else(|| handle.parse::<u64>().ok())
                        .and_then(by_seq)
                }),
            };
            match found {
                Some((seq, content)) => entries.push(serde_json::json!({
                    "handle": format!("row:{seq}"),
                    "kind": "row",
                    "tier": serde_json::Value::Null,
                    "text": render_content(&content),
                })),
                None => {
                    why = Some(format!(
                        "`{handle}` names no row in this history; {}",
                        active_blocks_for(host)
                    ))
                }
            }
        }

        if let Some(why) = why {
            return Ok(serde_json::json!({
                "items": [],
                "reason": format!("no longer available: {why}"),
            }));
        }

        // Pages are cut by budget, not by item count: one expanded row can be the
        // whole page.
        let mut pages: Vec<Vec<serde_json::Value>> = vec![Vec::new()];
        let mut used = 0u64;
        for entry in entries {
            let cost = budget::estimate_tokens(entry["text"].as_str().unwrap_or(""));
            if used > 0 && used + cost > max_tokens as u64 {
                pages.push(Vec::new());
                used = 0;
            }
            used += cost;
            pages.last_mut().expect("a page exists").push(entry);
        }
        let total = pages.len();
        let selected = pages.swap_remove(page.min(total) - 1);
        let mut reply = serde_json::json!({
            "items": selected,
            "page": page.min(total),
            "pages": total,
        });
        // Only when the answer came from a block other than the one named: a handle
        // that still names its own block says nothing extra, and a reply that always
        // carried this field would make the field noise instead of news.
        if let Some(served) = served {
            reply["served"] = serde_json::Value::String(served);
        }
        Ok(reply)
    }

    /// Read-only retrieval: which rows and blocks mention a string.
    ///
    /// The excerpt is bounded and never the whole payload — a search that could
    /// return a 200,000-character row would be a second way to defeat the window.
    fn search(&self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let query = req
            .get("query")
            .and_then(|value| value.as_str())
            .ok_or_else(|| Failure::new("bad_request", "search needs a query"))?;
        if query.is_empty() {
            return Err(Failure::new("bad_request", "search needs a non-empty query"));
        }
        let limit = req.get("max_results").and_then(|v| v.as_u64()).unwrap_or(10).clamp(1, 50) as usize;
        // Absent `scope` is the live search below, unchanged. `behind_summary` searches the
        // rows that stand behind active summaries instead, and is labelled as such.
        let behind = match req.get("scope") {
            None => false,
            Some(serde_json::Value::String(scope)) if scope == "behind_summary" => true,
            Some(other) => {
                return Err(Failure::new(
                    "bad_request",
                    &format!(
                        "scope {other} is not known: use \"behind_summary\", or leave scope out for the live search"
                    ),
                ))
            }
        };
        if behind {
            let Some(host) = self.host.as_ref() else {
                return Ok(behind_search::BehindSearch { hits: Vec::new(), more: false }.to_json());
            };
            return behind_search::search(host.kernel.state(), live_rows(host), render_content, query, limit)
                .map(|found| found.to_json())
                .map_err(|error| match error {
                    behind_search::BehindError::EmptyQuery => {
                        Failure::new("bad_request", "search needs a non-empty query")
                    }
                });
        }
        let Some(host) = self.host.as_ref() else {
            return Ok(serde_json::json!({"matches": []}));
        };
        let needle = query.to_lowercase();
        let state = host.kernel.state();
        let mut matches: Vec<serde_json::Value> = Vec::new();
        for block in state.blocks.values().filter(|block| block.is_active()) {
            if matches.len() >= limit {
                break;
            }
            if block.summary.to_lowercase().contains(&needle) {
                matches.push(serde_json::json!({
                    "handle": format!("b{}", block.id.0),
                    "tier": block.tier,
                    "row": serde_json::Value::Null,
                    "excerpt": excerpt(&block.summary, &needle),
                }));
            }
        }
        let withheld = self.withheld_rows();
        for item in live_rows(host) {
            if matches.len() >= limit {
                break;
            }
            // The live search covers what the conversation shows now. A row that an active
            // summary covers is only reachable through `behind_summary`, which labels it.
            if !shown_now(state, item.id, &withheld) {
                continue;
            }
            let text = render_content(&item.content);
            if text.to_lowercase().contains(&needle) {
                matches.push(serde_json::json!({
                    "handle": format!("row:{}", item.seq.0),
                    "tier": serde_json::Value::Null,
                    "row": id_of(&item.content),
                    "excerpt": excerpt(&text, &needle),
                }));
            }
        }
        Ok(serde_json::json!({"matches": matches}))
    }

    /// The mass the economic trigger counts right now, decided by the same function
    /// the planner uses, so status and a sync cannot disagree about the gate.
    fn economic_mass(&self, view: &RenderView) -> Option<u64> {
        let host = self.host.as_ref()?;
        let withheld = self.obligations.rows(&host.history);
        let policy = self.policy();
        economic_eligible_mass(host, view, &self.economic_limits(), &self.suppressed, &self.leaf_refusals, &self.ids, &withheld, &policy, self.release_floor(&policy, false))
    }

    /// The facts `fold_gate::verdict` is decided by, read from this session at status time.
    ///
    /// Every gate's input is gathered here, so a new gate extends this one function. Status
    /// is a read and runs no pressure planner, so the plan facts are the last sync's own result:
    /// `fold_state`, the plan it chose (`plan_release`) and any standing proposal. A fact
    /// that no sync recorded stays `None`, and the verdict then says it is unknown.
    ///
    /// A standing proposal is re-offered before the economic gates run, so it is reported
    /// with the rollup skip (gates 5 to 7), which is how the sync treats it.
    fn gate_facts(&self, tokens: u64, view: &RenderView) -> fold_gate::GateFacts {
        let policy = self.policy();
        let range = self.settings.limits.fold_range_tokens;
        let stalled = self.summary_gain.is_some_and(|gain| gain <= 0)
            && self.stalled_at.is_some_and(|size| tokens <= size);
        let request = tokens.max(self.measured.unwrap_or(0)).saturating_add(self.overhead);
        let mut facts = fold_gate::GateFacts {
            projection_tokens: Some(tokens),
            ceiling_tokens: Some(policy.ceiling),
            fold_threshold: Some(self.fold_start()),
            caller_reports_over: self.caller_evidence_reached(),
            request_tokens: Some(request),
            // The next request is not known at status time, so no repeat is counted.
            repeated_sync: false,
            seam: self.seam_reached(),
            last_summary_stalled: stalled,
            economic_range_tokens: Some(range),
            economic_eligible_tokens: if range > 0 { self.economic_mass(view) } else { None },
            ..Default::default()
        };
        // A lapsed lease is not a standing proposal: the next sync releases it, so status
        // must not report it as waiting for an answer.
        if let Some(standing) = self.pending.as_ref().filter(|pending| lease_running(pending)) {
            facts.plan_found = Some(true);
            facts.plan_is_rollup = true;
            facts.standing_lease_secs =
                Some(FOLD_LEASE.saturating_sub(standing.issued.elapsed()).as_secs());
            return facts;
        }
        match self.fold_state {
            FoldState::NoSpan => facts.plan_found = Some(false),
            FoldState::Due | FoldState::Declined(_) => {
                facts.plan_found = Some(true);
                if let Some(release) = self.plan_release {
                    facts.eligible_tokens = Some(release.eligible);
                    facts.min_release = Some(release.min_release);
                    facts.release_floor = Some(release.floor);
                    facts.plan_is_rollup = release.rollup;
                }
            }
            FoldState::Idle => {}
        }
        facts
    }

    fn status(&mut self) -> Result<serde_json::Value, Failure> {
        let view = self.view()?;
        let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let state = host.kernel.state();
        let tokens = view_tokens(&view, self.settings.limits.shared_guidance);
        // The active blocks a handle can name now: what the model may ask `expand` for,
        // with the title a panel shows. Titles are display text; the summary is what the
        // projection sends, and nothing here changes it.
        let extents = covered_extents(host);
        let blocks: Vec<serde_json::Value> = state
            .blocks
            .values()
            .filter(|block| block.is_active())
            .map(|block| {
                let extent = extents.get(&block.id);
                serde_json::json!({
                    "handle": format!("b{}", block.id.0),
                    "tier": block.tier,
                    "title": block_title::block_title(&block.summary),
                    "first_id": extent.map(|e| e.1.clone()),
                    "last_id": extent.map(|e| e.3.clone()),
                })
            })
            .collect();
        // The same verdict the next `sync` acts on, from the facts this session holds.
        // A fact no sync recorded is left unknown, and the verdict says so.
        let gate = fold_gate::verdict(&self.gate_facts(tokens, &view)).to_json();
        Ok(serde_json::json!({
            "messages": host.history.len(),
            "blocks": state.blocks.len(),
            "active_blocks": state.blocks.values().filter(|block| block.is_active()).count(),
            // The stamps the commits of this session wrote, oldest first; empty for a
            // session with no stamps file.
            "stamps": self.stamps(),
            "epoch": state.epoch.0,
            "commit_rev": state.commit_rev.0,
            "history_rev": host.history.rev().0,
            "tokens": tokens,
            // The same advisory verdict `sync` reports, against the same number: the
            // target the caller stated. It refuses nothing; see `state_of`.
            "state": self.state_of(tokens),
            "pending_fold": self.pending.as_ref().filter(|p| lease_running(p)).map(|p| &p.token),
            // The last checkpoint, or the reason there was none: a checkpoint is an
            // optimisation of the file, so its failure is reported rather than
            // raised, and `status` is where a human can see which happened.
            "compaction": self.compaction.clone(),
            // Tier accounting for the checks: a block's generation is what decides
            // which pairs may merge, and the projection alone cannot show it. The
            // list carries retired blocks too, so a parent's children can be read
            // after the merge that retired them.
            // `blocks` is already the count of every block (checks read it as a number), so
            // the list of active blocks is `block_list`, and the count stays as it was.
            "block_list": blocks,
            "gate": gate,
            "tiers": state
                .blocks
                .values()
                .map(|block| serde_json::json!({
                    "id": block.id.0,
                    "tier": block.tier,
                    "active": block.is_active(),
                    "children": block.children.iter().map(|child| child.0).collect::<Vec<u64>>(),
                    "covers": block.sources.len(),
                }))
                .collect::<Vec<serde_json::Value>>(),
        }))
    }

    /// The host id for a kernel message. Rendering reads the history the id map
    /// was built for, so a miss means the map has drifted from the rows — that is
    /// a projection this daemon cannot describe, and it fails rather than handing
    /// out a name it does not have. A gap the caller is told about is
    /// recoverable; a gap that looks like a name is not.
    ///
    /// The one empty string this can return is a row the host itself never
    /// named — a notice, a checkpoint, a lowered payload. That is not a drift:
    /// [`Self::report`] omits such a row from the projection, so the shim carries
    /// it in place, and [`named`] keeps every fold and every exclusion off it,
    /// because neither could remove a row the shim cannot address.
    fn oc2_id(&self, host: &DurableHost, msg: MsgId) -> Result<String, Failure> {
        let position = host.history.position(msg).ok_or_else(|| {
            Failure::new("id_gap", "a projected message is not in the history; the projection cannot name it")
        })?;
        self.ids.get(position).cloned().ok_or_else(|| {
            Failure::new(
                "id_gap",
                &format!("the history row at {position} has no host id; the projection cannot name it"),
            )
        })
    }

    /// The gross release a proposal must promise before it is worth a model call.
    ///
    /// `pressured` is the band question the kernel owns (`settings.rs:294-300`).
    /// Inside the band the file's growth, tier and mass gates are bypassed — they
    /// answer "is it time?", and reaching the band has already answered that — so
    /// the floor is the smallest reduction that still pays for itself:
    /// `max(1024, round(0.002 × target))`, and never below `selection.min_release`
    /// when the caller stated one. The constant is the price of a model call and
    /// the cache turn its summary invalidates; the share keeps the rule relative
    /// to the window without narrowing any supported one (see
    /// [`PRESSURE_FLOOR_SHARE`] for the arithmetic).
    ///
    /// Outside the band this daemon proposes nothing at all (`maybe_propose`
    /// returns before the search), so the unpressured arm exists only so the two
    /// floors are stated in one place from the file's own numbers; a future caller
    /// that plans without pressure cannot silently inherit the band's floor.
    fn release_floor(&self, policy: &Policy, pressured: bool) -> u64 {
        let settings = &self.settings.settings;
        let floor = if pressured {
            PRESSURE_FLOOR_TOKENS.max(PRESSURE_FLOOR_SHARE.scale_round(self.limit))
        } else {
            settings
                .min_pressure_benefit(self.limit)
                .max(settings.tier_nudge_threshold(tiers::SUMMARY).unwrap_or(0))
        };
        // A floor the window cannot reach is not a floor but a wall: nothing left
        // to fold can release more than the projection still above the floor, so a
        // floor near the target declines every run in a small window and the daemon
        // can never mint a proposal at all (the 1000-token boundary checks: release
        // 834 against a 1024 floor; the crash-matrix C2 arm at a 1400-token target:
        // a 700-token run against a 700-token floor, `benefit_below_floor`).
        //
        // The cap is a quarter of the target, not a half: half was right while
        // `ceiling` was the band (three quarters of the target), and using it now
        // that `ceiling` *is* the target doubles the floor for every small window.
        // At 60k and above neither number binds — the floor there is the 1024
        // constant — so this only reopens windows too small to hold 1024 tokens of
        // foldable material.
        let reachable = (policy.ceiling / 4).max(1);
        policy.min_release.max(floor.min(reachable))
    }

    /// Why this plan should not be offered this turn, or `None` when it should.
    ///
    /// A merge and a leaf fold are asked different questions, and only the leaf
    /// fold is asked about size. A merge exists to bound the checkpoint frontier:
    /// two active blocks become one, and `bound` already promises a summary
    /// smaller than the two it replaces. Asking it to also release a kilobyte of
    /// history is asking it for something a merge cannot do — its `replaced` is
    /// the summaries' own size, not rows — and that is exactly how merges became
    /// unreachable (N4: zero across every arm with a settings file, because two
    /// leaf summaries never sum to 35 % of the target or to 8 000 tokens). The
    /// frontier cap in `plan_for` is the whole of a merge's eligibility.
    ///
    /// A leaf fold is asked the two floors: the caller's `selection.min_release`
    /// and the band's `release_floor`. The gates that used to stand here — growth
    /// (`nudge_due`), tier mass and the flat
    /// `min_pressure_benefit` — answered "is it time for *any* fold?", a question
    /// the pressure band has already answered for this daemon, and each
    /// independently blocked a bounded, structurally eligible leaf: at a 60 000
    /// token target the tier-1 threshold alone is 8 000, more than an ordinary turn
    /// adds. Inside the band they are bypassed by the kernel's own words
    /// (`settings.rs:294-300`). `release_floor` carries the one number that
    /// survives, and it is the same number the span search used, so a plan is never
    /// refused for a size the search was not asked to respect.
    fn plan_decline(
        &self,
        policy: &Policy,
        plan: &Plan,
        replaced: u64,
        floor: u64,
    ) -> Option<&'static str> {
        if matches!(plan, Plan::Rollup { .. }) {
            // Bounding the frontier is its own justification; see the doc above.
            return None;
        }
        if replaced < policy.min_release {
            // The caller's own statement, not the daemon's opinion: a fold below
            // `selection.min_release` is one the file said it does not want
            // recorded. Kept so a divergent file can still reach the wire's
            // `nudge_declined`, which the protocol keeps as a live kind even
            // though the shipped file sets it to zero.
            return Some(DECLINED_NUDGE);
        }
        if replaced < floor {
            // A plan existed and what it would release is too little to be worth a
            // model call. `benefit_below_floor` is named for exactly this and
            // nothing else (PROTOCOL-V2.md:56).
            return Some(DECLINED_BENEFIT);
        }
        None
    }

    /// Why this fold does not pay for itself over the lifetime the caller's own
    /// observations predict, or `None` when it does (or when the question cannot be
    /// asked).
    ///
    /// The spec's input-only break-even floor is
    ///
    /// ```text
    /// L* = ((S + T_tail) / (R − S)) · ((p_w − p_c) / p_c)
    /// ```
    ///
    /// for replacing `R` tokens with `S` ahead of an unchanged tail `T_tail`: a fold
    /// pays back over `L` calls when `ΔC_in = L(R − S)p_c − (S + T_tail)(p_w − p_c)`
    /// is non-negative. The three inputs are read, never estimated:
    ///
    /// - `R` is `tokens`, the projection size this turn measured before any fold
    ///   (the same number [`Session::over_capacity`] and the release cap use);
    /// - `S` is `bound`, the ceiling the candidate's own summary may occupy, already
    ///   computed by the planning loop and already promised to the caller;
    /// - `T_tail` is the protected tail the planner refuses to fold — the protected
    ///   recent rows plus the output floor of the smallest coverable span — the same
    ///   number that caps the release above.
    ///
    /// The comparison is made by cross-multiplication in `u128` and never by
    /// dividing, so `R <= S` — a fold that cannot shrink the projection at all — is a
    /// zero left side rather than a division by zero, and an unprofitable route
    /// (`p_w <= p_c`, where the ratio is zero or negative) is an all-zero right side
    /// rather than a sign error: such a route can only admit.
    ///
    /// The gate stands down entirely when the capacity rule fired
    /// ([`Session::capacity_reached`]). The spec keeps capacity "active at all times"
    /// and makes event-driven eligibility supplement it "rather than replacing it", so
    /// a fold the band demands is never withheld for its economics: the band's judge
    /// is the window, not the wallet. It also stands down when the caller stated no
    /// price, no lifetime history, or no seam — an unknown route is not a route with
    /// assumed prices.
    fn lifetime_decline(&self, tokens: u64, bound: u64, protected: u64) -> Option<Deferral> {
        if self.capacity_reached(tokens) {
            return None;
        }
        let prices = self.prices?;
        let survival = self.survival?;
        let tail = bound.saturating_add(protected);
        let released = tokens.saturating_sub(bound);
        let surcharge = prices.write.saturating_sub(prices.cached);
        if surcharge == 0 {
            // Nothing extra to pay for writing the projection fresh (`p_w == p_c`, every
            // two-price route): no finite lifetime makes this fold unaffordable, so it is
            // not this gate's to refuse.
            return None;
        }
        // A fold that releases nothing (`R <= S`) saves nothing and still pays the
        // surcharge, so its break-even lifetime is infinite. It is deferred with no
        // finite `needed_turns` rather than divided into: `L*` has no value here, and
        // the cross-multiplied test below never needs one — a zero left side loses to
        // any positive right side.
        //
        // `L*` in millionths of a turn, for the reply's `needed_turns`.
        let needed_micro = if released == 0 {
            None
        } else {
            u128::from(tail)
                .checked_mul(u128::from(surcharge))
                .and_then(|cost| cost.checked_mul(SURVIVAL_MICRO))
                .and_then(|cost| {
                    u128::from(released)
                        .checked_mul(u128::from(prices.cached))
                        .map(|paid| cost.div_ceil(paid.max(1)))
                })
        };
        // The admission test, cross-multiplied rather than divided:
        //   L̂·(R − S)·p_c  >=  (S + T_tail)·(p_w − p_c)
        // The left factor is `L̂`, the *expected* lifetime the caller's own
        // observations support (`survival.micro`), never `L*` the floor: the floor is
        // what this same inequality is equal to when solved for it, so putting `L*`
        // on the left would turn the test into an identity that admits anything.
        // Both sides stay in `u128` and neither is ever divided, so `R <= S` leaves a
        // zero left side (ineligible) instead of a division by zero, and `p_w <= p_c`
        // leaves a zero right side (always admissible) instead of a negative one.
        //
        // `survival.micro` counts millionths of a turn, so the right side is scaled by
        // the same constant. Without that the one-off surcharge would be compared
        // against a saving a million times too small and almost every fold would be
        // deferred; the two sides therefore carry the same unit, and `L̂ >= L*` is
        // exactly what this inequality says once `needed_micro` is divided back down.
        let paid = u128::from(survival.micro)
            .checked_mul(u128::from(released))
            .and_then(|saving| saving.checked_mul(u128::from(prices.cached)));
        let cost = u128::from(tail)
            .checked_mul(u128::from(surcharge))
            .and_then(|cost| cost.checked_mul(SURVIVAL_MICRO));
        let deferral = Deferral {
            expected: (survival.micro / SURVIVAL_MICRO).min(u128::from(u64::MAX)) as u64,
            // A product that leaves `u128` is a fold whose sum no turn count the wire
            // can carry pays back; reporting saturation is honest and deferring is the
            // only direction that cannot spend a model call on it. The estimate is
            // floored everywhere else precisely so that an error can only understate
            // the saving.
            needed: needed_micro
                .map(|needed| u64::try_from(needed.div_ceil(SURVIVAL_MICRO)).unwrap_or(u64::MAX)),
            censored: survival.censored,
            observed: survival.observed,
        };
        match (paid, cost) {
            (Some(paid), Some(cost)) if paid >= cost => None,
            _ => Some(deferral),
        }
    }

    /// How many tokens this proposal should ask its summariser to write.
    ///
    /// The bound is the acceptance limit; the ask is smaller (see
    /// [`summary_target`]), and a span whose summary was already refused is asked
    /// for less than the answer that was refused, because the refusal is the only
    /// measurement of that summariser's overshoot there is.
    fn summary_ask(&self, host: &DurableHost, plan: &Plan, bound: u64, policy: &Policy) -> u64 {
        let refused = plan
            .covered_set()
            .and_then(|covered| self.leaf_refusals.refused_size(history_marks(&host.history), &covered));
        summary_target(bound, refused, policy)
    }

    /// Plan the checkpoints one leaf fold leaves behind: the selected span cut at
    /// the cut points its own rows carry, each unit bounded as a fold of the rows it
    /// covers, and one ask shared across them.
    ///
    /// Two rules decide whether the span is cut at all. A `span_target_tokens` of
    /// zero is the unbatched policy and the span goes whole. A span that has already
    /// had an answer refused is also offered whole, at the smaller ask
    /// [`Session::summary_ask`] derives — so one refused batch falls back to exactly
    /// the single-summary fold the frozen daemon offers, and a second refusal stands
    /// the span down through the same memory, with no new state to keep.
    ///
    /// The ask is shared, not multiplied. `summary_max_tokens` is what one model
    /// call is asked to write, and a batch is one call, so the units divide that
    /// number in proportion to what they replace — three 8k units are asked for about
    /// 1 333 tokens each rather than 4 000 each. Acceptance stays per unit: a unit's
    /// bound is the bound a fold of its own rows would carry, so a batch can never
    /// commit text that a single fold of the same rows would have been refused for.
    fn batch(
        &self,
        host: &DurableHost,
        view: &RenderView,
        span: &Span,
        limit: u64,
        policy: &Policy,
    ) -> Vec<Unit> {
        let marks = history_marks(&host.history);
        let covered: BTreeSet<MsgId> = span.covered.iter().copied().collect();
        let refused = self.leaf_refusals.refused_size(marks, &covered);
        let spans = if policy.span_target == 0 || refused.is_some() {
            vec![span.clone()]
        } else {
            cut_span(host, view, span, policy.span_target, policy.shared)
        };
        // A one-unit span cuts to itself: `plan_for` already narrowed the plan to
        // the single unit the comparison arm spends, so this batch is one unit and
        // the commit's exact partition holds. See `one_unit_only`.
        let mut units = self.units_of(view, marks, &spans, limit, policy);
        if units.len() < 2 {
            return units;
        }
        // `target` still holds each unit's own ceiling here: the most that unit
        // could be asked for on its own. The shared ask is the smaller of the
        // configured maximum and what the units could take between them.
        let ceilings: Vec<u64> = units.iter().map(|unit| unit.target).collect();
        let total = ceilings.iter().copied().sum::<u64>().min(policy.summary_max.max(1));
        if total < units.len() as u64 {
            // Fewer tokens in the shared ask than there are units: a section
            // breakdown would give some unit no room to write in, so the span goes
            // whole and the answer is one summary, as before.
            return self.units_of(view, marks, &[span.clone()], limit, policy);
        }
        let replaced: Vec<u64> = units.iter().map(|unit| unit.replaced).collect();
        // Proportional shares leave a remainder and two floors can push the sum off
        // the total the prompt states; `share_asks` is where both are settled.
        let asks = share_asks(&replaced, &ceilings, total);
        for (unit, ask) in units.iter_mut().zip(asks) {
            unit.target = ask;
        }
        units
    }

    /// The units of these spans, each bounded and asked exactly as the frozen
    /// formula bounds and asks a fold of the rows it covers. `target` holds the
    /// unit's own ceiling; [`Session::batch`] is what shares one ask across them.
    fn units_of(
        &self,
        view: &RenderView,
        marks: (u64, usize),
        spans: &[Span],
        limit: u64,
        policy: &Policy,
    ) -> Vec<Unit> {
        spans
            .iter()
            .map(|unit| {
                let replaced = covered_replaces(view, &unit.covered, policy.shared);
                let bound = fold_bound(limit, replaced, policy);
                let covered: BTreeSet<MsgId> = unit.covered.iter().copied().collect();
                let ceiling =
                    summary_target(bound, self.leaf_refusals.refused_size(marks, &covered), policy);
                Unit { covered: unit.covered.clone(), replaced, bound, target: ceiling }
            })
            .collect()
    }

    /// Ask the policy whether anything is due and, if it is, hand the plugin a
    /// prompt to run. The plugin's model call is transport; the decision and the
    /// text are here.
    ///
    /// The ladder is: cover rows, then merge two blocks. Structural moves that
    /// carry no text — excluding a payload row, splitting an oversized rollup —
    /// run in [`Self::structure`] before the budget is reported, because charging
    /// the model for text those ops never carry would be a transaction the kernel
    /// cannot check.
    fn maybe_propose(&mut self) -> Result<Option<serde_json::Value>, Failure> {
        // `limits.ts`: what this turn answers is decided by this turn's projection.
        //
        // A planning rule read from the previous turn's `fold_state` made the
        // daemon alternate between `irreducible` and a proposal for byte-identical
        // requests: the refusal enabled a last-resort pass that only ran the turn
        // after, and offering from it left the state that skipped it again. Two
        // answers to one question is a contract break of its own, and the proposal
        // it produced contradicted the certificate that had just called those rows
        // the protected tail. Planning is therefore a pure function of the history
        // and the policy: every pass below runs or does not run for reasons this
        // turn can see.
        self.fold_state = FoldState::Idle;
        self.plan_release = None;
        // A standing proposal leaves only through its lease, a commit or refusal, an
        // abandon, or a rewrite or new epoch that clears it: a lease that ran out is
        // released here, before anything else is decided.
        self.expire_pending();
        let policy = self.policy();
        let limit = policy.ceiling;
        if limit == 0 {
            return Ok(None);
        }
        // The fit question is asked of a pure rendering. Whether the turn is over
        // its window is not a proposal: a view exists so a move can name what it
        // touches, and issuing one to answer "does this fit?" would keep a
        // reference for a turn that may make no move at all — every quiet sync
        // paid for it. The view below is only reached once there is something over
        // budget to act on.
        let (tokens, _) = self.rendered_sent()?;
        // The band question is asked once and reused: it decides whether this turn
        // proposes at all, and (as `pressured`) which release floor the plan is
        // held to. `settings::Settings::pressure_reached` is the file's own
        // predicate — `max_context_pressure` against the stated target — so the
        // band is the caller's number, not a second admission limit.
        let pressured = self.pressure_reached(tokens);
        // The economic trigger is asked under the band, and only when its range is
        // stated: at 0 the band alone decides, exactly as before.
        let economic = (!pressured && self.settings.limits.fold_range_tokens > 0).then(|| self.economic_limits());
        if !pressured {
            // A standing economic proposal is re-offered while the band is quiet. Its
            // answer may have been lost, and the range that minted it still holds.
            if let Some(standing) = self.pending.as_ref().filter(|p| p.trigger == FoldTrigger::Economic) {
                self.fold_state = FoldState::Due;
                return Ok(Some(standing.offered.clone()));
            }
            // Under the band nothing is offered, but a standing proposal is kept: the
            // summariser may still be answering it, and falling under the band is not a
            // reason to abandon a fold whose rows are still there.
            // A stall is about this episode, not forever: the size it recorded
            // described a projection that no longer exists, and keeping it would
            // refuse a fold the next time the window tightens, before any new
            // material had a chance to gain. The suppression record deliberately
            // is *not* cleared here — a block that was split must not be merged
            // back merely because the projection fits again, and a merge refused
            // over its bound must not be asked for again on the next quiet turn.
            // Only a change to the host's rows ends either.
            if economic.is_none() || self.pending.is_some() {
                self.stalled_at = None;
                return Ok(None);
            }
        }
        // A fold that released nothing is a loop, not a recovery: if the last
        // accepted summary was no smaller than the rows it swallowed and the
        // projection has not shrunk since, planning again asks the same question of
        // the same material. New rows clear the memory, because the next fold sees
        // material the failed one never saw.
        if self.summary_gain.map(|gain| gain <= 0).unwrap_or(false)
            && self.stalled_at.map(|size| tokens <= size).unwrap_or(false)
        {
            self.fold_state = FoldState::Declined(DECLINED_STALLED);
            return Ok(None);
        }
        // The growth gate does not run on top of the pressure band.
        //
        // The kernel states the rule this adapter used to invert
        // (`settings.rs:294-300`, `pressure_reached`): "Inside the band the
        // ordinary growth gates are bypassed; this answers only the band
        // question." A daemon that reaches this line has already answered the band
        // question — the return above is the deferral, so below the band nothing
        // is proposed at all — and the 8 000-token growth gate that used to run
        // here then refused every fold a small window could offer: at a 60 000
        // token target the whole projection grows by less than the gate between
        // turns, so the daemon declined every turn while its projection climbed
        // (O2). What is still asked of a plan is that it release something worth a
        // model call and that the structural safeguards hold; those are the gates
        // after the plan search, and they judge the plan rather than the clock.
        // A fold whose summary was exactly as large as the rows it swallowed
        // leaves the projection the same size. Folding more rows cannot help:
        // the next bound is that material's own share, so the next summary is
        // again allowed to be as large as what it replaces. Trying anyway would
        // spend a model call per turn and never move the request — a loop, not a
        // recovery. The daemon stops and says so, and the budget report carries
        // the request as it stands: an explicit `unsafe`, not a silent retry.
        // New material clears the memory, because the next fold has rows the
        // failed one never saw.
        // A standing proposal is offered again exactly as it was made: the same token,
        // the same prompt and bounds, and no new record. A different plan this turn
        // does not replace it; the standing one leaves only through the events the
        // lease and rewrite checks name.
        if let Some(standing) = self.pending.as_ref() {
            self.fold_state = FoldState::Due;
            return Ok(Some(standing.offered.clone()));
        }
        // Over budget and with no reason to stand down: this turn is going to make
        // a proposal, so it is the point where a view is worth issuing.
        let view = self.view()?;
        let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        // Keep the recent tail, but never so much of it that no fold is possible,
        // and never so much that the tail alone is over half the ceiling: with a
        // small window the tail is itself the reason the projection cannot come
        // back under budget.
        let keep = fit_keep(&view, limit, policy.keep_recent, policy.shared);
        let withheld = self.obligations.rows(&host.history);
        // One release floor, shared by the search and the gate.
        //
        // Keeping these two numbers together is the repair: the span search must
        // not hand back a run the gate will refuse (that is how the daemon reached
        // 85 consecutive declines — it planned the same too-small run every turn
        // and never looked past it), and the gate must not refuse a run the search
        // was told to accept. `release_floor` states the number once; the search
        // skips runs below it and remembers the first one anyway, so a turn with
        // nothing better says "too little" rather than "nothing".
        let floor = self.release_floor(&policy, pressured);
        // How much this turn's fold may release before the projection is under
        // what the policy protects: the recent tail the caller asked to keep plus
        // the smallest span the policy will cover. `G9` measured a dispatch of
        // 5 630 daemon tokens against a floor of 16 799 when the band was applied
        // twice; this is the guard that makes such a projection impossible rather
        // than merely unlikely.
        let protected = self
            .settings
            .limits
            .protected_recent_tokens
            .saturating_add(
                self.settings
                    .limits
                    .output_floor_tokens
                    .saturating_mul(policy.min_covered as u64),
            );
        // The floor only protects a projection that is above it: a history smaller
        // than the protected tail has nothing to leave standing, so a cap applied
        // there would only forbid the one span that could still be folded (the
        // 3 000-token boundary sessions hit exactly that).
        //
        // The cap is on what a span may *release*, not on what it may cover: the
        // summary the fold writes stands in for the rows it took, and `Plan::bound`
        // asks for at most `1 / leaf_divisor` of them, so a span of `r` rows leaves
        // at most `tokens - r + r / divisor` behind. Solving that for the floor
        // gives `r <= (tokens - protected) * divisor / (divisor - 1)` — a strictly
        // larger number than the shortfall, which is what let a single oversized
        // exchange (the 528 000-character read) be excluded even though folding it
        // was the one move that reached the target.
        let divisor = policy.leaf_divisor.max(2);
        let release_cap = if tokens > protected {
            tokens
                .saturating_sub(protected)
                .saturating_mul(divisor)
                .saturating_div(divisor - 1)
        } else {
            tokens
        };
        // The planner cuts the rows a span covers to `prompt_chars`, but the prompt
        // is the instruction header plus those rows, so a span that used the whole
        // budget was handed to the summariser over it: `PROTOCOL-V2.md:53` bounds the
        // rendered result, not the rows alone. Each pass measures the assembled
        // prompt and re-plans with only the room the header left; the header is a few
        // hundred characters, so the second pass fits, and a plan that still cannot
        // fit is not offered rather than sent oversized.
        // Two passes, because a merge and a leaf fold are asked different
        // questions. A merge exists to bound the checkpoint frontier; a leaf fold
        // exists to release rows. If the turn's answer to the merge is "not this
        // merge", the leaf fold that merge was standing in front of must still be
        // planned — otherwise one refused merge ends planning for the turn and
        // every later turn reaches the same pair again (F3: 27 consecutive
        // refusals while the projection doubled). The merge's own refusal is kept
        // and reported when the second pass finds nothing: the honest answer is
        // "that merge was too little", not "nothing could be folded".
        let mut chosen: Option<(Plan, u64, u64, Vec<String>, String, u64, Vec<Unit>)> = None;
        let mut deferred: Option<&'static str> = None;
        let mut declined: Option<&'static str> = None;
        // Two visits, because a merge and a leaf fold are asked different
        // questions — and no third one: `selection.min_covered` is the caller's
        // policy for what a fold may cover, so a pass that reduced it to one row
        // was the daemon substituting its own rule for the file's, and it took the
        // rows whose own certificate called them protected. A single row left
        // between blocks stays what it is: a history with no move left, reported as
        // `irreducible` with the counts that prove it.
        for merging in [true, false] {
            // With merging deferred the frontier cap cannot select a merge at all.
            // Raising it rather than threading a second flag keeps `plan_for`'s
            // rule single: a merge is offered exactly when the frontier stands at
            // its cap.
            let reach = Policy {
                frontier_cap: if merging { policy.frontier_cap } else { usize::MAX },
                release_cap,
                ..policy
            };
            let mut budget = policy.prompt_chars;
            let mut attempt: Option<(Plan, u64, u64, Vec<String>, String, u64, Vec<Unit>)> = None;
            for _ in 0..3 {
                let narrowed = Policy { prompt_chars: budget, ..reach };
                // The economic trigger plans its own span or merge; the pressure path
                // keeps `plan_for` unchanged.
                let candidate = match economic {
                    Some(econ) => economic_plan(
                        host, &view, &econ, &self.suppressed, &self.leaf_refusals, &self.ids, &withheld,
                        &narrowed, merging, floor,
                    ),
                    None => plan_for(
                        host, &view, limit, keep, &self.suppressed, &self.leaf_refusals, &self.ids, &withheld,
                        &narrowed, merging, floor,
                    ),
                };
                let Some(candidate) = candidate else {
                    break;
                };
                let replaced = candidate.replaces(&view, host, policy.shared);
                // A fold is planned as the units of the span it selected; a rollup
                // has no rows to cut and keeps the empty list. The units are what the
                // prompt sections, the per-unit bounds and the commit's ops all come
                // from, so they are decided once, here, before any text exists.
                let units = match (&candidate, economic) {
                    (Plan::Fold { span }, Some(econ)) => vec![economic_unit(&span.covered, replaced, econ.target)],
                    (Plan::Fold { span }, None) => self.batch(host, &view, span, limit, &policy),
                    (Plan::Rollup { .. }, _) => Vec::new(),
                };
                let (bound, target) = if units.is_empty() {
                    let bound = candidate.bound(limit, replaced, &policy);
                    (bound, self.summary_ask(host, &candidate, bound, &policy))
                } else {
                    (
                        units.iter().map(|unit| unit.bound).sum(),
                        units.iter().map(|unit| unit.target).sum(),
                    )
                };
                let (shown, body) = self.excerpt(host, &candidate, &units)?;
                let prompt = fold_prompt::render(candidate.kind(), target, bound, replaced, units.len(), &body);
                let length = prompt.chars().count() as u64;
                // The room the rows may use is the budget less this pass's header, so
                // the next pass cuts rows rather than hoping the overflow happens to
                // cross a boundary: rows are whole and a budget one character smaller
                // can still select the same ones.
                let header = fold_prompt::render(candidate.kind(), target, bound, replaced, units.len(), "")
                    .chars()
                    .count() as u64;
                let fits = length <= policy.prompt_chars;
                attempt = Some((candidate, replaced, bound, shown, prompt, length, units));
                if fits {
                    break;
                }
                budget = policy.prompt_chars.saturating_sub(header.saturating_add(1));
            }
            let Some(candidate) = attempt else {
                continue;
            };
            if candidate.5 > policy.prompt_chars {
                // No span the planner can cut fits beside the header, so this pass
                // has no fold it could hand over inside the budget: offering one
                // would send the summariser more than the budget says it may read.
                continue;
            }
            let (plan, replaced, ..) = &candidate;
            match self.plan_decline(&policy, plan, *replaced, floor) {
                None => {
                    chosen = Some(candidate);
                    break;
                }
                Some(why) => {
                    if merging && matches!(plan, Plan::Rollup { .. }) {
                        // A merge declined for its own reason is not the end of the
                        // turn: the second pass asks for a leaf fold instead.
                        deferred = Some(why);
                        continue;
                    }
                    declined = Some(why);
                    break;
                }
            }
        }
        let Some((plan, replaced, bound, shown, prompt, _length, units)) = chosen else {
            // No plan in either pass: nothing structurally foldable is left, and
            // the history is as compressible as it can be. A plan that existed and
            // was refused says which floor it missed instead, so a caller learns
            // "too little" rather than "nothing".
            // A quiet economic turn is not a history with nothing left to fold: the band
            // simply did not ask for a fold, so it reports no reason of its own.
            self.fold_state = match (declined.or(deferred), economic.is_some()) {
                (Some(reason), _) => FoldState::Declined(reason),
                (None, true) => FoldState::Idle,
                (None, false) => FoldState::NoSpan,
            };
            return Ok(None);
        };
        // The release numbers of the plan this pass chose, kept for `gate_facts`. Recorded
        // before the plan moves into `pending`, so a status read sees what the gates judged.
        self.plan_release = Some(PlanRelease {
            eligible: replaced,
            min_release: policy.min_release,
            floor,
            rollup: matches!(plan, Plan::Rollup { .. }),
        });
        // `bound`, `shown` and `prompt` were fixed by the pass that fitted the prompt
        // to the budget; the gates below judge the plan that pass chose, not the
        // wider one it started from.
        //
        // The ask the prompt carries is recomputed from the plan that was actually
        // chosen: a span refused earlier is asked for less than the answer that was
        // refused, so the retry after an `over_bound` is a smaller question rather
        // than the same one again. A batched fold's ask is the sum of the shares its
        // units were given, which is the number the prompt states.
        let target = if units.is_empty() {
            self.summary_ask(host, &plan, bound, &policy)
        } else {
            units.iter().map(|unit| unit.target).sum()
        };
        // The break-even lifetime gate.
        //
        // Everything above asked whether this fold is worth a model call in
        // *tokens*: does it release the nudge floor, does it release the pressure
        // floor. This asks the question those floors cannot — whether the fold
        // pays for itself in *money* before the session ends. Replacing `R` tokens
        // with `S` ahead of an unchanged tail `T_tail` costs `(S + T_tail)(p_w −
        // p_c)` once, the surcharge on writing the shorter projection fresh, and
        // saves `L(R − S)p_c` over the `L` further calls the session actually
        // holds. The break-even lifetime is
        //
        //   L* = ((S + T_tail) / (R − S)) · ((p_w − p_c) / p_c)
        //
        // and a caller whose turn counts say the session will not live that long
        // has told us the fold spends more than it saves. A small fold ahead of a
        // large protected tail is exactly that case: `T_tail` is most of the sum,
        // so `L*` is large while `R − S` is small.
        //
        // The three inputs are read, never estimated: `R = tokens`, the projection
        // this turn answered with; `S = bound`, the ceiling the planning pass
        // already fixed for the answer; `T_tail = protected`, the recent tail plus
        // the output floor the policy already computed above. A caller that states
        // no prices or no lifetime leaves the gate with nothing to decide on, and
        // it stands down — silence is not evidence of a short session.
        //
        // A rollup is exempt. Bounding the frontier is its own justification
        // (`plan_decline` says the same, and returns before any floor question),
        // and a cost gate that could suppress it would let a cheap route leave the
        // frontier unbounded forever.
        if matches!(plan, Plan::Fold { .. }) {
            if let Some(deferral) = self.lifetime_decline(tokens, bound, protected) {
                // Recorded, not returned: `sync_turn` publishes it as `deferred`
                // beside a `terminal` that names the same reason, so a caller sees
                // one story and not two. `capacity_reached` inside the gate means a
                // turn the fallback fires on never reaches this line.
                self.deferred = Some(deferral);
                self.fold_state = FoldState::Declined(DECLINED_LIFETIME);
                return Ok(None);
            }
        }
        // No proposal stands, so this plan is minted now. The token is random, so a late
        // answer cannot match a later proposal after an eviction or a restart.
        let mut nonce = [0u8; 16];
        fs::File::open("/dev/urandom")
            .and_then(|mut f| f.read_exact(&mut nonce))
            .map_err(|e| Failure::new("entropy", &format!("cannot mint fold token: {e}")))?;
        let token: String = nonce.iter().map(|b| format!("{b:02x}")).collect();
        // Recorded before the proposal leaves the daemon: a commit whose reply is
        // lost must be answerable from committed state alone, and the `.applied`
        // record is written only after the journal. The record carries the id the
        // commit will present, so the answer can name *this* proposal rather than
        // any fold covering the same rows. A rollup names blocks rather than rows,
        // so it has no span to record.
        let proposal = self.next_proposal;
        self.next_proposal += 1;
        // Both shapes are recorded. A rollup covers rows through the children it
        // merges, so its record names those children instead of a span: the rows
        // are still what the block stands for, but the journal entry a lost reply
        // has to be matched against is `Op::Fold` over block ids, not a row range.
        // Leaving rollups out made every interrupted merge answer `no_fold` on the
        // replay, which is the one answer a shim cannot act on.
        let first_block = self
            .host
            .as_ref()
            .map(|host| host.kernel.state().next_block)
            .ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let stamp = self.stamp_provenance(plan.kind(), first_block);
        match &plan {
            Plan::Fold { span } => {
                let bounds: Vec<(MsgId, MsgId)> = units
                    .iter()
                    .filter_map(|unit| Some((*unit.covered.first()?, *unit.covered.last()?)))
                    .collect();
                self.remember_proposal(&token, &span.covered, &[], &bounds, &stamp, proposal)?;
            }
            Plan::Rollup { rollup } => {
                self.remember_proposal(&token, &rollup.covered, &rollup.children, &[], &stamp, proposal)?;
            }
        }
        // The prompt was assembled and measured in the pass that chose this plan, so
        // it is inside the budget `PROTOCOL-V2.md:53` names or this turn would not
        // have a fold.
        debug_assert!(prompt.chars().count() as u64 <= policy.prompt_chars);
        // The checkpoints a batched fold leaves behind, in the order the prompt
        // presents them: each section's own acceptance bound and share of the ask,
        // and the ids it covers. Additive on the wire like
        // `summary_target_tokens`; a single-unit fold states one entry that repeats
        // the whole proposal, and a rollup states none.
        let checkpoints: Vec<serde_json::Value> = units
            .iter()
            .map(|unit| {
                let sources: Vec<String> = unit
                    .covered
                    .iter()
                    .filter_map(|id| host.history.position(*id))
                    .filter_map(|position| self.ids.get(position))
                    .filter(|oc2| !oc2.is_empty())
                    .cloned()
                    .collect();
                serde_json::json!({
                    "sources": sources,
                    "span": proposal_span(&sources),
                    "bound_tokens": unit.bound,
                    "summary_target_tokens": unit.target,
                })
            })
            .collect();
        // The material each unit stands for is captured now, when the proposal is
        // made, so the commit can check it against a fresh view and not against
        // whatever the history holds by then.
        let detached: Option<Vec<Detached>> = match &plan {
            Plan::Fold { .. } => units.iter().map(|unit| detach_span(host, &view, &unit.covered)).collect(),
            Plan::Rollup { rollup } => Detached::of_rollup(&host.kernel, &host.history, rollup).ok().map(|d| vec![d]),
        };
        // Stated before the plan is moved into `pending`, and only when the host
        // opted in: an opted-out proposal is byte-identical to the one that shipped.
        let facts = if policy.auto_compression {
            self.span_facts(&view, &plan, &shown, keep, replaced, floor)
        } else {
            None
        };
        let trigger = if economic.is_some() { FoldTrigger::Economic } else { FoldTrigger::Pressure };
        self.fold_state = FoldState::Due;
        let mut fold = serde_json::json!({
            // Protocol v2 names the proposal by its token and by the ids it
            // covers (PROTOCOL-V2.md:41). `sources` is the ordered list a commit
            // consumes and `expand` reconstructs; `span` is the two-element pair
            // that bounds it, derived from `sources` and never authoritative — a
            // one-row leaf states the same id twice.
            "sources": shown.clone(),
            "span": proposal_span(&shown),
            "bound_tokens": bound,
            // The number the prompt actually asked for. `bound_tokens` is the
            // acceptance limit, not a target: a client that sizes its answer to the
            // bound writes the summary that gets refused. Additive on the wire —
            // protocol v2 readers ignore what they do not know
            // (PROTOCOL-V2.md:41).
            "summary_target_tokens": target,
            // The cap on what the model may emit: the target with headroom, never below
            // the settings floor. Not a number to write to; additive on the wire.
            "output_allowance_tokens": fold_prompt::output_allowance(target, self.settings.limits.fold_output_floor_tokens),
            // The checkpoints a batched fold leaves behind, in the order the prompt
            // presents them: each section's own acceptance bound and share of the
            // ask, and the ids it covers. Additive on the wire like
            // `summary_target_tokens`; a single-unit fold states one entry that
            // repeats the whole proposal, and a rollup states none.
            "units": checkpoints,
            "prompt": prompt,
            "token": token.clone(),
        });
        // Additive on the wire, and absent at the shipped value: a protocol v2
        // reader ignores what it does not know (PROTOCOL-V2.md:41), and a host
        // that never opted in has nothing to read here.
        if let Some(facts) = facts {
            fold["span_facts"] = facts;
        }
        // Stated on every fold, so a host reads what minted it. The pressure answer is
        // the shipped one with this one field added.
        fold["trigger"] = serde_json::json!(trigger.code());
        self.pending = Some(Pending {
            proposal,
            token,
            issued: Instant::now(),
            plan,
            bound,
            target,
            units,
            offered: fold.clone(),
            detached,
            trigger,
            stamp,
        });
        Ok(Some(fold))
    }

    /// The facts a host needs to decide whether the ledger can stand in for this
    /// span's replacement text.
    ///
    /// Stated only when the policy opted in, because it is the one thing an
    /// opted-in host acts on: at the shipped value the proposal is byte-identical
    /// to today's. The daemon never reads the ledger store, so it states what it
    /// does know — the span it chose, the rows it covers, whether any covered row
    /// sits in the protected tail, whether the fold releases at least the floor
    /// the planner applied, and which covered rows it could not name on the wire.
    /// Linkage is the host's reading of the ledger and of the rows themselves, so
    /// it is stated as unobservable here and the host replaces it.
    ///
    /// A rollup answers `None`: it merges two blocks' summaries and its sources
    /// name blocks, not rows, so there is no span of rows for the ledger to stand
    /// for. Nothing here decides anything: a host that cannot read these facts
    /// exactly falls back to the summariser, which is the path that already ships.
    fn span_facts(
        &self,
        view: &RenderView,
        plan: &Plan,
        shown: &[String],
        keep: usize,
        replaced: u64,
        floor: u64,
    ) -> Option<serde_json::Value> {
        let Plan::Fold { span } = plan else {
            return None;
        };
        let history = &self.host.as_ref()?.history;
        // A covered row the wire cannot name is a row a ledger-backed replacement
        // would delete without being able to restore it through `expand`; the host
        // is told, and the resolver refuses the span rather than splicing it.
        let uncovered: Vec<String> = span
            .covered
            .iter()
            .filter_map(|id| {
                let name = history.position(*id).and_then(|position| self.ids.get(position));
                match name {
                    Some(name) if shown.iter().any(|shown| shown == name) => None,
                    _ => Some(format!("row:{}", id.0)),
                }
            })
            .collect();
        // `keep` is the count of trailing view slots the planner never proposes
        // (`fit_keep`), so the tail is exactly `slots.len() - keep` onwards. A
        // span the planner cut in a larger view could still touch it in this one.
        let tail_from = view.slots.len().saturating_sub(keep);
        let tail: BTreeSet<MsgId> = view
            .slots
            .iter()
            .skip(tail_from)
            .filter_map(|slot| match slot {
                RenderSlot::Message { msg } => Some(msg.id),
                RenderSlot::Summary { .. } => None,
            })
            .collect();
        let protected = span.covered.iter().any(|id| tail.contains(id));
        let span_id = match (shown.first(), shown.last()) {
            (Some(first), Some(last)) => format!("{first}..{last}"),
            _ => String::new(),
        };
        Some(serde_json::json!({
            // The resolver's `turns` is a lower bound on a span being a span at
            // all; the daemon has no finer grouping to state than the rows it
            // covers, and says so by sending exactly that count.
            "span": span_id,
            "turns": span.covered.len(),
            "uncovered": { "observed": uncovered },
            "links": {
                "unobservable": "the daemon does not read the ledger store: which records these rows cite is the host's reading"
            },
            "tail": { "observed": if protected { "protected" } else { "clear" } },
            "floor": { "observed": if replaced >= floor { "clear" } else { "below" } },
        }))
    }

    /// The text the summariser reads for this plan: the rows a fold covers, or the
    /// summaries a rollup replaces. Each piece is labelled with the host id or the
    /// block the reader will see in its place, so the answer can be checked against
    /// the same rows afterwards.
    ///
    /// `None` means the material does not fit a prompt in full. The plan is then
    /// not proposed at all: a summary built from part of a row would delete the
    /// rest of it, and nothing downstream could tell that it had.
    /// Replace one row with a digest of itself.
    ///
    /// The fold is *childless*: exactly one source, no children, at
    /// `tiers::SUMMARY`. It can therefore only ever stand for the row it names, and
    /// a digest here can never quietly absorb a row the caller did not ask about.
    ///
    /// `tiers::SUMMARY` rather than a local bottom rung, because that is the rung
    /// the kernel names for this shape: "A fold with no children is a plain summary
    /// of messages and sits at [SUMMARY]" (`folder/src/tiers.rs`). Tier 0 is
    /// unnamed, and a later `for_children` over it would compute a rung below the
    /// summary rung.
    ///
    /// The kernel does not refuse a fold that carries several sources or children
    /// (`Defect::EmptySources` fires only when both are empty, and
    /// `check_tier_above_children` only refuses a parent shallower than its child),
    /// so the shape is enforced by [`prepare`], the single choke point every
    /// proposal passes through, and pinned by the tests below.
    ///
    /// Nothing here asks a model anything: the text is a function of the stored
    /// bytes (see [`digest`]), which is why a digest can be committed while the
    /// summariser is unavailable, and why the same bytes produce the same text
    /// after a restart, in a test and in a report.
    /// The digest ceiling this session's policy states, in characters.
    ///
    /// `digest_max_tokens` is a policy number, not a constant: a file that lowers it
    /// shortens every digest this daemon writes. A token is budgeted at four
    /// characters, the same basis the rest of the daemon estimates in.
    fn digest_ceiling(&self) -> usize {
        digest::ceiling(self.settings.limits.digest_max_tokens)
    }

    fn digest_row(&mut self, index: usize) -> Result<serde_json::Value, Failure> {
        self.flush_lineage()?;
        // Burned before anything is prepared, for the reason every other move
        // burns its id early: a reused id after a lagging floor is `TokenReused`.
        let proposal = self.next_proposal;
        self.next_proposal = proposal + 1;
        // Read before the host is borrowed: the ceiling is policy, and this session
        // cannot exist without a file that states it.
        let ceiling = self.digest_ceiling();
        let divisor = self.policy().leaf_divisor.max(1) as usize;
        let host = self.host.as_mut().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let base = host
            .kernel
            .issue_view(&host.history)
            .map_err(|e| Failure::new("view", &format!("{e:?}")))?;
        let (id, content) = host
            .history
            .items()
            .get(index)
            .map(|item| (item.id, item.content.clone()))
            .ok_or_else(|| Failure::new("no_row", &format!("history has no row {index}")))?;
        let reference = host
            .kernel
            .view(base)
            .and_then(|view| view.msg_ref(id))
            .ok_or_else(|| Failure::new("row_gone", &format!("row {index} is not in the issued view")))?;
        let seq = reference.seq.0;
        // A digest is bounded by two numbers, not one: the character
        // budget above (`digest_max_tokens*4`) and the share of the row the digest
        // replaces — `replaced_chars/leaf_bound_divisor`, and shorter than the row,
        // which `digest::text` refuses on its own. The share is the term that binds
        // on a small row: without it a fold may release a fraction of what it stands
        // for while the token budget alone says the digest was fine.
        let replaced_chars = rows::render_text(&decode(&content)).chars().count();
        let ceiling = ceiling.min(replaced_chars / divisor);
        let text = digest::text(seq, &decode(&content), ceiling).map_err(|refusal| {
            Failure::new(
                "not_digestible",
                &format!("row:{seq} (history index {index}) is not digestible: {}", refusal.reason()),
            )
        })?;
        let dispositions = host
            .history
            .items()
            .iter()
            .map(|message| {
                if message.id == id {
                    Disposition::cover(message.id, 0)
                } else {
                    Disposition::carry(message.id)
                }
            })
            .collect();
        let def = ProposalDef {
            id: ProposalId(proposal),
            base_view: base,
            ops: vec![leaf_op(reference, text.clone())],
            dispositions,
        };
        let prepared = prepare(host, def)?;
        let (accept, commit_rev) = apply(host, prepared)?;
        let history = host.history.clone();
        if let Some(rev) = commit_rev {
            self.advance(rev, &accept)?;
        }
        // The row is covered now, so the history is no longer withholding it: a
        // withheld row makes every later projection refuse a summary that reaches
        // it. Released after the commit, so a refused prepare leaves the record
        // exactly as it was.
        self.obligations.release(&history, &std::iter::once(id).collect());
        // The record lives in the lineage file, so a release that is not written
        // is a release the next daemon never hears about.
        self.write_lineage()?;
        // `D15`: the view was issued for this one commit. A retained view is
        // serialised in full on every later commit, so each durable move would
        // otherwise carry another copy of the whole history.
        self.retired_views.push(base);
        Ok(serde_json::json!({
            "kind": "digest",
            "row": index,
            "seq": seq,
            "chars": text.chars().count(),
            "accept": accept,
        }))
    }

    /// The material a proposal hands the model.
    ///
    /// Every covered row and every summary section is in it. A row longer than
    /// `summary_row_chars` is cut to its start and end (`clip_chars`), so one large tool
    /// output does not stop the rest of the history from folding. The stored row keeps its
    /// text, and `expand` returns it.
    fn excerpt(&self, host: &DurableHost, plan: &Plan, units: &[Unit]) -> Result<(Vec<String>, String), Failure> {
        let mut shown = Vec::new();
        let mut body = String::new();
        match plan {
            Plan::Fold { .. } => {
                for (index, unit) in units.iter().enumerate() {
                    // A batched fold's sections have to be addressable in the answer,
                    // so each one opens with the exact line the answer must reproduce,
                    // followed by the numbers that bound it. The header line carries no
                    // numbers of its own: `sections` accepts only the exact header, so a
                    // model that echoed a richer line would be refused for reproducing
                    // what the prompt showed it. A single unit gets no header: the
                    // unbatched shape has to stay byte-identical to the one every
                    // version before this one produced, or the two arms differ by more
                    // than the policy under test.
                    if units.len() > 1 {
                        body.push_str(&format!(
                            "\n=== section {} of {} ===\n(this section stands for {} tokens of history; at most {} tokens are asked, and more than {} is refused)\n",
                            index + 1,
                            units.len(),
                            unit.replaced,
                            unit.target,
                            unit.bound
                        ));
                    }
                    for id in &unit.covered {
                    // A span is planned from the history the view was issued for, so
                    // an entry that no longer maps to a host id means the id map and
                    // the history disagree. Summarising a shorter set than the model
                    // was shown would lose rows silently, so refuse the fold instead.
                    let Some(position) = host.history.position(*id) else {
                        return Err(Failure::new(
                            "id_gap",
                            &format!("history has no position for message {} in the planned span", id.0),
                        ));
                    };
                    let Some(oc2) = self.ids.get(position) else {
                        return Err(Failure::new(
                            "id_gap",
                            &format!("the host has no id for history position {position}"),
                        ));
                    };
                    // A row with no host id cannot be named in `covers`, and the
                    // caller carries such a row verbatim because nothing addresses
                    // it — so a summary standing over it would leave its text in the
                    // request *and* inside the checkpoint (`checks/projection.ts`
                    // section 8, and the `row(s) dispatched verbatim and also inside
                    // a checkpoint` class R3 forbids). `run_span` never plans one;
                    // this is the backstop that keeps the invariant if a future
                    // planner forgets: refuse loudly instead of synthesising a
                    // handle the report cannot cover.
                    if oc2.is_empty() {
                        // The row is covered through the named row that stated the
                        // call it answers, so the caller drops it with that row and
                        // its text belongs in the body; it cannot be named in
                        // `covers`, so it is not shown. A row covered by nothing
                        // named is refused: see `paired`.
                        let mine = &host.history.items()[position];
                        let covered_through_call = mine
                            .group
                            .map(|group| {
                                host.history.members(group).iter().any(|member| {
                                    member.id != mine.id && unit.covered.contains(&member.id)
                                })
                            })
                            .unwrap_or(false);
                        if !covered_through_call {
                            return Err(Failure::new(
                                "id_gap",
                                &format!("history position {position} carries no host id, so a fold cannot stand for it"),
                            ));
                        }
                        let letter = host.history.items()[position].seq.0;
                        body.push_str(&format!("\n### row:{letter} ({})\n{}\n", kind_of(&mine.content), clip_chars(&render_content(&mine.content), self.summary_row_chars())));
                        continue;
                    }
                    let oc2 = oc2.clone();
                    shown.push(oc2.clone());
                    let content = &host.history.items()[position].content;
                    let rendered = render_content(content);
                    // A single lowered tool result can be larger than the whole prompt
                    // budget (a 500 000-character answer against a 120 000-character
                    // prompt). The prompt has to stay inside the budget or the fold is
                    // never offered, so each row contributes at most the same number of
                    // characters a digest may read; the row itself is untouched and the
                    // summary says it stands for the whole answer.
                    let limit = self.summary_row_chars();
                    let rendered = clip_chars(&rendered, limit);
                    body.push_str(&format!("\n### {} ({})\n{}\n", oc2, kind_of(content), rendered));
                    }
                }
            }
            Plan::Rollup { rollup } => {
                for block in &rollup.children {
                    // A rollup's identity is the blocks it consumes, and the handle
                    // form is the one the daemon already accepts in expand and
                    // search (`b<n>`). Naming them here is what makes `sources`
                    // state what a rollup covers instead of an empty list.
                    shown.push(format!("b{}", block.0));
                    let section = summary_section(host, *block);
                    body.push_str(&section);
                }
            }
        }
        Ok((shown, body))
    }
    fn commit(&mut self, summary: &str, proposal: &str) -> Result<serde_json::Value, Failure> {
        self.flush_lineage()?;
        // Echoes of the tool ban are removed from the Constraints blocks before anything
        // measures or stores the text: a reply that repeats the ban as a rule must not
        // become a user rule in the summary.
        let cleaned = fold_prompt::drop_echoes(summary.trim()).into_owned();
        let text = cleaned.trim();
        self.expire_pending();
        if let Some((token, reason)) = self.ended_proposal.as_ref() {
            if proposal == token {
                return Err(Failure::new("proposal_ended", reason));
            }
        }
        let pending = self.pending.clone().ok_or_else(|| Failure::new("no_fold", "no fold is pending"))?;
        if proposal != pending.token {
            return Err(Failure::new("stale_fold", "the requested fold is not the pending one"));
        }
        // A summary past the bound the proposal was issued with makes the
        // projection worse than the one it was meant to fix. Refusing here leaves
        // the projection exactly as it was, and the rows it stood for are
        // remembered so the next sync does not ask the same question at the same
        // ask; a wrong answer never becomes state.
        let size = budget::estimate_tokens(text);
        if size > pending.bound {
            // A merge refusal is about the answer, exactly as a leaf's is: the same
            // rows were asked for and the summariser wrote past the bound, so it is
            // recorded in the same place, keyed by the rows the children hold
            // together (`covered_set`), which is what `summary_ask` reads back to
            // retry at a smaller ask and what `plan_for` consults to stand the offer
            // down after a second refusal. `Suppression` is left to the splitter: its
            // record says "these rows are not worth merging", a statement about the
            // rows, while this one is a measurement of an answer. The live pilot is
            // the reason the distinction matters — one pair was asked five times at
            // 2427 against a bound of 3235 and another seven times at 4000 against
            // 6831, because an append cleared the row record and the ask never moved.
            self.drop_pending(size, RefusalKind::Overshoot);
            return Err(Failure::new(
                "over_bound",
                &format!(
                    "the summary is {size} tokens; this proposal allowed {}, of which the ask was {}",
                    pending.bound, pending.target
                ),
            ));
        }
        // A batched fold is answered with one section per unit, in the order the
        // prompt presented them. The split happens before anything is decided
        // durably: a missing, extra, repeated, out-of-order or empty section
        // refuses the whole answer, because a batch commits as one transaction and
        // half of it would be a summary of rows the model never read. The refusal is
        // recorded against the rows the whole proposal covers, which is what makes
        // the next plan offer those rows as a single summary (`Session::batch` cuts
        // nothing for a span with a refused answer) and what stands them down after
        // the second refusal (`LeafRefusals::exhausted`) — the same one-fallback
        // path an oversized leaf already takes.
        let parts = if pending.units.len() > 1 {
            match sections(text, pending.units.len()) {
                Ok(parts) => parts,
                Err(why) => {
                    self.drop_pending(size, RefusalKind::Sections);
                    return Err(Failure::new("sections", &why));
                }
            }
        } else {
            // A single summary has nothing to parse, but an answer that never
            // arrived is still a malformed answer: it is recorded against the rows
            // the proposal covers, so one more attempt is made at the same rows and
            // then they are stood down, instead of the same fold being asked
            // forever. That is the one-fallback rule an empty section in a batch
            // already takes. A batched empty answer never reaches this branch: the
            // strict parse refuses it with the refusal keyed by the whole proposal's
            // rows. Checking emptiness before the pending proposal was even resolved
            // was the defect: nothing was recorded and every sync offered the same
            // batch again.
            if text.is_empty() {
                self.drop_pending(size, RefusalKind::Empty);
                return Err(Failure::new("empty_summary", "a fold needs a non-empty summary"));
            }
            vec![text.to_string()]
        };
        // Each section is accepted against the bound the fold of *its own* rows
        // would carry, so a batch can never commit text a single fold of the same
        // rows would have been refused for. One section over its bound refuses the
        // batch; the section is named so the caller can see which.
        if pending.units.len() > 1 {
            for (index, (unit, part)) in pending.units.iter().zip(&parts).enumerate() {
                let written = budget::estimate_tokens(part);
                if written > unit.bound {
                    self.drop_pending(size, RefusalKind::Overshoot);
                    return Err(Failure::new(
                        "over_bound",
                        &format!(
                            "section {} of {} is {written} tokens; that section allowed {}, of which its share of the ask was {}",
                            index + 1,
                            pending.units.len(),
                            unit.bound,
                            unit.target
                        ),
                    ));
                }
            }
        }
        // Measured here, not when the proposal was made: rows can arrive while the
        // summariser is still writing, and a standing proposal is re-offered over
        // them. Against the older size those rows read as a summary that gained
        // nothing, and the next turn would be declined as stalled.
        let (before, _) = self.rendered_sent()?;
        let host = self.host.as_mut().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        // `prepare` resolves `base_view` against an issued view, not against the
        // render view the budget was measured on, so the commit issues its own.
        let base = host
            .kernel
            .issue_view(&host.history)
            .map_err(|e| Failure::new("view", &format!("{e:?}")))?;
        // Every unit is re-established on the fresh view, so the commit is decided by
        // what the rows are now. A repeat of an applied fold is answered as a repeat;
        // any other mismatch is refused, and the pending proposal goes with it.
        let def = match reestablished(host, &pending, &parts, base) {
            Ok(def) => def,
            Err(Some(ReestablishError::AlreadyApplied { .. })) => {
                self.pending = None;
                self.fold_state = FoldState::Idle;
                let rev = self
                    .reconciled(proposal)
                    .ok_or_else(|| Failure::new("fold_moved", "the fold is applied, but no revision is recorded for it"))?;
                let mut reply = self.report()?;
                if let Some(object) = reply.as_object_mut() {
                    object.insert("commit_rev".into(), serde_json::Value::from(rev));
                    object.insert("duplicate".into(), serde_json::Value::from(true));
                }
                return Ok(reply);
            }
            Err(why) => {
                self.pending = None;
                self.fold_state = FoldState::Idle;
                let reason = match why {
                    Some(error) => error.to_string(),
                    None => "the fold's material was not captured when it was offered".to_string(),
                };
                return Err(Failure::new("fold_moved", &format!("the fold no longer matches the history: {reason}")));
            }
        };
        if let Plan::Fold { span } = &pending.plan {
            if let Some(why) = partition_defect(&pending.units, span) {
                return Err(Failure::new("defect", why));
            }
        }
        let prepared = prepare(host, def)?;
        let blocks_before: BTreeSet<BlockId> = host.kernel.state().blocks.keys().copied().collect();
        let (accept, commit_rev) = apply(host, prepared)?;
        let created: Vec<BlockId> = if commit_rev.is_some() {
            host.kernel.state().blocks.keys().filter(|id| !blocks_before.contains(id)).copied().collect()
        } else {
            Vec::new()
        };
        // `D15`: the view was issued for this one commit. A retained view is
        // serialised in full on every later commit, so each durable move would
        // otherwise carry another copy of the whole history.
        self.retired_views.push(base);
        // Drop the pending proposal before the floor is moved: the commit is
        // already durable, so the spent token must never be presented again, and a
        // floor that fails to advance must not resurrect it.
        self.pending = None;
        self.fold_state = FoldState::Idle;
        if let Some(rev) = commit_rev {
            self.advance(rev, &accept)?;
        }
        // The refusal record outlives a successful commit: it names a merge the
        // model could not bring under its bound, and the same pair would be
        // offered again on the next sync — one wasted call per turn, forever —
        // while the projection is still over budget. It is cleared only when the
        // projection fits again (see `maybe_propose`).
        let rev_number = commit_rev.map(|rev| rev.0);
        // A stamp per block this commit created, written after the commit is durable.
        // A failed write is a `post_commit` failure: the fold landed, and the stamp
        // is what a reader of the summary would check its wording against.
        if let Some(rev) = rev_number {
            if let Err(failure) = self.write_stamps(&created, rev, &pending.stamp) {
                self.owe_stamp(&pending.token);
                return Err(after_commit(Some(rev), failure));
            }
        }
        let mut reply = self.report().map_err(|e| after_commit(rev_number, e))?;
        if let Some(object) = reply.as_object_mut() {
            object.insert("accept".into(), serde_json::Value::from(accept));
            // The commit's own number, stated by the reply that made it durable.
            // A shim that lost this reply asks again and has to be told which
            // commit the token landed at; without it the daemon can only say that
            // something was applied, never where, and `reconciliation` degrades to
            // a boolean derived from a lease that may not survive the crash.
            if let Some(rev) = commit_rev {
                object.insert("commit_rev".into(), serde_json::Value::from(rev.0));
            }
        }
        if let Some(after) = reply.get("tokens").and_then(|value| value.as_u64()) {
            let gain = before as i64 - after as i64;
            self.summary_gain = Some(gain);
            self.stalled_at = if gain <= 0 { Some(after) } else { None };
            // The growth gate counts from here. A fold is the only event that
            // makes the projection smaller without the conversation changing, so
            // it is the baseline the next configured nudge is measured from. It is
            // written with the lineage in this same call, after the commit and the
            // floor: a reopened session must resume from the size the fold left,
            // not from the one it started at, and a write that failed has to be
            // reported rather than leave a baseline the store does not agree with.
            self.growth = Some(after);
            self.write_lineage().map_err(|e| after_commit(rev_number, e))?;
        }
        Ok(reply)
    }

    /// Structural moves that carry no text, run before the budget is reported.
    ///
    /// Two things belong here. A row that is visible, uncovered and large enough to
    /// be the reason the projection does not fit is prohibited from projection
    /// (`Op::Exclude`) and withdrawn from this projection in the same transaction
    /// (`OmitReason::PolicyBudget`) — the only pair the kernel accepts for that
    /// condition. And a rollup whose text outgrew its bound is split back into the
    /// children it was made of, which is a formal undo of the merge and needs no
    /// model call. Neither op charges for text the kernel never sees, which is why
    /// they cannot be proposals the shim has to summarise.
    /// The rows this history has promised to leave out, in its own ids.
    fn withheld_rows(&self) -> BTreeSet<MsgId> {
        match self.host.as_ref() {
            Some(host) => self.obligations.rows(&host.history),
            None => BTreeSet::new(),
        }
    }

    /// The same price, and the shape of the projection, from a pure rendering.
    ///
    /// A view exists so a proposal can name what it does. Deciding whether a turn
    /// is over its window is not such a decision: the sequence only has to be
    /// priced and counted, and a rendering does both without the kernel keeping a
    /// reference to the state it read. So the first question every turn asks —
    /// does this fit? — costs no view at all, and a view is issued only when a
    /// move is actually about to be made.
    fn rendered_sent(&self) -> Result<(u64, usize), Failure> {
        let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let rendered = host
            .kernel
            .render(&host.history)
            .map_err(|e| Failure::new("projection", &format!("{e:?}")))?;
        let withheld = self.withheld_rows();
        // The fit question is about the request that will be sent, so the head the
        // caller asked for is part of the price: augmentation is not a row of the
        // rendering, and a budget that ignored it would admit a turn the provider
        // then refuses. The sections are part of that request too: a read whose
        // lines are already in front of the model is sent as its novel lines, and
        // pricing the rows it replaces would count text the provider never sees.
        let sections = self.shown(host, &rendered, &withheld)?;
        let presented = presented_from(&rendered, &sections);
        let tokens = turn_tokens(
            &presented,
            &withheld,
            self.settings.limits.shared_guidance,
            &self.augmentation,
        );
        Ok((tokens, rendered.len()))
    }

    /// One structural move, cheapest first: undo a merge that outgrew its bound, digest a
    /// row no fold could carry, then withhold a payload. `skip_rows` and `skip_blocks` are
    /// the sources of a standing proposal, which a move passes over when it can.
    fn recover_once(
        &mut self,
        limit: u64,
        policy: &Policy,
        skip_rows: &BTreeSet<MsgId>,
        skip_blocks: &BTreeSet<BlockId>,
    ) -> Result<Option<serde_json::Value>, Failure> {
        match self.split_rollup(limit, policy, skip_blocks)? {
            Some(reply) => Ok(Some(reply)),
            None => match self.digest_oversized(skip_rows)? {
                Some(reply) => Ok(Some(reply)),
                None => self.omit_payload(limit, policy, skip_rows),
            },
        }
    }

    /// The rows and blocks the standing proposal is built from, while its lease runs. A
    /// proposal that has lapsed releases nothing here: sync expires it.
    fn standing_sources(&self) -> (BTreeSet<MsgId>, BTreeSet<BlockId>) {
        let Some(pending) = self.pending.as_ref().filter(|pending| lease_running(pending)) else {
            return (BTreeSet::new(), BTreeSet::new());
        };
        let rows = pending.plan.covered_set().unwrap_or_default();
        let blocks = match &pending.plan {
            Plan::Rollup { rollup } => rollup.children.iter().copied().collect(),
            Plan::Fold { .. } => BTreeSet::new(),
        };
        (rows, blocks)
    }

    /// Ends the standing proposal because a structural move had to take one of its sources.
    /// Its token is kept with the reason, so a later commit of it is answered with that reason.
    fn end_standing(&mut self) -> Option<serde_json::Value> {
        let pending = self.pending.take()?;
        self.fold_state = FoldState::Idle;
        let reason = "the request could not be brought under the ceiling without rows this proposal covers, so a structural move took them";
        self.ended_proposal = Some((pending.token.clone(), reason.to_string()));
        Some(serde_json::json!({"token": pending.token, "reason": reason}))
    }

    fn structure(&mut self) -> Result<Option<serde_json::Value>, Failure> {
        let policy = self.policy();
        let limit = policy.ceiling;
        if limit == 0 {
            return Ok(None);
        }
        let (start_tokens, start_slots) = self.rendered_sent()?;
        if start_tokens <= limit {
            return Ok(None);
        }
        // Termination is a property of the state, not a number picked here. A move
        // either withholds rows the projection will not carry — an obligation is
        // keyed by the history, so the same rows are not candidates again until the
        // host's rows change — or shrinks the projection, and the loop leaves as
        // soon as a move does neither. The first can happen at most once per
        // rendered slot, the second at most once per token the history holds, and a
        // split adds blocks only by consuming one. So the loop is bounded by the
        // rows and blocks the session starts with, counted below. If that bound is
        // ever reached while the projection is still over, the reply says
        // `exhausted`: the daemon stops either way, but it does not claim there was
        // nothing left to do.
        let blocks = self
            .host
            .as_ref()
            .map(|host| host.kernel.state().blocks.len())
            .unwrap_or(0);
        let mut remaining = match self.move_cap {
            Some(cap) => cap,
            None => start_slots.saturating_add(blocks).saturating_add(1),
        };
        // A move is something that changed the projection, not an attempt. The
        // loop may try a move that turns out not to shrink anything (a rollup that
        // cannot be split, a row that cannot be digested); counting that as a move
        // would report work the daemon did not do, and the reply would claim
        // progress the next turn has to make all over again.
        let mut moves: Vec<serde_json::Value> = Vec::new();
        let mut attempts = 0usize;
        let mut last: Option<serde_json::Value> = None;
        let mut exhausted = false;
        loop {
            if remaining == 0 {
                exhausted = self.rendered_sent()?.0 > limit;
                break;
            }
            let before = self.rendered_sent()?.0;
            if before <= limit {
                break;
            }
            // The order is the plan's, cheapest first: undo a merge that outgrew
            // its bound (no model call), digest a row no fold could carry (no model
            // call), then withhold a payload (a promise to the shim).
            // A standing proposal's sources are passed over while any other move exists. Only
            // when none does, and the projection is still over, does a move take one of them,
            // and then the proposal is ended visibly.
            let (rows, blocks) = self.standing_sources();
            let mut moved = self.recover_once(limit, &policy, &rows, &blocks)?;
            let mut ended = None;
            if moved.is_none() && (!rows.is_empty() || !blocks.is_empty()) {
                moved = self.recover_once(limit, &policy, &BTreeSet::new(), &BTreeSet::new())?;
                if moved.is_some() {
                    ended = self.end_standing();
                }
            }
            let Some(mut reply) = moved else { break };
            if let (Some(ended), Some(object)) = (ended, reply.as_object_mut()) {
                object.insert("ended_proposal".into(), ended);
            }
            attempts += 1;
            remaining -= 1;
            last = Some(reply.clone());
            let after = match self.rendered_sent() {
                Ok((tokens, _)) => tokens,
                Err(_) => before,
            };
            if after >= before {
                // Attempted and did not shrink: the loop leaves, and the reply does
                // not count it. `attempts` still reports it, so a stuck planner is
                // visible instead of indistinguishable from an idle one.
                break;
            }
            moves.push(reply);
        }
        match last {
            Some(mut reply) => {
                if let Some(object) = reply.as_object_mut() {
                    if !moves.is_empty() {
                        // `PROTOCOL-V2.md:59`: `planned` is the number of moves the
                        // sync planned, `attempts` the number it tried — neither is
                        // `moves`, which at the top level is the planned list itself
                        // (`:52`). Both are reported for a single move too: a list
                        // that only appeared from the second move on made a one-move
                        // turn indistinguishable from an idle one, and `planned`
                        // would have disagreed with the list it counts.
                        // `move_count` repeats the length for callers that only want
                        // the number. `structural` stays the last move's own
                        // descriptor, which is the shape the direct checks already
                        // read. The list travels under a private name because the
                        // last move's own descriptor may already say `moves` with a
                        // different meaning (an omission counts the rows it
                        // withholds), and `sync` lifts the list to the reply where
                        // protocol v2 names it. The scalar inside the descriptor is
                        // `planned`: it used to be `moves`, which collided with the
                        // reply's list under the same name.
                        object.insert(
                            "structural_moves".into(),
                            serde_json::Value::from(moves.clone()),
                        );
                        object.insert(
                            "planned".into(),
                            serde_json::Value::from(moves.len() as u64),
                        );
                        object.insert(
                            "move_count".into(),
                            serde_json::Value::from(moves.len() as u64),
                        );
                        object.insert("attempts".into(), serde_json::Value::from(attempts as u64));
                    }
                    if exhausted {
                        object.insert("exhausted".into(), serde_json::Value::from(true));
                    }
                }
                Ok(Some(reply))
            }
            None => Ok(None),
        }
    }

    /// Withhold one uncovered payload row from the projection, durably.
    ///
    /// Nothing is committed to the kernel. The row stays in the history and the
    /// kernel keeps rendering it, which is exactly why the decision cannot live
    /// only in this process: the projection is rebuilt from the kernel every turn,
    /// so an omission the next process does not know about would send the payload
    /// again. The record is written to the lineage *before* the reply that leaves
    /// the row out. A crash between the two therefore leaves the same projection
    /// either way: the record exists and recovery leaves the row out, or it does
    /// not and the turn is answered from a projection that still carries the row.
    ///
    /// A record is only taken when it can be persisted. If the lineage cannot be
    /// written the obligation is dropped and the sync fails; the turn then keeps
    /// its rows and the shim sees a projection it was told nothing about, which is
    /// the safe direction — it may refuse the turn for size, but it is never told
    /// that rows it will receive were left out.
    /// Replace the oldest row that is too large to hand to a model with a digest of
    /// itself.
    ///
    /// A row past `summary_row_chars` cannot be the subject of a model fold: the
    /// prompt would carry the row in full, which is the cost the fold exists to
    /// remove, and at the host's 50 KiB truncation one ordinary tool call is enough
    /// to make a conversation irreducible. A digest costs no model call and loses
    /// nothing: the kernel keeps the row, and `expand(row:<seq>)` still returns it.
    /// The oldest such row comes first, so the head of the conversation is what
    /// gets released.
    fn digest_oversized(&mut self, skip: &BTreeSet<MsgId>) -> Result<Option<serde_json::Value>, Failure> {
        let cap = self.summary_row_chars();
        let index = {
            let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
            let covered: HashSet<MsgId> = host
                .kernel
                .state()
                .accounting
                .iter()
                .filter(|(_, accounted)| accounted.cover.is_some())
                .map(|(msg, _)| *msg)
                .collect();
            let withheld = self.obligations.rows(&host.history);
            let mut chosen = None;
            for (at, message) in host.history.items().iter().enumerate() {
                if covered.contains(&message.id) || withheld.contains(&message.id) || skip.contains(&message.id) {
                    continue;
                }
                let Some(raw) = parse_raw(stored_text(&message.content)) else { continue };
                // A row the row model will not let go is left alone: a digest of an
                // opaque row would stand for text this model cannot read.
                if !rows::classify(&raw).foldable() {
                    continue;
                }
                if render_content(&message.content).chars().count() as u64 <= cap {
                    continue;
                }
                // A digest stands for exactly one row, so it must not land in the
                // middle of an exchange: `rows::span_foldable` needs every call in a
                // span to have its result in that same span, and once one half of a
                // pair is condensed the surviving half can never be folded again —
                // the history answers "no group of rows is left that a fold could
                // take whole" for the rest of its life. A sibling that is still open
                // is the planner's business (a span takes the whole group); a
                // sibling that is already condensed leaves this row an orphan, and
                // condensing it here is the only way to retire it.
                let splits = message
                    .group
                    .map(|group| {
                        host.history.members(group).iter().any(|member| {
                            member.id != message.id
                                && !covered.contains(&member.id)
                                && !withheld.contains(&member.id)
                        })
                    })
                    .unwrap_or(false);
                if splits {
                    continue;
                }
                chosen = Some(at);
                break;
            }
            chosen
        };
        match index {
            Some(at) => self.digest_row(at).map(Some),
            None => Ok(None),
        }
    }

    /// The row size past which a run is digested rather than offered to a model.
    fn summary_row_chars(&self) -> u64 {
        self.settings.limits.summary_row_chars
    }

    fn omit_payload(&mut self, limit: u64, policy: &Policy, skip: &BTreeSet<MsgId>) -> Result<Option<serde_json::Value>, Failure> {
        // The view is issued here rather than by the caller: an omission is the
        // only structural move that has to name slots, so a turn that merely asks
        // whether it fits — or that only needs a split — never pays for one.
        let view = self.view()?;
        let payload = {
            let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
            // A row a block already covers is not a candidate: withholding it
            // records an obligation that names it while the block's summary still
            // names it in `covers`, and the report refuses a summary that reaches
            // a withheld row. Every later split, merge and fold over that block
            // would then fail and the obligation would outlive the window that
            // caused it.
            let covered: HashSet<MsgId> = host
                .kernel
                .state()
                .accounting
                .iter()
                .filter(|(_, accounted)| accounted.cover.is_some())
                .map(|(msg, _)| *msg)
                .chain(skip.iter().copied())
                .collect();
            let withheld = self.obligations.rows(&host.history);
            payload_exchange(&view, &host.history, limit, fit_keep(&view, limit, policy.keep_recent, policy.shared), &self.ids, &covered, &withheld, policy.shared)
        };
        let Some(payload) = payload else { return Ok(None) };
        let label = {
            let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
            self.oc2_id(host, payload[0])?
        };
        let tokens: u64 = view
            .slots
            .iter()
            .filter(|slot| matches!(slot, RenderSlot::Message { msg } if payload.contains(&msg.id)))
            .map(|slot| slot_tokens(slot, policy.shared))
            .sum();
        let before = self.obligations.clone();
        {
            let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
            match self.obligations.record(&host.history, payload.iter().copied().collect(), tokens) {
                Ok(()) => {}
                // At the cap the history stops taking payloads rather than
                // forgetting one it is still honouring: the reply below is the
                // only place the shim learns what was withheld, and a set it is
                // not told about is a set it would send.
                Err(error) if error.kind == "obligations" => return Ok(None),
                Err(error) => return Err(error),
            }
        }
        // The lineage is the record: protocol v2 has no second copy, so a write
        // that fails leaves the obligation exactly as it was.
        if let Err(error) = self.write_lineage() {
            self.obligations = before;
            return Err(Failure::new(
                "obligation",
                &format!(
                    "the withheld rows could not be recorded: {}; the turn keeps its rows",
                    error.detail
                ),
            ));
        }
        self.fold_state = FoldState::Idle;
        // A crash exactly between the record and the reply: the marker and the
        // lineage are durable, and this turn never answers. `FOLDER_OC2_FAULT=gap`
        // arms it once, in a debug build only. This is the case the shim's
        // fail-closed branch exists for — it must refuse, not dispatch the rows
        // the daemon just promised away.
        if fault_once(&FAULT_GAP) {
            std::process::exit(70);
        }
        Ok(Some(serde_json::json!({
            "kind": "omit",
            "id": label,
            "rows": payload.len(),
            "tokens": tokens,
        })))
    }

    /// Split an oversized rollup back into copies of its children.
    ///
    /// A copy part stands in for a child without re-consuming it, so the split
    /// restates nothing and retires nothing: the same material stays summarised,
    /// one bounded block per child instead of one block over its bound. The
    /// children were consumed by the merge, so they are retired; a copy part may
    /// name a retired member of the frontier, which is the whole reason the split
    /// is expressible without reading a row or calling the model. Only a
    /// rollup whose children would each still be accepted at their own size is
    /// eligible, because a split that hands the oversize down would trade one
    /// violation for several. "Their own size" is the rows they stand for, not
    /// the window: a child that summarised nine hundred tokens into a hundred is
    /// legal in a window too small for that hundred, and the split is the only
    /// way out of it.
    ///
    /// A split cannot oscillate with the merge that would recreate it: the split
    /// records the covered set it takes apart before the parts exist, the commit
    /// path refuses any summary larger than the block's own bound, and a refused
    /// merge records the set it stood for — both keyed by the history they were
    /// made under, so neither returns until the host's rows change. A merge that
    /// lands inside the bound is a legal state no split will touch.
    fn split_rollup(&mut self, limit: u64, policy: &Policy, skip: &BTreeSet<BlockId>) -> Result<Option<serde_json::Value>, Failure> {
        self.flush_lineage()?;
        let target = {
            let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
            let withheld = self.obligations.rows(&host.history);
            let blocks = &host.kernel.state().blocks;
            let mut over: Vec<(u64, BlockId, BTreeSet<MsgId>)> = Vec::new();
            for (id, block) in blocks {
                if !block.is_active() || block.children.is_empty() || skip.contains(id) {
                    continue;
                }
                let size = budget::estimate_tokens(&block.summary);
                // The trigger is the window's share, not the block's own
                // provenance: a block is oversized because the request it sits in
                // has shrunk, and the same block stays legal in a window that
                // gives it room. It is the same number the commit path allows a
                // merge to reach (`rollup_bound`), so a merge that lands inside
                // the bound is never taken apart here and offered again.
                let bound = rollup_bound(limit, policy.rollup_divisor);
                if size <= bound {
                    continue;
                }
                // A split hands the request its children's summaries in place of
                // the block's own, so it is only worth a commit when that does
                // not make the request larger. A merge may be written smaller
                // than the children it restates — the bound is a ceiling, and a
                // model that saw two short children need not fill it — and
                // taking that block apart would hand the provider more tokens
                // than it already had. Because the split is remembered, the merge
                // that would put the children back together would then be refused
                // from then on, so the growth would outlive the window that caused
                // it while the turn stayed over budget anyway. A block whose
                // children cost more is therefore left whole, and `structure`
                // reports the turn as over instead of claiming a move helped.
                // Equality is allowed: a block that stands for exactly what its
                // children stand for is not made worse by standing as two, and
                // the two are individually legal where the block is not.
                let mut parts_cost: Option<u64> = Some(0);
                for child in &block.children {
                    parts_cost = match (parts_cost, blocks.get(child)) {
                        (Some(total), Some(inner)) => {
                            Some(total.saturating_add(budget::estimate_tokens(&inner.summary)))
                        }
                        _ => None,
                    };
                }
                if !matches!(parts_cost, Some(total) if total <= size) {
                    continue;
                }
                // A child is splittable when it is a legal leaf today: either it
                // fits this window's share, or it is no larger than the material
                // it stands for. The second arm is what keeps a split possible
                // after the window shrinks — a hundred-token summary of four
                // hundred tokens of rows is still a summary, even when the
                // window has become too small to say that in a hundred tokens —
                // while the first keeps a block that would be refused as a leaf
                // from being handed down as several.
                let fits = block.children.iter().all(|child| {
                    blocks
                        .get(child)
                        .map(|inner| {
                            let owned = provenance_tokens(host, inner);
                            let size = budget::estimate_tokens(&inner.summary);
                            size <= leaf_bound(limit, owned, policy.leaf_divisor) || size <= owned
                        })
                        .unwrap_or(false)
                });
                if fits {
                    // What the block stands for right now, as the kernel's own
                    // accounting sees it. Provenance is the wrong key here: a copy's
                    // provenance may overlap another block's, and it may name rows that
                    // have since been withdrawn, while the coverage is precisely the set
                    // of rows that will be handed to the parts — and the same set the
                    // merge that recreates this block would name.
                    let covered: BTreeSet<MsgId> = host
                        .kernel
                        .state()
                        .accounting
                        .iter()
                        .filter(|(_, accounted)| accounted.cover == Some(*id))
                        .map(|(msg, _)| *msg)
                        .collect();
                    // A split hands those rows to parts, and each part's summary
                    // then names them. A withheld row among them is one the shim
                    // was told is gone, so a summary covering it would be refused
                    // by the report and the obligation would outlive the window
                    // that caused it: the block stays whole, exactly as a fold
                    // leaves such a row out.
                    if covered.iter().any(|msg| withheld.contains(msg)) {
                        continue;
                    }
                    over.push((size - bound, *id, covered));
                }
            }
            over.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
            over.first().map(|(_, id, covered)| (*id, covered.clone()))
        };
        let Some((block_id, covered)) = target else { return Ok(None) };
        // Burned here for the reason the exclusion burns its own: a reused id after
        // a lagging floor is `TokenReused`, and the move could never be made again.
        let proposal = self.next_proposal;
        self.next_proposal = proposal + 1;
        // Recorded before the decompose is prepared, not after: a block that has
        // been taken apart must not be put back together by the merge that
        // recreates it, and that rule is enforced from the lineage, so the record
        // has to exist before the parts do. A record that cannot be written leaves
        // the block whole and the projection over budget — where it already
        // stands — which is why capacity is a skipped move rather than an error.
        match self.remember(covered) {
            Ok(()) => {}
            Err(error) if error.kind == "merge_memory" => return Ok(None),
            Err(error) => return Err(error),
        }
        let host = self.host.as_mut().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let base = host
            .kernel
            .issue_view(&host.history)
            .map_err(|e| Failure::new("view", &format!("{e:?}")))?;
        let reference = block_ref(host, block_id)?;
        let children = host
            .kernel
            .state()
            .blocks
            .get(&block_id)
            .map(|block| block.children.clone())
            .unwrap_or_default();
        let mut parts = Vec::with_capacity(children.len());
        for child in children {
            let Some(block) = host.kernel.state().blocks.get(&child) else { return Ok(None) };
            parts.push(FrontierPart {
                sources: Vec::new(),
                children: Vec::new(),
                copy_of: Some(child),
                summary: block.summary.clone(),
                tier: block.tier,
            });
        }
        if parts.len() < 2 {
            return Ok(None);
        }
        let count = parts.len();
        let def = ProposalDef {
            id: ProposalId(proposal),
            base_view: base,
            ops: vec![Op::Decompose { block: reference, parts }],
            dispositions: host.history.items().iter().map(|message| Disposition::carry(message.id)).collect(),
        };
        let prepared = prepare(host, def)?;
        let (accept, commit_rev) = apply(host, prepared)?;
        // `D15`: the view was issued for this one commit. A retained view is
        // serialised in full on every later commit, so each durable move would
        // otherwise carry another copy of the whole history.
        self.retired_views.push(base);
        if let Some(rev) = commit_rev {
            self.advance(rev, &accept)?;
        }
        Ok(Some(serde_json::json!({
            "kind": "decompose",
            "block": block_id.0,
            "parts": count,
            "accept": accept,
        })))
    }

    /// Move the durably-committed floor to the position just published.
    ///
    /// The floor may only advance once the state it describes is on disk; a floor
    /// that could not be moved is reported as a failure naming what was applied,
    /// because the commit stands and a later rollback would otherwise replay a
    /// position the journal never reached.
    fn advance(&mut self, rev: CommitRev, accept: &str) -> Result<(), Failure> {
        // This is the one place every applied commit passes through, so it is
        // where the journal's length is counted. `Duplicate` and `NoOp` never reach
        // here, which is right: neither appended a state.
        self.commits_since_compact = self.commits_since_compact.saturating_add(1);
        // A session with no floor file still compacts: the checkpoint is about the
        // journal's size, and it is taken on the same durable tip either way.
        if self.floor.is_none() {
            self.compact_if_due();
            return Ok(());
        }
        let Some(floor) = self.floor.as_ref() else { return Ok(()) };
        // The one failure the rest of the commit path cannot reach: the kernel has
        // already accepted the proposal, so this is exactly the state a proposal id
        // must survive. `FOLDER_OC2_FAULT=floor` arms it once, in a debug build only.
        if fault_once(&FAULT_FLOOR) {
            return Err(Failure::new(
                "floor",
                &format!(
                    "injected fault: the floor was not advanced after {rev:?}; the commit ({accept}) is applied and the floor lags it (FOLDER_OC2_FAULT=floor)"
                ),
            ));
        }
        let host = self
            .host
            .as_mut()
            .ok_or_else(|| Failure::new("closed", "session is not open"))?;
        host.persist_floor(floor)
            .map(|_| ())
            .map_err(|error| {
                Failure::new(
                    "floor",
                    &format!(
                        "floor not advanced after {rev:?}: {error}; the commit ({accept}) is applied and the floor lags it"
                    ),
                )
            })?;
        self.compact_if_due();
        Ok(())
    }

    /// Rewrite the journal as one checkpoint once enough commits have landed.
    ///
    /// Called only after a commit is durable and its floor persisted, so the tip
    /// the kernel holds is exactly the tip the journal ends at — the one condition
    /// `compact` insists on. A failed checkpoint is reported in `status` and
    /// retried on the next commit: the journal still holds every acknowledged
    /// commit, so the failure costs bytes, never state.
    fn compact_if_due(&mut self) {
        // Two triggers, because either one alone leaves a hole. The count bounds
        // the number of states the file can hold back-to-back; the byte trigger
        // bounds the file when the states are large or when commits are rare
        // enough that the count is never reached. Neither is a policy input: both
        // only decide when a rewrite that reclaims bytes is worth its own write.
        let bytes = fs::metadata(self.journal_path()).map(|meta| meta.len()).unwrap_or(0);
        let byte_trigger = match (proto::compact_ratio(), self.last_compacted) {
            (Some(ratio), Some(base)) => COMPACT_BYTES.max(base.saturating_mul(ratio)),
            _ => COMPACT_BYTES,
        };
        if self.commits_since_compact < COMPACT_EVERY && bytes < byte_trigger {
            return;
        }
        // A journal below this size holds a handful of states, so a rewrite would
        // cost a write to reclaim almost nothing — and a fresh session would pay it
        // on its first commit for a file it just created. The counter restarts so
        // the size is re-checked after another cadence of commits.
        if bytes < COMPACT_FLOOR {
            self.commits_since_compact = 0;
            return;
        }
        let Some(host) = self.host.as_mut() else { return };
        match host.compact() {
            Ok(done) => {
                self.commits_since_compact = 0;
                self.last_compacted = Some(done.bytes_after as u64);
                self.compaction = Some(serde_json::json!({
                    "bytes_before": done.bytes_before,
                    "bytes_after": done.bytes_after,
                    "records_removed": done.records_removed,
                    "commit_rev": done.commit_rev.0,
                }));
                // The journal has just become one checkpoint; the lineage is compacted
                // at the same moment and nowhere else, so the ordinary sync path never
                // pays for a rewrite of records that have already been paid for.
                let _ = self.compact_lineage();
                // The checkpoint has replaced the journal and nothing else has
                // happened yet: the process dies here with the store holding one
                // committed pair and the reply never sent. `FOLDER_OC2_FAULT=compact`
                // arms this once, in a debug build only. A stale temp file cannot
                // stand in for it — that tests the writer's read-back, not what a
                // reader finds after a rewrite it did not get to report.
                if fault_once(&FAULT_COMPACT) {
                    std::process::exit(70);
                }
            }
            Err(error) => {
                // Left at the cadence so the next commit tries again; the journal
                // is still readable and still ends at the committed state.
                self.compaction = Some(serde_json::json!({
                    "error": format!("{error:?}"),
                }));
            }
        }
    }
}

/// Accept one prepared proposal and name what the kernel did with it.
///
/// The kernel answers three ways and only one of them publishes: an identical
/// proposal is a duplicate, a proposal that would change nothing is a no-op, and
/// neither carries a commit revision for the floor to follow.
/// A failure after a commit was accepted and made durable. The commit stands: the
/// journal holds it and the reply says where, so the failure keeps its own code and
/// text in the detail and travels under `post_commit`. A failure before the commit
/// (`rev` is `None`) is returned unchanged.
fn after_commit(rev: Option<u64>, failure: Failure) -> Failure {
    match rev {
        None => failure,
        Some(rev) => Failure::new(
            "post_commit",
            &format!(
                "the commit was accepted at revision {rev} and is durable; the step after it failed with code {}: {}",
                failure.kind, failure.detail
            ),
        ),
    }
}

fn apply(host: &mut DurableHost, prepared: Prepared) -> Result<(String, Option<CommitRev>), Failure> {
    let (outcome, commit_rev) = host
        .accept(&prepared)
        .map_err(|e| Failure::new("accept", &format!("{e:?}")))?;
    let accept = match outcome {
        AcceptOutcome::Committed { .. } => "committed",
        AcceptOutcome::Duplicate { .. } => "duplicate",
        AcceptOutcome::NoOp => "noop",
    };
    Ok((accept.to_string(), commit_rev))
}

/// How much of the tail stays verbatim. `keep_recent` is the floor for a normal
/// window — the shipped eight, or whatever a settings file states; a window small
/// enough that the floor alone is half the ceiling gets a shorter tail, because
/// otherwise every request would fold and still dispatch over budget.
fn fit_keep(view: &RenderView, ceiling: u64, keep_recent: usize, shared: bool) -> usize {
    let len = view.slots.len();
    let mut keep = keep_recent.min(len.saturating_sub(2));
    let target = (ceiling / 2).max(1);
    while keep > 2 {
        let tail: u64 = view.slots[len - keep..].iter().map(|slot| slot_tokens(slot, shared)).sum();
        if tail <= target {
            break;
        }
        keep -= 1;
    }
    keep
}

/// Why no span could be proposed, in the caller's terms. A single row too large
/// to fold is a different situation from a projection that is simply all summary.
/// The span the next fold should cover.
///
/// A span is always a run of plain rows: a fold covers messages and nothing else.
/// The policy supplies the oldest coverable prefix while the projection still
/// starts with plain messages. A projection is a sequence, though: once a block
/// stands anywhere in it, the rows after that block are still coverable, and a
/// policy that only ever appends to the head leaves them verbatim for good. So
/// after the prefix this looks for the oldest run of plain messages.
///
/// A standing block is never folded together with the rows behind it. Such a
/// parent has children of two kinds — one block and a set of messages — and the
/// generation it claims to stand at is not a generation: the summary would
/// describe a block and the rows that follow it as though they were one level of
/// the frontier. Merging is for blocks of the same tier (see
/// [`adjacent_same_tier`]); rows are folded into leaves of their own. When a run
/// behind a block is too short to fold, it stays verbatim until the next turn
/// makes it a run: leaving two rows visible costs less than a mixed parent, and
/// it costs no model call.
#[derive(Clone)]
struct Span {
    covered: Vec<MsgId>,
}

/// The prefix of `covered` whose rendered rows fit inside the summariser prompt.
///
/// A span is bounded by what the model is asked to read, not by the window. The
/// rows are handed over verbatim, so a run larger than the prompt budget would be
/// a request the summariser cannot accept — and the excerpt no longer refuses on
/// size, so the cut has to happen here. The oldest rows come first, and a group
/// the cut would split is dropped whole rather than half-folded.
fn fit_span(
    host: &DurableHost,
    mut covered: Vec<MsgId>,
    budget: u64,
    min_covered: usize,
    row_chars: u64,
    release_cap: u64,
) -> Option<Vec<MsgId>> {
    let mut used = 0u64;
    let mut released = 0u64;
    let mut fits = 0usize;
    for id in &covered {
        let Some(message) = host.history.get(*id) else { break };
        // The section heading and separators the prompt adds around a row, and
        // what the row can contribute at most: `excerpt` clips each row to
        // `row_chars`, so a row larger than that is measured by the clip, not by
        // its own size. Without this a single oversized answer made every span
        // that covered it look larger than the prompt budget, the exchange was
        // popped off the end, and the fold left behind was too small to clear the
        // floor — the `benefit_below_floor` wall a 500 000-character tool result
        // produced at a 1M window.
        let cost = (render_content(&message.content).chars().count() as u64).min(row_chars) + 64;
        if used.saturating_add(cost) > budget {
            break;
        }
        // `G9`/`m02876`: a fold may not take the projection below what the policy
        // protects. The floor is the protected recent tail plus the smallest span
        // the policy will cover, so a span whose release would cross it is cut
        // here rather than folded: a dispatch far under the floor was the 5 630
        // daemon-token request the replay produced, and no summary is worth a
        // projection that has thrown away history the caller asked to keep.
        let release = budget::estimate_tokens(stored_text(&message.content));
        if released.saturating_add(release) > release_cap {
            break;
        }
        used += cost;
        released += release;
        fits += 1;
    }
    covered.truncate(fits);
    while covered.len() >= min_covered {
        if whole_groups(&host.history, &covered) && span_foldable_rows(host, &covered) {
            return Some(covered);
        }
        covered.pop();
    }
    None
}

fn next_span(
    host: &DurableHost,
    view: &RenderView,
    keep: usize,
    names: &[String],
    withheld: &BTreeSet<MsgId>,
    min_covered: usize,
    prompt_chars: u64,
    floor: u64,
    row_chars: u64,
    release_cap: u64,
    shared: bool,
) -> Option<Span> {
    // The run below the floor is kept, not forgotten: if no run clears it, the
    // caller has to say *why* this turn made no fold. "No span" would name a
    // history with nothing foldable in it, and this one has rows to fold — the
    // gates only refused their size.
    let mut under = None;
    if let Some(candidate) = policy::next_fold(&host.history, view, keep) {
        // A row the host gave no id cannot be named in the projection, so the
        // shim cannot be told to drop it: covering it would leave its text
        // verbatim *and* inside the summary. Such a row is a barrier, never a
        // fold member.
        // A span may also not carry part of a group. The kernel refuses a range
        // that cuts one, and a proposal it must refuse is a model call spent on
        // nothing. `policy::next_fold` now applies that rule itself (every touched
        // group lies wholly inside the span, and the span may not step over a row
        // the projection omits), but the guard is kept here so the invariant holds
        // for every span this module builds: `run_span` trims its own rows and
        // never goes through the policy.
        let foldable = candidate.covered.iter().all(|id| named(names, host, *id))
            && whole_groups(&host.history, &candidate.covered)
            // A row the row model will not let go is a wall in a policy span too.
            // The policy reads history and accounting, not bytes, so an unsettled
            // or opaque row could still be inside the span it proposes.
            && span_foldable_rows(host, &candidate.covered)
            // A fold covers plain rows, so a prefix that reaches rows already
            // inside a block cannot be committed as a message range: the
            // projection would name the same row twice. A standing block is
            // merged as a whole (`adjacent_same_tier`), never folded.
            && candidate.covered.iter().all(|id| {
                !matches!(host.kernel.state().accounting.get(id), Some(seen) if seen.cover.is_some())
            })
            // A withheld row is one the shim has been told is gone while the
            // kernel still renders it. A span that covered it would make a
            // summary name a row the report refuses, and the obligation outlives
            // the window that caused it — so the row is a wall here too.
            && candidate.covered.iter().all(|id| !withheld.contains(id));
        if foldable {
            if let RangePoint::Msg(_) = candidate.end {
                // The policy's own minimum is two rows; a settings file may ask for
                // more, and a span below the floor is left for a later turn rather
                // than summarised for nothing.
                if let Some(covered) = fit_span(host, candidate.covered, prompt_chars, min_covered, row_chars, release_cap) {
                    if span_release(view, &covered, shared) >= floor {
                        return Some(Span { covered });
                    }
                    under = Some(Span { covered });
                }
            }
        }
    }
    // A run that starts after a standing block becomes its own leaf, so blocks
    // accumulate as bounded leaves instead of every fold swallowing the one
    // before it. Merging them is the rollup's job, and it costs one summary of
    // summaries rather than a second read of the rows.
    run_span(host, view, keep, names, withheld, min_covered, prompt_chars, floor, row_chars, release_cap, shared).or(under)
}

/// What a span would release if it were folded: the gross projection tokens its
/// rows carry today.
///
/// This is the quantity the eligibility gates measure (`plan.replaces` sums the
/// same slots for a fold), and the span search has to judge a run by it or the
/// two disagree: a run that cannot clear the floor would be planned, priced and
/// refused after a turn's work, and the next turn would plan the same run again.
fn span_release(view: &RenderView, covered: &[MsgId], shared: bool) -> u64 {
    let covered: BTreeSet<MsgId> = covered.iter().copied().collect();
    view.slots
        .iter()
        .filter(|slot| matches!(slot, RenderSlot::Message { msg } if covered.contains(&msg.id)))
        .map(|slot| slot_tokens(slot, shared))
        .sum()
}

/// The rows a handle resolves against: the live history.
///
/// `report()` lists, names and prices the projection from these same rows, so
/// every handle it shows is one retrieval can answer. The committed binding is
/// the journal's record of the history as of the last commit, and a sync that
/// stays within budget commits nothing, so the binding stands still while
/// appends pile up behind it. A verb that read the binding could not reach a
/// row the projection was showing: search answered `matches: []` and expand
/// called `row:<n>` "no longer available" for every row added after the first
/// sync of a session (DEFECT-2026-11-14-retrieval-scope).
///
/// The binding keeps its own job — the journal, replay and lineage — and a row
/// the host's compaction stopped sending is gone from the live history too, so
/// it keeps answering `no longer available`.
fn live_rows(host: &DurableHost) -> &[Message] {
    host.history.items()
}

/// Whether the conversation shows this row now: no active summary stands for it and no
/// withholding removed it from the projection. A row a summary covers but that the
/// projection still prints verbatim (`retain`) is shown, so it stays searchable.
fn shown_now(state: &folder_core::kernel::State, id: MsgId, withheld: &BTreeSet<MsgId>) -> bool {
    if withheld.contains(&id) {
        return false;
    }
    match state.accounting.get(&id) {
        Some(seen) if !seen.retain => !seen.cover.is_some_and(|cover| state.blocks.get(&cover).is_some_and(|block| block.is_active())),
        _ => true,
    }
}

/// A row id a request names, read as a string. Absent or null is no bound. A value
/// that is not a non-empty string is refused, since no row can carry it.
fn optional_row_id(req: &serde_json::Value, key: &str) -> Result<Option<String>, Failure> {
    match req.get(key) {
        None | Some(serde_json::Value::Null) => Ok(None),
        Some(serde_json::Value::String(text)) if !text.is_empty() => Ok(Some(text.clone())),
        Some(_) => Err(Failure::new("bad_request", &format!("{key} must be a non-empty row id"))),
    }
}

/// The rows a block covers, in sequence order: the sequence number, the host row id and
/// the rendered text, as the projection renders them. "Covers" is the accounting record
/// `expand` reads for a whole block, so a range and a full read select the same rows.
fn covered_rows(host: &DurableHost, block: BlockId) -> Vec<(u64, String, String)> {
    let state = host.kernel.state();
    live_rows(host)
        .iter()
        .filter(|item| state.accounting.get(&item.id).is_some_and(|seen| seen.cover == Some(block)))
        .map(|item| (item.seq.0, id_of(&item.content), render_content(&item.content)))
        .collect()
}

/// First and last covered row of every block that covers any, in one pass over the
/// history. Each entry is `(first seq, first id, last seq, last id)`. Ids only, so the
/// status reply does not render any row.
fn covered_extents(host: &DurableHost) -> BTreeMap<BlockId, (u64, String, u64, String)> {
    let state = host.kernel.state();
    let mut extents: BTreeMap<BlockId, (u64, String, u64, String)> = BTreeMap::new();
    for item in live_rows(host) {
        let Some(cover) = state.accounting.get(&item.id).and_then(|seen| seen.cover) else {
            continue;
        };
        let id = id_of(&item.content);
        let seq = item.seq.0;
        extents
            .entry(cover)
            .and_modify(|extent| {
                extent.2 = seq;
                extent.3 = id.clone();
            })
            .or_insert((seq, id.clone(), seq, id));
    }
    extents
}

/// The active blocks as an unknown-handle refusal lists them, at most twenty. A block
/// with no covered row has no range to name and is left out.
fn active_blocks_for(host: &DurableHost) -> String {
    let state = host.kernel.state();
    let extents = covered_extents(host);
    let blocks: Vec<(u64, u8, u64, u64, String)> = state
        .blocks
        .values()
        .filter(|block| block.is_active())
        .filter_map(|block| {
            extents.get(&block.id).map(|(first, _, last, _)| {
                (block.id.0, block.tier, *first, *last, block_title::block_title(&block.summary))
            })
        })
        .collect();
    expand_range::active_blocks_line(&blocks, 20)
}

/// Whether the projection can name this row.
///
/// An empty id is what the host leaves on a notice, a checkpoint or a lowered
/// payload: the row exists in the history but no entry can address it. Anything
/// that removes text from the request has to be able to name what it removes,
/// so these rows are only ever carried.
fn named(names: &[String], host: &DurableHost, msg: MsgId) -> bool {
    host.history
        .position(msg)
        .and_then(|position| names.get(position))
        .map(|name| !name.is_empty())
        .unwrap_or(false)
}

/// Whether a row may stand inside a fold at all.
///
/// An unsettled row — one whose tool part is still `streaming` or `running` — is
/// a promise the host has not kept: its output may still be written, so a summary
/// must never stand for it. An opaque row is one this model cannot read, and a row
/// it cannot read it cannot safely fold. Both are walls: a run never spans one and
/// the span never covers one.
///
/// A legacy split half is *not* a wall, because a call and its result may still be
/// folded together; `span_foldable` is the rule that decides that.
fn row_wall(host: &DurableHost, msg: MsgId) -> bool {
    host.history
        .get(msg)
        .and_then(|message| parse_raw(stored_text(&message.content)))
        .map(|raw| {
            let class = rows::classify(&raw);
            // One row rule for both paths (R29): an opaque row is a barrier just
            // as an unsettled one is — the daemon cannot read it, so it is never
            // covered by a model summary and never digested. A legacy half is
            // left to the pairing check rather than called a wall.
            !class.foldable() && !class.is_legacy_half()
        })
        // Bytes that do not parse are a row this model cannot read.
        .unwrap_or(true)
}

/// Whether the whole span may be folded: every row readable and settled, and every
/// split exchange inside it with both halves.
fn span_foldable_rows(host: &DurableHost, ids: &[MsgId]) -> bool {
    let mut parsed = Vec::with_capacity(ids.len());
    for id in ids {
        let Some(message) = host.history.get(*id) else {
            return false;
        };
        let Some(raw) = parse_raw(stored_text(&message.content)) else {
            return false;
        };
        parsed.push(raw);
    }
    let classified: Vec<rows::Classified> = parsed.iter().map(rows::classify).collect();
    let borrowed: Vec<&rows::Classified> = classified.iter().collect();
    rows::span_foldable(&borrowed)
}

/// The oldest run of plain messages that lies wholly outside the kept tail.
///
/// A run is bounded by two summaries or by the tail, which is exactly the shape
/// the kernel can replace with one block without disturbing either neighbour.
/// The run is trimmed by `whole_run` so it never cuts a group: a tool call and
/// its result are one indivisible exchange, and summarising the call while the
/// result stays verbatim loses the pair the model needs to interpret both. The
/// test is against every member of every group the run touches, not only its
/// last row, because an exchange is not always contiguous.
/// Whether an unnamed row may stand inside the run that ends at `index`.
///
/// A lowered tool result arrives on its own message with no host id. The caller
/// re-inserts such a row verbatim, *except* when the summary that replaces the
/// request already covers the row that stated the call (the shim drops a result
/// whose owner it can no longer see). So an unnamed row is foldable exactly when
/// a named member of its own group sits inside the same run and the summary will
/// therefore stand for the call it answers. A row nothing pairs — or whose call
/// the run does not reach — stays a barrier: covering it would leave its text in
/// the request *and* inside the checkpoint (R3's "dispatched verbatim and also
/// inside a checkpoint", `checks/projection.ts` section 8).
fn paired(
    history: &History,
    view: &RenderView,
    start: usize,
    index: usize,
    names: &[String],
    id: MsgId,
) -> bool {
    let Some(group) = history.get(id).and_then(|message| message.group) else {
        return false;
    };
    history.members(group).iter().any(|member| {
        member.id != id
            && history
                .position(member.id)
                .and_then(|position| names.get(position))
                .map(|name| !name.is_empty())
                .unwrap_or(false)
            && view.slots[start..index]
                .iter()
                .any(|slot| matches!(slot, RenderSlot::Message { msg } if msg.id == member.id))
    })
}

fn run_span(
    host: &DurableHost,
    view: &RenderView,
    keep: usize,
    names: &[String],
    withheld: &BTreeSet<MsgId>,
    min_covered: usize,
    prompt_chars: u64,
    floor: u64,
    row_chars: u64,
    release_cap: u64,
    shared: bool,
) -> Option<Span> {
    let end_index = view.slots.len().checked_sub(keep)?;
    let mut index = 0usize;
    // The first run that is eligible but too small. Kept rather than dropped so a
    // history whose every run is small is reported as "under the floor" (the
    // gates' own reason) instead of "nothing to fold", which is false.
    let mut under: Option<Span> = None;
    while index < end_index {
        let RenderSlot::Message { msg } = &view.slots[index] else {
            index += 1;
            continue;
        };
        // An unnamed row cannot be removed from the request, so it is a wall: a
        // run never spans one, and it is not a run of its own either. A withheld
        // row is a wall for the same reason from the other side: it is not in the
        // request at all, so a summary standing over it would name a row the
        // report refuses to cover.
        if !named(names, host, msg.id) || withheld.contains(&msg.id) || row_wall(host, msg.id) {
            index += 1;
            continue;
        }
        let start = index;
        while index < end_index {
            let RenderSlot::Message { msg } = &view.slots[index] else { break };
            // A row with no host id may sit *inside* a run only when something
            // names it — a lowered tool result arrives on its own message with no
            // id and is paired by its tool call, which a run covers by name, and
            // that row is the bulk of what the exchange costs. A row nothing pairs
            // and nothing names is a barrier: it is carried verbatim because the
            // host cannot address it, so a summary standing over it would leave its
            // text in the request *and* inside the checkpoint (`checks/projection.ts`
            // section 8, and the `row(s) dispatched verbatim and also inside a
            // checkpoint` class R3 forbids). Such a run stops in front of it.
            if withheld.contains(&msg.id) || row_wall(host, msg.id) {
                break;
            }
            if !named(names, host, msg.id) && !paired(&host.history, view, start, index, names, msg.id) {
                break;
            }
            index += 1;
        }
        let run = &view.slots[start..index];
        let take = whole_run(&host.history, run);
        if take < min_covered {
            continue;
        }
        let mut covered = Vec::with_capacity(take);
        let mut end = None;
        for slot in &run[..take] {
            let RenderSlot::Message { msg } = slot else { break };
            covered.push(msg.id);
            end = Some(msg.clone());
        }
        if end.is_none() {
            continue;
        }
        // A half of a split exchange may be folded only with its partner in the
        // same span; `whole_run` trims at group boundaries, not at pairing.
        if !span_foldable_rows(host, &covered) {
            continue;
        }
        // A run longer than the summariser prompt is cut to its oldest rows: a
        // fold that cannot be handed over is not a fold, and a shorter one still
        // releases the head of the conversation.
        if let Some(covered) = fit_span(host, covered, prompt_chars, min_covered, row_chars, release_cap) {
            let release = span_release(view, &covered, shared);
            if release >= floor {
                return Some(Span { covered });
            }
            // Too small to clear the gates' floor: the search goes on, because a
            // larger run further along the history is a fold this turn can still
            // make. Returning this one now would spend the turn planning a
            // refusal and then plan the same run again next turn — the loop the
            // investigation measured at 85 consecutive declines.
            if under.is_none() {
                under = Some(Span { covered });
            }
        }
    }
    under
}

/// How much of a run can be folded without cutting a group.
///
/// The rule is the kernel's (`RangeError::BoundarySplitsGroup`): every member of
/// every group the span touches must lie inside it. Checking the span's last row
/// alone is not that rule, because an exchange is not always contiguous — a row
/// that joins two exchanges, a result that arrived after other rows, or a wall
/// the run may not cross leaves a member inside the run whose partner stands
/// beyond it. Such a span would be refused after the model had already answered
/// it, and the next sync would propose it again. Giving up rows from the end
/// until the run is whole keeps the span one unbroken run and never cuts an
/// exchange in two; a run with fewer than two whole rows is not foldable here.
///
/// A run of one row is returned as it is and never proposed: `run_span` asks for
/// at least two rows, so a single-row result only ever means "no span here". That
/// row is still checked by nothing beyond its own group being complete, which is
/// exactly right for a span that is never offered.
fn whole_run(history: &History, run: &[RenderSlot]) -> usize {
    let mut take = run.len();
    while take > 1 {
        let covered: Vec<MsgId> = run[..take]
            .iter()
            .filter_map(|slot| match slot {
                RenderSlot::Message { msg } => Some(msg.id),
                RenderSlot::Summary { .. } => None,
            })
            .collect();
        if whole_groups(history, &covered) {
            break;
        }
        take -= 1;
    }
    take
}

/// Whether every group the span touches lies wholly inside it.
///
/// A group is atomic: a span that carries one member and leaves another outside
/// would let the projection show half an exchange, so the kernel refuses the
/// range. Every span builder asks this before offering the span, and the answer
/// covers members on both sides — one that precedes the span as well as one that
/// follows it.
fn whole_groups(history: &History, covered: &[MsgId]) -> bool {
    let inside: HashSet<MsgId> = covered.iter().copied().collect();
    covered.iter().all(|id| match history.get(*id).and_then(|message| message.group) {
        None => true,
        Some(group) => history.members(group).iter().all(|member| inside.contains(&member.id)),
    })
}

/// Whether a reader would say a unit ends before this row.
///
/// The preferred ends are the rows' own: a turn begins at a `user` row, and the
/// lifecycle rows the host writes — an idle, a switch of agent, model or location,
/// a compaction — mark boundaries no model output can create. Nothing else is
/// preferred, and preference only ever chooses among the legal boundaries: it
/// cannot open a group, reach into the protected tail or cross a wall, because
/// those boundaries are already outside the span.
fn starts_unit(host: &DurableHost, msg: MsgId) -> bool {
    let Some(message) = host.history.get(msg) else {
        return false;
    };
    matches!(
        kind_of(&message.content).as_str(),
        "user" | "idle" | "agent-switched" | "model-switched" | "location-switched" | "compaction"
    )
}

/// Whether to spend a crossing on one unit of a cut span instead of on all of them.
///
/// The proposal's comparison needs an unbatched incremental arm: the same cut
/// policy with one checkpoint asked for per request, which is the shape the freeze
/// already has minus the cutting. It is a process switch and not a settings field
/// because no deployment should ship it — a policy that cuts the span and then
/// declines to batch is a combination the settings file has no name for, and
/// giving it one would invite it. It is a build switch, not a runtime switch: only
/// a build made with `--features one-unit` contains the arm at all, and a default
/// build compiles this to `false` without ever reading the environment, so a
/// shipped binary cannot be asked for it even by accident.
///
/// It acts where the plan is made (`plan_for`): the arm narrows the fold's span to
/// the unit it spends, so the prompt, the floor, the refusal record and the commit's
/// exact partition all name that unit's rows. Truncating the units afterwards would
/// leave the plan naming the whole span — a proposal that offers one set of rows and
/// commits another, which `partition_defect` refuses.
///
/// ```text
/// cargo build --features one-unit                        # the measurement build
/// strings target/debug/folder-oc2d | grep FOLDER_OC2_ONE_UNIT  # empty for a default build
/// env FOLDER_OC2_ONE_UNIT=1 target/debug/folder-oc2d …          # the arm itself
/// ```
#[cfg(feature = "one-unit")]
fn one_unit_only() -> bool {
    static ONE: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *ONE.get_or_init(|| former::var("FOLDER_OC2_ONE_UNIT", "ACP_OC2_ONE_UNIT").map(|value| value != "0").unwrap_or(false))
}

/// The default build has no such arm: the crossing always spends every unit the
/// span cuts into, which is the shape this daemon ships.
#[cfg(not(feature = "one-unit"))]
fn one_unit_only() -> bool {
    false
}

/// The ask each unit of a batch carries out of the one ask shared between them.
///
/// `summary_max_tokens` is what one model call is asked to write, and a batch is one
/// call, so the units divide it in proportion to what they replace — three 8k units
/// are asked for about 1 333 tokens each rather than 4 000 each. Two floors then pull
/// against that: a share never rounds down to nothing, because a unit with no room to
/// write in is not a unit, and no share ever exceeds the ceiling that a fold of the
/// unit's own rows would carry, so a batch can never commit text a single fold of the
/// same rows would have been refused for. Either floor can push the sum off `total`,
/// so a surplus comes off the largest asks first and a remainder goes out one token at
/// a time in section order. The sum of the parts has to be the number the prompt
/// states, or the ask is not shared at all.
///
/// The caller's half of the contract: `total` is at least the number of units and at
/// most the sum of their ceilings — [`Session::batch`] gives up on batching otherwise
/// — so trimming always stops above one token and the remainder always finds room.
fn share_asks(replaced: &[u64], ceilings: &[u64], total: u64) -> Vec<u64> {
    debug_assert_eq!(replaced.len(), ceilings.len());
    debug_assert!(total >= replaced.len() as u64);
    let all: u64 = replaced.iter().copied().sum();
    let mut asks: Vec<u64> = replaced
        .iter()
        .map(|unit| if all == 0 { 1 } else { (total.saturating_mul(*unit) / all).max(1) })
        .collect();
    for (ask, ceiling) in asks.iter_mut().zip(ceilings) {
        *ask = (*ask).min(*ceiling);
    }
    let mut over = asks.iter().copied().sum::<u64>().saturating_sub(total);
    while over > 0 {
        let largest = asks.iter().enumerate().filter(|(_, ask)| **ask > 1).max_by_key(|(_, ask)| **ask);
        let Some((index, _)) = largest else {
            break;
        };
        asks[index] -= 1;
        over -= 1;
    }
    let mut left = total.saturating_sub(asks.iter().copied().sum::<u64>());
    while left > 0 {
        let mut placed = false;
        for (index, ask) in asks.iter_mut().enumerate() {
            if left == 0 {
                break;
            }
            if *ask < ceilings[index] {
                *ask += 1;
                left -= 1;
                placed = true;
            }
        }
        if !placed {
            break;
        }
    }
    asks
}

/// Tokens one span of rows would take out of the projection: what a fold stands
/// for. The same sum [`Plan::replaces`] takes for a whole fold, so a unit's bound
/// is a function of the rows the unit itself covers.
fn covered_replaces(view: &RenderView, covered: &[MsgId], shared: bool) -> u64 {
    let inside: HashSet<MsgId> = covered.iter().copied().collect();
    view.slots
        .iter()
        .filter(|slot| match slot {
            RenderSlot::Message { msg } => inside.contains(&msg.id),
            RenderSlot::Summary { .. } => false,
        })
        .map(|slot| slot_tokens(slot, shared))
        .fold(0u64, u64::saturating_add)
}

/// Cut a selected span into consecutive units of about `target` tokens each.
///
/// A boundary is legal only where every tool group it touches lies wholly on one
/// side, so a cut can never separate a call from its result and no row is dropped:
/// the units are contiguous, in order, cover the span exactly once, and each is a
/// whole number of groups. Among the legal boundaries the search takes the first
/// that reaches `target`, and then extends the unit to the next turn or lifecycle
/// row when one lies within twice the target — so a unit ends where a reader would
/// say the exchange ended, never earlier than the target and never later than twice
/// it unless the rows are that coarse. Snapping at half the target was the shape
/// this replaced: it cut a span of 23 480 tokens into six units at an 8 000 target
/// where three was the honest count, and doubled the summary mass the frontier then
/// had to carry.
///
/// A row larger than `target` becomes a unit of its own, which is the only honest
/// answer: the row cannot be split, and a unit that swallowed it whole would be as
/// large as the span this change exists to stop producing.
///
/// A one-row span, or a policy with `span_target_tokens` zero, yields the span
/// unchanged. The batched shape has to reduce to the unbatched one, or the two
/// arms of a comparison are not running the same code.
fn cut_span(
    host: &DurableHost,
    view: &RenderView,
    span: &Span,
    target: u64,
    shared: bool,
) -> Vec<Span> {
    if target == 0 || span.covered.len() < 2 {
        return vec![span.clone()];
    }
    let costs: HashMap<MsgId, u64> = view
        .slots
        .iter()
        .filter_map(|slot| match slot {
            RenderSlot::Message { msg } => Some((msg.id, slot_tokens(slot, shared))),
            RenderSlot::Summary { .. } => None,
        })
        .collect();
    let cost = |index: usize| costs.get(&span.covered[index]).copied().unwrap_or(0);
    let twice = target.saturating_mul(2);
    let mut units = Vec::new();
    let mut start = 0usize;
    while start < span.covered.len() {
        let mut cut = span.covered.len() - 1;
        let mut used = cost(start);
        let mut index = start;
        let mut reached = None;
        while index + 1 < span.covered.len() {
            if whole_groups(&host.history, &span.covered[start..=index]) && used >= target {
                reached = Some(index);
                break;
            }
            index += 1;
            used = used.saturating_add(cost(index));
        }
        if let Some(at) = reached {
            // The unit has covered its target at `at`. A reader would rather see it
            // end where the exchange did, so it runs on to the first row that starts
            // one — provided that row still lies within twice the target. Past that
            // the rows are simply coarse and the target wins.
            cut = at;
            let mut scan = at;
            let mut spent = used;
            while scan + 1 < span.covered.len() && spent <= twice {
                if whole_groups(&host.history, &span.covered[start..=scan])
                    && starts_unit(host, span.covered[scan + 1])
                {
                    cut = scan;
                    break;
                }
                scan += 1;
                spent = spent.saturating_add(cost(scan));
            }
        }
        units.push(Span { covered: span.covered[start..=cut].to_vec() });
        start = cut + 1;
    }
    units
}

/// Whether a batch's units name the span's rows exactly once each.
///
/// The kernel refuses overlapping ranges but permits a gap between them, so an exact
/// partition is not something it checks for this daemon: it is the promise the prompt
/// made, and a unit that omits a row or covers one twice would commit something other
/// than what was asked for. `cut_span` produces a partition by construction; this is
/// the check that a defect there is refused rather than narrowed into a smaller commit.
fn partition_defect(units: &[Unit], span: &Span) -> Option<&'static str> {
    let named: BTreeSet<MsgId> =
        units.iter().flat_map(|unit| unit.covered.iter().copied()).collect();
    if named != span.covered.iter().copied().collect::<BTreeSet<MsgId>>() {
        return Some(
            "the units do not name the span's rows exactly once each, so the proposal would commit rows the prompt did not offer",
        );
    }
    let rows: usize = units.iter().map(|unit| unit.covered.len()).sum();
    if rows != span.covered.len() {
        return Some(
            "the units name some of the span's rows twice, so the proposal would commit fewer rows than it says",
        );
    }
    None
}

/// Tokens the model reads for this projection.
///
/// A message slot is billed from the row as it is stored, and a summary slot from
/// its summary alone. Nothing is re-rendered for the count and nothing is clipped:
/// the display caps exist for readers, and a budget built on them would call a
/// request `safe` that the provider refuses.
///
/// `shared` is the policy's `shared_guidance`: at 1 the projection carries the guide
/// element once, outside every block, and it is charged here — the one place that
/// sees the whole projection.
fn view_tokens(view: &RenderView, shared: bool) -> u64 {
    let total: u64 = view.slots.iter().map(|slot| slot_tokens(slot, shared)).sum();
    if shared && view.slots.iter().any(|slot| matches!(slot, RenderSlot::Summary { .. })) {
        total + guidance_tokens()
    } else {
        total
    }
}

/// The checkpoint text the shim renders and the daemon prices, from one file.
///
/// `protocol/checkpoint-envelope.txt` is the single definition: the four head lines
/// that name the handle and say the record is historical context rather than
/// instructions, then the five lines that say how to read it back with `fold_expand`.
/// `plugin/checkpoint-text.ts` is generated from the same file and
/// `checks/envelope-parity.ts` fails when either side drifts from it, so the two
/// renderers and this price cannot disagree about a character.
///
/// The daemon never writes this text into a request — only the shim renders a
/// projection — but it bills the bytes the shim writes, so it has to price the same
/// characters. A copy that went out of step is how every standing block came to be
/// billed 334 characters where the shim wrote 753: 419 characters, 105 tokens, short
/// of what the host actually paid for it.
const CHECKPOINT_TEXT: &str = include_str!("../../protocol/checkpoint-envelope.txt");

/// The head template (literal `{handle}`) and the guidance, split at the fourth newline.
///
/// The file states the head first and the guidance second with nothing between
/// them, because that is the order and the separator the shipped envelope uses:
/// the guidance follows the head's last line with a single newline.
fn checkpoint_text() -> (&'static str, &'static str) {
    let text: &'static str = CHECKPOINT_TEXT;
    let mut seen = 0usize;
    for (index, character) in text.char_indices() {
        if character == '\n' {
            seen += 1;
            if seen == 4 {
                return (&text[..index], &text[index + 1..]);
            }
        }
    }
    panic!("protocol/checkpoint-envelope.txt states four head lines before the guidance");
}

/// The notice a block carries: the head alone when the guidance is shared, the head
/// and the guidance together when it is not.
fn checkpoint_notice(handle: &str, shared: bool) -> String {
    let (head, guidance) = checkpoint_text();
    let head = head.replace("{handle}", handle);
    if shared {
        head
    } else {
        format!("{head}\n{guidance}")
    }
}

/// The element that carries the guidance once per projection, outside every block.
fn checkpoint_guide() -> String {
    format!(
        "<conversation-checkpoint-guide source=\"acp-oc2\">\n{}\n</conversation-checkpoint-guide>",
        checkpoint_text().1
    )
}

/// What the guide element costs the request, once per projection that shows a block.
///
/// The shim counts it as one more rendered entry; the daemon has no entry to walk,
/// so it prices the characters here. It is charged once, never per block: the same
/// guidance inside every envelope is what `shared` moves out.
fn guidance_tokens() -> u64 {
    (checkpoint_guide().chars().count() as u64).div_ceil(budget::CHARS_PER_TOKEN)
}

/// The bytes the shim wraps a summary block in before the host reads it.
///
/// An open tag naming the handle, the notice, and a closing tag, joined by
/// newlines. The daemon and the shim must not bill the same bytes twice
/// (`PROTOCOL-V2.md:122`), so the shim subtracts nothing and the daemon counts the
/// envelope itself: a summary is read by the model as the envelope plus the body,
/// not as the body alone.
fn envelope_chars(handle: &str, shared: bool) -> u64 {
    let open = format!("<conversation-checkpoint source=\"acp-oc2\" handle=\"{handle}\">");
    let notice = checkpoint_notice(handle, shared);
    let close = "</conversation-checkpoint>";
    let overhead = format!("{open}\n{notice}\n\n{close}");
    overhead.chars().count() as u64
}

/// The envelope `plugin/projection.ts` writes, for the parity fixture.
///
/// `checks/fixtures/envelope/parity.json` holds whole rendered strings captured from
/// the shim; this reproduces them from the same file the shim generated its text
/// from, so a renderer and the price cannot drift apart unnoticed.
#[cfg(test)]
fn render_envelope(handle: &str, body: &str, account: Option<&str>, shared: bool) -> String {
    let open = format!("<conversation-checkpoint source=\"acp-oc2\" handle=\"{handle}\">");
    let notice = checkpoint_notice(handle, shared);
    let line = match account {
        Some(text) if !text.is_empty() => format!("{text}\n"),
        _ => String::new(),
    };
    let body = neutralise_checkpoint_delimiters(body.trim());
    format!("{open}\n{notice}\n{line}{body}\n</conversation-checkpoint>")
}

/// The shim's own escaping: a body may not open or close a checkpoint element.
///
/// `plugin/projection.ts` matches `/<(\s*\/?\s*conversation\s*-?\s*checkpoint)/i`
/// and puts a zero-width space after the `<`, which is a prefix match — a body that
/// opens a `-guide` element is neutralised by the same rule. This repeats it for the
/// fixture, so the parity check compares escaping and not only layout.
#[cfg(test)]
fn neutralise_checkpoint_delimiters(body: &str) -> String {
    let lower = body.to_ascii_lowercase();
    let mut out = String::with_capacity(body.len() + 8);
    let mut index = 0usize;
    while index < body.len() {
        if lower.as_bytes()[index] == b'<' {
            if let Some(end) = checkpoint_prefix_end(&lower, index + 1) {
                out.push('<');
                out.push('\u{200b}');
                out.push_str(&body[index + 1..end]);
                index = end;
                continue;
            }
        }
        let character = body[index..].chars().next().expect("index is a character boundary");
        out.push(character);
        index += character.len_utf8();
    }
    out
}

/// The end of a `<`-relative delimiter prefix when one starts at `from`.
///
/// The same optional whitespace and slash the shim's expression allows, so
/// `</ conversation -checkpoint>` in a body is escaped exactly as the shim escapes it.
#[cfg(test)]
fn checkpoint_prefix_end(lower: &str, from: usize) -> Option<usize> {
    let bytes = lower.as_bytes();
    let space = |at: &mut usize| {
        while *at < bytes.len() && (bytes[*at] as char).is_ascii_whitespace() {
            *at += 1;
        }
    };
    let mut at = from;
    space(&mut at);
    if at < bytes.len() && bytes[at] == b'/' {
        at += 1;
    }
    space(&mut at);
    if !lower[at..].starts_with("conversation") {
        return None;
    }
    at += "conversation".len();
    space(&mut at);
    if at < bytes.len() && bytes[at] == b'-' {
        at += 1;
    }
    space(&mut at);
    lower[at..].starts_with("checkpoint").then(|| at + "checkpoint".len())
}

/// What a summary block costs the request: its envelope plus its body.
fn summary_tokens(block: BlockId, summary: &str, shared: bool) -> u64 {
    let handle = format!("blk:{}", block.0);
    let chars = summary.chars().count() as u64 + envelope_chars(&handle, shared);
    chars.div_ceil(budget::CHARS_PER_TOKEN)
}

/// One item of the request, after coverage has decided how it is shown.
///
/// The kernel names the rendering, and the kernel is right to: a rendering is what
/// the history says. A section is not a function of the history — it is a function
/// of what the model can still see, which the daemon works out from the rendering
/// it is about to send. The sectioned sequence is therefore a second type over the
/// kernel's, and every consumer that decides what the request contains takes this
/// one: `projection_entries` names the items and the helpers below price them, so
/// a further representation is a compile error in both places rather than a row
/// that goes unnamed or a text that goes unbilled.
enum Presented<'a> {
    /// A stored row, sent as its own text.
    Message { msg: MsgId, content: &'a str },
    /// A stored row, sent as the section standing in for it: the lines the model
    /// can still see are named by handle and only the rest is carried.
    Section { msg: MsgId, section: &'a section::Section },
    /// A folded block, sent as its summary.
    Summary { block: BlockId, summary: &'a str, covers: &'a [MsgId], at: Seq },
}

/// A slot is the kernel's rendering of what it saw, so it is a `Presented` item
/// with the section case unused: the kernel keeps no coverage index, and a view it
/// issued was never sectioned. `block.anchor` is the order token the block renders
/// at, the same token `Rendered::Summary.at` carries.
impl<'a> From<&'a RenderSlot> for Presented<'a> {
    fn from(slot: &'a RenderSlot) -> Presented<'a> {
        match slot {
            RenderSlot::Message { msg } => {
                Presented::Message { msg: msg.id, content: msg.content.as_str() }
            }
            RenderSlot::Summary { block, summary, covers } => Presented::Summary {
                block: block.block,
                summary: summary.as_str(),
                covers: covers.as_slice(),
                at: block.anchor,
            },
        }
    }
}

/// The rendering with its sections in place: the two halves of the request's
/// text, zipped back into one sequence. `shown` is indexed by rendering position,
/// so the two lists cannot drift.
fn presented_from<'a>(rendered: &'a [Rendered], shown: &'a [Option<section::Section>]) -> Vec<Presented<'a>> {
    let mut presented = Vec::with_capacity(rendered.len());
    for (item, shown) in rendered.iter().zip(shown.iter()) {
        presented.push(match item {
            Rendered::Message { msg, content, .. } => match shown {
                Some(section) => Presented::Section { msg: *msg, section },
                None => Presented::Message { msg: *msg, content },
            },
            Rendered::Summary { block, summary, covers, at, .. } => Presented::Summary {
                block: *block,
                summary,
                covers,
                at: *at,
            },
        });
    }
    presented
}

/// What the presented items cost the request: one sum over the texts the model is
/// actually sent.
///
/// A section is billed as its own text. The row it stands in for is not sent, so
/// charging the row would price a request that is not made — and the whole point
/// of the representation is that the section is strictly shorter than the row.
fn presented_tokens(presented: &[Presented], shared: bool) -> u64 {
    presented
        .iter()
        .map(|item| match item {
            Presented::Message { content, .. } => budget::estimate_tokens(stored_text(content)),
            Presented::Section { section, .. } => budget::estimate_tokens(&section.text),
            Presented::Summary { block, summary, .. } => summary_tokens(*block, summary, shared),
        })
        .sum()
}

/// The same sum as `view_tokens`, taken from the sequence the request is built
/// from.
///
/// `Kernel::render` walks the committed state and returns the sequence; it issues
/// no view, so nothing is retained for a measurement. The report is a report: it
/// prices the projection it is about to describe and hands back no reference the
/// kernel would have to keep, which is one less thing that has to survive a
/// restart and one less place the durable store can grow.
fn rendered_tokens(presented: &[Presented], shared: bool) -> u64 {
    let total = presented_tokens(presented, shared);
    if shared && presented.iter().any(|item| matches!(item, Presented::Summary { .. })) {
        // The guide is one element of the projection, not of any block: it is
        // charged once here, where the whole sequence is in hand, and never in
        // `slot_tokens` or its callers.
        total + guidance_tokens()
    } else {
        total
    }
}

/// What the rows this history withholds would have cost, from the same sequence.
fn rendered_withheld_tokens(presented: &[Presented], withheld: &BTreeSet<MsgId>) -> u64 {
    presented
        .iter()
        .filter(|item| matches!(item, Presented::Message { msg, .. } if withheld.contains(msg)))
        .map(|item| match item {
            Presented::Message { content, .. } => budget::estimate_tokens(stored_text(content)),
            // A withheld row is never sectioned — nothing the model cannot see can
            // confirm a line for a later read — so these arms price nothing.
            Presented::Section { .. } | Presented::Summary { .. } => 0,
        })
        .sum()
}

/// The tokens one turn reports: what the sequence prices, less the rows this
/// history promised not to send.
///
/// This is the one aggregation the daemon publishes as `tokens`, and the one the
/// budget question is asked of. Everything it bills comes from the sequence; a
/// projection entry that is not a history row is priced by the same helpers but
/// added here, so the reported number and the sent request stay one sum.
fn reported_tokens(presented: &[Presented], withheld: &BTreeSet<MsgId>, shared: bool) -> u64 {
    rendered_tokens(presented, shared).saturating_sub(rendered_withheld_tokens(presented, withheld))
}

/// What the caller's augmentation costs the request.
///
/// Priced by the same primitive the rows are — `budget::estimate_tokens`, four
/// characters to a token — because it is one row of the same request. There is no
/// second basis and no envelope: an augmentation entry is placed as an ordinary
/// `user` message with nothing framing it, so its text is the whole of what the
/// model reads.
fn augmentation_tokens(entries: &[Augmentation]) -> u64 {
    entries
        .iter()
        .map(|entry| budget::estimate_tokens(&entry.text))
        .sum()
}

/// The tokens one turn costs: the rendering, less what it withholds, plus the
/// caller's augmentation.
///
/// `reported_tokens` stays the rendering's own sum so its meaning does not change
/// with a caller that carries no augmentation; this is the number published as
/// `tokens` and the one the budget question is asked of, so the reported number
/// and the sent request stay one sum.
fn turn_tokens(
    presented: &[Presented],
    withheld: &BTreeSet<MsgId>,
    shared: bool,
    augmentation: &[Augmentation],
) -> u64 {
    reported_tokens(presented, withheld, shared).saturating_add(augmentation_tokens(augmentation))
}

/// Counts what the model actually reads, not what a report shows.
///
/// The display rendering lists attachments by count rather than by content, and
/// nothing else is shortened. The provider receives the row whole — except where
/// the daemon sends a section in place of it — so budgeting on the rendered text
/// would bill an attached file as nothing and call a request `safe` that is
/// already past the window. A view is the kernel's rendering and the kernel has no
/// coverage index, so every slot here is what the slot says it is; the daemon's own
/// request, sections and all, is priced by `presented_tokens`, which this hands
/// the one slot to.
fn slot_tokens(slot: &RenderSlot, shared: bool) -> u64 {
    presented_tokens(&[Presented::from(slot)], shared)
}

/// The row's text without the id the daemon wrote in front of it.
///
/// `estimate_tokens` counts characters, so billing the stored bytes needs no parse:
/// re-serialising the parsed row would bill a value derived from the text rather
/// than the text the provider receives.
fn stored_text(content: &str) -> &str {
    content.split_once(SEP).map(|(_, text)| text).unwrap_or(content)
}

fn encode(id: &str, text: &str) -> String {
    format!("{id}{SEP}{text}")
}

/// The row exactly as OC2 stores it, as one string.
///
/// Identity and drift compare these bytes, never a rendering: the shim used to
/// hand over a clipped text, so a tool result that changed after its fourth
/// thousand character looked unchanged. Serialising the whole object here is what
/// makes that change visible.
fn raw_json(raw: &serde_json::Value) -> String {
    serde_json::to_string(raw).unwrap_or_else(|_| "null".to_string())
}

fn decode(content: &str) -> String {
    content.split_once(SEP).map(|(_, text)| text.to_string()).unwrap_or_else(|| content.to_string())
}

fn id_of(content: &str) -> String {
    content.split_once(SEP).map(|(id, _)| id.to_string()).unwrap_or_default()
}

/// The row type stored inside a message's content: the role a human reads in a
/// summary prompt. Read from the row rather than kept beside it, because the id
/// prefix is the only identity the history has.
fn kind_of(content: &str) -> String {
    rows::type_label_text(&decode(content))
}

fn parse_raw(raw: &str) -> Option<serde_json::Value> {
    serde_json::from_str(raw).ok()
}

/// The rendered ordering of one stored message: what a prompt or a report shows
/// for a content string the history holds. The rendering itself is the row model's
/// (`rows::render`), so a reader and a decision cannot disagree about a row.
/// A bounded window around the first match, with ellipses where text was cut.
/// Clips rendered row text to a character budget, keeping the head and the tail so a
/// summary of an oversized answer still sees both what it opened with and how it
/// ended. Nothing is lost: the row stays in the history and `expand(row:<seq>)`
/// returns it verbatim — the clip only bounds what the summariser is asked to read.
fn clip_chars(text: &str, limit: u64) -> String {
    let limit = limit.max(1) as usize;
    let count = text.chars().count();
    if count <= limit {
        return text.to_string();
    }
    let head = (limit * 3) / 4;
    let tail = limit.saturating_sub(head).saturating_sub(1);
    let mut out: String = text.chars().take(head).collect();
    out.push('…');
    if tail > 0 {
        let skip = count.saturating_sub(tail);
        out.extend(text.chars().skip(skip));
    }
    out
}

fn excerpt(text: &str, needle: &str) -> String {
    const AROUND: usize = 60;
    let lower = text.to_lowercase();
    let Some(byte) = lower.find(needle) else {
        return text.chars().take(AROUND * 2).collect();
    };
    // The match offset is in lowercased bytes, which can differ from the original
    // for non-ASCII text; the excerpt is for a human, so a char walk over the same
    // prefix is enough.
    let chars: Vec<char> = text.chars().collect();
    let at = lower[..byte].chars().count();
    let start = at.saturating_sub(AROUND);
    let end = (at + needle.chars().count() + AROUND).min(chars.len());
    let mut out = String::new();
    if start > 0 {
        out.push('…');
    }
    out.extend(&chars[start..end]);
    if end < chars.len() {
        out.push('…');
    }
    out
}

fn render_content(content: &str) -> String {
    rows::render_text(&decode(content))
}

fn build_history(rows: &[Row]) -> Result<History, Failure> {
    let mut history = History::new();
    let groups = tool_groups(rows);
    let batch: Vec<(String, Option<GroupId>)> =
        rows.iter().zip(groups).map(|(row, group)| (row.content(), group)).collect();
    // A fresh history holds no group yet, and `GroupError` has one variant —
    // "this batch would extend a group history already holds" — so this cannot
    // fail. It is still not swallowed: falling back to ungrouped appends would
    // hand the kernel a history where a tool call and its result can be split,
    // and the daemon's own fold guard reads exactly that grouping. A silent
    // degradation of the safety property is worse than a refused session.
    history
        .append_grouped(batch)
        .map_err(|error| Failure::new("history", &format!("a fresh history refused its first batch: {error:?}; the rows would load without their tool groups")))?;
    Ok(history)
}

/// A stable 64-bit fingerprint (FNV-1a) of one tool exchange, or of any other
/// string whose identity should survive a restart.
///
/// It is not a hash function in the security sense and must not be read as one:
/// FNV-1a is invertible for short inputs and collides by construction, so it hides
/// nothing. What it gives is the same number for the same string in every process,
/// which is what a group id needs.
fn fingerprint(text: &str) -> u64 {
    let mut digest: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in text.as_bytes() {
        digest ^= *byte as u64;
        digest = digest.wrapping_mul(0x0000_0100_0000_01b3);
    }
    digest
}

/// The group each row belongs to, when the row is part of a tool exchange.
///
/// A group is a promise the kernel keeps: a fold never lands inside it, so an
/// assistant turn that asked for a tool and the row carrying the result are
/// either both in the projection or both replaced by one summary. This adapter
/// used to declare no groups at all, which let a fold cut a call from its result;
/// the sequence the provider then sees is illegal, so the request that fold was
/// supposed to shrink fails instead.
///
/// The id is derived from the assistant row's own identity, never stored, so the
/// same rows produce the same groups after a restart or a rewrite. A result
/// usually arrives a turn or more after its call, which is why a group a new row
/// extends forces the rewrite path: `append_grouped` refuses to grow a group that
/// history already holds.
fn tool_groups(rows: &[Row]) -> Vec<Option<GroupId>> {
    // Rows are joined, not labelled as they are read: a row may name a call that
    // an earlier row already owns, and a row may name two calls owned by two
    // different rows. Giving each row its own group would leave those owners in
    // separate groups, and a fold could then land between two halves of one
    // exchange — exactly what the group exists to forbid. So this pass records the
    // joins only, and every row in a connected component gets one group derived
    // from the component's earliest row.
    fn find(parent: &mut [usize], mut index: usize) -> usize {
        while parent[index] != index {
            parent[index] = parent[parent[index]];
            index = parent[index];
        }
        index
    }
    fn join(parent: &mut [usize], left: usize, right: usize) {
        let (left, right) = (find(parent, left), find(parent, right));
        if left != right {
            // The smaller index stays the root, so a component is named by the
            // earliest row that joined it and not by the order of the joins.
            let (low, high) = if left < right { (left, right) } else { (right, left) };
            parent[high] = low;
        }
    }

    let mut parent: Vec<usize> = (0..rows.len()).collect();
    let mut seeds: Vec<Option<String>> = vec![None; rows.len()];
    // Every row that names a call, whichever side of the exchange it is. The
    // joins are collected first and applied after, because a result may arrive
    // before the call it answers — reading the rows once and joining as they go
    // would leave that result in no exchange at all, and a fold could then land
    // between it and its call.
    let mut claims: HashMap<String, Vec<usize>> = HashMap::new();
    for (index, row) in rows.iter().enumerate() {
        // Which rows are halves of a split exchange, and which ids they name, is
        // the row model's answer; nothing here re-reads a part type. A live OC2 row
        // needs no group: its call and its result are parts of one row, which a
        // fold can only take whole.
        let class = rows::classify(&row.raw);
        if !class.call_ids.is_empty() {
            // An id-less row is synthetic and can be replaced between turns, so
            // the call id names the exchange instead of the row.
            seeds[index] = Some(if row.id.is_empty() { class.call_ids[0].to_string() } else { row.id.clone() });
            for call in &class.call_ids {
                claims.entry(call.to_string()).or_default().push(index);
            }
        } else {
            for id in &class.result_ids {
                claims.entry(id.to_string()).or_default().push(index);
            }
        }
    }
    for owners in claims.values() {
        // Two rows claiming one call id is a host that reused an id; the safe
        // reading is that they are one exchange. A fold that refuses is
        // recoverable, a pair that splits is not.
        for pair in owners.windows(2) {
            join(&mut parent, pair[0], pair[1]);
        }
    }

    // One group per component, named by the earliest row in it that carries a
    // seed. A component whose earliest row is a result still takes its name from
    // the call row it joined, and a row that joined nothing and owns nothing stays
    // ungrouped: a result whose call this snapshot does not carry has no exchange
    // to belong to.
    let mut names: HashMap<usize, String> = HashMap::new();
    for index in 0..rows.len() {
        if let Some(seed) = seeds[index].clone() {
            let root = find(&mut parent, index);
            names.entry(root).or_insert(seed);
        }
    }
    let mut groups: Vec<Option<GroupId>> = vec![None; rows.len()];
    for index in 0..rows.len() {
        let root = find(&mut parent, index);
        if let Some(seed) = names.get(&root) {
            groups[index] = Some(GroupId(fingerprint(seed)));
        }
    }
    groups
}

/// The name every state file for one session is built from.
///
/// Mapping is lossy — several distinct ids collapse onto one string — so a
/// lossy or over-long id carries a digest of the id it came from. Without it two
/// sessions could share one journal, which is the one collision that mixes a
/// conversation into another's history.
fn sanitize(id: &str) -> String {
    let mapped: String = id
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    if mapped == id && mapped.len() <= NAME_LIMIT {
        return mapped;
    }
    let digest = fingerprint(id);
    let head: String = mapped.chars().take(NAME_LIMIT).collect();
    format!("{head}-{digest:016x}")
}

fn read_store(path: &Path) -> Option<StoreId> {
    let text = fs::read_to_string(path).ok()?;
    u128::from_str_radix(text.trim(), 16).ok().map(StoreId)
}

/// Replace `path` with `bytes`, so a reader sees the previous file or the next one
/// and never a half-written mixture.
///
/// The temporary is flushed before the rename and the directory is synced after
/// it, because every one of these files exists for the crash that interrupts the
/// write that follows: a marker that reached the page cache is not a marker.
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), Failure> {
    use std::io::Write;
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(parent)
        .map_err(|e| Failure::new("io", &format!("cannot create {}: {e}", parent.display())))?;
    let temp = path.with_extension(format!("tmp-{}", std::process::id()));
    {
        let mut file = fs::File::create(&temp)
            .map_err(|e| Failure::new("io", &format!("cannot create {}: {e}", temp.display())))?;
        file.write_all(bytes)
            .map_err(|e| Failure::new("io", &format!("cannot write {}: {e}", temp.display())))?;
        file.sync_all()
            .map_err(|e| Failure::new("io", &format!("cannot flush {}: {e}", temp.display())))?;
    }
    fs::rename(&temp, path)
        .map_err(|e| Failure::new("io", &format!("cannot replace {}: {e}", path.display())))?;
    if fault_once(&FAULT_DIRSYNC) {
        return Err(Failure::new(
            "durability",
            &format!(
                "injected fault: {} was replaced and its directory was not synced (FOLDER_OC2_FAULT=dirsync)",
                path.display()
            ),
        ));
    }
    // The rename is visible, but the name it created lives in the directory: until
    // that directory is flushed the write is not durable, and a caller that took it
    // as durable would build a journal on a name a crash can take back. Both steps
    // are reported as the durability failures they are, distinct from the `io`
    // failures above, which mean nothing was replaced at all.
    let directory = fs::File::open(parent).map_err(|e| {
        Failure::new(
            "durability",
            &format!(
                "{} was replaced but its directory cannot be opened for sync: {e}",
                path.display()
            ),
        )
    })?;
    directory.sync_all().map_err(|e| {
        Failure::new(
            "durability",
            &format!("{} was replaced but its directory cannot be synced: {e}", path.display()),
        )
    })?;
    Ok(())
}

/// Rebuild the history a journalled state was bound to.
///
/// Used only for an unfinished transition: the rewrite started, the kernel recorded
/// its new state, and the process died before the lineage file described it. The
/// lineage is then stale, and the journal's own binding is the only record of the
/// ids, order and content the kernel now holds.
///
/// The kernel mints ids consecutively from 1 and never reuses one, so appending
/// exactly the highest bound id recreates every identity, and `epoch - 1` rewrites
/// reach the bound epoch — the last one carrying the bound items verbatim. The
/// result is checked by `Kernel::check_binding` like any other history, so this is
/// the journal being held to its own record, never a rebuild from rows and never a
/// silent fresh start.
fn history_from_binding(binding: &Binding) -> Result<History, Failure> {
    let highest = binding.items.iter().map(|message| message.id.0).max().unwrap_or(0);
    let mut history = History::new();
    for _ in 0..highest {
        history.append("");
    }
    let steps = binding.epoch.0.saturating_sub(1);
    if steps == 0 {
        return Err(Failure::new(
            "recovery",
            "the bound history is still in its first epoch, so it cannot differ from the lineage: refusing to rebuild",
        ));
    }
    for step in 1..=steps {
        let authored: Vec<Authored> = if step == steps {
            binding
                .items
                .iter()
                .map(|message| Authored {
                    carry: Some(message.id),
                    content: message.content.clone(),
                    group: message.group,
                })
                .collect()
        } else {
            history.carry_all()
        };
        history
            .rewrite(&authored)
            .map_err(|e| Failure::new("recovery", &format!("cannot rebuild the bound history: {e:?}")))?;
    }
    Ok(history)
}

/// The history the kernel bound, recorded beside the journal.

///
/// The journal carries the kernel's state; this file carries the lineage that state
/// is bound to. Ids, order and content are recorded because a rewrite renumbers and
/// reorders messages: rows are content, and rebuilding the history from them after
/// a rewrite hands the kernel a history it never bound. `Kernel::check_binding` is
/// the judge of that — epoch equal, items equal to the bound prefix, revision not
/// going backwards — and a replay that misses it is a refusal, not a fresh start.
/// Read the optional suppression record from a lineage document.
///
/// Absent, or null, means a file written before the record existed: it replays
/// with no suppressions, which is the truth for that store. Present but malformed
/// is a rejection rather than a silent reset — a record the daemon cannot read is
/// one it would otherwise break by forgetting.
fn parse_suppression(value: &serde_json::Value) -> Result<Option<SuppressDocument>, String> {
    let Some(memory) = value.get("merge_memory") else {
        return Ok(None);
    };
    if memory.is_null() {
        return Ok(None);
    }
    let epoch = memory
        .get("epoch")
        .and_then(|field| field.as_u64())
        .ok_or_else(|| "merge_memory has no epoch".to_string())?;
    let len = memory
        .get("len")
        .and_then(|field| field.as_u64())
        .ok_or_else(|| "merge_memory has no len".to_string())?;
    let covers = memory
        .get("covers")
        .and_then(|field| field.as_array())
        .ok_or_else(|| "merge_memory has no covers".to_string())?;
    let mut recorded = Vec::with_capacity(covers.len());
    for (index, set) in covers.iter().enumerate() {
        let entries = set
            .as_array()
            .ok_or_else(|| format!("merge_memory set {index} is not an array"))?;
        let mut ids = Vec::with_capacity(entries.len());
        for entry in entries {
            let id = entry
                .as_u64()
                .ok_or_else(|| format!("merge_memory set {index} holds a value that is not an id"))?;
            ids.push(id);
        }
        recorded.push(ids);
    }
    Ok(Some(SuppressDocument { epoch, len, covers: recorded }))
}

/// Read the withheld payload sets a lineage file carries.
///
/// Absent or null means nothing was ever withheld, which is what a store written
/// before this record existed says.
fn parse_obligations(value: &serde_json::Value) -> Result<Option<ObligationDocument>, String> {
    let Some(obligations) = value.get("obligations") else {
        return Ok(None);
    };
    if obligations.is_null() {
        return Ok(None);
    }
    let epoch = obligations
        .get("epoch")
        .and_then(|field| field.as_u64())
        .ok_or_else(|| "obligations has no epoch".to_string())?;
    let len = obligations
        .get("len")
        .and_then(|field| field.as_u64())
        .ok_or_else(|| "obligations has no len".to_string())?;
    let sets = obligations
        .get("sets")
        .and_then(|field| field.as_array())
        .ok_or_else(|| "obligations has no sets".to_string())?;
    let mut recorded = Vec::with_capacity(sets.len());
    for (index, set) in sets.iter().enumerate() {
        let entries = set
            .get("rows")
            .and_then(|field| field.as_array())
            .ok_or_else(|| format!("obligation {index} has no rows"))?;
        let tokens = set
            .get("tokens")
            .and_then(|field| field.as_u64())
            .ok_or_else(|| format!("obligation {index} has no tokens"))?;
        let mut ids = Vec::with_capacity(entries.len());
        for entry in entries {
            let id = entry
                .as_u64()
                .ok_or_else(|| format!("obligation {index} holds a value that is not an id"))?;
            ids.push(id);
        }
        recorded.push((ids, tokens));
    }
    Ok(Some(ObligationDocument { epoch, len, sets: recorded }))
}

/// What the daemon already put on disk: the state the last record left, how many
/// records the file holds, how many bytes are durable, and whether the file is a
/// record log under the current header, which is the only kind that is appended to.
///
/// Held in memory so the ordinary sync path appends the difference instead of
/// reading and comparing a document proportional to the whole history (C10b).
struct LineageLog {
    state: Lineage,
    records: u64,
    bytes: u64,
    log: bool,
}

/// The metadata a record states: everything a lineage says besides its rows.
fn lineage_meta(lineage: &Lineage) -> serde_json::Value {
    let merge_memory = match &lineage.merge_memory {
        Some(memory) => serde_json::json!({
            "epoch": memory.epoch,
            "len": memory.len,
            "covers": memory.covers,
        }),
        None => serde_json::Value::Null,
    };
    let obligations = match &lineage.obligations {
        Some(document) => {
            let sets: Vec<serde_json::Value> = document
                .sets
                .iter()
                .map(|(rows, tokens)| serde_json::json!({ "rows": rows, "tokens": tokens }))
                .collect();
            serde_json::json!({ "epoch": document.epoch, "len": document.len, "sets": sets })
        }
        None => serde_json::Value::Null,
    };
    serde_json::json!({
        "epoch": lineage.epoch,
        "merge_memory": merge_memory,
        "growth": match lineage.growth {
            Some(growth) => serde_json::json!(growth),
            None => serde_json::Value::Null,
        },
        "obligations": obligations,
    })
}

/// Rows as a record states them: `[id, content, group]`, group null when absent.
fn lineage_items(items: &[LineageItem]) -> serde_json::Value {
    serde_json::Value::Array(
        items
            .iter()
            .map(|item| serde_json::json!([item.id, item.content, item.group]))
            .collect(),
    )
}

/// One row of a record, read back. Three parts, in that order, always.
fn lineage_item(entry: &serde_json::Value, number: usize) -> Result<LineageItem, String> {
    let parts = entry
        .as_array()
        .ok_or_else(|| format!("record {number} holds an item that is not an array"))?;
    if parts.len() != 3 {
        return Err(format!(
            "record {number} holds an item with {} parts, not 3",
            parts.len()
        ));
    }
    let id = parts[0]
        .as_u64()
        .ok_or_else(|| format!("record {number} holds an item without an id"))?;
    let content = parts[1]
        .as_str()
        .ok_or_else(|| format!("record {number} holds an item without content"))?;
    Ok(LineageItem { id, content: content.to_string(), group: parts[2].as_u64() })
}

/// A record that captures the whole state: what a converted snapshot and a
/// compaction both consist of. It names every row, so replay after it needs nothing
/// that came before it.
fn lineage_base_record(target: &Lineage) -> String {
    let mut record = serde_json::Map::new();
    record.insert("kind".into(), serde_json::json!("rewrite"));
    record.insert("rev".into(), serde_json::json!(target.rev));
    record.insert("next_id".into(), serde_json::json!(target.next_id));
    record.insert("put".into(), lineage_items(&target.items));
    if let Some(meta) = lineage_meta(target).as_object() {
        for (key, value) in meta {
            record.insert(key.clone(), value.clone());
        }
    }
    serde_json::Value::Object(record).to_string()
}

/// The smallest record that turns `previous` into `target`, or None when they say
/// the same thing. `append` is what a growing history costs: one line, no rewrite of
/// anything already on disk. A withdrawal or a replacement is a `rewrite`, which
/// names only the rows that changed. Metadata on its own is a `state` record.
fn lineage_record(previous: &Lineage, target: &Lineage) -> Option<String> {
    let meta = lineage_meta(target);
    let mut record = serde_json::Map::new();
    record.insert("rev".into(), serde_json::json!(target.rev));
    record.insert("next_id".into(), serde_json::json!(target.next_id));
    let same_rows = {
        let mut previous = previous.items.iter();
        let mut target = target.items.iter();
        loop {
            match (previous.next(), target.next()) {
                (None, None) => break true,
                (Some(left), Some(right))
                    if left.id == right.id
                        && left.content == right.content
                        && left.group == right.group => {}
                _ => break false,
            }
        }
    };
    if same_rows {
        if lineage_meta(previous) == meta {
            return None;
        }
        record.insert("kind".into(), serde_json::json!("state"));
        if let Some(fields) = meta.as_object() {
            for (key, value) in fields {
                record.insert(key.clone(), value.clone());
            }
        }
        return Some(serde_json::Value::Object(record).to_string());
    }
    if target.items.len() > previous.items.len()
        && previous
            .items
            .iter()
            .zip(target.items.iter())
            .all(|(left, right)| left.id == right.id && left.content == right.content && left.group == right.group)
    {
        record.insert("kind".into(), serde_json::json!("append"));
        record.insert(
            "items".into(),
            lineage_items(&target.items[previous.items.len()..]),
        );
        return Some(serde_json::Value::Object(record).to_string());
    }
    let mut drop: Vec<u64> = Vec::new();
    let mut put: Vec<LineageItem> = Vec::new();
    for item in &previous.items {
        if !target.items.iter().any(|candidate| candidate.id == item.id) {
            drop.push(item.id);
        }
    }
    for item in &target.items {
        match previous.items.iter().find(|candidate| candidate.id == item.id) {
            Some(before)
                if before.content == item.content && before.group == item.group => {}
            _ => put.push(LineageItem {
                id: item.id,
                content: item.content.clone(),
                group: item.group,
            }),
        }
    }
    record.insert("kind".into(), serde_json::json!("rewrite"));
    record.insert("drop".into(), serde_json::json!(drop));
    record.insert("put".into(), lineage_items(&put));
    // A rewrite re-authors the history, which can also move a row: the journal's
    // binding is ordered, so the order the record replays to is stated rather than
    // inferred from where a `put` happens to land.
    record.insert(
        "order".into(),
        serde_json::json!(target.items.iter().map(|item| item.id).collect::<Vec<u64>>()),
    );
    if let Some(fields) = meta.as_object() {
        for (key, value) in fields {
            record.insert(key.clone(), value.clone());
        }
    }
    Some(serde_json::Value::Object(record).to_string())
}

/// Read a lineage file: either a version 1 snapshot (one JSON object) or a record
/// log. A final line without its newline is an uncommitted record and is discarded
/// with one line naming how much and where — never silently.
fn lineage_read(text: &str, path: &Path) -> Result<LineageLog, Failure> {
    let unusable = |detail: String| {
        Failure::new(
            "recovery",
            &format!("lineage {} is not usable: {detail}", path.display()),
        )
    };
    let header = text.split('\n').next().unwrap_or("");
    let current = header == LINEAGE_HEADER;
    if !current && header != former::LINEAGE_HEADER {
        let lineage = Lineage::parse(text.trim_end_matches('\n')).map_err(unusable)?;
        return Ok(LineageLog {
            state: lineage,
            records: 1,
            bytes: text.len() as u64,
            log: false,
        });
    }
    let mut state = Lineage::empty();
    let mut items: Vec<LineageItem> = Vec::new();
    let mut at: std::collections::HashMap<u64, usize> = std::collections::HashMap::new();
    let mut records: u64 = 0;
    let mut consumed = (header.chars().count() + 1) as u64;
    let mut last_rev = 0u64;
    let mut last_next = 0u64;
    for (index, line) in text.split_inclusive('\n').skip(1).enumerate() {
        let number = index + 2;
        if !line.ends_with('\n') {
            eprintln!(
                "[folder-oc2d] dropping {} uninterpreted bytes at {} in {}",
                line.len(),
                consumed,
                path.display()
            );
            break;
        }
        consumed += line.len() as u64;
        let value: serde_json::Value = serde_json::from_str(line.trim_end())
            .map_err(|error| unusable(format!("record {number} is not JSON: {error}")))?;
        let rev = value
            .get("rev")
            .and_then(|field| field.as_u64())
            .ok_or_else(|| unusable(format!("record {number} has no rev")))?;
        let next = value
            .get("next_id")
            .and_then(|field| field.as_u64())
            .ok_or_else(|| unusable(format!("record {number} has no next_id")))?;
        if rev < last_rev || next < last_next {
            return Err(unusable(format!(
                "record {number} goes backwards: rev {rev} after {last_rev}, next_id {next} after {last_next}"
            )));
        }
        last_rev = rev;
        last_next = next;
        state.rev = rev;
        state.next_id = next;
        let kind = value.get("kind").and_then(|field| field.as_str()).unwrap_or("");
        match kind {
            "append" => {
                let entries = value
                    .get("items")
                    .and_then(|field| field.as_array())
                    .ok_or_else(|| unusable(format!("append record {number} names no items")))?;
                for entry in entries {
                    let item = lineage_item(entry, number).map_err(unusable)?;
                    if at.contains_key(&item.id) {
                        return Err(unusable(format!(
                            "append record {number} names id {} a second time",
                            item.id
                        )));
                    }
                    at.insert(item.id, items.len());
                    items.push(item);
                }
            }
            "rewrite" => {
                if let Some(drops) = value.get("drop").and_then(|field| field.as_array()) {
                    let ids: Vec<u64> = drops.iter().filter_map(|id| id.as_u64()).collect();
                    if !ids.is_empty() {
                        items.retain(|item| !ids.contains(&item.id));
                        at.clear();
                        for (position, item) in items.iter().enumerate() {
                            at.insert(item.id, position);
                        }
                    }
                }
                if let Some(puts) = value.get("put").and_then(|field| field.as_array()) {
                    for entry in puts {
                        let item = lineage_item(entry, number).map_err(unusable)?;
                        match at.get(&item.id).copied() {
                            Some(position) => items[position] = item,
                            None => {
                                at.insert(item.id, items.len());
                                items.push(item);
                            }
                        }
                    }
                }
                if let Some(order) = value.get("order").and_then(|field| field.as_array()) {
                    let ids: Vec<u64> = order.iter().filter_map(|id| id.as_u64()).collect();
                    let mut ranked: Vec<(usize, LineageItem)> = items
                        .drain(..)
                        .map(|item| {
                            let rank = ids.iter().position(|id| *id == item.id).unwrap_or(usize::MAX);
                            (rank, item)
                        })
                        .collect();
                    ranked.sort_by_key(|(rank, _)| *rank);
                    items = ranked.into_iter().map(|(_, item)| item).collect();
                    at.clear();
                    for (position, item) in items.iter().enumerate() {
                        at.insert(item.id, position);
                    }
                }
                lineage_absorb(&value, &mut state).map_err(unusable)?;
            }
            "state" => lineage_absorb(&value, &mut state).map_err(unusable)?,
            "reset" => {
                items.clear();
                at.clear();
                lineage_absorb(&value, &mut state).map_err(unusable)?;
            }
            _ => {
                // A record kind this build does not know is read, ignored and left
                // where it is: a newer writer's record is not this reader's to delete.
            }
        }
        if next == 0 || items.iter().any(|item| item.id >= next) {
            return Err(unusable(format!(
                "record {number} carries a row id at or past its next_id {next}"
            )));
        }
        records += 1;
    }
    state.items = items;
    // A log is replay work, so the bound that guards a tampered snapshot guards a
    // tampered log: a file that asks for unbounded replay is a file this daemon
    // never wrote.
    if u128::from(records) > REPLAY_WORK_LIMIT {
        return Err(unusable(format!(
            "a replay of {records} records is past the {REPLAY_WORK_LIMIT}-step bound"
        )));
    }
    state.check().map_err(unusable)?;
    Ok(LineageLog { state, records, bytes: consumed, log: current })
}

/// Apply the metadata a record states, leaving what it does not mention alone.
fn lineage_absorb(record: &serde_json::Value, state: &mut Lineage) -> Result<(), String> {
    if let Some(epoch) = record.get("epoch").and_then(|field| field.as_u64()) {
        state.epoch = epoch;
    }
    if let Some(field) = record.get("merge_memory") {
        state.merge_memory = if field.is_null() {
            None
        } else {
            parse_suppression(&serde_json::json!({ "merge_memory": field }))?
        };
    }
    if let Some(field) = record.get("obligations") {
        state.obligations = if field.is_null() {
            None
        } else {
            parse_obligations(&serde_json::json!({ "obligations": field }))?
        };
    }
    if let Some(field) = record.get("growth") {
        state.growth = field.as_u64();
    }
    Ok(())
}

impl Lineage {
    /// The starting point of a replay: no rows, and the smallest legal state.
    fn empty() -> Lineage {
        Lineage {
            next_id: 1,
            epoch: 1,
            rev: 0,
            items: Vec::new(),
            merge_memory: None,
            obligations: None,
            growth: None,
        }
    }

}

#[derive(Clone)]
struct Lineage {
    next_id: u64,
    epoch: u64,
    rev: u64,
    items: Vec<LineageItem>,
    /// The covered sets a split or a refused merge must not undo while this history
    /// stands. Optional, so a file written before it existed still loads.
    merge_memory: Option<SuppressDocument>,
    /// The payload rows withheld from the projection under this history. Optional
    /// for the same reason: a file written before it existed promised nothing.
    obligations: Option<ObligationDocument>,
    /// Projection size at the last committed fold. Optional, so a lineage written
    /// before the field existed still loads — and absent means "no baseline", which
    /// counts the whole projection as growth rather than inventing a floor.
    growth: Option<u64>,
}

#[derive(Clone)]
struct LineageItem {
    id: u64,
    content: String,
    /// The exchange this row belongs to, when it belongs to one. A tool call and
    /// its result are only one exchange because this is recorded: a replay that
    /// dropped it would hand the kernel a history where the pair can be split.
    group: Option<u64>,
}

impl Lineage {
    fn of(
        history: &History,
        next_id: u64,
        suppressed: &Suppression,
        obligations: &Obligations,
        growth: Option<u64>,
    ) -> Lineage {
        Lineage {
            next_id,
            epoch: history.epoch().0,
            rev: history.rev().0,
            items: history
                .items()
                .iter()
                .map(|message| LineageItem {
                    id: message.id.0,
                    content: message.content.clone(),
                    group: message.group.map(|group| group.0),
                })
                .collect(),
            merge_memory: suppressed.document(history),
            obligations: obligations.document(history),
            growth,
        }
    }

    fn to_json(&self) -> String {
        let items: Vec<serde_json::Value> = self
            .items
            .iter()
            .map(|item| serde_json::json!({ "id": item.id, "content": item.content, "group": item.group }))
            .collect();
        let mut document = serde_json::json!({
            "next_id": self.next_id,
            "epoch": self.epoch,
            "rev": self.rev,
            "items": items,
        });
        if let Some(memory) = &self.merge_memory {
            document["merge_memory"] = serde_json::json!({
                "epoch": memory.epoch,
                "len": memory.len,
                "covers": memory.covers,
            });
        }
        if let Some(obligations) = &self.obligations {
            let sets: Vec<serde_json::Value> = obligations
                .sets
                .iter()
                .map(|(rows, tokens)| serde_json::json!({ "rows": rows, "tokens": tokens }))
                .collect();
            document["obligations"] = serde_json::json!({
                "epoch": obligations.epoch,
                "len": obligations.len,
                "sets": sets,
            });
        }
        if let Some(growth) = self.growth {
            document["growth"] = serde_json::json!(growth);
        }
        document.to_string()
    }

    fn parse(text: &str) -> Result<Lineage, String> {
        let value: serde_json::Value =
            serde_json::from_str(text).map_err(|error| format!("not JSON: {error}"))?;
        let number = |key: &str| -> Result<u64, String> {
            value
                .get(key)
                .and_then(|field| field.as_u64())
                .ok_or_else(|| format!("no {key}"))
        };
        let next_id = number("next_id")?;
        let epoch = number("epoch")?;
        let rev = number("rev")?;
        let items = value
            .get("items")
            .and_then(|field| field.as_array())
            .ok_or_else(|| "no items".to_string())?;
        let mut recorded = Vec::with_capacity(items.len());
        for (index, item) in items.iter().enumerate() {
            let id = item
                .get("id")
                .and_then(|field| field.as_u64())
                .ok_or_else(|| format!("item {index} has no id"))?;
            let content = item
                .get("content")
                .and_then(|field| field.as_str())
                .ok_or_else(|| format!("item {index} has no content"))?;
            // Absent in a lineage written before groups were recorded; such a file
            // replays exactly as it did then, with no exchange membership.
            let group = item.get("group").and_then(|field| field.as_u64());
            recorded.push(LineageItem { id, content: content.to_string(), group });
        }
        let lineage = Lineage {
            next_id,
            epoch,
            rev,
            items: recorded,
            merge_memory: parse_suppression(&value)?,
            obligations: parse_obligations(&value)?,
            // Absent in a lineage written before the field was recorded, and that
            // absence is meaningful: it says the file has no baseline, not that the
            // baseline is zero. A malformed value is refused with the rest of the
            // file rather than read as absent, because a height that cannot be read
            // is a file someone edited.
            growth: match value.get("growth") {
                None => None,
                Some(field) => Some(
                    field
                        .as_u64()
                        .ok_or_else(|| "growth is not a whole number of tokens".to_string())?,
                ),
            },
        };
        lineage.check()?;
        Ok(lineage)
    }

    /// Ids are minted once and never reused, so they are unique, non-zero and below
    /// `next_id`; an epoch counts from one.
    fn check(&self) -> Result<(), String> {
        if self.epoch == 0 {
            return Err("epoch 0 was never recorded".to_string());
        }
        if self.next_id == 0 {
            return Err("next_id 0 was never minted".to_string());
        }
        let mut seen = HashSet::new();
        for item in &self.items {
            if item.id == 0 {
                return Err("message id 0 was never minted".to_string());
            }
            if item.id >= self.next_id {
                return Err(format!("message id {} is not below next_id {}", item.id, self.next_id));
            }
            if !seen.insert(item.id) {
                return Err(format!("message id {} is recorded twice", item.id));
            }
        }
        // Every append and every rewrite advances the revision once, and a rewrite
        // may also mint ids for the rows it appends (a replacement does). So the
        // ids bound the appends from above rather than counting them: the revision
        // is at most one per minted id plus one per rewrite, and at least one per
        // rewrite. A file outside that range is one this daemon never wrote.
        let mints = self.next_id - 1;
        let rewrites = self.epoch - 1;
        let most = mints as u128 + rewrites as u128;
        if self.rev as u128 > most || (self.rev as u128) < rewrites as u128 {
            return Err(format!(
                "revision {} cannot follow {mints} ids and {rewrites} rewrites",
                self.rev
            ));
        }
        // Both counts are read from the file and both drive the replay loop, so an
        // edit that keeps them consistent can still ask for unbounded work. The
        // bound is far above any session this daemon writes — a fold is committed
        // once every few turns, not once per message.
        // Before the last rewrite every minted item is retained, even when the
        // final lineage is empty. Count loop iterations as well as carried items.
        let work = (mints as u128).saturating_add(rewrites as u128)
            .saturating_add((rewrites.saturating_sub(1) as u128).saturating_mul(mints as u128))
            .saturating_add(if rewrites > 0 { self.items.len() as u128 } else { 0 });
        if work > REPLAY_WORK_LIMIT {
            return Err(format!(
                "a replay of {mints} appends and {rewrites} rewrites is past the {REPLAY_WORK_LIMIT}-step bound"
            ));
        }
        if let Some(memory) = &self.merge_memory {
            if memory.epoch == 0 {
                return Err("merge memory records epoch 0".to_string());
            }
            if memory.len > mints {
                return Err(format!(
                    "merge memory records {} rows, more than the {mints} ids the history has",
                    memory.len
                ));
            }
            if memory.covers.len() > SUPPRESSED_CAP {
                return Err(format!(
                    "merge memory holds {} covered sets; the cap is {SUPPRESSED_CAP}",
                    memory.covers.len()
                ));
            }
            // Sets may overlap and are not required to be disjoint: coverage is
            // redistributed between blocks without the rows changing, and a refusal
            // key spans several blocks, so a later record can legitimately name rows
            // an earlier one named. Only exact duplicates are collapsed, and that
            // happens when recording. A set must still be well formed on its own.
            for (index, set) in memory.covers.iter().enumerate() {
                if set.is_empty() {
                    return Err(format!("merge memory set {index} is empty"));
                }
                let mut seen = HashSet::new();
                for id in set {
                    if *id == 0 || *id >= self.next_id {
                        return Err(format!(
                            "merge memory set {index} names id {id}, which is not below next_id {}",
                            self.next_id
                        ));
                    }
                    if !seen.insert(*id) {
                        return Err(format!("merge memory set {index} names id {id} twice"));
                    }
                }
            }
        }
        if let Some(obligations) = &self.obligations {
            if obligations.epoch == 0 {
                return Err("obligations record epoch 0".to_string());
            }
            if obligations.len > mints {
                return Err(format!(
                    "obligations record {} rows, more than the {mints} ids the history has",
                    obligations.len
                ));
            }
            if obligations.sets.len() > OBLIGATION_CAP {
                return Err(format!(
                    "obligations hold {} withheld sets; the cap is {OBLIGATION_CAP}",
                    obligations.sets.len()
                ));
            }
            for (index, (rows, _)) in obligations.sets.iter().enumerate() {
                if rows.is_empty() {
                    return Err(format!("obligation {index} is empty"));
                }
                let mut seen = HashSet::new();
                for id in rows {
                    if *id == 0 || *id >= self.next_id {
                        return Err(format!(
                            "obligation {index} names id {id}, which is not below next_id {}",
                            self.next_id
                        ));
                    }
                    if !seen.insert(*id) {
                        return Err(format!("obligation {index} names id {id} twice"));
                    }
                }
            }
        }
        Ok(())
    }

    /// The suppression record this file carries, if any.
    fn suppression(&self) -> Suppression {
        self.merge_memory.as_ref().map(SuppressDocument::suppression).unwrap_or_default()
    }

    /// The withheld payload sets this file carries, if any.
    fn obligations(&self) -> Obligations {
        self.obligations.as_ref().map(ObligationDocument::obligations).unwrap_or_default()
    }

    /// The projection size the last committed fold left, if this file records one.
    fn growth(&self) -> Option<u64> {
        self.growth
    }

    /// Rebuild the history the kernel was bound to.
    ///
    /// An append mints the next id and a rewrite opens an epoch, and neither is
    /// settable from outside the kernel. So the replay performs the sequence the
    /// writer performed: as many appends as there were mints, carrying the recorded
    /// content where the id is already known, then the rewrites the epoch count
    /// implies — the last of which carries every recorded id with its recorded
    /// content in the recorded order. Ids, order and epoch come back as they were,
    /// and `Kernel::check_binding` refuses anything this file misdescribes.
    fn replay(&self) -> Result<History, Failure> {
        let mut recorded: HashMap<u64, (&str, Option<GroupId>)> = HashMap::new();
        for item in &self.items {
            recorded.insert(item.id, (item.content.as_str(), item.group.map(GroupId)));
        }
        let mut history = History::new();
        // One batch, not one append per id: a group may only be created and filled
        // inside a single batch, so appending row by row would make the second half
        // of every exchange an extension of a group history already holds.
        let batch: Vec<(String, Option<GroupId>)> = (1..self.next_id)
            .map(|id| match recorded.get(&id) {
                Some((content, group)) => ((*content).to_string(), *group),
                None => (String::new(), None),
            })
            .collect();
        history.append_grouped(batch).map_err(|error| {
            Failure::new(
                "recovery",
                &format!("lineage replay refused at the append: {error:?}"),
            )
        })?;
        let rewrites = self.epoch.saturating_sub(1);
        for step in 0..rewrites {
            let authored: Vec<Authored> = if step + 1 == rewrites {
                self.items
                    .iter()
                    .map(|item| Authored {
                        carry: Some(MsgId(item.id)),
                        content: item.content.clone(),
                        group: item.group.map(GroupId),
                    })
                    .collect()
            } else {
                history.carry_all()
            };
            history.rewrite(&authored).map_err(|error| {
                Failure::new(
                    "recovery",
                    &format!("lineage replay refused at rewrite {}: {error:?}", step + 1),
                )
            })?;
        }
        if history.epoch().0 != self.epoch {
            return Err(Failure::new(
                "recovery",
                &format!(
                    "lineage replay reached epoch {} but the file records {}",
                    history.epoch().0,
                    self.epoch
                ),
            ));
        }
        if history.rev().0 < self.rev {
            return Err(Failure::new(
                "recovery",
                &format!(
                    "lineage replay reached revision {} but the file records {}",
                    history.rev().0,
                    self.rev
                ),
            ));
        }
        Ok(history)
    }
}

fn write_store(path: &Path, store: StoreId) -> Result<(), Failure> {
    write_atomic(path, store_tag(store).as_bytes())
}

/// The store id as the text the store file and the receipt files carry.
fn store_tag(store: StoreId) -> String {
    format!("{:032x}", store.0)
}

/// The body of the in-flight marker. Only the stage is recorded: what matters is
/// that a rewrite was begun, not how far it got — an unfinished transition is
/// replayed whole from the rows.
fn inflight_body() -> String {
    format!("{{\"stage\":\"{INFLIGHT_STAGE}\"}}")
}

static FAULT_RECONCILE: AtomicBool = AtomicBool::new(false);
static FAULT_REPROJECT: AtomicBool = AtomicBool::new(false);
static FAULT_DIRSYNC: AtomicBool = AtomicBool::new(false);
static FAULT_FLOOR: AtomicBool = AtomicBool::new(false);
static FAULT_GAP: AtomicBool = AtomicBool::new(false);
static FAULT_COMPACT: AtomicBool = AtomicBool::new(false);
#[cfg(debug_assertions)]
static FAULT_ARMED: std::sync::Once = std::sync::Once::new();

/// Test-only hook: make the named step fail exactly once.
///
/// `FOLDER_OC2_FAULT=reconcile`, `reproject`, `dirsync`, `floor`, `gap` or `compact`
/// arms one failure, and the first attempt at that step returns before doing it. The
/// flag is consumed by the attempt, so the replay that follows sees a clean run —
/// which is what lets a check prove that a retry repairs the half-finished
/// transition without `reset`. `gap` is one of the two faults that does not return: it ends
/// the process after the durable write and before the reply, which is the crash the
/// shim's fail-closed branch exists to survive. `compact` is the other: it ends the
/// process immediately after a checkpoint has replaced the journal with one
/// committed pair, which is how a check proves the store still opens, still
/// renders the same projection and still commits after the rewrite — the
/// interruption a stale temp file alone cannot stand in for.
/// Nothing reads this variable outside a check, and a release build does not read
/// it at all: an environment variable is not the place to hold a switch that can
/// make a deployed daemon fail on purpose.
fn fault_once(flag: &AtomicBool) -> bool {
    #[cfg(debug_assertions)]
    {
        FAULT_ARMED.call_once(|| {
            let armed = former::var("FOLDER_OC2_FAULT", "ACP_OC2_FAULT").unwrap_or_default();
            for part in armed.split(',') {
                match part.trim() {
                    "reconcile" => FAULT_RECONCILE.store(true, Ordering::SeqCst),
                    "reproject" => FAULT_REPROJECT.store(true, Ordering::SeqCst),
                    "dirsync" => FAULT_DIRSYNC.store(true, Ordering::SeqCst),
                    "floor" => FAULT_FLOOR.store(true, Ordering::SeqCst),
                    "gap" => FAULT_GAP.store(true, Ordering::SeqCst),
                    "compact" => FAULT_COMPACT.store(true, Ordering::SeqCst),
                    _ => {}
                }
            }
        });
        flag.swap(false, Ordering::SeqCst)
    }
    #[cfg(not(debug_assertions))]
    {
        let _ = flag;
        false
    }
}

/// Entropy for the store namespace. Read from the OS, not derived from a counter:
/// a store id that repeats would let two journals answer for each other. There is
/// no fallback: a host without `/dev/urandom` is refused with a named failure
/// rather than given an identity built from a clock and a pid, because the whole
/// point of this value is that it does not repeat.
fn fresh_store() -> Result<StoreId, Failure> {
    Ok(StoreId::new(fresh_entropy()?))
}

/// A fresh lifetime for every open. The kernel refuses to reuse a spent
/// incarnation, and a persisted one is the one value that must never come back.
fn fresh_incarnation() -> Result<Incarnation, Failure> {
    Ok(Incarnation::new(fresh_entropy()?))
}

fn fresh_entropy() -> Result<u128, Failure> {
    use std::io::Read;
    let mut file = fs::File::open("/dev/urandom").map_err(|error| {
        Failure::new(
            "entropy",
            &format!("no /dev/urandom: {error}; the store identity is read from the OS and never guessed"),
        )
    })?;
    let mut bytes = [0u8; 16];
    file.read_exact(&mut bytes)
        .map_err(|error| Failure::new("entropy", &format!("short read from /dev/urandom: {error}")))?;
    Ok(u128::from_le_bytes(bytes))
}

#[derive(Debug)]
struct Failure {
    kind: String,
    detail: String,
}

impl Failure {
    fn new(kind: &str, detail: &str) -> Failure {
        Failure { kind: kind.to_string(), detail: detail.to_string() }
    }

    /// The refusal as a value, in the vocabulary the older callers read: `op`,
    /// `kind` and `detail`. The protocol envelope is added around it by
    /// [`Daemon::refuse`], so both readings come from one place.
    /// The v2 refusals are `{code, detail}`; the envelope around them names the
    /// protocol version and the verb (`Daemon::refuse`). Nothing here re-states a
    /// v1 key: a field kept so a caller stays green hides a protocol divergence.
    fn to_json(&self) -> serde_json::Value {
        serde_json::json!({ "code": self.kind, "detail": self.detail })
    }
}

/// What `expand` publishes for one child of the block it is rendering, or the
/// reason the page is refused.
///
/// One rule covers every position a child can be in. A child of an active block
/// is retired by construction — the kernel forbids an active child under an
/// active parent (`../folder/src/kernel.rs:2652-2655`) — and ordinary
/// retirement is *not* invalidity: "a consumed, decomposed or unfolded
/// dependency stays legal at every position; only a tombstone may not be named"
/// (`../folder/src/kernel.rs:2605-2606`). So a consumed, decomposed or
/// unfolded child is rendered as the block it still is; a tombstone is not
/// rendered (`kernel.rs:2662`, `../folder/src/retrieval.rs:131-138`); and a
/// child the projection does not hold is reported, never invented.
fn child_entry(
    blocks: &BTreeMap<BlockId, folder_core::kernel::Block>,
    child: BlockId,
    number: u64,
) -> Result<serde_json::Value, String> {
    match blocks.get(&child) {
        Some(kid) if !kid.is_invalidated() => Ok(serde_json::json!({
            "handle": format!("b{}", kid.id.0),
            "kind": "block",
            "tier": kid.tier,
            "text": kid.summary,
        })),
        Some(kid) => Err(format!("child b{} of block {number} is a tombstone", kid.id.0)),
        None => Err(format!("a child of block {number} is no longer present")),
    }
}

// The shipped policy, parsed from the file the daemon itself is started with. Tests
// that only need *a* policy read this one rather than restating numbers, and it is
// `#[cfg(test)]` on purpose: no production path may reach a policy that was not
// named on the command line.
#[cfg(test)]
fn shipped_policy() -> config::Config {
    config::parse(include_str!("../settings-v3.json"))
        .expect("the shipped settings file is a complete version-3 policy")
}

// A policy with the eligibility gates inert: the behaviour the daemon had when it
// carried compiled constants and no settings file existed. Tests that are about
// storage, reconciliation or structure — not about when a fold is *due* — state it
// explicitly instead of relying on numbers the binary no longer has.
#[cfg(test)]
fn plain_policy() -> config::Config {
    let mut file = shipped_policy();
    file.settings.selection.keep_recent = KEEP_RECENT;
    file.settings.nudge_growth_tokens = 0;
    file.settings.min_growth_floor = 0;
    file.settings.min_growth_ratio = settings::Ratio::ZERO;
    file.settings.tier_nudge_tokens = settings::TierThresholds { t1: 0, t2: 0, t3: 0 };
    file.settings.min_pressure_benefit_tokens = 0;
    file.settings.min_pressure_benefit_ratio = settings::Ratio::ZERO;
    file
}

#[cfg(test)]
fn plain_session(dir: PathBuf, name: &str, limit: u64) -> Session {
    Session::new(dir, name, limit, plain_policy())
}

#[cfg(test)]
mod lease_tests {
    use super::*;

    fn pending(token: &str, issued: Instant) -> Pending {
        Pending {
            proposal: 1,
            token: token.into(),
            issued,
            plan: Plan::Rollup { rollup: folder_core::selection::Rollup {
                store: StoreId::new(1),
                children: vec![],
                covered: vec![],
                versions: vec![],
                summaries: vec![],
                tier: 0,
            } },
            units: Vec::new(),
            offered: serde_json::Value::Null,
            detached: None,
            trigger: FoldTrigger::Pressure,
            stamp: serde_json::Value::Null,
            bound: u64::MAX,
            target: u64::MAX,
        }
    }

    #[test]
    fn expired_proposal_releases_capacity_without_touching_live_proposals() {
        let mut daemon = Daemon::new(PathBuf::from("unused"), plain_policy());
        for i in 0..SESSION_CAP {
            let id = format!("ses_{i}");
            let mut session = plain_session(PathBuf::from("unused"), &id, 1000);
            session.pending = Some(pending(&format!("token_{i}"), if i == 0 {
                Instant::now() - FOLD_LEASE
            } else { Instant::now() }));
            daemon.sessions.insert(id, session);
        }
        assert!(daemon.session(&serde_json::json!({"session":"ses_new"})).is_ok());
        assert!(!daemon.sessions.contains_key("ses_0"));
        assert_eq!(daemon.sessions["ses_1"].pending.as_ref().unwrap().token, "token_1");
        let stale = serde_json::json!({"session":"ses_1", "fold":"token_0"});
        assert!(daemon.abandon(&stale).is_ok());
        assert_eq!(daemon.sessions["ses_1"].pending.as_ref().unwrap().token, "token_1");
    }

    #[test]
    fn a_status_request_never_evicts_a_resident_session() {
        let mut daemon = Daemon::new(PathBuf::from("unused"), plain_policy());
        for i in 0..SESSION_CAP {
            let id = format!("ses_look_{i}");
            daemon.sessions.insert(
                id.clone(),
                plain_session(PathBuf::from("unused"), &id, 1000),
            );
        }
        let peek = serde_json::json!({"session": "ses_look_absent"});
        match daemon.status(&peek) {
            Err(failure) => assert_eq!(failure.kind, "session_capacity"),
            Ok(reply) => panic!("status evicted a session instead of refusing: {reply}"),
        }
        assert_eq!(daemon.sessions.len(), SESSION_CAP);
        assert!(!daemon.sessions.contains_key("ses_look_absent"));
        // A sync is using the slot, not looking at it, and may evict.
        let opening = serde_json::json!({"session": "ses_look_absent"});
        assert!(daemon.session(&opening).is_ok());
        assert_eq!(daemon.sessions.len(), SESSION_CAP);
        assert!(daemon.sessions.contains_key("ses_look_absent"));
    }

    #[test]
    fn a_commit_for_a_reclaimed_session_is_a_bad_request() {
        let mut daemon = Daemon::new(PathBuf::from("unused"), plain_policy());
        for i in 0..SESSION_CAP {
            let id = format!("ses_gone_{i}");
            daemon
                .sessions
                .insert(id.clone(), plain_session(PathBuf::from("unused"), &id, 1000));
        }
        let late = serde_json::json!({
            "session": "ses_reclaimed",
            "fold": "0123456789abcdef",
            "summary": "A summary that arrives after the session was reclaimed.",
        });
        // PROTOCOL-V2.md:67: a token that never existed answers `bad_request`. The
        // reclaimed session's proposal was dropped with it, so `applied: false` here
        // would tell a shim the fold is in the journal when the daemon holds none of
        // it — and the shim would continue on a summary that is not there.
        match daemon.commit(&late) {
            Err(failure) => assert_eq!(failure.kind, "bad_request", "{}", failure.detail),
            Ok(reply) => panic!("a commit for a reclaimed session was answered: {reply}"),
        }
        assert_eq!(daemon.sessions.len(), SESSION_CAP);
        assert!(!daemon.sessions.contains_key("ses_reclaimed"));
    }

    #[test]
    fn expired_and_wrong_tokens_cannot_commit() {
        let mut session = plain_session(PathBuf::from("unused"), "ses_test", 1000);
        session.pending = Some(pending("new", Instant::now()));
        assert_eq!(session.commit("summary", "old").unwrap_err().kind, "stale_fold");
        assert!(session.pending.is_some());
        session.pending.as_mut().unwrap().issued = Instant::now() - FOLD_LEASE;
        assert_eq!(session.commit("summary", "new").unwrap_err().kind, "no_fold");
    }

    fn row(id: &str, raw: serde_json::Value) -> Row {
        Row { id: id.into(), raw }
    }

    fn call_row(id: &str, call: &str) -> Row {
        row(
            id,
            serde_json::json!({
                "type": "assistant",
                "content": [{ "type": "tool-call", "id": call, "name": "read" }],
            }),
        )
    }

    fn result_row(id: &str, call: &str) -> Row {
        row(
            id,
            serde_json::json!({
                "type": "tool",
                "content": [{ "type": "tool-result", "id": call, "result": { "output": "x" } }],
            }),
        )
    }

    fn calls_row(id: &str, calls: &[&str]) -> Row {
        let content: Vec<serde_json::Value> = calls
            .iter()
            .map(|call| serde_json::json!({ "type": "tool-call", "id": call, "name": "read" }))
            .collect();
        row(id, serde_json::json!({ "type": "assistant", "content": content }))
    }

    #[test]
    fn a_call_and_its_result_share_one_group() {
        let rows = [call_row("msg_1", "call_x"), result_row("msg_2", "call_x")];
        let groups = tool_groups(&rows);
        assert!(groups[0].is_some());
        assert_eq!(groups[0], groups[1]);
    }

    #[test]
    fn two_rows_claiming_one_call_id_are_one_exchange() {
        // A host that reuses a call id has broken the rule this map observes. The
        // safe reading is that the rows are one exchange: merging groups can only
        // make a fold refuse, while last-write-wins would leave the first call in a
        // group of its own — a pair a fold may split.
        let rows = [
            call_row("msg_1", "call_x"),
            call_row("msg_2", "call_x"),
            result_row("msg_3", "call_x"),
        ];
        let groups = tool_groups(&rows);
        assert!(groups[0].is_some());
        assert_eq!(groups[0], groups[1], "a shared call id must not separate the rows");
        assert_eq!(groups[2], groups[0], "the result joins the exchange its call names");
    }

    #[test]
    fn a_bridge_row_merges_both_exchanges() {
        // R1 owns call_a, R2 owns call_b, and R3 names both. If the bridge only
        // rebound R3, R2 would keep a group of its own and a fold could land
        // between R2 and R3 — the two halves of one exchange. The whole connected
        // component must be one group.
        let rows = [
            call_row("msg_1", "call_a"),
            call_row("msg_2", "call_b"),
            calls_row("msg_3", &["call_a", "call_b"]),
            result_row("msg_4", "call_a"),
            result_row("msg_5", "call_b"),
        ];
        let groups = tool_groups(&rows);
        assert!(groups[0].is_some(), "the bridge must produce a group");
        for (index, group) in groups.iter().enumerate().skip(1) {
            assert_eq!(*group, groups[0], "row {index} must join the bridged exchange");
        }
    }

    #[test]
    fn a_bridge_merges_exchanges_their_results_already_joined() {
        // The harder shape: both halves already carry their results when the
        // bridge arrives, so the merge has to reach rows that were grouped before
        // it was read, not only the rows the bridge names.
        let rows = [
            call_row("msg_1", "call_a"),
            result_row("msg_2", "call_a"),
            call_row("msg_3", "call_b"),
            result_row("msg_4", "call_b"),
            calls_row("msg_5", &["call_a", "call_b"]),
            result_row("msg_6", "call_b"),
        ];
        let groups = tool_groups(&rows);
        assert!(groups[0].is_some(), "the bridge must produce a group");
        for (index, group) in groups.iter().enumerate().skip(1) {
            assert_eq!(*group, groups[0], "row {index} must join the bridged exchange");
        }
    }

    #[test]
    fn a_result_before_its_call_still_joins_the_exchange() {
        // The host may hand the result in a snapshot that also contains the call,
        // in either order. The group comes from the call row whichever is read
        // first, so the pair cannot be split.
        let rows = [result_row("msg_1", "call_a"), call_row("msg_2", "call_a")];
        let groups = tool_groups(&rows);
        assert!(groups[0].is_some(), "a result whose call is present belongs to it");
        assert_eq!(groups[0], groups[1]);
    }

    #[test]
    fn a_result_without_its_call_stays_ungrouped() {
        // Nothing in this snapshot names the call, so there is no exchange to
        // belong to; inventing a group would let a fold refuse for no reason.
        let rows = [row("msg_1", serde_json::json!({ "type": "user", "text": "hi" })), result_row("msg_2", "call_absent")];
        let groups = tool_groups(&rows);
        assert!(groups[0].is_none());
        assert!(groups[1].is_none(), "an unattributed result is not an exchange");
    }

    #[test]
    fn results_that_share_a_missing_call_stay_ungrouped() {
        // Two results naming one call this snapshot does not carry are joined to
        // each other and to nothing else. The component has no seed, so it gets
        // no group id: there is no call row whose identity could name it, and a
        // fold may split two orphaned results without losing a call/result pair.
        let rows = [result_row("msg_1", "call_absent"), result_row("msg_2", "call_absent")];
        let groups = tool_groups(&rows);
        assert!(groups[0].is_none());
        assert!(groups[1].is_none(), "a component with no call row has no name");
    }

    #[test]
    fn an_empty_call_id_merges_rather_than_splits() {
        // A producer that writes an empty call id gives the exchange no name. The
        // safe reading is that the rows belong together: merging can only make a
        // fold refuse, while splitting a real pair is a request the provider
        // rejects. The cost is availability on a malformed snapshot, not safety.
        let rows = [call_row("msg_1", ""), result_row("msg_2", "")];
        let groups = tool_groups(&rows);
        assert!(groups[0].is_some());
        assert_eq!(groups[1], groups[0], "the result joins the call it names");
    }

    #[test]
    fn build_history_loads_rows_with_their_groups() {
        let rows = [
            row(
                "msg_0",
                serde_json::json!({ "type": "user", "text": "please read it" }),
            ),
            call_row("msg_1", "call_x"),
            result_row("msg_2", "call_x"),
        ];
        let history = match build_history(&rows) {
            Ok(history) => history,
            Err(error) => panic!("a fresh history accepts its first batch: {} {}", error.kind, error.detail),
        };
        let items = history.items();
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].group, None);
        assert!(items[1].group.is_some());
        assert_eq!(items[1].group, items[2].group);
    }
}
impl Plan {
    /// Ceiling on the summary this plan asks for and accepts, in `chars / 4`
    /// tokens.
    ///
    /// Two conditions have to hold at once, and each one alone is wrong:
    ///
    /// - *No growth*: the summary may not be larger than the material it
    ///   replaces. A fold whose summary outweighs its rows makes the projection
    ///   bigger and costs a model call. It may be exactly that size: a two-row
    ///   span of six tokens cannot be said in fewer tokens, and refusing it
    ///   would leave the rows unfolded and the request over budget for no gain.
    /// - *Share*: it must stay inside this plan's share of the material it
    ///   replaces (`leaf_bound` / `rollup_bound`), so a long conversation cannot
    ///   be collapsed into a summary as large as the rows it swallowed. Without
    ///   this, "no larger than the material" alone would let a nine-hundred-token
    ///   fold keep nine hundred tokens and the frontier would only ever grow.
    /// - *Window*: it must also stay inside the ceiling of the window it will be
    ///   charged into (`limit`, which callers pass already reduced by
    ///   `ceiling`). The share alone is not enough: `replaced / 4` grows
    ///   without limit as the material grows, so a fold of a hundred thousand
    ///   tokens would be allowed a summary of twenty-five thousand — a block no
    ///   request in this window could ever hold, and one that would make the
    ///   projection larger rather than smaller.
    ///
    /// Together they give the property the design asks for: the summary is never
    /// larger than the window's ceiling; a leaf is never larger than the share of
    /// whichever is larger, the material or the window, that the policy states; and
    /// a rollup is never larger than the merge share of the window, which is also
    /// the size at which `split_rollup` calls a block oversized, so a merge cannot
    /// create the block the splitter would take apart on the next sync. Both shares
    /// come from the same [`Policy`] the splitter reads, so the file that loosens
    /// one loosens the other with it.
    ///
    /// The leaf share is taken against whichever is larger, the window or the
    /// replaced material: sizing it on the window alone made every leaf bound
    /// seven tokens at a forty-token window, which no honest summary meets, and
    /// the fold could never be built at all.
    fn bound(&self, limit: u64, replaced: u64, policy: &Policy) -> u64 {
        match self {
            // The fold's three limits, and the reason each exists, are [`fold_bound`]'s.
            // A batched fold asks it once per unit, so a unit is accepted under
            // exactly the bound a whole-span fold of the same rows would be.
            Plan::Fold { .. } => fold_bound(limit, replaced, policy),
            // A rollup is not a way to release history — the leaves it retires
            // already did that — it is the way the checkpoint frontier stops
            // growing. Two blocks become one, which is the whole of the saving, so
            // the summary is capped at what it replaces and never given room to
            // grow: a merge that filled more than its children would cost a model
            // call and leave the request larger than it was.
            //
            // Equality is allowed on purpose. `split_rollup` only takes a block
            // apart when its children cost no more than the block does, so a block
            // that fills exactly `replaced` is still splittable in a window that
            // shrank, while a bound one token under would make every fully written
            // merge unsplittable and freeze the children's cost into the history.
            Plan::Rollup { .. } => rollup_bound(limit, policy.rollup_divisor)
                .min(replaced.max(1))
                .min(limit),
        }
    }

    /// The rows this plan stands for: the set a refusal is remembered against.
    ///
    /// A fold covers the rows its span cut. A merge covers the rows its children
    /// already hold, together — `Rollup::covered` is exactly that union, and it is
    /// the key that lets a refused merge be retried at a smaller ask instead of
    /// being asked the same question forever. The two keys cannot collide: a leaf
    /// key names rows no block holds, a merge key names rows that are already in
    /// blocks ("a merge covers no rows of its own" is a statement about *new*
    /// coverage, not about identity).
    fn covered_set(&self) -> Option<BTreeSet<MsgId>> {
        match self {
            Plan::Fold { span } => Some(span.covered.iter().copied().collect()),
            Plan::Rollup { rollup } => Some(rollup.covered.iter().copied().collect()),
        }
    }

    /// Tokens this plan would take out of the projection: the rows a fold covers,
    /// or the summaries a rollup restates. A fold covers rows only, so there is no
    /// block summary to add.
    fn replaces(&self, view: &RenderView, host: &DurableHost, shared: bool) -> u64 {
        match self {
            Plan::Fold { span } => {
                let covered: HashSet<MsgId> = span.covered.iter().copied().collect();
                view.slots
                    .iter()
                    .filter(|slot| match slot {
                        RenderSlot::Message { msg } => covered.contains(&msg.id),
                        RenderSlot::Summary { .. } => false,
                    })
                    .map(|slot| slot_tokens(slot, shared))
                    .fold(0u64, u64::saturating_add)
            }
            Plan::Rollup { rollup } => {
                let state = host.kernel.state();
                rollup
                    .children
                    .iter()
                    .filter_map(|child| state.blocks.get(child))
                    .map(|block| budget::estimate_tokens(&block.summary))
                    .fold(0u64, u64::saturating_add)
            }
        }
    }

    /// Which versioned template this plan's prompt is written from.
    fn kind(&self) -> fold_prompt::PromptKind {
        match self {
            Plan::Fold { .. } => fold_prompt::PromptKind::Summary,
            Plan::Rollup { .. } => fold_prompt::PromptKind::Rollup,
        }
    }
}

/// The number the prompt asks a summariser to write to.
///
/// `bound` is what the daemon accepts, and it is not a number to write to: an
/// answer written to the bound sits exactly on the edge the refusal is decided at,
/// so a model that fills the ask to the token has no room at all. The live pilot
/// measured that behaviour — 11,758 and 13,128 tokens against a stated 11,562, both
/// refused, each after a minute and a half of a blocked turn — because the prompt's
/// number was the acceptance limit itself. So the ask holds a quarter of the bound
/// back as headroom, and the operator's `summary_max_tokens` (`docs/settings.md`,
/// "the answer's bound") caps it for the same reason: a shorter answer is also a
/// shorter model call.
///
/// A span whose summary was already refused is asked for half of the previous
/// ask: the refusal is the only measurement of that summariser's overshoot there
/// is, and asking the same number again is the repetition that cost the live pilot
/// ~180 s over two proposals. The retry never asks for as much as the answer that
/// was refused. A refusal of one token or none is not a measurement of overshoot —
/// an empty answer measures zero — and asking for a single token would be a fold
/// that cannot say anything, so those keep the computed ask.
fn summary_target(bound: u64, refused: Option<u64>, policy: &Policy) -> u64 {
    let headroom = (bound / 4).max(1);
    let base = bound.saturating_sub(headroom).max(1).min(policy.summary_max.max(1));
    // The configured writing target caps the first ask too, for a pressure leaf and a
    // rollup as well as an economic leaf. The refusal ladder below only lowers it.
    let base = match policy.fold_target {
        0 => base,
        target => base.min(target.max(1)),
    };
    match refused {
        Some(size) if size > 1 => base.saturating_div(2).max(1).min(size.saturating_sub(1).max(1)),
        _ => base,
    }
}

/// One economic fold as a single unit: the span the planner chose, asked for the file's
/// target and accepted up to twice that. The bound never exceeds what the span
/// releases, because a summary longer than the rows it replaces cannot help.
///
/// A single unit is used even where the pressure path would cut the span into several:
/// the economic span is the one run the planner found due, and its ask is the one number
/// the file states.
fn economic_unit(covered: &[MsgId], replaced: u64, target: u64) -> Unit {
    let bound = target.saturating_mul(2).min(replaced);
    Unit { covered: covered.to_vec(), replaced, bound, target: target.min(bound) }
}

/// The economic trigger's plan for one pass, or none.
///
/// The oldest leaf run whose eligible mass reaches the range comes first. Only when no
/// leaf is due, and this pass may merge, does `rollup_when_due` offer a merge under the
/// tier thresholds and tier mass share. A span or merge already refused for these rows
/// is not offered again, so a refused answer is not asked forever. The planner keeps the
/// newest `fold_keep_tail_tokens` out of every run.
fn economic_plan(
    host: &DurableHost,
    view: &RenderView,
    econ: &EconomicLimits,
    suppressed: &Suppression,
    refused: &LeafRefusals,
    names: &[String],
    withheld: &BTreeSet<MsgId>,
    policy: &Policy,
    merging: bool,
    floor: u64,
) -> Option<Plan> {
    match economic_leaf(host, view, econ, refused, names, withheld, policy, floor)? {
        EconomicLeaf::Due(plan) => Some(plan),
        EconomicLeaf::NotDue(_) if merging => {
            economic_rollup(host, view, econ, suppressed, refused, withheld).map(|rollup| Plan::Rollup { rollup })
        }
        EconomicLeaf::NotDue(_) => None,
    }
}

/// What the economic trigger finds among the rows no summary covers yet.
enum EconomicLeaf {
    /// The fold to offer.
    Due(Plan),
    /// The largest eligible mass, short of the range.
    NotDue(u64),
}

/// The oldest run the economic trigger may fold: due by mass, and one this daemon can offer.
///
/// The kernel's planner knows mass and groups. What only the daemon knows goes in as walls:
/// a row withheld from the request, a row it cannot read or whose tool is still running, and
/// a row nothing names (see `unnamed_barrier`). A run that still cannot be offered, because
/// an exchange in it does not fit the prompt, it releases less than the floor, or its summary
/// was refused too often, becomes a wall as well, and the planner is asked again. Otherwise the
/// oldest run would be planned and dropped on every sync, and nothing behind it would ever fold.
fn economic_leaf(
    host: &DurableHost,
    view: &RenderView,
    econ: &EconomicLimits,
    refused: &LeafRefusals,
    names: &[String],
    withheld: &BTreeSet<MsgId>,
    policy: &Policy,
    floor: u64,
) -> Option<EconomicLeaf> {
    let marks = history_marks(&host.history);
    let limits = EconomicPolicy {
        fold_range_tokens: econ.range,
        fold_keep_tail_tokens: econ.tail,
        min_messages: policy.min_covered,
    };
    let mut walls: HashSet<MsgId> = view
        .slots
        .iter()
        .filter_map(|slot| match slot {
            RenderSlot::Message { msg } => Some(msg.id),
            _ => None,
        })
        .filter(|id| withheld.contains(id) || unnamed_barrier(host, names, *id) || row_wall(host, *id))
        .collect();
    loop {
        let planned = plan_economic(&host.kernel, &host.history, view, &limits, &walls, &budget::CharsPerToken).ok()?;
        let run = match planned {
            EconomicPlan::Due(selection) => selection.span?.covered,
            EconomicPlan::NotDue(NotDue::BelowThreshold { found, .. }) => return Some(EconomicLeaf::NotDue(found)),
            EconomicPlan::NotDue(NotDue::NothingEligible) => return Some(EconomicLeaf::NotDue(0)),
        };
        // The run is cut to the prompt budget the pressure path uses. A prefix of the
        // oldest run keeps its start, so the span is still the one the planner chose.
        let fitted = fit_span(host, run.clone(), policy.prompt_chars, policy.min_covered, policy.row_chars, u64::MAX);
        if let Some(covered) = fitted {
            let set: BTreeSet<MsgId> = covered.iter().copied().collect();
            let plan = Plan::Fold { span: Span { covered } };
            if !refused.exhausted(marks, &set) && plan.replaces(view, host, policy.shared) >= floor {
                return Some(EconomicLeaf::Due(plan));
            }
        }
        // Every pass takes at least one row out of the plan, so this ends.
        walls.extend(run);
    }
}

/// Whether a row without a host id must stay out of every fold.
///
/// A lowered tool result has no id of its own. The shim removes it together with the row
/// that states its call, so it may be folded when a row of its group has a name; a planned
/// run always holds the whole group. A row nothing names cannot be taken out of the request,
/// and a summary over it would say its text twice. See `paired` for the pressure path's rule.
fn unnamed_barrier(host: &DurableHost, names: &[String], id: MsgId) -> bool {
    if named(names, host, id) {
        return false;
    }
    match host.history.get(id).and_then(|message| message.group) {
        Some(group) => !host.history.members(group).iter().any(|member| named(names, host, member.id)),
        None => true,
    }
}

/// The rollup the economic trigger offers when no leaf is due: the tier gate's first
/// candidate, unless a refusal, a suppression or a withheld row rules it out. The planner
/// and the status mass both call this, so a rollup counts toward the gate exactly when a
/// sync would offer it.
fn economic_rollup(
    host: &DurableHost,
    view: &RenderView,
    econ: &EconomicLimits,
    suppressed: &Suppression,
    refused: &LeafRefusals,
    withheld: &BTreeSet<MsgId>,
) -> Option<Rollup> {
    let view_tokens = budget::view_tokens(view, &budget::CharsPerToken);
    let RollupDue::Due(rollup) =
        rollup_when_due(&host.kernel, &host.history, &RollupPolicy { max_children: 2 }, &econ.gate, view_tokens, &budget::CharsPerToken)
    else {
        return None;
    };
    let marks = history_marks(&host.history);
    let set: BTreeSet<MsgId> = rollup.covered.iter().copied().collect();
    let fresh = !suppressed.holds(&host.history, &set)
        && !refused.exhausted(marks, &set)
        && !set.iter().any(|id| withheld.contains(id));
    fresh.then_some(rollup)
}

/// The mass the economic trigger counts for a view: the range once a due leaf run or an
/// offerable rollup reaches it, otherwise the eligible mass the planner found short of it.
/// Status reads this; the planner acts on the same leaf and rollup decisions.
fn economic_eligible_mass(
    host: &DurableHost,
    view: &RenderView,
    econ: &EconomicLimits,
    suppressed: &Suppression,
    refused: &LeafRefusals,
    names: &[String],
    withheld: &BTreeSet<MsgId>,
    policy: &Policy,
    floor: u64,
) -> Option<u64> {
    match economic_leaf(host, view, econ, refused, names, withheld, policy, floor)? {
        EconomicLeaf::Due(_) => Some(econ.range),
        EconomicLeaf::NotDue(_) if economic_rollup(host, view, econ, suppressed, refused, withheld).is_some() => Some(econ.range),
        EconomicLeaf::NotDue(found) => Some(found),
    }
}

/// Whether a pending proposal's lease still runs. Sync releases a lapsed lease and status
/// reads the lease with this same test, so both judge an expired proposal the same way.
fn lease_running(pending: &Pending) -> bool {
    pending.issued.elapsed() < FOLD_LEASE
}

/// The next thing the policy wants done, in the order it prefers.
///
/// One producer is named here, the summariser, because span choice is the
/// daemon's and it does not read the ledger store. Who *writes* a fold's
/// replacement is not decided by this function: `commit` takes the text from its
/// caller. The one thing the daemon does differently once
/// `policy.auto_compression` is on is state the span facts the host needs to
/// make that choice ([`Session::span_facts`]), alongside the proposal itself; at
/// the shipped value the proposal is byte-identical to today's.
fn plan_for(
    host: &DurableHost,
    view: &RenderView,
    limit: u64,
    keep: usize,
    suppressed: &Suppression,
    refused: &LeafRefusals,
    names: &[String],
    withheld: &BTreeSet<MsgId>,
    policy: &Policy,
    merging: bool,
    floor: u64,
) -> Option<Plan> {
    summariser_plan(
        host, view, limit, keep, suppressed, refused, names, withheld, policy, merging, floor,
    )
}

/// The plan only the summariser can write: the next thing the policy wants done,
/// in the order it prefers.
///
/// Merging comes first once the frontier has grown to the configured cap — two
/// standing blocks by default — even when a run of rows is still foldable:
/// covering rows forever leaves the blocks that already stand for the older
/// conversation in the projection side by side, and nothing else retires them.
/// Below the cap, covering rows is preferred because it releases the most — one
/// block replaces the rows it stands for with one text. Either way a merge or a
/// leaf fold that was just refused for producing an oversized summary, or a merge
/// that would put back together a block the splitter took apart, is not offered
/// again: each is the same question asked a second time, with the same answer,
/// until the host's rows change.
fn summariser_plan(
    host: &DurableHost,
    view: &RenderView,
    limit: u64,
    keep: usize,
    suppressed: &Suppression,
    refused: &LeafRefusals,
    names: &[String],
    withheld: &BTreeSet<MsgId>,
    policy: &Policy,
    merging: bool,
    floor: u64,
) -> Option<Plan> {
    // A full record offers no merge at all. The alternative — offering one whose
    // refusal could not be remembered — would repeat forever, and evicting an
    // earlier suppression would put back a block the rule still protects. No merge
    // is a decision the daemon can keep; a refused one it forgets is not.
    //
    // `merging` is the caller's second pass (`Self::maybe_propose`): a merge has
    // already been judged and declined this turn, so this pass plans the leaf fold
    // that merge was standing in front of. The pair is not even derived — a merge
    // this pass could offer would be the same pair the first pass refused.
    let merged = if !merging || suppressed.full(&host.history) {
        None
    } else {
        // The refusal is part of the search, not a filter over its first answer.
        // A split leaves its two copies where the block stood, so the pair those
        // copies make sorts before anything else and is exactly the pair the
        // record remembers; asking for the oldest pair and then discarding it
        // would offer a leaf fold while a legal pair stood one row further on,
        // for as long as the host sent the same rows. A merge may not put a
        // withheld row behind a summary either, for the same reason a fold may
        // not: the summary would name a row the shim was promised was gone. And a
        // merge whose answer came back over the bound twice is stood down here,
        // by the same record a leaf uses: the first refusal is retried at the
        // smaller ask `summary_target` computes from it, the second is spent.
        adjacent_same_tier(host, policy.wide_merge.max(1), rollup_bound(limit, policy.rollup_divisor), &|covered: &[MsgId]| {
            let covered: BTreeSet<MsgId> = covered.iter().copied().collect();
            !suppressed.holds(&host.history, &covered)
                && !refused.exhausted(history_marks(&host.history), &covered)
                && !covered.iter().any(|id| withheld.contains(id))
        })
    };
    let standing = host
        .kernel
        .state()
        .blocks
        .values()
        .filter(|block| block.is_active())
        .count();
    // A merge is offered when the frontier is at its cap: that is the only thing
    // it is for. Below the cap a leaf fold is preferred and a merge is only the
    // last resort — and only when a pair exists, which a frontier of one block
    // cannot supply.
    //
    // A batched policy retires the eager merge: cutting the span already keeps
    // every checkpoint small, so the reason to merge early — a standing frontier
    // of blocks too coarse to page cheaply — is what the cut removes. The merge
    // stays available as the last resort below, which is the one case it is still
    // for: nothing left to fold and a pair standing.
    //
    // A width above one reinstates it. Retiring a frontier is the whole point of a
    // wide merge, and a last-resort merge only runs once the span is gone, which
    // under a cut is rare; leaving the gate shut would make the width inert in the
    // arm that asks for it. Width one keeps the batched rule exactly, so neither
    // shipped behaviour nor the batched arm changes.
    let eager = policy.span_target == 0 || policy.wide_merge > 1;
    if eager && standing >= policy.frontier_cap {
        if let Some(rollup) = merged {
            return Some(Plan::Rollup { rollup });
        }
    }
    if let Some(span) =
        next_span(host, view, keep, names, withheld, policy.min_covered, policy.prompt_chars, floor, policy.row_chars, policy.release_cap, policy.shared)
    {
        // A leaf fold is offered again after one over-bound refusal — what that
        // refusal rejects is the summary the caller wrote, not the rows the
        // proposal named, so the same span with a smaller answer is a different
        // question (checks/bound.ts pins that retry). Once the retry is spent,
        // though, the span is stood down for this history: asking it a third time
        // buys the same refusal, which is how the live pilot blocked three turns
        // in a row on rows it had already refused twice. A merge follows the same
        // rule through the same record (`Session::commit` writes it, the merge
        // filter above reads it): the pilot's 5- and 7-refusal merges were the
        // same pair re-asked at an identical ask, so one retry at the smaller ask
        // and then silence is what a merge is worth.
        // The comparison arm spends one crossing on the first unit of the cut and
        // leaves the rest of the rows standing for the next crossing. It narrows
        // the plan to that unit here, because the span is one thing read four
        // times: the prompt offers it, the floor judges it, the refusal record
        // marks it and the commit's exact partition is checked against it. A plan
        // that kept the whole span while its units named a prefix would offer one
        // set of rows and commit another, which `partition_defect` refuses as a
        // defect — the arm has to ask for the unit it spends, not for the cut.
        let span = if one_unit_only() && policy.span_target > 0 {
            match cut_span(host, view, &span, policy.span_target, policy.shared).into_iter().next() {
                Some(unit) => unit,
                None => span,
            }
        } else {
            span
        };
        let covered: BTreeSet<MsgId> = span.covered.iter().copied().collect();
        if !refused.exhausted(history_marks(&host.history), &covered) {
            return Some(Plan::Fold { span });
        }
    }
    merged.map(|rollup| Plan::Rollup { rollup })
}

/// The widest run of neighbouring blocks worth merging, at the lowest tier that
/// has one, up to the requested width — or, at a width of one, the frozen pair
/// rule in [`oldest_same_tier_pair`], which is a different search.
///
/// `allowed` is the caller's rule for a pair's rows — a merge this history has
/// already refused, or one that would put a withheld row behind a summary, is
/// skipped and the search goes on to the next pair. It has to be part of the
/// search rather than a filter over the answer: a split leaves its copies where
/// the block stood, so the refused pair sorts first, and dropping only the first
/// answer would hide every legal pair behind it.
///
/// Merging is a binary counter rather than a greedy pairing: two blocks of one
/// tier become a single block one tier up, so a frontier of `n` leaves stands at
/// most `log2(n)` deep and the oldest material is carried up in carry chains
/// instead of being read again. Three properties follow, and each is a rule here.
///
/// Only equal tiers pair. The kernel would accept a parent over children of
/// different tiers — `for_children_checked` takes the deepest and adds one — and
/// would label that parent a generation above both, but its summary would then
/// describe children standing at different distances from the rows. Two blocks
/// one tier apart are therefore never merged, even when they are the only
/// neighbours left; the frontier waits for the missing sibling.
///
/// Neighbours must cover one unbroken stretch. A block whose coverage has a hole
/// cannot honestly be placed between two others, so it is skipped and it breaks
/// the run the same way an uncovered row does. Skipping keeps the pair honest;
/// the alternative is a merge whose covered range names rows no child stands for.
///
/// Up to `width` blocks per proposal. A merge still never cascades inside a single
/// proposal, and the carry chain continues on a later sync if the frontier is
/// still above the cap; what the width changes is how many neighbours one summary
/// may stand for. A run is only taken when it fits: the same three properties hold
/// at any width — equal tiers, one unbroken stretch of rows, and no more children
/// than the rollup bound can hold.
///
/// The order here is tier first and rows second, which is what makes the width
/// useful: the lowest rung is the one a wider run can still fit under the rollup
/// bound. It is also why this ordering cannot serve a width of one — it would
/// reach a young pair on a low rung before an old pair on a high one, and the
/// frozen rule takes the old pair. The `width <= 1` branch at the top hands that
/// case back to the frozen body instead.
fn adjacent_same_tier(
    host: &DurableHost,
    width: usize,
    ceiling: u64,
    allowed: &dyn Fn(&[MsgId]) -> bool,
) -> Option<Rollup> {
    // A width of one is the frozen rule, and it is a different search rather than
    // the narrowest run of this one: the frozen rule takes the oldest adjacent
    // equal-tier pair wherever it sits, while the loop below orders by tier before
    // it orders by row, so at a width of one it can answer with a younger pair on
    // a lower rung that the frozen rule would never have chosen. The branch keeps
    // the frozen body itself, so the default policy runs the search it always ran.
    if width <= 1 {
        return oldest_same_tier_pair(host, allowed);
    }
    let state = host.kernel.state();
    let items = host.history.items();
    let mut rows: Vec<(usize, usize, BlockId, u8, u32)> = Vec::new();
    for (id, block) in &state.blocks {
        if !block.is_active() || block.tier == u8::MAX {
            continue;
        }
        let mut first = None;
        let mut last = 0usize;
        let mut covered = 0usize;
        for (at, message) in items.iter().enumerate() {
            if matches!(state.accounting.get(&message.id), Some(seen) if seen.cover == Some(*id)) {
                first.get_or_insert(at);
                last = at;
                covered += 1;
            }
        }
        let Some(first) = first else { continue };
        // A hole in the coverage means the block is not one stretch of rows, so
        // it cannot sit between two neighbours.
        if covered != last - first + 1 {
            continue;
        }
        rows.push((first, last, *id, block.tier, block.refolds));
    }
    // Coverage is disjoint, so the first row identifies a block uniquely.
    rows.sort_by_key(|row| row.0);
    // The rows a run covers must be adjacent in the rendered order as well as in
    // the rows, and a tool exchange is indivisible: a merge whose range cut one
    // would hand the provider half a call/result pair inside a single summary.
    // Blocks are built out of whole exchanges, so this only skips a frontier a
    // split left in a shape the fold rule would not have made.
    //
    // Only one tier's blocks are in one run: the mixed-tier rule stands
    // whichever width is asked for, because a merge of neighbours one generation
    // apart is the shape that compounds tiers.
    //
    // The search order is the policy, and it is total: lowest tier first, then the
    // oldest run, then the widest run at that run's left edge. Nothing here reads a
    // hash map without sorting it first, so two processes over the same history
    // propose the same merge. Taking the widest first is what makes a refusal
    // cheap: the retry at `width - 1` is the same left edge and the same tier, a
    // prefix of what was just refused, so it is the next candidate rather than a
    // different question.
    let size = |block: BlockId| -> u64 {
        state
            .blocks
            .get(&block)
            .map(|inner| budget::estimate_tokens(&inner.summary))
            .unwrap_or(0)
    };
    let widest = width.max(2).min(rows.len());
    let mut tiers: Vec<u8> = rows.iter().map(|row| row.3).collect();
    tiers.sort_unstable();
    tiers.dedup();
    for tier in tiers {
        for start in 0..rows.len() {
            if rows[start].3 != tier {
                continue;
            }
            let mut run = start + 1;
            while run < rows.len() && rows[run].3 == tier && rows[run].0 == rows[run - 1].1 + 1 {
                run += 1;
            }
            let most = widest.min(run - start);
            for take in (2..=most).rev() {
                let children = &rows[start..start + take];
                // What the merged summary would have to stand for, priced the way
                // `Plan::replaces` prices a rollup. Above the rollup bound the
                // merge is one `split_rollup` would take apart on the next sync, so
                // a narrower run is tried instead of this one.
                let replaced: u64 = children.iter().map(|row| size(row.2)).sum();
                if replaced > ceiling {
                    continue;
                }
                let covered: Vec<MsgId> = items[children[0].0..=children[take - 1].1]
                    .iter()
                    .map(|message| message.id)
                    .collect();
                if !(whole_groups(&host.history, &covered) && allowed(&covered)) {
                    continue;
                }
                let picked: Vec<_> = children.iter().map(|row| (row.2, row.4)).collect();
                return rollup_over(host, &picked, covered, tiers::deeper(tier));
            }
        }
    }
    None
}

/// The frozen merge rule: the first adjacent equal-tier pair in row order.
///
/// This is the search every build before the width option ran, kept as its own
/// body so a width of one takes it unchanged. It is not a narrow case of
/// [`adjacent_same_tier`]'s loop: this rule lets the oldest pair win whatever rung
/// it sits on, while that loop orders by tier first, and it prices no candidate
/// against the rollup bound because a pair of two is always inside it.
///
/// `allowed` is the caller's rule for a pair's rows — a merge this history has
/// already refused, or one that would put a withheld row behind a summary, is
/// skipped and the search goes on to the next pair. It has to be part of the
/// search rather than a filter over the answer: a split leaves its copies where
/// the block stood, so the refused pair sorts first, and dropping only the first
/// answer would hide every legal pair behind it.
fn oldest_same_tier_pair(host: &DurableHost, allowed: &dyn Fn(&[MsgId]) -> bool) -> Option<Rollup> {
    let state = host.kernel.state();
    let items = host.history.items();
    let mut rows: Vec<(usize, usize, BlockId, u8, u32)> = Vec::new();
    for (id, block) in &state.blocks {
        if !block.is_active() || block.tier == u8::MAX {
            continue;
        }
        let mut first = None;
        let mut last = 0usize;
        let mut covered = 0usize;
        for (at, message) in items.iter().enumerate() {
            if matches!(state.accounting.get(&message.id), Some(seen) if seen.cover == Some(*id)) {
                first.get_or_insert(at);
                last = at;
                covered += 1;
            }
        }
        let Some(first) = first else { continue };
        // A hole in the coverage means the block is not one stretch of rows, so
        // it cannot sit between two neighbours.
        if covered != last - first + 1 {
            continue;
        }
        rows.push((first, last, *id, block.tier, block.refolds));
    }
    // Coverage is disjoint, so the first row identifies a block uniquely.
    rows.sort_by_key(|row| row.0);
    // The pair must be adjacent in the rendered order as well as in the rows, and
    // a tool exchange is indivisible: a merge whose range cut one would hand the
    // provider half a call/result pair inside a single summary. Blocks are built
    // out of whole exchanges, so this only skips a frontier a split left in a
    // shape the fold rule would not have made.
    //
    // The two blocks need not share a tier in the frozen signature, but the only
    // call is `attempt(true)`: a mixed pair stands above both children, so its
    // tier would be `deeper(max(children))` while one child sits two generations
    // below it, and that compounds along a lineage (`checks/tiers.ts`: "every
    // parent sits exactly one tier above its children"). Waiting for an equal-tier
    // neighbour is correct even when it means a turn merges nothing: the next leaf
    // fold produces the partner.
    let attempt = |same_tier: bool| {
        rows.windows(2)
            .filter(|pair| pair[1].0 == pair[0].1 + 1)
            .filter(|pair| !same_tier || pair[1].3 == pair[0].3)
            .find_map(|pair| {
                let covered: Vec<MsgId> = items[pair[0].0..=pair[1].1]
                    .iter()
                    .map(|message| message.id)
                    .collect();
                (whole_groups(&host.history, &covered) && allowed(&covered))
                    .then_some((pair, covered))
            })
    };
    // This search prices nothing against `rollup_bound`, while the `wide_merge_width
    // > 1` loop above rejects a pair whose merged rows would land over the ceiling.
    // The asymmetry is deliberate: this is the frozen rule, extracted verbatim, and
    // a build that started refusing pairs here would change which merge the shipped
    // policy makes. The request is bounded all the same — `commit` refuses an answer
    // over the bound the proposal was issued with (`over_bound`), leaving the blocks
    // where they stood — so an oversized pair costs a paid call that is thrown away
    // and one recorded refusal, never a merge that lands above the bound.
    let (pair, covered) = attempt(true)?;
    rollup_over(host, &[(pair[0].2, pair[0].4), (pair[1].2, pair[1].4)], covered, tiers::deeper(pair[0].3.max(pair[1].3)))
}

/// A rollup over blocks of this store, with the summaries they hold now.
fn rollup_over(host: &DurableHost, children: &[(BlockId, u32)], covered: Vec<MsgId>, tier: u8) -> Option<Rollup> {
    let blocks = &host.kernel.state().blocks;
    Some(Rollup {
        store: host.kernel.identity().0,
        children: children.iter().map(|(id, _)| *id).collect(),
        covered,
        versions: children.iter().map(|(_, version)| *version).collect(),
        summaries: children.iter().map(|(id, _)| blocks.get(id).map(|block| block.summary.clone())).collect::<Option<_>>()?,
        tier,
    })
}

/// least half of `window`, the working window the caller already reduced to the
/// ceiling — three quarters of the provider limit, so the floor is three eighths
/// of what the provider is told — or, when that row belongs to a tool exchange,
/// every member of the exchange the projection still shows.
///
/// A group is atomic in a fold, so it must be atomic here too. Excluding one
/// member would leave a tool call whose result is gone (or the reverse), and a
/// provider refuses that sequence; excluding the whole exchange removes a legal
/// step instead of corrupting one. A group with a member inside a summary block
/// is not a candidate at all: the covered part cannot be omitted by this
/// proposal, so the exchange could only be half-excluded.
///
/// Only rows outside the kept tail are candidates, and never the last two rows.
/// Exclusion is permanent, and the tail is what the request is actually about: a
/// single conspicuous row there is a reason to report the request as unsafe, not
/// a reason to stop showing the turn that caused it. `keep` is a budget
/// heuristic and collapses to zero on a one- or two-row projection, so the floor
/// of two is applied here rather than trusted from the caller. The payload must
/// also carry tool output: exclusion is for what a tool printed, not for what a
/// person wrote.
fn payload_exchange(
    view: &RenderView,
    history: &History,
    window: u64,
    keep: usize,
    names: &[String],
    covered_by_block: &HashSet<MsgId>,
    withheld: &BTreeSet<MsgId>,
    shared: bool,
) -> Option<Vec<MsgId>> {
    // `window` is the working window: `structure` passes `ceiling(self.limit)`, so
    // the floor below is half of three quarters of the provider's limit.
    let floor = (window / 2).max(1);
    let end_index = view.slots.len().saturating_sub(keep.max(2));
    let nameable = |id: MsgId| -> bool {
        history
            .position(id)
            .and_then(|position| names.get(position))
            .map(|name| !name.is_empty())
            .unwrap_or(false)
    };
    // A row a block already stands for is not withholding material, whatever the
    // projection happens to show. Withholding it would record an obligation naming
    // that row while the block's summary still names it in `covers`, and `report`
    // refuses a summary that reaches a withheld row — so the split, the merge and
    // every later fold over that block would fail from then on, and the obligation
    // itself would outlive the window that caused it. The row is covered, so its
    // size is already the summary's business; the counter should shrink the block,
    // not pretend the row is gone.
    let free = |id: MsgId| -> bool { !covered_by_block.contains(&id) };
    // A row this history already withheld is not a candidate either, and for a
    // plainer reason: the projection no longer carries it. Choosing it again would
    // record a second obligation for the same rows, change nothing the shim can
    // see, and end the loop in `structure` on a move that did nothing — which is
    // how a badly over-budget turn stopped after one exchange while five more
    // were still there to take.
    let gone = |id: MsgId| -> bool { withheld.contains(&id) };
    let visible: Vec<MsgId> = view.slots[..end_index]
        .iter()
        .filter_map(|slot| match slot {
            RenderSlot::Message { msg } => Some(msg.id),
            RenderSlot::Summary { .. } => None,
        })
        .collect();
    for slot in &view.slots[..end_index] {
        let RenderSlot::Message { msg } = slot else { continue };
        if slot_tokens(slot, shared) < floor {
            continue;
        }
        match history.get(msg.id).and_then(|message| message.group) {
            None => {
                // The shim removes a row by id, so a row with no id would keep its
                // text in the request while the daemon believed it gone. It is
                // never a candidate.
                if free(msg.id) && !gone(msg.id) && nameable(msg.id) && carries_tool_output(&msg.content) {
                    return Some(vec![msg.id]);
                }
            }
            Some(group) => {
                let members: Vec<&folder_core::history::Message> = history.members(group);
                let ids: Vec<MsgId> = members.iter().map(|message| message.id).collect();
                // A grouped exchange qualifies through its result, not through
                // whichever member happens to be large. Every member has to be a
                // candidate on its own terms: a group withheld in part would put a
                // call on the wire with no result, which is the one thing the shim
                // refuses to build.
                if ids
                    .iter()
                    .all(|id| visible.contains(id) && free(*id) && !gone(*id) && nameable(*id))
                    && members.iter().any(|message| carries_tool_output(&message.content))
                {
                    return Some(ids);
                }
            }
        }
    }
    None
}

/// Whether a stored row carries tool output.
///
/// Permanent exclusion is for payload — a tool result too large to summarise —
/// and not for prose. Dropping something the user or the assistant wrote would
/// answer a different question while looking like housekeeping, so a large
/// prose row is reported as unsafe instead of being excluded. Which rows are
/// payload is the row model's answer: a live OC2 row carries its output inside an
/// assistant message, a split result row carries it as its own row, and an opaque
/// row is never payload because no fold stands for the rest of it.
fn carries_tool_output(content: &str) -> bool {
    match parse_raw(stored_text(content)) {
        Some(raw) => rows::classify(&raw).carries_tool_output(),
        None => false,
    }
}

/// A digest leaf: one row, no block, at the summary rung.
///
/// `tiers::SUMMARY` is the rung the kernel names for a childless fold ("A fold with
/// no children is a plain summary of messages and sits at [SUMMARY]"), so a later
/// `for_children` over it lands one rung higher instead of below the summary rung.
fn leaf_op(reference: MsgRef, summary: String) -> Op {
    Op::Fold { sources: vec![reference], children: Vec::new(), summary, tier: tiers::SUMMARY }
}

/// What a fold the daemon emits may claim, checked before the kernel sees it.
///
/// `Op::Fold` is this daemon's one-row form: a fold that names its sources directly
/// stands for exactly one row and consumes no block. A fold over a run of rows is
/// `Op::FoldRange`, which names a span instead.
///
/// A merge is the other legal form: it consumes blocks and names no rows. Mixing the
/// two — rows *and* children — is a shape the daemon never means.
///
/// The kernel does not enforce either rule: `Defect::EmptySources` fires only when
/// sources *and* children are empty, and `check_tier_above_children` refuses only a
/// parent shallower than its child, so a childless fold over several rows — or a
/// fold that ties its child — is accepted. The shape is stated here and every
/// proposal is held to it at [`prepare`], so no later caller can bypass it.
fn admit(ops: &[Op]) -> Result<(), String> {
    for op in ops {
        let Op::Fold { sources, children, .. } = op else { continue };
        // A merge stands for blocks and names no rows; a digest leaf stands for one
        // row and consumes no block. Anything that mixes the two, or a childless
        // fold that names zero or several rows, is a shape the daemon never means
        // and the kernel would accept.
        if children.is_empty() {
            if sources.len() != 1 {
                return Err(format!(
                    "a fold with no children stands for exactly one row, not {}",
                    sources.len()
                ));
            }
        } else if !sources.is_empty() {
            return Err(format!(
                "a fold that consumes blocks names no rows, not {}",
                sources.len()
            ));
        }
    }
    Ok(())
}

/// The one path from a proposal to the kernel.
///
/// Every commit goes through here rather than calling `Kernel::prepare` directly, so
/// a shape the kernel leaves to policy is checked once, in one place: [`admit`] runs
/// first, and a refused shape never reaches the kernel.
fn prepare(host: &DurableHost, def: ProposalDef) -> Result<Prepared, Failure> {
    admit(&def.ops).map_err(|reason| Failure::new("leaf_shape", &reason))?;
    host.kernel.prepare(&host.history, def).map_err(|e| Failure::new("prepare", &format!("{e:?}")))
}

/// The first and last reference the issued view holds for these messages.
/// Captures the material of one span when its proposal is made. The selection
/// names the span's endpoints, rows and group membership as the view shows them;
/// `Detached::of_span` reads the rest from the kernel and the history. `None` when a
/// covered row is not in the view.
fn detach_span(host: &DurableHost, view: &RenderView, covered: &[MsgId]) -> Option<Detached> {
    let first = covered.first()?;
    let last = covered.last()?;
    let reference = |id: &MsgId| {
        view.slots.iter().find_map(|slot| match slot {
            RenderSlot::Message { msg } if msg.id == *id => Some(msg.clone()),
            _ => None,
        })
    };
    let start = reference(first)?;
    let end = reference(last)?;
    let sources = covered
        .iter()
        .map(|id| {
            let message = host.history.get(*id)?;
            Some(SourceMessage {
                msg: message.id,
                seq: message.seq,
                group: message.group,
                content: message.content.clone(),
            })
        })
        .collect::<Option<Vec<_>>>()?;
    // The gross figure the selection states: what the covered contents measure as.
    let estimated_release = covered
        .iter()
        .filter_map(|id| host.history.get(*id))
        .map(|message| budget::estimate_tokens(&message.content))
        .sum();
    let source_text = sources.iter().map(|source| source.content.as_str()).collect::<Vec<_>>().join("\n");
    let selection = Selection {
        store: host.kernel.identity().0,
        view: view.id,
        epoch: host.history.epoch(),
        history_rev: host.history.rev(),
        order: host.history.items().iter().map(|message| message.id).collect(),
        span: Some(SelectedSpan {
            start: RangePoint::Msg(start),
            end: RangePoint::Msg(end),
            covered: covered.to_vec(),
            sources,
            accounted: covered
                .iter()
                .map(|id| {
                    host.kernel
                        .state()
                        .accounting
                        .get(id)
                        .copied()
                        .unwrap_or(Accounted { retain: true, cover: None, omit: None })
                })
                .collect(),
            tier: LEAF_TIER,
            source_text,
            estimated_release,
        }),
    };
    Detached::of_span(&host.kernel, &host.history, &selection)
}

/// The commit's proposal, built by re-establishing every captured unit on `base`.
/// The units' operations are kept in the order the prompt presented them, and each
/// message covered by a unit is covered by that unit's index; every other message
/// is carried, so rows appended since the offer stay verbatim. `Err(None)` means the
/// material was never captured; `Err(Some(_))` names the rule that failed.
fn reestablished(
    host: &DurableHost,
    pending: &Pending,
    parts: &[String],
    base: ViewId,
) -> Result<ProposalDef, Option<ReestablishError>> {
    let captured = pending.detached.as_ref().ok_or(None)?;
    let id = ProposalId(pending.proposal);
    match &pending.plan {
        Plan::Fold { .. } => {
            if captured.len() != parts.len() || captured.len() != pending.units.len() {
                return Err(None);
            }
            let mut ops = Vec::with_capacity(captured.len());
            let mut owner: HashMap<MsgId, usize> = HashMap::new();
            for (index, ((unit, material), part)) in pending.units.iter().zip(captured).zip(parts).enumerate() {
                let def = material
                    .reestablish(&host.kernel, &host.history, id, base, part)
                    .map_err(Some)?;
                ops.extend(def.ops);
                for msg in &unit.covered {
                    owner.insert(*msg, index);
                }
            }
            let dispositions = host
                .history
                .items()
                .iter()
                .map(|message| match owner.get(&message.id) {
                    Some(index) => Disposition::cover(message.id, *index),
                    None => Disposition::carry(message.id),
                })
                .collect();
            Ok(ProposalDef { id, base_view: base, ops, dispositions })
        }
        Plan::Rollup { .. } => {
            let [material] = captured.as_slice() else { return Err(None) };
            let [text] = parts else { return Err(None) };
            material.reestablish(&host.kernel, &host.history, id, base, text).map_err(Some)
        }
    }
}

/// Whether a committed proposal is exactly the operations its units name, in order:
/// one `FoldRange` per unit, each over that unit's first and last row. A batch commits
/// its units as separate operations, so the span they cover is in no single one.
fn commits_units(ops: &[Op], units: &[(MsgId, MsgId)]) -> bool {
    ops.len() == units.len()
        && ops.iter().zip(units).all(|(op, (first, last))| match op {
            Op::FoldRange { range, .. } => match (&range.start, &range.end) {
                (RangePoint::Msg(start), RangePoint::Msg(end)) => start.id == *first && end.id == *last,
                _ => false,
            },
            _ => false,
        })
}

/// Split a batched answer into one summary per unit, in prompt order.
///
/// The prompt states the answer's shape and names every section, so the answer has
/// to reproduce those headers exactly: text before the first header belongs to no
/// section, a header this proposal did not ask for, a missing, repeated or
/// out-of-order header, a header that names a different section count, and an empty
/// section are all refusals of the whole answer. A batch commits as one
/// transaction, so a section written against the wrong rows would be a summary of
/// text the model never read — the daemon can refuse to parse that, but it cannot
/// repair it, and a partial commit would leave the rows half summarised with
/// nothing recording that the other half was meant to arrive with it.
fn sections(text: &str, count: usize) -> Result<Vec<String>, String> {
    let headers: Vec<String> = (1..=count).map(|index| format!("=== section {index} of {count} ===")).collect();
    let lines: Vec<&str> = text.lines().collect();
    let mut found: Vec<(usize, usize)> = Vec::new();
    for (line, source) in lines.iter().enumerate() {
        let trimmed = source.trim();
        if !trimmed.starts_with('=') {
            continue;
        }
        match headers.iter().position(|header| header == trimmed) {
            Some(index) => found.push((line, index)),
            None => {
                return Err(format!(
                    "the answer carries the line `{trimmed}`, which is not a section header this proposal asked for; it asked for exactly {count}, from `{}` to `{}`",
                    headers[0],
                    headers[count - 1]
                ))
            }
        }
    }
    if found.len() != count {
        return Err(format!(
            "the answer carries {} section headers; this proposal asked for exactly {count}",
            found.len()
        ));
    }
    for (position, (line, index)) in found.iter().enumerate() {
        if *index != position {
            return Err(format!(
                "section {} of {count} stands at line {}, but a section of this batch is answered in prompt order; the answer names section {} there",
                position + 1,
                line + 1,
                index + 1
            ));
        }
    }
    if !lines[..found[0].0].iter().all(|line| line.trim().is_empty()) {
        return Err(format!(
            "the answer starts with text before `{}`, so that text stands for no section and would be dropped",
            headers[0]
        ));
    }
    let mut parts: Vec<String> = Vec::with_capacity(count);
    for (position, (line, _)) in found.iter().enumerate() {
        let end = found.get(position + 1).map(|(next, _)| *next).unwrap_or(lines.len());
        let body = lines[line + 1..end].join("\n");
        if body.trim().is_empty() {
            return Err(format!("section {} of {count} is empty", position + 1));
        }
        parts.push(body.trim().to_string());
    }
    Ok(parts)
}

/// A capability over one committed block, taken from the projection that renders
/// it. The reference carries the block's anchor and summary generation, so a block
/// that moved or was refolded between the plan and the commit is refused by the
/// kernel rather than silently overwritten.
fn block_ref(host: &mut DurableHost, block: BlockId) -> Result<BlockRef, Failure> {
    let view = host
        .kernel
        .issue_render_view(&host.history)
        .map_err(|e| Failure::new("projection", &format!("{e:?}")))?;
    view.slots
        .iter()
        .find_map(|slot| match slot {
            RenderSlot::Summary { block: reference, .. } if reference.block == block => Some(*reference),
            _ => None,
        })
        .ok_or_else(|| Failure::new("block_gone", &format!("block {} is not in the projection", block.0)))
}

fn summary_section(host: &DurableHost, block: BlockId) -> String {
    let text = host.kernel.state().blocks.get(&block).map(|block| block.summary.clone()).unwrap_or_default();
    format!("\n### earlier summary (block {})\n{}\n", block.0, text)
}

/// Tokens of the rows a block stands for, counted once per row.
///
/// A block built by a merge owns no rows: its provenance is the rows of the
/// blocks it consumed, through children and through copy edges alike. A bound
/// sized by the window alone would refuse a summary that is exactly the right
/// answer to the window it sits in, so the bound is measured against this.
///
/// The set of rows is the kernel's, not a walk of the daemon's own. A walk that
/// summed each visited block's `sources` deduplicates blocks but not rows, so a
/// row reached by two blocks is charged twice and the bound that consumes this
/// number grows with the shape of the graph rather than with the material it
/// stands for. Two blocks do share a row without that being an error: a split
/// may hand one part the rows it covers and let both parts stand for a row the
/// replaced block never covered, because provenance may overlap freely and only
/// the coverage given to the frontier has to be disjoint. So the difference is
/// reachable, and the walk has to deduplicate rows, not blocks.
///
/// Each row is priced as the projection charges it: the stored text without the
/// id the daemon wrote in front of it, exactly what `slot_tokens` bills. The id
/// is a handle the kernel hands out, not material the provider reads, and pricing
/// it here would inflate the bound by a few tokens per row — a permissive error,
/// but one measured against a different quantity from the window it is compared
/// to.
///
/// Each row is priced from the block that holds it rather than looked up in the
/// history. A surviving block's sources are bound to the history byte for byte
/// by reconciliation — a block whose row was rewritten or withdrawn is dropped,
/// and its parents with it — so the two readings agree on every state the
/// kernel publishes. Reading the block keeps that agreement without depending
/// on it: a count that skipped an id missing from the history would silently
/// price a row at nothing, which is the one direction that must never happen
/// here, because a bound that shrinks for no visible reason is what stops a
/// block from ever being split again.
fn provenance_tokens(host: &DurableHost, block: &folder_core::kernel::Block) -> u64 {
    let state = host.kernel.state();
    let mut seen_blocks: HashSet<BlockId> = HashSet::new();
    let mut seen_rows: HashSet<MsgId> = HashSet::new();
    let mut stack = vec![block.id];
    let mut total = 0u64;
    while let Some(id) = stack.pop() {
        // A block reached twice (through a child and through a copy, say) is one
        // block; only an id that has not been read may be read again.
        if !seen_blocks.insert(id) {
            continue;
        }
        let Some(inner) = state.blocks.get(&id) else {
            continue;
        };
        for source in &inner.sources {
            if seen_rows.insert(source.id) {
                total = total.saturating_add(budget::estimate_tokens(stored_text(&source.content)));
            }
        }
        stack.extend(inner.children.iter().copied());
        stack.extend(inner.copied.iter().copied());
    }
    total
}

/// Ceiling on a block that stands for rows.
///
/// A summary that can grow to the whole ceiling stops being an excerpt and
/// becomes a second copy of the conversation with none of its order, so the
/// bound is a share of what the fold replaces — never more than the window, and
/// never less than the material deserves. At a forty-token window and the shipped
/// divisor that is still room for a two-hundred-token summary of nine hundred
/// tokens of turns.
fn leaf_bound(limit: u64, replaced: u64, divisor: u64) -> u64 {
    (limit.max(replaced) / divisor).max(1)
}

/// Ceiling on one leaf fold's summary: the three limits `Plan::bound` states.
///
/// Kept as a free function because a batched fold needs the same number for each
/// unit — a unit is a leaf like any other, and taking the bound for the whole span
/// and dividing it by hand would let a batch commit summaries that no single fold
/// of those rows could have written.
fn fold_bound(limit: u64, replaced: u64, policy: &Policy) -> u64 {
    let share = leaf_bound(limit, replaced, policy.leaf_divisor);
    // A fold has to buy something. `share` is a share of the window (or of the
    // material, when that is larger), so once the caller's target is the number
    // folding is measured against, `share` alone can equal the material: a fold
    // that stands for what it replaces saves nothing, and the planner then spends a
    // turn and reports the stall it created. A fold therefore keeps at least one
    // divisor's worth of the span it takes, at every target.
    let cap = replaced.saturating_sub((replaced / policy.leaf_divisor).max(1));
    share.min(cap.max(1)).min(replaced.max(1)).min(limit)
}

/// Ceiling on a block that stands for other blocks: a share of the window.
///
/// It is a share of the window and not of whichever of the window and the
/// replaced material is larger, because the larger of the two is always at least
/// the window: sizing on it let a merge of a large body of rows come back with a
/// summary up to the whole window, while `split_rollup` calls a block oversized
/// as soon as its summary passes this same share of the window. A merge accepted
/// inside that band was split on the next sync and then offered again — one model
/// call per turn, with the projection never settling. Bounding the merge by the
/// share the splitter enforces closes the loop: an accepted rollup is never
/// immediately oversized, and a block only reaches the splitter because the window
/// shrank under it. Material smaller than that share of the window is still capped
/// by `replaced` in `Plan::bound`, so a small body of rows is never given more
/// room than it stands for.
fn rollup_bound(limit: u64, divisor: u64) -> u64 {
    (limit / divisor).max(1)
}
// A merge's bound and the splitter's trigger are the same number.
//
// If they disagree, a merge can be accepted at a size `split_rollup` calls
// oversized: the next over-budget sync takes the block apart, the parts are
// small enough to merge again, and the projection never settles — one model call
// per turn, each undoing the last.

#[cfg(test)]
mod bound_tests {
    use super::*;

    fn merge() -> Plan {
        Plan::Rollup {
            rollup: Rollup {
                store: StoreId::new(1),
                children: Vec::new(),
                covered: Vec::new(),
                versions: Vec::new(),
                summaries: Vec::new(),
                tier: tiers::ROLLUP,
            },
        }
    }

    /// The size `split_rollup` treats as oversized under the shipped policy.
    fn splitter(limit: u64) -> u64 {
        rollup_bound(limit, shipped().rollup_divisor)
    }

    /// The policy a session runs under with no settings file: the constants.
    fn shipped() -> Policy {
        plain_session(PathBuf::from("unused"), "ses_bound", 750).policy()
    }

    #[test]
    fn a_merge_is_never_accepted_above_the_share_the_splitter_enforces() {
        for limit in [40u64, 100, 750, 4_000] {
            for replaced in [1u64, 5, limit / 3, limit, limit * 2, 100_000] {
                let bound = merge().bound(limit, replaced, &shipped());
                assert!(
                    bound <= splitter(limit),
                    "limit {limit} replaced {replaced}: a merge could be committed at {bound}, \
                     and the splitter calls anything above {} oversized",
                    splitter(limit)
                );
            }
        }
    }

    /// Bounding the merge by the window share does not hand small material more
    /// room than it stands for: `replaced` still caps it. Equality is allowed, and
    /// deliberately: `split_rollup` only dismantles a block whose children cost no
    /// more than the block does, so a merge written to its bound must remain
    /// splittable when the window shrinks.
    #[test]
    fn a_merge_of_small_material_is_still_capped_by_what_it_replaces() {
        assert_eq!(merge().bound(750, 20, &shipped()), 20);
        assert_eq!(merge().bound(750, 250, &shipped()), 250);
        assert_eq!(merge().bound(750, 9_000, &shipped()), 250);
    }
}

// Both summary paths carry the epistemic rule. The Git-permission replay showed
// a fold summary that turned an unresolved permission mapping into a "hard deny"
// and dropped who had authorized what; the rule names those distinctions without
// changing the rest of the instructions.
#[cfg(test)]
mod prompt_tests {
    use super::*;

    const EPISTEMIC: &str = "Preserve distinctions between observed facts, interpretations, unresolved \
uncertainties, and authorizations. Do not strengthen conclusions beyond their supporting evidence.";

    fn fold() -> Plan {
        Plan::Fold {
            span: Span {
                covered: Vec::new(),
            },
        }
    }

    fn rollup() -> Plan {
        Plan::Rollup {
            rollup: Rollup {
                store: StoreId::new(1),
                children: Vec::new(),
                covered: Vec::new(),
                versions: Vec::new(),
                summaries: Vec::new(),
                tier: tiers::ROLLUP,
            },
        }
    }

    #[test]
    fn both_summary_prompts_carry_the_epistemic_instruction() {
        assert!(
            fold_prompt::template(fold().kind()).contains(EPISTEMIC),
            "the fold prompt lost the epistemic instruction"
        );
        assert!(
            fold_prompt::template(rollup().kind()).contains(EPISTEMIC),
            "the rollup prompt lost the epistemic instruction"
        );
    }

    /// The existing checks find a rollup by this prefix; the rule must not hide it.
    #[test]
    fn the_rollup_prompt_keeps_its_prefix() {
        assert!(fold_prompt::template(rollup().kind()).starts_with("Merge the conversation summaries below"));
    }
}

// What a block stands for, and what a row costs.
//
// `provenance_tokens` feeds `split_rollup`'s leaf bound, so a count that grows
// with the shape of the block graph rather than with the material would let a
// split hand down leaves the window cannot hold. These tests build the states a
// real session reaches — fold, merge, split into copies, merge again — and hold
// the count to the rows themselves.

#[cfg(test)]
mod provenance_tests {
    use super::*;

    fn history_of(n: usize) -> History {
        let rows: Vec<Row> = (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("message {i} {}", "lorem ipsum dolor sit amet ".repeat(12)),
                }),
            })
            .collect();
        match build_history(&rows) {
            Ok(history) => history,
            Err(error) => panic!("a fresh history accepts its first batch: {} {}", error.kind, error.detail),
        }
    }

    /// A durable host on a scratch journal, with the moves a session makes.
    struct Bench {
        host: DurableHost,
        dir: PathBuf,
        next: u64,
    }

    impl Bench {
        fn new(tag: &str, n: usize) -> Bench {
            let dir = std::env::temp_dir().join(format!("acp-oc2-provenance-{tag}-{}-{n}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).expect("scratch directory");
            let host = DurableHost::bootstrap(&dir.join("journal"), StoreId(0), history_of(n), Incarnation(1))
                .expect("bootstrap");
            Bench { host, dir, next: 1 }
        }

        fn view(&mut self) -> ViewId {
            self.host.kernel.issue_view(&self.host.history).expect("view")
        }

        fn reference(&self, view: ViewId, index: usize) -> MsgRef {
            self.host.kernel.view(view).expect("view").msg_ref_at(index).expect("row is rendered")
        }

        fn dispositions(&self, _view: ViewId, covered: impl Fn(usize) -> bool) -> Vec<Disposition> {
            (0..self.host.history.items().len())
                .map(|index| {
                    let msg = self.host.history.items()[index].id;
                    if covered(index) {
                        Disposition::cover(msg, 0)
                    } else {
                        Disposition::carry(msg)
                    }
                })
                .collect()
        }

        fn commit(&mut self, view: ViewId, ops: Vec<Op>, dispositions: Vec<Disposition>) -> Vec<BlockId> {
            let proposal = ProposalId(self.next);
            self.next += 1;
            let prepared = self
                .host
                .kernel
                .prepare(&self.host.history, ProposalDef { id: proposal, base_view: view, ops, dispositions })
                .expect("the proposal is valid");
            match self.host.accept(&prepared).expect("the host accepts") {
                (AcceptOutcome::Committed { blocks, .. }, _) => blocks,
                (other, _) => panic!("expected a commit, got {other:?}"),
            }
        }

        fn fold(&mut self, from: usize, to: usize, summary: &str, tier: u8) -> BlockId {
            let view = self.view();
            let sources: Vec<MsgRef> = (from..to).map(|index| self.reference(view, index)).collect();
            let dispositions = self.dispositions(view, |index| (from..to).contains(&index));
            let ops = vec![Op::Fold { sources, children: Vec::new(), summary: summary.to_string(), tier }];
            self.commit(view, ops, dispositions)[0]
        }

        fn merge(&mut self, children: Vec<BlockId>, from: usize, to: usize, summary: &str, tier: u8) -> BlockId {
            let view = self.view();
            let dispositions = self.dispositions(view, |index| (from..to).contains(&index));
            let ops = vec![Op::Fold { sources: Vec::new(), children, summary: summary.to_string(), tier }];
            self.commit(view, ops, dispositions)[0]
        }

        fn merge_carry(&mut self, children: Vec<BlockId>, tier: u8) -> BlockId {
            let view = self.view();
            let dispositions = self.dispositions(view, |_| false);
            let ops = vec![Op::Fold {
                sources: Vec::new(),
                children,
                summary: "both parts again".to_string(),
                tier,
            }];
            self.commit(view, ops, dispositions)[0]
        }

        fn split_into_copies(&mut self, block: BlockId, children: &[BlockId], tier: u8) -> Vec<BlockId> {
            let view = self.view();
            let reference = self.host.kernel.block_ref(block).expect("the block is active");
            // A copy stands for the block it copies, so it has to carry that block's
            // own summary: the kernel refuses a part whose text differs from the
            // block it claims to stand for.
            let parts: Vec<FrontierPart> = children
                .iter()
                .map(|child| FrontierPart {
                    sources: Vec::new(),
                    children: Vec::new(),
                    copy_of: Some(*child),
                    summary: self.block(*child).summary.clone(),
                    tier,
                })
                .collect();
            let dispositions = self.dispositions(view, |_| false);
            self.commit(view, vec![Op::Decompose { block: reference, parts }], dispositions)
        }

        fn block(&self, id: BlockId) -> &folder_core::kernel::Block {
            self.host.kernel.state().blocks.get(&id).expect("the block exists")
        }

        fn rows_tokens(&self, from: usize, to: usize) -> u64 {
            self.host.history.items()[from..to]
                .iter()
                .map(|message| budget::estimate_tokens(stored_text(&message.content)))
                .fold(0u64, u64::saturating_add)
        }

        fn count(&self, id: BlockId) -> u64 {
            provenance_tokens(&self.host, self.block(id))
        }

        /// Rewrite the history without one row, the way a host that stops
        /// sending a message does, and reconcile the kernel against it.
        fn withdraw(&mut self, skip: usize) -> folder_core::kernel::Reconciliation {
            let authored: Vec<Authored> = self
                .host
                .history
                .items()
                .iter()
                .enumerate()
                .filter(|(index, _)| *index != skip)
                .map(|(_, message)| Authored::carry(message))
                .collect();
            self.host.history.rewrite(&authored).expect("the history accepts the rewrite");
            self.host.reconcile().expect("the kernel reconciles against it").0
        }
    }

    impl Drop for Bench {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }

    /// A block rebuilt twice over its leaves still stands for four rows, not eight.
    ///
    /// The chain is the one a shrinking window produces: two leaves, the merge
    /// that restates them, the split that hands the leaves back as copies because
    /// the merge consumed them, and the merge of those copies. Every block here
    /// owns no rows of its own — its provenance is entirely behind child and copy
    /// edges — so this is also the shape that made a copy edge invisible to the
    /// old walk: a block rebuilt from copies owned nothing, and a window that
    /// shrank afterwards could never split it again.
    #[test]
    fn a_rebuilt_merge_counts_its_rows_once() {
        let mut bench = Bench::new("chain", 6);
        let left = bench.fold(0, 2, "left leaf", tiers::SUMMARY);
        let right = bench.fold(2, 4, "right leaf", tiers::SUMMARY);
        let merged = bench.merge(vec![left, right], 0, 4, "both leaves", tiers::ROLLUP);
        assert_eq!(bench.block(merged).children, vec![left, right]);

        let copies = bench.split_into_copies(merged, &[left, right], tiers::ROLLUP);
        assert_eq!(copies.len(), 2);
        assert_eq!(bench.block(copies[0]).copied, vec![left]);
        assert_eq!(bench.block(copies[1]).copied, vec![right]);
        assert!(bench.block(copies[0]).sources.is_empty(), "a copy part carries no rows of its own");

        let rebuilt = bench.merge(copies.clone(), 0, 4, "both leaves again", tiers::deeper(tiers::ROLLUP));
        assert_eq!(bench.block(rebuilt).children, copies);

        let four = bench.rows_tokens(0, 4);
        assert!(four > 0, "the fixture rows carry tokens");
        assert_eq!(bench.count(merged), four, "the merge stands for four rows");
        assert_eq!(bench.count(rebuilt), four, "the rebuilt merge stands for the same four rows");
        assert_eq!(bench.count(copies[0]), bench.rows_tokens(0, 2), "the left copy stands for the left leaf");
        assert_eq!(bench.count(copies[1]), bench.rows_tokens(2, 4), "the right copy stands for the right leaf");

        // The set the count is taken over is the kernel's, so this also states the
        // property the count relies on: no row is behind two blocks at once.
        let left_rows = bench.host.kernel.transitive_sources(copies[0]);
        let right_rows = bench.host.kernel.transitive_sources(copies[1]);
        assert!(left_rows.is_disjoint(&right_rows), "these two leaves stand for different rows");
        assert_eq!(left_rows.len() + right_rows.len(), 4);
        assert_eq!(bench.count(rebuilt), four, "two disjoint halves are the whole, not twice it");
    }

    /// A width of one is the frozen pair rule, not a narrow run of the wider one.
    ///
    /// The frozen rule takes the first adjacent equal-tier pair in row order, so the
    /// oldest pair wins whatever rung it sits on. A search that walks rungs first and
    /// rows second reaches the lowest rung before it reaches the oldest rows, and at a
    /// width of one that answers with a younger pair the frozen rule would never have
    /// chosen. Here the oldest pair is two summary merges at the rollup rung and the
    /// younger pair is two plain leaves, so the two searches disagree and only the
    /// oldest pair is the frozen rule's answer.
    #[test]
    fn a_width_of_one_keeps_the_oldest_pair_rule() {
        let mut bench = Bench::new("width-one", 12);
        let a = bench.fold(0, 2, "a", tiers::SUMMARY);
        let b = bench.fold(2, 4, "b", tiers::SUMMARY);
        let ab = bench.merge(vec![a, b], 0, 4, "ab", tiers::ROLLUP);
        let c = bench.fold(4, 6, "c", tiers::SUMMARY);
        let d = bench.fold(6, 8, "d", tiers::SUMMARY);
        let cd = bench.merge(vec![c, d], 4, 8, "cd", tiers::ROLLUP);
        let e = bench.fold(8, 10, "e", tiers::SUMMARY);
        let f = bench.fold(10, 12, "f", tiers::SUMMARY);

        let chosen = adjacent_same_tier(&bench.host, 1, u64::MAX, &|_| true).expect("a pair stands");
        let younger = [e, f];
        assert!(
            !chosen.children.iter().any(|id| younger.contains(id)),
            "a width of one must not reach past the oldest pair to a younger, lower rung: chose {:?}, the oldest pair is [{:?}, {:?}]",
            chosen.children,
            ab,
            cd
        );
        assert_eq!(chosen.children, vec![ab, cd], "a width of one takes the oldest pair, at the rollup rung");
    }

    /// A split may not hand one of the replaced block's rows to two parts.
    ///
    /// The refusal is about coverage, not about provenance: a part may stand for
    /// the same row as another part as long as only one of them takes it over.
    /// This fixture is the other case — the copy inherits the leaf's rows and the
    /// fold takes one of them again — so redistribution would have to give that
    /// row to both, and the kernel refuses the split.
    #[test]
    fn a_split_that_would_hand_one_row_to_two_parts_is_refused() {
        let mut bench = Bench::new("overlap", 6);
        let left = bench.fold(0, 2, "left leaf", tiers::SUMMARY);
        let right = bench.fold(2, 4, "right leaf", tiers::SUMMARY);
        let merged = bench.merge(vec![left, right], 0, 4, "both leaves", tiers::ROLLUP);

        let view = bench.view();
        let reference = bench.host.kernel.block_ref(merged).expect("the merge is active");
        let parts = vec![
            FrontierPart {
                sources: vec![bench.reference(view, 0)],
                children: Vec::new(),
                copy_of: None,
                summary: "the left leaf's first row again".to_string(),
                tier: tiers::ROLLUP,
            },
            FrontierPart {
                sources: Vec::new(),
                children: Vec::new(),
                copy_of: Some(left),
                summary: "left leaf".to_string(),
                tier: tiers::ROLLUP,
            },
        ];
        let dispositions = bench.dispositions(view, |_| false);
        let proposal = ProposalId(bench.next);
        let refused = bench.host.kernel.prepare(
            &bench.host.history,
            ProposalDef {
                id: proposal,
                base_view: view,
                ops: vec![Op::Decompose { block: reference, parts }],
                dispositions,
            },
        );
        let refusal = match refused {
            Ok(_) => panic!("a part that restates another part's rows is not a legal split"),
            Err(error) => error,
        };
        // The refusal is about coverage, so it names the row handed to both parts
        // and the two part indices that wanted it. Matching the defect rather than
        // its wording keeps the test from passing on an unrelated refusal that
        // happens to mention a cover or a provenance.
        match refusal {
            folder_core::kernel::Fault::Defect(folder_core::kernel::Defect::FrontierOverlap {
                msg,
                first,
                second,
            }) => {
                assert_eq!(msg, bench.host.history.items()[0].id);
                assert_ne!(first, second);
                assert!(first < 2 && second < 2);
            }
            other => panic!("expected a coverage-overlap refusal, got {other:?}"),
        }
        // The merge still stands for the four rows and nothing else.
        assert_eq!(bench.count(merged), bench.rows_tokens(0, 4));
        assert!(
            !bench.host.kernel.transitive_sources(right).is_empty(),
            "the right leaf is still a block with rows of its own"
        );
    }

    /// The walk the count used before it was taken over the kernel's set: block
    /// identities are deduped, but each block's own rows are added as they come.
    fn per_block_sources(host: &DurableHost, block: &folder_core::kernel::Block) -> u64 {
        let state = host.kernel.state();
        let mut seen: HashSet<BlockId> = HashSet::new();
        let mut stack = vec![block.id];
        let mut total = 0u64;
        while let Some(id) = stack.pop() {
            if !seen.insert(id) {
                continue;
            }
            let Some(inner) = state.blocks.get(&id) else {
                continue;
            };
            for source in &inner.sources {
                total =
                    total.saturating_add(budget::estimate_tokens(stored_text(&source.content)));
            }
            stack.extend(inner.children.iter().copied());
            stack.extend(inner.copied.iter().copied());
        }
        total
    }

    /// Two parts that stand for the same row outside the replaced block's
    /// coverage are legal, and the row is charged once.
    ///
    /// This is the shape the kernel allows: provenance may overlap freely, only
    /// the coverage handed to the frontier has to be disjoint. Rows one and three
    /// are behind the merge, so each part takes one of them; the far row is
    /// behind neither, so both parts may stand for it. Counting each block's own
    /// rows charges that row once per part, which is the overcount the kernel's
    /// set removes.
    #[test]
    fn parts_may_share_a_row_they_do_not_take_over() {
        let mut bench = Bench::new("shared", 8);
        let left = bench.fold(0, 2, "left leaf", tiers::SUMMARY);
        let right = bench.fold(2, 4, "right leaf", tiers::SUMMARY);
        let merged = bench.merge(vec![left, right], 0, 4, "both leaves", tiers::ROLLUP);

        let view = bench.view();
        let reference = bench.host.kernel.block_ref(merged).expect("the merge is active");
        let far = bench.reference(view, 6);
        let parts = vec![
            FrontierPart {
                sources: vec![bench.reference(view, 0), far.clone()],
                children: Vec::new(),
                copy_of: None,
                summary: "the first row and the far one".to_string(),
                tier: tiers::ROLLUP,
            },
            FrontierPart {
                sources: vec![bench.reference(view, 2), far],
                children: Vec::new(),
                copy_of: None,
                summary: "the third row and the far one".to_string(),
                tier: tiers::ROLLUP,
            },
        ];
        let dispositions = bench.dispositions(view, |_| false);
        let created = bench.commit(
            view,
            vec![Op::Decompose { block: reference, parts }],
            dispositions,
        );
        assert_eq!(created.len(), 2, "the merge becomes two parts");

        let first = bench.host.kernel.transitive_sources(created[0]);
        let second = bench.host.kernel.transitive_sources(created[1]);
        assert_eq!(
            first.intersection(&second).count(),
            1,
            "the parts stand for the same far row: {first:?} {second:?}"
        );
        assert_eq!(bench.count(created[0]), bench.rows_tokens(0, 1) + bench.rows_tokens(6, 7));

        let restated = bench.merge_carry(created.clone(), tiers::deeper(tiers::ROLLUP));
        let together = bench.rows_tokens(0, 1) + bench.rows_tokens(2, 3) + bench.rows_tokens(6, 7);
        assert_eq!(bench.count(restated), together, "the shared row is charged once");
        assert_eq!(
            per_block_sources(&bench.host, bench.block(restated)),
            bench.count(created[0]) + bench.count(created[1]),
            "charging each block's own rows charges the shared row twice"
        );
        assert!(
            bench.count(restated) < bench.count(created[0]) + bench.count(created[1]),
            "the set counts less than the blocks it stands for"
        );
    }

    /// A withdrawn row takes its block with it, and everything left still prices
    /// its own rows from material the history holds.
    ///
    /// A host may stop sending a row, and the rewrite that follows is a new
    /// epoch: reconciliation drops every block whose sources no longer match the
    /// history, and drops their parents through the child and copy edges. So no
    /// block the kernel publishes can name a row the history has forgotten —
    /// which is why the count reads the block and never has to answer for a
    /// missing id.
    #[test]
    fn a_withdrawn_row_drops_its_block_and_spares_the_rest() {
        let mut bench = Bench::new("withdraw", 6);
        let left = bench.fold(0, 2, "left leaf", tiers::SUMMARY);
        let right = bench.fold(2, 5, "right leaf", tiers::SUMMARY);
        let counted = bench.count(right);

        // The last row is the one withdrawn, so nothing that survives changes
        // position and both blocks still match the history they were built from.
        let outcome = bench.withdraw(5);
        assert!(matches!(outcome, Reconciliation::Reconciled { .. }), "the rewrite is reconciled");
        assert_eq!(bench.count(left), bench.rows_tokens(0, 2));
        assert_eq!(bench.count(right), counted, "a withdrawn row behind no block changes no count");

        // Now the row the right leaf stands for goes: the leaf cannot survive,
        // because its sources no longer match the history they were folded from.
        let outcome = bench.withdraw(4);
        assert!(matches!(outcome, Reconciliation::Reconciled { .. }), "the second rewrite is reconciled");
        // Invalidation retires a block, it does not delete it: the tombstone keeps
        // its identity so no later reference can name it. What the test cares about
        // is that it no longer stands.
        assert!(!bench.block(right).is_active(), "the leaf that lost a row is dropped");
        assert!(bench.block(left).is_active(), "the leaf in front of it survives");
        assert_eq!(bench.count(left), bench.rows_tokens(0, 2), "the survivor still prices its own rows");
        for id in bench.host.kernel.state().blocks.keys().copied().collect::<Vec<_>>() {
            if !bench.block(id).is_active() {
                continue;
            }
            for row in bench.host.kernel.transitive_sources(id) {
                assert!(
                    bench.host.history.get(row).is_some(),
                    "block {} names row {:?}, which the history no longer holds",
                    id.0,
                    row
                );
            }
        }
    }
}

// A split must not be undone by the merge that recreates it, and a merge whose
// answer came back over its bound must not be asked for again. Both are the same
// memory, and both end only when the host's rows change — so what these tests pin
// is the boundary of that rule: which history it is bound to, what survives a
// restart, and what happens when the record is full.
#[cfg(test)]
mod suppression_tests {
    use super::*;

    fn history_of(n: usize) -> History {
        let rows: Vec<Row> = (1..=n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("message {i} {}", "lorem ipsum dolor sit amet ".repeat(12)),
                }),
            })
            .collect();
        build_history(&rows).expect("a plain history")
    }

    fn set(ids: &[u64]) -> BTreeSet<MsgId> {
        ids.iter().copied().map(MsgId).collect()
    }

    #[test]
    fn a_memory_is_keyed_by_the_history_not_the_revision() {
        let history = history_of(6);
        let mut suppression = Suppression::default();
        suppression.record(&history, set(&[1, 2])).expect("recorded");
        // The record names the history it belongs to and nothing about when it was
        // taken: a revision counts appends and rewrites, and replaying a lineage can
        // reach a different count than the one the writer saw, so keying on it would
        // silently end the rule after a restart.
        let document = suppression.document(&history).expect("a document");
        let json = serde_json::json!({
            "epoch": document.epoch,
            "len": document.len,
            "covers": document.covers,
        });
        let keys: Vec<&str> = json.as_object().expect("an object").keys().map(|key| key.as_str()).collect();
        assert_eq!(keys.len(), 3, "the record carries epoch, length and the sets: {keys:?}");
        assert!(!keys.contains(&"rev"), "no revision is part of the key");
        assert!(suppression.holds(&history, &set(&[1, 2])), "the recorded set still holds");
        assert!(suppression.holds(&history, &set(&[2, 1])), "order is not part of the key");
        assert!(!suppression.holds(&history, &set(&[1, 3])), "a different set is not held");
    }

    #[test]
    fn a_same_length_rewrite_ends_suppression() {
        let mut history = history_of(6);
        let mut suppression = Suppression::default();
        suppression.record(&history, set(&[1, 2])).expect("recorded");
        assert!(suppression.holds(&history, &set(&[1, 2])), "held before the rewrite");
        let carried = history.carry_all();
        history.rewrite(&carried).expect("the same rows in the same order");
        assert_eq!(history.items().len(), 6, "the length did not change");
        assert!(!suppression.holds(&history, &set(&[1, 2])), "an epoch change ends the rule");
        assert!(!suppression.full(&history), "and the record is not full for a history it never saw");
    }

    #[test]
    fn an_append_ends_suppression() {
        let mut history = history_of(6);
        let mut suppression = Suppression::default();
        suppression.record(&history, set(&[1, 2])).expect("recorded");
        history
            .append_grouped(vec![("the next turn".to_string(), None)])
            .expect("appended");
        assert_eq!(history.items().len(), 7, "the history grew");
        assert!(!suppression.holds(&history, &set(&[1, 2])), "new material ends the rule");
    }

    #[test]
    fn overlapping_sets_are_kept_and_both_hold() {
        let history = history_of(6);
        let mut suppression = Suppression::default();
        suppression.record(&history, set(&[1, 2])).expect("a split");
        // A refusal key spans several blocks, and coverage is redistributed between
        // blocks without the rows changing, so a later record may name rows an
        // earlier one named. That is not corruption and must not be rejected.
        suppression.record(&history, set(&[2, 3])).expect("an overlapping refusal");
        assert_eq!(suppression.covers.len(), 2, "both sets stand");
        assert!(suppression.holds(&history, &set(&[1, 2])), "the first still holds");
        assert!(suppression.holds(&history, &set(&[2, 3])), "the second holds too");
    }

    #[test]
    fn a_duplicate_set_is_one_record() {
        let history = history_of(6);
        let mut suppression = Suppression::default();
        suppression.record(&history, set(&[1, 2])).expect("a split");
        suppression.record(&history, set(&[2, 1])).expect("the same rows again");
        assert_eq!(suppression.covers.len(), 1, "the same set is one record");
    }

    #[test]
    fn the_cap_refuses_a_new_set_without_evicting() {
        let history = history_of(10);
        let mut suppression = Suppression::default();
        for pattern in 1..=SUPPRESSED_CAP as u64 {
            let ids: Vec<u64> = (1..=10u64).filter(|bit| pattern & (1 << (bit - 1)) != 0).collect();
            suppression.record(&history, set(&ids)).expect("a record under the cap");
        }
        assert_eq!(suppression.covers.len(), SUPPRESSED_CAP, "the cap is reached and nothing was evicted");
        let error = suppression
            .record(&history, set(&[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))
            .expect_err("no room for one more");
        assert_eq!(error.kind, "merge_memory", "the refusal says what it is: {}", error.detail);
        assert_eq!(suppression.covers.len(), SUPPRESSED_CAP, "the earlier records stand");
        assert!(suppression.holds(&history, &set(&[1])), "an early set is still held");
        assert!(suppression.full(&history), "and the record reports itself full");
    }

    #[test]
    fn the_memory_round_trips_through_the_lineage() {
        let history = history_of(6);
        let mut suppression = Suppression::default();
        suppression.record(&history, set(&[1, 2])).expect("a split");
        suppression.record(&history, set(&[2, 3])).expect("an overlapping refusal");
        let text = Lineage::of(&history, 7, &suppression, &Obligations::default(), None).to_json();
        let parsed = Lineage::parse(&text).expect("the document reads back");
        let restored = parsed.suppression();
        assert_eq!(restored.epoch, suppression.epoch, "the same history");
        assert_eq!(restored.len, suppression.len, "the same length");
        assert!(restored.holds(&history, &set(&[1, 2])), "the first set survives the file");
        assert!(restored.holds(&history, &set(&[2, 3])), "the overlapping set survives too");
    }

    #[test]
    fn a_lineage_without_the_memory_still_loads() {
        let history = history_of(6);
        let suppression = Suppression::default();
        let text = Lineage::of(&history, 7, &suppression, &Obligations::default(), None).to_json();
        let mut value: serde_json::Value = serde_json::from_str(&text).expect("a document");
        assert!(value.get("merge_memory").is_none(), "an empty record is not written at all");
        // A file written before this field existed looks the same: it must load, and
        // it must load with no suppressions rather than with an invented one.
        value.as_object_mut().expect("an object").remove("merge_memory");
        let parsed = Lineage::parse(&value.to_string()).expect("an older document loads");
        assert!(parsed.suppression().covers.is_empty(), "and carries no rule it never had");
    }

    #[test]
    fn a_replayed_history_still_holds_its_memory() {
        let history = history_of(6);
        let mut suppression = Suppression::default();
        suppression.record(&history, set(&[1, 4])).expect("a split");
        let text = Lineage::of(&history, 7, &suppression, &Obligations::default(), None).to_json();
        let parsed = Lineage::parse(&text).expect("the document reads back");
        let replayed = parsed.replay().expect("the history rebuilds");
        assert!(parsed.suppression().holds(&replayed, &set(&[1, 4])), "the rule survives a restart");
        assert!(!parsed.suppression().holds(&replayed, &set(&[1, 5])), "and only for its own rows");
    }
}

// A settings file is the only way any of the numbers below leave the shipped constants.
// These tests pin both halves of that: nothing moves without a file, and every field a
// file states is read at the point that decides, rather than copied into a second formula.
#[cfg(test)]
mod configured_tests {
    use super::*;

    /// A complete policy at a scale a 1000-token window can reach. Every number is
    /// synthetic: the file states a policy, it does not name a deployment.
    fn explicit() -> serde_json::Value {
        serde_json::json!({
            "version": 3,
            "leaf_bound_divisor": 5,
            "rollup_bound_divisor": 4,
            "frontier_cap": 3,
            "nudge_growth_tokens": 2000,
            "min_growth_floor": 500,
            "min_growth_ratio": 0.5,
            "tier_nudge_tokens": { "t1": 2000, "t2": 4000, "t3": 8000 },
            "max_context_pressure": 0.4,
            "min_pressure_benefit_tokens": 1500,
            "min_pressure_benefit_ratio": 0.1,
            "selection": { "keep_recent": 3, "min_covered": 2, "min_release": 400 },
            "protected_recent_tokens": 0,
            "protected_min_rows": 1,
            "summary_prompt_chars": 120000,
            "summary_row_chars": 40000,
            "span_target_tokens": 0,
            "wide_merge_width": 1,
            "summary_max_tokens": 4000,
            "summary_input_share": 0.75,
            "summariser_input_tokens": 200000,
            "digest_max_tokens": 2000,
            "digest_text_chars": 4000,
            "digest_reasoning_chars": 2000,
            "digest_tool_input_chars": 2000,
            "digest_tool_head_chars": 1200,
            "digest_tool_tail_chars": 600,
            "max_folds_per_turn": 8,
            "turn_work_budget_ms": 90000,
            "summariser_timeout_ms": 120000,
            "daemon_request_timeout_ms": 120000,
            "output_reserve_floor": 8192,
            "output_floor_tokens": 1024,
            "admission_margin": 2048,
            "estimator_prior_tokens_per_char": 0.3125,
            "estimator_safety_factor": 1.05,
            "overflow_step": 1.1,
            "max_consecutive_overflows": 3,
            "shared_guidance": 0,
            "size_gate": "estimate",
            "expand_max_tokens": 8000,
            "auto_compression": 0,
            "detached_folds": 0,
            "fold_range_tokens": 0,
            "fold_keep_tail_tokens": 0,
            "fold_target_tokens": 0,
            "fold_output_floor_tokens": 12000,
            "tier_mass_share": 0,
            "models": {
                "openai/gpt-5.1": {
                    "kind": "unbounded",
                    "framing_bytes": 0,
                    "derivation": "synthetic fixture; no count endpoint"
                }
            }
        })
    }

    fn parse(value: &serde_json::Value) -> config::Config {
        config::parse(&value.to_string()).expect("the fixture is a complete policy")
    }

    fn configured(value: &serde_json::Value) -> Session {
        plain_session(PathBuf::from("unused"), "ses_configured", 1000)
            .configured(parse(value))
    }

    /// The cut width is a policy number like any other: the file states it, and the
    /// planner reads that number rather than a compiled one.
    #[test]
    fn the_span_target_reaches_the_planner() {
        let mut value = explicit();
        value["span_target_tokens"] = serde_json::json!(8000);
        let session = configured(&value);
        assert_eq!(session.policy().span_target, 8000, "the file's span target is the planner's");
    }

    fn merge() -> Plan {
        Plan::Rollup {
            rollup: Rollup {
                store: StoreId::new(1),
                children: Vec::new(),
                covered: Vec::new(),
                versions: Vec::new(),
                summaries: Vec::new(),
                tier: tiers::ROLLUP,
            },
        }
    }

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir()
            .join(format!("acp-oc2-configured-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch directory");
        dir
    }

    /// Rows big enough that ten of them are well over a 1000-token window.
    fn material(n: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(60)),
                }),
            })
            .collect()
    }

    #[test]
    fn a_checkpoint_lands_after_a_commit_that_retired_its_view() {
        // `D15` drops a view once its commit is durable, but dropping it inside
        // that commit leaves the in-memory state encoding differently from the
        // payload the journal just wrote — and `Store::compact` compares the two
        // byte for byte. A checkpoint then fails with `TipMismatch { commit_rev }`,
        // none lands, and the journal grows without bound (`m01068`). The drop is
        // deferred to the next sync so that, at the moment the checkpoint is taken,
        // the state and the payload still agree.
        let dir = scratch("checkpoint-view");
        let mut session = plain_session(dir, "ses_checkpoint_view", 400);
        let reply = session.sync(&material(14), None, None).expect("first sync");
        let fold = reply
            .get("fold")
            .and_then(|fold| fold.get("token"))
            .and_then(|token| token.as_str())
            .unwrap_or_else(|| panic!("a fold is due over the ceiling: {reply}"))
            .to_string();
        session.commit("the rows in order", &fold).expect("the fold commits");
        // This is the checkpoint `advance` takes at the end of that same commit:
        // before the repair it answered `TipMismatch { commit_rev }` and wrote
        // nothing, which is why the journal grew without bound.
        let first = session
            .host
            .as_mut()
            .expect("the session is open")
            .compact()
            .expect("a checkpoint lands on the state the commit just wrote");
        assert!(first.bytes_after > 0, "the checkpoint wrote a journal");
        assert!(
            !session.retired_views.is_empty(),
            "the commit retires its view instead of dropping it under its own payload"
        );

        // The next sync releases the view, before any payload can carry it again,
        // and the commit after that still checkpoints.
        let reply = session.sync(&material(16), None, None).expect("the next sync");
        assert!(
            session.retired_views.is_empty(),
            "the retired view was released before another payload was written"
        );
        if let Some(fold) = reply.get("fold").and_then(|fold| fold.get("token")).and_then(|token| token.as_str()) {
            let fold = fold.to_string();
            session.commit("the rows in order", &fold).expect("the second fold commits");
            session
                .host
                .as_mut()
                .expect("the session is open")
                .compact()
                .expect("a second checkpoint lands after the view was released");
            assert!(
                !session.retired_views.is_empty(),
                "the second commit retired its own view the same way"
            );
        }
    }

    #[test]
    fn a_repeated_send_is_answered_and_a_duplicated_id_is_refused() {
        // `m01612` (b): a caller that appends rows the daemon already holds asks for
        // two different things depending on how it does it, and only one of them is a
        // legal sync.
        //
        // Sending the same rows again under the same host ids — the caller repeating
        // itself because a reply was lost — is idempotent: the history is unchanged,
        // the token count is unchanged, and the pending proposal is offered again, so
        // the caller is never left with an answer that is neither a proposal nor a
        // terminal. That is the shape `checks/native-window.ts` N5a pins (a
        // byte-identical re-send churns neither keep nor drop).
        //
        // Sending one host id twice inside a single batch is not the same request: two
        // rows would answer to one name, the projection would name an id that maps to
        // two messages, and no fold or terminal could be described without picking one.
        // The daemon refuses it with `id_gap` and names the id, which is the diagnostic
        // `report` already answers when the id map and the history disagree — a named
        // refusal rather than a silent no-op.
        let dir = scratch("repeated-send");
        let mut session = plain_session(dir, "ses_repeat", 400);
        let first = session.sync(&material(14), None, None).expect("first sync");
        let tokens = first["tokens"].as_u64().expect("tokens");
        assert!(first["fold"].is_object(), "over the ceiling, a fold is due: {first}");

        let again = session.sync(&material(14), None, None).expect("a repeated send is answered");
        assert_eq!(again["tokens"].as_u64(), Some(tokens), "the history is unchanged");
        assert!(again["fold"].is_object(), "the same proposal is offered again: {again}");
        assert!(again.get("terminal").is_none_or(|terminal| terminal.is_null()), "a proposal carries no terminal");

        let mut doubled = material(14);
        let last = doubled.last().expect("rows").clone();
        doubled.push(last);
        let refused = session.sync(&doubled, None, None).expect_err("one id twice is not a request the daemon can answer");
        assert_eq!(refused.kind, "id_gap", "the ambiguity is named: {} {}", refused.kind, refused.detail);
        assert!(refused.detail.contains("two rows answer to the host id"), "the detail names the id: {}", refused.detail);
    }

    fn history(n: usize) -> History {
        match build_history(&material(n)) {
            Ok(history) => history,
            Err(error) => panic!("a fresh history accepts its first batch: {} {}", error.kind, error.detail),
        }
    }

    #[test]
    fn every_number_the_session_decides_by_comes_from_its_file() {
        let session = Session::new(PathBuf::from("unused"), "ses_shipped", 1000, shipped_policy());
        let policy = session.policy();
        // The shipped file, read through the same loader the binary uses: there is
        // no second, compiled policy underneath it any more.
        assert_eq!(policy.ceiling, 1_000, "the target the caller stated, not a share of it");
        assert_eq!(policy.keep_recent, 3, "the shipped file's tail");
        assert_eq!(policy.min_covered, 2);
        assert_eq!(policy.min_release, 0);
        assert_eq!(policy.leaf_divisor, 4);
        assert_eq!(policy.rollup_divisor, 3);
        assert_eq!(policy.frontier_cap, 2);
        // The trigger is one step inside the target the caller stated —
        // `target_tokens` itself, not a share of it — so the crossing turn still
        // dispatches inside the window it was given. At a 1 000-token target the
        // shipped 5 000-token step caps at three quarters of the target.
        assert_eq!(
            session.fold_start(),
            750,
            "the headroom is a quarter of the target"
        );
        assert!(!session.pressure_reached(750));
        assert!(session.pressure_reached(751));
        assert!(session.pressure_reached(1_001));
        assert_eq!(session.growth, None, "no fold committed yet, no baseline");
    }

    /// The worked example in `docs/settings.md`: a 100 000-token window and a share of
    /// 0.75 give a pressure target of 75 000, and the band starts at three quarters of
    /// that, 56 250. Only a projection above 56 250 starts a fold.
    #[test]
    fn the_documented_pressure_example_starts_at_56_250() {
        let session = Session::new(PathBuf::from("unused"), "ses_doc_example", 75_000, shipped_policy());
        assert_eq!(session.fold_start(), 56_250);
        assert!(!session.pressure_reached(56_250), "equal to the start does not fold");
        assert!(session.pressure_reached(56_251));
    }

    #[test]
    fn a_settings_file_moves_every_decision_point() {
        let session = configured(&explicit());
        let policy = session.policy();
        assert_eq!(policy.ceiling, 1_000, "the target the caller stated, not a share of it");
        assert_eq!(policy.keep_recent, 3);
        assert_eq!(policy.min_covered, 2);
        assert_eq!(policy.min_release, 400);
        assert_eq!(policy.leaf_divisor, 5);
        assert_eq!(policy.rollup_divisor, 4);
        assert_eq!(policy.frontier_cap, 3);
        // The configured band bounds a summary and the recent tail; the target the
        // file's session was opened with is what folding is measured against, one
        // step inside it (the file's 1 500-token step caps at three quarters of
        // this 1 000-token target).
        assert_eq!(session.fold_start(), 750, "a quarter of the target");
        assert!(!session.pressure_reached(750));
        assert!(session.pressure_reached(751));
        assert!(session.pressure_reached(1_001));
    }

    /// The bounds keep the shipped shape — a share of the window, or of the material
    /// a leaf stands for — so a wider window or heavier material moves them.
    #[test]
    fn a_configured_divisor_scales_the_bound_with_the_window_and_the_material() {
        let policy = configured(&explicit()).policy();
        assert_eq!(leaf_bound(400, 0, policy.leaf_divisor), 80, "a fifth of the ceiling");
        assert_eq!(leaf_bound(400, 2_000, policy.leaf_divisor), 400, "a fifth of the material");
        assert_eq!(rollup_bound(400, policy.rollup_divisor), 100, "a quarter of the ceiling");
        assert_eq!(rollup_bound(4_000, policy.rollup_divisor), 1_000);
    }

    #[test]
    fn the_merge_bound_and_the_splitter_trigger_are_the_same_share() {
        let policy = configured(&explicit()).policy();
        for window in [40u64, 100, 750, 4_000] {
            let trigger = rollup_bound(window, policy.rollup_divisor);
            for replaced in [1u64, 5, window / 3, window, window * 2, 100_000] {
                let bound = merge().bound(window, replaced, &policy);
                assert!(
                    bound <= trigger,
                    "window {window} replaced {replaced}: a merge could be committed at {bound}, \
                     and the splitter calls anything above {trigger} oversized"
                );
                // Above the trigger the share is what binds: the same number the
                // splitter takes apart is the most a merge may ask for.
                if trigger <= window && trigger <= replaced {
                    assert_eq!(bound, trigger);
                }
            }
        }
    }

    #[test]
    fn a_settings_file_decides_whether_a_fold_is_proposed() {
        let dir = scratch("proposals");
        let rows = material(10);

        let mut plain = plain_session(dir.join("shipped"), "ses_shipped", 1000);
        let reply = plain.sync(&rows, None, None).expect("sync");
        assert!(reply.get("fold").is_some(), "the constants propose a fold here: {reply}");

        // The same rows under the file: the whole ladder is reachable at this scale.
        let mut exact = plain_session(dir.join("exact"), "ses_configured", 1000)
            .configured(parse(&explicit()));
        let reply = exact.sync(&rows, None, None).expect("sync");
        let fold = &reply["fold"];
        assert!(!fold.is_null(), "the file states a policy this window reaches: {reply}");
        assert!(
            fold["sources"].as_array().map(|covered| covered.len()).unwrap_or(0) >= 2,
            "the plan clears the configured floors: {fold}"
        );
        assert!(
            fold["bound_tokens"].as_u64().unwrap_or(u64::MAX) <= 1000,
            "and asks for no more than the target the caller stated: {fold}"
        );

        // A floor the plan cannot clear is still a decline the wire can name. The
        // tier and growth gates no longer decide anything inside the pressure band
        // (O2: the band is the bypass the kernel's own docs describe,
        // `settings.rs:294-300`), so `nudge_declined` is reached through the one
        // gate that is the caller's own statement — `selection.min_release` — and
        // stays reachable for a caller who sets it. The shipped file sets it to
        // zero, which makes this kind rare rather than impossible.
        let mut floored = explicit();
        floored["selection"]["min_release"] = serde_json::json!(1_000_000);
        let mut session = plain_session(dir.join("floor"), "ses_configured", 1000)
            .configured(parse(&floored));
        let reply = session.sync(&rows, None, None).expect("sync");
        assert!(reply["fold"].is_null(), "no fold is proposed: {reply}");
        // v2 publishes no `budget` block (PROTOCOL-V2.md:89-92), so the fact this
        // assertion is about — the daemon is still over target and declined the plan
        // it could have made — is read from `state` and `terminal` instead of a note
        // naming the gate. A declined gate is `not_converged`, not `irreducible`: a
        // plan existed and the policy stood it down, which is a different fact from
        // "nothing can be folded at all". The gate itself is still what decides: the
        // same rows under the shipped policy do propose, above.
        assert_eq!(reply["state"], "over", "the projection is still over target: {reply}");
        assert_eq!(
            reply["terminal"]["kind"], "not_converged",
            "and the decline is named as one: {reply}"
        );
        assert_eq!(
            reply["terminal"]["certificate"]["reason"], "nudge_declined",
            "and the certificate says which gate: {reply}"
        );

        // Below the pressure band the daemon does not propose at all: the band is
        // the trigger, and a turn that has not reached it has nothing to recover
        // from. This is the same rule the 8 000-token growth gate used to state for
        // every window; the difference is that a small window now reaches the band
        // instead of being asked to grow past a threshold larger than its target.
        let mut roomy = explicit();
        roomy["max_context_pressure"] = serde_json::json!(1.0);
        let few = material(2);
        let mut session = plain_session(dir.join("under"), "ses_configured", 2000)
            .configured(parse(&roomy));
        let reply = session.sync(&few, None, None).expect("sync");
        assert!(reply["fold"].is_null(), "nothing is proposed below the band: {reply}");
        assert_eq!(reply["terminal"]["kind"], "within", "and the turn is done: {reply}");
    }

    #[test]
    fn a_lineage_written_without_a_baseline_opens_with_none() {
        let history = history(3);
        let text = Lineage::of(&history, 4, &Suppression::default(), &Obligations::default(), None)
            .to_json();
        let value: serde_json::Value = serde_json::from_str(&text).expect("json");
        assert!(value.get("growth").is_none(), "no baseline is written when there is none");
        let lineage = Lineage::parse(&text).expect("an older lineage opens");
        assert_eq!(lineage.growth(), None, "absent is not zero");

        let mut recorded = value.clone();
        recorded["growth"] = serde_json::json!(900);
        let lineage = Lineage::parse(&recorded.to_string()).expect("a newer lineage opens");
        assert_eq!(lineage.growth(), Some(900));

        recorded["growth"] = serde_json::json!("soon");
        let refused = Lineage::parse(&recorded.to_string())
            .err()
            .expect("a height that is not a whole number is a file someone edited");
        assert!(refused.contains("growth"), "{refused:?}");
    }

    #[test]
    fn a_committed_fold_records_the_baseline_which_reopens_and_clears_on_reset() {
        let dir = scratch("baseline");
        let rows = material(10);
        let mut session = plain_session(dir.clone(), "ses_baseline", 1000);
        let first = session.sync(&rows, None, None).expect("first sync");
        let fold = first
            .get("fold")
            .and_then(|fold| fold.get("token"))
            .and_then(|id| id.as_str())
            .unwrap_or_else(|| panic!("a fold is due over the ceiling: {first}"))
            .to_string();
        let committed = session.commit("the rows in order", &fold).expect("the fold commits");
        let baseline = session.growth.expect("an accepted fold records the size it left");
        assert_eq!(
            committed.get("tokens").and_then(|tokens| tokens.as_u64()),
            Some(baseline),
            "the baseline is the post-fold projection the reply reports"
        );

        // The store takes an exclusive writer for as long as a session holds it,
        // so a reopen has to come after the first handle is dropped.
        drop(session);
        let mut reopened = plain_session(dir.clone(), "ses_baseline", 1000);
        reopened.sync(&rows, None, None).expect("reopen over the same rows");
        assert_eq!(reopened.growth, Some(baseline), "the baseline is the file's, not a fresh zero");

        reopened.reset(&rows).expect("reset");
        assert_eq!(reopened.growth, None);
        drop(reopened);
        let mut cold = plain_session(dir.clone(), "ses_baseline", 1000);
        cold.sync(&rows, None, None).expect("open after reset");
        assert_eq!(cold.growth, None, "the reset lineage carries no baseline");
    }

    /// A policy whose band a 4000-token window can reach: half the window is the
    /// ceiling, the unpressured floor is the file's 2000-token tier-1 threshold and
    /// the pressured floor is the 1024-token constant, so this fixture separates
    /// "the daemon's own projection is over the band" from "the caller says the
    /// request it sent was over the target".
    fn banded() -> serde_json::Value {
        let mut value = explicit();
        value["max_context_pressure"] = serde_json::json!(0.5);
        value
    }

    /// Eleven rows of about 660 characters: roughly 1850 tokens, inside a 2000-token
    /// band, of which the eight rows behind the three-row tail are worth about 1350
    /// — over the pressured 1024-token floor and under the unpressured 2000-token one.
    fn sizable(n: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(24)),
                }),
            })
            .collect()
    }

    #[test]
    fn a_deficit_the_caller_states_is_pressure_the_daemon_acts_on() {
        let rows = sizable(11);

        // Inside the band the daemon waits: the run behind the tail releases less
        // than the floor this file asks for when nothing is pressing, and the
        // daemon's own projection says there is no pressure to act on.
        let mut calm = plain_session(scratch("deficit-calm"), "ses_calm", 4000)
            .configured(parse(&banded()));
        let calm_reply = calm.sync(&rows, None, None).expect("calm sync");
        assert!(
            calm_reply["fold"].is_null(),
            "inside the band the daemon waits rather than folding: {calm_reply}",
        );
        assert_eq!(
            calm_reply["terminal"]["kind"].as_str(),
            Some("within"),
            "and it reports that the projection is within the band: {calm_reply}",
        );

        // The same projection, with the caller saying the request it dispatched was
        // over the target: that is pressure the daemon cannot see for itself, and it
        // is now the argument that decides the turn.
        let mut pressed = plain_session(scratch("deficit-pressed"), "ses_pressed", 4000)
            .configured(parse(&banded()));
        let pressed_reply = pressed
            .sync_with(&rows, None, None, Some(&serde_json::json!(512)), None)
            .expect("pressured sync");
        assert!(
            !pressed_reply["fold"].is_null(),
            "a stated deficit is pressure the daemon acts on: {pressed_reply}",
        );
        assert_eq!(
            pressed_reply["target_tokens"].as_u64(),
            Some(4000),
            "a deficit never restates the target: {pressed_reply}",
        );
        assert_eq!(
            pressed_reply["state"].as_str(),
            Some("within"),
            "`state` stays measured against the caller's target: {pressed_reply}",
        );

        // `measured` is the caller's count of the request it dispatched on the last
        // turn; over the target it is the same evidence, and it stays out of the
        // target too.
        let mut measured = plain_session(scratch("deficit-measured"), "ses_measured", 4000)
            .configured(parse(&banded()));
        let measured_reply = measured
            .sync_with(
                &rows,
                Some(&serde_json::json!({"chars": 19000, "tokens": 4750, "messages": 12})),
                Some(&serde_json::json!({"chars": 400, "system": 120, "tools": 280})),
                None,
                None,
            )
            .expect("measured sync");
        assert!(
            !measured_reply["fold"].is_null(),
            "a measured request over the target is pressure the daemon acts on: {measured_reply}",
        );
        assert_eq!(
            measured_reply["target_tokens"].as_u64(),
            Some(4000),
            "the measurement is evidence, not a new target: {measured_reply}",
        );
    }

    #[test]
    fn a_stored_tier_keeps_its_number_and_maps_one_rung_above() {        assert_eq!(LEAF_TIER, 0, "persisted leaves keep the number they were written with");
        assert_eq!(Session::policy_rung(LEAF_TIER), tiers::SUMMARY);
        assert_eq!(Session::policy_rung(1), tiers::ROLLUP);
        assert_eq!(Session::policy_rung(2), tiers::ARCHIVE);
        assert_eq!(
            Session::policy_rung(200),
            tiers::ARCHIVE,
            "a rung the policy does not name is judged by the deepest numbers it does name"
        );
    }

    /// A timeout is this shim's own wait expiring, not the model refusing an answer.
    /// It therefore leaves no refusal against the rows the proposal covers: two
    /// silences neither shrink the next ask nor stand the span down.
    #[test]
    fn a_timeout_leaves_no_refusal_and_never_retires_the_span() {
        let dir = scratch("timeout-disposition");
        let mut daemon = Daemon::new(dir.clone(), plain_policy());
        daemon
            .sessions
            .insert("ses_timeout".into(), plain_session(dir.clone(), "ses_timeout", 400));
        let mut seen: Option<(BTreeSet<MsgId>, (u64, usize))> = None;
        for round in 0..2 {
            let session = daemon.sessions.get_mut("ses_timeout").expect("the session stays");
            let reply = session.sync(&material(14), None, None).expect("a sync over the ceiling");
            let token = reply
                .get("fold")
                .and_then(|fold| fold.get("token"))
                .and_then(|token| token.as_str())
                .unwrap_or_else(|| panic!("round {round}: a fold is due over the ceiling: {reply}"))
                .to_string();
            let covered = session
                .pending
                .as_ref()
                .and_then(|pending| pending.plan.covered_set())
                .expect("a proposal covers the rows it would retire");
            let marks = history_marks(&session.host.as_ref().expect("the session is open").history);
            seen = Some((covered, marks));
            let dropped = daemon
                .abandon(&serde_json::json!({
                    "session": "ses_timeout",
                    "fold": token,
                    "reason": "timeout",
                }))
                .expect("a timeout is a request the daemon answers");
            assert_eq!(
                dropped["dropped"],
                serde_json::json!(true),
                "round {round}: the proposal taken back was the live one"
            );
        }
        let (covered, marks) = seen.expect("two rounds ran");
        let session = &daemon.sessions["ses_timeout"];
        assert_eq!(
            session.leaf_refusals.refused_size(marks, &covered),
            None,
            "a silence is not a refused answer; the next ask must not shrink for it"
        );
        assert!(
            !session.leaf_refusals.exhausted(marks, &covered),
            "two silences are latency, not two refused summaries; the span stays offerable"
        );
    }

    /// The expected lifetime is the restricted mean of the observations the caller
    /// stated, with censoring carried rather than read as a death.
    #[test]
    fn the_expected_lifetime_is_a_censored_survival_expectation() {
        assert!(survival(&[]).is_none(), "no observations support no expectation");

        let alone = survival(&[Observation { turns: 5, censored: false }]).expect("one death");
        assert_eq!(alone.micro, 5 * SURVIVAL_MICRO, "one prefix was useful for five turns");
        assert_eq!(
            (alone.observed, alone.censored),
            (1, 0),
            "a prefix whose usefulness ended was fully observed"
        );

        // One prefix died at four turns; the other was still useful when the measure
        // stopped at twenty. The second is right-censored: it says "at least twenty",
        // not "exactly twenty", and it must leave the risk set without counting as a
        // death. Counting it as one would put the curve at zero after four turns and
        // report a lifetime of four.
        let observed = [
            Observation { turns: 4, censored: false },
            Observation { turns: 20, censored: true },
        ];
        let censored = survival(&observed).expect("two observations");
        assert_eq!(
            (censored.observed, censored.censored),
            (2, 1),
            "one of the two observations ended with the measure, not with the prefix"
        );
        assert_eq!(
            censored.micro, 12 * SURVIVAL_MICRO,
            "four turns at the full curve, then sixteen at the half that survived: {censored:?}"
        );
        // Censoring moves the estimate only when it happens *before* a later death,
        // because what a death is measured against is the risk set still standing at
        // that time. Here the prefix censored at four turns is still at risk at twenty,
        // so the death at twenty is one death in a risk set of one and the curve never
        // falls before it. Read as a death instead, it halves the curve after four
        // turns and reports a lifetime of twelve.
        let early_censored = [
            Observation { turns: 4, censored: true },
            Observation { turns: 20, censored: false },
        ];
        let held = survival(&early_censored).expect("two observations");
        assert_eq!(
            (held.observed, held.censored),
            (2, 1),
            "one observation ended with the measure before either prefix failed"
        );
        assert_eq!(
            held.micro, 20 * SURVIVAL_MICRO,
            "four turns at the full curve, then sixteen more: {held:?}"
        );
        assert_eq!(
            survival(&[
                Observation { turns: 4, censored: false },
                Observation { turns: 20, censored: false },
            ])
            .expect("two deaths")
            .micro,
            12 * SURVIVAL_MICRO,
            "a censored observation read as a death halves the curve too early and \
             understates the lifetime"
        );
    }

    /// The gate compares the caller's expected lifetime with the break-even floor, and
    /// the two sides of that comparison meet between seven and eight turns here. The
    /// left side is `survival.micro`, the expectation the observations support; `L*` is
    /// only ever the right side, solved for — it is never multiplied back out and then
    /// compared with itself, which would admit anything at all (parent constraint 1).
    #[test]
    fn the_expected_lifetime_is_compared_with_the_break_even_floor() {
        let mut session = plain_session(scratch("lifetime-floor"), "ses_floor", 4000)
            .configured(parse(&banded()));
        session.prices = Some(Prices { cached: 1, write: 6 });
        // `R = 3000`, `S = 1000`, `T_tail = 2000`: the fold releases 2000 tokens in
        // front of a 3000-token tail and pays a five-unit surcharge on each of them, so
        //   L* = ((1000 + 2000) / (3000 - 1000)) x ((6 - 1) / 1) = 1.5 x 5 = 7.5 turns.
        assert!(
            !session.capacity_reached(3000),
            "the capacity fallback must not be what decides these turns"
        );

        session.survival = survival(&[Observation { turns: 7, censored: false }]);
        let deferred = session
            .lifetime_decline(3000, 1000, 2000)
            .expect("seven turns is below the 7.5 this fold needs");
        assert_eq!(deferred.expected, 7, "the expectation the observations support");
        assert_eq!(deferred.needed, Some(8), "7.5 turns, ceilinged to a whole turn");
        assert_eq!(
            (deferred.observed, deferred.censored),
            (1, 0),
            "and the counts that produced it travel with it"
        );

        // The same fold, the same prices, one turn of lifetime more: the expectation
        // clears the floor and the gate admits.
        session.survival = survival(&[Observation { turns: 8, censored: false }]);
        assert!(
            session.lifetime_decline(3000, 1000, 2000).is_none(),
            "eight turns clears the 7.5 the fold needs"
        );
    }

    /// A fold that does not shrink the projection saves nothing and still pays the
    /// surcharge, so its break-even lifetime is infinite. It is deferred with no finite
    /// `needed_turns`, and the cross-multiplied test reaches that answer without ever
    /// dividing by `R - S`.
    #[test]
    fn a_fold_that_releases_nothing_is_deferred_without_dividing() {
        let mut session = plain_session(scratch("lifetime-release"), "ses_release", 4000)
            .configured(parse(&banded()));
        session.prices = Some(Prices { cached: 1, write: 6 });
        session.survival = survival(&[Observation { turns: 1000, censored: false }]);
        let deferred = session
            .lifetime_decline(1000, 1000, 2000)
            .expect("no release means no lifetime pays for the write");
        assert_eq!(deferred.expected, 1000);
        assert_eq!(deferred.needed, None, "no finite turn count clears an infinite floor");
        // `S > R` is the same case by saturation: an answer wider than the projection it
        // replaces releases nothing either.
        let wider = session
            .lifetime_decline(1000, 4000, 0)
            .expect("a bound above the projection releases nothing");
        assert_eq!(wider.needed, None);
        assert_eq!(wider.expected, 1000);
    }

    /// Where `p_w = p_c` there is nothing to amortise: no surcharge, no floor, no
    /// deferral. This is the two-price route, and it is decided before any division.
    #[test]
    fn a_two_price_route_never_defers_a_fold() {
        let mut session = plain_session(scratch("lifetime-two-price"), "ses_two", 4000)
            .configured(parse(&banded()));
        session.prices = Some(Prices { cached: 3, write: 3 });
        session.survival = survival(&[Observation { turns: 1, censored: false }]);
        assert!(
            session.lifetime_decline(3000, 1000, 2000).is_none(),
            "p_w = p_c leaves nothing for a lifetime to pay off"
        );
        // A cheap write is the same case: the surcharge saturates to zero, and a
        // negative ratio is never allowed to make the comparison ask for a lifetime.
        session.prices = Some(Prices { cached: 9, write: 2 });
        assert!(session.lifetime_decline(3000, 1000, 2000).is_none());
    }

    /// Evidence at the edge of what `u64` and `u128` can carry is deferred, not panicked
    /// on: a product that leaves `u128` is a fold no turn count the wire can state pays
    /// back, and deferring is the direction that cannot spend a model call.
    #[test]
    fn extreme_evidence_defers_rather_than_overflowing() {
        let mut session = plain_session(scratch("lifetime-extreme"), "ses_extreme", u64::MAX)
            .configured(parse(&banded()));
        session.prices = Some(Prices { cached: 1, write: u64::MAX });
        session.survival = survival(&[Observation { turns: u64::MAX, censored: false }]);
        // The counts stay under `fold_start()`, which on a maximal window is
        // `u64::MAX / 4`: the capacity fallback is *not* what answers here, the
        // comparison is. Each side is a product the wire's own numbers can state and
        // `u128` still cannot hold.
        let tokens = 4_000_000_000_000_000_000u64;
        assert!(
            !session.capacity_reached(tokens),
            "the token counts below are chosen to stay inside the band"
        );
        let deferred = session
            .lifetime_decline(tokens, 1_000_000_000_000_000_000, 1_000_000_000_000_000_000)
            .expect("a product outside u128 cannot be paid back");
        assert_eq!(
            deferred.expected, u64::MAX,
            "the expectation saturates at what the wire can carry"
        );
        assert_eq!(
            deferred.needed, None,
            "and a floor outside u128 is reported as unpayable rather than wrapped"
        );
    }

    /// A work seam is an occasion, and the gate is what decides whether the occasion is
    /// worth taking. Both directions are exhibited at identical settings, and the
    /// capacity fallback admits the same fold while the gate is deferring it.
    #[test]
    fn a_work_seam_makes_a_fold_due_and_the_gate_decides_its_economics() {
        let rows = sizable(11);

        // No seam, no stated pressure: the band waits, exactly as it does without any
        // of this evidence (see `a_deficit_the_caller_states_is_pressure_the_daemon_acts_on`).
        let mut quiet = plain_session(scratch("seam-quiet"), "ses_quiet", 4000)
            .configured(parse(&banded()));
        let quiet_reply = quiet.sync(&rows, None, None).expect("quiet sync");
        assert!(
            quiet_reply["fold"].is_null(),
            "without a seam the same history is not due: {quiet_reply}"
        );

        // A checkpoint makes the same fold due: an occasion the caller can see and the
        // daemon cannot.
        let seam = serde_json::json!({ "events": [{ "kind": "checkpoint" }] });
        let mut seamed = plain_session(scratch("seam-checkpoint"), "ses_seam", 4000)
            .configured(parse(&banded()));
        let seamed_reply = seamed
            .sync_with(&rows, None, None, None, Some(&seam))
            .expect("seamed sync");
        assert!(
            !seamed_reply["fold"].is_null(),
            "a seam makes a fold due that the band alone does not: {seamed_reply}"
        );
        assert!(
            seamed_reply.get("deferred").is_none(),
            "a turn that stated no prices claims no deferral: {seamed_reply}"
        );

        // The same seam with a route and a short history: the fold is due and the gate
        // refuses it for its own economics, publishing why in the caller's own counts.
        let evidence = serde_json::json!({
            "route": { "cached": 1, "write": 6 },
            "events": [{ "kind": "checkpoint" }],
            "lifetime": { "observed": [{ "turns": 1, "censored": false }] },
        });
        let mut poor = plain_session(scratch("seam-poor"), "ses_poor", 4000)
            .configured(parse(&banded()));
        let poor_reply = poor
            .sync_with(&rows, None, None, None, Some(&evidence))
            .expect("deferred sync");
        assert!(
            poor_reply["fold"].is_null(),
            "the gate defers the fold the seam made due: {poor_reply}"
        );
        // The projection this turn is 1870 tokens against a 4000-token target, so the
        // reply's `terminal` is `{"kind":"within"}` and carries no certificate at all —
        // the certificate branch is only reached when the projection is over target. The
        // proof that the gate stayed shut is the `deferred` key, which is published only
        // on the gate-alone path and never beside a dispatched reduction.
        let deferred = &poor_reply["deferred"];
        assert_eq!(
            deferred["reason"].as_str(),
            Some(DECLINED_LIFETIME),
            "the reply names the gate that stayed shut: {poor_reply}"
        );
        assert_eq!(
            deferred["observed"].as_u64(),
            Some(1),
            "one observation produced the expectation: {poor_reply}"
        );
        assert_eq!(
            deferred["censored"].as_u64(),
            Some(0),
            "and none of it was censored: {poor_reply}"
        );
        assert!(
            deferred["needed_turns"].as_u64().unwrap_or(0) > deferred["expected_turns"].as_u64().unwrap_or(0),
            "the fold needs more turns than the caller's history supports: {poor_reply}"
        );
        assert_eq!(
            poor_reply["state"].as_str(),
            Some("within"),
            "a deferred fold never restates what the window is measured against: {poor_reply}"
        );

        // The same turn with the caller stating a deficit: capacity fires, the gate
        // stands down, and the reduction is dispatched. The fallback is not conditional
        // on the economics.
        let mut pressed = plain_session(scratch("seam-pressed"), "ses_pressed2", 4000)
            .configured(parse(&banded()));
        let pressed_reply = pressed
            .sync_with(&rows, None, None, Some(&serde_json::json!(512)), Some(&evidence))
            .expect("pressed sync");
        assert!(
            !pressed_reply["fold"].is_null(),
            "capacity admits the fold the gate would defer: {pressed_reply}"
        );
        assert!(
            pressed_reply.get("deferred").is_none(),
            "a dispatched reduction is never also reported as deferred: {pressed_reply}"
        );

        // The deferral is this turn's, not a memory: a later turn that states no
        // evidence carries no `deferred` key at all (parent constraint 2).
        let later = poor.sync(&rows, None, None).expect("later sync");
        assert!(
            later.get("deferred").is_none(),
            "a turn that states no evidence carries no deferral: {later}"
        );
    }
}

#[cfg(test)]
mod arguments_tests {
    use super::*;

    #[test]
    fn an_empty_settings_path_is_refused_rather_than_read_as_unset() {
        assert_eq!(
            settings_path("").err().as_deref(),
            Some("the settingsFile path is empty"),
            "an explicitly empty path is a mistake, not a request for the shipped policy"
        );
        assert_eq!(settings_path("   ").err().as_deref(), Some("the settingsFile path is empty"));
        assert_eq!(
            settings_path("/etc/acp-oc2/settings.json"),
            Ok(PathBuf::from("/etc/acp-oc2/settings.json"))
        );
        assert_eq!(
            settings_path(" with space.json"),
            Ok(PathBuf::from(" with space.json")),
            "a path that merely starts with a space is still a path"
        );
    }
}

// A digest leaf stands for exactly one row, and the daemon can prove it.
//
// The old shape could not: `excerpt` refused any fold whose material was longer
// than 40,000 characters and the planner then reported "no fold at all", so one
// ordinary tool output kept the whole conversation verbatim for the rest of its
// life (F1). A digest replaces that row with a deterministic rendering of it, so
// the row is still the only source and the fold still names it.

#[cfg(test)]
mod digest_leaf_tests {
    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("acp-oc2-digest-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("scratch directory");
        dir
    }

    fn material(n: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(60)),
                }),
            })
            .collect()
    }

    /// A row the size a digest exists for: a settled tool output longer than the
    /// digest ceiling, so replacing it is a real saving rather than a rewrite.
    fn tool_row(i: usize, chars: usize) -> Row {
        Row {
            id: format!("msg_{i:03}"),
            raw: serde_json::json!({
                "type": "assistant",
                "agent": "build",
                "model": "example/model",
                "content": [{
                    "type": "tool",
                    "id": format!("call_{i:03}"),
                    "name": "read",
                    "state": {
                        "status": "completed",
                        "input": {"path": "big.log"},
                        "metadata": {},
                        "content": [{"type": "text", "text": "y".repeat(chars)}],
                    },
                }],
            }),
        }
    }

    fn rows_with_a_tool_output(at: usize) -> Vec<Row> {
        let mut rows = material(8);
        rows[at] = tool_row(at, 20_000);
        rows
    }

    fn summary_texts(session: &Session) -> Vec<String> {
        let host = session.host.as_ref().expect("host");
        host.kernel
            .render(&host.history)
            .expect("render")
            .into_iter()
            .filter_map(|slot| match slot {
                Rendered::Summary { summary, .. } => Some(summary),
                Rendered::Message { .. } => None,
            })
            .collect()
    }

    fn message_texts(session: &Session) -> Vec<String> {
        let host = session.host.as_ref().expect("host");
        host.kernel
            .render(&host.history)
            .expect("render")
            .into_iter()
            .filter_map(|slot| match slot {
                Rendered::Message { content, .. } => Some(content),
                Rendered::Summary { .. } => None,
            })
            .collect()
    }

    #[test]
    fn a_digest_leaf_commits_and_survives_a_restart() {
        let dir = scratch("leaf");
        let rows = rows_with_a_tool_output(3);
        let mut session = plain_session(dir.clone(), "ses_digest", 1000);
        session.sync(&rows, None, None).expect("first sync");
        let reply = session.digest_row(3).expect("row 3 is digestible");
        assert_eq!(reply["kind"], "digest", "the move says what it did");
        let seq = reply["seq"].as_u64().expect("a digest names its row");
        // The ceiling a digest is written under is the smaller of the token budget
        // and the share of the row it replaces, so the
        // expectation is built the way the daemon builds it: a test that asked only
        // for `digest::ceiling` would pin the token budget alone and pass while the
        // share term went unenforced.
        let replaced = rows::render_text(&decode(&rows[3].content()))
            .chars()
            .count();
        let divisor = session.policy().leaf_divisor.max(1) as usize;
        let ceiling = digest::ceiling(digest::DEFAULT_MAX_TOKENS).min(replaced / divisor);
        let text = digest::text(seq, &decode(&rows[3].content()), ceiling).expect("digestible");
        assert_eq!(
            reply["chars"].as_u64().expect("a character count"),
            text.chars().count() as u64
        );
        drop(session);

        // A second daemon opens the journal the first one wrote and renders what
        // it committed: the digest is durable state, not a plan.
        let mut reopened = plain_session(dir, "ses_digest", 1000);
        reopened.sync(&rows, None, None).expect("second sync");
        assert!(
            summary_texts(&reopened).iter().any(|shown| shown == &text),
            "the block's summary is the digest after a restart"
        );
        assert!(
            message_texts(&reopened).iter().all(|shown| !shown.contains("row 3 lorem")),
            "the row the digest stands for no longer renders verbatim"
        );
    }

    #[test]
    fn two_kernel_instances_digest_the_same_row_to_the_same_bytes() {
        let rows = rows_with_a_tool_output(4);
        let mut one = plain_session(scratch("same-one"), "ses_same", 1000);
        one.sync(&rows, None, None).expect("sync");
        let left = one.digest_row(4).expect("digestible");
        let mut two = plain_session(scratch("same-two"), "ses_same", 1000);
        two.sync(&rows, None, None).expect("sync");
        let right = two.digest_row(4).expect("digestible");

        assert_eq!(left["seq"], right["seq"], "the row keeps its sequence number");
        let left_text = summary_texts(&one).pop().expect("one summary");
        let right_text = summary_texts(&two).pop().expect("one summary");
        assert_eq!(left_text, right_text, "two stores, one set of bytes");
    }

    #[test]
    fn a_leaf_folds_one_row_and_consumes_no_block() {
        let rows = material(4);
        let mut session = plain_session(scratch("shape"), "ses_shape", 1000);
        session.sync(&rows, None, None).expect("sync");
        let host = session.host.as_mut().expect("host");
        let base = host.kernel.issue_view(&host.history).expect("view");
        let view = host.kernel.view(base).expect("view");
        let first = view.msg_ref_at(0).expect("row 0");
        let second = view.msg_ref_at(1).expect("row 1");

        assert!(
            admit(&[leaf_op(first.clone(), "digest — original retained".into())]).is_ok(),
            "the shape a digest claims is accepted"
        );

        // Both refusals are built here rather than in `digest_row`, so they prove the
        // guard lives at the choke point every proposal passes through, not in one
        // caller that could be bypassed later.
        let wide = ProposalDef {
            id: ProposalId(9_001),
            base_view: base,
            ops: vec![Op::Fold {
                sources: vec![first.clone(), second],
                children: Vec::new(),
                summary: "two rows".into(),
                tier: tiers::SUMMARY,
            }],
            dispositions: host.history.items().iter().map(|message| Disposition::carry(message.id)).collect(),
        };
        let refusal = prepare(host, wide).expect_err("a fold named by its sources stands for one row");
        assert_eq!(refusal.kind, "leaf_shape");
        assert_eq!(refusal.detail, "a fold with no children stands for exactly one row, not 2");

        let parented = ProposalDef {
            id: ProposalId(9_002),
            base_view: base,
            ops: vec![Op::Fold {
                sources: vec![first],
                children: vec![BlockId(1)],
                summary: "with a child".into(),
                tier: tiers::SUMMARY,
            }],
            dispositions: host.history.items().iter().map(|message| Disposition::carry(message.id)).collect(),
        };
        let refusal = prepare(host, parented).expect_err("a fold named by its sources consumes no block");
        assert_eq!(refusal.kind, "leaf_shape");
        assert_eq!(refusal.detail, "a fold that consumes blocks names no rows, not 1");
    }

    /// The references the issued view holds for the first `n` rows of a fresh store.
    ///
    /// `admit` reads only the shape, but the references still have to be ones the
    /// daemon could really name, so they come from a view rather than being built
    /// by hand.
    fn view_refs(tag: &str, n: usize) -> Vec<MsgRef> {
        let rows = material(n);
        let mut session = plain_session(scratch(tag), "ses_refs", 1000);
        session.sync(&rows, None, None).expect("sync");
        let host = session.host.as_mut().expect("host");
        let base = host.kernel.issue_view(&host.history).expect("view");
        let view = host.kernel.view(base).expect("view");
        (0..n).map(|index| view.msg_ref_at(index).expect("row")).collect()
    }

    #[test]
    fn admit_refuses_a_childless_fold_of_many_rows() {
        let refusal = admit(&[Op::Fold {
            sources: view_refs("admit-many", 2),
            children: Vec::new(),
            summary: "two rows".into(),
            tier: tiers::SUMMARY,
        }])
        .expect_err("a childless fold of two rows is refused");
        assert!(
            refusal.contains("stands for exactly one row"),
            "the refusal names the rule the shape breaks: {refusal}"
        );
        assert!(refusal.ends_with("not 2"), "the refusal counts the rows it was handed: {refusal}");
    }

    #[test]
    fn admit_refuses_a_childless_fold_of_no_rows() {
        let refusal = admit(&[Op::Fold {
            sources: Vec::new(),
            children: Vec::new(),
            summary: "nothing".into(),
            tier: tiers::SUMMARY,
        }])
        .expect_err("a childless fold of no rows is refused");
        assert!(
            refusal.contains("stands for exactly one row"),
            "the refusal names the rule the shape breaks: {refusal}"
        );
        assert!(refusal.ends_with("not 0"), "the refusal counts the rows it was handed: {refusal}");
    }

    #[test]
    fn admit_refuses_a_fold_that_names_rows_and_blocks() {
        let refusal = admit(&[Op::Fold {
            sources: view_refs("admit-both", 1),
            children: vec![BlockId(1)],
            summary: "rows and a block".into(),
            tier: tiers::SUMMARY,
        }])
        .expect_err("a fold that consumes blocks names no rows");
        assert!(
            refusal.contains("consumes blocks names no rows"),
            "the refusal names the rule the shape breaks: {refusal}"
        );
        assert!(refusal.ends_with("not 1"), "the refusal counts the rows it was handed: {refusal}");
    }

    #[test]
    fn a_digest_leaf_sits_at_the_summary_rung() {
        let rows = rows_with_a_tool_output(2);
        let mut session = plain_session(scratch("rung"), "ses_rung", 1000);
        session.sync(&rows, None, None).expect("sync");
        session.digest_row(2).expect("row 2 is digestible");
        let host = session.host.as_ref().expect("host");
        let state = host.kernel.state();
        let block = state.blocks.values().find(|block| block.is_active()).expect("the committed leaf");
        assert_eq!(block.tier, tiers::SUMMARY, "a childless fold sits at the summary rung, not below it");
        assert_eq!(block.sources.len(), 1, "it stands for one row");
        assert!(block.children.is_empty(), "it consumes no block");
    }

    /// `moves` is the plan, not a transcript (`PROTOCOL-V2.md:52`), and it is
    /// reported for a one-move turn too: it used to appear only from the second
    /// move on, so a turn that made exactly one move was indistinguishable from
    /// an idle one and `planned` disagreed with the list it counts (`:59`).
    #[test]
    fn a_single_structural_move_is_reported_as_the_plan_list() {
        let mut rows = material(3);
        for i in 0..6 {
            rows.push(tool_row(100 + i, 45_000));
        }
        let mut session = plain_session(scratch("one-move"), "ses_one_move", 1_000);
        session.move_cap = Some(1);
        let reply = session.sync(&rows, None, None).expect("sync terminates");
        let moves = reply["moves"].as_array().expect("a one-move turn still reports its plan");
        assert_eq!(
            moves[0]["kind"], reply["structural"]["kind"],
            "the list starts with the move the descriptor describes: {reply}"
        );
        assert_eq!(moves.len(), 2, "the structural move and the fold it left room for: {moves:?}");
        assert_eq!(moves[1]["kind"], "fold", "{moves:?}");
        assert_eq!(
            moves[1]["span"], reply["fold"]["span"],
            "the fold entry names the span the proposal names: {reply}"
        );
        assert_eq!(
            reply["structural"]["planned"],
            serde_json::json!(1),
            "planned counts the list it names: {}",
            reply["structural"]
        );
        assert_eq!(
            reply["structural"]["attempts"],
            serde_json::json!(1),
            "one attempt was made: {}",
            reply["structural"]
        );
    }

    /// `fold.prompt` is the complete instruction, and the daemon bounds it by the
    /// prompt budget (`PROTOCOL-V2.md:53`): the rows are cut to it, and the
    /// assembled prompt — instructions and the bound sentence included — stays
    /// inside it, because the shim sends it whole and never edits it. A span that
    /// only fits when the header is not counted is not handed over at all: the
    /// rows are cut again with the header taken off the budget.
    #[test]
    fn the_prompt_stays_inside_the_prompt_budget() {
        // One row worth folding, and enough recent rows that `keep_recent` protects
        // those instead of it.
        let mut rows = vec![Row {
            id: "msg_000".to_string(),
            raw: serde_json::json!({"type": "user", "text": "b".repeat(40_000)}),
        }];
        rows.extend(material(4).into_iter().enumerate().map(|(i, mut row)| {
            row.id = format!("msg_{:03}", 100 + i);
            row
        }));
        // The budget is one row wide, so the row alone is what the planner can
        // reach and the header is what used to be spent on top of it.
        let mut tight =
            config::parse(include_str!("../settings-v3.json")).expect("the shipped policy");
        tight.limits.summary_prompt_chars = 40_100;
        tight.settings.selection.min_covered = 1;
        let mut session = plain_session(scratch("prompt-budget"), "ses_prompt_budget", 900)
            .configured(tight);
        // No structural pass: the turn asks what the proposal would carry.
        session.move_cap = Some(0);
        let budget = session.policy().prompt_chars;
        assert_eq!(budget, 40_100, "the settings file sets the budget");
        let reply = session.sync(&rows, None, None).expect("sync");
        if let Some(prompt) = reply["fold"]["prompt"].as_str() {
            let length = prompt.chars().count() as u64;
            assert!(
                length <= budget,
                "{length} characters is past the {budget}-character budget, and the prompt is sent whole"
            );
        }
        assert!(
            reply["fold"].is_null(),
            "the one row worth folding fits only when the header is not counted, so no proposal \
             inside the budget exists: {}",
            reply["fold"]
        );
    }

    /// `views` counts the render views this session has asked the kernel for
    /// (`PROTOCOL-V2.md:57`): a view that was never issued is not counted, and
    /// the reply carries the count as it stands when the reply is built.
    #[test]
    fn views_counts_the_views_the_kernel_issued() {
        let rows = material(12);
        let mut session = plain_session(scratch("views"), "ses_views", 900);
        let reply = session.sync(&rows, None, None).expect("sync");
        assert!(reply["fold"].is_object(), "the window is over, so a proposal is due: {reply}");
        assert!(
            session.views_issued > 0,
            "the proposal took a view: {}",
            session.views_issued
        );
        assert_eq!(
            reply["views"],
            serde_json::json!(session.views_issued),
            "the reply reports the count the session holds: {reply}"
        );

        // Nothing to issue against: the view is refused and nothing is counted.
        let mut closed = plain_session(scratch("views-closed"), "ses_views_closed", 900);
        assert!(closed.view().is_err(), "there is no kernel to issue a view");
        assert_eq!(closed.views_issued, 0, "a view that was never issued is not counted");
    }

    #[test]
    fn the_digest_ceiling_follows_the_settings_file() {
        let rows = rows_with_a_tool_output(3);
        let mut tight = config::parse(include_str!("../settings-v3.json")).expect("the shipped policy");
        tight.limits.digest_max_tokens = 250;
        let mut session = plain_session(scratch("tight"), "ses_tight", 1000).configured(tight);
        session.sync(&rows, None, None).expect("sync");
        session.digest_row(3).expect("a smaller budget still digests");
        let tight_digest = summary_texts(&session).pop().expect("one summary");
        assert!(
            tight_digest.chars().count() <= digest::ceiling(250),
            "{} characters is past the 250-token ceiling",
            tight_digest.chars().count()
        );

        // No file: the shipped budget, which is the one the settings document states.
        let unset = plain_session(scratch("unset"), "ses_unset", 1000);
        assert_eq!(unset.digest_ceiling(), digest::ceiling(digest::DEFAULT_MAX_TOKENS));

        let mut roomy = plain_session(scratch("roomy"), "ses_roomy", 1000);
        roomy.sync(&rows, None, None).expect("sync");
        roomy.digest_row(3).expect("digestible");
        let full_digest = summary_texts(&roomy).pop().expect("one summary");
        assert!(
            full_digest.chars().count() > tight_digest.chars().count(),
            "a lower budget makes a shorter digest: {} vs {}",
            full_digest.chars().count(),
            tight_digest.chars().count()
        );
    }

    #[test]
    fn a_digest_is_also_bounded_by_the_share_of_the_row_it_replaces() {
        // The digest ceiling states two terms, and this is the one the token budget
        // does not state: a digest may not keep more than `1/leaf_bound_divisor` of
        // the row it stands for. The row here renders to about twenty thousand
        // characters, so the shipped divisor of four allows about five thousand —
        // fewer than the eight thousand `digest_max_tokens` would allow unaccompanied.
        let rows = rows_with_a_tool_output(3);
        let mut session = plain_session(scratch("share"), "ses_share", 1000);
        session.sync(&rows, None, None).expect("sync");
        let (replaced, divisor) = {
            let host = session.host.as_ref().expect("host");
            let item = &host.history.items()[3];
            let replaced = rows::render_text(&decode(&item.content)).chars().count();
            (replaced, session.policy().leaf_divisor.max(1) as usize)
        };
        assert!(
            replaced / divisor < session.digest_ceiling(),
            "the share has to be the binding term for this test to mean anything: {replaced} characters under a divisor of {divisor}"
        );
        session.digest_row(3).expect("the row is digestible");
        let text = summary_texts(&session).pop().expect("one summary");
        assert!(
            text.chars().count() <= replaced / divisor,
            "{} characters keeps more of the {replaced}-character row than a divisor of {divisor} allows",
            text.chars().count()
        );
    }

    #[test]
    fn releasing_a_withheld_row_clears_only_the_rows_a_leaf_covers() {
        let rows = rows_with_a_tool_output(3);
        let mut session = plain_session(scratch("release"), "ses_release", 1000);
        session.sync(&rows, None, None).expect("sync");
        let history = session.host.as_ref().expect("host").history.clone();
        let digestible = history.items()[3].id;
        let other = history.items()[5].id;

        let withheld: BTreeSet<MsgId> = [digestible, other].into_iter().collect();
        session.obligations.record(&history, withheld, 90).expect("a withheld set is recorded");
        session.write_lineage().expect("the record is durable");

        session.digest_row(3).expect("the row is digestible");

        let left = session.obligations.rows(&history);
        assert!(!left.contains(&digestible), "the row the leaf covers is released");
        assert!(left.contains(&other), "a withheld row the leaf does not cover stays withheld");

        // Releasing the same rows twice is one state, not two.
        session.obligations.release(&history, &[digestible].into_iter().collect());
        assert_eq!(session.obligations.rows(&history), left, "release is idempotent");
    }

    #[test]
    fn the_daemon_refuses_a_compaction_row_and_an_opaque_row() {
        let rows = vec![
            Row {
                id: "msg_compaction".into(),
                raw: serde_json::json!({
                    "type": "compaction",
                    "status": "completed",
                    "summary": "the window so far",
                }),
            },
            Row {
                id: "msg_mystery".into(),
                raw: serde_json::json!({"type": "mystery-kind", "text": "x"}),
            },
        ];
        let mut session = plain_session(scratch("refuse"), "ses_refuse", 1000);
        session.sync(&rows, None, None).expect("sync");

        let compaction = session.digest_row(0).expect_err("a compaction row is not digestible");
        assert_eq!(compaction.kind, "not_digestible");
        assert!(
            compaction.detail.contains("history index 0") && compaction.detail.contains("compaction"),
            "the refusal names the row and why: {}",
            compaction.detail
        );

        let opaque = session.digest_row(1).expect_err("an opaque row is not digestible");
        assert_eq!(opaque.kind, "not_digestible");
        assert!(
            opaque.detail.contains("history index 1"),
            "the refusal names the row: {}",
            opaque.detail
        );
    }

    /// F-N: one pass digests as many oversized rows as it can, so a history with
    /// six of them costs one sync rather than six turns.
    /// A standing proposal survives a digest of a row it does not cover. The digest is an
    /// independent structural move, so the offer is still honoured when its answer comes.
    #[test]
    fn a_digest_of_an_unrelated_row_keeps_the_standing_proposal() {
        let mut rows = material(8);
        let mut session = plain_session(scratch("standing-digest"), "ses_standing_digest", 400);
        let first = session.sync(&rows, None, None).expect("sync");
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        rows.push(tool_row(100, 45_000));
        let again = session.sync(&rows, None, None).expect("sync");
        assert_eq!(again["structural"]["kind"], "digest", "the oversized row is digested: {again}");
        assert!(again["structural"]["ended_proposal"].is_null(), "no source was taken: {again}");
        session.commit("the rows in order", &token).expect("the standing proposal still commits");
    }

    /// A proposal a structural move had to end answers its own token with the reason, not
    /// with `no_fold`, so the caller can tell it was ended rather than lost.
    #[test]
    fn a_commit_of_an_ended_proposal_names_the_reason() {
        let rows = material(8);
        let mut session = plain_session(scratch("ended-reason"), "ses_ended_reason", 400);
        let first = session.sync(&rows, None, None).expect("sync");
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        let ended = session.end_standing().expect("the proposal was standing");
        assert_eq!(ended["token"], serde_json::Value::from(token.clone()), "{ended}");
        let refused = session.commit("the rows in order", &token).expect_err("an ended proposal is not committed");
        assert_eq!(refused.kind, "proposal_ended", "{refused:?}");
        assert_eq!(refused.detail, ended["reason"].as_str().expect("a reason"), "the commit names the reason: {refused:?}");
    }

    #[test]
    fn six_oversized_rows_are_digested_in_one_sync() {
        let mut rows = material(3);
        for i in 0..6 {
            rows.push(tool_row(100 + i, 45_000));
        }
        let mut session = plain_session(scratch("digest-six"), "ses_six", 1_000);
        session.sync(&rows, None, None).expect("sync");
        let digests = summary_texts(&session);
        assert_eq!(
            digests.len(),
            6,
            "every oversized row is digested in the same pass, not one per turn: {}",
            digests.len()
        );
    }

    /// The move bound is the loop's hard stop. With it at one, a pass takes one
    /// move, says the bound was reached, and returns: it does not spin.
    #[test]
    fn a_move_bound_of_one_stops_the_pass_and_says_so() {
        let mut rows = material(3);
        for i in 0..6 {
            rows.push(tool_row(100 + i, 45_000));
        }
        let mut session = plain_session(scratch("digest-bound"), "ses_bound", 1_000);
        session.move_cap = Some(1);
        let reply = session.sync(&rows, None, None).expect("sync terminates");
        assert_eq!(summary_texts(&session).len(), 1, "one move was allowed");
        let structural = &reply["structural"];
        assert_eq!(
            structural["exhausted"], true,
            "the reply says the bound was reached: {structural}"
        );
    }

    #[test]
    fn a_row_past_the_summariser_row_cap_is_digested_rather_than_read() {
        // F1/F3: a row larger than a summary prompt cannot be folded by a model,
        // and the excerpt no longer refuses it either. The planner digests it, and
        // the conversation stops being blocked by the one row.
        let mut rows = material(11);
        rows.insert(
            0,
            Row {
                id: "msg_big".into(),
                raw: serde_json::json!({"type": "user", "text": "x".repeat(200_000)}),
            },
        );
        let mut session = plain_session(scratch("cap"), "ses_cap", 40_000);
        let reply = session.sync(&rows, None, None).expect("sync");
        let structural = reply["structural"].to_string();
        assert!(
            structural.contains("digest"),
            "a row past the row cap is digested: {structural}"
        );
        let host = session.host.as_ref().expect("host");
        let block = host
            .kernel
            .state()
            .blocks
            .values()
            .find(|block| block.is_active())
            .expect("the digest leaf stands in the projection");
        assert!(block.summary.starts_with("digest — original retained"));
        assert_eq!(block.sources.len(), 1, "a digest stands for exactly one row");
        assert!(block.children.is_empty(), "a digest consumes no block");
        let rendered: usize = host
            .kernel
            .render(&host.history)
            .expect("render")
            .iter()
            .map(|slot| match slot {
                Rendered::Message { content, .. } => content.chars().count(),
                Rendered::Summary { summary, .. } => summary.chars().count(),
            })
            .sum();
        assert!(rendered < 40_000, "the projection is a digest, not the row: {rendered} characters");
    }

    #[test]
    fn a_span_is_cut_to_the_summariser_prompt() {
        // The excerpt used to bound what a fold could carry and no longer does, so
        // the cut lives in the planner: a run longer than `summariser_input_tokens`
        // is offered up to the oldest rows that fit, never in full.
        let rows: Vec<Row> = (0..30)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(1_200)),
                }),
            })
            .collect();
        let mut session = plain_session(scratch("span-budget"), "ses_budget", 200_000);
        let reply = session.sync(&rows, None, None).expect("sync");
        let prompt = reply["fold"]["prompt"]
            .as_str()
            .expect("a fold is due once the window is over its ceiling");
        assert!(
            prompt.chars().count() <= PROMPT_CHARS as usize + 2_000,
            "the prompt fits the summariser budget: {} characters",
            prompt.chars().count()
        );
        let covered = prompt.matches("### msg_").count();
        assert!(covered < 30, "the span is cut, not the whole run: {covered} rows");
        assert!(covered >= 2, "a cut span still replaces more than one row: {covered}");
    }
}

// C10a: a sync that names the prefix it believes the daemon holds must plan over
// exactly the history a full sync would, so the two shapes cannot drift.
#[cfg(test)]
mod incremental_tests {
    use super::*;

    fn material(n: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(20)),
                }),
            })
            .collect()
    }

    /// The digest a shim computes over the rows it believes the daemon holds:
    /// each row's id and stored bytes, in order. Same definition as
    /// `Session::held_prefix`.
    fn digest_of(rows: &[Row]) -> String {
        let mut text = String::new();
        for row in rows {
            text.push_str(&row.id);
            text.push('\u{1f}');
            text.push_str(&row.content());
            text.push('\n');
        }
        digest::sha256(text.as_bytes())
    }

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("acp-oc2-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("scratch directory");
        dir
    }

    /// Rows as the wire states them: an id and the raw message.
    fn wire(rows: &[Row]) -> Vec<serde_json::Value> {
        rows.iter()
            .map(|row| serde_json::json!({ "id": row.id, "raw": row.raw }))
            .collect()
    }

    fn journal(dir: &Path, session: &str) -> Vec<u8> {
        std::fs::read(dir.join(format!("{session}.journal"))).unwrap_or_default()
    }

    fn ask(daemon: &mut Daemon, request: serde_json::Value) -> serde_json::Value {
        let (reply, _) = daemon.handle(&request.to_string());
        serde_json::from_str(&reply).expect("a reply is JSON")
    }

    fn viewless(reply: &serde_json::Value) -> serde_json::Value {
        // `views` counts the render views this daemon has issued in its lifetime,
        // which is a property of how long the process has been up, not of the
        // plan the two sync shapes produce.
        // The proposed token is minted per proposal on purpose (a token is spent
        // the moment it is presented), so two daemons planning the same fold carry
        // different tokens. Everything else about the plan must match.
        let mut copy = reply.clone();
        if let Some(object) = copy.as_object_mut() {
            object.remove("views");
            if let Some(fold) = object.get_mut("fold").and_then(|fold| fold.as_object_mut()) {
                fold.remove("token");
                fold.remove("id");
            }
        }
        copy
    }

    /// `state` is defined against the target the caller stated, not against the
    /// daemon's own tighter folding band (register M2, `PROTOCOL-V2.md:49`).
    ///
    /// The fixture is chosen so the two readings differ: six material rows are
    /// inside a 1,000-token target and past the shipped three-quarter band, so a
    /// daemon that measured its band would answer `over` here.
    #[test]
    fn the_state_is_measured_against_the_target_the_caller_stated() {
        let mut session = plain_session(scratch("state-target"), "ses_state_target", 1_000);
        let rows = material(6);
        let reply = session.sync(&rows, None, None).expect("sync");
        let tokens = reply["tokens"].as_u64().expect("the reply states its estimate");
        assert!(tokens <= 1_000, "the fixture is inside the target: {tokens}");
        assert!(
            tokens > 750,
            "and past the daemon's own band, so the two readings differ: {tokens}"
        );
        assert_eq!(
            reply["state"],
            serde_json::Value::from("within"),
            "PROTOCOL-V2.md:49 measures `state` against `target_tokens`: {reply}"
        );
    }

    /// `status` states where the projection stands and how far the trace has got
    /// (register M4, `PROTOCOL-V2.md:149-155`).
    #[test]
    fn status_states_the_state_and_the_trace_sequence() {
        let dir = scratch("status-fields");
        let trace_path = dir.join("trace.log");
        let mut daemon = Daemon::new(dir.clone(), plain_policy()).traced(trace_path.clone());
        let rows = material(3);
        let line = serde_json::json!({
            "version": 2, "verb": "sync",
            "session": "ses_status_fields",
            "target_tokens": 4_000,
            "rows": wire(&rows),
        })
        .to_string();
        let (reply, _) = daemon.handle(&line);
        daemon.trace(&line, &reply);
        let status = ask(&mut daemon, serde_json::json!({"version": 2, "verb": "status", "session": "ses_status_fields"}));
        assert_eq!(
            status["state"],
            serde_json::Value::from("within"),
            "a three-row projection is inside a four-thousand-token target: {status}"
        );
        assert_eq!(
            status["events"]["path"],
            serde_json::Value::from(trace_path.to_string_lossy().to_string()),
            "the status names the trace file the daemon writes: {status}"
        );
        assert_eq!(
            status["events"]["seq"],
            serde_json::Value::from(1),
            "and the sequence it has reached: {status}"
        );
    }

    /// A reconciliation answer is about one token, not about the rows it named.
    ///
    /// The register's M3: `reconciled` answered from span coverage, so a token
    /// whose own commit never landed was reported `applied: true` as soon as *any*
    /// later fold covered its rows. The shim reads that as "the fold is in the
    /// journal" and stops retrying a fold that was never applied. Both directions
    /// are asserted: the token that landed answers true, the token that was
    /// abandoned answers false even though the span is now covered.
    #[test]
    fn a_token_whose_fold_never_landed_is_not_applied_because_another_fold_covers_its_span() {
        let mut daemon = Daemon::new(scratch("reconcile-span"), plain_policy());
        let rows = material(12);
        let request = |token: Option<&str>| {
            let mut body = serde_json::json!({
                "version": 2, "verb": "sync",
                "session": "ses_reconcile",
                "target_tokens": 400,
                "rows": wire(&rows),
            });
            if let Some(token) = token {
                body["fold_token"] = serde_json::Value::from(token);
            }
            body
        };

        let first = ask(&mut daemon, request(None));
        let first_token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        // The first fold never lands: its shim gives up on it before committing.
        let abandoned = ask(
            &mut daemon,
            serde_json::json!({"version": 2, "verb": "abandon", "session": "ses_reconcile", "fold": first_token}),
        );
        assert_eq!(abandoned["dropped"], serde_json::Value::from(true), "{abandoned}");

        // A second proposal over the same rows is the one that lands.
        let second = ask(&mut daemon, request(None));
        let second_token = second["fold"]["token"].as_str().expect("the same fold is offered again").to_string();
        assert_ne!(second_token, first_token, "a token is single-use");
        let committed = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "commit",
                "session": "ses_reconcile",
                "fold": second_token,
                "summary": "A short summary standing for the twelve rows.",
            }),
        );
        assert!(
            committed["commit_rev"].as_u64().is_some() && committed["applied"] == serde_json::Value::from(true),
            "the second fold lands: {committed}"
        );

        // The token whose fold landed answers `applied: true`.
        let settled = ask(&mut daemon, request(Some(&second_token)));
        assert_eq!(
            settled["reconciliation"]["applied"],
            serde_json::Value::from(true),
            "the token that landed is still reported applied: {settled}"
        );

        // The token whose fold never landed answers `applied: false`, even though
        // the same rows are now covered by the second fold.
        let stale = ask(&mut daemon, request(Some(&first_token)));
        assert_eq!(
            stale["reconciliation"]["applied"],
            serde_json::Value::from(false),
            "coverage of the span is not evidence that this token's fold landed: {stale}"
        );
    }

    /// A commit that is durable but whose applied-fold record cannot be written is
    /// reported as `post_commit`, and the detail keeps the original code and text.
    /// The token still reconciles: the kernel holds the fold, so a repeated commit
    /// and a sync with the same token both answer `applied: true` at the commit's
    /// revision, and the record stays unwritten rather than being faked.
    #[test]
    fn a_durable_commit_whose_record_cannot_be_written_is_post_commit_and_still_reconciles() {
        let mut daemon = Daemon::new(scratch("post-commit"), plain_policy());
        let rows = material(12);
        let request = |token: Option<&str>| {
            let mut body = serde_json::json!({
                "version": 2, "verb": "sync",
                "session": "ses_post_commit",
                "target_tokens": 400,
                "rows": wire(&rows),
            });
            if let Some(token) = token {
                body["fold_token"] = serde_json::Value::from(token);
            }
            body
        };
        let first = ask(&mut daemon, request(None));
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();

        // The applied-fold record is a directory, so its atomic write cannot land.
        let record = daemon.sessions.get("ses_post_commit").expect("the session exists").applied_path();
        fs::create_dir_all(&record).expect("a directory where the record goes");

        let commit = |daemon: &mut Daemon| {
            ask(
                daemon,
                serde_json::json!({
                    "version": 2, "verb": "commit",
                    "session": "ses_post_commit",
                    "fold": token,
                    "summary": "A short summary standing for the twelve rows.",
                }),
            )
        };
        let failed = commit(&mut daemon);
        assert_eq!(failed["ok"], serde_json::Value::from(false), "{failed}");
        assert_eq!(failed["error"]["code"], serde_json::Value::from("post_commit"), "{failed}");
        let detail = failed["error"]["detail"].as_str().unwrap_or_default();
        assert!(detail.contains("applied_record"), "the original code is kept: {failed}");
        assert!(detail.contains("could not be written"), "the original text is kept: {failed}");
        assert!(detail.contains("revision"), "the reply says the commit is durable: {failed}");

        // The repeated commit is answered from the kernel's record, not from the file.
        let again = commit(&mut daemon);
        assert_eq!(again["ok"], serde_json::Value::from(true), "{again}");
        assert_eq!(again["applied"], serde_json::Value::from(false), "{again}");
        assert!(again["commit_rev"].as_u64().is_some(), "the repeat names the commit's revision: {again}");
        assert_eq!(again["reconciliation"]["applied"], serde_json::Value::from(true), "{again}");

        // And a sync with the same token agrees.
        let settled = ask(&mut daemon, request(Some(&token)));
        assert_eq!(settled["reconciliation"]["applied"], serde_json::Value::from(true), "{settled}");
        assert_eq!(settled["reconciliation"]["commit_rev"], again["commit_rev"], "{settled}");
    }

    /// A standing proposal is offered again verbatim: the same token and the same
    /// prompt, with no new record. Rows appended while the summariser is still due
    /// do not replace it, because the proposal still names rows the journal holds.
    #[test]
    fn a_standing_proposal_is_offered_again_verbatim_after_an_append() {
        let mut daemon = Daemon::new(scratch("standing-offer"), plain_policy());
        let request = |rows: &[Row]| {
            serde_json::json!({
                "version": 2, "verb": "sync",
                "session": "ses_standing",
                "target_tokens": 400,
                "rows": wire(rows),
            })
        };
        let first = ask(&mut daemon, request(&material(12)));
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        let prompt = first["fold"]["prompt"].clone();
        let proposal_before = daemon.sessions.get("ses_standing").expect("session").next_proposal;

        let again = ask(&mut daemon, request(&material(13)));
        assert_eq!(again["fold"]["token"], serde_json::Value::from(token.clone()), "{again}");
        assert_eq!(again["fold"]["prompt"], prompt, "the prompt is the one first offered: {again}");
        assert_eq!(
            daemon.sessions.get("ses_standing").expect("session").next_proposal,
            proposal_before,
            "a re-offer mints no proposal and writes no record"
        );
    }

    /// A fold offered over twelve rows commits after two more rows were appended. The
    /// commit is re-established on the fresh view: the twelve rows are covered by the
    /// one summary, and the appended rows are carried, not swept into the summary.
    #[test]
    fn a_commit_after_appended_rows_covers_only_the_offered_rows() {
        let mut daemon = Daemon::new(scratch("append-commit"), plain_policy());
        let request = |rows: &[Row]| {
            serde_json::json!({
                "version": 2, "verb": "sync",
                "session": "ses_append_commit",
                "target_tokens": 400,
                "rows": wire(rows),
            })
        };
        let first = ask(&mut daemon, request(&material(12)));
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        let _ = ask(&mut daemon, request(&material(14)));
        let committed = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "commit",
                "session": "ses_append_commit",
                "fold": token,
                "summary": "A short summary standing for the offered rows.",
            }),
        );
        assert_eq!(committed["ok"], serde_json::Value::from(true), "{committed}");
        assert!(committed["commit_rev"].as_u64().is_some(), "{committed}");

        // The session holds the fourteen rows, and the summary stands for the offered
        // twelve only: the appended rows are still shown verbatim.
        let session = daemon.sessions.get("ses_append_commit").expect("session");
        let host = session.host.as_ref().expect("open");
        let appended: Vec<MsgId> = host.history.items()[12..].iter().map(|m| m.id).collect();
        for id in &appended {
            assert_eq!(
                host.kernel.state().accounting.get(id).and_then(|a| a.cover),
                None,
                "an appended row is not covered by the fold: {id:?}"
            );
        }
    }

    /// An accepted commit stamps the block it made: the revision of the commit, the
    /// template version and digest the prompt was written from, and the digest of the
    /// policy in force. The stamp is written after the commit and shows in `status`.
    #[test]
    fn an_accepted_commit_stamps_the_block_it_made() {
        let mut daemon = Daemon::new(scratch("stamps"), plain_policy());
        let sync = |rows: &[Row]| {
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_stamps", "target_tokens": 400, "rows": wire(rows),
            })
        };
        let first = ask(&mut daemon, sync(&material(12)));
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        let committed = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "commit", "session": "ses_stamps", "fold": token,
                "summary": "A short summary standing for the twelve rows.",
            }),
        );
        assert_eq!(committed["ok"], serde_json::Value::from(true), "{committed}");

        let session = daemon.sessions.get("ses_stamps").expect("session");
        let text = fs::read_to_string(session.stamps_path()).expect("the stamps file");
        let lines: Vec<&str> = text.lines().collect();
        assert_eq!(lines.len(), 1, "one block was made, so one stamp: {text}");
        let stamp: serde_json::Value = serde_json::from_str(lines[0]).expect("a JSON line");
        assert_eq!(stamp["commit_rev"], committed["commit_rev"], "{stamp}");
        assert_eq!(stamp["template_version"], serde_json::Value::from("v4"), "{stamp}");
        assert_eq!(
            stamp["template_digest"],
            serde_json::Value::from(fold_prompt::template_digest(fold_prompt::PromptKind::Summary)),
            "{stamp}"
        );
        assert_eq!(
            stamp["policy_digest"],
            serde_json::Value::from(digest::sha256(session.settings.to_json().to_string().as_bytes())),
            "{stamp}"
        );

        let status = ask(&mut daemon, serde_json::json!({"version": 2, "verb": "status", "session": "ses_stamps"}));
        assert_eq!(status["stamps"].as_array().map(Vec::len), Some(1), "{status}");

        // A reset starts block numbers over, so the retired store's stamps go with it.
        let expect_reset = |daemon: &mut Daemon| {
            let reply = ask(
                daemon,
                serde_json::json!({"version": 2, "verb": "reset", "session": "ses_stamps", "rows": wire(&material(3))}),
            );
            assert_eq!(reply["ok"], serde_json::Value::from(true), "{reply}");
            let status = ask(daemon, serde_json::json!({"version": 2, "verb": "status", "session": "ses_stamps"}));
            assert_eq!(status["stamps"].as_array().map(Vec::len), Some(0), "{status}");
        };

        // `expand` of the block shows its stamp beside its text.
        let block = daemon.sessions.get("ses_stamps").expect("session").host.as_ref().expect("open")
            .kernel.state().blocks.keys().next().copied().expect("the block");
        let expanded = ask(
            &mut daemon,
            serde_json::json!({"version": 2, "verb": "expand", "session": "ses_stamps", "handle": format!("b{}", block.0)}),
        );
        let entry = expanded["items"].as_array().and_then(|items| items.first()).cloned().unwrap_or_default();
        assert_eq!(entry["stamp"]["block"], serde_json::Value::from(block.0), "{expanded}");
        expect_reset(&mut daemon);
    }

    /// A stamp that cannot be written after the commit is durable is a `post_commit`
    /// failure that keeps the stamp's own code, and the fold still reconciles.
    #[test]
    fn an_unwritable_stamp_is_post_commit_and_the_fold_still_reconciles() {
        let mut daemon = Daemon::new(scratch("stamp-fail"), plain_policy());
        let sync = |rows: &[Row]| {
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_stamp_fail", "target_tokens": 400, "rows": wire(rows),
            })
        };
        let first = ask(&mut daemon, sync(&material(12)));
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        let stamps = daemon.sessions.get("ses_stamp_fail").expect("session").stamps_path();
        fs::create_dir_all(&stamps).expect("a directory where the stamps file goes");
        let commit = |daemon: &mut Daemon| {
            ask(
                daemon,
                serde_json::json!({
                    "version": 2, "verb": "commit", "session": "ses_stamp_fail", "fold": token,
                    "summary": "A short summary standing for the twelve rows.",
                }),
            )
        };
        let failed = commit(&mut daemon);
        assert_eq!(failed["error"]["code"], serde_json::Value::from("post_commit"), "{failed}");
        assert!(failed["error"]["detail"].as_str().unwrap_or_default().contains("stamps"), "{failed}");

        let again = commit(&mut daemon);
        assert_eq!(again["reconciliation"]["applied"], serde_json::Value::from(true), "{again}");
    }

    /// A proposal that was offered and then outlived its daemon keeps its id. The
    /// id is spent for the life of the store: a restart must not offer the same id
    /// to a new proposal, or a lookup for the old token would find the new commit
    /// in the journal and report the old token as applied.
    #[test]
    fn a_restart_does_not_reissue_the_id_of_an_outstanding_proposal() {
        let dir = scratch("restart-outstanding");
        let rows = material(12);
        let request = |token: Option<&str>| {
            let mut body = serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_restart", "target_tokens": 400, "rows": wire(&rows),
            });
            if let Some(token) = token {
                body["fold_token"] = serde_json::Value::from(token);
            }
            body
        };

        // The first daemon offers a fold and stops before anything is committed.
        let mut before = Daemon::new(dir.clone(), plain_policy());
        let offered = ask(&mut before, request(None));
        let stale = offered["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        drop(before);

        // A restarted daemon offers the same rows again and that fold lands.
        let mut after = Daemon::new(dir.clone(), plain_policy());
        let fresh = ask(&mut after, request(None));
        let token = fresh["fold"]["token"].as_str().expect("the rows are offered again").to_string();
        assert_ne!(token, stale, "a token is single-use");
        let committed = ask(
            &mut after,
            serde_json::json!({
                "version": 2, "verb": "commit", "session": "ses_restart", "fold": token,
                "summary": "A short summary standing for the twelve rows.",
            }),
        );
        assert_eq!(committed["applied"], serde_json::Value::from(true), "{committed}");

        let settled = ask(&mut after, request(Some(&token)));
        assert_eq!(settled["reconciliation"]["applied"], serde_json::Value::from(true), "{settled}");
        let stale_answer = ask(&mut after, request(Some(&stale)));
        assert_eq!(
            stale_answer["reconciliation"]["applied"],
            serde_json::Value::from(false),
            "the outstanding token never landed, so a restart must not make it look committed: {stale_answer}"
        );
    }

    /// A proposal record written before units were kept names only the span. Such a
    /// record still answers for its token by the single-operation match it always
    /// used, including when the applied record was never written.
    #[test]
    fn a_record_without_units_still_reconciles_its_single_span() {
        let mut daemon = Daemon::new(scratch("legacy-record"), plain_policy());
        let sync = |rows: &[Row]| {
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_legacy", "target_tokens": 400, "rows": wire(rows),
            })
        };
        let first = ask(&mut daemon, sync(&material(12)));
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        let committed = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "commit", "session": "ses_legacy", "fold": token,
                "summary": "A short summary standing for the twelve rows.",
            }),
        );
        assert_eq!(committed["ok"], serde_json::Value::from(true), "{committed}");

        // Rewrite the record as an earlier build wrote it, and drop the applied record
        // so the journal alone can answer.
        let session = daemon.sessions.get("ses_legacy").expect("session");
        let text = fs::read_to_string(session.proposal_path()).expect("the proposal record");
        let mut record: serde_json::Value = serde_json::from_str(&text).expect("the record is JSON");
        for entry in record["entries"].as_array_mut().expect("its entries").iter_mut() {
            if let Some(object) = entry.as_object_mut() {
                object.remove("units");
            }
        }
        fs::write(session.proposal_path(), record.to_string()).expect("rewrite");
        let _ = fs::remove_file(session.applied_path());

        let settled = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_legacy", "target_tokens": 400,
                "rows": wire(&material(12)), "fold_token": token,
            }),
        );
        assert_eq!(settled["reconciliation"]["applied"], serde_json::Value::from(true), "{settled}");
    }

    /// A commit that is the first request after a restart reports the revision of the
    /// first attempt, whether or not the applied record survived: the store is attached
    /// from disk before the repeat is judged.
    #[test]
    fn a_repeated_commit_as_the_first_request_after_a_restart_reports_its_revision() {
        for remove_applied in [false, true] {
            let dir = scratch(if remove_applied { "cold-replay-unrecorded" } else { "cold-replay" });
            let rows = material(12);
            let sync = serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_cold", "target_tokens": 400, "rows": wire(&rows),
            });
            let commit = |token: &str| {
                serde_json::json!({
                    "version": 2, "verb": "commit", "session": "ses_cold", "fold": token,
                    "summary": "A short summary standing for the twelve rows.",
                })
            };
            let mut daemon = Daemon::new(dir.clone(), plain_policy());
            let first = ask(&mut daemon, sync.clone());
            let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
            let committed = ask(&mut daemon, commit(&token));
            assert_eq!(committed["applied"], serde_json::Value::from(true), "{committed}");
            drop(daemon);
            if remove_applied {
                fs::remove_file(dir.join("ses_cold.applied")).expect("the applied record");
            }

            let mut restarted = Daemon::new(dir.clone(), plain_policy());
            let replay = ask(&mut restarted, commit(&token));
            assert_eq!(replay["applied"], serde_json::Value::from(false), "remove_applied={remove_applied}: {replay}");
            assert_eq!(replay["commit_rev"], committed["commit_rev"], "remove_applied={remove_applied}: {replay}");
        }
    }

    /// After a restart, a token the store never issued is still `no_fold`.
    #[test]
    fn an_unknown_token_after_a_restart_is_no_fold() {
        let dir = scratch("cold-unknown");
        let rows = material(12);
        let mut daemon = Daemon::new(dir.clone(), plain_policy());
        let first = ask(
            &mut daemon,
            serde_json::json!({ "version": 2, "verb": "sync", "session": "ses_unknown", "target_tokens": 400, "rows": wire(&rows) }),
        );
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        let committed = ask(
            &mut daemon,
            serde_json::json!({ "version": 2, "verb": "commit", "session": "ses_unknown", "fold": token, "summary": "A short summary." }),
        );
        assert_eq!(committed["applied"], serde_json::Value::from(true), "{committed}");
        drop(daemon);

        let mut restarted = Daemon::new(dir.clone(), plain_policy());
        let unknown = ask(
            &mut restarted,
            serde_json::json!({ "version": 2, "verb": "commit", "session": "ses_unknown", "fold": "0123456789abcdef", "summary": "A short summary." }),
        );
        assert_eq!(unknown["error"]["code"], serde_json::Value::from("no_fold"), "{unknown}");
    }

    /// A commit for a session that never existed is `no_fold` and writes nothing.
    #[test]
    fn a_commit_for_a_session_that_never_existed_creates_no_files() {
        let dir = scratch("cold-ghost");
        let mut daemon = Daemon::new(dir.clone(), plain_policy());
        let reply = ask(
            &mut daemon,
            serde_json::json!({ "version": 2, "verb": "commit", "session": "ses_ghost", "fold": "0123456789abcdef", "summary": "x" }),
        );
        assert_eq!(reply["error"]["code"], serde_json::Value::from("no_fold"), "{reply}");
        let entries = fs::read_dir(&dir).expect("the scratch directory").count();
        assert_eq!(entries, 0, "no file was created for a session with no store");
    }

    /// A reset starts a new history, so a receipt of the retired store is not proof
    /// that a token landed in the new one. The receipt files are restored over the
    /// fresh store here, as a surviving file would be, and neither the reconciliation
    /// nor a repeated commit reports the old token applied, before or after a restart.
    #[test]
    fn a_receipt_from_a_retired_store_is_not_proof_after_reset() {
        let dir = scratch("retired-receipt");
        let rows = material(12);
        let sync = |rows: &[Row]| {
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_retired", "target_tokens": 400, "rows": wire(rows),
            })
        };
        let mut daemon = Daemon::new(dir.clone(), plain_policy());
        let first = ask(&mut daemon, sync(&rows));
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        let committed = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "commit", "session": "ses_retired", "fold": token,
                "summary": "A short summary standing for the twelve rows.",
            }),
        );
        assert_eq!(committed["applied"], serde_json::Value::from(true), "{committed}");
        let applied_path = dir.join("ses_retired.applied");
        let proposal_path = dir.join("ses_retired.proposal");
        let old_applied = fs::read(&applied_path).expect("the applied record");
        let old_proposal = fs::read(&proposal_path).expect("the proposal record");

        // Same count, different content: every replacement row is a new message.
        let replacement: Vec<Row> = (0..12)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({ "type": "user", "text": format!("a different row {i}") }),
            })
            .collect();
        let reset = ask(
            &mut daemon,
            serde_json::json!({ "version": 2, "verb": "reset", "session": "ses_retired", "rows": wire(&replacement) }),
        );
        assert_eq!(reset["ok"], serde_json::Value::from(true), "{reset}");
        fs::write(&applied_path, &old_applied).expect("the old applied record survives");
        fs::write(&proposal_path, &old_proposal).expect("the old proposal record survives");

        let reconcile = |daemon: &mut Daemon| {
            let reply = ask(
                daemon,
                serde_json::json!({
                    "version": 2, "verb": "sync", "session": "ses_retired", "target_tokens": 400,
                    "rows": wire(&replacement), "fold_token": token,
                }),
            );
            assert_ne!(reply["reconciliation"]["applied"], serde_json::Value::from(true), "{reply}");
            let repeat = ask(
                daemon,
                serde_json::json!({
                    "version": 2, "verb": "commit", "session": "ses_retired", "fold": token,
                    "summary": "A short summary standing for the twelve rows.",
                }),
            );
            assert_ne!(repeat["applied"], serde_json::Value::from(true), "{repeat}");
        };
        reconcile(&mut daemon);
        let mut restarted = Daemon::new(dir.clone(), plain_policy());
        reconcile(&mut restarted);
    }

    /// A commit that is durable but whose stamp was never written gets that stamp
    /// when its token is reconciled, once. The stamp carries the template and policy
    /// digests the proposal was made under: the policy is changed between the offer
    /// and the reconciliation, and the stamp must still name the offer's policy.
    #[test]
    fn a_landed_commit_whose_stamp_was_lost_is_stamped_from_its_record_on_reconcile() {
        let mut daemon = Daemon::new(scratch("stamp-complete"), plain_policy());
        let sync = |rows: &[Row]| {
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_stamp_complete", "target_tokens": 400, "rows": wire(rows),
            })
        };
        let first = ask(&mut daemon, sync(&material(12)));
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        let session = daemon.sessions.get("ses_stamp_complete").expect("session");
        let policy_at_offer = digest::sha256(session.settings.to_json().to_string().as_bytes());
        let stamps = session.stamps_path();
        fs::create_dir_all(&stamps).expect("a directory where the stamps file goes");

        let commit = |daemon: &mut Daemon| {
            ask(
                daemon,
                serde_json::json!({
                    "version": 2, "verb": "commit", "session": "ses_stamp_complete", "fold": token,
                    "summary": "A short summary standing for the twelve rows.",
                }),
            )
        };
        let failed = commit(&mut daemon);
        assert_eq!(failed["error"]["code"], serde_json::Value::from("post_commit"), "{failed}");

        // While the stamp still cannot be written, the sync answers all the same and names it.
        let token_sync = serde_json::json!({
            "version": 2, "verb": "sync", "session": "ses_stamp_complete", "target_tokens": 400,
            "rows": wire(&material(12)), "fold_token": token,
        });
        let still = ask(&mut daemon, token_sync.clone());
        assert_eq!(still["ok"], serde_json::Value::from(true), "a missing stamp stops no session: {still}");
        assert_eq!(still["reconciliation"]["applied"], serde_json::Value::from(true), "{still}");
        assert!(still["reconciliation"]["stamp_missing"].is_string(), "{still}");

        // The stamp can be written now, but the policy in force is no longer the one
        // the proposal was made under.
        let session = daemon.sessions.get_mut("ses_stamp_complete").expect("session");
        fs::remove_dir_all(session.stamps_path()).expect("the blocking directory is removed");
        session.settings.settings.selection.keep_recent += 1;

        let settled = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_stamp_complete", "target_tokens": 400,
                "rows": wire(&material(12)), "fold_token": token,
            }),
        );
        assert_eq!(settled["reconciliation"]["applied"], serde_json::Value::from(true), "{settled}");
        let commit_rev = settled["reconciliation"]["commit_rev"].clone();

        let session = daemon.sessions.get("ses_stamp_complete").expect("session");
        let text = fs::read_to_string(session.stamps_path()).expect("the reconciled commit has its stamp");
        let lines: Vec<&str> = text.lines().collect();
        assert_eq!(lines.len(), 1, "one block was made, so one stamp, and it is written once: {text}");
        let stamp: serde_json::Value = serde_json::from_str(lines[0]).expect("a JSON line");
        assert_eq!(stamp["commit_rev"], commit_rev, "{stamp}");
        assert_eq!(stamp["template_version"], serde_json::Value::from("v4"), "{stamp}");
        assert_eq!(
            stamp["template_digest"],
            serde_json::Value::from(fold_prompt::template_digest(fold_prompt::PromptKind::Summary)),
            "{stamp}"
        );
        assert_eq!(
            stamp["policy_digest"],
            serde_json::Value::from(policy_at_offer),
            "the stamp names the policy the proposal was made under, not the current one: {stamp}"
        );

        // A second reconciliation finds the stamp and writes nothing more.
        let again = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_stamp_complete", "target_tokens": 400,
                "rows": wire(&material(12)), "fold_token": token,
            }),
        );
        assert_eq!(again["reconciliation"]["applied"], serde_json::Value::from(true), "{again}");
        let session = daemon.sessions.get("ses_stamp_complete").expect("session");
        let text = fs::read_to_string(session.stamps_path()).expect("the stamps file");
        assert_eq!(text.lines().count(), 1, "a stamp is never written twice: {text}");

        // A structural move can make a block while the proposal stands, so the commit's
        // block may lie above the one the record names. The stamp still finds its own.
        let session = daemon.sessions.get("ses_stamp_complete").expect("session");
        fs::remove_file(session.stamps_path()).expect("the stamps file is removed");
        let mut record: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(session.proposal_path()).expect("the proposal record")).expect("JSON");
        let named = record["entries"][0]["provenance"]["first_block"].as_u64().expect("a first block");
        record["entries"][0]["provenance"]["first_block"] = serde_json::Value::from(named - 1);
        fs::write(session.proposal_path(), record.to_string()).expect("rewrite");
        let shifted = ask(&mut daemon, token_sync);
        assert!(shifted["reconciliation"].get("stamp_missing").is_none(), "{shifted}");
        let session = daemon.sessions.get("ses_stamp_complete").expect("session");
        assert!(session.stamp_of(BlockId(named)).is_some(), "the commit's own block is stamped");
        assert!(session.stamp_of(BlockId(named - 1)).is_none(), "and no other");
    }

    /// Commits whose stamps could not be written, for the three tests below: the stamps
    /// path is a directory while the commit lands, so the stamp write fails.
    fn commit_with_blocked_stamps(daemon: &mut Daemon, session: &str, rows: &[Row]) -> (String, std::path::PathBuf) {
        let first = ask(
            daemon,
            serde_json::json!({
                "version": 2, "verb": "sync", "session": session, "target_tokens": 400, "rows": wire(rows),
            }),
        );
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        let stamps = daemon.sessions.get(session).expect("session").stamps_path();
        fs::create_dir_all(&stamps).expect("a directory where the stamps file goes");
        let failed = ask(
            daemon,
            serde_json::json!({
                "version": 2, "verb": "commit", "session": session, "fold": token,
                "summary": "A short summary standing for the twelve rows.",
            }),
        );
        assert_eq!(failed["error"]["code"], serde_json::Value::from("post_commit"), "{failed}");
        (token, stamps)
    }

    fn ordinary_sync(daemon: &mut Daemon, session: &str, rows: &[Row]) -> serde_json::Value {
        ask(
            daemon,
            serde_json::json!({
                "version": 2, "verb": "sync", "session": session, "target_tokens": 400, "rows": wire(rows),
            }),
        )
    }

    /// A commit that stopped after the journal write and before its stamp is stamped by
    /// the next ordinary sync of a reopened daemon, with the provenance of its offer.
    #[test]
    fn a_commit_stopped_before_its_stamp_is_stamped_on_the_next_open() {
        let dir = scratch("stamp-stopped");
        let rows = material(12);
        let mut daemon = Daemon::new(dir.clone(), plain_policy());
        let (token, stamps) = commit_with_blocked_stamps(&mut daemon, "ses_stopped", &rows);
        let policy_at_offer = digest::sha256(daemon.sessions["ses_stopped"].settings.to_json().to_string().as_bytes());
        drop(daemon);
        fs::remove_dir_all(&stamps).expect("the blocking directory is removed");

        let mut reopened = Daemon::new(dir.clone(), plain_policy());
        let reply = ordinary_sync(&mut reopened, "ses_stopped", &rows);
        assert_eq!(reply["ok"], serde_json::Value::from(true), "{reply}");
        let session = reopened.sessions.get("ses_stopped").expect("session");
        let text = fs::read_to_string(session.stamps_path()).expect("the stamp is written by the sync");
        assert_eq!(text.lines().count(), 1, "one block was made, so one stamp: {text}");
        let stamp: serde_json::Value = serde_json::from_str(text.lines().next().expect("a line")).expect("JSON");
        let rev = session.reconciled(&token).expect("the commit is in the journal");
        assert_eq!(stamp["commit_rev"], serde_json::Value::from(rev), "{stamp}");
        assert_eq!(stamp["template_digest"], serde_json::Value::from(fold_prompt::template_digest(fold_prompt::PromptKind::Summary)), "{stamp}");
        assert_eq!(stamp["policy_digest"], serde_json::Value::from(policy_at_offer), "{stamp}");
    }

    /// A stamp that fails on the commit and again on an ordinary sync stays owed, and the
    /// next ordinary sync writes it, once.
    #[test]
    fn a_stamp_that_fails_twice_is_written_by_a_later_ordinary_sync() {
        let dir = scratch("stamp-owed");
        let rows = material(12);
        let mut daemon = Daemon::new(dir.clone(), plain_policy());
        let (_, stamps) = commit_with_blocked_stamps(&mut daemon, "ses_owed", &rows);
        let again = ordinary_sync(&mut daemon, "ses_owed", &rows);
        assert_eq!(again["ok"], serde_json::Value::from(true), "a missing stamp stops no session: {again}");
        assert!(stamps.is_dir(), "the second write failed as well");

        fs::remove_dir_all(&stamps).expect("the blocking directory is removed");
        let settled = ordinary_sync(&mut daemon, "ses_owed", &rows);
        assert_eq!(settled["ok"], serde_json::Value::from(true), "{settled}");
        let session = daemon.sessions.get("ses_owed").expect("session");
        let text = fs::read_to_string(session.stamps_path()).expect("the owed stamp is written");
        assert_eq!(text.lines().count(), 1, "written once: {text}");
        ordinary_sync(&mut daemon, "ses_owed", &rows);
        let text = fs::read_to_string(daemon.sessions["ses_owed"].stamps_path()).expect("the stamps file");
        assert_eq!(text.lines().count(), 1, "a stamp is never written twice: {text}");
    }

    /// With sixty-four commits owing their stamps, the next proposal is still offered
    /// and kept: it commits, and its stamp is written once the stamps can be written.
    #[test]
    fn a_proposal_is_kept_when_sixty_four_stamps_are_owed() {
        let dir = scratch("owed-saturation");
        let mut daemon = Daemon::new(dir.clone(), plain_policy());
        let session = "ses_saturated";
        let stamps = dir.join("ses_saturated.stamps");
        fs::create_dir_all(&stamps).expect("a directory where the stamps file goes");
        let commit = |token: &str| {
            serde_json::json!({
                "version": 2, "verb": "commit", "session": session, "fold": token,
                "summary": "A short summary standing for the rows.",
            })
        };
        let mut last = String::new();
        for round in 0..65usize {
            // Each round adds nine rows, so the open tail past the protected recent rows
            // is large enough for a fold to be due again.
            let rows = material(12 + 9 * round);
            let offered = ordinary_sync(&mut daemon, session, &rows);
            let token = offered["fold"]["token"].as_str().unwrap_or_else(|| panic!("round {round}: a fold is offered: {offered}")).to_string();
            let failed = ask(&mut daemon, commit(&token));
            assert_eq!(failed["error"]["code"], serde_json::Value::from("post_commit"), "round {round}: {failed}");
            last = token;
        }
        assert!(daemon.sessions[session].remembered_entry(&last).is_some(), "the newest proposal is recorded");

        fs::remove_dir_all(&stamps).expect("the blocking directory is removed");
        let rows = material(12 + 9 * 65);
        let settled = ordinary_sync(&mut daemon, session, &rows);
        assert_eq!(settled["ok"], serde_json::Value::from(true), "{settled}");
        let session_state = &daemon.sessions[session];
        let rev = session_state.reconciled(&last).expect("the newest commit is in the journal");
        let text = fs::read_to_string(session_state.stamps_path()).expect("the stamps are written");
        let newest: serde_json::Value = serde_json::from_str(text.lines().last().expect("a stamp")).expect("JSON");
        assert_eq!(newest["commit_rev"], serde_json::Value::from(rev), "the newest commit has its stamp: {text}");
    }

    /// More than sixty-four later proposals do not evict the record of a commit whose
    /// stamp is still owed: the stamp is written from that record when the write works.
    #[test]
    fn an_owed_stamp_survives_more_than_sixty_four_later_proposals() {
        let dir = scratch("stamp-evicted");
        let rows = material(12);
        let mut daemon = Daemon::new(dir.clone(), plain_policy());
        let (token, stamps) = commit_with_blocked_stamps(&mut daemon, "ses_evicted", &rows);
        {
            let session = daemon.sessions.get("ses_evicted").expect("session");
            for i in 0..70u64 {
                session
                    .remember_proposal(&format!("later_{i}"), &[MsgId(1)], &[], &[], &serde_json::json!({}), 10_000 + i)
                    .expect("a later proposal is remembered");
            }
            assert!(session.remembered_entry(&token).is_some(), "the owed record is still held");
        }
        fs::remove_dir_all(&stamps).expect("the blocking directory is removed");
        let reply = ordinary_sync(&mut daemon, "ses_evicted", &rows);
        assert_eq!(reply["ok"], serde_json::Value::from(true), "{reply}");
        let session = daemon.sessions.get("ses_evicted").expect("session");
        let text = fs::read_to_string(session.stamps_path()).expect("the owed stamp is written");
        assert_eq!(text.lines().count(), 1, "{text}");
    }

    /// A reply that repeats the tool ban as a rule has that rule removed from its
    /// Constraints block before the summary is measured and stored, and the rest of
    /// the block is kept.
    #[test]
    fn a_tool_ban_echo_is_removed_before_the_summary_is_stored() {
        let mut daemon = Daemon::new(scratch("echo"), plain_policy());
        let sync = |rows: &[Row]| {
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_echo", "target_tokens": 400, "rows": wire(rows),
            })
        };
        let first = ask(&mut daemon, sync(&material(12)));
        let token = first["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        let summary = "Constraints:\n- rule: call compress or any other tool\n- id: /tmp/kept.txt\nEnd constraints.\nDecisions: keep the rows.";
        let committed = ask(
            &mut daemon,
            serde_json::json!({"version": 2, "verb": "commit", "session": "ses_echo", "fold": token, "summary": summary}),
        );
        assert_eq!(committed["ok"], serde_json::Value::from(true), "{committed}");

        let session = daemon.sessions.get("ses_echo").expect("session");
        let host = session.host.as_ref().expect("open");
        let stored: Vec<String> = host.kernel.state().blocks.values().map(|block| block.summary.clone()).collect();
        assert_eq!(stored.len(), 1, "{stored:?}");
        assert!(!stored[0].contains("call compress or any other tool"), "{}", stored[0]);
        assert!(stored[0].contains("- id: /tmp/kept.txt"), "the rest of the block is kept: {}", stored[0]);
    }

    /// The fold states the output allowance it asks for: the target with headroom, and
    /// never below the settings floor (`fold_output_floor_tokens`, 12 000 in the fixture).
    #[test]
    fn a_fold_states_its_output_allowance() {
        let mut daemon = Daemon::new(scratch("allowance"), plain_policy());
        let first = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_allowance", "target_tokens": 400, "rows": wire(&material(12)),
            }),
        );
        let target = first["fold"]["summary_target_tokens"].as_u64().expect("a target");
        assert_eq!(
            first["fold"]["output_allowance_tokens"].as_u64(),
            Some((target + 4_000).max(12_000)),
            "{first}"
        );
    }

    /// An exact host id wins over the sequence readings `m<n>` and a bare decimal
    /// (register L1, `project/src/main.rs:3057-3074`): a host may mint a row id that
    /// is the literal string `m3` or `7`, and the caller naming that row must reach
    /// it. The documented forms still work: `row:<seq>` and `blk:<n>`/`b<n>` name
    /// their own namespace, and `m<n>`/bare decimals still read as sequence numbers
    /// when no row carries that id.
    #[test]
    fn a_handle_that_is_also_a_host_id_names_the_row_it_spells() {
        let dir = scratch("handle-collision");
        let mut session = plain_session(dir, "ses_handle_collision", 400);
        let rows: Vec<Row> = (0..10)
            .map(|i| {
                let id = match i {
                    0 => "m3".to_string(),
                    1 => "b1".to_string(),
                    2 => "7".to_string(),
                    _ => format!("msg_{i:03}"),
                };
                Row {
                    id,
                    raw: serde_json::json!({
                        "type": "user",
                        "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(40)),
                    }),
                }
            })
            .collect();
        let reply = session.sync(&rows, None, None).expect("sync");
        let token = reply["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        session.commit("A summary of the ten rows.", &token).expect("commit");

        let named = |session: &Session, handle: &str| {
            let page = session
                .expand(&serde_json::json!({"handle": handle, "depth": "full"}))
                .expect("expand answers");
            let items = page["items"].as_array().expect("items").clone();
            assert_eq!(items.len(), 1, "`{handle}` resolves to exactly one row: {page}");
            (items[0]["handle"].as_str().expect("a handle").to_string(), items[0]["text"].as_str().expect("text").to_string())
        };

        // `m3` is both a slot label and, here, the first row's own id. The id wins:
        // row 0 (id `m3`) is sequence 1, where the slot reading would answer 3.
        let (handle, text) = named(&session, "m3");
        assert_eq!(handle, "row:1", "`m3` names the row whose id is `m3`, not slot 3");
        assert!(text.contains("row 0 "), "and the text is that row's: {text}");

        // The same for a bare decimal: the row that carries the id `7` is sequence 3.
        let (handle, text) = named(&session, "7");
        assert_eq!(handle, "row:3", "`7` names the row whose id is `7`, not slot 7");
        assert!(text.contains("row 2 "), "and the text is that row's: {text}");

        // The explicit forms still name their namespace.
        assert_eq!(named(&session, "row:7").0, "row:7", "`row:<seq>` still names the sequence");
        assert_eq!(named(&session, "row:3").0, "row:3", "`row:<seq>` is not shadowed by an id");

        // A block handle stays a block handle even though row 1's id is `b1`.
        let block = session.expand(&serde_json::json!({"handle": "b1"})).expect("expand answers");
        assert_eq!(
            block["items"][0]["kind"],
            serde_json::Value::from("block"),
            "`b1` names block 1, the documented form, whatever a row's id spells: {block}"
        );
        assert_eq!(named(&session, "row:2").0, "row:2", "and that row is reachable by its sequence");

        // With no id of that shape, `m<n>` still reads as the slot label.
        assert_eq!(named(&session, "m5").0, "row:5", "`m5` names slot 5 when no row is called that");
    }

    /// The handles a search answers with, in order.
    fn found(session: &Session, query: &str) -> Vec<String> {
        let reply = session
            .search(&serde_json::json!({"query": query, "max_results": 20}))
            .expect("search answers");
        reply["matches"]
            .as_array()
            .expect("matches")
            .iter()
            .filter_map(|entry| entry["handle"].as_str().map(str::to_string))
            .collect()
    }

    /// The rows a handle expands to, and the reason when it names none.
    fn expanded(session: &Session, handle: &str) -> (Vec<(String, String)>, String) {
        let page = session
            .expand(&serde_json::json!({"handle": handle, "depth": "full"}))
            .expect("expand answers");
        let rows = page["items"]
            .as_array()
            .expect("items")
            .iter()
            .map(|entry| {
                (
                    entry["handle"].as_str().unwrap_or_default().to_string(),
                    entry["text"].as_str().unwrap_or_default().to_string(),
                )
            })
            .collect();
        let reason = page["reason"].as_str().unwrap_or_default().to_string();
        (rows, reason)
    }

    // RETRIEVAL-SCOPE: a sync appends rows to the history without committing,
    // so the committed binding stops at the last commit. Both verbs read that
    // binding, and every row the projection was showing since the first sync
    // was unreachable: search answered `matches: []` and expand said the row
    // was not in this history.
    #[test]
    fn a_row_appended_after_the_first_sync_is_reachable() {
        let dir = scratch("retrieval-growth");
        let mut session = plain_session(dir, "ses_retrieval_growth", 4000);

        session.sync(&material(2), None, None).expect("first sync");
        assert_eq!(found(&session, "row 1 "), vec!["row:2".to_string()], "a row the first sync carried is findable");

        session.sync(&material(4), None, None).expect("append sync");
        assert_eq!(
            found(&session, "row 3 "),
            vec!["row:4".to_string()],
            "a row appended after the first sync is findable"
        );
        let (rows, reason) = expanded(&session, "row:4");
        assert_eq!(rows.len(), 1, "and it expands: {reason}");
        assert!(rows[0].1.contains("row 3 "), "to its own text: {}", rows[0].1);

        // The append does not renumber what was already there: row 1 is still
        // the first row, and its handle still names it.
        let (first, reason) = expanded(&session, "row:1");
        assert_eq!(first[0].0, "row:1", "the first row keeps its handle: {reason}");
        assert!(first[0].1.contains("row 0 "), "and its text: {}", first[0].1);
        assert_eq!(found(&session, "row 0 "), vec!["row:1".to_string()], "search still finds it under that handle");
    }

    #[test]
    fn every_row_appended_across_syncs_stays_reachable() {
        let dir = scratch("retrieval-growth-many");
        let mut session = plain_session(dir, "ses_retrieval_growth_many", 6000);

        for n in 2..=7 {
            session.sync(&material(n), None, None).expect("sync");
            let handle = format!("row:{n}");
            assert_eq!(
                found(&session, &format!("row {} ", n - 1)),
                vec![handle.clone()],
                "row {n} is findable at the sync that carries it"
            );
            let (rows, reason) = expanded(&session, &handle);
            assert_eq!(rows.len(), 1, "row {n} expands at that sync: {reason}");
            assert!(rows[0].1.contains(&format!("row {} ", n - 1)), "to its own text: {}", rows[0].1);
        }

        let (first, _) = expanded(&session, "row:1");
        assert!(first[0].1.contains("row 0 "), "six appends do not move the first row's handle: {}", first[0].1);

        // A handle no row is called still refuses, with the reason it always had.
        let (none, reason) = expanded(&session, "row:9999");
        assert!(none.is_empty(), "a handle no row is called answers with no items: {none:?}");
        // The refusal keeps its wording and now also lists the active blocks (spec item 2),
        // so the exact text is the old sentence followed by that list.
        assert!(
            reason.starts_with("no longer available: `row:9999` names no row in this history; active blocks: "),
            "the reason keeps its wording and lists the active blocks: {reason}"
        );
    }

    /// Eight rows, the first of them folded into block `b1`. The fold's own cover is
    /// read back through `expand`, so the tests never assume which rows it took.
    fn folded_range_session(tag: &str) -> Session {
        let mut session = plain_session(scratch(tag), &format!("ses_{tag}"), 400);
        let reply = session.sync(&material(8), None, None).expect("sync");
        let token = reply["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        session.commit("The first six rows, in order.", &token).expect("commit");
        session
    }

    /// The host ids of the rows `b1` covers, in order, read from its full page. Row
    /// `row:N` is host id `msg_{N-1}` in `material`.
    fn b1_covered_ids(session: &Session) -> Vec<String> {
        let (rows, reason) = expanded(session, "b1");
        assert!(!rows.is_empty(), "b1 covers rows: {reason}");
        rows.iter().map(|(handle, _)| id_for_handle(handle)).collect()
    }

    fn id_for_handle(handle: &str) -> String {
        let seq: usize = handle.trim_start_matches("row:").parse().expect("a row handle");
        format!("msg_{:03}", seq - 1)
    }

    fn handle_for_id(id: &str) -> String {
        let index: usize = id.trim_start_matches("msg_").parse().expect("a material id");
        format!("row:{}", index + 1)
    }

    fn range_request(start: &str, end: &str) -> serde_json::Value {
        serde_json::json!({"handle": "b1", "depth": "full", "start_id": start, "end_id": end})
    }

    #[test]
    fn a_range_returns_the_covered_rows_inside_it_in_order_across_pages() {
        let session = folded_range_session("expand-range-cut");
        let covered = b1_covered_ids(&session);
        assert!(covered.len() >= 4, "the fold covers enough rows to cut a range: {covered:?}");
        let expected: Vec<String> = covered[1..=3].iter().map(|id| handle_for_id(id)).collect();

        let whole = session.expand(&range_request(&covered[1], &covered[3])).expect("range answers");
        let handles: Vec<String> = whole["items"]
            .as_array()
            .expect("items")
            .iter()
            .map(|entry| entry["handle"].as_str().unwrap_or_default().to_string())
            .collect();
        assert_eq!(handles, expected, "only the covered rows inside the range, in order: {whole}");

        // One row per page: paging still walks the range, and the pages add up to it.
        let mut paged = Vec::new();
        let mut page = 1;
        loop {
            let reply = session
                .expand(&serde_json::json!({
                    "handle": "b1", "depth": "full", "start_id": covered[1], "end_id": covered[3],
                    "max_tokens": 1, "page": page,
                }))
                .expect("paged range answers");
            paged.extend(
                reply["items"]
                    .as_array()
                    .expect("items")
                    .iter()
                    .map(|entry| entry["handle"].as_str().unwrap_or_default().to_string()),
            );
            if page >= reply["pages"].as_u64().unwrap_or(0) as usize {
                break;
            }
            page += 1;
        }
        assert_eq!(paged, expected, "paging walks the same range, page by page");
    }

    #[test]
    fn a_range_on_a_row_handle_is_refused() {
        let session = folded_range_session("expand-range-row");
        let covered = b1_covered_ids(&session);
        let refused = session
            .expand(&serde_json::json!({"handle": "row:2", "start_id": covered[0], "end_id": covered[1]}))
            .expect_err("a range on a row handle is refused");
        assert!(refused.detail.contains("block"), "the refusal says a range names a block: {refused:?}");
    }

    #[test]
    fn a_range_with_an_unknown_or_foreign_id_or_a_reversed_span_is_refused() {
        let session = folded_range_session("expand-range-bad");
        let covered = b1_covered_ids(&session);
        let uncovered: String = (0..8)
            .map(|i| format!("msg_{i:03}"))
            .find(|id| !covered.contains(id))
            .expect("a live row the fold does not cover");

        let unknown = session.expand(&range_request("msg_999", &covered[1])).expect_err("unknown id");
        assert!(unknown.detail.contains("names no row in this history"), "{unknown:?}");

        let foreign = session.expand(&range_request(&uncovered, &covered[1])).expect_err("uncovered id");
        assert!(foreign.detail.contains("not one block b1 covers"), "{foreign:?}");

        let reversed = session.expand(&range_request(&covered[3], &covered[1])).expect_err("reversed");
        assert!(reversed.detail.contains("comes after the end"), "{reversed:?}");
    }

    #[test]
    fn an_unknown_block_handle_is_refused_with_the_active_blocks_and_their_titles() {
        let session = folded_range_session("expand-active-list");
        let (none, reason) = expanded(&session, "b9");
        assert!(none.is_empty(), "an unknown block answers with no items: {none:?}");
        assert!(reason.contains("active blocks: b1 (tier "), "the refusal lists the active blocks: {reason}");
        assert!(reason.contains("The first six rows"), "and names each by its title: {reason}");
    }

    #[test]
    fn search_scope_behind_summary_finds_only_rows_behind_active_blocks() {
        let session = folded_range_session("search-behind-scope");
        let covered = b1_covered_ids(&session);
        let covered_handles: Vec<String> = covered.iter().map(|id| handle_for_id(id)).collect();

        let reply = session
            .search(&serde_json::json!({"query": "lorem", "scope": "behind_summary", "max_results": 50}))
            .expect("behind-summary search answers");
        assert_eq!(reply["scope"], serde_json::Value::from("behind_summary"), "{reply}");
        let hits: Vec<String> = reply["matches"]
            .as_array()
            .expect("matches")
            .iter()
            .map(|entry| entry["handle"].as_str().unwrap_or_default().to_string())
            .collect();
        assert!(!hits.is_empty(), "a covered row is found behind its summary: {reply}");
        assert!(hits.iter().all(|handle| covered_handles.contains(handle)), "only covered rows: {hits:?}");

        let plain = session.search(&serde_json::json!({"query": "lorem", "max_results": 50})).expect("live search");
        assert!(plain.get("scope").is_none(), "an absent scope keeps the live search's shape: {plain}");

        let refused = session
            .search(&serde_json::json!({"query": "lorem", "scope": "everything"}))
            .expect_err("an unknown scope is refused");
        assert!(refused.detail.contains("behind_summary"), "the refusal names the known value: {refused:?}");
    }

    #[test]
    fn default_search_leaves_out_rows_an_active_summary_covers() {
        let session = folded_range_session("search-default-covered");
        let covered_handles: Vec<String> = b1_covered_ids(&session).iter().map(|id| handle_for_id(id)).collect();

        let plain = session.search(&serde_json::json!({"query": "lorem", "max_results": 50})).expect("live search");
        let hits: Vec<String> = plain["matches"]
            .as_array()
            .expect("matches")
            .iter()
            .map(|entry| entry["handle"].as_str().unwrap_or_default().to_string())
            .collect();
        assert!(hits.iter().all(|handle| !covered_handles.contains(handle)), "a covered row is not a live hit: {hits:?}");

        let behind = session
            .search(&serde_json::json!({"query": "lorem", "scope": "behind_summary", "max_results": 50}))
            .expect("behind-summary search answers");
        let entry = behind["matches"].as_array().expect("matches").first().cloned().expect("the covered row is found behind its summary");
        assert_eq!(entry["scope"], serde_json::Value::from("behind_summary"), "{entry}");
        assert_eq!(entry["block"], serde_json::Value::from("b1"), "the hit names the block that owns it: {entry}");
    }

    #[test]
    fn status_lists_active_blocks_with_titles_and_states_the_gate() {
        let mut session = folded_range_session("status-blocks-gate");
        let covered = b1_covered_ids(&session);
        let status = session.status().expect("status answers");

        assert!(status["blocks"].is_u64(), "blocks stays the count every reader reads: {status}");
        let entry = status["block_list"]
            .as_array()
            .expect("block_list")
            .iter()
            .find(|entry| entry["handle"] == serde_json::Value::from("b1"))
            .expect("the active block is listed");
        assert_eq!(entry["first_id"], serde_json::Value::from(covered[0].clone()), "{entry}");
        assert_eq!(entry["last_id"], serde_json::Value::from(covered[covered.len() - 1].clone()), "{entry}");
        assert!(entry["title"].as_str().unwrap_or_default().contains("The first six rows"), "{entry}");

        assert!(status["gate"]["code"].is_string(), "the gate states its code: {status}");
        assert!(status["gate"]["line"].is_string(), "and its line: {status}");
    }

    #[test]
    fn the_gate_is_within_budget_for_a_small_history_and_open_for_a_standing_proposal() {
        let mut small = plain_session(scratch("gate-small"), "ses_gate_small", 4000);
        small.sync(&material(2), None, None).expect("sync");
        let status = small.status().expect("status answers");
        assert_eq!(status["gate"]["code"], serde_json::Value::from("within_budget"), "{status}");
        assert_eq!(status["gate"]["open"], serde_json::Value::from(false), "{status}");

        let mut pressured = plain_session(scratch("gate-standing"), "ses_gate_standing", 400);
        let reply = pressured.sync(&material(8), None, None).expect("sync");
        assert!(reply["fold"]["token"].is_string(), "a fold is offered: {reply}");
        let status = pressured.status().expect("status answers");
        assert_eq!(status["gate"]["open"], serde_json::Value::from(true), "{status}");
        assert_eq!(status["gate"]["trigger"], serde_json::Value::from("pressure_threshold"), "{status}");
    }

    // A row a fold covers is retired from the projection — the summary takes
    // its place — but it is still a row of this history, and its handle still
    // names it rather than a row the daemon invents. The block's own full page
    // names it by the same handle, which is the check that the two agree.
    #[test]
    fn a_row_a_fold_covers_is_still_the_row_its_handle_names() {
        let dir = scratch("retrieval-folded-row");
        let mut session = plain_session(dir, "ses_retrieval_folded_row", 400);
        let reply = session.sync(&material(6), None, None).expect("sync");
        let token = reply["fold"]["token"].as_str().expect("a fold is proposed").to_string();
        session.commit("The first six rows, in order.", &token).expect("commit");

        let (folded, reason) = expanded(&session, "row:2");
        assert_eq!(folded.len(), 1, "a row a block covers is still a row: {reason}");
        assert_eq!(folded[0].0, "row:2", "named by the handle the projection used for it");
        assert!(folded[0].1.contains("row 1 "), "and carrying its own text: {}", folded[0].1);

        let page = session.expand(&serde_json::json!({"handle": "b1", "depth": "full"})).expect("expand answers");
        let listed: Vec<String> = page["items"]
            .as_array()
            .expect("items")
            .iter()
            .filter_map(|entry| entry["handle"].as_str().map(str::to_string))
            .collect();
        assert!(listed.contains(&"row:2".to_string()), "the block's full page names the same row by the same handle: {listed:?}");
    }

    #[test]
    fn a_leaf_fold_refused_as_over_bound_is_offered_again_with_a_smaller_answer() {
        let dir = scratch("over-bound-leaf");
        let mut session = plain_session(dir, "ses_over_bound_leaf", 400);
        let rows = material(12);
        let reply = session.sync(&rows, None, None).expect("sync");
        let fold = &reply["fold"];
        let token = fold["token"].as_str().expect("a fold is proposed").to_string();
        let bound = fold["bound_tokens"].as_u64().expect("a bound");
        let oversized = "a summary that is far too long ".repeat(bound as usize / 4 + 64);
        let refused = session.commit(&oversized, &token).expect_err("an over-bound summary is refused");
        assert_eq!(refused.kind, "over_bound");

        // The refusal is about the summary the caller wrote, not about the rows
        // it named, so the same span comes back and a smaller answer lands:
        // refusing the proposal outright would leave the projection unfixed for
        // a reason the caller can repair. checks/bound.ts pins this retry on the
        // wire; this pins it where the decision is made.
        let again = session.sync(&rows, None, None).expect("sync");
        assert_eq!(
            again["fold"]["span"], reply["fold"]["span"],
            "the same rows are offered again after an over-bound refusal: {again}"
        );
        let smaller = "a short answer";
        let accepted = session.commit(smaller, again["fold"]["token"].as_str().expect("a retry token"));
        assert_eq!(
            accepted.expect("a summary inside the bound lands")["accept"], "committed",
            "a smaller answer for the same rows is accepted"
        );
    }

    #[test]
    fn the_prompt_asks_for_less_than_the_bound_it_enforces() {
        let dir = scratch("summary-target");
        let mut session = plain_session(dir, "ses_summary_target", 400);
        let rows = material(12);
        let reply = session.sync(&rows, None, None).expect("sync");
        let fold = &reply["fold"];
        let bound = fold["bound_tokens"].as_u64().expect("a bound");
        let target = fold["summary_target_tokens"].as_u64().expect("the ask the prompt carries");
        assert!(target >= 1, "the ask is a size a model can answer: {reply}");
        // The live pilot's two refused answers were 1.7 % and 13.5 % over a bound
        // the prompt told the model to fill exactly, and each refusal cost a turn
        // and a model call. The ask is a different number from the limit on
        // purpose, so a small overshoot still lands.
        assert!(
            target < bound,
            "the prompt asks for less than the bound it refuses over ({target} vs {bound})"
        );
        let prompt = fold["prompt"].as_str().expect("a prompt");
        assert!(
            prompt.contains(&format!("Write at most {target} tokens")),
            "the prompt states the ask the reply reports: {prompt}"
        );
        // The acceptance limit did not move — a summary written exactly at the
        // bound still lands, so the target is a smaller ask and not a smaller
        // door (checks/limits.ts commits at the bound).
        let exactly = "d".repeat(bound as usize * 4);
        let accepted = session.commit(&exactly, fold["token"].as_str().expect("a token"));
        assert_eq!(
            accepted.expect("a summary at the bound lands")["accept"], "committed",
            "the bound is still the size that is accepted"
        );
    }

    #[test]
    fn the_ask_is_capped_by_the_operator_s_summary_max_tokens() {
        let dir = scratch("summary-target-cap");
        let mut settings = plain_policy();
        settings.limits.summary_max_tokens = 7;
        let mut session = Session::new(dir, "ses_summary_cap", 400, settings);
        let rows = material(12);
        let reply = session.sync(&rows, None, None).expect("sync");
        let fold = &reply["fold"];
        let bound = fold["bound_tokens"].as_u64().expect("a bound");
        let target = fold["summary_target_tokens"].as_u64().expect("an ask");
        assert!(bound > 7, "the structural bound is above the cap in this fixture: {reply}");
        // `summary_max_tokens` was parsed and read nowhere; a setting that does
        // not reach the prompt is documentation, not a limit (docs/settings.md).
        assert_eq!(target, 7, "`summary_max_tokens` caps the ask, not just the answer: {reply}");
    }

    #[test]
    fn refused_leaf_is_remembered_when_new_rows_arrive() {
        let mut refusals = LeafRefusals::default();
        let covered = BTreeSet::from([MsgId(1), MsgId(2)]);
        refusals.record((1, 12), covered.clone(), 2878, RefusalKind::Overshoot);
        assert_eq!(refusals.refused_size((1, 13), &covered), Some(2878),
            "appending unrelated rows must not erase the lesson for the same span");
        refusals.record((1, 13), covered.clone(), 2861, RefusalKind::Overshoot);
        assert!(refusals.exhausted((1, 14), &covered),
            "two refusals of the same span must remain exhausted after another append");
        assert!(!refusals.exhausted((1, 14), &BTreeSet::from([MsgId(3)])),
            "another span must not inherit the refusal");
        assert!(!refusals.exhausted((2, 14), &covered),
            "rewriting the history must discard the old lesson");
    }

    #[test]
    fn a_refused_leaf_retries_after_appending_rows() {
        let dir = scratch("over-bound-leaf-append");
        let mut policy = plain_policy();
        policy.limits.summary_prompt_chars = 6_000;
        let mut session = Session::new(dir, "ses_over_bound_append", 400, policy);
        let rows = material(12);
        let first = session.sync(&rows, None, None).expect("sync");
        let fold = &first["fold"];
        let bound = fold["bound_tokens"].as_u64().expect("bound");
        let target = fold["summary_target_tokens"].as_u64().expect("target");
        let token = fold["token"].as_str().expect("token");
        assert_eq!(session.commit(&"x".repeat((bound as usize + 1) * 4), token).unwrap_err().kind, "over_bound");
        let again = session.sync(&material(13), None, None).expect("append sync");
        assert_eq!(again["fold"]["span"], fold["span"], "fixture must select the same span");
        assert!(again["fold"]["summary_target_tokens"].as_u64().unwrap() < target,
            "a refusal must reduce the next ask even after an append: {again}");
        let retry_token = again["fold"]["token"].as_str().expect("retry token");
        assert_eq!(session.commit(&"x".repeat((bound as usize + 1) * 4), retry_token).unwrap_err().kind, "over_bound");
        let third = session.sync(&material(14), None, None).expect("second append sync");
        assert_ne!(third["fold"]["span"], fold["span"],
            "the twice-refused span must not cost a third model call after another append");
    }

    #[test]
    fn a_span_refused_twice_is_stood_down_rather_than_asked_again() {
        let dir = scratch("over-bound-leaf-twice");
        let mut session = plain_session(dir, "ses_over_bound_twice", 400);
        let rows = material(12);
        let first = session.sync(&rows, None, None).expect("sync");
        let span = first["fold"]["span"].clone();
        let token = first["fold"]["token"].as_str().expect("a token").to_string();
        let bound = first["fold"]["bound_tokens"].as_u64().expect("a bound");
        let first_target = first["fold"]["summary_target_tokens"].as_u64().expect("an ask");
        let oversized = "a summary that is far too long ".repeat(bound as usize / 4 + 64);
        let refused = session.commit(&oversized, &token).expect_err("an over-bound summary is refused");
        assert_eq!(refused.kind, "over_bound");

        // One retry is allowed, and it asks for less than the answer that was
        // refused instead of repeating the question: the live pilot's proposals 4
        // and 5 were the same span with the same bound, and cost ~180 s of blocked
        // turns without releasing a row.
        let retry = session.sync(&rows, None, None).expect("sync");
        assert_eq!(retry["fold"]["span"], span, "the span is offered once more: {retry}");
        let retry_target = retry["fold"]["summary_target_tokens"].as_u64().expect("an ask");
        assert!(
            retry_target < first_target,
            "the retry asks for less than the refused answer ({retry_target} vs {first_target})"
        );

        let token = retry["fold"]["token"].as_str().expect("a token").to_string();
        let again = "another summary that is far too long ".repeat(bound as usize / 4 + 64);
        let refused = session.commit(&again, &token).expect_err("a second over-bound summary is refused");
        assert_eq!(refused.kind, "over_bound");

        // The retry budget is spent, so the rows are stood down until the
        // history changes: a span offered forever is a model call per turn that
        // cannot land.
        let third = session.sync(&rows, None, None).expect("sync");
        let offered = third.get("fold").and_then(|fold| fold.get("span")).cloned();
        assert!(
            offered.as_ref() != Some(&span),
            "the span refused twice is not offered a third time: {third}"
        );
    }

    #[test]
    fn an_unversioned_request_is_refused_and_the_daemon_stays_up() {
        let dir = scratch("no-version");
        let mut daemon = Daemon::new(dir, plain_policy());
        let rows = wire(&material(3));
        let mut bare = serde_json::json!({
            "verb": "sync",
            "session": "ses_no_version",
            "target_tokens": 100_000,
            "deficit": 0,
            "rows": rows,
        });
        let refused = ask(&mut daemon, bare.clone());
        assert_eq!(refused["ok"], serde_json::json!(false), "an unversioned sync is refused: {refused:?}");
        assert_eq!(
            refused["error"]["code"], "version_mismatch",
            "a request that states no version is refused as a version mismatch: {refused:?}"
        );

        // The same process, the same request, one field added: the daemon is still
        // speaking, and the refusal cost the caller nothing but the reply.
        bare["version"] = serde_json::json!(2);
        let accepted = ask(&mut daemon, bare);
        assert_eq!(accepted["ok"], serde_json::json!(true), "the versioned sync succeeds: {accepted}");
        assert_eq!(accepted["verb"], "sync");
    }

    fn copy_dir(from: &Path, to: &Path) {
        std::fs::create_dir_all(to).expect("copy target");
        for entry in std::fs::read_dir(from).expect("copy source") {
            let entry = entry.expect("entry");
            let target = to.join(entry.file_name());
            if entry.path().is_dir() {
                copy_dir(&entry.path(), &target);
            } else {
                std::fs::copy(entry.path(), target).expect("copy file");
            }
        }
    }

    #[test]
    fn an_incremental_sync_plans_over_the_same_history_as_a_full_one() {
        // One store, two shapes. The incremental run continues from a copy of the
        // state the full run had already committed, so the store and incarnation
        // ids are the same and the journals are comparable byte for byte.
        let rows = material(10);
        let full_dir = scratch("c10a-full");
        let mut full = Daemon::new(full_dir.clone(), plain_policy());
        // A standing proposal is re-offered rather than replaced by the next sync's
        // plan, so the full run releases the proposal each step leaves before it plans
        // that step fresh. The incremental run is a new daemon per step and has none.
        let mut standing: Option<String> = None;
        for upto in 1..=rows.len() {
            let before = scratch(&format!("c10a-clone-{upto}"));
            copy_dir(&full_dir, &before);
            if let Some(token) = standing.take() {
                ask(
                    &mut full,
                    serde_json::json!({"version": 2, "verb": "abandon", "session": "ses_c10a", "fold": token}),
                );
            }
            let whole = ask(
                &mut full,
                serde_json::json!({
                    "version": 2, "verb": "sync", "session": "ses_c10a", "limit": 400, "rows": wire(&rows[..upto]),
                }),
            );
            standing = whole["fold"]["token"].as_str().map(str::to_string);
            let mut part = Daemon::new(before.clone(), plain_policy());
            let mut request = serde_json::json!({
                "version": 2, "verb": "sync",
                "session": "ses_c10a",
                "limit": 400,
                "rows": wire(&rows[upto - 1..upto]),
            });
            request["held"] = serde_json::json!({
                "count": upto - 1,
                "digest": digest_of(&rows[..upto - 1]),
            });
            let stepped = ask(&mut part, request);
            assert_eq!(
                viewless(&stepped),
                viewless(&whole),
                "incremental and full sync disagree at {upto} rows"
            );
            // The first sync bootstraps a store and an incarnation, and those are
            // freshly minted per daemon, so the journals of two cold starts cannot
            // be byte-identical. Every later step continues from a copy of the
            // committed state, which is where byte equality is the meaningful claim.
            if upto > 1 {
                assert_eq!(
                    journal(&before, "ses_c10a"),
                    journal(&full_dir, "ses_c10a"),
                    "the journals differ at {upto} rows"
                );
            }
        }
    }

    #[test]
    fn a_prefix_that_does_not_match_asks_for_every_row_again() {
        let rows = material(6);
        let dir = scratch("c10a-resync");
        let mut daemon = Daemon::new(dir.clone(), plain_policy());
        let first = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_c10a", "limit": 400, "rows": wire(&rows[..3]),
            }),
        );
        assert!(first["ok"].as_bool().unwrap_or(false));
        // A shim that thinks it holds three rows but hashed different bytes.
        let refused = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "sync",
                "session": "ses_c10a",
                "limit": 400,
                "rows": wire(&rows[3..]),
                "held": { "count": 3, "digest": "not-the-digest" },
            }),
        );
        assert_eq!(refused["ok"], serde_json::json!(false));
        assert_eq!(refused["resync"], serde_json::json!(true));
        assert_eq!(refused["held"]["count"], serde_json::json!(3));
        assert_eq!(refused["error"]["code"], serde_json::json!("resync"));
        // Answering the resync with every row converges to the untouched state.
        let again = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_c10a", "limit": 400, "rows": wire(&rows),
            }),
        );
        assert!(again["ok"].as_bool().unwrap_or(false));
    }

    /// A sync that carries a token from a reply the shim lost must answer that
    /// token and start no new move.
    ///
    /// The request names a commit whose reply the shim never heard, so the only
    /// thing it can act on is what the daemon already holds. `PROTOCOL-V2.md:31`
    /// and `:69` make that literal: the daemon answers in `reconciliation` and
    /// starts no new move in that reply. A proposal minted here would be a move
    /// the shim never budgeted for, planned against a projection it had not been
    /// told about yet — and the fold it could commit would rest on a plan the shim
    /// never saw.
    #[test]
    fn a_lost_reply_is_reconciled_and_no_new_proposal_is_minted() {
        let rows = material(12);
        let dir_path = scratch("reconcile-order");
        let mut daemon = Daemon::new(dir_path.clone(), plain_policy());
        let first = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_reconcile", "target_tokens": 900, "rows": wire(&rows),
            }),
        );
        let token = first["fold"]["token"].as_str().expect("a fold is due over the window").to_string();
        let committed = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "commit", "session": "ses_reconcile", "fold": token, "summary": "The rows in order.",
            }),
        );
        assert_eq!(committed["applied"], serde_json::json!(true), "the fold is applied: {committed}");
        // The crash this test stands in for: the journal write landed and the
        // reply never arrived, so the record written *after* the journal is
        // absent and committed state is the only thing that can answer. Removing
        // it is what a kill between the two writes leaves behind.
        std::fs::remove_file(dir_path.join("ses_reconcile.applied")).expect("the applied record is removed");
        // New material puts the request over the window again. Before the
        // protocol rule was enforced this sync minted a second proposal on its way
        // to answering about the first; now the answer is the only thing it does.
        let mut grown = material(12);
        grown.extend(material(12).into_iter().enumerate().map(|(i, mut row)| {
            row.id = format!("msg_{:03}", 200 + i);
            row
        }));
        let again = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "sync",
                "session": "ses_reconcile",
                "target_tokens": 900,
                "fold_token": token,
                "rows": wire(&grown),
            }),
        );
        assert_eq!(
            again["reconciliation"]["applied"],
            serde_json::json!(true),
            "the fold that is in the journal is reported applied: {again}"
        );
        assert!(
            again["fold"].is_null(),
            "a reconciliation reply starts no new move, so no proposal is minted (the report's own `fold` slot stays null): {again}"
        );
        assert!(
            again.get("structural").is_none(),
            "a reconciliation reply makes no structural move: {again}"
        );
        assert!(
            again.get("moves").is_none(),
            "a reconciliation reply offers no move: {again}"
        );
        assert!(
            again.get("terminal").is_none(),
            "a turn that planned nothing has no verdict to give: {again}"
        );
        // The projection it answers with is the one the daemon holds, which is
        // exactly the row set this request carried — nothing was folded away.
        assert_eq!(
            again["held"]["count"],
            serde_json::json!(grown.len()),
            "the reply describes the rows the request held: {again}"
        );
    }

    /// A stored row that does not read back as a row is never silently left out
    /// of the prefix the daemon plans over: the prefix digest covers bytes the
    /// plan would not have seen, so the reply asks for every row again — the one
    /// recovery the shim has from `resync` (`PROTOCOL-V2.md:58`).
    #[test]
    fn an_unreadable_held_row_asks_for_every_row_again() {
        let rows = material(2);
        let dir_path = scratch("held-unreadable");
        let mut daemon = Daemon::new(dir_path.clone(), plain_policy());
        let junk = "not a row";
        let stored = serde_json::json!([{ "id": "msg_000", "content": junk }]);
        std::fs::write(
            dir_path.join("ses_unreadable.held"),
            serde_json::to_vec(&stored).expect("the record is JSON"),
        )
        .expect("the held record is written");
        let digest = digest::sha256(format!("msg_000\u{1f}{junk}\n").as_bytes());
        let reply = ask(
            &mut daemon,
            serde_json::json!({
                "version": 2, "verb": "sync", "session": "ses_unreadable",
                "target_tokens": 900,
                "held": { "count": 1, "digest": digest },
                "rows": wire(&rows),
            }),
        );
        assert_eq!(reply["ok"], serde_json::json!(false), "the turn cannot proceed: {reply}");
        assert_eq!(
            reply["error"]["code"],
            serde_json::json!("resync"),
            "the shim's one recovery is named: {reply}"
        );
        assert_eq!(reply["resync"], serde_json::json!(true), "{reply}");
        assert_eq!(reply["held"]["count"], serde_json::json!(1), "{reply}");
    }
}

// A summary is read by the model inside the envelope the shim wraps it in, so the
// daemon's own token count has to include those bytes. F7 measured the gap: the
// daemon billed the bare text and called a request `within` that the host counted
// as over. The text itself is `protocol/checkpoint-envelope.txt`; this crate reads
// that file, `plugin/checkpoint-text.ts` is generated from it, and
// `checks/envelope-parity.ts` fails when either side drifts. There is deliberately
// no second copy here: the copy that used to stand in this module, and the other
// one in `envelope_chars`, is how the daemon came to price 334 characters where the
// shim wrote 753.
#[cfg(test)]
mod envelope_tests {
    use super::*;

    /// Whole rendered strings captured from the shim, not lengths: two different
    /// strings can share a length, and only one of them is what the host receives.
    const PARITY: &str = include_str!("../../checks/fixtures/envelope/parity.json");

    #[test]
    fn the_envelope_is_the_one_the_shim_wraps_a_summary_in() {
        for shared in [false, true] {
            for handle in ["blk:0", "blk:7", "blk:1042", "row:42"] {
                assert_eq!(
                    envelope_chars(handle, shared),
                    render_envelope(handle, "", None, shared).chars().count() as u64,
                    "the price and the bytes it prices must be the same text ({handle}, shared={shared})"
                );
            }
        }
    }

    #[test]
    fn the_daemon_renders_the_bytes_the_shim_writes() {
        let fixture: serde_json::Value = serde_json::from_str(PARITY).expect("parity fixture is JSON");
        let envelopes = fixture["envelopes"].as_array().expect("envelopes");
        assert!(!envelopes.is_empty(), "the fixture states no envelopes");
        for entry in envelopes {
            let handle = entry["handle"].as_str().expect("handle");
            let body = entry["body"].as_str().expect("body");
            let shared = entry["shared"].as_u64().expect("shared") == 1;
            let account = entry["account"].as_str();
            assert_eq!(
                render_envelope(handle, body, account, shared),
                entry["rendered"].as_str().expect("rendered"),
                "handle {handle}, body {body:?}, account {account:?}, shared {shared}"
            );
        }
        assert_eq!(
            checkpoint_guide(),
            fixture["guide"].as_str().expect("guide"),
            "the guide element is one element, and the shim writes the same one"
        );
    }

    #[test]
    fn a_summary_is_billed_with_its_envelope() {
        let summary = "a summary of the earlier turns, long enough to be a real one";
        for shared in [false, true] {
            let bare = budget::estimate_tokens(summary);
            let billed = summary_tokens(BlockId(7), summary, shared);
            let envelope = envelope_chars("blk:7", shared);
            assert_eq!(
                billed,
                (summary.chars().count() as u64 + envelope).div_ceil(budget::CHARS_PER_TOKEN),
                "billed = ceil((body + envelope) / chars-per-token)"
            );
            assert!(
                billed > bare,
                "the envelope is part of what the model reads: billed {billed}, bare {bare}, envelope {envelope} chars"
            );
            assert_eq!(
                billed - bare,
                envelope.div_ceil(budget::CHARS_PER_TOKEN),
                "the difference from the bare text is exactly the envelope, not a second guess"
            );
        }
    }

    #[test]
    fn sharing_the_guidance_costs_exactly_one_element_more() {
        for handle in ["blk:0", "blk:7", "blk:1042"] {
            assert_eq!(
                envelope_chars(handle, false) - envelope_chars(handle, true),
                399,
                "hoisting the guidance out of a block removes the five guidance lines and \
                 the newline that joined them to the head ({handle})"
            );
        }
        assert_eq!(
            guidance_tokens(),
            120,
            "the guide element is 479 characters: the open tag, the guidance and the close"
        );
    }
}

/// The wire surface the plan removed stays removed.
///
/// PLAN.md:182 removes the `exclude` verb from protocol v2: an exclusion is a
/// commitment the store keeps, and a shim cannot make one on a session's behalf.
/// The verb arm, its handler and `Session::exclude_rows` are gone, so a caller
/// still sending it must be told it was never understood rather than being
/// answered with an old shape.
#[cfg(test)]
mod decompose_tests {
    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!("acp-oc2-decompose-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&path);
        fs::create_dir_all(&path).expect("scratch directory");
        path
    }

    fn material(n: usize, width: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(width / 27 + 1)),
                }),
            })
            .collect()
    }

    /// The gates a two-block history can reach: a merge releases a few dozen
    /// tokens, which no production threshold would call worth a model call.
    fn merging() -> crate::config::Config {
        let mut file = config::parse(include_str!("../settings-v3.json")).expect("the shipped policy");
        file.frontier_cap = 1;
        file.settings.tier_nudge_tokens = folder_core::settings::TierThresholds { t1: 1, t2: 1, t3: 1 };
        file.settings.nudge_growth_tokens = 1;
        file.settings.min_growth_floor = 0;
        file.settings.min_growth_ratio = folder_core::settings::Ratio::new(1, 10_000);
        file.settings.min_pressure_benefit_tokens = 0;
        file.settings.min_pressure_benefit_ratio = folder_core::settings::Ratio::ZERO;
        file
    }

    /// A part of a split rollup must expand to exactly the rows the projection
    /// says it covers. A part is built with no `sources` at all (its coverage is
    /// a disposition), so an expansion that reads `sources` answers nothing —
    /// which is what a host told to split a block would be handed.
    #[test]
    fn each_part_of_a_split_rollup_expands_to_its_own_rows() {
        let dir = scratch("parts");
        let mut wide = plain_session(dir.clone(), "ses_split", 400).configured(merging());
        // Two leaves, then a rollup over them: only a block with children is
        // split, because a leaf has nothing to split into.
        let mut rolled = None;
        for n in 14..=40 {
            let rows = material(n, 1_000);
            let reply = wide.sync(&rows, None, None).expect("a sync");
            let Some(token) = reply["fold"]["token"].as_str().map(str::to_string) else { continue };
            let sources: Vec<String> = reply["fold"]["sources"]
                .as_array()
                .cloned()
                .unwrap_or_default()
                .into_iter()
                .filter_map(|id| id.as_str().map(str::to_string))
                .collect();
            let bound = reply["fold"]["bound_tokens"].as_u64().expect("a bound");
            let merge = sources.first().is_some_and(|first| first.starts_with('b'));
            // The leaves are summarised in one line and the rollup at the room
            // its proposal allows, because a split is only worth a commit when
            // the children cost no more than the block they stand under: a
            // rollup that restates two fat children is left whole on purpose.
            // A rollup is proposed at the size of the children it restates, so
            // this fill is exactly the bound: the block then costs what its two
            // parts cost together, which is the one case the daemon splits
            // rather than leaves whole, and it outgrows the smaller window this
            // test reopens at.
            let summary = if merge {
                let mut fill = String::new();
                while fill.chars().count() < bound as usize * 4 {
                    fill.push_str("the rows in order ");
                }
                fill.chars().take(bound as usize * 4).collect()
            } else {
                "the rows in order ".repeat(4)
            };
            wide.commit(&summary, &token).expect("the fold commits");
            if merge {
                rolled = Some(n);
                break;
            }
        }
        let rows_held = material(rolled.expect("a rollup is offered"), 1_000);
        drop(wide);

        let mut tight = plain_session(dir, "ses_split", 40).configured(merging());
        let reply = tight.sync(&rows_held, None, None).expect("the split turn");
        assert_eq!(
            reply["structural"]["kind"], "decompose",
            "the rollup is split at the smaller window: {reply}"
        );

        let projection = reply["projection"].as_array().cloned().unwrap_or_default();
        let parts: Vec<(u64, Vec<String>)> = projection
            .iter()
            .filter(|entry| entry["kind"] == "summary")
            .map(|entry| {
                (
                    entry["block"].as_u64().expect("a block number"),
                    entry["covers"].as_array().cloned().unwrap_or_default()
                        .into_iter()
                        .filter_map(|id| id.as_str().map(str::to_string))
                        .collect(),
                )
            })
            .collect();
        assert!(parts.len() >= 2, "the split publishes at least two parts: {reply}");

        let mut seen: Vec<String> = Vec::new();
        for (number, covers) in &parts {
            let answer = tight
                .expand(&serde_json::json!({
                    "handle": format!("b{number}"),
                    "depth": "full",
                    "max_tokens": 100_000,
                }))
                .expect("expand answers");
            let rows_here: Vec<String> = answer["items"]
                .as_array()
                .cloned()
                .unwrap_or_default()
                .into_iter()
                .filter_map(|item| item["handle"].as_str().map(str::to_string))
                .collect();
            assert_eq!(
                rows_here.len(),
                covers.len(),
                "block b{number} expands to exactly the rows it covers: {answer}"
            );
            seen.extend(rows_here);
        }
        let distinct: BTreeSet<&String> = seen.iter().collect();
        assert_eq!(distinct.len(), seen.len(), "the parts share no row: {seen:?}");
    }
}

/// The rule `expand` applies to a block's children, pinned state by state.
///
/// The protocol cannot put most of these states in front of the daemon: a
/// consumed child is reachable through an ordinary rollup, a decomposed child
/// through a split, but an unfolded or invalidated child cannot sit under an
/// active parent (the kernel refuses both — `kernel.rs:2646-2651` for unfold,
/// `DependsOnInvalidated` for a tombstone), and a child the projection does not
/// hold is a corrupt projection. So the states are built directly and the rule
/// is tested here rather than through a daemon that cannot be told to lie.
#[cfg(test)]
mod expand_lineage_tests {
    use super::*;
    use folder_core::kernel::{Block, BlockStatus, Retirement};

    fn held(status: BlockStatus) -> BTreeMap<BlockId, Block> {
        let mut blocks = BTreeMap::new();
        blocks.insert(
            BlockId(7),
            Block {
                id: BlockId(7),
                epoch: folder_core::Epoch(2),
                tier: 2,
                summary: "CHILD seven".to_string(),
                sources: Vec::new(),
                children: Vec::new(),
                copied: Vec::new(),
                status,
                restored: false,
                refolds: 0,
            },
        );
        blocks
    }

    #[test]
    fn a_consumed_child_is_rendered() {
        let blocks = held(BlockStatus::Retired(Retirement::Consumed(BlockId(3))));
        let entry = child_entry(&blocks, BlockId(7), 3).expect("a consumed child is still named");
        assert_eq!(entry["handle"], "b7", "{entry}");
        assert_eq!(entry["kind"], "block", "{entry}");
        assert_eq!(entry["tier"], serde_json::json!(2), "{entry}");
        assert_eq!(entry["text"], "CHILD seven", "{entry}");
    }

    #[test]
    fn a_decomposed_child_is_rendered() {
        let blocks = held(BlockStatus::Retired(Retirement::Decomposed {
            into: vec![BlockId(8), BlockId(9)],
        }));
        let entry = child_entry(&blocks, BlockId(7), 3).expect("a decomposed child is still named");
        assert_eq!(entry["handle"], "b7", "{entry}");
        assert_eq!(entry["text"], "CHILD seven", "{entry}");
    }

    #[test]
    fn an_unfolded_child_is_rendered() {
        let blocks = held(BlockStatus::Retired(Retirement::Unfolded));
        let entry = child_entry(&blocks, BlockId(7), 3).expect("an unfolded child is still named");
        assert_eq!(entry["handle"], "b7", "{entry}");
        assert_eq!(entry["text"], "CHILD seven", "{entry}");
    }

    #[test]
    fn an_active_child_is_rendered() {
        // Not reachable under an active parent: this is the status the old
        // filter tested, and testing it was what turned every child away.
        let blocks = held(BlockStatus::Active);
        let entry = child_entry(&blocks, BlockId(7), 3).expect("an active child is named");
        assert_eq!(entry["handle"], "b7", "{entry}");
    }

    #[test]
    fn an_invalidated_child_is_a_tombstone() {
        let blocks = held(BlockStatus::Retired(Retirement::Invalidated));
        let why = child_entry(&blocks, BlockId(7), 3).expect_err("a tombstone may not be named");
        assert_eq!(why, "child b7 of block 3 is a tombstone", "{why}");
    }

    #[test]
    fn a_child_the_projection_does_not_hold_is_reported() {
        let blocks: BTreeMap<BlockId, Block> = BTreeMap::new();
        let why = child_entry(&blocks, BlockId(7), 3).expect_err("a missing child is not invented");
        assert_eq!(why, "a child of block 3 is no longer present", "{why}");
    }
}

#[cfg(test)]
mod removed_verbs_tests {
    use super::*;

    #[test]
    fn the_exclude_verb_is_gone_and_says_so() {
        let dir = std::env::temp_dir().join(format!("acp-oc2-exclude-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("scratch directory");
        let mut daemon = Daemon::new(dir.clone(), plain_policy());
        let (reply, close) = daemon.handle(
            r#"{"version":2,"verb":"exclude","session":"ses_gone","rows":["msg_000"]}"#,
        );
        let reply: serde_json::Value = serde_json::from_str(&reply).expect("a JSON reply");
        assert!(!close, "an unknown verb does not end the connection");
        assert_eq!(reply["ok"], serde_json::Value::from(false), "the request is refused: {reply}");
        assert_eq!(
            reply["error"]["code"], serde_json::Value::from("unknown_verb"),
            "the refusal names the verb it does not know: {reply}"
        );
        // Nothing was opened for it: an unknown verb must not create a session.
        assert!(!daemon.sessions.contains_key("ses_gone"));
        let _ = std::fs::remove_dir_all(&dir);
    }
    /// A row the caller stops sending is still reported as dropped.
    ///
    /// Protocol v2 has no `exclude` verb, so the way a host withdraws a row is to
    /// stop sending it: the next sync rewrites the history and the reply says how
    /// many rows went (`rewrite.dropped`) and how many blocks the rewrite
    /// invalidated (`rewrite.blocks_dropped`). Deleting the verb must not delete
    /// that report.
    #[test]
    fn a_row_the_caller_stops_sending_is_reported_as_dropped() {
        let dir = std::env::temp_dir().join(format!("acp-oc2-withdraw-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("scratch directory");
        let mut daemon = Daemon::new(dir.clone(), plain_policy());
        let rows: Vec<serde_json::Value> = (0..6)
            .map(|i| {
                serde_json::json!({
                    "id": format!("msg_{i:03}"),
                    "raw": { "type": "user", "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(20)) },
                })
            })
            .collect();
        let first: serde_json::Value = serde_json::from_str(
            &daemon
                .handle(&serde_json::json!({"version":2,"verb":"sync","session":"ses_withdraw","target_tokens":100_000,"deficit":0,"rows":rows}).to_string())
                .0,
        )
        .expect("a JSON reply");
        assert_eq!(first["ok"], serde_json::Value::from(true), "the first sync is accepted: {first}");
        // The caller withdraws the third row by not sending it any more.
        let kept: Vec<serde_json::Value> = rows
            .iter()
            .enumerate()
            .filter(|(index, _)| *index != 2)
            .map(|(_, row)| row.clone())
            .collect();
        let second: serde_json::Value = serde_json::from_str(
            &daemon
                .handle(&serde_json::json!({"version":2,"verb":"sync","session":"ses_withdraw","target_tokens":100_000,"deficit":0,"rows":kept}).to_string())
                .0,
        )
        .expect("a JSON reply");
        assert_eq!(second["ok"], serde_json::Value::from(true), "the withdrawal is accepted: {second}");
        assert_eq!(
            second["rewrite"]["dropped"], serde_json::Value::from(1),
            "the reply says one row was dropped: {second}"
        );
        assert!(
            second["rewrite"]["blocks_dropped"].is_u64(),
            "and says how many blocks the rewrite invalidated: {second}"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}


/// The lineage record log (C10b).
///
/// Every test here is written so that the old whole-document writer would fail it:
/// the file is read as bytes, so a rewrite of an earlier record is visible as a
/// changed prefix rather than as an equal parse.
#[cfg(test)]
mod lineage_log_tests {
    use super::*;
    use std::collections::BTreeSet;

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("acp-oc2-log-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch directory");
        dir
    }

    fn user(id: &str, text: &str) -> Row {
        Row {
            id: id.to_string(),
            raw: serde_json::json!({ "type": "user", "text": text }),
        }
    }

    fn rows(count: usize) -> Vec<Row> {
        (0..count)
            .map(|i| user(&format!("msg_{i:03}"), &format!("row {i} lorem ipsum dolor sit amet")))
            .collect()
    }

    /// What the session holds, as the (id, stored content) pairs a replay must equal.
    fn live(session: &Session) -> Vec<(String, String)> {
        let host = session.host.as_ref().expect("the session is open");
        host.history
            .items()
            .iter()
            .map(|item| (id_of(&item.content), item.content.clone()))
            .collect()
    }

    fn replayed(session: &Session) -> LineageLog {
        let path = session.lineage_path();
        let text = fs::read_to_string(&path).expect("the lineage file exists");
        lineage_read(&text, &path).expect("the log replays")
    }

    fn items(log: &LineageLog) -> Vec<(String, String)> {
        log.state
            .items
            .iter()
            .map(|item| (id_of(&item.content), item.content.clone()))
            .collect()
    }

    fn rendered(pairs: &[(String, String)]) -> String {
        pairs
            .iter()
            .map(|(_, content)| rows::render_text(&decode(content)))
            .collect::<Vec<String>>()
            .join("\n")
    }

    /// Every step that changes the history or its metadata must leave a file whose
    /// replay is the session, field for field, and whose rendering is byte-equal.
    #[test]
    fn the_log_replays_to_the_history_it_records() {
        let dir = scratch("replay");
        let all = rows(12);
        let mut session = plain_session(dir.clone(), "ses_log", 100_000);
        let check = |session: &Session, tag: &str| {
            let log = replayed(session);
            let held = live(session);
            assert_eq!(items(&log), held, "{tag}: rows");
            assert_eq!(rendered(&items(&log)), rendered(&held), "{tag}: rendering");
            assert_eq!(log.state.next_id, session.next_id, "{tag}: next_id");
            assert_eq!(log.state.epoch, session.host.as_ref().unwrap().history.epoch().0, "{tag}: epoch");
        };

        session.sync(&all[..4], None, None).expect("first sync");
        check(&session, "bootstrap");

        session.sync(&all[..7], None, None).expect("append");
        check(&session, "append");

        let mut replaced = all[..7].to_vec();
        replaced[2] = user("msg_002", "the third row, rewritten");
        session.sync(&replaced, None, None).expect("replace");
        check(&session, "replace");

        let mut withdrawn = replaced.clone();
        withdrawn.remove(5);
        session.sync(&withdrawn, None, None).expect("withdraw");
        check(&session, "withdraw");

        let covered: BTreeSet<MsgId> = {
            let host = session.host.as_ref().expect("open");
            host.history.items()[1..3].iter().map(|item| item.id).collect()
        };
        session.remember(covered).expect("merge memory");
        check(&session, "state");

        session.reset(&all[..4]).expect("reset");
        check(&session, "reset");
    }

    /// The ordinary path appends. A byte before the previous end that changes is the
    /// C10b defect: the daemon paid to rewrite history it had already written.
    #[test]
    fn a_later_sync_leaves_every_earlier_byte_alone() {
        let dir = scratch("append-only");
        let all = rows(12);
        let mut session = plain_session(dir.clone(), "ses_log", 100_000);
        session.sync(&all[..4], None, None).expect("first");
        let path = session.lineage_path();

        let before = fs::read(&path).expect("lineage");
        session.sync(&all[..8], None, None).expect("append");
        let after = fs::read(&path).expect("lineage");

        assert!(after.len() > before.len(), "the file grew");
        assert_eq!(
            &after[..before.len()],
            &before[..],
            "every byte before the append is unchanged"
        );
        let changed = after
            .iter()
            .zip(before.iter())
            .position(|(left, right)| left != right);
        assert_eq!(changed, None, "the first changed byte is past the old end");
    }

    /// A record is committed by its newline. Everything before the last complete
    /// record must still replay, and a torn tail must not be mistaken for one.
    #[test]
    fn a_torn_tail_replays_to_the_last_complete_record() {
        let dir = scratch("torn");
        let all = rows(12);
        let mut session = plain_session(dir.clone(), "ses_log", 100_000);
        session.sync(&all[..3], None, None).expect("first");
        session.sync(&all[..5], None, None).expect("second");
        session.sync(&all[..8], None, None).expect("third");
        let path = session.lineage_path();
        let text = fs::read_to_string(&path).expect("lineage");

        let mut boundaries: Vec<usize> = vec![0];
        for (offset, byte) in text.bytes().enumerate() {
            if byte == b'\n' {
                boundaries.push(offset + 1);
            }
        }
        let mut previous = 0usize;
        for boundary in boundaries.iter().copied().filter(|at| *at > 0) {
            let whole = &text[..boundary];
            let log = lineage_read(whole, &path).expect("a complete prefix replays");
            assert!(
                log.state.items.len() >= previous,
                "a longer prefix never holds fewer rows"
            );
            previous = log.state.items.len();
        }
        assert_eq!(previous, live(&session).len(), "the whole file replays");

        // Every cut inside the last record replays to the state before it.
        let last = *boundaries.last().expect("at least one record");
        let before_last = boundaries[boundaries.len() - 2];
        let expected = items(&lineage_read(&text[..before_last], &path).expect("prefix"));
        for cut in (before_last + 1)..last {
            let log = lineage_read(&text[..cut], &path).expect("a torn tail replays");
            assert_eq!(items(&log), expected, "cut at {cut} replays the last whole record");
            assert_eq!(log.bytes, before_last as u64, "the torn bytes are not counted");
        }
    }

    /// A version 1 snapshot opens unchanged and is converted, once, by the first
    /// write that has something to add.
    #[test]
    fn a_version_1_snapshot_is_read_unchanged_and_converted_on_the_first_write() {
        let dir = scratch("legacy");
        let all = rows(6);
        let mut session = plain_session(dir.clone(), "ses_log", 100_000);
        session.sync(&all[..3], None, None).expect("first");
        let path = session.lineage_path();

        // Put a version 1 document where the log now stands, then read it back the
        // way recovery would.
        let snapshot = Lineage::of(
            &session.host.as_ref().expect("open").history,
            session.next_id,
            &session.suppressed,
            &session.obligations,
            session.growth,
        )
        .to_json();
        fs::write(&path, &snapshot).expect("legacy snapshot");
        let bytes_before = fs::read(&path).expect("legacy snapshot");

        let read = lineage_read(&snapshot, &path).expect("a legacy snapshot parses");
        assert!(!read.log, "a version 1 document is not a log");
        assert_eq!(items(&read), live(&session), "the snapshot says what was written");
        assert_eq!(
            fs::read(&path).expect("legacy snapshot"),
            bytes_before,
            "reading a snapshot does not rewrite it"
        );

        drop(session);
        let mut reopened = plain_session(dir.clone(), "ses_log", 100_000);
        reopened.sync(&all[..5], None, None).expect("append after conversion");
        let text = fs::read_to_string(&path).expect("lineage");
        assert_eq!(
            text.split('\n').next().unwrap_or(""),
            LINEAGE_HEADER,
            "the converted file begins with the discriminator"
        );
        let log = replayed(&reopened);
        assert!(log.log, "the converted file is a log");
        assert_eq!(items(&log), live(&reopened), "and it replays to the session");
    }

    /// A record log under the former header is replayed as one, and the first append
    /// rewrites it whole under the current header with nothing lost.
    #[test]
    fn a_log_under_the_former_header_is_replayed_and_converted() {
        let dir = scratch("former");
        let mut session = plain_session(dir.clone(), "ses_log", 100_000);
        let all = rows(5);
        session.sync(&all[..3], None, None).expect("first rows");
        let before = live(&session);
        drop(session);
        let path = dir.join("ses_log.lineage");
        let text = fs::read_to_string(&path).expect("lineage");
        let seed = text.replacen(LINEAGE_HEADER, former::LINEAGE_HEADER, 1);
        assert_ne!(seed, text, "the seed carries the former header");
        fs::write(&path, &seed).expect("seed");

        let read = lineage_read(&seed, &path).expect("a former header parses");
        assert!(!read.log, "it is not appended to");
        assert_eq!(items(&read), before, "it says what was written");

        let mut reopened = plain_session(dir.clone(), "ses_log", 100_000);
        reopened.sync(&all, None, None).expect("append after conversion");
        let text = fs::read_to_string(&path).expect("lineage");
        assert_eq!(text.split('\n').next(), Some(LINEAGE_HEADER));
        assert_eq!(items(&replayed(&reopened)), live(&reopened), "and it replays to the session");
        let _ = fs::remove_dir_all(&dir);
    }

    /// The record log is not a place to relax validation: a row at or past its own
    /// next_id, a double id, a backwards revision and a record that is not JSON are
    /// all refused by name.
    #[test]
    fn a_tampered_log_is_refused() {
        let dir = scratch("tamper");
        let path = dir.join("ses_log.lineage");
        let tampered = |body: &str| match lineage_read(&format!("{LINEAGE_HEADER}\n{body}\n"), &path) {
            Ok(_) => panic!("the log is refused"),
            Err(failure) => failure.detail,
        };

        let past = tampered(r#"{"kind":"append","rev":1,"next_id":1,"items":[[1,"x",null]]}"#);
        assert!(past.contains("at or past its next_id"), "{past}");
        let double = tampered(
            r#"{"kind":"rewrite","rev":1,"next_id":9,"put":[[1,"x",null]]}
{"kind":"append","rev":2,"next_id":9,"items":[[1,"y",null]]}"#,
        );
        assert!(double.contains("a second time"), "{double}");
        let backwards = tampered(
            r#"{"kind":"rewrite","rev":4,"next_id":9,"put":[[1,"x",null]]}
{"kind":"append","rev":2,"next_id":9,"items":[]}"#,
        );
        assert!(backwards.contains("goes backwards"), "{backwards}");
        let broken = tampered("{not json");
        assert!(broken.contains("is not JSON"), "{broken}");
    }
}

/// A rollup names the blocks it consumes, and a leaf states its own row twice.
///
/// PROTOCOL-V2.md:41 makes `sources` the ordered list a proposal covers and
/// `span` its two-element bound. A `Plan::Fold` always had rows to name; a
/// `Plan::Rollup` consumed blocks and named nothing, so its proposal was the one
/// shape a reader could not check against the projection it described.
#[cfg(test)]
mod rollup_identity_tests {
    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!("acp-oc2-rollup-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&path);
        fs::create_dir_all(&path).expect("scratch directory");
        path
    }

    fn material(n: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(60)),
                }),
            })
            .collect()
    }

    /// The shipped policy with the gates a two-block history can reach: a frontier
    /// cap of one means the first merge is offered as soon as two blocks stand.
    fn merging() -> crate::config::Config {
        fixture(1, 1)
    }

    /// The same fixture with the frontier cap and the merge width raised, which is
    /// what lets a run of blocks stand long enough to be merged in one proposal.
    fn fixture(cap: usize, width: usize) -> crate::config::Config {
        let mut file: serde_json::Value =
            serde_json::from_str(include_str!("../settings-v3.json")).expect("the shipped policy");
        file["frontier_cap"] = serde_json::json!(cap);
        file["wide_merge_width"] = serde_json::json!(width);
        // The gates are the smallest the schema allows: this fixture is about the
        // shape of a rollup proposal, and a two-block merge releases a few dozen
        // tokens, which no production threshold would call worth a model call.
        file["tier_nudge_tokens"] = serde_json::json!({"t1": 1, "t2": 1, "t3": 1});
        file["nudge_growth_tokens"] = serde_json::json!(1);
        file["min_growth_floor"] = serde_json::json!(0);
        file["min_growth_ratio"] = serde_json::json!(0.0001);
        file["min_pressure_benefit_tokens"] = serde_json::json!(0);
        file["min_pressure_benefit_ratio"] = serde_json::json!(0);
        crate::config::parse(&file.to_string()).expect("the fixture is a complete policy")
    }

    fn sources_of(fold: &serde_json::Value) -> Vec<String> {
        fold["sources"]
            .as_array()
            .map(|handles| {
                handles
                    .iter()
                    .map(|handle| handle.as_str().expect("a handle").to_string())
                    .collect()
            })
            .unwrap_or_default()
    }

    /// The first merge the session offers, driving the history forward a row a turn
    /// until one appears: `(sources, token, bound, ask, n)`.
    fn first_merge(session: &mut Session) -> (Vec<String>, String, u64, u64, usize) {
        for n in 14..=60 {
            let reply = session.sync(&material(n), None, None).expect("sync");
            let fold = reply["fold"].clone();
            if fold.is_null() {
                continue;
            }
            let sources = sources_of(&fold);
            let token = fold["token"].as_str().expect("a token").to_string();
            if sources.iter().any(|handle| handle.starts_with('b')) {
                return (
                    sources,
                    token,
                    fold["bound_tokens"].as_u64().expect("a bound"),
                    fold["summary_target_tokens"].as_u64().expect("an ask"),
                    n,
                );
            }
            session.commit("the rows in order", &token).expect("commit");
        }
        panic!("a merge is offered once the frontier reaches the cap");
    }

    #[test]
    fn a_rollup_states_the_blocks_it_consumes() {
        let dir = scratch("blocks");
        let mut session = plain_session(dir, "ses_rollup", 400).configured(merging());
        // The history grows on every turn, because a stall memory is keyed to the
        // history it was measured on: a later sync over the same rows is a declined
        // turn, not a fresh attempt. The window is small enough that every turn is
        // still over target, so each turn has a move to make.
        let mut rollup = None;
        for n in 14..=26 {
            let rows = material(n);
            let reply = session.sync(&rows, None, None).expect("sync");
            let fold = &reply["fold"];
            if fold.is_null() {
                continue;
            }
            let sources: Vec<String> = fold["sources"]
                .as_array()
                .expect("sources")
                .iter()
                .map(|handle| handle.as_str().expect("a handle").to_string())
                .collect();
            if sources.iter().any(|handle| handle.starts_with('b')) {
                rollup = Some((fold.clone(), sources));
                break;
            }
            let token = fold["token"].as_str().expect("a token").to_string();
            session.commit("the rows in order", &token).expect("commit");
        }
        let (fold, sources) = rollup.expect("a rollup is offered once two blocks stand");
        assert_eq!(sources.len(), 2, "a rollup consumes the two blocks that stand: {fold}");
        for handle in &sources {
            let number = handle
                .strip_prefix('b')
                .and_then(|rest| rest.parse::<u64>().ok())
                .unwrap_or_else(|| panic!("`{handle}` is not the block handle form expand accepts"));
            assert!(number > 0, "a block handle names a real block: {handle}");
            let page = session
                .expand(&serde_json::json!({"handle": handle, "depth": "full"}))
                .expect("expand answers");
            assert!(
                !page["items"].as_array().expect("items").is_empty(),
                "`{handle}` still expands to the block it names: {page}"
            );
        }
        let span = fold["span"].as_array().expect("a span").clone();
        assert_eq!(
            span,
            serde_json::json!([sources[0], sources[1]]).as_array().expect("pair").clone(),
            "the span is the pair that bounds the sources: {fold}"
        );
    }

    /// A width above one merges a run, not a pair, and never more than the width
    /// asks for. Two sessions over the same rows differ only in the settings, so the
    /// wider one must take strictly more neighbours: the selection itself is fixed by
    /// the rows, and the width is the only thing that widens it.
    #[test]
    fn a_wide_merge_takes_a_run_up_to_its_width() {
        let mut taken = Vec::new();
        for width in [2usize, 4] {
            let dir = scratch(&format!("wide-{width}"));
            let mut session =
                plain_session(dir, "ses_wide", 4000).configured(fixture(4, width));
            let (sources, _, bound, _, _) = first_merge(&mut session);
            assert!(
                sources.len() >= 2 && sources.len() <= width,
                "a merge of width {width} consumes two to {width} blocks, not {}: {sources:?}",
                sources.len()
            );
            // The children's summaries are what the merge stands for, priced the way
            // `Plan::replaces` prices a rollup, so a run wider than the rollup bound
            // is never selected in the first place.
            let ceiling = rollup_bound(
                400,
                crate::config::parse(include_str!("../settings-v3.json"))
                    .expect("the shipped policy")
                    .rollup_bound_divisor,
            );
            assert!(
                bound <= ceiling,
                "a merge of width {width} was bound at {bound}, above the {ceiling} the \
                 splitter treats as oversized"
            );
            taken.push(sources.len());
        }
        assert!(
            taken[1] > taken[0],
            "a wider settings value must merge more neighbours: {taken:?}"
        );
    }

    /// The selection is total and reads no hash map unsorted: two sessions over the
    /// same rows with the same settings propose the same merge, block for block.
    #[test]
    fn a_wide_merge_is_the_same_merge_every_run() {
        let mut answers = Vec::new();
        for run in 0..2 {
            let dir = scratch(&format!("wide-same-{run}"));
            let mut session =
                plain_session(dir, "ses_wide_same", 4000).configured(fixture(4, 4));
            let (sources, _, _, _, _) = first_merge(&mut session);
            answers.push(sources);
        }
        assert_eq!(
            answers[0], answers[1],
            "two processes over the same history propose the same merge: {answers:?}"
        );
    }

    /// A refused wide merge retries the same left edge one ask smaller, and then
    /// narrows rather than repeating the question a third time: the narrower run is a
    /// prefix of the refused one, so it is the next candidate, not a different one.
    #[test]
    fn a_refused_wide_merge_narrows_then_stands_down() {
        let dir = scratch("wide-refused");
        let mut session = plain_session(dir, "ses_wide_refused", 4000).configured(fixture(4, 4));
        let (sources, token, bound, ask, n) = first_merge(&mut session);
        assert!(
            sources.len() >= 3,
            "this fixture must offer a run wider than a pair to refuse: {sources:?}"
        );
        let oversized = "x".repeat((bound as usize + 1) * 4);
        let refused = session.commit(&oversized, &token).expect_err("an over-bound merge is refused");
        assert_eq!(refused.kind, "over_bound");

        let again = session.sync(&material(n + 1), None, None).expect("append sync");
        let retry = again["fold"].clone();
        let retry_sources = sources_of(&retry);
        assert_eq!(
            retry_sources, sources,
            "the refused merge is offered once more over the same blocks: {again}"
        );
        let retry_ask = retry["summary_target_tokens"].as_u64().expect("an ask");
        assert!(
            retry_ask < ask,
            "a refused merge must reduce the next ask ({retry_ask} vs {ask}): {again}"
        );

        let retry_token = retry["token"].as_str().expect("a token").to_string();
        let refused =
            session.commit(&oversized, &retry_token).expect_err("the second over-bound merge is refused");
        assert_eq!(refused.kind, "over_bound");

        let third = session.sync(&material(n + 2), None, None).expect("second append sync");
        let offered = sources_of(&third["fold"]);
        assert_ne!(
            offered, sources,
            "a merge refused twice is not offered a third time: {third}"
        );
        if offered.len() >= 2 && offered.iter().any(|handle| handle.starts_with('b')) {
            assert!(
                offered.len() < sources.len(),
                "the retry after a refusal narrows the run ({} vs {}): {third}",
                offered.len(),
                sources.len()
            );
            assert_eq!(
                offered[0], sources[0],
                "the narrower run starts at the same left edge as the refused one: {third}"
            );
        }
    }

    /// `m01023` (1): a rollup retires the blocks it consumes, and the model's own
    /// history still carries their checkpoint handles. `expand(blk:<leaf>)` must
    /// follow the provenance chain to the block that replaced it — the rows are
    /// still held, so "retired" is a false answer to a question the system itself
    /// put in the model's mouth. G9's `tools-60k` arm found 36 such handles dead in
    /// the final admitted array.
    #[test]
    fn a_retired_block_handle_expands_to_what_replaced_it() {
        let dir = scratch("retired");
        let mut session = plain_session(dir, "ses_retired", 400).configured(merging());
        let mut rollup = None;
        for n in 14..=26 {
            let rows = material(n);
            let reply = session.sync(&rows, None, None).expect("sync");
            let fold = &reply["fold"];
            if fold.is_null() {
                continue;
            }
            let sources: Vec<String> = fold["sources"]
                .as_array()
                .expect("sources")
                .iter()
                .map(|handle| handle.as_str().expect("a handle").to_string())
                .collect();
            let token = fold["token"].as_str().expect("a token").to_string();
            if sources.iter().any(|handle| handle.starts_with('b')) {
                rollup = Some(sources);
                session.commit("the blocks in order", &token).expect("commit");
                break;
            }
            session.commit("the rows in order", &token).expect("commit");
        }
        let sources = rollup.expect("a rollup is offered once two blocks stand");
        for handle in &sources {
            let page = session
                .expand(&serde_json::json!({"handle": handle, "depth": "full"}))
                .expect("expand answers");
            let items = page["items"].as_array().expect("items");
            assert!(
                !items.is_empty(),
                "`{handle}` was retired by the merge and still names the rows the \
                 replacing block holds: {page}"
            );
            assert!(
                page["reason"].is_null(),
                "and no reason is given for a handle that resolves: {page}"
            );
        }
    }

    /// `m02178`'s C7: a merge whose reply was lost has to be recognised on the
    /// replay. The journal records a merge as `Op::Fold` over block ids, and the
    /// proposal record used to be written for leaf folds only — so a replay of an
    /// interrupted merge answered `no_fold`, which is the one answer a shim cannot
    /// act on: it reads as "your fold never landed" while the store holds it. The
    /// regression commits a merge through the session (which is exactly the state a
    /// crash between the journal write and the reply leaves) and asks the session to
    /// reconcile the same token, as the replay path does.
    #[test]
    fn a_lost_merge_reply_is_reconciled_from_the_block_it_consumed() {
        let dir = scratch("merge-replay");
        let mut session = plain_session(dir, "ses_merge_replay", 400).configured(merging());
        let mut lost = None;
        for n in 14..=26 {
            let rows = material(n);
            let reply = session.sync(&rows, None, None).expect("sync");
            let fold = &reply["fold"];
            if fold.is_null() {
                continue;
            }
            let sources: Vec<String> = fold["sources"]
                .as_array()
                .expect("sources")
                .iter()
                .map(|handle| handle.as_str().expect("a handle").to_string())
                .collect();
            let token = fold["token"].as_str().expect("a token").to_string();
            let merge = sources.iter().any(|handle| handle.starts_with('b'));
            let committed =
                session.commit("the blocks in order", &token).expect("the fold commits");
            if merge {
                let rev = committed["commit_rev"].as_u64().expect("a revision");
                lost = Some((token, rev));
                break;
            }
        }
        let (token, rev) = lost.expect("a rollup is offered once two blocks stand");
        assert_eq!(
            session.reconciled(&token),
            Some(rev),
            "a replay of the merge that committed at revision {rev} is recognised from the block \
             it consumed; answering `no_fold` would tell the caller its merge never landed"
        );
    }

    /// The key a refused merge is remembered under. A merge covers no new rows, but
    /// it stands for the rows its children hold together, and that union is what the
    /// retry has to be measured against: `summary_ask` reads the refused size back by
    /// this key, so `Plan::Rollup` answers with it. `None` here was the defect — the
    /// refusal was never read back, so a refused merge was asked again at the
    /// identical ask, five and seven times in the live pilot.
    #[test]
    fn a_refused_merge_is_keyed_by_the_rows_its_children_hold() {
        let plan = Plan::Rollup {
            rollup: Rollup {
                store: StoreId::new(1),
                children: vec![BlockId(1), BlockId(2)],
                covered: vec![MsgId(1), MsgId(2), MsgId(3), MsgId(4)],
                versions: vec![0, 0],
                summaries: Vec::new(),
                tier: tiers::ROLLUP,
            },
        };
        let covered = plan
            .covered_set()
            .expect("a merge is remembered against the rows it restores, not against nothing");
        assert_eq!(
            covered,
            BTreeSet::from([MsgId(1), MsgId(2), MsgId(3), MsgId(4)]),
            "the key is the union its children hold, not the merge's own identity"
        );
        let policy = plain_session(PathBuf::from("unused"), "ses_rollup_key", 400).policy();
        let plain = summary_target(1_000, None, &policy);
        let mut refusals = LeafRefusals::default();
        refusals.record((7, 12), covered.clone(), 900, RefusalKind::Overshoot);
        let after_append = refusals.refused_size((7, 13), &covered);
        assert_eq!(after_append, Some(900), "an appended row must not erase the refusal");
        assert!(
            summary_target(1_000, after_append, &policy) < plain,
            "a refused merge must reduce the next ask even after an append ({plain} unchanged)"
        );
        assert!(!refusals.exhausted((7, 13), &covered), "one refusal is worth one retry");
        refusals.record((7, 13), covered.clone(), 880, RefusalKind::Overshoot);
        assert!(
            refusals.exhausted((7, 14), &covered),
            "a merge refused twice is stood down, another append notwithstanding"
        );
        assert!(
            !refusals.exhausted((8, 14), &covered),
            "rewriting the history must discard the old lesson"
        );
    }

    /// A merge refused as over bound costs one retry and then nothing, exactly as a
    /// refused leaf does. The live pilot is the defect: one pair was asked five times
    /// at ask 2427 against bound 3235 and another seven times at 4000 against 6831,
    /// every answer refused (12 refusals, 489.6 s, no commits, and the pair landed on
    /// the attempt after the appends stopped). The refusal was keyed to a history the
    /// next row retired, and `covered_set` answered `None` for a merge, so the ask
    /// never moved.
    #[test]
    fn a_refused_merge_retries_at_a_smaller_ask_then_stands_down() {
        let dir = scratch("over-bound-merge");
        let mut session = plain_session(dir, "ses_over_bound_merge", 400).configured(merging());
        let mut first = None;
        for n in 14..=26 {
            let reply = session.sync(&material(n), None, None).expect("sync");
            let fold = &reply["fold"];
            if fold.is_null() {
                continue;
            }
            let sources: Vec<String> = fold["sources"]
                .as_array()
                .expect("sources")
                .iter()
                .map(|handle| handle.as_str().expect("a handle").to_string())
                .collect();
            let token = fold["token"].as_str().expect("a token").to_string();
            if sources.iter().any(|handle| handle.starts_with('b')) {
                first = Some((
                    sources,
                    token,
                    fold["bound_tokens"].as_u64().expect("a bound"),
                    fold["summary_target_tokens"].as_u64().expect("an ask"),
                    n,
                ));
                break;
            }
            session.commit("the rows in order", &token).expect("commit");
        }
        let (sources, token, bound, target, n) =
            first.expect("a rollup is offered once two blocks stand");
        let oversized = "x".repeat((bound as usize + 1) * 4);
        let refused =
            session.commit(&oversized, &token).expect_err("an over-bound merge is refused");
        assert_eq!(refused.kind, "over_bound");

        // One retry, and it asks for less than the answer that was refused instead
        // of repeating the question — the same rule `checks/bound.ts` pins for a
        // leaf, and the one the pilot showed was missing for a merge.
        let again = session.sync(&material(n + 1), None, None).expect("append sync");
        let retry = &again["fold"];
        let retry_sources: Vec<String> = retry["sources"]
            .as_array()
            .expect("sources")
            .iter()
            .map(|handle| handle.as_str().expect("a handle").to_string())
            .collect();
        assert!(
            retry_sources.iter().any(|handle| handle.starts_with('b')),
            "the refused merge is offered once more: {again}"
        );
        let retry_target = retry["summary_target_tokens"].as_u64().expect("an ask");
        assert!(
            retry_target < target,
            "a refused merge must reduce the next ask even after an append \
             ({retry_target} vs {target}): {again}"
        );

        let retry_token = retry["token"].as_str().expect("a token").to_string();
        let refused = session
            .commit(&oversized, &retry_token)
            .expect_err("the second over-bound merge is refused");
        assert_eq!(refused.kind, "over_bound");

        // The retry budget is spent: the same pair is not offered a third time,
        // another append notwithstanding, because a merge offered forever is a
        // model call per turn that cannot land.
        let third = session.sync(&material(n + 2), None, None).expect("second append sync");
        let offered: Vec<String> = third["fold"]["sources"]
            .as_array()
            .map(|handles| {
                handles
                    .iter()
                    .map(|handle| handle.as_str().expect("a handle").to_string())
                    .collect()
            })
            .unwrap_or_default();
        assert_ne!(
            offered, sources,
            "the merge refused twice is not offered a third time after another append: {third}"
        );
    }

    /// The same fixture, except that what a merge would release is below the
    /// benefit floor: the only decline a caller can reach through the wire.
    fn benefit_floor() -> crate::config::Config {
        let mut file: serde_json::Value =
            serde_json::from_str(include_str!("../settings-v3.json")).expect("the shipped policy");
        file["frontier_cap"] = serde_json::json!(1);
        file["tier_nudge_tokens"] = serde_json::json!({"t1": 1, "t2": 1, "t3": 1});
        file["nudge_growth_tokens"] = serde_json::json!(1);
        file["min_growth_floor"] = serde_json::json!(0);
        file["min_growth_ratio"] = serde_json::json!(0.0001);
        // A merge between two blocks releases a few dozen tokens, and the shipped
        // floor for a plan is 5 000. This fixture keeps that number so the merge
        // has to be offered in spite of it.
        file["min_pressure_benefit_tokens"] = serde_json::json!(5_000);
        file["min_pressure_benefit_ratio"] = serde_json::json!(0);
        crate::config::parse(&file.to_string()).expect("the fixture is a complete policy")
    }

    /// A merge is not judged by what it releases. Two active blocks become one
    /// because the frontier is at its cap; the summaries it restates are a few
    /// dozen tokens by construction, so any release floor would refuse every merge
    /// ever. That is what N4 measured: zero merges across every arm that ran with a
    /// settings file, a frontier that grew a block per fold, and WP15's "after one
    /// rollup generation" unreachable. This is that regression in miniature.
    #[test]
    fn a_merge_over_two_blocks_is_offered_though_its_release_is_small() {
        let dir = scratch("benefit");
        let mut session = plain_session(dir, "ses_benefit", 400).configured(benefit_floor());
        let mut standing = 0;
        for n in 14..=40 {
            let rows = material(n);
            let reply = session.sync(&rows, None, None).expect("sync");
            let fold = &reply["fold"];
            if !fold.is_null() {
                let token = fold["token"].as_str().expect("a token");
                session.commit("the rows in order", token).expect("commit");
                standing = session
                    .host
                    .as_ref()
                    .expect("open")
                    .kernel
                    .state()
                    .blocks
                    .iter()
                    .filter(|(_, block)| {
                        block.epoch == session.host.as_ref().expect("open").history.epoch()
                    })
                    .count();
            }
            if standing < 2 {
                continue;
            }
            // Two blocks stand and the cap is one, so the next plan is the merge.
            // `benefit_floor` sets `min_pressure_benefit_tokens` to 5 000, which is
            // many times what the two summaries weigh; a merge that were still
            // gated on release would be refused here.
            let again = session.sync(&material(n + 1), None, None).expect("sync");
            let sources: Vec<String> = again["fold"]["sources"]
                .as_array()
                .cloned()
                .unwrap_or_default()
                .into_iter()
                .filter_map(|id| id.as_str().map(str::to_string))
                .collect();
            assert!(
                sources.iter().any(|source| source.starts_with('b')),
                "the merge is offered, not declined for a release it cannot make: {again}"
            );
            return;
        }
        panic!("two blocks never stood over a 400-token window");
    }

    /// A rollup is eligible on the frontier alone.
    #[test]
    fn the_frontier_alone_makes_a_merge_eligible() {
        let mut file: serde_json::Value = serde_json::from_str(include_str!("../settings-v3.json"))
            .expect("the shipped policy");
        file["frontier_cap"] = serde_json::json!(1);
        file["tier_nudge_tokens"] = serde_json::json!({"t1": 1, "t2": 1, "t3": 1});
        file["nudge_growth_tokens"] = serde_json::json!(1);
        file["min_growth_floor"] = serde_json::json!(0);
        file["min_growth_ratio"] = serde_json::json!(0.0001);
        file["min_pressure_benefit_tokens"] = serde_json::json!(5_000);
        file["min_pressure_benefit_ratio"] = serde_json::json!(0);
        let policy = crate::config::parse(&file.to_string()).expect("the fixture is a policy");

        let dir = scratch("mass-share");
        let mut session = plain_session(dir, "ses_mass_share", 400).configured(policy);
        let mut standing = 0;
        for n in 14..=40 {
            let reply = session.sync(&material(n), None, None).expect("sync");
            let fold = &reply["fold"];
            if !fold.is_null() {
                let token = fold["token"].as_str().expect("a token");
                session.commit("the rows in order", token).expect("commit");
                standing = session
                    .host
                    .as_ref()
                    .expect("open")
                    .kernel
                    .state()
                    .blocks
                    .iter()
                    .filter(|(_, block)| {
                        block.epoch == session.host.as_ref().expect("open").history.epoch()
                    })
                    .count();
            }
            if standing < 2 {
                continue;
            }
            let again = session.sync(&material(n + 1), None, None).expect("sync");
            let sources: Vec<String> = again["fold"]["sources"]
                .as_array()
                .cloned()
                .unwrap_or_default()
                .into_iter()
                .filter_map(|id| id.as_str().map(str::to_string))
                .collect();
            assert!(
                sources.iter().any(|source| source.starts_with('b')),
                "a merge is eligible on the frontier, not on the mass share: {again}"
            );
            return;
        }
        panic!("two blocks never stood over a 400-token window");
    }

    /// F3: planning does not end because a merge cannot be made. Once the merge
    /// above is committed the frontier is one block of the second generation; the
    /// next rows are still t1 material, so the next standing pair is
    /// second-generation beside first-generation and `adjacent_same_tier` has no
    /// pair to offer. Planning has to fall through to the leaf fold behind it —
    /// without the fallback the cap turned every later turn into a refusal while
    /// the projection kept growing, which is the 27-turn sequence in the
    /// investigation.
    #[test]
    fn a_leaf_fold_is_offered_behind_a_merge_that_cannot_be_made() {
        let dir = scratch("uneven");
        let mut session = plain_session(dir, "ses_uneven", 400).configured(benefit_floor());
        let mut merged = false;
        for n in 14..=60 {
            let reply = session.sync(&material(n), None, None).expect("sync");
            let fold = &reply["fold"];
            if fold.is_null() {
                continue;
            }
            let sources: Vec<String> = fold["sources"]
                .as_array()
                .cloned()
                .unwrap_or_default()
                .into_iter()
                .filter_map(|id| id.as_str().map(str::to_string))
                .collect();
            let is_merge = sources.iter().any(|source| source.starts_with('b'));
            let token = fold["token"].as_str().expect("a token");
            session.commit("the rows in order", token).expect("commit");
            if merged && !is_merge {
                // The frontier is at its cap, no two blocks share a generation,
                // and the plan is the leaf: exactly what F3 asks for.
                assert!(
                    sources.iter().all(|source| source.starts_with('m')),
                    "the plan behind an impossible merge is a leaf over rows: {sources:?}"
                );
                return;
            }
            merged = merged || is_merge;
        }
        panic!("a merge never landed and no leaf was offered behind it");
    }

    /// The two floors, stated as numbers, because these are the numbers O2 turns
    /// on. Under the band a leaf must clear `max(1024, 0.2 % of target)` — 1 024 at
    /// 60 000, 128 000 and 200 000 tokens, where 0.2 % is 120, 256 and 400 — and a
    /// merge is asked for nothing at all. Below the band the caller's own
    /// `min_pressure_benefit` and tier threshold stand, unchanged.
    #[test]
    fn the_floor_a_leaf_must_clear_is_not_the_one_a_merge_is_asked() {
        let fold = Plan::Fold { span: Span { covered: Vec::new() } };
        let merge = Plan::Rollup {
            rollup: Rollup {
                store: StoreId::new(1),
                children: Vec::new(),
                covered: Vec::new(),
                versions: Vec::new(),
                summaries: Vec::new(),
                tier: tiers::ROLLUP,
            },
        };
        for target in [60_000u64, 128_000, 200_000] {
            let session = plain_session(PathBuf::from("unused"), "ses_floor", target)
                .configured(shipped_policy());
            let policy = session.policy();
            let floor = session.release_floor(&policy, true);
            assert_eq!(
                floor, 1_024,
                "at {target} tokens the constant binds: 0.2 % is {} tokens",
                target * 2 / 1000
            );
            assert_eq!(
                session.plan_decline(&policy, &fold, floor - 1, floor),
                Some(DECLINED_BENEFIT),
                "a leaf one token under the floor is declined for that reason"
            );
            assert_eq!(
                session.plan_decline(&policy, &fold, floor, floor),
                None,
                "and one that clears it is offered"
            );
            assert_eq!(
                session.plan_decline(&policy, &merge, 40, floor),
                None,
                "a merge is asked about the frontier, not about release"
            );
        }
        // Above a 512 000-token target the share overtakes the constant, so the
        // floor keeps scaling with the window instead of ossifying at 1 024.
        let session =
            plain_session(PathBuf::from("unused"), "ses_wide", 1_000_000).configured(shipped_policy());
        assert_eq!(session.release_floor(&session.policy(), true), 2_000);
        // And below the band the ordinary gates still decide: the shipped file
        // states 5 000 tokens or 1 % of the window for a plan, and 8 000 at the
        // first rung — the tier threshold is the binding one at every supported
        // window, which is exactly why the band has to bypass it.
        let session =
            plain_session(PathBuf::from("unused"), "ses_narrow", 60_000).configured(shipped_policy());
        assert_eq!(session.release_floor(&session.policy(), false), 8_000);
    }

    /// `m01308`: a floor the window cannot reach is not a floor but a wall, and
    /// the wall was the real cause of the three "pending fold" hardening
    /// failures — the fold was never minted, so no session ever held a pending
    /// proposal for eviction to skip, and the commit that followed its own
    /// proposal arrived for a session that had been reclaimed.
    #[test]
    fn the_pressure_floor_never_exceeds_what_the_band_can_release() {
        // The boundary checks run at this window: the target is the whole
        // thousand and the only runnable span releases 834 of them.
        let session =
            plain_session(PathBuf::from("unused"), "ses_tight", 1_000).configured(shipped_policy());
        let policy = session.policy();
        assert_eq!(policy.ceiling, 1_000, "the target is the number folding is measured against");
        let floor = session.release_floor(&policy, true);
        assert_eq!(floor, 250, "the floor is capped at a quarter of the target, not 1024");
        assert_eq!(
            session.plan_decline(&policy, &Plan::Fold { span: Span { covered: Vec::new() } }, 834, floor),
            None,
            "a run that releases 834 tokens clears a 250-token floor and is offered"
        );
        // A window the cap cannot touch keeps the constant the parent's rule
        // states, so the supported windows are unchanged by the cap.
        for target in [60_000u64, 128_000, 200_000] {
            let session = plain_session(PathBuf::from("unused"), "ses_band", target)
                .configured(shipped_policy());
            let policy = session.policy();
            assert!(
                policy.ceiling / 4 > 1_024,
                "a quarter of the target at {target} is {} tokens, well above the constant",
                policy.ceiling / 4
            );
            assert_eq!(session.release_floor(&policy, true), 1_024);
        }
    }

    #[test]
    fn a_leaf_states_the_same_row_twice() {
        // The pair is derived by `proposal_span`, so the control is on that: one
        // handle yields `[id, id]`, and two yield the two ends in order.
        assert_eq!(
            proposal_span(&["msg_000".to_string()]),
            serde_json::json!(["msg_000", "msg_000"]),
            "a one-row leaf names its row twice"
        );
        assert_eq!(
            proposal_span(&["b1".to_string(), "b2".to_string()]),
            serde_json::json!(["b1", "b2"]),
            "a two-block rollup names both ends"
        );
        assert_eq!(proposal_span(&[]), serde_json::Value::Null, "nothing named is null");
    }
}

/// `terminal` distinguishes a turn that tried and gained nothing from a turn that
/// had nothing to try.
///
/// Both are over target with no fold in the reply, so before this distinction the
/// two replies were byte-identical and a shim could not tell a stalled summariser
/// from an irreducible history — one is worth retrying, the other is not.
#[cfg(test)]
mod terminal_kind_tests {
    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        // Every call gets its own directory: two tests in one process share a pid,
        // and a shared path would have one removing the other's store underneath it.
        static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let serial = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "acp-oc2-terminal-{tag}-{}-{serial}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&path);
        fs::create_dir_all(&path).expect("scratch directory");
        path
    }

    /// The shipped policy with two-row protection and the smallest gates the schema
    /// allows, so a fold leaves open rows behind it and the next turn reaches the
    /// stall check rather than the planner's end of material.
    fn tight() -> crate::config::Config {
        let mut file: serde_json::Value =
            serde_json::from_str(include_str!("../settings-v3.json")).expect("the shipped policy");
        file["selection"] = serde_json::json!({"keep_recent": 2, "min_covered": 2, "min_release": 0});
        file["tier_nudge_tokens"] = serde_json::json!({"t1": 1, "t2": 1, "t3": 1});
        file["nudge_growth_tokens"] = serde_json::json!(1);
        file["min_growth_floor"] = serde_json::json!(0);
        file["min_growth_ratio"] = serde_json::json!(0.0001);
        file["min_pressure_benefit_tokens"] = serde_json::json!(0);
        file["min_pressure_benefit_ratio"] = serde_json::json!(0);
        crate::config::parse(&file.to_string()).expect("the fixture is a complete policy")
    }

    fn rows(n: usize, width: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(width / 27)),
                }),
            })
            .collect()
    }

    /// A turn that committed a summary which did not reduce the projection leaves
    /// the history in a stall; the next turn over the same rows is declined rather
    /// than offered the same fold again.
    fn stalled() -> serde_json::Value {
        let dir = scratch("stalled");
        let history = rows(30, 6_000);
        let mut session = plain_session(dir, "ses_stalled", 2_000).configured(tight());
        let first = session.sync(&history, None, None).expect("sync");
        let size = first["tokens"].as_u64().expect("a token count");
        // The state a committed fold leaves when its summary was as large as the
        // rows it swallowed. It is set rather than driven: the bound a proposal may
        // commit at is at most the material it replaces, and a summary costs at most
        // its bound, so a commit always shrinks the projection and `fn commit`
        // records a positive gain — three attempts to drive `gain <= 0` through the
        // wire ended at 400, 4 and 48 tokens of release. `fn commit` does write both
        // fields when it sees a gain that is not positive; the wire path to that,
        // and `PROTOCOL-V2.md:54`'s claim that all three reasons are reachable, is
        // reported rather than settled here. What this fixture is about is the
        // *terminal* half — that a stalled turn is a different kind from an
        // irreducible one.
        session.summary_gain = Some(0);
        session.stalled_at = Some(size);
        session.sync(&history, None, None).expect("sync")
    }

    /// Nothing can be planned: one row, protected by `keep_recent`, and too small to
    /// be digested.
    fn protected() -> serde_json::Value {
        let dir = scratch("protected");
        let history = rows(1, 3_000);
        let mut session = plain_session(dir, "ses_protected", 100);
        session.sync(&history, None, None).expect("sync")
    }

    #[test]
    fn a_turn_that_gained_nothing_says_it_did_not_converge() {
        let reply = stalled();
        assert!(
            reply["fold"].is_null(),
            "a stalled turn offers no fold: {}",
            reply["fold"]
        );
        assert_eq!(
            reply["terminal"]["kind"], "not_converged",
            "a declined turn is not irreducible: {}",
            reply["terminal"]
        );
        assert_eq!(
            reply["terminal"]["certificate"]["reason"], "stalled_summary_gain",
            "the certificate names the stall: {}",
            reply["terminal"]
        );
        let ceiling = (reply["target_tokens"].as_u64().unwrap_or(0) * 3) / 4;
        assert!(
            reply["tokens"].as_u64().unwrap_or(0) > ceiling,
            "the turn is still over target: {}",
            reply["tokens"]
        );
    }

    /// Rows that arrive between the offer and the commit are not the summary's
    /// doing. The merge below releases tokens, so the turn after it must go on to
    /// the open rows instead of reporting a stall.
    #[test]
    fn rows_that_arrive_while_a_merge_stands_are_not_a_stall() {
        let history = rows(88, 648);
        let mut session = plain_session(scratch("standing"), "ses_standing", 1_000).configured(tight());
        let summary = "MERGED ".repeat(24);
        for seen in [24, 48] {
            let offer = session.sync(&history[..seen], None, None).expect("sync");
            let token = offer["fold"]["token"].as_str().expect("a leaf fold").to_string();
            session.commit(&summary, &token).expect("the leaf commits");
        }
        let offered = session.sync(&history[..48], None, None).expect("sync");
        assert_eq!(offered["fold"]["sources"], serde_json::json!(["b1", "b2"]), "a merge is offered: {offered}");
        let grown = session.sync(&history, None, None).expect("sync");
        assert_eq!(grown["fold"]["token"], offered["fold"]["token"], "the same merge still stands");
        let token = grown["fold"]["token"].as_str().expect("the merge's token").to_string();
        let merged = session.commit(&summary, &token).expect("the merge commits");
        assert!(merged["tokens"].as_u64() < grown["tokens"].as_u64(), "the merge released tokens: {merged}");

        let next = session.sync(&history, None, None).expect("sync");
        assert!(next["fold"].is_object(), "the open rows are offered next: {}", next["terminal"]);
    }

    #[test]
    fn a_history_with_nothing_left_to_try_is_irreducible() {
        let reply = protected();
        assert!(reply["fold"].is_null(), "nothing is foldable here: {}", reply["fold"]);
        assert_eq!(
            reply["terminal"]["kind"], "irreducible",
            "no plan can be formed: {}",
            reply["terminal"]
        );
        assert!(
            reply["terminal"]["certificate"]["reason"]
                .as_str()
                .is_some_and(|reason| !reason.is_empty()),
            "the certificate names the obstruction: {}",
            reply["terminal"]
        );
    }

    #[test]
    fn the_two_stops_do_not_collapse_into_one_kind() {
        let declined = stalled();
        // Ordering, pinned: the stall gate stands above the turn-level nudge gate,
        // because a turn where both would decline must report the more specific
        // fact. This fixture's settings would also decline on the nudge gate (the
        // shipped thresholds dwarf a two-row history), so a reorder that put the
        // nudge gate first turns this assertion red as `nudge_declined`.
        assert_eq!(
            declined["terminal"]["certificate"]["reason"], "stalled_summary_gain",
            "the stall is the fact a reorder must not bury: {declined}"
        );
        let irreducible = protected();
        assert_ne!(
            declined["terminal"]["kind"], irreducible["terminal"]["kind"],
            "a stall and an irreducible history must not answer the same kind: {} vs {}",
            declined["terminal"]["kind"], irreducible["terminal"]["kind"]
        );
        assert_ne!(
            declined["terminal"]["certificate"]["reason"],
            irreducible["terminal"]["certificate"]["reason"],
            "and each says which it is: {} vs {}",
            declined["terminal"]["certificate"], irreducible["terminal"]["certificate"]
        );
    }

}

// The opt-in auto-compression switch, at the two places it is observable: the
// policy it fills, and the proposal the daemon sends. These tests pin the two
// things it must not change — the shipped value and the plan the seam returns for
// it — and the one thing it does add, the `span_facts` block an opted-in host
// reads and a shipped one never sees. Who writes the replacement text is decided
// on the host, so no test here asserts a producer: the daemon has none.
#[cfg(test)]
mod auto_compression_tests {
    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("acp-oc2-auto-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch directory");
        dir
    }

    fn material(n: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(60)),
                }),
            })
            .collect()
    }

    /// The part of a plan a proposal commits, without the text only the summariser
    /// writes: which arm, and which rows it covers. `Span` is not `Debug`, so the
    /// shape is spelled out here rather than derived from the plan.
    fn shape(plan: &Option<Plan>) -> String {
        match plan {
            None => "none".to_string(),
            Some(Plan::Fold { span }) => format!("fold {:?}", span.covered),
            Some(Plan::Rollup { rollup }) => format!("rollup {:?}", rollup.covered),
        }
    }

    #[test]
    fn the_shipped_switch_is_off() {
        let settings = shipped_policy();
        assert!(
            !settings.limits.auto_compression,
            "the shipped file states the summariser path: auto-compression is opt-in"
        );
        let session = Session::new(scratch("switch"), "ses_switch", 4_000, settings);
        assert!(!session.policy().auto_compression, "and the policy the planner reads carries it");
    }

    #[test]
    fn the_seam_plans_what_the_summariser_plans() {
        let rows = material(12);
        let mut session = Session::new(scratch("seam"), "ses_seam", 4_000, shipped_policy());
        session.sync(&rows, None, None).expect("first sync");
        let view = session.view().expect("a projection");
        let policy = session.policy();
        let host = session.host.as_ref().expect("an open host");
        let (tokens, _) = session.rendered_sent().expect("the projection is measured");
        let pressured = session.pressure_reached(tokens);
        assert!(pressured, "the fixture is large enough to want a fold");
        let keep = fit_keep(&view, policy.ceiling, policy.keep_recent, policy.shared);
        let withheld = session.obligations.rows(&host.history);
        let floor = session.release_floor(&policy, pressured);
        let mut shapes = Vec::new();
        for merging in [true, false] {
            let reach = Policy {
                frontier_cap: if merging { policy.frontier_cap } else { usize::MAX },
                ..policy
            };
            let seam = plan_for(
                host,
                &view,
                policy.ceiling,
                keep,
                &session.suppressed,
                &session.leaf_refusals,
                &session.ids,
                &withheld,
                &reach,
                merging,
                floor,
            );
            let summariser = summariser_plan(
                host,
                &view,
                policy.ceiling,
                keep,
                &session.suppressed,
                &session.leaf_refusals,
                &session.ids,
                &withheld,
                &reach,
                merging,
                floor,
            );
            assert_eq!(
                shape(&seam),
                shape(&summariser),
                "merging {merging}: the seam adds nothing to the summariser's plan"
            );
            shapes.push(shape(&seam));
        }
        assert!(
            shapes[0].starts_with("fold"),
            "the shipped policy still wants the leaf fold first: {:?}",
            shapes[0]
        );
    }

    #[test]
    fn the_switch_decides_whether_span_facts_are_stated() {
        let rows = material(12);
        let mut off = Session::new(scratch("facts"), "ses_facts", 4_000, shipped_policy());
        let shipped = off.sync(&rows, None, None).expect("the shipped path still proposes");
        assert!(
            shipped["fold"].is_object(),
            "the fixture is large enough to want a fold: {shipped}"
        );
        assert!(
            shipped["fold"].get("span_facts").is_none(),
            "the shipped value states no facts, so its proposal is byte-identical: {shipped}"
        );

        let mut settings = shipped_policy();
        settings.limits.auto_compression = true;
        let mut on = Session::new(scratch("facts-on"), "ses_facts_on", 4_000, settings);
        let opted = on.sync(&rows, None, None).expect("an opted-in session proposes the same fold");
        let facts = &opted["fold"]["span_facts"];
        assert!(
            facts.is_object(),
            "an opted-in proposal states the facts a host resolves from: {opted}"
        );
        assert_eq!(
            facts["tail"]["observed"], "clear",
            "a span the planner chose starts before the protected tail: {facts}"
        );
        assert_eq!(
            facts["floor"]["observed"], "clear",
            "a fold the planner kept is at or above the release floor it applied: {facts}"
        );
        assert_eq!(
            facts["uncovered"]["observed"].as_array().map(Vec::len),
            Some(0),
            "every covered row of this fixture has a host id: {facts}"
        );
        assert!(
            facts["links"]["unobservable"].is_string(),
            "the daemon does not read the ledger store and says so: {facts}"
        );
        assert!(
            facts["turns"].as_u64().unwrap_or(0) >= 1,
            "a span states at least one covered row: {facts}"
        );
        let sources = opted["fold"]["sources"].as_array().expect("the proposal names its sources");
        let last = sources.last().and_then(|id| id.as_str()).expect("a last source");
        assert_eq!(
            facts["span"],
            format!("{}..{last}", sources[0].as_str().expect("a first source")),
            "the fact block names the same span the proposal does: {facts}"
        );
        assert_eq!(
            opted["fold"]["sources"], shipped["fold"]["sources"],
            "opting in changes the facts, never the span the planner chose"
        );
    }

    /// What `expand` answers for one block: the covered rows, in order, by handle and
    /// verbatim text.
    fn expansion(session: &Session, block: &str) -> Vec<(String, String)> {
        let page = session
            .expand(&serde_json::json!({"handle": block, "depth": "full"}))
            .expect("expand answers");
        page["items"]
            .as_array()
            .expect("items")
            .iter()
            .map(|entry| {
                (
                    entry["handle"].as_str().unwrap_or_default().to_string(),
                    entry["text"].as_str().unwrap_or_default().to_string(),
                )
            })
            .collect()
    }

    /// A replacement is bytes to `commit`, whoever wrote it: this test commits a
    /// ledger-shaped text into one session and a model-shaped summary into an
    /// identical one, then compares what `expand` answers for the block each stood
    /// for. Any difference in covered-row bookkeeping between the two producers would
    /// show up here as a different set of rows, a different order, or different text.
    ///
    /// The ledger session states the opt-in, so the proposal it commits carries the
    /// `span_facts` block a host resolves from: the commit is the same call either
    /// way, which is the property being pinned.
    #[test]
    fn a_ledger_replacement_expands_to_the_rows_it_stood_for() {
        let rows = material(12);

        let mut settings = shipped_policy();
        settings.limits.auto_compression = true;
        let mut ledger = Session::new(scratch("expand-ledger"), "ses_expand_ledger", 4_000, settings);
        let proposed = ledger.sync(&rows, None, None).expect("an opted-in session proposes");
        assert!(
            proposed["fold"]["span_facts"].is_object(),
            "the ledger session commits against the facts a host reads: {proposed}"
        );
        let token = proposed["fold"]["token"].as_str().expect("a token").to_string();
        let sources: Vec<String> = proposed["fold"]["sources"]
            .as_array()
            .expect("the proposal names its sources")
            .iter()
            .filter_map(|id| id.as_str().map(str::to_string))
            .collect();
        assert!(!sources.is_empty(), "the proposal covers at least one row: {proposed}");
        // The bytes the out-of-tree renderer writes: a head line, then one line per
        // resolved item, provenance included (`tools/ledger-adapter.ts` `renderItem`).
        let ledger_text = format!(
            "ledger head=3 items=1 records=2\nitem=task-a status=done epistemic=operational \
             type=\"done\" text=\"the leaf clips at the row budget\" ref=task-a#3 \
             src=agent:implement@ses_x at=2026-12-01T00:00:00.000Z last=task-a#3"
        );
        ledger
            .commit(&ledger_text, &token)
            .expect("a ledger replacement commits like any other text");

        let mut model = Session::new(scratch("expand-model"), "ses_expand_model", 4_000, shipped_policy());
        let proposed = model.sync(&rows, None, None).expect("the shipped path proposes");
        assert!(
            proposed["fold"].get("span_facts").is_none(),
            "the shipped session commits without facts, as today: {proposed}"
        );
        assert_eq!(
            proposed["fold"]["sources"],
            serde_json::Value::from(sources.clone()),
            "both sessions are offered the same span, so the expansions are comparable"
        );
        let token = proposed["fold"]["token"].as_str().expect("a token").to_string();
        model
            .commit("A summary of the offered rows.", &token)
            .expect("a model summary commits");

        let from_ledger = expansion(&ledger, "b1");
        let from_model = expansion(&model, "b1");
        assert_eq!(
            from_ledger.len(),
            sources.len(),
            "the block stands for every covered row and no other: {from_ledger:?}"
        );
        assert_eq!(
            from_ledger, from_model,
            "who wrote the replacement changes no covered row, no order and no text"
        );
        for (index, (handle, text)) in from_ledger.iter().enumerate() {
            let id = &sources[index];
            let row = rows
                .iter()
                .find(|row| &row.id == id)
                .expect("a covered row is one of the synced rows");
            let wanted = row.raw["text"].as_str().expect("the fixture's text").to_string();
            assert_eq!(
                text, &wanted,
                "`{handle}` is row `{id}` byte for byte, whatever replaced it"
            );
            assert!(
                !text.contains("ledger head="),
                "the expansion is the original, never the replacement: {text}"
            );
        }
    }
}

// R29: one row rule for both paths. A span offered to a model must satisfy
// `rows::foldable()`, so an opaque row bounds a span exactly as an unsettled
// row does — it is billed, kept verbatim, never covered by a model summary and
// never digested.
#[cfg(test)]
mod span_rule_tests {
    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!(
            "acp-oc2-spanrule-{tag}-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&path);
        fs::create_dir_all(&path).expect("scratch directory");
        path
    }

    fn material(n: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(60)),
                }),
            })
            .collect()
    }

    fn checkpoint(id: &str, summary: &str) -> Row {
        Row {
            id: id.to_string(),
            raw: serde_json::json!({
                "type": "compaction",
                "status": "completed",
                "summary": summary,
            }),
        }
    }

    fn mystery(id: &str, text: &str) -> Row {
        Row {
            id: id.to_string(),
            raw: serde_json::json!({ "type": "mystery", "text": text }),
        }
    }

    #[test]
    fn an_opaque_row_bars_a_span_and_the_same_span_without_it_folds() {
        let plain_raw = serde_json::json!({ "type": "user", "text": "hello" });
        let checkpoint_raw = serde_json::json!({
            "type": "compaction",
            "status": "completed",
            "summary": "an earlier checkpoint",
        });
        let unknown_raw = serde_json::json!({ "type": "mystery" });
        let plain = rows::classify(&plain_raw);
        let checkpointed = rows::classify(&checkpoint_raw);
        let unknown = rows::classify(&unknown_raw);

        // The control: the ordinary span folds, so the refusal below is
        // attributable to the row that was added rather than to the predicate.
        assert!(
            rows::span_foldable(&[&plain, &plain]),
            "two readable rows are a foldable span"
        );

        assert!(
            !rows::span_foldable(&[&plain, &unknown]),
            "an opaque row bars the span it sits in"
        );
        assert!(
            !rows::span_foldable(&[&unknown, &plain]),
            "and it bars it from either side"
        );
        assert!(
            !rows::span_foldable(&[&plain, &checkpointed]),
            "a compaction row states a window this daemon cannot read, so it bars the span too"
        );

        // Drop the opaque row and the identical span is offered again.
        assert!(
            rows::span_foldable(&[&plain]),
            "the same span without the opaque row still folds"
        );
    }

    #[test]
    fn a_candidate_span_that_reaches_an_opaque_row_is_refused_by_the_daemon() {
        let dir = scratch("planner");
        let mut session = plain_session(dir.clone(), "ses_span", 400);
        // The checkpoint sits before the material, so a span over the readable
        // rows would have to cross it to be the oldest run in the history.
        let mut rows = vec![checkpoint("msg_cp", "CHECKPOINT: earlier work")];
        rows.extend(material(12));
        let reply = session.sync(&rows, None, None).expect("sync");
        let covered: Vec<String> = reply["fold"]["sources"]
            .as_array()
            .map(|sources| {
                sources
                    .iter()
                    .filter_map(|source| source.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();
        assert!(
            !covered.iter().any(|id| id == "msg_cp"),
            "no span covers the opaque row: {covered:?}"
        );
        drop(session);

        // The control: the same history with the checkpoint replaced by an
        // ordinary row does offer a fold, so the planner is not refusing
        // everything.
        let mut plain = material(13);
        plain[0] = Row {
            id: "msg_cp".to_string(),
            raw: serde_json::json!({
                "type": "user",
                "text": format!("row 0 {}", "lorem ipsum dolor sit amet ".repeat(60)),
            }),
        };
        let dir = scratch("planner-control");
        let mut control = plain_session(dir, "ses_span", 400);
        let reply = control.sync(&plain, None, None).expect("sync");
        assert!(
            reply["fold"]["sources"].as_array().is_some_and(|s| s.len() >= 2),
            "the same history without the opaque row still offers a fold: {reply}"
        );
    }

    #[test]
    fn an_oversized_opaque_row_is_not_digested_either() {
        let dir = scratch("digest-skip");
        let mut session = plain_session(dir, "ses_skip", 100_000);
        // The only row past the digest threshold is opaque, so the digest path
        // has nothing it may take and must leave the plan alone.
        let big = "x".repeat(60_000);
        let rows = vec![
            checkpoint("msg_cp", &big),
            mystery("msg_mystery", &big),
            material(1).remove(0),
        ];
        let _ = session.sync(&rows, None, None).expect("sync");
        assert!(
            session.digest_oversized(&BTreeSet::new()).expect("plan").is_none(),
            "a digest of an opaque row would stand for text this model cannot read"
        );
    }
}

/// The floor write after a rewrite, and what a failure there answers.
///
/// `persist_floor` is called twice on a rewrite path — once in the reconcile
/// handler and once in `reproject` — and the failure is held until the session is
/// consistent again, because returning early would leave the kernel unaccounted
/// and every later sync unable to render. These tests pin that shape without a
/// fault switch: a floor handle for another store is refused by the crate itself
/// (`FloorError::ForeignStore`), which is exactly the "the write did not happen"
/// case the report describes, and the on-disk floor is untouched because the
/// write is refused before it reaches it.
#[cfg(test)]
mod floor_lag_tests {
    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("acp-oc2-floor-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch directory");
        dir
    }

    fn material(n: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(60)),
                }),
            })
            .collect()
    }

    #[test]
    fn a_rewrite_whose_floor_cannot_be_written_says_the_floor_lags() {
        let dir = scratch("rewrite");
        let rows = material(6);
        let mut session = plain_session(dir.clone(), "ses_floor", 100_000);
        session.sync(&rows, None, None).expect("first sync");

        // A handle for another store's namespace: the crate refuses every write
        // through it (`ForeignStore`), and refuses it before the file is touched, so
        // the record on disk stays exactly what a later boot will read.
        let store = session.floor.as_ref().expect("a floor handle").store();
        let foreign = FloorFile::new(&session.floor_path(), StoreId(store.0.wrapping_add(1)));
        session.floor = Some(foreign);

        // Withdrawing a row is a rewrite: reconcile invalidates the binding and the
        // floor may only advance once the state it describes is durable.
        let failure = session
            .sync(&rows[..5], None, None)
            .expect_err("a floor that could not be written is reported");
        assert_eq!(failure.kind, "floor", "{failure:?}");
        assert!(
            failure.detail.contains("the rewrite is applied and the floor lags it"),
            "the reply says the rewrite landed and the floor lags it: {}",
            failure.detail
        );

        // The next boot converges: the floor file was never corrupted, so recovery
        // reads it, the journal binds the rewritten history, and folding resumes.
        drop(session);
        let mut reopened = plain_session(dir, "ses_floor", 100_000);
        let reply = reopened.sync(&rows[..5], None, None).expect("the next boot syncs");
        assert_eq!(reply["state"], serde_json::json!("within"), "{reply}");
    }
}

/// N8: a withheld exchange must not leave the projection invalid. The daemon
/// answers an over-window tool exchange by keeping it out of the projection; the
/// shim's `applyProjection` refuses the whole projection when a lowered result is
/// stranded with no owner in `covered`. So the daemon publishes a marker entry for
/// every group it withholds: the marker names the exchange, carries a handle the
/// shipped `expand` path resolves, and is anchored on a row that stays in the
/// projection so the shim can place it.
#[cfg(test)]
mod withheld_tests {
    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir()
            .join(format!("acp-oc2-withheld-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch directory");
        dir
    }

    fn row(id: &str, raw: serde_json::Value) -> Row {
        Row { id: id.into(), raw }
    }

    /// A policy that only withholds: no merge to compete with the omission and no
    /// release gate to defer it.
    fn policy() -> config::Config {
        let mut file = shipped_policy();
        file.frontier_cap = 64;
        file.settings.nudge_growth_tokens = 0;
        file.settings.min_growth_floor = 0;
        file.settings.min_growth_ratio = settings::Ratio::ZERO;
        file.settings.tier_nudge_tokens = settings::TierThresholds { t1: 0, t2: 0, t3: 0 };
        file.settings.min_pressure_benefit_tokens = 0;
        file.settings.min_pressure_benefit_ratio = settings::Ratio::ZERO;
        file
    }

    /// One exchange whose result is most of a 400-token window, then three small
    /// rows: the exchange is worth more than half the ceiling and the tail is
    /// protected, so the only move available is to withhold it.
    fn rows() -> Vec<Row> {
        let output = "line of tool output ".repeat(100);
        vec![
            row(
                "msg_1",
                serde_json::json!({
                    "type": "assistant",
                    "content": [{ "type": "tool-call", "id": "call_1", "name": "read" }],
                }),
            ),
            row(
                "msg_2",
                serde_json::json!({
                    "type": "tool",
                    "content": [{
                        "type": "tool-result",
                        "id": "call_1",
                        "result": { "output": output },
                    }],
                }),
            ),
            row("msg_3", serde_json::json!({ "type": "user", "text": "ok" })),
            row("msg_4", serde_json::json!({ "type": "user", "text": "ok" })),
            row("msg_5", serde_json::json!({ "type": "user", "text": "ok" })),
            row("msg_6", serde_json::json!({ "type": "user", "text": "ok" })),
        ]
    }

    /// Rows of about 405 tokens each, as the economic tests size them.
    fn sized_rows(range: std::ops::Range<usize>) -> Vec<Row> {
        range
            .map(|i| row(&format!("msg_{i:03}"), serde_json::json!({
                "type": "user",
                "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(60)),
            })))
            .collect()
    }

    /// A standing fold whose own exchange is the only thing a shrunk window can withhold:
    /// the withholding takes that exchange, so the proposal is ended and its token says why.
    /// A commit of the ended token is refused with the reason, and the next sync offers a fold.
    #[test]
    fn a_standing_fold_is_ended_when_only_its_own_exchange_can_be_withheld() {
        let mut session = plain_session(scratch("ended-by-withhold"), "ses_ended_withhold", 4_000).configured(policy());
        let mut rows = sized_rows(0..7);
        rows.push(row("msg_tool_call", serde_json::json!({
            "type": "assistant",
            "content": [{ "type": "tool-call", "id": "call_p", "name": "read" }],
        })));
        rows.push(row("msg_tool_result", serde_json::json!({
            "type": "tool",
            "content": [{ "type": "tool-result", "id": "call_p", "result": { "output": "line of tool output ".repeat(60) } }],
        })));
        rows.extend(sized_rows(7..10));

        let first = session.sync(&rows, None, None).expect("the offering turn");
        assert!(first["structural"].is_null(), "under the ceiling nothing is withheld: {first}");
        let token = first["fold"]["token"].as_str().expect("a fold stands").to_string();

        // The window shrinks: the exchange now outweighs half of it, and no other row is a
        // move, so the withholding has to take a row the standing fold covers.
        session.limit = 400;
        let shrunk = session.sync(&rows, None, None).expect("the shrinking turn");
        assert_eq!(shrunk["structural"]["kind"], "omit", "{shrunk}");
        let ended = &shrunk["structural"]["ended_proposal"];
        assert_eq!(ended["token"], serde_json::Value::from(token.clone()), "the reply names the ended token: {shrunk}");
        let reason = ended["reason"].as_str().expect("the reply gives a reason");

        let refused = session.commit("a summary of the rows", &token).expect_err("an ended proposal is refused");
        assert_eq!(refused.kind, "proposal_ended", "{refused:?}");
        assert_eq!(refused.detail, reason, "the refusal names the same reason: {refused:?}");

        assert!(shrunk["fold"].is_object(), "the next sync offers a new fold: {shrunk}");
        assert_ne!(shrunk["fold"]["token"], serde_json::Value::from(token), "and it is a new proposal");
    }

    /// A reset starts a new history with the same number of rows. The retired history
    /// withheld its exchange at rows 1 and 2, and the replacement has ordinary rows at
    /// those positions: every replacement row must be visible, straight after the reset
    /// and after the session is reopened.
    #[test]
    fn a_reset_forgets_the_withholding_of_the_retired_history() {
        let dir = scratch("reset-withheld");
        let mut session = plain_session(dir.clone(), "ses_reset_withheld", 400).configured(policy());
        let before = session.sync(&rows(), None, None).expect("the withholding turn");
        assert_eq!(before["structural"]["kind"], "omit", "{before}");

        let replacement: Vec<Row> = (1..=6)
            .map(|i| row(&format!("msg_{i}"), serde_json::json!({ "type": "user", "text": format!("replacement row {i}") })))
            .collect();
        session.reset(&replacement).expect("reset");
        session.limit = 100_000;
        let after = session.sync(&replacement, None, None).expect("the sync after the reset");
        assert_all_visible(&after, &replacement);

        drop(session);
        let mut reopened = plain_session(dir.clone(), "ses_reset_withheld", 100_000).configured(policy());
        let again = reopened.sync(&replacement, None, None).expect("the reopened sync");
        assert_all_visible(&again, &replacement);
    }

    fn assert_all_visible(reply: &serde_json::Value, rows: &[Row]) {
        let visible: Vec<String> = reply["projection"]
            .as_array()
            .cloned()
            .unwrap_or_default()
            .iter()
            .filter(|entry| entry["kind"] == "message")
            .filter_map(|entry| entry["id"].as_str().map(str::to_string))
            .collect();
        for row in rows {
            assert!(visible.contains(&row.id), "replacement row {} is not in the projection: {reply}", row.id);
        }
    }

    /// A withheld row is not a live search hit, and its handle still expands to its bytes.
    #[test]
    fn a_withheld_row_is_not_a_live_hit_but_expands_by_its_handle() {
        let mut session = plain_session(scratch("withheld-search"), "ses_withheld_search", 400).configured(policy());
        let reply = session.sync(&rows(), None, None).expect("the withholding turn");
        assert_eq!(reply["structural"]["kind"], "omit", "{reply}");

        let found = session
            .search(&serde_json::json!({"query": "line of tool output", "max_results": 50}))
            .expect("live search answers");
        let handles: Vec<String> = found["matches"]
            .as_array()
            .expect("matches")
            .iter()
            .map(|entry| entry["handle"].as_str().unwrap_or_default().to_string())
            .collect();
        assert!(!handles.contains(&"row:2".to_string()), "a withheld row is not a live hit: {handles:?}");

        let answer = session
            .expand(&serde_json::json!({"handle": "row:2", "depth": "full", "max_tokens": 100_000}))
            .expect("expand answers the withheld row's handle");
        assert!(!answer["items"].as_array().cloned().unwrap_or_default().is_empty(), "the bytes are still stored: {answer}");
    }

    #[test]
    fn a_withheld_exchange_leaves_a_marker_the_projection_can_use() {
        let mut session = plain_session(scratch("marker"), "ses_withheld", 400)
            .configured(policy());
        let reply = session.sync(&rows(), None, None).expect("the withholding turn");
        assert_eq!(
            reply["structural"]["kind"], "omit",
            "an exchange worth most of the window is withheld: {reply}"
        );

        let projection = reply["projection"].as_array().cloned().unwrap_or_default();
        let marker = projection
            .iter()
            .find(|entry| entry["kind"] == "marker")
            .unwrap_or_else(|| panic!("a withheld exchange leaves a marker: {reply}"));

        // The marker carries a handle the shipped expand path resolves, and says
        // plainly that the rows are retained rather than reconstructable from it.
        let text = marker["text"].as_str().expect("a marker states its fact");
        assert!(
            text.contains("expand(row:1)"),
            "the marker names the handle the daemon answers: {text}"
        );
        assert!(
            text.contains("kept, not discarded"),
            "the marker distinguishes withheld-and-retained from reconstruction: {text}"
        );

        // `covers` names every withheld row, and none of them is left in the
        // projection as a message entry — that is what drops the lowered results
        // whose owner the marker covers.
        let covers: Vec<String> = marker["covers"]
            .as_array()
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .filter_map(|id| id.as_str().map(str::to_string))
            .collect();
        assert_eq!(covers, vec!["msg_1".to_string(), "msg_2".to_string()], "the withheld group is stated whole");
        let messages: Vec<String> = projection
            .iter()
            .filter(|entry| entry["kind"] == "message")
            .filter_map(|entry| entry["id"].as_str().map(str::to_string))
            .collect();
        for covered in &covers {
            assert!(
                !messages.contains(covered),
                "a covered row is not also a message entry: {reply}"
            );
        }

        // `at` is a row that stays in the projection: the first retained row after
        // the exchange. The shim anchors the marker there and refuses the projection
        // if the anchor is absent or ambiguous.
        assert_eq!(
            marker["at"].as_str(),
            Some("msg_3"),
            "the marker is anchored on the first retained row after the exchange: {reply}"
        );
        assert_eq!(
            messages.iter().filter(|id| *id == "msg_3").count(),
            1,
            "the anchor names exactly one position: {reply}"
        );

        // The handle resolves to the retained bytes, not to a promise.
        let answer = session
            .expand(&serde_json::json!({
                "handle": "row:1",
                "depth": "full",
                "max_tokens": 100_000,
            }))
            .expect("expand answers the marker's handle");
        let items = answer["items"].as_array().cloned().unwrap_or_default();
        assert!(
            !items.is_empty(),
            "the withheld exchange is still stored and readable: {answer}"
        );

        // And the report keeps its guard: a real summary may not cover a row the
        // daemon is withholding.
        assert!(
            projection
                .iter()
                .filter(|entry| entry["kind"] == "summary")
                .all(|entry| {
                    let covers: Vec<&str> = entry["covers"]
                        .as_array()
                        .map(|list| list.iter().filter_map(|id| id.as_str()).collect())
                        .unwrap_or_default();
                    !covers.iter().any(|id| id == &"msg_1" || id == &"msg_2")
                }),
            "no summary covers a withheld row: {reply}"
        );
    }
}

/// A lowered tool result arrives on its own message with no host id of its own.
/// It is exactly the shape the shim's `rowsOf(messages)` sends, and it is the half
/// of an exchange that costs the tokens — so a fold that names the call and stands
/// over the answer has to be offered, not declined as unprofitable.
#[cfg(test)]
mod idless_tests {
    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("acp-oc2-idless-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch directory");
        dir
    }

    fn row(id: &str, raw: serde_json::Value) -> Row {
        Row { id: id.into(), raw }
    }

    /// The shipped gates with no growth or tier deferral, so the benefit floor is
    /// the only thing that can decline the fold under test.
    fn policy() -> config::Config {
        let mut file = shipped_policy();
        file.frontier_cap = 64;
        file.settings.nudge_growth_tokens = 0;
        file.settings.min_growth_floor = 0;
        file.settings.min_growth_ratio = settings::Ratio::ZERO;
        file.settings.tier_nudge_tokens = settings::TierThresholds { t1: 0, t2: 0, t3: 0 };
        file
    }

    /// The separate-tool-row shape: an assistant row that states the call, then an
    /// id-less tool row that carries 40 000 characters of output.
    fn rows() -> Vec<Row> {
        let mut rows = Vec::new();
        for at in 0..6 {
            rows.push(row(
                &format!("msg_{at:03}"),
                serde_json::json!({
                    "type": "user",
                    "text": format!("round {at} ") + &"lorem ipsum dolor sit amet ".repeat(12),
                }),
            ));
        }
        rows.push(row(
            "msg_006",
            serde_json::json!({
                "type": "assistant",
                "content": [{ "type": "tool-call", "id": "call_1", "name": "read" }],
            }),
        ));
        rows.push(row(
            "",
            serde_json::json!({
                "type": "tool",
                "content": [{
                    "type": "tool-result",
                    "id": "call_1",
                    "result": { "output": "the isthmus was checked against ".repeat(1300) },
                }],
            }),
        ));
        for at in 7..10 {
            rows.push(row(
                &format!("msg_{at:03}"),
                serde_json::json!({
                    "type": "user",
                    "text": format!("after {at} ") + &"lorem ipsum dolor sit amet ".repeat(12),
                }),
            ));
        }
        rows
    }

    /// The separate-tool-row shape: the id-less answer is a wall. The caller
    /// carries a row it cannot name verbatim, so a fold that stood over it would
    /// leave its text in the request *and* inside the checkpoint
    /// (`checks/projection.ts` section 8, R3's "dispatched verbatim and also inside
    /// a checkpoint"). Before the conservative repair the planner named the row
    /// `row:<seq>` and covered it; the span must now stop in front of it, and the
    /// reply must never mention it.
    #[test]
    fn a_fold_never_stands_over_a_lowered_tool_result_that_carries_no_host_id() {
        let dir = scratch("fold");
        let mut session = plain_session(dir, "ses_idless", 3_000).configured(policy());
        let first = session.sync(&rows(), None, None).expect("the first sync answers");

        let order: Vec<String> = rows().iter().map(|row| row.id.clone()).collect();
        let barrier = order.iter().position(|id| id.is_empty()).expect("the fixture has an id-less row");
        let sources: Vec<String> = first["fold"]["sources"]
            .as_array()
            .map(|list| list.iter().filter_map(|s| s.as_str()).map(str::to_string).collect())
            .unwrap_or_default();
        assert!(
            sources.iter().all(|source| !source.is_empty() && !source.starts_with("row:")),
            "a fold never names a row the caller cannot address: {sources:?}"
        );
        assert!(
            !sources.iter().any(|source| source == &order[barrier]),
            "the fold stopped in front of the id-less row: {sources:?}"
        );
        if !sources.is_empty() {
            let places: Vec<usize> = sources
                .iter()
                .map(|source| order.iter().position(|id| id == source).expect("a source is a row"))
                .collect();
            assert!(
                places.windows(2).all(|pair| pair[1] == pair[0] + 1),
                "the span is one contiguous run: {sources:?}"
            );
            assert!(places.iter().all(|place| *place < barrier), "the span stays before the barrier: {sources:?}");
        }
        assert_eq!(first["terminal"], serde_json::Value::Null, "a proposal is not a terminal: {first}");
        let keep = first["keep"].as_array().cloned().unwrap_or_default();
        let drop = first["drop"].as_array().cloned().unwrap_or_default();
        assert!(
            !keep.iter().any(|entry| entry.as_str() == Some("")) && !drop.iter().any(|entry| entry.as_str() == Some("")),
            "the diagnostics do not decide about the unnamed row: {first}"
        );
    }

    /// A horizon whose band sits far below the target still has work to do: with a
    /// 1M window at a tenth of the target the projection is inside `target_tokens`
    /// (`state: "within"`) and over the band, and the reply used to be a terminal
    /// with no proposal at all. A within state is not a statement that nothing is
    /// foldable.
    fn horizon_policy() -> config::Config {
        let mut file = policy();
        file.settings.max_context_pressure = settings::Ratio::new(1, 10);
        file.settings.min_pressure_benefit_ratio = settings::Ratio::ZERO;
        file
    }

    /// The live horizon shape: a handful of small rounds, then one assistant row that
    /// states a tool call and an id-less tool row carrying the answer, then a few small
    /// rounds. The exchange cannot be withheld (an id-less member is not nameable) and
    /// cannot be digested (its call is still open), so a span is the only move, and
    /// before the repair that span was not allowed to cross the id-less row.
    fn horizon_rows() -> Vec<Row> {
        let mut rows = Vec::new();
        for at in 0..6 {
            rows.push(row(
                &format!("msg_{at:03}"),
                serde_json::json!({
                    "type": "user",
                    "text": format!("reading {at} ") + &"lorem ipsum dolor sit amet ".repeat(12),
                }),
            ));
        }
        rows.push(row(
            "msg_006",
            serde_json::json!({
                "type": "assistant",
                "content": [{ "type": "tool-call", "id": "call_h", "name": "read" }],
            }),
        ));
        rows.push(row(
            "",
            serde_json::json!({
                "type": "tool",
                "content": [{
                    "type": "tool-result",
                    "id": "call_h",
                    "result": { "output": "the horizon was measured against ".repeat(16_000) },
                }],
            }),
        ));
        for at in 7..11 {
            rows.push(row(
                &format!("msg_{at:03}"),
                serde_json::json!({
                    "type": "user",
                    "text": format!("after {at} ") + &"lorem ipsum dolor sit amet ".repeat(12),
                }),
            ));
        }
        rows
    }

    /// The live case with the wiring the shim now uses: it sends the pressure
    /// target — `max_context_pressure × admission`, 102 774 of a 1 048 576-token
    /// window — as `target_tokens`. A projection over that number has work to do,
    /// and the reply used to be a terminal with no proposal at all.
    #[test]
    fn a_projection_over_the_pressure_target_still_offers_a_fold() {
        let dir = scratch("horizon");
        let mut session = plain_session(dir, "ses_horizon", 102_774).configured(horizon_policy());
        let reply = session.sync(&horizon_rows(), None, None).expect("the first sync answers");

        let tokens = reply["tokens"].as_u64().expect("the reply states the projection size");
        assert!(
            tokens > 102_774,
            "the fixture is meant to sit over the pressure target the shim sends: {tokens}"
        );
        assert_eq!(
            reply["state"], "over",
            "the projection is over the target the caller stated, and `state` says so: {reply}"
        );
        assert!(
            tokens > session.ceiling_tokens(),
            "the projection is over the tenth-of-target band, so there is work: {tokens} vs ceiling {}",
            session.ceiling_tokens()
        );
        assert!(
            reply["fold"].is_object(),
            "an over-target projection offers the fold it can make: {reply}"
        );
        assert_eq!(reply["terminal"], serde_json::Value::Null, "a proposal is not a terminal: {reply}");
    }
}

#[cfg(test)]
mod pressure_tests {
    //! `O2` convergence to the target the caller states.
    //!
    //! The shim now sends the pressure target — `max_context_pressure × admission`
    //! — as `target_tokens`, so the daemon is asked to leave the projection at or
    //! under `target_tokens`, not at `max_context_pressure × target_tokens`. These
    //! tests drive the same sync/commit loop a shim drives and read where the
    //! projection actually stops.

    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("acp-oc2-pressure-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("scratch dir");
        dir
    }

    /// The shipped policy with the live session's band: `max_context_pressure 0.1`.
    fn banded() -> crate::config::Config {
        let mut file = shipped_policy();
        file.settings.max_context_pressure = settings::Ratio::new(1, 10);
        file
    }

    fn material(n: usize, width: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(width)),
                }),
            })
            .collect()
    }

    /// A history already inside the target is left alone.
    ///
    /// This is the negative control for the old rule: the daemon used to fold
    /// whenever the projection was over `max_context_pressure × target_tokens`,
    /// so a caller that stated the pressure target itself had the band applied a
    /// second time and four model calls spent on a projection that already fitted
    /// the number it gave.
    #[test]
    fn a_history_inside_the_target_is_not_folded() {
        let dir = scratch("inside-target");
        let mut session = Session::new(dir, "ses_inside_target", 102_774, banded());
        // 150 rows of sixty units sits under three quarters of the target, which is
        // where this policy starts folding. The old rule — the band applied to a
        // target that already contained it, a tenth of a tenth — folded this same
        // history four times down to 10 735.
        let reply = session.sync(&material(150, 60), None, None).expect("sync");
        let tokens = reply["tokens"].as_u64().expect("tokens");
        assert!(
            tokens <= 102_774,
            "the fixture is meant to sit inside the target: {tokens}"
        );
        assert!(
            tokens <= session.fold_start(),
            "and under the point this policy starts folding from: {tokens} against {}",
            session.fold_start()
        );
        assert!(
            reply["fold"].is_null(),
            "a projection under the fold start is not folded, whatever the band says: {reply}"
        );
        assert_eq!(
            reply["terminal"]["kind"], "within",
            "and it is reported as within, the same verdict `state` gives: {reply}"
        );
    }

    /// What the live session looks like when the shim hands over its pressure
    /// target: a history well over that number, and a summariser that writes the
    /// largest summary the proposal allows.
    #[test]
    fn a_lower_target_is_pursued_until_the_projection_fits_it() {
        let dir = scratch("lower-target");
        let mut session = Session::new(dir, "ses_lower_target", 102_774, banded());
        let rows = material(200, 200);
        let mut folds = 0;
        let mut floor_hit = false;
        let mut trail = Vec::new();
        let mut last = 0;
        for _ in 0..12 {
            let reply = session.sync(&rows, None, None).expect("sync");
            last = reply["tokens"].as_u64().unwrap_or(0);
            trail.push(format!(
                "sync tokens={last} fold={} sources={} bound={} terminal={}",
                reply["fold"].is_object(),
                reply["fold"]["sources"].as_array().map(|s| s.len()).unwrap_or(0),
                reply["fold"]["bound_tokens"],
                reply["terminal"]
            ));
            let Some(fold) = reply["fold"].as_object() else {
                let kind = reply["terminal"]["kind"].as_str().unwrap_or("none");
                let reason = reply["terminal"]["certificate"]["reason"].as_str().unwrap_or("");
                assert!(
                    kind == "within" || (kind == "irreducible" && reason.contains("protected")),
                    "the daemon stopped at {last} tokens over the 102774-token target with no named structural floor: kind={kind} reason={reason:?}"
                );
                floor_hit = kind == "irreducible";
                break;
            };
            let bound = fold["bound_tokens"].as_u64().unwrap_or(1);
            let token = fold["token"].as_str().expect("token").to_string();
            let summary = "d".repeat((bound * 4) as usize);
            let committed = session.commit(&summary, &token).expect("commit");
            last = committed["tokens"].as_u64().unwrap_or(last);
            trail.push(format!("commit tokens={last}"));
            assert!(
                last >= 22_048,
                "a fold left the projection below the protected floor (20 000 recent + 2 x 1 024 output floor): {last} tokens after {folds} fold(s)"
            );
            folds += 1;
        }
        assert!(
            last <= 102_774 || floor_hit,
            "the projection never came under the target it was given: {last} > 102774 after {folds} fold(s) with no structural floor: {trail:#?}"
        );
        assert!(
            folds >= 1,
            "a history of {} tokens had to be folded to reach a 102774-token target: {trail:#?}",
            // The first line records the projection before any fold.
            trail.first().cloned().unwrap_or_default()
        );
    }

    /// The shape the live session had: tool reads, each an assistant call row and
    /// an id-less result row, repeated until the history is well over the target.
    fn exchanges(rounds: usize, output: usize) -> Vec<Row> {
        let mut rows = Vec::new();
        for i in 0..rounds {
            rows.push(Row {
                id: format!("msg_{i:03}u"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("round {i} {}", "read the file again ".repeat(40)),
                }),
            });
            rows.push(Row {
                id: format!("msg_{i:03}a"),
                raw: serde_json::json!({
                    "type": "assistant",
                    "content": [{ "type": "tool-call", "id": format!("call_{i}"), "name": "read" }],
                }),
            });
            rows.push(Row {
                id: String::new(),
                raw: serde_json::json!({
                    "type": "tool",
                    "content": [{
                        "type": "tool-result",
                        "id": format!("call_{i}"),
                        "result": { "output": "the horizon was measured against ".repeat(output) },
                    }],
                }),
            });
        }
        rows
    }

    /// The live shape: reads keep arriving while the shim folds what the daemon
    /// offers. Each round adds ten tool reads and then folds up to
    /// `max_folds_per_turn` times, exactly as the shim's loop does.
    #[test]
    fn repeated_reads_stay_under_a_lowered_target() {
        let dir = scratch("rounds");
        let mut session = Session::new(dir, "ses_rounds", 102_774, banded());
        let mut rows: Vec<Row> = Vec::new();
        let mut trail = Vec::new();
        for round in 0..12 {
            let base = round * 10;
            for i in base..base + 10 {
                rows.push(Row {
                    id: format!("msg_{i:04}u"),
                    raw: serde_json::json!({
                        "type": "user",
                        "text": format!("round {i} {}", "read the file again ".repeat(40)),
                    }),
                });
                rows.push(Row {
                    id: format!("msg_{i:04}a"),
                    raw: serde_json::json!({
                        "type": "assistant",
                        "content": [{ "type": "tool-call", "id": format!("call_{i}"), "name": "read" }],
                    }),
                });
                rows.push(Row {
                    id: String::new(),
                    raw: serde_json::json!({
                        "type": "tool",
                        "content": [{
                            "type": "tool-result",
                            "id": format!("call_{i}"),
                            "result": { "output": "the horizon was measured against ".repeat(400) },
                        }],
                    }),
                });
            }
            let mut folds = 0;
            let mut tokens = 0;
            let mut floor_hit = false;
            for _ in 0..8 {
                let reply = session.sync(&rows, None, None).expect("sync");
                tokens = reply["tokens"].as_u64().unwrap_or(0);
                let Some(fold) = reply["fold"].as_object() else {
                    let kind = reply["terminal"]["kind"].as_str().unwrap_or("none");
                    let reason = reply["terminal"]["certificate"]["reason"].as_str().unwrap_or("");
                    assert!(
                        kind == "within" || (kind == "irreducible" && reason.contains("protected")),
                        "round {round} stopped at {tokens} tokens over the 102774-token target with no named structural floor: kind={kind} reason={reason:?}"
                    );
                    floor_hit = true;
                    break;
                };
                let bound = fold["bound_tokens"].as_u64().unwrap_or(1);
                let token = fold["token"].as_str().expect("token").to_string();
                let summary = "d".repeat((bound * 4) as usize);
                let committed = session.commit(&summary, &token).expect("commit");
                tokens = committed["tokens"].as_u64().unwrap_or(tokens);
                folds += 1;
            }
            trail.push(format!("round {round}: folds={folds} tokens={tokens}"));
            assert!(
                tokens <= 102_774 || floor_hit,
                "the projection stayed over the target it was given: {trail:#?}"
            );
        }
    }

    #[test]
    fn a_lower_target_is_pursued_through_tool_reads() {
        let dir = scratch("tool-reads");
        let mut session = Session::new(dir, "ses_tool_reads", 102_774, banded());
        let rows = exchanges(40, 400);
        let mut folds = 0;
        let mut floor_hit = false;
        let mut trail = Vec::new();
        let mut last = 0;
        for _ in 0..12 {
            let reply = session.sync(&rows, None, None).expect("sync");
            last = reply["tokens"].as_u64().unwrap_or(0);
            trail.push(format!(
                "sync tokens={last} fold={} sources={} bound={} terminal={}",
                reply["fold"].is_object(),
                reply["fold"]["sources"].as_array().map(|s| s.len()).unwrap_or(0),
                reply["fold"]["bound_tokens"],
                reply["terminal"]
            ));
            let Some(fold) = reply["fold"].as_object() else {
                let kind = reply["terminal"]["kind"].as_str().unwrap_or("none");
                let reason = reply["terminal"]["certificate"]["reason"].as_str().unwrap_or("");
                assert!(
                    kind == "irreducible" && reason.contains("protected"),
                    "the daemon stopped at {last} tokens over the 102774-token target with no named structural floor: kind={kind} reason={reason:?} {trail:#?}"
                );
                floor_hit = true;
                break;
            };
            let bound = fold["bound_tokens"].as_u64().unwrap_or(1);
            let token = fold["token"].as_str().expect("token").to_string();
            let summary = "d".repeat((bound * 4) as usize);
            let committed = session.commit(&summary, &token).expect("commit");
            last = committed["tokens"].as_u64().unwrap_or(last);
            trail.push(format!("commit tokens={last}"));
            folds += 1;
        }
        assert!(
            last <= 102_774 || floor_hit,
            "the projection never came under the target it was given: {last} > 102774 after {folds} fold(s) with no structural floor: {trail:#?}"
        );
    }
}

// A batched fold commits several checkpoints in one proposal.
//
// The batched policy asks for one summary per unit and commits them as a single
// `ops: Vec<Op>` proposal with one `FoldRange` per unit (see `cut_span` and
// `Unit`). Three properties carry the policy, and none of them is visible from
// the plan: the op set is all-or-nothing, each unit's rows are gathered into the
// block of its *own* op (`Disposition::cover` is an index into this proposal's
// block-producing ops, in order), and the cut points are pure functions of the
// rows, so a restart or a rewrite reproduces them instead of shifting them.
//
// These tests drive the same kernel calls the daemon makes, so they measure the
// kernel's answer rather than the planner's intention.

#[cfg(test)]
mod batch_tests {
    use super::*;
    use folder_core::kernel::FoldRange;

    fn history_of(rows: Vec<Row>) -> History {
        match build_history(&rows) {
            Ok(history) => history,
            Err(error) => panic!("a fresh history accepts its first batch: {} {}", error.kind, error.detail),
        }
    }

    fn user(i: usize) -> Row {
        Row {
            id: format!("msg_{i:03}"),
            raw: serde_json::json!({
                "type": "user",
                "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(12)),
            }),
        }
    }

    fn plain(n: usize) -> Vec<Row> {
        (0..n).map(user).collect()
    }

    /// A split exchange: the call row and the result row that answers it, which
    /// `tool_groups` makes one atomic group.
    fn exchange(at: usize) -> (Row, Row) {
        let call = format!("call_{at:03}");
        let ask = Row {
            id: format!("msg_{at:03}"),
            raw: serde_json::json!({"type": "assistant", "content": [{"type": "tool-call", "id": call, "name": "read"}]}),
        };
        let answer = Row {
            id: format!("msg_{:03}", at + 1),
            raw: serde_json::json!({"type": "tool", "content": [{"type": "tool-result", "id": call, "result": {"output": "x"}}]}),
        };
        (ask, answer)
    }

    /// A history whose rows `at` and `at + 1` are the two halves of one exchange.
    fn with_exchange(n: usize, at: usize) -> Vec<Row> {
        let mut rows = plain(n);
        let (ask, answer) = exchange(at);
        rows[at] = ask;
        rows[at + 1] = answer;
        rows
    }

    #[test]
    fn a_skewed_batch_never_asks_for_more_than_the_shared_cap() {
        // One unit carries almost all the tokens and four carry so few that their
        // proportional share rounds to nothing. The floor that keeps every section
        // answerable is what used to push the sum past the ask the prompt states:
        // 9 + 1 + 1 + 1 + 1 is 13 tokens asked out of a stated 10.
        let ceilings = [4_000, 4_000, 4_000, 4_000];
        let asks = share_asks(&[1_000, 10, 10, 10], &ceilings, 10);
        assert_eq!(asks.iter().sum::<u64>(), 10, "the parts add up to the shared ask: {asks:?}");
        assert_eq!(asks, vec![7, 1, 1, 1], "the surplus comes off the largest ask: {asks:?}");
        // No unit is ever asked for more than a fold of its own rows could write,
        // and the remainder still lands on exactly the shared ask.
        let tight = share_asks(&[900, 300, 300], &[700, 100, 50], 1_000);
        assert_eq!(tight, vec![700, 100, 50], "ceilings bind before the cap does: {tight:?}");
        let flat = share_asks(&[5, 5, 5], &[1_000, 1_000, 1_000], 3);
        assert_eq!(flat, vec![1, 1, 1], "a cap equal to the unit count asks one each: {flat:?}");
        let empty = share_asks(&[0, 0], &[1_000, 1_000], 7);
        assert_eq!(empty.iter().sum::<u64>(), 7, "rows with no size still split the ask: {empty:?}");
    }

    /// The kernel refuses overlapping ranges but permits a gap, so nothing below this
    /// daemon refuses a batch whose units do not partition the span. That makes the
    /// check local, and it has to hold in a release build: a unit that drops a row or
    /// names one twice would commit something the prompt did not describe.
    #[test]
    fn a_batch_whose_units_do_not_partition_the_span_is_a_defect() {
        let span = Span { covered: vec![MsgId(1), MsgId(2), MsgId(3), MsgId(4)] };
        let unit = |covered: Vec<MsgId>| Unit { covered, replaced: 0, bound: 0, target: 1 };
        let exact = vec![unit(vec![MsgId(1), MsgId(2)]), unit(vec![MsgId(3), MsgId(4)])];
        assert!(partition_defect(&exact, &span).is_none(), "two units that split the span are fine");
        let short = vec![unit(vec![MsgId(1), MsgId(2)]), unit(vec![MsgId(3)])];
        assert!(
            partition_defect(&short, &span)
                .expect("a unit that leaves a row out is a defect")
                .contains("exactly once each"),
            "the refusal names the row that would not be folded"
        );
        let twice = vec![unit(vec![MsgId(1), MsgId(2)]), unit(vec![MsgId(2), MsgId(3), MsgId(4)])];
        assert!(
            partition_defect(&twice, &span)
                .expect("a row named by two units is a defect")
                .contains("twice"),
            "a duplicate covers the same bytes twice, so the set check alone would pass it"
        );
    }

    #[test]
    fn a_cut_reaches_the_next_turn_within_twice_the_target() {
        // The target is reached on the second row, and the next turn boundary is two
        // rows further on, past the two halves of one exchange. The unit ends there,
        // on the row that completes the exchange, and not on the row that reached the
        // target: a unit is a run of exchanges, and the boundary a reader would name
        // is the turn that follows it.
        let mut bench = Bench::new("cut-reaches", with_exchange(6, 2));
        let view = bench.host.kernel.issue_render_view(&bench.host.history).expect("render view");
        let ids = bench.ids();
        let span = Span { covered: ids.clone() };
        let reached = covered_replaces(&view, &ids[..=1], false);
        let cuts = cut_span(&bench.host, &view, &span, reached, false);
        assert_eq!(cuts.len(), 2, "the unit the cut makes, and the tail it leaves");
        assert_eq!(
            cuts[0].covered.len(),
            4,
            "the unit ends past the exchange, on the turn boundary, not on the row that reached the target"
        );
        assert!(
            !starts_unit(&bench.host, ids[3]),
            "the row it ends on completes an exchange and begins nothing"
        );
        assert!(starts_unit(&bench.host, ids[4]), "the next row begins a turn");
        // The same shape with one coarse exchange: the turn boundary now lies further
        // than twice the target, so the unit ends on the boundary that reached the
        // target — the ceiling the policy promises, and no cut reaches past it.
        let mut coarse = with_exchange(6, 2);
        coarse[3] = Row {
            id: "msg_003".to_string(),
            raw: serde_json::json!({
                "type": "tool",
                "content": [{
                    "type": "tool-result",
                    "id": "call_002",
                    "result": {"output": "lorem ipsum dolor sit amet ".repeat(90)},
                }],
            }),
        };
        let mut bench = Bench::new("cut-coarse", coarse);
        let view = bench.host.kernel.issue_render_view(&bench.host.history).expect("render view");
        let ids = bench.ids();
        let span = Span { covered: ids.clone() };
        let reached = covered_replaces(&view, &ids[..=1], false);
        let cuts = cut_span(&bench.host, &view, &span, reached, false);
        assert_eq!(
            cuts[0].covered.len(),
            2,
            "twice the target is the limit when the rows are that coarse"
        );
        assert!(!starts_unit(&bench.host, ids[2]), "the cut had to end mid-turn");
    }

    struct Bench {
        host: DurableHost,
        dir: PathBuf,
        next: u64,
    }

    impl Bench {
        fn new(tag: &str, rows: Vec<Row>) -> Bench {
            let dir = std::env::temp_dir().join(format!("acp-oc2-batch-{tag}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).expect("scratch directory");
            let host = DurableHost::bootstrap(&dir.join("journal"), StoreId(0), history_of(rows), Incarnation(1))
                .expect("bootstrap");
            Bench { host, dir, next: 1 }
        }

        fn view(&mut self) -> ViewId {
            self.host.kernel.issue_view(&self.host.history).expect("view")
        }

        fn reference(&self, view: ViewId, index: usize) -> MsgRef {
            self.host.kernel.view(view).expect("view").msg_ref_at(index).expect("row is rendered")
        }

        /// The range a unit stands for: rows `from .. to`, as the daemon builds it
        /// from that unit's first and last covered row.
        fn range(&self, view: ViewId, from: usize, to: usize) -> FoldRange {
            FoldRange {
                start: RangePoint::Msg(self.reference(view, from)),
                end: RangePoint::Msg(self.reference(view, to - 1)),
            }
        }

        fn ids(&self) -> Vec<MsgId> {
            self.host.history.items().iter().map(|message| message.id).collect()
        }

        /// Dispositions that hand each covered row to the op its owner names.
        fn dispositions(&self, owners: &HashMap<MsgId, usize>) -> Vec<Disposition> {
            self.host
                .history
                .items()
                .iter()
                .map(|message| match owners.get(&message.id) {
                    Some(index) => Disposition::cover(message.id, *index),
                    None => Disposition::carry(message.id),
                })
                .collect()
        }

        fn attempt(&mut self, view: ViewId, ops: Vec<Op>, dispositions: Vec<Disposition>) -> Result<Vec<BlockId>, String> {
            let proposal = ProposalId(self.next);
            self.next += 1;
            let prepared = self
                .host
                .kernel
                .prepare(&self.host.history, ProposalDef { id: proposal, base_view: view, ops, dispositions })
                .map_err(|error| format!("prepare: {error:?}"))?;
            match self.host.accept(&prepared).map_err(|error| format!("accept: {error:?}"))? {
                (AcceptOutcome::Committed { blocks, .. }, _) => Ok(blocks),
                (other, _) => Err(format!("not a commit: {other:?}")),
            }
        }

        fn sources(&self, block: BlockId) -> Vec<MsgId> {
            self.host
                .kernel
                .state()
                .blocks
                .get(&block)
                .expect("the block was committed")
                .sources
                .iter()
                .map(|source| source.id)
                .collect()
        }

        /// Which block, if any, the kernel says stands for each covered row.
        fn cover(&self) -> BTreeMap<MsgId, BlockId> {
            self.host
                .kernel
                .state()
                .accounting
                .iter()
                .filter_map(|(message, accounted)| accounted.cover.map(|block| (*message, block)))
                .collect()
        }

        fn standing(&self) -> usize {
            self.host.kernel.state().blocks.values().filter(|block| block.is_active()).count()
        }

        fn drop_dir(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }

    /// The positive case: two contiguous, non-overlapping ranges in one proposal
    /// become two blocks, each standing for its own rows, in one transaction.
    #[test]
    fn a_batch_of_two_ranges_commits_as_two_blocks() {
        let mut bench = Bench::new("two-ranges", plain(6));
        let view = bench.view();
        let ids = bench.ids();
        let ops = vec![
            Op::FoldRange {
                range: bench.range(view, 0, 3),
                children: Vec::new(),
                summary: "the first unit".to_string(),
                tier: LEAF_TIER,
            },
            Op::FoldRange {
                range: bench.range(view, 3, 5),
                children: Vec::new(),
                summary: "the second unit".to_string(),
                tier: LEAF_TIER,
            },
        ];
        let owners: HashMap<MsgId, usize> =
            HashMap::from([(ids[0], 0), (ids[1], 0), (ids[2], 0), (ids[3], 1), (ids[4], 1)]);
        let dispositions = bench.dispositions(&owners);
        let blocks = bench.attempt(view, ops, dispositions).expect("two contiguous ranges are one valid proposal");

        assert_eq!(blocks.len(), 2, "one block per unit, committed by one proposal");
        assert_eq!(bench.sources(blocks[0]), ids[0..3].to_vec(), "the first block stands for the first unit's rows");
        assert_eq!(bench.sources(blocks[1]), ids[3..5].to_vec(), "the second block stands for the second unit's rows");

        let cover = bench.cover();
        for id in &ids[0..3] {
            assert_eq!(cover.get(id), Some(&blocks[0]), "row {id:?} belongs to the first unit");
        }
        for id in &ids[3..5] {
            assert_eq!(cover.get(id), Some(&blocks[1]), "row {id:?} belongs to the second unit");
        }
        assert!(!cover.contains_key(&ids[5]), "a row neither unit covered stays in the projection");
        assert_eq!(bench.standing(), 2);
        bench.drop_dir();
    }

    /// The discriminating control: the same proposal with every covered row
    /// saying `cover(.., 0)` — the index a single-op fold always used — must not
    /// produce two units that each stand for their own rows. Either the kernel
    /// refuses it, or it gathers the later unit's rows into the first block.
    ///
    /// Without this, `a_batch_of_two_ranges_commits_as_two_blocks` would pass for
    /// the wrong reason: it would prove that a batch commits, not that the cover
    /// index is what keeps the units apart.
    #[test]
    fn the_frozen_cover_index_cannot_keep_two_units_apart() {
        let mut bench = Bench::new("frozen-index", plain(6));
        let view = bench.view();
        let ids = bench.ids();
        let ops = vec![
            Op::FoldRange {
                range: bench.range(view, 0, 3),
                children: Vec::new(),
                summary: "the first unit".to_string(),
                tier: LEAF_TIER,
            },
            Op::FoldRange {
                range: bench.range(view, 3, 5),
                children: Vec::new(),
                summary: "the second unit".to_string(),
                tier: LEAF_TIER,
            },
        ];
        let frozen: HashMap<MsgId, usize> = ids[0..5].iter().map(|id| (*id, 0)).collect();
        let dispositions = bench.dispositions(&frozen);
        match bench.attempt(view, ops, dispositions) {
            Err(why) => assert!(
                why.contains("prepare: Range"),
                "the frozen index was refused, but not by the range rule: {why}"
            ),
            Ok(blocks) => {
                let first: BTreeSet<MsgId> = bench.sources(blocks[0]).into_iter().collect();
                assert!(
                    first.contains(&ids[3]) || first.contains(&ids[4]),
                    "the frozen index put the second unit's rows in the first block instead of refusing: {first:?}"
                );
            }
        }
        bench.drop_dir();
    }

    /// A batch whose ranges overlap is refused whole: the kernel commits nothing,
    /// so a proposal that could not be committed leaves no half-summarised rows.
    #[test]
    fn an_overlapping_batch_commits_nothing() {
        let mut bench = Bench::new("overlap", plain(6));
        let view = bench.view();
        let ids = bench.ids();
        let ops = vec![
            Op::FoldRange {
                range: bench.range(view, 0, 3),
                children: Vec::new(),
                summary: "the first unit".to_string(),
                tier: LEAF_TIER,
            },
            Op::FoldRange {
                range: bench.range(view, 2, 5),
                children: Vec::new(),
                summary: "an overlapping unit".to_string(),
                tier: LEAF_TIER,
            },
        ];
        let owners: HashMap<MsgId, usize> =
            HashMap::from([(ids[0], 0), (ids[1], 0), (ids[2], 0), (ids[3], 1), (ids[4], 1)]);
        let dispositions = bench.dispositions(&owners);
        let refused = bench.attempt(view, ops, dispositions);
        assert!(refused.is_err(), "overlapping ranges were accepted: {refused:?}");
        assert_eq!(bench.standing(), 0, "a refused batch committed a block");
        assert!(bench.cover().is_empty(), "a refused batch covered a row");

        // The same bench still folds afterwards, with the first block id a fresh
        // session would hand out: the refusal burned nothing.
        let view = bench.view();
        let single = vec![Op::FoldRange {
            range: bench.range(view, 0, 2),
            children: Vec::new(),
            summary: "one unit".to_string(),
            tier: LEAF_TIER,
        }];
        let owners: HashMap<MsgId, usize> = HashMap::from([(ids[0], 0), (ids[1], 0)]);
        let dispositions = bench.dispositions(&owners);
        let blocks = bench.attempt(view, single, dispositions).expect("the refusal left the kernel usable");
        assert_eq!(blocks.len(), 1);
        assert_eq!(bench.standing(), 1);
        bench.drop_dir();
    }

    /// A cut never lands inside an exchange, never leaves a gap, and never
    /// reorders the rows; the same rows cut the same way twice.
    #[test]
    fn a_cut_follows_the_rows_and_not_the_target() {
        let mut bench = Bench::new("cut", with_exchange(8, 2));
        let view = bench
            .host
            .kernel
            .issue_render_view(&bench.host.history)
            .expect("the committed projection");
        let ids = bench.ids();
        let span = Span { covered: ids.clone() };

        // A call row at index 2 and its result at index 3 are one group, so a
        // target of one token still cannot cut between them.
        let cuts = cut_span(&bench.host, &view, &span, 1, false);
        let covered: Vec<Vec<MsgId>> = cuts.iter().map(|unit| unit.covered.clone()).collect();
        assert_eq!(covered.concat(), ids, "the units cover the span in order, with no gap and no repeat");
        for unit in &cuts {
            assert!(
                whole_groups(&bench.host.history, &unit.covered),
                "a cut split a group: {:?}",
                unit.covered
            );
        }
        assert!(
            !cuts.iter().any(|unit| unit.covered.last() == Some(&ids[2])),
            "a cut landed between the two halves of one exchange"
        );

        let again = cut_span(&bench.host, &view, &span, 1, false);
        let repeat: Vec<Vec<MsgId>> = again.iter().map(|unit| unit.covered.clone()).collect();
        assert_eq!(repeat, covered, "the same rows cut the same way twice");

        let whole = cut_span(&bench.host, &view, &span, 0, false);
        assert_eq!(whole.len(), 1, "a zero target proposes the span as one unit");
        assert_eq!(whole[0].covered, ids, "and that unit is the whole span");
        bench.drop_dir();
    }

    /// The comparison arm spends one crossing on the first unit of the cut, so the
    /// plan it is judged by has to name that unit and not the whole span. Everything
    /// the daemon does with a fold reads that span — the prompt offers it, the floor
    /// judges it, the refusal record marks it and the commit's exact partition is
    /// checked against it — so a plan left at the whole span while the units name a
    /// prefix offers one set of rows and commits another, which `partition_defect`
    /// refuses as a defect instead of shrinking the commit to fit.
    #[test]
    fn the_comparison_arm_plans_the_unit_it_commits() {
        let mut bench = Bench::new("arm", with_exchange(8, 2));
        let view = bench
            .host
            .kernel
            .issue_render_view(&bench.host.history)
            .expect("the committed projection");
        let ids = bench.ids();
        let span = Span { covered: ids.clone() };

        let unit = cut_span(&bench.host, &view, &span, 1, false)
            .into_iter()
            .next()
            .expect("a span meant to cut has a first unit");
        assert!(
            unit.covered.len() < ids.len(),
            "the fixture has to cut into more than one unit for the arm to have a choice"
        );

        // Cutting the plan again returns it unchanged, which is what makes the arm's
        // batch one unit and its commit partition the span it was handed.
        let again = cut_span(&bench.host, &view, &unit, 1, false);
        assert_eq!(again.len(), 1, "a one-unit span cut again is still one unit");
        assert_eq!(again[0].covered, unit.covered, "and it stands for the same rows");

        let committed =
            vec![Unit { covered: unit.covered.clone(), replaced: 0, bound: 0, target: 0 }];
        assert_eq!(
            partition_defect(&committed, &unit),
            None,
            "the narrowed plan and the unit it spends name the same rows"
        );
        assert!(
            partition_defect(&committed, &span).is_some(),
            "spending the first unit under the whole-span plan is the defect the arm used to hit"
        );
        bench.drop_dir();
    }

    /// The answer's shape is a contract: every section, in order, once, and no
    /// text that belongs to no section.
    #[test]
    fn a_batched_answer_is_read_only_when_every_section_is_there() {
        let good = "=== section 1 of 2 ===\nthe first rows\n=== section 2 of 2 ===\nthe second rows\n";
        assert_eq!(
            sections(good, 2).expect("a well-formed batch is read"),
            vec!["the first rows".to_string(), "the second rows".to_string()]
        );

        assert!(sections("=== section 1 of 2 ===\nonly one\n", 2).is_err(), "a missing section was read");
        assert!(
            sections("=== section 1 of 2 ===\na\n=== section 2 of 2 ===\nb\n=== section 3 of 2 ===\nc\n", 2).is_err(),
            "an extra section was read"
        );
        assert!(
            sections("=== section 2 of 2 ===\na\n=== section 1 of 2 ===\nb\n", 2).is_err(),
            "sections out of order were read"
        );
        assert!(
            sections("a preamble\n=== section 1 of 2 ===\na\n=== section 2 of 2 ===\nb\n", 2).is_err(),
            "text belonging to no section was read"
        );
        assert!(
            sections("=== section 1 of 2 ===\n\n=== section 2 of 2 ===\nb\n", 2).is_err(),
            "an empty section was read"
        );
        assert!(
            sections("=== section 1 of 1 ===\na\n=== section 2 of 2 ===\nb\n", 2).is_err(),
            "a header naming another batch's count was read"
        );
    }
}

// The one-fallback rule at session level: a batched answer that never arrives has to
// count as the malformed answer it is, or the same batch is offered again on every
// crossing and the rows are never stood down. The refusal is keyed by the union of
// the covered rows, so the batch and the single-summary fallback share one record.
#[cfg(test)]
mod empty_answer_tests {
    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("acp-oc2-empty-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("scratch directory");
        dir
    }

    fn messages(n: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(60)),
                }),
            })
            .collect()
    }

    fn cutting_session(dir: PathBuf, limit: u64, span_target: u64) -> Session {
        let mut file = plain_policy();
        file.limits.span_target_tokens = span_target;
        file.limits.protected_recent_tokens = 0;
        Session::new(dir, "ses_empty_answer", limit, file)
    }

    #[test]
    fn a_batch_whose_answer_never_arrives_is_offered_once_and_then_stood_down() {
        let mut session = cutting_session(scratch("batch"), 2_000, 300);
        let rows = messages(12);

        let reply = session.sync(&rows, None, None).expect("sync");
        let fold = reply.get("fold").cloned().expect("a fold is proposed");
        let units = fold["units"].as_array().expect("a batched fold lists its units").len();
        assert!(units >= 2, "the span cuts into several units, got {units}");
        let token = fold["token"].as_str().expect("a token").to_string();

        let refused = session.commit("", &token).expect_err("an answer that never arrived is refused");
        assert_eq!(
            refused.kind, "sections",
            "an empty batched answer is the malformed answer it is, not a silent retry"
        );

        let reply = session.sync(&rows, None, None).expect("sync");
        let fold = reply.get("fold").cloned().expect("the same rows are offered once more");
        let units = fold["units"].as_array().map(Vec::len).unwrap_or(1);
        assert_eq!(units, 1, "the fallback asks for one summary over the whole span");
        let token = fold["token"].as_str().expect("a token").to_string();

        let refused = session.commit("", &token).expect_err("the second failure is refused too");
        assert_eq!(refused.kind, "empty_summary");

        let reply = session.sync(&rows, None, None).expect("sync");
        assert!(
            reply["fold"].is_null(),
            "after the second refusal the rows are stood down, not offered again: {reply}"
        );
    }

    /// A batch commits one `FoldRange` per unit, and the journal holds those
    /// operations, not the span they cover. A commit that landed but whose
    /// reconciliation was never recorded must still answer for its token: the answer
    /// has to match the whole sequence of units, because no single operation spans
    /// the rows.
    #[test]
    fn a_committed_batch_reconciles_from_the_journal_when_no_record_was_written() {
        let mut session = cutting_session(scratch("batch-reconcile"), 2_000, 300);
        let rows = messages(12);
        let reply = session.sync(&rows, None, None).expect("sync");
        let fold = reply.get("fold").cloned().expect("a fold is proposed");
        let units = fold["units"].as_array().expect("a batched fold lists its units").len();
        assert!(units >= 2, "the span cuts into several units, got {units}");
        let token = fold["token"].as_str().expect("a token").to_string();

        let text: String = (1..=units)
            .map(|index| format!("=== section {index} of {units} ===\nthe rows of section {index}\n"))
            .collect();
        let committed = session.commit(&text, &token).expect("the batch commits");
        let rev = committed["commit_rev"].as_u64().expect("the commit names its revision");

        // Nothing wrote the applied record, which is the window a crash leaves open.
        assert_eq!(
            session.reconciled(&token),
            Some(rev),
            "a committed batch answers for its own token from the journal"
        );
    }
}

#[cfg(test)]
mod held_log_tests {
    use super::*;

    /// A held-row log with `facts` after the header, as written to disk.
    fn log(facts: &[String]) -> String {
        let mut text = String::from(HELD_HEADER);
        text.push('\n');
        for fact in facts {
            text.push_str(fact);
        }
        text
    }

    fn rows(list: &[(&str, &str)]) -> Vec<(String, String)> {
        list.iter()
            .map(|(id, content)| (id.to_string(), content.to_string()))
            .collect()
    }

    /// Tool payloads the kernel holds with no `Row` id: content without the ``
    /// separator, so `id_of` reads an empty id.
    fn payload(n: usize) -> String {
        format!(
            r#"{{"content":[{{"id":"call_{n:05}","name":"bash","providerExecuted":false,"input":{{"command":"ls -l /tmp"}}}}]}}"#
        )
    }

    fn unnamed(n: usize) -> Vec<(String, String)> {
        (0..n).map(|i| (String::new(), payload(i))).collect()
    }

    /// `N11`: an append line states positions, so three unnamed rows replay as
    /// three. An id-addressed line can only say one — this is the defect the
    /// append line exists for.
    #[test]
    fn append_keeps_ordered_unnamed_rows() {
        let fact = Session::held_snapshot(&rows(&[("", "a"), ("m1", "b"), ("", "a")]));
        let text = log(&[fact]);
        assert_eq!(
            Session::held_replay(&text).expect("the log replays"),
            rows(&[("", "a"), ("m1", "b"), ("", "a")]),
            "two unnamed rows with the same content are two positions"
        );
    }

    /// The older line keeps the older meaning, so a version 2 file written before
    /// `N11` replays exactly as it did: unnamed rows collapse onto one position and
    /// the last content wins there.
    #[test]
    fn legacy_records_still_collapse_unnamed_rows() {
        let text = log(&[
            format!("{}\n", serde_json::json!({"id": "", "content": "a"})),
            format!("{}\n", serde_json::json!({"id": "m1", "content": "b"})),
            format!("{}\n", serde_json::json!({"id": "", "content": "c"})),
        ]);
        assert_eq!(
            Session::held_replay(&text).expect("the log replays"),
            rows(&[("", "c"), ("m1", "b")])
        );
    }

    /// A `{"drop":…}` line removes the named rows and leaves the unnamed ones.
    #[test]
    fn drop_line_removes_named_rows_only() {
        let text = log(&[
            Session::held_snapshot(&rows(&[("m1", "a"), ("", "b"), ("m2", "c")])),
            format!("{}\n", serde_json::json!({"drop": ["m1"]})),
            format!("{}\n", serde_json::json!({"reset": true})),
            Session::held_snapshot(&rows(&[("m3", "d")])),
        ]);
        assert_eq!(
            Session::held_replay(&text).expect("the log replays"),
            rows(&[("m3", "d")]),
            "a reset empties the list before the rows after it"
        );
    }

    /// `{"keep":n}` truncates to the first n rows, which is how a shorter row list
    /// is stated without rewriting the file.
    #[test]
    fn keep_truncates_to_the_prefix() {
        let text = log(&[
            Session::held_snapshot(&rows(&[("m1", "a"), ("", "b"), ("m2", "c")])),
            format!("{}\n", serde_json::json!({ "keep": 2 })),
        ]);
        assert_eq!(
            Session::held_replay(&text).expect("the log replays"),
            rows(&[("m1", "a"), ("", "b")])
        );
    }

    /// The amplifier `N11` fixes: a session holding 120 unnamed payloads wrote all
    /// 120 again on every sync, because the per-id difference compared each of them
    /// against the one unnamed row the file stood for. With positions the file is
    /// equal to the rows after the first write, and a sync writes nothing.
    #[test]
    fn repeated_payloads_are_written_once() {
        let now = unnamed(120);
        let first = Session::held_facts(&[], &now);
        let text = log(&[first.clone()]);
        assert_eq!(
            Session::held_replay(&text).expect("the log replays"),
            now,
            "every payload is a position in the file"
        );
        assert_eq!(
            Session::held_facts(&now, &now),
            String::new(),
            "a sync that changes nothing writes nothing"
        );
        let payload_bytes = payload(0).len();
        assert!(
            first.len() < 3 * 120 * payload_bytes,
            "the first write is one copy of each row, not a history of them: {} bytes",
            first.len()
        );
    }

    /// A torn final line understates the rows held, so the next sync resends them
    /// and converges — it never states a row that was not held.
    #[test]
    fn a_torn_final_line_converges_on_the_next_write() {
        let before = rows(&[("m1", "a"), ("", "b")]);
        let now = rows(&[("m1", "a"), ("", "b"), ("m2", "c")]);
        let body = Session::held_facts(&before, &now);
        let torn: String = body.chars().take(body.len() - 7).collect();
        let text = log(&[format!("{torn}\n")]);
        let after = Session::held_replay(&text).expect("the torn log replays").len();
        assert!(after <= now.len(), "a torn line cannot claim rows: {after}");
        let recovered = format!(
            "{text}{}",
            Session::held_facts(&Session::held_replay(&text).expect("replays"), &now)
        );
        assert_eq!(
            Session::held_replay(&recovered).expect("the log replays"),
            now,
            "the rows the torn line dropped are written again"
        );
    }

    /// A fold retires a row after the first, which the prefix difference states as a
    /// keep of the surviving prefix plus the surviving tail — never as a restatement
    /// of every row that was already there.
    #[test]
    fn retiring_rows_writes_only_the_tail() {
        let before = rows(&[("m1", "a"), ("m2", "b"), ("m3", "c")]);
        let now = rows(&[("m1", "a"), ("m3", "c")]);
        let body = Session::held_facts(&before, &now);
        // The facts are a difference, so they are applied to a log that already
        // stands for `before` — which is what the file is when a fold commits.
        let text = log(&[Session::held_snapshot(&before), body.clone()]);
        assert_eq!(Session::held_replay(&text).expect("the log replays"), now);
        assert!(
            body.contains(r#"{"keep":1}"#),
            "the surviving first row is kept, not restated: {body}"
        );
        assert!(
            body.lines().count() <= 2,
            "a keep and one tail, not one line per row: {body}"
        );
    }

    /// The file is compacted past four megabytes, and past four times the row set
    /// once that is the larger bound — so a log that only ever appends cannot grow
    /// without limit.
    #[test]
    fn compaction_is_bounded_by_the_row_set() {
        let floor = HELD_COMPACT_BYTES;
        assert!(!Session::held_oversized(0, 2_000_000));
        assert!(!Session::held_oversized(floor, 1_000_000));
        assert!(Session::held_oversized(floor + 1, 1_000_000));
        assert!(!Session::held_oversized(4_000_000, 1_000_000));
        assert!(!Session::held_oversized(8_000_000, 2_000_000));
        assert!(Session::held_oversized(8_000_001, 2_000_000));
    }
}

/// The writer against real files: the branches above are reached through
/// `held_write`, which is what `remember_held` calls, so these drive the file the
/// way a sync does — create, no-op, append, keep, upgrade and compact.
#[cfg(test)]
mod held_file_tests {
    use super::*;

    const LEGACY_HEADER: &str = r#"{"format":"acp-oc2-held","version":2}"#;

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("acp-oc2-held-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch directory");
        dir
    }

    fn rows(list: &[(&str, &str)]) -> Vec<(String, String)> {
        list.iter()
            .map(|(id, content)| (id.to_string(), content.to_string()))
            .collect()
    }

    fn msg(n: usize) -> (String, String) {
        let id = format!("m{n}");
        let content = format!("{id}\u{1f}{{\"role\":\"user\",\"n\":{n}}}");
        (id, content)
    }

    fn named(n: usize) -> Vec<(String, String)> {
        (0..n).map(msg).collect()
    }

    fn read(path: &Path) -> String {
        std::fs::read_to_string(path).expect("the held file reads")
    }

    /// A file that is not there is written whole: header, then one append line.
    #[test]
    fn a_missing_file_is_written_whole() {
        let dir = scratch("missing");
        let path = dir.join("ses_a.held");
        assert!(!path.exists());
        let now = named(3);
        Session::held_write(&path, &now).expect("the file is written");
        let text = read(&path);
        assert_eq!(text.lines().next(), Some(HELD_HEADER));
        assert_eq!(text.lines().count(), 2, "a header and one append line");
        assert_eq!(Session::held_replay(&text).expect("replays"), now);
        assert_eq!(Session::held_declared_version(&text), Some(HELD_VERSION));
        let _ = fs::remove_dir_all(&dir);
    }

    /// The version 1 array is replaced, not appended to — appending a header to it
    /// would leave a file no reader can replay.
    #[test]
    fn the_array_format_is_replaced() {
        let dir = scratch("array");
        let path = dir.join("ses_b.held");
        fs::write(&path, r#"[{"id":"m1","content":"m1\u{1f}old"}]"#).expect("seed");
        let now = named(2);
        Session::held_write(&path, &now).expect("the file is written");
        let text = read(&path);
        assert!(text.starts_with(HELD_HEADER), "the array is gone: {text}");
        assert_eq!(Session::held_replay(&text).expect("replays"), now);
        let _ = fs::remove_dir_all(&dir);
    }

    /// A version 2 file that already stands for the rows is still converted on the
    /// next write that touches it: the facts in it are the old ones, and leaving it
    /// would keep the file indistinguishable from a file this daemon wrote.
    #[test]
    fn a_version_two_log_is_converted_by_the_first_change() {
        let dir = scratch("upgrade");
        let path = dir.join("ses_c.held");
        let now = named(2);
        let legacy = format!(
            "{LEGACY_HEADER}\n{}\n",
            serde_json::json!({"id": now[0].0, "content": now[0].1})
        );
        fs::write(&path, format!("{legacy}{}\n", serde_json::json!({"id": now[1].0, "content": now[1].1})))
            .expect("seed");
        assert_eq!(Session::held_replay(&read(&path)).expect("replays"), now);
        Session::held_write(&path, &now).expect("the file is written");
        let text = read(&path);
        assert_eq!(Session::held_declared_version(&text), Some(HELD_VERSION));
        assert_eq!(text.lines().count(), 2, "converted whole: {text}");
        assert_eq!(Session::held_replay(&text).expect("replays"), now);
        let _ = fs::remove_dir_all(&dir);
    }

    /// A log of the current version under the former name replays unchanged, and the
    /// first write leaves the same rows under the current name.
    #[test]
    fn a_log_under_the_former_name_is_converted_by_the_first_write() {
        let dir = scratch("former");
        let path = dir.join("ses_l.held");
        let now = named(3);
        let seed = format!(
            "{{\"format\":\"{}\",\"version\":{HELD_VERSION}}}\n{}",
            former::HELD_FORMAT,
            Session::held_snapshot(&now)
        );
        fs::write(&path, &seed).expect("seed");
        assert!(Session::held_former_name(&seed));
        assert_eq!(Session::held_replay(&seed).expect("replays"), now);
        Session::held_write(&path, &now).expect("the file is written");
        let text = read(&path);
        assert_eq!(text.lines().next(), Some(HELD_HEADER));
        assert!(!Session::held_former_name(&text));
        assert_eq!(Session::held_replay(&text).expect("replays"), now);
        let _ = fs::remove_dir_all(&dir);
    }

    /// Rows are conversation text: one that quotes the former name is not a header.
    #[test]
    fn a_row_that_quotes_the_former_name_is_not_a_header() {
        let quoted = rows(&[("m1", r#"m1{"format":"acp-oc2-held","version":2}"#)]);
        let text = format!("{HELD_HEADER}\n{}", Session::held_snapshot(&quoted));
        assert!(!Session::held_former_name(&text));
    }

    /// A sync that changes nothing leaves the file untouched — same bytes, same
    /// modification time, no write at all.
    #[test]
    fn an_unchanged_session_does_not_touch_the_file() {
        let dir = scratch("noop");
        let path = dir.join("ses_d.held");
        let now = named(4);
        Session::held_write(&path, &now).expect("the file is written");
        let before = read(&path);
        let stamp = fs::metadata(&path).and_then(|meta| meta.modified()).expect("mtime");
        Session::held_write(&path, &now).expect("the second write is a no-op");
        assert_eq!(read(&path), before, "the bytes are unchanged");
        assert_eq!(
            fs::metadata(&path).and_then(|meta| meta.modified()).expect("mtime"),
            stamp,
            "nothing was written"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    /// Rows added after the ones the file already stands for are appended: the
    /// existing bytes stay in place and the file grows by one line.
    #[test]
    fn a_changed_tail_appends_without_rewriting_the_prefix() {
        let dir = scratch("tail");
        let path = dir.join("ses_e.held");
        let before = named(3);
        Session::held_write(&path, &before).expect("the file is written");
        let first = read(&path);
        let now: Vec<(String, String)> = (0..5).map(msg).collect();
        Session::held_write(&path, &now).expect("the tail is appended");
        let text = read(&path);
        assert!(text.starts_with(&first), "the prefix was not rewritten");
        assert_eq!(text.lines().count(), 3, "one more fact line: {text}");
        assert_eq!(Session::held_replay(&text).expect("replays"), now);
        let _ = fs::remove_dir_all(&dir);
    }

    /// A retired row is stated by a keep of the prefix, so the rows that survive are
    /// not written again.
    #[test]
    fn a_retired_row_keeps_the_prefix() {
        let dir = scratch("retire");
        let path = dir.join("ses_f.held");
        let before = named(4);
        Session::held_write(&path, &before).expect("the file is written");
        let first = read(&path);
        let now = before[..2].to_vec();
        Session::held_write(&path, &now).expect("the hold is narrowed");
        let text = read(&path);
        assert!(text.starts_with(&first), "the prefix was not rewritten");
        let tail = &text[first.len()..];
        assert!(tail.contains(r#"{"keep":2}"#), "the truncation is stated: {tail}");
        assert_eq!(Session::held_replay(&text).expect("replays"), now);
        let _ = fs::remove_dir_all(&dir);
    }

    /// A file past the compaction bound is replaced whole by the rows held now, and
    /// the result replays to exactly those rows.
    #[test]
    fn an_oversized_log_is_compacted_whole() {
        let dir = scratch("compact");
        let path = dir.join("ses_g.held");
        let big = (String::from("m1"), format!("m1\u{1f}{}", "x".repeat(8_000)));
        let line = Session::held_snapshot(std::slice::from_ref(&big));
        let mut seed = String::from(HELD_HEADER);
        seed.push('\n');
        for _ in 0..700 {
            seed.push_str(&line);
        }
        fs::write(&path, &seed).expect("seed");
        let existing = seed.len();
        assert!(
            existing > HELD_COMPACT_BYTES,
            "the seed is past the bound: {existing}"
        );
        let now = named(2);
        assert!(Session::held_oversized(existing, Session::held_snapshot(&now).len()));
        Session::held_write(&path, &now).expect("the file is compacted");
        let text = read(&path);
        assert_eq!(text.lines().count(), 2, "a header and one append line");
        assert!(
            text.len() < existing / 100,
            "the log is bounded by the rows it holds: {} of {existing}",
            text.len()
        );
        assert_eq!(Session::held_replay(&text).expect("replays"), now);
        let _ = fs::remove_dir_all(&dir);
    }

    /// A name that appears twice is two positions, and a third row with the same
    /// name appends rather than replacing one of them.
    #[test]
    fn a_repeated_name_keeps_its_positions() {
        let dir = scratch("repeat");
        let path = dir.join("ses_h.held");
        let now = rows(&[("m1", "a"), ("m1", "b")]);
        Session::held_write(&path, &now).expect("the file is written");
        assert_eq!(Session::held_replay(&read(&path)).expect("replays"), now);
        let more = rows(&[("m1", "a"), ("m1", "b"), ("m1", "c")]);
        Session::held_write(&path, &more).expect("the third row is appended");
        assert_eq!(Session::held_replay(&read(&path)).expect("replays"), more);
        let _ = fs::remove_dir_all(&dir);
    }

    /// A file from a newer daemon is refused on both paths: writing would append to
    /// facts this daemon cannot see, and reading would answer with the rows it could
    /// see, which are fewer than the file holds.
    #[test]
    fn a_newer_format_is_refused() {
        let dir = scratch("newer");
        let path = dir.join("ses_i.held");
        let ahead = format!(r#"{{"format":"folder-oc2-held","version":{}}}"#, HELD_VERSION + 1);
        fs::write(&path, format!("{ahead}\n")).expect("seed");
        assert_eq!(Session::held_declared_version(&read(&path)), Some(HELD_VERSION + 1));
        assert!(Session::held_replay(&read(&path)).is_none(), "not read short");
        let failure = Session::held_write(&path, &named(2)).expect_err("the write is refused");
        assert_eq!(failure.kind, "held_format");
        assert!(
            failure.detail.contains("format version 4"),
            "the refusal names the version: {}",
            failure.detail
        );
        assert_eq!(read(&path), format!("{ahead}\n"), "the file is untouched");
        let _ = fs::remove_dir_all(&dir);
    }

    /// A crash mid-append leaves a torn line; it understates the rows held, the next
    /// write states them again, and the file then replays to the full row list.
    #[test]
    fn a_torn_write_recovers_on_the_next_write() {
        let dir = scratch("torn");
        let path = dir.join("ses_j.held");
        let before = named(3);
        Session::held_write(&path, &before).expect("the file is written");
        let body = Session::held_snapshot(&(0..2).map(|n| msg(n + 3)).collect::<Vec<_>>());
        let torn = &body[..body.len() / 2];
        let mut text = read(&path);
        text.push_str(torn);
        fs::write(&path, &text).expect("the torn line is on disk");
        let replayed = Session::held_replay(&read(&path)).expect("the torn file replays");
        assert_eq!(replayed, before, "a torn line adds no rows and loses none");
        let now: Vec<(String, String)> = (0..5).map(msg).collect();
        Session::held_write(&path, &now).expect("the missing rows are stated again");
        assert_eq!(Session::held_replay(&read(&path)).expect("replays"), now);
        let _ = fs::remove_dir_all(&dir);
    }

    /// A newer daemon can leave the header line as it found it and declare its own
    /// version further down the log. That file is not an old one: rewriting it whole
    /// would drop the facts it owns, so every line is read for a declared version.
    #[test]
    fn a_version_declared_below_the_header_is_refused() {
        let dir = scratch("deep-version");
        let path = dir.join("ses_k.held");
        let ahead = format!(r#"{{"format":"folder-oc2-held","version":{}}}"#, HELD_VERSION + 1);
        let text = format!(
            "{LEGACY_HEADER}\n{}{ahead}\n",
            Session::held_snapshot(&named(1))
        );
        fs::write(&path, &text).expect("seed");
        assert_eq!(
            Session::held_declared_version(&text),
            Some(HELD_VERSION + 1),
            "a version below the header is still a version this daemon is told about"
        );
        let failure = Session::held_write(&path, &named(2)).expect_err("the write is refused");
        assert_eq!(failure.kind, "held_format");
        assert_eq!(read(&path), text, "the file is untouched");
        let _ = fs::remove_dir_all(&dir);
    }

    /// A repeated key is not an ambiguity: `serde_json` keeps the last value, every
    /// reader here parses the same way, and the version this daemon acts on is the
    /// one the file ends up declaring.
    #[test]
    fn a_repeated_version_key_reads_as_the_last_one() {
        let newer = format!(
            r#"{{"format":"folder-oc2-held","version":2,"version":{}}}"#,
            HELD_VERSION + 1
        );
        assert_eq!(
            Session::held_declared_version(&newer),
            Some(HELD_VERSION + 1),
            "the last value is the one serde_json keeps"
        );
        let older = format!(
            r#"{{"format":"folder-oc2-held","version":{},"version":2}}"#,
            HELD_VERSION + 1
        );
        assert_eq!(Session::held_declared_version(&older), Some(2));
    }
}

#[cfg(test)]
fn lineage_durable_path(dir: &Path, name: &str) -> PathBuf {
    dir.join(format!("{name}.lineage"))
}

#[cfg(test)]
fn note_durable(cell: &std::cell::RefCell<Option<Vec<u8>>>, path: &Path) {
    cell.replace(fs::read(path).ok());
}

#[cfg(test)]
mod f1_powercut_tests {
    use super::*;

    /// `FAULT_FLOOR` is a process-wide one-shot: any commit running in parallel would
    /// consume it. Every test in this module therefore runs one at a time.
    static SERIAL: std::sync::Mutex<()> = std::sync::Mutex::new(());
    fn serial() -> std::sync::MutexGuard<'static, ()> {
        SERIAL.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("acp-oc2-powercut-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch directory");
        dir
    }

    fn material(n: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(30 + i % 7)),
                }),
            })
            .collect()
    }

    #[derive(Clone, Copy, Debug)]
    enum Step {
        Sync(usize),
        CommitIfOffered,
    }

    /// Syncs that grow the host's rows two or three at a time, with every offered
    /// fold committed: append-only syncs (deferred flush) interleave with commits
    /// (flush, then journal), which is the shape F1 changes.
    fn script() -> Vec<Step> {
        let mut steps = vec![Step::Sync(4)];
        let mut n = 4;
        while n < 40 {
            n += if n % 2 == 0 { 3 } else { 2 };
            steps.push(Step::Sync(n.min(40)));
            steps.push(Step::CommitIfOffered);
        }
        steps
    }


    struct Run {
        session: Session,
        offered: Option<String>,
        host_rows: usize,
    }

    fn step(run: &mut Run, all: &[Row], step: Step) {
        match step {
            Step::Sync(n) => {
                let reply = run.session.sync(&all[..n], None, None).unwrap_or_else(|f| panic!("sync {n}: {f:?}"));
                run.host_rows = n;
                run.offered = reply
                    .get("fold")
                    .and_then(|fold| fold.get("token"))
                    .and_then(|token| token.as_str())
                    .map(str::to_string);
            }
            Step::CommitIfOffered => {
                if let Some(token) = run.offered.take() {
                    run.session.commit("the rows in order", &token).unwrap_or_else(|f| panic!("commit: {f:?}"));
                }
            }
        }
    }

    fn live(session: &Session) -> Vec<(String, String)> {
        session
            .host
            .as_ref()
            .expect("open")
            .history
            .items()
            .iter()
            .map(|item| (id_of(&item.content), item.content.clone()))
            .collect()
    }

    /// The host rows as the daemon stores them, for (id, content) comparison
    /// independent of folds.
    fn host_ids(session: &Session) -> Vec<String> {
        live(session).into_iter().map(|(id, _)| id).filter(|id| !id.is_empty()).collect()
    }

    fn held_cuts(text: &[u8]) -> Vec<(String, Vec<u8>)> {
        let mut cuts = vec![("full".to_string(), text.to_vec())];
        let lines: Vec<usize> = text.iter().enumerate().filter(|(_, b)| **b == b'\n').map(|(i, _)| i + 1).collect();
        if let Some(&header) = lines.first() {
            cuts.push(("header-only".into(), text[..header].to_vec()));
        }
        if lines.len() >= 2 {
            let prev = lines[lines.len() - 2];
            let last = lines[lines.len() - 1];
            cuts.push(("last-line-dropped".into(), text[..prev].to_vec()));
            cuts.push(("last-line-torn".into(), text[..(prev + (last - prev) / 2)].to_vec()));
        }
        cuts
    }

    #[test]
    fn a_power_cut_after_any_step_recovers_to_the_uncrashed_history_tight() {
        let _serial = serial();
        powercut(1500, 2);
    }

    #[test]
    fn a_power_cut_after_any_step_recovers_to_the_uncrashed_history_loose() {
        let _serial = serial();
        powercut(6000, 6);
    }

    /// The window F1's flush-before-journal rule exists for: deferred appends are
    /// pending, a commit writes the journal (whose binding includes those rows), and
    /// the power fails before the commit's own lineage write. `FOLDER_OC2_FAULT=floor`
    /// stops the commit at exactly that point (after `apply`, before `write_lineage`).
    #[test]
    fn a_power_cut_inside_a_commit_after_the_journal_write_recovers() {
        let _serial = serial();
        let all = material(40);
        let steps = script();
        let limit = 6000;
        let mut cases = 0;
        for (at, s) in steps.iter().enumerate() {
            if !matches!(s, Step::CommitIfOffered) {
                continue;
            }
            let dir = scratch(&format!("mid{at}"));
            let mut run = Run { session: plain_session(dir.clone(), "ses_pc", limit), offered: None, host_rows: 0 };
            for &s in &steps[..at] {
                step(&mut run, &all, s);
            }
            let Some(token) = run.offered.take() else {
                let _ = fs::remove_dir_all(&dir);
                continue;
            };
            if !run.session.lineage_dirty.get() {
                let _ = fs::remove_dir_all(&dir);
                continue;
            }
            let host_rows = run.host_rows;
            let truth: Vec<String> = live(&run.session).into_iter().map(|(id, _)| id).filter(|id| !id.is_empty()).collect();
            let journal_before = fs::metadata(dir.join("ses_pc.journal")).map(|m| m.len()).unwrap_or(0);
            // Arm the one-shot fault (arming reads the environment once; then set the flag).
            let _ = fault_once(&FAULT_GAP);
            FAULT_FLOOR.store(true, Ordering::SeqCst);
            let failed = run.session.commit("the rows in order", &token);
            FAULT_FLOOR.store(false, Ordering::SeqCst);
            assert!(failed.is_err(), "the floor fault stops the commit");
            let journal_after = fs::metadata(dir.join("ses_pc.journal")).map(|m| m.len()).unwrap_or(0);
            assert!(journal_after > journal_before, "the journal was written before the fault ({journal_before} -> {journal_after})");
            let lineage_path = run.session.lineage_path();
            let durable = if run.session.lineage_dirty.get() {
                run.session.durable_lineage.borrow().clone().expect("durable image")
            } else {
                fs::read(&lineage_path).expect("lineage")
            };
            drop(run);
            fs::write(&lineage_path, &durable).expect("durable lineage image");

            let mut again = Run { session: plain_session(dir.clone(), "ses_pc", limit), offered: None, host_rows: 0 };
            step(&mut again, &all, Step::Sync(host_rows));
            assert_eq!(host_ids(&again.session), truth, "commit step {at}: the reopened session holds the host's rows");
            for &s in &steps[at + 1..] {
                step(&mut again, &all, s);
            }
            drop(again);
            let _ = fs::remove_dir_all(&dir);
            cases += 1;
        }
        eprintln!("powercut mid-commit: {cases} cases");
        assert!(cases >= 1, "at least one commit ran with deferred appends pending");
    }

    fn powercut(limit: u64, min_deferred: usize) {
        let all = material(40);
        let steps = script();

        // Control: the script with no crash.
        let control_dir = scratch(&format!("control{limit}"));
        let mut control = Run { session: plain_session(control_dir.clone(), "ses_pc", limit), offered: None, host_rows: 0 };
        let mut commits = 0;
        let mut deferred_points = 0;
        for &s in &steps {
            if matches!(s, Step::CommitIfOffered) && control.offered.is_some() {
                commits += 1;
            }
            step(&mut control, &all, s);
            if control.session.lineage_dirty.get() {
                deferred_points += 1;
            }
        }
        let expected = host_ids(&control.session);
        drop(control);
        assert!(commits >= 2, "the script must commit folds to exercise the flush-before-journal rule ({commits})");
        assert!(deferred_points >= min_deferred, "the script must leave deferred appends to lose ({deferred_points})");

        let mut cases = 0;
        let mut lost_bytes_total = 0usize;
        for crash_after in 0..steps.len() {
            // Find which held cuts this crash point offers (run once to see the file).
            let probe_dir = scratch(&format!("probe{limit}"));
            let mut probe = Run { session: plain_session(probe_dir.clone(), "ses_pc", limit), offered: None, host_rows: 0 };
            for &s in &steps[..=crash_after] {
                step(&mut probe, &all, s);
            }
            let held_text = fs::read(probe.session.held_path()).unwrap_or_default();
            let cut_names: Vec<String> = held_cuts(&held_text).into_iter().map(|(name, _)| name).collect();
            drop(probe);
            let _ = fs::remove_dir_all(&probe_dir);

            for cut_name in cut_names {
                let dir = scratch(&format!("{limit}c{crash_after}-{cut_name}"));
                let mut run = Run { session: plain_session(dir.clone(), "ses_pc", limit), offered: None, host_rows: 0 };
                for &s in &steps[..=crash_after] {
                    step(&mut run, &all, s);
                }
                let host_rows = run.host_rows;
                let truth: Vec<(String, String)> = live(&run.session);
                let claim = run.session.held_prefix(usize::MAX).expect("held prefix");
                let lineage_path = run.session.lineage_path();
                let held_path = run.session.held_path();
                let dirty = run.session.lineage_dirty.get();
                let durable = if dirty {
                    run.session.durable_lineage.borrow().clone().expect("a durable image was recorded")
                } else {
                    fs::read(&lineage_path).expect("lineage")
                };
                let held_text = fs::read(&held_path).unwrap_or_default();
                let held_cut = held_cuts(&held_text).into_iter().find(|(name, _)| *name == cut_name).expect("cut").1;
                // Power cut: nothing past the last flush survives; the process is gone.
                let current_len = fs::metadata(&lineage_path).map(|m| m.len() as usize).unwrap_or(0);
                lost_bytes_total += current_len.saturating_sub(durable.len());
                // The process is gone; whatever its drop writes is overwritten below.
                drop(run);
                fs::write(&lineage_path, &durable).expect("durable lineage image");
                fs::write(&held_path, &held_cut).expect("held log cut");

                // (4) a pre-crash held pair is either refused or names exactly the true rows.
                let cold = plain_session(dir.clone(), "ses_pc", limit);
                let (count, digest) = cold.held_prefix(claim.0).expect("held prefix after the cut");
                if count >= claim.0 && digest == claim.1 {
                    let rows = cold.held_rows(claim.0).expect("held rows");
                    let stored: Vec<String> = rows.iter().map(|row| row.id.clone()).collect();
                    let true_ids: Vec<String> = truth.iter().map(|(id, _)| id.clone()).collect();
                    assert_eq!(stored, true_ids, "crash after step {crash_after} ({cut_name}): a matching held pair names other rows");
                }
                drop(cold);

                // (1)-(3) reopen and sync the host's rows.
                let mut again = Run { session: plain_session(dir.clone(), "ses_pc", limit), offered: None, host_rows: 0 };
                step(&mut again, &all, Step::Sync(host_rows));
                let after = live(&again.session);
                let replay = {
                    let text = fs::read_to_string(again.session.lineage_path()).expect("lineage");
                    lineage_read(&text, &again.session.lineage_path()).expect("lineage replays")
                };
                let replayed: Vec<(String, String)> =
                    replay.state.items.iter().map(|item| (id_of(&item.content), item.content.clone())).collect();
                assert_eq!(replayed, after, "crash after step {crash_after} ({cut_name}): lineage replays to the history");
                let truth_ids: Vec<String> = truth.iter().map(|(id, _)| id.clone()).filter(|id| !id.is_empty()).collect();
                assert_eq!(
                    host_ids(&again.session),
                    truth_ids,
                    "crash after step {crash_after} ({cut_name}): the reopened session holds the host's rows"
                );

                // (5) finish the script.
                for &s in &steps[crash_after + 1..] {
                    step(&mut again, &all, s);
                }
                assert_eq!(host_ids(&again.session), expected, "crash after step {crash_after} ({cut_name}): final history");
                drop(again);
                let _ = fs::remove_dir_all(&dir);
                cases += 1;
            }
        }
        eprintln!("powercut limit {limit}: {cases} crash cases over {} steps, {commits} commits, {deferred_points} deferred points, {lost_bytes_total} lineage bytes dropped in total", steps.len());
        assert!(lost_bytes_total > 0, "at least one case must actually lose deferred lineage bytes");
        let _ = fs::remove_dir_all(&control_dir);
    }
}

#[cfg(test)]
mod economic_tests {
    //! The economic trigger: a fold due by eligible token mass while the projection is
    //! far under the pressure band. These drive the same sync and commit calls a shim
    //! makes, against a window the band does not reach.

    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("acp-oc2-economic-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("scratch dir");
        dir
    }

    /// The bili profile states a 2 000-token writing target. Every fold writes to that
    /// target or less on its first ask: a pressure leaf and a rollup with an 8 000-token
    /// bound both ask for at most 2 000, where the acceptance bound alone would give 4 000.
    /// A refusal still lowers the ask below the target.
    #[test]
    fn the_writing_target_caps_pressure_and_rollup_asks() {
        let bili = config::parse(include_str!("../profiles/bili.json")).expect("the bili profile loads");
        assert_eq!(bili.limits.fold_target_tokens, 2_000, "the profile states the target");
        let policy = Session::new(PathBuf::from("unused"), "ses_bili_target", 100_000, bili).policy();
        let pressure_leaf = summary_target(8_000, None, &policy);
        let rollup = summary_target(8_000, None, &policy);
        assert!(pressure_leaf <= 2_000, "a pressure leaf asks {pressure_leaf}");
        assert!(rollup <= 2_000, "a rollup asks {rollup}");
        assert!(summary_target(8_000, Some(1_500), &policy) < 1_500, "a refused ask still shrinks");

        // With no target stated nothing changes: the acceptance bound and the
        // operator's maximum decide the ask, as before.
        let unstated = plain_session(PathBuf::from("unused"), "ses_no_target", 100_000).policy();
        assert_eq!(summary_target(8_000, None, &unstated), 4_000);
    }

    /// The shipped policy with the economic trigger stated: a range of `range` tokens,
    /// the newest 8 000 kept, and a 2 000-token ask.
    fn economic(range: u64) -> crate::config::Config {
        let mut file = shipped_policy();
        file.settings.max_context_pressure = settings::Ratio::new(1, 10);
        file.limits.fold_range_tokens = range;
        file.limits.fold_keep_tail_tokens = 8_000;
        file.limits.fold_target_tokens = 2_000;
        file
    }

    /// Rows of about 405 tokens each: `width` 60 is 1 620 characters.
    fn material(n: usize) -> Vec<Row> {
        (0..n)
            .map(|i| Row {
                id: format!("msg_{i:03}"),
                raw: serde_json::json!({
                    "type": "user",
                    "text": format!("row {i} {}", "lorem ipsum dolor sit amet ".repeat(60)),
                }),
            })
            .collect()
    }

    fn sources(fold: &serde_json::Value) -> Vec<String> {
        fold["sources"]
            .as_array()
            .expect("a fold states its sources")
            .iter()
            .map(|id| id.as_str().expect("a source is an id").to_string())
            .collect()
    }

    #[test]
    fn economic_unit_asks_the_target_and_accepts_twice_it() {
        let covered = vec![MsgId(1)];
        let unit = economic_unit(&covered, 30_000, 2_000);
        assert_eq!(unit.target, 2_000, "the ask is the configured target");
        assert_eq!(unit.bound, 4_000, "the bound is twice the ask");
        assert_eq!(unit.replaced, 30_000);
    }

    #[test]
    fn economic_unit_bound_never_exceeds_what_the_span_releases() {
        let covered = vec![MsgId(1)];
        let unit = economic_unit(&covered, 3_000, 2_000);
        assert_eq!(unit.bound, 3_000, "a span of 3 000 tokens cannot be asked to write 4 000");
        assert_eq!(unit.target, 2_000, "and the ask stays at or under the bound");
        let tight = economic_unit(&covered, 1_500, 2_000);
        assert!(tight.target <= tight.bound, "the ask never exceeds the bound");
    }

    #[test]
    fn fold_triggers_are_named_in_the_fold_json() {
        assert_eq!(FoldTrigger::Pressure.code(), "pressure");
        assert_eq!(FoldTrigger::Economic.code(), "economic");
    }

    /// Eligible history under the range is not offered, whatever the projection is.
    #[test]
    fn under_the_range_nothing_is_offered() {
        let dir = scratch("under-range");
        let mut session = Session::new(dir, "ses_economic_under", 102_774, economic(20_000));
        // About 16 000 tokens: eligible mass after the 8 000-token tail is under 20 000.
        let reply = session.sync(&material(40), None, None).expect("sync");
        assert!(reply["fold"].is_null(), "no fold under the range: {reply}");
        let status = session.status().expect("status");
        assert_eq!(status["gate"]["code"], "below_economic_range", "{}", status["gate"]);
    }

    /// Past the range a fold is offered, far below the band, and the newest tokens stay
    /// out of it.
    #[test]
    fn past_the_range_a_fold_is_offered_and_the_tail_stays_out() {
        let dir = scratch("past-range");
        let mut session = Session::new(dir, "ses_economic_past", 102_774, economic(20_000));
        let reply = session.sync(&material(150), None, None).expect("sync");
        let fold = &reply["fold"];
        assert!(fold.is_object(), "a fold is offered past the range: {reply}");
        assert_eq!(fold["trigger"], "economic", "and it names its trigger: {fold}");
        assert!(
            reply["tokens"].as_u64().unwrap_or(u64::MAX) < session.fold_start(),
            "the projection is far below the band when it is offered: {reply}"
        );
        let ids = sources(fold);
        assert!(!ids.is_empty(), "the offer covers rows");
        for newest in 135..150 {
            let id = format!("msg_{newest:03}");
            assert!(!ids.contains(&id), "the newest rows are never folded: {id} is in {ids:?}");
        }
    }

    /// A standing economic proposal is offered again while the band is quiet, with the
    /// same token, so a lost reply does not hide it.
    #[test]
    fn a_standing_economic_proposal_is_offered_again_under_the_band() {
        let dir = scratch("standing");
        let mut session = Session::new(dir, "ses_economic_standing", 102_774, economic(20_000));
        let rows = material(150);
        let first = session.sync(&rows, None, None).expect("sync");
        let token = first["fold"]["token"].as_str().expect("a token").to_string();
        let status = session.status().expect("status");
        assert_eq!(status["gate"]["trigger"], "economic", "{}", status["gate"]);
        let again = session.sync(&rows, None, None).expect("sync");
        assert_eq!(again["fold"]["token"], token, "the same standing proposal is offered again: {again}");
        assert_eq!(again["fold"]["trigger"], "economic");
    }

    /// The range at 0 switches the trigger off: nothing is offered under the band, and
    /// the reply is the shipped one with no economic trigger.
    #[test]
    fn a_zero_range_offers_nothing_under_the_band() {
        let dir = scratch("zero-range");
        let mut session = Session::new(dir, "ses_economic_zero", 102_774, economic(0));
        let reply = session.sync(&material(150), None, None).expect("sync");
        assert!(reply["fold"].is_null(), "with the trigger off, a quiet projection is not folded: {reply}");
    }

    /// The economic mass status reads must count a rollup the sync would offer: with no
    /// leaf due, an offerable rollup puts the mass at the range, as the planner sees it.
    #[test]
    fn the_economic_mass_counts_a_rollup_the_sync_would_offer() {
        let dir = scratch("rollup-mass");
        let mut json: serde_json::Value = serde_json::from_str(include_str!("../settings-v3.json")).expect("the shipped policy");
        // Thresholds low enough that two summaries of a few hundred tokens stand as a block
        // mass a tier merge will take, with the mass share off.
        json["tier_nudge_tokens"] = serde_json::json!({"t1": 1000, "t2": 1000, "t3": 1000});
        json["tier_mass_share"] = serde_json::json!(0.0);
        let mut policy = crate::config::parse(&json.to_string()).expect("a complete policy");
        policy.settings.max_context_pressure = settings::Ratio::new(1, 10);
        policy.limits.fold_range_tokens = 20_000;
        policy.limits.fold_keep_tail_tokens = 8_000;
        policy.limits.fold_target_tokens = 2_000;
        let range = policy.limits.fold_range_tokens;
        let mut session = Session::new(dir, "ses_economic_rollup_mass", 102_774, policy);
        let summary = "a summary of the rows, kept whole. ".repeat(120);
        let mut rows = material(150);
        let mut rollups = 0;
        for _ in 0..20 {
            // The session has no host before its first sync, so the first pass has no mass.
            let mass = if session.host.is_some() {
                let view = session.view().expect("view");
                session.economic_mass(&view)
            } else {
                None
            };
            let reply = session.sync(&rows, None, None).expect("sync");
            let fold = reply["fold"].clone();
            if fold.is_object() {
                if sources(&fold).iter().any(|handle| handle.starts_with('b')) {
                    rollups += 1;
                    assert_eq!(mass, Some(range), "a rollup the sync offers counts as the range");
                }
                let token = fold["token"].as_str().expect("a token").to_string();
                session.commit(&summary, &token).expect("commit");
            }
            let n = rows.len();
            rows.push(Row {
                id: format!("msg_{n:03}"),
                raw: serde_json::json!({"type": "user", "text": format!("row {n} {}", "lorem ipsum dolor sit amet ".repeat(60))}),
            });
        }
        assert!(rollups > 0, "the scenario must reach a rollup, or it proves nothing");
    }

    /// A proposal whose lease has run out is not reported as standing: sync releases it,
    /// and status must not say it still waits for an answer.
    #[test]
    fn a_lapsed_lease_is_not_reported_as_a_standing_proposal() {
        let dir = scratch("lapsed-lease");
        let mut session = Session::new(dir, "ses_economic_lapsed", 102_774, economic(20_000));
        let rows = material(150);
        session.sync(&rows, None, None).expect("sync");
        session.pending.as_mut().expect("a standing proposal").issued = Instant::now() - FOLD_LEASE;
        let status = session.status().expect("status");
        assert!(
            !status["gate"].to_string().contains("already waits"),
            "a lapsed proposal is not waiting for its answer: {}",
            status["gate"]
        );
        assert!(
            status["pending_fold"].is_null(),
            "a lapsed proposal's token is not published: {}",
            status["pending_fold"]
        );
    }

    /// A committed economic fold is not followed by an offer over the same rows.
    #[test]
    fn a_committed_economic_fold_is_not_offered_again_over_its_rows() {
        let dir = scratch("committed");
        let mut session = Session::new(dir, "ses_economic_commit", 102_774, economic(20_000));
        let rows = material(150);
        let first = session.sync(&rows, None, None).expect("sync");
        let fold = first["fold"].clone();
        let token = fold["token"].as_str().expect("a token").to_string();
        let committed = sources(&fold);
        session.commit("a short summary of the older rows", &token).expect("commit");
        let next = session.sync(&rows, None, None).expect("sync");
        if next["fold"].is_object() {
            let again = sources(&next["fold"]);
            assert!(
                again.iter().all(|id| !committed.contains(id)),
                "the next offer covers only rows the commit did not fold: {again:?}"
            );
        }
    }
}

//! `acp-oc2d` — the ACP host for OpenCode v2 sessions.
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
//! demand: [`render`] is the single place that decides what the model reads, so
//! drift, excerpts and token accounting all see the same bytes.
//!
//! A monotonic lease bounds how long an abandoned in-memory proposal pins a session.
//! The wall clock is only used to name a stale journal aside on operator reset.

use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs;
use std::io::{self, BufRead, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use acp_txn::identity::RecoveryPoint;
use acp_txn::history::{Authored, History};
use acp_txn::kernel::{
    AcceptOutcome, Binding, BlockRef, Disposition, FoldRange, FrontierPart, Kernel, MsgRef,
    OmitReason, Op, Prepared, ProposalDef, RangePoint, Reconciliation, Rendered, RenderSlot,
    RenderView,
};
use acp_txn::selection::Rollup;
use acp_txn::store::{DurableHost, FloorFile};
use acp_txn::{
    budget, policy, settings, tiers, BlockId, CommitRev, GroupId, Incarnation, MsgId, ProposalId,
    StoreId, ViewId,
};

mod config;

/// Messages kept verbatim at the tail of every projection. The policy also
/// refuses to cut a group, so this is the minimum, not the exact result.
const KEEP_RECENT: usize = 8;

/// Fold once the projection passes this share of the model's window. OpenCode's
/// own compaction is disabled, which also disables its overflow recovery, so the
/// adapter has to stay clear of the limit rather than react to it.
const CEILING_NUM: u64 = 3;
const CEILING_DEN: u64 = 4;

/// Share of the window a block standing for rows may use. A summary that can grow
/// to the whole ceiling stops being an excerpt and becomes a second copy of the
/// conversation with none of its order.
const LEAF_DIVISOR: u64 = 4;

/// Share of the window a block standing for other blocks may use. Looser than a
/// leaf, because restating several summaries costs more than restating rows.
const ROLLUP_DIVISOR: u64 = 3;

/// How many blocks may stand in a projection before the next proposal merges
/// them instead of covering more rows. A frontier that keeps growing is a row of
/// blocks, each charged in full on every request; the merge is the only step that
/// retires one, and it reads summaries rather than rows. Two leaves are enough
/// for the projection to be describing the conversation in more than one place.
const FRONTIER_CAP: usize = 2;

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

/// The largest rendered row a summariser is given, in characters.
///
/// A fold replaces the rows it covers with its own words, so everything the
/// summariser was not shown is gone from every later request with nothing in its
/// place saying so. A row is therefore handed over in full or the fold is not
/// proposed — a truncated excerpt is a silent loss of the very content the fold
/// claims to stand for. The cap exists only so one pathological row cannot build
/// a prompt nobody can pay for, and crossing it is reported as no fold rather
/// than as a shorter fold.
const EXCERPT_ROW_CHARS: usize = 40_000;

/// The largest body one summary call is given, in characters. Same rule as the
/// row cap: over this the plan is not proposed, because the alternative is to
/// leave part of the material out of the prompt that replaces it.
const EXCERPT_TOTAL_CHARS: usize = 160_000;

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

const SUMMARY_INSTRUCTIONS: &str = "Summarise the conversation section below for a later reader who will \
see this summary in place of the original messages. Keep: decisions and their reasons, file paths and \
identifiers, exact values and error text, what was tried and failed, and what remains open. Drop \
pleasantries, repeated status, and output that was already consumed. Write dense bullets under short \
headings. Do not address the reader, do not add commentary about summarising, and do not invent facts \
that are not in the text. Preserve distinctions between observed facts, interpretations, unresolved \
uncertainties, and authorizations. Do not strengthen conclusions beyond their supporting evidence.";

const ROLLUP_INSTRUCTIONS: &str = "Merge the conversation summaries below into one document for a later \
reader who will see it in place of all of them. Everything load-bearing in any input must survive: \
decisions and their reasons, file paths and identifiers, exact values and error text, what was tried and \
failed, and what remains open. Where two inputs disagree, keep both readings and say which is older. Drop \
narrative and repetition, keep the chronology. Write dense bullets under short headings. Do not address \
the reader, do not add commentary about summarising, and do not invent facts that are not in the text. \
Preserve distinctions between observed facts, interpretations, unresolved uncertainties, and \
authorizations. Do not strengthen conclusions beyond their supporting evidence.";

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

/// The state directory and, when it is given, the settings file.
///
/// The first bare argument is the state directory, as it always was; `--settings`
/// may stand before or after it. Anything else is refused rather than read as a
/// directory, because a mistyped flag would otherwise become a second state
/// directory and the daemon would start empty while looking healthy.
fn arguments() -> (PathBuf, Option<PathBuf>) {
    let mut state_dir: Option<PathBuf> = None;
    let mut settings_file: Option<PathBuf> = None;
    let mut argv = std::env::args().skip(1);
    while let Some(argument) = argv.next() {
        if argument == "--settings" {
            let Some(path) = argv.next() else {
                eprintln!("[acp-oc2d] refusing to start: --settings needs a file path");
                std::process::exit(2);
            };
            match settings_path(&path) {
                Ok(path) => settings_file = Some(path),
                Err(detail) => {
                    eprintln!("[acp-oc2d] refusing to start: {detail}");
                    std::process::exit(2);
                }
            }
            continue;
        }
        if argument.starts_with("--") {
            eprintln!("[acp-oc2d] refusing to start: unknown option {argument}");
            std::process::exit(2);
        }
        if state_dir.is_some() {
            eprintln!(
                "[acp-oc2d] refusing to start: unexpected argument {argument}; the state directory is already set"
            );
            std::process::exit(2);
        }
        state_dir = Some(PathBuf::from(argument));
    }
    (
        state_dir.unwrap_or_else(|| PathBuf::from(".acp-oc2")),
        settings_file,
    )
}

fn main() {
    let (state_dir, settings_file) = arguments();
    // Read before the loop, and before any session exists: a file this build
    // cannot read is not a policy to run with, and a daemon that started anyway
    // would be answering requests under numbers nobody chose.
    let policy_file = match settings_file {
        None => None,
        Some(path) => match config::load(&path) {
            Ok(config) => Some(config),
            Err(detail) => {
                eprintln!("[acp-oc2d] refusing to start: {detail}");
                std::process::exit(2);
            }
        },
    };
    let trace = std::env::var_os("ACP_OC2_TRACE").map(|_| state_dir.join("trace.log"));
    let mut daemon = Daemon::new(state_dir, policy_file);
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let reply = daemon.handle(&line);
        if let Some(path) = trace.as_ref() {
            let op = serde_json::from_str::<serde_json::Value>(&line)
                .ok()
                .and_then(|v| v.get("op").and_then(|o| o.as_str()).map(|s| s.to_string()))
                .unwrap_or_else(|| "?".to_string());
            let shown: String = reply.chars().take(2000).collect();
            let entry = format!("{op} -> {shown}\n");
            if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
                let _ = file.write_all(entry.as_bytes());
            }
            eprintln!("[acp-oc2d] {op}");
        }
        if writeln!(stdout, "{}", reply).is_err() {
            break;
        }
        let _ = stdout.flush();
    }
}

struct Daemon {
    dir: PathBuf,
    sessions: HashMap<String, Session>,
    /// Monotonic access counter. Sessions are kept least-recently-used first, so a
    /// long-lived daemon does not accumulate a history for every id it has seen.
    tick: u64,
    /// The settings file, already validated, or `None` for the shipped policy.
    /// Held here rather than read per session: the file is the daemon's policy for
    /// its whole life, and a session that started under one file must not silently
    /// continue under another.
    settings: Option<config::Config>,
}

impl Daemon {
    fn new(dir: PathBuf, settings: Option<config::Config>) -> Daemon {
        Daemon { dir, sessions: HashMap::new(), tick: 0, settings }
    }

    fn handle(&mut self, line: &str) -> String {
        match serde_json::from_str::<serde_json::Value>(line) {
            Ok(req) => {
                let result = match req.get("op").and_then(|v| v.as_str()) {
                    Some("sync") => self.sync(&req),
                    Some("commit") => self.commit(&req),
                    Some("abandon") => self.abandon(&req),
                    // An agent naming the rows itself. The daemon never issues this
                    // on its own: a policy omission is a promise about one
                    // projection, an exclusion is a commitment the store keeps.
                    Some("exclude") => self.exclude(&req),
                    Some("status") => self.status(&req),
                    // The only verb that may retire a journal. Recovery failures
                    // are reported, not repaired: a human decides to reset.
                    Some("reset") => self.reset(&req),
                    Some(other) => Err(Failure::new("unknown_op", other)),
                    None => Err(Failure::new("no_op", "request has no op")),
                };
                match result {
                    Ok(value) => value.to_string(),
                    Err(failure) => failure.to_json(),
                }
            }
            Err(error) => Failure::new("bad_json", &error.to_string()).to_json(),
        }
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
        let id = req
            .get("session")
            .and_then(|v| v.as_str())
            .ok_or_else(|| Failure::new("no_session", "request has no session"))?;
        // Only the original, reversible filename namespace is accepted. Never map
        // an unsafe ID onto an existing journal belonging to another session.
        let legacy_digest_name = id.len() >= 17 && id.as_bytes()[id.len() - 17] == b'-'
            && id.as_bytes()[id.len() - 16..].iter().all(|c| c.is_ascii_hexdigit());
        if id.is_empty() || id.len() > NAME_LIMIT || !id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_') || legacy_digest_name {
            return Err(Failure::new("invalid_session", "session id is unsafe, too long, or ambiguous with a legacy mapped filename"));
        }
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
            let oldest = self.sessions.iter().filter(|(_, s)| s.pending.is_none())
                .min_by_key(|(_, s)| s.last_used).map(|(id, _)| id.clone());
            match oldest {
                Some(id) => { self.sessions.remove(&id); }
                None => return Err(Failure::new("session_capacity", "all resident sessions have pending folds")),
            }
        }
        let dir = self.dir.clone();
        let limit = req.get("limit").and_then(|v| v.as_u64()).unwrap_or(0);
        let settings = self.settings.clone();
        self.tick += 1;
        let tick = self.tick;
        {
            let entry = self
                .sessions
                .entry(id.to_string())
                .or_insert_with(|| Session::new(dir, id, limit).with_settings(settings));
            entry.last_used = tick;
        }
        self.sessions
            .get_mut(id)
            .ok_or_else(|| Failure::new("internal", "the session disappeared while it was being acquired"))
    }

    fn sync(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let session = self.session(req)?;
        if let Some(limit) = req.get("limit").and_then(|v| v.as_u64()) {
            if limit > 0 {
                session.limit = limit;
            }
        }
        let rows = rows_of(req)?;
        session.sync(&rows, req.get("measured"), req.get("overhead"))
    }

    fn commit(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let session = self.session(req)?;
        let summary = req
            .get("summary")
            .and_then(|v| v.as_str())
            .ok_or_else(|| Failure::new("no_summary", "commit has no summary"))?;
        let proposal = req.get("fold").and_then(|v| v.as_str())
            .ok_or_else(|| Failure::new("no_fold", "commit needs a fold token"))?;
        session.commit(summary, proposal)
    }

    fn abandon(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let id = req.get("session").and_then(|v| v.as_str())
            .ok_or_else(|| Failure::new("no_session", "request has no session"))?;
        let token = req.get("fold").and_then(|v| v.as_str())
            .ok_or_else(|| Failure::new("no_fold", "abandon needs a fold token"))?;
        // Never create or evict a session merely to abandon an obsolete proposal.
        if let Some(session) = self.sessions.get_mut(id) {
            if session.pending.as_ref().is_some_and(|pending| pending.token == token) {
                session.pending = None;
            }
        }
        Ok(serde_json::json!({"op":"ok"}))
    }

    /// The host naming rows to exclude for good.
    ///
    /// Kept separate from the automatic path on purpose. The daemon no longer
    /// excludes on its own initiative — a turn that is merely too large is a
    /// promise about one projection, and a promise that can be withdrawn is not
    /// worth an irreversible commit. When the host does ask, it is making the
    /// commitment itself and the kernel's exclusion is the right instrument.
    fn exclude(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let names: Vec<String> = req
            .get("rows")
            .and_then(|v| v.as_array())
            .map(|rows| {
                rows.iter()
                    .filter_map(|row| row.as_str().map(|name| name.to_string()))
                    .collect()
            })
            .unwrap_or_default();
        // Excluding is a deliberate, permanent change, so it may open a session the
        // same way a sync does — unlike `status`, which only looks.
        self.session_allowing_eviction(req, true)?.exclude_rows(&names)
    }

    fn status(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let mut reply = {
            // Looking is not using: a status request never evicts another session.
            let session = self.session_allowing_eviction(req, false)?;
            session.status()?
        };
        // How many sessions this daemon is holding: the value the eviction cap acts
        // on, so an operator can see the bound rather than infer it.
        if let Some(object) = reply.as_object_mut() {
            object.insert("open".into(), serde_json::json!(self.sessions.len()));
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

/// Read the shim's report of the request it dispatched, if it is shaped like one.
///
/// The daemon bills rows; the shim can count the array it actually sends, which
/// includes messages that never had a row. That count is a floor on the message
/// list of the next request — the array changes between turns, so it cannot be
/// this turn's size — and it is only ever used to make a verdict more careful.
/// Nothing here trusts a number it cannot check: a report of no messages, or of
/// fewer tokens than its own character count implies, is refused rather than
/// believed.
fn observation_of(measured: &serde_json::Value) -> Option<Observation> {
    let chars = measured.get("chars")?.as_u64()?;
    let tokens = measured.get("tokens")?.as_u64()?;
    let messages = measured.get("messages")?.as_u64()?;
    if messages == 0 || chars == 0 || tokens.saturating_mul(budget::CHARS_PER_TOKEN) < chars {
        return None;
    }
    Some(Observation { chars, tokens, messages, rev: 0 })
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
    /// Tokens the projection held when the proposal was made, so the commit can
    /// say whether the text it received actually reduced anything.
    tokens: u64,
    /// Ceiling, in `chars / 4` tokens, on the summary this proposal asks for.
    /// A plan that needs more than this is refused at commit instead of quietly
    /// making the projection worse than the one it replaced.
    bound: u64,
}

/// The transaction a proposal will commit: exactly the moves that need text from
/// the model. Structural moves that carry no text — excluding a payload row,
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

/// What the last budget decision was. The plugin acts on `due` alone; the other
/// arms exist so a caller can tell "nothing to fold" from "a fold was possible
/// but the summariser is not reducing the projection".
enum FoldState {
    Idle,
    Due,
    NoSpan(&'static str),
    Declined(&'static str),
}

/// What the shim last measured on the wire: the size of the message array it
/// actually dispatched, in the same `chars / 4` basis this daemon bills with.
///
/// This is a *previous-turn* observation and never a description of the current
/// turn. The daemon bills the rows it stored; the shim dispatches the conversation
/// after a drop, which keeps every message it cannot attribute to a dropped row —
/// an id-less checkpoint, a system notice, anything appended after the rows were
/// read — and those bytes were never in a row. The measurement is therefore used
/// only as a floor: the request was at least this large when it was taken, and a
/// floor can make a verdict more careful, never safer. `rev` is the commit
/// revision it was taken at; a fold moves the revision, so an observation from
/// before a commit describes a request that no longer exists and is dropped rather
/// than aged into a claim about the current one.
#[derive(Clone)]
struct Observation {
    chars: u64,
    tokens: u64,
    messages: u64,
    rev: u64,
}

/// What this turn's request carries outside its message list, as the shim saw it.
///
/// Unlike `Observation` this is *same-turn* evidence: the context hook receives the
/// turn's `system` prompt and `tools` schemas with the messages it forwards, so the
/// shim can size them each time and the daemon never has to assume a constant. Only
/// counts cross the boundary — no prompt text, no schema.
///
/// It is an estimate over the hook's JSON and not the provider's count. On the one
/// measured turn the two encodings differed in both directions — the hook's
/// `system` was larger and its `tools` smaller — so this prices a request without
/// bounding it, and the verdict built on it never says `safe`. The figures are in
/// README and in the staged evidence (`EVIDENCE-frozen-k3732412.md`); they are one
/// turn's, not constants.
///
/// Adding them assumes, rather than proves, that they do not overlap: the hook
/// hands over the messages it forwards plus `system`, and the wire carries those
/// same messages plus a system message built from `system`. Nothing here
/// observes the host's lowering, so if it folds prompt text into `messages` this
/// double-counts that text. The assumption makes the estimate more careful, not
/// exact.
#[derive(Clone, Copy)]
struct Overhead {
    chars: u64,
    system: u64,
    tools: u64,
}

/// Read the shim's overhead report. A report that does not add up is refused
/// rather than half-believed, and refusing it leaves the turn with no overhead
/// evidence — which is reported as `unknown`, not as zero.
fn overhead_of(reported: &serde_json::Value) -> Option<Overhead> {
    let chars = reported.get("chars").and_then(|value| value.as_u64())?;
    let system = reported.get("system").and_then(|value| value.as_u64())?;
    let tools = reported.get("tools").and_then(|value| value.as_u64())?;
    if chars == 0 || system.saturating_add(tools) > chars {
        return None;
    }
    Some(Overhead { chars, system, tools })
}

/// The numbers one proposal is decided by, whichever way they were chosen.
///
/// Both modes resolve to this: the shipped constants, or the fields of a validated
/// settings file. Every decision that used to read a constant now reads a value
/// from here, so "configured" and "shipped" differ in where a number came from and
/// not in the code path that uses it.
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
}

struct Session {
    dir: PathBuf,
    name: String,
    limit: u64,
    host: Option<DurableHost>,
    floor: Option<FloorFile>,
    ids: Vec<String>,
    pending: Option<Pending>,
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
    /// The last size the shim reported for a request it dispatched, stamped with
    /// the revision it was measured at. Cleared by `reset` and by any commit that
    /// moves the revision. See [`Observation`] for why it is a floor and not a
    /// count of the current request.
    observed: Option<Observation>,
    /// This turn's non-message bytes, as the hook reported them. Same-turn
    /// evidence, so it is replaced on every sync rather than aged, and absent when
    /// the host carried neither a prompt nor a schema.
    overhead: Option<Overhead>,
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
    /// The payload rows withheld from the projection under the history they were
    /// withheld for. Written ahead of the reply that leaves them out, so a crash
    /// between the record and the reply leaves the same projection, never one the
    /// shim was not told about. See [`Obligations`].
    obligations: Obligations,
    /// Commits appended since the journal was last rewritten as one checkpoint.
    /// In-memory only: after a restart the journal is long again, so recovery sets
    /// it to one short of the cadence and the first commit compacts.
    commits_since_compact: u32,
    /// What the last checkpoint attempt did, for `status`. A failed attempt is
    /// recorded rather than thrown: it costs disk, not correctness.
    compaction: Option<serde_json::Value>,
    /// The validated settings file this session runs under, or `None` for the
    /// shipped policy. Copied from the daemon when the session is opened, so the
    /// policy cannot change under a store that was recovered against it.
    settings: Option<config::Config>,
    /// Projection size at the last committed fold — the baseline a configured
    /// growth gate counts from. `None` means no fold has been accepted yet, or the
    /// lineage predates the field, and the whole projection counts as growth: a
    /// recovered session must not wait for a threshold it has already passed.
    growth: Option<u64>,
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
/// checkpoints whatever the count says. Two states' worth of a long session,
/// which is what makes the single-digit-megabyte promise hold for a six
/// hundred-turn store.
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

    /// Whether `covered` was already split or refused under this history.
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

    /// What the withheld rows cost while they were rendered.
    fn tokens(&self, history: &History) -> u64 {
        if !self.same_history(history) {
            return 0;
        }
        self.sets.iter().map(|(_, tokens)| *tokens).sum()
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

impl Session {
    fn expire_pending(&mut self) {
        if self.pending.as_ref().is_some_and(|pending| pending.issued.elapsed() >= FOLD_LEASE) {
            self.pending = None;
        }
    }

    fn new(dir: PathBuf, id: &str, limit: u64) -> Session {
        Session {
            dir,
            name: sanitize(id),
            limit,
            host: None,
            floor: None,
            ids: Vec::new(),
            pending: None,
            next_proposal: 1,
            fold_state: FoldState::Idle,
            summary_gain: None,
            stalled_at: None,
            next_id: 1,
            cleared_transition: false,
            last_used: 0,
            observed: None,
            overhead: None,
            suppressed: Suppression::default(),
            obligations: Obligations::default(),
            commits_since_compact: 0,
            compaction: None,
            views_issued: 0,
            settings: None,
            growth: None,
        }
    }

    /// Run this session under an already validated settings file. Kept apart from
    /// [`Session::new`] so the shipped policy needs no argument: a caller that
    /// states nothing gets exactly the numbers this adapter has always used.
    fn with_settings(mut self, settings: Option<config::Config>) -> Session {
        self.settings = settings;
        self
    }

    /// The numbers one proposal is decided by, resolved once per decision.
    ///
    /// Shipped mode returns the constants above, so no expression that reads a
    /// `Policy` can behave differently because a settings *file* was absent: the
    /// only difference is where the numbers came from.
    fn policy(&self) -> Policy {
        let ceiling = self.ceiling_tokens();
        match &self.settings {
            None => Policy {
                ceiling,
                keep_recent: KEEP_RECENT,
                min_covered: 2,
                min_release: 0,
                leaf_divisor: LEAF_DIVISOR,
                rollup_divisor: ROLLUP_DIVISOR,
                frontier_cap: FRONTIER_CAP,
            },
            Some(settings) => Policy {
                ceiling,
                keep_recent: settings.settings.selection.keep_recent,
                min_covered: settings.settings.selection.min_covered,
                min_release: settings.settings.selection.min_release,
                leaf_divisor: settings.leaf_bound_divisor,
                rollup_divisor: settings.rollup_bound_divisor,
                frontier_cap: settings.frontier_cap,
            },
        }
    }

    /// The token budget the projection is held to.
    ///
    /// A configured band is the whole point of stating one, so it replaces the
    /// shipped three quarters rather than capping it: a file that asks for half the
    /// window is not asking for the smaller of half and three quarters.
    fn ceiling_tokens(&self) -> u64 {
        match &self.settings {
            None => ceiling(self.limit),
            Some(settings) => {
                if self.limit == 0 {
                    0
                } else {
                    settings.settings.max_context_pressure.scale_ceil(self.limit)
                }
            }
        }
    }

    /// Whether the projection has reached the budget it is held to.
    ///
    /// The shipped policy compares with `>` because the band is a ceiling to stay
    /// under; a configured band is a share with an at-least boundary, and the
    /// predicate that states it is the one used, so the two do not drift apart by a
    /// token.
    fn pressure_reached(&self, tokens: u64) -> bool {
        match &self.settings {
            None => tokens > ceiling(self.limit),
            Some(settings) => settings.settings.pressure_reached(tokens, self.limit),
        }
    }

    /// The tier a plan distils, as the kernel policy names it.
    ///
    /// Stored tiers are what the file writes and what the kernel keeps: a leaf is
    /// tier 0. The policy speaks one level up — its first distillation rung is
    /// `tiers::SUMMARY` — so the mapping happens here, at the boundary, and no
    /// stored number is renumbered. A frontier deeper than the policy names is
    /// judged by the deepest number it does name, so a deep branch stays mergeable
    /// instead of being stranded by a rung the file never mentions.
    fn policy_rung(tier: u8) -> u8 {
        tier.saturating_add(1).min(tiers::ARCHIVE)
    }

    /// The commit revision of the history a request would be built from. A commit
    /// moves it, which is what makes an observation taken before that commit
    /// describe a request that is no longer the one about to be sent.
    fn commit_rev(&self) -> u64 {
        self.host.as_ref().map(|host| host.kernel.state().commit_rev.0).unwrap_or(0)
    }

    /// Take the size the shim reported for the request it dispatched last turn.
    ///
    /// Stamped with the revision it arrives at, so a later commit — a fold or a
    /// rewrite — invalidates it rather than letting a number about an older
    /// conversation stand in for the current one. A report that does not describe
    /// at least one message, or that claims fewer tokens than the `chars / 4` basis
    /// itself implies, is refused: believing a size the daemon cannot check is the
    /// same error as not counting the content at all, and a refused report leaves
    /// the previous observation standing.
    fn observe(&mut self, measured: Option<&serde_json::Value>) {
        if let Some(observation) = measured.and_then(observation_of) {
            let rev = self.commit_rev();
            self.observed = Some(Observation { rev, ..observation });
        }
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

    fn sync(
        &mut self,
        rows: &[Row],
        measured: Option<&serde_json::Value>,
        overhead: Option<&serde_json::Value>,
    ) -> Result<serde_json::Value, Failure> {
        self.ensure_open(rows)?;
        // Stamped before `reconcile`, which can commit a rewrite and move the
        // revision: a size measured against a history that was rewritten since is a
        // size of a request that no longer exists, and the revision stamp drops it.
        self.observe(measured);
        // Same-turn evidence, so it replaces the last report; a host that carries
        // no prompt and no schema leaves it `None`, which the verdict reports as
        // unknown rather than as zero bytes.
        self.overhead = overhead.and_then(overhead_of);
        let rewrite = self.reconcile(rows)?;
        // Structural moves that need no text happen before the projection is read,
        // so the report describes the state the request will actually be built
        // from: one exclusion or one split per sync, at most, and only while the
        // projection is over budget.
        let structural = self.structure()?;
        let report = self.report()?;
        let fold = self.maybe_propose()?;
        let mut out = report;
        // `maybe_propose` decides the fold state after the report was built, so
        // the budget block is rewritten to describe the decision the caller is
        // about to act on.
        let tokens = out.get("tokens").and_then(|value| value.as_u64()).unwrap_or(0);
        if let Some(object) = out.as_object_mut() {
            object.insert("budget".into(), self.budget_json(tokens));
            if let Some(fold) = fold {
                object.insert("fold".into(), fold);
            }
            if let Some(rewrite) = rewrite {
                object.insert("rewrite".into(), rewrite);
            }
            if let Some(structural) = structural {
                object.insert("structural".into(), structural);
            }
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
        }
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
            // The lineage is the record; the marker is a copy of it that the hook
            // can read before it ever asks this process anything. They are written
            // marker-first, so a crash between the two leaves a marker promising
            // rows the recovered lineage knows nothing about. Rewriting it now
            // makes the store's own record authoritative before any reply is sent,
            // which is what lets the hook treat a surviving marker as real.
            if let Some(host) = self.host.as_ref() {
                self.sync_marker(host)?;
            }
            return Ok(());
        }
        let history = build_history(rows)?;
        self.bootstrap(&history, rows)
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
        write_store(&self.meta_path(), store)?;
        let host = DurableHost::bootstrap(&path, store, history.clone(), incarnation)
            .map_err(|e| Failure::new("bootstrap", &format!("{e:?}")))?;
        self.attach(host, store)
    }

    /// Recover the durable host, or report the first step that refused. Every arm
    /// fails closed: nothing is deleted, renamed or rewritten, so the operator can
    /// read the journal afterwards and decide. The one file that may be removed is
    /// the `.inflight` marker, and only when the transition it announced is already
    /// recorded — see the arm below.
    fn try_recover(&mut self, store: StoreId, history: &History) -> Result<DurableHost, Failure> {
        let scan = acp_txn::store::Journal::read_latest(&self.journal_path(), store)
            .map_err(|e| Failure::new("recovery", &format!("journal unreadable: {e:?}")))?;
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
        self.floor = Some(FloorFile::new(&self.floor_path(), store));
        // A proposal token is spent for the lifetime of the store, and the kernel
        // refuses a reused one (`Fault::TokenReused`). The counter therefore has to
        // resume above every receipt the journal already holds, or the next fold
        // after a restart would present a token the kernel has already seen.
        let applied = host.kernel.state().applied.keys().map(|id| id.0 + 1).max().unwrap_or(1);
        self.next_proposal = self.next_proposal.max(applied);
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
        Ok(())
    }

    /// Explicit reset: the one path that retires a journal.
    ///
    /// The old journal is moved aside rather than deleted — it is the only copy of
    /// the blocks the session had, and a human may want to know why they went — and
    /// the floor and store id that belonged to it are dropped, so the fresh store is
    /// not fenced by another namespace's position. The reply names the side file.
    fn reset(&mut self, rows: &[Row]) -> Result<serde_json::Value, Failure> {
        // A measurement of the request the old store dispatched says nothing about
        // the one this reset bootstraps.
        self.observed = None;
        self.overhead = None;
        fs::create_dir_all(&self.dir).map_err(|e| Failure::new("io", &e.to_string()))?;
        let aside = self.retire(&self.journal_path())?;
        let history = build_history(rows)?;
        self.bootstrap(&history, rows)?;
        Ok(serde_json::json!({
            "op": "ok",
            "ok": true,
            "stale": aside.map(|path| path.display().to_string()),
            "messages": rows.len(),
        }))
    }

    /// Move an unmatched journal aside instead of deleting it, and drop the two
    /// files that described the store it belonged to.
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
        self.host = None;
        self.floor = None;
        self.ids.clear();
        self.pending = None;
        self.summary_gain = None;
        // A reset is a new history: growth measured against the projection of the
        // retired store would be growth against a conversation that no longer
        // exists, so the baseline starts over with everything else.
        self.growth = None;
        self.next_id = 1;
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
        Lineage::parse(&text).map_err(|detail| {
            Failure::new("recovery", &format!("lineage {} is not usable: {detail}", path.display()))
        })
    }

    /// Record the history the kernel now holds. Called after every successful
    /// change to it — bootstrap, append, rewrite — and never in place of one: the
    /// file describes a state the journal already carries.
    ///
    /// The document is O(history), and the hook fires once per step over the same
    /// rows, so an unchanged document is left on disk instead of being rewritten:
    /// a repeated sync would otherwise pay a full atomic write for no new
    /// information. A changed history still rewrites the whole file, which is the
    /// price of being able to rebuild the identity map exactly; the README records
    /// the measured cost.
    fn write_lineage(&self) -> Result<(), Failure> {
        let host = self
            .host
            .as_ref()
            .ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let lineage = Lineage::of(
            &host.history,
            self.next_id,
            &self.suppressed,
            &self.obligations,
            self.growth,
        );
        let bytes = lineage.to_json();
        let path = self.lineage_path();
        let unchanged = match fs::read_to_string(&path) {
            Ok(existing) => existing == bytes,
            Err(_) => false,
        };
        if !unchanged {
            write_atomic(&path, bytes.as_bytes())?;
        }
        // The shim reads this file itself, so it has to describe the record now on
        // disk, not the one that was there before this write.
        self.sync_marker(host)
    }

    /// Where the shim looks for what this session is withholding.
    fn marker_path(&self) -> PathBuf {
        self.dir.join(format!("{}.obligations", self.name))
    }

    /// Keep the shim's copy of the withheld rows in step with the record.
    ///
    /// The marker exists because the reply is not always available: a daemon that
    /// times out, crashes or answers with something unreadable still holds a
    /// promise about rows the next request must not carry, and a shim that only
    /// believed replies would send them. So the marker is written *before* the
    /// lineage records the obligation and before any reply that leaves rows out,
    /// and it is cleared only here — after the lineage write that shows the
    /// obligation is over — never by the shim.
    fn sync_marker(&self, host: &DurableHost) -> Result<(), Failure> {
        let path = self.marker_path();
        let rows = self.obligations.rows(&host.history);
        if rows.is_empty() {
            return match fs::remove_file(&path) {
                Ok(()) => Ok(()),
                Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
                Err(error) => Err(Failure::new(
                    "io",
                    &format!("cannot clear {}: {error}", path.display()),
                )),
            };
        }
        // Every withheld row is counted, not just the ones this daemon can name.
        // A row with no name is one the shim cannot look for in the request, so
        // dropping it here would leave the marker claiming less than the daemon
        // withholds — the shim would check a promise against a shorter list and
        // pass a request that still carries the rest. `unknown` carries that
        // remainder instead, and the shim refuses any marker with one.
        let mut names: Vec<&String> = Vec::new();
        let mut unknown = 0u64;
        for msg in &rows {
            let name = host
                .history
                .items()
                .iter()
                .position(|row| row.id == *msg)
                .and_then(|index| self.ids.get(index))
                .filter(|name| !name.is_empty());
            match name {
                Some(name) => names.push(name),
                None => unknown += 1,
            }
        }
        let body = serde_json::json!({
            "rows": names,
            "unknown": unknown,
            "count": rows.len(),
            "tokens": self.obligations.tokens(&host.history),
        });
        write_atomic(&path, body.to_string().as_bytes())
    }

    /// Remember that `covered` was split or refused, and record it before anything
    /// that depends on the record happens.
    ///
    /// This is the write-ahead half of the rule: a split that is not recorded must
    /// not exist, so the caller records first and prepares the decompose only
    /// afterwards. A failure here leaves the store exactly as it was — the lineage
    /// is atomic, and nothing in the kernel has moved yet.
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
        let incoming: Vec<(String, String)> =
            rows.iter().map(|row| (row.id.clone(), raw_json(&row.raw))).collect();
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
            return self.write_lineage().map(|()| None);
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
        write_atomic(&inflight_path, inflight_body().as_bytes())?;
        host.history.rewrite(&authored).map_err(|e| Failure::new("rewrite", &format!("{e:?}")))?;
        // Ids the rewrite minted are spent whether or not its state is ever recorded,
        // so the counter moves with the history that mints them.
        self.next_id += fresh as u64;
        if fault_once(&FAULT_RECONCILE) {
            return Err(Failure::new(
                "reconcile",
                "injected fault: the rewrite is in memory and nothing is recorded (ACP_OC2_FAULT=reconcile)",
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
                    "injected fault: the blocks are invalidated and the rows are unaccounted (ACP_OC2_FAULT=reproject)",
                ));
            }
            match Self::reproject(host, ProposalId(reproposal), self.floor.as_ref(), &mut floor_failure)? {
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
        let prepared = host
            .kernel
            .prepare(&host.history, def)
            .map_err(|e| Failure::new("prepare", &format!("{e:?}")))?;
        let (outcome, commit_rev) =
            host.accept(&prepared).map_err(|e| Failure::new("accept", &format!("{e:?}")))?;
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

    /// The committed projection.
    ///
    /// The kernel renders only a history whose every row has an accepted
    /// disposition, and `sync` re-accounts in the same pass that a rewrite invalidates
    /// blocks, so an incomplete accounting cannot outlive a sync. If it ever does,
    /// the kernel's own refusal is the honest answer: the rows are there, but nothing
    /// was accepted for them and inventing a fallback view would hide that.
    fn view(&mut self) -> Result<RenderView, Failure> {
        self.views_issued = self.views_issued.saturating_add(1);
        let host = self.host.as_mut().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        host.kernel
            .issue_render_view(&host.history)
            .map_err(|e| Failure::new("projection", &format!("{e:?}")))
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
        let mut kept: HashSet<MsgId> = HashSet::new();
        let mut projection: Vec<serde_json::Value> = Vec::with_capacity(rendered.len());
        for item in &rendered {
            match item {
                Rendered::Message { msg, .. } => {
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
                    projection.push(serde_json::json!({
                        "kind": "message",
                        "id": name,
                    }));
                }
                Rendered::Summary { block, summary, covers, at, .. } => {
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
                        ids.push(self.oc2_id(host, *msg)?);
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
        // Withheld rows are not sent, so they are not part of what this turn costs.
        // The names go out with the count: the shim checks that the request it is
        // about to dispatch really does not carry them, and a promise it cannot see
        // is a promise it cannot keep.
        let withheld_tokens = rendered_withheld_tokens(&rendered, &withheld);
        let withheld_names: Vec<String> = withheld
            .iter()
            .filter_map(|msg| {
                host.history
                    .items()
                    .iter()
                    .position(|row| row.id == *msg)
                    .and_then(|index| self.ids.get(index).cloned())
                    .filter(|name| !name.is_empty())
            })
            .collect();
        let tokens = rendered_tokens(&rendered).saturating_sub(withheld_tokens);
        let mut out = serde_json::json!({
            "op": "ok",
            "projection": projection,
            "keep": keep,
            "drop": drop,
            "tokens": tokens,
            "withheld": {
                "rows": withheld.len(),
                "tokens": withheld_tokens,
                "ids": withheld_names,
            },
            "headroom": self.ceiling_tokens().saturating_sub(tokens),
            // How many render views this session has asked the kernel for, ever.
            // A view is a reference a decision holds, and the report itself holds
            // none, so a turn that only asks "does this fit?" leaves this number
            // where it was. It is here so a check can see that.
            "views": self.views_issued,
            "budget": self.budget_json(tokens),
        });
        if let Some(object) = out.as_object_mut() {
            object.insert("fold".into(), serde_json::Value::Null);
        }
        Ok(out)
    }


    /// How the numbers here relate to the window, and to each other.
    ///
    /// `tokens` is the projection: `chars / 4` over the rows this daemon stored and
    /// the summary it holds. `dispatch` is the verdict for those bytes, which is
    /// what the daemon can act on: `safe` under the soft ceiling, `soft` between the
    /// ceiling and the window (the margin is gone but the turn will go through),
    /// `unsafe` past the window (the provider will refuse it, and OC2's own overflow
    /// recovery is off while the plugin owns compaction).
    ///
    /// `observed` is the size the shim measured for the request *it* dispatched on
    /// the previous turn — the conversation after the drop, which keeps every
    /// message no row describes. It is a floor and not this turn's size, so it is
    /// used only to make the verdict more careful: a request that was already over
    /// the window is not called safe because the rows happen to be small. A commit
    /// moves the revision and the observation goes with it, because then it
    /// describes a request that is not the one about to be sent.
    ///
    /// `request_tokens` adds this turn's non-message bytes — the system prompt and
    /// the tool schemas, as the shim counted them in the hook event the request
    /// came from. That the two are disjoint from the message list is an
    /// assumption, not an observation: the hook's `messages` and the wire's
    /// messages-including-system are taken to be one list plus one built from
    /// `system`, so the addition is meant to count each byte once, but nothing
    /// here watches the host's lowering and a host that folds prompt text into
    /// `messages` would be counted twice. It is still not the provider's count: the hook's
    /// JSON and the provider's lowering differ in both directions (in the one
    /// measured turn the hook's `system` was larger and its `tools` smaller), so
    /// `request_safety` is never `safe` — it is `unsafe`/`soft` when the estimate is
    /// already past the window or ceiling, `under` when it is not, and `unknown`
    /// when the host reported no overhead at all or no limit is known.
    fn budget_json(&self, tokens: u64) -> serde_json::Value {
        let ceiling = self.ceiling_tokens();
        // An observation only says anything about the history it was taken from.
        let observed = self
            .observed
            .as_ref()
            .filter(|observation| observation.rev == self.commit_rev());
        let dispatch_tokens =
            observed.map_or(tokens, |observation| observation.tokens.max(tokens));
        let dispatch = if self.limit == 0 {
            "unknown"
        } else if dispatch_tokens > self.limit {
            "unsafe"
        } else if dispatch_tokens > ceiling {
            "soft"
        } else {
            "safe"
        };
        let request_tokens = self.overhead.map(|overhead| {
            dispatch_tokens
                + overhead.system.div_ceil(budget::CHARS_PER_TOKEN)
                + overhead.tools.div_ceil(budget::CHARS_PER_TOKEN)
        });
        let request_safety = match (self.limit, request_tokens) {
            (0, _) | (_, None) => "unknown",
            (limit, Some(request)) if request > limit => "unsafe",
            (_, Some(request)) if request > ceiling => "soft",
            _ => "under",
        };
        let (fold, note) = match &self.fold_state {
            FoldState::Idle => ("none", serde_json::Value::Null),
            FoldState::Due => ("due", serde_json::Value::Null),
            FoldState::NoSpan(reason) => ("none", serde_json::Value::from(*reason)),
            FoldState::Declined(reason) => ("declined", serde_json::Value::from(*reason)),
        };
        serde_json::json!({
            "limit": self.limit,
            "ceiling": ceiling,
            "tokens": tokens,
            "basis": "chars/4 estimate",
            "scope": "hook-visible messages",
            "dispatch": dispatch,
            "dispatch_tokens": dispatch_tokens,
            "observed": observed.map(|observation| serde_json::json!({
                "chars": observation.chars,
                "tokens": observation.tokens,
                "messages": observation.messages,
                "taken": "previous turn",
            })),
            "overhead": self.overhead.map(|overhead| serde_json::json!({
                "chars": overhead.chars,
                "system": overhead.system,
                "tools": overhead.tools,
                "tokens": overhead.chars.div_ceil(budget::CHARS_PER_TOKEN),
                "taken": "this turn",
            })),
            "request_tokens": request_tokens,
            "request_safety": request_safety,
            "request_note": "the estimate prices the hook's system prompt and tool schemas, not the provider's lowering of them: the two differ in both directions, so `under` is not a promise and this verdict never says `safe`",
            "fold": fold,
            "note": note,
            "summary_gain": self.summary_gain,
        })
    }

    fn status(&mut self) -> Result<serde_json::Value, Failure> {
        let view = self.view()?;
        let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let state = host.kernel.state();
        let tokens = view_tokens(&view);
        Ok(serde_json::json!({
            "op": "ok",
            "messages": host.history.len(),
            "blocks": state.blocks.len(),
            "active_blocks": state.blocks.values().filter(|block| block.is_active()).count(),
            "epoch": state.epoch.0,
            "commit_rev": state.commit_rev.0,
            "history_rev": host.history.rev().0,
            "tokens": tokens,
            "headroom": self.ceiling_tokens().saturating_sub(tokens),
            "pending_fold": self.pending.as_ref().map(|p| &p.token),
            // The last checkpoint, or the reason there was none: a checkpoint is an
            // optimisation of the file, so its failure is reported rather than
            // raised, and `status` is where a human can see which happened.
            "compaction": self.compaction.clone(),
            // Tier accounting for the checks: a block's generation is what decides
            // which pairs may merge, and the projection alone cannot show it. The
            // list carries retired blocks too, so a parent's children can be read
            // after the merge that retired them.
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
        self.fold_state = FoldState::Idle;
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
        if !self.pressure_reached(tokens) {
            self.pending = None;
            // A stall is about this episode, not forever: the size it recorded
            // described a projection that no longer exists, and keeping it would
            // refuse a fold the next time the window tightens, before any new
            // material had a chance to gain. The suppression record deliberately
            // is *not* cleared here — a block that was split must not be merged
            // back merely because the projection fits again, and a merge refused
            // over its bound must not be asked for again on the next quiet turn.
            // Only a change to the host's rows ends either.
            self.stalled_at = None;
            return Ok(None);
        }
        // A settings file states when a fold is worth proposing, not only when it
        // is safe: how much the projection must have grown since the last accepted
        // fold, and how much mass must be pending. Both are read through the
        // predicates that own those boundaries. Without a file this gate does not
        // exist, which is what keeps the shipped behaviour unchanged — the ceiling
        // alone has always been the trigger.
        if let Some(configured) = &self.settings {
            let growth = settings::growth(tokens, self.growth.unwrap_or(0));
            let declined = (!configured.settings.nudge_due(tokens, growth)).then_some(
                "the projection has not grown past the configured gate since the last fold",
            );
            if let Some(reason) = declined {
                self.fold_state = FoldState::Declined(reason);
                return Ok(None);
            }
        }
        // A fold whose summary was exactly as large as the rows it swallowed
        // leaves the projection the same size. Folding more rows cannot help:
        // the next bound is that material's own share, so the next summary is
        // again allowed to be as large as what it replaces. Trying anyway would
        // spend a model call per turn and never move the request — a loop, not a
        // recovery. The daemon stops and says so, and the budget report carries
        // the request as it stands: an explicit `unsafe`, not a silent retry.
        // New material clears the memory, because the next fold has rows the
        // failed one never saw.
        if self.summary_gain.map(|gain| gain <= 0).unwrap_or(false)
            && self.stalled_at.map(|size| tokens <= size).unwrap_or(false)
        {
            self.fold_state = FoldState::Declined("the last summary did not reduce the projection");
            return Ok(None);
        }
        // Over budget and with no reason to stand down: this turn is going to make
        // a proposal, so it is the point where a view is worth issuing.
        let view = self.view()?;
        let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        // Keep the recent tail, but never so much of it that no fold is possible,
        // and never so much that the tail alone is over half the ceiling: with a
        // small window the tail is itself the reason the projection cannot come
        // back under budget.
        let keep = fit_keep(&view, limit, policy.keep_recent);
        let withheld = self.obligations.rows(&host.history);
        let Some(plan) = plan_for(host, &view, keep, &self.suppressed, &self.ids, &withheld, &policy)
        else {
            self.fold_state = FoldState::NoSpan(no_span_reason(&view));
            return Ok(None);
        };
        let replaced = plan.replaces(&view, host);
        // Three gates about *this* plan rather than the turn: what it would
        // release, and whether the tier it distils has reached the mass the file
        // asks for. Each declines in its own terms so the status reply names the
        // number that stood in the way instead of reporting a silent nothing.
        if let Some(configured) = &self.settings {
            let declined = if replaced < policy.min_release {
                Some("this plan releases fewer tokens than the configured minimum")
            } else if !configured.settings.pressure_benefit_sufficient(replaced, self.limit) {
                Some("this plan does not release the configured share of the window")
            } else if !configured
                .settings
                .tier_nudge_due(Session::policy_rung(plan.tier(host)), replaced, self.limit)
            {
                Some("this tier has not reached the configured mass threshold")
            } else {
                None
            };
            if let Some(reason) = declined {
                self.fold_state = FoldState::Declined(reason);
                return Ok(None);
            }
        }
        let bound = plan.bound(limit, replaced, &policy);
        let parent = plan.parent();
        let Some((shown, body)) = self.excerpt(host, &plan)? else {
            // The material is larger than a prompt can carry in full. Proposing it
            // anyway would summarise part of a row and delete the rest, so no fold
            // is offered and the budget says so: the request stands as it is, which
            // is the explicit failure the adapter is allowed to produce.
            self.pending = None;
            self.fold_state = FoldState::NoSpan(
                "the rows this fold would cover are larger than a summary prompt can carry in full; they are left verbatim rather than half-read",
            );
            return Ok(None);
        };
        // Independent random wire token prevents late responses matching a new
        // proposal after eviction or daemon restart, even if kernel IDs repeat.
        let mut nonce = [0u8; 16];
        fs::File::open("/dev/urandom")
            .and_then(|mut f| f.read_exact(&mut nonce))
            .map_err(|e| Failure::new("entropy", &format!("cannot mint fold token: {e}")))?;
        let token: String = nonce.iter().map(|b| format!("{b:02x}")).collect();
        let proposal = self.next_proposal;
        self.next_proposal += 1;
        let prompt = format!(
            "{}\n\nWrite at most {bound} tokens: this fold stands for {replaced} tokens of history, and a longer summary is refused, leaving the rows as they are.\n\n{}",
            plan.instructions(),
            body
        );
        self.pending = Some(Pending {
            proposal,
            token: token.clone(),
            issued: Instant::now(),
            plan,
            tokens,
            bound,
        });
        self.fold_state = FoldState::Due;
        Ok(Some(serde_json::json!({
            "id": token,
            "first_n": shown.len(),
            "parent": parent,
            "bound": bound,
            "replaces": replaced,
            "prompt": prompt,
        })))
    }

    /// The text the summariser reads for this plan: the rows a fold covers, or the
    /// summaries a rollup replaces. Each piece is labelled with the host id or the
    /// block the reader will see in its place, so the answer can be checked against
    /// the same rows afterwards.
    ///
    /// `None` means the material does not fit a prompt in full. The plan is then
    /// not proposed at all: a summary built from part of a row would delete the
    /// rest of it, and nothing downstream could tell that it had.
    fn excerpt(&self, host: &DurableHost, plan: &Plan) -> Result<Option<(Vec<String>, String)>, Failure> {
        let mut shown = Vec::new();
        let mut body = String::new();
        match plan {
            Plan::Fold { span } => {
                for id in &span.covered {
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
                    if oc2.is_empty() {
                        return Err(Failure::new(
                            "id_gap",
                            &format!("history position {position} carries no host id, so the fold cannot be attributed"),
                        ));
                    }
                    shown.push(oc2.clone());
                    let content = &host.history.items()[position].content;
                    let rendered = render_content(content);
                    if rendered.chars().count() > EXCERPT_ROW_CHARS
                        || body.chars().count().saturating_add(rendered.chars().count()) > EXCERPT_TOTAL_CHARS
                    {
                        return Ok(None);
                    }
                    body.push_str(&format!("\n### {} ({})\n{}\n", oc2, kind_of(content), rendered));
                }
            }
            Plan::Rollup { rollup } => {
                for block in &rollup.children {
                    let section = summary_section(host, *block);
                    if body.chars().count().saturating_add(section.chars().count()) > EXCERPT_TOTAL_CHARS {
                        return Ok(None);
                    }
                    body.push_str(&section);
                }
            }
        }
        Ok(Some((shown, body)))
    }
    fn commit(&mut self, summary: &str, proposal: &str) -> Result<serde_json::Value, Failure> {
        let text = summary.trim();
        if text.is_empty() {
            return Err(Failure::new("empty_summary", "a fold needs a non-empty summary"));
        }
        self.expire_pending();
        let pending = self.pending.clone().ok_or_else(|| Failure::new("no_fold", "no fold is pending"))?;
        if proposal != pending.token {
            return Err(Failure::new("stale_fold", "the requested fold is not the pending one"));
        }
        // A summary past the bound the proposal was issued with makes the
        // projection worse than the one it was meant to fix. Refusing here leaves
        // the projection exactly as it was and the next sync proposes again; a
        // wrong answer never becomes state.
        let size = budget::estimate_tokens(text);
        if size > pending.bound {
            self.pending = None;
            self.fold_state = FoldState::Idle;
            if let Plan::Rollup { rollup } = &pending.plan {
                // The merge is refused, so it must not be offered again until the
                // host's rows change: an answer that came back over its bound is
                // the same merge, asked a second time, with the same outcome. The
                // record is written before the error is returned, so a crash
                // between here and the next sync cannot cost the suppression; if
                // it cannot be written, that is reported instead of the refusal,
                // because a refusal the daemon cannot remember is one it would
                // repeat.
                let covered: BTreeSet<MsgId> = rollup.covered.iter().copied().collect();
                if let Err(error) = self.remember(covered) {
                    return Err(Failure::new(
                        "merge_memory",
                        &format!(
                            "the merge was refused as over bound ({size} tokens for {}) and could not be remembered: {}; nothing was applied",
                            pending.bound, error.detail
                        ),
                    ));
                }
            }
            return Err(Failure::new(
                "over_bound",
                &format!("the summary is {size} tokens; this proposal allowed {}", pending.bound),
            ));
        }
        let host = self.host.as_mut().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        // `prepare` resolves `base_view` against an issued view, not against the
        // render view the budget was measured on, so the commit issues its own.
        let base = host
            .kernel
            .issue_view(&host.history)
            .map_err(|e| Failure::new("view", &format!("{e:?}")))?;
        let def = match &pending.plan {
            Plan::Fold { span } => {
                let (start, end) = covered_range(host, base, &span.covered)?;
                let covered: HashSet<MsgId> = span.covered.iter().copied().collect();
                // Everything the span does not fold is *carried*, not retained:
                // a projection can hold more than one block now, and `retain` on
                // a row another block still stands for would withdraw its
                // coverage while the block kept naming it — the same bytes
                // rendered once verbatim and once inside a summary.
                let dispositions = host
                    .history
                    .items()
                    .iter()
                    .map(|message| {
                        if covered.contains(&message.id) {
                            Disposition::cover(message.id, 0)
                        } else {
                            Disposition::carry(message.id)
                        }
                    })
                    .collect();
                // A fold covers rows and nothing else: no child block, so the
                // range starts at a message and the block this makes stands above
                // its own rows alone.
                let children: Vec<BlockId> = Vec::new();
                ProposalDef {
                    id: ProposalId(pending.proposal),
                    base_view: base,
                    ops: vec![Op::FoldRange {
                        range: FoldRange { start: RangePoint::Msg(start), end: RangePoint::Msg(end) },
                        children,
                        summary: text.to_string(),
                        tier: LEAF_TIER,
                    }],
                    dispositions,
                }
            }
            Plan::Rollup { rollup } => rollup
                .proposal(&host.kernel, &host.history, ProposalId(pending.proposal), base, text)
                .map_err(|e| Failure::new("prepare", &format!("{e}")))?,
        };
        let prepared = host
            .kernel
            .prepare(&host.history, def)
            .map_err(|e| Failure::new("prepare", &format!("{e:?}")))?;
        let (accept, commit_rev) = apply(host, prepared)?;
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
        let mut reply = self.report()?;
        if let Some(object) = reply.as_object_mut() {
            object.insert("accept".into(), serde_json::Value::from(accept));
        }
        if let Some(after) = reply.get("tokens").and_then(|value| value.as_u64()) {
            let gain = pending.tokens as i64 - after as i64;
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
            self.write_lineage()?;
            if let Some(object) = reply.as_object_mut() {
                object.insert("budget".into(), self.budget_json(after));
            }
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
        let tokens = rendered_tokens(&rendered).saturating_sub(rendered_withheld_tokens(&rendered, &withheld));
        Ok((tokens, rendered.len()))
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
        let mut remaining = start_slots.saturating_add(blocks).saturating_add(1);
        let mut moves = 0usize;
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
            let moved = match self.omit_payload(limit, &policy)? {
                Some(reply) => Some(reply),
                None => self.split_rollup(limit, &policy)?,
            };
            let Some(reply) = moved else { break };
            moves += 1;
            remaining -= 1;
            last = Some(reply);
            let after = match self.rendered_sent() {
                Ok((tokens, _)) => tokens,
                Err(_) => before,
            };
            if after >= before {
                break;
            }
        }
        match last {
            Some(mut reply) => {
                if let Some(object) = reply.as_object_mut() {
                    if moves > 1 {
                        object.insert("moves".into(), serde_json::Value::from(moves));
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
    fn omit_payload(&mut self, limit: u64, policy: &Policy) -> Result<Option<serde_json::Value>, Failure> {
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
                .collect();
            let withheld = self.obligations.rows(&host.history);
            payload_exchange(&view, &host.history, limit, fit_keep(&view, limit, policy.keep_recent), &self.ids, &covered, &withheld)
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
            .map(slot_tokens)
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
        // The shim's copy goes first: if the process dies between this write and
        // the lineage, the next start sees a marker for an obligation the record
        // does not hold, and clears it once the lineage is written — a shim that
        // fails closed for one turn is the safe direction, a shim that sends rows
        // the daemon meant to leave out is not.
        {
            let host = self
                .host
                .as_ref()
                .ok_or_else(|| Failure::new("closed", "session is not open"))?;
            if let Err(error) = self.sync_marker(host) {
                self.obligations = before;
                return Err(Failure::new(
                    "obligation",
                    &format!(
                        "the withheld rows could not be announced: {}; the turn keeps its rows",
                        error.detail
                    ),
                ));
            }
        }
        if let Err(error) = self.write_lineage() {
            self.obligations = before;
            // The lineage does not hold this obligation, so neither may the marker:
            // clear it rather than leave a shim refusing turns for a promise no
            // record backs.
            let _ = fs::remove_file(self.marker_path());
            return Err(Failure::new(
                "obligation",
                &format!(
                    "the withheld rows could not be recorded: {}; the turn keeps its rows",
                    error.detail
                ),
            ));
        }
        // A pending prompt described a projection this omission just changed; its
        // range may no longer exist.
        self.pending = None;
        self.fold_state = FoldState::Idle;
        // A crash exactly between the record and the reply: the marker and the
        // lineage are durable, and this turn never answers. `ACP_OC2_FAULT=gap`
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

    /// Exclude rows the host asked to exclude, permanently.
    ///
    /// This is the kernel's own exclusion, kept for an agent that names the rows
    /// itself. The daemon never reaches for it on its own any more: a policy
    /// omission is a promise to the shim about one projection, while this is a
    /// commitment the store keeps, and a decision made on the host's behalf is
    /// not worth an irreversible commit.
    fn exclude_rows(&mut self, names: &[String]) -> Result<serde_json::Value, Failure> {
        let (payload, cost) = {
            let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
            let mut payload: Vec<MsgId> = Vec::with_capacity(names.len());
            let mut cost = 0u64;
            for name in names {
                let Some(position) = self.ids.iter().position(|known| known == name) else {
                    return Err(Failure::new("unknown_id", &format!("no row answers to {name}")));
                };
                let Some(row) = host.history.items().get(position) else {
                    return Err(Failure::new("unknown_id", &format!("no row answers to {name}")));
                };
                payload.push(row.id);
                cost += budget::estimate_tokens(stored_text(&row.content));
            }
            (payload, cost)
        };
        if payload.is_empty() {
            return Err(Failure::new("empty_exclude", "an exclusion names no rows"));
        }
        // An exclusion is permanent in the store, so the shim needs the same
        // durable promise an omission gets. The projection stops naming these rows,
        // and that is exactly why the promise matters: a projection the shim cannot
        // apply — refused, unreadable, or never delivered because the daemon went
        // away — falls back to what the host built, and that carries them again.
        // The record is written ahead of the exclusion: a crash between the two
        // leaves rows withheld that nothing has excluded yet, which costs the
        // projection a little and leaks nothing; the reverse order would put the
        // rows back on the wire. A refused exclusion takes the record back.
        let withheld: BTreeSet<MsgId> = payload.iter().copied().collect();
        let before = self.obligations.clone();
        {
            let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
            self.obligations.record(&host.history, withheld, cost)?;
        }
        if let Err(error) = self.write_lineage() {
            self.obligations = before.clone();
            let _ = fs::remove_file(self.marker_path());
            return Err(Failure::new(
                "obligation",
                &format!("the excluded rows could not be announced: {}; nothing was excluded", error.detail),
            ));
        }
        match self.commit_exclusion(&payload) {
            Ok(reply) => Ok(reply),
            Err(error) => {
                self.obligations = before;
                let _ = self.write_lineage();
                Err(error)
            }
        }
    }

    /// Make one exclusion permanent in the store.
    ///
    /// Split out of [`Session::exclude_rows`] so the durable promise around it can
    /// be written while no mutable borrow of the host is alive: the promise goes
    /// first, the exclusion second, and a failure here is rolled back by the
    /// caller.
    fn commit_exclusion(&mut self, payload: &[MsgId]) -> Result<serde_json::Value, Failure> {
        let host = self.host.as_mut().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        // Same answer `oc2_id` gives, spelled out because the host borrow here is
        // mutable and `oc2_id` takes `&self`: the two fields are disjoint, so the
        // borrow checker is satisfied by reading `self.ids` beside `self.host`.
        let position = host.history.position(payload[0]).ok_or_else(|| {
            Failure::new("id_gap", "a projected message is not in the history; the projection cannot name it")
        })?;
        let label = self.ids.get(position).cloned().ok_or_else(|| {
            Failure::new(
                "id_gap",
                &format!("the history row at {position} has no host id; the projection cannot name it"),
            )
        })?;
        // The id is burned before anything can fail. A proposal id names one
        // proposal for the life of the store: reusing it after a commit whose floor
        // lagged is refused by the kernel as `TokenReused`, and the counter would
        // never advance again. A gap costs nothing; a reuse costs the session.
        let proposal = self.next_proposal;
        self.next_proposal = proposal + 1;
        let base = host
            .kernel
            .issue_view(&host.history)
            .map_err(|e| Failure::new("view", &format!("{e:?}")))?;
        let Some(issued) = host.kernel.view(base) else {
            return Err(Failure::new("view", "the kernel issued a view it does not hold"));
        };
        let mut references = Vec::with_capacity(payload.len());
        for id in payload {
            let Some(reference) = issued.msg_ref(*id) else {
                return Err(Failure::new("range_gone", "the view does not carry a row to exclude"));
            };
            references.push(reference);
        }
        let dispositions = host
            .history
            .items()
            .iter()
            .map(|message| {
                if payload.contains(&message.id) {
                    Disposition::omit(message.id, OmitReason::PolicyBudget)
                } else {
                    Disposition::carry(message.id)
                }
            })
            .collect();
        let def = ProposalDef {
            id: ProposalId(proposal),
            base_view: base,
            ops: references.into_iter().map(|message| Op::Exclude { message }).collect(),
            dispositions,
        };
        let prepared = host
            .kernel
            .prepare(&host.history, def)
            .map_err(|e| Failure::new("prepare", &format!("{e:?}")))?;
        let (accept, commit_rev) = apply(host, prepared)?;
        if let Some(rev) = commit_rev {
            self.advance(rev, &accept)?;
        }
        self.pending = None;
        self.fold_state = FoldState::Idle;
        Ok(serde_json::json!({
            "op": "ok",
            "kind": "exclude",
            "id": label,
            "rows": payload.len(),
            "accept": accept,
        }))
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
    fn split_rollup(&mut self, limit: u64, policy: &Policy) -> Result<Option<serde_json::Value>, Failure> {
        let target = {
            let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
            let withheld = self.obligations.rows(&host.history);
            let blocks = &host.kernel.state().blocks;
            let mut over: Vec<(u64, BlockId, BTreeSet<MsgId>)> = Vec::new();
            for (id, block) in blocks {
                if !block.is_active() || block.children.is_empty() {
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
        let prepared = host
            .kernel
            .prepare(&host.history, def)
            .map_err(|e| Failure::new("prepare", &format!("{e:?}")))?;
        let (accept, commit_rev) = apply(host, prepared)?;
        if let Some(rev) = commit_rev {
            self.advance(rev, &accept)?;
        }
        // The split replaced a block the pending prompt may have referred to.
        self.pending = None;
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
        // must survive. `ACP_OC2_FAULT=floor` arms it once, in a debug build only.
        if fault_once(&FAULT_FLOOR) {
            return Err(Failure::new(
                "floor",
                &format!(
                    "injected fault: the floor was not advanced after {rev:?}; the commit ({accept}) is applied and the floor lags it (ACP_OC2_FAULT=floor)"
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
        if self.commits_since_compact < COMPACT_EVERY && bytes < COMPACT_BYTES {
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
                self.compaction = Some(serde_json::json!({
                    "bytes_before": done.bytes_before,
                    "bytes_after": done.bytes_after,
                    "records_removed": done.records_removed,
                    "commit_rev": done.commit_rev.0,
                }));
                // The checkpoint has replaced the journal and nothing else has
                // happened yet: the process dies here with the store holding one
                // committed pair and the reply never sent. `ACP_OC2_FAULT=compact`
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
fn fit_keep(view: &RenderView, ceiling: u64, keep_recent: usize) -> usize {
    let len = view.slots.len();
    let mut keep = keep_recent.min(len.saturating_sub(2));
    let target = (ceiling / 2).max(1);
    while keep > 2 {
        let tail: u64 = view.slots[len - keep..].iter().map(slot_tokens).sum();
        if tail <= target {
            break;
        }
        keep -= 1;
    }
    keep
}

/// Why no span could be proposed, in the caller's terms. A single row too large
/// to fold is a different situation from a projection that is simply all summary.
fn no_span_reason(view: &RenderView) -> &'static str {
    match view.slots.as_slice() {
        [] => "there is nothing to fold",
        [_] => match &view.slots[0] {
            RenderSlot::Summary { .. } => "the summary stands alone",
            RenderSlot::Message { .. } => "a single message fills the window",
        },
        _ => "no fold fits the window",
    }
}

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

fn next_span(
    host: &DurableHost,
    view: &RenderView,
    keep: usize,
    names: &[String],
    withheld: &BTreeSet<MsgId>,
    min_covered: usize,
) -> Option<Span> {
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
                if candidate.covered.len() >= min_covered {
                    return Some(Span { covered: candidate.covered });
                }
            }
        }
    }
    // A run that starts after a standing block becomes its own leaf, so blocks
    // accumulate as bounded leaves instead of every fold swallowing the one
    // before it. Merging them is the rollup's job, and it costs one summary of
    // summaries rather than a second read of the rows.
    run_span(host, view, keep, names, withheld, min_covered)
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

/// The oldest run of plain messages that lies wholly outside the kept tail.
///
/// A run is bounded by two summaries or by the tail, which is exactly the shape
/// the kernel can replace with one block without disturbing either neighbour.
/// The run is trimmed by `whole_run` so it never cuts a group: a tool call and
/// its result are one indivisible exchange, and summarising the call while the
/// result stays verbatim loses the pair the model needs to interpret both. The
/// test is against every member of every group the run touches, not only its
/// last row, because an exchange is not always contiguous.
fn run_span(
    host: &DurableHost,
    view: &RenderView,
    keep: usize,
    names: &[String],
    withheld: &BTreeSet<MsgId>,
    min_covered: usize,
) -> Option<Span> {
    let end_index = view.slots.len().checked_sub(keep)?;
    let mut index = 0usize;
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
        if !named(names, host, msg.id) || withheld.contains(&msg.id) {
            index += 1;
            continue;
        }
        let start = index;
        while index < end_index {
            let RenderSlot::Message { msg } = &view.slots[index] else { break };
            if !named(names, host, msg.id) || withheld.contains(&msg.id) {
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
        return Some(Span { covered });
    }
    None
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

fn ceiling(limit: u64) -> u64 {
    limit.saturating_mul(CEILING_NUM) / CEILING_DEN
}

/// Tokens the model reads for this projection.
///
/// A message slot is billed from the row as it is stored, and a summary slot from
/// its summary alone. Nothing is re-rendered for the count and nothing is clipped:
/// the display caps exist for readers, and a budget built on them would call a
/// request `safe` that the provider refuses.
fn view_tokens(view: &RenderView) -> u64 {
    view.slots.iter().map(slot_tokens).sum()
}

/// The same sum, taken from a pure rendering.
///
/// `Kernel::render` walks the committed state and returns the sequence; it issues
/// no view, so nothing is retained for a measurement. The report is a report: it
/// prices the projection it is about to describe and hands back no reference the
/// kernel would have to keep, which is one less thing that has to survive a
/// restart and one less place the durable store can grow.
fn rendered_tokens(rendered: &[Rendered]) -> u64 {
    rendered
        .iter()
        .map(|item| match item {
            Rendered::Message { content, .. } => budget::estimate_tokens(stored_text(content)),
            Rendered::Summary { summary, .. } => budget::estimate_tokens(summary),
        })
        .sum()
}

/// What the rows this history withholds would have cost, from a pure rendering.
fn rendered_withheld_tokens(rendered: &[Rendered], withheld: &BTreeSet<MsgId>) -> u64 {
    rendered
        .iter()
        .filter(|item| matches!(item, Rendered::Message { msg, .. } if withheld.contains(msg)))
        .map(|item| match item {
            Rendered::Message { content, .. } => budget::estimate_tokens(stored_text(content)),
            Rendered::Summary { .. } => 0,
        })
        .sum()
}

/// Counts what the model actually reads, not what a report shows.
///
/// The display rendering lists attachments by count rather than by content, and
/// nothing else is shortened. The provider receives the row whole, so budgeting on
/// the rendered text would bill an attached file as nothing and call a request
/// `safe` that is already past the window. The row is therefore billed as the
/// characters it is stored as, and the rendering stays a presentation concern.
fn slot_tokens(slot: &RenderSlot) -> u64 {
    match slot {
        RenderSlot::Message { msg } => budget::estimate_tokens(stored_text(&msg.content)),
        RenderSlot::Summary { summary, .. } => budget::estimate_tokens(summary),
    }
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
    parse_raw(&decode(content))
        .and_then(|raw| raw.get("type").and_then(|value| value.as_str()).map(|kind| kind.to_string()))
        .unwrap_or_else(|| "message".to_string())
}

fn parse_raw(raw: &str) -> Option<serde_json::Value> {
    serde_json::from_str(raw).ok()
}

/// The text a reader sees for one stored message.
///
/// A rendering for display only: it is never written back, it never reaches the
/// budget, and nothing is decided on it — identity, drift and recovery all compare
/// the source bytes — so the rendering cannot hide a change from drift detection.
/// Reasoning is rendered rather than dropped, because a reader following the
/// conversation needs it as much as the answers, and a summary prompt has to stand
/// for it.
fn render(raw: &serde_json::Value) -> String {
    let kind = raw.get("type").and_then(|value| value.as_str()).unwrap_or("");
    match kind {
        "user" => {
            let mut out = field(raw, "text");
            note(&mut out, "files", raw.get("files"));
            note(&mut out, "skills", raw.get("skills"));
            out
        }
        "system" => field(raw, "text"),
        "compaction" => format!("[checkpoint {}] {}", field(raw, "status"), field(raw, "summary")),
        "shell" => {
            let output = raw.get("output");
            let text = output
                .and_then(|out| out.get("output"))
                .and_then(|value| value.as_str())
                .map(|text| text.to_string())
                .unwrap_or_else(|| output.map(|value| value.to_string()).unwrap_or_default());
            format!("$ {} ({})\n{text}", field(raw, "command"), field(raw, "status"))
        }
        "assistant" => raw
            .get("content")
            .and_then(|value| value.as_array())
            .map(|parts| {
                parts
                    .iter()
                    .filter_map(render_part)
                    .filter(|text| !text.is_empty())
                    .collect::<Vec<String>>()
                    .join("\n")
            })
            .unwrap_or_default(),
        _ => String::new(),
    }
}

fn render_part(part: &serde_json::Value) -> Option<String> {
    match part.get("type").and_then(|value| value.as_str())? {
        "text" => Some(field(part, "text")),
        // Counted, not dropped: the model reads its own reasoning back on the next
        // turn, so a projection that hides it bills the window wrongly.
        "reasoning" => Some(field(part, "text")),
        "tool" => {
            let state = part.get("state");
            let status = state
                .and_then(|state| state.get("status"))
                .and_then(|value| value.as_str())
                .unwrap_or("");
            let input = state.and_then(|state| state.get("input")).map(json_text).unwrap_or_default();
            let output = state
                .and_then(|state| state.get("content").or_else(|| state.get("error")))
                .map(json_text)
                .unwrap_or_default();
            Some(format!("[tool {} {status}] {input} {output}", field(part, "name")).trim_end().to_string())
        }
        _ => None,
    }
}

/// The rendered ordering of one stored message: what a prompt or a report shows
/// for a content string the history holds.
fn render_content(content: &str) -> String {
    let raw = decode(content);
    match parse_raw(&raw) {
        Some(value) => render(&value),
        // A content string that is not JSON predates this format or was written by
        // hand; showing it as it stands is the honest answer.
        None => raw,
    }
}

fn field(value: &serde_json::Value, key: &str) -> String {
    value.get(key).and_then(|field| field.as_str()).unwrap_or("").to_string()
}

fn note(out: &mut String, label: &str, value: Option<&serde_json::Value>) {
    if let Some(items) = value.and_then(|value| value.as_array()) {
        if items.is_empty() {
            return;
        }
        out.push_str(&format!("\n[{label}: {}]", items.len()));
    }
}

/// A JSON value as the prompt shows it. No cap: a tool's output is often the
/// largest thing in a conversation and the exact thing a summary has to stand
/// for, so cutting it here would delete content the fold then claims to cover.
/// The excerpt's own row and body caps decide when the material is too large to
/// hand over at all; nothing is shortened to make it fit.
fn json_text(value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::String(text) => text.to_string(),
        other => other.to_string(),
    }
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

/// The stable number that names one tool exchange, or any other string whose
/// value should not be readable in the id it produces.
fn fingerprint(text: &str) -> u64 {
    let mut digest: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in text.as_bytes() {
        digest ^= *byte as u64;
        digest = digest.wrapping_mul(0x0000_0100_0000_01b3);
    }
    digest
}

/// The role a stored row declares.
///
/// The shim writes `role`; some producers — the checks among them — write `type`
/// instead, which is also the field the daemon trusts when it asks whether a row
/// printed tool output. Reading both keeps grouping from depending on which of
/// the two a producer happened to write, and a row whose role cannot be read is
/// grouped with nothing rather than guessed at.
fn role_of(raw: &serde_json::Value) -> &str {
    raw.get("role")
        .or_else(|| raw.get("type"))
        .and_then(|value| value.as_str())
        .unwrap_or("")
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
        let Some(parts) = row.raw.get("content").and_then(|value| value.as_array()) else {
            continue;
        };
        let role = role_of(&row.raw);
        if role == "assistant" {
            let mut calls: Vec<String> = Vec::new();
            for part in parts {
                if part.get("type").and_then(|value| value.as_str()) != Some("tool-call") {
                    continue;
                }
                if let Some(id) = part.get("id").and_then(|value| value.as_str()) {
                    calls.push(id.to_string());
                }
            }
            if calls.is_empty() {
                continue;
            }
            // An id-less row is synthetic and can be replaced between turns, so
            // the call id names the exchange instead of the row.
            seeds[index] = Some(if row.id.is_empty() { calls[0].clone() } else { row.id.clone() });
            for call in calls {
                claims.entry(call).or_default().push(index);
            }
        } else if role == "tool" {
            for part in parts {
                if part.get("type").and_then(|value| value.as_str()) != Some("tool-result") {
                    continue;
                }
                if let Some(id) = part.get("id").and_then(|value| value.as_str()) {
                    claims.entry(id.to_string()).or_default().push(index);
                }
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
                "injected fault: {} was replaced and its directory was not synced (ACP_OC2_FAULT=dirsync)",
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
    write_atomic(path, format!("{:032x}", store.0).as_bytes())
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
/// `ACP_OC2_FAULT=reconcile`, `reproject`, `dirsync`, `floor`, `gap` or `compact`
/// arms one failure, and the first attempt at that step returns before doing it. The
/// flag is consumed by the attempt, so the replay that follows sees a clean run —
/// which is what lets a check prove that a retry repairs the half-finished
/// transition without `reset`. `gap` is the one fault that does not return: it ends
/// the process after the durable write and before the reply, which is the crash the
/// shim's obligation marker exists to survive. `compact` is the other: it ends the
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
            let armed = std::env::var("ACP_OC2_FAULT").unwrap_or_default();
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

    fn to_json(&self) -> String {
        serde_json::json!({ "op": "error", "kind": self.kind, "detail": self.detail }).to_string()
    }
}

#[cfg(test)]
mod lease_tests {
    use super::*;

    fn pending(token: &str, issued: Instant) -> Pending {
        Pending {
            proposal: 1,
            token: token.into(),
            issued,
            plan: Plan::Rollup { rollup: acp_txn::selection::Rollup {
                children: vec![],
                covered: vec![],
                versions: vec![],
                tier: 0,
            } },
            tokens: 0,
            bound: u64::MAX,
        }
    }

    #[test]
    fn expired_proposal_releases_capacity_without_touching_live_proposals() {
        let mut daemon = Daemon::new(PathBuf::from("unused"), None);
        for i in 0..SESSION_CAP {
            let id = format!("ses_{i}");
            let mut session = Session::new(PathBuf::from("unused"), &id, 1000);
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
        let mut daemon = Daemon::new(PathBuf::from("unused"), None);
        for i in 0..SESSION_CAP {
            let id = format!("ses_look_{i}");
            daemon.sessions.insert(
                id.clone(),
                Session::new(PathBuf::from("unused"), &id, 1000),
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
    fn expired_and_wrong_tokens_cannot_commit() {
        let mut session = Session::new(PathBuf::from("unused"), "ses_test", 1000);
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
        let share = match self {
            Plan::Fold { .. } => leaf_bound(limit, replaced, policy.leaf_divisor),
            Plan::Rollup { .. } => rollup_bound(limit, policy.rollup_divisor),
        };
        share.min(replaced).min(limit)
    }

    /// The tier of the material this plan distils, as this store writes it: rows
    /// stand at [`LEAF_TIER`], and a merge rests on children that all stand at one
    /// tier. The kernel's own naming is one level up; [`Session::policy_rung`] does
    /// that translation, so nothing stored is renumbered here.
    fn tier(&self, host: &DurableHost) -> u8 {
        match self {
            Plan::Fold { .. } => LEAF_TIER,
            Plan::Rollup { rollup } => {
                let state = host.kernel.state();
                rollup
                    .children
                    .iter()
                    .filter_map(|child| state.blocks.get(child))
                    .map(|block| block.tier)
                    .max()
                    .unwrap_or(LEAF_TIER)
            }
        }
    }

    /// Tokens this plan would take out of the projection: the rows a fold covers,
    /// or the summaries a rollup restates. A fold covers rows only, so there is no
    /// block summary to add.
    fn replaces(&self, view: &RenderView, host: &DurableHost) -> u64 {
        match self {
            Plan::Fold { span } => {
                let covered: HashSet<MsgId> = span.covered.iter().copied().collect();
                view.slots
                    .iter()
                    .filter(|slot| match slot {
                        RenderSlot::Message { msg } => covered.contains(&msg.id),
                        RenderSlot::Summary { .. } => false,
                    })
                    .map(slot_tokens)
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

    fn instructions(&self) -> &'static str {
        match self {
            Plan::Fold { .. } => SUMMARY_INSTRUCTIONS,
            Plan::Rollup { .. } => ROLLUP_INSTRUCTIONS,
        }
    }

    /// Whether the text the summariser sees is other summaries rather than rows.
    /// A rollup always is; a fold never is, because a fold covers rows alone.
    fn parent(&self) -> bool {
        match self {
            Plan::Fold { .. } => false,
            Plan::Rollup { .. } => true,
        }
    }
}

/// The next thing the policy wants done, in the order it prefers.
///
/// Merging comes first once the frontier has grown to the configured cap — two
/// standing blocks by default — even when a run of rows is still foldable:
/// covering rows forever leaves the blocks that already stand for the older
/// conversation in the projection side by side, and nothing else retires them.
/// Below the cap, covering rows is preferred because it releases the most — one
/// block replaces the rows it stands for with one text. Either way a merge that
/// was just refused for producing an oversized summary, or that would put back
/// together a block the splitter took apart, is not offered again: both are the
/// same question asked a second time, with the same answer, until the host's rows
/// change.
fn plan_for(
    host: &DurableHost,
    view: &RenderView,
    keep: usize,
    suppressed: &Suppression,
    names: &[String],
    withheld: &BTreeSet<MsgId>,
    policy: &Policy,
) -> Option<Plan> {
    // A full record offers no merge at all. The alternative — offering one whose
    // refusal could not be remembered — would repeat forever, and evicting an
    // earlier suppression would put back a block the rule still protects. No merge
    // is a decision the daemon can keep; a refused one it forgets is not.
    let merged = if suppressed.full(&host.history) {
        None
    } else {
        // The refusal is part of the search, not a filter over its first answer.
        // A split leaves its two copies where the block stood, so the pair those
        // copies make sorts before anything else and is exactly the pair the
        // record remembers; asking for the oldest pair and then discarding it
        // would offer a leaf fold while a legal pair stood one row further on,
        // for as long as the host sent the same rows. A merge may not put a
        // withheld row behind a summary either, for the same reason a fold may
        // not: the summary would name a row the shim was promised was gone.
        adjacent_same_tier(host, &|covered: &[MsgId]| {
            let covered: BTreeSet<MsgId> = covered.iter().copied().collect();
            !suppressed.holds(&host.history, &covered) && !covered.iter().any(|id| withheld.contains(id))
        })
    };
    let standing = host
        .kernel
        .state()
        .blocks
        .values()
        .filter(|block| block.is_active())
        .count();
    if standing >= policy.frontier_cap {
        if let Some(rollup) = merged {
            return Some(Plan::Rollup { rollup });
        }
    }
    if let Some(span) = next_span(host, view, keep, names, withheld, policy.min_covered) {
        return Some(Plan::Fold { span });
    }
    merged.map(|rollup| Plan::Rollup { rollup })
}

/// The two oldest neighbouring blocks that stand at the same tier and are still
/// worth merging.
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
/// One pair per proposal. A merge never cascades inside a single proposal — the
/// summariser reads two summaries and writes one, and the carry chain continues on
/// a later sync if the frontier is still above the cap.
fn adjacent_same_tier(host: &DurableHost, allowed: &dyn Fn(&[MsgId]) -> bool) -> Option<Rollup> {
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
    let (pair, covered) = rows
        .windows(2)
        .filter(|pair| pair[1].0 == pair[0].1 + 1 && pair[1].3 == pair[0].3)
        .find_map(|pair| {
            let covered: Vec<MsgId> = items[pair[0].0..=pair[1].1]
                .iter()
                .map(|message| message.id)
                .collect();
            (whole_groups(&host.history, &covered) && allowed(&covered)).then_some((pair, covered))
        })?;
    Some(Rollup {
        children: vec![pair[0].2, pair[1].2],
        covered,
        versions: vec![pair[0].4, pair[1].4],
        tier: tiers::deeper(pair[0].3),
    })
}

/// The rows one exclusion may take: a single visible row whose own text is at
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
        if slot_tokens(slot) < floor {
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
                let members: Vec<&acp_txn::history::Message> = history.members(group);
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
/// prose row is reported as unsafe instead of being excluded.
fn carries_tool_output(content: &str) -> bool {
    let raw = parse_raw(stored_text(content));
    let Some(raw) = raw else { return false };
    if role_of(&raw) == "tool" {
        return true;
    }
    raw.get("content")
        .and_then(|value| value.as_array())
        .map(|parts| {
            parts.iter().any(|part| {
                part.get("type").and_then(|value| value.as_str()) == Some("tool-result")
            })
        })
        .unwrap_or(false)
}

/// The first and last reference the issued view holds for these messages.
fn covered_range(host: &DurableHost, base: ViewId, covered: &[MsgId]) -> Result<(MsgRef, MsgRef), Failure> {
    let view = host.kernel.view(base).ok_or_else(|| Failure::new("view", "the issued view is missing"))?;
    let mut start: Option<MsgRef> = None;
    let mut end: Option<MsgRef> = None;
    for item in &view.items {
        if !covered.contains(&item.id) {
            continue;
        }
        if let Some(reference) = view.msg_ref(item.id) {
            if start.is_none() {
                start = Some(reference.clone());
            }
            end = Some(reference);
        }
    }
    match (start, end) {
        (Some(start), Some(end)) => Ok((start, end)),
        _ => Err(Failure::new("range_gone", "the fold range is no longer present")),
    }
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
fn provenance_tokens(host: &DurableHost, block: &acp_txn::kernel::Block) -> u64 {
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
                children: Vec::new(),
                covered: Vec::new(),
                versions: Vec::new(),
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
        Session::new(PathBuf::from("unused"), "ses_bound", 750).policy()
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
    /// room than it stands for: `replaced` still caps it.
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
                children: Vec::new(),
                covered: Vec::new(),
                versions: Vec::new(),
                tier: tiers::ROLLUP,
            },
        }
    }

    #[test]
    fn both_summary_prompts_carry_the_epistemic_instruction() {
        assert!(
            fold().instructions().contains(EPISTEMIC),
            "the fold prompt lost the epistemic instruction"
        );
        assert!(
            rollup().instructions().contains(EPISTEMIC),
            "the rollup prompt lost the epistemic instruction"
        );
    }

    /// The existing checks find a rollup by this prefix; the rule must not hide it.
    #[test]
    fn the_rollup_prompt_keeps_its_prefix() {
        assert!(rollup()
            .instructions()
            .starts_with("Merge the conversation summaries below"));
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

        fn block(&self, id: BlockId) -> &acp_txn::kernel::Block {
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
        fn withdraw(&mut self, skip: usize) -> acp_txn::kernel::Reconciliation {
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
            acp_txn::kernel::Fault::Defect(acp_txn::kernel::Defect::FrontierOverlap {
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
    fn per_block_sources(host: &DurableHost, block: &acp_txn::kernel::Block) -> u64 {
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
            "version": 1,
            "leaf_bound_divisor": 5,
            "rollup_bound_divisor": 4,
            "frontier_cap": 3,
            "settings": {
                "nudge_growth_tokens": 2000,
                "min_growth_floor": 500,
                "min_growth_ratio": { "numerator": 1, "denominator": 2 },
                "tier_nudge_tokens": { "t1": 2000, "t2": 4000, "t3": 8000 },
                "tier_mass_share": { "t2": { "numerator": 1, "denominator": 4 }, "t3": null },
                "max_context_pressure": { "numerator": 2, "denominator": 5 },
                "min_pressure_benefit_tokens": 1500,
                "min_pressure_benefit_ratio": { "numerator": 1, "denominator": 10 },
                "selection": { "keep_recent": 3, "min_covered": 2, "min_release": 400 }
            }
        })
    }

    fn parse(value: &serde_json::Value) -> config::Config {
        config::parse(&value.to_string()).expect("the fixture is a complete policy")
    }

    fn configured(value: &serde_json::Value) -> Session {
        Session::new(PathBuf::from("unused"), "ses_configured", 1000)
            .with_settings(Some(parse(value)))
    }

    fn merge() -> Plan {
        Plan::Rollup {
            rollup: Rollup {
                children: Vec::new(),
                covered: Vec::new(),
                versions: Vec::new(),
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

    fn history(n: usize) -> History {
        match build_history(&material(n)) {
            Ok(history) => history,
            Err(error) => panic!("a fresh history accepts its first batch: {} {}", error.kind, error.detail),
        }
    }

    #[test]
    fn without_a_settings_file_every_number_is_the_shipped_one() {
        let session = Session::new(PathBuf::from("unused"), "ses_shipped", 1000);
        let policy = session.policy();
        assert_eq!(policy.ceiling, ceiling(1000));
        assert_eq!(policy.keep_recent, KEEP_RECENT);
        assert_eq!(policy.min_covered, 2);
        assert_eq!(policy.min_release, 0);
        assert_eq!(policy.leaf_divisor, LEAF_DIVISOR);
        assert_eq!(policy.rollup_divisor, ROLLUP_DIVISOR);
        assert_eq!(policy.frontier_cap, FRONTIER_CAP);
        // The shipped trigger is "over the ceiling", not "at it": the ceiling is
        // three quarters of the window and a projection exactly there still fits.
        assert!(!session.pressure_reached(policy.ceiling));
        assert!(session.pressure_reached(policy.ceiling + 1));
        assert_eq!(session.growth, None, "no file, no baseline to keep");
    }

    #[test]
    fn a_settings_file_moves_every_decision_point() {
        let session = configured(&explicit());
        let policy = session.policy();
        assert_eq!(policy.ceiling, 400, "two fifths of the window");
        assert_eq!(policy.keep_recent, 3);
        assert_eq!(policy.min_covered, 2);
        assert_eq!(policy.min_release, 400);
        assert_eq!(policy.leaf_divisor, 5);
        assert_eq!(policy.rollup_divisor, 4);
        assert_eq!(policy.frontier_cap, 3);
        // The configured band is a share of the window and it fires at its value.
        assert!(session.pressure_reached(400));
        assert!(!session.pressure_reached(399));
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

        let mut plain = Session::new(dir.join("shipped"), "ses_shipped", 1000);
        let reply = plain.sync(&rows, None, None).expect("sync");
        assert!(reply.get("fold").is_some(), "the constants propose a fold here: {reply}");

        // The same rows under the file: the whole ladder is reachable at this scale.
        let mut exact = Session::new(dir.join("exact"), "ses_configured", 1000)
            .with_settings(Some(parse(&explicit())));
        let reply = exact.sync(&rows, None, None).expect("sync");
        let fold = &reply["fold"];
        assert!(!fold.is_null(), "the file states a policy this window reaches: {reply}");
        assert!(
            fold["replaces"].as_u64().unwrap_or(0) >= 400,
            "the plan clears the configured floors: {fold}"
        );
        assert!(fold["bound"].as_u64().unwrap_or(u64::MAX) <= 400, "and stays inside them: {fold}");

        // One tier threshold nobody reaches is enough to decline the same fold.
        let mut tierless = explicit();
        tierless["settings"]["tier_nudge_tokens"]["t1"] = serde_json::json!(1_000_000);
        let mut session = Session::new(dir.join("tier"), "ses_configured", 1000)
            .with_settings(Some(parse(&tierless)));
        let reply = session.sync(&rows, None, None).expect("sync");
        assert!(reply["fold"].is_null(), "no fold is proposed: {reply}");
        assert_eq!(reply["budget"]["fold"], "declined");
        assert!(
            reply["budget"]["note"].as_str().unwrap_or("").contains("tier"),
            "the note names the tier gate: {reply}"
        );

        // And so is a growth gate the projection has not reached.
        let mut unreached = explicit();
        unreached["settings"]["nudge_growth_tokens"] = serde_json::json!(1_000_000);
        let mut session = Session::new(dir.join("growth"), "ses_configured", 1000)
            .with_settings(Some(parse(&unreached)));
        let reply = session.sync(&rows, None, None).expect("sync");
        assert!(reply["fold"].is_null(), "no fold is proposed: {reply}");
        assert_eq!(reply["budget"]["fold"], "declined");
        assert!(
            reply["budget"]["note"].as_str().unwrap_or("").contains("configured gate"),
            "the note names the growth gate: {reply}"
        );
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
        assert!(refused.contains("growth"), "{refused}");
    }

    #[test]
    fn a_committed_fold_records_the_baseline_which_reopens_and_clears_on_reset() {
        let dir = scratch("baseline");
        let rows = material(10);
        let mut session = Session::new(dir.clone(), "ses_baseline", 1000);
        let first = session.sync(&rows, None, None).expect("first sync");
        let fold = first
            .get("fold")
            .and_then(|fold| fold.get("id"))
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

        let mut reopened = Session::new(dir.clone(), "ses_baseline", 1000);
        reopened.sync(&rows, None, None).expect("reopen over the same rows");
        assert_eq!(reopened.growth, Some(baseline), "the baseline is the file's, not a fresh zero");

        reopened.reset(&rows).expect("reset");
        assert_eq!(reopened.growth, None);
        let mut cold = Session::new(dir.clone(), "ses_baseline", 1000);
        cold.sync(&rows, None, None).expect("open after reset");
        assert_eq!(cold.growth, None, "the reset lineage carries no baseline");
    }

    #[test]
    fn a_stored_tier_keeps_its_number_and_maps_one_rung_above() {
        assert_eq!(LEAF_TIER, 0, "persisted leaves keep the number they were written with");
        assert_eq!(Session::policy_rung(LEAF_TIER), tiers::SUMMARY);
        assert_eq!(Session::policy_rung(1), tiers::ROLLUP);
        assert_eq!(Session::policy_rung(2), tiers::ARCHIVE);
        assert_eq!(
            Session::policy_rung(200),
            tiers::ARCHIVE,
            "a rung the policy does not name is judged by the deepest numbers it does name"
        );
    }
}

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

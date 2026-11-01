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

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{self, BufRead, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use acp_txn::identity::RecoveryPoint;
use acp_txn::history::{Authored, History};
use acp_txn::kernel::{
    AcceptOutcome, Binding, BlockRef, Disposition, FoldRange, Kernel, MsgRef, Op, ProposalDef,
    RangePoint, Reconciliation, Rendered, RenderSlot, RenderView,
};
use acp_txn::store::{DurableHost, FloorFile};
use acp_txn::{
    budget, policy, tiers, GroupId, Incarnation, MsgId, ProposalId, StoreId,
};

/// Messages kept verbatim at the tail of every projection. The policy also
/// refuses to cut a group, so this is the minimum, not the exact result.
const KEEP_RECENT: usize = 8;

/// Fold once the projection passes this share of the model's window. OpenCode's
/// own compaction is disabled, which also disables its overflow recovery, so the
/// adapter has to stay clear of the limit rather than react to it.
const CEILING_NUM: u64 = 3;
const CEILING_DEN: u64 = 4;

/// Characters per message placed in a summary prompt. The kernel never reads the
/// text, this is purely how much of the transcript the summariser sees.
const EXCERPT_CHARS: usize = 2_000;

/// Characters of any single field rendered into the turn. This is a display cap,
/// not a transport cap: it bounds what one field can cost in a summary excerpt or
/// a reported turn, while the stored row keeps every character, so a change past
/// this point is still drift and still visible to the kernel's binding.
const FIELD_CLIP: usize = 4_000;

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
that are not in the text.";

fn main() {
    let state_dir = std::env::args()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(".acp-oc2"));
    let trace = std::env::var_os("ACP_OC2_TRACE").map(|_| state_dir.join("trace.log"));
    let mut daemon = Daemon::new(state_dir);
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
}

impl Daemon {
    fn new(dir: PathBuf) -> Daemon {
        Daemon { dir, sessions: HashMap::new(), tick: 0 }
    }

    fn handle(&mut self, line: &str) -> String {
        match serde_json::from_str::<serde_json::Value>(line) {
            Ok(req) => {
                let result = match req.get("op").and_then(|v| v.as_str()) {
                    Some("sync") => self.sync(&req),
                    Some("commit") => self.commit(&req),
                    Some("abandon") => self.abandon(&req),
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
        self.tick += 1;
        let tick = self.tick;
        {
            let entry = self
                .sessions
                .entry(id.to_string())
                .or_insert_with(|| Session::new(dir, id, limit));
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

    fn status(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let mut reply = {
            let session = self.session(req)?;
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
    covered: Vec<String>,
    prompt: String,
    /// Set when the fold consumes a block that already stands at the head of the
    /// projection. The new block becomes its parent, so the projection keeps one
    /// summary instead of growing a row of them.
    child: Option<BlockRef>,
    /// Tier of the new block: one rung below a child's, zero for a plain fold.
    tier: u8,
    /// The kernel messages the op covers, in history order. Needed because a
    /// parent fold also covers the child block's sources, which are not rows the
    /// plugin ever saw.
    covered_ids: Vec<MsgId>,
    /// Tokens the projection held when the fold was proposed, so the commit can
    /// say whether the summary it received actually reduced anything.
    tokens: u64,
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
    /// The id the kernel will mint next. `History` keeps this privately and exposes
    /// no getter, so the adapter counts it: it is the one value the lineage file has
    /// to record to reopen a store without re-deriving ids the kernel never bound.
    next_id: u64,
    /// Set when recovery found a marker whose transition was already recorded and
    /// cleared it, so the first reply can say so instead of leaving the operator to
    /// wonder why the store reopened without a rewrite.
    cleared_transition: bool,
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
            next_id: 1,
            cleared_transition: false,
            last_used: 0,
            observed: None,
            overhead: None,
        }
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
            let host = self.try_recover(store, &history)?;
            self.attach(host, store)?;
            return Ok(());
        }
        let history = build_history(rows);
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
        let store = fresh_store();
        let incarnation = fresh_incarnation();
        self.next_id = history.len() as u64 + 1;
        self.ids = rows.iter().map(|r| r.id.clone()).collect();
        // The two files that make the journal interpretable are written before it
        // exists: the lineage says which history the kernel will be bound to, and the
        // store id says which namespace it belongs to. `Journal::create` leaves a
        // preamble-only file behind if the process dies before the first pair is
        // appended, and neither half of that file can be read back afterwards.
        write_atomic(&self.lineage_path(), Lineage::of(history, self.next_id).to_json().as_bytes())?;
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
        DurableHost::recover(&self.journal_path(), point, history, fresh_incarnation())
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
        let history = build_history(rows);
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
        let lineage = Lineage::of(&host.history, self.next_id);
        let bytes = lineage.to_json();
        let path = self.lineage_path();
        if let Ok(existing) = fs::read_to_string(&path) {
            if existing == bytes {
                return Ok(());
            }
        }
        write_atomic(&path, bytes.as_bytes())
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
        let appends_only = !inflight
            && incoming.len() >= current.len()
            && incoming[..shared] == current[..shared];
        if appends_only {
            for row in &rows[current.len()..] {
                let id = host.history.append(row.content());
                self.next_id = id.0 + 1;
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
        for row in rows {
            let content = row.content();
            let raw = raw_json(&row.raw);
            let carry = if row.id.is_empty() { None } else { available.remove(&row.id) };
            match carry {
                Some((id, group, previous)) => {
                    if previous != raw {
                        changed += 1;
                    }
                    carried += 1;
                    authored.push(Authored { carry: Some(id), content, group });
                }
                None => {
                    fresh += 1;
                    authored.push(Authored { carry: None, content, group: None })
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
        let host = self.host.as_mut().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        host.kernel
            .issue_render_view(&host.history)
            .map_err(|e| Failure::new("projection", &format!("{e:?}")))
    }

    /// The keep/drop answer plus the summary the model should see, derived from the
    /// committed projection rather than from any local guess about what was folded.
    fn report(&mut self) -> Result<serde_json::Value, Failure> {
        let view = self.view()?;
        let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let rendered = host
            .kernel
            .render(&host.history)
            .map_err(|e| Failure::new("projection", &format!("{e:?}")))?;
        let mut kept: HashSet<MsgId> = HashSet::new();
        let mut summary: Option<String> = None;
        // At most one summary can render: a fold replaces the prefix it covered with
        // a single block, and a second live block covering the same history would mean
        // two covers over one row — which the kernel refuses when it renders. The
        // count is kept (not just the last text) so a kernel that ever returned two
        // is reported instead of silently losing the first one.
        let mut summaries = 0usize;
        for item in rendered {
            match item {
                Rendered::Message { msg, .. } => {
                    kept.insert(msg);
                }
                Rendered::Summary { summary: text, .. } => {
                    summaries += 1;
                    summary = Some(text);
                }
            }
        }
        if summaries > 1 {
            return Err(Failure::new(
                "projection",
                &format!("the kernel rendered {summaries} summaries; a projection carries at most one"),
            ));
        }
        let mut keep = Vec::new();
        let mut drop = Vec::new();
        for (index, message) in host.history.items().iter().enumerate() {
            let oc2 = self.ids.get(index).cloned().unwrap_or_default();
            if kept.contains(&message.id) {
                keep.push(oc2);
            } else {
                drop.push(oc2);
            }
        }
        let tokens = view_tokens(&view);
        let mut out = serde_json::json!({
            "op": "ok",
            "keep": keep,
            "drop": drop,
            "tokens": tokens,
            "headroom": ceiling(self.limit).saturating_sub(tokens),
            "summary": summary,
            "budget": self.budget_json(tokens),
        });
        if let Some(object) = out.as_object_mut() {
            object.insert("fold".into(), serde_json::Value::Null);
        }
        Ok(out)
    }

    /// Ask the policy whether a fold is due and, if it is, hand the plugin a prompt
    /// to run. The plugin's model call is transport; the decision and the text are
    /// here.
    fn maybe_propose(&mut self) -> Result<Option<serde_json::Value>, Failure> {
        self.fold_state = FoldState::Idle;
        let limit = ceiling(self.limit);
        if limit == 0 {
            return Ok(None);
        }
        let view = self.view()?;
        let tokens = view_tokens(&view);
        if !over_budget(&view, limit) {
            self.pending = None;
            return Ok(None);
        }
        // A summary that is no larger than what it replaced cannot bring the
        // projection back under the ceiling. While the request still fits the
        // window that is only a lost margin, so stop paying for model calls; once
        // it no longer fits, trying again is cheaper than failing the turn.
        if self.summary_gain.map(|gain| gain <= 0).unwrap_or(false) && tokens <= self.limit {
            self.fold_state = FoldState::Declined("the last summary did not reduce the projection");
            return Ok(None);
        }
        let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        // Keep the recent tail, but never so much of it that no fold is possible,
        // and never so much that the tail alone is over half the ceiling: with a
        // small window the tail is itself the reason the projection cannot come
        // back under budget.
        let keep = fit_keep(&view, limit);
        let Some(span) = next_span(host, &view, keep) else {
            self.fold_state = FoldState::NoSpan(no_span_reason(&view));
            return Ok(None);
        };
        let mut covered = Vec::with_capacity(span.covered.len());
        let mut excerpt = String::new();
        for id in &span.covered {
            // A span is planned from the history the view was issued for, so an
            // entry that no longer maps to a host id means the id map and the
            // history disagree. Summarising a shorter set than the model was shown
            // would lose rows silently, so refuse the fold instead.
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
            covered.push(oc2.clone());
            let content = &host.history.items()[position].content;
            excerpt.push_str(&format!(
                "\n### {} ({})\n{}\n",
                oc2,
                kind_of(content),
                clip(&render_content(content))
            ));
        }
        if covered.is_empty() {
            return Ok(None);
        }
        // A parent fold stands in for a summary the reader has already seen, so the
        // summariser has to be given that text as well as the new rows.
        let outset = match &span.child {
            Some(child) => {
                let text = host
                    .kernel
                    .state()
                    .blocks
                    .get(&child.block)
                    .map(|block| block.summary.clone())
                    .unwrap_or_default();
                format!("\n### earlier summary (block {})\n{}\n", child.block.0, text)
            }
            None => String::new(),
        };
        // Independent random wire token prevents late responses matching a new
        // proposal after eviction or daemon restart, even if kernel IDs repeat.
        let mut nonce = [0u8; 16];
        fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut nonce))
            .map_err(|e| Failure::new("entropy", &format!("cannot mint fold token: {e}")))?;
        let token: String = nonce.iter().map(|b| format!("{b:02x}")).collect();
        let proposal = self.next_proposal;
        self.next_proposal += 1;
        let prompt = format!("{SUMMARY_INSTRUCTIONS}\n\nConversation section:{outset}{excerpt}");
        self.pending = Some(Pending {
            proposal,
            token: token.clone(),
            issued: Instant::now(),
            covered: covered.clone(),
            prompt: prompt.clone(),
            child: span.child.clone(),
            tier: span.tier,
            covered_ids: span.covered.clone(),
            tokens,
        });
        self.fold_state = FoldState::Due;
        Ok(Some(serde_json::json!({
            "id": token,
            "first_n": covered.len(),
            "parent": span.child.is_some(),
            "prompt": prompt,
        })))
    }

    fn commit(&mut self, summary: &str, proposal: &str) -> Result<serde_json::Value, Failure> {
        if summary.trim().is_empty() {
            return Err(Failure::new("empty_summary", "a fold needs a non-empty summary"));
        }
        self.expire_pending();
        let pending = self.pending.clone().ok_or_else(|| Failure::new("no_fold", "no fold is pending"))?;
        if proposal != pending.token {
            return Err(Failure::new("stale_fold", "the requested fold is not the pending one"));
        }
        let covered: HashSet<String> = pending.covered.iter().cloned().collect();
        let host = self.host.as_mut().ok_or_else(|| Failure::new("closed", "session is not open"))?;

        // `prepare` resolves `base_view` against an issued view, not against the
        // render view the budget was measured on, so the commit issues its own.
        let base = host.kernel.issue_view(&host.history).map_err(|e| Failure::new("view", &format!("{e:?}")))?;

        // Every covered row must still be present in this view.
        let (start, end) = {
            let view = host
                .kernel
                .view(base)
                .ok_or_else(|| Failure::new("view", "the issued view is missing"))?;
            let mut start: Option<MsgRef> = None;
            let mut end: Option<MsgRef> = None;
            for item in &view.items {
                let position = host.history.position(item.id);
                let oc2 = position.and_then(|p| self.ids.get(p));
                match oc2 {
                    Some(oc2) if covered.contains(oc2) => {
                        if let Some(reference) = view.msg_ref(item.id) {
                            if start.is_none() {
                                start = Some(reference.clone());
                            }
                            end = Some(reference);
                        }
                    }
                    _ => {}
                }
            }
            (start, end)
        };
        let (Some(start), Some(end)) = (start, end) else {
            return Err(Failure::new("range_gone", "the fold range is no longer present"));
        };

        let dispositions = host
            .history
            .items()
            .iter()
            .map(|message| {
                if pending.covered_ids.contains(&message.id) {
                    Disposition::cover(message.id, 0)
                } else {
                    Disposition::retain(message.id)
                }
            })
            .collect();

        let children: Vec<_> = pending.child.iter().map(|child| child.block).collect();
        let start = match pending.child.clone() {
            Some(child) => RangePoint::Block(child),
            None => RangePoint::Msg(start),
        };
        let def = ProposalDef {
            id: ProposalId(pending.proposal),
            base_view: base,
            ops: vec![Op::FoldRange {
                range: FoldRange { start, end: RangePoint::Msg(end) },
                children,
                summary: summary.to_string(),
                tier: pending.tier,
            }],
            dispositions,
        };
        let prepared = host
            .kernel
            .prepare(&host.history, def)
            .map_err(|e| Failure::new("prepare", &format!("{e:?}")))?;
        let (outcome, commit_rev) = host.accept(&prepared).map_err(|e| Failure::new("accept", &format!("{e:?}")))?;
        // A repeated proposal or one the kernel already holds is answered `ok`, but
        // the caller is told which one it was: the shim logs anything that did not
        // commit, and a silent duplicate would look like a successful fold.
        let accept = match outcome {
            AcceptOutcome::Committed { .. } => "committed",
            AcceptOutcome::Duplicate { .. } => "duplicate",
            AcceptOutcome::NoOp => "noop",
        };
        if let (Some(rev), Some(floor)) = (commit_rev, self.floor.as_ref()) {
            if let Err(error) = host.persist_floor(floor) {
                // The fold is accepted and durable; only the rollback floor lagged.
                // Drop the pending proposal so the spent token is never presented
                // again, and say what was applied rather than reporting a plain
                // failure for a commit that did take effect.
                self.pending = None;
                self.fold_state = FoldState::Idle;
                return Err(Failure::new(
                    "floor",
                    &format!("floor not advanced after {rev:?}: {error}; the commit ({accept}) is applied and the floor lags it"),
                ));
            }
        }
        self.pending = None;
        self.fold_state = FoldState::Idle;
        let mut reply = self.report()?;
        if let Some(object) = reply.as_object_mut() {
            object.insert("accept".into(), serde_json::Value::from(accept));
        }
        if let Some(after) = reply.get("tokens").and_then(|value| value.as_u64()) {
            self.summary_gain = Some(pending.tokens as i64 - after as i64);
            if let Some(object) = reply.as_object_mut() {
                object.insert("budget".into(), self.budget_json(after));
            }
        }
        Ok(reply)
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
        let ceiling = ceiling(self.limit);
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
            "headroom": ceiling(self.limit).saturating_sub(tokens),
            "pending_fold": self.pending.as_ref().map(|p| &p.token),
        }))
    }
}

/// How much of the tail stays verbatim. `KEEP_RECENT` is the floor for a normal
/// window; a window small enough that the floor alone is half the ceiling gets a
/// shorter tail, because otherwise every request would fold and still dispatch
/// over budget.
fn fit_keep(view: &RenderView, ceiling: u64) -> usize {
    let len = view.slots.len();
    let mut keep = KEEP_RECENT.min(len.saturating_sub(2));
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

/// The span the next fold should cover. The policy supplies it while the
/// projection still starts with plain messages; once a summary stands at the
/// head, the next fold has to consume that block as its child, or the projection
/// can only ever grow.
struct Span {
    start: RangePoint,
    end: MsgRef,
    covered: Vec<MsgId>,
    child: Option<BlockRef>,
    tier: u8,
}

fn next_span(host: &DurableHost, view: &RenderView, keep: usize) -> Option<Span> {
    if let Some(candidate) = policy::next_fold(&host.history, view, keep) {
        let RangePoint::Msg(end) = candidate.end else { return None };
        return Some(Span { start: candidate.start, end, covered: candidate.covered, child: None, tier: 0 });
    }
    let RenderSlot::Summary { block, covers, .. } = view.slots.first()? else { return None };
    let end_index = view.slots.len().checked_sub(keep)?;
    let mut covered = covers.clone();
    let mut last: Option<MsgRef> = None;
    for slot in view.slots.iter().take(end_index).skip(1) {
        match slot {
            RenderSlot::Message { msg } => {
                covered.push(msg.id);
                last = Some(msg.clone());
            }
            // A second block in the same span would have to be named as a child
            // too; stopping keeps the span to one child and the next fold picks
            // up the remainder.
            RenderSlot::Summary { .. } => break,
        }
    }
    let end = last?;
    let child_tier = host.kernel.state().blocks.get(&block.block).map(|b| b.tier).unwrap_or(0);
    Some(Span {
        start: RangePoint::Block(block.clone()),
        end,
        covered,
        child: Some(block.clone()),
        tier: tiers::deeper(child_tier),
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

/// Counts what the model actually reads, not what a report shows.
///
/// The display rendering clips long tool fields and reduces attachments to their
/// count. The provider receives the row whole, so budgeting on the clipped text
/// would bill a sixty-thousand-character tool result as its first four thousand and
/// call a request `safe` that is already past the window. The row is therefore
/// billed as the characters it is stored as, and clipping stays a presentation
/// concern.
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

/// Whether the projection no longer fits the ceiling it is measured against.
fn over_budget(view: &RenderView, limit: u64) -> bool {
    view_tokens(view) > limit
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
/// the source bytes — so clipping a field here cannot hide a change from drift
/// detection. Reasoning is rendered rather than dropped, because a reader following
/// the conversation needs it as much as the answers.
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
            let input = state.and_then(|state| state.get("input")).map(clip_json).unwrap_or_default();
            let output = state
                .and_then(|state| state.get("content").or_else(|| state.get("error")))
                .map(clip_json)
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

fn clip_json(value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::String(text) => clip_field(text),
        other => clip_field(&other.to_string()),
    }
}

/// A display cap on one field of a rendered result. The stored row keeps every
/// character; this only bounds what a prompt or a report shows.
fn clip_field(text: &str) -> String {
    if text.chars().count() <= FIELD_CLIP {
        return text.to_string();
    }
    let mut out: String = text.chars().take(FIELD_CLIP).collect();
    out.push('…');
    out
}

fn clip(text: &str) -> String {
    if text.chars().count() <= EXCERPT_CHARS {
        return text.to_string();
    }
    let mut out: String = text.chars().take(EXCERPT_CHARS).collect();
    out.push_str("\n[...]");
    out
}

fn build_history(rows: &[Row]) -> History {
    let mut history = History::new();
    for row in rows {
        history.append(row.content());
    }
    history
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
    let mut digest: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in id.as_bytes() {
        digest ^= *byte as u64;
        digest = digest.wrapping_mul(0x0000_0100_0000_01b3);
    }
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
struct Lineage {
    next_id: u64,
    epoch: u64,
    rev: u64,
    items: Vec<LineageItem>,
}

struct LineageItem {
    id: u64,
    content: String,
}

impl Lineage {
    fn of(history: &History, next_id: u64) -> Lineage {
        Lineage {
            next_id,
            epoch: history.epoch().0,
            rev: history.rev().0,
            items: history
                .items()
                .iter()
                .map(|message| LineageItem { id: message.id.0, content: message.content.clone() })
                .collect(),
        }
    }

    fn to_json(&self) -> String {
        let items: Vec<serde_json::Value> = self
            .items
            .iter()
            .map(|item| serde_json::json!({ "id": item.id, "content": item.content }))
            .collect();
        serde_json::json!({
            "next_id": self.next_id,
            "epoch": self.epoch,
            "rev": self.rev,
            "items": items,
        })
        .to_string()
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
            recorded.push(LineageItem { id, content: content.to_string() });
        }
        let lineage = Lineage { next_id, epoch, rev, items: recorded };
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
        Ok(())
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
        let mut content_of: HashMap<u64, &str> = HashMap::new();
        for item in &self.items {
            content_of.insert(item.id, item.content.as_str());
        }
        let mut history = History::new();
        for id in 1..self.next_id {
            history.append(content_of.get(&id).copied().unwrap_or(""));
        }
        let rewrites = self.epoch.saturating_sub(1);
        for step in 0..rewrites {
            let authored: Vec<Authored> = if step + 1 == rewrites {
                self.items
                    .iter()
                    .map(|item| Authored {
                        carry: Some(MsgId(item.id)),
                        content: item.content.clone(),
                        group: None,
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
static FAULT_ARMED: std::sync::Once = std::sync::Once::new();

/// Test-only hook: make the named step fail exactly once.
///
/// `ACP_OC2_FAULT=reconcile`, `reproject` or `dirsync` arms one failure, and the
/// first attempt at that step returns before doing it. The flag is consumed by the
/// attempt, so the replay that follows sees a clean run — which is what lets a
/// check prove that a retry repairs the half-finished transition without `reset`.
/// Nothing reads this variable outside a check.
fn fault_once(flag: &AtomicBool) -> bool {
    FAULT_ARMED.call_once(|| {
        let armed = std::env::var("ACP_OC2_FAULT").unwrap_or_default();
        for part in armed.split(',') {
            match part.trim() {
                "reconcile" => FAULT_RECONCILE.store(true, Ordering::SeqCst),
                "reproject" => FAULT_REPROJECT.store(true, Ordering::SeqCst),
                "dirsync" => FAULT_DIRSYNC.store(true, Ordering::SeqCst),
                _ => {}
            }
        }
    });
    flag.swap(false, Ordering::SeqCst)
}

/// Entropy for the store namespace. Read from the OS, not derived from a counter:
/// a store id that repeats would let two journals answer for each other.
fn fresh_store() -> StoreId {
    StoreId::new(fresh_entropy())
}

/// A fresh lifetime for every open. The kernel refuses to reuse a spent
/// incarnation, and a persisted one is the one value that must never come back.
fn fresh_incarnation() -> Incarnation {
    Incarnation::new(fresh_entropy())
}

fn fresh_entropy() -> u128 {
    use std::io::Read;
    if let Ok(mut file) = fs::File::open("/dev/urandom") {
        let mut bytes = [0u8; 16];
        if file.read_exact(&mut bytes).is_ok() {
            return u128::from_le_bytes(bytes);
        }
    }
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    nanos ^ ((std::process::id() as u128) << 64) ^ (&nanos as *const u128 as u128)
}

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
        Pending { proposal: 1, token: token.into(), issued, covered: vec![], prompt: String::new(),
            child: None, tier: 0, covered_ids: vec![], tokens: 0 }
    }

    #[test]
    fn expired_proposal_releases_capacity_without_touching_live_proposals() {
        let mut daemon = Daemon::new(PathBuf::from("unused"));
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
    fn expired_and_wrong_tokens_cannot_commit() {
        let mut session = Session::new(PathBuf::from("unused"), "ses_test", 1000);
        session.pending = Some(pending("new", Instant::now()));
        assert_eq!(session.commit("summary", "old").unwrap_err().kind, "stale_fold");
        assert!(session.pending.is_some());
        session.pending.as_mut().unwrap().issued = Instant::now() - FOLD_LEASE;
        assert_eq!(session.commit("summary", "new").unwrap_err().kind, "no_fold");
    }
}

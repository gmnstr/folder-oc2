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
//! (`<oc2id>\u{1f}<text>`). Prefix comparison during recovery therefore checks the
//! same thing the kernel checks — that the bytes it bound are still the bytes the
//! host has — including that the row at that position is the same row.
//!
//! Nothing here is decided by a clock. The wall clock is used for one thing only:
//! naming a stale journal aside when the session's history diverges.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};

use acp_txn::identity::RecoveryPoint;
use acp_txn::history::History;
use acp_txn::kernel::{
    AcceptOutcome, BlockRef, Disposition, FoldRange, Kernel, MsgRef, Op, ProposalDef, RangePoint,
    Rendered, RenderSlot, RenderView,
};
use acp_txn::store::{DurableHost, FloorFile};
use acp_txn::{budget, policy, tiers, Incarnation, MsgId, ProposalId, RollbackSeq, StoreId};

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
}

impl Daemon {
    fn new(dir: PathBuf) -> Daemon {
        Daemon { dir, sessions: HashMap::new() }
    }

    fn handle(&mut self, line: &str) -> String {
        match serde_json::from_str::<serde_json::Value>(line) {
            Ok(req) => {
                let result = match req.get("op").and_then(|v| v.as_str()) {
                    Some("sync") => self.sync(&req),
                    Some("commit") => self.commit(&req),
                    Some("status") => self.status(&req),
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
        let dir = self.dir.clone();
        let limit = req.get("limit").and_then(|v| v.as_u64()).unwrap_or(0);
        Ok(self
            .sessions
            .entry(id.to_string())
            .or_insert_with(|| Session::new(dir, id, limit)))
    }

    fn sync(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let session = self.session(req)?;
        if let Some(limit) = req.get("limit").and_then(|v| v.as_u64()) {
            if limit > 0 {
                session.limit = limit;
            }
        }
        let rows = rows_of(req)?;
        session.sync(&rows)
    }

    fn commit(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let session = self.session(req)?;
        let summary = req
            .get("summary")
            .and_then(|v| v.as_str())
            .ok_or_else(|| Failure::new("no_summary", "commit has no summary"))?;
        let proposal = req.get("fold").and_then(|v| v.as_u64());
        session.commit(summary, proposal)
    }

    fn status(&mut self, req: &serde_json::Value) -> Result<serde_json::Value, Failure> {
        let session = self.session(req)?;
        session.status()
    }
}

/// One OpenCode message as the plugin saw it: stable id, role, and the text the
/// adapter may summarise. The plugin does no other interpretation of the row.
struct Row {
    id: String,
    role: String,
    text: String,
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
        let role = row.get("role").and_then(|v| v.as_str()).unwrap_or("unknown");
        let text = row.get("text").and_then(|v| v.as_str()).unwrap_or("");
        out.push(Row { id: id.to_string(), role: role.to_string(), text: text.to_string() });
    }
    Ok(out)
}

#[derive(Clone)]
struct Pending {
    proposal: u64,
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
}

impl Session {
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

    fn sync(&mut self, rows: &[Row]) -> Result<serde_json::Value, Failure> {
        self.ensure_open(rows)?;
        self.reconcile(rows)?;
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
        }
        Ok(out)
    }

    /// Open the durable host for this session, recovering the journal when the
    /// bound prefix still matches the rows OpenCode reports and starting a fresh
    /// store when it does not.
    fn ensure_open(&mut self, rows: &[Row]) -> Result<(), Failure> {
        if self.host.is_some() {
            return Ok(());
        }
        fs::create_dir_all(&self.dir).map_err(|e| Failure::new("io", &e.to_string()))?;
        let history = build_history(rows);
        let path = self.journal_path();
        if path.exists() {
            let store = read_store(&self.meta_path()).unwrap_or_else(fresh_store);
            if let Some(host) = self.try_recover(store, &history)? {
                self.attach(host, store)?;
                self.ids = rows.iter().map(|r| r.id.clone()).collect();
                return Ok(());
            }
            self.retire(&path);
        }
        let store = fresh_store();
        let incarnation = fresh_incarnation();
        let host = DurableHost::bootstrap(&path, store, history, incarnation)
            .map_err(|e| Failure::new("bootstrap", &format!("{e:?}")))?;
        write_store(&self.meta_path(), store)?;
        self.attach(host, store)?;
        self.ids = rows.iter().map(|r| r.id.clone()).collect();
        Ok(())
    }

    fn try_recover(&self, store: StoreId, history: &History) -> Result<Option<DurableHost>, Failure> {
        let scan = match acp_txn::store::Journal::read_latest(&self.journal_path(), store) {
            Ok(scan) => scan,
            Err(_) => return Ok(None),
        };
        let Some(state) = scan.state else { return Ok(None) };
        let Ok(kernel) = Kernel::from_state(state) else { return Ok(None) };
        if kernel.check_binding(history).is_err() {
            return Ok(None);
        }
        let floor = FloorFile::new(&self.floor_path(), store);
        let position = match floor.read() {
            Ok(value) => value,
            Err(_) => return Ok(None),
        };
        let point = RecoveryPoint::new(store, position);
        match DurableHost::recover(&self.journal_path(), point, history.clone(), fresh_incarnation()) {
            Ok(host) => Ok(Some(host)),
            Err(_) => Ok(None),
        }
    }

    fn attach(&mut self, host: DurableHost, store: StoreId) -> Result<(), Failure> {
        self.floor = Some(FloorFile::new(&self.floor_path(), store));
        // A proposal token is spent for the lifetime of the store, and the kernel
        // refuses a reused one (`Fault::TokenReused`). The counter therefore has to
        // resume above every receipt the journal already holds, or the next fold
        // after a restart would present a token the kernel has already seen.
        let applied = host.kernel.state().applied.keys().map(|id| id.0 + 1).max().unwrap_or(1);
        self.next_proposal = self.next_proposal.max(applied);
        self.host = Some(host);
        Ok(())
    }

    /// Move an unmatched journal aside instead of deleting it: it is the only copy
    /// of the blocks the session had, and a human may want to know why they were
    /// dropped.
    fn retire(&mut self, path: &Path) {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let aside = path.with_extension(format!("stale-{stamp}"));
        let _ = fs::rename(path, aside);
        let _ = fs::remove_file(self.floor_path());
        let _ = fs::remove_file(self.meta_path());
        self.host = None;
        self.floor = None;
        self.ids.clear();
    }

    /// Bring the kernel history up to what OpenCode reports. Appends are the only
    /// extension; a shrink or a changed prefix can only mean a revert, a manual
    /// compaction, or a different store, and none of those can be reconciled by
    /// guessing — the session starts a new epoch with no blocks.
    fn reconcile(&mut self, rows: &[Row]) -> Result<(), Failure> {
        let mismatch = rows.len() < self.ids.len()
            || rows.iter().zip(self.ids.iter()).any(|(row, id)| &row.id != id);
        if mismatch {
            let path = self.journal_path();
            self.retire(&path);
            self.ensure_open(rows)?;
            return Ok(());
        }
        if rows.len() == self.ids.len() {
            return Ok(());
        }
        let host = self.host.as_mut().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        for row in &rows[self.ids.len()..] {
            host.history.append(encode(&row.id, &row.text));
            self.ids.push(row.id.clone());
        }
        Ok(())
    }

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
        for item in rendered {
            match item {
                Rendered::Message { msg, .. } => {
                    kept.insert(msg);
                }
                Rendered::Summary { summary: text, .. } => summary = Some(text),
            }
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
        let tokens = budget::view_tokens(&view);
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
        let tokens = budget::view_tokens(&view);
        if !budget::over_budget(&view, limit) {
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
            let Some(position) = host.history.position(*id) else { continue };
            let Some(oc2) = self.ids.get(position) else { continue };
            covered.push(oc2.clone());
            let text = decode(&host.history.items()[position].content);
            excerpt.push_str(&format!("\n### {} ({})\n{}\n", oc2, role_of(&host.history.items()[position].content), clip(&text)));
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
        let proposal = self.next_proposal;
        self.next_proposal += 1;
        let prompt = format!("{SUMMARY_INSTRUCTIONS}\n\nConversation section:{outset}{excerpt}");
        self.pending = Some(Pending {
            proposal,
            covered: covered.clone(),
            prompt: prompt.clone(),
            child: span.child.clone(),
            tier: span.tier,
            covered_ids: span.covered.clone(),
            tokens,
        });
        self.fold_state = FoldState::Due;
        Ok(Some(serde_json::json!({
            "id": proposal,
            "first_n": covered.len(),
            "parent": span.child.is_some(),
            "prompt": prompt,
        })))
    }

    fn commit(&mut self, summary: &str, proposal: Option<u64>) -> Result<serde_json::Value, Failure> {
        if summary.trim().is_empty() {
            return Err(Failure::new("empty_summary", "a fold needs a non-empty summary"));
        }
        let pending = self.pending.clone().ok_or_else(|| Failure::new("no_fold", "no fold is pending"))?;
        if let Some(requested) = proposal {
            if requested != pending.proposal {
                return Err(Failure::new("stale_fold", "the requested fold is not the pending one"));
            }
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
        match outcome {
            AcceptOutcome::Committed { .. } | AcceptOutcome::Duplicate { .. } | AcceptOutcome::NoOp => {}
        }
        if let (Some(rev), Some(floor)) = (commit_rev, self.floor.as_ref()) {
            if let Err(error) = host.persist_floor(floor) {
                eprintln!("acp-oc2d: floor not advanced after {rev:?}: {error}");
            }
        }
        self.pending = None;
        self.fold_state = FoldState::Idle;
        let mut reply = self.report()?;
        if let Some(after) = reply.get("tokens").and_then(|value| value.as_u64()) {
            self.summary_gain = Some(pending.tokens as i64 - after as i64);
            if let Some(object) = reply.as_object_mut() {
                object.insert("budget".into(), self.budget_json(after));
            }
        }
        Ok(reply)
    }

    /// How the projection stands against the window. `dispatch` names what the
    /// request is about to do: `safe` under the soft ceiling, `soft` between the
    /// ceiling and the window (the margin is gone but the turn will go through),
    /// `unsafe` past the window (the provider will refuse it, and OC2's own
    /// overflow recovery is off while the plugin owns compaction).
    fn budget_json(&self, tokens: u64) -> serde_json::Value {
        let ceiling = ceiling(self.limit);
        let dispatch = if self.limit == 0 {
            "unknown"
        } else if tokens > self.limit {
            "unsafe"
        } else if tokens > ceiling {
            "soft"
        } else {
            "safe"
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
            "dispatch": dispatch,
            "fold": fold,
            "note": note,
            "summary_gain": self.summary_gain,
        })
    }

    fn status(&mut self) -> Result<serde_json::Value, Failure> {
        let view = self.view()?;
        let host = self.host.as_ref().ok_or_else(|| Failure::new("closed", "session is not open"))?;
        let state = host.kernel.state();
        Ok(serde_json::json!({
            "op": "ok",
            "messages": host.history.len(),
            "blocks": state.blocks.len(),
            "active_blocks": state.blocks.values().filter(|block| block.is_active()).count(),
            "epoch": state.epoch.0,
            "commit_rev": state.commit_rev.0,
            "history_rev": host.history.rev().0,
            "tokens": budget::view_tokens(&view),
            "headroom": ceiling(self.limit).saturating_sub(budget::view_tokens(&view)),
            "pending_fold": self.pending.as_ref().map(|p| p.proposal),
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
        let tail: u64 = view.slots[len - keep..]
            .iter()
            .map(|slot| match slot {
                RenderSlot::Message { msg } => budget::estimate_tokens(&msg.content),
                RenderSlot::Summary { summary, .. } => budget::estimate_tokens(summary),
            })
            .sum();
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

fn encode(id: &str, text: &str) -> String {
    format!("{id}{SEP}{text}")
}

fn decode(content: &str) -> String {
    content.split_once(SEP).map(|(_, text)| text.to_string()).unwrap_or_else(|| content.to_string())
}

fn id_of(content: &str) -> String {
    content.split_once(SEP).map(|(id, _)| id.to_string()).unwrap_or_default()
}

fn role_of(content: &str) -> String {
    // Roles are not stored separately: the id prefix is the identity, and the role
    // only matters for a human reading a summary prompt. Callers that need it keep
    // it in the row text, so this is a display-only placeholder.
    let _ = content;
    "message".to_string()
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
        history.append(encode(&row.id, &row.text));
    }
    history
}

fn sanitize(id: &str) -> String {
    id.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).collect()
}

fn read_store(path: &Path) -> Option<StoreId> {
    let text = fs::read_to_string(path).ok()?;
    u128::from_str_radix(text.trim(), 16).ok().map(StoreId)
}

fn write_store(path: &Path, store: StoreId) -> Result<(), Failure> {
    fs::write(path, format!("{:032x}", store.0)).map_err(|e| Failure::new("io", &e.to_string()))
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

#[allow(dead_code)]
fn _assert_rollback(seq: RollbackSeq) -> u64 {
    seq.0
}

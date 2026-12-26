//! The normative OC2 row model.
//!
//! A live OC2 row is one message, and a tool call is a part of it: an assistant
//! message carries a `content` array of `text`, `reasoning` and `tool` parts, and
//! the tool part's `state` holds the arguments and the output (or the error) that
//! the call produced. Earlier hosts handed the daemon a different shape — a call
//! and its result as two rows whose parts are `tool-call` and `tool-result` — and
//! test fixtures still write it. Both shapes arrive here, and so do rows written
//! by producers this model has never seen.
//!
//! Every decision about a row is taken here, from the stored bytes alone:
//!
//! * whether the row carries tool output, and how much (the payload the daemon
//!   may withhold to fit a turn),
//! * whether the row is settled, and so whether a fold may cover it,
//! * which rows take part in one tool exchange, and
//! * what a reader sees for it.
//!
//! `classify` reads no clock, no settings and no environment: the same bytes
//! classify the same way after a restart, in a test, and in the report that
//! explains a decision. A row this model does not recognise is `Opaque`: it keeps
//! its bytes for billing, it is never summarised, never digested and never
//! removed, because a row the daemon cannot read is a row it cannot safely fold.
//!
//! One row is not one message. `idle`, `agent-switched` and a background `shell`
//! lower to nothing, a `compaction` row may stand for a provider window of several
//! messages, and a `model-switched` row may lower to an effort message. Nothing
//! here assumes a shape for that lowering: the model answers per row, and the
//! rendering below is what a *reader* of that row sees, never what the host sends.
//!
//! A row without an id occupies the place it stood. The plugin lowers rows to
//! messages and re-inserts an id-less message before the first entry that arrived
//! after it (`plugin/projection.ts`), so identity comes from position, not from a
//! name; nothing here may invent an id for such a row, and `tool_groups` names a
//! group from the call id in that case (see `main.rs`).
//!
//! Billing stays on the stored bytes, deliberately. `render` below exists so a
//! reader (a fold prompt, a report) sees what a row says; it is never the unit
//! that a budget or a window is measured in. `stored_text` and
//! `budget::estimate_tokens` count the row as the host stored it, because that is
//! what the provider receives — an unwritten part of the row is still sent. If
//! billing moved onto this rendering, a request could be called `safe` on a
//! rendering the window refuses on the whole row, and every accounting identity in
//! the daemon would drift the moment a rendering changed. So: rendering changes
//! here must not move billing; `Classified::bytes` (test builds only) keeps that
//! rule assertable.

use serde_json::Value;

/// What a stored row is.
///
/// The variants are deliberately separate rather than a `role`: an earlier host's
/// `tool` row is not an assistant message, and calling it one is how the daemon
/// lost the tool output in the first place.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    User,
    Assistant,
    Synthetic,
    System,
    Shell,
    /// A `compaction` row. Recognised, and always opaque: the row may stand for a
    /// provider window of several messages (`native.messages`) that it does not
    /// spell out, so nothing here can say what folding or digesting it would
    /// remove. See `classify`.
    /// Neither a digest nor an omit may claim this row (it states a window the
    /// daemon cannot read back, so a lossy summary of it would lose the window
    /// itself), but a model fold may cover it: the kind is known, the journal
    /// keeps the row, and `expand` returns it byte-equal.
    Compaction,
    AgentSwitched,
    ModelSwitched,
    /// A structural row that lowers to nothing (`outcome`/`error`), kept as its
    /// own kind so a report can name it.
    Idle,
    /// A move to another directory; lowers to nothing.
    LocationSwitched,
    /// A skill row. It lowers to nothing the daemon models.
    Skill,
    /// A split call row: an assistant message whose `content` carries
    /// `tool-call` parts, as earlier hosts and the fixtures write it.
    LegacyCall,
    /// A split result row: a `tool` message whose `content` carries
    /// `tool-result` parts.
    LegacyResult,
    /// A shape this model does not know. Billed and carried, never folded.
    Opaque,
}

impl Kind {
    /// The name this kind goes by in a report or a fixture expectation.
    pub fn label(self) -> &'static str {
        match self {
            Kind::User => "user",
            Kind::Assistant => "assistant",
            Kind::Synthetic => "synthetic",
            Kind::System => "system",
            Kind::Shell => "shell",
            Kind::Compaction => "compaction",
            Kind::AgentSwitched => "agent-switched",
            Kind::ModelSwitched => "model-switched",
            Kind::Idle => "idle",
            Kind::LocationSwitched => "location-switched",
            Kind::Skill => "skill",
            Kind::LegacyCall => "legacy-call",
            Kind::LegacyResult => "legacy-result",
            Kind::Opaque => "opaque",
        }
    }
}

/// The state of one tool part.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ToolStatus {
    /// The input is still arriving; OC2 keeps it as a partial-JSON string here.
    /// The host spells this state `streaming`; it is the only spelling this model
    /// reads, so `pending` — a name the plan used before the schema was read — is
    /// not accepted as an alias. A row that spells it `pending` is one this model
    /// does not know, and it classifies opaque.
    Streaming,
    Running,
    Completed,
    Error,
    /// A status this model does not know. The row is then opaque: a call whose
    /// state cannot be read is not one a summary may stand for.
    Unknown,
}

impl ToolStatus {
    /// Nothing is in flight once a call completed or failed; `streaming` and
    /// `running` are exactly the states whose output is not final yet.
    pub fn settled(self) -> bool {
        matches!(self, ToolStatus::Completed | ToolStatus::Error)
    }
}

/// One tool part of an assistant row.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ToolPart<'a> {
    pub name: &'a str,
    pub status: ToolStatus,
    /// The provider ran this tool itself; the host never saw a call to answer.
    /// Read only by the row corpus tests.
    #[cfg(test)]
    pub provider_executed: bool,
    /// Characters of `state.input` as the prompt shows it. Read only by the row
    /// corpus tests.
    #[cfg(test)]
    pub input_chars: usize,
    /// Characters of `state.content`, or of `state.error` when there is no
    /// content. The same figure the renderer bills.
    pub output_chars: usize,
    pub error: bool,
}

/// One rendered unit of a row, in the order the row holds it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Segment<'a> {
    Text(&'a str),
    Reasoning(&'a str),
    Tool(ToolPart<'a>),
}

/// A row as the model reads it.
#[derive(Clone, Debug)]
pub struct Classified<'a> {
    pub kind: Kind,
    pub segments: Vec<Segment<'a>>,
    /// Call ids a split call row names, in order. Empty for every other shape.
    pub call_ids: Vec<&'a str>,
    /// Result ids a split result row names, in order. Empty otherwise.
    pub result_ids: Vec<&'a str>,
    /// No tool part is `streaming` or `running` (and no status is unreadable).
    pub settled: bool,
    /// Why the row is opaque, for a report that has to explain itself.
    pub opaque: Option<&'static str>,
    /// The row carries attachments the host bills as media rather than as text:
    /// a character or byte estimate over such a row overcounts it by orders of
    /// magnitude, and the host charges a flat figure per part. Read only by the
    /// row corpus tests.
    #[cfg(test)]
    pub has_media: bool,
    /// How many attachments are media (images and PDFs). Read only by the row
    /// corpus tests.
    #[cfg(test)]
    pub media_parts: usize,
    /// The row's own bytes as stored, without the id prefix. What an opaque row
    /// costs and what a report may quote without re-reading it. Read only by the
    /// row corpus tests.
    #[cfg(test)]
    pub bytes: usize,
}

impl<'a> Classified<'a> {
    pub fn is_opaque(&self) -> bool {
        self.opaque.is_some()
    }

    /// A fold may cover this row on its own: it is understood and nothing in it is
    /// still in flight. Opaque rows are never foldable, whatever their tool state.
    ///
    /// A legacy split half is also not foldable on its own. Its call and its
    /// result are two rows, and a fold that took one would leave the other behind
    /// as a message the host refuses to send. `span_foldable` answers for the
    /// span, which is the only place a split half may be folded.
    pub fn foldable(&self) -> bool {
        self.opaque.is_none() && self.settled && !self.is_legacy_half()
    }

    /// The row carries tool output and no user's words: an assistant row with a tool part, a shell
    /// row or a split result.
    pub fn is_tool_output(&self) -> bool {
        self.kind == Kind::Shell
            || self.kind == Kind::LegacyResult
            || self.segments.iter().any(|segment| matches!(segment, Segment::Tool(_)))
    }

    /// One half of a split tool exchange. An embedded `tool` part is not one: it
    /// carries the call and the result in the same row and is self-paired.
    pub fn is_legacy_half(&self) -> bool {
        matches!(self.kind, Kind::LegacyCall | Kind::LegacyResult)
    }

    /// The call ids this row pairs on: the calls it names, or the results it
    /// answers. Empty for every row that is not a split half. Read only by the
    /// row corpus tests.
    #[cfg(test)]
    pub fn pair_ids(&self) -> &[&'a str] {
        match self.kind {
            Kind::LegacyCall => &self.call_ids,
            Kind::LegacyResult => &self.result_ids,
            _ => &[],
        }
    }

    /// This row's tool output is payload the daemon may withhold to fit a turn.
    ///
    /// A legacy result row is payload whatever its content says — the host wrote
    /// it as the answer to a call. An assistant row is payload when it owns a tool
    /// part, which is where a live OC2 row keeps the output. An opaque row is never
    /// payload: withholding it would remove bytes no fold stands for, and the
    /// model cannot promise the rest of the row makes sense without it.
    pub fn carries_tool_output(&self) -> bool {
        if self.opaque.is_some() {
            return false;
        }
        match self.kind {
            Kind::LegacyResult => true,
            Kind::Assistant => self.segments.iter().any(|segment| matches!(segment, Segment::Tool(_))),
            _ => false,
        }
    }

    /// Characters of tool output this row carries. Read only by the row corpus
    /// tests.
    #[cfg(test)]
    pub fn tool_output_chars(&self) -> usize {
        self.segments
            .iter()
            .filter_map(|segment| match segment {
                Segment::Tool(tool) => Some(tool.output_chars),
                _ => None,
            })
            .sum()
    }

    pub fn tool_parts(&self) -> impl Iterator<Item = &ToolPart<'a>> + '_ {
        self.segments.iter().filter_map(|segment| match segment {
            Segment::Tool(tool) => Some(tool),
            _ => None,
        })
    }
}

/// Whether a span may be folded as one unit.
///
/// Every row in the span must be foldable, and every split half must have its
/// partner in the same span: a fold covering a `tool-call` row without its
/// `tool-result` row (or the reverse) would leave the other half behind as a
/// message the host refuses to send, which is exactly the split the kernel
/// groups exist to prevent. An embedded `tool` part is self-paired and needs no
/// partner, so an ordinary assistant row passes on its own.
///
/// This is the predicate the span planner reads; `Classified::foldable` is the
/// per-row half of the same answer.
/// Whether a *model* fold may cover this run.
///
/// Whether a run of rows may be handed to a model as one span.
///
/// There is one row rule, not two. A model span and a digest leaf stand for the
/// same material, so both take exactly `foldable()`: a row must be settled, must
/// not be half of a split legacy exchange, and must not be opaque. An opaque row
/// is a barrier for the same reason an unsettled one is — the daemon cannot read
/// what it states, so it can neither digest it nor promise a summary stands for
/// it; it is billed, kept verbatim, and bounds the run on either side.
pub fn span_foldable(rows: &[&Classified<'_>]) -> bool {
    if rows.is_empty() {
        return false;
    }
    let mut calls: Vec<&str> = Vec::new();
    let mut results: Vec<&str> = Vec::new();
    for row in rows {
        // An opaque row is a barrier, and the barrier is enforced here rather than
        // assumed from `classify`: the legacy arms below collect split ids without
        // asking `foldable()`, so a row that keeps a split kind and also states an
        // opaque reason would otherwise pair into a span. `classify` already forces
        // `Kind::Opaque` for that reason; this check is what makes the agreement
        // hold for any row a caller hands over.
        if row.opaque.is_some() {
            return false;
        }
        match row.kind {
            Kind::LegacyCall => calls.extend(row.call_ids.iter().copied()),
            Kind::LegacyResult => results.extend(row.result_ids.iter().copied()),
            _ if !row.foldable() => return false,
            _ => {}
        }
    }
    calls.iter().all(|id| results.contains(id)) && results.iter().all(|id| calls.contains(id))
}

/// The label a row classifies by.
///
/// The `role` field is read before `type` because an earlier host wrote one half
/// of a split exchange with `role` and the other with `type`; the daemon has
/// always grouped and withheld by whichever field it found, and reading the same
/// field first keeps those rows exactly where they were.
///
/// `classify` and `render` both read this, so a shape that classifies is a shape
/// that renders: the two must not prefer different fields, or a row a fold admits
/// can be a row whose rendering is empty (`H1` in the review register).
fn label_of(raw: &Value) -> &str {
    raw.get("role")
        .and_then(Value::as_str)
        .or_else(|| raw.get("type").and_then(Value::as_str))
        .unwrap_or("")
}

/// Classify one stored row.
pub fn classify(raw: &Value) -> Classified<'_> {
    let label = label_of(raw);
    let mut out = match label {
        "user" => user(raw),
        "system" => row(Kind::System, vec![Segment::Text(text_of(raw, "text"))]),
        "synthetic" => row(Kind::Synthetic, vec![Segment::Text(text_of(raw, "text"))]),
        "compaction" => compaction(raw),
        "shell" => row(Kind::Shell, vec![Segment::Text(text_of(raw, "command"))]),
        "agent-switched" => row(Kind::AgentSwitched, Vec::new()),
        "model-switched" => row(Kind::ModelSwitched, Vec::new()),
        "idle" => row(Kind::Idle, Vec::new()),
        "location-switched" => row(Kind::LocationSwitched, Vec::new()),
        "skill" => row(Kind::Skill, vec![Segment::Text(text_of(raw, "text"))]),
        "tool" => legacy_result(raw),
        "assistant" => assistant(raw),
        _ => opaque("row type this model does not know"),
    };
    // `bytes` is the row's stored size, and the daemon bills that figure through
    // `budget` rather than through this model; only the row corpus tests read it.
    #[cfg(test)]
    {
        out.bytes = stored_bytes(raw);
    }
    // A row a fold can admit must render something: the same rule as `label_of`
    // (`H1`), applied to the row's content. These are the kinds whose rendering
    // comes from one text field, so they are the kinds a `text` that is not a
    // string can silence — and `Segment::Text("")` still counts as carrying.
    if matches!(label, "user" | "system" | "synthetic" | "skill") {
        if let Some(reason) = unreadable_text(raw) {
            out.opaque.get_or_insert(reason);
            out.kind = Kind::Opaque;
        }
    }
    out
}

/// A user row: its text, plus whether the attachments it carries include media.
fn user<'a>(raw: &'a Value) -> Classified<'a> {
    let out = row(Kind::User, vec![Segment::Text(text_of(raw, "text"))]);
    #[cfg(test)]
    let out = {
        let mut out = out;
        if let Some(files) = raw.get("files").and_then(Value::as_array) {
            for file in files {
                if is_media(file) {
                    out.has_media = true;
                    out.media_parts += 1;
                }
            }
        }
        out
    };
    out
}

/// An image or a PDF: the two kinds the host bills flat rather than by size
/// (`compaction.ts:152-153`). A data URL is media whatever its mime says.
#[cfg(test)]
fn is_media(file: &Value) -> bool {
    let mime = file.get("mime").and_then(Value::as_str).unwrap_or("");
    if mime.starts_with("image/") || mime == "application/pdf" {
        return true;
    }
    ["url", "data"]
        .iter()
        .any(|key| file.get(*key).and_then(Value::as_str).map(|text| text.starts_with("data:")).unwrap_or(false))
}

/// A compaction row, which is always opaque.
///
/// It is a named kind with a rendering (the reader does see `[checkpoint …]`), but
/// it is not a row this model can stand a summary for: a native compaction may
/// carry `native.messages`, a provider replacement window of several messages that
/// the row does not spell out, and an encrypted window has no readable size at
/// all. Folding or digesting it would remove messages nothing here has seen.
fn compaction<'a>(raw: &'a Value) -> Classified<'a> {
    let mut out = row(Kind::Compaction, vec![Segment::Text(text_of(raw, "summary"))]);
    out.opaque = Some("compaction rows lower to a window this model cannot read");
    out
}

fn row<'a>(kind: Kind, segments: Vec<Segment<'a>>) -> Classified<'a> {
    Classified {
        kind,
        segments,
        call_ids: Vec::new(),
        result_ids: Vec::new(),
        settled: true,
        opaque: None,
        #[cfg(test)]
        has_media: false,
        #[cfg(test)]
        media_parts: 0,
        #[cfg(test)]
        bytes: 0,
    }
}

fn opaque<'a>(reason: &'static str) -> Classified<'a> {
    Classified {
        kind: Kind::Opaque,
        segments: Vec::new(),
        call_ids: Vec::new(),
        result_ids: Vec::new(),
        settled: true,
        opaque: Some(reason),
        #[cfg(test)]
        has_media: false,
        #[cfg(test)]
        media_parts: 0,
        #[cfg(test)]
        bytes: 0,
    }
}

fn legacy_result<'a>(raw: &'a Value) -> Classified<'a> {
    let mut out = row(Kind::LegacyResult, Vec::new());
    if let Some(parts) = raw.get("content").and_then(Value::as_array) {
        for part in parts {
            if part.get("type").and_then(Value::as_str) != Some("tool-result") {
                continue;
            }
            if let Some(id) = part.get("id").and_then(Value::as_str) {
                out.result_ids.push(id);
            }
        }
    }
    out
}

fn assistant<'a>(raw: &'a Value) -> Classified<'a> {
    let mut out = row(Kind::Assistant, Vec::new());
    let Some(parts) = raw.get("content").and_then(Value::as_array) else {
        return opaque("assistant row without a content array");
    };
    let mut split_call = false;
    let mut split_result = false;
    for part in parts {
        let Some(part_type) = part.get("type").and_then(Value::as_str) else {
            out.opaque.get_or_insert("assistant part without a type");
            continue;
        };
        match part_type {
            "text" => out.segments.push(Segment::Text(text_of(part, "text"))),
            "reasoning" => out.segments.push(Segment::Reasoning(text_of(part, "text"))),
            "tool" => {
                let state = part.get("state");
                let status = status_of(state);
                if status == ToolStatus::Unknown {
                    out.opaque.get_or_insert("tool part without a known status");
                }
                let tool = ToolPart {
                    name: text_of(part, "name"),
                    status,
                    #[cfg(test)]
                    provider_executed: provider_executed(part),
                    #[cfg(test)]
                    input_chars: state
                        .and_then(|state| state.get("input"))
                        .map(json_chars)
                        .unwrap_or(0),
                    output_chars: state
                        .and_then(|state| state.get("content").or_else(|| state.get("error")))
                        .map(json_chars)
                        .unwrap_or(0),
                    error: state.and_then(|state| state.get("error")).is_some(),
                };
                out.segments.push(Segment::Tool(tool));
            }
            "tool-call" => {
                split_call = true;
                if let Some(id) = part.get("id").and_then(Value::as_str) {
                    out.call_ids.push(id);
                }
            }
            "tool-result" => split_result = true,
            _ => {
                out.opaque.get_or_insert("assistant part type this model does not know");
            }
        }
    }
    // A split call row is marked LegacyCall so its half of the exchange is known,
    // but an opaque part wins over that mark: the `opaque` reasons below set the
    // kind to Opaque and `span_foldable` then refuses every span containing it.
    // That is the safe direction — a call and its result cannot be folded apart
    // because neither side can be folded at all — at the cost of a split exchange
    // whose other half is opaque never being foldable itself.
    if split_call {
        out.kind = Kind::LegacyCall;
    } else if split_result {
        out.opaque.get_or_insert("assistant row carries a tool-result part");
    }
    if out.opaque.is_some() {
        out.kind = Kind::Opaque;
    }
    let settled = out.tool_parts().all(|tool| tool.status.settled());
    out.settled = settled;
    out
}

fn status_of(state: Option<&Value>) -> ToolStatus {
    match state.and_then(|state| state.get("status")).and_then(Value::as_str) {
        // OC2 v2.2.5 spells the first state `streaming`: the arguments are a
        // partial-JSON string and no result exists yet. `pending` was the plan's
        // earlier word for it; the host never emits it, so it is not an alias.
        Some("streaming") => ToolStatus::Streaming,
        Some("running") => ToolStatus::Running,
        Some("completed") => ToolStatus::Completed,
        Some("error") => ToolStatus::Error,
        _ => ToolStatus::Unknown,
    }
}

/// The provider ran this tool itself, so the call and its result both live inside
/// the assistant message and the host sends no separate tool message. A v2.2.5
/// row marks it on the part (`executed`); an earlier shape keeps it one level down
/// (`provider.executed`). The part-level field is the real one and is preferred;
/// reading the nested field as well costs nothing and keeps the older rows honest.
/// Read only by the row corpus tests.
#[cfg(test)]
fn provider_executed(part: &Value) -> bool {
    part.get("executed").and_then(Value::as_bool) == Some(true)
        || part.get("provider").and_then(|provider| provider.get("executed")).and_then(Value::as_bool) == Some(true)
}

/// The row's own bytes, as OC2 stored it. The id prefix the daemon writes in
/// front of it is not part of the row. Read only by the row corpus tests.
#[cfg(test)]
fn stored_bytes(raw: &Value) -> usize {
    serde_json::to_string(raw).map(|text| text.len()).unwrap_or(0)
}

fn text_of<'a>(value: &'a Value, key: &str) -> &'a str {
    value.get(key).and_then(Value::as_str).unwrap_or("")
}

/// The reason a row whose content is one text field cannot be read, if it cannot.
///
/// `text_of` answers the empty string for a `text` that is a number, an object or
/// `null`; `Segment::Text("")` still counts as carrying, so without this the row is
/// admitted to a span and the fold stands for a blank — `render` reads the same
/// field and shows nothing. The test is the rendering itself, so the two cannot
/// drift: a row that shows something (its parts, its attachment count) is readable
/// and keeps folding, and only a row whose rendering is empty becomes opaque.
fn unreadable_text(raw: &Value) -> Option<&'static str> {
    let text = raw.get("text")?;
    if text.is_string() {
        return None;
    }
    if render(raw).trim().is_empty() {
        return Some("the row's text is not a string and nothing else in the row renders");
    }
    None
}

fn json_chars(value: &Value) -> usize {
    match value {
        Value::String(text) => text.chars().count(),
        other => serde_json::to_string(other).map(|text| text.chars().count()).unwrap_or(0),
    }
}

/// The type a reader is shown for a stored row: the row's `type`, or `message`
/// when it has none. This is a label, not a decision — nothing is branched on it.
pub fn type_label(raw: &Value) -> String {
    raw.get("type").and_then(Value::as_str).unwrap_or("message").to_string()
}

/// `type_label` for a row's JSON text (`classify` runs on the parsed value).
pub fn type_label_text(raw: &str) -> String {
    match serde_json::from_str::<Value>(raw) {
        Ok(value) => type_label(&value),
        Err(_) => "message".to_string(),
    }
}

/// The text a reader sees for one stored row.
///
/// A rendering for display only: it is never written back and nothing is decided
/// on it — identity, drift and recovery compare the source bytes — so the
/// rendering cannot hide a change from drift detection. It is also what token
/// accounting must *not* use: the provider receives the row whole, and billing a
/// rendering would call a request `safe` that the window refuses.
///
/// Reasoning is rendered rather than dropped, because a reader following the
/// conversation needs it as much as the answers, and a summary prompt has to stand
/// for it.
pub fn render(raw: &Value) -> String {
    join_pieces(&render_pieces(raw))
}

/// What a piece of a row's rendering is made of.
///
/// A digest counts how much of a cut was the row's own words and how much was tool
/// material, so it has to know which piece is which. Reasoning counts as the row's
/// own text: the model reads it back, so it is not the material a tool returned.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Piece {
    Prose,
    Tool,
}

/// Joins pieces the way [`render`] joins a row's parts: with one newline between
/// them.
pub fn join_pieces(pieces: &[(Piece, String)]) -> String {
    pieces.iter().map(|(_, text)| text.as_str()).collect::<Vec<&str>>().join("\n")
}

/// A row's rendering as its pieces, in order. Joined with [`join_pieces`] these are
/// exactly [`render`], so the kind of each piece and its text come from one renderer.
pub fn render_pieces(raw: &Value) -> Vec<(Piece, String)> {
    match label_of(raw) {
        "user" => {
            let mut out = text_or_parts(raw);
            note(&mut out, "files", raw.get("files"));
            note(&mut out, "skills", raw.get("skills"));
            vec![(Piece::Prose, out)]
        }
        // Rows whose whole content is one text field, whatever the field is
        // called: a v2 `system`/`synthetic` row writes `text`, and a split
        // exchange's call row is read by `classify` from `content` parts.
        "system" | "synthetic" | "skill" => vec![(Piece::Prose, text_or_parts(raw))],
        "compaction" => vec![(
            Piece::Prose,
            format!("[checkpoint {}] {}", field(raw, "status"), field(raw, "summary")),
        )],
        "shell" => {
            let output = raw.get("output");
            let text = output
                .and_then(|out| out.get("output"))
                .and_then(Value::as_str)
                .map(|text| text.to_string())
                .unwrap_or_else(|| output.map(|value| value.to_string()).unwrap_or_default());
            vec![(Piece::Tool, format!("$ {} ({})\n{text}", field(raw, "command"), field(raw, "status")))]
        }
        // An assistant row and a legacy result row are both content parts: the
        // legacy host wrote the answer to a call as a `tool-result` part under
        // `role: "tool"`, and `classify` admits that row to a fold beside its
        // call, so the rendering must read the same parts.
        "assistant" | "tool" => parts_pieces(raw),
        _ => Vec::new(),
    }
}

/// The rendering of a row's `content` parts, joined in order.
fn parts(raw: &Value) -> String {
    join_pieces(&parts_pieces(raw))
}

/// The rendering of a row's `content` parts, each with its kind, in order. A part
/// that renders to nothing is left out, as it always was.
fn parts_pieces(raw: &Value) -> Vec<(Piece, String)> {
    raw.get("content")
        .and_then(Value::as_array)
        .map(|parts| {
            parts
                .iter()
                .filter_map(|part| {
                    // Text and reasoning are the row's own words; a tool call, its
                    // output and any part this model does not know are material.
                    let kind = match part.get("type").and_then(Value::as_str).unwrap_or("") {
                        "text" | "reasoning" => Piece::Prose,
                        _ => Piece::Tool,
                    };
                    render_part(part).filter(|text| !text.is_empty()).map(|text| (kind, text))
                })
                .collect()
        })
        .unwrap_or_default()
}

/// A row's own text, or the text of its parts when it states none.
///
/// The field is preferred where it exists — it is what the v2 host wrote and what
/// a reader saw — and the parts are the same material in the shape an earlier host
/// used. A row whose text is empty and whose parts are not must still render:
/// `classify` has already counted it as content a fold may stand for.
fn text_or_parts(raw: &Value) -> String {
    let text = field(raw, "text");
    if text.is_empty() {
        parts(raw)
    } else {
        text
    }
}

fn render_part(part: &Value) -> Option<String> {
    match part.get("type").and_then(Value::as_str).unwrap_or("") {
        "text" => Some(field(part, "text")),
        // Counted, not dropped: the model reads its own reasoning back on the next
        // turn, so a projection that hides it bills the window wrongly.
        "reasoning" => Some(field(part, "text")),
        "tool" => {
            let state = part.get("state");
            let status = state.and_then(|state| state.get("status")).and_then(Value::as_str).unwrap_or("");
            let input = state.and_then(|state| state.get("input")).map(json_text).unwrap_or_default();
            let output = state
                .and_then(|state| state.get("content").or_else(|| state.get("error")))
                .map(json_text)
                .unwrap_or_default();
            Some(format!("[tool {} {status}] {input} {output}", field(part, "name")).trim_end().to_string())
        }
        // The split shape: a call and its answer are separate parts in separate
        // rows. Both render, because both rows may be covered by one fold.
        // The call's arguments are what the call did, so they render with its name,
        // in the same form as an embedded call (`[tool name status] input output`).
        "tool-call" => {
            let input = part.get("input").map(json_text).unwrap_or_default();
            Some(format!("[tool-call {}] {} {input}", field(part, "id"), field(part, "name")).trim_end().to_string())
        }
        "tool-result" => {
            let payload = part
                .get("result")
                .or_else(|| part.get("output"))
                .or_else(|| part.get("content"))
                .or_else(|| part.get("error"));
            let payload = payload.map(json_text).unwrap_or_default();
            Some(format!("[tool-result {}] {payload}", field(part, "id")).trim_end().to_string())
        }
        // A part this model does not know is shown as stored, not dropped: its row is
        // opaque, and the rendering is the only way a reader or a search sees it.
        other => Some(format!("[{other}] {}", json_text(part)).trim_end().to_string()),
    }
}

/// `render` for a row's JSON text. A text that is not JSON (an old or hand-written
/// row) is shown as it stands: that is the honest answer, and it is what the
/// daemon showed before this model existed.
pub fn render_text(raw: &str) -> String {
    match serde_json::from_str::<Value>(raw) {
        Ok(value) => render(&value),
        Err(_) => raw.to_string(),
    }
}

fn field(value: &Value, key: &str) -> String {
    value.get(key).and_then(Value::as_str).unwrap_or("").to_string()
}

fn note(out: &mut String, label: &str, value: Option<&Value>) {
    if let Some(items) = value.and_then(Value::as_array) {
        if items.is_empty() {
            return;
        }
        out.push_str(&format!("\n[{label}: {}]", items.len()));
    }
}

/// A JSON value as the prompt shows it. No cap: a tool's output is often the
/// largest thing in a conversation and the exact thing a summary has to stand for,
/// so cutting it here would delete content the fold then claims to cover. The
/// excerpt's own row and body caps decide when the material is too large to hand
/// over at all; nothing is shortened to make it fit.
fn json_text(value: &Value) -> String {
    match value {
        Value::String(text) => text.to_string(),
        other => other.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// The renderings here are the daemon's pre-model output, written out as
    /// literals. They are the oracle: if a change makes one of these differ, the
    /// change moved accounting or a prompt, and it has to be argued for rather
    /// than accepted because the test was updated.
    #[test]
    fn user_rows_render_text_then_attachment_counts() {
        let raw = json!({"type": "user", "text": "hello", "files": [{"type": "file"}, {"type": "file"}]});
        assert_eq!(render(&raw), "hello\n[files: 2]");
        let bare = json!({"type": "user", "text": "hello", "files": []});
        assert_eq!(render(&bare), "hello");
    }

    #[test]
    fn assistant_parts_render_in_order_with_the_daemons_tool_form() {
        let raw = json!({"type": "assistant", "content": [
            {"type": "text", "text": "Reading."},
            {"type": "reasoning", "text": "I should look."},
            {"type": "tool", "name": "read", "state": {
                "status": "completed",
                "input": {"path": "a.ts"},
                "content": [{"type": "text", "text": "body"}],
            }},
        ]});
        assert_eq!(
            render(&raw),
            "Reading.\nI should look.\n[tool read completed] {\"path\":\"a.ts\"} [{\"text\":\"body\",\"type\":\"text\"}]"
        );
        let class = classify(&raw);
        assert_eq!(class.kind, Kind::Assistant);
        assert!(class.settled);
        assert!(class.foldable());
        assert!(class.carries_tool_output());
        assert_eq!(class.tool_output_chars(), 31);
        let tool = class.tool_parts().next().expect("one tool part");
        assert_eq!(tool.name, "read");
        assert_eq!(tool.status, ToolStatus::Completed);
        assert_eq!(tool.input_chars, 15);
        assert!(!tool.error);
    }

    #[test]
    fn a_streaming_call_is_not_settled_and_keeps_the_old_punctuation() {
        let streaming = json!({"type": "assistant", "content": [
            {"type": "tool", "name": "grep", "state": {"status": "streaming", "input": "a.*b"}},
        ]});
        assert_eq!(render(&streaming), "[tool grep streaming] a.*b");
        let class = classify(&streaming);
        // A call whose arguments are still arriving cannot be summarised away.
        assert!(!class.settled);
        assert!(!class.foldable());
        assert!(class.carries_tool_output());
        assert_eq!(class.tool_parts().next().expect("tool").status, ToolStatus::Streaming);

        // `pending` is not a state OC2 emits. It is not an alias either: a row
        // that spells the status that way is one this model cannot read, so it
        // classifies opaque and never folds. The stored word still renders.
        let pending = json!({"type": "assistant", "content": [
            {"type": "tool", "name": "grep", "state": {"status": "pending", "input": "a.*b"}},
        ]});
        assert_eq!(render(&pending), "[tool grep pending] a.*b");
        let class = classify(&pending);
        assert_eq!(class.kind, Kind::Opaque);
        assert!(class.is_opaque());
        assert!(!class.foldable());
        assert!(!class.settled);
        assert_eq!(class.tool_parts().next().expect("tool").status, ToolStatus::Unknown);

        let error = json!({"type": "assistant", "content": [
            {"type": "tool", "name": "read", "state": {"status": "error", "input": {"q": 1}, "error": "ENOENT"}},
        ]});
        assert_eq!(render(&error), "[tool read error] {\"q\":1} ENOENT");
        let class = classify(&error);
        assert!(class.settled, "a failed call has finished");
        assert!(class.tool_parts().next().expect("tool").error);
    }

    #[test]
    fn shell_compaction_and_switched_rows_render_as_before() {
        let string_output = json!({"type": "shell", "command": "ls", "output": "a\nb"});
        // `output` is a string in the OC2 schema, and the pre-model renderer fell
        // through to the JSON form for it. Kept exactly: this is what a reader saw.
        assert_eq!(render(&string_output), "$ ls ()\n\"a\\nb\"");
        let object_output = json!({"type": "shell", "command": "ls", "status": "completed", "output": {"output": "a"}});
        assert_eq!(render(&object_output), "$ ls (completed)\na");

        let compaction = json!({"type": "compaction", "status": "completed", "summary": "Did things."});
        assert_eq!(render(&compaction), "[checkpoint completed] Did things.");
        let class = classify(&compaction);
        assert_eq!(class.kind, Kind::Compaction);
        // A compaction row stands for a provider window the row does not spell out.
        assert!(class.is_opaque());
        assert!(!class.foldable());
        assert!(!class.carries_tool_output());
        assert!(class.bytes > 0);

        let switched = json!({"type": "location-switched", "location": "x"});
        assert_eq!(render(&switched), "");
        assert_eq!(classify(&switched).kind, Kind::LocationSwitched);
        assert_eq!(classify(&json!({"type": "idle", "outcome": "ok"})).kind, Kind::Idle);
        assert_eq!(classify(&json!({"type": "skill", "text": "s"})).kind, Kind::Skill);
        assert_eq!(classify(&json!({"type": "mystery"})).kind, Kind::Opaque);
    }

    /// Media is billed flat by the host, so the model records it rather than
    /// letting a byte estimate count a base64 image as text.
    #[test]
    fn a_user_row_records_the_media_it_carries() {
        let raw = json!({"type": "user", "text": "look", "files": [
            {"type": "file", "mime": "image/png", "url": "data:image/png;base64,AAAA"},
            {"type": "file", "mime": "text/plain", "url": "file://a.txt"},
            {"type": "file", "mime": "application/pdf"},
        ]});
        let class = classify(&raw);
        assert_eq!(class.kind, Kind::User);
        assert!(class.has_media);
        assert_eq!(class.media_parts, 2);
        // The rendering is unchanged: the count, not the media, is what a reader sees.
        assert_eq!(render(&raw), "look\n[files: 3]");

        let plain_raw = json!({"type": "user", "text": "look"});
        let plain = classify(&plain_raw);
        assert!(!plain.has_media);
        assert_eq!(plain.media_parts, 0);
    }

    /// A native compaction carries a provider replacement window: several messages
    /// inside one row. The model never reads them, so the row is opaque whatever
    /// its status says.
    #[test]
    fn a_native_compaction_is_opaque_at_every_status() {
        let native = json!({"type": "compaction", "status": "completed", "summary": "window", "native": {"messages": [{"role": "user"}, {"role": "assistant"}]}});
        let class = classify(&native);
        assert_eq!(class.kind, Kind::Compaction);
        assert!(class.is_opaque());
        assert!(!class.foldable());
        assert!(class.bytes > 0);
        let incomplete_raw = json!({"type": "compaction", "status": "streaming", "summary": "partial"});
        let incomplete = classify(&incomplete_raw);
        assert!(incomplete.is_opaque());
        assert!(!incomplete.foldable());
    }

    #[test]
    fn an_unknown_part_type_makes_the_row_opaque() {
        let raw = json!({"type": "assistant", "content": [
            {"type": "text", "text": "see"},
            {"type": "image", "url": "x"},
        ]});
        let class = classify(&raw);
        assert_eq!(class.kind, Kind::Opaque);
        assert!(class.is_opaque());
        assert!(!class.foldable());
        assert!(!class.carries_tool_output());
        assert!(class.bytes > 0);
        // The unknown part is shown as stored, so a reader and a search still see it.
        assert_eq!(render(&raw), "see\n[image] {\"type\":\"image\",\"url\":\"x\"}");
    }

    #[test]
    fn an_unknown_tool_status_makes_the_row_opaque() {
        let raw = json!({"type": "assistant", "content": [
            {"type": "tool", "name": "read", "state": {"status": "cancelled", "input": {}}},
        ]});
        let class = classify(&raw);
        assert_eq!(class.kind, Kind::Opaque);
        assert!(!class.settled);
        assert!(!class.foldable());
        assert!(!class.carries_tool_output());
    }

    #[test]
    fn the_split_shape_stays_its_own_kind() {
        let call = json!({"type": "assistant", "content": [{"type": "tool-call", "id": "call_1", "name": "read"}]});
        let call = classify(&call);
        assert_eq!(call.kind, Kind::LegacyCall);
        assert_eq!(call.call_ids, vec!["call_1"]);
        // A half is not foldable on its own; see `a_split_exchange_is_folded_only_with_both_halves`.
        assert!(!call.foldable());
        assert!(!call.carries_tool_output());

        let result = json!({"type": "tool", "content": [{"type": "tool-result", "id": "call_1", "result": {"output": "x"}}]});
        let result = classify(&result);
        assert_eq!(result.kind, Kind::LegacyResult);
        assert_eq!(result.result_ids, vec!["call_1"]);
        assert!(result.carries_tool_output());
        assert!(!result.foldable());

        // One producer writes `role` instead of `type`; the daemon has always read
        // whichever it found first, and so does the model.
        let role_only = json!({"role": "tool", "content": [{"type": "tool-result", "id": "call_2"}]});
        assert_eq!(classify(&role_only).kind, Kind::LegacyResult);
    }

    #[test]
    fn classification_is_the_same_every_time() {
        let raw = json!({"type": "assistant", "content": [
            {"type": "tool", "name": "read", "state": {"status": "completed", "content": ["x"]}},
        ]});
        let first = classify(&raw);
        let second = classify(&raw);
        assert_eq!(first.kind, second.kind);
        assert_eq!(first.settled, second.settled);
        assert_eq!(first.bytes, second.bytes);
        assert_eq!(first.tool_output_chars(), second.tool_output_chars());
    }

    #[test]
    fn a_row_that_is_not_json_is_shown_as_it_stands() {
        assert_eq!(render_text("not json"), "not json");
        assert_eq!(type_label_text("not json"), "message");
    }

    /// The synthetic corpus, read from the same file the Bun check reads. The
    /// expectations there are declared from the shape, so a classifier that
    /// stopped understanding embedded `tool` parts would answer "assistant, no
    /// payload" and fail on the fixtures that declare the opposite.
    #[test]
    fn every_fixture_classifies_as_declared() {
        let text = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../checks/fixtures/oc2-v2/rows.json"));
        let file: serde_json::Value = serde_json::from_str(text).expect("fixtures parse");
        let fixtures = file.get("fixtures").and_then(serde_json::Value::as_array).expect("fixtures array");
        let mut checked = 0;
        for fixture in fixtures {
            let name = fixture.get("name").and_then(serde_json::Value::as_str).expect("fixture name");
            let rows = fixture.get("rows").and_then(serde_json::Value::as_array).expect("fixture rows");
            for (index, row) in rows.iter().enumerate() {
                let raw = row.get("raw").expect("fixture raw");
                let expect = row.get("expect").expect("fixture expect");
                let where_ = format!("{name}[{index}]");
                let class = classify(raw);
                let want = |key: &str| expect.get(key).and_then(serde_json::Value::as_bool).unwrap_or_else(|| panic!("{where_}: expect.{key}"));
                assert_eq!(class.kind.label(), expect.get("class").and_then(serde_json::Value::as_str).expect("expect.class"), "{where_}");
                assert_eq!(class.settled, want("settled"), "{where_}: settled");
                assert_eq!(class.foldable(), want("foldable"), "{where_}: foldable");
                assert_eq!(class.carries_tool_output(), want("carries"), "{where_}: carries");
                if let Some(declared) = expect.get("opaque").and_then(serde_json::Value::as_bool) {
                    assert_eq!(class.is_opaque(), declared, "{where_}: opaque");
                }
                if let Some(declared) = expect.get("media").and_then(serde_json::Value::as_u64) {
                    assert_eq!(class.media_parts as u64, declared, "{where_}: media");
                }
                if let Some(declared) = expect.get("tool_output_chars").and_then(serde_json::Value::as_u64) {
                    assert_eq!(class.tool_output_chars() as u64, declared, "{where_}: tool output");
                }
                if class.is_opaque() {
                    assert!(!class.foldable(), "{where_}: an opaque row is never foldable");
                    assert!(class.bytes > 0, "{where_}: an opaque row keeps its bytes for billing");
                }
                if let Some(rendered) = expect.get("render").and_then(serde_json::Value::as_str) {
                    assert_eq!(render(raw), rendered, "{where_}: render");
                }
                // Purity and stability: the same bytes answer the same thing twice.
                let again = classify(raw);
                assert_eq!(class.kind, again.kind, "{where_}: stable kind");
                assert_eq!(class.settled, again.settled, "{where_}: stable settled");
                assert_eq!(class.bytes, again.bytes, "{where_}: stable bytes");
                checked += 1;
            }
        }
        assert!(checked >= 70, "the corpus shrank: {checked} rows");
    }

    #[test]
    fn the_fixture_corpus_names_provider_executed_parts() {
        let text = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../checks/fixtures/oc2-v2/rows.json"));
        let file: serde_json::Value = serde_json::from_str(text).expect("fixtures parse");
        let fixtures = file.get("fixtures").and_then(serde_json::Value::as_array).expect("fixtures array");
        for fixture in fixtures {
            let name = fixture.get("name").and_then(serde_json::Value::as_str).expect("fixture name");
            if name != "tool-provider-executed" && name != "tool-executed-flag" {
                continue;
            }
            let rows = fixture.get("rows").and_then(serde_json::Value::as_array).expect("fixture rows");
            let class = classify(rows[0].get("raw").expect("raw"));
            assert!(class.carries_tool_output(), "{name}");
            assert!(class.tool_parts().all(|tool| tool.provider_executed), "{name}: the marker is read");
        }
    }

    #[test]
    fn the_legacy_pair_still_names_the_same_call() {
        let text = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../checks/fixtures/oc2-v2/rows.json"));
        let file: serde_json::Value = serde_json::from_str(text).expect("fixtures parse");
        let fixtures = file.get("fixtures").and_then(serde_json::Value::as_array).expect("fixtures array");
        let pair = fixtures
            .iter()
            .find(|fixture| fixture.get("name").and_then(serde_json::Value::as_str) == Some("legacy-pair"))
            .expect("legacy pair");
        let rows = pair.get("rows").and_then(serde_json::Value::as_array).expect("rows");
        let call = classify(rows[0].get("raw").expect("raw"));
        let result = classify(rows[1].get("raw").expect("raw"));
        assert_eq!(call.call_ids, result.result_ids);
        assert!(call.call_ids[0].starts_with("call_"));
        assert_eq!(call.pair_ids(), result.pair_ids());
        assert!(!call.pair_ids().is_empty());
    }

    /// A split exchange is two rows. Folding one half would leave the other
    /// behind as a message the host refuses, so neither half is foldable alone
    /// and the span is foldable only when it holds both.
    #[test]
    fn a_split_exchange_is_folded_only_with_both_halves() {
        let call_raw = json!({"type": "assistant", "content": [{"type": "tool-call", "id": "call_1", "name": "read"}]});
        let result_raw = json!({"role": "tool", "content": [{"type": "tool-result", "id": "call_1", "result": {"output": "x"}}]});
        let call = classify(&call_raw);
        let result = classify(&result_raw);
        assert_eq!(call.kind, Kind::LegacyCall);
        assert_eq!(result.kind, Kind::LegacyResult);
        assert_eq!(call.pair_ids(), &["call_1"][..]);
        assert_eq!(result.pair_ids(), &["call_1"][..]);

        // Each half on its own is refused, whether or not the rows around it are
        // foldable.
        let plain_raw = json!({"type": "user", "text": "hi"});
        let plain = classify(&plain_raw);
        assert!(!call.foldable());
        assert!(!result.foldable());
        assert!(!span_foldable(&[&call]));
        assert!(!span_foldable(&[&result]));
        assert!(!span_foldable(&[&plain, &call]));
        assert!(!span_foldable(&[&plain, &result]));

        // Both halves together are accepted, with or without ordinary rows.
        assert!(span_foldable(&[&call, &result]));
        assert!(span_foldable(&[&plain, &call, &result]));

        // An embedded tool part is self-paired and needs no partner.
        let embedded_raw = json!({"type": "assistant", "content": [
            {"type": "tool", "name": "read", "state": {"status": "completed", "input": {}, "content": []}},
        ]});
        let embedded = classify(&embedded_raw);
        assert!(embedded.foldable());
        assert!(embedded.pair_ids().is_empty());
        assert!(span_foldable(&[&embedded]));

        // An unsettled or opaque row refuses the span even beside both halves.
        let running_raw = json!({"type": "assistant", "content": [
            {"type": "tool", "name": "read", "state": {"status": "running", "input": {}}},
        ]});
        let running = classify(&running_raw);
        assert!(!span_foldable(&[&call, &result, &running]));
    }

    /// A fold that admits a row must be able to stand for it. The legacy result
    /// row is the case that failed: it classifies (by `role`) and `span_foldable`
    /// admits it beside its call, but `render` read `type` only and answered the
    /// empty string, so the summariser prompt and `expand` both said nothing about
    /// a row the fold removed.
    #[test]
    fn a_legacy_result_row_renders_the_payload_it_stands_for() {
        let raw = json!({"role": "tool", "content": [
            {"type": "tool-result", "id": "call_2", "result": {"output": "x"}},
        ]});
        assert_eq!(classify(&raw).kind, Kind::LegacyResult);
        assert!(
            !render(&raw).trim().is_empty(),
            "a span_foldable span may cover this row, so its rendering must carry what the row says"
        );
    }

    /// A split call's arguments are part of what the call did: they render with its
    /// name and id, so a fold, a full expansion and a search behind a summary all see
    /// them. The argument here appears nowhere else in the row.
    #[test]
    fn a_split_call_renders_its_arguments_with_its_name() {
        let raw = json!({"role": "assistant", "content": [
            {"type": "tool-call", "id": "call_9", "name": "read", "input": {"file": "zq41-argument.txt"}},
        ]});
        let rendered = render(&raw);
        assert!(rendered.contains("[tool-call call_9] read"), "{rendered}");
        assert!(rendered.contains("zq41-argument.txt"), "{rendered}");
    }

    /// A part of a type this model does not know is shown as stored, not dropped.
    #[test]
    fn an_unknown_part_renders_as_stored() {
        let raw = json!({"role": "assistant", "content": [
            {"type": "text", "text": "before"},
            {"type": "image-ref", "uri": "zq42-unknown-part"},
        ]});
        let rendered = render(&raw);
        assert!(rendered.contains("zq42-unknown-part"), "{rendered}");
        assert!(rendered.starts_with("before"), "{rendered}");
    }

    /// The rule behind the test above, over the whole corpus: every row a fold can
    /// admit, and that carries anything at all, has a rendering.
    ///
    /// A row with no content of its own (a switch, an idle notice) may render to
    /// nothing — a fold covering it loses nothing. A row with segments or a split
    /// half's call/result ids is different: the fold removes the row and replaces
    /// it with the rendering, so an empty rendering would drop material the fold
    /// claims to stand for. The digest path already refuses such a row
    /// (`digest.rs:92-94`); this is the same standard for the fold path.
    #[test]
    fn every_row_a_fold_can_admit_renders_something() {
        let text = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../checks/fixtures/oc2-v2/rows.json"));
        let file: serde_json::Value = serde_json::from_str(text).expect("fixtures parse");
        let fixtures = file.get("fixtures").and_then(serde_json::Value::as_array).expect("fixtures array");
        let mut checked = 0;
        for fixture in fixtures {
            let name = fixture.get("name").and_then(serde_json::Value::as_str).unwrap_or("?");
            let rows = fixture.get("rows").and_then(serde_json::Value::as_array).expect("rows");
            let raws: Vec<&serde_json::Value> = rows.iter().filter_map(|row| row.get("raw")).collect();
            let classified: Vec<Classified<'_>> = raws.iter().map(|raw| classify(raw)).collect();
            let refs: Vec<&Classified<'_>> = classified.iter().collect();
            let whole_span = span_foldable(&refs);
            for (index, (raw, class)) in raws.iter().zip(&classified).enumerate() {
                let carries = !class.segments.is_empty() || !class.pair_ids().is_empty();
                if !carries {
                    // Nothing of the row's own would be lost by covering it.
                    continue;
                }
                // A split half is admitted only beside its partner, so the span
                // check stands for the row when the fixture holds the whole pair.
                let paired = class.is_legacy_half()
                    && classified.iter().enumerate().any(|(other_index, other)| {
                        other_index != index && other.pair_ids().iter().any(|id| class.pair_ids().contains(id))
                    });
                if !(class.foldable() || (whole_span && paired)) {
                    continue;
                }
                checked += 1;
                assert!(
                    !render(raw).trim().is_empty(),
                    "{name}: a fold admits this row ({}), so its rendering must not be empty",
                    class.kind.label()
                );
            }
        }
        assert!(checked >= 40, "the corpus exercised the rule, checked {checked}");
    }

    /// Digest text is taken from `command`, but the row is billed and carried as
    /// the whole stored object: `bytes` is never the extracted segment.
    #[test]
    fn a_shell_row_is_billed_as_the_whole_row_not_its_command() {
        let raw = json!({"type": "shell", "callID": "call_s", "command": "ls -a", "output": "a.ts", "time": {"created": 1}});
        let class = classify(&raw);
        assert_eq!(class.kind, Kind::Shell);
        assert_eq!(class.segments, vec![Segment::Text("ls -a")]);
        assert_eq!(class.bytes, serde_json::to_string(&raw).expect("json").len());
        assert!(class.bytes > render(&raw).len());
    }

    /// `L5`: an opaque reason wins over the split-call kind, and the rule is
    /// enforced where spans are decided rather than trusted from `classify`.
    ///
    /// The coercion (`if out.opaque.is_some() { out.kind = Kind::Opaque }`) lived a
    /// function away from `span_foldable`, whose legacy arms collect split ids
    /// without consulting it. A legacy half that also carries an opaque reason must
    /// never pair, even if a caller built the row with the split kind intact.
    #[test]
    fn a_legacy_half_carrying_an_opaque_reason_cannot_pair_into_a_span() {
        let call = json!({"type": "assistant", "content": [{"type": "tool-call", "id": "call_9", "name": "read"}]});
        let result = json!({"type": "tool", "content": [{"type": "tool-result", "id": "call_9", "result": {"output": "x"}}]});
        let call = classify(&call);
        let result = classify(&result);
        assert!(span_foldable(&[&call, &result]), "the plain pair folds");

        // `classify` coerces the kind, so the pair never reaches `span_foldable`.
        let both = json!({"type": "assistant", "content": [
            {"type": "tool-call", "id": "call_9", "name": "read"},
            {"type": "image", "url": "x"},
        ]});
        let mut coerced = classify(&both);
        assert_eq!(coerced.kind, Kind::Opaque);
        assert_eq!(coerced.call_ids, vec!["call_9"], "the split id is still remembered");
        assert!(!span_foldable(&[&coerced, &result]), "the coerced row bars the span");

        // The rule must hold on the collector's own evidence, not only because
        // `classify` rewrote the kind before the collector saw it.
        coerced.kind = Kind::LegacyCall;
        assert!(
            !span_foldable(&[&coerced, &result]),
            "a legacy half carrying an opaque reason never pairs"
        );
    }

    /// `L6`: a row a span can admit must render something — `H1`'s rule applied to
    /// the content side.
    ///
    /// `text_of` answers the empty string for a `text` that is not a string, so a
    /// user row with `text: 42` classified as carrying (`Segment::Text("")`) while
    /// `render` showed nothing: a fold could stand for a row whose contribution was
    /// blank. Such a row is opaque instead — billed, kept verbatim, a barrier.
    #[test]
    fn a_user_row_whose_text_is_not_text_is_not_folded_as_a_blank() {
        let raw = json!({"role": "user", "text": 42});
        let class = classify(&raw);
        assert!(
            render(&raw).trim().is_empty(),
            "the rendering is empty — which is exactly why admission has to be refused"
        );
        assert!(class.is_opaque(), "a row stating text this model cannot read is opaque");
        assert!(!class.foldable());
        assert!(!span_foldable(&[&class]));

        // The reason is the rendering, not the field: a row that also carries parts
        // renders what they say, so it still folds.
        let with_parts = json!({"role": "user", "text": 42, "content": [{"type": "text", "text": "the answer"}]});
        assert_eq!(render(&with_parts), "the answer");
        assert!(classify(&with_parts).foldable());

        // Attachments are shown as a count, and that count is something a fold can
        // stand for.
        let with_files = json!({"role": "user", "text": 42, "files": [{"type": "file", "mime": "image/png"}]});
        assert_eq!(render(&with_files), "\n[files: 1]");
        assert!(classify(&with_files).foldable());

        // A stated string is read as it stands, whatever it says.
        let stated = json!({"role": "user", "text": "42"});
        assert_eq!(render(&stated), "42");
        assert!(classify(&stated).foldable());
    }
}


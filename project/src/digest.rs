//! A digest is a model-free summary of exactly one stored row.
//!
//! The fold that carries a digest is a leaf: one source, no children. That is
//! what makes it safe to emit without asking anyone — the text can only ever
//! stand for the row it names, so a digest can never lose material the way a
//! model summary of several rows can. The daemon mints these when a row is too
//! large to hand over whole and too large to leave in the projection.
//!
//! Everything here is a function of the stored bytes: no clock, no settings, no
//! map iteration, no floats. The same row produces the same text after a
//! restart, in a test and in a report, which is what lets the digest be committed
//! while the summariser is unavailable and compared byte for byte afterwards.
//!
//! Two rows are never digestible. A `compaction` row may carry `native.messages`
//! the row does not spell out, and an opaque row states a kind this daemon cannot
//! render; both are refused with the reason, and the planner leaves them verbatim.

use serde_json::Value;

use crate::rows;

/// The shipped policy's `digest_max_tokens`.
///
/// The ceiling is a policy number, not a constant of this module: the caller reads
/// `digest_max_tokens` from the settings file and converts it with [`ceiling`]. This
/// value is only what a daemon started without a settings file uses, and it is the
/// one `project/settings-v3.json` states. The corpus tests pin it; nothing in the
/// daemon reads it.
#[cfg(test)]
pub const DEFAULT_MAX_TOKENS: u64 = 2_000;

/// The character ceiling a `digest_max_tokens` budget allows.
///
/// A token is budgeted at four characters — the same basis the host and the rest of
/// the daemon use for an estimate — so 2,000 tokens is 8,000 characters. The digest
/// text stays inside whatever ceiling the file states; two files that state different
/// budgets therefore produce different lengths, and one file always produces the same
/// bytes for the same row.
pub const fn ceiling(tokens: u64) -> usize {
    tokens.saturating_mul(4) as usize
}

/// A row that must be left verbatim, with the reason to report.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Refusal {
    reason: &'static str,
}

impl Refusal {
    fn new(reason: &'static str) -> Refusal {
        Refusal { reason }
    }

    pub fn reason(&self) -> &'static str {
        self.reason
    }
}

/// The digest text for one stored row, addressed by its sequence number.
///
/// `raw` is the stored JSON exactly as the host sent it, so the hash covers what
/// is stored rather than a rendering of it. `max_chars` is the character ceiling the
/// settings file's `digest_max_tokens` allows (see [`ceiling`]); a digest never
/// exceeds it. The text is built from that row alone; nothing else is consulted.
pub fn text(seq: u64, raw: &str, max_chars: usize) -> Result<String, Refusal> {
    let value: Value = serde_json::from_str(raw)
        .map_err(|_| Refusal::new("the stored row is not JSON, so there is nothing to render"))?;
    let classified = rows::classify(&value);
    match classified.kind {
        rows::Kind::Compaction => {
            return Err(Refusal::new(
                "a compaction row states a window in a form this daemon cannot read, so it is left verbatim",
            ));
        }
        rows::Kind::Opaque => {
            return Err(classified
                .opaque
                .map(Refusal::new)
                .unwrap_or_else(|| Refusal::new("an opaque row states a kind this daemon cannot render")));
        }
        _ => {}
    }
    if classified.is_legacy_half() {
        return Err(Refusal::new(
            "half of a split legacy exchange cannot be digested without its other half",
        ));
    }
    if !classified.settled {
        return Err(Refusal::new(
            "a row whose tool call has not finished cannot be digested: its output may still change",
        ));
    }
    let pieces = rows::render_pieces(&value);
    let rendered = rows::join_pieces(&pieces);
    if rendered.trim().is_empty() {
        return Err(Refusal::new("the row renders to nothing, so a digest would say less than the row does"));
    }
    let digest = build(seq, classified.kind.label(), &pieces, raw, max_chars)?;
    if digest.chars().count() >= rendered.chars().count() {
        return Err(Refusal::new("the digest would not be smaller than the row it replaces"));
    }
    Ok(digest)
}

/// Whether a line is the host's saved-output marker.
///
/// `toolOutput.truncate` cuts a large local tool result and appends
/// `[showing lines 1-N of M; full output saved to <file>]`. That line is the only
/// pointer to the material the host did not hand the model, so a digest keeps it
/// verbatim even when it falls in the middle that is otherwise elided.
/// Every saved-output marker the rendering carries, exactly as the host wrote it.
///
/// The host appends `[showing lines 1-2000 of 40000; full output saved to <file>]`
/// as its own text part, but this daemon renders a tool part's output as JSON, so
/// that newline arrives escaped and the marker rarely starts a line of its own.
/// The digest keeps the marker text itself — the pointer that costs nothing and is
/// the only route to the full output — and reads neither the line numbers nor the
/// path, so a host that changes either still keeps its pointer through a fold.
///
/// A candidate that turns out not to be a marker does not end the scan: the words
/// `[showing ` occur in ordinary prose, and stopping there would hand the pointers
/// after it to head/tail elision.
///
/// The marker ends at the first `]` that the path does not continue through: a path
/// may itself contain `]` (`/tmp/out[1].log`), so a bracket followed by path text is
/// part of the path and the scan goes on. Where the rendered row puts the next
/// marker, a quote, a backslash (the host's escaped newline) or nothing at all, the
/// bracket ends the marker.
///
/// How far past the suffix the closing bracket may sit. A marker's path is host text
/// with no stated length, but an unbounded search would absorb the rest of a row
/// whose newlines arrive escaped (one long line), so the closer has to be found
/// within a window rather than anywhere in the row. The window is counted in
/// characters, because it bounds how far the scan *looks*: a byte offset is a cut,
/// and a cut lands inside a multi-byte character whenever the path is not ASCII.
const MARKER_CLOSE_WINDOW: usize = 1_024;

fn saved_output_markers(rendered: &str) -> Vec<&str> {
    const OPEN: &str = "[showing ";
    const SUFFIX: &str = "; full output saved to ";
    // Characters that keep a `]` inside the path rather than ending the marker.
    let continues = |next: char| next.is_alphanumeric() || matches!(next, '.' | '/' | '_' | '-' | ':' | '~');
    let mut found: Vec<&str> = Vec::new();
    let mut rest = rendered;
    while let Some(at) = rest.find(OPEN) {
        let candidate = &rest[at..];
        // An opening that is not a marker is prose. Skip past it and keep looking:
        // breaking here would end the scan at the first mention of the words and
        // drop every later pointer into the elided middle.
        let advance = || &candidate[OPEN.len()..];
        let Some(saved) = candidate.find(SUFFIX) else {
            rest = advance();
            continue;
        };
        // The opening must still be open when the suffix arrives. A `]` in between
        // closed it, so this `[showing ` never named an output file.
        if candidate[..saved].contains(']') {
            rest = advance();
            continue;
        }
        let from = saved + SUFFIX.len();
        let mut close = None;
        for (offset, ch) in candidate[from..].char_indices().take(MARKER_CLOSE_WINDOW) {
            if ch != ']' {
                continue;
            }
            let next = candidate[from + offset + 1..].chars().next();
            if !next.is_some_and(continues) {
                close = Some(offset);
                break;
            }
        }
        let Some(close) = close else {
            rest = advance();
            continue;
        };
        let end = from + close + 1;
        found.push(&candidate[..end]);
        rest = &candidate[end..];
    }
    found
}

/// The marker that stands for cut tool output in a row.
fn tool_marker(seq: u64, cut: usize) -> String {
    format!("[… {cut} characters of tool output left out; fold_expand({{ handle: \"row:{seq}\" }}) returns the row; a long row comes in parts …]")
}

/// The marker for a head/tail cut over a row, naming what kind of material was cut.
///
/// A mixed row names both kinds, so the reader knows how much of its own text went
/// as well as how much tool output. A row of one kind names only that kind.
fn head_tail_marker(seq: u64, cut: usize, prose: usize, tool: usize, has_prose: bool, has_tool: bool) -> String {
    match (has_prose, has_tool) {
        (true, true) => format!(
            "[… {cut} characters left out ({prose} of the row's own text, {tool} of tool output); fold_expand({{ handle: \"row:{seq}\" }}) returns the row; a long row comes in parts …]"
        ),
        (false, true) => tool_marker(seq, cut),
        _ => format!(
            "[… {cut} characters of the row's own text left out; fold_expand({{ handle: \"row:{seq}\" }}) returns the row; a long row comes in parts …]"
        ),
    }
}

/// How many characters of a row's rendering, from `from` up to `to`, are its own
/// text and how many are tool material.
///
/// A piece owns its text and the newline after it, so every character of the
/// rendering belongs to exactly one piece and the two counts add up to `to - from`.
fn kind_counts(pieces: &[(rows::Piece, String)], from: usize, to: usize) -> (usize, usize) {
    let (mut prose, mut tool) = (0usize, 0usize);
    let mut offset = 0usize;
    for (index, (kind, text)) in pieces.iter().enumerate() {
        let len = text.chars().count() + usize::from(index + 1 < pieces.len());
        let end = offset + len;
        let overlap = end.min(to).saturating_sub(offset.max(from));
        match kind {
            rows::Piece::Prose => prose += overlap,
            rows::Piece::Tool => tool += overlap,
        }
        offset = end;
    }
    (prose, tool)
}

fn build(seq: u64, kind: &str, pieces: &[(rows::Piece, String)], raw: &str, max_chars: usize) -> Result<String, Refusal> {
    let rendered = rows::join_pieces(pieces);
    let chars = rendered.chars().count();
    let hash = sha256(raw.as_bytes());
    let mut header = format!(
        "digest — original retained\nrow: {seq}\nretrieve: fold_expand({{ handle: \"row:{seq}\" }})\nkind: {kind}\nchars: {chars}\nsha256: {hash}\n",
    );
    let has_prose = pieces.iter().any(|(piece, _)| *piece == rows::Piece::Prose);
    let has_tool = pieces.iter().any(|(piece, _)| *piece == rows::Piece::Tool);

    // The room a head/tail cut needs: its marker at the widest count it could state,
    // with the two newlines around it. Any cut of this row fits in this reserve.
    let cut_reserve = head_tail_marker(seq, chars, chars, chars, has_prose, has_tool).chars().count() + 2;
    let header_chars = header.chars().count();
    // A ceiling that cannot hold the header and a cut's marker cannot hold a digest
    // at all. Refusing says so; emitting one past the ceiling would break the promise
    // the ceiling makes.
    if max_chars <= header_chars + cut_reserve {
        return Err(Refusal::new(
            "the digest ceiling is too small for a digest's own header, so no digest fits inside it",
        ));
    }

    // The markers are inside the ceiling like everything else. Each one costs its
    // text and a newline; when they do not all fit, the earliest are kept (they are
    // the oldest pointers to material the host truncated) and the count of the ones
    // left out is stated, so a reader knows the digest is not naming every pointer.
    let markers = saved_output_markers(&rendered);
    let dropped_line = |remaining: usize| -> String {
        if remaining == 0 {
            String::new()
        } else {
            format!("[… {remaining} saved-output markers dropped …]\n")
        }
    };
    let budget = max_chars - header_chars - cut_reserve;
    let mut prefix: Vec<usize> = Vec::with_capacity(markers.len() + 1);
    prefix.push(0);
    for marker in &markers {
        let so_far = *prefix.last().expect("the prefix starts at zero");
        prefix.push(so_far + marker.chars().count() + 1);
    }
    let mut kept = markers.len();
    while kept > 0 && prefix[kept] + dropped_line(markers.len() - kept).chars().count() > budget {
        kept -= 1;
    }
    let mut marker_text = String::new();
    for marker in &markers[..kept] {
        marker_text.push_str(marker);
        marker_text.push('\n');
    }
    marker_text.push_str(&dropped_line(markers.len() - kept));

    header.push_str(&marker_text);
    let base = header.chars().count();
    if base + chars <= max_chars {
        header.push_str(&rendered);
        return Ok(header);
    }

    // A head and a tail of characters, not of lines: one tool output can be a
    // single line longer than the whole budget, and a line-based split would then
    // keep nothing at all rather than the first and the last part of it.
    let room = max_chars.checked_sub(base + cut_reserve).ok_or_else(|| {
        Refusal::new("the digest ceiling is too small for a digest's own header, so no digest fits inside it")
    })?;
    let head_budget = room * 3 / 4;
    let tail_budget = room - head_budget;
    let head: String = rendered.chars().take(head_budget).collect();
    let skip = chars.saturating_sub(tail_budget);
    let tail: String = rendered.chars().skip(skip).collect();
    let head_len = head.chars().count();
    let tail_len = tail.chars().count();
    let cut = chars.saturating_sub(head_len + tail_len);
    let (prose, tool) = kind_counts(pieces, head_len, head_len + cut);

    header.push_str(&head);
    if cut > 0 {
        header.push('\n');
        header.push_str(&head_tail_marker(seq, cut, prose, tool, has_prose, has_tool));
        header.push('\n');
    }
    header.push_str(&tail);
    within(header, max_chars)
}

/// The digest, once it is known to be inside the ceiling. A digest that is not is
/// refused rather than sent: the ceiling is a promise.
fn within(digest: String, max_chars: usize) -> Result<String, Refusal> {
    if digest.chars().count() > max_chars {
        return Err(Refusal::new("the digest would not fit inside the digest ceiling, so it is not emitted"));
    }
    Ok(digest)
}

/// SHA-256, written out because the daemon has no dependency that offers it and
/// a digest has to name the bytes it stands for in a form a reader can verify.
pub fn sha256(bytes: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let bits = (bytes.len() as u64).wrapping_mul(8);
    let mut data = bytes.to_vec();
    data.push(0x80);
    while data.len() % 64 != 56 {
        data.push(0);
    }
    data.extend_from_slice(&bits.to_be_bytes());
    for block in data.chunks(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([block[4 * i], block[4 * i + 1], block[4 * i + 2], block[4 * i + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let mut a = h;
        for i in 0..64 {
            let s1 = a[4].rotate_right(6) ^ a[4].rotate_right(11) ^ a[4].rotate_right(25);
            let ch = (a[4] & a[5]) ^ ((!a[4]) & a[6]);
            let t1 = a[7].wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a[0].rotate_right(2) ^ a[0].rotate_right(13) ^ a[0].rotate_right(22);
            let maj = (a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2]);
            let t2 = s0.wrapping_add(maj);
            a[7] = a[6];
            a[6] = a[5];
            a[5] = a[4];
            a[4] = a[3].wrapping_add(t1);
            a[3] = a[2];
            a[2] = a[1];
            a[1] = a[0];
            a[0] = t1.wrapping_add(t2);
        }
        for i in 0..8 {
            h[i] = h[i].wrapping_add(a[i]);
        }
    }
    let mut out = String::with_capacity(64);
    for word in h {
        out.push_str(&format!("{word:08x}"));
    }
    out
}

#[cfg(test)]
mod digest_tests {
    use super::*;

    /// The ceiling the shipped policy states: 2,000 tokens at four characters.
    const CEILING: usize = ceiling(DEFAULT_MAX_TOKENS);

    /// One assistant row carrying a single tool part, the shape a real large call
    /// has: the output is the only thing that makes the row big.
    fn tool_row(chars: usize, marker: Option<&str>) -> String {
        let mut text = "x".repeat(chars);
        if let Some(marker) = marker {
            text.push('\n');
            text.push_str(marker);
        }
        serde_json::json!({
            "type": "assistant",
            "content": [{
                "type": "tool",
                "name": "bash",
                "state": {
                    "status": "completed",
                    "input": {"command": "cat big.log"},
                    "content": [{"type": "text", "text": text}]
                }
            }]
        })
        .to_string()
    }

    const MARKER: &str = "[showing lines 1-2000 of 40000; full output saved to /home/op/.local/share/opencode/tool-output/tool_ab12cd34ef56]";

    #[test]
    fn sha256_matches_the_published_digest_of_abc() {
        assert_eq!(sha256(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert_eq!(sha256(b""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    }

    #[test]
    fn a_digest_states_what_it_stands_for() {
        let raw = tool_row(30_000, None);
        let text = text(4, &raw, CEILING).expect("a 30,000-character row is digestible");
        assert!(text.starts_with("digest — original retained\nrow: 4\nretrieve: fold_expand({ handle: \"row:4\" })\n"), "{text}");
        assert!(text.contains("\nkind: assistant\n"), "{text}");
        assert!(text.contains("\nchars: "), "{text}");
        let hash = sha256(raw.as_bytes());
        assert!(text.contains(&format!("\nsha256: {hash}\n")), "the digest names the stored bytes");
        assert!(text.chars().count() <= CEILING, "the digest stays inside its ceiling");
        assert!(text.chars().count() < raw.chars().count(), "a digest is smaller than the row");
    }

    #[test]
    fn the_same_row_digests_to_the_same_bytes_every_time() {
        let raw = tool_row(200_000, None);
        let first = text(9, &raw, CEILING).expect("digestible");
        let second = text(9, &raw, CEILING).expect("digestible");
        assert_eq!(first, second, "no clock, no map order, no settings may reach this text");
    }

    #[test]
    fn a_two_hundred_thousand_character_row_digests_inside_the_ceiling() {
        let raw = tool_row(200_000, None);
        let text = text(0, &raw, CEILING).expect("digestible");
        assert!(text.chars().count() <= CEILING, "{} characters", text.chars().count());
        let (elided, _, _) = marker_at(&text);
        assert!(elided > 150_000, "the elision states what it dropped, got {elided}");
    }

    #[test]
    fn the_saved_output_marker_survives_verbatim() {
        let raw = tool_row(200_000, Some(MARKER));
        let text = text(3, &raw, CEILING).expect("digestible");
        assert!(text.contains(MARKER), "the only pointer to the full output is kept:\n{text}");
    }

    #[test]
    fn a_malformed_marker_does_not_end_the_scan() {
        // `[showing 1 of 9 lines]` opens like a marker and closes before it says
        // where the output went: it is prose, not a pointer. It must not be taken
        // for one — swallowing the genuine marker that follows into its text — and
        // it must not end the scan, which would drop every later pointer into the
        // elided middle.
        let genuine = "[showing lines 1-2000 of 40000; full output saved to /tmp/tool_1]";
        let body = format!(
            "{}\n[showing 1 of 9 lines] tail {genuine}\n{}",
            "x".repeat(40_000),
            "y".repeat(40_000)
        );
        assert_eq!(
            saved_output_markers(&body),
            vec![genuine],
            "the genuine marker is the only marker in the row",
        );
        let raw = serde_json::json!({
            "type": "assistant",
            "content": [{
                "type": "tool",
                "name": "bash",
                "state": {
                    "status": "completed",
                    "input": {"command": "cat big.log"},
                    "content": [{"type": "text", "text": body}]
                }
            }]
        })
        .to_string();
        let digest = text(0, &raw, CEILING).expect("digestible");
        assert!(digest.contains(genuine), "the pointer survives the fold:\n{digest}");
    }

    #[test]
    fn a_bracket_in_a_marker_path_does_not_truncate_the_marker() {
        // The path is arbitrary host text and may itself contain `]`; the closing
        // bracket is the one that ends the marker, not the first one after the
        // suffix, or the digest would keep a pointer that stops mid-path.
        let genuine = "[showing lines 1-2 of 9; full output saved to /tmp/out[1].log]";
        let rendered = format!("before {genuine} after");
        assert_eq!(saved_output_markers(&rendered), vec![genuine]);
    }

    #[test]
    fn a_multibyte_path_across_the_close_window_does_not_panic_the_scan() {
        // F-a1-3: the window is a bound on how far the scan looks, not a byte index
        // to slice at. A byte offset that lands inside a multi-byte character is a
        // panic in Rust ("byte index 1024 is not a char boundary"), which a row
        // rendered from a non-ASCII path reaches whenever the path is long enough.
        // The `]` here sits 1 023 characters after the suffix — inside the window —
        // and its path is `/tmp/` (5 bytes) plus 1 017 `a`s, so the `€` occupies
        // bytes 1 022..1 025 and byte 1 024 lands inside it.
        let genuine = format!(
            "[showing lines 1-2 of 9; full output saved to /tmp/{}\u{20ac}]",
            "a".repeat(1_017)
        );
        let rendered = format!("before {genuine} after");
        assert_eq!(saved_output_markers(&rendered), vec![genuine.as_str()]);
    }

    #[test]
    fn a_multibyte_path_past_the_close_window_is_not_a_marker() {
        // The window still bounds the look: a closer beyond it is not searched for,
        // so the scan moves on to the next opening instead of absorbing the row.
        let rendered = format!(
            "[showing lines 1-2 of 9; full output saved to /tmp/{}\u{20ac}]\n{}",
            "a".repeat(4_000),
            MARKER,
        );
        assert_eq!(saved_output_markers(&rendered), vec![MARKER]);
    }

    #[test]
    fn a_digest_never_exceeds_its_ceiling_even_when_the_saved_output_markers_do() {
        // Many long saved-output markers: the pointers the digest must keep are
        // themselves longer than the whole ceiling. The digest still may not exceed
        // it, so the earliest pointers are kept and the digest says how many it
        // dropped — a marker is the only route to the material the host truncated.
        let mut body = String::from("x".repeat(1_000));
        let mut markers: Vec<String> = Vec::new();
        for index in 0..40 {
            let marker = format!(
                "[showing lines 1-2000 of 40000; full output saved to /home/op/.local/share/opencode/tool-output/tool_{index:02}_{}]",
                "p".repeat(200)
            );
            body.push('\n');
            body.push_str(&marker);
            markers.push(marker);
        }
        let raw = serde_json::json!({
            "type": "assistant",
            "content": [{
                "type": "tool",
                "name": "bash",
                "state": {
                    "status": "completed",
                    "input": {"command": "cat big.log"},
                    "content": [{"type": "text", "text": body}]
                }
            }]
        })
        .to_string();
        let digest = text(0, &raw, CEILING).expect("a row with many markers is still digestible");
        assert!(
            digest.chars().count() <= CEILING,
            "{} characters is past the {} character ceiling",
            digest.chars().count(),
            CEILING
        );
        assert!(
            digest.contains(&markers[0]),
            "the earliest marker is kept, because it is the oldest pointer to the full output:\n{digest}"
        );
        let kept = markers.iter().filter(|marker| digest.contains(*marker)).count();
        let dropped = markers.len() - kept;
        assert!(dropped > 0, "the fixture has to overflow the ceiling for this test to mean anything");
        assert!(
            digest.contains(&format!("{dropped} saved-output markers dropped")),
            "the digest says how many pointers it could not keep:\n{digest}"
        );
    }

    /// A row of parts, the shape a real assistant row has.
    fn parts_row(parts: Vec<Value>) -> String {
        serde_json::json!({"type": "assistant", "content": parts}).to_string()
    }

    fn prose_part(text: &str) -> Value {
        serde_json::json!({"type": "text", "text": text})
    }

    fn output_part(text: &str) -> Value {
        serde_json::json!({
            "type": "tool",
            "name": "bash",
            "state": {
                "status": "completed",
                "input": {"command": "cat big.log"},
                "content": [{"type": "text", "text": text}]
            }
        })
    }

    /// The pieces of a stored row, rendered the way the digest renders them.
    fn pieces_of(raw: &str) -> Vec<(rows::Piece, String)> {
        rows::render_pieces(&serde_json::from_str::<Value>(raw).expect("test rows are JSON"))
    }

    /// Where a digest's body starts: after its header's sha256 line.
    fn body_of(digest: &str) -> &str {
        let at = digest.find("sha256: ").expect("the header names the stored bytes");
        let end = at + digest[at..].find('\n').expect("the sha256 line ends");
        &digest[end + 1..]
    }

    /// The first cut marker in `s`: its count, and the byte range it occupies.
    fn marker_at(s: &str) -> (usize, usize, usize) {
        for (at, _) in s.match_indices("[… ") {
            let rest = &s[at + "[… ".len()..];
            let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
            if !digits.is_empty() && rest[digits.len()..].starts_with(" characters") {
                let end = at + s[at..].find("…]").expect("a marker closes") + "…]".len();
                return (digits.parse().expect("the count is a number"), at, end);
            }
        }
        panic!("no cut marker in:\n{s}");
    }

    /// A head/tail cut of a whole rendering is exact: the head and the tail are the
    /// rendering's own start and end, and the counts add up to the whole.
    fn assert_exact_cut(digest: &str, rendering: &str) -> (usize, usize) {
        let body = body_of(digest);
        let (count, start, end) = marker_at(body);
        let head = body[..start].strip_suffix('\n').expect("a newline before the marker");
        let tail = body[end..].strip_prefix('\n').expect("a newline after the marker");
        assert!(rendering.starts_with(head), "the head is the rendering's own start");
        assert!(rendering.ends_with(tail), "the tail is the rendering's own end");
        let total = rendering.chars().count();
        assert_eq!(
            head.chars().count() + count + tail.chars().count(),
            total,
            "the marker states exactly what was left out:\n{digest}"
        );
        (head.chars().count(), count)
    }

    #[test]
    fn a_mixed_row_with_too_much_prose_names_both_kinds_and_counts_them_exactly() {
        // The row's own text is 30,000 characters: more than the ceiling can keep
        // whole, so the whole rendering is cut head and tail and the marker names
        // how much of each kind was left out.
        let prose = "word ".repeat(6_000);
        let tool = "Ω".repeat(100_000);
        let raw = parts_row(vec![prose_part(&prose), output_part(&tool)]);
        let digest = text(11, &raw, CEILING).expect("digestible");
        assert!(digest.chars().count() <= CEILING, "{} characters", digest.chars().count());
        let rendering = join_for_test(&pieces_of(&raw));
        let (head, count) = assert_exact_cut(&digest, &rendering);

        let body = body_of(&digest);
        let (_, start, end) = marker_at(body);
        let marker = &body[start..end];
        let named: Vec<usize> = marker
            .split(|c: char| !c.is_ascii_digit())
            .filter(|digits| !digits.is_empty())
            .map(|digits| digits.parse().expect("a count"))
            .collect();
        assert!(marker.contains("(") && marker.contains("of the row's own text, ") && marker.contains("of tool output)"), "{marker}");
        assert_eq!(named[1] + named[2], count, "the prose and tool counts add up to the total: {marker}");

        // The head is all prose and the tail is all tool output, so the kinds are
        // exact. The prose piece owns the newline after it, so the prose left out is
        // the prose past the head plus that newline; the tool output left out is the
        // tool output before the tail.
        let prose_len = prose.chars().count();
        let tool_len = pieces_of(&raw)[1].1.chars().count();
        let tail_len = rendering.chars().count() - head - count;
        assert_eq!(named[1], prose_len + 1 - head, "the prose left out is the prose past the head");
        assert_eq!(named[2], tool_len - tail_len, "the tool output left out is the tool output before the tail");
    }

    /// The rendering of a row's pieces, joined the way the digest joins them.
    fn join_for_test(pieces: &[(rows::Piece, String)]) -> String {
        pieces.iter().map(|(_, text)| text.as_str()).collect::<Vec<&str>>().join("\n")
    }

    #[test]
    fn a_prose_only_row_says_its_own_text_was_left_out() {
        let prose = "é€漢".repeat(10_000);
        let raw = serde_json::json!({"type": "user", "text": prose}).to_string();
        let digest = text(2, &raw, CEILING).expect("digestible");
        assert!(digest.chars().count() <= CEILING);
        let (_, start, end) = marker_at(body_of(&digest));
        assert!(body_of(&digest)[start..end].contains("characters of the row's own text left out"), "{digest}");
        assert_exact_cut(&digest, &prose);
    }

    #[test]
    fn a_tool_only_row_says_tool_output_was_left_out() {
        let tool = "Ω".repeat(100_000);
        let raw = parts_row(vec![output_part(&tool)]);
        let digest = text(4, &raw, CEILING).expect("digestible");
        assert!(digest.chars().count() <= CEILING);
        let (_, start, end) = marker_at(body_of(&digest));
        assert!(body_of(&digest)[start..end].contains("characters of tool output left out"), "{digest}");
        assert!(body_of(&digest)[start..end].contains("fold_expand({ handle: \"row:4\" }) returns the row; a long row comes in parts"), "{digest}");
        assert_exact_cut(&digest, &join_for_test(&pieces_of(&raw)));
    }

    #[test]
    fn a_mixed_row_stays_inside_every_ceiling_with_exact_counts() {
        let prose = "café — 漢字 €5 ".repeat(200);
        let tool = "数据Ω".repeat(20_000);
        let raw = parts_row(vec![output_part(&tool), prose_part(&prose), output_part(&tool)]);
        for ceiling in [1_000usize, 2_000, 4_000, 8_000, 16_000, 40_000] {
            let digest = text(7, &raw, ceiling).expect("digestible at every ceiling tested");
            assert!(digest.chars().count() <= ceiling, "{} characters is past {ceiling}", digest.chars().count());
            assert!(digest.contains("characters"), "every cut says what it left out at {ceiling}:\n{digest}");
        }
    }

    #[test]
    fn a_compaction_row_is_refused_with_its_reason() {
        let raw = serde_json::json!({"type": "compaction", "status": "completed", "summary": "earlier work"}).to_string();
        let refusal = text(0, &raw, CEILING).expect_err("a compaction row is never digested");
        assert!(refusal.reason().contains("compaction"), "{}", refusal.reason());
    }

    #[test]
    fn an_opaque_row_is_refused_with_its_reason() {
        let raw = serde_json::json!({"type": "mystery-kind", "text": "x"}).to_string();
        let refusal = text(0, &raw, CEILING).expect_err("an opaque row is never digested");
        assert!(
            refusal.reason().contains("row type") || refusal.reason().contains("cannot render"),
            "the refusal says why the row cannot be digested:\n{}",
            refusal.reason()
        );
    }

    #[test]
    fn a_row_whose_tool_call_is_still_streaming_is_refused() {
        let raw = serde_json::json!({
            "type": "assistant",
            "content": [{"type": "tool", "name": "bash", "state": {"status": "streaming", "input": "{\"command\":"}}]
        })
        .to_string();
        let refusal = text(0, &raw, CEILING).expect_err("an unsettled tool row is not digested");
        assert!(refusal.reason().contains("not finished"), "{}", refusal.reason());
    }

    #[test]
    fn a_row_a_digest_would_not_shrink_is_refused() {
        let raw = serde_json::json!({"type": "user", "text": "hi"}).to_string();
        let refusal = text(0, &raw, CEILING).expect_err("a digest that is larger than the row is no digest");
        assert!(refusal.reason().contains("smaller"), "{}", refusal.reason());
    }

    #[test]
    fn a_row_that_is_not_json_is_refused_rather_than_guessed() {
        let refusal = text(0, "not json at all", CEILING).expect_err("no rendering exists");
        assert!(refusal.reason().contains("not JSON"), "{}", refusal.reason());
    }
}

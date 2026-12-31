//! Coverage-aware sectioning of `read` observations.
//!
//! A `read` usually re-reads lines the conversation already carries: a file
//! trimmed to the window, a range re-read after an edit, the same file opened
//! twice. Sending those lines again is the largest repeated payload a coding
//! session produces (51.7% of read tokens in the measured run), and the earlier
//! copy is still in the conversation — addressable by `fold_expand({ handle: "row:<seq>" })`,
//! which reads the immutable history.
//!
//! This module decides, for one observed row, how much of it still has to be
//! sent, and writes the text that says so. It never writes history and never
//! decides what a row *is*: only how a row is presented. One [`Sectioner`] lives
//! for one rendering pass, so a rendering is a pure function of the history it
//! was handed.
//!
//! Three rules keep the answer conservative:
//!
//! - **A line is covered only while its carrier is still presented.** The
//!   carrier is the row that last emitted that line's text. If the carrier is
//!   folded into a summary, withheld, or unnamed, its text is no longer in the
//!   context and the line is novel again. Coverage is never a claim about a
//!   context the daemon cannot see: bili's folds do not keep `row:` handles
//!   alive, so a fold is exactly the moment a line stops being confirmed.
//! - **A line is covered only when its own hash matches.** Coverage is keyed by
//!   the path `read` resolved, the line number, and the line's content hash, so
//!   an edited line is novel and a new version of a file is never suppressed by
//!   coverage of an older one.
//! - **A section is used only when it is strictly shorter.** The pointers cost
//!   tokens too, so a short read is always written out in full.

use std::collections::{BTreeMap, HashSet};

use folder_core::MsgId;

/// One `read` observation recovered from a stored row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Observation {
    /// The path `read` resolved, as its own header states it. Two spellings of
    /// one file are two paths: that costs a missed section, never a wrong one.
    pub path: String,
    /// The number of the first observed line, as the row numbers itself.
    pub start: u64,
    /// The observed line bodies, without their `N: ` numbers.
    pub lines: Vec<String>,
    /// The row's own trailing note (`(Showing lines A-B of N…)` and friends),
    /// carried through so the model still knows where the range sits in the
    /// file.
    pub footer: Option<String>,
    /// The characters the row itself shows. A section has to be shorter than
    /// this to be worth sending, and the row's stored form is much longer than
    /// what it shows, so the comparison is against this number rather than
    /// against the row.
    pub width: usize,
}

/// One stretch of observed lines that is already in the conversation.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Pointer {
    pub from: u64,
    pub to: u64,
    /// The sequence number of the row that carries the text; `row:<seq>` names
    /// it to `fold_expand`.
    pub seq: u64,
    /// The carrier row itself, so a delivered section can be checked against
    /// what the projection still presents without resolving the handle.
    pub carrier: MsgId,
}

/// A section: the text that replaces an observed row, plus the pointers it
/// claims, kept apart so the projection entry can state them structurally.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Section {
    pub text: String,
    pub pointers: Vec<Pointer>,
}

impl Section {
    /// Whether every line this section names as already sent is still in front
    /// of the model.
    ///
    /// A delivered section is re-sent unchanged, because the turn that carried it
    /// is part of the conversation and rewriting it now would change what the
    /// model already read. That is only sound while the carriers it points at are
    /// still presented: once one is folded away, the lines it stood for are not
    /// confirmed any more, and the row has to be decided again — which, with the
    /// carrier gone, means sending it whole.
    pub fn resident(&self, visible: &HashSet<MsgId>) -> bool {
        self.pointers.iter().all(|pointer| visible.contains(&pointer.carrier))
    }
}

/// The line that carried a line's text last, and what that text was.
#[derive(Debug, Clone, Copy)]
struct Held {
    hash: u64,
    carrier: MsgId,
    seq: u64,
}

/// The coverage a rendering pass accumulates, in the order rows are presented.
///
/// Keyed by resolved path and line number; the hash decides whether the line is
/// the same text, and `carrier` decides whether that text is still in front of
/// the model.
#[derive(Default)]
pub struct Sectioner {
    seen: BTreeMap<String, BTreeMap<u64, Held>>,
}

impl Sectioner {
    pub fn new() -> Sectioner {
        Sectioner::default()
    }

    /// Present one row and record what it carries.
    ///
    /// `text` is the row's model-visible text and `seq` is its sequence number.
    /// `visible` is every row the projection is presenting as text this turn: a
    /// carrier outside it has been folded, withheld or left unnamed, so its
    /// lines are not confirmed. `frozen` is the section this row was delivered
    /// with before, if any. Returns the section when one is strictly shorter
    /// than the row, and `None` when the row must be sent whole.
    pub fn present(
        &mut self,
        msg: MsgId,
        seq: u64,
        text: &str,
        visible: &HashSet<MsgId>,
        frozen: Option<&Section>,
    ) -> Option<Section> {
        let observation = observe(text)?;
        // A section already delivered goes out byte for byte while the rows it
        // points at are still in the request. The turn that carried it is part of
        // the conversation, so its text is not something this turn may revise;
        // only the lines it sent whole are carried by this row.
        if let Some(frozen) = frozen.filter(|section| section.resident(visible)) {
            let covered: Vec<bool> = (0..observation.lines.len())
                .map(|index| {
                    let number = observation.start + index as u64;
                    frozen.pointers.iter().any(|pointer| (pointer.from..=pointer.to).contains(&number))
                })
                .collect();
            self.hold_novel(msg, seq, &observation, &covered);
            return Some(frozen.clone());
        }
        let mut covered = vec![false; observation.lines.len()];
        let mut pointers: Vec<Pointer> = Vec::new();
        for (index, line) in observation.lines.iter().enumerate() {
            let number = observation.start + index as u64;
            let hash = hash_line(line);
            let hit = self
                .seen
                .get(&observation.path)
                .and_then(|lines| lines.get(&number))
                .filter(|held| held.hash == hash && visible.contains(&held.carrier))
                .map(|held| (held.seq, held.carrier));
            let Some((seq, carrier)) = hit else {
                continue;
            };
            covered[index] = true;
            match pointers.last_mut() {
                Some(pointer) if pointer.to + 1 == number && pointer.carrier == carrier => {
                    pointer.to = number;
                }
                _ => pointers.push(Pointer {
                    from: number,
                    to: number,
                    seq,
                    carrier,
                }),
            }
        }

        // Nothing is covered, or the pointers would cost more than they save:
        // the row goes out whole, and every line it shows is carried by it.
        let rendered = match pointers.is_empty() {
            true => None,
            false => Some(render(&observation, &pointers, &covered)),
        };
        match rendered {
            Some(section) if section.text.chars().count() < observation.width => {
                self.hold_novel(msg, seq, &observation, &covered);
                Some(section)
            }
            _ => {
                self.hold_all(msg, seq, &observation);
                None
            }
        }
    }

    /// Every line this row shows is now carried by it: the most recent copy is
    /// the one a later pointer should name.
    fn hold_all(&mut self, msg: MsgId, seq: u64, observation: &Observation) {
        let lines = self.seen.entry(observation.path.clone()).or_default();
        for (index, line) in observation.lines.iter().enumerate() {
            lines.insert(
                observation.start + index as u64,
                Held {
                    hash: hash_line(line),
                    carrier: msg,
                    seq,
                },
            );
        }
    }

    /// Only the lines the section writes out are carried by it; a covered line
    /// keeps the carrier that still holds its text.
    fn hold_novel(
        &mut self,
        msg: MsgId,
        seq: u64,
        observation: &Observation,
        covered: &[bool],
    ) {
        let lines = self.seen.entry(observation.path.clone()).or_default();
        for (index, line) in observation.lines.iter().enumerate() {
            if covered[index] {
                continue;
            }
            lines.insert(
                observation.start + index as u64,
                Held {
                    hash: hash_line(line),
                    carrier: msg,
                    seq,
                },
            );
        }
    }
}

/// The text that stands in for an observation: the framing `read` uses, a
/// `<coverage>` block naming what is already in the conversation, and the lines
/// that are not.
fn render(observation: &Observation, pointers: &[Pointer], covered: &[bool]) -> Section {
    let mut text = String::with_capacity(observation.lines.len() * 40);
    text.push_str("<path>");
    text.push_str(&observation.path);
    text.push_str("</path>\n<type>file</type>\n<coverage>\n");
    for pointer in pointers {
        let handle = format!("row:{}", pointer.seq);
        if pointer.from == pointer.to {
            text.push_str(&format!("line {}: same text as {handle}", pointer.from));
        } else {
            text.push_str(&format!(
                "lines {}-{}: same text as {handle}",
                pointer.from, pointer.to
            ));
        }
        text.push_str(&format!("; fold_expand({{ handle: \"{handle}\" }})\n"));
    }
    text.push_str("</coverage>\n<content>\n");
    for (index, line) in observation.lines.iter().enumerate() {
        if covered[index] {
            continue;
        }
        text.push_str(&format!("{}: {}\n", observation.start + index as u64, line));
    }
    if let Some(footer) = &observation.footer {
        text.push('\n');
        text.push_str(footer);
        text.push('\n');
    }
    text.push_str("</content>");
    Section {
        text,
        pointers: pointers.to_vec(),
    }
}

/// One `read` observation, if this row's text is one.
pub fn observe(text: &str) -> Option<Observation> {
    let raw: serde_json::Value = serde_json::from_str(text).ok()?;
    let output = read_output(&raw)?;
    let width = output.chars().count();
    if output.starts_with("Read file ") {
        return plain_observation(&output, width);
    }
    let (head, body) = output.split_once("<content>\n")?;
    let body = body.strip_suffix("\n</content>")?;
    let path = head
        .split_once("<path>")?
        .1
        .split_once("</path>")?
        .0
        .to_string();
    let (rows, footer) = split_footer(body);

    let mut lines: Vec<String> = Vec::new();
    let mut start = 0u64;
    for row in rows.split('\n') {
        let (number, rest) = row.split_once(": ")?;
        let number: u64 = number.parse().ok()?;
        if lines.is_empty() {
            start = number;
        } else if number != start + lines.len() as u64 {
            return None;
        }
        lines.push(rest.to_string());
    }
    if lines.is_empty() {
        return None;
    }
    Some(Observation {
        path,
        start,
        lines,
        footer: footer.map(str::to_string),
        width,
    })
}

/// The 2.5.1 `Read file P, lines A-B` form: the header names the path and the range, and
/// the numbered lines follow it with no tags and no closing note. The run stops at the
/// header's last line and at the first line that does not continue it (a following note),
/// which is the same run `files_read` counts.
fn plain_observation(output: &str, width: usize) -> Option<Observation> {
    let rest = output.strip_prefix("Read file ")?;
    let (header, body) = rest.split_once('\n').unwrap_or((rest, ""));
    let (path, first, last) = crate::files_read::plain_header(header)?;
    let (rows, footer) = split_footer(body);
    let mut lines: Vec<String> = Vec::new();
    for row in rows.split('\n') {
        let Some(number) = crate::files_read::leading_number(row) else {
            break;
        };
        if number > last || first.checked_add(lines.len() as u64) != Some(number) {
            break;
        }
        let digits = row.bytes().take_while(u8::is_ascii_digit).count();
        let after_number = &row[digits + 1..];
        lines.push(after_number.strip_prefix(' ').unwrap_or(after_number).to_string());
    }
    if lines.is_empty() {
        return None;
    }
    Some(Observation {
        path: path.to_string(),
        start: first,
        lines,
        footer: footer.map(str::to_string),
        width,
    })
}

/// The completed `read` result text on a live row, if this row carries one.
///
/// Both stored shapes are read, through `files_read::read_outputs`: the `tool` part's
/// `state` on an assistant row, and 2.5.1's `tool-result` part on a tool row. Only the
/// first result text is the observation this row carries.
fn read_output(raw: &serde_json::Value) -> Option<String> {
    crate::files_read::read_outputs(raw).into_iter().next()
}

/// Split `read`'s trailing note off the numbered lines.
///
/// The note is recognised by what it says rather than by its position, because
/// a file may hold a blank line followed by a line that opens with a bracket.
fn split_footer(body: &str) -> (&str, Option<&str>) {
    const NOTES: [&str; 3] = ["(Showing lines", "(End of file", "(Output capped"];
    if let Some(index) = body.rfind("\n\n(") {
        let rest = &body[index + 2..];
        if NOTES.iter().any(|note| rest.starts_with(note)) {
            return (&body[..index], Some(rest));
        }
    }
    (body, None)
}

/// FNV-1a over the line's bytes.
///
/// Not a security boundary: the hash only has to say whether two observed lines
/// are the same text, and a collision costs a suppressed line, so it must not
/// be a weak sum over a short input. FNV-1a spreads one-character edits, which
/// is the case that matters (a line whose word changed).
fn hash_line(line: &str) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in line.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    hash
}

#[cfg(test)]
mod tests {
    use super::*;

    fn output(path: &str, offset: u64, lines: &[&str], total: u64) -> String {
        let mut text = format!("<path>{path}</path>\n<type>file</type>\n<content>\n");
        for (index, line) in lines.iter().enumerate() {
            text.push_str(&format!("{}: {line}\n", offset + index as u64));
        }
        let last = offset + lines.len() as u64 - 1;
        if last < total {
            text.push_str(&format!(
                "\n(Showing lines {offset}-{last} of {total}. Use offset={} to continue.)\n",
                last + 1
            ));
        } else {
            text.push_str(&format!("\n(End of file - total {total} lines)\n"));
        }
        text.push_str("</content>");
        text
    }

    fn row(path: &str, offset: u64, lines: &[&str], total: u64) -> serde_json::Value {
        serde_json::json!({
            "type": "assistant",
            "content": [{
                "type": "tool",
                "name": "read",
                "state": {
                    "status": "completed",
                    "input": { "path": path },
                    "content": [{ "type": "text", "text": output(path, offset, lines, total) }],
                },
            }],
        })
    }

    /// The 2.5.1 result text: one `Read file P, lines A-B` header line, then the numbered
    /// lines, with no tags and no closing note.
    fn plain_output(path: &str, offset: u64, lines: &[&str]) -> String {
        let last = offset + lines.len() as u64 - 1;
        let mut text = format!("Read file {path}, lines {offset}-{last}\n");
        for (index, line) in lines.iter().enumerate() {
            if index > 0 {
                text.push('\n');
            }
            text.push_str(&format!("{}: {line}", offset + index as u64));
        }
        text
    }

    fn plain_row(path: &str, offset: u64, lines: &[&str]) -> serde_json::Value {
        serde_json::json!({
            "type": "assistant",
            "content": [{
                "type": "tool",
                "name": "read",
                "state": {
                    "status": "completed",
                    "input": { "path": path },
                    "content": [{ "type": "text", "text": plain_output(path, offset, lines) }],
                },
            }],
        })
    }

    /// The 2.5.1 carrier: a `tool-result` part on a `role: "tool"` row, its result one text.
    fn plain_result_row(path: &str, offset: u64, lines: &[&str]) -> serde_json::Value {
        serde_json::json!({
            "role": "tool",
            "content": [{
                "type": "tool-result",
                "name": "read",
                "result": { "type": "text", "value": plain_output(path, offset, lines) },
            }],
        })
    }

    #[test]
    fn an_observation_is_the_numbered_lines_of_a_completed_read() {
        let raw = row("/w/a.rs", 1, &["one", "two"], 9);
        let observation = observe(&raw.to_string()).expect("a read observation");
        assert_eq!(observation.path, "/w/a.rs");
        assert_eq!(observation.start, 1);
        assert_eq!(observation.lines, vec!["one".to_string(), "two".to_string()]);
        assert!(
            observation
                .footer
                .as_deref()
                .is_some_and(|note| note.starts_with("(Showing lines 1-2 of 9")),
            "{observation:?}"
        );
    }

    #[test]
    fn an_observation_is_the_numbered_lines_of_a_2_5_1_tool_result_read() {
        let raw = plain_result_row("/w/a.rs", 10, &["one", "two", "three"]);
        let observation = observe(&raw.to_string()).expect("a read observation");
        assert_eq!(observation.path, "/w/a.rs");
        assert_eq!(observation.start, 10);
        assert_eq!(
            observation.lines,
            vec!["one".to_string(), "two".to_string(), "three".to_string()]
        );
        assert!(observation.footer.is_none(), "{observation:?}");
    }

    #[test]
    fn a_plain_read_file_header_gives_the_path_and_numbered_lines() {
        let raw = plain_row("/w/a.rs", 5, &["alpha", "beta"]);
        let observation = observe(&raw.to_string()).expect("a read observation");
        assert_eq!(observation.path, "/w/a.rs");
        assert_eq!(observation.start, 5);
        assert_eq!(observation.lines, vec!["alpha".to_string(), "beta".to_string()]);
        assert!(observation.footer.is_none(), "{observation:?}");
    }

    #[test]
    fn a_row_that_is_not_a_read_is_not_an_observation() {
        let raw = serde_json::json!({
            "type": "assistant",
            "content": [{ "type": "tool", "name": "bash", "state": { "status": "completed" } }],
        });
        assert!(observe(&raw.to_string()).is_none());
        assert!(observe("not json").is_none());
    }

    #[test]
    fn a_line_whose_text_changed_is_novel() {
        let visible: HashSet<MsgId> = [MsgId(1)].into_iter().collect();
        let mut sectioner = Sectioner::new();
        let body: Vec<String> = (0..20).map(|line| format!("let value_{line} = call({line});")).collect();
        let body: Vec<&str> = body.iter().map(String::as_str).collect();
        let first = row("/w/a.rs", 1, &body, 20);
        assert!(sectioner
            .present(MsgId(1), 1, &first.to_string(), &visible, None)
            .is_none());

        let same = row("/w/a.rs", 1, &body, 20);
        let section = sectioner
            .present(MsgId(2), 2, &same.to_string(), &visible, None)
            .expect("an exact repeat is a section");
        assert_eq!(section.pointers, vec![Pointer { from: 1, to: 20, seq: 1, carrier: MsgId(1) }]);

        let mut changed_body = body.clone();
        changed_body[7] = "let value_7 = other(7);";
        let changed = row("/w/a.rs", 1, &changed_body, 20);
        let section = sectioner
            .present(MsgId(3), 3, &changed.to_string(), &visible, None)
            .expect("the other nineteen lines are still covered");
        assert_eq!(
            section.pointers,
            vec![
                Pointer { from: 1, to: 7, seq: 1, carrier: MsgId(1) },
                Pointer { from: 9, to: 20, seq: 1, carrier: MsgId(1) },
            ],
            "a modified line is not covered by the version before it"
        );
        assert!(section.text.contains("8: let value_7 = other(7);"), "{}", section.text);
    }

    #[test]
    fn a_carrier_outside_the_projection_confirms_nothing() {
        let mut sectioner = Sectioner::new();
        let first = row("/w/a.rs", 1, &["alpha", "beta"], 2);
        let none = HashSet::new();
        sectioner.present(MsgId(1), 1, &first.to_string(), &none, None);

        let again = row("/w/a.rs", 1, &["alpha", "beta"], 2);
        assert!(
            sectioner
                .present(MsgId(2), 2, &again.to_string(), &none, None)
                .is_none(),
            "a carrier the projection does not present is not confirmed coverage"
        );
    }

    #[test]
    fn a_short_read_is_sent_whole_rather_than_pointed_at() {
        let visible: HashSet<MsgId> = [MsgId(1)].into_iter().collect();
        let mut sectioner = Sectioner::new();
        let first = row("/w/a.rs", 1, &["a"], 1);
        sectioner.present(MsgId(1), 1, &first.to_string(), &visible, None);
        let again = row("/w/a.rs", 1, &["a"], 1);
        assert!(
            sectioner
                .present(MsgId(2), 2, &again.to_string(), &visible, None)
                .is_none(),
            "the pointer is longer than the line it replaces"
        );
    }
}

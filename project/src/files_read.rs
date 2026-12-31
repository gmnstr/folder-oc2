//! The files a fold's rows read, and the line ranges each read showed.
//!
//! After a fold the model reads the same files again, because nothing in the
//! summary says what was already read. The daemon computes that list from the
//! stored rows and puts it in the fold prompt, and the summary copies it under
//! `Files read:`. The ranges come from the line numbers a read result shows, never
//! from a model's reply, so a range is not guessed or widened.
//!
//! Two stored shapes carry a read: the tool part of an assistant message, and the
//! `tool-result` part that OpenCode 2.5.1 stores on a `role: "tool"` row. The result
//! text comes in two forms: the 2.5.1 `Read file P, lines A-B` header, and the older
//! tagged form with `<path>` and `<content>`. Parsing is lenient about the notes a
//! read adds, and never panics.

use std::collections::BTreeMap;

use serde_json::Value;

/// The heading the computed list opens with inside a fold prompt.
const LIST_INTRO: &str = "Files read in this section (computed from the tool results; copy these lines into \"Files read:\"):";

/// One file the rows read, with the inclusive line ranges the reads showed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileRead {
    pub path: String,
    /// Sorted, merged, inclusive `(first, last)` line numbers.
    pub ranges: Vec<(u64, u64)>,
}

/// The files `rows` read, in order of their last read, oldest first. A row that is
/// not a read, a failed read, a directory listing and text that does not parse are
/// all skipped.
pub fn from_rows(rows: &[Value]) -> Vec<FileRead> {
    let mut files: Vec<FileRead> = Vec::new();
    for row in rows {
        for output in read_outputs(row) {
            let Some((path, run)) = parse_read(&output) else {
                continue;
            };
            // A file read again moves to the end: its position is the time of its last read.
            let mut file = match files.iter().position(|file| file.path == path) {
                Some(at) => files.remove(at),
                None => FileRead { path, ranges: Vec::new() },
            };
            file.ranges = merge(file.ranges.iter().copied().chain(std::iter::once(run)).collect());
            files.push(file);
        }
    }
    files
}

/// The computed list for one fold section, held to `cap` characters.
///
/// Empty when no file was read. Otherwise the intro line, a note when earlier files
/// are left out, then one `- path: lines …` line per file, most recently read last.
/// When the cap is too small, the most recently read files are kept and the rest are
/// counted in the note.
pub fn section_block(files: &[FileRead], cap: usize) -> String {
    if files.is_empty() {
        return String::new();
    }
    let lines: Vec<String> = files.iter().map(|file| format!("- {}: {}", file.path, ranges_text(&file.ranges))).collect();
    // The note's length depends on how many files it counts, and the count depends on
    // the note's length. Each pass can only raise the count, so this settles in a few passes.
    let mut omitted = 0usize;
    let kept = loop {
        let note = if omitted == 0 { String::new() } else { format!("({omitted} earlier files not listed)\n") };
        let budget = cap.saturating_sub(LIST_INTRO.chars().count() + 1 + note.chars().count());
        let mut used = 0usize;
        let mut kept = 0usize;
        for line in lines.iter().rev() {
            let length = line.chars().count() + 1;
            if used + length > budget {
                break;
            }
            used += length;
            kept += 1;
        }
        let next = lines.len() - kept;
        if next == omitted {
            break kept;
        }
        omitted = next;
    };

    let mut text = format!("{LIST_INTRO}\n");
    if omitted > 0 {
        text.push_str(&format!("({omitted} earlier files not listed)\n"));
    }
    for line in &lines[lines.len() - kept..] {
        text.push_str(line);
        text.push('\n');
    }
    text
}

/// The `Files read:` section of a merge, held to `cap` characters.
///
/// Files that share everything but the last run of digits in their file name are one entry:
/// the path is written once with `*` for the digits, and each file gives its digits as written
/// and its ranges, e.g. `- src/a/adapter-*.ts: 001 1-255, 002 1-243 + 260-270`. A file alone, a
/// file without digits, and a path that holds `*` keep the form of [`section_block`]. An entry
/// stands where its last-read file stands. Over the cap the files read longest ago are left out,
/// one by one, also from inside an entry, and the note counts them. Empty input gives `- none`.
pub fn merged_block(files: &[FileRead], cap: usize) -> String {
    if files.is_empty() {
        return "Files read:\n- none\n".to_string();
    }
    // The fewest files left out that make the section fit. With every file left out only the
    // heading and the note remain, and that is returned even when it is over the cap.
    let (mut low, mut high) = (0, files.len());
    while low < high {
        let middle = (low + high) / 2;
        if merged_text(files, middle).chars().count() <= cap {
            high = middle;
        } else {
            low = middle + 1;
        }
    }
    merged_text(files, low)
}

/// The section of [`merged_block`] without its `omitted` oldest files.
fn merged_text(files: &[FileRead], omitted: usize) -> String {
    let files = &files[omitted..];
    let keys: Vec<Option<(String, String)>> = files.iter().map(|file| group_key(&file.path)).collect();
    let mut groups: BTreeMap<&str, Vec<usize>> = BTreeMap::new();
    for (index, key) in keys.iter().enumerate() {
        if let Some((pattern, _)) = key {
            groups.entry(pattern.as_str()).or_default().push(index);
        }
    }
    let mut text = String::from("Files read:\n");
    if omitted > 0 {
        text.push_str(&format!("({omitted} earlier files not listed)\n"));
    }
    for (index, file) in files.iter().enumerate() {
        let group = keys[index].as_ref().map(|(pattern, _)| (pattern, &groups[pattern.as_str()]));
        match group {
            Some((pattern, members)) if members.len() > 1 => {
                if members.last() != Some(&index) {
                    continue;
                }
                let parts: Vec<String> = members
                    .iter()
                    .map(|&member| {
                        let digits = keys[member].as_ref().map_or("", |(_, digits)| digits.as_str());
                        format!("{digits} {}", ranges_plain(&files[member].ranges))
                    })
                    .collect();
                text.push_str(&format!("- {pattern}: {}\n", parts.join(", ")));
            }
            _ => text.push_str(&format!("- {}: {}\n", file.path, ranges_text(&file.ranges))),
        }
    }
    text
}

/// The pattern a file path groups under, and the digits it holds: the path with the last run of
/// digits in its file name replaced by `*`. `None` for a path with no digits in its name, or one
/// that already holds `*`.
fn group_key(path: &str) -> Option<(String, String)> {
    if path.contains('*') {
        return None;
    }
    let name_at = path.rfind('/').map_or(0, |slash| slash + 1);
    let name = &path[name_at..];
    let last_digit = name.char_indices().rev().find(|(_, c)| c.is_ascii_digit())?.0;
    let run_end = last_digit + 1;
    let run_start = name[..run_end].char_indices().rev().take_while(|(_, c)| c.is_ascii_digit()).last()?.0;
    let pattern = format!("{}*{}", &path[..name_at + run_start], &path[name_at + run_end..]);
    Some((pattern, name[run_start..run_end].to_string()))
}

/// The ranges of a file as one line fragment: `1-120 + 200-260`, or `7` for one line.
fn ranges_plain(ranges: &[(u64, u64)]) -> String {
    ranges
        .iter()
        .map(|&(first, last)| if first == last { first.to_string() } else { format!("{first}-{last}") })
        .collect::<Vec<_>>()
        .join(" + ")
}

/// The line numbers of a range as the list writes them: `1-120`, or `7` for one line.
fn ranges_text(ranges: &[(u64, u64)]) -> String {
    let parts: Vec<String> = ranges
        .iter()
        .map(|&(first, last)| if first == last { first.to_string() } else { format!("{first}-{last}") })
        .collect();
    format!("lines {}", parts.join(", "))
}

/// Sort ranges and join the ones that touch or overlap, so `1-50` and `51-80` become `1-80`.
pub(crate) fn merge(mut ranges: Vec<(u64, u64)>) -> Vec<(u64, u64)> {
    ranges.sort_unstable();
    let mut merged: Vec<(u64, u64)> = Vec::with_capacity(ranges.len());
    for (first, last) in ranges {
        match merged.last_mut() {
            Some(current) if first <= current.1.saturating_add(1) => current.1 = current.1.max(last),
            _ => merged.push((first, last)),
        }
    }
    merged
}

/// The result texts of every completed `read` part in one stored row.
pub(crate) fn read_outputs(row: &Value) -> Vec<String> {
    let mut outputs = Vec::new();
    let Some(parts) = row.get("content").and_then(Value::as_array) else {
        return outputs;
    };
    for part in parts {
        if part.get("name").and_then(Value::as_str) != Some("read") {
            continue;
        }
        match part.get("type").and_then(Value::as_str) {
            // The tool part of an assistant message: the result sits in `state`.
            Some("tool") => {
                if part.pointer("/state/status").and_then(Value::as_str) != Some("completed") {
                    continue;
                }
                outputs.extend(joined_text(part.pointer("/state/content")));
            }
            // OpenCode 2.5.1: `result` is either one text, or a list of text parts.
            Some("tool-result") => {
                let Some(result) = part.get("result") else {
                    continue;
                };
                match result.get("type").and_then(Value::as_str) {
                    Some("text") => outputs.extend(result.get("value").and_then(Value::as_str).map(str::to_string)),
                    Some("content") => outputs.extend(joined_text(result.get("value"))),
                    _ => {}
                }
            }
            _ => {}
        }
    }
    outputs
}

/// The `text` of each item in a list, joined by newlines. `None` when there is no text.
fn joined_text(list: Option<&Value>) -> Option<String> {
    let texts: Vec<&str> = list?.as_array()?.iter().filter_map(|item| item.get("text").and_then(Value::as_str)).collect();
    (!texts.is_empty()).then(|| texts.join("\n"))
}

/// The path and the one run of numbered lines a read result shows, if it is a file read.
///
/// Two result formats are read. OpenCode 2.5.1 writes `Read file P, lines A-B` on the
/// first line; the path is what lies before its range (see `plain_header`). An
/// older form carries `<path>`, `<type>file</type>` and `<content>` tags. Ranges come
/// only from the numbered lines that follow the header, never from the header itself.
fn parse_read(text: &str) -> Option<(String, (u64, u64))> {
    match text.strip_prefix("Read file ") {
        Some(rest) => parse_plain_read(rest),
        None => parse_tagged_read(text),
    }
}

/// The 2.5.1 form: the header is the first line, the numbered lines follow it. A
/// directory or a range past the end has no numbered lines, so it yields nothing.
fn parse_plain_read(rest: &str) -> Option<(String, (u64, u64))> {
    let (header, body) = rest.split_once('\n').unwrap_or((rest, ""));
    let (path, first, last) = plain_header(header)?;
    // A log line such as `10:32:01 started` is numbered too, so the run must start at the
    // header's first line. The run stops at the header's last line.
    let (start, end) = numbered_run(body)?;
    (start == first).then(|| (path.to_string(), (first, end.min(last))))
}

/// The path and range of a 2.5.1 header, `P, lines A-B` with an optional ` (note)`. The
/// path is what stands before the first `, lines A-B` that ends the header or is followed
/// by ` (`, so a note that quotes another range does not end the path.
pub(crate) fn plain_header(header: &str) -> Option<(&str, u64, u64)> {
    const MARKER: &str = ", lines ";
    let mut from = 0;
    while let Some(found) = header[from..].find(MARKER) {
        let at = from + found;
        if let Some((first, last, after)) = plain_range(&header[at + MARKER.len()..]) {
            if after.is_empty() || after.starts_with(" (") {
                let path = header[..at].trim();
                return (!path.is_empty()).then_some((path, first, last));
            }
        }
        from = at + 1;
    }
    None
}

/// `A-B` at the start of `text`, with the text that follows it.
fn plain_range(text: &str) -> Option<(u64, u64, &str)> {
    let first_digits = text.bytes().take_while(u8::is_ascii_digit).count();
    let (first, after_first) = text.split_at(first_digits);
    let after_dash = after_first.strip_prefix('-')?;
    let last_digits = after_dash.bytes().take_while(u8::is_ascii_digit).count();
    if first_digits == 0 || last_digits == 0 {
        return None;
    }
    let first: u64 = first.parse().ok()?;
    let last: u64 = after_dash[..last_digits].parse().ok()?;
    Some((first, last, &after_dash[last_digits..]))
}

/// The older form: `<path>`, then `<type>file</type>`, then `<content>` with its lines.
fn parse_tagged_read(text: &str) -> Option<(String, (u64, u64))> {
    let (_, after_path) = text.split_once("<path>")?;
    let (path, after_head) = after_path.split_once("</path>")?;
    let (head, after_open) = after_head.split_once("<content>")?;
    if !head.contains("<type>file</type>") {
        return None;
    }
    let path = path.trim();
    if path.is_empty() {
        return None;
    }
    let after_open = after_open.strip_prefix("\r\n").or_else(|| after_open.strip_prefix('\n')).unwrap_or(after_open);
    let body = after_open.split_once("</content>").map_or(after_open, |(body, _)| body);
    numbered_run(body).map(|run| (path.to_string(), run))
}

/// The one run of numbered lines at the start of `body`. Each line must start with its own
/// number, and the numbers must run on from one another; the first line that does not (a
/// blank line, a note such as `(End of file …)`, or a cut note) ends the run.
fn numbered_run(body: &str) -> Option<(u64, u64)> {
    let mut run: Option<(u64, u64)> = None;
    for line in body.split('\n') {
        let Some(number) = leading_number(line) else {
            break;
        };
        run = match run {
            None => Some((number, number)),
            Some((first, last)) if last.checked_add(1) == Some(number) => Some((first, number)),
            Some(_) => break,
        };
    }
    run
}

/// The number before the first `:` of a numbered line, if the line starts with one.
pub(crate) fn leading_number(line: &str) -> Option<u64> {
    let digits = line.bytes().take_while(u8::is_ascii_digit).count();
    if digits == 0 || line.as_bytes().get(digits) != Some(&b':') {
        return None;
    }
    let number: u64 = line[..digits].parse().ok()?;
    (number > 0).then_some(number)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// A read result as the daemon's old and the 2.5.1 hosts store it.
    fn read_text(path: &str, first: u64, lines: &[&str]) -> String {
        let mut text = format!("<path>{path}</path>\n<type>file</type>\n<content>\n");
        for (index, line) in lines.iter().enumerate() {
            text.push_str(&format!("{}: {line}\n", first + index as u64));
        }
        text.push_str("\n(End of file - total 9 lines)\n</content>");
        text
    }

    fn tool_row(text: &str) -> Value {
        json!({
            "type": "assistant",
            "content": [{ "type": "tool", "name": "read", "state": { "status": "completed", "content": [{ "type": "text", "text": text }] } }],
        })
    }

    fn result_row(result: Value) -> Value {
        json!({ "role": "tool", "content": [{ "type": "tool-result", "name": "read", "result": result }] })
    }

    fn ranges(files: &[FileRead]) -> Vec<(String, Vec<(u64, u64)>)> {
        files.iter().map(|file| (file.path.clone(), file.ranges.clone())).collect()
    }

    #[test]
    fn overlapping_and_adjacent_ranges_merge_and_gaps_stay() {
        assert_eq!(merge(vec![(1, 50), (51, 80), (40, 60)]), vec![(1, 80)]);
        assert_eq!(merge(vec![(20, 30), (1, 10)]), vec![(1, 10), (20, 30)]);
        assert_eq!(merge(vec![(5, 5), (6, 9), (5, 7)]), vec![(5, 9)]);
    }

    #[test]
    fn both_stored_shapes_are_read() {
        let rows = vec![
            tool_row(&read_text("src/a.ts", 1, &["one", "two"])),
            result_row(json!({ "type": "text", "value": read_text("src/b.ts", 10, &["x"]) })),
            result_row(json!({ "type": "content", "value": [{ "type": "text", "text": read_text("src/c.ts", 3, &["y", "z"]) }] })),
        ];
        let files = from_rows(&rows);
        assert_eq!(
            ranges(&files),
            vec![
                ("src/a.ts".to_string(), vec![(1, 2)]),
                ("src/b.ts".to_string(), vec![(10, 10)]),
                ("src/c.ts".to_string(), vec![(3, 4)]),
            ]
        );
    }

    #[test]
    fn files_are_listed_in_order_of_their_last_read() {
        let rows = vec![
            tool_row(&read_text("src/a.ts", 1, &["a"])),
            tool_row(&read_text("src/b.ts", 1, &["b"])),
            tool_row(&read_text("src/a.ts", 2, &["c"])),
        ];
        let files = from_rows(&rows);
        assert_eq!(
            ranges(&files),
            vec![("src/b.ts".to_string(), vec![(1, 1)]), ("src/a.ts".to_string(), vec![(1, 2)])]
        );
    }

    #[test]
    fn one_row_with_several_reads_counts_each() {
        let row = json!({
            "type": "assistant",
            "content": [
                { "type": "tool", "name": "read", "state": { "status": "completed", "content": [{ "type": "text", "text": read_text("src/a.ts", 1, &["a"]) }] } },
                { "type": "tool", "name": "read", "state": { "status": "completed", "content": [{ "type": "text", "text": read_text("src/a.ts", 2, &["b"]) }] } },
            ],
        });
        assert_eq!(ranges(&from_rows(&[row])), vec![("src/a.ts".to_string(), vec![(1, 2)])]);
    }

    #[test]
    fn a_trailing_note_and_a_system_reminder_do_not_widen_the_range() {
        let text = "<path>/w/big.rs</path>\n<type>file</type>\n<content>\n1: fn a() {}\n2: 7: not a number\n\n(Showing lines 1-2 of 900. Use offset=3 to continue.)\n</content>\n<system-reminder>\n99: looks numbered but is not\n</system-reminder>";
        assert_eq!(ranges(&from_rows(&[tool_row(text)])), vec![("/w/big.rs".to_string(), vec![(1, 2)])]);
    }

    #[test]
    fn a_numbered_line_that_does_not_continue_the_run_ends_the_read() {
        let text = "<path>/w/a.rs</path>\n<type>file</type>\n<content>\n4: a\n5: b\n9: c\n</content>";
        assert_eq!(ranges(&from_rows(&[tool_row(text)])), vec![("/w/a.rs".to_string(), vec![(4, 5)])]);
    }

    #[test]
    fn failed_reads_directories_and_odd_input_are_skipped() {
        let failed = json!({
            "type": "assistant",
            "content": [{ "type": "tool", "name": "read", "state": { "status": "error", "content": [{ "type": "text", "text": read_text("src/a.ts", 1, &["a"]) }] } }],
        });
        let directory = tool_row("<path>/w/dir</path>\n<type>directory</type>\n<entries>\nx\n</entries>");
        let not_a_read = json!({ "type": "assistant", "content": [{ "type": "tool", "name": "bash", "state": { "status": "completed", "content": [{ "type": "text", "text": "1: x" }] } }] });
        let odd = vec![
            json!(null),
            json!("text"),
            json!({ "content": "not an array" }),
            json!({ "content": [null, 3, { "type": "tool-result", "name": "read", "result": { "type": "text" } }] }),
            json!({ "content": [{ "type": "tool", "name": "read", "state": { "status": "completed", "content": [{ "text": 4 }] } }] }),
            tool_row("<path></path>\n<type>file</type>\n<content>\n1: x\n</content>"),
            tool_row("<path>/w/n.rs</path>\n<type>file</type>\n<content>\n18446744073709551616: x\n</content>"),
            tool_row("<path>/w/n.rs</path>\n<type>file</type>\n<content>\n0: x\n</content>"),
            tool_row("<path>/w/n.rs</path>\n<type>file</type>\n<content>\n"),
        ];
        let mut rows = vec![failed, directory, not_a_read];
        rows.extend(odd);
        assert!(from_rows(&rows).is_empty());
    }

    #[test]
    fn the_block_is_empty_without_reads_and_lists_each_file_with_its_ranges() {
        assert_eq!(section_block(&[], 1_000), "");
        let files = vec![
            FileRead { path: "src/a.ts".into(), ranges: vec![(1, 120), (200, 260)] },
            FileRead { path: "src/b.ts".into(), ranges: vec![(7, 7)] },
        ];
        assert_eq!(
            section_block(&files, 10_000),
            format!("{LIST_INTRO}\n- src/a.ts: lines 1-120, 200-260\n- src/b.ts: lines 7\n")
        );
    }

    #[test]
    fn a_cap_keeps_the_most_recent_files_and_counts_the_rest() {
        let files: Vec<FileRead> = (1..=6).map(|n| FileRead { path: format!("src/f{n}.ts"), ranges: vec![(1, 10)] }).collect();
        let block = section_block(&files, 220);
        assert!(block.chars().count() <= 220, "{block}");
        assert!(block.contains("earlier files not listed"), "{block}");
        assert!(block.ends_with("- src/f6.ts: lines 1-10\n"), "{block}");
        assert!(!block.contains("src/f1.ts"), "{block}");
        let omitted = block.lines().find(|line| line.contains("earlier files not listed")).unwrap();
        let listed = block.lines().filter(|line| line.starts_with("- ")).count();
        assert_eq!(omitted, format!("({} earlier files not listed)", 6 - listed));
    }

    /// A 2.5.1 read result: one header line, then the numbered lines.
    fn plain_text(header: &str, first: u64, lines: &[&str]) -> String {
        let mut text = format!("Read file {header}\n");
        for (index, line) in lines.iter().enumerate() {
            text.push_str(&format!("{}: {line}\n", first + index as u64));
        }
        text.pop();
        text
    }

    /// A 2.5.1 result stored as a `tool-result` part with the list form of `result`.
    fn plain_result_row(text: &str) -> Value {
        json!({ "role": "tool", "content": [{ "type": "tool-result", "name": "read", "result": { "type": "content", "value": [{ "type": "text", "text": text }] } }] })
    }

    #[test]
    fn the_2_5_1_plain_form_gives_the_path_and_the_numbered_lines() {
        let text = plain_text("/work/repo/src/backoff.ts, lines 1-3", 1, &["/**", " * Fixed-delay helper.", "}"]);
        assert_eq!(ranges(&from_rows(&[tool_row(&text)])), vec![("/work/repo/src/backoff.ts".to_string(), vec![(1, 3)])]);
        let as_part = plain_result_row(&text);
        assert_eq!(ranges(&from_rows(&[as_part])), vec![("/work/repo/src/backoff.ts".to_string(), vec![(1, 3)])]);
    }

    #[test]
    fn a_relative_path_is_kept_as_the_read_wrote_it() {
        let text = plain_text("src/a.ts, lines 70-71", 70, &["a", "b"]);
        assert_eq!(ranges(&from_rows(&[plain_result_row(&text)])), vec![("src/a.ts".to_string(), vec![(70, 71)])]);
    }

    #[test]
    fn a_path_that_contains_the_range_marker_ends_at_the_last_one() {
        let text = plain_text("odd, lines a.txt, lines 1-2", 1, &["x", "y"]);
        assert_eq!(ranges(&from_rows(&[plain_result_row(&text)])), vec![("odd, lines a.txt".to_string(), vec![(1, 2)])]);
    }

    #[test]
    fn a_directory_listing_and_a_range_past_the_end_are_not_reads() {
        let directory = plain_text("/work/repo, entries 1-7", 1, &["src", "test"]);
        let past_end = "Read file LEDGER.md, lines 40-40 (offset 40 is past the end; the file has 21 lines)";
        assert!(from_rows(&[plain_result_row(&directory), plain_result_row(past_end), tool_row(past_end)]).is_empty());
    }

    #[test]
    fn a_cut_result_with_its_note_as_a_second_part_keeps_the_lines_it_showed() {
        let shown = plain_text("src/big.log, lines 1-3", 1, &["a", "b", "c"]);
        let row = json!({
            "role": "tool",
            "content": [{ "type": "tool-result", "name": "read", "result": { "type": "content", "value": [
                { "type": "text", "text": shown },
                { "type": "text", "text": "[showing lines 1-3 of 2000 (last line cut); full output saved to /x/y]" },
            ] } }],
        });
        assert_eq!(ranges(&from_rows(&[row])), vec![("src/big.log".to_string(), vec![(1, 3)])]);
    }

    #[test]
    fn file_text_that_looks_like_a_header_does_not_change_the_path_or_the_range() {
        let text = plain_text("src/a.ts, lines 1-2", 1, &["Read file x, lines 1-2", "plain"]);
        assert_eq!(ranges(&from_rows(&[plain_result_row(&text)])), vec![("src/a.ts".to_string(), vec![(1, 2)])]);
    }

    #[test]
    fn a_log_body_is_not_a_read_when_its_first_number_is_not_the_header_start() {
        // `10:32:01 started` starts with digits and a colon. The header says the read starts
        // at line 1, so the log line is not a numbered line of this read.
        let text = "Read file /w/app.log, lines 1-3\n10:32:01 started\n10:32:02 done";
        assert!(from_rows(&[tool_row(text)]).is_empty());
    }

    #[test]
    fn a_read_ends_at_the_end_of_the_header_range() {
        // The header asks for lines 1-2; a third numbered line the body carries is not part of it.
        let text = plain_text("src/a.ts, lines 1-2", 1, &["a", "b", "c"]);
        assert_eq!(ranges(&from_rows(&[plain_result_row(&text)])), vec![("src/a.ts".to_string(), vec![(1, 2)])]);
    }

    #[test]
    fn a_range_marker_inside_the_note_does_not_end_the_path() {
        let text = "Read file src/a.md, lines 181-182 (see notes, lines 3-5)\n181: x\n182: y";
        assert_eq!(ranges(&from_rows(&[tool_row(text)])), vec![("src/a.md".to_string(), vec![(181, 182)])]);
    }

    #[test]
    fn a_past_the_end_note_after_the_range_keeps_the_path_and_the_numbered_lines() {
        let text = "Read file L.md, lines 181-182 (offset 195 is past the end; the file has 182 lines)\n181: x\n182: y";
        assert_eq!(ranges(&from_rows(&[tool_row(text)])), vec![("L.md".to_string(), vec![(181, 182)])]);
    }

    fn file(path: &str, ranges: Vec<(u64, u64)>) -> FileRead {
        FileRead { path: path.to_string(), ranges }
    }

    #[test]
    fn a_merge_lists_files_that_differ_only_in_their_digits_as_one_entry() {
        let files = vec![
            file("src/adapters/adapter-001.ts", vec![(1, 255)]),
            file("README.md", vec![(1, 16)]),
            file("src/adapters/adapter-002.ts", vec![(1, 243)]),
            file("src/adapters/adapter-007.ts", vec![(1, 40), (60, 90)]),
        ];
        assert_eq!(
            merged_block(&files, 10_000),
            "Files read:\n- README.md: lines 1-16\n- src/adapters/adapter-*.ts: 001 1-255, 002 1-243, 007 1-40 + 60-90\n"
        );
    }

    #[test]
    fn a_group_stands_where_its_last_read_file_stands() {
        let files = vec![file("a/x-1.ts", vec![(1, 2)]), file("b.ts", vec![(3, 3)]), file("a/x-2.ts", vec![(4, 5)])];
        assert_eq!(merged_block(&files, 10_000), "Files read:\n- b.ts: lines 3\n- a/x-*.ts: 1 1-2, 2 4-5\n");
    }

    #[test]
    fn a_single_file_with_digits_keeps_the_plain_form() {
        let files = vec![file("v2/part-007.ts", vec![(1, 3), (9, 9)])];
        assert_eq!(merged_block(&files, 10_000), "Files read:\n- v2/part-007.ts: lines 1-3, 9\n");
    }

    #[test]
    fn only_the_last_run_of_digits_in_the_file_name_is_the_star() {
        let files = vec![file("v2/part-007.ts", vec![(1, 3)]), file("v2/part-008.ts", vec![(1, 2)]), file("v3/part-007.ts", vec![(5, 5)])];
        assert_eq!(
            merged_block(&files, 10_000),
            "Files read:\n- v2/part-*.ts: 007 1-3, 008 1-2\n- v3/part-007.ts: lines 5\n"
        );
        let two_runs = vec![file("r2/x-1-7.ts", vec![(1, 1)]), file("r2/x-1-8.ts", vec![(2, 2)])];
        assert_eq!(merged_block(&two_runs, 10_000), "Files read:\n- r2/x-1-*.ts: 7 1, 8 2\n");
    }

    #[test]
    fn digits_are_kept_as_written_and_directories_are_not_grouped() {
        let files = vec![file("d7/a-01.ts", vec![(1, 1)]), file("d7/a-1.ts", vec![(2, 2)])];
        assert_eq!(merged_block(&files, 10_000), "Files read:\n- d7/a-*.ts: 01 1, 1 2\n");
        let dirs = vec![file("d1/x.ts", vec![(1, 1)]), file("d2/x.ts", vec![(1, 1)])];
        assert_eq!(merged_block(&dirs, 10_000), "Files read:\n- d1/x.ts: lines 1\n- d2/x.ts: lines 1\n");
    }

    #[test]
    fn a_path_that_holds_a_star_is_never_grouped() {
        let files = vec![file("w/*-1.ts", vec![(1, 1)]), file("w/*-2.ts", vec![(2, 2)])];
        assert_eq!(merged_block(&files, 10_000), "Files read:\n- w/*-1.ts: lines 1\n- w/*-2.ts: lines 2\n");
    }

    #[test]
    fn a_multi_byte_path_groups_on_characters() {
        let files = vec![file("é/ß-1.ts", vec![(1, 1)]), file("é/ß-2.ts", vec![(2, 2)])];
        assert_eq!(merged_block(&files, 10_000), "Files read:\n- é/ß-*.ts: 1 1, 2 2\n");
    }

    #[test]
    fn no_file_gives_none() {
        assert_eq!(merged_block(&[], 10_000), "Files read:\n- none\n");
    }

    #[test]
    fn over_the_cap_the_oldest_entries_go_and_the_note_counts_their_files() {
        let files = vec![
            file("g/a-1.ts", vec![(1, 2)]),
            file("g/a-2.ts", vec![(1, 2)]),
            file("h/keep-one.ts", vec![(1, 2)]),
            file("h/keep-two.ts", vec![(1, 2)]),
        ];
        let block = merged_block(&files, 90);
        assert!(block.chars().count() <= 90, "{block}");
        assert_eq!(block, "Files read:\n(3 earlier files not listed)\n- h/keep-two.ts: lines 1-2\n");
        // One long entry loses its oldest files, not the whole entry.
        let many: Vec<FileRead> = (1..=300).map(|n| file(&format!("m/part-{n:03}.ts"), vec![(1, 200 + n)])).collect();
        let cut = merged_block(&many, 1_000);
        assert!(cut.chars().count() <= 1_000 && cut.chars().count() > 950, "{}", cut.chars().count());
        let kept = cut.matches(" 1-").count();
        assert!(cut.starts_with(&format!("Files read:\n({} earlier files not listed)\n- m/part-*.ts: {:03} 1-", 300 - kept, 301 - kept)), "{cut}");
        assert!(cut.ends_with("300 1-500\n"), "{cut}");
        // A cap too small for any entry keeps the heading and the note, never a broken entry.
        let none_fit = merged_block(&files, 5);
        assert!(none_fit.starts_with("Files read:\n(4 earlier files not listed)\n"), "{none_fit}");
    }

    #[test]
    fn odd_paths_do_not_panic() {
        let files = vec![file("", vec![]), file("9", vec![(1, 1)]), file("/", vec![(2, 2)]), file("x/99/", vec![(3, 3)])];
        assert!(merged_block(&files, 10_000).starts_with("Files read:\n"));
        assert!(merged_block(&files, 0).starts_with("Files read:\n"));
    }
}

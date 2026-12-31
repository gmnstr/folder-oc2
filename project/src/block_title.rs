//! Display-only titles for committed blocks.
//!
//! A title is what a panel or a status report shows for a block. It is never
//! sent to the model: the text the model receives is the block's own summary,
//! so a title can never change prompt bytes. The rules are a port of bili's
//! `topicFallback`, with one difference: titles may run to 80 characters.

use crate::fold_prompt::{closes_constraints, opens_constraints, plain};
use crate::merge_parts::NONE_NEW;

/// Longest title body kept before the ellipsis. Matches bili's constraints
/// limit; bili's plain-summary fallback used 30, and this port uses 80 for both.
const TITLE_MAX: usize = 80;
const NO_TITLE: &str = "(no title)";
const ELLIPSIS: char = '\u{2026}';

/// Display title for a summary. Summaries with a `Constraints:` section, as
/// `fold_prompt` recognises one, are titled by their goal line, because the goal names the work and
/// the constraint items do not. Every other summary is titled by its first
/// sentence segment. An empty title becomes `(no title)`.
pub fn block_title(summary: &str) -> String {
    let raw = if summary.lines().any(opens_constraints) {
        constraints_title(summary)
    } else {
        first_segment_title(summary)
    };
    let shown = clip(&sanitize(&raw));
    if shown.is_empty() {
        NO_TITLE.to_string()
    } else {
        shown
    }
}

/// Goal line of a Constraints summary, else its first usable line. The closing
/// `End constraints.` marker is not relied on, because models often omit it.
/// Returns an empty string when no line can title the block.
fn constraints_title(summary: &str) -> String {
    // The `Files read:` list sits between the constraints and the index. Its file lines
    // are not a goal, so they are skipped with their heading. The first other line ends
    // the list, so an index bullet that follows it still titles the block.
    let mut in_files = false;
    let mut after_heading = false;
    let lines: Vec<String> = summary
        .lines()
        .map(str::trim)
        .filter(|line| {
            if is_files_read_heading(line) {
                in_files = true;
                after_heading = true;
                return false;
            }
            if !in_files {
                return true;
            }
            let listed = is_file_list_line(line) || is_files_note(line) || (after_heading && is_none_bullet(line));
            after_heading = false;
            in_files = listed;
            !listed
        })
        .filter(|line| !line.is_empty() && !is_constraint_or_marker(line))
        .map(clean_constraint_line)
        .filter(|line| !line.is_empty() && !is_bare_heading(line) && !is_end_marker(line))
        .collect();
    lines
        .iter()
        .find_map(|line| goal_label_len(line).map(|n| line[n..].trim().to_string()))
        .or_else(|| lines.first().cloned())
        .unwrap_or_default()
}

/// First sentence segment of a plain summary, with headings, bold markers and
/// leading quotes removed. Segments that are empty after cleaning are skipped,
/// so a bare heading line does not hide the text under it.
fn first_segment_title(summary: &str) -> String {
    summary
        .lines()
        .flat_map(sentences)
        .map(|segment| {
            clean_plain(segment)
                .trim_start_matches(['"', '\'', '`'])
                .trim()
                .to_string()
        })
        .find(|title| !title.is_empty())
        .unwrap_or_default()
}

/// Splits a line after each full stop that ends a sentence, which is one followed by
/// whitespace or by nothing. The stop inside `src/main.rs` or `v0.1.0` ends nothing,
/// and cutting there would title a block with half a file name.
fn sentences(line: &str) -> impl Iterator<Item = &str> {
    line.split_inclusive(char::is_whitespace)
        .scan(0, |end, word| {
            *end += word.len();
            Some((*end, word.trim_end().ends_with('.')))
        })
        .filter_map(|(end, stops)| stops.then_some(end))
        .chain(std::iter::once(line.len()))
        .scan(0, move |start, end| {
            let sentence = line[*start..end].trim();
            *start = end;
            Some(sentence.strip_suffix('.').unwrap_or(sentence))
        })
}

/// Removes bold markers and a leading heading marker from a plain segment.
fn clean_plain(text: &str) -> String {
    let unbolded = text.replace("**", "");
    strip_heading(unbolded.trim()).trim().to_string()
}

/// Removes bold markers, a list bullet and a heading marker from a constraints line.
fn clean_constraint_line(line: &str) -> String {
    let unbolded = line.replace("**", "");
    let unbulleted = strip_bullet(unbolded.trim()).unwrap_or(unbolded.trim());
    strip_heading(unbulleted.trim()).trim().to_string()
}

/// Whether a trimmed raw line is a constraint item, a `- none` marker, the
/// [`NONE_NEW`] line, the closing marker, or a bare heading. These lines never title a block.
fn is_constraint_or_marker(line: &str) -> bool {
    if opens_constraints(line) || is_end_marker(line) || is_bare_heading(line) {
        return true;
    }
    match strip_bullet(line) {
        Some(rest) => {
            let rest = plain(rest);
            rest.eq_ignore_ascii_case("none")
                || rest.eq_ignore_ascii_case(NONE_NEW.trim_start_matches("- "))
                || is_constraint_keyword(&rest)
        }
        None => false,
    }
}

/// `rule`, `allowed`, `id` or `lifted` as a whole word, so `rules:` does not match.
fn is_constraint_keyword(rest: &str) -> bool {
    ["rule", "allowed", "id", "lifted"].iter().any(|keyword| {
        rest.get(..keyword.len())
            .is_some_and(|head| head.eq_ignore_ascii_case(keyword))
            && !rest[keyword.len()..]
                .chars()
                .next()
                .is_some_and(|c| c.is_ascii_alphanumeric() || c == '_')
    })
}

fn is_end_marker(line: &str) -> bool {
    closes_constraints(line)
}

/// The `Files read:` heading, with or without its emphasis marks.
fn is_files_read_heading(line: &str) -> bool {
    plain(line).eq_ignore_ascii_case("Files read:")
}

/// A line of the `Files read:` list, `- <path>: lines <number>...`.
fn is_file_list_line(line: &str) -> bool {
    match strip_bullet(line).and_then(|rest| rest.split_once(": lines ")) {
        Some((path, range)) => !path.trim().is_empty() && range.starts_with(|c: char| c.is_ascii_digit()),
        None => false,
    }
}

/// The `- none` line that stands for an empty `Files read:` list.
fn is_none_bullet(line: &str) -> bool {
    strip_bullet(line).is_some_and(|rest| rest.eq_ignore_ascii_case("none"))
}

/// The note that counts the files a capped `Files read:` list leaves out.
fn is_files_note(line: &str) -> bool {
    line.starts_with('(') && line.ends_with(')') && line.contains("earlier files not listed")
}

/// A label-only line such as `Index:`: no colon inside, 1 to 40 characters, and a
/// trailing colon. A line like this names a section and does not describe the block.
fn is_bare_heading(line: &str) -> bool {
    match line.strip_suffix(':') {
        Some(body) => {
            !body.contains(':') && (1..=40).contains(&body.chars().count())
        }
        None => false,
    }
}

/// Removes a list bullet (`-`, `*` or `•`) and the spaces after it.
fn strip_bullet(text: &str) -> Option<&str> {
    let mut chars = text.chars();
    match chars.next() {
        Some('-' | '*' | '•') => Some(chars.as_str().trim_start()),
        _ => None,
    }
}

/// Removes a markdown heading marker (`#`, `##`, ...) when it is followed by a
/// space or stands alone. `#tag` is left alone.
fn strip_heading(text: &str) -> &str {
    let body = text.trim_start_matches('#');
    if body.len() < text.len() && (body.is_empty() || body.starts_with(char::is_whitespace)) {
        body.trim_start()
    } else {
        text
    }
}

/// Byte length of a goal label at the start of `line`, such as `Goal:`,
/// `The user's goal:` or `Current objective (phase 2):`, including the spaces after
/// the colon. Matching is ASCII case-insensitive, as the bili pattern is.
fn goal_label_len(line: &str) -> Option<usize> {
    let mut rest = line;
    if let Some(after) = strip_word(rest, "the").and_then(skip_space_1) {
        rest = after;
    }
    if let Some(after_user) = strip_word(rest, "user") {
        let after_user = strip_word(after_user, "'s").unwrap_or(after_user);
        if let Some(after) = skip_space_1(after_user) {
            rest = after;
        }
    }
    let after_label = strip_word(rest, "goal")
        .or_else(|| strip_word(rest, "current objective"))?;
    let after_paren = match after_label.trim_start().strip_prefix('(') {
        Some(inner) => match inner.find(')') {
            Some(close) => &inner[close + 1..],
            None => after_label,
        },
        None => after_label,
    };
    let after_colon = after_paren.strip_prefix(':')?.trim_start();
    Some(line.len() - after_colon.len())
}

/// Strips `word` from the start of `text` if it matches ASCII case-insensitively.
fn strip_word<'a>(text: &'a str, word: &str) -> Option<&'a str> {
    text.get(..word.len())
        .filter(|head| head.eq_ignore_ascii_case(word))
        .map(|_| &text[word.len()..])
}

/// Requires at least one whitespace character, then skips all of them.
fn skip_space_1(text: &str) -> Option<&str> {
    if text.starts_with(char::is_whitespace) {
        Some(text.trim_start())
    } else {
        None
    }
}

/// Replaces control characters, including line breaks, with spaces, then
/// collapses runs of whitespace. A title is always one line.
fn sanitize(text: &str) -> String {
    text.chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Cuts a title to `TITLE_MAX` characters on a character boundary, with an
/// ellipsis when cut. Byte offsets come from `char_indices`, so a multi-byte
/// character is never split.
fn clip(text: &str) -> String {
    match text.char_indices().nth(TITLE_MAX) {
        None => text.to_string(),
        Some((cut, _)) => format!("{}{ELLIPSIS}", text[..cut].trim_end()),
    }
}

#[cfg(test)]
mod tests {
    use super::block_title;

    #[test]
    fn v4_constraints_with_end_marker_uses_goal_line() {
        let summary = "Constraints:\n- rule: a\n- allowed: b\nGoal: port block titles\nEnd constraints.\nMore body.";
        assert_eq!(block_title(summary), "port block titles");
    }

    #[test]
    fn v4_constraints_without_end_marker_uses_user_goal_label() {
        let summary = "Constraints:\n- rule: no network\nThe user's goal: ship the fix\n";
        assert_eq!(block_title(summary), "ship the fix");
    }

    #[test]
    fn block_title_constraints_only_has_no_title() {
        let summary = "Constraints:\n- rule: keep the API stable\n- allowed: read files\n- none";
        assert_eq!(block_title(summary), "(no title)");
    }

    #[test]
    fn block_title_constraints_without_goal_uses_first_usable_line() {
        let summary = "Constraints:\n- none\nRefactor the reader";
        assert_eq!(block_title(summary), "Refactor the reader");
    }

    #[test]
    fn block_title_skips_bare_headings_and_bold_markers() {
        let summary = "Constraints:\n## Index:\n###\n- rule: x\nIndex:\nCurrent objective (phase 2): wire the panel\nEnd constraints.";
        assert_eq!(block_title(summary), "wire the panel");
        let bold = "Constraints:\n**Goal:** ship **it**\nEnd constraints.";
        assert_eq!(block_title(bold), "ship it");
    }

    #[test]
    fn block_title_plain_summary_takes_first_sentence() {
        assert_eq!(
            block_title("Database migration steps failed twice."),
            "Database migration steps failed twice"
        );
        assert_eq!(block_title("Short."), "Short");
    }

    #[test]
    fn block_title_keeps_stops_inside_names_and_versions() {
        assert_eq!(
            block_title("Fixed src/main.rs for v0.1.0. Next: docs."),
            "Fixed src/main.rs for v0.1.0"
        );
    }

    #[test]
    fn block_title_strips_quotes_and_keeps_inner_quotes() {
        assert_eq!(block_title("\"Leading quote. Rest\""), "Leading quote");
        assert_eq!(block_title("He said \"hello\". More text."), "He said \"hello\"");
    }

    #[test]
    fn block_title_strips_headings_and_bold() {
        assert_eq!(
            block_title("## Plan the **parser** rewrite.\nMore text"),
            "Plan the parser rewrite"
        );
        assert_eq!(block_title("#\nBody text here"), "Body text here");
    }

    #[test]
    fn block_title_multibyte_text_cut_on_character_boundary() {
        let out = block_title(&"é".repeat(90));
        assert_eq!(out, format!("{}…", "é".repeat(80)));
        let crab = format!("{}{}{}", "a".repeat(79), "🦀", "🦀");
        assert_eq!(block_title(&crab), format!("{}🦀…", "a".repeat(79)));
    }

    #[test]
    fn block_title_reads_a_constraints_block_in_markdown_or_after_a_preamble() {
        for header in ["Constraints:", "## Constraints:", "**Constraints:**", "`Constraints:`", "__Constraints:__", "*Constraints:*", "## `Constraints:`", "Here is the summary.\nConstraints:"] {
            let summary = format!("{header}\n- **rule:** keep x\n- id: src/history.rs\n**End constraints.**\n\nGoal: finish history recovery.");
            assert_eq!(block_title(&summary), "finish history recovery.", "{header}");
            // Without a goal the first usable line is the title, and the heading is not one.
            let plain = format!("{}\n- **rule:** keep x\nEnd constraints.\n\nThe reader is done", header.lines().last().unwrap_or(header));
            assert_eq!(block_title(&plain), "The reader is done", "{header}");
        }
        assert_eq!(block_title("## Constraints:\n- rule: keep x\nEnd constraints.\n\nThe reader is done"), "The reader is done");
    }

    #[test]
    fn block_title_skips_the_files_read_list() {
        let index_only = "Constraints:\n- rule: keep x (user)\nEnd constraints.\nFiles read:\n- src/a.ts: lines 1-120\n- src/b.ts: lines 7\nRefactor the reader";
        assert_eq!(block_title(index_only), "Refactor the reader");
        let goal = "Constraints:\n- none\nFiles read:\n- src/a.ts: lines 1-120\nGoal: port block titles\nEnd constraints.";
        assert_eq!(block_title(goal), "port block titles");
    }

    #[test]
    fn block_title_index_bullets_after_the_files_read_list_are_not_lost() {
        // The list ends at its first line that is not a file line, so the goal bullet is kept.
        let summary = "Constraints:\n- none\nEnd constraints.\nFiles read:\n- src/a.ts: lines 1-120\n- Goal: port block titles\n- Decided: keep x";
        assert_eq!(block_title(summary), "port block titles");
    }

    #[test]
    fn block_title_the_files_note_does_not_end_the_list() {
        let summary = "Constraints:\n- none\nFiles read:\n(3 earlier files not listed)\n- src/f9.ts: lines 1-10\nGoal: keep the list";
        assert_eq!(block_title(summary), "keep the list");
    }

    #[test]
    fn block_title_one_very_long_line_is_cut_to_80() {
        let out = block_title(&"x".repeat(200));
        assert_eq!(out, format!("{}…", "x".repeat(80)));
    }

    #[test]
    fn block_title_control_characters_and_line_breaks_are_removed() {
        assert_eq!(block_title("Fix\tthe\u{7} parser\r\nmore"), "Fix the parser");
        let out = block_title("Constraints:\nGoal: a\u{0}b\nc");
        assert!(!out.chars().any(|c| c.is_control()));
    }

    #[test]
    fn the_none_new_line_never_titles_a_block() {
        let alone = "Constraints:\n- none new here; rules in earlier summaries still apply\nEnd constraints.";
        assert_eq!(block_title(alone), "(no title)");
        let with_goal = "Constraints:\n- none new here; rules in earlier summaries still apply\nGoal: port block titles\nEnd constraints.";
        assert_eq!(block_title(with_goal), "port block titles");
        let emphasis = "Constraints:\n- *NONE NEW HERE; rules in earlier summaries still apply*\nRefactor the reader\n";
        assert_eq!(block_title(emphasis), "Refactor the reader");
    }

    #[test]
    fn block_title_empty_is_no_title() {
        assert_eq!(block_title(""), "(no title)");
        assert_eq!(block_title("   \n\t"), "(no title)");
    }
}

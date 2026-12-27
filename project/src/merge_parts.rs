//! The two parts of a merge the daemon writes itself: the rules the child summaries
//! carry, and the files they read. The model writes only the index; the daemon puts
//! these parts in front of it, so the answer cannot repeat them wrongly and does not
//! spend its target on them.

use crate::fold_prompt::{closes_constraints, is_item, opens_constraints, plain};

/// The items of the first `Constraints:` block of `summary`, each one byte for byte as
/// written. An item starts at its bullet line and runs to the next bullet or the end of
/// the block, so continuation lines stay with it. Blank lines at its end are not part of
/// it. `- none` gives no item. `None` when there is no block, or the block has no end line.
pub fn constraints_of(summary: &str) -> Option<Vec<String>> {
    let mut items = Vec::new();
    let mut open = false;
    // Byte range of the item being read, in `summary`.
    let mut item: Option<(usize, usize)> = None;
    let mut pos = 0;
    for line in summary.split_inclusive('\n') {
        let start = pos;
        pos += line.len();
        let body = line.trim_end_matches(['\r', '\n']);
        if !open {
            open = opens_constraints(body);
            continue;
        }
        if closes_constraints(body) {
            if let Some((first, last)) = item.take() {
                items.push(summary[first..last].to_string());
            }
            return Some(items);
        }
        if is_item(body) {
            if let Some((first, last)) = item.take() {
                items.push(summary[first..last].to_string());
            }
            if !is_none(body) {
                item = Some((start, start + body.len()));
            }
        } else if let Some((first, _)) = item {
            if !body.trim().is_empty() {
                item = Some((first, start + body.len()));
            }
        }
    }
    None
}

/// Whether a bullet line says `- none`, with or without emphasis around the word.
fn is_none(body: &str) -> bool {
    let text = plain(body);
    text.starts_with(['-', '•']) && text.trim_start_matches(['-', '•']).trim().eq_ignore_ascii_case("none")
}

/// The items of every child, in order of first appearance. An exact repeat is dropped and
/// nothing else is: a `lifted` item and the rule it lifts both stay.
pub fn union(children: &[Vec<String>]) -> Vec<String> {
    let mut items: Vec<String> = Vec::new();
    for item in children.iter().flatten() {
        if !items.contains(item) {
            items.push(item.clone());
        }
    }
    items
}

/// The Constraints block as a merge writes it: the two marker lines, the items between
/// them, and `- none` when there are no items. Every line ends with a newline.
pub fn block_text(items: &[String]) -> String {
    let mut text = String::from("Constraints:\n");
    if items.is_empty() {
        text.push_str("- none\n");
    }
    for item in items {
        text.push_str(item);
        text.push('\n');
    }
    text.push_str("End constraints.\n");
    text
}

/// Whether a line is the note that counts the files a capped list leaves out.
fn is_omitted_note(body: &str) -> bool {
    let text = body.trim();
    text.starts_with('(') && text.ends_with(" earlier files not listed)")
}

/// The answer without the parts the daemon writes: a `Constraints:` block that ends with its
/// end line, and a `Files read:` section with its list lines, wherever they stand. Every
/// other byte is kept. A Constraints block with no end line is kept, so no index text is lost
/// by guessing where it ends.
pub fn strip_fixed(answer: &str) -> String {
    let lines: Vec<&str> = answer.split_inclusive('\n').collect();
    let body = |index: usize| lines[index].trim_end_matches(['\r', '\n']);
    let mut out = String::with_capacity(answer.len());
    let mut index = 0;
    while index < lines.len() {
        if opens_constraints(body(index)) {
            if let Some(end) = (index + 1..lines.len()).find(|&later| closes_constraints(body(later))) {
                index = end + 1;
                continue;
            }
        }
        if plain(body(index)).eq_ignore_ascii_case("Files read:") {
            index += 1;
            while index < lines.len() && (is_item(body(index)) || is_omitted_note(body(index))) {
                index += 1;
            }
            continue;
        }
        out.push_str(lines[index]);
        index += 1;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_note_of_a_capped_list_goes_with_the_list() {
        let answer = "Files read:\n(3 earlier files not listed)\n- src/a.ts: lines 1-10\n\nGoal: keep the list\n(kept)";
        assert_eq!(strip_fixed(answer), "\nGoal: keep the list\n(kept)");
    }

    fn items(texts: &[&str]) -> Vec<String> {
        texts.iter().map(|text| text.to_string()).collect()
    }

    #[test]
    fn items_are_read_byte_for_byte_in_order() {
        let text = "Constraints:\n- rule: keep x (user, m1)\n- allowed: run the tests (user)\n- id: src/a.ts — the entry point\nEnd constraints.\n";
        assert_eq!(
            constraints_of(text),
            Some(items(&["- rule: keep x (user, m1)", "- allowed: run the tests (user)", "- id: src/a.ts — the entry point"]))
        );
    }

    #[test]
    fn a_continuation_line_stays_with_its_item_and_a_blank_line_at_its_end_does_not() {
        let text = "Constraints:\n- rule: first line\n  second line of the same rule\n\n- rule: next\n  more\n\nEnd constraints.\n";
        assert_eq!(
            constraints_of(text),
            Some(items(&["- rule: first line\n  second line of the same rule", "- rule: next\n  more"]))
        );
    }

    #[test]
    fn a_crlf_block_keeps_its_items_without_the_line_ends() {
        let text = "Constraints:\r\n- rule: keep x (user)\r\n  continued\r\nEnd constraints.\r\n";
        assert_eq!(constraints_of(text), Some(items(&["- rule: keep x (user)\r\n  continued"])));
    }

    #[test]
    fn none_gives_no_item_and_an_empty_block_is_some() {
        assert_eq!(constraints_of("Constraints:\n- none\nEnd constraints.\n"), Some(Vec::new()));
        assert_eq!(constraints_of("Constraints:\n- *none*\nEnd constraints.\n"), Some(Vec::new()));
        assert_eq!(constraints_of("Constraints:\nEnd constraints.\n"), Some(Vec::new()));
    }

    #[test]
    fn no_block_or_a_block_without_its_end_gives_none() {
        assert_eq!(constraints_of("Goal: x\n- rule: not a block (user)\n"), None);
        assert_eq!(constraints_of("Constraints:\n- rule: keep x (user)\nGoal: next\n"), None);
        assert_eq!(constraints_of(""), None);
        assert_eq!(constraints_of("Constraints:"), None);
    }

    #[test]
    fn only_the_first_block_is_read() {
        let text = "Constraints:\n- rule: first (user)\nEnd constraints.\nindex\nConstraints:\n- rule: second (user)\nEnd constraints.\n";
        assert_eq!(constraints_of(text), Some(items(&["- rule: first (user)"])));
    }

    #[test]
    fn markdown_around_the_marker_lines_is_ignored() {
        for header in ["**Constraints:**", "## Constraints:", "__Constraints__:", "`Constraints:`"] {
            let text = format!("Preamble.\n{header}\n- rule: keep x (user)\n**End constraints.**\nGoal: y\n");
            assert_eq!(constraints_of(&text), Some(items(&["- rule: keep x (user)"])), "{header}");
        }
    }

    #[test]
    fn multi_byte_text_is_kept_whole() {
        let text = "Constraints:\n- rule: não apagar \"ß\" — 日本語 (user, m2)\n- allowed: émojis ok (user)\nEnd constraints.\n";
        assert_eq!(
            constraints_of(text),
            Some(items(&["- rule: não apagar \"ß\" — 日本語 (user, m2)", "- allowed: émojis ok (user)"]))
        );
    }

    #[test]
    fn union_keeps_first_appearance_order_and_drops_only_exact_repeats() {
        let a = items(&["- rule: one (user)", "- rule: two (user)"]);
        let b = items(&["- rule: two (user)", "- lifted: one (user) was withdrawn", "- rule: three (user)"]);
        assert_eq!(
            union(&[a, b]),
            items(&["- rule: one (user)", "- rule: two (user)", "- lifted: one (user) was withdrawn", "- rule: three (user)"])
        );
        assert_eq!(union(&[Vec::new(), Vec::new()]), Vec::<String>::new());
        assert_eq!(union(&[items(&["- rule: x (user)", "- rule: x (user)"])]), items(&["- rule: x (user)"]));
    }

    #[test]
    fn block_text_states_both_marker_lines_and_none_when_empty() {
        assert_eq!(block_text(&[]), "Constraints:\n- none\nEnd constraints.\n");
        assert_eq!(block_text(&items(&["- rule: a (user)"])), "Constraints:\n- rule: a (user)\nEnd constraints.\n");
    }

    #[test]
    fn strip_fixed_removes_a_leading_block_and_a_files_section_and_nothing_else() {
        let answer = "Constraints:\n- rule: a (user)\nEnd constraints.\n\nFiles read:\n- src/a.ts: lines 1-3\n\nGoal: keep going\nOpen objectives: none\n";
        assert_eq!(strip_fixed(answer), "\n\nGoal: keep going\nOpen objectives: none\n");
    }

    #[test]
    fn strip_fixed_removes_each_section_wherever_it_stands() {
        let answer = "Index heading\n- point\n**Files read:**\n- src/b.ts: lines 1-2\n- none\nMore index\nConstraints:\n- none\nEnd constraints.\nLast line\n";
        assert_eq!(strip_fixed(answer), "Index heading\n- point\nMore index\nLast line\n");
    }

    #[test]
    fn strip_fixed_keeps_an_unterminated_block_and_the_text_after_it() {
        let answer = "Constraints:\n- rule: a (user)\nGoal: the rest of the index\n";
        assert_eq!(strip_fixed(answer), answer);
    }

    #[test]
    fn strip_fixed_keeps_crlf_text_as_it_is() {
        let answer = "Files read:\r\n- a: lines 1-2\r\nIndex line\r\n";
        assert_eq!(strip_fixed(answer), "Index line\r\n");
        assert_eq!(strip_fixed(""), "");
    }

    /// The leaf summary and the merge summary of a real run (`checks/fixtures/merge-parts`).
    /// Every leaf of that run holds the same thirteen items, so the union of the leaf is the
    /// block the merge holds.
    #[test]
    fn the_union_over_a_real_leaf_is_the_block_the_real_merge_holds() {
        let leaf = constraints_of(include_str!("../../checks/fixtures/merge-parts/leaf-01.txt")).expect("the leaf has a block");
        let merged = constraints_of(include_str!("../../checks/fixtures/merge-parts/merge-06.txt")).expect("the merge has a block");
        assert_eq!(leaf.len(), 13);
        assert_eq!(union(&[leaf]), merged);
    }
}

//! The two parts of a merge the daemon writes itself: the rules the child summaries
//! carry, and the files they read. The model writes only the index; the daemon puts
//! these parts in front of it, so the answer cannot repeat them wrongly and does not
//! spend its target on them.

use crate::fold_prompt::{closes_constraints, is_item, opens_constraints, plain};

/// The line a merge writes for an empty block when earlier summaries still hold rules.
pub const NONE_NEW: &str = "- none new here; rules in earlier summaries still apply";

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

/// Whether a bullet line says `- none`, with or without emphasis around the word, or is the
/// [`NONE_NEW`] line, in any letter case.
fn is_none(body: &str) -> bool {
    let text = plain(body);
    if !text.starts_with(['-', '•']) {
        return false;
    }
    let rest = text.trim_start_matches(['-', '•']).trim();
    rest.eq_ignore_ascii_case("none") || rest.eq_ignore_ascii_case(NONE_NEW.trim_start_matches("- "))
}

/// The items of every child, each distinct item once, ordered by its last appearance. An item
/// that appears again later is dropped and nothing else is: a `lifted` item and the rule it lifts
/// both stay. Children that all hold the same list give that list in the same order.
pub fn union(children: &[Vec<String>]) -> Vec<String> {
    let flat: Vec<&String> = children.iter().flatten().collect();
    let mut items: Vec<String> = Vec::new();
    for (index, item) in flat.iter().enumerate() {
        if !flat[index + 1..].contains(item) {
            items.push((*item).clone());
        }
    }
    items
}

/// The items of an answer that must be stored, given the items earlier summaries already show.
/// `standing` holds distinct items ordered by their last statement, oldest first. The answer is
/// first reduced by [`union`]. An item is dropped only when it is byte-equal to a standing item
/// and every standing item after that one also appears in the reduced answer after this item:
/// repeating it then changes nothing about what was said last. The answer's order is kept.
pub fn new_items(answer: &[String], standing: &[String]) -> Vec<String> {
    let reduced = union(&[answer.to_vec()]);
    let mut items = Vec::new();
    for (index, item) in reduced.iter().enumerate() {
        let droppable = match standing.iter().position(|standing_item| standing_item == item) {
            Some(position) => standing[position + 1..].iter().all(|later| reduced[index + 1..].contains(later)),
            None => false,
        };
        if !droppable {
            items.push(item.clone());
        }
    }
    items
}

/// The Constraints block as a merge writes it: the two marker lines, the items between
/// them, and, when there are no items, `- none`, or [`NONE_NEW`] when `earlier` is set, which
/// says the rules of the earlier summaries still stand. Every line ends with a newline.
pub fn block_text(items: &[String], earlier: bool) -> String {
    let mut text = String::from("Constraints:\n");
    if items.is_empty() {
        text.push_str(if earlier { NONE_NEW } else { "- none" });
        text.push('\n');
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
    strip_sections(answer, true)
}

/// The answer without its `Files read:` sections, as [`strip_fixed`] removes them. Its
/// Constraints blocks stay, so the result still holds the items of a block.
pub fn strip_files(answer: &str) -> String {
    strip_sections(answer, false)
}

/// Removes the `Files read:` sections, and the Constraints blocks that end when `constraints` is set.
fn strip_sections(answer: &str, constraints: bool) -> String {
    let lines: Vec<&str> = answer.split_inclusive('\n').collect();
    let body = |index: usize| lines[index].trim_end_matches(['\r', '\n']);
    let mut out = String::with_capacity(answer.len());
    let mut index = 0;
    while index < lines.len() {
        if constraints && opens_constraints(body(index)) {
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

/// What a merge reads from one ordinary summary: the items of its Constraints block, and its index.
pub struct LeafParts {
    /// The items of the Constraints block, as [`constraints_of`] reads them.
    pub items: Vec<String>,
    /// The answer without its block and its `Files read:` section, trimmed.
    pub index: String,
}

/// The items and the index of an ordinary summary's answer. Text in front of the block belongs
/// to the index. `None` when there is no Constraints block, when it has no end line, when more
/// than one line opens a block, or when a non-blank line stands inside the block before its
/// first bullet; the caller then stores the answer as written.
pub fn leaf_parts(answer: &str) -> Option<LeafParts> {
    let lines: Vec<&str> = answer.split_inclusive('\n').collect();
    let body = |index: usize| lines[index].trim_end_matches(['\r', '\n']);
    let mut openers = (0..lines.len()).filter(|&index| opens_constraints(body(index)));
    let open = openers.next()?;
    if openers.next().is_some() {
        return None;
    }
    let end = (open + 1..lines.len()).find(|&later| closes_constraints(body(later)))?;
    for index in open + 1..end {
        let line = body(index);
        if is_item(line) {
            break;
        }
        if !line.trim().is_empty() {
            return None;
        }
    }
    let items = constraints_of(answer)?;
    let index = strip_fixed(answer).trim().to_string();
    Some(LeafParts { items, index })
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
    fn union_keeps_last_appearance_order_and_drops_only_exact_repeats() {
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
    fn union_places_a_repeated_rule_after_the_lifted_item_it_comes_before() {
        let children = [items(&["- rule: X"]), items(&["- lifted: X"]), items(&["- rule: X"])];
        assert_eq!(union(&children), items(&["- lifted: X", "- rule: X"]));
    }

    #[test]
    fn block_text_states_both_marker_lines_and_none_when_empty() {
        assert_eq!(block_text(&[], false), "Constraints:\n- none\nEnd constraints.\n");
        assert_eq!(
            block_text(&[], true),
            "Constraints:\n- none new here; rules in earlier summaries still apply\nEnd constraints.\n"
        );
        assert_eq!(block_text(&items(&["- rule: a (user)"]), true), "Constraints:\n- rule: a (user)\nEnd constraints.\n");
    }

    #[test]
    fn the_none_new_line_is_an_empty_block_in_any_case_and_emphasis() {
        for line in [
            "- none new here; rules in earlier summaries still apply",
            "- *NONE NEW HERE; Rules in earlier summaries still apply*",
            "**- None New Here; rules in earlier summaries still apply**",
        ] {
            assert_eq!(constraints_of(&format!("Constraints:\n{line}\nEnd constraints.\n")), Some(Vec::new()), "{line}");
        }
        let text = "Constraints:\n- rule: a (user)\n- none new here; rules in earlier summaries still apply\nEnd constraints.\n";
        assert_eq!(constraints_of(text), Some(items(&["- rule: a (user)"])));
    }

    #[test]
    fn new_items_drops_a_full_copy_of_standing_whole() {
        let standing = items(&["- rule: a (user)", "- rule: b (user)"]);
        assert_eq!(new_items(&standing, &standing), Vec::<String>::new());
    }

    #[test]
    fn new_items_keeps_only_the_new_item_wherever_it_stands() {
        let standing = items(&["- rule: a (user)", "- rule: b (user)"]);
        let c = "- rule: c (user)";
        assert_eq!(new_items(&items(&["- rule: a (user)", "- rule: b (user)", c]), &standing), items(&[c]));
        assert_eq!(new_items(&items(&["- rule: a (user)", c, "- rule: b (user)"]), &standing), items(&[c]));
    }

    #[test]
    fn new_items_keeps_an_item_that_differs_by_one_character() {
        let standing = items(&["- rule: keep x (user)"]);
        assert_eq!(new_items(&items(&["- rule: keep x (user."]), &standing), items(&["- rule: keep x (user."]));
    }

    #[test]
    fn new_items_keeps_a_rule_whose_lifted_item_does_not_follow_it() {
        let standing = items(&["- rule: X", "- lifted: X"]);
        assert_eq!(new_items(&items(&["- rule: X"]), &standing), items(&["- rule: X"]));
        assert_eq!(new_items(&items(&["- rule: X", "- lifted: X"]), &standing), Vec::<String>::new());
        assert_eq!(new_items(&items(&["- lifted: X", "- rule: X"]), &standing), items(&["- rule: X"]));
    }

    #[test]
    fn new_items_keeps_everything_over_empty_standing_and_is_empty_for_an_empty_answer() {
        let answer = items(&["- rule: a (user)", "- rule: a (user)", "- rule: b (user)"]);
        assert_eq!(new_items(&answer, &[]), items(&["- rule: a (user)", "- rule: b (user)"]));
        assert_eq!(new_items(&[], &items(&["- rule: a (user)"])), Vec::<String>::new());
    }

    #[test]
    fn strip_files_removes_only_the_files_sections() {
        let answer = "Constraints:\n- rule: a (user)\nEnd constraints.\nFiles read:\n- src/a.ts: lines 1-3\nGoal: x\n";
        assert_eq!(strip_files(answer), "Constraints:\n- rule: a (user)\nEnd constraints.\nGoal: x\n");
    }

    #[test]
    fn leaf_parts_is_none_without_a_block_or_without_its_end_line() {
        assert!(leaf_parts("Goal: x\nOpen objectives: none\n").is_none());
        assert!(leaf_parts("Constraints:\n- rule: a (user)\nGoal: x\n").is_none());
    }

    #[test]
    fn leaf_parts_is_none_when_more_than_one_line_opens_a_block() {
        let answer = "Constraints:\n- rule: a (user)\nEnd constraints.\nConstraints:\n- rule: b (user)\nEnd constraints.\n";
        assert!(leaf_parts(answer).is_none());
    }

    #[test]
    fn leaf_parts_is_none_when_text_stands_inside_the_block_before_its_first_bullet() {
        assert!(leaf_parts("Constraints:\nsee below\n- rule: a (user)\nEnd constraints.\n").is_none());
        assert!(leaf_parts("Constraints:\nsee below\nEnd constraints.\n").is_none());
        assert!(leaf_parts("Constraints:\n\n- rule: a (user)\nEnd constraints.\n").is_some());
    }

    #[test]
    fn leaf_parts_keeps_the_text_in_front_of_the_block_in_the_index() {
        let parts = leaf_parts("Preamble line.\nConstraints:\n- rule: a (user)\nEnd constraints.\nGoal: x\n").expect("a block with its end");
        assert_eq!(parts.items, items(&["- rule: a (user)"]));
        assert_eq!(parts.index, "Preamble line.\nGoal: x");
    }

    #[test]
    fn leaf_parts_drops_the_files_read_section_from_the_index() {
        let parts = leaf_parts("Constraints:\n- none\nEnd constraints.\nGoal: x\nFiles read:\n- src/a.ts: lines 1-3\n").expect("a block with its end");
        assert_eq!(parts.items, Vec::<String>::new());
        assert_eq!(parts.index, "Goal: x");
    }

    #[test]
    fn leaf_parts_reads_a_crlf_answer() {
        let answer = "Preamble.\r\nConstraints:\r\n- rule: keep x (user)\r\n  continued\r\nEnd constraints.\r\nGoal: y\r\n";
        let parts = leaf_parts(answer).expect("a block with its end");
        assert_eq!(parts.items, items(&["- rule: keep x (user)\r\n  continued"]));
        assert_eq!(parts.index, "Preamble.\r\nGoal: y");
    }

    #[test]
    fn leaf_parts_of_an_answer_that_is_only_a_block_has_an_empty_index() {
        let parts = leaf_parts("Constraints:\n- rule: a (user)\nEnd constraints.\n").expect("a block with its end");
        assert_eq!(parts.items, items(&["- rule: a (user)"]));
        assert_eq!(parts.index, "");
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

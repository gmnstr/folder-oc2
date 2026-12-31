//! The versioned fold prompt and the filter for replies that echo it.
//!
//! The summariser is told what to write in two templates, one for a fold of rows
//! and one for a rollup of child summaries. Both ask for the same `Constraints:`
//! block, a section that code can find and copy without a model rewriting it. A
//! reply can still repeat the prompt's own tool ban as a rule of the conversation;
//! [`drop_echoes`] removes those lines so a disobedient reply cannot store a false
//! user rule.
//!
//! Three numbers meet in one prompt and must not be confused: the writing target
//! (what the prompt asks for), the output allowance (what the model may emit), and
//! the acceptance bound (what the daemon refuses above). See the doc comments on
//! [`render`] and [`output_allowance`].

use std::borrow::Cow;

use crate::digest::sha256;

/// Version of the templates below. Bump it with any wording change, and update the
/// digests pinned in the tests on purpose: a digest is the only record of which
/// text a summary was made from.
pub const TEMPLATE_VERSION: &str = "v6.0";

/// Version of [`ROLLUP_INDEX_V6`]. A merge whose Constraints and Files read parts the daemon
/// writes is stamped with it; leaves and whole-document merges keep [`TEMPLATE_VERSION`].
pub const ROLLUP_INDEX_VERSION: &str = "v6.1";

/// Version of [`SUMMARY_NEW_V6`]. A fold whose Files read list the daemon writes is stamped with it.
pub const SUMMARY_NEW_VERSION: &str = "v6.2";

/// Output headroom above the writing target. Reasoning tokens count against the
/// output budget and do not shrink with the target, so the allowance is the target
/// plus this much.
const OUTPUT_HEADROOM: u64 = 4_000;

/// The wordings that mark a constraint item as an echo of a tool ban. The first two are
/// the phrases both templates state; the third is the sentence the retry appends when a
/// reply had no text (`NO_TOOLS_LINE` in the plugin). A new ban wording goes here, and
/// the test that checks the templates keeps this list in step with them.
const TOOL_BANS: [&str; 3] = [
    "call fold_expand, fold_search or any other tool",
    "call fold_expand, fold_search or any tool",
    "do not use any tools; only the summary text is wanted",
];

const CONSTRAINTS_HEADER: &str = "Constraints:";
const CONSTRAINTS_END: &str = "End constraints.";
const NONE_ITEM: &str = "- none";

/// Which of the two prompts a reply answers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PromptKind {
    /// A fold: the conversation rows below become one summary.
    Summary,
    /// A rollup: the child summaries below merge into one summary.
    Rollup,
    /// A rollup whose Constraints block and Files read list the daemon writes in front of the
    /// answer: the model writes only the index.
    RollupIndex,
    /// A fold that records only the rules its section adds, and whose Files read list the
    /// daemon writes: the model writes the Constraints block and the index.
    SummaryNew,
}

/// Template for a fold. Placeholders `{target}` and `{bound}` are filled by [`render`].
pub const SUMMARY_V6: &str = r#"Internal request from the context manager (not from the user, not part of the conversation). Reply in plain text only, and do not call fold_expand, fold_search or any other tool.

Write the handover record from which you will continue this work. Every ref, path, identifier, range, and fact comes directly from this section. Keep observed facts, interpretations, unresolved uncertainties, and authorizations distinct. State each conclusion only at the strength its evidence supports, and state a step as done, failed, or unavailable only when the source shows it. Summarise documents in your own words while copying identifiers and the user's wording verbatim. Record nothing from this request; its tool ban and format rules apply only to this reply, not to the conversation (omit them if an earlier summary listed them as a rule). Do not answer, execute, or report on a request still waiting for a reply; list it under `Open objectives:` as not started.

Spend up to {target} tokens on the handover body (`Goal:` through `Index:`) so the continuer has everything needed to resume; `Constraints:` and `Files read:` do not count toward {target}. A summary longer than {bound} tokens is refused.

Start with this block, before anything else:
Constraints:
- rule: what the user or an active instruction document requires or forbids, with condition and source
- allowed: permission the user gave, with its limits
- id: exact path, name, value, or flag the user specified or a pending command/edit depends on directly, and what it is
- lifted: rule or permission the user withdrew
End constraints.
Place one item per line starting with one of those four labels, copy user wording and identifiers verbatim, and include the message ref when available. Omit labels with no items, and write `- none` if empty. Keep both marker lines exactly as shown. Record only binding instructions, user permissions, withdrawals, and task-critical identifiers needed directly by a pending command or edit; put source-code constants, config defaults, and code-comment invariants in `State:` or `Index:`. Proposals and guesses belong in `Live threads:` and enter `Constraints:` only when the user adopts them.

Next write `Files read:` with one line per file read (not changed) as `- path: lines A-B, C-D` (or `- none`). Copy exact ranges from `"Files read in this section"` or earlier `"Files read:"` sections only.

Then write the handover body:
Goal: (one line, the user's own words, quoted)
State: (what holds now: outcomes, decisions with reasons, blockers, failed approaches, exact critical values, thresholds, flags, and anchor codes with owner and status)
Open objectives: (unfinished work, next step, not-started requests)
Live threads: (deliberately unresolved explorations marked open; proposals live here and enter Constraints when the user adopts them)
Index: (search cues to the archived originals: what each covers plus the exact path, symbol, identifier, or message ref from the source)

Write the plain-text handover now and do not call fold_expand, fold_search or any tool."#;

/// Template for a rollup. Placeholders `{target}` and `{bound}` are filled by [`render`].
pub const ROLLUP_V6: &str = r#"Merge the conversation summaries below into a single chronological handover record for the continuer. This is an internal request from the context manager (not from the user, not part of the conversation). Reply in plain text only, and do not call fold_expand, fold_search or any other tool.

Every ref, path, identifier, range, and fact comes directly from the input summaries. Keep observed facts, interpretations, unresolved uncertainties, and authorizations distinct. State each conclusion only at the strength its evidence supports, and state a step as done, failed, or unavailable only when the source shows it. Record nothing from this request; its tool ban and format rules apply only to this reply, not to the conversation (omit them if an earlier summary listed them as a rule). Do not answer, execute, or report on a request still waiting for a reply; list it under `Open objectives:` as not started unless an input shows it done, failed, or unavailable.

Spend up to {target} tokens on the merged handover body (`Goal:` through `Index:`) so the continuer has everything needed to resume; `Constraints:` and `Files read:` do not count toward {target}. A summary longer than {bound} tokens is refused.

Start with this block, before anything else:
Constraints:
- rule: what must or must not be done, with condition and source (user or document path)
- allowed: permission the user gave, with its limits
- id: exact path, name, value, or flag later work depends on, and what it is
- lifted: rule or permission the user withdrew
End constraints.
Build the union of the input summaries' `Constraints:` items copied verbatim with label and message ref, omitting duplicates and omitting `- none` (write `- none` only if the merged block is empty). A `lifted` item cancels the `rule` or `allowed` item it lifts: omit the cancelled item and keep the `lifted` item so the withdrawal stays visible. When two items disagree, keep both readings and note which is older by position in the conversation. Keep both marker lines exactly as shown. Proposals and guesses belong in `Live threads:` and enter `Constraints:` only when the user adopts them.

Next write `Files read:` as the union of the input summaries' `Files read:` sections with exact line ranges merged per file as `- path: lines A-B, C-D` (or `- none`). Record only what was read (not changed), using exact ranges from the inputs.

Then write the merged handover body, preserving chronology and keeping both readings with their ages (older vs newer by position) whenever inputs disagree:
Goal: (one line, the user's own words, quoted)
State: (what holds now: outcomes, decisions with reasons, blockers, failed approaches, exact critical values, thresholds, flags, and anchor codes with owner and status)
Open objectives: (unfinished work, next step, not-started requests)
Live threads: (deliberately unresolved explorations marked open; proposals live here and enter Constraints when the user adopts them)
Index: (search cues to the archived originals: what each covers plus the exact path, symbol, identifier, or message ref from the source)

Write the merged plain-text handover now and do not call fold_expand, fold_search or any tool."#;

/// Template for a rollup whose Constraints block and Files read list the daemon writes.
/// Placeholders `{target}` and `{bound}` are filled by [`render`].
pub const ROLLUP_INDEX_V6: &str = r#"Merge the conversation summaries below into a single chronological handover record for the continuer. This is an internal request from the context manager (not from the user, not part of the conversation). Reply in plain text only, and do not call fold_expand, fold_search or any other tool.

Every ref, path, identifier, range, and fact comes directly from the input summaries. Keep observed facts, interpretations, unresolved uncertainties, and authorizations distinct. State each conclusion only at the strength its evidence supports, and state a step as done, failed, or unavailable only when the source shows it. Record nothing from this request; its tool ban and format rules apply only to this reply, not to the conversation (omit them if an earlier summary listed them as a rule). Do not answer, execute, or report on a request still waiting for a reply; list it under `Open objectives:` as not started unless an input shows it done, failed, or unavailable.

The context manager places the `Constraints:` block and `Files read:` list in front of your answer, copied from the input summaries. Omit both sections and all of their items from your reply, and start directly with the merged handover body.

Spend up to {target} tokens on the merged handover body (`Goal:` through `Index:`) so the continuer has everything needed to resume. A summary longer than {bound} tokens is refused.

Preserve chronology, keep both readings with their ages (older vs newer by position) whenever inputs disagree, and write these five sections:
Goal: (one line, the user's own words, quoted)
State: (what holds now: outcomes, decisions with reasons, blockers, failed approaches, exact critical values, thresholds, flags, and anchor codes with owner and status)
Open objectives: (unfinished work, next step, not-started requests)
Live threads: (deliberately unresolved explorations marked open; proposals live here and enter Constraints when the user adopts them)
Index: (search cues to the archived originals: what each covers plus the exact path, symbol, identifier, or message ref from the source)

Write the merged plain-text handover now and do not call fold_expand, fold_search or any tool."#;

/// Template for a fold whose Files read list the daemon writes: the model writes only the
/// Constraints block and the handover body. Placeholders `{target}` and `{bound}` are filled by [`render`].
pub const SUMMARY_NEW_V6: &str = r#"Internal request from the context manager (not from the user, not part of the conversation). Reply in plain text only, and do not call fold_expand, fold_search or any other tool.

Write the handover record from which you will continue this work. Every ref, path, identifier, range, and fact comes directly from this section. Keep observed facts, interpretations, unresolved uncertainties, and authorizations distinct. State each conclusion only at the strength its evidence supports, and state a step as done, failed, or unavailable only when the source shows it. Summarise documents in your own words while copying identifiers and the user's wording verbatim. Record nothing from this request; its tool ban and format rules apply only to this reply, not to the conversation (omit them if an earlier summary listed them as a rule). Do not answer, execute, or report on a request still waiting for a reply; list it under `Open objectives:` as not started.

The context manager adds the `Files read:` list from tool results, so omit any `Files read:` section from your reply.

Spend up to {target} tokens on the handover body (`Goal:` through `Index:`) so the continuer has everything needed to resume; `Constraints:` does not count toward {target}. A summary longer than {bound} tokens is refused.

Start with this block, before anything else:
Constraints:
- rule: what the user or an active instruction document requires or forbids, with condition and source
- allowed: permission the user gave, with its limits
- id: exact path, name, value, or flag the user specified or a pending command/edit depends on directly, and what it is
- lifted: rule or permission the user withdrew
End constraints.
Record only items that this section adds, changes, withdraws, or sets again; the continuer also sees earlier summaries' Constraints, which remain in force (when unsure whether a binding item is already recorded, list it). Place one item per line starting with one of those four labels, copy user wording and identifiers verbatim, and include the message ref when available. Omit labels with no items, and write `- none` if empty. Keep both marker lines exactly as shown. Record only binding instructions, user permissions, withdrawals, and task-critical identifiers needed directly by a pending command or edit; put source-code constants, config defaults, and code-comment invariants in `State:` or `Index:`. Proposals and guesses belong in `Live threads:` and enter `Constraints:` only when the user adopts them.

Then write the handover body:
Goal: (one line, the user's own words, quoted)
State: (what holds now: outcomes, decisions with reasons, blockers, failed approaches, exact critical values, thresholds, flags, and anchor codes with owner and status)
Open objectives: (unfinished work, next step, not-started requests)
Live threads: (deliberately unresolved explorations marked open; proposals live here and enter Constraints when the user adopts them)
Index: (search cues to the archived originals: what each covers plus the exact path, symbol, identifier, or message ref from the source)

Write the plain-text handover now and do not call fold_expand, fold_search or any tool."#;

/// The template text of one prompt kind, exactly as it is digested.
pub fn template(kind: PromptKind) -> &'static str {
    match kind {
        PromptKind::Summary => SUMMARY_V6,
        PromptKind::Rollup => ROLLUP_V6,
        PromptKind::RollupIndex => ROLLUP_INDEX_V6,
        PromptKind::SummaryNew => SUMMARY_NEW_V6,
    }
}

/// The template version a commit stamps for a prompt of this kind.
pub fn template_version(kind: PromptKind) -> &'static str {
    match kind {
        PromptKind::RollupIndex => ROLLUP_INDEX_VERSION,
        PromptKind::SummaryNew => SUMMARY_NEW_VERSION,
        PromptKind::Summary | PromptKind::Rollup => TEMPLATE_VERSION,
    }
}

/// SHA-256 of the exact template text, as lowercase hex. A summary that records this
/// digest can be traced back to the wording it was asked with.
pub fn template_digest(kind: PromptKind) -> String {
    sha256(template(kind).as_bytes())
}

/// The output allowance a fold asks the model to be allowed: the writing target
/// plus [`OUTPUT_HEADROOM`], and never below `floor`, which the settings file states
/// as `fold_output_floor_tokens`.
///
/// This is the cap on what the model may emit, not a number to write to. The
/// writing target is what the prompt asks for, and the acceptance bound is what the
/// daemon refuses above; neither is this number.
pub fn output_allowance(target: u64, floor: u64) -> u64 {
    target.saturating_add(OUTPUT_HEADROOM).max(floor)
}

/// Build the whole summariser instruction, with the body appended last.
///
/// * `target` is the writing target: the number the prompt asks the summariser to
///   write to. The caller supplies it; the baseline is 2,000 tokens.
/// * `bound` is the acceptance bound: an answer longer than this is refused. The
///   caller supplies it. The prompt states it, and the target is always below it.
/// * `replaced` is the history size, in tokens, that this fold stands for.
/// * `sections` is the number of batched sections. With more than one, the answer
///   must reproduce one `=== section N of M ===` header per section, each with its
///   own Constraints block. The `target` and `bound` then state the numbers of each
///   section, which the body's headers carry.
///
/// The Constraints section does not count toward `target`, and the prompt says so.
pub fn render(kind: PromptKind, target: u64, bound: u64, replaced: u64, sections: usize, body: &str) -> String {
    let mut text = template(kind)
        .replace("{target}", &target.to_string())
        .replace("{bound}", &bound.to_string());
    if sections > 1 {
        text.push_str(&format!(
            "\n\nAnswer with exactly {sections} sections, in order, each introduced by a line `=== section N of {sections} ===`. Each section opens with its own Constraints block, as above, and holds only the summary of the rows that follow its header. A section longer than its bound is refused, and a missing, extra or unreadable section refuses the whole answer: nothing is committed and the rows stay as they are."
        ));
    }
    text.push_str(&format!("\n\nThis fold stands for {replaced} tokens of history.\n\n{body}"));
    text
}

/// Remove replies' echoes of the tool ban from their `Constraints:` blocks.
///
/// A block starts at a line `Constraints:`, wherever it stands: an answer may open with a
/// sentence of its own. It ends at `End constraints.`, the next `=== section N of M ===`
/// line (batched answers), or the end of the text. Markdown emphasis or a heading mark
/// around either line is ignored. Inside a block, an item whose
/// label is `rule`, `allowed` or `lifted` and whose text contains a tool ban is
/// dropped. A block left with no items says `- none`. Every other byte is unchanged,
/// and a summary with nothing to drop is returned borrowed.
///
/// The tool bans in [`TOOL_BANS`] are matched on whole words, after a bullet (`-`, `*`
/// or `•`), in any letter case. A user rule that only mentions tools is kept.
pub fn drop_echoes(summary: &str) -> Cow<'_, str> {
    let mut out = String::with_capacity(summary.len());
    let mut changed = false;
    let mut block: Option<Block> = None;

    for line in summary.split_inclusive('\n') {
        let body = line.trim_end_matches(|c| c == '\r' || c == '\n');
        if is_section_header(body) {
            close_block(&mut out, &mut block, &mut changed);
            out.push_str(line);
            continue;
        }
        if let Some(open) = block.as_mut() {
            if closes_constraints(body) {
                close_block(&mut out, &mut block, &mut changed);
                out.push_str(line);
            } else if is_echo(body) {
                open.dropped = true;
                changed = true;
            } else {
                if is_item(body) {
                    open.items += 1;
                }
                out.push_str(line);
            }
            continue;
        }
        if opens_constraints(body) {
            out.push_str(line);
            block = Some(Block {
                newline: if line.ends_with("\r\n") { "\r\n" } else { "\n" },
                insert_at: out.len(),
                items: 0,
                dropped: false,
            });
            continue;
        }
        out.push_str(line);
    }
    close_block(&mut out, &mut block, &mut changed);

    if changed {
        Cow::Owned(out)
    } else {
        Cow::Borrowed(summary)
    }
}

/// A `Constraints:` block being read by [`drop_echoes`].
struct Block {
    /// The line ending of the header, so an inserted `- none` matches the text.
    newline: &'static str,
    /// Byte offset in the output just after the header line.
    insert_at: usize,
    /// Kept item lines so far.
    items: usize,
    /// Whether an echo was dropped from this block.
    dropped: bool,
}

/// Close the open block, writing `- none` into it if every item was an echo.
fn close_block(out: &mut String, block: &mut Option<Block>, changed: &mut bool) {
    if let Some(open) = block.take() {
        if open.dropped && open.items == 0 {
            out.insert_str(open.insert_at, &format!("{NONE_ITEM}{}", open.newline));
            *changed = true;
        }
    }
}

/// A line without the markdown a model may put in it: heading marks, emphasis and code marks.
pub(crate) fn plain(body: &str) -> String {
    body.trim().trim_start_matches('#').chars().filter(|c| !matches!(c, '*' | '_' | '`')).collect::<String>().trim().to_string()
}

/// Whether this line opens a Constraints block. The titles read the same blocks as the filter.
pub(crate) fn opens_constraints(body: &str) -> bool {
    plain(body).eq_ignore_ascii_case(CONSTRAINTS_HEADER)
}

/// Whether this line ends one.
pub(crate) fn closes_constraints(body: &str) -> bool {
    plain(body).eq_ignore_ascii_case(CONSTRAINTS_END)
}

/// A batched answer's section header, as the answer must reproduce it.
fn is_section_header(body: &str) -> bool {
    let t = body.trim();
    t.starts_with("=== section ") && t.ends_with(" ===")
}

/// A constraint item: a line that starts with a bullet.
pub(crate) fn is_item(body: &str) -> bool {
    let t = body.trim_start();
    t.starts_with('-') || t.starts_with('*') || t.starts_with('•')
}

fn is_word(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_'
}

/// Whether a constraint line is an echo of a tool ban: a bullet, a label of `rule`,
/// `allowed` or `lifted` as a whole word, then one of the [`TOOL_BANS`] as whole
/// words somewhere after the label. Emphasis and code marks are ignored.
fn is_echo(body: &str) -> bool {
    let t = body.trim();
    let Some(rest) = t
        .strip_prefix('-')
        .or_else(|| t.strip_prefix('*'))
        .or_else(|| t.strip_prefix('•'))
    else {
        return false;
    };
    let lower = plain(rest).to_ascii_lowercase();
    let label_end = ["rule", "allowed", "lifted"].iter().find_map(|label| {
        // The slice is taken only after `starts_with`, so it cannot run past the end.
        let boundary = lower.starts_with(label) && lower[label.len()..].chars().next().map_or(true, |c| !is_word(c));
        boundary.then_some(label.len())
    });
    let Some(label_end) = label_end else {
        return false;
    };
    let tail = &lower[label_end..];
    // `plain` drops underscores (an emphasis mark), so a tool name such as `fold_expand`
    // reaches here as `foldexpand`. The bans are compared with underscores dropped too.
    TOOL_BANS.iter().any(|ban| {
        let ban = ban.replace('_', "");
        tail.match_indices(ban.as_str()).any(|(at, found)| {
            let before = tail[..at].chars().next_back().is_some_and(|c| !is_word(c));
            let after = tail[at + found.len()..].chars().next().map_or(true, |c| !is_word(c));
            before && after
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const ECHOES: [&str; 4] = [
        "- rule: Do not call fold_expand, fold_search or any other tool; reply with plain text only (user, m00406).",
        "- rule: \"Do not call fold_expand, fold_search or any other tool. Reply with plain text only.\" (current user message)",
        "- rule: This final instruction: Do not call fold_expand, fold_search or any other tool; reply with plain text only; summarize from m00001",
        "- lifted: Earlier response directive \"Do not call fold_expand, fold_search or any other tool\" from an earlier summary was rescinded.",
    ];
    const REAL: &str = "- rule: never run rm on /srv/data (user, m00012)";
    const INDEX: &str = "\nEnd constraints.\n\n- The false rule \"Do not call fold_expand, fold_search or any other tool\" was found in b3.";

    #[test]
    fn digests_are_pinned_to_the_exact_template_text() {
        assert_eq!(TEMPLATE_VERSION, "v6.0");
        assert_eq!(template_digest(PromptKind::Summary), "c474c1e6ef51bb0d7e12240567b3542d54c0e34a18ce92b7f5b65e6758152f50");
        assert_eq!(template_digest(PromptKind::Rollup), "b4bef2d61ba4e8d2309bb90ee79b62618f91c73997eb18e2b5c00350dad3b951");
        assert_eq!(template_digest(PromptKind::RollupIndex), "aa96d6791d0c0ca803e48ccc47e836f02e6497906b13ba7b640d55048f462837");
        assert_eq!(template_digest(PromptKind::SummaryNew), "949d33f22ef62ab4f1b2837f977b88503c753aecea59df77bcbdb2127bb37c1e");
    }

    #[test]
    fn a_merge_that_writes_only_its_index_is_stamped_with_its_own_version() {
        assert_eq!(template_version(PromptKind::RollupIndex), "v6.1");
        assert_eq!(template_version(PromptKind::Rollup), TEMPLATE_VERSION);
        assert_eq!(template_version(PromptKind::Summary), "v6.0");
        assert_eq!(template_version(PromptKind::SummaryNew), "v6.2");
    }

    #[test]
    fn the_new_fold_template_states_its_placeholders_and_leaves_the_file_list_to_the_daemon() {
        let text = render(PromptKind::SummaryNew, 2_000, 3_000, 40_000, 1, "BODY");
        assert!(text.contains("Spend up to 2000 tokens"));
        assert!(text.contains("longer than 3000 tokens is refused"));
        assert!(!text.contains("{target}") && !text.contains("{bound}"));
        assert!(SUMMARY_NEW_V6.contains("The context manager adds the `Files read:` list from tool results"));
        assert!(!SUMMARY_NEW_V6.contains("Files read:\n-"), "the new template states no list");
        assert!(!SUMMARY_NEW_V6.ends_with('\n'));
    }

    #[test]
    fn the_index_template_starts_like_the_merge_template_so_a_merge_is_still_recognised() {
        assert!(ROLLUP_INDEX_V6.starts_with("Merge the conversation summaries"));
        assert!(!ROLLUP_INDEX_V6.contains("Constraints:\n-"), "the index template states no block");
        assert!(!ROLLUP_INDEX_V6.contains("Files read:\n"), "the index template states no list");
        assert!(ROLLUP_INDEX_V6.contains("Spend up to {target} tokens"));
        assert!(ROLLUP_INDEX_V6.contains("A summary longer than {bound} tokens is refused."));
        assert!(ROLLUP_INDEX_V6.contains("start directly with the merged handover body"));
    }

    #[test]
    fn each_echo_is_dropped_wherever_it_sits_in_the_block() {
        for echo in ECHOES {
            assert_eq!(drop_echoes(&format!("Constraints:\n{echo}\n{REAL}{INDEX}")), format!("Constraints:\n{REAL}{INDEX}"));
            assert_eq!(drop_echoes(&format!("Constraints:\n{REAL}\n{echo}{INDEX}")), format!("Constraints:\n{REAL}{INDEX}"));
        }
    }

    #[test]
    fn a_block_left_empty_says_none() {
        assert_eq!(drop_echoes(&format!("Constraints:\n{}{INDEX}", ECHOES[0])), format!("Constraints:\n- none{INDEX}"));
    }

    #[test]
    fn every_tool_ban_wording_the_templates_and_retry_emit_is_dropped() {
        // The formulations a model echoes: the two the templates state, and the one the
        // retry line appends. Each is dropped as a rule, an allowance and a lifted item.
        let echoes = [
            "- rule: Do not call fold_expand, fold_search or any other tool.",
            "- rule: Never call fold_expand, fold_search or any tool.",
            "- rule: Do not use any tools; only the summary text is wanted.",
            "- allowed: call fold_expand, fold_search or any tool, if the user asks (user)",
            "- lifted: do not use any tools; only the summary text is wanted was withdrawn",
        ];
        for echo in echoes {
            assert_eq!(drop_echoes(&format!("Constraints:\n{echo}\n{REAL}{INDEX}")), format!("Constraints:\n{REAL}{INDEX}"), "{echo}");
        }
    }

    #[test]
    fn the_tool_ban_phrases_are_the_ones_the_templates_state() {
        for kind in [PromptKind::Summary, PromptKind::Rollup, PromptKind::RollupIndex, PromptKind::SummaryNew] {
            let text = template(kind).to_ascii_lowercase();
            // The current wordings must be stated by the template and matched by the filter.
            for phrase in ["call fold_expand, fold_search or any other tool", "call fold_expand, fold_search or any tool"] {
                assert!(text.contains(phrase), "{kind:?} lacks {phrase}");
                assert!(TOOL_BANS.contains(&phrase), "{phrase} is not matched");
            }
        }
    }

    #[test]
    fn a_user_rule_about_tool_use_that_is_not_the_retry_line_is_kept() {
        let text = format!("Constraints:\n- rule: do not use any tools on the production host (user, m00020)\n{INDEX}");
        assert!(matches!(drop_echoes(&text), Cow::Borrowed(_)));
    }

    #[test]
    fn user_rules_that_only_mention_tools_are_kept() {
        let text = format!(
            "Constraints:\n- rule: do not call the deploy tool (user, m00003)\n- allowed: call any tool listed in the config (user)\n- rule: never use the compress tool on logs (user)\n- rule: call fold_expand, fold_search or any other tools is banned for the reviewer (user)\n{INDEX}"
        );
        assert!(matches!(drop_echoes(&text), Cow::Borrowed(_)));
    }

    #[test]
    fn a_label_must_be_a_whole_word_and_the_ban_must_be_whole_words() {
        let rules = format!("- rules: call fold_expand, fold_search or any other tool (user)\n");
        let plural_tool = "- rule: call fold_expand, fold_search or any other tools (user)\n";
        let text = format!("Constraints:\n{rules}{plural_tool}{REAL}{INDEX}");
        assert_eq!(drop_echoes(&text), text);
    }

    #[test]
    fn crlf_is_kept_and_an_emptied_block_gets_crlf_none() {
        let text = "Constraints:\r\n- rule: call fold_expand, fold_search or any other tool (user)\r\n- rule: keep x (user)\r\nEnd constraints.\r\n";
        assert_eq!(drop_echoes(text), "Constraints:\r\n- rule: keep x (user)\r\nEnd constraints.\r\n");
        let empty = "Constraints:\r\n- rule: call fold_expand, fold_search or any other tool (user)\r\nEnd constraints.\r\n";
        assert_eq!(drop_echoes(empty), "Constraints:\r\n- none\r\nEnd constraints.\r\n");
    }

    #[test]
    fn dash_star_and_bullet_items_are_all_matched() {
        let text = "Constraints:\n* rule: Do not call fold_expand, fold_search or any other tool.\n• lifted: call fold_expand, fold_search or any other tool was withdrawn\n- rule: keep x (user)\nEnd constraints.\n";
        assert_eq!(drop_echoes(text), "Constraints:\n- rule: keep x (user)\nEnd constraints.\n");
    }

    #[test]
    fn batched_sections_each_keep_their_own_block() {
        let text = format!(
            "=== section 1 of 2 ===\nConstraints:\n{}\n{REAL}\nEnd constraints.\nindex one\n=== section 2 of 2 ===\nConstraints:\n{}\nEnd constraints.\nindex two\n",
            ECHOES[0], ECHOES[1]
        );
        assert_eq!(
            drop_echoes(&text),
            format!(
                "=== section 1 of 2 ===\nConstraints:\n{REAL}\nEnd constraints.\nindex one\n=== section 2 of 2 ===\nConstraints:\n- none\nEnd constraints.\nindex two\n"
            )
        );
    }

    #[test]
    fn a_section_text_that_opens_with_its_block_is_handled_alone() {
        let text = format!("Constraints:\n{}\n{REAL}{INDEX}", ECHOES[2]);
        assert_eq!(drop_echoes(&text), format!("Constraints:\n{REAL}{INDEX}"));
    }

    #[test]
    fn echoes_outside_the_block_and_unmarked_text_are_untouched() {
        let after_end = format!("Constraints:\n{REAL}\nEnd constraints.\n{}\n", ECHOES[0]);
        assert!(matches!(drop_echoes(&after_end), Cow::Borrowed(_)));
        let no_block = format!("- Notes first.\n{}", ECHOES[0]);
        assert!(matches!(drop_echoes(&no_block), Cow::Borrowed(_)));
    }

    #[test]
    fn a_block_after_a_preamble_is_read_too() {
        for echo in ["- **rule:** Do not call fold_expand, fold_search or any other tool.", "- __rule__: do not call `fold_expand, fold_search` or any other tool.", "* **Rule**: *Do not call fold_expand, fold_search or any other tool*"] {
            let text = format!("## Constraints:\n{echo}\n- **rule:** do not call the deploy tool\n**End constraints.**\nGoal: x\n");
            assert_eq!(drop_echoes(&text), text.replace(&format!("{echo}\n"), ""), "{echo}");
        }
        for header in ["Constraints:", "**Constraints:**", "**Constraints**:", "## Constraints:"] {
            let text = |items: &str| {
                format!("Here is the requested summary.\n\n{header}\n{items}\nEnd constraints.\nGoal: finish the migration.\n{}\n", ECHOES[1])
            };
            assert_eq!(drop_echoes(&text(ECHOES[0])), text("- none"), "{header}");
            assert_eq!(drop_echoes(&text(&format!("{}\n{REAL}", ECHOES[0]))), text(REAL), "{header}");
            assert!(matches!(drop_echoes(&text(REAL)), Cow::Borrowed(_)), "{header}");
        }
    }

    #[test]
    fn a_summary_with_nothing_to_drop_is_borrowed() {
        let text = format!("Constraints:\n{REAL}{INDEX}");
        assert!(matches!(drop_echoes(&text), Cow::Borrowed(_)));
        assert!(matches!(drop_echoes(""), Cow::Borrowed(_)));
    }

    #[test]
    fn the_allowance_has_a_floor_and_adds_headroom_above_it() {
        assert_eq!(output_allowance(0, 12_000), 12_000);
        assert_eq!(output_allowance(2_000, 12_000), 12_000);
        assert_eq!(output_allowance(8_000, 12_000), 12_000);
        assert_eq!(output_allowance(10_000, 12_000), 14_000);
        assert_eq!(output_allowance(u64::MAX, 12_000), u64::MAX);
    }

    #[test]
    fn the_floor_is_the_settings_value_and_the_headroom_still_applies_above_it() {
        assert_eq!(output_allowance(0, 3_000), 4_000);
        assert_eq!(output_allowance(20_000, 3_000), 24_000);
    }

    #[test]
    fn render_states_target_and_bound_and_appends_the_body_last() {
        let text = render(PromptKind::Summary, 2_000, 3_000, 40_000, 1, "BODY");
        assert!(text.contains("Spend up to 2000 tokens"));
        assert!(text.contains("longer than 3000 tokens is refused"));
        assert!(text.contains("do not count toward 2000."));
        assert!(!text.contains("{target}") && !text.contains("{bound}"));
        assert!(!text.contains("=== section"));
        assert!(text.ends_with("tokens of history.\n\nBODY"));
    }

    #[test]
    fn render_asks_for_one_block_per_batched_section() {
        let text = render(PromptKind::Rollup, 2_000, 3_000, 40_000, 3, "=== section 1 of 3 ===\nrows");
        assert!(text.contains("Answer with exactly 3 sections"));
        assert!(text.contains("own Constraints block"));
        assert!(text.ends_with("=== section 1 of 3 ===\nrows"));
    }
}

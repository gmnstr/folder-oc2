//! Search over the originals that stand behind active summaries.
//!
//! `Session::search` matches active block summaries and live rows, so text a
//! fold took out of the projection cannot be found by it. This module searches
//! the rows themselves: the messages that an active block covers, read from the
//! history. It is a read. It takes the kernel state by reference, mints no
//! capability and writes no state.
//!
//! The disclosure rules follow `folder/docs/discovery-contract.md`. A row is
//! reachable only through a block that is active now (D3, D6). A row the
//! projection still prints verbatim, because it is pinned by `retain`, is live
//! text and not material behind a summary, so it is not returned here. An
//! omitted or excluded row is not disclosed by any scope (D4), so it is not
//! returned either. Every hit says it is behind a summary, so it cannot be read
//! as current visible context.

use std::collections::BTreeMap;

use folder_core::history::Message;
use folder_core::kernel::{Block, State};
use folder_core::BlockId;

/// Characters kept on each side of the match in an excerpt.
const AROUND: usize = 60;

/// Why a search was refused before it read anything.
#[derive(Debug, PartialEq, Eq)]
pub enum BehindError {
    /// An empty query would match every row, so it is refused rather than run.
    EmptyQuery,
}

/// One row found behind an active block.
#[derive(Debug, PartialEq, Eq)]
pub struct BehindHit {
    /// The history sequence number of the row. The handle is `row:<seq>`.
    pub seq: u64,
    /// The active block that stands for the row now. For a row that a rollup
    /// moved, this is the parent, not the block the row was first folded into.
    pub block: BlockId,
    /// The tier of that active block.
    pub tier: u8,
    /// A bounded window around the first match, never the whole row.
    pub excerpt: String,
}

/// The matches for one query, in block order and then row order.
#[derive(Debug, PartialEq, Eq)]
pub struct BehindSearch {
    pub hits: Vec<BehindHit>,
    /// Whether at least one more match exists past the limit.
    pub more: bool,
}

impl BehindHit {
    /// The wire form. The `scope` label is what marks this as material behind a
    /// summary rather than current visible context.
    pub fn to_json(&self) -> serde_json::Value {
        serde_json::json!({
            "scope": "behind_summary",
            "handle": format!("row:{}", self.seq),
            "row": self.seq,
            "block": format!("b{}", self.block.0),
            "tier": self.tier,
            "excerpt": self.excerpt,
        })
    }
}

impl BehindSearch {
    /// The wire form of the whole answer, labelled at both levels.
    pub fn to_json(&self) -> serde_json::Value {
        serde_json::json!({
            "scope": "behind_summary",
            "matches": self.hits.iter().map(BehindHit::to_json).collect::<Vec<_>>(),
            "more": self.more,
        })
    }
}

/// The block that stands for a row, when it is active now.
///
/// Consumption moves a row's coverage to the parent that consumed its block, so
/// the cover on the row's accounting already names the standing block. A cover
/// that names a retired or invalidated block is not followed anywhere. It yields
/// no hit, which fails closed: a row is shown behind a summary only when the
/// block that stands for it is active.
fn standing_block(state: &State, cover: BlockId) -> Option<&Block> {
    state.blocks.get(&cover).filter(|block| block.is_active())
}

/// Find the rows behind active summaries whose text contains `query`.
///
/// `render` gives the text a row is matched and excerpted from, in the same form
/// the daemon shows it. The match is the same as `Session::search`: both sides
/// are lowercased with `str::to_lowercase` and the row must contain the query.
///
/// Results are ordered by block id, then by history order inside a block. The
/// `limit` counts matches. `more` is set only when a match exists past the
/// limit, so a caller can tell a full page from a complete one.
pub fn search(
    state: &State,
    items: &[Message],
    render: impl Fn(&str) -> String,
    query: &str,
    limit: usize,
) -> Result<BehindSearch, BehindError> {
    if query.is_empty() {
        return Err(BehindError::EmptyQuery);
    }
    let needle = query.to_lowercase();

    // Group the rows by the active block that covers them. Each group keeps the
    // block's tier and its rows in history order. Rows that are excluded,
    // retained, omitted or unaccounted never reach a group.
    let mut groups: BTreeMap<BlockId, (u8, Vec<&Message>)> = BTreeMap::new();
    for item in items {
        if state.excluded.contains(&item.id) {
            continue;
        }
        let Some(seen) = state.accounting.get(&item.id) else {
            continue;
        };
        if seen.retain || seen.omit.is_some() {
            continue;
        }
        let Some(cover) = seen.cover else {
            continue;
        };
        let Some(block) = standing_block(state, cover) else {
            continue;
        };
        groups.entry(block.id).or_insert_with(|| (block.tier, Vec::new())).1.push(item);
    }

    let mut hits = Vec::new();
    for (block, (tier, rows)) in &groups {
        for item in rows {
            let text = render(&item.content);
            if !text.to_lowercase().contains(&needle) {
                continue;
            }
            // A match past the limit proves there is more. Stopping here, rather
            // than counting on, keeps the cost bounded by the limit.
            if hits.len() == limit {
                return Ok(BehindSearch { hits, more: true });
            }
            hits.push(BehindHit {
                seq: item.seq.0,
                block: *block,
                tier: *tier,
                excerpt: excerpt(&text, &needle),
            });
        }
    }
    Ok(BehindSearch { hits, more: false })
}

/// A window of at most `2 * AROUND` characters plus the match, with an ellipsis
/// on each side that was cut.
///
/// Lowercasing can change a character's length, so the match position in the
/// lowered text is mapped back to a position in the original characters. The
/// window is taken from the original text, so the excerpt keeps its own case.
fn excerpt(text: &str, needle: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut lowered = String::new();
    let mut origin: Vec<usize> = Vec::new();
    for (index, c) in chars.iter().enumerate() {
        for lower in c.to_lowercase() {
            lowered.push(lower);
            origin.push(index);
        }
    }
    let (from, to) = match lowered.find(needle) {
        Some(byte) => {
            let first = lowered[..byte].chars().count();
            let last = (first + needle.chars().count()).saturating_sub(1);
            let from = origin[first].saturating_sub(AROUND);
            let to = (origin[last] + 1 + AROUND).min(chars.len());
            (from, to)
        }
        // The caller matched with whole-string lowercasing, which differs from
        // this per-character walk only for a final sigma. The head of the row is
        // shown instead, so the excerpt stays bounded either way.
        None => (0, (2 * AROUND).min(chars.len())),
    };
    let mut out = String::new();
    if from > 0 {
        out.push('…');
    }
    out.extend(&chars[from..to]);
    if to < chars.len() {
        out.push('…');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use folder_core::history::History;
    use folder_core::journal::Host;
    use folder_core::kernel::{AcceptOutcome, BlockStatus, Disposition, FoldRange, Op, ProposalDef, Retirement, View};
    use folder_core::selection::{rollup, RollupPolicy};
    use folder_core::{tiers, MsgId, ProposalId, ViewId};

    fn fixture(rows: &[&str]) -> (Host, History) {
        let mut h = History::new();
        for row in rows {
            h.append(row.to_string());
        }
        let host = Host::bootstrap(h.clone()).expect("bootstrap");
        (host, h)
    }

    /// The view slot that currently holds `id`. A folded block takes a slot, so a
    /// history index is not a slot once anything is compressed.
    fn slot_of(view: &View, id: MsgId) -> usize {
        (0..)
            .find(|index| view.msg_ref_at(*index).map(|r| r.id) == Some(id))
            .expect("the message is in this view")
    }

    /// Commit a summary over the inclusive history span `first..=last`. Rows
    /// outside the span are carried, so earlier coverage is kept.
    fn fold(host: &mut Host, h: &History, proposal: u64, first: usize, last: usize, summary: &str) -> BlockId {
        fold_pinning(host, h, proposal, first, last, summary, &[])
    }

    /// As `fold`, but the rows at the history indices in `pinned` are retained as
    /// well as covered. A pinned row is printed verbatim, so it is live text.
    fn fold_pinning(
        host: &mut Host,
        h: &History,
        proposal: u64,
        first: usize,
        last: usize,
        summary: &str,
        pinned: &[usize],
    ) -> BlockId {
        let start = h.items()[first].id;
        let end = h.items()[last].id;
        let covered: Vec<MsgId> = h.items()[first..=last].iter().map(|m| m.id).collect();
        let base: ViewId = host.kernel.issue_view(h).expect("view");
        let op = {
            let view = host.kernel.view(base).expect("view");
            Op::FoldRange {
                range: FoldRange {
                    start: view.msg_ref_at(slot_of(view, start)).expect("start ref").into(),
                    end: view.msg_ref_at(slot_of(view, end)).expect("end ref").into(),
                },
                children: vec![],
                summary: summary.to_string(),
                tier: tiers::SUMMARY,
            }
        };
        let dispositions = h
            .items()
            .iter()
            .enumerate()
            .map(|(index, m)| {
                if pinned.contains(&index) {
                    Disposition::pinned_cover(m.id, 0)
                } else if covered.contains(&m.id) {
                    Disposition::cover(m.id, 0)
                } else {
                    Disposition::carry(m.id)
                }
            })
            .collect();
        let def = ProposalDef { id: ProposalId(proposal), base_view: base, ops: vec![op], dispositions };
        let prepared = host.kernel.prepare(h, def).expect("prepared");
        match host.kernel.accept(h, &prepared).expect("accepted") {
            AcceptOutcome::Committed { blocks, .. } => blocks[0],
            other => panic!("expected a commit, got {other:?}"),
        }
    }

    /// Consume two adjacent active leaves into one parent, as the scenario does.
    fn roll_up(host: &mut Host, h: &History, proposal: u64) -> BlockId {
        let children = rollup(&host.kernel, h, &RollupPolicy { max_children: 2 }).expect("a rollup");
        let base = host.kernel.issue_view(h).expect("base view");
        let def = children
            .proposal(&host.kernel, h, ProposalId(proposal), base, "rolled up")
            .expect("proposal");
        let prepared = host.kernel.prepare(h, def).expect("prepared");
        match host.kernel.accept(h, &prepared).expect("accepted") {
            AcceptOutcome::Committed { blocks, .. } => blocks[0],
            other => panic!("expected a commit, got {other:?}"),
        }
    }

    /// Retire a block by unfolding it. Its rows become live text again.
    fn unfold(host: &mut Host, h: &History, proposal: u64, block: BlockId) {
        let base = host.kernel.issue_view(h).expect("view");
        let block_ref = host.kernel.block_ref(block).expect("an active block");
        let dispositions = h.items().iter().map(|m| Disposition::carry(m.id)).collect();
        let def = ProposalDef { id: ProposalId(proposal), base_view: base, ops: vec![Op::Unfold { block: block_ref }], dispositions };
        let prepared = host.kernel.prepare(h, def).expect("prepared");
        assert!(matches!(host.kernel.accept(h, &prepared).expect("accepted"), AcceptOutcome::Committed { .. }));
    }

    fn cover_of(host: &Host, msg: MsgId) -> Option<BlockId> {
        host.kernel.state().accounting.get(&msg).and_then(|seen| seen.cover)
    }

    #[test]
    fn behind_search_skips_a_pinned_row_because_it_is_printed_verbatim() {
        let rows = ["alpha incident pinned", "alpha incident plain", "omega"];
        let (mut host, h) = fixture(&rows);
        let block = fold_pinning(&mut host, &h, 1, 0, 1, "alpha summarised", &[0]);
        assert_eq!(cover_of(&host, h.items()[0].id), Some(block), "the pinned row is still covered");

        let result = search(host.kernel.state(), h.items(), identity, "incident", 10).expect("search");

        assert_eq!(result.hits.len(), 1, "only the plain row is behind the summary");
        assert_eq!(result.hits[0].seq, h.items()[1].seq.0);
    }

    fn identity(text: &str) -> String {
        text.to_string()
    }

    #[test]
    fn behind_search_finds_a_hit_behind_a_leaf_block_and_not_the_live_row() {
        let rows = ["alpha incident log entry", "alpha incident follow up", "bravo sequencing plan", "charlie incident live"];
        let (mut host, h) = fixture(&rows);
        let block = fold(&mut host, &h, 1, 0, 1, "alpha incidents summarised");
        let before = host.kernel.state().clone();

        let result = search(host.kernel.state(), h.items(), identity, "INCIDENT", 10).expect("search");

        assert_eq!(host.kernel.state(), &before, "search changes no state");
        assert_eq!(result.hits.len(), 2, "the two folded rows match; the live row does not");
        assert!(!result.more);
        let first_seq = h.items()[0].seq.0;
        let second_seq = h.items()[1].seq.0;
        assert_eq!(result.hits[0].seq, first_seq);
        assert_eq!(result.hits[1].seq, second_seq);
        assert!(result.hits.iter().all(|hit| hit.block == block));
        assert!(result.hits.iter().all(|hit| hit.tier == tiers::SUMMARY));
        assert!(result.hits.iter().all(|hit| hit.excerpt.contains("incident")));
        assert!(!result.hits.iter().any(|hit| hit.seq == h.items()[3].seq.0), "a live row is not behind a summary");

        let json = result.to_json();
        assert_eq!(json["scope"], "behind_summary");
        assert_eq!(json["matches"][0]["scope"], "behind_summary");
        assert_eq!(json["matches"][0]["handle"], format!("row:{first_seq}"));
        assert_eq!(json["matches"][0]["block"], format!("b{}", block.0));
    }

    #[test]
    fn behind_search_reports_a_rolled_up_row_under_the_standing_parent() {
        let rows = ["alpha incident one", "bravo two", "alpha incident three", "bravo four", "omega"];
        let (mut host, h) = fixture(&rows);
        let left = fold(&mut host, &h, 1, 0, 1, "left summarised");
        let right = fold(&mut host, &h, 2, 2, 3, "right summarised");
        let parent = roll_up(&mut host, &h, 3);
        assert_eq!(host.kernel.state().blocks[&left].status, BlockStatus::Retired(Retirement::Consumed(parent)));
        assert_eq!(host.kernel.state().blocks[&right].status, BlockStatus::Retired(Retirement::Consumed(parent)));

        let result = search(host.kernel.state(), h.items(), identity, "incident", 10).expect("search");

        assert_eq!(result.hits.len(), 2);
        assert_eq!(cover_of(&host, h.items()[0].id), Some(parent), "consumption moves the coverage to the parent");
        assert!(result.hits.iter().all(|hit| hit.block == parent), "the parent stands for both rows");
        assert!(result.hits.iter().all(|hit| hit.tier == tiers::ROLLUP));
        assert_eq!(result.hits[0].seq, h.items()[0].seq.0);
        assert_eq!(result.hits[1].seq, h.items()[2].seq.0);
    }

    #[test]
    fn behind_search_never_returns_rows_of_a_retired_block() {
        let rows = ["alpha incident one", "alpha incident two", "omega"];
        let (mut host, h) = fixture(&rows);
        let block = fold(&mut host, &h, 1, 0, 1, "incident summary");
        unfold(&mut host, &h, 2, block);
        assert_eq!(host.kernel.state().blocks[&block].status, BlockStatus::Retired(Retirement::Unfolded));

        let result = search(host.kernel.state(), h.items(), identity, "incident", 10).expect("search");

        assert!(result.hits.is_empty(), "unfolded rows are live text, not behind a summary");
        assert!(!result.more);
    }

    #[test]
    fn behind_search_never_returns_an_excluded_row() {
        let rows = ["alpha incident kept", "alpha incident secret", "omega"];
        let (mut host, h) = fixture(&rows);
        let block = fold(&mut host, &h, 1, 0, 0, "kept summarised");
        let secret = h.items()[1].id;
        let base = host.kernel.issue_view(&h).expect("view");
        let message = {
            let view = host.kernel.view(base).expect("view");
            view.msg_ref_at(slot_of(view, secret)).expect("secret ref")
        };
        let dispositions = h
            .items()
            .iter()
            .map(|m| if m.id == secret { Disposition::omit(m.id, folder_core::kernel::OmitReason::PolicyBudget) } else { Disposition::carry(m.id) })
            .collect();
        let def = ProposalDef { id: ProposalId(2), base_view: base, ops: vec![Op::Exclude { message }], dispositions };
        let prepared = host.kernel.prepare(&h, def).expect("prepared");
        assert!(matches!(host.kernel.accept(&h, &prepared).expect("accepted"), AcceptOutcome::Committed { .. }));
        assert!(host.kernel.state().excluded.contains(&secret));

        let secret_hits = search(host.kernel.state(), h.items(), identity, "secret", 10).expect("search");
        assert!(secret_hits.hits.is_empty(), "excluded material is never disclosed");
        let kept = search(host.kernel.state(), h.items(), identity, "kept", 10).expect("search");
        assert_eq!(kept.hits.len(), 1);
        assert_eq!(kept.hits[0].block, block);
    }

    #[test]
    fn behind_search_limit_counts_matches_and_says_whether_more_exist() {
        let rows = ["needle one", "needle two", "needle three", "needle four"];
        let (mut host, h) = fixture(&rows);
        let block = fold(&mut host, &h, 1, 0, 3, "needles summarised");
        let state = host.kernel.state();

        let two = search(state, h.items(), identity, "needle", 2).expect("search");
        assert_eq!(two.hits.len(), 2);
        assert!(two.more, "two more matches exist past the limit");
        assert_eq!(two.hits[1].seq, h.items()[1].seq.0);

        let all = search(state, h.items(), identity, "needle", 4).expect("search");
        assert_eq!(all.hits.len(), 4);
        assert!(!all.more, "a limit that holds every match says nothing more exists");

        let none = search(state, h.items(), identity, "needle", 0).expect("search");
        assert!(none.hits.is_empty());
        assert!(none.more);
        assert!(all.hits.iter().all(|hit| hit.block == block));
    }

    #[test]
    fn behind_search_excerpt_is_bounded_and_char_safe_around_multibyte_text() {
        let long = format!("{}DÉJÀ vu{}", "ü".repeat(300), "ö".repeat(300));
        let rows = [long.as_str(), "omega"];
        let (mut host, h) = fixture(&rows);
        fold(&mut host, &h, 1, 0, 0, "long summarised");

        let result = search(host.kernel.state(), h.items(), identity, "déjà", 5).expect("search");

        assert_eq!(result.hits.len(), 1);
        let excerpt = &result.hits[0].excerpt;
        assert!(excerpt.contains("DÉJÀ"), "the excerpt keeps the row's own case");
        assert!(excerpt.starts_with('…') && excerpt.ends_with('…'), "both cut sides are marked");
        // Four characters of match, sixty either side, and two ellipses.
        assert!(excerpt.chars().count() <= 2 * AROUND + 4 + 2, "the excerpt is bounded, not the whole row");
        assert!(excerpt.chars().count() < long.chars().count());
    }

    #[test]
    fn behind_search_refuses_an_empty_query_and_reports_no_match() {
        let rows = ["alpha incident one", "omega"];
        let (mut host, h) = fixture(&rows);
        fold(&mut host, &h, 1, 0, 0, "alpha summarised");
        let state = host.kernel.state();

        assert_eq!(search(state, h.items(), identity, "", 10), Err(BehindError::EmptyQuery));
        let none = search(state, h.items(), identity, "zzz", 10).expect("search");
        assert!(none.hits.is_empty());
        assert!(!none.more);
    }
}

//! Range selection for `expand`, and the active-block list an unknown handle is answered with.
//!
//! Both are pure: they take rows or blocks the caller has already read and return a
//! selection or model-facing text, so the wording and the bounds are tested without a
//! session.

use std::fmt::Write as _;

/// The largest sequence number a row can carry. Named in the overflow message so the
/// model sees the limit instead of a bare parse failure.
const MAX_SEQ: u64 = u64::MAX;

/// An inclusive span of row sequence numbers. `None` on a side is open: `start: None`
/// runs from the first row, `end: None` runs to the last one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RowSpan {
    pub start: Option<u64>,
    pub end: Option<u64>,
}

impl RowSpan {
    /// Reads the `startId` and `endId` the model passed. Both missing is no range at all,
    /// so the caller answers with the whole block as it does today.
    pub fn parse(start: Option<&str>, end: Option<&str>) -> Result<Option<RowSpan>, String> {
        let start = start.map(parse_row).transpose()?;
        let end = end.map(parse_row).transpose()?;
        if start.is_none() && end.is_none() {
            return Ok(None);
        }
        if let (Some(from), Some(to)) = (start, end) {
            if from > to {
                return Err(format!(
                    "the range starts at {} and ends at {}: the start comes after the end",
                    label(from),
                    label(to)
                ));
            }
        }
        Ok(Some(RowSpan { start, end }))
    }

    fn contains(&self, seq: u64) -> bool {
        self.start.is_none_or(|from| seq >= from) && self.end.is_none_or(|to| seq <= to)
    }

    fn describe(&self) -> String {
        match (self.start, self.end) {
            (Some(from), Some(to)) => format!("{}–{}", label(from), label(to)),
            (Some(from), None) => format!("{} onward", label(from)),
            (None, Some(to)) => format!("up to {}", label(to)),
            (None, None) => "the whole block".to_string(),
        }
    }
}

/// Reads one row handle: `row:<seq>`, `m<seq>` (leading zeros allowed) or a bare decimal.
/// A block handle gets its own message, because the model needs to know the range takes
/// rows and that a block is expanded by its handle alone.
fn parse_row(text: &str) -> Result<u64, String> {
    let text = text.trim();
    let block_form = text
        .strip_prefix("blk:")
        .or_else(|| text.strip_prefix('b'))
        .is_some_and(|rest| !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_digit()));
    if block_form {
        return Err(format!(
            "`{text}` names a block, not rows: give row handles (m<seq>, row:<seq> or a bare number) for the range, or expand the block by its handle alone"
        ));
    }
    let digits = text
        .strip_prefix("row:")
        .or_else(|| text.strip_prefix('m'))
        .unwrap_or(text);
    if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return Err(format!(
            "`{text}` is not a row handle: use row:<seq>, m<seq> or a bare sequence number"
        ));
    }
    digits
        .parse::<u64>()
        .map_err(|_| format!("`{text}` is past the largest row number, {MAX_SEQ}"))
}

/// The `mNNNNN` label for a sequence number: at least five digits, more when the number
/// needs them.
pub fn label(seq: u64) -> String {
    format!("m{seq:05}")
}

/// Keeps the rows inside `span`, inclusive at both ends, in ascending sequence order.
/// Rows are taken whole and never sliced. Sparse sequence numbers are fine: the span
/// selects whichever rows fall in it.
///
/// An empty selection is an error that names the sequence range the block really covers,
/// so the model can correct its range without another call.
pub fn select<'a, T>(rows: &'a [(u64, T)], span: &RowSpan) -> Result<Vec<&'a (u64, T)>, String> {
    if let (Some(from), Some(to)) = (span.start, span.end) {
        if from > to {
            return Err(format!(
                "the range starts at {} and ends at {}: the start comes after the end",
                label(from),
                label(to)
            ));
        }
    }
    let mut picked: Vec<&(u64, T)> = rows.iter().filter(|row| span.contains(row.0)).collect();
    picked.sort_by_key(|row| row.0);
    if !picked.is_empty() {
        return Ok(picked);
    }
    let lowest = rows.iter().map(|row| row.0).min();
    let highest = rows.iter().map(|row| row.0).max();
    Err(match (lowest, highest) {
        (Some(lo), Some(hi)) => format!(
            "no rows in {}: this block covers {}–{}",
            span.describe(),
            label(lo),
            label(hi)
        ),
        _ => format!("no rows in {}: this block holds no rows", span.describe()),
    })
}

/// One line listing the active blocks, for the reply to an unknown handle. Each entry is
/// `id, tier, first_seq, last_seq, title`. The list is cut at `limit` (at least one entry
/// is always shown) and the rest is counted.
pub fn active_blocks_line(blocks: &[(u64, u8, u64, u64, String)], limit: usize) -> String {
    if blocks.is_empty() {
        return "active blocks: none".to_string();
    }
    let shown = limit.max(1).min(blocks.len());
    let entries: Vec<String> = blocks
        .iter()
        .take(shown)
        .map(|(id, tier, first, last, title)| {
            format!("b{id} (tier {tier}, {}–{}) \"{title}\"", label(*first), label(*last))
        })
        .collect();
    let mut line = format!("active blocks: {}", entries.join("; "));
    let rest = blocks.len() - shown;
    if rest > 0 {
        let _ = write!(line, "; and {rest} more");
    }
    line
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rows(seqs: &[u64]) -> Vec<(u64, String)> {
        seqs.iter().map(|seq| (*seq, format!("row {seq}"))).collect()
    }

    fn seqs(picked: &[&(u64, String)]) -> Vec<u64> {
        picked.iter().map(|row| row.0).collect()
    }

    #[test]
    fn expand_range_accepts_every_row_form() {
        for text in ["42", "row:42", "m42", "m00042", "row:00042", "00042"] {
            assert_eq!(
                RowSpan::parse(Some(text), Some(text)).unwrap(),
                Some(RowSpan { start: Some(42), end: Some(42) }),
                "form {text}"
            );
        }
    }

    #[test]
    fn expand_range_none_when_both_ends_missing() {
        assert_eq!(RowSpan::parse(None, None).unwrap(), None);
    }

    #[test]
    fn expand_range_open_ends() {
        assert_eq!(
            RowSpan::parse(Some("m00010"), None).unwrap(),
            Some(RowSpan { start: Some(10), end: None })
        );
        assert_eq!(
            RowSpan::parse(None, Some("42")).unwrap(),
            Some(RowSpan { start: None, end: Some(42) })
        );
    }

    #[test]
    fn expand_range_rejects_reversed() {
        let err = RowSpan::parse(Some("m00050"), Some("m00010")).unwrap_err();
        assert!(err.contains("m00050") && err.contains("m00010"), "{err}");
        assert!(err.contains("after the end"), "{err}");
    }

    #[test]
    fn expand_range_rejects_block_handles() {
        for text in ["b7", "blk:7"] {
            let err = RowSpan::parse(Some(text), None).unwrap_err();
            assert!(err.contains("names a block"), "{text}: {err}");
        }
    }

    #[test]
    fn expand_range_rejects_junk() {
        for text in ["", "m", "row:", "m1x", "-3", "+3", "bogus", "row:m3"] {
            let err = RowSpan::parse(Some(text), None).unwrap_err();
            assert!(err.contains("is not a row handle"), "{text}: {err}");
        }
    }

    #[test]
    fn expand_range_reports_u64_overflow() {
        let err = RowSpan::parse(Some("18446744073709551616"), None).unwrap_err();
        assert!(err.contains("past the largest row number"), "{err}");
        let err = RowSpan::parse(None, Some("m99999999999999999999999")).unwrap_err();
        assert!(err.contains("past the largest row number"), "{err}");
        assert_eq!(
            RowSpan::parse(Some("18446744073709551615"), None).unwrap(),
            Some(RowSpan { start: Some(u64::MAX), end: None })
        );
    }

    #[test]
    fn expand_range_selects_inclusive_ends_in_order() {
        let data = rows(&[10, 11, 12, 13, 14]);
        let span = RowSpan { start: Some(11), end: Some(13) };
        assert_eq!(seqs(&select(&data, &span).unwrap()), vec![11, 12, 13]);

        let reversed_input = rows(&[13, 11, 12]);
        assert_eq!(seqs(&select(&reversed_input, &span).unwrap()), vec![11, 12, 13]);
    }

    #[test]
    fn expand_range_open_ends_select_to_edges() {
        let data = rows(&[10, 11, 12]);
        let from = RowSpan { start: Some(11), end: None };
        assert_eq!(seqs(&select(&data, &from).unwrap()), vec![11, 12]);
        let upto = RowSpan { start: None, end: Some(11) };
        assert_eq!(seqs(&select(&data, &upto).unwrap()), vec![10, 11]);
    }

    #[test]
    fn expand_range_sparse_rows_are_not_sliced() {
        let data = rows(&[10, 15, 40]);
        let span = RowSpan { start: Some(12), end: Some(20) };
        assert_eq!(seqs(&select(&data, &span).unwrap()), vec![15]);
    }

    #[test]
    fn expand_range_empty_selection_names_block_range() {
        let data = rows(&[10, 15, 40]);
        let span = RowSpan { start: Some(41), end: Some(50) };
        let err = select(&data, &span).unwrap_err();
        assert!(err.contains("m00010") && err.contains("m00040"), "{err}");
        assert!(err.contains("m00041–m00050"), "{err}");
    }

    #[test]
    fn expand_range_empty_block_says_so() {
        let data: Vec<(u64, String)> = Vec::new();
        let span = RowSpan { start: Some(1), end: Some(2) };
        let err = select(&data, &span).unwrap_err();
        assert!(err.contains("holds no rows"), "{err}");
    }

    #[test]
    fn expand_range_select_rejects_reversed_span() {
        let data = rows(&[10, 11]);
        let span = RowSpan { start: Some(11), end: Some(10) };
        assert!(select(&data, &span).is_err());
    }

    #[test]
    fn expand_range_label_pads_and_grows() {
        assert_eq!(label(7), "m00007");
        assert_eq!(label(42), "m00042");
        assert_eq!(label(123_456), "m123456");
    }

    #[test]
    fn expand_range_blocks_line_none() {
        assert_eq!(active_blocks_line(&[], 5), "active blocks: none");
    }

    #[test]
    fn expand_range_blocks_line_lists_blocks() {
        let blocks = vec![(7, 1, 12, 40, "title".to_string())];
        assert_eq!(
            active_blocks_line(&blocks, 5),
            "active blocks: b7 (tier 1, m00012–m00040) \"title\""
        );
    }

    #[test]
    fn expand_range_blocks_line_caps_with_count() {
        let blocks = vec![
            (7, 1, 12, 40, "first".to_string()),
            (9, 2, 41, 90, "second".to_string()),
            (11, 1, 91, 95, "third".to_string()),
        ];
        let line = active_blocks_line(&blocks, 2);
        assert!(line.contains("\"second\"; and 1 more"), "{line}");
        assert!(!line.contains("third"), "{line}");
    }
}

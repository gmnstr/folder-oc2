//! The one verdict on whether a fold may start, shared by status and refusals.
//!
//! `Session::maybe_propose` decides a fold through a fixed sequence of gates, and
//! the first gate that stops the fold is the reason the caller is told. This module
//! restates that sequence over plain numbers, so the status reply and a refusal
//! are computed by the same code and cannot disagree. The caller fills
//! [`GateFacts`] from the fields the daemon reads at each gate; this module reads
//! no session state.
//!
//! The gates, in the order the daemon applies them. Each is named by the function
//! that holds it in `main.rs`:
//!
//! 1. Window has no ceiling (`limit == 0`, `Session::maybe_propose`).
//! 2. Pressure band (`Session::pressure_reached`): capacity or seam. Below the band
//!    the pressure trigger proposes nothing. The economic trigger
//!    (`economic_range_tokens`) may still open a fold there, when its eligible mass
//!    reaches the range. It is switched off at 0, and then the band alone decides.
//! 3. Stalled summary (`Session::maybe_propose`, `stalled_at`): the last summary
//!    gained nothing and the projection has not shrunk since.
//! 4. A plan exists (the planner passes in `Session::maybe_propose`): if none does,
//!    the history is irreducible.
//! 5. Nudge floor (`Session::plan_decline`, `replaced < min_release`). Rollups are
//!    exempt, as they are at the top of `plan_decline`.
//! 6. Pressure floor (`Session::plan_decline`, `replaced < floor`).
//! 7. Break-even lifetime (`Session::lifetime_decline`). Folds only, and it stands
//!    down when the capacity rule fired or when its inputs are unknown.
//! 8. A standing proposal is re-offered, not refused. It does not close the
//!    verdict; it is reported beside an open one.
//!
//! The daemon has no growth gate and no tier-mass gate in the pressure path: both
//! were bypassed inside the pressure band and only applied before the band was
//! introduced. They are not modelled here. The economic trigger's tier-mass share
//! (`tier_mass_share`) applies to rollups only, and is judged by
//! `folder_core::selection::rollup_when_due`, not here.

use serde_json::{json, Value};

use super::{DECLINED_BENEFIT, DECLINED_LIFETIME, DECLINED_NUDGE, DECLINED_STALLED, SURVIVAL_MICRO};

/// The numbers the verdict is decided by. A `None` means the number is not known;
/// a gate that cannot be decided without it says so rather than guessing.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct GateFacts {
    /// Projection size this turn, in tokens (`tokens` in `maybe_propose`).
    pub projection_tokens: Option<u64>,
    /// The window ceiling (`limit`). `policy.ceiling` and `ceiling_tokens()` are the
    /// same number in the daemon, so one fact covers both gates that read it.
    pub ceiling_tokens: Option<u64>,
    /// The pressure threshold, three quarters of the window (`Session::fold_start`).
    pub fold_threshold: Option<u64>,
    /// The caller's own evidence of overshoot: a deficit above zero, or a measured
    /// request above the limit (`caller_evidence_reached`).
    pub caller_reports_over: bool,
    /// The request the shim would dispatch, as `over_capacity` computes it.
    pub request_tokens: Option<u64>,
    /// The caller sent the same projection again (`seen == Some(tokens)`).
    pub repeated_sync: bool,
    /// The caller reported a work seam on this turn (`seam_reached`).
    pub seam: bool,
    /// The last summary gained nothing and the projection has not shrunk since
    /// (`summary_gain <= 0` and `tokens <= stalled_at`).
    pub last_summary_stalled: bool,
    /// Whether the planner found a span or a merge. `None` is not known.
    pub plan_found: Option<bool>,
    /// The plan the planner chose is a rollup (a merge). Rollups skip gates 5 to 7.
    pub plan_is_rollup: bool,
    /// The economic trigger's range (`fold_range_tokens`). `Some(0)` switches the
    /// trigger off, so under the threshold nothing economic is asked. `None` means the
    /// caller did not state it, which the verdict treats the same way.
    pub economic_range_tokens: Option<u64>,
    /// Eligible mass of the oldest run `plan_economic` found, in tokens. `None` when
    /// the planner did not run, or it could not say.
    pub economic_eligible_tokens: Option<u64>,
    /// The planner found a run that reaches the range by mass but holds too few messages:
    /// `(found, needed)`, the run's message count and the minimum. Set in place of the
    /// mass, since the run is not due and its mass is not a range that could be taken.
    pub economic_too_few: Option<(usize, usize)>,
    /// Tokens the chosen plan releases (`replaced`).
    pub eligible_tokens: Option<u64>,
    /// The caller's minimum release (`policy.min_release`).
    pub min_release: Option<u64>,
    /// The release floor for this turn (`release_floor`).
    pub release_floor: Option<u64>,
    /// The ceiling of the summary the plan asks for (`bound`, S in the break-even note).
    pub bound_tokens: Option<u64>,
    /// The protected tail the planner refuses to fold (`protected`, T_tail).
    pub protected_tokens: Option<u64>,
    /// Price of writing a token fresh (`prices.write`).
    pub write_price: Option<u64>,
    /// Price of a cached token (`prices.cached`).
    pub cached_price: Option<u64>,
    /// Expected remaining lifetime in millionths of a turn (`survival.micro`).
    pub survival_micro: Option<u64>,
    /// Seconds left on the lease of a standing proposal. `None` means none is pending.
    pub standing_lease_secs: Option<u64>,
    /// Rollup frontier size. Informational: it chooses between a merge and a leaf
    /// fold, and it closes no gate on its own.
    pub frontier_size: Option<usize>,
    /// Rollup frontier cap. Informational, as for `frontier_size`.
    pub frontier_cap: Option<usize>,
}

/// Why a fold opened. Each is a pressure source the daemon already has.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Trigger {
    /// The projection is over the fold threshold.
    Threshold,
    /// The caller's own count says its request is over target or ceiling.
    CallerReported,
    /// The caller reported a work seam.
    Seam,
    /// Eligible history reached the economic range while the projection was under
    /// the threshold. Capacity did not fire, so the break-even gate still applies.
    Economic,
}

impl Trigger {
    /// Stable name of the trigger for the status reply.
    pub fn code(self) -> &'static str {
        match self {
            Trigger::Threshold => "pressure_threshold",
            Trigger::CallerReported => "pressure_caller",
            Trigger::Seam => "pressure_seam",
            Trigger::Economic => "economic",
        }
    }

    /// Whether the capacity rule is what fired. The break-even gate stands down for
    /// capacity, and only for capacity: a seam alone does not stand it down.
    fn is_capacity(self) -> bool {
        matches!(self, Trigger::Threshold | Trigger::CallerReported)
    }
}

/// The first gate that stopped a fold, in daemon order.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Reason {
    NoCeiling,
    CeilingUnknown,
    WithinBudget,
    ProjectionUnknown,
    StalledSummary,
    Irreducible,
    PlanUnknown,
    NudgeDeclined,
    BenefitBelowFloor,
    ReleaseUnknown,
    LifetimeBelowBreakEven,
    BelowEconomicRange,
    TooFewMessages,
}

impl Reason {
    /// The stable code. The four daemon reasons reuse the `DECLINED_*` strings, so
    /// they match what a terminal certificate already publishes.
    pub fn code(self) -> &'static str {
        match self {
            Reason::NoCeiling => "no_ceiling",
            Reason::CeilingUnknown => "ceiling_unknown",
            Reason::WithinBudget => "within_budget",
            Reason::ProjectionUnknown => "projection_unknown",
            Reason::StalledSummary => DECLINED_STALLED,
            Reason::Irreducible => "irreducible",
            Reason::PlanUnknown => "plan_unknown",
            Reason::NudgeDeclined => DECLINED_NUDGE,
            Reason::BenefitBelowFloor => DECLINED_BENEFIT,
            Reason::ReleaseUnknown => "release_unknown",
            Reason::LifetimeBelowBreakEven => DECLINED_LIFETIME,
            Reason::BelowEconomicRange => "below_economic_range",
            Reason::TooFewMessages => "too_few_messages",
        }
    }
}

/// The verdict: a fold may start (with its trigger), or it may not (with exactly
/// one reason, the first gate that stopped it).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum GateVerdict {
    Open { trigger: Trigger, line: String },
    Closed { reason: Reason, line: String },
}

impl GateVerdict {
    /// `"open"`, or the code of the closing reason.
    pub fn code(&self) -> &'static str {
        match self {
            GateVerdict::Open { .. } => "open",
            GateVerdict::Closed { reason, .. } => reason.code(),
        }
    }

    /// One plain sentence with the numbers the gate used.
    pub fn line(&self) -> &str {
        match self {
            GateVerdict::Open { line, .. } | GateVerdict::Closed { line, .. } => line,
        }
    }

    /// The trigger when the fold is open.
    pub fn trigger(&self) -> Option<Trigger> {
        match self {
            GateVerdict::Open { trigger, .. } => Some(*trigger),
            GateVerdict::Closed { .. } => None,
        }
    }

    /// The object the status reply carries.
    pub fn to_json(&self) -> Value {
        json!({
            "open": self.trigger().is_some(),
            "code": self.code(),
            "trigger": self.trigger().map(Trigger::code),
            "line": self.line(),
        })
    }
}

/// The verdict on whether a fold may start now, given the facts the daemon reads.
///
/// Gates run in the order listed in the module doc. The first one that closes the
/// fold names it. An unknown number closes the fold only when the gate cannot be
/// decided without it; the break-even gate instead stands down, as the daemon does
/// when it has no prices or lifetime.
pub fn verdict(facts: &GateFacts) -> GateVerdict {
    // Gate 1: the window ceiling. The daemon returns before any other work.
    let ceiling = match facts.ceiling_tokens {
        Some(0) => return closed(Reason::NoCeiling, "no fold: the window has no ceiling".to_string()),
        Some(ceiling) => ceiling,
        None => return closed(Reason::CeilingUnknown, "no fold: the window ceiling is not known".to_string()),
    };

    // Gate 2: the pressure band. Capacity is asked before the seam, as in
    // `pressure_reached`, so the trigger names the stronger source first.
    let over_threshold = match (facts.projection_tokens, facts.fold_threshold) {
        (Some(projection), Some(threshold)) => Some(projection > threshold),
        _ => None,
    };
    let over_ceiling_on_repeat = if facts.repeated_sync {
        facts.request_tokens.map(|request| request > ceiling)
    } else {
        Some(false)
    };
    let trigger = if facts.caller_reports_over {
        Trigger::CallerReported
    } else if over_threshold == Some(true) {
        Trigger::Threshold
    } else if over_ceiling_on_repeat == Some(true) {
        Trigger::CallerReported
    } else if facts.seam {
        Trigger::Seam
    } else if over_threshold == Some(false) && over_ceiling_on_repeat == Some(false) {
        let line = match (facts.projection_tokens, facts.fold_threshold) {
            (Some(projection), Some(threshold)) => {
                format!("no fold: {} of {} tokens, under the fold threshold", tokens(projection), tokens(threshold))
            }
            _ => "no fold: under the fold threshold".to_string(),
        };
        match economic(facts, line) {
            Ok(trigger) => trigger,
            Err(verdict) => return verdict,
        }
    } else if over_threshold.is_none() {
        return closed(
            Reason::ProjectionUnknown,
            "no fold: the projection or the fold threshold is not known".to_string(),
        );
    } else {
        return closed(
            Reason::ProjectionUnknown,
            "no fold: the request size is not known, so pressure cannot be ruled out".to_string(),
        );
    };

    // Gate 3: a summary that gained nothing, on material that has not shrunk.
    if facts.last_summary_stalled {
        return closed(
            Reason::StalledSummary,
            "no fold: the last summary gained nothing and the projection has not shrunk since".to_string(),
        );
    }

    // Gate 4: a plan. A merge that the planner declined for its own reason is not
    // seen here; the verdict judges the plan the planner finally chose.
    match facts.plan_found {
        None => {
            return closed(Reason::PlanUnknown, "no fold: whether a foldable span exists is not known".to_string())
        }
        Some(false) => {
            return closed(Reason::Irreducible, "no fold: nothing is left that a fold can take".to_string())
        }
        Some(true) => {}
    }

    let mut economics_unchecked = false;
    if !facts.plan_is_rollup {
        let (Some(eligible), Some(minimum), Some(floor)) =
            (facts.eligible_tokens, facts.min_release, facts.release_floor)
        else {
            return closed(
                Reason::ReleaseUnknown,
                "no fold: the tokens a fold would release are not known".to_string(),
            );
        };

        // Gate 5: the caller's minimum release.
        if eligible < minimum {
            return closed(
                Reason::NudgeDeclined,
                format!("no fold: {} eligible tokens, under the {} minimum release", tokens(eligible), tokens(minimum)),
            );
        }
        // Gate 6: the release floor for this turn.
        if eligible < floor {
            return closed(
                Reason::BenefitBelowFloor,
                format!("no fold: {} of {} eligible tokens, below the release floor", tokens(eligible), tokens(floor)),
            );
        }

        // Gate 7: break-even lifetime. Skipped for capacity, which the band judges.
        if !trigger.is_capacity() {
            match lifetime(facts) {
                Lifetime::Admit => {}
                Lifetime::Unknown => economics_unchecked = true,
                Lifetime::Defer { expected_micro, needed_micro } => {
                    let line = match needed_micro {
                        None => "no fold: it releases nothing, so it never pays back its extra write cost".to_string(),
                        Some(needed) => format!(
                            "no fold: it pays back over {} turns, but the session is expected to last {}",
                            turns(needed),
                            turns(expected_micro),
                        ),
                    };
                    return closed(Reason::LifetimeBelowBreakEven, line);
                }
            }
        }
    }

    // Gate 8 is not a gate: a standing proposal is re-offered, so it is reported.
    let mut line = match trigger {
        Trigger::CallerReported if facts.caller_reports_over => {
            "fold open: the caller reports its request is over target".to_string()
        }
        Trigger::CallerReported => "fold open: the caller repeated a request over the ceiling".to_string(),
        Trigger::Threshold => match (facts.projection_tokens, facts.fold_threshold) {
            (Some(projection), Some(threshold)) => format!(
                "fold open: {} tokens is over the {}-token fold threshold",
                tokens(projection),
                tokens(threshold),
            ),
            _ => "fold open: the projection is over the fold threshold".to_string(),
        },
        Trigger::Seam => "fold open: the caller reported a work seam".to_string(),
        Trigger::Economic => match (facts.economic_eligible_tokens, facts.economic_range_tokens) {
            (Some(eligible), Some(range)) => format!(
                "fold open: {} eligible tokens reach the {}-token economic range",
                tokens(eligible),
                tokens(range),
            ),
            _ => "fold open: the eligible history reached the economic range".to_string(),
        },
    };
    if economics_unchecked {
        line.push_str("; break-even not checked, its inputs are not known");
    }
    if let Some(secs) = facts.standing_lease_secs {
        line.push_str(&format!("; a proposal already waits for its answer with {} s of lease left", tokens(secs)));
    }
    line.push('.');
    GateVerdict::Open { trigger, line }
}

/// The economic trigger, asked only when the projection is under the threshold and no
/// seam was reported. `under` is the line a closed answer keeps: the economic trigger
/// adds its own reason to it rather than replacing what the band said.
///
/// Off at a range of 0, so the band alone decides. Open when the planner's eligible
/// mass reaches the range (inclusive, as `plan_economic` compares). Otherwise closed
/// with the number of tokens still missing. An unknown planner result keeps the band's
/// answer: the verdict cannot say the trigger would fire, and it does not guess.
fn economic(facts: &GateFacts, under: String) -> Result<Trigger, GateVerdict> {
    if let Some((found, needed)) = facts.economic_too_few {
        if facts.economic_range_tokens != Some(0) {
            return Err(closed(
                Reason::TooFewMessages,
                format!("{under}; the eligible run holds {found} messages and a range needs at least {needed}"),
            ));
        }
    }
    match (facts.economic_range_tokens, facts.economic_eligible_tokens) {
        (Some(0), _) => Err(closed(
            Reason::WithinBudget,
            format!("{under}; the economic trigger is off at fold_range_tokens 0"),
        )),
        (Some(range), Some(eligible)) if eligible >= range => Ok(Trigger::Economic),
        (Some(range), Some(eligible)) => Err(closed(
            Reason::BelowEconomicRange,
            format!(
                "no fold: {} of {} eligible tokens, {} tokens short of the economic trigger",
                tokens(eligible),
                tokens(range),
                tokens(range - eligible),
            ),
        )),
        _ => Err(closed(Reason::WithinBudget, under)),
    }
}

fn closed(reason: Reason, line: String) -> GateVerdict {
    GateVerdict::Closed { reason, line }
}

/// The outcome of the break-even gate, with the numbers its line needs.
enum Lifetime {
    Admit,
    /// An input is unknown, so the gate stands down, as the daemon does.
    Unknown,
    Defer {
        /// Expected lifetime in millionths of a turn.
        expected_micro: u128,
        /// Lifetime the fold needs before it saves anything, in millionths of a turn.
        /// `None` when the fold releases nothing.
        needed_micro: Option<u128>,
    },
}

/// The break-even test from `Session::lifetime_decline`, in the same integer
/// arithmetic: the admission is `paid >= cost` with both sides in `u128`, and a
/// product that leaves `u128` defers. Equality admits.
fn lifetime(facts: &GateFacts) -> Lifetime {
    let (Some(projection), Some(bound), Some(protected), Some(write), Some(cached), Some(survival)) = (
        facts.projection_tokens,
        facts.bound_tokens,
        facts.protected_tokens,
        facts.write_price,
        facts.cached_price,
        facts.survival_micro,
    ) else {
        return Lifetime::Unknown;
    };
    let released = projection.saturating_sub(bound);
    let surcharge = write.saturating_sub(cached);
    if surcharge == 0 {
        return Lifetime::Admit;
    }
    let tail = bound.saturating_add(protected);
    let cost = u128::from(tail)
        .checked_mul(u128::from(surcharge))
        .and_then(|cost| cost.checked_mul(SURVIVAL_MICRO));
    let paid = u128::from(survival)
        .checked_mul(u128::from(released))
        .and_then(|paid| paid.checked_mul(u128::from(cached)));
    let needed_micro = if released == 0 {
        None
    } else {
        cost.and_then(|cost| {
            u128::from(released)
                .checked_mul(u128::from(cached))
                .map(|per_micro| cost.div_ceil(per_micro.max(1)))
        })
    };
    match (paid, cost) {
        (Some(paid), Some(cost)) if paid >= cost => Lifetime::Admit,
        _ => Lifetime::Defer { expected_micro: u128::from(survival), needed_micro },
    }
}

/// Groups digits with commas, as the status lines write them: `11,200`.
fn tokens(value: u64) -> String {
    let digits = value.to_string();
    let mut out = String::with_capacity(digits.len() + digits.len() / 3);
    for (index, digit) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index) % 3 == 0 {
            out.push(',');
        }
        out.push(digit);
    }
    out
}

/// A millionths-of-a-turn value as turns, to the micro-turn, trailing zeros removed.
/// A coarser rounding would print the boundary case `249 999` and `250 000` as the
/// same number, which is the one case the break-even line exists to explain.
fn turns(micro: u128) -> String {
    let whole = micro / SURVIVAL_MICRO;
    let fraction = micro % SURVIVAL_MICRO;
    if fraction == 0 {
        return whole.to_string();
    }
    let digits = format!("{fraction:06}");
    format!("{whole}.{}", digits.trim_end_matches('0'))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A projection over the threshold, plan worth making, lifetime admitted by
    /// construction (write above cached, survival large). Opens on the threshold.
    fn open_facts() -> GateFacts {
        GateFacts {
            projection_tokens: Some(16_000),
            ceiling_tokens: Some(20_000),
            fold_threshold: Some(15_000),
            caller_reports_over: false,
            request_tokens: Some(16_000),
            repeated_sync: false,
            seam: false,
            last_summary_stalled: false,
            plan_found: Some(true),
            plan_is_rollup: false,
            eligible_tokens: Some(8_000),
            min_release: Some(1_000),
            release_floor: Some(1_000),
            bound_tokens: Some(2_000),
            protected_tokens: Some(0),
            write_price: Some(2),
            cached_price: Some(1),
            survival_micro: Some(1_000_000),
            standing_lease_secs: None,
            frontier_size: None,
            frontier_cap: None,
            economic_range_tokens: None,
            economic_eligible_tokens: None,
            economic_too_few: None,
        }
    }

    /// Under the threshold and with no seam: the band says nothing to do.
    fn quiet_facts() -> GateFacts {
        GateFacts { projection_tokens: Some(10_000), request_tokens: Some(10_000), ..open_facts() }
    }

    fn code(facts: &GateFacts) -> &'static str {
        verdict(facts).code()
    }

    #[test]
    fn fold_gate_opens_on_threshold() {
        let verdict = verdict(&open_facts());
        assert_eq!(verdict.code(), "open");
        assert_eq!(verdict.trigger(), Some(Trigger::Threshold));
        assert_eq!(verdict.line(), "fold open: 16,000 tokens is over the 15,000-token fold threshold.");
    }

    #[test]
    fn fold_gate_threshold_equality_is_not_pressure() {
        let at = GateFacts { projection_tokens: Some(15_000), ..open_facts() };
        assert_eq!(code(&at), "within_budget");
        let over = GateFacts { projection_tokens: Some(15_001), ..open_facts() };
        assert_eq!(code(&over), "open");
    }

    #[test]
    fn fold_gate_within_budget_line_has_numbers() {
        let facts = GateFacts { projection_tokens: Some(11_200), ..quiet_facts() };
        let verdict = verdict(&facts);
        assert_eq!(verdict.code(), "within_budget");
        assert_eq!(verdict.line(), "no fold: 11,200 of 15,000 tokens, under the fold threshold");
    }

    #[test]
    fn fold_gate_seam_opens_without_threshold() {
        let facts = GateFacts { seam: true, ..quiet_facts() };
        assert_eq!(verdict(&facts).trigger(), Some(Trigger::Seam));
    }

    #[test]
    fn fold_gate_caller_report_opens_under_threshold() {
        let facts = GateFacts { caller_reports_over: true, ..quiet_facts() };
        assert_eq!(verdict(&facts).trigger(), Some(Trigger::CallerReported));
    }

    #[test]
    fn fold_gate_repeat_over_ceiling_opens_and_equality_does_not() {
        let over = GateFacts { repeated_sync: true, request_tokens: Some(20_001), ..quiet_facts() };
        assert_eq!(verdict(&over).trigger(), Some(Trigger::CallerReported));
        let at = GateFacts { repeated_sync: true, request_tokens: Some(20_000), ..quiet_facts() };
        assert_eq!(code(&at), "within_budget");
        // Not a repeat: the same request over the ceiling does not count.
        let first = GateFacts { repeated_sync: false, request_tokens: Some(25_000), ..quiet_facts() };
        assert_eq!(code(&first), "within_budget");
    }

    #[test]
    fn fold_gate_no_ceiling_is_first() {
        let zero = GateFacts { ceiling_tokens: Some(0), last_summary_stalled: true, ..open_facts() };
        assert_eq!(code(&zero), "no_ceiling");
        let unknown = GateFacts { ceiling_tokens: None, ..open_facts() };
        assert_eq!(code(&unknown), "ceiling_unknown");
    }

    #[test]
    fn fold_gate_projection_unknown_closes_unless_seam() {
        let unknown = GateFacts { projection_tokens: None, ..open_facts() };
        let closed = verdict(&unknown);
        assert_eq!(closed.code(), "projection_unknown");
        assert!(closed.line().contains("not known"));
        let seam = GateFacts { projection_tokens: None, seam: true, ..open_facts() };
        assert_eq!(verdict(&seam).trigger(), Some(Trigger::Seam));
    }

    #[test]
    fn fold_gate_stalled_summary() {
        let facts = GateFacts { last_summary_stalled: true, ..open_facts() };
        assert_eq!(code(&facts), DECLINED_STALLED);
        assert_eq!(code(&facts), "stalled_summary_gain");
    }

    #[test]
    fn fold_gate_stalled_comes_after_pressure() {
        let facts = GateFacts { last_summary_stalled: true, ..quiet_facts() };
        assert_eq!(code(&facts), "within_budget");
    }

    #[test]
    fn fold_gate_irreducible_and_plan_unknown() {
        let none = GateFacts { plan_found: Some(false), ..open_facts() };
        assert_eq!(code(&none), "irreducible");
        let unknown = GateFacts { plan_found: None, ..open_facts() };
        assert_eq!(code(&unknown), "plan_unknown");
    }

    #[test]
    fn fold_gate_nudge_declined_and_equality() {
        let below = GateFacts { eligible_tokens: Some(999), release_floor: Some(500), ..open_facts() };
        assert_eq!(code(&below), DECLINED_NUDGE);
        assert_eq!(code(&below), "nudge_declined");
        let at = GateFacts { eligible_tokens: Some(1_000), release_floor: Some(1_000), ..open_facts() };
        assert_eq!(code(&at), "open");
    }

    #[test]
    fn fold_gate_benefit_below_floor_and_equality() {
        let facts = GateFacts { eligible_tokens: Some(11_200), release_floor: Some(20_000), ..open_facts() };
        let verdict = verdict(&facts);
        assert_eq!(verdict.code(), "benefit_below_floor");
        assert_eq!(verdict.line(), "no fold: 11,200 of 20,000 eligible tokens, below the release floor");
        let at = GateFacts { eligible_tokens: Some(20_000), release_floor: Some(20_000), ..open_facts() };
        assert_eq!(code(&at), "open");
    }

    #[test]
    fn fold_gate_nudge_wins_over_benefit() {
        let facts = GateFacts {
            eligible_tokens: Some(100),
            min_release: Some(1_000),
            release_floor: Some(2_000),
            ..open_facts()
        };
        assert_eq!(code(&facts), "nudge_declined");
    }

    #[test]
    fn fold_gate_release_unknown() {
        let eligible = GateFacts { eligible_tokens: None, ..open_facts() };
        assert_eq!(code(&eligible), "release_unknown");
        let minimum = GateFacts { min_release: None, ..open_facts() };
        assert_eq!(code(&minimum), "release_unknown");
        let floor = GateFacts { release_floor: None, ..open_facts() };
        assert_eq!(code(&floor), "release_unknown");
    }

    #[test]
    fn fold_gate_rollup_skips_release_and_lifetime() {
        let facts = GateFacts {
            plan_is_rollup: true,
            eligible_tokens: None,
            survival_micro: Some(0),
            seam: true,
            projection_tokens: Some(10_000),
            ..open_facts()
        };
        assert_eq!(code(&facts), "open");
    }

    /// Seam-only pressure, so the break-even gate is live. With `bound` 2 000,
    /// `released` is 8 000 and the surcharge is 1, so the admission is
    /// `survival * 8 000 >= 2 000 * 1 * 1e6`: exactly 250 000 micro-turns.
    fn lifetime_facts(survival: u64) -> GateFacts {
        GateFacts { seam: true, projection_tokens: Some(10_000), survival_micro: Some(survival), ..open_facts() }
    }

    #[test]
    fn fold_gate_lifetime_equality_admits_and_one_below_defers() {
        assert_eq!(code(&lifetime_facts(250_000)), "open");
        let below = verdict(&lifetime_facts(249_999));
        assert_eq!(below.code(), "lifetime_below_break_even");
        // The fold needs 250 000 micro-turns (0.25 turns) and the session expects 249 999.
        assert_eq!(
            below.line(),
            "no fold: it pays back over 0.25 turns, but the session is expected to last 0.249999",
        );
    }

    #[test]
    fn fold_gate_lifetime_stands_down_for_capacity() {
        let facts = GateFacts { survival_micro: Some(1), ..open_facts() };
        assert_eq!(code(&facts), "open");
    }

    #[test]
    fn fold_gate_lifetime_zero_release_never_pays() {
        let facts = GateFacts { bound_tokens: Some(10_000), ..lifetime_facts(1_000_000) };
        let verdict = verdict(&facts);
        assert_eq!(verdict.code(), "lifetime_below_break_even");
        assert!(verdict.line().contains("never pays back"));
    }

    #[test]
    fn fold_gate_lifetime_no_surcharge_admits() {
        let facts = GateFacts { write_price: Some(1), cached_price: Some(1), ..lifetime_facts(0) };
        assert_eq!(code(&facts), "open");
    }

    #[test]
    fn fold_gate_lifetime_unknown_inputs_stand_down_and_say_so() {
        let facts = GateFacts { survival_micro: None, ..lifetime_facts(0) };
        let verdict = verdict(&facts);
        assert_eq!(verdict.trigger(), Some(Trigger::Seam));
        assert!(verdict.line().ends_with("break-even not checked, its inputs are not known."));
    }

    #[test]
    fn fold_gate_precedence_order() {
        // Pressure before stalled before plan before nudge before benefit before lifetime.
        let stalled_and_irreducible = GateFacts {
            last_summary_stalled: true,
            plan_found: Some(false),
            ..open_facts()
        };
        assert_eq!(code(&stalled_and_irreducible), "stalled_summary_gain");
        let irreducible_and_nudge = GateFacts {
            plan_found: Some(false),
            eligible_tokens: Some(0),
            ..open_facts()
        };
        assert_eq!(code(&irreducible_and_nudge), "irreducible");
        let benefit_and_lifetime = GateFacts {
            seam: true,
            projection_tokens: Some(10_000),
            eligible_tokens: Some(1_500),
            release_floor: Some(2_000),
            survival_micro: Some(0),
            ..open_facts()
        };
        assert_eq!(code(&benefit_and_lifetime), "benefit_below_floor");
    }

    #[test]
    fn fold_gate_standing_proposal_is_reported_not_refused() {
        let facts = GateFacts { standing_lease_secs: Some(90), ..open_facts() };
        let verdict = verdict(&facts);
        assert_eq!(verdict.code(), "open");
        assert!(verdict.line().contains("a proposal already waits for its answer with 90 s of lease left"));
    }

    fn economic_facts(range: Option<u64>, eligible: Option<u64>) -> GateFacts {
        GateFacts {
            economic_range_tokens: range,
            economic_eligible_tokens: eligible,
            ..quiet_facts()
        }
    }

    #[test]
    fn fold_gate_economic_opens_under_threshold_at_the_range() {
        let verdict = verdict(&economic_facts(Some(20_000), Some(20_000)));
        assert_eq!(verdict.code(), "open");
        assert_eq!(verdict.trigger(), Some(Trigger::Economic));
        assert_eq!(verdict.line(), "fold open: 20,000 eligible tokens reach the 20,000-token economic range.");
        assert_eq!(verdict.to_json()["trigger"], "economic");
    }

    #[test]
    fn fold_gate_economic_says_a_run_is_short_of_messages_not_of_tokens() {
        let facts = GateFacts { economic_too_few: Some((2, 3)), ..economic_facts(Some(20_000), None) };
        let verdict = verdict(&facts);
        assert_eq!(verdict.code(), "too_few_messages");
        let line = verdict.line();
        assert!(line.contains("the eligible run holds 2 messages and a range needs at least 3"), "{line}");
        assert!(!line.contains("tokens short"), "the shortfall is not a mass: {line}");
    }

    #[test]
    fn fold_gate_economic_names_the_tokens_still_missing() {
        let verdict = verdict(&economic_facts(Some(20_000), Some(12_500)));
        assert_eq!(verdict.code(), "below_economic_range");
        assert_eq!(
            verdict.line(),
            "no fold: 12,500 of 20,000 eligible tokens, 7,500 tokens short of the economic trigger"
        );
    }

    #[test]
    fn fold_gate_economic_is_off_at_zero() {
        let verdict = verdict(&economic_facts(Some(0), Some(50_000)));
        assert_eq!(verdict.code(), "within_budget");
        assert!(verdict.line().ends_with("the economic trigger is off at fold_range_tokens 0"));
    }

    #[test]
    fn fold_gate_economic_unknown_keeps_the_band_answer() {
        assert_eq!(code(&economic_facts(Some(20_000), None)), "within_budget");
        assert_eq!(code(&economic_facts(None, Some(50_000))), "within_budget");
    }

    #[test]
    fn fold_gate_economic_is_not_capacity() {
        assert_eq!(Trigger::Economic.is_capacity(), false);
    }

    #[test]
    fn fold_gate_json_matches_verdict() {
        let json = verdict(&open_facts()).to_json();
        assert_eq!(json["open"], true);
        assert_eq!(json["code"], "open");
        assert_eq!(json["trigger"], "pressure_threshold");
        let closed = verdict(&GateFacts { plan_found: Some(false), ..open_facts() }).to_json();
        assert_eq!(closed["open"], false);
        assert_eq!(closed["code"], "irreducible");
        assert!(closed["trigger"].is_null());
    }

    #[test]
    fn fold_gate_turns_are_exact() {
        assert_eq!(turns(0), "0");
        assert_eq!(turns(250_000), "0.25");
        assert_eq!(turns(249_999), "0.249999");
        assert_eq!(turns(2_000_000), "2");
    }

    #[test]
    fn fold_gate_tokens_are_grouped() {
        assert_eq!(tokens(0), "0");
        assert_eq!(tokens(999), "999");
        assert_eq!(tokens(1_000), "1,000");
        assert_eq!(tokens(1_234_567), "1,234,567");
    }
}

//! The settings file: one version, every field stated, refusals before startup.
//!
//! Version 3 is flat. The policy fields the kernel's [`Settings`]
//! has always carried (`nudge_growth_tokens` through `selection`) sit at the root,
//! beside the bounds this adapter adds: how long a summary may be, when a fold is
//! worth proposing, how long a model call may take, what a request may reserve, and
//! what each model may be admitted on. The kernel is unchanged — [`Settings`] is
//! is built from those fields, and everything else here is the
//! daemon's own policy, read by the daemon and nowhere else.
//!
//! There are no defaults, in the file or in this module. Every field is required, an
//! unknown field is refused rather than ignored, and a value of the wrong shape is
//! refused by name. The plugin reads the same file to the same verdict
//! (`plugin/settings.ts`), and `checks/settings.ts` asserts that the two loaders
//! accept and refuse the same documents.
//!
//! ## Ratios are read exactly
//!
//! The file states a share as a decimal (`0.45`), the kernel compares it as a
//! rational ([`Ratio`]), and a binary float cannot carry `0.45`. Every number is
//! parsed from its literal into an exact fraction — `0.45` becomes `9/20`, `0.3125`
//! becomes `5/16`, `1.05` becomes `21/20` — and reduced by [`Ratio::new`], so no
//! boundary decision depends on how a decimal rounded. `Ratio::new` panics on a zero
//! denominator, so a zero is refused here, by name, before the kernel ever sees it.
//!
//! Other versions are refused before their fields are interpreted.

use std::collections::BTreeMap;
use std::path::Path;

use folder_core::selection::SelectionPolicy;
use folder_core::settings::{Ratio, Settings, TierThresholds};
use serde_json::Value;

/// The only version this build reads.
pub const VERSION: u64 = 3;

/// Every key a version 3 document carries, and the only keys it may carry.
const ROOT_KEYS: [&str; 52] = [
    "admission_margin",
    "auto_compression",
    "daemon_request_timeout_ms",
    "detached_folds",
    "digest_max_tokens",
    "digest_reasoning_chars",
    "digest_text_chars",
    "digest_tool_head_chars",
    "digest_tool_input_chars",
    "digest_tool_tail_chars",
    "estimator_prior_tokens_per_char",
    "estimator_safety_factor",
    "expand_max_tokens",
    "fold_keep_tail_tokens",
    "fold_output_floor_tokens",
    "fold_range_tokens",
    "fold_tail_down",
    "fold_target_tokens",
    "frontier_cap",
    "leaf_bound_divisor",
    "max_consecutive_overflows",
    "max_context_pressure",
    "max_folds_per_turn",
    "min_growth_floor",
    "min_growth_ratio",
    "min_pressure_benefit_ratio",
    "min_pressure_benefit_tokens",
    "models",
    "nudge_growth_tokens",
    "output_floor_tokens",
    "output_reserve_floor",
    "overflow_step",
    "protected_min_rows",
    "protected_recent_tokens",
    "rollup_bound_divisor",
    "selection",
    "settle_wait",
    "settle_wait_step_tokens",
    "shared_guidance",
    "size_gate",
    "span_target_tokens",
    "summariser_input_tokens",
    "summariser_timeout_ms",
    "summary_input_share",
    "summary_max_tokens",
    "summary_prompt_chars",
    "summary_row_chars",
    "tier_mass_share",
    "tier_nudge_tokens",
    "turn_work_budget_ms",
    "version",
    "wide_merge_width",
];

/// The policy a daemon runs under: the file, read once, before a request is heard.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Config {
    /// The policy fields the kernel's [`Settings`] carries. Version 3 states
    /// them at the root; this is the kernel's own shape, built from them.
    pub settings: Settings,
    /// How much of a window a leaf fold may spend on the messages it replaces.
    pub leaf_bound_divisor: u64,
    /// The same bound for a rollup of summaries.
    pub rollup_bound_divisor: u64,
    /// How many frontier blocks the projection keeps in view.
    pub frontier_cap: usize,
    /// The bounds the kernel never reads.
    pub limits: Limits,
    /// What each model may be admitted on, keyed `<provider>/<model>`.
    pub models: BTreeMap<String, ModelPolicy>,
}

/// The numbers the kernel does not read: what the daemon asks a
/// model to write, when it asks, how long it waits, and what it reserves.
///
/// Read by the daemon's own call sites. Every field is parsed and pinned by the tests
/// below; the call sites that consume the whole surface (the fold planner, the
/// summariser caller, the admission rule) land one at a time, and none of them may
/// invent a default for a field this type already holds.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Limits {
    pub protected_recent_tokens: u64,
    pub protected_min_rows: usize,
    pub summary_prompt_chars: u64,
    pub summary_row_chars: u64,
    /// Tokens of history one checkpoint in a batched fold stands for. The planner
    /// cuts the span it selected into consecutive units of about this size at cut
    /// points the rows already carry, and asks for one summary per unit in a single
    /// summariser request, so a fold over a large span leaves several small
    /// checkpoints instead of one that stood for a quarter of the budget.
    ///
    /// `0` turns the cut off: the selected span is proposed as one unit. The value is a
    /// target, not a limit — a unit ends at the next completed exchange or turn
    /// boundary, so a unit may exceed it by the row that crosses it.
    pub span_target_tokens: u64,
    /// How many neighbouring summaries one merge proposal may consume.
    ///
    /// `1` makes a merge pair exactly two blocks of one tier. A larger value lets one
    /// proposal stand a run of adjacent same-tier blocks under a single summary —
    /// the rollup the pair path makes, with more children — which is the only way
    /// to retire a standing frontier faster than folding rows adds to it.
    ///
    /// The value is a ceiling, not a promise. Above one, selection takes the lowest
    /// tier first and the oldest run within it, stays inside the rollup bound, and
    /// takes a narrower run when the wider one does not fit or was already refused;
    /// it also puts the eager merge back under a positive `span_target_tokens`, so it
    /// changes when a merge is offered, not only how wide it is. At one the search is
    /// the frozen pair rule itself, which takes the oldest adjacent pair of one tier
    /// in row order wherever that pair sits.
    pub wide_merge_width: usize,
    pub summary_max_tokens: u64,
    pub summary_input_share: Ratio,
    pub summariser_input_tokens: u64,
    pub digest_max_tokens: u64,
    pub digest_text_chars: u64,
    pub digest_reasoning_chars: u64,
    pub digest_tool_input_chars: u64,
    pub digest_tool_head_chars: u64,
    pub digest_tool_tail_chars: u64,
    pub max_folds_per_turn: usize,
    pub turn_work_budget_ms: u64,
    pub summariser_timeout_ms: u64,
    pub daemon_request_timeout_ms: u64,
    pub output_reserve_floor: u64,
    pub output_floor_tokens: u64,
    pub admission_margin: u64,
    pub estimator_prior_tokens_per_char: Ratio,
    pub estimator_safety_factor: Ratio,
    pub overflow_step: Ratio,
    pub max_consecutive_overflows: usize,
    /// 0 keeps the retrieval guidance inside every checkpoint envelope; 1 hoists it
    /// into one element per projection. Presentation only: it changes rendered bytes
    /// and what the daemon bills for them, never what a fold may cover.
    pub shared_guidance: bool,
    pub size_gate: SizeGate,
    pub expand_max_tokens: u64,
    /// 1 lets a turn whose context already fits proceed without waiting for a
    /// summary: the fold runs detached and its result lands on a later turn. 0 keeps
    /// the fold on the turn that asked for it.
    pub detached_folds: bool,
    /// Token mass of eligible history that makes a fold due without context pressure.
    /// 0 switches this trigger off; pressure still folds on its own terms.
    pub fold_range_tokens: u64,
    /// The newest token mass a range-triggered fold never touches, so the rows the
    /// model is working on are never folded out from under it.
    pub fold_keep_tail_tokens: u64,
    /// 1 rounds the kept tail down to whole steps: the newest step is always kept,
    /// and older whole steps only while the kept mass stays within
    /// `fold_keep_tail_tokens`. 0 keeps the message that first reaches that mass,
    /// included. The switch changes how a positive keep rounds, never what a zero
    /// keep means: zero keeps nothing either way.
    pub fold_tail_down: bool,
    /// The writing target stated in the summary prompt, in tokens. 0 keeps the
    /// existing share rule for the prompt's target.
    pub fold_target_tokens: u64,
    /// The smallest output allowance a summary call may carry. The summary's own
    /// request budget is never below this, whatever the target asks.
    pub fold_output_floor_tokens: u64,
    /// 1 lets a turn that fits wait briefly for an already-running background summary
    /// to settle when the arriving step is large (see `settle_wait_step_tokens`):
    /// the wait is bounded by the turn's own wait limit, never past it. 0 proceeds
    /// without the wait, as before. Read by the plugin; the daemon validates and
    /// echoes it so both loaders agree on the document.
    pub settle_wait: bool,
    /// Estimated tokens of arriving step at or above which `settle_wait` waits for a
    /// running background summary. 0 means every arriving step qualifies.
    pub settle_wait_step_tokens: u64,
    /// The least share of the view a tier's summaries must hold before the economic
    /// trigger merges them. Zero asks for no share at all.
    pub tier_mass_share: Ratio,
    /// 0 keeps every fold proposal on the summariser path; 1 lets the planner
    /// prefer a fold whose replacement the host can resolve from the canonical
    /// ledger. A switch, not a measurement: it selects who writes the replacement
    /// text, never how much of it is allowed, so at 0 — the shipped value — the
    /// planner is the summariser planner and nothing else.
    pub auto_compression: bool,
}

/// How an admission decides that a request fits a window.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SizeGate {
    /// Admit on the shim's estimate, with the provider's overflow as the residual.
    Estimate,
    /// Admit only when a byte bound proves the request fits. No provider this build
    /// talks to exposes a tokenizer, so the byte bound is an upper bound only.
    UpperBound,
}

/// What a model's context window is known by.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ModelKind {
    /// A provable upper bound exists, so the byte gate can admit a request.
    Bounded,
    /// A provider count exists but is not read here; never admits the certain tier.
    Validated,
    /// Only the estimate is available; admits the estimated tier alone.
    Unbounded,
}

/// One model's admission policy, stated by the file and derived in writing.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ModelPolicy {
    pub kind: ModelKind,
    /// Non-payload bytes a request carries: counted by the byte bound, not the window.
    pub framing_bytes: u64,
    /// Why this model is in this tier. Required, and never empty.
    pub derivation: String,
}

impl Config {
    /// The policy this document states, with every number as the daemon holds it.
    ///
    /// Shares and ratios are printed as an exact `{numerator, denominator}` pair, not
    /// as the decimal the file wrote: a reader comparing two policies should not have
    /// to decide what `0.45` means in binary floating point. This is a diagnostic
    /// surface — `checks/settings.ts` compares it field by field against the policy
    /// the shim read from the same file. The wire protocol carries no settings
    /// readback, and this is deliberately not a verb: it answers on stdout once, at
    /// startup, and the daemon never opens its state directory to produce it.
    pub fn to_json(&self) -> Value {
        let settings = &self.settings;
        let models: serde_json::Map<String, Value> = self
            .models
            .iter()
            .map(|(name, policy)| {
                let kind = match policy.kind {
                    ModelKind::Bounded => "bounded",
                    ModelKind::Validated => "validated",
                    ModelKind::Unbounded => "unbounded",
                };
                let entry = serde_json::json!({
                    "kind": kind,
                    "framing_bytes": policy.framing_bytes,
                    "derivation": policy.derivation,
                });
                (name.clone(), entry)
            })
            .collect();
        let size_gate = match self.limits.size_gate {
            SizeGate::Estimate => "estimate",
            SizeGate::UpperBound => "upper_bound",
        };
        let limits = &self.limits;
        serde_json::json!({
            "version": VERSION,
            "leaf_bound_divisor": self.leaf_bound_divisor,
            "rollup_bound_divisor": self.rollup_bound_divisor,
            "frontier_cap": self.frontier_cap,
            "nudge_growth_tokens": settings.nudge_growth_tokens,
            "min_growth_floor": settings.min_growth_floor,
            "min_growth_ratio": ratio_json(settings.min_growth_ratio),
            "tier_nudge_tokens": {
                "t1": settings.tier_nudge_tokens.t1,
                "t2": settings.tier_nudge_tokens.t2,
                "t3": settings.tier_nudge_tokens.t3,
            },
            "max_context_pressure": ratio_json(settings.max_context_pressure),
            "min_pressure_benefit_tokens": settings.min_pressure_benefit_tokens,
            "min_pressure_benefit_ratio": ratio_json(settings.min_pressure_benefit_ratio),
            "selection": {
                "keep_recent": settings.selection.keep_recent,
                "min_covered": settings.selection.min_covered,
                "min_release": settings.selection.min_release,
            },
            "limits": {
                "protected_recent_tokens": limits.protected_recent_tokens,
                "protected_min_rows": limits.protected_min_rows,
                "summary_prompt_chars": limits.summary_prompt_chars,
                "summary_row_chars": limits.summary_row_chars,
                "span_target_tokens": limits.span_target_tokens,
                "wide_merge_width": limits.wide_merge_width,
                "summary_max_tokens": limits.summary_max_tokens,
                "summary_input_share": ratio_json(limits.summary_input_share),
                "summariser_input_tokens": limits.summariser_input_tokens,
                "digest_max_tokens": limits.digest_max_tokens,
                "digest_text_chars": limits.digest_text_chars,
                "digest_reasoning_chars": limits.digest_reasoning_chars,
                "digest_tool_input_chars": limits.digest_tool_input_chars,
                "digest_tool_head_chars": limits.digest_tool_head_chars,
                "digest_tool_tail_chars": limits.digest_tool_tail_chars,
                "max_folds_per_turn": limits.max_folds_per_turn,
                "turn_work_budget_ms": limits.turn_work_budget_ms,
                "summariser_timeout_ms": limits.summariser_timeout_ms,
                "daemon_request_timeout_ms": limits.daemon_request_timeout_ms,
                "output_reserve_floor": limits.output_reserve_floor,
                "output_floor_tokens": limits.output_floor_tokens,
                "admission_margin": limits.admission_margin,
                "estimator_prior_tokens_per_char": ratio_json(limits.estimator_prior_tokens_per_char),
                "estimator_safety_factor": ratio_json(limits.estimator_safety_factor),
                "overflow_step": ratio_json(limits.overflow_step),
                "max_consecutive_overflows": limits.max_consecutive_overflows,
                "shared_guidance": u64::from(limits.shared_guidance),
                "size_gate": size_gate,
                "expand_max_tokens": limits.expand_max_tokens,
                "auto_compression": u64::from(limits.auto_compression),
                "detached_folds": u64::from(limits.detached_folds),
                "fold_range_tokens": limits.fold_range_tokens,
                "fold_keep_tail_tokens": limits.fold_keep_tail_tokens,
                "fold_tail_down": u64::from(limits.fold_tail_down),
                "fold_target_tokens": limits.fold_target_tokens,
                "fold_output_floor_tokens": limits.fold_output_floor_tokens,
                "settle_wait": u64::from(limits.settle_wait),
                "settle_wait_step_tokens": limits.settle_wait_step_tokens,
                "tier_mass_share": ratio_json(limits.tier_mass_share),
            },
            "models": Value::Object(models),
        })
    }
}

/// A kernel ratio as the exact pair it is, not the decimal the file wrote.
fn ratio_json(ratio: Ratio) -> Value {
    serde_json::json!({
        "numerator": ratio.numerator(),
        "denominator": ratio.denominator(),
    })
}

/// Read the policy from `path`, naming the file in any refusal.
pub fn load(path: &Path) -> Result<Config, String> {
    let text = std::fs::read_to_string(path).map_err(|error| {
        format!("settings file {} cannot be read: {error}", path.display())
    })?;
    parse(&text).map_err(|detail| {
        format!("settings file {} is not usable: {detail}", path.display())
    })
}

/// Read the policy from a document already in memory.
pub fn parse(text: &str) -> Result<Config, String> {
    let value: Value = serde_json::from_str(text).map_err(|error| format!("not JSON: {error}"))?;
    read(&value)
}

fn read(value: &Value) -> Result<Config, String> {
    let root = object(value, "settings")?;
    // Decide the version before interpreting a document's fields.
    let version = field(root, "version", "settings")?;
    if exact(version).and_then(|number| number.whole()) != Some(VERSION as i128) {
        return Err(format!(
            "version {version} is not supported; this build reads version {VERSION}"
        ));
    }
    only(root, &ROOT_KEYS, "settings")?;

    // A range trigger sizes its summary by the writing target. With no target the
    // summary has no stated length, so the pair is refused rather than guessed.
    let fold_range_tokens = count(root, "fold_range_tokens", "settings", 0)?;
    let fold_target_tokens = count(root, "fold_target_tokens", "settings", 0)?;
    if fold_range_tokens > 0 && fold_target_tokens == 0 {
        return Err(
            "`settings.fold_range_tokens` is above 0 but `settings.fold_target_tokens` is 0: \
             a fold due by range needs a writing target"
                .to_string(),
        );
    }

    Ok(Config {
        settings: Settings {
            nudge_growth_tokens: count(root, "nudge_growth_tokens", "settings", 0)?,
            min_growth_floor: count(root, "min_growth_floor", "settings", 0)?,
            min_growth_ratio: rate(root, "min_growth_ratio", "settings", Bound::Between)?,
            tier_nudge_tokens: tier_thresholds(root)?,
            max_context_pressure: rate(root, "max_context_pressure", "settings", Bound::Share)?,
            min_pressure_benefit_tokens: count(
                root,
                "min_pressure_benefit_tokens",
                "settings",
                0,
            )?,
            min_pressure_benefit_ratio: rate(
                root,
                "min_pressure_benefit_ratio",
                "settings",
                Bound::ShareOrZero,
            )?,
            selection: selection(root)?,
        },
        leaf_bound_divisor: count(root, "leaf_bound_divisor", "settings", 1)?,
        rollup_bound_divisor: count(root, "rollup_bound_divisor", "settings", 1)?,
        frontier_cap: usize_of(
            count(root, "frontier_cap", "settings", 0)?,
            "settings.frontier_cap",
        )?,
        limits: Limits {
            protected_recent_tokens: count(root, "protected_recent_tokens", "settings", 0)?,
            protected_min_rows: usize_of(
                count(root, "protected_min_rows", "settings", 1)?,
                "settings.protected_min_rows",
            )?,
            summary_prompt_chars: count(root, "summary_prompt_chars", "settings", 0)?,
            summary_row_chars: count(root, "summary_row_chars", "settings", 0)?,
            span_target_tokens: count(root, "span_target_tokens", "settings", 0)?,
            wide_merge_width: usize_of(
                count(root, "wide_merge_width", "settings", 1)?,
                "settings.wide_merge_width",
            )?,
            summary_max_tokens: count(root, "summary_max_tokens", "settings", 1)?,
            summary_input_share: rate(root, "summary_input_share", "settings", Bound::Share)?,
            summariser_input_tokens: count(root, "summariser_input_tokens", "settings", 1)?,
            digest_max_tokens: count(root, "digest_max_tokens", "settings", 1)?,
            digest_text_chars: count(root, "digest_text_chars", "settings", 0)?,
            digest_reasoning_chars: count(root, "digest_reasoning_chars", "settings", 0)?,
            digest_tool_input_chars: count(root, "digest_tool_input_chars", "settings", 0)?,
            digest_tool_head_chars: count(root, "digest_tool_head_chars", "settings", 0)?,
            digest_tool_tail_chars: count(root, "digest_tool_tail_chars", "settings", 0)?,
            max_folds_per_turn: usize_of(
                count(root, "max_folds_per_turn", "settings", 0)?,
                "settings.max_folds_per_turn",
            )?,
            turn_work_budget_ms: count(root, "turn_work_budget_ms", "settings", 1)?,
            summariser_timeout_ms: count(root, "summariser_timeout_ms", "settings", 1)?,
            daemon_request_timeout_ms: count(root, "daemon_request_timeout_ms", "settings", 1)?,
            output_reserve_floor: count(root, "output_reserve_floor", "settings", 0)?,
            output_floor_tokens: count(root, "output_floor_tokens", "settings", 1)?,
            admission_margin: count(root, "admission_margin", "settings", 0)?,
            estimator_prior_tokens_per_char: rate(
                root,
                "estimator_prior_tokens_per_char",
                "settings",
                Bound::Positive,
            )?,
            estimator_safety_factor: rate(
                root,
                "estimator_safety_factor",
                "settings",
                Bound::AtLeastOne,
            )?,
            overflow_step: rate(root, "overflow_step", "settings", Bound::AboveOne)?,
            max_consecutive_overflows: usize_of(
                count(root, "max_consecutive_overflows", "settings", 1)?,
                "settings.max_consecutive_overflows",
            )?,
            shared_guidance: shared_guidance(root)?,
            size_gate: size_gate(root)?,
            expand_max_tokens: count(root, "expand_max_tokens", "settings", 1)?,
            auto_compression: auto_compression(root)?,
            detached_folds: detached_folds(root)?,
            fold_range_tokens,
            fold_keep_tail_tokens: count(root, "fold_keep_tail_tokens", "settings", 0)?,
            fold_tail_down: fold_tail_down(root)?,
            fold_target_tokens,
            fold_output_floor_tokens: count(root, "fold_output_floor_tokens", "settings", 1)?,
            settle_wait: settle_wait(root)?,
            settle_wait_step_tokens: count(root, "settle_wait_step_tokens", "settings", 0)?,
            tier_mass_share: rate(root, "tier_mass_share", "settings", Bound::Unit)?,
        },
        models: models(root)?,
    })
}

type Object = serde_json::Map<String, Value>;

fn object<'a>(value: &'a Value, at: &str) -> Result<&'a Object, String> {
    value
        .as_object()
        .ok_or_else(|| format!("`{at}` must be an object"))
}

/// Refuse every key the document carries that this version does not read.
///
/// Silence would be the dangerous answer: a policy that states a bound under a name
/// no build reads is a policy an operator believes is in force.
fn only(object: &Object, known: &[&str], at: &str) -> Result<(), String> {
    for name in object.keys() {
        if !known.iter().any(|known| known == name) {
            return Err(format!(
                "`{at}` has unknown field `{name}`; version {VERSION} reads {known:?}"
            ));
        }
    }
    Ok(())
}

fn field<'a>(object: &'a Object, name: &str, at: &str) -> Result<&'a Value, String> {
    object.get(name).ok_or_else(|| {
        format!("`{at}.{name}` is required; version {VERSION} has no defaults")
    })
}

/// A whole number of tokens, units or milliseconds, refused when it is absent, of
/// another shape, or below the stated floor.
fn count(object: &Object, name: &str, at: &str, minimum: u64) -> Result<u64, String> {
    let full = format!("{at}.{name}");
    let raw = field(object, name, at)?;
    let value = exact(raw)
        .and_then(|number| number.whole())
        .ok_or_else(|| format!("`{full}` must be a whole number"))?;
    if value < i128::from(minimum) {
        let what = if minimum == 0 {
            "must not be negative".to_string()
        } else {
            format!("must be at least {minimum}")
        };
        return Err(format!("`{full}` {what}"));
    }
    u64::try_from(value).map_err(|_| format!("`{full}` does not fit this machine: {value}"))
}

/// The named bound a rate must satisfy, in the words the file's own contract uses.
#[derive(Clone, Copy)]
enum Bound {
    /// Greater than zero: a prior that cannot be zero, a divisor's sibling.
    Positive,
    /// A share of a whole: greater than zero, at most one.
    Share,
    /// A share where zero is meaningful: at least zero, below one.
    ShareOrZero,
    /// A ratio between two parts: greater than zero, below one.
    Between,
    /// At least one: a factor that may not shrink the bound it applies to.
    AtLeastOne,
    /// Greater than one: a step that does not escalate cannot.
    AboveOne,
    /// A share from zero to one, both ends allowed: zero asks for no share at all.
    Unit,
}

/// A rate, read from its decimal literal into an exact ratio.
fn rate(object: &Object, name: &str, at: &str, bound: Bound) -> Result<Ratio, String> {
    let full = format!("{at}.{name}");
    let raw = field(object, name, at)?;
    let number = exact(raw)
        .ok_or_else(|| format!("`{full}` must be a finite number"))?;
    let complaint = match bound {
        Bound::Positive if number.numerator <= 0 => Some("must be greater than zero"),
        Bound::Share if number.numerator <= 0 || number.numerator > number.denominator => {
            Some("is a share of a whole: greater than zero and at most one")
        }
        Bound::ShareOrZero if number.numerator < 0 || number.numerator >= number.denominator => {
            Some("is a share: at least zero and below one")
        }
        Bound::Between if number.numerator <= 0 || number.numerator >= number.denominator => {
            Some("is a ratio between two parts: greater than zero and below one")
        }
        Bound::AtLeastOne if number.numerator < number.denominator => Some("must be at least one"),
        Bound::AboveOne if number.numerator <= number.denominator => {
            Some("must be greater than one: a step that does not escalate cannot")
        }
        Bound::Unit if number.numerator < 0 || number.numerator > number.denominator => {
            Some("is a share: at least zero and at most one")
        }
        _ => None,
    };
    if let Some(what) = complaint {
        return Err(format!("`{full}` {what}"));
    }
    number.ratio(&full)
}

fn tier_thresholds(root: &Object) -> Result<TierThresholds, String> {
    let at = "settings.tier_nudge_tokens";
    let table = object(field(root, "tier_nudge_tokens", "settings")?, at)?;
    only(table, &["t1", "t2", "t3"], at)?;
    Ok(TierThresholds {
        t1: count(table, "t1", at, 0)?,
        t2: count(table, "t2", at, 0)?,
        t3: count(table, "t3", at, 0)?,
    })
}

fn selection(root: &Object) -> Result<SelectionPolicy, String> {
    let at = "settings.selection";
    let table = object(field(root, "selection", "settings")?, at)?;
    only(table, &["keep_recent", "min_covered", "min_release"], at)?;
    Ok(SelectionPolicy {
        // A one-slot span protects nothing and a one-message span saves nothing, so
        // Preserve the selection floors.
        keep_recent: usize_of(
            count(table, "keep_recent", at, 2)?,
            "settings.selection.keep_recent",
        )?,
        min_covered: usize_of(
            count(table, "min_covered", at, 2)?,
            "settings.selection.min_covered",
        )?,
        min_release: count(table, "min_release", at, 0)?,
    })
}

fn size_gate(root: &Object) -> Result<SizeGate, String> {
    match field(root, "size_gate", "settings")?.as_str() {
        Some("estimate") => Ok(SizeGate::Estimate),
        Some("upper_bound") => Ok(SizeGate::UpperBound),
        _ => Err("`settings.size_gate` must be \"estimate\" or \"upper_bound\"".to_string()),
    }
}

fn shared_guidance(root: &Object) -> Result<bool, String> {
    match field(root, "shared_guidance", "settings")? {
        Value::Number(number) if number.as_u64() == Some(0) => Ok(false),
        Value::Number(number) if number.as_u64() == Some(1) => Ok(true),
        _ => Err("`settings.shared_guidance` must be 0 or 1".to_string()),
    }
}

/// The opt-in auto-compression mode, read as the two values a switch has.
///
/// A word would invite a third state nobody has specified — on, off, and whatever
/// the next lane imagines between them — so the file states 0 or 1 and anything
/// else, including `true`, is refused rather than coerced. The distinction the
/// value selects lives in the daemon's `resolved_fold`, not here: this function
/// only decides whether that branch is consulted at all.
fn auto_compression(root: &Object) -> Result<bool, String> {
    match field(root, "auto_compression", "settings")? {
        Value::Number(number) if number.as_u64() == Some(0) => Ok(false),
        Value::Number(number) if number.as_u64() == Some(1) => Ok(true),
        _ => Err("`settings.auto_compression` must be 0 or 1".to_string()),
    }
}

/// The detached-fold switch, read as the two values a switch has. Like the other
/// switches, a third value is refused rather than coerced: `true` would otherwise
/// quietly mean "on" to one reader and be an error to another.
fn detached_folds(root: &Object) -> Result<bool, String> {
    match field(root, "detached_folds", "settings")? {
        Value::Number(number) if number.as_u64() == Some(0) => Ok(false),
        Value::Number(number) if number.as_u64() == Some(1) => Ok(true),
        _ => Err("`settings.detached_folds` must be 0 or 1".to_string()),
    }
}

/// The tail-rounding switch, read as the two values a switch has. It selects how a
/// positive `fold_keep_tail_tokens` rounds to a boundary — up to the message that
/// first reaches it, or down to whole steps — never what a zero keep means.
fn fold_tail_down(root: &Object) -> Result<bool, String> {
    match field(root, "fold_tail_down", "settings")? {
        Value::Number(number) if number.as_u64() == Some(0) => Ok(false),
        Value::Number(number) if number.as_u64() == Some(1) => Ok(true),
        _ => Err("`settings.fold_tail_down` must be 0 or 1".to_string()),
    }
}

/// The settle-wait switch, read as the two values a switch has. It selects whether a
/// fitting turn may wait for a running background summary to settle; how long it may
/// wait is the turn's wait limit, not this switch.
fn settle_wait(root: &Object) -> Result<bool, String> {
    match field(root, "settle_wait", "settings")? {
        Value::Number(number) if number.as_u64() == Some(0) => Ok(false),
        Value::Number(number) if number.as_u64() == Some(1) => Ok(true),
        _ => Err("`settings.settle_wait` must be 0 or 1".to_string()),
    }
}

fn models(root: &Object) -> Result<BTreeMap<String, ModelPolicy>, String> {
    let at = "settings.models";
    let table = object(field(root, "models", "settings")?, at)?;
    if table.is_empty() {
        return Err(format!("`{at}` must name at least one model"));
    }
    let mut policies = BTreeMap::new();
    for (name, entry) in table {
        let entry_at = format!("{at}.{name}");
        // `<provider>/<model>`: only the first slash separates, because a provider
        // id may itself be a path.
        match name.split_once('/') {
            Some((provider, model)) if !provider.is_empty() && !model.is_empty() => {}
            _ => {
                return Err(format!(
                    "`{entry_at}` must be keyed `<provider>/<model>`, not `{name}`"
                ))
            }
        }
        let record = object(entry, &entry_at)?;
        only(record, &["derivation", "framing_bytes", "kind"], &entry_at)?;
        let kind = match field(record, "kind", &entry_at)?.as_str() {
            Some("bounded") => ModelKind::Bounded,
            Some("validated") => ModelKind::Validated,
            Some("unbounded") => ModelKind::Unbounded,
            _ => {
                return Err(format!(
                    "`{entry_at}.kind` must be one of bounded, validated, unbounded"
                ))
            }
        };
        let framing_bytes = count(record, "framing_bytes", &entry_at, 0)?;
        let derivation = match field(record, "derivation", &entry_at)? {
            Value::String(text) if !text.trim().is_empty() => text.clone(),
            _ => return Err(format!("`{entry_at}.derivation` must be a non-empty string")),
        };
        policies.insert(name.clone(), ModelPolicy { kind, framing_bytes, derivation });
    }
    Ok(policies)
}

fn usize_of(value: u64, at: &str) -> Result<usize, String> {
    usize::try_from(value).map_err(|_| format!("`{at}` does not fit this machine: {value}"))
}

/// A JSON number as an exact fraction, or `None` when it is not a finite number
/// this build can state — a string, a non-number, or a literal whose magnitude is
/// beyond any count a policy could mean.
fn exact(value: &Value) -> Option<Exact> {
    Exact::read(value)
}

/// A JSON number read from its literal as an exact fraction.
///
/// The file states shares as decimals and the kernel compares them as rationals.
/// Going through `f64` would make `0.45` the fraction *next to* 9/20 rather than
/// 9/20, and the boundary comparisons are exact by construction. The literal is
/// therefore parsed digit by digit: sign, digits, optional fraction, optional
/// exponent, scaled by a power of ten.
///
/// That is only sound because `serde_json` is built with `arbitrary_precision`
/// (project/Cargo.toml): a `Number` then holds the digits the file wrote, and
/// `Number::to_string()` hands back that text rather than the shortest round-trip
/// of an `f64`. A decimal is therefore exact at any length the parser above
/// accepts, not only at the seventeen significant digits an `f64` survives. If
/// the feature were ever dropped, `to_string()` would become the shortest
/// `f64` representation and a literal such as `0.10000000000000000555` would
/// silently read as `0.1`; `a_decimal_longer_than_a_double_keeps_every_digit`
/// below is the test that fails if that happens.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Exact {
    /// Signed; the denominator is always positive.
    numerator: i128,
    /// A power of ten, or one when the literal had no fraction and no exponent.
    denominator: i128,
}

impl Exact {
    fn read(value: &Value) -> Option<Exact> {
        let text = match value {
            Value::Number(number) => number.to_string(),
            _ => return None,
        };
        let bytes = text.as_bytes();
        let mut cursor = 0usize;
        let negative = bytes.first() == Some(&b'-');
        if negative {
            cursor += 1;
        }
        let mut digits: Vec<u8> = Vec::new();
        let mut fraction: i64 = 0;
        let mut seen = false;
        while cursor < bytes.len() && bytes[cursor].is_ascii_digit() {
            digits.push(bytes[cursor] - b'0');
            cursor += 1;
            seen = true;
        }
        if cursor < bytes.len() && bytes[cursor] == b'.' {
            cursor += 1;
            while cursor < bytes.len() && bytes[cursor].is_ascii_digit() {
                digits.push(bytes[cursor] - b'0');
                cursor += 1;
                fraction += 1;
                seen = true;
            }
        }
        if !seen {
            return None;
        }
        let mut exponent: i64 = 0;
        if cursor < bytes.len() && (bytes[cursor] == b'e' || bytes[cursor] == b'E') {
            cursor += 1;
            let mut sign: i64 = 1;
            if cursor < bytes.len() && (bytes[cursor] == b'-' || bytes[cursor] == b'+') {
                if bytes[cursor] == b'-' {
                    sign = -1;
                }
                cursor += 1;
            }
            let start = cursor;
            let mut magnitude: i64 = 0;
            while cursor < bytes.len() && bytes[cursor].is_ascii_digit() {
                magnitude = magnitude
                    .checked_mul(10)?
                    .checked_add(i64::from(bytes[cursor] - b'0'))?;
                if magnitude > 1000 {
                    // Beyond anything a u64 can hold: not a finite value this file
                    // has a use for, and refused in the same terms as one.
                    return None;
                }
                cursor += 1;
            }
            if cursor == start {
                return None;
            }
            exponent = sign * magnitude;
        }
        if cursor != bytes.len() {
            return None;
        }
        let scale = exponent - fraction;
        if !(-30..=30).contains(&scale) {
            return None;
        }
        let mut numerator: i128 = 0;
        for digit in &digits {
            numerator = numerator.checked_mul(10)?.checked_add(i128::from(*digit))?;
        }
        let (numerator, denominator) = if scale >= 0 {
            (numerator.checked_mul(pow10(scale)?)?, 1)
        } else {
            (numerator, pow10(-scale)?)
        };
        Some(Exact {
            numerator: if negative { -numerator } else { numerator },
            denominator,
        })
    }

    /// The value as a whole number, when it is one. `4.0` and `4` are the same
    /// number to a reader and to the plugin, so they are the same number here.
    fn whole(&self) -> Option<i128> {
        (self.numerator % self.denominator == 0).then(|| self.numerator / self.denominator)
    }

    /// The value as a kernel ratio. Only called for values a bound has already
    /// refused into the non-negative range.
    fn ratio(&self, at: &str) -> Result<Ratio, String> {
        let numerator = u64::try_from(self.numerator)
            .map_err(|_| format!("`{at}` does not fit this machine"))?;
        let denominator = u64::try_from(self.denominator)
            .map_err(|_| format!("`{at}` does not fit this machine"))?;
        if denominator == 0 {
            return Err(format!("`{at}` needs a non-zero denominator"));
        }
        Ok(Ratio::new(numerator, denominator))
    }
}

fn pow10(power: i64) -> Option<i128> {
    let mut value: i128 = 1;
    let mut remaining = power;
    while remaining > 0 {
        value = value.checked_mul(10)?;
        remaining -= 1;
    }
    Some(value)
}

#[cfg(test)]
mod config_tests {
    use super::*;

    /// The file this build ships, read exactly as a daemon reads it.
    const SHIPPED: &str = include_str!("../settings-v3.json");

    fn shipped() -> Value {
        serde_json::from_str(SHIPPED).expect("the shipped file is JSON")
    }

    fn read_value(value: &Value) -> Result<Config, String> {
        parse(&value.to_string())
    }

    #[test]
    fn the_shipped_file_is_a_complete_policy() {
        let config = parse(SHIPPED).expect("the shipped file loads");
        assert_eq!(config.leaf_bound_divisor, 4);
        assert_eq!(config.rollup_bound_divisor, 3);
        assert_eq!(config.frontier_cap, 2);
    }

    #[test]
    fn the_printed_policy_states_the_exact_shares_it_read() {
        let printed = parse(SHIPPED).expect("the shipped file loads").to_json();
        assert_eq!(
            printed["min_growth_ratio"],
            serde_json::json!({ "numerator": 9, "denominator": 20 }),
            "0.45 is nine twentieths, not the nearest double"
        );
        assert_eq!(
            printed["limits"]["estimator_prior_tokens_per_char"],
            serde_json::json!({ "numerator": 5, "denominator": 16 })
        );
        assert_eq!(
            printed["limits"]["overflow_step"],
            serde_json::json!({ "numerator": 11, "denominator": 10 })
        );
        assert_eq!(printed["limits"]["output_floor_tokens"], serde_json::json!(1024));
        assert_eq!(
            printed["models"]["anthropic/claude-opus-4-6"]["kind"],
            serde_json::json!("validated")
        );
        // The printout states the policy and nothing else: fourteen groups, no field
        // invented along the way.
        assert_eq!(printed.as_object().map(|object| object.len()), Some(14));
    }

    #[test]
    fn the_shipped_file_is_read_field_by_field() {
        let config = parse(SHIPPED).expect("the shipped file loads");
        let settings = &config.settings;
        assert_eq!(settings.nudge_growth_tokens, 8_000);
        assert_eq!(settings.min_growth_floor, 8_000);
        assert_eq!(settings.min_growth_ratio, Ratio::new(45, 100));
        assert_eq!(settings.tier_nudge_tokens.t1, 8_000);
        assert_eq!(settings.tier_nudge_tokens.t2, 8_000);
        assert_eq!(settings.tier_nudge_tokens.t3, 20_000);
        assert_eq!(settings.max_context_pressure, Ratio::new(75, 100));
        assert_eq!(settings.min_pressure_benefit_tokens, 5_000);
        assert_eq!(settings.min_pressure_benefit_ratio, Ratio::new(1, 100));
        assert_eq!(settings.selection.keep_recent, 3);
        assert_eq!(settings.selection.min_covered, 2);
        assert_eq!(settings.selection.min_release, 0);

        let limits = &config.limits;
        assert_eq!(limits.protected_recent_tokens, 20_000);
        assert_eq!(limits.protected_min_rows, 4);
        assert_eq!(limits.summary_prompt_chars, 120_000);
        assert_eq!(limits.summary_row_chars, 40_000);
        assert_eq!(limits.span_target_tokens, 0);
        assert_eq!(limits.wide_merge_width, 1);
        assert_eq!(limits.summary_max_tokens, 4_000);
        assert_eq!(limits.summary_input_share, Ratio::new(75, 100));
        assert_eq!(limits.summariser_input_tokens, 200_000);
        assert_eq!(limits.digest_max_tokens, 2_000);
        assert_eq!(limits.digest_text_chars, 4_000);
        assert_eq!(limits.digest_reasoning_chars, 2_000);
        assert_eq!(limits.digest_tool_input_chars, 2_000);
        assert_eq!(limits.digest_tool_head_chars, 1_200);
        assert_eq!(limits.digest_tool_tail_chars, 600);
        assert_eq!(limits.max_folds_per_turn, 8);
        assert_eq!(limits.turn_work_budget_ms, 90_000);
        assert_eq!(limits.summariser_timeout_ms, 120_000);
        assert_eq!(limits.daemon_request_timeout_ms, 120_000);
        assert_eq!(limits.output_reserve_floor, 8_192);
        assert_eq!(limits.output_floor_tokens, 1_024);
        assert_eq!(limits.admission_margin, 2_048);
        assert_eq!(limits.estimator_prior_tokens_per_char, Ratio::new(3125, 10_000));
        assert_eq!(limits.estimator_safety_factor, Ratio::new(105, 100));
        assert_eq!(limits.overflow_step, Ratio::new(11, 10));
        assert_eq!(limits.max_consecutive_overflows, 3);
        assert_eq!(limits.size_gate, SizeGate::Estimate);
        assert_eq!(limits.expand_max_tokens, 8_000);

        assert_eq!(config.models.len(), 2, "the file names both models it declares");
        let openai = &config.models["openai/gpt-5.1"];
        assert_eq!(openai.kind, ModelKind::Unbounded);
        assert_eq!(openai.framing_bytes, 0);
        assert!(!openai.derivation.is_empty(), "an unbounded model states why");
        let anthropic = &config.models["anthropic/claude-opus-4-6"];
        assert_eq!(anthropic.kind, ModelKind::Validated);
        assert_eq!(anthropic.framing_bytes, 16);
    }

    #[test]
    fn a_decimal_is_read_as_the_fraction_it_states() {
        // Reading through f64 would land beside these; the kernel compares exactly.
        assert_eq!(Ratio::new(45, 100).numerator(), 9);
        assert_eq!(Ratio::new(45, 100).denominator(), 20);
        let mut value = shipped();
        value["estimator_prior_tokens_per_char"] = serde_json::json!(0.3125);
        let config = read_value(&value).expect("0.3125 is a rate");
        assert_eq!(config.limits.estimator_prior_tokens_per_char, Ratio::new(5, 16));
        assert_eq!(config.limits.estimator_prior_tokens_per_char.numerator(), 5);
        assert_eq!(config.limits.estimator_prior_tokens_per_char.denominator(), 16);

        value["overflow_step"] = serde_json::json!(1.1);
        let config = read_value(&value).expect("1.1 is a step");
        assert_eq!(config.limits.overflow_step, Ratio::new(11, 10));

        // An exponent is the same number written another way.
        value["max_context_pressure"] = serde_json::from_str("7.5e-1").expect("a number");
        let config = read_value(&value).expect("7.5e-1 is 0.75");
        assert_eq!(config.settings.max_context_pressure, Ratio::new(3, 4));
    }

    #[test]
    fn a_decimal_longer_than_a_double_keeps_every_digit() {
        // Eighteen significant digits — one more than an f64 round-trip survives.
        // The shortest double for this literal is `0.12345678901234568`, so a
        // reader that went through `f64` would land on ...4568/1e17. The literal is
        // 123456789012345678/10^18, which reduces to 61728394506172839/5e17. This
        // test is what makes the doc claim on `Exact` true rather than aspirational:
        // it fails if `serde_json` loses `arbitrary_precision` and
        // `Number::to_string()` starts printing the shortest double instead of the
        // bytes the file wrote.
        let mut value = shipped();
        value["estimator_prior_tokens_per_char"] =
            serde_json::from_str("0.123456789012345678").expect("a number");
        let config = read_value(&value).expect("a long decimal is still a rate");
        let share = config.limits.estimator_prior_tokens_per_char;
        assert_eq!(share.numerator(), 61_728_394_506_172_839);
        assert_eq!(share.denominator(), 500_000_000_000_000_000);
        assert_ne!(
            share,
            Ratio::new(12_345_678_901_234_568, 100_000_000_000_000_000),
            "an f64 would have kept only the shortest representation"
        );
    }

    #[test]
    fn every_field_the_file_states_is_required() {
        for name in ROOT_KEYS {
            let mut value = shipped();
            value
                .as_object_mut()
                .expect("an object")
                .remove(name);
            let error = read_value(&value)
                .expect_err(&format!("a file without `{name}` must be refused"));
            assert!(
                error.contains(name),
                "the refusal for `{name}` names the field: {error}"
            );
            assert!(
                error.contains("required"),
                "the refusal for `{name}` says it is missing: {error}"
            );
        }
    }

    #[test]
    fn an_unsupported_version_is_refused_before_unknown_fields() {
        let mut value = shipped();
        value["version"] = serde_json::json!(4);
        value["bogus"] = serde_json::json!(1);
        let error = read_value(&value).expect_err("unsupported version is refused");
        assert_eq!(
            error, "version 4 is not supported; this build reads version 3",
            "version is checked before unknown fields"
        );
    }

    #[test]
    fn an_unknown_field_is_refused_because_it_would_silently_do_nothing() {
        for name in ["bogus", "settings", "budget", "summary_max_token"] {
            let mut value = shipped();
            value[name] = serde_json::json!(1);
            let error = read_value(&value).expect_err("an unknown field is refused");
            assert!(
                error.contains(&format!("unknown field `{name}`")),
                "the refusal names the field: {error}"
            );
            assert!(
                error.contains("version 3 reads"),
                "and says what this version does read: {error}"
            );
        }
    }

    #[test]
    fn a_non_finite_number_is_refused_by_name() {
        let mut value = shipped();
        value["estimator_safety_factor"] = serde_json::from_str("1e999").expect("a literal");
        let error = read_value(&value).expect_err("a non-finite factor is refused");
        assert_eq!(
            error, "`settings.estimator_safety_factor` must be a finite number",
            "the refusal names the field rather than the document"
        );

        let mut value = shipped();
        value["leaf_bound_divisor"] = serde_json::from_str("1e999").expect("a literal");
        let error = read_value(&value).expect_err("a non-finite divisor is refused");
        assert_eq!(error, "`settings.leaf_bound_divisor` must be a whole number");
    }

    #[test]
    fn a_zero_divisor_is_refused_rather_than_panicking() {
        let mut value = shipped();
        value["leaf_bound_divisor"] = serde_json::json!(0);
        let error = read_value(&value).expect_err("a zero divisor is refused");
        assert_eq!(error, "`settings.leaf_bound_divisor` must be at least 1");

        value["leaf_bound_divisor"] = serde_json::json!(4);
        value["rollup_bound_divisor"] = serde_json::json!(0);
        let error = read_value(&value).expect_err("a zero divisor is refused");
        assert_eq!(error, "`settings.rollup_bound_divisor` must be at least 1");
    }

    #[test]
    fn a_negative_divisor_is_refused() {
        let mut value = shipped();
        value["rollup_bound_divisor"] = serde_json::json!(-3);
        let error = read_value(&value).expect_err("a negative divisor is refused");
        assert_eq!(error, "`settings.rollup_bound_divisor` must be at least 1");
    }

    #[test]
    fn a_share_above_the_whole_is_refused() {
        let mut value = shipped();
        value["max_context_pressure"] = serde_json::json!(1.5);
        let error = read_value(&value).expect_err("a share above one is refused");
        assert!(
            error.contains("is a share of a whole"),
            "the refusal says what a share is: {error}"
        );

        value["max_context_pressure"] = serde_json::json!(0.75);
        value["summary_input_share"] = serde_json::json!(1.01);
        let error = read_value(&value).expect_err("a share above one is refused");
        assert!(error.contains("settings.summary_input_share"));

        value["summary_input_share"] = serde_json::json!(0.75);
        value["max_context_pressure"] = serde_json::json!(0);
        let error = read_value(&value).expect_err("a zero pressure band is refused");
        assert!(error.contains("is a share of a whole"));
    }

    #[test]
    fn a_step_that_does_not_escalate_is_refused() {
        let mut value = shipped();
        value["overflow_step"] = serde_json::json!(1);
        let error = read_value(&value).expect_err("a step of one is refused");
        assert!(
            error.contains("must be greater than one"),
            "the refusal says why: {error}"
        );
    }

    #[test]
    fn a_share_is_refused_when_it_is_not_a_number() {
        let mut value = shipped();
        value["max_context_pressure"] = serde_json::json!("0.2");
        let error = read_value(&value).expect_err("a share written as a string is refused");
        assert_eq!(error, "`settings.max_context_pressure` must be a finite number");
    }

    #[test]
    fn the_size_gate_is_one_of_two_words() {
        let mut value = shipped();
        value["size_gate"] = serde_json::json!("upper_bound");
        let config = read_value(&value).expect("the stronger gate is a stated policy");
        assert_eq!(config.limits.size_gate, SizeGate::UpperBound);

        value["size_gate"] = serde_json::json!("certain");
        let error = read_value(&value).expect_err("an invented gate is refused");
        assert_eq!(
            error, "`settings.size_gate` must be \"estimate\" or \"upper_bound\""
        );
    }

    #[test]
    fn the_shared_guidance_switch_names_one_of_two_placements() {
        let mut value = shipped();
        assert!(!read_value(&value).expect("the shipped file").limits.shared_guidance);

        value["shared_guidance"] = serde_json::json!(1);
        let config = read_value(&value).expect("the hoisted placement is a stated policy");
        assert!(config.limits.shared_guidance);

        for bad in [serde_json::json!(2), serde_json::json!(true), serde_json::json!("1")] {
            value["shared_guidance"] = bad;
            let error = read_value(&value).expect_err("an invented placement is refused");
            assert_eq!(error, "`settings.shared_guidance` must be 0 or 1");
        }
    }

    #[test]
    fn the_auto_compression_switch_defaults_off_and_names_two_values() {
        let mut value = shipped();
        assert!(
            !read_value(&value)
                .expect("the shipped file")
                .limits
                .auto_compression,
            "the shipped file states the summariser path: auto-compression is opt-in"
        );

        value["auto_compression"] = serde_json::json!(1);
        let config = read_value(&value).expect("the opt-in is a stated policy");
        assert!(config.limits.auto_compression);

        for bad in [serde_json::json!(2), serde_json::json!(true), serde_json::json!("1")] {
            value["auto_compression"] = bad;
            let error = read_value(&value).expect_err("an invented switch value is refused");
            assert_eq!(error, "`settings.auto_compression` must be 0 or 1");
        }
    }

    #[test]
    fn a_model_table_names_what_it_may_admit() {
        let mut value = shipped();
        value["models"]["openai/gpt-5.1"]["kind"] = serde_json::json!("certified");
        let error = read_value(&value).expect_err("an invented kind is refused");
        assert!(error.contains("must be one of bounded, validated, unbounded"), "{error}");

        value = shipped();
        value["models"]["openai/gpt-5.1"]["kind"] = serde_json::json!("bounded");
        value["models"]["openai/gpt-5.1"]["derivation"] = serde_json::json!("");
        let error = read_value(&value).expect_err("an unstated derivation is refused");
        assert!(error.contains("must be a non-empty string"), "{error}");

        value = shipped();
        value["models"]["gpt-5.1"] = serde_json::json!({
            "kind": "unbounded", "framing_bytes": 0, "derivation": "no provider in the key"
        });
        let error = read_value(&value).expect_err("a key without a provider is refused");
        assert!(error.contains("<provider>/<model>"), "{error}");

        value = shipped();
        value["models"] = serde_json::json!({});
        let error = read_value(&value).expect_err("an empty table is refused");
        assert_eq!(error, "`settings.models` must name at least one model");

        value = shipped();
        value["models"]["openai/gpt-5.1"]["framing_bytes"] = serde_json::json!(-1);
        let error = read_value(&value).expect_err("a negative framing cost is refused");
        assert!(error.contains("must not be negative"), "{error}");

        // Only the first slash separates: a provider id may itself be a path.
        value = shipped();
        value["models"]["openrouter/vendor/model"] = serde_json::json!({
            "kind": "validated", "framing_bytes": 8, "derivation": "captured, not counted"
        });
        read_value(&value).expect("a nested provider id is a legal key");
    }

    #[test]
    fn a_value_of_the_wrong_shape_is_refused_rather_than_defaulted() {
        let mut value = shipped();
        value["leaf_bound_divisor"] = serde_json::json!("4");
        let error = read_value(&value).expect_err("a string divisor is refused");
        assert_eq!(error, "`settings.leaf_bound_divisor` must be a whole number");

        value = shipped();
        value["leaf_bound_divisor"] = serde_json::json!(4.5);
        let error = read_value(&value).expect_err("a fractional divisor is refused");
        assert_eq!(error, "`settings.leaf_bound_divisor` must be a whole number");
    }

    #[test]
    fn a_file_that_is_not_an_object_is_refused() {
        let error = parse("[]").expect_err("an array is not a policy");
        assert_eq!(error, "`settings` must be an object");
        let error = parse("\"policy\"").expect_err("a string is not a policy");
        assert_eq!(error, "`settings` must be an object");
    }

    #[test]
    fn a_version_that_is_absent_or_invented_is_refused() {
        let mut value = shipped();
        value.as_object_mut().expect("an object").remove("version");
        let error = read_value(&value).expect_err("a version is required");
        assert_eq!(error, "`settings.version` is required; version 3 has no defaults");

        value = shipped();
        value["version"] = serde_json::json!(4);
        let error = read_value(&value).expect_err("version 3 is not this build");
        assert_eq!(error, "version 4 is not supported; this build reads version 3");
    }

    /// The default profile the daemon ships as its default, read as a daemon reads it.
    const DEFAULT_PROFILE: &str = include_str!("../profiles/default.json");

    #[test]
    fn the_pressure_profile_keeps_today_behaviour_with_the_new_triggers_off() {
        let config = parse(SHIPPED).expect("the pressure profile loads");
        let limits = &config.limits;
        assert!(!limits.detached_folds);
        assert!(!limits.fold_tail_down);
        assert!(!limits.settle_wait);
        assert_eq!(limits.settle_wait_step_tokens, 12_000);
        assert_eq!(limits.fold_range_tokens, 0);
        assert_eq!(limits.fold_keep_tail_tokens, 0);
        assert_eq!(limits.fold_target_tokens, 0);
        assert_eq!(limits.fold_output_floor_tokens, 12_000);
        assert_eq!(limits.tier_mass_share, Ratio::ZERO);
    }

    #[test]
    fn the_default_profile_carries_the_baseline_numbers() {
        let config = parse(DEFAULT_PROFILE).expect("the default profile loads");
        let limits = &config.limits;
        assert!(limits.detached_folds);
        assert!(!limits.fold_tail_down);
        assert!(!limits.settle_wait);
        assert_eq!(limits.settle_wait_step_tokens, 12_000);
        assert_eq!(limits.fold_range_tokens, 45_000);
        assert_eq!(limits.fold_keep_tail_tokens, 8_000);
        assert_eq!(limits.fold_target_tokens, 2_000);
        assert_eq!(limits.fold_output_floor_tokens, 12_000);
        assert_eq!(limits.tier_mass_share, Ratio::new(35, 100));
        assert!(
            limits.summary_max_tokens >= 4_000,
            "a 2,000-token summary plus its Constraints section must not be refused"
        );
    }

    #[test]
    fn the_detached_fold_switch_names_two_values() {
        let mut value = shipped();
        value["detached_folds"] = serde_json::json!(1);
        assert!(read_value(&value).expect("the switch is on").limits.detached_folds);

        for bad in [serde_json::json!(2), serde_json::json!(true), serde_json::json!("1")] {
            value["detached_folds"] = bad;
            let error = read_value(&value).expect_err("an invented switch value is refused");
            assert_eq!(error, "`settings.detached_folds` must be 0 or 1");
        }
    }

    #[test]
    fn the_tail_down_and_settle_wait_switches_name_two_values() {
        let mut value = shipped();
        value["fold_tail_down"] = serde_json::json!(1);
        value["settle_wait"] = serde_json::json!(1);
        let config = read_value(&value).expect("both switches are on");
        assert!(config.limits.fold_tail_down);
        assert!(config.limits.settle_wait);

        for name in ["fold_tail_down", "settle_wait"] {
            for bad in [serde_json::json!(2), serde_json::json!(true), serde_json::json!("1")] {
                value[name] = bad;
                let error = read_value(&value).expect_err("an invented switch value is refused");
                assert_eq!(error, format!("`settings.{name}` must be 0 or 1"));
            }
            value[name] = serde_json::json!(1);
        }
    }

    #[test]
    fn a_range_trigger_without_a_writing_target_is_refused() {
        let mut value = shipped();
        value["fold_range_tokens"] = serde_json::json!(20_000);
        let error = read_value(&value).expect_err("a range with no target is refused");
        assert!(error.contains("fold_target_tokens"), "the refusal names the pair: {error}");

        value["fold_target_tokens"] = serde_json::json!(2_000);
        read_value(&value).expect("a range with a target is accepted");
    }

    #[test]
    fn the_fold_counts_are_bounded_as_stated() {
        let mut value = shipped();
        value["fold_output_floor_tokens"] = serde_json::json!(0);
        let error = read_value(&value).expect_err("a zero output floor is refused");
        assert_eq!(error, "`settings.fold_output_floor_tokens` must be at least 1");

        value = shipped();
        value["fold_keep_tail_tokens"] = serde_json::json!(-1);
        let error = read_value(&value).expect_err("a negative tail is refused");
        assert_eq!(error, "`settings.fold_keep_tail_tokens` must not be negative");
    }

    #[test]
    fn the_tier_mass_share_runs_from_zero_to_one_inclusive() {
        let mut value = shipped();
        value["tier_mass_share"] = serde_json::json!(1);
        let config = read_value(&value).expect("one is a share of the whole");
        assert_eq!(config.limits.tier_mass_share, Ratio::ONE);

        value["tier_mass_share"] = serde_json::json!(1.5);
        let error = read_value(&value).expect_err("a share above one is refused");
        assert_eq!(error, "`settings.tier_mass_share` is a share: at least zero and at most one");

        value["tier_mass_share"] = serde_json::json!(-0.1);
        let error = read_value(&value).expect_err("a negative share is refused");
        assert_eq!(error, "`settings.tier_mass_share` is a share: at least zero and at most one");
    }
}

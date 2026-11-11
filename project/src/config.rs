//! The versioned settings file the daemon reads once, before it accepts a request.
//!
//! `acp_txn::settings` deliberately has no parser, no configuration file, no named
//! profile and no `Settings::default()`: the numbers belong to the host that runs
//! the adapter, and nothing in the kernel reads them. This module is that host's
//! half — a JSON file whose every field is stated explicitly. Nothing here
//! supplies a value for a field the file omits, and there is no branded profile:
//! a file either states the whole policy or it is refused, so a half-edited file
//! cannot quietly run on numbers nobody chose.
//!
//! Three numbers are the adapter's own and have no counterpart in the generic
//! settings — the divisor that turns the working window into the largest summary a
//! fold may ask for, the divisor that turns it into the largest a merge may ask
//! for, and the number of standing blocks above which merging comes first. They
//! sit beside `settings`, not inside it, because they bound what this daemon asks
//! a model to write, not what the kernel decides. They are divisors rather than
//! absolute token counts so a bound keeps scaling with the window the request is
//! held to: the shipped behaviour is `max(limit, replaced) / 4` for a fold and
//! `limit / 3` for a merge, and those are exactly what a file stating `4` and `3`
//! asks for again.

use std::path::Path;

use acp_txn::selection::SelectionPolicy;
use acp_txn::settings::{Ratio, Settings, TierShares, TierThresholds};

/// The only file layout this build reads. A file that says anything else is
/// refused rather than interpreted: a later version may mean something different
/// by the same key, and guessing is how a policy silently changes meaning.
pub const VERSION: u64 = 1;

/// A complete, validated policy for one daemon.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Config {
    pub settings: Settings,
    /// `max(limit, replaced) / leaf_bound_divisor` bounds a fold's summary.
    pub leaf_bound_divisor: u64,
    /// `limit / rollup_bound_divisor` bounds a merge's summary, and is the size at
    /// which a standing block is called oversized — the two are the same number on
    /// purpose, or a merge would keep creating the block the splitter takes apart.
    pub rollup_bound_divisor: u64,
    /// Standing blocks at which a merge is preferred to a fold.
    pub frontier_cap: usize,
}

/// Read and validate the file at `path`.
pub fn load(path: &Path) -> Result<Config, String> {
    let text = std::fs::read_to_string(path)
        .map_err(|error| format!("settings file {} cannot be read: {error}", path.display()))?;
    parse(&text)
        .map_err(|detail| format!("settings file {} is not usable: {detail}", path.display()))
}

/// Validate the text of a settings file.
///
/// Every message names the field it is about, in the file's own terms, so a
/// refusal says what to edit rather than only that something is wrong.
pub fn parse(text: &str) -> Result<Config, String> {
    let value: serde_json::Value =
        serde_json::from_str(text).map_err(|error| format!("not JSON: {error}"))?;
    let object = object(&value, "the file")?;
    only(object, "the file", &["version", "leaf_bound_divisor", "rollup_bound_divisor", "frontier_cap", "settings"])?;
    let version = count(object, "version")?;
    if version != VERSION {
        return Err(format!(
            "version {version} is not supported; this build reads version {VERSION}"
        ));
    }
    Ok(Config {
        leaf_bound_divisor: positive(object, "leaf_bound_divisor")?,
        rollup_bound_divisor: positive(object, "rollup_bound_divisor")?,
        frontier_cap: usize_of(positive(object, "frontier_cap")?, "frontier_cap")?,
        settings: read_settings(field(object, "settings")?)?,
    })
}

/// The complete `acp_txn::settings::Settings` the file states.
fn read_settings(value: &serde_json::Value) -> Result<Settings, String> {
    let object = object(value, "settings")?;
    only(
        object,
        "settings",
        &[
            "nudge_growth_tokens",
            "min_growth_floor",
            "min_growth_ratio",
            "tier_nudge_tokens",
            "tier_mass_share",
            "max_context_pressure",
            "min_pressure_benefit_tokens",
            "min_pressure_benefit_ratio",
            "selection",
        ],
    )?;
    Ok(Settings {
        nudge_growth_tokens: count(object, "settings.nudge_growth_tokens")?,
        min_growth_floor: count(object, "settings.min_growth_floor")?,
        min_growth_ratio: ratio(object, "settings.min_growth_ratio")?,
        tier_nudge_tokens: tier_thresholds(object)?,
        tier_mass_share: tier_shares(object)?,
        // A pressure band of zero would ask for the whole projection to be
        // folded before anything is shown, and it would zero the token budget the
        // rest of the daemon works from, so it is not a policy this build reads.
        max_context_pressure: share(object, "settings.max_context_pressure")?,
        min_pressure_benefit_tokens: count(object, "settings.min_pressure_benefit_tokens")?,
        min_pressure_benefit_ratio: share(object, "settings.min_pressure_benefit_ratio")?,
        selection: selection(object)?,
    })
}

fn tier_thresholds(fields: &Object) -> Result<TierThresholds, String> {
    let inner = object(
        field(fields, "settings.tier_nudge_tokens")?,
        "settings.tier_nudge_tokens",
    )?;
    only(inner, "settings.tier_nudge_tokens", &["t1", "t2", "t3"])?;
    Ok(TierThresholds {
        t1: count(inner, "settings.tier_nudge_tokens.t1")?,
        t2: count(inner, "settings.tier_nudge_tokens.t2")?,
        t3: count(inner, "settings.tier_nudge_tokens.t3")?,
    })
}

fn tier_shares(fields: &Object) -> Result<TierShares, String> {
    let inner = object(
        field(fields, "settings.tier_mass_share")?,
        "settings.tier_mass_share",
    )?;
    only(inner, "settings.tier_mass_share", &["t2", "t3"])?;
    Ok(TierShares {
        t2: optional_share(inner, "settings.tier_mass_share.t2")?,
        t3: optional_share(inner, "settings.tier_mass_share.t3")?,
    })
}

fn selection(fields: &Object) -> Result<SelectionPolicy, String> {
    let inner = object(field(fields, "settings.selection")?, "settings.selection")?;
    only(
        inner,
        "settings.selection",
        &["keep_recent", "min_covered", "min_release"],
    )?;
    let keep_recent = usize_of(
        count(inner, "settings.selection.keep_recent")?,
        "settings.selection.keep_recent",
    )?;
    let min_covered = usize_of(
        count(inner, "settings.selection.min_covered")?,
        "settings.selection.min_covered",
    )?;
    // Two is the floor this daemon already applies: the tail is what the request
    // is about (`payload_exchange` refuses the last two rows outright), and a span
    // of one row releases nothing. Stating less is a file that would ask the
    // daemon to do something it refuses anyway, so it is refused here instead.
    if keep_recent < 2 {
        return Err(
            "`settings.selection.keep_recent` must be at least 2: the last rows are what the request is about"
                .to_string(),
        );
    }
    if min_covered < 2 {
        return Err(
            "`settings.selection.min_covered` must be at least 2: a one-row span releases nothing"
                .to_string(),
        );
    }
    Ok(SelectionPolicy {
        keep_recent,
        min_covered,
        min_release: count(inner, "settings.selection.min_release")?,
    })
}

type Object = serde_json::Map<String, serde_json::Value>;

/// The key a dotted path names.
fn key(at: &str) -> &str {
    at.rsplit('.').next().unwrap_or(at)
}

fn object<'a>(value: &'a serde_json::Value, at: &str) -> Result<&'a Object, String> {
    value
        .as_object()
        .ok_or_else(|| format!("`{at}` must be an object"))
}

/// Refuse a key this version does not read: a misspelt field is a policy the
/// caller believes is in effect and is not.
fn only(object: &Object, at: &str, known: &[&str]) -> Result<(), String> {
    for name in object.keys() {
        if !known.contains(&name.as_str()) {
            return Err(format!(
                "unknown field `{}` in `{at}`; version {VERSION} reads {known:?}",
                if at == "the file" || at.is_empty() {
                    name.to_string()
                } else {
                    format!("{at}.{name}")
                }
            ));
        }
    }
    Ok(())
}

fn field<'a>(object: &'a Object, at: &str) -> Result<&'a serde_json::Value, String> {
    object.get(key(at)).ok_or_else(|| format!("no `{at}`"))
}

fn count(object: &Object, at: &str) -> Result<u64, String> {
    match object.get(key(at)) {
        None => Err(format!("no `{at}`")),
        Some(value) => value
            .as_u64()
            .ok_or_else(|| format!("`{at}` must be a whole number of tokens")),
    }
}

fn positive(object: &Object, at: &str) -> Result<u64, String> {
    let value = count(object, at)?;
    if value == 0 {
        return Err(format!("`{at}` must be greater than zero"));
    }
    Ok(value)
}

fn usize_of(value: u64, at: &str) -> Result<usize, String> {
    usize::try_from(value).map_err(|_| format!("`{at}` does not fit this machine: {value}"))
}

fn ratio(fields: &Object, at: &str) -> Result<Ratio, String> {
    let inner = object(field(fields, at)?, at)?;
    only(inner, at, &["numerator", "denominator"])?;
    let numerator = count(inner, &format!("{at}.numerator"))?;
    let denominator = count(inner, &format!("{at}.denominator"))?;
    // Checked before the value is built: `Ratio::new` panics on a zero
    // denominator, and a file is not allowed to take the daemon down.
    if denominator == 0 {
        return Err(format!("`{at}` needs a non-zero denominator"));
    }
    Ok(Ratio::new(numerator, denominator))
}

fn share(object: &Object, at: &str) -> Result<Ratio, String> {
    let ratio = ratio(object, at)?;
    if ratio.numerator() > ratio.denominator() {
        return Err(format!(
            "`{at}` is a share of a whole and cannot exceed it"
        ));
    }
    if ratio.numerator() == 0 && at == "settings.max_context_pressure" {
        return Err(format!("`{at}` must be greater than zero"));
    }
    Ok(ratio)
}

fn optional_share(object: &Object, at: &str) -> Result<Option<Ratio>, String> {
    match object.get(key(at)) {
        None => Err(format!("no `{at}`; state a share or null")),
        Some(value) if value.is_null() => Ok(None),
        Some(_) => Ok(Some(share(object, at)?)),
    }
}

#[cfg(test)]
mod config_tests {
    use super::*;

    /// Wholly synthetic numbers: nothing here is a host's tuned policy, and the
    /// values are shaped to make each field distinguishable from every other one.
    const EXPLICIT: &str = r#"{
        "version": 1,
        "leaf_bound_divisor": 5,
        "rollup_bound_divisor": 3,
        "frontier_cap": 3,
        "settings": {
            "nudge_growth_tokens": 10000,
            "min_growth_floor": 4000,
            "min_growth_ratio": {"numerator": 1, "denominator": 2},
            "tier_nudge_tokens": {"t1": 9000, "t2": 12000, "t3": 20000},
            "tier_mass_share": {"t2": {"numerator": 1, "denominator": 10}, "t3": null},
            "max_context_pressure": {"numerator": 2, "denominator": 5},
            "min_pressure_benefit_tokens": 3000,
            "min_pressure_benefit_ratio": {"numerator": 1, "denominator": 20},
            "selection": {"keep_recent": 3, "min_covered": 2, "min_release": 500}
        }
    }"#;

    fn parsed() -> Config {
        parse(EXPLICIT).expect("the explicit fixture is a complete policy")
    }

    fn without(path: &[&str]) -> String {
        let mut value: serde_json::Value = serde_json::from_str(EXPLICIT).unwrap();
        let mut cursor = &mut value;
        for step in &path[..path.len() - 1] {
            cursor = cursor.get_mut(*step).unwrap();
        }
        let object = cursor.as_object_mut().unwrap();
        object.remove(path[path.len() - 1]);
        value.to_string()
    }

    #[test]
    fn a_complete_file_is_read_field_by_field() {
        let config = parsed();
        assert_eq!(config.leaf_bound_divisor, 5);
        assert_eq!(config.rollup_bound_divisor, 3);
        assert_eq!(config.frontier_cap, 3);
        assert_eq!(config.settings.nudge_growth_tokens, 10_000);
        assert_eq!(config.settings.min_growth_floor, 4_000);
        assert_eq!(config.settings.min_growth_ratio, Ratio::new(1, 2));
        assert_eq!(
            config.settings.tier_nudge_tokens,
            TierThresholds { t1: 9_000, t2: 12_000, t3: 20_000 }
        );
        assert_eq!(config.settings.tier_mass_share.t2, Some(Ratio::new(1, 10)));
        assert_eq!(config.settings.tier_mass_share.t3, None);
        assert_eq!(config.settings.max_context_pressure, Ratio::new(2, 5));
        assert_eq!(config.settings.min_pressure_benefit_tokens, 3_000);
        assert_eq!(
            config.settings.min_pressure_benefit_ratio,
            Ratio::new(1, 20)
        );
        assert_eq!(config.settings.selection.keep_recent, 3);
        assert_eq!(config.settings.selection.min_covered, 2);
        assert_eq!(config.settings.selection.min_release, 500);
    }

    #[test]
    fn every_field_the_file_states_is_required() {
        let paths: &[&[&str]] = &[
            &["version"],
            &["leaf_bound_divisor"],
            &["rollup_bound_divisor"],
            &["frontier_cap"],
            &["settings", "nudge_growth_tokens"],
            &["settings", "min_growth_floor"],
            &["settings", "min_growth_ratio"],
            &["settings", "min_growth_ratio", "numerator"],
            &["settings", "min_growth_ratio", "denominator"],
            &["settings", "tier_nudge_tokens", "t1"],
            &["settings", "tier_nudge_tokens", "t2"],
            &["settings", "tier_nudge_tokens", "t3"],
            &["settings", "tier_mass_share", "t2"],
            &["settings", "tier_mass_share", "t3"],
            &["settings", "max_context_pressure"],
            &["settings", "min_pressure_benefit_tokens"],
            &["settings", "min_pressure_benefit_ratio"],
            &["settings", "selection", "keep_recent"],
            &["settings", "selection", "min_covered"],
            &["settings", "selection", "min_release"],
        ];
        for path in paths {
            let text = without(path);
            let error = parse(&text).expect_err(&format!("{} was not required", path.join(".")));
            let named = path[path.len() - 1];
            assert!(
                error.contains(named),
                "the refusal for {} does not name the field: {error}",
                path.join(".")
            );
        }
    }

    #[test]
    fn a_missing_settings_object_is_refused_in_its_own_terms() {
        let error = parse(&without(&["settings"])).unwrap_err();
        assert_eq!(error, "no `settings`");
    }

    #[test]
    fn an_unsupported_version_is_refused_with_the_version_it_found() {
        let text = EXPLICIT.replace("\"version\": 1", "\"version\": 7");
        let error = parse(&text).unwrap_err();
        assert_eq!(
            error,
            "version 7 is not supported; this build reads version 1"
        );
    }

    #[test]
    fn a_zero_denominator_is_refused_rather_than_panicking() {
        let text = EXPLICIT.replace(
            "\"min_growth_ratio\": {\"numerator\": 1, \"denominator\": 2}",
            "\"min_growth_ratio\": {\"numerator\": 1, \"denominator\": 0}",
        );
        let error = parse(&text).unwrap_err();
        assert_eq!(error, "`settings.min_growth_ratio` needs a non-zero denominator");
    }

    #[test]
    fn a_share_above_the_whole_is_refused() {
        let text = EXPLICIT.replace(
            "\"max_context_pressure\": {\"numerator\": 2, \"denominator\": 5}",
            "\"max_context_pressure\": {\"numerator\": 6, \"denominator\": 5}",
        );
        assert_eq!(
            parse(&text).unwrap_err(),
            "`settings.max_context_pressure` is a share of a whole and cannot exceed it"
        );
    }

    #[test]
    fn a_pressure_band_of_zero_is_refused() {
        let text = EXPLICIT.replace(
            "\"max_context_pressure\": {\"numerator\": 2, \"denominator\": 5}",
            "\"max_context_pressure\": {\"numerator\": 0, \"denominator\": 5}",
        );
        assert_eq!(
            parse(&text).unwrap_err(),
            "`settings.max_context_pressure` must be greater than zero"
        );
    }

    #[test]
    fn a_zero_divisor_is_refused() {
        let text = EXPLICIT.replace("\"leaf_bound_divisor\": 5", "\"leaf_bound_divisor\": 0");
        assert_eq!(
            parse(&text).unwrap_err(),
            "`leaf_bound_divisor` must be greater than zero"
        );
        let text = EXPLICIT.replace("\"frontier_cap\": 3", "\"frontier_cap\": 0");
        assert_eq!(
            parse(&text).unwrap_err(),
            "`frontier_cap` must be greater than zero"
        );
    }

    #[test]
    fn a_selection_that_would_fold_the_tail_is_refused() {
        let text = EXPLICIT.replace("\"keep_recent\": 3", "\"keep_recent\": 1");
        assert_eq!(
            parse(&text).unwrap_err(),
            "`settings.selection.keep_recent` must be at least 2: the last rows are what the request is about"
        );
        let text = EXPLICIT.replace("\"min_covered\": 2", "\"min_covered\": 1");
        assert_eq!(
            parse(&text).unwrap_err(),
            "`settings.selection.min_covered` must be at least 2: a one-row span releases nothing"
        );
    }

    #[test]
    fn an_unknown_field_is_refused_because_it_would_silently_do_nothing() {
        let text = EXPLICIT.replace(
            "\"frontier_cap\": 3",
            "\"frontier_cap\": 3, \"frontier_cap_tokens\": 9",
        );
        let error = parse(&text).unwrap_err();
        assert!(
            error.contains("unknown field `frontier_cap_tokens`"),
            "unexpected refusal: {error}"
        );
        let text = EXPLICIT.replace(
            "\"min_growth_floor\": 4000",
            "\"min_growth_floor\": 4000, \"min_growth\": 1",
        );
        let error = parse(&text).unwrap_err();
        assert!(
            error.contains("unknown field `settings.min_growth`"),
            "unexpected refusal: {error}"
        );
    }

    #[test]
    fn a_value_of_the_wrong_shape_is_refused_rather_than_defaulted() {
        let text = EXPLICIT.replace("\"nudge_growth_tokens\": 10000", "\"nudge_growth_tokens\": -1");
        assert_eq!(
            parse(&text).unwrap_err(),
            "`settings.nudge_growth_tokens` must be a whole number of tokens"
        );
        let text = EXPLICIT.replace(
            "\"tier_nudge_tokens\": {\"t1\": 9000, \"t2\": 12000, \"t3\": 20000}",
            "\"tier_nudge_tokens\": {\"t1\": 9000, \"t2\": 12000, \"t4\": 20000}",
        );
        let error = parse(&text).unwrap_err();
        assert!(
            error.contains("unknown field `settings.tier_nudge_tokens.t4`"),
            "unexpected refusal: {error}"
        );
    }

    #[test]
    fn a_file_that_is_not_an_object_is_refused() {
        assert_eq!(parse("[]").unwrap_err(), "`the file` must be an object");
        let error = parse("{").unwrap_err();
        assert!(error.starts_with("not JSON: "), "unexpected refusal: {error}");
    }
}

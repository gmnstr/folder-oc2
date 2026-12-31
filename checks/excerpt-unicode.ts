// The `excerpt()` crash trigger: U+0130 ("İ") lowercases to two chars, so a
// char count taken over the lowered text overstates the match position in the
// original text and the old slice panicked (`İ` ×100 + "x", query "x").
//
// The behavioral proof is the Rust unit test
// `excerpt_survives_a_lowercase_expansion_before_the_match` in
// `project/src/main.rs` (run `cargo test`); this check pins the mechanism the
// fix relies on so it cannot silently regress to offset arithmetic:
//
// This is a source-text check: it pins the mechanism in the source without
// running the daemon. The behavioral half lives in the Rust unit test above.
//
// Run: bun checks/excerpt-unicode.ts
import { readFileSync } from "node:fs";

const source = readFileSync(`${import.meta.dir}/../project/src/main.rs`, "utf8");
const start = source.indexOf("fn excerpt(text: &str, needle: &str) -> String {");
const end = source.indexOf("\nfn render_content", start);
const body = start >= 0 && end > start ? source.slice(start, end) : "";

let failures = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) failures += 1;
}

check("excerpt() is present", body.length > 0);
check("it builds a per-char origin map from the original text", body.includes("origin.push(index)"));
check("match ends go through the origin map, not the lowered char count", body.includes("origin.get(last)"));
check("the window is clamped before slicing", body.includes("start.min(end)"));
check("the window slices the original chars with the ellipsis guards intact", body.includes("&chars[start..end]") && body.includes("if start > 0") && body.includes("if end < chars.len()"));
check("the match position is read back through the origin map (no raw lowered-offset indexing into the original chars)", body.includes("origin.push(index)") && body.includes("origin.get(first)") && body.includes("origin.get(last)") && body.includes("needle.chars().count()"));

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);

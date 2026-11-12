/**
 * WP13b — live capture oracle.
 *
 * Reads a WP1a capture directory (opencode 2.2.5 lab run) and checks, for every
 * captured context-hook invocation, that the provider body the host produced is
 * the body the hook array lowers to.
 *
 * Attribution is never guessed by filename order:
 *   - `hook-<tag>.jsonl` holds the hook payload (what the hook received) and the
 *     probe audit record (`finalMessages`, what the probe plugin returned);
 *   - `http-<tag>.jsonl` holds one `http.request` record per HTTP attempt with
 *     `seq`, `kind` (`primary` | `title`) and the sha256 of the body bytes;
 *   - `bodies/req-NNN.raw.json` is that body, keyed by `seq`.
 * A hook invocation is paired with the first `primary` request record that
 * follows it inside its own tag, and the pair is only accepted when the body
 * file's sha256 equals the record's `bodySha256`. Anything left unpaired is a
 * refusal (exit non-zero), except a tag whose request never reached a provider
 * (no `http-<tag>.jsonl`), which is reported as not-covered — an absent body is
 * not a pass.
 *
 * Two transforms are declared, not forgiven silently:
 *   T2 — the daemon repairs a call with no result by inserting
 *        `{role:"tool", tool_call_id, content:"Tool result missing"}`.
 *   T3 — the provider binding of the lowered array: system parts join with "\n",
 *        assistant tool calls become `tool_calls[].function.arguments` JSON
 *        strings, results become separate role:"tool" messages, media becomes
 *        `image_url`. `lower()` implements T3; a difference T3 and T2 do not
 *        explain is a finding, never a match.
 *
 * Usage:
 *   bun checks/oracle-live.ts --captures <dir>
 *   bun checks/oracle-live.ts --captures <dir> --emit-fixtures <dir>
 */

import { createHash } from "node:crypto"
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { canonical, validate, type Part, type RequestMessage } from "./oracle"

interface HookPayload {
  readonly tag: string
  readonly invocation: number
  readonly ts: number
  readonly sessionID: string
  readonly system: ReadonlyArray<Part>
  readonly maxTokens?: number
  readonly messages: ReadonlyArray<RequestMessage>
}

interface HookAudit {
  readonly invocation: number
  readonly finalMessages?: ReadonlyArray<RequestMessage>
}

interface HttpRecord {
  readonly seq: number
  readonly tag: string
  readonly kind: "title" | "primary"
  readonly ts: number
  readonly bodySha256?: string
}

interface WireMessage {
  readonly role: string
  readonly content: unknown
  readonly tool_calls?: unknown
  readonly tool_call_id?: string
}

interface Repair2 {
  readonly seq: number
  readonly at: number
  readonly id: string
}

interface LedgerEntry {
  readonly seq: number
  readonly at: string
  readonly roles: ReadonlyArray<string>
  readonly line: number
}

interface Pair {
  readonly tag: string
  readonly invocation: number
  readonly seq: number
  readonly kind: HttpRecord["kind"]
  readonly sessionID: string
  readonly maxTokens?: number
  /** The array the hook was handed, before the probe mutated it. R5/R6 compare
   * this with `request`; without it they would silently never run. */
  readonly pre: ReadonlyArray<RequestMessage>
  readonly request: ReadonlyArray<RequestMessage>
  readonly body: unknown
  readonly sha256: string
}

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex")

const canonicalText = (value: unknown): string => canonical(value)

const jsonl = async (file: string): Promise<unknown[]> => {
  const text = await readFile(file, "utf8")
  return text
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as unknown)
}

const asHook = (value: unknown): HookPayload | undefined => {
  if (typeof value !== "object" || value === null) return undefined
  const record = value as Record<string, unknown>
  if (!Array.isArray(record.messages) || typeof record.ts !== "number") return undefined
  if (!Array.isArray(record.system)) return undefined
  return {
    tag: String(record.tag ?? ""),
    invocation: Number(record.invocation ?? 0),
    ts: record.ts,
    sessionID: String(record.sessionID ?? ""),
    system: record.system as ReadonlyArray<Part>,
    maxTokens:
      typeof record.options === "object" && record.options !== null
        ? (record.options as Record<string, unknown>).maxTokens as number | undefined
        : undefined,
    messages: record.messages as ReadonlyArray<RequestMessage>,
  }
}

const asAudit = (value: unknown): HookAudit | undefined => {
  if (typeof value !== "object" || value === null) return undefined
  const record = value as Record<string, unknown>
  if (!Array.isArray(record.finalMessages)) return undefined
  return {
    invocation: Number(record.invocation ?? 0),
    finalMessages: record.finalMessages as ReadonlyArray<RequestMessage>,
  }
}

/** One `http-<tag>.jsonl` line. `kind` decides whether the body is a turn or the
 * host's own title request, so a value this reader does not know cannot be placed:
 * it is refused here, naming the tag and the request, rather than coerced to
 * `primary` and analysed as a turn body it never was. */
const asHttp = (value: unknown, tag: string): HttpRecord | undefined => {
  if (typeof value !== "object" || value === null) return undefined
  const record = value as Record<string, unknown>
  if (record.hook !== "http.request" || typeof record.seq !== "number") return undefined
  if (record.kind !== "title" && record.kind !== "primary") {
    throw new Error(
      `http-${tag} req-${String(record.seq).padStart(3, "0")}: the record's kind is ${JSON.stringify(record.kind ?? null)}, not "title" or "primary", so it cannot be paired as either; a malformed capture is refused rather than analysed as a primary body`,
    )
  }
  return {
    seq: record.seq,
    tag: String(record.tag ?? ""),
    kind: record.kind,
    ts: Number(record.ts ?? 0),
    bodySha256: typeof record.bodySha256 === "string" ? record.bodySha256 : undefined,
  }
}

const tags = async (directory: string): Promise<string[]> =>
  (await readdir(directory))
    .filter((name) => name.startsWith("hook-") && name.endsWith(".jsonl"))
    .map((name) => name.slice("hook-".length, -".jsonl".length))
    .sort()

/** Pair hook invocations with the primary bodies they produced, inside one tag. */
const pairTag = async (
  directory: string,
  tag: string,
): Promise<{ pairs: Pair[]; notCovered: string[]; orphans: string[] }> => {
  const hookRecords = await jsonl(path.join(directory, `hook-${tag}.jsonl`))
  const hooks = hookRecords.map(asHook).filter((hook): hook is HookPayload => hook !== undefined)
  const audits = new Map(
    hookRecords
      .map(asAudit)
      .filter((audit): audit is HookAudit => audit !== undefined)
      .map((audit) => [audit.invocation, audit]),
  )

  const httpFile = path.join(directory, `http-${tag}.jsonl`)
  const httpRecords = await readdir(directory)
    .then((names) => names.includes(`http-${tag}.jsonl`))
    .then(async (present) => (present ? (await jsonl(httpFile)).map((record) => asHttp(record, tag)) : []))
    .then((records) => records.filter((record): record is HttpRecord => record !== undefined))

  if (httpRecords.length === 0) {
    return {
      pairs: [],
      notCovered: hooks.map(
        (hook) =>
          `${tag} hook${hook.invocation}: no http record for this tag, so no provider body can be attributed to this invocation`,
      ),
      orphans: [],
    }
  }

  const primaries = httpRecords.filter((record) => record.kind === "primary").sort((a, b) => a.seq - b.seq)
  if (primaries.length === 0) {
    const titles = httpRecords.map((record) => record.seq)
    return {
      pairs: [],
      notCovered: hooks.map(
        (hook) =>
          `${tag} hook${hook.invocation}: no primary body was serialised for this turn (${tag} produced only title-kind requests ${titles.map((seq) => `req-${String(seq).padStart(3, "0")}`).join(", ")})`,
      ),
      orphans: [],
    }
  }

  const ordered = [...hooks].sort((a, b) => a.ts - b.ts)
  const pairs: Pair[] = []
  const orphans: string[] = []
  const used = new Set<number>()

  for (const hook of ordered) {
    const match = primaries.find((record) => !used.has(record.seq) && record.ts >= hook.ts)
    if (match === undefined) {
      orphans.push(`${tag} hook${hook.invocation}: no primary body follows this invocation`)
      continue
    }
    used.add(match.seq)
    const raw = await readFile(path.join(directory, "bodies", `req-${String(match.seq).padStart(3, "0")}.raw.json`), "utf8")
    const digest = sha256(raw)
    if (match.bodySha256 !== digest) {
      orphans.push(
        `${tag} hook${hook.invocation}: body req-${String(match.seq).padStart(3, "0")} sha256 ${digest.slice(0, 12)} does not match the http record ${String(match.bodySha256).slice(0, 12)}`,
      )
      continue
    }
    const audit = audits.get(hook.invocation)
    // A capture with `system: []` carries no system prompt at all, so the lowering
    // must have none either. Manufacturing an empty one would trip the oracle's own
    // R4 (a message with no parts) and refuse a legitimate capture.
    const system: RequestMessage[] =
      hook.system.length > 0 ? [{ role: "system", content: [...hook.system] }] : []
    const pre = [...system, ...hook.messages]
    pairs.push({
      tag,
      invocation: hook.invocation,
      seq: match.seq,
      kind: match.kind,
      sessionID: hook.sessionID,
      maxTokens: hook.maxTokens,
      pre,
      request: [...system, ...(audit?.finalMessages ?? hook.messages)],
      body: JSON.parse(raw) as unknown,
      sha256: digest,
    })
  }

  // A primary body nothing consumed is as unvalidated as a hook with no body: its
  // bytes were never checked against any lowering. The header promises anything
  // left unpaired is a refusal, so it must be reported, not silently attributed.
  for (const record of primaries) {
    if (used.has(record.seq)) continue
    orphans.push(
      `${tag} req-${String(record.seq).padStart(3, "0")}: primary body was served but no hook invocation consumed it`,
    )
  }

  const unconsumedTitles = httpRecords.filter((record) => record.kind === "title")
  const notCovered = unconsumedTitles.map(
    (record) =>
      `${tag} req-${String(record.seq).padStart(3, "0")}: title-kind body has no hook invocation (title prompts are not derived from the hook array)`,
  )

  return { pairs, notCovered, orphans }
}

const textOf = (parts: ReadonlyArray<Part>): string =>
  parts
    .filter((part) => part.type === "text")
    .map((part) => String(part.text ?? ""))
    .join("")

const wireResult = (result: unknown): string => {
  if (typeof result === "string") return result
  if (typeof result !== "object" || result === null) return JSON.stringify(result ?? "")
  const record = result as Record<string, unknown>
  if (record.type === "json") {
    return typeof record.value === "string" ? record.value : JSON.stringify(record.value ?? null)
  }
  return String(record.value ?? "")
}

/**
 * T3: the provider binding of the lowered array, as observed in the lab run.
 * System parts join with "\n"; a tool result becomes its own role:"tool" message
 * after the message that carried it; calls become OpenAI `tool_calls`; media
 * becomes `image_url` inside a content array.
 */
const lower = (messages: ReadonlyArray<RequestMessage>): WireMessage[] =>
  messages.flatMap((message) => {
    const parts = [...message.content]
    // A result lowers to its own `role:"tool"` message emitted after the message
    // that carried it (to-llm-message.ts:101-112, and the T3 contract above), so
    // the carrier is lowered from the remaining parts and the results follow it.
    // Splitting first is what keeps a carrier that also holds text, media or a
    // call from vanishing: returning the result messages alone drops the rest.
    const results = parts.filter((part) => part.type === "tool-result")
    const carried = parts.filter((part) => part.type !== "tool-result")
    const texts = carried.filter((part) => part.type === "text")
    const media = carried.filter((part) => part.type === "media")
    const calls = carried.filter((part) => part.type === "tool-call")

    const carrier: WireMessage[] = []
    // A message whose parts are all results has no carrier of its own (that is
    // the ordinary lowered tool row). Everything else keeps a carrier even when
    // it is empty, which is the shape the binding produces for, say, a
    // reasoning-only assistant turn.
    if (carried.length > 0 || results.length === 0) {
      if (message.role === "system") {
        carrier.push({ role: "system", content: texts.map((part) => String(part.text ?? "")).join("\n") })
      } else if (message.role === "assistant") {
        const content = texts.length === 0 ? null : textOf(texts)
        if (calls.length === 0) carrier.push({ role: "assistant", content })
        else
          carrier.push({
            role: "assistant",
            content,
            tool_calls: calls.map((part) => ({
              id: String(part.id ?? ""),
              type: "function",
              function: { name: String(part.name ?? ""), arguments: JSON.stringify(part.input ?? {}) },
            })),
          })
      } else if (media.length > 0) {
        carrier.push({
          role: message.role,
          content: [
            ...texts.map((part) => ({ type: "text", text: String(part.text ?? "") })),
            ...media.map((part) => {
              const source = ((part.media as Record<string, unknown> | undefined)?.source ?? {}) as Record<string, unknown>
              return {
                type: "image_url",
                image_url: { url: `data:${String(source.mediaType ?? "")};base64,${String(source.data ?? "")}` },
              }
            }),
          ],
        })
      } else {
        carrier.push({ role: message.role, content: textOf(texts) })
      }
    }

    return [
      ...carrier,
      ...results.map((part) => ({
        role: "tool",
        tool_call_id: String(part.id ?? ""),
        content: wireResult(part.result),
      })),
    ]
  })

/** Compare the T3 lowering with the body; T2 insertions are declared, nothing else is. */
const compareBody = (
  expected: ReadonlyArray<WireMessage>,
  actual: ReadonlyArray<WireMessage>,
  repairs: Repair2[],
  seq: number,
): string[] => {
  const findings: string[] = []
  const expectedToolIds = new Set(
    expected.filter((message) => message.role === "tool").map((message) => message.tool_call_id ?? ""),
  )
  let at = 0

  for (const message of actual) {
    const repaired =
      message.role === "tool" &&
      message.content === "Tool result missing" &&
      !expectedToolIds.has(message.tool_call_id ?? "")
    if (repaired) {
      repairs.push({ seq, at, id: message.tool_call_id ?? "" })
      at += 1
      continue
    }
    const counterpart = expected[at]
    if (counterpart === undefined) {
      findings.push(`req-${String(seq).padStart(3, "0")} messages[${at}]: body has ${canonicalText(message)}, lowering has nothing`)
      at += 1
      continue
    }
    if (canonicalText(counterpart) !== canonicalText(message)) {
      findings.push(
        `req-${String(seq).padStart(3, "0")} messages[${at}]: body has ${canonicalText(message)}, lowering has ${canonicalText(counterpart)}`,
      )
    }
    at += 1
  }

  if (at < expected.length) {
    findings.push(
      `req-${String(seq).padStart(3, "0")} messages[${at}]: body is missing ${canonicalText(expected.slice(at))}`,
    )
  }

  return findings
}

interface Result {
  readonly pairs: Pair[]
  readonly notCovered: string[]
  readonly orphans: string[]
  readonly verdicts: Map<string, ReturnType<typeof validate>>
  readonly repairs: Repair2[]
  readonly findings: string[]
  readonly ledger: Map<number, LedgerEntry>
}

/**
 * The run ledger records every request the fake provider served, in `seq` order,
 * with the wire roles it saw. It carries no tag — that is what `http-<tag>.jsonl`
 * is for — but it independently confirms that the body we attribute to a hook
 * invocation is the one the provider served.
 */
const loadLedger = async (directory: string): Promise<Map<number, LedgerEntry>> => {
  const lines = (await readFile(path.join(directory, "state", "ledger.jsonl"), "utf8"))
    .split("\n")
    .filter((line) => line.trim().length > 0)
  return new Map(
    lines.map((line, index) => {
      const record = JSON.parse(line) as Record<string, unknown>
      const seq = Number(record.seq)
      return [
        seq,
        {
          seq,
          at: String(record.at ?? ""),
          roles: Array.isArray(record.roles) ? record.roles.map(String) : [],
          line: index + 1,
        },
      ]
    }),
  )
}

const inspect = async (directory: string): Promise<Result> => {
  const all: Pair[] = []
  const notCovered: string[] = []
  const orphans: string[] = []

  for (const tag of await tags(directory)) {
    const paired = await pairTag(directory, tag)
    all.push(...paired.pairs)
    notCovered.push(...paired.notCovered)
    orphans.push(...paired.orphans)
  }

  const verdicts = new Map<string, ReturnType<typeof validate>>()
  const repairs: Repair2[] = []
  const findings: string[] = []
  const ledger = await loadLedger(directory)

  for (const pair of all) {
    const verdict = validate(pair.request, pair.pre)
    verdicts.set(`${pair.tag}#${pair.invocation}`, verdict)
    if (!verdict.valid) {
      findings.push(
        `${pair.tag} hook${pair.invocation} req-${String(pair.seq).padStart(3, "0")}: hook array is invalid — ${verdict.violations.map((violation) => `${violation.rule} [${violation.side}:${violation.message}] ${violation.detail}`).join("; ")}`,
      )
    }
    const body = (pair.body as Record<string, unknown> | undefined)?.messages
    if (!Array.isArray(body)) {
      findings.push(`${pair.tag} req-${String(pair.seq).padStart(3, "0")}: body has no messages array`)
      continue
    }
    findings.push(...compareBody(lower(pair.request), body as WireMessage[], repairs, pair.seq))

    const entry = ledger.get(pair.seq)
    if (entry === undefined) {
      findings.push(`req-${String(pair.seq).padStart(3, "0")}: no ledger line for a body we attributed to a hook invocation`)
    } else {
      const roles = (body as WireMessage[]).map((message) => message.role).join(",")
      if (entry.roles.join(",") !== roles) {
        findings.push(
          `req-${String(pair.seq).padStart(3, "0")}: ledger roles [${entry.roles.join(",")}] but the body has [${roles}]`,
        )
      }
    }
  }

  // Every body the provider served must be attributable to a tag, and every
  // ledger line must correspond to a body we attributed. Together these prove
  // that a tag with no wire body really produced none, instead of us skipping it.
  const attributed = new Set<number>()
  for (const name of await readdir(directory)) {
    if (!name.startsWith("http-") || !name.endsWith(".jsonl")) continue
    for (const record of (await jsonl(path.join(directory, name))).map((value) =>
      asHttp(value, name.slice("http-".length, -".jsonl".length)),
    )) {
      if (record !== undefined) attributed.add(record.seq)
    }
  }
  const bodySeqs = (await readdir(path.join(directory, "bodies")))
    .filter((name) => name.startsWith("req-") && name.endsWith(".raw.json"))
    .map((name) => Number(name.slice("req-".length, -".raw.json".length)))
  for (const seq of bodySeqs) {
    if (!attributed.has(seq)) {
      findings.push(`req-${String(seq).padStart(3, "0")}: a provider body exists but no http record attributes it to a tag`)
    }
  }
  for (const seq of attributed) {
    if (!ledger.has(seq)) {
      findings.push(`req-${String(seq).padStart(3, "0")}: an http record attributes a request the ledger does not list`)
    }
  }
  if (ledger.size !== attributed.size) {
    findings.push(`the ledger lists ${ledger.size} requests but ${attributed.size} were attributed to a tag`)
  }

  return { pairs: all, notCovered, orphans, verdicts, repairs, findings, ledger }
}

const emitFixtures = async (result: Result, directory: string, outDir: string): Promise<void> => {
  await mkdir(outDir, { recursive: true })
  const files: Array<{ name: string; sha256: string }> = []
  const ledgerUsed: Array<{ seq: number; line: number | null; at: string | null; fixture: string }> = []

  for (const pair of result.pairs) {
    const verdict = result.verdicts.get(`${pair.tag}#${pair.invocation}`)
    const repaired = (verdict?.repairs.length ?? 0) > 0 || result.repairs.some((repair) => repair.seq === pair.seq)
    const name = `${pair.tag}-inv${pair.invocation}-req${String(pair.seq).padStart(3, "0")}.json`
    const document = {
      tag: pair.tag,
      kind: pair.kind,
      sessionID: pair.sessionID,
      preProjection: pair.pre,
      messages: pair.request,
      maxTokens: pair.maxTokens,
      expected: { admission: "ok" },
      // The wire for this capture is the provider body in T3 form (content
      // strings, tool_calls, image_url), not a hook-shaped array; comparing it is
      // checks/oracle-live.ts's job. Naming the absence here keeps a bare
      // `checks/oracle.ts` run from reporting an unnamed not-covered.
      expectWire: "not-covered",
      ...(repaired ? { repair: true } : {}),
    }
    const text = `${JSON.stringify(document, null, 2)}\n`
    await writeFile(path.join(outDir, name), text)
    files.push({ name, sha256: sha256(text) })
    const entry = result.ledger.get(pair.seq)
    ledgerUsed.push({ seq: pair.seq, line: entry?.line ?? null, at: entry?.at ?? null, fixture: name })
  }

  const manifestText = await readFile(path.join(directory, "SHA256SUMS"), "utf8")
  // Title prompts are built by the host, not from the hook array, so a title body
  // has no hook invocation to compare against. Counting them here keeps the
  // coverage note honest when the capture set changes.
  const titled = new Set<number>()
  for (const name of await readdir(directory)) {
    if (!name.startsWith("http-") || !name.endsWith(".jsonl")) continue
    for (const record of (await jsonl(path.join(directory, name))).map((value) =>
      asHttp(value, name.slice("http-".length, -".jsonl".length)),
    )) {
      if (record?.kind === "title") titled.add(record.seq)
    }
  }
  const manifest = {
    generatedBy: "checks/oracle-live.ts",
    source: path.resolve(directory),
    sourceManifest: "SHA256SUMS",
    sourceSha256: sha256(manifestText),
    captureCount: files.length,
    coverage: `Partial by construction: the ${titled.size} title-kind bodies of the ${result.ledger.size} provider requests in this capture have no hook invocation behind them, so no hook-vs-wire comparison exists for them. They are excluded, not validated. Any claim that "every provider body was validated" must exclude those ${titled.size}; captureCount ${files.length} is the number of primary requests with a hook array, not full coverage of the capture.`,
    files,
    ledgerUsed,
    excluded: result.notCovered,
  }
  await writeFile(path.join(outDir, "MANIFEST.json"), `${JSON.stringify(manifest, null, 2)}\n`)
}

/** The admission vocabulary a fixture may state. `refused` is the decision word
 * the soak protocol uses for the same verdict (reports/soak-protocol.md:158
 * `decision: admitted|refused`); `ok` is the word the emitted fixtures already
 * carry. Nothing else is understood. */
const ADMISSIONS = ["ok", "refused"] as const
type Admission = (typeof ADMISSIONS)[number]

const isAdmission = (value: string | undefined): value is Admission =>
  value !== undefined && (ADMISSIONS as ReadonlyArray<string>).includes(value)

/** Bare mode: the gate runs every checks/*.ts with no arguments, so this must be
 * self-sufficient from checked-in inputs. It sweeps the emitted WP1a fixtures and
 * the hand-authored refusal fixtures and names the live pairing as pending — an
 * absent capture is never a pass, and neither is an expectation this sweep does
 * not understand: a fixture that states no admission, or one outside
 * ADMISSIONS, fails rather than being trusted (`expected.admission` is the
 * assertion, so an unread assertion is an unverified fixture).
 *
 * Both directions are graded: `ok` requires a valid array, `refused` requires at
 * least one rule to fire. Grading only the `ok` direction would leave every
 * refusal fixture passing on nothing. */
const fixtureSweep = async (outDirs: ReadonlyArray<string>): Promise<number> => {
  const counts = { admit: 0, refused: 0, unstated: 0, unrecognised: 0 }
  let total = 0
  let failed = 0
  for (const dir of outDirs) {
    const names = (await readdir(dir)).filter((name) => name.endsWith(".json") && name !== "MANIFEST.json").sort()
    for (const name of names) {
      const document = JSON.parse(await readFile(path.join(dir, name), "utf8")) as {
        tag?: string
        messages?: unknown
        preProjection?: unknown
        expected?: { admission?: string }
      }
      const expectation = document.expected?.admission
      const verdict = validate(document.messages, document.preProjection)
      const found = verdict.violations.map((violation) => `${violation.rule}[${violation.side}:${violation.message}]`).join("+")
      let ok: boolean
      if (expectation === "ok") {
        counts.admit += 1
        ok = verdict.valid
      } else if (expectation === "refused") {
        counts.refused += 1
        ok = !verdict.valid
      } else if (expectation === undefined) {
        counts.unstated += 1
        ok = false
      } else {
        counts.unrecognised += 1
        ok = false
      }
      total += 1
      if (!ok) failed += 1
      console.log(
        `${ok ? "ok  " : "FAIL"} ${path.basename(dir)}/${name} admission=${expectation ?? "unstated"} got=${verdict.valid ? "ok" : found}`,
      )
    }
  }
  console.log(
    JSON.stringify({
      fixtures: total,
      failed,
      admit: counts.admit,
      refused: counts.refused,
      unstated: counts.unstated,
      unrecognised: counts.unrecognised,
    }),
  )
  console.log(`${failed === 0 ? "ok  " : "FAIL"} fixtures=${total} failed=${failed}`)
  return failed
}

/** The checked-in capture fixtures, and the verdict each must produce.
 *
 * `ok` requires the pairing, the hook-vs-body comparison and the ledger
 * cross-check to agree; `refused` requires at least one of them to fire. A
 * directory that is not listed fails, for the same reason an unstated admission
 * fails in `fixtureSweep`: a fixture whose assertion is never read is not a test. */
const CAPTURES: ReadonlyArray<{ dir: string; expect: "ok" | "refused" }> = [
  { dir: "empty-system", expect: "ok" },
  { dir: "mixed-result", expect: "ok" },
  { dir: "mixed-result-dropped", expect: "refused" },
  { dir: "unconsumed-primary", expect: "refused" },
]

/** Run the live-pairing grader over the checked-in captures, so the bare run the
 * gate makes exercises the pairing path instead of naming it pending. */
const captureSweep = async (): Promise<number> => {
  let failed = 0
  for (const entry of CAPTURES) {
    let result: Result
    try {
      result = await inspect(path.join(import.meta.dir, "fixtures", "captures", entry.dir))
    } catch (error) {
      failed += 1
      console.log(`FAIL captures/${entry.dir} ${error instanceof Error ? error.message : String(error)}`)
      continue
    }
    const refused = result.findings.length > 0 || result.orphans.length > 0
    const clean = [...result.verdicts.values()].every((verdict) => verdict.valid)
    const ok = entry.expect === "refused" ? refused : !refused && clean
    if (!ok) failed += 1
    console.log(
      `${ok ? "ok  " : "FAIL"} captures/${entry.dir} expect=${entry.expect} got=${refused ? "refused" : "ok"} findings=${result.findings.length} unpaired=${result.orphans.length} repaired=${result.repairs.length}`,
    )
  }
  return failed
}

/** A `kind` this reader does not know must be refused, not coerced to `primary`:
 * pairing a title request as a turn body would produce a confident finding about
 * the wrong request, or a clean verdict for a body that was never a turn. The
 * refusal names the tag and the request so a reader can go straight to the
 * malformed line. `fixtures/captures/unknown-kind` carries one such record. */
const kindSweep = async (): Promise<number> => {
  const directory = path.join(import.meta.dir, "fixtures", "captures", "unknown-kind")
  try {
    await inspect(directory)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const named =
      message.includes("http-unknown-kind") && message.includes("req-001") && message.includes('"other"')
    console.log(
      `${named ? "ok  " : "FAIL"} captures/unknown-kind a record whose kind is neither "title" nor "primary" is refused, naming the tag and the request: ${message}`,
    )
    return named ? 0 : 1
  }
  console.log('FAIL captures/unknown-kind a record whose kind is "other" was analysed as a primary body')
  return 1
}

const main = async (): Promise<number> => {
  const argv = process.argv.slice(2)
  const at = argv.indexOf("--captures")
  if (argv.length === 0) {
    const fixtureFailures = await fixtureSweep([
      path.join(import.meta.dir, "fixtures", "wp1a"),
      path.join(import.meta.dir, "fixtures", "refusal"),
    ])
    const captureFailures = await captureSweep()
    const kindFailures = await kindSweep()
    return fixtureFailures + captureFailures + kindFailures === 0 ? 0 : 1
  }
  if (at === -1 || argv[at + 1] === undefined) {
    console.log(
      "usage: bun checks/oracle-live.ts [--captures <dir> [--emit-fixtures <dir>]]  (no arguments = sweep checks/fixtures/wp1a, checks/fixtures/refusal and checks/fixtures/captures/*)",
    )
    return 2
  }
  const directory = argv[at + 1]
  const emitAt = argv.indexOf("--emit-fixtures")

  let result: Result
  try {
    result = await inspect(directory)
  } catch (error) {
    console.log(`FAIL ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }

  for (const pair of result.pairs) {
    const verdict = result.verdicts.get(`${pair.tag}#${pair.invocation}`)
    const repaired = result.repairs.filter((repair) => repair.seq === pair.seq)
    const wire = result.findings.some((finding) => finding.startsWith(`req-${String(pair.seq).padStart(3, "0")}`))
      ? "mismatch"
      : "matched"
    const pre = verdict === undefined ? "pre=absent" : `pre=${verdict.violations.map((violation) => violation.rule).join("+") || "ok"}`
    console.log(
      `pair ${pair.tag} hook${pair.invocation} req-${String(pair.seq).padStart(3, "0")} kind=${pair.kind} sha=${pair.sha256.slice(0, 12)} messages=${pair.request.length} wire=${wire} repairs=${repaired.length}${verdict !== undefined && verdict.repairs.length > 0 ? ` t2=${verdict.repairs.length}` : ""} ${pre}`,
    )
  }

  for (const note of result.notCovered) console.log(`not-covered ${note}`)
  for (const orphan of result.orphans) console.log(`FAIL ${orphan}`)
  for (const finding of result.findings) console.log(`FAIL ${finding}`)

  if (emitAt !== -1 && argv[emitAt + 1] !== undefined) {
    await emitFixtures(result, directory, argv[emitAt + 1])
    console.log(`emit ${result.pairs.length} fixtures from ${path.resolve(directory)}`)
  }

  const summary = {
    captures: path.resolve(directory),
    paired: result.pairs.length,
    matched: result.pairs.filter(
      (pair) => !result.findings.some((finding) => finding.startsWith(`req-${String(pair.seq).padStart(3, "0")}`)),
    ).length,
    mismatched: result.pairs.filter((pair) =>
      result.findings.some((finding) => finding.startsWith(`req-${String(pair.seq).padStart(3, "0")}`)),
    ).length,
    notCovered: result.notCovered.length,
    unpaired: result.orphans.length,
    repairs: result.repairs,
  }
  console.log(JSON.stringify(summary))

  const ok = result.findings.length === 0 && result.orphans.length === 0
  console.log(
    `${ok ? "ok  " : "FAIL"} paired=${summary.paired} matched=${summary.matched} mismatched=${summary.mismatched} notCovered=${summary.notCovered} unpaired=${summary.unpaired} repairs=${result.repairs.length}`,
  )
  return ok ? 0 : 1
}

if (import.meta.main) process.exit(await main())

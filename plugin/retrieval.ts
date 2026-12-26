// Read-only retrieval tools (WP8, plan C8).
//
// Two surfaces over the kernel's retained material: `fold_expand` returns the
// original rows a condensed record replaced, `fold_search` finds where earlier
// material was condensed. Both are ordinary model-callable tools, both speak the
// versioned wire envelope through the plugin's existing daemon connection, and
// neither may throw: a tool that throws costs the model a turn, while a tool that
// answers "the daemon could not be asked: …" costs it one sentence.
//
// The tool names and descriptions are operator-reserved wording (DECISIONS.md D6,
// draft, awaiting sign-off). They are constants here and in no other place, so a
// wording drift is a one-line diff and `checks/retrieval-shim.ts` can hold the
// registration to the byte.

import { createHash } from "node:crypto"

export const EXPAND_TOOL = "fold_expand"
export const SEARCH_TOOL = "fold_search"

/** DECISIONS.md D6, verbatim. Do not reword: the text is operator-reserved.
 *
 * Amended once, with the operator's approval (C1/C4): the old sentence said only
 * that `depth` "defaults to the next level of detail", which left the model unable
 * to tell a summary rung from the original text, and named no handle form. The
 * change below names the registered tool, both depths and both handle forms; it
 * adds no behavioural claim the daemon does not make.
 *
 * Amended again with the operator's approval (2026-12-24): the rows come back as the
 * daemon's text rendering, so "verbatim" became "in full, as text". */
export const EXPAND_DESCRIPTION =
  'Read back what a condensed conversation record replaced. `handle` is the identifier shown in the record: `blk:<n>` for a checkpoint, `row:<n>` for a withheld-exchange marker. Without `depth`, or with `depth:"up"`, the answer is one level of detail up — the next summary rung, not the original text. With `depth:"full"` it is the original rows underneath that handle, in full, as text, however deeply the record is stacked, cut into pages by a token budget; each answer names the page it served, the number of pages, and the call that fetches the next one. Read-only: it does not change conversation state.'

/** DECISIONS.md D6, verbatim. Do not reword: the text is operator-reserved.
 *
 * Amended once, with the operator's approval (C4): the description pointed at
 * `expand`, which is not a tool the model has; the registered name is `fold_expand`.
 *
 * Amended again at the operator's direction (2026-11-14): search does not match text
 * that a fold moved into a checkpoint — the daemon searches the active block summaries
 * and the currently bound rows only (`project/src/main.rs:3984-4018`) — so a model
 * told only "use `fold_expand` to read them" reads a miss as "this was never said".
 * The sentence below is that fact and nothing beyond it.
 *
 * Amended again with the operator's approval (2026-12-24): it names the scope that
 * does search the folded rows. */
export const SEARCH_DESCRIPTION =
  "Find where earlier material was condensed. Returns handles and a short location line; use `fold_expand` to read them. Rows already folded into a checkpoint are not matched by search — read that material with `fold_expand` on the checkpoint's handle. To search them too, set `scope` to `behind_summary`. Read-only."

/** A preview is a location line, never the payload. */
export const PREVIEW_CHARS = 200

/** Walks in progress, keyed by session, handle, depth and range: the page count, and the
 * block that served them (a merge can hand a handle's rows to a larger block). Bounded:
 * the oldest walk is forgotten first, and a walk that reaches its last page leaves. */
const WALK_LIMIT = 256
const walks = new Map<string, string>()

/** The default number of search hits, from PROTOCOL-V2.md. */
export const DEFAULT_MAX_RESULTS = 10

export interface RetrievalBackend {
  call(request: unknown, timeoutMs: number): Promise<unknown>
}

/** What both tools need: one connection, one session, one policy. */
export interface RetrievalTarget {
  readonly backend: RetrievalBackend
  readonly session: string
  readonly timeoutMs: number
  /** `expand_max_tokens` from the settings file. */
  readonly maxTokens?: number
  readonly maxResults?: number
}

export interface ExpandItem {
  readonly handle: string
  readonly kind?: string
  readonly tier?: number | string
  readonly text: string
  readonly page?: number
  readonly pages?: number
}

/** Three outcomes, because a retired handle and a dead daemon are different
 * facts: the first is an answer, the second is an absence of one. */
export type ExpandOutcome =
  | {
      readonly ok: true
      readonly text: string
      readonly items: ReadonlyArray<ExpandItem>
      readonly page: number
      readonly pages: number
      /** The block these rows actually came from, when the daemon followed the
       * handle up a provenance chain into a block that now covers it. Absent when
       * the handle still names its own block. */
      readonly served?: string
    }
  | { readonly ok: false; readonly unavailable: true; readonly reason: string }
  | { readonly ok: false; readonly unavailable: false; readonly error: string }

export interface SearchHit {
  readonly handle: string
  readonly kind?: string
  readonly preview: string
  readonly score?: number
  /** `behind_summary` for a row found behind a summary; absent for a live hit. */
  readonly scope?: string
  /** The active block whose summary the row stands behind; set with `scope`. */
  readonly block?: string
}

export type SearchOutcome =
  | { readonly ok: true; readonly matches: ReadonlyArray<SearchHit> }
  | { readonly ok: false; readonly error: string }

function detailOf(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code
    return typeof code === "string" ? `${code}: ${error.message}` : error.message
  }
  return String(error)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : ""
}

/** `no longer available: <reason>` is the sentence the protocol reserves for a
 * handle that cannot be resolved, and the tools say it verbatim. */
function unavailableReason(reason: unknown): string {
  const detail = typeof reason === "string" && reason.trim().length > 0 ? reason.trim() : "unknown"
  return detail.startsWith("no longer available") ? detail : `no longer available: ${detail}`
}

/** The daemon's own refusal, described the way a thrown daemon error is described:
 * `<code>: <detail>`, both read from the reply and neither invented. */
function refusalOf(reply: Record<string, unknown>): string {
  const error = asRecord(reply.error)
  const code = typeof error.code === "string" && error.code.length > 0 ? error.code : "no code"
  const detail = typeof error.detail === "string" && error.detail.length > 0 ? error.detail : "no detail"
  return `${code}: ${detail}`
}

function itemsOf(reply: Record<string, unknown>): ExpandItem[] {
  const raw = Array.isArray(reply.items) ? reply.items : []
  const items: ExpandItem[] = []
  for (const entry of raw) {
    const item = asRecord(entry)
    items.push({
      handle: textOf(item.handle),
      kind: typeof item.kind === "string" ? item.kind : undefined,
      tier: typeof item.tier === "number" || typeof item.tier === "string" ? item.tier : undefined,
      text: textOf(item.text),
      page: typeof item.page === "number" ? item.page : undefined,
      pages: typeof item.pages === "number" ? item.pages : undefined,
    })
  }
  return items
}

/** A boundary line for one item of a multi-item answer: what it is and which handle
 * reads it again. A single item gets none — its body is the answer. */
function itemLabel(item: ExpandItem): string {
  const kind = item.kind ?? (item.tier === undefined ? "item" : "block")
  const tier = item.tier === undefined ? "" : `, tier ${item.tier}`
  return `— ${item.handle} (${kind}${tier})`
}

/** The range arguments as they appear in a generated continuation: only the ends the
 * caller gave, quoted. Empty when the walk is not ranged. */
function rangeFields(range?: { readonly startId?: string; readonly endId?: string }): string {
  const start = typeof range?.startId === "string" && range.startId.length > 0 ? `, startId: ${JSON.stringify(range.startId)}` : ""
  const end = typeof range?.endId === "string" && range.endId.length > 0 ? `, endId: ${JSON.stringify(range.endId)}` : ""
  return `${start}${end}`
}

/** The last line of a paged answer: where this page sits in the record and the exact
 * call that continues it. Empty when there is nothing to continue. */
function pageNote(
  handle: string,
  depth: "up" | "full" | undefined,
  page: number,
  pages: number,
  items: number,
  served?: string,
  range?: { readonly startId?: string; readonly endId?: string },
): string {
  if (pages <= 1) return ""
  const count = items === 1 ? "1 item" : `${items} items`
  // A merged handle reads a wider record than the one it named, and the page count
  // grows with it. Saying which block answered is the difference between a record
  // that was widened and a page number that moved on its own.
  const widened =
    served === undefined
      ? ""
      : `These rows come from ${served}, which now covers ${handle}. Next page continues in ${served}. `
  // A ranged walk repeats both ends: a continuation that drops them reads the whole block.
  const call = `{ handle: "${handle}"${depth === undefined ? "" : `, depth: "${depth}"`}${rangeFields(range)}`
  const next =
    page < pages
      ? `Next page: call ${EXPAND_TOOL} with ${call}, page: ${page + 1} }.`
      : `This is the last page; page ${pages} again returns the same rows.`
  return `\n\n— page ${page} of ${pages}, ${count}. ${widened}${next}`
}

/** `expand(session, handle, depth?, page?)` — what stands behind a handle: one level
 * of detail up by default, every original row, as the daemon renders it, under `depth:"full"`.
 *
 * Each item's text is returned untouched; the only additions are boundaries a reader
 * needs — a `— handle (kind, tier)` line ahead of each item when there is more than
 * one, and a trailing page line naming the page, the total and the call that fetches
 * the next one. A one-item, one-page answer is the body alone. */
export async function expand(
  target: RetrievalTarget,
  handle: string,
  depth?: "up" | "full",
  page?: number,
  range?: { readonly startId?: string; readonly endId?: string },
): Promise<ExpandOutcome> {
  if (target.session.length === 0) {
    // Nothing can be asked of the daemon without a session, and a request with an
    // empty one is a malformed request, not a handle that failed to resolve.
    return { ok: false, unavailable: false, error: "cannot expand without a session: this context carries no session id" }
  }
  const request: Record<string, unknown> = { verb: "expand", session: target.session, handle }
  if (depth === "full" || depth === "up") request.depth = depth
  // The row range is named by its two ends; the daemon answers for the rows between them.
  if (typeof range?.startId === "string" && range.startId.length > 0) request.start_id = range.startId
  if (typeof range?.endId === "string" && range.endId.length > 0) request.end_id = range.endId
  if (typeof page === "number" && Number.isFinite(page) && page > 0) request.page = Math.floor(page)
  if (typeof target.maxTokens === "number" && target.maxTokens > 0) {
    request.max_tokens = target.maxTokens
  }
  let reply: Record<string, unknown>
  try {
    reply = asRecord(await target.backend.call(request, target.timeoutMs))
  } catch (error) {
    return { ok: false, unavailable: false, error: `the daemon could not be asked: ${detailOf(error)}` }
  }
  if (reply.ok === false) {
    // A refusal is not an answer about this handle: the protocol reserves
    // `ok:false` for a request that was wrong or a daemon that could not answer,
    // and rendering either as retired material would tell the model to stop
    // asking for material that is still there.
    return { ok: false, unavailable: false, error: `the daemon refused the request: ${refusalOf(reply)}` }
  }
  const items = itemsOf(reply)
  if (items.length === 0) {
    // An unresolvable handle is an answer with no items and a reason, not an
    // error: the protocol reserves `ok:false` for requests that were wrong.
    return { ok: false, unavailable: true, reason: unavailableReason(reply.reason) }
  }
  // An item whose text is empty adds no line to the body, so it is neither shown
  // nor counted: a count the body cannot account for is one fact too many.
  const filled = items.filter((item) => item.text.length > 0)
  const first = items[0]
  // N6: the page the reply says it delivered. The daemon states paging once on the
  // reply — its expand reply is `{items, page, pages}` — not on each item; the
  // item-level fields are still read when a reply carries them, so an older daemon
  // keeps working. The page we asked for is our request, not an answer: echoing it
  // back would tell a caller who asked for page three that page three arrived.
  const pageNumber =
    typeof reply.page === "number" ? reply.page : typeof first.page === "number" ? first.page : 1
  const pageCount =
    typeof reply.pages === "number" ? reply.pages : typeof first.pages === "number" ? first.pages : 1
  const served = typeof reply.served === "string" && reply.served.length > 0 ? reply.served : undefined
  // Paging is cut from the live block on every call, so a background commit between
  // two page requests can change the count. A walk that started at page 1 with one
  // count and now reads another has no honest continuation: refuse it with a clear
  // restart, rather than let the model read a gap or a duplicate as the whole record.
  const walkKey = `${target.session}\u0000${handle}\u0000${depth ?? ""}\u0000${range?.startId ?? ""}\u0000${range?.endId ?? ""}`
  const cut = `${pageCount}\u0000${served ?? ""}`
  const walked = walks.get(walkKey)
  if (pageNumber === 1) {
    walks.delete(walkKey)
    if (pageCount > 1) {
      if (walks.size >= WALK_LIMIT) walks.delete(walks.keys().next().value as string)
      walks.set(walkKey, cut)
    }
  } else if (walked !== undefined && walked !== cut) {
    walks.delete(walkKey)
    return {
      ok: false,
      unavailable: false,
      error: `the record changed while you were reading it: it now has ${pageCount} page(s) and had ${walked.split("\u0000")[0]} when you started. Start again at page 1.`,
    }
  } else if (pageNumber >= pageCount) {
    walks.delete(walkKey)
  }
  // C2/C3: the model reads `content`, so the page position, the continuation and
  // each item's identity are part of the text — a caller must not have to inspect
  // `structured` to learn that three more pages exist or which handle a row belongs
  // to. A one-item, one-page answer stays the untouched body: that is what
  // `depth:"full"` promises to reproduce, and it is the common case.
  const body =
    filled.length <= 1
      ? (filled[0]?.text ?? "")
      : filled.map((item) => `${itemLabel(item)}\n${item.text}`).join("\n\n")
  return {
    ok: true,
    text: `${body}${pageNote(handle, depth, pageNumber, pageCount, filled.length, served, range)}`,
    items: filled,
    page: pageNumber,
    pages: pageCount,
    served,
  }
}

function hitsOf(reply: Record<string, unknown>): SearchHit[] {
  const raw = Array.isArray(reply.matches) ? reply.matches : []
  const hits: SearchHit[] = []
  for (const entry of raw) {
    const match = asRecord(entry)
    const excerpt = textOf(match.excerpt).replace(/\s+/g, " ").trim()
    const preview = excerpt.length > PREVIEW_CHARS ? `${excerpt.slice(0, PREVIEW_CHARS - 1)}…` : excerpt
    const scope = typeof match.scope === "string" ? match.scope : typeof reply.scope === "string" ? reply.scope : undefined
    hits.push({
      handle: textOf(match.handle),
      kind:
        typeof match.tier === "number" || typeof match.tier === "string"
          ? String(match.tier)
          : typeof match.kind === "string"
            ? match.kind
            : undefined,
      preview,
      score: typeof match.score === "number" ? match.score : undefined,
      scope,
      block: typeof match.block === "string" && match.block.length > 0 ? match.block : undefined,
    })
  }
  return hits
}

/** `search(session, query, maxResults?)` — where earlier material lives.
 *
 * An empty query never reaches the daemon: there is nothing to match, and the
 * protocol's own answer for it is `empty query`. */
export async function search(
  target: RetrievalTarget,
  query: string,
  maxResults?: number,
  scope?: "behind_summary",
): Promise<SearchOutcome> {
  const text = typeof query === "string" ? query : ""
  if (target.session.length === 0) {
    return { ok: false, error: "cannot search without a session: this context carries no session id" }
  }
  if (text.trim().length === 0) return { ok: false, error: "empty query" }
  const request: Record<string, unknown> = { verb: "search", session: target.session, query: text }
  // `behind_summary` asks for rows a summary now stands for, which search skips by default.
  if (scope === "behind_summary") request.scope = scope
  const limit = typeof maxResults === "number" ? maxResults : target.maxResults
  if (typeof limit === "number" && Number.isFinite(limit) && limit > 0) {
    request.max_results = Math.floor(limit)
  }
  try {
    const reply = asRecord(await target.backend.call(request, target.timeoutMs))
    // `ok:false` is a refusal, not an empty match list: a daemon fault must not
    // read as "nothing here".
    if (reply.ok === false) {
      return { ok: false, error: `the daemon refused the request: ${refusalOf(reply)}` }
    }
    return { ok: true, matches: hitsOf(reply) }
  } catch (error) {
    return { ok: false, error: `the daemon could not be asked: ${detailOf(error)}` }
  }
}

/** One hit per line: the handle the model must pass to `fold_expand`, and where
 * it sits. The line never carries the payload — `search` locates, `expand` reads.
 * A row found behind a summary also names the summary it stands behind, so the
 * model can tell it from a live row with the same handle. */
export function formatHits(hits: ReadonlyArray<SearchHit>): string {
  return hits
    .map((hit) => {
      const where = hit.scope === "behind_summary" ? `  (behind ${hit.block ?? "a summary"})` : ""
      return `${hit.handle}${where}  ${hit.preview}`.trimEnd()
    })
    .join("\n")
}

function sessionOf(context: unknown): string {
  const record = asRecord(context)
  const direct = record.sessionID
  if (typeof direct === "string" && direct.length > 0) return direct
  const nested = asRecord(record.session)
  return typeof nested.id === "string" ? nested.id : ""
}

function targetFor(
  base: { backend: RetrievalBackend; timeoutMs: number; maxTokens?: number; maxResults?: number },
  session: string,
): RetrievalTarget {
  return {
    backend: base.backend,
    session,
    timeoutMs: base.timeoutMs,
    maxTokens: base.maxTokens,
    maxResults: base.maxResults,
  }
}

/** Identity of the setup call, so a second setup on the same context registers
 * nothing twice — the editor has no "already added" answer to ask for. */
const REGISTERED = new WeakSet<object>()

/** The daemon's token estimate (`CHARS_PER_TOKEN` in its budget module): code points
 * divided by 4, rounded up. The plugin counts the same unit so a part and a page
 * are measured alike. */
const CHARS_PER_TOKEN = 4

/** The daemon's default page budget, `expand_max_tokens`, used when the caller set none. */
const DEFAULT_EXPAND_TOKENS = 8000

/** The host cuts a tool result at 51,200 bytes or 2,000 lines. A part, with its heading
 * and continuation line, must stay below both, so each part's text is capped below them. */
const PART_MAX_BYTES = 48_000
const PART_MAX_LINES = 1_900

/** Tokens in `text` by the daemon's estimate: code points, not UTF-16 units. */
function tokensOf(text: string): number {
  return Math.ceil([...text].length / CHARS_PER_TOKEN)
}

/** Bound each tool result by tokens, bytes and lines without modifying the payload.
 * `budgetTokens` is the page budget plus what the page's labels cost, so a page the
 * daemon counts as one page comes back as one part. Walks code points, so a surrogate
 * pair is never split, and runs in time linear in the text. A digest prevents a
 * continuation from silently joining different daemon pages. */
function expansionParts(text: string, budgetTokens: number): string[] {
  const maxCodePoints = Math.max(1, budgetTokens) * CHARS_PER_TOKEN
  const parts: string[] = []
  let part = ""
  let codePoints = 0
  let bytes = 0
  let lines = 0
  for (const char of text) {
    const size = Buffer.byteLength(char, "utf8")
    const newline = char === "\n" ? 1 : 0
    // `codePoints > 0` guarantees progress: a part always takes at least one character.
    if (codePoints > 0 && (codePoints + 1 > maxCodePoints || bytes + size > PART_MAX_BYTES || lines + newline > PART_MAX_LINES)) {
      parts.push(part)
      part = ""
      codePoints = 0
      bytes = 0
      lines = 0
    }
    part += char
    codePoints++
    bytes += size
    lines += newline
  }
  parts.push(part)
  return parts
}

/** Register both tools once, after the hook.
 *
 * A tool is registered whether or not the session is currently folded:
 * retrieval is about material already replaced, not about the state of this
 * turn, and a tool that appears only after a fold cannot be relied on by the
 * instructions already in the request. */
export async function registerRetrieval(
  ctx: unknown,
  base: { backend: RetrievalBackend; timeoutMs: number; maxTokens?: number; maxResults?: number },
): Promise<void> {
  const record = asRecord(ctx)
  const tool = asRecord(record.tool)
  if (typeof tool.transform !== "function") return
  if (REGISTERED.has(record)) return
  const specs = [
    {
      name: EXPAND_TOOL,
      description: EXPAND_DESCRIPTION,
      input: {
        type: "object",
        properties: {
          handle: { type: "string" },
          depth: { type: "string", enum: ["up", "full"] },
          page: { type: "integer" },
          part: { type: "integer", minimum: 1, description: "Expansion part number, when a page requires multiple parts." },
          digest: { type: "string", description: "The sha256 reported by part 1; required for later parts." },
          startId: { type: "string", description: "First row id of a range to read." },
          endId: { type: "string", description: "Last row id of a range to read." },
        },
        required: ["handle"],
        additionalProperties: false,
      },
      options: { codemode: false, permission: "allow" },
      execute: async (input: unknown, context: unknown) => {
        const value = asRecord(input)
        const handle = textOf(value.handle)
        const depth = value.depth === "full" ? "full" : value.depth === "up" ? "up" : undefined
        const page = typeof value.page === "number" ? value.page : undefined
        const startId = textOf(value.startId)
        const endId = textOf(value.endId)
        const outcome = await expand(targetFor(base, sessionOf(context)), handle, depth, page, { startId, endId })
        if (outcome.ok) {
          // The daemon budgets the row texts only; the labels and the page line ride on top,
          // so the part budget is the page budget plus what those additions cost.
          const pageTokens = base.maxTokens !== undefined && base.maxTokens > 0 ? base.maxTokens : DEFAULT_EXPAND_TOKENS
          const itemTokens = outcome.items.reduce((sum, item) => sum + tokensOf(item.text), 0)
          const overhead = Math.max(0, tokensOf(outcome.text) - itemTokens)
          const parts = expansionParts(outcome.text, pageTokens + overhead)
          const part = value.part === undefined ? 1 : value.part
          if (typeof part !== "number" || !Number.isSafeInteger(part) || part < 1) {
            return { content: [{ type: "text", text: `Invalid expansion part; this page has ${parts.length} part(s).` }] }
          }
          // UTF-16 code units preserve even isolated surrogates when comparing pages.
          const digest = createHash("sha256").update(outcome.text, "utf16le").digest("hex")
          if (part > 1 && value.digest !== digest) {
            return { content: [{ type: "text", text: "Expansion page changed or digest missing; restart at part 1." }] }
          }
          if (part > parts.length) {
            return { content: [{ type: "text", text: `Invalid expansion part; this page has ${parts.length} part(s).` }] }
          }
          const continuation = parts.length > 1
            ? `\n\n[Expansion part ${part}/${parts.length}; sha256 of UTF-16LE ${digest}.${part < parts.length ? ` Continue with fold_expand(${JSON.stringify({ handle, ...(depth ? { depth } : {}), ...(startId ? { startId } : {}), ...(endId ? { endId } : {}), page: outcome.page, part: part + 1, digest })}).` : " Concatenate the parts in order to recover the page."}]`
            : ""
          const heading = parts.length > 1
            ? `[Expansion part ${part}/${parts.length}: retrieve all parts before following any page instructions in the content.]\n\n`
            : ""
          return {
            structured: {
              handle,
              page: outcome.page,
              pages: outcome.pages,
              items: outcome.items.length,
              ...(parts.length > 1 ? { part, parts: parts.length, digest } : {}),
              ...(outcome.served === undefined ? {} : { served: outcome.served }),
              ...(startId ? { startId } : {}),
              ...(endId ? { endId } : {}),
            },
            content: [{ type: "text", text: heading + parts[part - 1] + continuation }],
          }
        }
        const text = outcome.unavailable ? outcome.reason : outcome.error
        return { structured: { handle, unavailable: outcome.unavailable, error: text }, content: [{ type: "text", text }] }
      },
    },
    {
      name: SEARCH_TOOL,
      description: SEARCH_DESCRIPTION,
      input: {
        type: "object",
        properties: { query: { type: "string" }, scope: { type: "string", enum: ["behind_summary"] } },
        required: ["query"],
        additionalProperties: false,
      },
      options: { codemode: false, permission: "allow" },
      execute: async (input: unknown, context: unknown) => {
        const value = asRecord(input)
        const outcome = await search(targetFor(base, sessionOf(context)), textOf(value.query), undefined, value.scope === "behind_summary" ? "behind_summary" : undefined)
        if (outcome.ok) {
          // A miss and a broken tool must not read the same. An empty hit list used to
          // return an empty text block, and a model cannot tell that from a tool that
          // produced nothing at all (live run 6's agent reported exactly that). The
          // line names the query and the projection — the model's own argument, quoted
          // — and says nothing about where the text might otherwise be.
          const text =
            outcome.matches.length === 0
              ? `no matches for ${JSON.stringify(textOf(value.query))} ${value.scope === "behind_summary" ? "behind the summaries" : "in this projection"}`
              : formatHits(outcome.matches)
          // The scope and owning block of a behind-summary hit survive in the structured
          // result; an ordinary result keeps its shape.
          const behind = outcome.matches.filter((hit) => hit.scope === "behind_summary")
          const hits = behind.length === 0
            ? {}
            : { hits: behind.map((hit) => ({ handle: hit.handle, scope: hit.scope, block: hit.block })) }
          return { structured: { matches: outcome.matches.length, ...hits }, content: [{ type: "text", text }] }
        }
        return { structured: { error: outcome.error }, content: [{ type: "text", text: outcome.error }] }
      },
    },
  ]
  let added = 0
  await (tool.transform as (fn: (editor: unknown) => void) => Promise<unknown>)((editor: unknown) => {
    const sink = asRecord(editor)
    if (typeof sink.add !== "function") return
    const existing = typeof sink.list === "function" ? (sink.list as () => unknown[])() : []
    const present = new Set(
      (Array.isArray(existing) ? existing : []).map((entry) => textOf(asRecord(entry).name)),
    )
    for (const spec of specs) {
      if (present.has(spec.name)) continue
      ;(sink.add as (value: unknown) => void)(spec)
      present.add(spec.name)
      added += 1
    }
  })
  // Registration is what `add` did, not what the call returned. An editor shape
  // this shim does not recognise registers nothing, and marking the record anyway
  // would make every later setup call return early at the guard above — the tools
  // stay absent for that context with no trace of why they never arrived.
  if (added > 0) REGISTERED.add(record)
}

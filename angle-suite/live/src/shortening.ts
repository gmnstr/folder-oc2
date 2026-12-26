/**
 * Live shortening-use extraction.
 *
 * Safety: read-only analysis of raw run evidence; no filesystem or network effects.
 * Evidence semantics: a shortening use is counted only when the raw manager events,
 * refusal evidence, projection entries, transcript, or final output actually carry
 * a shortening record (or an explicit shortening channel, even if empty). Absent
 * evidence is "unavailable", never zero. Exact token removal is reported only when
 * the evidence itself carries an exact numeric token count; it is never estimated
 * from characters or message sizes.
 */
import type { Arm, ManagerEventRec, RawLiveRun, ShorteningEvidenceRec, ShorteningUseRec, ToolCallRec } from "./types"
import { asRecord, asString } from "./util"

const MAX_DEPTH = 8
// D2's emitted marker shape (project/src/main.rs clip_chars_counted and
// plugin/group-shortening.ts):
//   …[<count> characters left out; fold_expand({ handle: "row:<seq>" }) returns the original]…
//   …[<count> characters left out; expand(row:<seq>) returns the original]…  (legacy / frozen arm)
// The retrieval route must be the paired `fold_expand({ handle: "row:<n>" })` or
// legacy `expand(row:<n>)` inside that bracketed marker; ordinary prose, a bare
// `row:<n>`, `expand row n`, or mismatched rows are not shortening uses.
const D2_MARKER_RE = /…\[(\d+) characters left out; (expand\(row:(\d+)\)|fold_expand\(\{\s*handle:\s*"row:(\d+)"\s*\}\)) returns the original\]…/g
const ROUTE_RE = /(?:expand\(row:(\d+)\)|fold_expand\(\{\s*handle:\s*"row:(\d+)"\s*\}\))/

const CHARS_KEYS = [
  "charsremoved", "removedchars", "charactersremoved", "removedcharacters",
  "charsleftout", "charactersleftout", "charsremovedcount", "removedcharcount",
  "clippedchars", "clipchars",
]
const TOKEN_KEYS = [
  "tokensremoved", "removedtokens", "tokensremovedexact", "removedtokencount",
  "removedtokenscount", "tokenssaved",
]
const ESTIMATED_TOKEN_KEYS = ["estimatedtokensremoved", "estimatedremovedtokens"]
const ROW_KEYS = ["row", "rowindex", "rownumber"]
const SEQ_KEYS = ["seq", "rowseq", "seqno", "sequenceno", "rowseqno", "rowseqn"]
const ROUTE_KEYS = ["route", "retrievalroute", "retrieve", "handle", "pointer"]
const MARKER_TEXT_KEYS = ["markertext", "marker", "text", "message", "msg", "content"]
const SHORTENING_CHANNEL_KEYS = [
  "shorteninguses", "shorteningrecords", "shorteningevents", "shorteningapplied",
  "shortening", "shortenings", "shortenrecords", "shortenuses", "shortenevents",
]
const PROJECTION_KEYS = ["projection", "projections", "entries", "moves", "changes", "records", "items"]
const RECORD_COUNT_KEYS = [
  "count", "recordcount", "usescount", "numberofuses",
  "shorteningcount", "shorteningusescount", "shorteningscount",
]
const RECORD_ID_KEYS = ["id", "useid", "recordid", "occurrenceid", "operationid", "eventid", "messageid"]
const AVAILABLE_FIELD_KEYS = new Set([
  "shortening", "shorteningoffered", "shorteninguses", "shorteningrecords",
  "shorteningevents", "shorteningapplied", "shorteningcount", "shortenings",
  "tried", "offered", "digests", "digest", "marker", "markertext", "markerpresent",
  "retrieval", "retrievalpresent", "retrievalroute", "route", "handle",
  "charsremoved", "removedchars", "charactersremoved", "tokensremoved",
  "removedtokens", "tokensremovedexact", "tokenssaved", "row", "seq", "rowseq",
])
const UNAVAILABLE_DOMAINS = ["charsRemoved", "tokensRemoved", "row", "seq", "route", "markerPresent", "retrievalPresent"]

function finiteNonNeg(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value
  if (typeof value === "string" && /^\s*\d[\d,]*\s*$/.test(value)) {
    const n = Number(value.replace(/,/g, ""))
    if (Number.isFinite(n) && n >= 0) return n
  }
  return null
}

function norm(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "")
}

function getField(obj: Record<string, unknown>, names: string[]): { key: string; value: unknown } | null {
  const set = new Set(names)
  for (const key of Object.keys(obj)) {
    if (set.has(norm(key))) return { key, value: obj[key] }
  }
  return null
}

function boolValue(value: unknown): boolean | null {
  if (typeof value === "boolean") return value
  if (value === "true") return true
  if (value === "false") return false
  return null
}

function shortString(value: unknown, max = 600): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return trimmed.length > max ? trimmed.slice(0, max) + "…" : trimmed
}

export interface ParsedMarker {
  charsRemoved: number | null
  seq: number | null
  row: number | null
  route: string | null
  retrievalPresent: boolean | null
  markerText: string
}

function parseMarkers(text: string): ParsedMarker[] {
  if (!text) return []
  D2_MARKER_RE.lastIndex = 0
  const matches = Array.from(text.matchAll(D2_MARKER_RE))
  const out: ParsedMarker[] = []
  for (const m of matches) {
    const charsRemoved = finiteNonNeg(m[1])
    const route = m[2] ?? null
    const seq = finiteNonNeg(m[3] ?? m[4])
    out.push({
      charsRemoved,
      seq,
      row: null,
      route: seq !== null ? route : null,
      retrievalPresent: true,
      markerText: m[0],
    })
  }
  return out
}

export function parseShorteningMarker(text: string): ParsedMarker | null {
  if (!text) return null
  return parseMarkers(text)[0] ?? null
}

function markerTextFromString(value: unknown): ParsedMarker | null {
  return typeof value === "string" ? parseShorteningMarker(value) : null
}

function kindOf(obj: Record<string, unknown>): string | null {
  for (const key of Object.keys(obj)) {
    const nk = norm(key)
    if (nk === "kind" || nk === "type" || nk === "movekind" || nk === "eventkind" || nk === "class" || nk === "name") {
      const s = asString(obj[key])
      if (s && s.length <= 120) return s
    }
  }
  return null
}

function hasShorteningFields(obj: Record<string, unknown>): boolean {
  return Boolean(
    getField(obj, CHARS_KEYS) ||
    getField(obj, TOKEN_KEYS) ||
    getField(obj, ESTIMATED_TOKEN_KEYS) ||
    getField(obj, ROW_KEYS) ||
    getField(obj, SEQ_KEYS) ||
    getField(obj, ROUTE_KEYS) ||
    getField(obj, MARKER_TEXT_KEYS),
  )
}

function kindLooksShortening(kind: string | null): boolean {
  if (!kind) return false
  const n = norm(kind)
  if (!n.includes("shorten")) return false
  if (/(offer|offered|tried|attempt|failed|refus)/.test(n)) return false
  return true
}

function isShorteningEntry(obj: Record<string, unknown>, opts: { eventKind: string | null; detailKind: string | null; explicitContainer: boolean }): boolean {
  const kind = kindOf(obj)
  if (kindLooksShortening(kind)) return true
  if (kind && /^(marker|summary|summaryentry|projectionentry)$/.test(norm(kind))) {
    for (const key of Object.keys(obj)) {
      if (MARKER_TEXT_KEYS.includes(norm(key)) && markerTextFromString(obj[key])) return true
    }
  }
  const shorteningFlag = boolValue(obj["shortening"] ?? obj["shortened"] ?? obj["isShortening"] ?? obj["is_shortening"])
  if (shorteningFlag === true) return true
  if (opts.explicitContainer) {
    if (opts.detailKind && !kindLooksShortening(opts.detailKind) && /(refus|offer|tried)/.test(norm(opts.detailKind))) return false
    return hasShorteningFields(obj)
  }
  // A non-shortening-labeled entry is a use only if it carries a D2 shortening marker.
  for (const key of Object.keys(obj)) {
    if (MARKER_TEXT_KEYS.includes(norm(key)) && markerTextFromString(obj[key])) return true
  }
  // Event/detail explicitly shortening but entry itself has an ordinary unrelated kind (e.g. fold summary).
  if (opts.eventKind && kindLooksShortening(opts.eventKind) && hasShorteningFields(obj)) return true
  return false
}

function entryToUse(obj: Record<string, unknown>, ctx: { eventSeq: number | null; eventKind: string | null; evidenceField: string | null; fallbackKind: string | null; occurrenceBase?: string; channel?: string }): ShorteningUseRec {
  const chars = getField(obj, CHARS_KEYS)
  const tokens = getField(obj, TOKEN_KEYS)
  const estimatedTokens = getField(obj, ESTIMATED_TOKEN_KEYS)
  const rowF = getField(obj, ROW_KEYS)
  const seqF = getField(obj, SEQ_KEYS)
  const routeF = getField(obj, ROUTE_KEYS)
  const markerBoolF = getField(obj, ["markerpresent", "hasmarker"])
  const retrievalBoolF = getField(obj, ["retrievalpresent", "hasretrieval", "retrievable"])
  const explicitKind = kindOf(obj)

  let markerText: string | null = null
  let parsedMarker: ParsedMarker | null = null
  const explicitMarkerKey = getField(obj, ["markertext", "marker"])
  if (explicitMarkerKey && typeof explicitMarkerKey.value === "string") {
    markerText = shortString(explicitMarkerKey.value)
    parsedMarker = markerTextFromString(explicitMarkerKey.value)
  }
  if (!parsedMarker) {
    for (const key of Object.keys(obj)) {
      if (!MARKER_TEXT_KEYS.includes(norm(key))) continue
      const m = markerTextFromString(obj[key])
      if (m) {
        parsedMarker = m
        markerText = markerText ?? m.markerText
        break
      }
    }
  }
  if (!markerText && typeof obj.text === "string" && /left\s+out|expand\s*\(/i.test(obj.text)) markerText = shortString(obj.text)

  const explicitChars = chars ? finiteNonNeg(chars.value) : null
  const charsRemoved = explicitChars ?? parsedMarker?.charsRemoved ?? null
  const charsRemovedState: "exact" | "unavailable" = charsRemoved !== null ? "exact" : "unavailable"
  const explicitTokens = tokens ? finiteNonNeg(tokens.value) : null
  const tokensRemoved = explicitTokens
  const tokensRemovedState: "exact" | "unavailable" = tokensRemoved !== null ? "exact" : "unavailable"

  const explicitRow = rowF ? finiteNonNeg(rowF.value) : null
  const explicitSeq = seqF ? finiteNonNeg(seqF.value) : null
  const row = explicitRow ?? parsedMarker?.row ?? null
  const seq = explicitSeq ?? parsedMarker?.seq ?? null

  let route: string | null = null
  if (routeF) {
    if (typeof routeF.value === "string") route = shortString(routeF.value, 300)
    else {
      const r = asRecord(routeF.value)
      route = asString(r.route) ?? asString(r.href) ?? asString(r.name)
    }
  }
  if (!route && parsedMarker?.route) route = parsedMarker.route

  let retrievalBool: boolean | null = null
  if (retrievalBoolF) retrievalBool = boolValue(retrievalBoolF.value)
  if (retrievalBool === null) {
    const rKey = getField(obj, ["retrieval", "retrieve"])
    if (rKey) {
      const b = boolValue(rKey.value)
      if (b !== null) retrievalBool = b
      else if (typeof rKey.value === "string") {
        route = route ?? shortString(rKey.value, 300)
      }
    }
  }
  let retrievalPresent: boolean | null = retrievalBool
  if (retrievalPresent === null) {
    if (parsedMarker?.retrievalPresent !== null && parsedMarker?.retrievalPresent !== undefined) retrievalPresent = parsedMarker.retrievalPresent
    else if (route !== null) retrievalPresent = ROUTE_RE.test(route)
  }

  let markerPresent: boolean | null = null
  if (markerBoolF) markerPresent = boolValue(markerBoolF.value)
  if (markerPresent === null) {
    const mKey = getField(obj, ["marker"])
    if (mKey) {
      if (typeof mKey.value === "boolean") markerPresent = mKey.value
      else if (typeof mKey.value === "string" || (mKey.value && typeof mKey.value === "object")) markerPresent = true
    }
  }
  if (markerPresent === null) markerPresent = markerText !== null || parsedMarker !== null || (explicitKind !== null && norm(explicitKind) === "marker") ? true : null

  const recordCountF = getField(obj, RECORD_COUNT_KEYS)
  const recordCount = recordCountF ? finiteNonNeg(recordCountF.value) : null
  const explicitIdF = getField(obj, RECORD_ID_KEYS)
  const occurrenceId = explicitIdF && typeof explicitIdF.value === "string" && explicitIdF.value.length > 0
    ? `id:${norm(explicitIdF.key)}:${explicitIdF.value}`
    : ctx.channel === "transcript"
      ? (ctx.occurrenceBase ?? "")
      : `${ctx.occurrenceBase ?? `seq:${ctx.eventSeq ?? ""}`}|${ctx.evidenceField ?? ""}`
  return {
    source_event_seq: ctx.eventSeq,
    source_event_kind: ctx.eventKind,
    evidence_field: ctx.evidenceField,
    kind: explicitKind ?? ctx.fallbackKind ?? ctx.eventKind,
    route,
    row,
    seq,
    charsRemoved,
    charsRemovedState,
    tokensRemoved,
    tokensRemovedState,
    tokensRemovedSource: tokens ? tokens.key : null,
    estimatedTokensRemoved: estimatedTokens ? finiteNonNeg(estimatedTokens.value) : null,
    count: recordCount ?? 1,
    countSource: recordCount !== null ? recordCountF!.key : null,
    occurrence_id: occurrenceId,
    markerPresent,
    markerText,
    retrievalPresent,
    retrievalRoute: route,
  }
}

interface ExtractionAccumulator {
  uses: ShorteningUseRec[]
  fieldsAvailable: Set<string>
  channelSeen: boolean
  explicitCount: number | null
  explicitChars: number | null
  explicitTokens: number | null
  implicitUseCount: number
  source: string | null
  seenObjects: WeakSet<object>
  recordedObjects: WeakSet<object>
  seenUseKeys: Set<string>
  seenScalarKeys: Set<string>
  textMentionsShortening: boolean
}

function useKey(u: ShorteningUseRec): string {
  return [
    u.occurrence_id ?? [u.source_event_seq ?? "", u.evidence_field ?? ""].join("@"),
    u.kind ?? "", u.row ?? "", u.seq ?? "", u.charsRemoved ?? "", u.tokensRemoved ?? "", u.estimatedTokensRemoved ?? "",
    u.markerText ?? "", u.route ?? "",
  ].join("|")
}

function addUse(acc: ExtractionAccumulator, use: ShorteningUseRec): void {
  const key = useKey(use)
  if (acc.seenUseKeys.has(key)) return
  acc.seenUseKeys.add(key)
  acc.uses.push(use)
  // A record carrying an explicit count is accounted through its scalar count field;
  // records without one contribute one use each.
  if (use.countSource === null || use.countSource === undefined) acc.implicitUseCount += 1
}

function addObjectUse(acc: ExtractionAccumulator, obj: Record<string, unknown>, ctx: Parameters<typeof entryToUse>[1]): void {
  if (acc.recordedObjects.has(obj)) return
  acc.recordedObjects.add(obj)
  addUse(acc, entryToUse(obj, ctx))
}

interface ScanCtx {
  eventSeq: number | null
  eventKind: string | null
  detailKind: string | null
  evidenceField: string | null
  depth: number
  occurrenceBase?: string
  channel?: string
  shorteningContext?: boolean
}

function scalarOccurrence(ctx: ScanCtx): string {
  const base = ctx.occurrenceBase ?? `seq:${ctx.eventSeq ?? ""}`
  return ctx.channel === "transcript" ? base : `${base}|${ctx.evidenceField ?? ""}`
}

function registerScalar(
  acc: ExtractionAccumulator,
  kind: "count" | "chars" | "tokens",
  value: number,
  ctx: ScanCtx,
  fieldKey: string,
): void {
  const key = `${kind}|${scalarOccurrence(ctx)}|${norm(fieldKey)}|${value}`
  if (acc.seenScalarKeys.has(key)) return
  acc.seenScalarKeys.add(key)
  if (kind === "count") acc.explicitCount = (acc.explicitCount ?? 0) + value
  else if (kind === "chars") acc.explicitChars = (acc.explicitChars ?? 0) + value
  else acc.explicitTokens = (acc.explicitTokens ?? 0) + value
}

function noteAvailableFields(acc: ExtractionAccumulator, obj: Record<string, unknown>, depth: number): void {
  if (depth > MAX_DEPTH) return
  for (const key of Object.keys(obj)) {
    const nk = norm(key)
    if (AVAILABLE_FIELD_KEYS.has(nk)) acc.fieldsAvailable.add(key)
    const val = obj[key]
    if (val && typeof val === "object") {
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item === "object" && !Array.isArray(item)) noteAvailableFields(acc, item as Record<string, unknown>, depth + 1)
        }
      } else {
        noteAvailableFields(acc, val as Record<string, unknown>, depth + 1)
      }
    }
  }
}

function scanValueForUses(value: unknown, acc: ExtractionAccumulator, ctx: ScanCtx): void {
  if (ctx.depth > MAX_DEPTH || value === null || value === undefined) return
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const item = value[i]
      if (!item || typeof item !== "object" || Array.isArray(item)) continue
      const obj = item as Record<string, unknown>
      if (acc.seenObjects.has(obj)) continue
      acc.seenObjects.add(obj)
      const field = ctx.evidenceField ? `${ctx.evidenceField}[${i}]` : `[${i}]`
      if (isShorteningEntry(obj, { eventKind: ctx.eventKind, detailKind: ctx.detailKind, explicitContainer: false })) {
        addObjectUse(acc, obj, { ...ctx, evidenceField: field, fallbackKind: ctx.detailKind })
      }
      scanValueForUses(obj, acc, { ...ctx, evidenceField: field, depth: ctx.depth + 1 })
    }
    return
  }
  if (typeof value !== "object") return
  const obj = value as Record<string, unknown>
  if (acc.seenObjects.has(obj)) return
  acc.seenObjects.add(obj)
  noteAvailableFields(acc, obj, 0)
  const objKind = kindOf(obj) ?? ctx.detailKind
  const contextShortening = Boolean(
    (ctx.eventKind && kindLooksShortening(ctx.eventKind)) ||
    (ctx.detailKind && kindLooksShortening(ctx.detailKind)) ||
    (objKind && kindLooksShortening(objKind)),
  )
  const contextOffer = Boolean(
    (ctx.eventKind && /(offer|tried|refus)/.test(norm(ctx.eventKind))) ||
    (ctx.detailKind && /(offer|tried|refus)/.test(norm(ctx.detailKind))),
  )
  const contextShorteningRecord = Boolean(
    contextShortening || ctx.shorteningContext ||
    (objKind !== null && kindLooksShortening(objKind)),
  )

  const usesBefore = acc.implicitUseCount
  let ownCount = 0
  // Explicit shortening channels anywhere in the evidence tree.
  for (const key of Object.keys(obj)) {
    const nk = norm(key)
    const val = obj[key]
    if (SHORTENING_CHANNEL_KEYS.includes(nk)) {
      if (nk === "shortening" && typeof val === "number") {
        acc.channelSeen = true
        const n = finiteNonNeg(val)
        if (n !== null) { ownCount += n; registerScalar(acc, "count", n, ctx, key) }
        continue
      }
      if (Array.isArray(val)) {
        if (!contextOffer || nk !== "shortening") acc.channelSeen = true
        const isExplicit = !/(offer|tried|refus)/.test(nk) && !contextOffer
        for (let i = 0; i < val.length; i++) {
          const item = val[i]
          if (item && typeof item === "object" && !Array.isArray(item)) {
            const rec = item as Record<string, unknown>
            if (acc.seenObjects.has(rec)) continue
            const fieldPath = `${ctx.evidenceField ? ctx.evidenceField + "." : ""}${key}[${i}]`
            if (isExplicit || isShorteningEntry(rec, { eventKind: ctx.eventKind, detailKind: objKind, explicitContainer: true })) {
              addObjectUse(acc, rec, { ...ctx, evidenceField: fieldPath, fallbackKind: objKind })
            }
            scanValueForUses(rec, acc, { ...ctx, detailKind: objKind, evidenceField: fieldPath, depth: ctx.depth + 1, shorteningContext: true })
          }
        }
      } else if (val && typeof val === "object") {
        const rec = val as Record<string, unknown>
        if (!contextOffer) acc.channelSeen = true
        if (acc.seenObjects.has(rec)) continue
        const fieldPath = `${ctx.evidenceField ? ctx.evidenceField + "." : ""}${key}`
        if (isShorteningEntry(rec, { eventKind: ctx.eventKind, detailKind: objKind, explicitContainer: !contextOffer })) {
          addObjectUse(acc, rec, { ...ctx, evidenceField: fieldPath, fallbackKind: objKind })
        }
        scanValueForUses(rec, acc, { ...ctx, detailKind: objKind, evidenceField: fieldPath, depth: ctx.depth + 1, shorteningContext: !contextOffer })
      }
      continue
    }
    if (nk === "shorteningcount" || nk === "shorteningusescount" || nk === "shorteningscount") {
      acc.channelSeen = true
      const n = finiteNonNeg(val)
      if (n !== null) { ownCount += n; registerScalar(acc, "count", n, ctx, key) }
      continue
    }
    if (nk === "shorteningcharsremoved" || nk === "shorteningtokensremoved") {
      const n = finiteNonNeg(val)
      if (n !== null) registerScalar(acc, nk === "shorteningcharsremoved" ? "chars" : "tokens", n, ctx, key)
      continue
    }
    const countKeyEligible = ["count", "recordcount", "usescount", "numberofuses"].includes(nk)
    if (countKeyEligible && contextShorteningRecord && !contextOffer) {
      acc.channelSeen = true
      const n = finiteNonNeg(val)
      if (n !== null) { ownCount += n; registerScalar(acc, "count", n, ctx, key) }
      continue
    }
    if (nk === "uses" && contextShortening && Array.isArray(val)) {
      acc.channelSeen = true
      for (let i = 0; i < val.length; i++) {
        const item = val[i]
        if (item && typeof item === "object" && !Array.isArray(item)) {
          const rec = item as Record<string, unknown>
          if (acc.seenObjects.has(rec)) continue
          const fieldPath = `${ctx.evidenceField ? ctx.evidenceField + "." : ""}${key}[${i}]`
          if (isShorteningEntry(rec, { eventKind: ctx.eventKind, detailKind: objKind, explicitContainer: true })) {
            addObjectUse(acc, rec, { ...ctx, evidenceField: fieldPath, fallbackKind: objKind })
          }
          scanValueForUses(rec, acc, { ...ctx, detailKind: objKind, evidenceField: fieldPath, depth: ctx.depth + 1, shorteningContext: true })
        }
      }
      continue
    }
    if (PROJECTION_KEYS.includes(nk) && Array.isArray(val)) {
      for (let i = 0; i < val.length; i++) {
        const item = val[i]
        if (item && typeof item === "object" && !Array.isArray(item)) {
          const rec = item as Record<string, unknown>
          if (acc.seenObjects.has(rec)) continue
          const fieldPath = `${ctx.evidenceField ? ctx.evidenceField + "." : ""}${key}[${i}]`
          if (isShorteningEntry(rec, { eventKind: ctx.eventKind, detailKind: objKind, explicitContainer: false })) {
            addObjectUse(acc, rec, { ...ctx, evidenceField: fieldPath, fallbackKind: objKind })
          }
          scanValueForUses(rec, acc, { ...ctx, detailKind: objKind, evidenceField: fieldPath, depth: ctx.depth + 1 })
        }
      }
      continue
    }
    if (val && typeof val === "object" && !Array.isArray(val)) {
      scanValueForUses(val, acc, { ...ctx, detailKind: objKind, evidenceField: `${ctx.evidenceField ? ctx.evidenceField + "." : ""}${key}`, depth: ctx.depth + 1 })
    }
  }

  // Plain text in manager details can contain several emitted D2 markers.
  // Structured shortening records below already describe their own use.
  let scannedMarkers = false
  if (!acc.recordedObjects.has(obj) && !getField(obj, CHARS_KEYS) && !getField(obj, TOKEN_KEYS) && !getField(obj, ESTIMATED_TOKEN_KEYS) && !getField(obj, ROW_KEYS) && !getField(obj, SEQ_KEYS) && !getField(obj, ROUTE_KEYS)) {
    for (const key of Object.keys(obj)) {
      if (!MARKER_TEXT_KEYS.includes(norm(key)) || typeof obj[key] !== "string") continue
      const markers = parseMarkers(obj[key] as string)
      if (!markers.length) continue
      scannedMarkers = true
      for (const [ordinal, marker] of markers.entries()) {
        const field = `${ctx.evidenceField ?? "(event)"}.${key}[${ordinal}]`
        addUse(acc, entryToUse({
          kind: "marker", markerText: marker.markerText, route: marker.route,
          row: marker.row, seq: marker.seq, charsRemoved: marker.charsRemoved,
          retrievalPresent: marker.retrievalPresent, markerPresent: true,
        }, { ...ctx, evidenceField: field, fallbackKind: "marker" }))
      }
      break // Other text aliases on this object may be copies.
    }
  }

  // Direct record (e.g. detail {kind:"shortening", row, charsRemoved, tokensRemoved}).
  const hasNestedShorteningChannel = SHORTENING_CHANNEL_KEYS.some((k) => {
    const f = getField(obj, [k])
    return f && (Array.isArray(f.value) && f.value.length > 0 || (f.value && typeof f.value === "object" && !Array.isArray(f.value)))
  })
  const explicitDirect = contextShortening || kindLooksShortening(objKind)
  if (!acc.recordedObjects.has(obj) && !scannedMarkers && !contextOffer && !hasNestedShorteningChannel && hasShorteningFields(obj) && isShorteningEntry(obj, { eventKind: ctx.eventKind, detailKind: objKind, explicitContainer: explicitDirect })) {
    addObjectUse(acc, obj, { ...ctx, evidenceField: ctx.evidenceField ?? "(event)", fallbackKind: objKind })
  }
  // An aggregate covers only uses nested in this object.
  acc.implicitUseCount -= Math.min(ownCount, acc.implicitUseCount - usesBefore)
  // Offer/refusal details carry shortening_offered/tried/offered but are not use records;
  // still scan nested projection entries (handled above) and record available field names.
  if (contextOffer) {
    const textFields = ["message", "raw", "text", "detail"]
    for (const k of textFields) {
      const v = obj[k]
      if (typeof v === "string" && /shorten/i.test(v)) acc.textMentionsShortening = true
    }
  }
}

export function extractShorteningEvidence(input: {
  arm: Arm
  managerEvents?: ManagerEventRec[]
  transcript?: RawLiveRun["transcript"]
  errors?: string[]
  reason?: string | null
  finalOutput?: string
  toolCalls?: ToolCallRec[]
  toolResultTexts?: Record<number, string>
}): ShorteningEvidenceRec {
  const applicable = input.arm !== "control"
  if (!applicable) {
    return finalizeShortening({
      applicable: false,
      state: "unavailable",
      source: null,
      reason: "not applicable: control arm has no context manager",
      count: null,
      uses: [],
      fieldsAvailable: [],
      note: null,
      explicitCount: null,
      explicitChars: null,
      explicitTokens: null,
    })
  }

  const acc: ExtractionAccumulator = {
    uses: [],
    fieldsAvailable: new Set(),
    channelSeen: false,
    explicitCount: null,
    explicitChars: null,
    explicitTokens: null,
    implicitUseCount: 0,
    source: null,
    seenObjects: new WeakSet<object>(),
    recordedObjects: new WeakSet<object>(),
    seenUseKeys: new Set<string>(),
    seenScalarKeys: new Set<string>(),
    textMentionsShortening: false,
  }

  for (let evIdx = 0; evIdx < (input.managerEvents ?? []).length; evIdx++) {
    const ev = input.managerEvents![evIdx]
    const detail = asRecord(ev.detail)
    const detailKind = asString(detail.kind) ?? asString(detail.type) ?? null
    const hasDetail = Object.keys(detail).length > 0
    if (ev.kind && kindLooksShortening(ev.kind)) acc.source = acc.source ?? "managerEvents:" + ev.kind
    if (detailKind && kindLooksShortening(detailKind)) acc.source = acc.source ?? "managerEvents:" + ev.kind
    if (hasDetail) {
      scanValueForUses(detail, acc, {
        eventSeq: ev.seq ?? null,
        eventKind: ev.kind ?? null,
        detailKind,
        evidenceField: "detail",
        depth: 0,
        occurrenceBase: ev.seq !== null && ev.seq !== undefined ? `mgr:seq=${ev.seq}` : `mgr:idx=${evIdx}`,
        channel: "manager",
      })
    }
    // Refusal/other text mentions shortening offers even when no event was persisted.
    const raw = asString(ev.raw)
    if (raw && /shorten/i.test(raw)) {
      acc.textMentionsShortening = true
      if (ev.kind === "refusal") acc.fieldsAvailable.add("refusal_text_mentions_shortening")
    }
    for (const key of Object.keys(detail)) {
      const nk = norm(key)
      if (nk === "shorteningoffered") acc.fieldsAvailable.add(key)
    }
  }

  // Marker phrases can also survive in transcript/tool previews/final output if the
  // host persisted the projected message. Parse only strict paired markers.
  const scanText = (text: unknown, field: string, occurrenceBase: string, channel: string, mirrors?: Map<string, number>) => {
    if (typeof text !== "string" || !text) return
    const occurrences = new Map<string, number>()
    for (const [ordinal, marker] of parseMarkers(text).entries()) {
      const n = (occurrences.get(marker.markerText) ?? 0) + 1
      occurrences.set(marker.markerText, n)
      if (mirrors && n <= (mirrors.get(marker.markerText) ?? 0)) continue
      acc.source = acc.source ?? field
      acc.fieldsAvailable.add(field)
      addUse(acc, entryToUse({
        kind: "marker",
        markerText: marker.markerText,
        route: marker.route,
        row: marker.row,
        seq: marker.seq,
        charsRemoved: marker.charsRemoved,
        retrievalPresent: marker.retrievalPresent,
        markerPresent: true,
      }, {
        eventSeq: null,
        eventKind: null,
        evidenceField: field,
        fallbackKind: "marker",
        occurrenceBase: `${occurrenceBase}:${field}:${ordinal}`,
        channel,
      }))
    }
    if (mirrors) for (const [marker, count] of occurrences) mirrors.set(marker, Math.max(count, mirrors.get(marker) ?? 0))
    if (/shorten/i.test(text)) acc.textMentionsShortening = true
  }
  for (let ti = 0; ti < (input.transcript ?? []).length; ti++) {
    const t = input.transcript![ti]
    const mirrors = new Map<string, number>()
    scanText(t.text, `transcript[${ti}].text`, `transcript:${ti}`, "transcript", mirrors)
    scanText(input.toolResultTexts?.[ti] ?? t.toolResultPreview, `transcript[${ti}].toolResultPreview`, `transcript:${ti}`, "transcript", mirrors)
  }
  for (let ei = 0; ei < (input.errors ?? []).length; ei++) {
    scanText(input.errors![ei], `errors[${ei}]`, `errors:${ei}`, "errors")
  }
  if (input.reason && !input.errors?.includes(input.reason)) scanText(input.reason, "reason", "reason", "reason")
  // finalOutput is the joined text parts of the last assistant message.
  const assistantTexts = (input.transcript ?? [])
    .filter((t) => t.role === "assistant" && (t.kind === "text" || t.kind === undefined) && typeof t.text === "string")
    .map((t) => t.text!)
  const outputCopied = assistantTexts.some((_, i) => assistantTexts.slice(i).join("\n") === input.finalOutput)
  if (!outputCopied) scanText(input.finalOutput, "finalOutput", "finalOutput", "finalOutput")

  const state: "measured" | "unavailable" = acc.channelSeen || acc.uses.length > 0 ? "measured" : "unavailable"
  let reason: string | null = null
  let note: string | null = null
  if (state === "unavailable") {
    if (acc.textMentionsShortening) {
      reason = "no shortening-use record observed; evidence mentions shortening offers/digest moves only (uses not persisted as records)"
      note = "shortening offer text is not a shortening use; exact counts and token removal are unavailable"
    } else {
      reason = "no shortening-use evidence in manager events or raw evidence"
      note = "absent evidence is reported unavailable, not zero"
    }
  } else if (acc.uses.length === 0 && (acc.explicitCount ?? 0) === 0 && acc.implicitUseCount === 0) {
    note = "explicit shortening channel present with zero uses"
  } else {
    note = "shortening uses extracted from raw evidence; token counts exact only where evidence carried exact numbers"
  }
  return finalizeShortening({
    applicable: true,
    state,
    source: acc.source,
    reason,
    count: state === "measured" ? (acc.explicitCount ?? 0) + acc.implicitUseCount : null,
    uses: acc.uses,
    fieldsAvailable: Array.from(acc.fieldsAvailable).sort(),
    note,
    explicitCount: acc.explicitCount,
    explicitChars: acc.explicitChars,
    explicitTokens: acc.explicitTokens,
  })
}

function finalizeShortening(input: {
  applicable: boolean
  state: "measured" | "unavailable"
  source: string | null
  reason: string | null
  count: number | null
  uses: ShorteningUseRec[]
  fieldsAvailable: string[]
  note: string | null
  explicitCount: number | null
  explicitChars: number | null
  explicitTokens: number | null
}): ShorteningEvidenceRec {
  const uses = input.uses
  const exactCharUses = uses.filter((u) => u.charsRemovedState === "exact").length
  const unknownCharUses = uses.length - exactCharUses
  const exactTokenUses = uses.filter((u) => u.tokensRemovedState === "exact").length
  const unknownTokenUses = uses.length - exactTokenUses

  const knownCharsSum = uses.reduce((a, u) => a + (u.charsRemoved ?? 0), 0)
  const knownTokensSum = uses.reduce((a, u) => a + (u.tokensRemoved ?? 0), 0)
  const estimates = uses.map((u) => u.estimatedTokensRemoved).filter((n): n is number => n !== null && n !== undefined)
  const estimatedTokensRemoved = estimates.length ? estimates.reduce((a, n) => a + n, 0) : null

  let charsRemoved: number | null = null
  let charsRemovedState: "exact" | "partial" | "unavailable" = "unavailable"
  let tokensRemoved: number | null = null
  let tokensRemovedState: "exact" | "partial" | "unavailable" = "unavailable"

  if (input.state === "measured") {
    if (uses.length === 0) {
      if (input.explicitChars !== null) {
        charsRemoved = input.explicitChars
        charsRemovedState = "exact"
      } else if (input.count === 0) {
        charsRemoved = 0
        charsRemovedState = "exact"
      }
      if (input.explicitTokens !== null) {
        tokensRemoved = input.explicitTokens
        tokensRemovedState = "exact"
      } else if (input.count === 0) {
        tokensRemoved = 0
        tokensRemovedState = "exact"
      }
    } else {
      const allCharExact = unknownCharUses === 0
      const anyCharExact = exactCharUses > 0
      if (allCharExact) {
        charsRemoved = knownCharsSum
        charsRemovedState = "exact"
      } else if (anyCharExact || input.explicitChars !== null) {
        charsRemoved = null
        charsRemovedState = "partial"
      }
      if (allCharExact === false && input.explicitChars !== null && anyCharExact === false) {
        // Explicit aggregate total covers all uses only when no per-use entries exist;
        // with per-use entries lacking exact values, do not silently fill.
        charsRemovedState = "partial"
      }
      const allTokenExact = unknownTokenUses === 0
      const anyTokenExact = exactTokenUses > 0
      if (allTokenExact) {
        tokensRemoved = knownTokensSum
        tokensRemovedState = "exact"
      } else if (anyTokenExact) {
        tokensRemoved = null
        tokensRemovedState = "partial"
      }
    }
  }

  const fieldSet = new Set(input.fieldsAvailable)
  const unavailable: string[] = []
  for (const domain of UNAVAILABLE_DOMAINS) {
    if (input.state !== "measured") {
      unavailable.push(domain)
      continue
    }
    if (domain === "charsRemoved" && charsRemovedState === "unavailable") unavailable.push(domain)
    if (domain === "tokensRemoved" && tokensRemovedState === "unavailable") unavailable.push(domain)
    if (domain === "row" || domain === "seq") if (!uses.some((u) => u[domain] !== null)) unavailable.push(domain)
    if (domain === "route") if (!uses.some((u) => u.route !== null)) unavailable.push(domain)
    if (domain === "markerPresent") if (!uses.some((u) => u.markerPresent !== null)) unavailable.push(domain)
    if (domain === "retrievalPresent") if (!uses.some((u) => u.retrievalPresent !== null)) unavailable.push(domain)
  }
  return {
    schema_version: "angle-suite.live.shortening.v1",
    applicable: input.applicable,
    state: input.state,
    source: input.source,
    reason: input.reason,
    count: input.state === "measured" ? (input.count ?? 0) : null,
    uses,
    charsRemoved,
    charsRemovedState,
    tokensRemoved,
    tokensRemovedState,
    estimatedTokensRemoved,
    knownCharsSum: input.state === "measured" || knownCharsSum > 0 ? knownCharsSum : null,
    knownTokensSum: input.state === "measured" || knownTokensSum > 0 ? knownTokensSum : null,
    exactCharUses,
    unknownCharUses,
    exactTokenUses,
    unknownTokenUses,
    fieldsAvailable: input.fieldsAvailable,
    fieldsUnavailable: unavailable,
    note: input.note,
  }
}

export function emptyShorteningEvidence(arm: Arm, reason: string): ShorteningEvidenceRec {
  return finalizeShortening({
    applicable: arm !== "control",
    state: "unavailable",
    source: null,
    reason,
    count: null,
    uses: [],
    fieldsAvailable: [],
    note: "no shortening evidence recorded for this run",
    explicitCount: null,
    explicitChars: null,
    explicitTokens: null,
  })
}

export function summarizeShorteningForReport(s: ShorteningEvidenceRec | undefined): string {
  if (!s) return "unavailable (evidence: shortening record missing)"
  if (!s.applicable) return "n/a (control arm)"
  if (s.state === "unavailable") return `unavailable (evidence: ${s.reason ?? "absent"})`
  const chars = s.charsRemovedState === "exact" ? `${s.charsRemoved}` : s.charsRemovedState === "partial" ? `partial (${s.knownCharsSum} known)` : "unavailable"
  const tokens = s.tokensRemovedState === "exact" ? `${s.tokensRemoved}` : s.tokensRemovedState === "partial" ? `partial (${s.knownTokensSum} known)` : "unavailable"
  return `count ${s.count}; charsRemoved ${chars}; tokensRemoved ${tokens}`
}
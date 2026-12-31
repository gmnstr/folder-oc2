/**
 * `--plugin` proxy that records what a run's summariser actually wrote and what
 * `fold_expand` actually returned, then delegates every decision to the real
 * plugin. Bodies never reach a log line by design (REVIEW-2026-11-13 F2), so a
 * fidelity grader has no artifact to read unless something captures them at the
 * call site; this module is that something and nothing else.
 *
 *   ACP_CAPTURE_OUT=/tmp/work/oc2-fidelity/cap-frozen \
 *     bun checks/support/replay-prod.ts --plugin checks/real-summary-capture.ts ...
 *
 * Output (append-only, one JSON object per line, under `$ACP_CAPTURE_OUT/capture/`):
 *   summaries.jsonl  {seq, at, kind, prompt, outChars, answerTokens, ms, sections, model}
 *   rows.jsonl       {id, role, text, at}          — every row the plugin was shown
 *   expands.jsonl    {seq, handle, page, part, ok, chars, text, pages, reported, error, ms}
 *   dispatches.jsonl {seq, at, order, ids, incoming, incomingIds}
 *                     — per context-hook call: `incoming`/`incomingIds` are what
 *                       the host sent, `order`/`ids` what the plugin left in
 *                       `event.messages` (the array the model is actually sent)
 *   capture.json     {real, argv, startedAt, engine}
 *
 * `dispatches.jsonl` exists so a grader can tell "this row is still in the live
 * window of the final request" from "this row is gone": the harness exempts
 * verbatim-dispatched rows from its recovery oracle, and a grader that ignores
 * the dispatch would report the live window as a loss.
 *
 * With `ACP_CAPTURE_OUT` unset the proxy is a transparent pass-through: the run
 * behaves exactly as a run against `plugin/index.ts` would.
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"

const REAL = process.env.ACP_CAPTURE_REAL_PLUGIN ?? resolve(import.meta.dir, "..", "plugin", "index.ts")
const OUT = process.env.ACP_CAPTURE_OUT ?? ""
const DIR = OUT.length > 0 ? join(OUT, "capture") : ""
let seq = 0
let realModule: any = null

function real(): Promise<any> {
  if (realModule === null) realModule = import(REAL)
  return realModule
}

if (DIR.length > 0) {
  mkdirSync(DIR, { recursive: true })
  writeFileSync(
    join(DIR, "capture.json"),
    JSON.stringify({ real: REAL, engine: process.argv[1], argv: process.argv.slice(2), startedAt: new Date().toISOString() }, null, 2) + "\n",
  )
}

function emit(file: string, payload: Record<string, unknown>): void {
  if (DIR.length === 0) return
  try {
    appendFileSync(join(DIR, file), JSON.stringify(payload) + "\n")
  } catch {
    // A capture failure must never change what the run does. The grader reports
    // the missing file instead of reading a half-written one.
  }
}

/** Same classification the stub uses: a prompt is a rollup when it asks to merge
 *  earlier summaries. Recorded, never acted on. */
function kindOf(prompt: string): "rollup" | "fold" {
  return prompt.startsWith("Merge the conversation summaries") ? "rollup" : "fold"
}

function askedSections(prompt: string): number {
  const headers = prompt.match(/^=== section \d+ of \d+ ===$/gm)
  return headers === null ? 0 : headers.length
}

const seenRows = new Set<string>()

const HANDLE = /<conversation-checkpoint source="folder-oc2" handle="(blk:\d+)">/

/** Row ids of a message array, in dispatch order. Id-less messages are the
 *  envelopes the plugin wrote in place of folded rows: they contribute no id,
 *  and their handle is recorded separately by `handlesOf`. */
function idsOf(messages: any): string[] {
  if (!Array.isArray(messages)) return []
  const ids: string[] = []
  for (const message of messages) {
    if (typeof message?.id === "string" && message.id.length > 0) ids.push(message.id)
  }
  return ids
}

/** Handles of the id-less checkpoint envelopes in a request, in order — the
 *  blocks the model reads *instead of* those rows. */
function handlesOf(messages: any): string[] {
  if (!Array.isArray(messages)) return []
  const found: string[] = []
  for (const message of messages) {
    if (typeof message?.id === "string" && message.id.length > 0) continue
    const text = Array.isArray(message?.content)
      ? message.content.map((part: any) => (typeof part?.text === "string" ? part.text : "")).join("\n")
      : ""
    const hit = HANDLE.exec(text)
    if (hit !== null) found.push(hit[1])
  }
  return found
}

function recordRows(rows: any): void {
  if (!Array.isArray(rows)) return
  for (const row of rows) {
    const id = typeof row?.id === "string" ? row.id : ""
    if (id.length === 0 || seenRows.has(id)) continue
    seenRows.add(id)
    // Same projection the engine's own `widestText` uses, so the grader and the
    // engine's recovery oracle look at the same string.
    const parts: string[] = []
    if (typeof row?.text === "string") parts.push(row.text)
    for (const part of Array.isArray(row?.content) ? row.content : []) {
      if (typeof part?.text === "string") parts.push(part.text)
      for (const inner of Array.isArray(part?.state?.content) ? part.state.content : []) {
        if (typeof inner?.text === "string") parts.push(inner.text)
      }
    }
    const widest = parts.slice().sort((a, b) => b.length - a.length)[0] ?? ""
    emit("rows.jsonl", {
      id,
      role: typeof row?.role === "string" ? row.role : typeof row?.type === "string" ? row.type : "",
      text: widest,
      at: new Date().toISOString(),
    })
  }
}

function wrapGenerate(host: any): any {
  if (host === undefined || host === null) return host
  const text = host.text
  if (typeof text !== "function") return host
  return {
    ...host,
    text: async (args: any) => {
      const prompt = typeof args?.prompt === "string" ? args.prompt : ""
      const started = Date.now()
      const answer = await text.call(host, args)
      const body = typeof answer?.text === "string" ? answer.text : ""
      emit("summaries.jsonl", {
        seq: ++seq,
        at: new Date().toISOString(),
        kind: kindOf(prompt),
        prompt,
        promptChars: Array.from(prompt).length,
        outChars: Array.from(body).length,
        answerTokens: Math.ceil(Array.from(body).length / 4),
        sections: askedSections(prompt),
        model: args?.model ?? null,
        ms: Date.now() - started,
        text: body,
      })
      return answer
    },
  }
}

function wrapTool(toolHost: any): any {
  if (toolHost === undefined || toolHost === null || typeof toolHost.transform !== "function") return toolHost
  return {
    ...toolHost,
    transform: async (fn: any) =>
      toolHost.transform(async (registry: any) => {
        const wrapped = {
          ...registry,
          add: (spec: any) => {
            if (spec === null || typeof spec !== "object" || typeof spec.execute !== "function") {
              registry.add(spec)
              return
            }
            const execute = spec.execute
            registry.add({
              ...spec,
              execute: async (input: any, context: any) => {
                const started = Date.now()
                const answer = await execute.call(spec, input, context)
                const body = String(answer?.content?.[0]?.text ?? "")
                emit("expands.jsonl", {
                  seq: ++seq,
                  handle: typeof input?.handle === "string" ? input.handle : String(input?.handle ?? ""),
                  page: input?.page ?? null,
                  part: input?.part ?? null,
                  depth: input?.depth ?? null,
                  query: typeof input?.query === "string" ? input.query : null,
                  ok: answer?.structured?.error === undefined && answer?.structured?.unavailable === undefined,
                  chars: Array.from(body).length,
                  pages: answer?.structured?.pages ?? null,
                  reported: answer?.structured?.reported ?? null,
                  error: answer?.structured?.error ?? answer?.structured?.unavailable ?? null,
                  ms: Date.now() - started,
                  text: body,
                })
                return answer
              },
            })
          },
        }
        return fn(wrapped)
      }),
  }
}

function wrapCtx(ctx: any): any {
  if (ctx === null || typeof ctx !== "object") return ctx
  const session = ctx.session && typeof ctx.session === "object" ? { ...ctx.session } : ctx.session
  if (session && typeof session.context === "function") {
    const context = session.context
    session.context = async (args: any) => {
      const rows = await context.call(ctx.session, args)
      recordRows(rows)
      return rows
    }
  }
  // The plugin reads rows from the `context` hook's event, not from
  // `session.context()`; wrapping the registration is how the capture sees the
  // request the summariser was actually shown.
  if (session && typeof session.hook === "function") {
    const hook = session.hook
    session.hook = async (name: string, fn: any) => {
      if (name !== "context" || typeof fn !== "function") return hook.call(ctx.session, name, fn)
      return hook.call(ctx.session, name, async (event: any) => {
        recordRows(event?.messages)
        const incoming = idsOf(event?.messages)
        const result = await fn(event)
        // `handleContext` rewrites `event.messages` in place and returns void
        // (`plugin/index.ts:1788`), so the array the model is actually sent is
        // only readable after the hook ran. `ids` are the rows the model still
        // sees verbatim; an id-less envelope message is a folded block.
        const dispatched = idsOf(event?.messages)
        emit("dispatches.jsonl", {
          seq: ++seq,
          at: new Date().toISOString(),
          order: dispatched.length,
          ids: dispatched,
          handles: handlesOf(event?.messages),
          incoming: incoming.length,
          incomingIds: incoming,
        })
        return result
      })
    }
  }
  const experimental = ctx.experimental && typeof ctx.experimental === "object" ? { ...ctx.experimental } : ctx.experimental
  const wrappedExperimental =
    experimental && experimental.generate && typeof experimental.generate === "object"
      ? { ...experimental, generate: { ...experimental.generate, text: wrapGenerate(experimental.generate).text } }
      : experimental
  return {
    ...ctx,
    session,
    experimental: wrappedExperimental,
    generate: ctx.generate && typeof ctx.generate === "object" ? wrapGenerate(ctx.generate) : ctx.generate,
    tool: wrapTool(ctx.tool),
  }
}

async function setup(ctx: any): Promise<any> {
  const module = await real()
  return module.FolderOpenCode.setup(wrapCtx(ctx))
}

export const FolderOpenCode = { id: "folder-oc2", tui: true, setup }
export const readSettings = async (path: string) => (await real()).readSettings(path)
export const parseSettings = async (...args: any[]) => (await real()).parseSettings(...args)
export default FolderOpenCode

/**
 * Moving the daemon's ordered projection onto the request.
 *
 * Kept apart from `index.ts` so the materialisation can be exercised without an
 * OpenCode runtime: this file imports nothing but TypeScript, and `checks/plugin.ts`
 * drives it directly. The shim that talks to `acp-oc2d` decides nothing and this
 * function decides no policy — it applies an answer it was given.
 */

/** The lowered request message. `id` is optional and only present on messages that
 * came from a persisted row; tool results derived from a row carry the tool-call
 * id instead. */
export interface Message {
  readonly id?: string
  readonly role: "system" | "user" | "assistant" | "tool"
  readonly content: ReadonlyArray<Record<string, unknown>>
}

/** One entry of the projection the daemon sends back.
 *
 * The array is the request, in order: a message entry names a row to carry
 * verbatim, a summary entry names text to place where the rows it covers stood.
 * Nothing outside the array is model input, so "not mentioned" means "not sent"
 * — the daemon, not this shim, decides what the conversation looks like. */
export type ProjectionEntry =
  | { kind: "message"; id: string }
  | { kind: "summary"; block: number; text: string; covers: string[] }

/** Materialise the daemon's ordered projection.
 *
 * Entries are consumed in order, so a summary lands where its rows were rather
 * than at the head of the request. A message entry with a non-empty id takes the
 * row with that id; an empty id takes the next id-less row, which is how notices,
 * checkpoints and tool results — rows OC2 never minted an identity for — keep
 * their place. A row the projection does not mention is not sent.
 *
 * Two safety nets stay here because they are about the provider's grammar, not
 * about policy: an id-less tool result whose call is no longer present is
 * dropped (an orphaned result is rejected outright), and a projection that would
 * empty a non-empty conversation restores the original messages — a request the
 * provider refuses is worse than one that is merely large. */
export function applyProjection(
  messages: ReadonlyArray<Message>,
  projection: ReadonlyArray<ProjectionEntry>,
): Message[] {
  if (projection.length === 0) return messages as Message[]
  const byId = new Map<string, Message[]>()
  const idless: Message[] = []
  for (const message of messages) {
    if (message.id) {
      const list = byId.get(message.id)
      if (list) list.push(message)
      else byId.set(message.id, [message])
    } else {
      idless.push(message)
    }
  }
  let cursor = 0
  const out: Message[] = []
  for (const entry of projection) {
    if (entry.kind === "summary") {
      const text = typeof entry.text === "string" ? entry.text.trim() : ""
      if (text.length > 0) out.push({ role: "user", content: [{ type: "text", text }] } as Message)
      continue
    }
    if (entry.id) {
      const list = byId.get(entry.id)
      const taken = list?.shift()
      if (taken) {
        out.push(taken)
        if (list && list.length === 0) byId.delete(entry.id)
      }
      continue
    }
    const next = idless[cursor]
    cursor += 1
    if (next) out.push(next)
  }
  // A tool result whose call did not survive is not a message the provider will
  // accept. The projection should never produce one — the kernel refuses to fold
  // inside a declared group — but a history written before groups existed can
  // still yield it, and cutting the result out here would change the input on a
  // guess. So the whole projection is refused instead and the request goes out as
  // it arrived: a larger request is recoverable, a broken sequence is not. The
  // owner is read from the rows as they arrived; a call id nobody claims is
  // unknown, and an unknown call keeps its result rather than guessing.
  const calls = new Set<string>()
  const owner = new Map<string, string>()
  for (const message of messages) {
    if (!message.id) continue
    for (const part of message.content ?? []) {
      if (part?.type === "tool-call" && typeof part.id === "string") owner.set(String(part.id), message.id)
    }
  }
  for (const message of out) {
    for (const part of message.content ?? []) {
      if (part?.type === "tool-call" && typeof part.id === "string") calls.add(String(part.id))
    }
  }
  // An owner a summary stands for is replaced on purpose, and its result goes
  // with it; that is the projection working, not an orphan.
  const covered = new Set<string>()
  for (const entry of projection) {
    if (entry.kind !== "summary") continue
    for (const id of entry.covers ?? []) covered.add(String(id))
  }
  // A result whose owner was neither kept nor replaced is a projection this
  // adapter cannot serve: dropping the result would change the input on a guess,
  // and keeping it hands the provider a call that is not there. Refuse the whole
  // projection instead.
  const held = (message: Message): string | undefined => {
    if (message.id || message.role !== "tool") return undefined
    const result = (message.content ?? []).find(
      (part) => part?.type === "tool-result" && typeof part.id === "string",
    )
    if (result === undefined) return undefined
    const call = String(result.id)
    if (calls.has(call)) return undefined
    return owner.get(call)
  }
  if (out.some((message) => held(message) !== undefined && !covered.has(held(message)!))) {
    return messages as Message[]
  }
  const kept = out.filter((message) => {
    const replaced = held(message)
    return replaced === undefined || !covered.has(replaced)
  })
  if (kept.length === 0) return messages as Message[]
  return kept
}

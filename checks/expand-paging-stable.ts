// Paging must not silently change under a caller. The daemon cuts an expansion
// into pages by the live state of the block on every call. A background fold can
// commit between two page requests, so page 2 may name a different page count
// than page 1 did (observed in replay-prod default-wiring-200k: page 1 said
// "8 page(s)", the walk later served 15). A model that walks the pages it was
// told about would then read a gap or a duplicate as complete.
//
// Contract pinned here: when a later page's reply names a different page count
// from the one the walk started with, expand() refuses with a clear "start again
// at page 1" message. It must not return the changed count as if nothing moved.
//
//   bun checks/expand-paging-stable.ts     (stub daemon, no real daemon needed)

import { expand, type RetrievalTarget } from "../plugin/retrieval.ts"

let failures = 0
let passed = 0
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1
    console.log(`ok   ${name}${detail ? ` ${detail}` : ""}`)
  } else {
    failures += 1
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
  }
}

// A stub backend that answers each call from a script. `replies[i]` is the
// reply to the i-th call; the second call's cut has moved since the first.
function target(replies: unknown[]): RetrievalTarget {
  const queue = [...replies]
  return {
    session: "ses_paging_stable",
    timeoutMs: 1000,
    backend: {
      async call() {
        const next = queue.shift()
        if (next === undefined) throw new Error("stub ran out of replies")
        return next
      },
    },
  }
}

const row = (id: string, text: string) => ({ handle: `row:${id}`, kind: "row", tier: null, text, id })

// Page 1 of a two-page cut; then a background commit moves the cut to three pages.
const moved = target([
  { ok: true, items: [row("1", "alpha"), row("2", "bravo")], page: 1, pages: 2 },
  { ok: true, items: [row("3", "charlie")], page: 2, pages: 3 },
])

const first = await expand(moved, "blk:13", "full", 1)
check("page 1 is served", first.ok === true)

const second = await expand(moved, "blk:13", "full", 2)
const silent = second.ok === true && second.pages === 3
check(
  "a page count that changed mid-walk is refused, not passed through",
  !silent,
  silent ? "(page 2 reported 3 pages after page 1 reported 2; served silently)" : "",
)
check(
  "the refusal tells the model to start again at page 1",
  second.ok === false && /page 1|start again|restart/i.test(second.ok === false ? (second as { error?: string; reason?: string }).error ?? (second as { reason?: string }).reason ?? "" : ""),
)

// A merge can move the handle's rows into a larger block and leave the count alone. The
// pages are then cut from other rows, so this too must start again.
const merged = target([
  { ok: true, items: [row("1", "alpha")], page: 1, pages: 2 },
  { ok: true, items: [row("9", "kilo")], page: 2, pages: 2, served: "b14" },
])
await expand(merged, "blk:13", "full", 1)
const other = await expand(merged, "blk:13", "full", 2)
check("a walk whose block was merged away is refused even at the same count", other.ok === false)

// A stable walk is unaffected: same count on every page is served as before.
const stable = target([
  { ok: true, items: [row("1", "alpha")], page: 1, pages: 2 },
  { ok: true, items: [row("2", "bravo")], page: 2, pages: 2 },
])
await expand(stable, "blk:13", "full", 1)
const steady = await expand(stable, "blk:13", "full", 2)
check("a stable two-page walk still serves page 2", steady.ok === true && steady.pages === 2)

console.log(`\n${passed} passed, ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)

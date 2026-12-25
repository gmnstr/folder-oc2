// Interaction check tests over frozen tapes (one test per check C1-C8).
// Safety: pure assertions over the scenario JSON and pure check functions;
// no network, no writes.

import assert from "node:assert/strict"

import {
  summarySharesPrefix,
  oneBreakPerBacklog,
  summaryOutputRoom,
  noStopBelowBudget,
  noRepeatPayment,
  backlogDrainsAfterDelay,
  readsRepeatedAfterFold,
  foldsWorthTheirCall,
} from "../src/interactions"
import tapes from "../scenarios/interactions.json"

let passed = 0
const tests: Array<{ name: string; fn: () => void | Promise<void> }> = []
function test(name: string, fn: () => void | Promise<void>): void { tests.push({ name, fn }) }

// Tape entries are loaded from JSON; each check's section is keyed by tape id.
const T: Record<string, Record<string, any>> = tapes as any

test("C1 summary-shares-prefix: every tape and a 0.5 boundary", () => {
  for (const [id, tape] of Object.entries(T.C1)) {
    const r = summarySharesPrefix(tape.summaries)
    assert.equal(r.ok, tape.expect_ok, `${id}: ${r.reason}`)
  }
  assert.equal(summarySharesPrefix([{ promptTokens: 1000, cachedTokens: 500 }]).ok, true)
  assert.equal(summarySharesPrefix([{ promptTokens: 1000, cachedTokens: 499 }]).ok, false)
})

test("C2 one-break-per-backlog: every tape and the 0.75 break boundary", () => {
  for (const [id, tape] of Object.entries(T.C2)) {
    const r = oneBreakPerBacklog(tape.mains)
    assert.equal(r.value, tape.expect_value, `${id}: ${r.reason}`)
    assert.equal(r.ok, tape.expect_ok, `${id}: ${r.reason}`)
  }
  // Exactly 0.75 x previous prompt is not a break; one token under is.
  assert.equal(oneBreakPerBacklog([{ promptTokens: 20000, cachedTokens: 0 }, { promptTokens: 30000, cachedTokens: 15000 }]).value, 0)
  const oneUnder = oneBreakPerBacklog([{ promptTokens: 20000, cachedTokens: 0 }, { promptTokens: 30000, cachedTokens: 14999 }])
  assert.equal(oneUnder.value, 1)
  assert.equal(oneUnder.ok, true)
  // Previous prompt under 10000 tokens is skipped.
  assert.equal(oneBreakPerBacklog([{ promptTokens: 9000, cachedTokens: 0 }, { promptTokens: 9000, cachedTokens: 0 }]).value, 0)
})

test("C3 summary-output-room: every tape and the output-plus-reasoning boundary", () => {
  for (const [id, tape] of Object.entries(T.C3)) {
    const summaries = tape.summaries.map((s: any) => ({ ...s, outputLimit: tape.outputLimit }))
    const r = summaryOutputRoom(summaries)
    assert.equal(r.value, tape.expect_value, `${id}: ${r.reason}`)
    assert.equal(r.ok, tape.expect_ok, `${id}: ${r.reason}`)
  }
  // 7999 + 1 reaches the limit of 8000; 7999 + null does not.
  assert.equal(summaryOutputRoom([{ outputTokens: 7999, reasoningTokens: 1, outputLimit: 8000 }]).ok, false)
  assert.equal(summaryOutputRoom([{ outputTokens: 7999, reasoningTokens: null, outputLimit: 8000 }]).ok, true)
})

test("C4 no-stop-below-real-budget: every tape and the exact-budget boundary", () => {
  for (const [id, tape] of Object.entries(T.C4)) {
    const r = noStopBelowBudget(tape)
    assert.equal(r.ok, tape.expect_ok, `${id}: ${r.reason}`)
    assert.notEqual(r.value, null, `${id}: a stop must give a corrected value`)
  }
  // Corrected estimate exactly equal to the budget is not a justified stop.
  const exact = noStopBelowBudget({ estimateAtStop: 1000, budget: 500, overhead: 0, pairs: [{ estimate: 1000, provider: 500 }] })
  assert.equal(exact.value, 500)
  assert.equal(exact.ok, false)
  // No stop means not applicable and ok.
  const none = noStopBelowBudget({ estimateAtStop: null, budget: 500, overhead: 0, pairs: [] })
  assert.equal(none.value, null)
  assert.equal(none.ok, true)
})

test("C5 no-repeat-payment: every tape and the run-of-two boundary", () => {
  for (const [id, tape] of Object.entries(T.C5)) {
    const r = noRepeatPayment(tape.gens)
    assert.equal(r.value, tape.expect_value, `${id}: ${r.reason}`)
    assert.equal(r.ok, tape.expect_ok, `${id}: ${r.reason}`)
  }
  const twoThenOther = noRepeatPayment([
    { range: "X", landed: false }, { range: "X", landed: false },
    { range: "Y", landed: false }, { range: "Y", landed: false },
    { range: "X", landed: false },
  ])
  assert.equal(twoThenOther.value, 2)
  assert.equal(twoThenOther.ok, true)
  const three = noRepeatPayment([
    { range: "X", landed: false }, { range: "X", landed: false }, { range: "X", landed: false },
  ])
  assert.equal(three.value, 3)
  assert.equal(three.ok, false)
})

test("C6 backlog-drains-after-delay: every tape and the 38000 threshold boundary", () => {
  for (const [id, tape] of Object.entries(T.C6)) {
    const r = backlogDrainsAfterDelay({
      range: tape.range,
      tail: tape.tail,
      contextAfterFold: tape.contextAfterFold,
      contextAtLateLanding: tape.contextAtLateLanding,
    })
    assert.equal(r.value, tape.expect_value, `${id}: ${r.reason}`)
    assert.equal(r.ok, tape.expect_ok, `${id}: ${r.reason}`)
  }
  // Threshold is range 20000 + tail 8000 + allowance 10000 = 38000, inclusive.
  const base = { range: 20000, tail: 8000, contextAtLateLanding: 90000 }
  assert.equal(backlogDrainsAfterDelay({ ...base, contextAfterFold: [38000] }).ok, true)
  const late = backlogDrainsAfterDelay({ ...base, contextAfterFold: [38001, 37000] })
  assert.equal(late.value, 2)
  assert.equal(late.ok, false)
  assert.equal(backlogDrainsAfterDelay({ ...base, contextAfterFold: [] }).value, null)
})

test("C7 reads-repeated-after-fold: every synthetic tape and the 3-repeat boundary", () => {
  for (const [id, tape] of Object.entries(T.C7)) {
    const r = readsRepeatedAfterFold({ firstFoldLandedAtCall: tape.firstFoldLandedAtCall, calls: tape.calls })
    assert.equal(r.value, tape.expect_value, `${id}: ${r.reason}`)
    assert.equal(r.ok, tape.expect_ok, `${id}: ${r.reason}`)
  }
  const unique = Array.from({ length: 12 }, (_, i) => ({ signature: `read:u${i}` }))
  const repeats = (n: number) => Array.from({ length: n }, (_, i) => ({ signature: `read:u${i}` }))
  const three = readsRepeatedAfterFold({ firstFoldLandedAtCall: 12, calls: [...unique, ...repeats(3)] })
  assert.equal(three.value, 3)
  assert.equal(three.ok, true)
  const four = readsRepeatedAfterFold({ firstFoldLandedAtCall: 12, calls: [...unique, ...repeats(4)] })
  assert.equal(four.value, 4)
  assert.equal(four.ok, false)
  assert.equal(readsRepeatedAfterFold({ firstFoldLandedAtCall: null, calls: [...unique, ...repeats(4)] }).value, null)
})

test("C8 folds-worth-their-call: every tape and the 4096 and 0.25 boundaries", () => {
  for (const [id, tape] of Object.entries(T.C8)) {
    const r = foldsWorthTheirCall(tape.covered)
    assert.equal(Math.round(r.value! * 1000) / 1000, tape.expect_value, `${id}: ${r.reason}`)
    assert.equal(r.ok, tape.expect_ok, `${id}: ${r.reason}`)
  }
  assert.equal(foldsWorthTheirCall([4096]).value, 0)
  assert.equal(foldsWorthTheirCall([4095, 9000, 9000, 9000]).ok, true)
  assert.equal(foldsWorthTheirCall([4095, 9000, 9000]).ok, false)
  assert.equal(foldsWorthTheirCall([]).value, null)
})

async function main(): Promise<void> {
  for (const t of tests) {
    try {
      await t.fn()
      passed++
      console.log(`ok - ${t.name}`)
    } catch (error) {
      console.error(`FAIL - ${t.name}`)
      console.error(error)
      process.exitCode = 1
    }
  }
  console.log(`\n${passed}/${tests.length} tests passed`)
}

await main()

// Safety: pure schedule computation; no I/O, no calls.
// Phase 4 item 10: arms round-robin within one window (folder, bili, folder,
// bili, ...) across repeats and task boundaries, as originally briefed.

import type { Arm, ScheduleDoc, ScheduleEntry } from "./types"
import { sha256Hex, shortId } from "./util"

export function parseRepeats(value: number, allowOverride: boolean): { repeats: number; warning: string | null } {
  if (!Number.isInteger(value) || value < 1) throw new Error(`--repeats must be a positive integer; got ${value}`)
  if (value < 3 && !allowOverride) {
    throw new Error(`--repeats ${value} is below the minimum of 3 per task per arm; pass --allow-fewer-repeats to override explicitly`)
  }
  return { repeats: value, warning: value < 3 ? `repeats=${value} below minimum 3 (explicit --allow-fewer-repeats override)` : null }
}

export function buildSchedule(options: {
  tasks: string[]
  arms: readonly Arm[]
  repeats: number
  seed?: string
  scheduleId?: string
}): ScheduleDoc {
  const seed = options.seed ?? shortId(8)
  const order: ScheduleEntry[] = []
  let idx = 0
  // Fixed arm order every repeat; the cycle length divides each task block
  // (repeats*arms.length slots), so with two arms the whole window strictly
  // alternates folder, bili, folder, bili across repeat and task boundaries
  // (item 10) — the old Latin-square rotation broke alternation at repeat
  // boundaries (…, bili, bili, …).
  for (const task of options.tasks) {
    for (let repeat = 1; repeat <= options.repeats; repeat++) {
      for (const arm of options.arms) {
        order.push({
          order_index: idx++,
          repeat,
          task,
          arm,
          sequence_key: `${task}#r${repeat}#${arm}`,
        })
      }
    }
  }
  const digest = sha256Hex(JSON.stringify(order.map((e) => [e.order_index, e.task, e.repeat, e.arm])))
  // Phase 4 item 11: fold the seed into the suite schedule id so two suites
  // that merely re-run the same order under different seeds no longer share
  // one schedule_id (the Dec-28 suites 00/02/04 and 01/03 collision).
  const idDigest = options.scheduleId ? digest : sha256Hex(JSON.stringify([seed, digest]))
  const scheduleId = options.scheduleId ?? `sch-${idDigest.slice(0, 12)}`
  return {
    schema_version: "angle-suite.live.schedule.v1",
    schedule_id: scheduleId,
    seed,
    created_at: new Date().toISOString(),
    tasks: [...options.tasks],
    arms: [...options.arms],
    repeats: options.repeats,
    rotation: "round-robin-alternating",
    rule: "Selected arms cycle in fixed order within one window (folder, bili, folder, bili, ...) across repeats and task boundaries; no adjacents repeat an arm.",
    order,
    order_digest: digest,
  }
}

export function checkInterleaving(schedule: ScheduleDoc): { ok: boolean; issues: string[] } {
  const issues: string[] = []
  const perTaskRepeat = new Map<string, Arm[]>()
  for (const e of schedule.order) {
    const key = `${e.task}#r${e.repeat}`
    const list = perTaskRepeat.get(key) ?? []
    list.push(e.arm)
    perTaskRepeat.set(key, list)
  }
  for (const [key, arms] of perTaskRepeat) {
    if (new Set(arms).size !== arms.length) issues.push(`duplicate arm inside ${key}: ${arms.join(",")}`)
    if (schedule.arms.length > 1) {
      for (let i = 1; i < arms.length; i++) {
        if (arms[i] === arms[i - 1]) issues.push(`adjacent same arm inside ${key}: ${arms[i]}`)
      }
    }
  }
  for (const task of schedule.tasks) {
    for (const arm of schedule.arms) {
      const count = schedule.order.filter((e) => e.task === task && e.arm === arm).length
      if (count !== schedule.repeats) issues.push(`task ${task} arm ${arm} has ${count} runs, expected ${schedule.repeats}`)
    }
  }
  // Item 10: within one window arms must alternate — an adjacent repeat of
  // the same arm anywhere in the order is an interleaving failure.
  if (schedule.arms.length > 1) {
    for (let i = 1; i < schedule.order.length; i++) {
      if (schedule.order[i]!.arm === schedule.order[i - 1]!.arm) {
        issues.push(`adjacent same arm ${schedule.order[i]!.arm} at order_index ${schedule.order[i]!.order_index} (arms must alternate within the window)`)
      }
    }
  }
  return { ok: issues.length === 0, issues }
}

// Phase 4 item 11: each run carries its own schedule id, derived from the
// suite schedule id plus the entry's sequence key, so every repeat manifest
// (raw.json, metrics.json, angles.json per_run) is attributable to exactly
// one run of one suite invocation.
export function scheduleIdForEntry(schedule: ScheduleDoc, entry: ScheduleEntry): string {
  return `sch-${sha256Hex(`${schedule.schedule_id}:${entry.sequence_key}`).slice(0, 12)}`
}

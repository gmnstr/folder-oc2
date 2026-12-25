// Safety: pure schedule computation; no I/O, no calls.
// Deterministic Latin-square A-B-C rotation per task so no arm runs in a block.

import type { Arm, ScheduleDoc, ScheduleEntry } from "./types"
import { sha256Hex, shortId } from "./util"

export function parseRepeats(value: number, allowOverride: boolean): { repeats: number; warning: string | null } {
  if (!Number.isInteger(value) || value < 1) throw new Error(`--repeats must be a positive integer; got ${value}`)
  if (value < 3 && !allowOverride) {
    throw new Error(`--repeats ${value} is below the minimum of 3 per task per arm; pass --allow-fewer-repeats to override explicitly`)
  }
  return { repeats: value, warning: value < 3 ? `repeats=${value} below minimum 3 (explicit --allow-fewer-repeats override)` : null }
}

export function rotatedArms(arms: readonly Arm[], shift: number): Arm[] {
  if (arms.length === 0) return []
  const offset = ((shift % arms.length) + arms.length) % arms.length
  return [...arms.slice(offset), ...arms.slice(0, offset)]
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
  for (const task of options.tasks) {
    for (let repeat = 1; repeat <= options.repeats; repeat++) {
      const armsForRepeat = rotatedArms(options.arms, repeat - 1)
      for (const arm of armsForRepeat) {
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
  const scheduleId = options.scheduleId ?? `sch-${digest.slice(0, 12)}`
  return {
    schema_version: "angle-suite.live.schedule.v1",
    schedule_id: scheduleId,
    seed,
    created_at: new Date().toISOString(),
    tasks: [...options.tasks],
    arms: [...options.arms],
    repeats: options.repeats,
    rotation: "latin-square",
    rule: "Per task, repeat r runs the selected arms rotated left by r-1 (A-B-C, B-C-A, C-A-B for r=1..3); never blocks of one arm.",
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
  let consecutive = 1
  for (let i = 1; i < schedule.order.length; i++) {
    if (schedule.order[i]!.arm === schedule.order[i - 1]!.arm) {
      consecutive++
      if (consecutive > schedule.arms.length) issues.push(`arm ${schedule.order[i]!.arm} appears more than ${schedule.arms.length} times consecutively at order_index ${schedule.order[i]!.order_index}`)
    } else consecutive = 1
  }
  return { ok: issues.length === 0, issues }
}

// Safety: pure derivation from manager events; no I/O, no network.
// Waiting evidence comes only from the folder plugin's own events. Absent evidence reads
// unavailable with null numbers, never zero.

import type { Arm, ManagerEventRec, WaitingEvidenceRec } from "./types"
import { asRecord } from "./util"

const LONG_WAIT_MS = 8500

function nullFields(): Omit<WaitingEvidenceRec, "schema_version" | "applicable" | "state" | "reason"> {
  return {
    turns: null,
    waitedTurns: null,
    waitedMs: null,
    longestWaitMs: null,
    over8sTurns: null,
    limitReached: null,
    limitNotSent: null,
    lowestAnswerTokens: null,
    shortenedTurns: null,
    shortenedResults: null,
    shortenedTurnsAtLimit: null,
    summaryCalls: null,
    duplicateCalls: null,
    duplicateAnswered: null,
    duplicateCostUsd: null,
  }
}

export function extractWaitingEvidence(input: { arm: Arm; managerEvents?: ManagerEventRec[] }): WaitingEvidenceRec {
  if (input.arm !== "folder") {
    return {
      schema_version: "angle-suite.live.waiting.v1",
      applicable: false,
      state: "unavailable",
      reason: `not applicable: ${input.arm} arm has no folder admission waits`,
      ...nullFields(),
    }
  }

  const events = input.managerEvents ?? []
  const admissions = events.filter((ev) => ev.kind === "admission")
  const blocked = admissions.map((ev) => asRecord(ev.detail).blocked_ms).filter((v): v is number => typeof v === "number")
  if (blocked.length === 0) {
    return {
      schema_version: "angle-suite.live.waiting.v1",
      applicable: true,
      state: "unavailable",
      reason: "no admission event carries blocked_ms",
      ...nullFields(),
    }
  }

  const waitedMsOf = (ev: ManagerEventRec): number => {
    const v = asRecord(ev.detail).blocked_ms
    return typeof v === "number" ? v : 0
  }
  const waitLimits = events.filter((ev) => ev.kind === "wait_limit")
  // The answer room each wait_limit event reports; a record without a numeric one is left out.
  const answerRooms = waitLimits.map((ev) => asRecord(ev.detail).answer_tokens).filter((v): v is number => typeof v === "number")
  const shortenedOf = (ev: ManagerEventRec): unknown[] => {
    const uses = asRecord(ev.detail).shorteningUses
    return Array.isArray(uses) ? uses : []
  }
  const shortened = admissions.filter((ev) => shortenedOf(ev).length > 0)
  const summaries = events.filter((ev) => ev.kind === "usage" && asRecord(ev.detail).call === "summary")
  const duplicates = summaries.filter((ev) => asRecord(ev.detail).duplicate === true)
  const duplicateCosts = duplicates
    .map((ev) => asRecord(ev.detail).costUsd)
    .filter((v): v is number => typeof v === "number")

  // A refused turn waited too: its wait counts, and its request does not, since none was sent.
  const turns = events.filter((ev) => ev.kind === "admission" || ev.kind === "refusal")
  const waitedEvents = turns.filter((ev) => waitedMsOf(ev) > 0)
  return {
    schema_version: "angle-suite.live.waiting.v1",
    applicable: true,
    state: "measured",
    reason: null,
    turns: admissions.length,
    waitedTurns: waitedEvents.length,
    waitedMs: turns.reduce((sum, ev) => sum + waitedMsOf(ev), 0),
    longestWaitMs: turns.reduce((max, ev) => Math.max(max, waitedMsOf(ev)), 0),
    over8sTurns: turns.filter((ev) => waitedMsOf(ev) > LONG_WAIT_MS).length,
    limitReached: waitLimits.length,
    limitNotSent: waitLimits.filter((ev) => asRecord(ev.detail).sent === false).length,
    lowestAnswerTokens: answerRooms.length > 0 ? Math.min(...answerRooms) : null,
    shortenedTurns: shortened.length,
    shortenedResults: shortened.reduce((sum, ev) => sum + shortenedOf(ev).length, 0),
    shortenedTurnsAtLimit: shortened.filter((ev) => asRecord(ev.detail).reason === "wait_limit").length,
    summaryCalls: summaries.length,
    duplicateCalls: events.filter((ev) => ev.kind === "summary_duplicate").length,
    duplicateAnswered: duplicates.filter((ev) => asRecord(ev.detail).outcome === "answered").length,
    duplicateCostUsd: duplicateCosts.length > 0 ? duplicateCosts.reduce((sum, v) => sum + v, 0) : null,
  }
}

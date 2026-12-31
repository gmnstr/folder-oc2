// A clock the probe harness moves by hand.
//
// Cache TTLs are the one input a probe cannot obtain by waiting: a 5-minute
// ephemeral cache would cost five real minutes per case and would still race the
// machine. Every timestamp the proxy writes and every expiry the stub evaluates
// reads `Clock.now()`, so a scenario advances time by declaring it. The proxy is
// the only place that turns this into an ISO string, so a record's wall clock is
// the scenario's clock, not the host's.

export interface Clock {
  /** Milliseconds since the epoch, as this run counts them. */
  now(): number
  /** Move the clock forward. Never moves it backwards: a scenario that needs a
   * second, later timeline builds a second clock. */
  advance(ms: number): void
}

/** A clock that starts at a fixed instant and only moves when told to. */
export function createClock(startMs = Date.parse("2026-11-30T00:00:00.000Z")): Clock {
  let at = startMs
  return {
    now: () => at,
    advance(ms: number) {
      if (!Number.isFinite(ms) || ms < 0) throw new Error(`a clock cannot advance by ${String(ms)}`)
      at += ms
    },
  }
}

/** The host clock, for a live capture where time is not a variable. */
export function wallClock(): Clock {
  return { now: () => Date.now(), advance() {
    throw new Error("the wall clock cannot be advanced")
  } }
}

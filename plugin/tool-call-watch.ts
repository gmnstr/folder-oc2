// Whether the model called a tool in the answer to a summary request, and whether it reasoned
// without answering for too long.
//
// `session.generate` returns the answer's text and drops everything else, so a tool call that came
// with some text would pass for a summary. The host shows the provider's response to its
// `http.response` hook, and the call is visible there.

/** How the provider formats spell a tool call in a response body. Text the model wrote stands inside
 * a JSON string there, where its quotes are escaped, so it cannot match. */
const TOOL_CALL =
  /"tool_calls"\s*:\s*\[\s*\{|"(?:function_call|functionCall|toolUse)"\s*:\s*\{|"type"\s*:\s*"[\w.-]*(?:tool_use|tool[_-]call|function_call)[\w.-]*"/

/** Reasoning output, per format: Anthropic thinking deltas, OpenAI chat `reasoning_content` or
 * `reasoning` with text in it, and OpenAI responses reasoning deltas. */
const REASONING =
  /"type"\s*:\s*"thinking_delta"|"(?:reasoning_content|reasoning)"\s*:\s*"[^"]|"type"\s*:\s*"response\.reasoning[\w.]*delta"/

/** The visible answer text, per format: Anthropic text deltas, OpenAI chat content with text in it,
 * OpenAI responses output text deltas, and a content part `{"type":"text","text":"..."}` with text in
 * it, in either key order. A reasoning part (`"reasoning.text"`) is not `"text"`, so it does not match. */
const ANSWER_TEXT =
  /"type"\s*:\s*"text_delta"|"content"\s*:\s*"[^"]|"type"\s*:\s*"response\.output_text\.delta"|"type"\s*:\s*"text"\s*,\s*"text"\s*:\s*"[^"]|"text"\s*:\s*"(?:[^"\\]|\\.)+"\s*,\s*"type"\s*:\s*"text"/

/** Longer than anything the patterns above match, for one that is split between two chunks. */
const OVERLAP = 256

export interface ToolCallWatch {
  /** The host showed a response of this session's `session.generate`. */
  readonly seen: boolean
  /** One of them holds a tool call. */
  readonly called: boolean
  /** The response reasoned past the threshold with no answer text and no tool call, and its stream
   * was cancelled so that the provider stops generating. */
  readonly abandoned: boolean
  /** Resolves when the response is abandoned. It never resolves for a response that is not. */
  readonly whenAbandoned: Promise<void>
  readonly stopped: boolean
  /** Takes the hook away. A response that is already passing is still read to its end. */
  stop(): Promise<void>
}

/** Watches the responses to a session's `session.generate` until it is stopped. The hook stands only
 * while a summary is asked for, so no other request passes through it for longer than that, and it
 * leaves those as they are. Each chunk is read as it passes: nothing is held back.
 *
 * With `abandonAfterMs`, a response that has shown reasoning but no answer text and no tool call when
 * that many milliseconds have passed since its reasoning was first seen is cut off. An answer or a tool
 * call before that means no timer. Reasoning that starts late is timed from its own start, so it is
 * not skipped. A response in no format this knows is never cut off. The timer does not wait for a
 * chunk, so a silent stream still reaches it.
 *
 * A fold has at most one summary call in flight plus one duplicate (`askWithDuplicate`), so two such calls
 * can be in flight in one session. Two calls at a time cannot be told apart: a tool call in either then
 * counts for both, which costs a second request and never lets a call through. */
export async function watchToolCalls(ctx: any, sessionID: string, abandonAfterMs?: number): Promise<ToolCallWatch> {
  const state = { seen: false, called: false, abandoned: false, stopped: false }
  let resolveAbandoned: () => void = () => {}
  const whenAbandoned = new Promise<void>((resolve) => (resolveAbandoned = resolve))
  // Set by the response being read: stops its timer.
  let disarm: () => void = () => {}
  const registration = await ctx.session.hook("http.response", (event: any) => {
    if (state.stopped || event?.kind !== "generate" || String(event?.sessionID ?? "") !== sessionID) return
    state.seen = true
    const response = event.response as Response
    if (response.body === null) return
    const source = response.body.getReader()
    const decoder = new TextDecoder()
    let tail = ""
    let reasoning = false
    let answer = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let started = false
    const clear = () => {
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
    }
    disarm = clear
    const abandon = () => {
      timer = undefined
      if (state.called || answer || !reasoning || state.stopped) return
      state.abandoned = true
      resolveAbandoned()
      void source.cancel().catch(() => undefined)
    }
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const read = await source.read().then((result) => ({ result }), (error: unknown) => ({ error }))
        if ("error" in read) {
          clear()
          controller.error(read.error)
          return
        }
        const next = read.result
        if (next.done) {
          clear()
          controller.close()
          return
        }
        const text = tail + decoder.decode(next.value, { stream: true })
        if (!state.called && TOOL_CALL.test(text)) state.called = true
        if (!reasoning && REASONING.test(text)) reasoning = true
        if (!answer && ANSWER_TEXT.test(text)) {
          answer = true
          clear()
        }
        if (state.called) clear()
        tail = text.slice(-OVERLAP)
        // The timer starts when reasoning is first seen and runs on its own, so a silent stream reaches
        // it too. Before reasoning there is nothing to cut, so a timer started by an earlier chunk
        // would fire too soon and be spent.
        if (abandonAfterMs !== undefined && reasoning && !started && !answer && !state.called) {
          started = true
          timer = setTimeout(abandon, abandonAfterMs)
        }
        controller.enqueue(next.value)
      },
      cancel(reason) {
        clear()
        return source.cancel(reason)
      },
    })
    event.response = new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    })
  })
  return {
    get seen() {
      return state.seen
    },
    get called() {
      return state.called
    },
    get abandoned() {
      return state.abandoned
    },
    whenAbandoned,
    get stopped() {
      return state.stopped
    },
    async stop() {
      if (state.stopped) return
      state.stopped = true
      disarm()
      await registration?.dispose?.()
    },
  }
}

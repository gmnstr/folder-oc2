// Whether the model called a tool in the answer to a summary request.
//
// `session.generate` returns the answer's text and drops everything else, so a tool call that came
// with some text would pass for a summary. The host shows the provider's response to its
// `http.response` hook, and the call is visible there.

/** How the provider formats spell a tool call in a response body. Text the model wrote stands inside
 * a JSON string there, where its quotes are escaped, so it cannot match. */
const TOOL_CALL =
  /"tool_calls"\s*:\s*\[\s*\{|"(?:function_call|functionCall|toolUse)"\s*:\s*\{|"type"\s*:\s*"[\w.-]*(?:tool_use|tool[_-]call|function_call)[\w.-]*"/

/** Longer than anything `TOOL_CALL` matches, for one that is split between two chunks. */
const OVERLAP = 256

export interface ToolCallWatch {
  /** The host showed a response of this session's `session.generate`. */
  readonly seen: boolean
  /** One of them holds a tool call. */
  readonly called: boolean
  readonly stopped: boolean
  /** Takes the hook away. A response that is already passing is still read to its end. */
  stop(): Promise<void>
}

/** Watches the responses to a session's `session.generate` until it is stopped. The hook stands only
 * while a summary is asked for, so no other request passes through it for longer than that, and it
 * leaves those as they are. Each chunk is read as it passes: nothing is held back.
 *
 * Two such calls at a time in one session cannot be told apart. A tool call in either then counts for
 * both, which costs a second request and never lets a call through. */
export async function watchToolCalls(ctx: any, sessionID: string): Promise<ToolCallWatch> {
  const state = { seen: false, called: false, stopped: false }
  const registration = await ctx.session.hook("http.response", (event: any) => {
    if (state.stopped || event?.kind !== "generate" || String(event?.sessionID ?? "") !== sessionID) return
    state.seen = true
    const response = event.response as Response
    if (response.body === null) return
    const decoder = new TextDecoder()
    let tail = ""
    const read = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        const text = tail + decoder.decode(chunk, { stream: true })
        if (TOOL_CALL.test(text)) state.called = true
        tail = text.slice(-OVERLAP)
        controller.enqueue(chunk)
      },
    })
    event.response = new Response(response.body.pipeThrough(read), {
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
    get stopped() {
      return state.stopped
    },
    async stop() {
      if (state.stopped) return
      state.stopped = true
      await registration?.dispose?.()
    },
  }
}

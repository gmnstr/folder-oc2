// What a stand-in host does with a provider's response: it shows it to the `http.response` hook and
// reads what the hook leaves, as OpenCode does for every request it sends over HTTP.

/** A chat completion as it streams, with a tool call beside the text when `toolCall` is set. */
function completion(text: string, toolCall: boolean): string {
  const line = (delta: unknown, finish: string | null) =>
    `data: ${JSON.stringify({ object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
  return [
    line({ role: "assistant", content: text }, null),
    ...(toolCall ? [line({ tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "read", arguments: "{}" } }] }, null)] : []),
    line({}, toolCall ? "tool_calls" : "stop"),
    "data: [DONE]\n\n",
  ].join("")
}

/** Sends one answer through the hook, in small chunks. Returns the bytes that came out, which must be
 * the bytes that went in. */
export async function throughResponseHook(
  hook: ((event: any) => unknown) | undefined,
  sessionID: string,
  text: string,
  options: { toolCall?: boolean; body?: string; kind?: string } = {},
): Promise<{ sent: string; read: string }> {
  const sent = options.body ?? completion(text, options.toolCall === true)
  const bytes = new TextEncoder().encode(sent)
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let at = 0; at < bytes.length; at += 7) controller.enqueue(bytes.slice(at, at + 7))
      controller.close()
    },
  })
  const event: any = { sessionID, kind: options.kind ?? "generate", response: new Response(body, { headers: { "content-type": "text/event-stream" } }) }
  await hook?.(event)
  return { sent, read: await event.response.text() }
}

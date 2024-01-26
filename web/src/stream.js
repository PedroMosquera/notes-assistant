// Yields { event, data } for each server-sent event in a fetch response body.
export async function* readEvents(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, "\n");
    let end;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const lines = block.split("\n");
      const event = lines.find((l) => l.startsWith("event: "))?.slice(7);
      const data = lines.find((l) => l.startsWith("data: "))?.slice(6);
      if (event && data) yield { event, data: JSON.parse(data) };
    }
  }
}

// A body that ends without done or error is a reply cut off on the way, for
// example by a proxy, and must not be kept as a finished one.
export async function* readChatEvents(body) {
  let ended = false;
  for await (const e of readEvents(body)) {
    if (e.event === "done" || e.event === "error") ended = true;
    yield e;
  }
  if (!ended) throw new Error("The reply ended early.");
}

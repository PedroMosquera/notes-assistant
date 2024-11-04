export class ServerError extends Error {
  constructor(message, code, requestId) {
    super(message);
    this.code = code;
    this.requestId = requestId;
  }
}

// The server answers a refused request with JSON, but a proxy or a limit
// can answer with HTML or nothing, and that must not turn into a parse error.
// A 429 is the server's own chat limit, which passes, so it can be retried.
const FALLBACK = {
  unavailable: "The server could not handle the request. Try again.",
  rate_limit: "Too many messages. Wait a minute and try again.",
  request: "The server refused the request.",
};

export async function errorFromResponse(res) {
  const code = res.status >= 500 ? "unavailable" : res.status === 429 ? "rate_limit" : "request";
  try {
    const data = await res.json();
    if (typeof data?.error === "string") return new ServerError(data.error, code, res.headers.get("x-request-id") ?? undefined);
  } catch {}
  return new ServerError(FALLBACK[code], code, res.headers.get("x-request-id") ?? undefined);
}

// Only ServerError text is shown as is: it was written by the server for the
// user. Other errors come from the browser and read as noise.
export function describeError(err) {
  const shown = describeServerError(err);
  return err instanceof ServerError && err.requestId ? { ...shown, text: `${shown.text} (Reference ${err.requestId}.)` } : shown;
}

function describeServerError(err) {
  if (err instanceof ServerError) {
    if (err.code === "auth") {
      return { text: `${err.message} Retrying will not help until the key is fixed on the server.`, retry: false };
    }
    if (err.code === "quota") {
      return { text: `${err.message} Add credit or raise the usage limit in the OpenAI account, then try again.`, retry: false };
    }
    return { text: err.message, retry: err.code !== "request" };
  }
  if (err instanceof TypeError) {
    return { text: "Could not reach the server. Check the connection and try again.", retry: true };
  }
  return { text: "Something went wrong. Try again.", retry: true };
}

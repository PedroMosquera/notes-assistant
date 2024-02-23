export class ServerError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

// The server answers a refused request with JSON, but a proxy or a limit
// can answer with HTML or nothing, and that must not turn into a parse error.
export async function errorFromResponse(res) {
  const retryable = res.status >= 500;
  try {
    const data = await res.json();
    if (typeof data?.error === "string") return new ServerError(data.error, retryable ? "unavailable" : "request");
  } catch {}
  return retryable
    ? new ServerError("The server could not handle the request. Try again.", "unavailable")
    : new ServerError("The server refused the request.", "request");
}

// Only ServerError text is shown as is: it was written by the server for the
// user. Other errors come from the browser and read as noise.
export function describeError(err) {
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

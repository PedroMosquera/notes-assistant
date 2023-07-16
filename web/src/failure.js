export class ServerError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

// Only ServerError text is shown as is: it was written by the server for the
// user. Other errors come from the browser and read as noise.
export function describeError(err) {
  if (err instanceof ServerError) {
    if (err.code === "auth") {
      return { text: `${err.message} Retrying will not help until the key is fixed on the server.`, retry: false };
    }
    return { text: err.message, retry: err.code !== "request" };
  }
  if (err instanceof TypeError) {
    return { text: "Could not reach the server. Check the connection and try again.", retry: true };
  }
  return { text: "Something went wrong. Try again.", retry: true };
}

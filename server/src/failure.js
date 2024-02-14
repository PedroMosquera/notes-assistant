const NETWORK_CODES = new Set([
  "ERR_NETWORK",
  "ECONNREFUSED",
  "ECONNRESET",
  "ECONNABORTED",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
]);

const MESSAGES = {
  auth: "The server's OpenAI key was rejected.",
  quota: "The OpenAI account is out of credit or at its usage limit.",
  rate_limit: "The model is rate limited. Try again later.",
  unavailable: "The model service could not be reached or is down. Try again.",
  unknown: "The model request failed. Try again.",
};

function codeFor(err) {
  // The openai SDK puts the status on the error and a system error code such
  // as ECONNREFUSED on its cause.
  const status = err?.status;
  const code = err?.code ?? err?.cause?.code;
  // langchain replaces the provider's insufficient_quota error with one of its
  // own that keeps only the name, so the 429 status is gone.
  if (err?.name === "InsufficientQuotaError" || code === "insufficient_quota") return "quota";
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate_limit";
  if (status >= 500 || NETWORK_CODES.has(code)) return "unavailable";
  return "unknown";
}

// The provider's own message can quote the key or the request, so only a code
// and a fixed sentence ever leave the server.
export function describeFailure(err) {
  const code = codeFor(err);
  return { code, error: MESSAGES[code] };
}

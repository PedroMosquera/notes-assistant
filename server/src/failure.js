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
  const status = err?.status;
  const code = err?.code ?? err?.cause?.code;
  if (err?.name === "InsufficientQuotaError") return "quota";
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate_limit";
  if (status >= 500 || NETWORK_CODES.has(code)) return "unavailable";
  return "unknown";
}

export function describeFailure(err) {
  const code = codeFor(err);
  return { code, error: MESSAGES[code] };
}

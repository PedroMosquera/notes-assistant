import { describeFailure } from "./failure.js";

// For scripts/smoke-paid.js, the one place that calls the real API. It is not
// part of the server and nothing in the tests runs it.

// gpt-4o-mini-2024-07-18 prices in dollars per million tokens, from the
// OpenAI pricing page. Check them before trusting an estimate.
const DOLLARS_PER_MILLION = { input: 0.15, output: 0.6 };

// A sentence saying why the smoke test must not run, or null when it may.
export function smokeRefusal({ argv, env }) {
  if (!argv.includes("--yes")) return "This makes one real request to OpenAI, which is billed. Run it with --yes to go ahead.";
  if (!env.OPENAI_API_KEY?.trim()) return "OPENAI_API_KEY is not set. Put it in .env in the repository root.";
  return null;
}

export const costInDollars = ({ input, output }) => (input * DOLLARS_PER_MILLION.input + output * DOLLARS_PER_MILLION.output) / 1_000_000;

// The provider's message can quote the key, so it is never printed.
export function smokeFailure(err) {
  const { code, error } = describeFailure(err);
  return `The request failed (${code}${err?.status ? `, status ${err.status}` : ""}): ${error}`;
}

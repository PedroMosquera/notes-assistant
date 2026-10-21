import { describeFailure } from "./failure.js";

const DOLLARS_PER_MILLION = { input: 0.15, output: 0.6 };

export function smokeRefusal({ argv, env }) {
  if (!argv.includes("--yes")) return "This makes one real request to OpenAI, which is billed. Run it with --yes to go ahead.";
  if (!env.OPENAI_API_KEY?.trim()) return "OPENAI_API_KEY is not set. Put it in .env in the repository root.";
  return null;
}

export const costInDollars = ({ input, output }) => (input * DOLLARS_PER_MILLION.input + output * DOLLARS_PER_MILLION.output) / 1_000_000;

export function smokeFailure(err) {
  const { code, error } = describeFailure(err);
  return `The request failed (${code}${err?.status ? `, status ${err.status}` : ""}): ${error}`;
}

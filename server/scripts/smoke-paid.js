// One real chat request through the server's own code, to check the key, the
// model and the stream by hand. It is billed, so it runs only with --yes, and
// no test runs it.
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { costInDollars, smokeFailure, smokeRefusal } from "../src/smoke.js";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });
const refusal = smokeRefusal({ argv: process.argv.slice(2), env: process.env });
if (refusal) {
  console.error(refusal);
  process.exit(1);
}

const { CHAT_MODEL, MAX_REPLY_TOKENS, streamModel } = await import("../src/llm.js");
const { buildSystemPrompt } = await import("../src/prompt.js");
const question = "Reply with the single word ok.";
// About four characters a token in English; three keeps the estimate high.
const input = Math.ceil((buildSystemPrompt().length + question.length) / 3);
console.log(`model ${CHAT_MODEL}, about ${input} input tokens and at most ${MAX_REPLY_TOKENS} output: at most $${costInDollars({ input, output: MAX_REPLY_TOKENS }).toFixed(4)}`);

let reply = "";
const billed = { input: 0, output: 0 };
try {
  await streamModel([{ role: "user", content: question }], (token) => (reply += token), {
    onUsage: (u) => ((billed.input += u.input), (billed.output += u.output)),
  });
} catch (err) {
  console.error(smokeFailure(err));
  process.exit(1);
}
console.log(`reply: ${reply.trim()}`);
console.log(`billed ${billed.input} input and ${billed.output} output tokens: $${costInDollars(billed).toFixed(6)}`);

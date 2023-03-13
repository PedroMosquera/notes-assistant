import { test } from "node:test";
import assert from "node:assert/strict";
import { askModel } from "../src/llm.js";

test("sends one system message then the question, and trims the reply", async () => {
  let sent;
  const chat = {
    async call(messages) {
      sent = messages;
      return { text: "  four \n" };
    },
  };
  const answer = await askModel("2 + 2?", chat);
  assert.equal(answer, "four");
  assert.deepEqual(
    sent.map((m) => [m.constructor.name, m.text]),
    [
      ["SystemChatMessage", "You are a helpful assistant. Answer briefly."],
      ["HumanChatMessage", "2 + 2?"],
    ]
  );
});

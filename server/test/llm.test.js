import { test } from "node:test";
import assert from "node:assert/strict";
import { chatModel } from "../src/llm.js";

test("sends the server's system message first, then the history in order, and trims the reply", async () => {
  let sent;
  const chat = {
    async call(messages) {
      sent = messages;
      return { text: "  four \n" };
    },
  };
  const reply = await chatModel(
    [
      { role: "user", content: "2 + 2?" },
      { role: "assistant", content: "four" },
      { role: "user", content: "and 3 + 3?" },
    ],
    chat
  );
  assert.equal(reply, "four");
  assert.deepEqual(
    sent.map((m) => [m.constructor.name, m.text]),
    [
      ["SystemChatMessage", "You are a helpful assistant. Answer briefly."],
      ["HumanChatMessage", "2 + 2?"],
      ["AIChatMessage", "four"],
      ["HumanChatMessage", "and 3 + 3?"],
    ]
  );
});

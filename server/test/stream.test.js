import { test } from "node:test";
import assert from "node:assert/strict";
import { streamModel } from "../src/llm.js";
import { sse, sseAnswer, sseRefusal, sseToolCall, sseToolCalls, withFakeOpenAI } from "./helpers/fake-openai.js";
import { ANSWER_FORMAT } from "../src/answer.js";

process.env.OPENAI_API_KEY = "test-key";

test("delivers each request's tokens only to its own caller", async () => {
  await withFakeOpenAI(
    async (body, res) => {
      const last = body.messages.at(-1).content;
      assert.equal(body.stream, true);
      await new Promise((r) => setTimeout(r, last === "slow" ? 60 : 5));
      sse(res, [`${last}-1`, `${last}-2`]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      const run = async (text) => {
        const tokens = [];
        await streamModel([{ role: "user", content: text }], (t) => tokens.push(t), { configuration });
        return tokens;
      };
      const [slow, fast] = await Promise.all([run("slow"), run("fast")]);
      assert.deepEqual(slow, ["slow-1", "slow-2"]);
      assert.deepEqual(fast, ["fast-1", "fast-2"]);
    }
  );
});

test("delivers every token before the reply ends, even with langchain callbacks set to run in the background", async () => {
  process.env.LANGCHAIN_CALLBACKS_BACKGROUND = "true";
  try {
    await withFakeOpenAI(
      (_body, res) => {
        sse(res, ["a", "b"]);
        res.end("data: [DONE]\n\n");
      },
      async (configuration) => {
        const tokens = [];
        const slow = async (t) => {
          await new Promise((r) => setTimeout(r, 20));
          tokens.push(t);
        };
        await streamModel([{ role: "user", content: "hi" }], slow, { configuration });
        assert.deepEqual(tokens, ["a", "b"]);
      }
    );
  } finally {
    delete process.env.LANGCHAIN_CALLBACKS_BACKGROUND;
  }
});

test("rejects promptly when the provider refuses the request", { timeout: 5000 }, async () => {
  await withFakeOpenAI(
    (_body, res) => {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Incorrect API key provided: sk-secret-123" } }));
    },
    async (configuration) => {
      await assert.rejects(
        streamModel([{ role: "user", content: "hi" }], () => {}, { configuration })
      );
    }
  );
});

test("sends the server's system message first, then the history in order", async () => {
  let sent;
  await withFakeOpenAI(
    (body, res) => {
      sent = body.messages.map((m) => [m.role, m.content]);
      sse(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel(
        [
          { role: "user", content: "2 + 2?" },
          { role: "assistant", content: "four" },
          { role: "user", content: "and 3 + 3?" },
        ],
        () => {},
        { configuration }
      );
    }
  );
  assert.deepEqual(sent, [
    ["system", "You are a helpful assistant. Answer briefly."],
    ["user", "2 + 2?"],
    ["assistant", "four"],
    ["user", "and 3 + 3?"],
  ]);
});

test("puts the retrieved notes in the system message, not in a user message", async () => {
  let sent;
  await withFakeOpenAI(
    (body, res) => {
      sent = body.messages.map((m) => [m.role, m.content]);
      sseAnswer(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "when do we fly?" }], () => {}, {
        notes: [{ source: "lisbon-trip.md", text: "Flights: out on Friday 12 May." }],
        configuration,
      });
    }
  );
  assert.equal(sent.length, 2);
  assert.equal(sent[0][0], "system");
  assert.match(sent[0][1], /<note source="lisbon-trip.md">\nFlights: out on Friday 12 May\.\n<\/note>/);
  assert.deepEqual(sent[1], ["user", "when do we fly?"]);
});

test("requests the pinned gpt-4o-mini-2024-07-18 snapshot with streaming on and a capped reply length", async () => {
  let body;
  await withFakeOpenAI(
    (b, res) => {
      body = b;
      sse(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "hi" }], () => {}, { configuration });
    }
  );
  assert.equal(body.model, "gpt-4o-mini-2024-07-18");
  assert.equal(body.stream, true);
  assert.equal(body.max_tokens, 512);
  assert.equal(body.temperature, 0.2);
});

const lisbon = [{ source: "lisbon-trip.md", text: "Flights: out on Friday" }];
const wholeNotes = new Map([["lisbon-trip.md", "Flights: out on Friday 12 May, back on Tuesday."]]);
const readNote = (source) => wholeNotes.get(source);
const numbered = new Map(Array.from({ length: 8 }, (_, i) => [`n${i}.md`, `Note ${i}.`]));
const readNumbered = (source) => numbered.get(source);
const args = (i) => `{"source":"n${i}.md"}`;

test("offers read_note, runs the call the model makes and sends the result back", async () => {
  const requests = [];
  await withFakeOpenAI(
    (body, res) => {
      requests.push(body);
      if (requests.length === 1) return sseToolCall(res, "read_note", ['{"sou', 'rce":"lisbon', '-trip.md"}']);
      sseAnswer(res, ["Back on ", "Tuesday"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      const tokens = [];
      await streamModel(
        [{ role: "user", content: "when do we fly back?" }],
        (t) => tokens.push(t),
        { notes: lisbon, readNote, configuration }
      );
      assert.deepEqual(tokens, ["Back on ", "Tuesday"]);
    }
  );
  assert.equal(requests.length, 2);
  assert.equal(requests[0].tools[0].function.name, "read_note");
  const followUp = requests[1].messages;
  assert.deepEqual(followUp.map((m) => m.role), ["system", "user", "assistant", "tool"]);
  assert.deepEqual(followUp[2].tool_calls, [
    { id: "call_1", type: "function", function: { name: "read_note", arguments: '{"source":"lisbon-trip.md"}' } },
  ]);
  assert.equal(followUp[3].tool_call_id, "call_1");
  assert.match(followUp[3].content, /<note source="lisbon-trip\.md">\nFlights: out on Friday 12 May, back on Tuesday\.\n<\/note>/);
});

test("does not offer any function when there are no notes", async () => {
  let body;
  await withFakeOpenAI(
    (b, res) => {
      body = b;
      sse(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "hi" }], () => {}, { notes: [], readNote, configuration });
    }
  );
  assert.equal(body.tools, undefined);
});

test("reports each note it really read through onRead", async () => {
  const read = [];
  let requests = 0;
  await withFakeOpenAI(
    (_body, res) => {
      requests += 1;
      if (requests === 1) return sseToolCall(res, "read_note", ['{"source":"lisbon-trip.md"}']);
      sseAnswer(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "when do we fly back?" }], () => {}, {
        notes: lisbon,
        readNote,
        onRead: (source) => read.push(source),
        configuration,
      });
    }
  );
  assert.deepEqual(read, ["lisbon-trip.md"]);
});

for (const [label, args] of [
  ["a path outside the notes", '{"source":"../../.env"}'],
  ["a note that is not indexed", '{"source":"missing.md"}'],
  ["arguments that are not JSON", "not json"],
]) {
  test(`answers ${label} to the model as plain text and reports no read`, async () => {
    const read = [];
    const requests = [];
    await withFakeOpenAI(
      (body, res) => {
        requests.push(body);
        if (requests.length === 1) return sseToolCall(res, "read_note", [args]);
        sseAnswer(res, ["I could not find it."]);
        res.end("data: [DONE]\n\n");
      },
      async (configuration) => {
        const tokens = [];
        await streamModel([{ role: "user", content: "when do we fly back?" }], (t) => tokens.push(t), {
          notes: lisbon,
          readNote,
          onRead: (source) => read.push(source),
          configuration,
        });
        assert.deepEqual(tokens, ["I could not find it."]);
      }
    );
    assert.deepEqual(read, []);
    const result = requests[1].messages.at(-1);
    assert.equal(result.role, "tool");
    assert.ok(result.content.length < 200);
    assert.ok(!result.content.includes("<note"));
  });
}

test("echoes every call the model made, one that is not JSON with empty arguments, and langchain warns about nothing", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const requests = [];
  await withFakeOpenAI(
    (body, res) => {
      requests.push(body);
      if (requests.length === 1) {
        return sseToolCalls(res, [
          { id: "c1", name: "read_note", pieces: ['{"source":"lisbon-trip.md"}'] },
          { id: "c2", name: "read_note", pieces: ["not json"] },
          { id: "c3", name: "read_note", pieces: ['["a.md"]'] },
        ]);
      }
      sseAnswer(res, ["Tuesday"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "when?" }], () => {}, { notes: lisbon, readNote, configuration });
    }
  );
  assert.deepEqual(requests[1].messages[2].tool_calls.map((c) => [c.id, c.function.arguments]), [
    ["c1", '{"source":"lisbon-trip.md"}'],
    ["c2", "{}"],
    ["c3", '["a.md"]'],
  ]);
  assert.equal(warn.mock.callCount(), 0, warn.mock.calls.map((c) => c.arguments.join(" ")).join("|"));
});

test("lets the model read again after a read, up to three tool rounds, and then asks for the answer without tools", async () => {
  const requests = [];
  const read = [];
  await withFakeOpenAI(
    (body, res) => {
      requests.push(body);
      if (body.tools) return sseToolCall(res, "read_note", [args(requests.length)]);
      sseAnswer(res, ["Final answer."]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      const tokens = [];
      await streamModel([{ role: "user", content: "when do we fly back?" }], (t) => tokens.push(t), {
        notes: lisbon,
        readNote: readNumbered,
        onRead: (source) => read.push(source),
        configuration,
      });
      assert.deepEqual(tokens, ["Final answer."]);
    }
  );
  assert.equal(requests.length, 4);
  assert.deepEqual(requests.map((r) => Boolean(r.tools)), [true, true, true, false]);
  assert.equal(read.length, 3);
});

test("stops running calls after five in one request and answers the rest as not run", async () => {
  const requests = [];
  const read = [];
  await withFakeOpenAI(
    (body, res) => {
      requests.push(body);
      if (body.tools) {
        return sseToolCalls(res, [
          { id: `a${requests.length}`, name: "read_note", pieces: [args(requests.length * 2)] },
          { id: `b${requests.length}`, name: "read_note", pieces: [args(requests.length * 2 + 1)] },
        ]);
      }
      sseAnswer(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "hi" }], () => {}, {
        notes: lisbon,
        readNote: readNumbered,
        onRead: (source) => read.push(source),
        configuration,
      });
    }
  );
  assert.equal(read.length, 5);
  const last = requests.at(-1).messages.filter((m) => m.role === "tool").at(-1);
  assert.match(last.content, /not run/);
});

test("stops offering read_note once five calls have run in the request", async () => {
  const requests = [];
  await withFakeOpenAI(
    (body, res) => {
      requests.push(body);
      if (body.tools) {
        const n = requests.length * 3;
        return sseToolCalls(res, [0, 1, 2].map((i) => ({ id: `c${n + i}`, name: "read_note", pieces: [args(n + i)] })));
      }
      sseAnswer(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "hi" }], () => {}, { notes: lisbon, readNote: readNumbered, configuration });
    }
  );
  assert.deepEqual(requests.map((r) => Boolean(r.tools)), [true, true, false]);
});

test("keeps text written before a tool call apart from the answer that follows it", async () => {
  const tokens = [];
  await withFakeOpenAI(
    (body, res) => {
      const text = ['{"answer":"Let me ', 'check.","citations":[]}'];
      if (body.messages.at(-1).role === "user") return sseToolCalls(res, [{ id: "c1", name: "read_note", pieces: [args(1)] }], { text });
      sseAnswer(res, ["Fi", "nal."]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "hi" }], (t) => tokens.push(t), { notes: lisbon, readNote: readNumbered, configuration });
    }
  );
  assert.equal(tokens.join(""), "Let me check.\n\nFinal.");
  assert.equal(tokens.length, 4, "the separator is not a token of its own, so the chat log counts only the model's");
});

test("fails for lack of text when only the words before a tool call came, not the answer", async () => {
  await withFakeOpenAI(
    (body, res) => {
      if (body.messages.at(-1).role === "user") return sseToolCalls(res, [{ id: "c1", name: "read_note", pieces: [args(1)] }], { text: ["Let me check."] });
      sse(res, []);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await assert.rejects(
        streamModel([{ role: "user", content: "hi" }], () => {}, { notes: lisbon, readNote: readNumbered, configuration }),
        /no text/
      );
    }
  );
});

test("reports a reply that stopped at the length limit", async () => {
  const results = [];
  for (const finish of ["length", "stop", "content_filter"]) {
    await withFakeOpenAI(
      (_body, res) => {
        sse(res, ["Long ", "answer"], { finish });
        res.end("data: [DONE]\n\n");
      },
      async (configuration) => {
        results.push(await streamModel([{ role: "user", content: "hi" }], () => {}, { configuration }));
      }
    );
  }
  assert.deepEqual(results, [{ cut: true }, { cut: false }, { cut: false }]);
});

test("does not offer read_note when there is no way to read a note", async () => {
  let body;
  await withFakeOpenAI(
    (b, res) => {
      body = b;
      sseAnswer(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "hi" }], () => {}, { notes: lisbon, configuration });
    }
  );
  assert.equal(body.tools, undefined);
  assert.doesNotMatch(body.messages[0].content, /read_note/);
});

test("waits for onRead before the model's answer is requested, so the reading status comes first", async () => {
  const order = [];
  let requests = 0;
  await withFakeOpenAI(
    (_body, res) => {
      requests += 1;
      if (requests === 1) return sseToolCall(res, "read_note", ['{"source":"lisbon-trip.md"}']);
      sseAnswer(res, ["Tuesday"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "when do we fly back?" }], (t) => order.push(`token ${t}`), {
        notes: lisbon,
        readNote,
        onRead: async (source) => {
          await new Promise((r) => setTimeout(r, 80));
          order.push(`read ${source}`);
        },
        configuration,
      });
    }
  );
  assert.deepEqual(order, ["read lisbon-trip.md", "token Tuesday"]);
});

test("stops the provider request when the caller aborts", { timeout: 5000 }, async () => {
  const controller = new AbortController();
  let providerClosed;
  const closed = new Promise((r) => (providerClosed = r));
  await withFakeOpenAI(
    (_body, res) => {
      res.on("close", providerClosed);
      // The openai SDK holds back the last event it received until more bytes
      // arrive, so a stalled stream needs a second token for the first to show.
      sse(res, ["first", "second"], { stall: true });
    },
    async (configuration) => {
      await assert.rejects(
        streamModel([{ role: "user", content: "hi" }], () => controller.abort(), {
          configuration,
          signal: controller.signal,
        })
      );
      await closed;
    }
  );
});

test("does not make the follow-up request when the caller aborts while the note is read", { timeout: 5000 }, async () => {
  const controller = new AbortController();
  let requests = 0;
  await withFakeOpenAI(
    (_body, res) => {
      requests += 1;
      if (requests === 1) return sseToolCall(res, "read_note", ['{"source":"lisbon-trip.md"}']);
      sse(res, ["billed"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await assert.rejects(
        streamModel([{ role: "user", content: "when do we fly back?" }], () => {}, {
          notes: lisbon,
          readNote,
          onRead: () => controller.abort(),
          configuration,
          signal: controller.signal,
        })
      );
    }
  );
  assert.equal(requests, 1);
});

test("fails instead of finishing quietly when the model sends no text", async () => {
  await withFakeOpenAI(
    (_body, res) => {
      sse(res, []);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await assert.rejects(streamModel([{ role: "user", content: "hi" }], () => {}, { configuration }), /no text/);
    }
  );
});

test("a call to a tool that does not exist is answered without echoing the invented name", async () => {
  const requests = [];
  await withFakeOpenAI(
    (body, res) => {
      requests.push(body);
      if (requests.length === 1) return sseToolCall(res, "web search!", ['{"q":"x"}']);
      sseAnswer(res, ["From the notes."]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      const tokens = [];
      await streamModel([{ role: "user", content: "hi" }], (t) => tokens.push(t), { notes: lisbon, readNote, configuration });
      assert.deepEqual(tokens, ["From the notes."]);
    }
  );
  const sent = JSON.stringify(requests[1].messages);
  assert.ok(!sent.includes("web search"));
  assert.deepEqual(requests[1].messages.map((m) => m.role), ["system", "user", "system"]);
  assert.equal(requests[1].tools, undefined);
});

test("gives up on a provider that stalls after the first chunk", { timeout: 5000 }, async () => {
  await withFakeOpenAI(
    (_body, res) => sse(res, ["first", "second"], { stall: true }),
    async (configuration) => {
      const tokens = [];
      await assert.rejects(
        streamModel([{ role: "user", content: "hi" }], (t) => tokens.push(t), { configuration, timeout: 300 })
      );
      assert.deepEqual(tokens, ["first"]);
    }
  );
});

test("one deadline covers both rounds of a tool call, not each round on its own", { timeout: 5000 }, async () => {
  let requests = 0;
  await withFakeOpenAI(
    async (_body, res) => {
      requests += 1;
      await new Promise((r) => setTimeout(r, 300));
      if (requests === 1) return sseToolCall(res, "read_note", ['{"source":"lisbon-trip.md"}']);
      sse(res, ["late"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await assert.rejects(
        streamModel([{ role: "user", content: "when do we fly back?" }], () => {}, {
          notes: lisbon,
          readNote,
          configuration,
          timeout: 500,
        }),
        { code: "ETIMEDOUT" }
      );
    }
  );
});

test("logs why a tool call was refused but not its arguments", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  let requests = 0;
  await withFakeOpenAI(
    (_body, res) => {
      requests += 1;
      if (requests === 1) return sseToolCall(res, "read_note", ['{"source":"/secret/sk-12345.md"}']);
      sseAnswer(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "hi" }], () => {}, { notes: lisbon, readNote, configuration, requestId: "ab12cd34" });
    }
  );
  const line = logged.mock.calls.map((c) => c.arguments.join(" ")).join("\n");
  assert.match(line, /^tool call refused: no such note id=ab12cd34$/);
  assert.ok(!line.includes("sk-12345"));
});

test("logs a call to a tool that does not exist", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  let requests = 0;
  await withFakeOpenAI(
    (_body, res) => {
      requests += 1;
      if (requests === 1) return sseToolCall(res, "web_search", ["{}"]);
      sseAnswer(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "hi" }], () => {}, { notes: lisbon, readNote, configuration });
    }
  );
  assert.match(logged.mock.calls.map((c) => c.arguments.join(" ")).join("\n"), /tool call refused: unknown tool/);
});

test("makes no provider request when the caller has already gone", async () => {
  let requests = 0;
  const controller = new AbortController();
  controller.abort();
  await withFakeOpenAI(
    (_body, res) => {
      requests += 1;
      sse(res, ["x"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await assert.rejects(
        streamModel([{ role: "user", content: "hi" }], () => {}, { configuration, signal: controller.signal })
      );
    }
  );
  assert.equal(requests, 0);
});

test("does not retry a rate limited provider request, since a retry waits and may be billed", { timeout: 5000 }, async () => {
  let requests = 0;
  await withFakeOpenAI(
    (_body, res) => {
      requests += 1;
      res.writeHead(429, { "Content-Type": "application/json" });
      res.end("{}");
    },
    async (configuration) => {
      await assert.rejects(streamModel([{ role: "user", content: "hi" }], () => {}, { configuration }));
    }
  );
  assert.equal(requests, 1);
});

test("answers every call of a reply that asks for two notes at once, each under its own id", async () => {
  const wholeTwo = new Map([...wholeNotes, ["reading.md", "Next: a book about bread."]]);
  const requests = [];
  const read = [];
  await withFakeOpenAI(
    (body, res) => {
      requests.push(body);
      if (requests.length === 1) {
        return sseToolCalls(res, [
          { id: "call_a", name: "read_note", pieces: ['{"source":"lisbon-trip.md"}'] },
          { id: "call_b", name: "read_note", pieces: ['{"source":', '"reading.md"}'] },
        ]);
      }
      sseAnswer(res, ["Both read."]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "what is planned?" }], () => {}, {
        notes: lisbon,
        readNote: (source) => wholeTwo.get(source),
        onRead: (source) => read.push(source),
        configuration,
      });
    }
  );
  assert.deepEqual(read, ["lisbon-trip.md", "reading.md"]);
  const followUp = requests[1].messages;
  assert.deepEqual(followUp.map((m) => m.role), ["system", "user", "assistant", "tool", "tool"]);
  assert.deepEqual(followUp[2].tool_calls.map((c) => c.id), ["call_a", "call_b"]);
  assert.deepEqual(followUp.slice(3).map((m) => m.tool_call_id), ["call_a", "call_b"]);
  assert.match(followUp[3].content, /lisbon-trip\.md/);
  assert.match(followUp[4].content, /a book about bread/);
});

test("runs at most three calls of a reply and tells the model about the rest", async () => {
  const requests = [];
  const read = [];
  await withFakeOpenAI(
    (body, res) => {
      requests.push(body);
      if (requests.length === 1) {
        return sseToolCalls(
          res,
          Array.from({ length: 5 }, (_, i) => ({ id: `call_${i}`, name: "read_note", pieces: [args(i)] }))
        );
      }
      sseAnswer(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "hi" }], () => {}, {
        notes: lisbon,
        readNote: readNumbered,
        onRead: (source) => read.push(source),
        configuration,
      });
    }
  );
  assert.equal(read.length, 3);
  const results = requests[1].messages.filter((m) => m.role === "tool");
  assert.deepEqual(results.map((m) => m.tool_call_id), ["call_0", "call_1", "call_2", "call_3", "call_4"]);
  assert.ok(results.slice(0, 3).every((m) => m.content.includes("<note")));
  assert.ok(results.slice(3).every((m) => !m.content.includes("<note") && /not run/.test(m.content)));
});

test("does not send the same note twice in one request", async () => {
  const requests = [];
  const read = [];
  await withFakeOpenAI(
    (body, res) => {
      requests.push(body);
      if (requests.length === 1) {
        return sseToolCalls(res, [
          { id: "call_a", name: "read_note", pieces: ['{"source":"lisbon-trip.md"}'] },
          { id: "call_b", name: "read_note", pieces: ['{"source":"lisbon-trip.md"}'] },
        ]);
      }
      if (requests.length === 2) return sseToolCall(res, "read_note", ['{"source":"lisbon-trip.md"}']);
      sseAnswer(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "hi" }], () => {}, {
        notes: lisbon,
        readNote,
        onRead: (source) => read.push(source),
        configuration,
      });
    }
  );
  assert.deepEqual(read, ["lisbon-trip.md"]);
  const results = requests[2].messages.filter((m) => m.role === "tool");
  assert.equal(results.length, 3);
  assert.equal(results.filter((m) => m.content.includes("<note")).length, 1);
  assert.ok(results.slice(1).every((m) => /already read/.test(m.content)));
});

test("ignores a tool call in the reply to a request that offered no tools, and fails for lack of text", async () => {
  const requests = [];
  const read = [];
  await withFakeOpenAI(
    (body, res) => {
      requests.push(body);
      sseToolCall(res, "read_note", [args(requests.length)]);
    },
    async (configuration) => {
      await assert.rejects(
        streamModel([{ role: "user", content: "hi" }], () => {}, {
          notes: lisbon,
          readNote: readNumbered,
          onRead: (source) => read.push(source),
          configuration,
        }),
        /no text/
      );
    }
  );
  assert.equal(requests.length, 4);
  assert.equal(requests.at(-1).tools, undefined);
  assert.equal(read.length, 3);
});

test("reports the billed tokens of each round through onUsage", async () => {
  const usage = [];
  await withFakeOpenAI(
    (body, res) => {
      if (body.messages.at(-1).role === "user") return sseToolCalls(res, [{ id: "c1", name: "read_note", pieces: [args(1)] }], { usage: [900, 20] });
      sseAnswer(res, ["Done."], { usage: [1500, 40] });
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "hi" }], () => {}, {
        notes: lisbon,
        readNote: readNumbered,
        onUsage: (u) => usage.push(u),
        configuration,
      });
    }
  );
  assert.deepEqual(usage, [{ input: 900, output: 20 }, { input: 1500, output: 40 }]);
});

test("with notes, asks for the JSON answer format, streams only the answer text and returns the citations", async () => {
  const requests = [];
  let result;
  const tokens = [];
  await withFakeOpenAI(
    (body, res) => {
      requests.push(body);
      sse(res, ['{"answer":"Back on', " Tues", 'day.","citations":[{"source":"lisbon-trip.md","section":null}]}']);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      result = await streamModel([{ role: "user", content: "when?" }], (t) => tokens.push(t), { notes: lisbon, readNote, configuration });
    }
  );
  assert.deepEqual(requests[0].response_format, ANSWER_FORMAT);
  assert.deepEqual(tokens, ["Back on", " Tues", "day."]);
  assert.deepEqual(result, { cut: false, citations: [{ source: "lisbon-trip.md", section: null }] });
});

test("without notes the reply is plain text with no answer format and no citations", async () => {
  let body;
  let result;
  await withFakeOpenAI(
    (b, res) => {
      body = b;
      sse(res, ["Hi."]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      result = await streamModel([{ role: "user", content: "hi" }], () => {}, { configuration });
    }
  );
  assert.equal(body.response_format, undefined);
  assert.deepEqual(result, { cut: false });
});

test("asks for the answer format again after a tool round and returns citations of the final reply", async () => {
  const requests = [];
  let result;
  await withFakeOpenAI(
    (body, res) => {
      requests.push(body);
      if (requests.length === 1) return sseToolCall(res, "read_note", ['{"source":"lisbon-trip.md"}']);
      sseAnswer(res, ["Tuesday."], { citations: [{ source: "lisbon-trip.md", section: null }] });
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      result = await streamModel([{ role: "user", content: "when?" }], () => {}, { notes: lisbon, readNote, configuration });
    }
  );
  assert.deepEqual(requests.map((r) => r.response_format?.type), ["json_schema", "json_schema"]);
  assert.deepEqual(result.citations, [{ source: "lisbon-trip.md", section: null }]);
});

test("a JSON answer cut at the length limit keeps its text and has no citations", async () => {
  let result;
  const tokens = [];
  await withFakeOpenAI(
    (_body, res) => {
      sse(res, ['{"answer":"A long', " answer"], { finish: "length" });
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      result = await streamModel([{ role: "user", content: "when?" }], (t) => tokens.push(t), { notes: lisbon, readNote, configuration });
    }
  );
  assert.equal(tokens.join(""), "A long answer");
  assert.deepEqual(result, { cut: true, citations: [] });
});

test("streams a refusal of the JSON answer as the reply text, with no citations", async () => {
  const tokens = [];
  let result;
  await withFakeOpenAI(
    (_body, res) => sseRefusal(res, ["I can't ", "help with that."]),
    async (configuration) => {
      result = await streamModel([{ role: "user", content: "q" }], (t) => tokens.push(t), { notes: lisbon, readNote, configuration });
    }
  );
  assert.deepEqual(tokens, ["I can't ", "help with that."]);
  assert.deepEqual(result, { cut: false, citations: [] });
});

async function answerFrom(pieces) {
  const tokens = [];
  let result;
  let error;
  await withFakeOpenAI(
    (_body, res) => {
      sse(res, pieces);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      try {
        result = await streamModel([{ role: "user", content: "when?" }], (t) => tokens.push(t), { notes: lisbon, readNote, configuration });
      } catch (err) {
        error = err;
      }
    }
  );
  return { tokens, result, error };
}

test("an answer whose key is written with an escape is still shown, from the parsed reply", async () => {
  const { tokens, result, error } = await answerFrom(['{"\\u0061nswer":"Back on', ' Tuesday.","citations":[]}']);
  assert.equal(error, undefined);
  assert.equal(tokens.join(""), "Back on Tuesday.");
  assert.deepEqual(result, { cut: false, citations: [] });
});

test("the rest of the parsed answer is added when the reader showed only part of it", async () => {
  const { tokens, error } = await answerFrom(['{"answer":"Back on ', 'Tuesday","answer":"Back on Tuesday, late.","citations":[]}']);
  assert.equal(error, undefined);
  assert.equal(tokens.join(""), "Back on Tuesday, late.");
});

test("a reply whose shown text is not the answer it parses to fails instead of citing the wrong text", async () => {
  const { tokens, error } = await answerFrom(['{"answer":"First draft.","answer":"Final answer.","citations":[]}']);
  assert.equal(tokens.join(""), "First draft.");
  assert.match(error?.message ?? "", /could not be read/);
});

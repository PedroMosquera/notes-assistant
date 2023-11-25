import { CallbackManager } from "langchain/callbacks";
import { ChatOpenAI } from "langchain/chat_models/openai";
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from "langchain/schema";
import { buildSystemPrompt } from "./prompt.js";
import { READ_NOTE, runTool } from "./tools.js";

// Without a limit, a provider that never answers holds the browser's request
// open until the user gives up. The limit is for the whole request, tool
// rounds included.
const REQUEST_TIMEOUT_MS = 60_000;

// Each call sends a note of up to 6000 characters back to the model and each
// round is another billed request. A call over a cap still gets an answer,
// because the API refuses a follow-up with a tool call left unanswered.
const MAX_TOOL_ROUNDS = 3;
const MAX_CALLS_PER_REPLY = 3;
const MAX_CALLS_PER_REQUEST = 5;

function toChatMessages(messages, notes, tools) {
  return [
    new SystemMessage(buildSystemPrompt(notes, { tools })),
    ...messages.map((m) =>
      m.role === "user"
        ? new HumanMessage(m.content)
        : new AIMessage(m.content)
    ),
  ];
}

export async function streamModel(messages, onToken, { signal: caller, timeout = REQUEST_TIMEOUT_MS, ...options } = {}) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (caller?.aborted) abort();
  caller?.addEventListener("abort", abort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    abort();
  }, timeout);
  try {
    await runConversation(messages, onToken, { ...options, timeout, signal: controller.signal });
  } catch (err) {
    if (timedOut) throw Object.assign(new Error("The model took too long to answer."), { code: "ETIMEDOUT" });
    throw err;
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener("abort", abort);
  }
}

// The token callback is bound to the model instance, so each request gets its
// own model. A shared one would send tokens to whichever handler was set last.
// maxRetries is 0 because langchain retries every error, 401 included, with
// backoff that keeps a bad key spinning for about a minute.
async function runConversation(messages, onToken, { notes, readNote, onRead, chat, configuration, signal, timeout }) {
  let tokens = 0;
  chat ??= new ChatOpenAI(
    {
      modelName: "gpt-3.5-turbo-1106",
      temperature: 0.2,
      maxTokens: 512,
      streaming: true,
      maxRetries: 0,
      timeout,
      configuration,
      callbackManager: CallbackManager.fromHandlers({
        alwaysVerbose: true,
        handleLLMNewToken: async (token) => {
          if (!token) return;
          tokens += 1;
          await onToken(token);
        },
      }),
    }
  );
  // A reply that is empty, or only another tool call, would otherwise end the
  // stream with done and nothing to show.
  const finish = () => {
    if (tokens === 0) throw new Error("The model returned no text.");
  };
  const offerTool = Boolean(readNote && notes?.length);
  const conversation = toChatMessages(messages, notes, offerTool);
  let roundsLeft = offerTool ? MAX_TOOL_ROUNDS : 0;
  let executed = 0;
  const alreadyRead = new Set();
  for (;;) {
    const offer = roundsLeft > 0;
    const reply = await chat.call(conversation, {
      signal,
      ...(offer && { tools: [{ type: "function", function: READ_NOTE }] }),
    });
    const calls = offer ? reply.additional_kwargs?.tool_calls ?? [] : [];
    if (calls.length === 0) return finish();
    roundsLeft -= 1;
    signal?.throwIfAborted();
    if (calls.some((call) => call.function?.name !== READ_NOTE.name)) {
      // The name is the model's invention, and the API rejects an assistant
      // message whose tool name is not valid, so the calls are not echoed back.
      console.error("tool call refused: unknown tool");
      conversation.push(new SystemMessage("That tool does not exist. Answer from the notes you have."));
      roundsLeft = 0;
      continue;
    }
    const results = [];
    for (const [i, call] of calls.entries()) {
      if (i >= MAX_CALLS_PER_REPLY || executed >= MAX_CALLS_PER_REQUEST) {
        results.push(new ToolMessage("This call was not run: too many calls.", call.id));
        continue;
      }
      const result = runTool(call.function.name, call.function.arguments, readNote);
      if (result.source && alreadyRead.has(result.source)) {
        results.push(new ToolMessage("That note was already read in this conversation turn. Use the earlier result.", call.id));
        continue;
      }
      executed += 1;
      if (result.source) alreadyRead.add(result.source);
      if (result.reason) console.error("tool call refused:", result.reason);
      if (result.source) await onRead?.(result.source);
      results.push(new ToolMessage(result.text, call.id));
    }
    signal?.throwIfAborted();
    // The streamed calls carry an index that is not part of the request format.
    const echoed = calls.map(({ id, type, function: fn }) => ({ id, type, function: fn }));
    conversation.push(new AIMessage({ content: reply.content, additional_kwargs: { tool_calls: echoed } }), ...results);
  }
}

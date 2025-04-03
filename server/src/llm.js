import { ChatOpenAI } from "@langchain/openai";
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from "@langchain/core/messages";
import { ANSWER_FORMAT, parseAnswer, partialAnswer } from "./answer.js";
import { buildSystemPrompt } from "./prompt.js";
import { READ_NOTE, readNoteCall } from "./tools.js";

// Without a limit, a provider that never answers holds the browser's request
// open until the user gives up. The limit is for the whole request, tool
// rounds included.
const REQUEST_TIMEOUT_MS = 60_000;

export const CHAT_MODEL = "gpt-4o-mini-2024-07-18";
export const MAX_REPLY_TOKENS = 512;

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

// langchain builds the request's tool calls from tool_calls and has no form
// for arguments that are not JSON. Such a call goes back with empty arguments,
// since the API refuses a tool result whose call is missing.
function echoCall({ id, function: fn }) {
  let args;
  try {
    args = JSON.parse(fn.arguments);
  } catch {
    args = {};
  }
  return { id, name: fn.name, args, type: "tool_call" };
}

// Streams the answer through onToken and resolves to { cut }, true when the
// answer stopped at the maxTokens limit rather than where the model ended it.
// With notes the model answers in the JSON answer format, only its answer text
// is streamed, and the result also has the model's citations, unchecked.
// onUsage gets the billed { input, output } tokens of each request it makes.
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
    return await runConversation(messages, onToken, { ...options, signal: controller.signal });
  } catch (err) {
    if (timedOut) throw Object.assign(new Error("The model took too long to answer."), { code: "ETIMEDOUT" });
    throw err;
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener("abort", abort);
  }
}

// maxRetries is 0 because langchain retries every error, 401 included, with
// backoff that keeps a bad key spinning for about a minute.
async function runConversation(messages, onToken, { notes, readNote, onRead, onUsage, requestId, configuration, signal }) {
  const tag = requestId ? [`id=${requestId}`] : [];
  const chat = new ChatOpenAI({
    modelName: CHAT_MODEL,
    temperature: 0.2,
    maxTokens: MAX_REPLY_TOKENS,
    maxRetries: 0,
    configuration,
    // A refusal of the JSON answer comes in the delta's refusal field, which
    // langchain passes on only in the raw response.
    __includeRawResponse: true,
  });
  const structured = notes?.length > 0;
  const offerTool = Boolean(readNote && structured);
  const conversation = toChatMessages(messages, notes, offerTool);
  let roundsLeft = offerTool ? MAX_TOOL_ROUNDS : 0;
  let executed = 0;
  const alreadyRead = new Set();
  let wroteBefore = false;
  for (;;) {
    const offer = roundsLeft > 0 && executed < MAX_CALLS_PER_REQUEST;
    // Tokens are read from the stream rather than a callback handler, which
    // langchain runs in the background when LANGCHAIN_CALLBACKS_BACKGROUND is set.
    const stream = await chat.stream(conversation, {
      signal,
      ...(structured && { response_format: ANSWER_FORMAT }),
      ...(offer && { tools: [{ type: "function", function: READ_NOTE }] }),
    });
    let reply;
    let tokens = 0;
    let shown = "";
    for await (const chunk of stream) {
      const refusal = chunk.additional_kwargs.__raw_response?.choices?.[0]?.delta?.refusal;
      reply = reply ? reply.concat(chunk) : chunk;
      if (!chunk.content && !refusal) continue;
      const text = refusal || (structured ? partialAnswer(reply.content).slice(shown.length) : chunk.content);
      if (!text) continue;
      shown += text;
      // Text the model wrote before a tool call is already on screen.
      const separator = tokens === 0 && wroteBefore ? "\n\n" : "";
      tokens += 1;
      await onToken(separator + text);
    }
    const usage = reply?.usage_metadata;
    if (usage) onUsage?.({ input: usage.input_tokens, output: usage.output_tokens });
    const calls = offer ? reply?.additional_kwargs.tool_calls ?? [] : [];
    if (calls.length === 0) {
      // The reader above follows the first "answer" key it meets and only
      // plain spelling, while JSON.parse takes the last and decodes escapes.
      // What is shown must be the answer the citations belong to.
      const parsed = structured ? parseAnswer(reply.content).answer : "";
      if (parsed && parsed !== shown) {
        if (!parsed.startsWith(shown)) throw new Error("The model's answer could not be read.");
        const separator = tokens === 0 && wroteBefore ? "\n\n" : "";
        tokens += 1;
        await onToken(separator + parsed.slice(shown.length));
      }
      // An empty answer, or only words before a tool call, would otherwise
      // end with done and nothing that answers the question.
      if (tokens === 0) throw new Error("The model returned no text.");
      const cut = reply.response_metadata?.finish_reason === "length";
      return structured ? { cut, citations: parseAnswer(reply.content).citations } : { cut };
    }
    wroteBefore ||= tokens > 0;
    roundsLeft -= 1;
    signal?.throwIfAborted();
    if (calls.some((call) => call.function?.name !== READ_NOTE.name)) {
      // The name is the model's invention, and the API rejects an assistant
      // message whose tool name is not valid, so the calls are not echoed back.
      console.error("tool call refused: unknown tool", ...tag);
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
      const result = readNoteCall(call.function.arguments, readNote);
      if (result.source && alreadyRead.has(result.source)) {
        results.push(new ToolMessage("That note was already read in this conversation turn. Use the earlier result.", call.id));
        continue;
      }
      executed += 1;
      if (result.source) alreadyRead.add(result.source);
      if (result.reason) console.error("tool call refused:", result.reason, ...tag);
      if (result.source) await onRead?.(result.source);
      results.push(new ToolMessage(result.text, call.id));
    }
    signal?.throwIfAborted();
    conversation.push(new AIMessage({ content: reply.content, tool_calls: calls.map(echoCall) }), ...results);
  }
}

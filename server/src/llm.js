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

const REQUEST_TIMEOUT_MS = 60_000;

export const CHAT_MODEL = "gpt-4o-mini-2024-07-18";
export const MAX_REPLY_TOKENS = 512;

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

function echoCall({ id, function: fn }) {
  let args;
  try {
    args = JSON.parse(fn.arguments);
  } catch {
    args = {};
  }
  return { id, name: fn.name, args, type: "tool_call" };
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
    return await runConversation(messages, onToken, { ...options, signal: controller.signal });
  } catch (err) {
    if (timedOut) throw Object.assign(new Error("The model took too long to answer."), { code: "ETIMEDOUT" });
    throw err;
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener("abort", abort);
  }
}

async function runConversation(messages, onToken, { notes, readNote, onRead, onUsage, requestId, configuration, signal }) {
  const tag = requestId ? [`id=${requestId}`] : [];
  const chat = new ChatOpenAI({
    modelName: CHAT_MODEL,
    temperature: 0.2,
    maxTokens: MAX_REPLY_TOKENS,
    // langchain retries even a 401 with backoff for about a minute
    maxRetries: 0,
    configuration,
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
      const separator = tokens === 0 && wroteBefore ? "\n\n" : "";
      tokens += 1;
      await onToken(separator + text);
    }
    const usage = reply?.usage_metadata;
    if (usage) onUsage?.({ input: usage.input_tokens, output: usage.output_tokens });
    const calls = offer ? reply?.additional_kwargs.tool_calls ?? [] : [];
    if (calls.length === 0) {
      const parsed = structured ? parseAnswer(reply.content).answer : "";
      if (parsed && parsed !== shown) {
        if (!parsed.startsWith(shown)) throw new Error("The model's answer could not be read.");
        const separator = tokens === 0 && wroteBefore ? "\n\n" : "";
        tokens += 1;
        await onToken(separator + parsed.slice(shown.length));
      }
      if (tokens === 0) throw new Error("The model returned no text.");
      const cut = reply.response_metadata?.finish_reason === "length";
      return structured ? { cut, citations: parseAnswer(reply.content).citations } : { cut };
    }
    wroteBefore ||= tokens > 0;
    roundsLeft -= 1;
    signal?.throwIfAborted();
    if (calls.some((call) => call.function?.name !== READ_NOTE.name)) {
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

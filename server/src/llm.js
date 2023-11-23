import { CallbackManager } from "langchain/callbacks";
import { ChatOpenAI } from "langchain/chat_models/openai";
import {
  AIMessage,
  FunctionMessage,
  HumanMessage,
  SystemMessage,
} from "langchain/schema";
import { buildSystemPrompt } from "./prompt.js";
import { READ_NOTE, runTool } from "./tools.js";

// Without a limit, a provider that never answers holds the browser's request
// open until the user gives up. The limit is for the whole request, tool
// rounds included.
const REQUEST_TIMEOUT_MS = 60_000;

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
  let reply;
  try {
    reply = await chat.call(conversation, { signal, ...(offerTool && { functions: [READ_NOTE] }) });
  } catch (err) {
    // langchain parses the arguments of a streamed tool call to count tokens,
    // so arguments that are not JSON arrive here as a SyntaxError.
    if (!(err instanceof SyntaxError) || !offerTool) throw err;
    console.error("tool call refused: arguments are not JSON");
    conversation.push(new SystemMessage("The tool call was not valid. Answer from the notes you have."));
    await chat.call(conversation, { signal });
    return finish();
  }
  const call = reply.additional_kwargs?.function_call;
  if (!call) return finish();
  signal?.throwIfAborted();
  if (call.name !== READ_NOTE.name) {
    // The name is the model's invention, and the API rejects a function
    // message whose name is not valid, so the call is not echoed back.
    console.error("tool call refused: unknown tool");
    conversation.push(new SystemMessage("That tool does not exist. Answer from the notes you have."));
    await chat.call(conversation, { signal });
    return finish();
  }
  const result = runTool(call.name, call.arguments, readNote);
  if (result.reason) console.error("tool call refused:", result.reason);
  if (result.source) await onRead?.(result.source);
  signal?.throwIfAborted();
  conversation.push(reply, new FunctionMessage(result.text, call.name));
  await chat.call(conversation, { signal });
  finish();
}

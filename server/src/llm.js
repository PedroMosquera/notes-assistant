import { CallbackManager } from "langchain/callbacks";
import { ChatOpenAI } from "langchain/chat_models/openai";
import {
  AIChatMessage,
  FunctionChatMessage,
  HumanChatMessage,
  SystemChatMessage,
} from "langchain/schema";
import { buildSystemPrompt } from "./prompt.js";
import { READ_NOTE, runTool } from "./tools.js";

function toChatMessages(messages, notes, tools) {
  return [
    new SystemChatMessage(buildSystemPrompt(notes, { tools })),
    ...messages.map((m) =>
      m.role === "user"
        ? new HumanChatMessage(m.content)
        : new AIChatMessage(m.content)
    ),
  ];
}

// The token callback is bound to the model instance, so each request gets its
// own model. A shared one would send tokens to whichever handler was set last.
// maxRetries is 0 because langchain retries every error, 401 included, with
// backoff that keeps a bad key spinning for about a minute.
export async function streamModel(messages, onToken, { notes, readNote, onRead, chat, configuration } = {}) {
  chat ??= new ChatOpenAI(
    {
      modelName: "gpt-3.5-turbo-0613",
      temperature: 0.2,
      maxTokens: 512,
      streaming: true,
      maxRetries: 0,
      callbackManager: CallbackManager.fromHandlers({
        alwaysVerbose: true,
        handleLLMNewToken: async (token) => {
          if (token) await onToken(token);
        },
      }),
    },
    configuration
  );
  const offerTool = Boolean(readNote && notes?.length);
  const conversation = toChatMessages(messages, notes, offerTool);
  const reply = await chat.call(conversation, offerTool ? { functions: [READ_NOTE] } : undefined);
  const call = reply.additional_kwargs?.function_call;
  if (!call) return;
  const result = runTool(call.name, call.arguments, readNote);
  if (result.source) await onRead?.(result.source);
  conversation.push(reply, new FunctionChatMessage(result.text, call.name));
  await chat.call(conversation);
}

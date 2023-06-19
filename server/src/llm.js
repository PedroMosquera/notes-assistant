import { CallbackManager } from "langchain/callbacks";
import { ChatOpenAI } from "langchain/chat_models/openai";
import {
  AIChatMessage,
  HumanChatMessage,
  SystemChatMessage,
} from "langchain/schema";
import { buildSystemPrompt } from "./prompt.js";

function toChatMessages(messages, notes) {
  return [
    new SystemChatMessage(buildSystemPrompt(notes)),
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
export async function streamModel(messages, onToken, { notes, chat, configuration } = {}) {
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
  await chat.call(toChatMessages(messages, notes));
}

import { CallbackManager } from "langchain/callbacks";
import { ChatOpenAI } from "langchain/chat_models";
import {
  AIChatMessage,
  HumanChatMessage,
  SystemChatMessage,
} from "langchain/schema";

const SYSTEM_PROMPT = "You are a helpful assistant. Answer briefly.";

let model;

// ChatOpenAI throws in its constructor when no key is set. Building it on
// first use keeps the server startable and turns a missing key into a 502.
function getModel() {
  model ??= new ChatOpenAI({
    modelName: "gpt-3.5-turbo",
    temperature: 0.2,
    maxTokens: 512,
  });
  return model;
}

function toChatMessages(messages) {
  return [
    new SystemChatMessage(SYSTEM_PROMPT),
    ...messages.map((m) =>
      m.role === "user"
        ? new HumanChatMessage(m.content)
        : new AIChatMessage(m.content)
    ),
  ];
}

export async function chatModel(messages, chat = getModel()) {
  const reply = await chat.call(toChatMessages(messages));
  return reply.text.trim();
}

// The token callback is bound to the model instance, so each request gets its
// own model. A shared one would send tokens to whichever handler was set last.
export async function streamModel(messages, onToken, { chat, configuration } = {}) {
  chat ??= new ChatOpenAI(
    {
      modelName: "gpt-3.5-turbo",
      temperature: 0.2,
      maxTokens: 512,
      streaming: true,
      callbackManager: CallbackManager.fromHandlers({
        alwaysVerbose: true,
        handleLLMNewToken: async (token) => onToken(token),
      }),
    },
    configuration
  );
  await chat.call(toChatMessages(messages));
}

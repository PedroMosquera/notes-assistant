import { ChatOpenAI } from "langchain/chat_models";
import { HumanChatMessage, SystemChatMessage } from "langchain/schema";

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

export async function askModel(question, chat = getModel()) {
  const reply = await chat.call([
    new SystemChatMessage("You are a helpful assistant. Answer briefly."),
    new HumanChatMessage(question),
  ]);
  return reply.text.trim();
}

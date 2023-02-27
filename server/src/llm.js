import { OpenAI } from "langchain/llms";

const model = new OpenAI({
  modelName: "text-davinci-003",
  temperature: 0.2,
  maxTokens: 512,
});

export async function askModel(question) {
  const prompt = `You are a helpful assistant. Answer briefly.\n\nQuestion: ${question}\nAnswer:`;
  const answer = await model.call(prompt);
  return answer.trim();
}

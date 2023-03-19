import express from "express";

const MAX_QUESTION_LENGTH = 2000;

export function createApp({ ask, chat }) {
  const app = express();
  app.use(express.json({ limit: "16kb" }));

  app.post("/api/ask", async (req, res) => {
    const question = req.body?.question;
    if (typeof question !== "string" || !question.trim()) {
      return res.status(400).json({ error: "Question is required." });
    }
    if (question.length > MAX_QUESTION_LENGTH) {
      return res.status(400).json({ error: "Question is too long." });
    }
    try {
      const answer = await ask(question.trim());
      res.json({ answer });
    } catch (err) {
      console.error("model call failed:", err.name, err.response?.status ?? "");
      res.status(502).json({ error: "The model request failed. Try again." });
    }
  });

  app.post("/api/chat", async (req, res) => {
    const messages = req.body?.messages;
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "Messages are required." });
    }
    if (messages[messages.length - 1].role !== "user") {
      return res.status(400).json({ error: "The last message must be from the user." });
    }
    try {
      res.json({ reply: await chat(messages) });
    } catch (err) {
      console.error("model call failed:", err.name, err.response?.status ?? "");
      res.status(502).json({ error: "The model request failed. Try again." });
    }
  });

  return app;
}

import express from "express";
import { parseMessages } from "./messages.js";

export function createApp({ chat }) {
  const app = express();
  app.use(express.json({ limit: "16kb" }));

  app.post("/api/chat", async (req, res) => {
    const { messages, error } = parseMessages(req.body?.messages);
    if (error) return res.status(400).json({ error });
    try {
      res.json({ reply: await chat(messages) });
    } catch (err) {
      console.error("model call failed:", err.name, err.response?.status ?? "");
      res.status(502).json({ error: "The model request failed. Try again." });
    }
  });

  return app;
}

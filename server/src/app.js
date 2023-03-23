import express from "express";
import { parseMessages } from "./messages.js";

export function createApp({ chat, stream }) {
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

  app.post("/api/chat/stream", async (req, res) => {
    const { messages, error } = parseMessages(req.body?.messages);
    if (error) return res.status(400).json({ error });
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.flushHeaders();
    const send = (event, data) => {
      if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    try {
      await stream(messages, (token) => send("token", { token }));
      send("done", {});
    } catch (err) {
      console.error("model call failed:", err.name, err.response?.status ?? "");
      send("error", { error: "The model request failed. Try again." });
    } finally {
      res.end();
    }
  });

  return app;
}

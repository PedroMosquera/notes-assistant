import express from "express";

export function createApp({ ask }) {
  const app = express();
  app.use(express.json({ limit: "16kb" }));

  app.post("/api/ask", async (req, res) => {
    const question = req.body?.question;
    if (typeof question !== "string" || !question.trim()) {
      return res.status(400).json({ error: "Question is required." });
    }
    try {
      const answer = await ask(question.trim());
      res.json({ answer });
    } catch (err) {
      console.error("model call failed:", err.message);
      res.status(502).json({ error: "The model request failed. Try again." });
    }
  });

  return app;
}

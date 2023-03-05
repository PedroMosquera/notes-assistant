import { useState } from "react";

export default function App() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");

  async function submit(e) {
    e?.preventDefault();
    setStatus("loading");
    setError("");
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed.");
      setAnswer(data.answer);
      setStatus("idle");
    } catch (err) {
      setError(err.message);
      setStatus("error");
    }
  }

  return (
    <main className="app">
      <h1>Notes chat</h1>
      <form className="ask" onSubmit={submit}>
        <label htmlFor="question">Question</label>
        <textarea
          id="question"
          rows={3}
          maxLength={2000}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="submit" disabled={!question.trim() || status === "loading"}>
          {status === "loading" ? "Asking..." : "Ask"}
        </button>
      </form>
      {status === "error" && (
        <p className="error" role="alert">
          {error} <button onClick={submit}>Retry</button>
        </p>
      )}
      {answer && status !== "error" && <p className="answer">{answer}</p>}
    </main>
  );
}

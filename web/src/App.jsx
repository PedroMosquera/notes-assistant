import { useState } from "react";

export default function App() {
  const [question, setQuestion] = useState("");

  return (
    <main className="app">
      <h1>Notes chat</h1>
      <form className="ask" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="question">Question</label>
        <textarea
          id="question"
          rows={3}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="submit" disabled={!question.trim()}>
          Ask
        </button>
      </form>
    </main>
  );
}

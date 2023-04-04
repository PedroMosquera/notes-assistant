import { useEffect, useRef, useState } from "react";
import { readEvents } from "./stream.js";

export default function App() {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const conversation = useRef(0);
  const end = useRef(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  async function send(history) {
    const id = conversation.current;
    setStatus("loading");
    setError("");
    setMessages([...history, { role: "assistant", content: "" }]);
    try {
      const res = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Request failed.");
      }
      for await (const { event, data } of readEvents(res.body)) {
        if (id !== conversation.current) return;
        if (event === "token") {
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            return [...prev.slice(0, -1), { ...last, content: last.content + data.token }];
          });
        } else if (event === "error") {
          throw new Error(data.error);
        }
      }
      if (id !== conversation.current) return;
      setStatus("idle");
    } catch (err) {
      if (id !== conversation.current) return;
      setMessages(history);
      setError(err.message);
      setStatus("error");
    }
  }

  function submit(e) {
    e.preventDefault();
    if (!draft.trim() || status === "loading") return;
    const history = [...messages, { role: "user", content: draft.trim() }];
    setMessages(history);
    setDraft("");
    send(history);
  }

  return (
    <main className="app">
      <header className="bar">
        <h1>Notes chat</h1>
        {messages.length > 0 && (
          <button
            type="button"
            className="link"
            onClick={() => {
              conversation.current += 1;
              setMessages([]);
              setError("");
              setStatus("idle");
            }}
          >
            New conversation
          </button>
        )}
      </header>
      <ol className="thread">
        {messages.map((m, i) => (
          <li key={i} className={`message ${m.role}`}>
            {m.content}
          </li>
        ))}
      </ol>
      {status === "error" && (
        <p className="error" role="alert">
          {error} <button onClick={() => send(messages)}>Retry</button>
        </p>
      )}
      <div ref={end} />
      <form className="ask" onSubmit={submit}>
        <label htmlFor="question">Message</label>
        <textarea
          id="question"
          rows={3}
          maxLength={2000}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form.requestSubmit();
            }
          }}
        />
        <button type="submit" disabled={!draft.trim() || status === "loading"}>
          {status === "loading" ? "Waiting..." : "Send"}
        </button>
      </form>
    </main>
  );
}

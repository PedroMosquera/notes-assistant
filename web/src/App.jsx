import { useEffect, useRef, useState } from "react";
import { addSource, describeSources } from "./sources.js";
import { browserStorage, clearConversation, loadConversation, saveConversation } from "./storage.js";
import { copyLabel, copyText } from "./clipboard.js";
import { conversationMarkdown, downloadMarkdown, exportFileName } from "./export.js";
import { ServerError, describeError, errorFromResponse } from "./failure.js";
import { describeNotes, emptyThreadText, nextPollDelay } from "./notes.js";
import { limitNotice, withinServerLimits } from "./limits.js";
import { keyAction, keyboardHint, placeholderText, replyNote } from "./hints.js";
import { isNearBottom, scrollToBottom } from "./scroll.js";
import { readChatEvents } from "./stream.js";

export default function App() {
  const [messages, setMessages] = useState(() => loadConversation(browserStorage()));
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null);
  const conversation = useRef(0);
  const input = useRef(null);
  const controller = useRef(null);
  const [notesPoll, setNotesPoll] = useState({ info: null, failures: 0 });
  const notesInfo = notesPoll.info;
  const [copied, setCopied] = useState({ key: null, ok: true });

  useEffect(() => {
    const delay = nextPollDelay(notesPoll.info, notesPoll.failures);
    if (delay === null) return;
    const timer = setTimeout(
      () =>
        fetch("/api/notes")
          .then((res) => {
            if (!res.ok) throw new Error(`status ${res.status}`);
            return res.json();
          })
          .then((info) => setNotesPoll({ info, failures: 0 }))
          .catch(() => setNotesPoll((poll) => ({ ...poll, failures: poll.failures + 1 }))),
      delay
    );
    return () => clearTimeout(timer);
  }, [notesPoll]);

  const following = useRef(true);
  useEffect(() => {
    const onScroll = () =>
      (following.current = isNearBottom({
        scrollY: window.scrollY,
        innerHeight: window.innerHeight,
        scrollHeight: document.documentElement.scrollHeight,
      }));
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (following.current) scrollToBottom();
  }, [messages, status]);

  useEffect(() => {
    if (status === "idle" && messages.length > 0) saveConversation(browserStorage(), messages);
  }, [messages, status]);

  // Escape stops a reply wherever the focus is, also on the Stop button or a link.
  useEffect(() => {
    if (status !== "loading") return;
    const onKey = (e) => {
      if (keyAction({ key: e.key, shiftKey: e.shiftKey, isComposing: e.isComposing }, status) === "stop") controller.current?.abort();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [status]);

  useEffect(() => {
    if (status !== "loading") input.current?.focus();
  }, [status]);

  async function send(history) {
    const id = conversation.current;
    setStatus("loading");
    setError(null);
    setMessages([...history, { role: "assistant", content: "" }]);
    controller.current = new AbortController();
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.map(({ role, content }) => ({ role, content })) }),
        signal: controller.current.signal,
      });
      if (!res.ok) throw await errorFromResponse(res);
      for await (const { event, data } of readChatEvents(res.body)) {
        if (id !== conversation.current) return;
        if (event === "token") {
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            return [...prev.slice(0, -1), { ...last, content: last.content + data.token }];
          });
        } else if (event === "sources") {
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            return [...prev.slice(0, -1), { ...last, sources: data.sources }];
          });
        } else if (event === "reading") {
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            return [
              ...prev.slice(0, -1),
              { ...last, reading: data.source, sources: addSource(last.sources, data.source) },
            ];
          });
        } else if (event === "done" && data.cut) {
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            return [...prev.slice(0, -1), { ...last, cut: data.cut }];
          });
        } else if (event === "error") {
          throw new ServerError(data.error, data.code);
        }
      }
      if (id !== conversation.current) return;
      setStatus("idle");
    } catch (err) {
      if (id !== conversation.current) return;
      if (err.name === "AbortError") {
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          return last.content ? [...prev.slice(0, -1), { ...last, partial: "stopped" }] : history;
        });
        setStatus("idle");
        return;
      }
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        return last.content ? [...prev.slice(0, -1), { ...last, partial: "error" }] : history;
      });
      setError(describeError(err));
      setStatus("error");
    }
  }

  async function copy(key, text) {
    const ok = await copyText(text);
    setCopied({ key, ok });
    setTimeout(() => setCopied((c) => (c.key === key ? { key: null, ok: true } : c)), 2000);
  }

  function submit(e) {
    e.preventDefault();
    if (!draft.trim() || status === "loading") return;
    const history = [...messages, { role: "user", content: draft.trim() }];
    if (!withinServerLimits(history)) return;
    following.current = true;
    setMessages(history);
    setDraft("");
    send(history);
  }

  return (
    <main className="app">
      <header className="bar">
        <div>
          <h1>Notes chat</h1>
          <p className="status" role="status">
            {describeNotes(notesInfo)}
          </p>
        </div>
        {messages.length > 0 && (
          <div className="actions">
            <button
              type="button"
              className="link"
              disabled={status === "loading"}
              onClick={() => copy("all", conversationMarkdown(messages, new Date()))}
            >
              {copyLabel(copied, "all", "Copy all")}
            </button>
            <button
              type="button"
              className="link"
              disabled={status === "loading"}
              onClick={() => downloadMarkdown(conversationMarkdown(messages, new Date()), exportFileName(new Date()))}
            >
              Export
            </button>
            <button
              type="button"
              className="link"
              onClick={() => {
                conversation.current += 1;
                controller.current?.abort();
                clearConversation(browserStorage());
                setMessages([]);
                setError(null);
                setStatus("idle");
                // The button goes away with the conversation, which would
                // leave the focus nowhere.
                input.current?.focus();
              }}
            >
              New conversation
            </button>
          </div>
        )}
      </header>
      {messages.length === 0 && <p className="empty">{emptyThreadText(notesInfo)}</p>}
      {/* The log is busy while a reply streams, so screen readers hold it back;
          this says what the reply is waiting for meanwhile. */}
      <p className="visually-hidden" role="status">
        {status === "loading" ? placeholderText(messages[messages.length - 1]) : ""}
      </p>
      <ol className="thread" role="log" aria-live="polite" aria-busy={status === "loading"} aria-label="Conversation">
        {messages.map((m, i) => (
          <li key={i} className={`message ${m.role}${m.partial ? ` partial-${m.partial}` : ""}`}>
            {m.content || (status === "loading" && <span className="reading">{placeholderText(m)}</span>)}
            {replyNote(m) && <span className="sources">{replyNote(m)}</span>}
            {m.sources && <span className="sources">Notes checked: {describeSources(m.sources)}</span>}
            {m.role === "assistant" && m.content && !(status === "loading" && i === messages.length - 1) && (
              <button type="button" className="link copy" onClick={() => copy(i, m.content)}>
                {copyLabel(copied, i, "Copy")}
              </button>
            )}
          </li>
        ))}
      </ol>
      {status === "error" && (
        <div className="error" role="alert">
          <p>{error.text}</p>
          {error.retry && (
            <button type="button" onClick={() => send(messages.filter((m) => !m.partial))}>
              Retry
            </button>
          )}
        </div>
      )}
      <form className="ask" onSubmit={submit}>
        <label htmlFor="question">Message</label>
        <textarea
          id="question"
          ref={input}
          rows={3}
          maxLength={2000}
          aria-describedby="hint"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (keyAction({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing }, status) === "send") {
              e.preventDefault();
              e.currentTarget.form.requestSubmit();
            }
          }}
        />
        <p id="hint" className="hint">{limitNotice(messages, draft.trim()) ?? keyboardHint(status)}</p>
        {status === "loading" ? (
          <button type="button" onClick={() => controller.current.abort()}>
            Stop
          </button>
        ) : (
          <button type="submit" disabled={!draft.trim() || !withinServerLimits([...messages, { role: "user", content: draft.trim() }])}>
            Send
          </button>
        )}
      </form>
    </main>
  );
}

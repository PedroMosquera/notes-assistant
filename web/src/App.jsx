import { useEffect, useRef, useState } from "react";
import { citationLabel, citationsText, describeSources } from "./sources.js";
import { applyToLast, endReply, retryHistory } from "./reply.js";
import { activeConversation, deleteConversation, newConversationId, selectConversation, setMessages as storeMessages, startConversation } from "./conversations.js";
import { LIST_KEY, browserStorage, loadConversations } from "./storage.js";
import { afterStorageEvent, persist } from "./sync.js";
import { copyLabel, copyText } from "./clipboard.js";
import { conversationMarkdown, downloadMarkdown, exportFileName } from "./export.js";
import { ServerError, describeError, errorFromResponse } from "./failure.js";
import { canReindex, describeNotes, describeReindex, emptyThreadText, keyNotice, nextPollDelay, nextSetupCheck, unreachableNotice } from "./notes.js";
import { limitNotice, withinServerLimits } from "./limits.js";
import { keyAction, keyboardHint, liveStatus, placeholderText, replyButtonName, replyNote, saveNotice } from "./hints.js";
import { isNearBottom, scrollToBottom } from "./scroll.js";
import { readChatEvents } from "./stream.js";

const fetchNotesInfo = () =>
  fetch("/api/notes").then((res) => {
    if (!res.ok) throw new Error(`status ${res.status}`);
    return res.json();
  });

export default function App() {
  const [library, setLibrary] = useState(() => loadConversations(browserStorage(), { newId: newConversationId, now: Date.now() }));
  const [messages, setMessages] = useState(() => activeConversation(library).messages);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null);
  const conversation = useRef(0);
  const input = useRef(null);
  const controller = useRef(null);
  const [notesPoll, setNotesPoll] = useState({ info: null, failures: 0 });
  const notesInfo = notesPoll.info;
  const [copied, setCopied] = useState({ key: null, ok: true });
  const [storageFailed, setStorageFailed] = useState(false);
  const [reindex, setReindex] = useState({ busy: false, text: null });

  useEffect(() => {
    const delay = nextPollDelay(notesPoll.info, notesPoll.failures);
    if (delay === null) return;
    const timer = setTimeout(
      () =>
        fetchNotesInfo()
          .then((info) => setNotesPoll({ info, failures: 0 }))
          .catch(() => setNotesPoll((poll) => ({ ...poll, failures: poll.failures + 1 }))),
      delay
    );
    return () => clearTimeout(timer);
  }, [notesPoll]);

  // Asked once the server answers at all, which the notes poll finds out.
  const [setup, setSetup] = useState(null);
  useEffect(() => {
    if (setup || !notesInfo) return;
    fetch("/api/setup")
      .then((res) => (res.ok ? res.json() : null))
      .then(setSetup, () => {});
  }, [notesInfo, setup]);
  useEffect(() => {
    const delay = nextSetupCheck(setup);
    if (delay === null) return;
    // A new object even when nothing changed, so this effect runs again.
    const again = () => setSetup((current) => ({ ...current }));
    const timer = setTimeout(
      () =>
        fetch("/api/setup")
          .then((res) => (res.ok ? res.json() : Promise.reject()))
          .then(setSetup, again),
      delay
    );
    return () => clearTimeout(timer);
  }, [setup]);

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

  // The conversation is kept once a reply is complete, so a reply that is
  // still arriving is never saved. The same array in both means nothing changed.
  useEffect(() => {
    if (status === "idle") setLibrary((lib) => (activeConversation(lib).messages === messages ? lib : storeMessages(lib, messages, Date.now())));
  }, [messages, status]);

  // The other tabs' changes are taken in at once, also while a reply arrives,
  // but the open conversation is left as it is until the reply is done.
  const busy = useRef(false);
  busy.current = status !== "idle";
  const syncOptions = () => ({ busy: busy.current, newId: newConversationId, now: Date.now() });

  useEffect(() => {
    const { lib, failed } = persist(library, browserStorage(), syncOptions());
    setStorageFailed(failed);
    setLibrary((current) => (current === library ? lib : current));
  }, [library]);

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === LIST_KEY) setLibrary((lib) => afterStorageEvent(lib, browserStorage(), syncOptions()));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // A newer copy of the open conversation from another tab is shown here.
  useEffect(() => {
    const active = activeConversation(library);
    if (!busy.current && active.messages !== messages) setMessages(active.messages);
  }, [library]);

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
        if (event === "error") throw new ServerError(data.error, data.code, res.headers.get("x-request-id") ?? undefined);
        setMessages((prev) => applyToLast(prev, { event, data }));
      }
      if (id !== conversation.current) return;
      setStatus("idle");
    } catch (err) {
      if (id !== conversation.current) return;
      if (err.name === "AbortError") {
        setMessages((prev) => endReply(prev, history, "stopped"));
        setStatus("idle");
        return;
      }
      setMessages((prev) => endReply(prev, history, "error"));
      setError(describeError(err));
      setStatus("error");
    }
  }

  // Moves to another saved conversation. The reply that was still arriving
  // belongs to the one being left, so its handlers are ignored from here on.
  function showConversation(next) {
    conversation.current += 1;
    controller.current?.abort();
    setLibrary(next);
    setMessages(activeConversation(next).messages);
    setError(null);
    setStatus("idle");
    input.current?.focus();
  }

  function removeConversation() {
    if (!window.confirm("Delete this conversation? It cannot be brought back.")) return;
    showConversation(deleteConversation(library, library.activeId, newConversationId(), Date.now()));
  }

  async function reindexNotes() {
    setReindex({ busy: true, text: null });
    try {
      const res = await fetch("/api/reindex", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!res.ok) throw await errorFromResponse(res);
      setReindex({ busy: false, text: describeReindex((await res.json()).changes) });
    } catch (err) {
      setReindex({ busy: false, text: describeError(err).text });
    }
    fetchNotesInfo().then((info) => setNotesPoll({ info, failures: 0 }), () => {});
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
            {reindex.busy ? "Reading the notes folder again." : (unreachableNotice(notesPoll.failures) ?? [describeNotes(notesInfo), reindex.text].filter(Boolean).join(" "))}
          </p>
          {keyNotice(setup) && <p className="status">{keyNotice(setup)}</p>}
          {canReindex(notesInfo) && !reindex.busy && (
            <button type="button" className="link" onClick={reindexNotes}>
              Read notes again
            </button>
          )}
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
                setLibrary((lib) => startConversation(lib, newConversationId(), Date.now()));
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
      {(library.items.length > 1 || messages.length > 0) && (
        <div className="switcher">
          <label htmlFor="conversation">Conversation</label>
          <select id="conversation" value={library.activeId} disabled={status === "loading"} onChange={(e) => showConversation(selectConversation(library, e.target.value))}>
            {library.items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <button type="button" className="link" aria-label="Delete this conversation" disabled={status === "loading"} onClick={removeConversation}>
            Delete
          </button>
        </div>
      )}
      {messages.length === 0 && <p className="empty">{emptyThreadText(notesInfo)}</p>}
      <p className="visually-hidden" role="status">
        {liveStatus({ status, last: messages[messages.length - 1], copied })}
      </p>
      <ol className="thread" role="log" aria-live="polite" aria-busy={status === "loading"} aria-label="Conversation">
        {messages.map((m, i) => (
          <li key={i} className={`message ${m.role}${m.partial ? ` partial-${m.partial}` : ""}`}>
            {m.content || (status === "loading" && <span className="reading">{placeholderText(m)}</span>)}
            {replyNote(m) && <span className="sources">{replyNote(m)}</span>}
            {m.notice && <span className="sources">{m.notice}</span>}
            {m.sources && <span className="sources">Notes checked: {describeSources(m.sources)}</span>}
            {m.citations?.length === 0 && <div className="cited">No verified citations.</div>}
            {m.citations?.length > 0 && (
              <div className="cited">
                Cited:{" "}
                <ul aria-label="Cited notes">
                  {m.citations.map((c) => (
                    <li key={`${c.source}\0${c.section ?? ""}`}>{citationLabel(c)}</li>
                  ))}
                </ul>
                <button type="button" className="link copy" aria-label={replyButtonName(copyLabel(copied, `cited-${i}`, "Copy citations"), messages, i)} onClick={() => copy(`cited-${i}`, citationsText(m.citations))}>
                  {copyLabel(copied, `cited-${i}`, "Copy citations")}
                </button>
              </div>
            )}
            {m.role === "assistant" && m.content && !(status === "loading" && i === messages.length - 1) && (
              <button type="button" className="link copy" aria-label={replyButtonName(copyLabel(copied, i, "Copy"), messages, i)} onClick={() => copy(i, m.content)}>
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
            <button type="button" onClick={() => send(retryHistory(messages))}>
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
        <p id="hint" className="hint">{limitNotice(messages, draft.trim()) ?? saveNotice({ failed: storageFailed, hasMessages: messages.length > 0 }) ?? keyboardHint(status)}</p>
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

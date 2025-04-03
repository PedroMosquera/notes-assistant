import { randomUUID } from "node:crypto";
import path from "node:path";
import express from "express";
import { verifyCitations } from "./citations.js";
import { describeFailure } from "./failure.js";
import { readyNotes, refreshNotes } from "./knowledge-state.js";
import { parseMessages } from "./messages.js";
import { escapeAttribute } from "./prompt.js";
import { createLimiter } from "./rate-limit.js";

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

// A follow-up like "and back?" only makes sense with the question before it.
function searchQuery(messages) {
  return messages
    .filter((m) => m.role === "user")
    .slice(-2)
    .map((m) => m.content)
    .join("\n");
}

// Twenty a minute is more than anyone types, and each chat can be four billed
// model requests.
// Reading the notes again can be billed embeddings, once per changed chunk.
const reindexLimit = () => createLimiter({ limit: 5, windowMs: 60_000 });
const chatLimit = () => createLimiter({ limit: 20, windowMs: 60_000 });

// The built page loads only its own script and style files and talks only to
// this server, with nothing inline, so injected markup cannot run in it.
const PAGE_POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// Vite names each built asset after its content, so it can be kept for good.
// The page and anything else is checked again on each load.
function webHeaders(webDir) {
  const assets = path.join(webDir, "assets") + path.sep;
  return (res, file) => {
    res.set("Cache-Control", file.startsWith(assets) ? "public, max-age=31536000, immutable" : "no-cache");
    if (file.endsWith(".html")) res.set("Content-Security-Policy", PAGE_POLICY);
  };
}

// notes is { state, knowledge } and may change while the server runs. A
// knowledge that is already loaded can be passed on its own. webDir is the
// built web app to serve next to the API, or none. keySet is whether the
// server has an OpenAI key; the key itself never comes here.
export function createApp({ stream, knowledge, notes: holder = readyNotes(knowledge), log = () => {}, searchTimeoutMs = 15_000, limiter = chatLimit(), reload, reindexLimiter = reindexLimit(), webDir, keySet = false }) {
  const app = express();
  app.disable("x-powered-by");
  // The id ties a failed reply, whose text shows it, to the server's lines about it.
  app.use((req, res, next) => {
    const started = Date.now();
    req.id = randomUUID().slice(0, 8);
    // This server answers data, never pages, so a browser has nothing to run
    // or embed from it, and nothing here should be kept in a cache.
    res.set({
      "X-Request-Id": req.id,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      "Cache-Control": "no-store",
    });
    res.on("finish", () => log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - started}ms id=${req.id}`));
    next();
  });
  // A page on another domain can be made to resolve to 127.0.0.1 (DNS
  // rebinding) and would then reach the key through this server.
  app.use((req, res, next) => {
    if (LOCAL_HOST.test(req.headers.host ?? "")) return next();
    res.status(403).json({ error: "This server only answers requests for localhost.", code: "host" });
  });
  // A page opened from another site is refused even if it can reach the port,
  // since a request it sends carries the browser's Origin. Requests without
  // one (curl, the dev proxy of a same-origin page) pass.
  app.use((req, res, next) => {
    if (req.headers.origin === undefined || LOCAL_ORIGIN.test(req.headers.origin)) return next();
    res.status(403).json({ error: "This server only answers pages opened from localhost.", code: "origin" });
  });
  // 12000 characters of conversation can be 36000 bytes of UTF-8 before the JSON
  // escaping and field names, so the body limit is well above the message limit.
  app.use(express.json({ limit: "64kb" }));

  app.get("/api/setup", (_req, res) => res.json({ key: keySet }));

  app.get("/api/notes", (_req, res) => {
    res.json({ noteCount: holder.knowledge?.noteCount ?? 0, state: holder.state, refreshing: holder.refreshing === true });
  });

  // reload(previousKnowledge) resolves { knowledge, changes }.
  // The Origin check lets a page on another localhost port through, and it
  // could send a bodiless or form POST without a preflight. A JSON request
  // needs one, and this server answers no preflight, so only a page served
  // through the same origin can start a billed reindex.
  app.post("/api/reindex", async (req, res) => {
    if (!/^application\/json\s*(;|$)/i.test(req.headers["content-type"] ?? "")) {
      return res.status(415).json({ error: "Send this request as JSON.", code: "bad_request" });
    }
    const allowed = reindexLimiter();
    if (!allowed.ok) {
      const seconds = Math.ceil(allowed.retryAfterMs / 1000);
      res.set("Retry-After", String(seconds));
      return res.status(429).json({ error: `Reading the notes again is limited. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`, code: "rate_limit" });
    }
    const result = await refreshNotes(holder, reload);
    if (result.status === "done") return res.json({ changes: result.changes });
    const refusals = {
      off: [409, "notes_off", "No notes folder is set."],
      busy: [409, "busy", "The notes are being read already."],
      failed: [500, "reindex_failed", "The notes could not be read again. The old ones are still in use. Check the server log."],
    };
    const [status, code, error] = refusals[result.status];
    res.status(status).json({ error, code });
  });

  app.post("/api/chat", async (req, res) => {
    const allowed = limiter();
    if (!allowed.ok) {
      const seconds = Math.ceil(allowed.retryAfterMs / 1000);
      res.set("Retry-After", String(seconds));
      return res.status(429).json({ error: `Too many messages. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`, code: "rate_limit" });
    }
    const { messages, error } = parseMessages(req.body?.messages);
    if (error) return res.status(400).json({ error, code: "bad_request" });
    // Every provider call is billed, so a browser that went away must stop them.
    // The notes search cannot be cancelled, but a page closed during it gets no
    // chat call.
    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) abort.abort();
    });
    const knowledge = holder.knowledge;
    let notes = [];
    let searchFailed = false;
    if (knowledge) {
      try {
        // A provider that does not answer would otherwise hold the chat before
        // it starts.
        let timer;
        const giveUp = new Promise((_, reject) => {
          timer = setTimeout(() => reject(Object.assign(new Error("search timed out"), { code: "ETIMEDOUT" })), searchTimeoutMs);
        });
        notes = await Promise.race([knowledge.search(searchQuery(messages)), giveUp]).finally(() => clearTimeout(timer));
      } catch (err) {
        searchFailed = true;
        console.error("notes search failed:", describeFailure(err).code, `id=${req.id}`);
      }
    }
    const counts = { reads: 0, tokens: 0, input: 0, output: 0, cited: 0, dropped: 0 };
    const read = [];
    const logChat = (outcome) =>
      log(`chat messages=${messages.length} notes=${new Set(notes.map((n) => n.source)).size} reads=${counts.reads} tokens=${counts.tokens} in=${counts.input} out=${counts.output} cited=${counts.cited} dropped=${counts.dropped} outcome=${outcome} id=${req.id}`);
    if (abort.signal.aborted) return logChat("aborted");
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.flushHeaders();
    const send = (event, data) => {
      if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    let outcome = "ok";
    try {
      if (searchFailed) send("notice", { code: "notes_search_failed", notice: "The notes could not be searched for this reply, so it comes from the model alone." });
      if (notes.length > 0) {
        // The reading event names a note as the model saw it, so this does too,
        // or one note would show up as two.
        send("sources", { sources: [...new Set(notes.map((n) => escapeAttribute(n.source)))] });
      }
      const result = await stream(messages, (token) => (counts.tokens += 1, send("token", { token })), {
        notes,
        readNote: knowledge?.readNote,
        onRead: (source) => (counts.reads += 1, read.push(source), send("reading", { source })),
        onUsage: ({ input, output }) => ((counts.input += input), (counts.output += output)),
        signal: abort.signal,
        requestId: req.id,
      });
      if (result?.citations) {
        const { citations, dropped } = verifyCitations(result.citations, { notes, read });
        Object.assign(counts, { cited: citations.length, dropped });
        send("citations", { citations });
      }
      send("done", result?.cut ? { cut: "length" } : {});
    } catch (err) {
      console.error("model call failed:", err.name, err.status ?? "", `id=${req.id}`);
      const failure = describeFailure(err);
      outcome = abort.signal.aborted ? "aborted" : failure.code;
      send("error", failure);
    } finally {
      logChat(outcome);
      res.end();
    }
  });

  app.use("/api", (_req, res) => res.status(404).json({ error: "There is no such API path.", code: "not_found" }));
  if (webDir) app.use(express.static(webDir, { cacheControl: false, setHeaders: webHeaders(webDir) }));

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === "entity.too.large") return res.status(413).json({ error: "The request is too large.", code: "too_large" });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: "The request could not be read.", code: "bad_request" });
    console.error("request failed:", err.name, `id=${req.id}`);
    res.status(500).json({ error: "The server failed to handle the request.", code: "server_error" });
  });

  return app;
}

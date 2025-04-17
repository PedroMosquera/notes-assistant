# Notes chat

A small local chat app over your markdown notes. You talk to an OpenAI model (`gpt-4o-mini-2024-07-18`) through a local server that keeps the key, and the reply streams in as it is written.

With a notes folder set, each question is matched against your notes. Up to six excerpts, about 4000 characters in all, go to the model with the question, and the reply lists the notes that were checked. The model answers in a fixed JSON format that names the notes it cites. The page shows only the citations that name a note (and section) the model was given for that question, and says so when none are left or the reply was cut at the length limit. A refusal from the model is shown as the reply. When the notes could not be searched, the reply says it came from the model alone.

Conversations are kept in the browser's local storage: up to 20, and about a million characters of text between them. The oldest go first when a limit is reached, and the page says when it cannot save. The page warns when a conversation nears the server's limits (see API). A conversation past them, for example after a long reply, is still kept and can be read, but not continued. A switcher above the thread opens another conversation or deletes the open one. Changes in one tab show in the others: each conversation keeps the copy changed last, one deleted in a tab is closed in the others, and a tab where a reply is arriving keeps its open conversation as it is until the reply ends.

Copy all puts the open conversation on the clipboard as markdown and Export downloads it as a markdown file, both with the notes checked and cited for each reply. Copy citations copies the citations of one answer. Enter sends, Shift+Enter starts a new line and Escape stops a reply. The page follows the system light or dark setting and its more contrast setting.

This repository is a reconstruction. The commit dates follow a planned schedule using the tools and APIs available at each point in time. They are not the dates the work was done.

## Quick start

Requires Node 18.

```
npm install
cp .env.example .env
```

Put your OpenAI key in `.env` as `OPENAI_API_KEY`, and `NOTES_DIR=sample-notes` to try it on the sample notes. Then:

```
npm start
```

and open http://localhost:3001. The page says so when the server has no key, and the notice goes away once the server is restarted with one.

## Settings

Settings go in `.env` in the repository root.

| Variable | Meaning |
| --- | --- |
| `OPENAI_API_KEY` | Your OpenAI API key. It stays on the server and is never sent to the browser. Without it every chat fails, and the server and the page say so. |
| `NOTES_DIR` | A folder of markdown notes. Without it the app is a plain chat. |
| `PORT` | The server port, 3001 by default. The dev proxy reads it from the same file. A value that is not a whole number from 1 to 65535 stops the server at startup with one line saying so. |

## Run

`npm start` builds the web app into `web/dist` and starts the server, which serves it too. The page gets a strict content security policy (its own scripts, styles and API only, nothing inline), and the hashed asset files may be cached for good.

For development, with reload on change, run the two parts apart:

```
npm run dev:server
npm run dev:web
```

The web app then runs on http://localhost:5173 and proxies `/api` to the server. If the server is not running, the page says how to start it.

The server listens on 127.0.0.1 only, so other machines on the network cannot reach it. It logs one line per request (method, path, status, time) and one per chat (message, note and token counts, the tokens billed and the outcome, never any text). Each line ends with an id that the response carries in its `X-Request-Id` header. On SIGINT or SIGTERM it lets replies in flight finish and saves the embeddings paid for so far, for up to 10 seconds, before it exits.

## Test

```
npm test
```

Tests use a stubbed model or a local fake of the OpenAI endpoint and make no OpenAI calls. `npm run check` runs the tests and then builds the web app, and stops at the first failure.

To check a real key and model once by hand:

```
npm run smoke:paid -- --yes
```

It sends one short question to the model through the server's own code, so it is billed. Before the request it prints the model and an upper bound on the cost (well under a cent), and after it the reply and the tokens billed. Without `--yes`, or without `OPENAI_API_KEY`, it stops before sending anything. The tests never run it.

## Evaluate retrieval

```
npm run eval
```

This asks the 50 questions in `server/eval/questions.json` against `sample-notes`. It prints the share of questions whose expected note (or section) came first, in the top three and in the top six, the mean reciprocal rank, and each question that did not come first with what did. It needs no key and makes no calls, because it embeds with the same hashed word counts the tests use. So it measures that stand-in together with the chunking, reranking and duplicate rules, not how well `text-embedding-3-small` does on your notes. A test fails when the scores drop below a floor set a little under today's numbers.

## API

`POST /api/chat` takes `{ "messages": [{ "role": "user" | "assistant", "content": string }] }`. The last message must be from the user. It answers with server-sent events:

- `sources` with `{ sources: [note paths] }`, when notes matched.
- `notice` with `{ code: "notes_search_failed", notice }`, when the notes could not be searched and the reply comes without them.
- `reading` with `{ source }`, when the model opens a whole note.
- `token` with `{ token }`, the reply text (with notes, only the answer text of the model's JSON reply).
- `citations` with `{ citations: [{ source, section? }] }`, when notes were given, possibly empty.
- `done`, with `{ cut: "length" }` when the reply reached the 512 token limit, or `error` with `{ error, code }`.

In note paths, quotes and angle brackets are sent as `_`. The error code is `auth` (the server's key was rejected), `quota` (the OpenAI account is out of credit or at its usage limit), `rate_limit`, `unavailable` or `unknown`, and the text is fixed, never the provider's message.

When notes match, the model may call a `read_note` tool to read one whole note, when the excerpts it was given are cut off, and it can cite a note it read. It may read several notes in one reply and read again after seeing them: up to three rounds, three calls per reply and five per chat, and a note is sent once per chat. A call over those limits is answered as not run, and once five have run the tool is no longer offered. Only notes that were loaded can be read, cut at 6000 characters.

Requests are limited to 20 messages, 2000 characters a question and 4000 a reply (512 tokens are often more than 2000 characters), 12000 in total, 64 KB of body and 8 KB of headers. The server takes at most 20 chat requests a minute in all and answers more with status 429 and a `Retry-After` header in seconds. A reply that takes more than 60 seconds, note reads included, is given up on. Closing the page stops the calls to the model. The notes search for a question is one embeddings request with no retry, and after 15 seconds the chat goes on without notes.

`GET /api/setup` answers `{ key }`, true when the server has an OpenAI key. It never sends the key itself.

`GET /api/notes` answers `{ noteCount, state, refreshing }`. The state is `indexing`, `ready`, `failed` or `off` (no notes folder). While it is `indexing`, chat works without the notes.

`POST /api/reindex` reads the notes folder again and answers `{ changes: { added, changed, removed } }` with the note paths. The old notes keep answering while it runs, and stay if it fails. It takes at most 5 a minute, and only as a JSON request (`Content-Type: application/json`), which a page from another origin cannot send without a preflight that the server does not answer.

A request the server refuses before any streaming gets JSON `{ error, code }` with one of these codes: `host` and `origin` (403), `bad_request` (400, or 415 for a reindex that is not JSON), `not_found` (404, an unknown `/api` path), `too_large` (413), `rate_limit` (429, with `Retry-After`), `notes_off` and `busy` (409, for reindexing), `reindex_failed` and `server_error` (500). The page shows the request id with a failed reply, the same id that ends the server's log lines for it.

The server only answers requests addressed to localhost, 127.0.0.1 or [::1], so a web page cannot reach your key through a rebound domain, and it refuses a request whose `Origin` header names any other site. It sends no CORS headers, so a page from another origin cannot read its answers. Every API answer carries `X-Content-Type-Options: nosniff`, a `default-src 'none'` content security policy and `Cache-Control: no-store` (`no-cache` for the event stream). A path under `/api` is never served from `web/dist`.

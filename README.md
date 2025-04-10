# Notes chat

A small chat app. You talk to an OpenAI model (`gpt-4o-mini-2024-07-18`) and the reply streams in as it is written. With a notes folder set, each question is matched against your notes, up to six excerpts and about 4000 characters of them go to the model, and the reply lists the notes that were checked for it. The model then answers in a fixed JSON format with the notes it cites, and the reply also shows those citations, but only the ones naming a note (and section) the model was really given for that question. When none are left, and for a reply cut at the length limit, it says the answer has no verified citations. If the model declines to answer, its refusal is shown as the reply. Conversations live in the browser and are saved in its local storage, up to 20 of them and about a million characters of text in all, and the open one is sent with each message. The oldest go first when either limit or the browser's own storage limit is reached, and the page says when it cannot keep a conversation at all. A conversation past the server's limits, for example after a long reply, is still kept and can be read, but not continued. A switcher above the thread opens another conversation or deletes the open one, each is named after its first question. Changes in one tab, deletions included, show in the other tabs: each conversation keeps the copy changed last, a conversation deleted in one tab is closed in the others, and a tab where a reply is arriving keeps its open conversation as it is until the reply ends. New conversation starts a blank one, Copy all puts the open conversation on the clipboard as markdown, and Export downloads it as a markdown file, both with the notes checked and cited for each reply. Copy citations copies the citations of one answer. When the notes could not be searched for a reply, it says it came from the model alone. The page warns when a conversation nears the limits below. Enter sends, Shift+Enter starts a new line and Escape stops a reply.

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

and open http://localhost:3001. The page says so when the key is missing or the server is not running.

## Setup

Settings go in `.env` in the repository root.

| Variable | Meaning |
| --- | --- |
| `OPENAI_API_KEY` | Your OpenAI API key. It stays on the server and is never sent to the browser. Without it every chat fails, and the server says so at startup. |
| `NOTES_DIR` | A folder of markdown notes. Without it the app is a plain chat. |
| `PORT` | The server port, 3001 by default. The dev proxy reads it from the same file. A value that is not a whole number from 1 to 65535 stops the server at startup with one line saying so. |

To chat over your notes, set `NOTES_DIR` in `.env` to a folder of markdown files. The folder `sample-notes` has a few to try. Without `NOTES_DIR` the app is a plain chat. Symlinks, hidden files and files over 1 MB are ignored. A folder with more than 1000 notes or 2 million characters is not indexed at all, because every chunk is sent to the embeddings API. The server logs how many chunks were embedded and how many came from the cache. Notes are split at markdown headings, and each excerpt keeps its heading path. The server starts at once and indexes in the background, so you can chat while the header says the notes are indexing. Notes are embedded with `text-embedding-3-small`. For each question the closest excerpts are reordered a little by how many of the question's own words they contain, one note gives at most three excerpts, and an excerpt that nearly repeats one already chosen is left out. Embeddings are cached in `.cache/embeddings.json` by model and content, so restarting does not embed unchanged notes again. Delete the folder to start fresh. After you edit the notes, the Read notes again button (or `POST /api/reindex`) reads the folder again: notes are compared by content, nothing is rebuilt when none changed, and only the text that changed is embedded.

## Run

```
npm start
```

This builds the web app and starts the server, which then serves it too: open http://localhost:3001 (or the `PORT` you set). The page gets a strict content security policy (its own scripts, styles and API only, nothing inline), and the hashed asset files may be cached for good.

For development, with reload on change, run the two parts apart:

```
npm run dev:server
npm run dev:web
```

The web app then runs on http://localhost:5173 and proxies `/api` to the server at 127.0.0.1 on `PORT`. The server listens on 127.0.0.1 only, so other machines on the network cannot reach it. The page follows the system light or dark setting and its more contrast setting. At startup the server says whether the key and a notes folder are set, and without a key the page says so too. It logs one line per request (method, path, status, time) and one per chat (message, note and token counts, the input and output tokens billed and the outcome, never any text), each ending with an id that the response also carries in its `X-Request-Id` header, and on SIGINT or SIGTERM it lets replies in flight finish and saves the embeddings indexing has paid for so far, for up to 10 seconds, before it exits.

## Test

```
npm test
```

Tests use a stubbed model or a local fake of the OpenAI endpoint and make no OpenAI calls. `npm run check` runs the tests and then builds the web app, and stops at the first failure.

To check a real key and model once by hand:

```
npm run smoke:paid -- --yes
```

It sends one short question to the model through the server's own code, so it is billed. It prints the model and an upper bound on the cost (well under a cent) before the request, then the reply and the tokens billed. Without `--yes`, or without `OPENAI_API_KEY`, it stops before sending anything. The tests never run it.

## Evaluate retrieval

```
npm run eval
```

This asks the 50 questions in `server/eval/questions.json` against `sample-notes` and prints the share of questions whose expected note (or section) came first, in the top three and in the top six, the mean reciprocal rank, and the questions that did not come first. It needs no key and makes no calls, because it embeds with the same hashed word counts the tests use. So it measures that stand-in together with the chunking, reranking and duplicate rules, not how well `text-embedding-3-small` does on your notes. A test fails when the scores drop below a floor set a little under today's numbers.

## API

When notes match, the model may call a `read_note` tool to read one whole note, when the excerpts it was given are cut off. A note it read in full can be cited too. It may ask for several notes in one reply and read again after seeing the first, up to three rounds, three calls per reply and five per chat, and a note is sent once per chat. A call over those limits is answered as not run, and once five have run the tool is no longer offered. Only paths of notes that were loaded work, and a note is cut at 6000 characters.

`POST /api/chat` takes `{ "messages": [{ "role": "user" | "assistant", "content": string }] }` and answers with server-sent events: an optional `sources` event with `{ sources: [note paths] }`, an optional `notice` event with `{ code: "notes_search_failed", notice }` when the notes could not be searched and the reply comes without them, an optional `reading` event with `{ source }` when the model opens a whole note (in both, quotes and angle brackets in a path are sent as `_`), then `token` events with `{ token }` (with notes, only the answer text of the model's JSON reply), a `citations` event with `{ citations: [{ source, section? }] }` when notes were given (possibly an empty list, names escaped like the others), then `done` (with `{ cut: "length" }` when the reply reached the 512 token limit), or `error` with `{ error, code }`. The code is `auth` (the server's key was rejected), `quota` (the OpenAI account is out of credit or at its usage limit), `rate_limit`, `unavailable` or `unknown`, and the text is fixed, never the provider's message. The last message must be from the user. The server only answers requests addressed to localhost, 127.0.0.1 or [::1], so a web page cannot reach your key through a rebound domain, and it refuses a request whose `Origin` header names any other site. It sends no CORS headers, so a page from another origin cannot read its answers, and every API answer carries `X-Content-Type-Options: nosniff`, a `default-src 'none'` content security policy and `Cache-Control: no-store` (`no-cache` for the event stream). In development Vite serves the web app on its own port and proxies `/api`; with `npm start` the server serves it from `web/dist`, and any path under `/api` is only ever the API. Requests are limited to 20 messages, 2000 characters a question and 4000 a reply (512 tokens are often more than 2000 characters), 12000 in total, 64 KB of body and 8 KB of headers. The server takes at most 20 chat requests a minute in all, and answers more with status 429 and a `Retry-After` header in seconds. A reply that takes more than 60 seconds in all, note reads included, is given up on. Closing the page stops the calls to the model. The notes search for a question is one embeddings request with no retry, and after 15 seconds the chat goes on without notes.

`GET /api/setup` answers `{ key }`, true when the server has an OpenAI key. It never sends the key itself.

`GET /api/notes` answers `{ noteCount, state }` where state is `indexing`, `ready`, `failed` or `off` (no notes folder). While it is `indexing`, chat works without the notes.

`POST /api/reindex` reads the notes folder again and answers `{ changes: { added, changed, removed } }` with the note paths. The old notes keep answering while it runs, and stay if it fails. It takes at most 5 a minute, and only as a JSON request (`Content-Type: application/json`), which a page from another origin cannot send without a preflight that the server does not answer. `GET /api/notes` also says `refreshing` while that runs.

A request the server refuses before any streaming answers with JSON `{ error, code }` and these codes: `host` and `origin` (403), `bad_request` (400, or 415 for a reindex that is not JSON), `not_found` (404, an unknown `/api` path), `too_large` (413), `rate_limit` (429, with `Retry-After`), `notes_off` and `busy` (409, for reindexing), `reindex_failed` and `server_error` (500). The `error` event of a chat has the codes listed above, and every response has an `X-Request-Id` header that the page shows with a failed reply, the same id that ends the server's log lines for it.

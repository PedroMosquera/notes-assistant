# Notes chat

A small chat assistant over a folder of markdown notes, built to try out LLM APIs. A local server keeps the OpenAI key and streams the model's reply to a React page.

## Setup

Use the Node version in `.nvmrc`, then:

```
npm install
cp .env.example .env
```

Set `OPENAI_API_KEY` in `.env`. To search your notes, also set `NOTES_DIR` to a folder of markdown files (`NOTES_DIR=sample-notes` uses the bundled ones).

## Usage

```
npm start
```

This builds the web app and starts the server, then open http://localhost:3001.

For development, run the two parts in separate terminals. The web app is on http://localhost:5173 and proxies `/api` to the server.

```
npm run dev:server
npm run dev:web
```

`npm test` runs the server and web tests with a stubbed model, so it makes no OpenAI calls. `npm run check` runs the tests and then builds. `npm run eval` asks the questions in `server/eval/questions.json` against `sample-notes` and prints retrieval scores. It needs no key.

The paid smoke test makes one real request to the model and needs `npm run smoke:paid -- --yes`.

## Environment variables

Set these in `.env` in the repository root.

| Variable | Description |
| --- | --- |
| `OPENAI_API_KEY` | Your OpenAI API key. It stays on the server. |
| `NOTES_DIR` | Folder of markdown notes. Without it the app is a plain chat. |
| `PORT` | Server port, 3001 by default. |

## API

- `POST /api/chat` takes `{ messages: [{ role, content }] }` and answers with server-sent events.
- `GET /api/setup` answers `{ key }`, true when the server has an API key.
- `GET /api/notes` answers `{ noteCount, state, refreshing }` for the notes index.
- `POST /api/reindex` reads the notes folder again and answers with the notes added, changed and removed.

Events sent by `/api/chat`:

- `sources`: the paths of the notes matched to the question.
- `notice`: the notes could not be searched, so the reply comes without them.
- `reading`: the model is opening a whole note.
- `token`: a piece of the reply text.
- `citations`: the notes and sections the answer cites.
- `done`: the reply is complete.
- `error`: the reply failed, with an `error` text and a `code`.

# Notes chat

A small chat app. You type a question and an OpenAI model answers it. The goal is to grow it into a chat over your own markdown notes, with answers that name the note they came from.

This repository is a reconstruction. The commit dates follow a planned schedule using the tools and APIs available at each point in time. They are not the dates the work was done.

## Setup

Requires Node 18.

```
npm install
cp .env.example .env
```

Put your OpenAI API key in `.env`. The key stays on the server and is never sent to the browser.

## Run

```
npm run dev:server
npm run dev:web
```

The web app runs on http://localhost:5173 and proxies `/api` to the server on port 3001.

## Test

```
npm test
```

Tests use a stubbed model and make no OpenAI calls.

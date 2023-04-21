const DIMENSIONS = 128;

function hash(word) {
  let h = 2166136261;
  for (const ch of word) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return Math.abs(h) % DIMENSIONS;
}

// Deterministic stand-in for OpenAI embeddings: a normalized bag of hashed
// words. Texts that share words land close together, which is enough to test
// retrieval order without a network call.
export class WordEmbeddings {
  constructor() {
    this.calls = [];
  }

  embedQuery(text) {
    const v = new Array(DIMENSIONS).fill(0);
    for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) v[hash(word)] += 1;
    const norm = Math.hypot(...v) || 1;
    return Promise.resolve(v.map((x) => x / norm));
  }

  async embedDocuments(texts) {
    this.calls.push(texts.length);
    return Promise.all(texts.map((t) => this.embedQuery(t)));
  }
}

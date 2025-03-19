const DIMENSIONS = 1024;
const STOPWORDS = new Set(
  "a an the and or of in on at to for is are was be do does did how what which when where who we i my me it its this that with from goes much many should could would will can".split(" ")
);

function hash(word) {
  let h = 2166136261;
  for (const ch of word) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return Math.abs(h) % DIMENSIONS;
}

// Deterministic stand-in for OpenAI embeddings: a normalized bag of hashed
// words without stopwords. Texts that share words land close together, which is enough to test
// retrieval order without a network call.
export class WordEmbeddings {
  constructor() {
    this.calls = [];
  }

  embedQuery(text) {
    const v = new Array(DIMENSIONS).fill(0);
    for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
      if (!STOPWORDS.has(word)) v[hash(word)] += 1;
    }
    const norm = Math.hypot(...v) || 1;
    return Promise.resolve(v.map((x) => x / norm));
  }

  async embedDocuments(texts) {
    this.calls.push(texts.length);
    return Promise.all(texts.map((t) => this.embedQuery(t)));
  }
}

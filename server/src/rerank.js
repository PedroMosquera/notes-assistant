const STOPWORDS = new Set(
  "the and for are was were not but you your with from this that these those what which when where who how does did can could should would will have has had its our their they them his her she him into about than then there here any all one out".split(" ")
);

const words = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

// Embeddings blur exact names and codes, so retrieval also counts how many of
// the question's own words a chunk contains. Words of two letters or fewer and
// common ones carry nothing to match on.
export function queryTerms(query) {
  return [...new Set(words(query).filter((w) => w.length > 2 && !STOPWORDS.has(w)))];
}

export function lexicalScore(terms, text) {
  if (terms.length === 0) return 0;
  const present = new Set(words(text));
  return terms.filter((t) => present.has(t)).length / terms.length;
}

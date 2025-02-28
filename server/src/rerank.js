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

const NEAR_DUPLICATE = 0.9;
const MIN_WORDS = 8;

// Two copies of a note that differ by an edit or two should not each take a
// place in the prompt. Short texts are never merged, and neither are texts that
// differ in a word with a digit: "May 12" and "May 13" are different facts.
export function nearDuplicate(a, b) {
  const [x, y] = [new Set(words(a)), new Set(words(b))];
  if (x.size < MIN_WORDS || y.size < MIN_WORDS) return false;
  const differs = (w, other) => !other.has(w) && /\p{N}/u.test(w);
  if ([...x].some((w) => differs(w, y)) || [...y].some((w) => differs(w, x))) return false;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared += 1;
  return shared / (x.size + y.size - shared) >= NEAR_DUPLICATE;
}

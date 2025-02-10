// Retrieval quality over a fixed set of questions. A rank is the 1-based place
// of the first expected note in the results, or null when it did not come.

function requireQuestions(ranks) {
  if (ranks.length === 0) throw new Error("no questions to score");
}

export function hitRate(ranks, k) {
  requireQuestions(ranks);
  return ranks.filter((r) => r !== null && r <= k).length / ranks.length;
}

export function meanReciprocalRank(ranks) {
  requireQuestions(ranks);
  return ranks.reduce((sum, r) => sum + (r === null ? 0 : 1 / r), 0) / ranks.length;
}

// expected is [{ source, heading? }]. With a heading, only chunks under that
// exact heading path count, so a question can ask for one section of a note.
export function firstHit(chunks, expected) {
  const i = chunks.findIndex((c) => expected.some((e) => e.source === c.source && (e.heading === undefined || e.heading === c.heading)));
  return i === -1 ? null : i + 1;
}

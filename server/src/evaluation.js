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

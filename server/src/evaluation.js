import { MAX_EXCERPTS } from "./retrieval.js";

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

// search(question, k) is knowledge.search. Questions are asked one at a time,
// in order, so a run is the same every time with the same embeddings.
export async function evaluate(search, questions, k = MAX_EXCERPTS) {
  const results = [];
  for (const { question, expect } of questions) {
    const chunks = await search(question, k);
    const top = chunks[0];
    results.push({ question, rank: firstHit(chunks, expect), first: top ? (top.heading ? `${top.source}: ${top.heading}` : top.source) : null });
  }
  const ranks = results.map((r) => r.rank);
  const hitAt = Object.fromEntries([...new Set([1, 3, k])].map((n) => [n, hitRate(ranks, n)]));
  return { results, hitAt, mrr: meanReciprocalRank(ranks) };
}

const score = (x) => x.toFixed(2);

export function formatReport({ results, hitAt, mrr }) {
  const notFirst = results.filter((r) => r.rank !== 1);
  return [
    `${results.length} ${results.length === 1 ? "question" : "questions"}`,
    ...Object.entries(hitAt).map(([n, rate]) => `hit@${n}`.padEnd(7) + score(rate)),
    `MRR    ${score(mrr)}`,
    ...(notFirst.length > 0 ? ["Not first:", ...notFirst.map((r) => `  ${String(r.rank ?? "miss").padEnd(6)}${r.question}  (${r.first ? `first: ${r.first}` : "nothing found"})`)] : []),
  ].join("\n");
}

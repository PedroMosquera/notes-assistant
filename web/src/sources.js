const SHOWN = 3;

const joinNames = (names) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

// "a.md", "a.md and b.md", "a.md, b.md and c.md", "a.md, b.md, c.md and 2 more"
export function describeSources(sources) {
  const shown = sources.slice(0, SHOWN);
  const more = sources.length - shown.length;
  if (more > 0) return `${shown.join(", ")} and ${more} more`;
  return joinNames(shown);
}

export function addSource(sources = [], source) {
  return sources.includes(source) ? sources : [...sources, source];
}

export const citationLabel = ({ source, section }) => (section ? `${source} (${section})` : source);

// Citations are few and each one is a claim about the answer, so all are named.
export function describeCitations(citations) {
  if (citations.length === 0) return "No verified citations.";
  return `Cited: ${joinNames(citations.map(citationLabel))}`;
}

export const citationsText = (citations) => citations.map(citationLabel).join("\n");

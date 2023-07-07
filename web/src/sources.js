const SHOWN = 3;

// "a.md", "a.md and b.md", "a.md, b.md and c.md", "a.md, b.md, c.md and 2 more"
export function describeSources(sources) {
  const shown = sources.slice(0, SHOWN);
  const more = sources.length - shown.length;
  if (more > 0) return `${shown.join(", ")} and ${more} more`;
  if (shown.length <= 1) return shown.join("");
  return `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
}

export function addSource(sources = [], source) {
  return sources.includes(source) ? sources : [...sources, source];
}

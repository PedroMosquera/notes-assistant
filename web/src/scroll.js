const NEAR_PX = 100;

export const isNearBottom = ({ scrollY, innerHeight, scrollHeight }) =>
  scrollHeight - (scrollY + innerHeight) <= NEAR_PX;

// the form is sticky, so the marker alone would leave the reply under it
export function scrollToBottom(env = globalThis) {
  env.scrollTo({ top: env.document.documentElement.scrollHeight });
}

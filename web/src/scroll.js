const NEAR_PX = 100;

// True when the bottom of the page is within reach of the window, so a growing
// reply can keep it in view without pulling a reader back from older messages.
export const isNearBottom = ({ scrollY, innerHeight, scrollHeight }) =>
  scrollHeight - (scrollY + innerHeight) <= NEAR_PX;

// The form is sticky at the bottom of the window, so scrolling a marker above
// it into view would leave the end of the reply under the form.
export function scrollToBottom(env = globalThis) {
  env.scrollTo({ top: env.document.documentElement.scrollHeight });
}

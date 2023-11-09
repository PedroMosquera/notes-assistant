const NEAR_PX = 100;

// True when the bottom of the page is within reach of the window, so a growing
// reply can keep it in view without pulling a reader back from older messages.
export const isNearBottom = ({ scrollY, innerHeight, scrollHeight }) =>
  scrollHeight - (scrollY + innerHeight) <= NEAR_PX;

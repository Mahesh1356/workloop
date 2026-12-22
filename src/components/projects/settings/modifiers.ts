import type { Modifier } from "@dnd-kit/core";

/** Keep drags on the vertical axis (avoids pulling in @dnd-kit/modifiers). */
export const restrictToVerticalAxisModifier: Modifier = ({ transform }) => ({ ...transform, x: 0 });

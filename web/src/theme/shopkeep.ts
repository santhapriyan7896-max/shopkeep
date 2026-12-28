// Shopkeep's look: Astryx Neutral, sized to grow with the screen.
// After editing, run: npx astryx theme build web/src/theme/shopkeep.ts
//
// Text and spacing are already in rem, so they follow the base size set in web/index.html.
// Here the parts Astryx fixes in px become rem too, so everything grows together.
import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral";

// Scrolling stops dead at the top and bottom, with no elastic bounce. Only up and down, so the
// two-finger swipe back still works. The page itself gets the same in web/index.html.
const noBounce = { base: { overscrollBehaviorY: "none" } };

const roundOnHover = { ":hover": { clipPath: "inset(0 round var(--radius-element))" } };

export const shopkeepTheme = defineTheme({
  name: "shopkeep",
  extends: neutralTheme,
  tokens: {
    "--size-element-sm": "1.75rem",
    "--size-element-md": "2.125rem",
    "--size-element-lg": "2.375rem",
  },
  components: {
    // One page colour behind everything; the sections on it are bordered cards.
    "app-shell": { "variant:section": { backgroundColor: "var(--color-background-body)" } },
    "app-shell-sidenav": { "variant:section": { backgroundColor: "var(--color-background-body)" } },
    "layout-content": noBounce,
    "layout-panel": noBounce,
    "chat-layout": noBounce,
    card: { base: { padding: "var(--spacing-5)" } },
    // The hover highlight gets the same round corners as buttons and fields. Browsers ignore
    // border-radius on table rows, so the row is clipped. Only body rows have a parity.
    "table-row": { "parity:odd": roundOnHover, "parity:even": roundOnHover },
  },
  adaptations: {
    rules: [
      { when: { width: { below: "lg" } }, value: { components: { card: { base: { padding: "var(--spacing-4)" } } } } },
      // Only beside the page: on small screens the same part becomes the full-width top bar.
      { when: { width: { from: "lg" } }, value: { components: { "side-nav": { base: { width: "15rem" } } } } },
      // Bigger targets for fingers.
      { when: { pointer: "coarse" }, value: { tokens: { "--size-element-sm": "2.25rem", "--size-element-md": "2.5rem", "--size-element-lg": "2.75rem" } } },
    ],
  },
});

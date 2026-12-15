import type { AppData } from "./types";

/** One first-time tip: what it says, and the places on screen it can point at (the first one showing is used). */
export interface Tip {
  title: string;
  text: string;
  /** CSS selectors: on a phone the bottom bar's tab, on a laptop the sidebar's link. */
  targets: string[];
}

export const TIPS: readonly Tip[] = [
  {
    title: "Find a recipe",
    text: "Find any dish here. Open one and tap Save to keep it.",
    targets: [".top-search"],
  },
  {
    title: "Your recipes",
    text: "Everything you save or write lives here, in folders if you like.",
    targets: ['.bottom-bar a[href="#/kitchen"]', '.sidebar a[href="#/kitchen"]'],
  },
  {
    title: "Today",
    text: 'Tap "I ate this" on a recipe, and Today adds up your nutrients.',
    targets: ['.bottom-bar a[href="#/day"]', '.sidebar a[href="#/day"]'],
  },
  {
    title: "Calendar",
    text: "Plan meals for later days. Today reminds you when the day comes.",
    targets: ['.bottom-bar a[href="#/calendar"]', '.sidebar a[href="#/calendar"]'],
  },
];

/**
 * Whether nothing has been saved on this device yet: the only time the tips start on their own, so someone already
 * using Simmer isn't shown them after an update.
 */
export function isFreshStart(data: AppData): boolean {
  return (
    !data.recipes.length &&
    !data.folders.length &&
    !data.pantry.items.length &&
    !data.shopping.length &&
    !data.log.length &&
    !data.plans.length
  );
}

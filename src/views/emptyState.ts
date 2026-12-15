/**
 * What a screen shows when there is nothing on it yet: a small drawing on a soft circle (like the tiles of recipes
 * with no photo), one line on what goes here, and one button that does the first thing. The drawings use the theme's
 * colours, so they follow dark mode.
 */
import { esc } from "./common";

export type EmptyArt = "recipes" | "folder" | "pantry" | "shopping" | "plate" | "calendar" | "chart" | "fridge";

/** Each drawing, on a 64 × 64 grid: `line` is drawn in the muted ink, `accent` in tomato. */
const DRAWINGS: Record<EmptyArt, { tone: number; line: string; accent: string }> = {
  // An open recipe book.
  recipes: {
    tone: 0,
    line: `<path d="M32 20c-6-4-14-5-20-4v28c6-1 14 0 20 4 6-4 14-5 20-4V16c-6-1-14 0-20 4z"/><path d="M32 20v28"/>`,
    accent: `<path d="M18 24h8M18 30h8M38 24h8M38 30h6"/>`,
  },
  // A folder.
  folder: {
    tone: 4,
    line: `<path d="M12 22a3 3 0 0 1 3-3h10l4 4h20a3 3 0 0 1 3 3v18a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3z"/>`,
    accent: `<path d="M12 29h40"/>`,
  },
  // A jar with a lid.
  pantry: {
    tone: 1,
    line: `<path d="M22 22h20v4c4 2 6 6 6 10v10a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4V36c0-4 2-8 6-10z"/>`,
    accent: `<rect x="20" y="14" width="24" height="8" rx="2"/><path d="M24 38h16"/>`,
  },
  // A basket.
  shopping: {
    tone: 2,
    line: `<path d="M12 28h40l-5 20H17z"/><path d="M26 34v8M32 34v8M38 34v8"/>`,
    accent: `<path d="M22 28l8-12M42 28l-8-12"/>`,
  },
  // A plate between a fork and a knife.
  plate: {
    tone: 3,
    line: `<circle cx="32" cy="32" r="14"/><path d="M12 18v10M9 18v6a3 3 0 0 0 6 0v-6M12 28v18M52 18c-4 2-4 10 0 12v16"/>`,
    accent: `<circle cx="32" cy="32" r="8"/>`,
  },
  // A page of a calendar.
  calendar: {
    tone: 0,
    line: `<rect x="12" y="16" width="40" height="34" rx="4"/><path d="M12 26h40M22 12v8M42 12v8"/>`,
    accent: `<path d="M20 34h6M29 34h6M38 34h6M20 42h6"/>`,
  },
  // A fridge, its freezer door on top.
  fridge: {
    tone: 2,
    line: `<rect x="18" y="10" width="28" height="44" rx="4"/><path d="M18 26h28"/>`,
    accent: `<path d="M24 16v5M24 32v8"/>`,
  },
  // Bars, one taller.
  chart: {
    tone: 2,
    line: `<path d="M12 50h40"/><rect x="16" y="34" width="7" height="16" rx="2"/><rect x="41" y="30" width="7" height="20" rx="2"/>`,
    accent: `<rect x="28.5" y="20" width="7" height="30" rx="2"/>`,
  },
};

/** A drawing on its soft circle; `extraClass` sizes it where it isn't an empty screen's. */
export function drawing(art: EmptyArt, extraClass = ""): string {
  const { tone, line, accent } = DRAWINGS[art];
  return `<span class="empty-art tone-${tone}${extraClass ? ` ${extraClass}` : ""}" aria-hidden="true"><svg viewBox="0 0 64 64" focusable="false"><g class="empty-line">${line}</g><g class="empty-accent">${accent}</g></svg></span>`;
}

export interface EmptyState {
  art: EmptyArt;
  /** What is missing, e.g. "No recipes saved yet". Plain text. */
  title: string;
  /** One line on what goes here and how it gets here. HTML. */
  text: string;
  /** The one button (HTML), if there is a first thing to do. */
  action?: string;
  /** "small" for a box inside a panel that has other things in it. */
  size?: "small";
}

export function emptyState({ art, title, text, action, size }: EmptyState): string {
  return `<div class="empty${size ? ` ${size}` : ""}">${drawing(art)}<b class="empty-title">${esc(title)}</b><p>${text}</p>${action ? `<p class="empty-action">${action}</p>` : ""}</div>`;
}

/** A button that puts the cursor in a screen's "add" box (the Pantry's, the Shopping list's), for the empty states. */
export function focusAddButton(form: "pantry-add" | "shopping-add", label: string): string {
  return `<button type="button" class="btn primary" data-action="focus-add" data-form="${form}">${esc(label)}</button>`;
}

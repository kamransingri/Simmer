/**
 * Puts the Settings' theme and text size on the page: `data-theme` on the root picks the light or dark tokens in
 * style.css (none means follow the phone), the root font size scales every rem-sized text, and the browser's bar
 * colour follows the top bar's.
 */
import { TEXT_SIZES, type TextSize, type Theme } from "./domain/appearance";

const TOP_BAR = { light: "#c4452a", dark: "#8f3a24" };
const phoneIsDark = window.matchMedia?.("(prefers-color-scheme: dark)");

let current: Theme = "system";

function paintBrowserBar(): void {
  const dark = current === "dark" || (current === "system" && Boolean(phoneIsDark?.matches));
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? TOP_BAR.dark : TOP_BAR.light);
}

export function applyAppearance(theme: Theme, textSize: TextSize): void {
  current = theme;
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
  const scale = TEXT_SIZES.find((size) => size.key === textSize)?.scale ?? 1;
  root.style.fontSize = scale === 1 ? "" : `${scale * 100}%`;
  paintBrowserBar();
}

// Following the phone: when it switches between light and dark, the browser's bar follows too.
phoneIsDark?.addEventListener?.("change", paintBrowserBar);

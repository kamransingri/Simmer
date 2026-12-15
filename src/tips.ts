/**
 * The first-time tips: a small bubble pointing at the search bar, then My recipes, Today and the Calendar, one at a
 * time, with Next and Skip. They start on their own only on a device with nothing saved yet and never again once
 * finished or skipped; Settings' "Show tips again" starts them over. The bubble sits outside the screen's own HTML,
 * so a redraw doesn't remove it; it is moved back onto its target after each redraw, scroll and resize.
 */
import { toast } from "./app";
import { isFreshStart, TIPS } from "./domain/tips";
import type { AppData } from "./domain/types";
import { esc } from "./views/common";

const SEEN_KEY = "mise.tipsSeen";
/** Room kept between the bubble and its target, and between the bubble and the edges of the screen. */
const GAP = 12;

/** Which tip is showing, or null when none is. */
let showing: number | null = null;
let bubble: HTMLElement | null = null;

function tipsSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    // A browser that can't remember a skip would show the tips on every visit, so it doesn't get them on its own.
    return true;
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // They'd start again next visit only if this browser also forgets everything else.
  }
}

/** Starts the tips on a fresh device that hasn't finished or skipped them. */
export function startTipsIfNew(data: AppData): void {
  if (!tipsSeen() && isFreshStart(data)) showTip(0);
}

/** Starts the tips from the first one, as Settings' "Show tips again" does. */
export function startTips(): void {
  showTip(0);
}

function endTips(skipped: boolean): void {
  showing = null;
  bubble?.remove();
  bubble = null;
  document.querySelector(".tip-target")?.classList.remove("tip-target");
  markSeen();
  if (skipped) toast("Tips are off. Settings has Show tips again.");
}

function showTip(index: number): void {
  const tip = TIPS[index];
  if (!tip) return;
  showing = index;
  const last = index === TIPS.length - 1;
  bubble?.remove();
  bubble = document.createElement("div");
  bubble.className = "tip";
  bubble.setAttribute("role", "dialog");
  bubble.setAttribute("aria-labelledby", "tip-title");
  bubble.setAttribute("aria-describedby", "tip-text");
  bubble.innerHTML = `<span class="tip-arrow" aria-hidden="true"></span>
    <p class="tip-step">Tip ${index + 1} of ${TIPS.length}</p>
    <b class="tip-title" id="tip-title">${esc(tip.title)}</b>
    <p class="tip-text" id="tip-text">${esc(tip.text)}</p>
    <div class="tip-actions">
      ${last ? "" : `<button type="button" class="link-button" data-tip="skip">Skip tips</button>`}
      <button type="button" class="btn primary sm" data-tip="next">${last ? "Done" : "Next"}</button>
    </div>`;
  bubble.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>("[data-tip]");
    if (!button) return;
    if (button.dataset.tip === "skip") endTips(true);
    else if (last) endTips(false);
    else showTip(index + 1);
  });
  document.body.append(bubble);
  placeTip();
  bubble.querySelector<HTMLElement>('[data-tip="next"]')?.focus({ preventScroll: true });
}

/** The first of the tip's places that is on screen: the bottom bar's tab on a phone, the sidebar's link on a laptop. */
function targetOf(index: number): HTMLElement | null {
  for (const selector of TIPS[index]?.targets ?? []) {
    const element = document.querySelector<HTMLElement>(selector);
    // Something hidden (the sidebar on a phone, the bottom bar on a laptop) has no width.
    if (element?.getBoundingClientRect().width) return element;
  }
  return null;
}

/** Puts the bubble beside its target (above it near the bottom of the screen, below it otherwise) with its arrow. */
export function placeTip(): void {
  if (showing === null || !bubble) return;
  const target = targetOf(showing);
  document.querySelectorAll(".tip-target").forEach((element) => {
    if (element !== target) element.classList.remove("tip-target");
  });
  const width = bubble.offsetWidth;
  const height = bubble.offsetHeight;
  const screenWidth = document.documentElement.clientWidth;
  const screenHeight = window.innerHeight;
  if (!target) {
    // Nowhere to point (a folded sidebar): the middle of the screen, without an arrow.
    bubble.dataset.side = "none";
    bubble.style.left = `${Math.max(GAP, (screenWidth - width) / 2)}px`;
    bubble.style.top = `${screenHeight * 0.3}px`;
    return;
  }
  target.classList.add("tip-target");
  const box = target.getBoundingClientRect();
  const middle = box.left + box.width / 2;
  const left = Math.min(Math.max(GAP, middle - width / 2), screenWidth - width - GAP);
  const above = box.top > screenHeight / 2;
  bubble.dataset.side = above ? "above" : "below";
  bubble.style.left = `${left}px`;
  bubble.style.top = `${above ? box.top - height - GAP : box.bottom + GAP}px`;
  bubble.style.setProperty("--arrow-x", `${Math.min(Math.max(16, middle - left), width - 16)}px`);
}

window.addEventListener("resize", placeTip);
window.addEventListener("scroll", placeTip, { passive: true });
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && showing !== null) endTips(true);
});

import type { Suggestion } from "./domain/suggestions";
import { esc } from "./views/common";

/**
 * Suggestions under a box while the person types. A box opts in with `data-suggest="kind"` and sits in a
 * `.suggest-wrap` next to an empty `ul.suggestions` (see `suggestBox` in views/common.ts). Each kind has a provider,
 * which finds the suggestions, and an action for when one is chosen. Up and down move through the list, Enter or a
 * tap chooses, Escape closes it; Enter with nothing highlighted submits the form as before.
 */
interface SuggestKind {
  find(text: string): Suggestion[];
  choose(suggestion: Suggestion, input: HTMLInputElement): void;
}

const kinds = new Map<string, SuggestKind>();
let timer: ReturnType<typeof setTimeout> | undefined;
/** The suggestions now shown, and which one is highlighted (-1 for none). */
let shown: { input: HTMLInputElement; items: Suggestion[]; active: number } | null = null;

/** Lets boxes marked `data-suggest="kind"` offer suggestions. Registering a kind again replaces it. */
export function registerSuggestions(kind: string, provider: SuggestKind): void {
  kinds.set(kind, provider);
}

function listFor(input: HTMLInputElement): HTMLUListElement | null {
  return input.parentElement?.querySelector<HTMLUListElement>("ul.suggestions") ?? null;
}

function close(): void {
  if (!shown) return;
  const list = listFor(shown.input);
  if (list) {
    list.hidden = true;
    list.innerHTML = "";
  }
  shown.input.setAttribute("aria-expanded", "false");
  shown.input.removeAttribute("aria-activedescendant");
  shown = null;
}

function draw(): void {
  if (!shown) return;
  const { input, items, active } = shown;
  const list = listFor(input);
  if (!list) return;
  if (!items.length) {
    close();
    return;
  }
  list.innerHTML = items
    .map(
      (item, index) =>
        `<li role="option" id="${list.id}-${index}" data-index="${index}" aria-selected="${index === active}"${index === active ? ' class="on"' : ""}>
          <span>${esc(item.label)}</span>${item.detail ? `<small>${esc(item.detail)}</small>` : ""}</li>`,
    )
    .join("");
  list.hidden = false;
  input.setAttribute("aria-expanded", "true");
  if (active >= 0) input.setAttribute("aria-activedescendant", `${list.id}-${active}`);
  else input.removeAttribute("aria-activedescendant");
}

function update(input: HTMLInputElement): void {
  const kind = kinds.get(input.dataset.suggest ?? "");
  if (!kind || document.activeElement !== input) return;
  shown = { input, items: kind.find(input.value), active: -1 };
  draw();
}

function choose(index: number): void {
  if (!shown) return;
  const { input, items } = shown;
  const item = items[index];
  const kind = kinds.get(input.dataset.suggest ?? "");
  close();
  if (item && kind) kind.choose(item, input);
}

document.addEventListener("input", (event) => {
  const input = event.target as HTMLInputElement;
  if (!input.dataset?.suggest) return;
  clearTimeout(timer);
  // A short pause, so the list follows the typing without redrawing on every key.
  timer = setTimeout(() => update(input), 120);
});

document.addEventListener("keydown", (event) => {
  if (!shown || event.target !== shown.input) return;
  const count = shown.items.length;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    shown.active = (shown.active + step + count + 1) % (count + 1);
    if (shown.active === count) shown.active = -1;
    draw();
  } else if (event.key === "Enter" && shown.active >= 0) {
    event.preventDefault(); // choose the highlighted one instead of submitting the form
    choose(shown.active);
  } else if (event.key === "Escape") {
    close();
  }
});

// Pressing on a suggestion would take the focus from the box first and close the list, so that is stopped.
document.addEventListener("mousedown", (event) => {
  if ((event.target as HTMLElement).closest("ul.suggestions li")) event.preventDefault();
});

document.addEventListener("click", (event) => {
  const option = (event.target as HTMLElement).closest<HTMLElement>("ul.suggestions li");
  if (option) choose(Number(option.dataset.index));
  else if (shown && event.target !== shown.input) close();
});

document.addEventListener("focusout", (event) => {
  if (shown && event.target === shown.input) setTimeout(() => shown?.input !== document.activeElement && close(), 150);
});

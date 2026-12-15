import { FOOD_ALIASES } from "./foodAliases";
import { closeSpelling } from "./spelling";

/** One choice offered under a box while the person types. */
export interface Suggestion {
  /** What is shown, and what goes in the box for a food. */
  label: string;
  /** A short second line, such as a recipe's cuisine. */
  detail?: string;
  /** What choosing it acts on: a recipe id, or the food name. */
  value: string;
}

/** How many suggestions are shown at most. */
export const MAX_SUGGESTIONS = 8;

/**
 * The common foods the app knows, each once: when a name comes both singular and plural ("egg", "eggs"), the plural
 * is kept, since that is how people list what they have, and a name written both apart and together keeps one.
 */
export const FOOD_NAMES: readonly string[] = (() => {
  const names = new Set(Object.keys(FOOD_ALIASES));
  return (
    [...names]
      .filter((name) => !names.has(`${name}s`) && !names.has(`${name}es`))
      // "egg plant" is offered once, as "eggplant".
      .filter((name) => !name.includes(" ") || !names.has(name.replaceAll(" ", "")))
      .sort((a, b) => a.localeCompare(b, "en"))
  );
})();

/**
 * The food part of the last item in a comma list, with any amount in front of it kept aside: "chicken, 2 eg" has the
 * food "eg" after the amount "2 ". The earlier items are kept as they are.
 */
export function lastItem(text: string): { before: string; amount: string; food: string } {
  const comma = text.lastIndexOf(",");
  const before = comma < 0 ? "" : text.slice(0, comma + 1);
  const item = text.slice(comma + 1).replace(/^\s+/, "");
  const amount = /^(?:[\d½¼¾⅓⅔.,/\s-]+(?:g|kg|ml|l|oz|lb|cups?|tbsp|tsp)?\s+)?/i.exec(item)?.[0] ?? "";
  return { before, amount, food: item.slice(amount.length) };
}

/** The box's text with the last item's food replaced by the chosen one: "chicken, 2 eg" -> "chicken, 2 eggs". */
export function withChosenFood(text: string, food: string): string {
  const { before, amount } = lastItem(text);
  return `${before}${before ? " " : ""}${amount}${food}`;
}

/**
 * Foods that fit what is being typed for the last item: names that start with it first, then names with a word that
 * starts with it, shorter names first. Nothing is offered for a single letter, or once the name is typed in full.
 */
export function foodSuggestions(text: string, names: readonly string[] = FOOD_NAMES): Suggestion[] {
  const typed = lastItem(text).food.trim().toLowerCase();
  if (typed.length < 2) return [];
  const rank = (name: string) =>
    name.startsWith(typed) ? 0 : name.split(/\s+/).some((w) => w.startsWith(typed)) ? 1 : 2;
  const fitting = names.filter((name) => rank(name) < 2 && name !== typed);
  if (!fitting.length && names.includes(typed)) return []; // typed in full, nothing more to offer
  // When nothing starts with what was typed, a slightly misspelled name counts ("tomatoe", "brocoli").
  const found = fitting.length
    ? fitting
    : names.filter((name) => name !== typed && name.split(/\s+/).some((word) => closeSpelling(typed, word)));
  return found
    .sort((a, b) => rank(a) - rank(b) || a.length - b.length || a.localeCompare(b, "en"))
    .slice(0, MAX_SUGGESTIONS)
    .map((name) => ({ label: name, value: name }));
}

import { normalizeText } from "./text";
import type { Ingredient } from "./types";

/** The most foods a profile can list as disliked, and the longest name one can have. */
export const MAX_DISLIKES = 40;
const MAX_DISLIKE_LENGTH = 40;

/** A typed food, tidied for keeping ("  Mushrooms! " -> "mushrooms"), or null when nothing usable is left. */
export function cleanDislike(text: string): string | null {
  const words = normalizeText(text)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return words && words.length <= MAX_DISLIKE_LENGTH ? words : null;
}

/** " mushroom " and its singular and plural forms, padded so that only whole words match. */
function forms(dislike: string): string[] {
  const singular = dislike.replace(/ies$/, "y").replace(/(?<=[^s])s$/, "");
  return [singular, `${singular}s`, `${singular}es`, singular.replace(/y$/, "ies")].map((form) => ` ${form} `);
}

/**
 * The disliked foods the ingredients use, by whole word: "mushroom" finds "button mushrooms" and "cream of
 * mushroom soup", but "nut" does not find "coconut".
 */
export function dislikedIn(ingredients: readonly Ingredient[], dislikes: readonly string[]): string[] {
  const names = ingredients.map(
    (ingredient) =>
      ` ${normalizeText(ingredient.name)
        .replace(/[^a-z0-9]+/g, " ")
        .trim()} `,
  );
  return dislikes.filter((dislike) => forms(dislike).some((form) => names.some((name) => name.includes(form))));
}

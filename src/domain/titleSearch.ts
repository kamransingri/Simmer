import { allowedSlips, closeSpelling, editDistance } from "./spelling";

/** Lower case, no accents, split into words: "Crème Brûlée!" becomes ["creme", "brulee"]. */
function wordsOf(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** A rough singular, so that "pancakes" finds "Pancake" and "tomatoes" finds "Tomato". */
function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith("oes")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/**
 * Where in the title the word is found (0 is the first word), or -1. A search word may be the start of a title word,
 * and with `close` set it may also be a slightly misspelled one ("chiken" for "chicken").
 */
function positionOf(token: string, titleWords: string[], close: boolean): { position: number; slips: number } {
  const exact = titleWords.findIndex((word) => word.startsWith(token) || (word.length > 3 && token.startsWith(word)));
  if (exact >= 0 || !close) return { position: exact, slips: 0 };
  const position = titleWords.findIndex((word) => closeSpelling(token, word));
  const word = titleWords[position] ?? "";
  const limit = allowedSlips(token);
  const slips = Math.min(editDistance(token, word, limit), editDistance(token, word.slice(0, token.length), limit));
  return { position, slips };
}

export interface TitleSearchResult<T> {
  /** The closest recipes, best first, at most the limit asked for. */
  matches: T[];
  /** How many recipes matched in all, which can be more than `matches` holds. */
  total: number;
}

/**
 * Finds the recipes whose title has every word of the query. Titles that equal the query come first, then
 * titles that start with it, then titles that have the words earlier, then shorter titles. With `close` set, a word
 * may also be slightly misspelled; titles needing fewer corrections come first.
 */
export function searchByTitle<T extends { title: string }>(
  recipes: readonly T[],
  query: string,
  limit: number,
  options: { close?: boolean } = {},
): TitleSearchResult<T> {
  const tokens = wordsOf(query).map(stem);
  if (!tokens.length) return { matches: [], total: 0 };

  const scored: { recipe: T; score: number; length: number }[] = [];
  for (const recipe of recipes) {
    const titleWords = wordsOf(recipe.title).map(stem);
    const found = tokens.map((token) => positionOf(token, titleWords, options.close ?? false));
    const positions = found.map((entry) => entry.position);
    if (positions.some((position) => position < 0)) continue;
    // A title found through a misspelling ranks below one that needed fewer corrections.
    const slips = found.reduce((sum, entry) => sum + entry.slips, 0) * 50;
    const exact = titleWords.length === tokens.length && positions.every((position, index) => position === index);
    const startsWithQuery = positions.every((position, index) => position === index);
    const score =
      slips + (exact ? -100 : startsWithQuery ? -10 : positions.reduce((sum, position) => sum + position, 0));
    scored.push({ recipe, score, length: titleWords.length });
  }
  scored.sort((a, b) => a.score - b.score || a.length - b.length || a.recipe.title.localeCompare(b.recipe.title, "en"));
  return { matches: scored.slice(0, limit).map((entry) => entry.recipe), total: scored.length };
}

/**
 * Quick add: logging a single food (a banana, a coffee, some cheddar) to a day without a recipe. Finding the food in
 * Simmer's USDA data, offering its everyday portions ("1 medium", "1 cup") and weights, and turning the choice into a
 * logged meal whose nutrients count like any other.
 */
import { cleanNote } from "./daily";
import { type Food, type FoodDb, tokenize } from "./nutrition";
import { allowedSlips, editDistance } from "./spelling";
import { trimPlural } from "./text";
import type { LogEntry } from "./types";
import type { UnitSystem } from "./unitSystem";

/** How many foods a search shows. */
export const QUICK_RESULTS = 12;
/** The most a quick-added amount may weigh, so a slip ("1500" cups) can't log a week's food. */
export const MAX_QUICK_GRAMS = 5000;
const GRAMS_PER_OUNCE = 28.3495;

export interface FoodSearch {
  foods: Food[];
  /** The query with its misspelt words corrected, when that is what found the foods ("bananna" -> "banana"). */
  corrected: string | null;
  /** True when no food has every word, so these foods have only some of them ("oat milk" finds milks). */
  partial: boolean;
}

/** Whether a food's name has `token` as a word of its own: "coffee" in "Beverages, coffee, brewed", not "Coffeecake". */
function hasWholeWord(food: Food, token: string): boolean {
  const stem = trimPlural(token);
  return food.words.some((word) => word === token || trimPlural(word) === stem);
}

/** Every word in the food names, with how many foods use it, for correcting a misspelt search. */
const vocabularies = new WeakMap<FoodDb, Map<string, number>>();
function vocabularyOf(db: FoodDb): Map<string, number> {
  let vocabulary = vocabularies.get(db);
  if (!vocabulary) {
    vocabulary = new Map();
    for (const food of db.foods) {
      // The singular too: the names say "Bananas", but "bananna" is one letter from "banana".
      for (const word of new Set(food.words.flatMap((word) => [word, trimPlural(word)]))) {
        vocabulary.set(word, (vocabulary.get(word) ?? 0) + 1);
      }
    }
    vocabularies.set(db, vocabulary);
  }
  return vocabulary;
}

/** The closest word in the food names to a misspelt one, preferring the commoner of equally close words. */
function closestWord(typed: string, vocabulary: Map<string, number>): string | null {
  const slips = allowedSlips(typed);
  if (!slips) return null;
  let best: { word: string; distance: number; uses: number } | null = null;
  for (const [word, uses] of vocabulary) {
    if (/\d/.test(word)) continue;
    const distance = editDistance(typed, word, slips);
    if (distance > slips) continue;
    if (!best || distance < best.distance || (distance === best.distance && uses > best.uses)) {
      best = { word, distance, uses };
    }
  }
  return best?.word ?? null;
}

/** Puts foods that have every searched word as a word of its own first, keeping the database's order otherwise. */
function wholeWordsFirst(foods: Food[], tokens: string[]): Food[] {
  const whole = (food: Food) => tokens.every((token) => hasWholeWord(food, token));
  return [...foods.filter(whole), ...foods.filter((food) => !whole(food))];
}

function matchesAll(foods: Food[], tokens: string[]): boolean {
  return foods.some((food) => tokens.every((token) => food.words.some((word) => word.startsWith(trimPlural(token)))));
}

/**
 * The foods for Quick add's search box, best first. A food named by the words on their own comes before one whose
 * name only starts with them, and a misspelt word is corrected to the nearest word in the food names.
 */
export function findFoods(db: FoodDb, query: string, limit = QUICK_RESULTS): FoodSearch {
  const typed = tokenize(query);
  if (!typed.length) return { foods: [], corrected: null, partial: false };
  const search = (tokens: string[]) => wholeWordsFirst(db.searchLoosely(tokens.join(" "), limit * 3), tokens);
  let foods = search(typed);
  let tokens = typed;
  let corrected: string | null = null;
  if (!matchesAll(foods, typed)) {
    const vocabulary = vocabularyOf(db);
    const fixed = typed.map((word) => (vocabulary.has(word) ? word : (closestWord(word, vocabulary) ?? word)));
    if (fixed.some((word, index) => word !== typed[index])) {
      const found = search(fixed);
      if (found.length && (matchesAll(found, fixed) || !foods.length)) {
        foods = found;
        tokens = fixed;
        corrected = fixed.join(" ");
      }
    }
  }
  return { foods: foods.slice(0, limit), corrected, partial: foods.length > 0 && !matchesAll(foods, tokens) };
}

/** One way to measure a food: one of its household portions ("medium (7" to 7-7/8" long)"), or ounces or grams. */
export interface PortionChoice {
  key: string;
  /** What one of it is called, for the menu: "medium (7" to 7-7/8" long)", "8 fl oz", "grams". */
  label: string;
  /** How much one of it weighs. */
  grams: number;
  /** True for grams and ounces, which are typed as a weight ("150") rather than counted ("1"). */
  isWeight: boolean;
}

/** "1.5" not "1.50", "0.25" not "0.250". */
export function formatCount(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** The food's own portions, then ounces and grams (grams first for metric). */
export function portionChoices(food: Food, units: UnitSystem): PortionChoice[] {
  const portions: PortionChoice[] = food.portions.flatMap(([amount, description, grams], index) => {
    // A plain "1 oz" or "100 g" portion is already offered as a weight.
    if (!(amount > 0 && grams > 0) || /^(oz|g|grams?)$/i.test(description.trim())) return [];
    const label = amount === 1 ? description : `${formatCount(amount)} ${description}`;
    return [{ key: `p${index}`, label, grams, isWeight: false }];
  });
  const ounces: PortionChoice = { key: "oz", label: "ounces (oz)", grams: GRAMS_PER_OUNCE, isWeight: true };
  const grams: PortionChoice = { key: "g", label: "grams (g)", grams: 1, isWeight: true };
  return [...portions, ...(units === "metric" ? [grams, ounces] : [ounces, grams])];
}

/**
 * Where the amount starts when a food is picked: one medium one if the food has a "medium", else its first portion,
 * else 100 g.
 */
export function defaultPortion(choices: PortionChoice[]): { key: string; amount: number } {
  const counted = choices.filter((choice) => !choice.isWeight);
  const pick = counted.find((choice) => /\bmedium\b/i.test(choice.label)) ?? counted[0];
  return pick ? { key: pick.key, amount: 1 } : { key: "g", amount: 100 };
}

/** The nutrients in `grams` of the food (the food data is per 100 g). */
export function nutrientsFor(food: Food, grams: number): number[] {
  return food.n.map((per100g) => (per100g * grams) / 100);
}

/** How much `amount` of `choice` weighs, or null when the amount isn't a usable number. */
export function gramsOf(amount: number, choice: PortionChoice): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const grams = amount * choice.grams;
  return grams > MAX_QUICK_GRAMS ? null : grams;
}

/** The amount as shown on the day: "1 medium (7" to 7-7/8" long) · 118 g", "2 × 8 fl oz · 480 g", "150 g". */
export function amountText(amount: number, choice: PortionChoice): string {
  const grams = Math.round(amount * choice.grams);
  if (choice.key === "g") return `${formatCount(amount)} g`;
  if (choice.key === "oz") return `${formatCount(amount)} oz · ${grams} g`;
  const count = /^\d/.test(choice.label) ? `${formatCount(amount)} ×` : formatCount(amount);
  return `${count} ${choice.label} · ${grams} g`;
}

/** The log's id for a food, so a quick-added food is never taken for a recipe. */
export const foodLogId = (food: Food) => `food-${food.id}`;

/** A quick-added food as a meal on the given day: the nutrients of the amount eaten, as one serving. */
export function quickAddEntry(
  food: Food,
  amount: number,
  choice: PortionChoice,
  date: string,
  note = "",
): Omit<LogEntry, "id"> | null {
  const grams = gramsOf(amount, choice);
  if (grams === null) return null;
  const label = cleanNote(note);
  return {
    date,
    recipeId: foodLogId(food),
    title: food.name,
    servings: 1,
    perServing: nutrientsFor(food, grams),
    missing: 0,
    food: { id: food.id, amount: amountText(amount, choice) },
    ...(label ? { note: label } : {}),
  };
}

/** First parts of USDA names that only say what kind of thing follows ("Beverages, coffee, brewed"). */
const GENERAL_FIRST_PART = /^(beverages?|alcoholic beverages?|spices|babyfood|snacks|candies)$/i;

/**
 * A food's name short enough for a chip: its first two parts, after any general first part, with a capital.
 * "Beverages, coffee, brewed, breakfast blend" is "Coffee, brewed"; "Milk, whole, 3.25% milkfat" is "Milk, whole".
 */
export function shortFoodName(name: string): string {
  const parts = name
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const named = parts.length > 1 && GENERAL_FIRST_PART.test(parts[0] ?? "") ? parts.slice(1) : parts;
  const short = named.slice(0, 2).join(", ");
  return short.charAt(0).toUpperCase() + short.slice(1);
}

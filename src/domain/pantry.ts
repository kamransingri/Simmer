import { amountFromGrams, type Food, type FoodDb, gramsFor, NEGLIGIBLE_WITHOUT_AMOUNT } from "./nutrition";
import { closeSpelling } from "./spelling";
import { stockGrams } from "./stock";
import { normalizeText } from "./text";
import type { Ingredient, PantryItem, Recipe } from "./types";

/** Words that say nothing about which food it is: "fresh", "large", "chopped" and amounts. */
const FILLER_WORDS = new Set([
  "fresh",
  "frozen",
  "dried",
  "large",
  "small",
  "medium",
  "ripe",
  "chopped",
  "minced",
  "diced",
  "sliced",
  "grated",
  "shredded",
  "crushed",
  "boneless",
  "skinless",
  "whole",
  "cooked",
  "raw",
  "organic",
  "unsalted",
  "salted",
  "lean",
  "extra",
  "virgin",
  "finely",
  "roughly",
  "thinly",
  "good",
  "quality",
  "plain",
  "of",
  "and",
  "or",
  "a",
  "an",
  "the",
  "for",
  "to",
  "with",
  "in",
  "into",
  "about",
  "some",
  "your",
  "own",
  "homemade",
  "can",
  "tin",
  "jar",
  "pack",
  "package",
  "packet",
  "bunch",
  "handful",
  "pinch",
  "dash",
  "cup",
  "tbsp",
  "tsp",
  "oz",
  "kg",
  "ml",
  "lb",
]);

/**
 * Extra words that make an ingredient more specific without making it a different food: a chicken
 * breast is still chicken and a red onion is still an onion, but peanut butter is not butter.
 */
const HARMLESS_EXTRA_WORDS = new Set([
  "breast",
  "thigh",
  "leg",
  "wing",
  "drumstick",
  "fillet",
  "steak",
  "cutlet",
  "loin",
  "tenderloin",
  "floret",
  "leaf",
  "leav",
  "clove",
  "sprig",
  "stalk",
  "stem",
  "wedge",
  "slice",
  "juice",
  "zest",
  "peel",
  "bulb",
  "head",
  "red",
  "green",
  "yellow",
  "white",
  "brown",
  "black",
  "golden",
  "heavy",
  "whipping",
  "double",
  "single",
  "light",
  "cheese",
]);

/** Ingredients that flavour a dish without being what the dish is: chicken stock does not make a chicken dish. */
const SEASONING_WORDS = new Set([
  "stock",
  "broth",
  "bouillon",
  "cube",
  "seasoning",
  "powder",
  "sauce",
  "paste",
  "oil",
  "flavouring",
  "extract",
]);

const PHRASE_SYNONYMS: [RegExp, string][] = [
  [/\b(?:spring|green) onions?\b/g, "scallion"],
  [/\bbell peppers?\b|\bcapsicums?\b/g, "capsicum"],
  // "green pepper" and "red pepper" in a recipe mean the vegetable, but "red pepper flakes" are a spice.
  [/\b(?:red|green|yellow|orange) peppers?\b(?! flakes)/g, "capsicum"],
  [/\bcream cheese\b/g, "creamcheese"],
  [/\b(?:minced beef|beef mince)\b/g, "ground beef"],
  [/\b(turkey|lamb|pork|chicken) mince\b/g, "ground $1"],
  [/\bdouble cream\b/g, "heavy cream"],
  [/\bicing sugar\b/g, "powdered sugar"],
];

const WORD_SYNONYMS = new Map<string, string>([
  ...[
    "spaghetti",
    "penne",
    "linguine",
    "fettuccine",
    "fettucine",
    "tagliatelle",
    "macaroni",
    "rigatoni",
    "fusilli",
    "farfalle",
    "pappardelle",
    "lasagne",
    "lasagna",
    "vermicelli",
    "ziti",
    "bucatini",
    "orecchiette",
    "cannelloni",
    "capellini",
    "conchiglie",
    "spaghettini",
    "bowtie",
    "rotini",
    "gemelli",
  ].map((word): [string, string] => [word, "pasta"]),
  ["coriander", "cilantro"],
  ["courgette", "zucchini"],
  ["aubergine", "eggplant"],
  ["prawn", "shrimp"],
  ["garbanzo", "chickpea"],
  ["cornflour", "cornstarch"],
  ["rocket", "arugula"],
]);

/**
 * Fish a recipe can name, in their singular form. A pantry's general "fish" stands in for any of them, since someone
 * who keeps "fish" wants to know what they can make with it. Shellfish (shrimp, crab, mussels) are not here: they are a
 * different food and a separate allergy.
 */
const FISH_KINDS = new Set([
  "salmon",
  "cod",
  "tuna",
  "tilapia",
  "haddock",
  "trout",
  "mackerel",
  "sardine",
  "pilchard",
  "anchovy",
  "halibut",
  "sole",
  "plaice",
  "snapper",
  "bass",
  "branzino",
  "barramundi",
  "grouper",
  "catfish",
  "pollock",
  "pollack",
  "hake",
  "whiting",
  "herring",
  "kipper",
  "sprat",
  "swordfish",
  "monkfish",
  "mahi",
  "perch",
  "pike",
  "carp",
  "bream",
  "turbot",
]);

/** Words that are part of a fish's name rather than another food: sea bass, rainbow trout, albacore tuna. */
const FISH_NAME_WORDS = new Set([
  "sea",
  "atlantic",
  "pacific",
  "rainbow",
  "sockeye",
  "coho",
  "king",
  "wild",
  "yellowfin",
  "albacore",
  "skipjack",
  "ahi",
]);

/** Foods that most kitchens always have, so they are not counted as missing when "assume basics" is on. */
const BASIC_WORDS = new Set(["salt", "pepper", "water", "ice"]);
const BASIC_DESCRIPTORS = new Set([
  "black",
  "white",
  "ground",
  "sea",
  "kosher",
  "table",
  "boiling",
  "cold",
  "hot",
  "warm",
  "iced",
  "fine",
  "coarse",
  "freshly",
  "cracked",
  "crack",
]);

/** The singular form of a word, used to compare words ("tomatoes" and "tomato" are the same word). */
function singular(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith("oes")) return word.slice(0, -2);
  if (word.length > 4 && /(?:ch|sh|ss|x)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function normalizeFoodText(text: string): string {
  let result = normalizeText(text);
  for (const [pattern, replacement] of PHRASE_SYNONYMS) result = result.replace(pattern, replacement);
  return result;
}

/**
 * Working out a word list is the slow part of matching, and the same names come up again and again
 * (every recipe in the database, every time a letter is typed), so each answer is kept.
 */
const MAX_CACHED_NAMES = 20000;
const wordsCache = new Map<string, string[]>();
const signaturesCache = new Map<string, Set<string>[]>();

function remember<Value>(cache: Map<string, Value>, key: string, work: () => Value): Value {
  const known = cache.get(key);
  if (known !== undefined) return known;
  if (cache.size >= MAX_CACHED_NAMES) cache.clear();
  const value = work();
  cache.set(key, value);
  return value;
}

/** The words that identify a food, with plurals and synonyms folded together. */
export function foodWords(name: string): string[] {
  return remember(wordsCache, name, () => {
    const words = normalizeFoodText(name)
      .split(/[^a-z]+/)
      .filter((word) => word.length > 1)
      .map(singular);
    const folded = words.map((word) => WORD_SYNONYMS.get(word) ?? word);
    return [...new Set(folded.filter((word) => !FILLER_WORDS.has(word)))];
  });
}

function sameWords(a: Set<string>, b: Set<string>): boolean {
  if (!a.size || !b.size) return false;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  for (const word of smaller) if (!larger.has(word)) return false;
  for (const word of larger) if (!smaller.has(word) && !HARMLESS_EXTRA_WORDS.has(word)) return false;
  return true;
}

/**
 * The ways an ingredient name can be read. "fresh lime or lemon juice" offers a choice, so either
 * alternative counts; bracketed asides are ignored. The whole name is always one of the readings.
 */
function readings(ingredientName: string): Set<string>[] {
  return remember(signaturesCache, ingredientName, () => {
    const alternatives = ingredientName
      .replace(/\([^)]*\)/g, " ")
      .split(/\s+or\s+/i)
      .map((part) => part.trim())
      .filter(Boolean);
    return [...alternatives, ingredientName].map((text) => new Set(foodWords(text)));
  });
}

/** Whether a food is fish, by any name ("cod", "salmon fillets", "fish"). Shellfish isn't. */
export const namesFish = (name: string): boolean =>
  foodWords(name).some((word) => word === "fish" || FISH_KINDS.has(word));

/** A reading with its fish named only as "fish": "salmon fillet" becomes "fish fillet". Null when it names no fish. */
function asAnyFish(reading: Set<string>): Set<string> | null {
  if (![...reading].some((word) => FISH_KINDS.has(word))) return null;
  return new Set([...[...reading].filter((word) => !FISH_KINDS.has(word) && !FISH_NAME_WORDS.has(word)), "fish"]);
}

/**
 * How a pantry item covers an ingredient: as the same food, as a general food standing in for a specific one (the
 * pantry's "fish" for the recipe's salmon), or not at all. Only a pantry item that says "fish" stands in, so a pantry
 * salmon never covers a recipe's tuna.
 */
function cover(itemWords: Set<string>, ingredientReadings: Set<string>[]): "same" | "stands-in" | null {
  if (ingredientReadings.some((reading) => sameWords(itemWords, reading))) return "same";
  if (!itemWords.has("fish")) return null;
  const standsIn = ingredientReadings.some((reading) => {
    const anyFish = asAnyFish(reading);
    return anyFish !== null && sameWords(itemWords, anyFish);
  });
  return standsIn ? "stands-in" : null;
}

/** Whether an item in the pantry and an ingredient in a recipe are the same food, for practical purposes. */
export function sameFood(pantryItem: string, ingredientName: string): boolean {
  return cover(new Set(foodWords(pantryItem)), readings(ingredientName)) !== null;
}

/** True for salt, pepper and water in their usual forms ("freshly ground black pepper", "cold water"). */
export function isBasic(ingredientName: string): boolean {
  const words = foodWords(ingredientName).filter((word) => !BASIC_DESCRIPTORS.has(word));
  return words.length > 0 && words.every((word) => BASIC_WORDS.has(word));
}

/** An ingredient the pantry has some of, but not enough. */
export interface ShortIngredient {
  ingredient: Ingredient;
  /** How much the pantry holds, in the ingredient's own unit. */
  haveQty: number;
}

export interface PantryMatch {
  recipe: Recipe;
  /** How many of the recipe's needed ingredients the pantry fully covers. */
  have: number;
  /** The ingredients that count toward the recipe (not optional, to-taste, or an assumed basic). */
  needed: number;
  /** Ingredients the pantry fully covers. */
  covered: Ingredient[];
  /** Ingredients with nothing in the pantry. */
  missing: Ingredient[];
  /** Ingredients the pantry has some of, but fewer than the recipe needs. */
  short: ShortIngredient[];
  /** Pantry items that were used by this recipe. */
  usedItems: string[];
  /** Ingredients covered only by a general pantry food, and which one: the pantry's "fish" for the recipe's salmon. */
  standIns: { ingredient: Ingredient; item: string }[];
  /** The foods to use soon that it uses, when it was put first for them. */
  useSoon?: PantryItem[];
}

export interface PantryOptions {
  /** Treat salt, pepper and water as always on hand. */
  assumeBasics: boolean;
  /** Words like "chicken pasta". Only recipes containing all of them are listed. */
  query: string;
  /** Let a query word be slightly misspelled ("chiken"). The page asks for this only when nothing matched as typed. */
  close?: boolean;
  /** Recipes (by id) to put first when two recipes fit equally well, such as the user's own. */
  preferredIds?: Set<string>;
  /**
   * The nutrition data, used to compare amounts in different units (500 g against 2 cups). Without it,
   * or when something cannot be converted, a pantry item counts as enough.
   */
  foods?: FoodDb | null;
}

/** A pantry holding 98% or more of what is needed counts as enough, so rounding does not cause a shortfall. */
const ENOUGH_TOLERANCE = 0.98;

/** The food whose nutrition data stands for an ingredient: the one the user picked, else the best match. */
function foodForIngredient(ingredient: Ingredient, foods: FoodDb): Food | null {
  return (ingredient.foodId === undefined ? null : foods.get(ingredient.foodId)) ?? foods.match(ingredient.name);
}

/**
 * How much of an ingredient the pantry holds, in the ingredient's own unit, when that is less than
 * the recipe needs. Returns null when there is enough, or when it cannot be told (an item with no amount
 * counts as enough, as does anything that cannot be converted).
 */
function heldWhenShort(ingredient: Ingredient, held: PantryItem[], foods: FoodDb | null | undefined): number | null {
  if (ingredient.qty <= 0 || held.some((item) => item.qty === undefined)) return null;

  // Same unit as the recipe (12 eggs against 4 eggs, cups against cups): just add and compare, no conversion needed.
  if (held.every((item) => (item.unit ?? "") === ingredient.unit)) {
    const haveQty = held.reduce((sum, item) => sum + (item.qty ?? 0), 0);
    return haveQty >= ingredient.qty * ENOUGH_TOLERANCE ? null : haveQty;
  }

  if (!foods) return null;
  const food = foodForIngredient(ingredient, foods);
  const needed = food ? gramsFor(ingredient, food)?.grams : undefined;
  if (!food || needed === undefined) return null;
  let have = 0;
  for (const item of held) {
    const grams = stockGrams(item, foods);
    if (grams === null) return null;
    have += grams;
  }
  if (have >= needed * ENOUGH_TOLERANCE) return null;
  return amountFromGrams(ingredient, food, have);
}

/** Each recipe's needed ingredients, worked out once per recipe (recipes are never edited in place). */
const neededCache = new WeakMap<Recipe, Record<"withBasics" | "withoutBasics", Ingredient[]>>();

function neededIngredients(recipe: Recipe, assumeBasics: boolean): Ingredient[] {
  let cached = neededCache.get(recipe);
  if (!cached) {
    const counted = recipe.ingredients.filter((ingredient) => {
      const text = `${ingredient.name} ${ingredient.note}`;
      if (/\boptional\b/i.test(text)) return false;
      return !(ingredient.qty <= 0 && NEGLIGIBLE_WITHOUT_AMOUNT.test(text));
    });
    cached = { withBasics: counted, withoutBasics: counted.filter((ingredient) => !isBasic(ingredient.name)) };
    neededCache.set(recipe, cached);
  }
  return assumeBasics ? cached.withoutBasics : cached.withBasics;
}

/** The words a search can match in a recipe, worked out once per recipe. */
const searchableWordsCache = new WeakMap<Recipe, string[]>();

function searchableWords(recipe: Recipe): string[] {
  let words = searchableWordsCache.get(recipe);
  if (!words) {
    const mainIngredients = recipe.ingredients
      .map((ingredient) => ingredient.name)
      .filter((name) => !foodWords(name).some((word) => SEASONING_WORDS.has(word)));
    const text = [recipe.title, recipe.category ?? "", recipe.area ?? "", ...mainIngredients].join(" ");
    words = [...new Set(foodWords(text))];
    searchableWordsCache.set(recipe, words);
  }
  return words;
}

/**
 * Whether a recipe's title, category, area or ingredients contain every word of the query; with `close`, a word may
 * also be slightly misspelled.
 */
export function matchesQuery(recipe: Recipe, words: string[], close = false): boolean {
  if (!words.length) return true;
  const available = searchableWords(recipe);
  return words.every(
    (word) =>
      available.includes(word) ||
      (word.length >= 3 && available.some((candidate) => candidate.startsWith(word))) ||
      (close && available.some((candidate) => closeSpelling(word, candidate))),
  );
}

type PreparedItem = { item: PantryItem; words: Set<string> };

/** How the pantry covers one recipe: what it has, what is missing, and what it has too little of. */
function coverage(
  recipe: Recipe,
  items: PreparedItem[],
  options: Pick<PantryOptions, "assumeBasics" | "foods">,
): PantryMatch {
  const needed = neededIngredients(recipe, options.assumeBasics);
  const covered: Ingredient[] = [];
  const missing: Ingredient[] = [];
  const short: ShortIngredient[] = [];
  const used = new Set<string>();
  const standIns: PantryMatch["standIns"] = [];
  for (const ingredient of needed) {
    const ingredientReadings = readings(ingredient.name);
    const found = items
      .map((prepared) => ({ ...prepared, how: cover(prepared.words, ingredientReadings) }))
      .filter(({ how }) => how !== null);
    if (!found.length) {
      missing.push(ingredient);
      continue;
    }
    const haveQty = heldWhenShort(
      ingredient,
      found.map(({ item }) => item),
      options.foods,
    );
    if (haveQty !== null) {
      short.push({ ingredient, haveQty });
      continue;
    }
    covered.push(ingredient);
    for (const { item } of found) used.add(item.name);
    const first = found[0];
    if (first && found.every(({ how }) => how === "stands-in")) standIns.push({ ingredient, item: first.item.name });
  }
  const have = needed.length - missing.length - short.length;
  return { recipe, have, needed: needed.length, covered, missing, short, usedItems: [...used], standIns };
}

/**
 * What the general pantry foods stand in for, as words for a card: "your fish for the salmon fillets", or for two,
 * "your fish for the cod and the anchovies". Empty when nothing stood in. Lowercased, as in a sentence: sources write
 * "Salmon Fillets".
 */
export function standInText(standIns: PantryMatch["standIns"]): string {
  if (!standIns.length) return "";
  const byItem = new Map<string, string[]>();
  for (const { ingredient, item } of standIns) {
    byItem.set(item, [...(byItem.get(item) ?? []), `the ${ingredient.name.toLowerCase()}`]);
  }
  return [...byItem].map(([item, names]) => `your ${item.toLowerCase()} for ${names.join(" and ")}`).join("; ");
}

const prepare = (pantryItems: PantryItem[]): PreparedItem[] =>
  pantryItems.map((item) => ({ item, words: new Set(foodWords(item.name)) }));

/** How the pantry covers one recipe, including one it has nothing for. */
export const matchPantry = (
  recipe: Recipe,
  pantryItems: PantryItem[],
  options: Pick<PantryOptions, "assumeBasics" | "foods">,
): PantryMatch => coverage(recipe, prepare(pantryItems), options);

/**
 * What the pantry lacks for one recipe: the ingredients it has none of, and those it has too little of. Optional and
 * to-taste ingredients never count, nor salt, pepper and water when the person always has them.
 */
export function recipeGaps(
  recipe: Recipe,
  pantryItems: PantryItem[],
  options: Pick<PantryOptions, "assumeBasics" | "foods">,
): Pick<PantryMatch, "missing" | "short"> {
  const { missing, short } = coverage(recipe, prepare(pantryItems), options);
  return { missing, short };
}

/**
 * Ranks recipes by how well the pantry covers them: fewest missing ingredients first, then the
 * ones that use the most of what you have. Without a search query, a recipe must use at least one
 * pantry item to be listed; with a query, every recipe containing the query words is listed.
 */
export function rankByPantry(recipes: Recipe[], pantryItems: PantryItem[], options: PantryOptions): PantryMatch[] {
  const queryWords = foodWords(options.query);
  const items = prepare(pantryItems);
  const matches: PantryMatch[] = [];
  for (const recipe of recipes) {
    if (!matchesQuery(recipe, queryWords, options.close)) continue;
    const match = coverage(recipe, items, options);
    if (!match.needed) continue;
    if (!queryWords.length && match.have + match.short.length === 0) continue;
    matches.push(match);
  }
  const preferred = options.preferredIds;
  const gaps = (match: PantryMatch) => match.missing.length + match.short.length;
  return matches.sort(
    (a, b) =>
      gaps(a) - gaps(b) ||
      b.have - a.have ||
      Number(preferred?.has(b.recipe.id) ?? false) - Number(preferred?.has(a.recipe.id) ?? false) ||
      a.recipe.title.localeCompare(b.recipe.title),
  );
}

// --- using up pantry amounts after cooking -----------------------------------

/** What cooking would do to one pantry item. */
export interface UseUpChange {
  name: string;
  before: PantryItem;
  /** What is left, or null when the item is used up. */
  after: PantryItem | null;
  /** True when the pantry held less than the recipe needed. */
  hadLess: boolean;
}

export interface UseUpPlan {
  changes: UseUpChange[];
  /** Pantry items that match the recipe but cannot be reduced, and why. */
  notChanged: { name: string; reason: string }[];
}

/**
 * An amount left over, tidied for display. Whole numbers only from 100 up, so taking half an egg from 12 gives
 * 11.5 and not 12; one decimal from 10 up; two decimals below that.
 */
function tidyQuantity(qty: number): number {
  if (qty >= 100) return Math.round(qty);
  return qty >= 10 ? Math.round(qty * 10) / 10 : Math.round(qty * 100) / 100;
}

/**
 * What is left of a pantry item after the recipe takes its share: an amount in the item's own unit, or null
 * when nothing is left. Returns null overall when the two amounts cannot be compared.
 */
function leftAfterUse(
  holder: PantryItem,
  ingredient: Ingredient,
  factor: number,
  foods: FoodDb,
): { left: number | null; hadLess: boolean } | null {
  const held = holder.qty ?? 0;
  const unit = holder.unit ?? "";
  const asLeft = (qty: number | null) => (qty === null || tidyQuantity(qty) <= 0 ? null : tidyQuantity(qty));

  // Same unit as the recipe: subtract directly, so 12 eggs less 4 eggs is exactly 8.
  if (unit === ingredient.unit) {
    const needed = ingredient.qty * factor;
    return { left: asLeft(held - needed > held * 0.005 ? held - needed : null), hadLess: needed > held * 1.02 };
  }

  const ingredientFood = foodForIngredient(ingredient, foods);
  const holderFood = foods.match(holder.name);
  const neededGrams = ingredientFood
    ? gramsFor({ ...ingredient, qty: ingredient.qty * factor }, ingredientFood)?.grams
    : undefined;
  const heldGrams = stockGrams(holder, foods);
  if (neededGrams === undefined || heldGrams === null || !holderFood) return null;
  const leftGrams = heldGrams - neededGrams;
  const leftQty =
    leftGrams > heldGrams * 0.005
      ? amountFromGrams({ unit, name: holder.name, note: "" }, holderFood, leftGrams)
      : null;
  return { left: asLeft(leftQty), hadLess: neededGrams > heldGrams * 1.02 };
}

/**
 * What eating this many servings would take out of the pantry: the matching share of each ingredient
 * (a recipe written for 4 servings uses a quarter of its amounts for 1 serving).
 */
export function planUseUpForServings(recipe: Recipe, servings: number, stock: PantryItem[], foods: FoodDb): UseUpPlan {
  return planUseUp(recipe, servings / Math.max(recipe.servings, 1), stock, foods);
}

/**
 * Works out what cooking the recipe (at `factor` times its written amounts) would take out of the pantry.
 * Only pantry items that have an amount are reduced; an item with no amount is left alone and reported.
 */
export function planUseUp(recipe: Recipe, factor: number, stock: PantryItem[], foods: FoodDb): UseUpPlan {
  const working = new Map(stock.map((item) => [item.name, item]));
  const changes = new Map<string, UseUpChange>();
  const notChanged = new Map<string, string>();

  for (const ingredient of recipe.ingredients) {
    if (ingredient.qty <= 0 || /\boptional\b/i.test(`${ingredient.name} ${ingredient.note}`)) continue;
    const holders = [...working.values()].filter((item) => sameFood(item.name, ingredient.name));
    const firstHolder = holders[0];
    if (!firstHolder) continue;
    const holder = holders.find((item) => item.qty !== undefined);
    if (!holder) {
      notChanged.set(firstHolder.name, "no amount is kept for it");
      continue;
    }

    const result = leftAfterUse(holder, ingredient, factor, foods);
    if (!result) {
      notChanged.set(holder.name, "its amount could not be compared with the recipe");
      continue;
    }
    const { left, hadLess } = result;
    const after: PantryItem | null = left === null ? null : { ...holder, qty: left, unit: holder.unit ?? "" };

    if (after) working.set(holder.name, after);
    else working.delete(holder.name);
    const earlier = changes.get(holder.name);
    changes.set(holder.name, {
      name: holder.name,
      before: earlier?.before ?? holder,
      after,
      hadLess: (earlier?.hadLess ?? false) || hadLess,
    });
  }
  return {
    changes: [...changes.values()],
    notChanged: [...notChanged.entries()]
      .filter(([name]) => !changes.has(name))
      .map(([name, reason]) => ({ name, reason })),
  };
}

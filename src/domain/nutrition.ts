import { ALIAS_VARIANTS, AMBIGUOUS_NAMES, DESCRIBING_WORDS, FOOD_ALIASES } from "./foodAliases";
import { normalizeText, trimPlural } from "./text";
import type { Ingredient, Recipe } from "./types";
import { UNITS } from "./units";

/** Index of each nutrient in a food's `n` array (values are per 100 g). */
export const N = {
  kcal: 0,
  protein: 1,
  carbs: 2,
  fat: 3,
  fiber: 4,
  sugar: 5,
  sodium: 6,
  potassium: 7,
  calcium: 8,
  iron: 9,
  vitC: 10,
  vitA: 11,
} as const;
export const NUTRIENT_COUNT = 12;

export type NutrientKey = keyof typeof N;

export interface NutrientInfo {
  key: NutrientKey;
  label: string;
  unit: string;
  /** Daily value used for the percentage bars, or null when there isn't a standard one. */
  dailyValue: number | null;
}

export const NUTRIENT_INFO: NutrientInfo[] = [
  { key: "kcal", label: "Calories", unit: "kcal", dailyValue: 2000 },
  { key: "protein", label: "Protein", unit: "g", dailyValue: 50 },
  { key: "carbs", label: "Carbs", unit: "g", dailyValue: 275 },
  { key: "fat", label: "Fat", unit: "g", dailyValue: 78 },
  { key: "fiber", label: "Fiber", unit: "g", dailyValue: 28 },
  { key: "sugar", label: "Sugar", unit: "g", dailyValue: null },
  { key: "sodium", label: "Sodium", unit: "mg", dailyValue: 2300 },
  { key: "potassium", label: "Potassium", unit: "mg", dailyValue: 4700 },
  { key: "calcium", label: "Calcium", unit: "mg", dailyValue: 1300 },
  { key: "iron", label: "Iron", unit: "mg", dailyValue: 18 },
  { key: "vitC", label: "Vitamin C", unit: "mg", dailyValue: 90 },
  { key: "vitA", label: "Vitamin A", unit: "µg", dailyValue: 900 },
];

/** Fewest and most servings the nutrient slider can ask for. */
export const MIN_ADJUST_SERVINGS = 0.05;
export const MAX_ADJUST_SERVINGS = 100;

export interface Adjusted {
  /** How many servings give the target amount of the chosen nutrient. */
  servings: number;
  /** How many times the recipe's ingredient amounts must be multiplied. */
  factor: number;
  /** Totals for all nutrients at that many servings. */
  totals: number[];
}

/**
 * Works out how many servings of the recipe supply `target` of one nutrient.
 * Returns null when the recipe has none of that nutrient, so there is nothing to solve for.
 */
export function adjustForTarget(
  totals: number[],
  recipeServings: number,
  nutrient: NutrientKey,
  target: number,
): Adjusted | null {
  const perServingAmount = (totals[N[nutrient]] ?? 0) / Math.max(recipeServings, 1);
  if (perServingAmount <= 0 || !(target > 0)) return null;
  const servings = Math.min(Math.max(target / perServingAmount, MIN_ADJUST_SERVINGS), MAX_ADJUST_SERVINGS);
  const factor = servings / Math.max(recipeServings, 1);
  return { servings, factor, totals: totals.map((total) => total * factor) };
}

/** Raw rows in foods.json: [id, name, groupIndex, nutrients, portions]. */
export interface RawFoods {
  groups: string[];
  foods: [number, string, number, number[], [number, string, number][]][];
}

export interface Food {
  id: number;
  name: string;
  group: string;
  n: number[];
  /** Household measures: [amount, description, grams]. */
  portions: [number, string, number][];
  words: string[];
  /** The words that name the food itself: the description up to "with", "made", "prepared" and the like. */
  main: string[];
}

const IGNORED_WORDS = new Set(
  (
    "a an and or of to the for fresh freshly large small medium ripe chopped minced diced sliced grated " +
    "packed optional finely roughly thinly thick cut into pieces taste about plus more cup cups tbsp tsp " +
    "oz lb g kg ml whole halved peeled drained rinsed softened melted cold warm hot room temperature divided"
  ).split(" "),
);
const PREPARED_FOOD_GROUPS = new Set([
  "Fast Foods",
  "Restaurant Foods",
  "Meals, Entrees, and Side Dishes",
  "American Indian/Alaska Native Foods",
  "Snacks",
  "Baby Foods",
]);
const VOLUME_PORTION = /^(cup|tbsp|tablespoon|tsp|teaspoon|fl oz|liter|quart|pint)\b/i;
const VOLUME_ML: Record<string, number> = {
  cup: 236.588,
  tbsp: 14.7868,
  tablespoon: 14.7868,
  tsp: 4.92892,
  teaspoon: 4.92892,
  "fl oz": 29.5735,
  liter: 1000,
  quart: 946.353,
  pint: 473.176,
};
const ALIAS_KEYS = Object.keys(FOOD_ALIASES).sort((a, b) => b.length - a.length);

/** The word as it appears after tokenizing: lower case, trimmed plural. */
function stems(words: string): Set<string> {
  // "package" and "packages" both come out of tokenizing, as "package" and "packag".
  return new Set(words.split(" ").flatMap((word) => [trimPlural(word), trimPlural(`${word}s`)]));
}

/** Words that never change which food an ingredient is: how it is cut, how big it is, how fresh, how it is served. */
const NEUTRAL_WORDS = stems(
  "boiling lukewarm iced stick stalk sprig head ripe good quality organic extra virgin freshly free range standard " +
    "pure real natural homemade bought bunch handful piece slice wedge raw uncooked all purpose skinless boneless " +
    "squeezed juiced big sized size jumbo giant tiny little average each ea strip package packet pack quart pint " +
    "gallon dl qt cm scoop slab rib floret shredded crumbled beaten scalded coarsely slivered flaked crushed chilled firmly shelled unshelled",
);
/** Words for a food's form. They are harmless only when the food itself is already in that form. */
const GROUND_WORDS = stems("ground powder powdered");
const DRIED_WORDS = stems("dried dry");
/** Foods that cook and bake the same whether whole or ground, so "ground almonds" is still almonds. */
const GROUND_SAME_GROUPS = new Set(["Nut and Seed Products"]);
/** Nut and seed products that are something made from the nut, not the nut. */
const NOT_THE_NUT_ITSELF = new Set(["milk", "oil", "butter", "cream", "paste", "flour"]);
/** A food's description often goes on to name what it was made with; those later words are not the food. */
const DESCRIPTION_CUTS = new Set(["with", "without", "made", "prepared", "packed", "from", "using", "containing"]);
/** Words that do not make a vague name specific: "shredded cheese" and "ground meat" still name no one food. */
const NAMING_FILLER = new Set([...NEUTRAL_WORDS, ...GROUND_WORDS, ...DRIED_WORDS, "cooked"]);
/** What an alias's own harmless extra words are, such as "white" for sugar. */
const ALIAS_VARIANT_STEMS = new Map(
  Object.entries(ALIAS_VARIANTS).map(([key, words]) => [key, stems(words.join(" "))]),
);
/** Words for a food that has been cooked, which only suit an ingredient that asks for cooked food. */
const COOKED_WORDS = stems("cooked boiled roasted baked fried broiled grilled braised stewed");
/** Words that mean a food is dried or dehydrated, which only suits an ingredient that asks for it. */
const DRIED_FORM_WORDS = stems("dried dehydrated powder powdered dry instant freeze");

/**
 * True when `word` is the token itself or its singular or plural, so "lamb" does not match "lambsquarters" or
 * "pea" "peanut". Tokens have a plural ending trimmed ("sausages" -> "sausag", "anchovies" -> "anchovi").
 */
function wordMatches(word: string, token: string): boolean {
  if (!word.startsWith(token)) return false;
  // A very short word ("us") is not a stem of anything: "uses" is a different word.
  if (token.length < 3) return word === token;
  const rest = word.slice(token.length);
  return rest === "" || rest === "s" || rest === "es" || rest === "e" || rest === "y";
}

/**
 * True when a word for the form of a food ("ground", "dried") does not stop `food` from being the right one.
 * "Ground" and "dried" suit a spice that is already ground or dried, but not a fresh root or herb ("dried thyme" is
 * not "Thyme, fresh"); ground nuts are still nuts. Milk is not "powdered milk", so that stays a different food.
 */
function formIsHarmless(word: string, food: Food): boolean {
  const isGround = GROUND_WORDS.has(word);
  if (!isGround && !DRIED_WORDS.has(word)) return false;
  const alreadyInThatForm = food.words.some((foodWord) => wordMatches(foodWord, word));
  const isDriedSpice = food.group === "Spices and Herbs" && !/\b(raw|fresh)\b/i.test(food.name);
  const isGroundNut =
    word === "ground" && GROUND_SAME_GROUPS.has(food.group) && !food.words.some((w) => NOT_THE_NUT_ITSELF.has(w));
  return alreadyInThatForm || isDriedSpice || isGroundNut;
}

/** Two foods alike enough in calories and macros that either one gives about the same numbers. */
function similarNutrition(a: Food, b: Food): boolean {
  return [N.kcal, N.protein, N.carbs, N.fat].every((index) => {
    const x = a.n[index] ?? 0;
    const y = b.n[index] ?? 0;
    return Math.abs(x - y) <= Math.max(0.2 * Math.max(x, y), index === N.kcal ? 20 : 2.5);
  });
}

/** "butter or margarine" -> ["butter", "margarine"]. A name with no alternative comes back as one part. */
function splitAlternatives(ingredientName: string): string[] {
  return normalizeText(ingredientName)
    .split(/\s+or\s+|\s+\/\s+|(?<=[a-z])\/(?=[a-z])/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Brand-name products are written in capitals ("CAMPBELL'S Cream of Onion Soup"). */
function isBrandName(name: string): boolean {
  return /[A-Z]{3,}/.test(name);
}

/** Words that show a USDA "pepper" is a hot chile, so "chile pepper" never lands on black pepper or a bell pepper. */
const HOT_PEPPER_WORDS = new Set([
  "hot",
  "chili",
  "chile",
  "serrano",
  "jalapeno",
  "cayenne",
  "anaheim",
  "poblano",
  "pasilla",
]);
/** Spellings of "chile" after plural-trimming ("chiles" becomes "chil"). */
const CHILE_SPELLINGS = new Set(["chil", "chile", "chili", "chilli", "chilly"]);

/** A search's words as the food search reads them: lower case, plurals trimmed, filler words ("fresh", "large") left out. */
export function tokenize(text: string): string[] {
  return normalizeText(text)
    .split(/[^a-z0-9%]+/)
    .filter((word) => word && !IGNORED_WORDS.has(word))
    .map(trimPlural);
}

/** The vague names, in the same trimmed form an ingredient's words get ("vegetables" -> "vegetabl"). */
const AMBIGUOUS_STEMS = new Set([...AMBIGUOUS_NAMES, ...DESCRIBING_WORDS].map((name) => tokenize(name).join(" ")));

/**
 * A short starting search for an ingredient: "minced red onion or thinly sliced green onion"
 * becomes "red onion". Only the first of several alternatives is kept, without preparation words.
 */
export function suggestFoodQuery(ingredientName: string): string {
  const firstAlternative = normalizeText(ingredientName).split(/\bor\b|\band\b|[,;]/)[0] ?? "";
  const words = tokenize(firstAlternative).join(" ");
  return words || normalizeText(ingredientName).trim();
}

export class FoodDb {
  readonly foods: Food[];
  private readonly byId = new Map<number, Food>();
  /** Automatic matches already worked out. The food list never changes, so an answer stays valid. */
  private readonly matches = new Map<string, Food | null>();

  constructor(raw: RawFoods) {
    this.foods = raw.foods.map(([id, name, group, n, portions]) => {
      const words = name
        .toLowerCase()
        .split(/[^a-z0-9%]+/)
        .filter(Boolean);
      const cut = words.findIndex((word, index) => index > 0 && DESCRIPTION_CUTS.has(word));
      const food: Food = {
        id,
        name,
        group: raw.groups[group] ?? "",
        n,
        portions,
        words,
        main: cut < 0 ? words : words.slice(0, cut),
      };
      this.byId.set(id, food);
      return food;
    });
  }

  /**
   * Foods that contain every word of the query, best first. The automatic match passes `strict`, which wants
   * whole words only and never picks a brand-name product or a restaurant dish; the "pick a food" box does not.
   */
  search(query: string, limit = 25, strict = false): Food[] {
    // Harmless words ("shredded", "uncooked", "florets") are not needed for a food to be the right one.
    const tokens = tokenize(query).filter((token) => !(strict && NEUTRAL_WORDS.has(token)));
    if (!tokens.length) return [];
    const preferredId = FOOD_ALIASES[query.toLowerCase().trim()] ?? FOOD_ALIASES[tokens.join(" ")];
    const asksForDried = tokens.some((token) => DRIED_FORM_WORDS.has(token));
    const asksForCooked = tokens.some((token) => COOKED_WORDS.has(token));
    const scored: [number, Food][] = [];
    for (const food of this.foods) {
      if (
        strict &&
        (isBrandName(food.name) || PREPARED_FOOD_GROUPS.has(food.group) || food.words.includes("industrial"))
      ) {
        continue;
      }
      let startsWithFirst = false;
      let matchesAll = true;
      let matchedWords = 0;
      for (const token of tokens) {
        // A spice listed as "ground cardamom" is the food "Spices, cardamom", whether or not its name says ground.
        if (strict && formIsHarmless(token, food)) continue;
        // USDA calls chiles "peppers"; a chile is never one of the sweet ones.
        const alternative =
          CHILE_SPELLINGS.has(token) && food.words.some((word) => HOT_PEPPER_WORDS.has(word)) ? "pepper" : null;
        const matches = (word: string) =>
          strict
            ? wordMatches(word, token) || (alternative !== null && wordMatches(word, alternative))
            : word.startsWith(token) || (alternative !== null && word.startsWith(alternative));
        const at = (strict ? food.main : food.words).findIndex(matches);
        matchedWords += at < 0 ? 0 : 1;
        if (at < 0) {
          matchesAll = false;
          break;
        }
        if (at === 0) startsWithFirst = true;
      }
      // A food that matched only because every word was excused (a bare "dried") is not a match at all.
      if (!matchesAll || matchedWords === 0) continue;
      let score = 0;
      if (food.id === preferredId) score += 1000;
      if (startsWithFirst) score += 25;
      if (PREPARED_FOOD_GROUPS.has(food.group)) score -= 40;
      if (isBrandName(food.name)) score -= 30;
      if (food.words.includes("raw")) score += 6;
      // "buttermilk" means the liquid, not the dried powder, unless the ingredient says dried or powdered.
      if (!asksForDried && food.words.some((word) => DRIED_FORM_WORDS.has(trimPlural(word)))) score -= 30;
      // Ingredient amounts are for the food as bought, so "couscous" is the dry grain, not the cooked dish.
      if (!asksForCooked && food.words.some((word) => COOKED_WORDS.has(word))) score -= 15;
      score -= food.words.length * 2;
      scored.push([score, food]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    return scored.slice(0, limit).map(([, food]) => food);
  }

  get(id: number): Food | null {
    return this.byId.get(id) ?? null;
  }

  /**
   * Search for the "pick a food" box. Foods containing every word come first; if there are few,
   * it adds foods containing any one word (longest word first), and brand-name products go last.
   * That is fine here because a person chooses from the list; it is never used for the automatic match.
   */
  searchLoosely(query: string, limit = 12): Food[] {
    const found = this.search(query, limit);
    const seen = new Set(found.map((food) => food.id));
    const tokens = tokenize(query);
    if (found.length < limit && tokens.length > 1) {
      for (const token of tokens.sort((a, b) => b.length - a.length)) {
        for (const food of this.search(token, limit)) {
          if (!seen.has(food.id)) {
            seen.add(food.id);
            found.push(food);
          }
        }
      }
    }
    return [
      ...found.filter((food) => !isBrandName(food.name)),
      ...found.filter((food) => isBrandName(food.name)),
    ].slice(0, limit);
  }

  /** Finds the best food for an ingredient name, or null when nothing fits. */
  match(ingredientName: string): Food | null {
    const known = this.matches.get(ingredientName);
    if (known !== undefined) return known;
    const found = this.findMatch(ingredientName);
    this.matches.set(ingredientName, found);
    return found;
  }

  /**
   * An ingredient written as "A or B" gets a food only when every alternative that is a known food gives about
   * the same numbers (butter or margarine); otherwise it is left for the person to pick.
   */
  private findMatch(ingredientName: string): Food | null {
    const parts = splitAlternatives(ingredientName);
    if (parts.length <= 1) return this.matchOne(ingredientName);
    const foods = parts.map((part) => this.matchOne(part)).filter((food): food is Food => food !== null);
    const first = foods[0];
    return first && foods.every((food) => food.id === first.id || similarNutrition(first, food)) ? first : null;
  }

  private matchOne(ingredientName: string): Food | null {
    const namingWords = tokenize(ingredientName).filter((word) => !NAMING_FILLER.has(word));
    if (!namingWords.length || AMBIGUOUS_STEMS.has(namingWords.join(" "))) return null;
    const padded = ` ${normalizeText(ingredientName)
      .replace(/[^a-z\- ]/g, " ")
      .replace(/\s+/g, " ")
      .trim()} `;
    return this.matchByAlias(padded) ?? this.search(ingredientName, 1, true)[0] ?? null;
  }

  /**
   * A common food name ("tomato") stands for the ingredient only when the other words in the name are harmless.
   * "Tomato paste" and "cooked rice" are different foods, so they are searched by all of their words instead.
   */
  private matchByAlias(padded: string): Food | null {
    for (const key of ALIAS_KEYS) {
      const rest = padded.includes(` ${key} `)
        ? padded.replace(` ${key} `, " ")
        : padded.includes(` ${key}s `)
          ? padded.replace(` ${key}s `, " ")
          : null;
      const food = rest === null ? null : this.byId.get(FOOD_ALIASES[key] as number);
      if (food && tokenize(rest ?? "").every((word) => this.isHarmlessNextTo(word, key, food))) return food;
    }
    return null;
  }

  private isHarmlessNextTo(word: string, key: string, food: Food): boolean {
    return NEUTRAL_WORDS.has(word) || Boolean(ALIAS_VARIANT_STEMS.get(key)?.has(word)) || formIsHarmless(word, food);
  }
}

/** Grams per millilitre, from the food's cup/tbsp/tsp portion. Falls back to water (1.0). */
function density(food: Food): { gramsPerMl: number; estimated: boolean } {
  for (const [amount, description, grams] of food.portions) {
    const unit = VOLUME_PORTION.exec(description)?.[1]?.toLowerCase();
    if (unit) return { gramsPerMl: grams / (amount * (VOLUME_ML[unit] as number)), estimated: false };
  }
  return { gramsPerMl: 1, estimated: true };
}

/** Grams in one "each" of a food, e.g. one medium onion or one clove of garlic. */
function gramsPerEach(food: Food, unit: string, description: string): number | null {
  const eachPortions = food.portions.filter(
    ([, text]) => !/^(cup|tbsp|tablespoon|tsp|teaspoon|fl oz|oz|lb|liter|quart|pint|dash|package|nlea)/i.test(text),
  );
  const size = /\b(large|small|medium|jumbo)\b/.exec(description.toLowerCase())?.[1];
  const wanted =
    unit === "clove"
      ? ["clove"]
      : unit === "slice"
        ? ["slice"]
        : [
            ...(size ? [size] : []),
            "medium",
            "large",
            "whole",
            "piece",
            "fruit",
            "item",
            "each",
            "breast",
            "container",
            "can",
            "slice",
            "clove",
          ];
  for (const word of wanted) {
    const portion = eachPortions.find(([, text]) => text.toLowerCase().startsWith(word));
    if (portion) return portion[2] / portion[0];
  }
  const first = eachPortions[0];
  return first ? first[2] / first[0] : null;
}

export interface Grams {
  grams: number;
  /** True when the conversion had to assume the food weighs the same as water. */
  estimated: boolean;
}

/** Weight of an ingredient's amount, or null when the unit cannot be converted for that food. */
export function gramsFor(ingredient: Ingredient, food: Food): Grams | null {
  if (ingredient.qty <= 0) return null;
  const unit = UNITS[ingredient.unit];
  switch (unit.kind) {
    case "weight":
    case "pinch":
      return { grams: ingredient.qty * unit.factor, estimated: false };
    case "volume": {
      const { gramsPerMl, estimated } = density(food);
      return { grams: ingredient.qty * unit.factor * gramsPerMl, estimated };
    }
    case "count": {
      const each = gramsPerEach(food, ingredient.unit, `${ingredient.name} ${ingredient.note}`);
      return each === null ? null : { grams: ingredient.qty * each, estimated: false };
    }
  }
}

/**
 * The reverse of gramsFor: how much of an ingredient's unit a weight in grams comes to. Returns null
 * when the unit cannot be converted for that food (for example "1 can" of something with no can size).
 */
export function amountFromGrams(
  source: { unit: Ingredient["unit"]; name: string; note: string },
  food: Food,
  grams: number,
): number | null {
  const unit = UNITS[source.unit];
  switch (unit.kind) {
    case "weight":
    case "pinch":
      return grams / unit.factor;
    case "volume":
      return grams / (unit.factor * density(food).gramsPerMl);
    case "count": {
      const each = gramsPerEach(food, source.unit, `${source.name} ${source.note}`);
      return each === null ? null : grams / each;
    }
  }
}

export interface IngredientLine {
  ingredient: Ingredient;
  food: Food | null;
  grams: number | null;
  /** True when the user picked the food, false when the app matched it from the name. */
  chosenByUser: boolean;
  /**
   * Why the ingredient is missing from the totals, or null when it was counted.
   * "to-taste" is a missing amount that does not matter ("salt, to taste", "optional garnish"),
   * so it is left out without counting as missing data.
   */
  skipped: "to-taste" | "no-amount" | "no-food" | "cannot-convert" | null;
}

/** Words that mark an ingredient with no amount as negligible rather than missing. */
export const NEGLIGIBLE_WITHOUT_AMOUNT =
  /\b(to taste|as needed|as required|to serve|for serving|for garnish|garnish|optional|for dusting|for greasing|for frying)\b/i;

export interface NutritionResult {
  /** Totals for the whole recipe, in the order of `N`. */
  totals: number[];
  lines: IngredientLine[];
  counted: number;
  estimated: boolean;
}

/** What a screen can know about a recipe's nutrition: still loading the food data, failed to load it, or ready. */
export type NutritionState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; result: NutritionResult };

export function computeNutrition(recipe: Recipe, db: FoodDb): NutritionResult {
  const totals = new Array<number>(NUTRIENT_COUNT).fill(0);
  let estimated = false;
  let counted = 0;
  const lines = recipe.ingredients.map((ingredient): IngredientLine => {
    const chosen = ingredient.foodId === undefined ? null : db.get(ingredient.foodId);
    const food = chosen ?? db.match(ingredient.name);
    const chosenByUser = chosen !== null;
    if (ingredient.qty <= 0) {
      const negligible = NEGLIGIBLE_WITHOUT_AMOUNT.test(`${ingredient.name} ${ingredient.note}`);
      return { ingredient, food, grams: null, chosenByUser, skipped: negligible ? "to-taste" : "no-amount" };
    }
    if (!food) return { ingredient, food: null, grams: null, chosenByUser, skipped: "no-food" };
    const result = gramsFor(ingredient, food);
    if (!result) return { ingredient, food, grams: null, chosenByUser, skipped: "cannot-convert" };
    if (result.estimated) estimated = true;
    food.n.forEach((per100g, i) => {
      totals[i] = (totals[i] ?? 0) + (per100g * result.grams) / 100;
    });
    counted += 1;
    return { ingredient, food, grams: result.grams, chosenByUser, skipped: null };
  });
  return { totals, lines, counted, estimated };
}

export function perServing(totals: number[], servings: number): number[] {
  return totals.map((total) => total / Math.max(servings, 1));
}

/** Sorting and filtering the person's saved recipes on My recipes. */
import { usableMinutes } from "./cookTime";
import type { FoodDb } from "./nutrition";
import { rankByPantry } from "./pantry";
import type { AppData, Recipe } from "./types";

/** The ways to sort, in the order they are offered. */
export const SORTS = [
  { key: "added", label: "Recently added" },
  { key: "rating", label: "Highest rated" },
  { key: "cooked", label: "Recently cooked" },
  { key: "quickest", label: "Quickest" },
  { key: "name", label: "A–Z" },
] as const;
export type SortKey = (typeof SORTS)[number]["key"];

export const FILTERS = [
  { key: "under30", label: "Under 30 min" },
  { key: "inPantry", label: "Everything in my pantry" },
] as const;
export type FilterKey = (typeof FILTERS)[number]["key"];

export type BrowseChoices = { sort: SortKey } & Record<FilterKey, boolean>;

/** Newest first with nothing hidden, so no recipe ever seems to be missing when the app is opened. */
export const DEFAULT_BROWSE: BrowseChoices = { sort: "added", under30: false, inPantry: false };

/** A recipe counts as quick when its steps add up to less than this many minutes. */
const QUICK_MINUTES = 30;

export interface BrowseInput {
  /** The recipes to show, in the order they were saved (the oldest first). */
  recipes: Recipe[];
  choices: BrowseChoices;
  log: AppData["log"];
  pantry: AppData["pantry"];
  /** The nutrition data, to compare amounts with the pantry; without it, having some of a food counts as enough. */
  foods: FoodDb | null;
}

export interface BrowseResult {
  recipes: Recipe[];
  /** How many recipes the filters left out. */
  hidden: number;
  /** How many of those were left out only because their steps don't give enough times to tell how long they take. */
  unknownTime: number;
}

/** When each recipe was last eaten, as a number that is higher for later meals. */
function lastEaten(log: AppData["log"]): Map<string, number> {
  const byDay = [...log].sort((a, b) => a.date.localeCompare(b.date));
  return new Map(byDay.map((entry, index) => [entry.recipeId, index]));
}

/** Sorts recipes given newest first; recipes that come out equal stay in that order. */
function sortRecipes(newestFirst: Recipe[], sort: SortKey, log: AppData["log"]): Recipe[] {
  switch (sort) {
    case "added":
      return newestFirst;
    case "rating":
      return [...newestFirst].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    case "cooked": {
      const eaten = lastEaten(log);
      return [...newestFirst].sort((a, b) => (eaten.get(b.id) ?? -1) - (eaten.get(a.id) ?? -1));
    }
    case "quickest": {
      const minutes = (recipe: Recipe) => usableMinutes(recipe) ?? Number.MAX_SAFE_INTEGER;
      return [...newestFirst].sort((a, b) => minutes(a) - minutes(b));
    }
    case "name":
      return [...newestFirst].sort((a, b) => a.title.localeCompare(b.title));
  }
}

/** The recipes the pantry has everything for. One that lists no ingredients to check isn't claimed to be. */
function makeable(input: BrowseInput): Set<string> {
  const { pantry, foods } = input;
  const matches = rankByPantry(input.recipes, pantry.items, { assumeBasics: pantry.assumeBasics, query: "", foods });
  return new Set(
    matches.filter((match) => !match.missing.length && !match.short.length).map((match) => match.recipe.id),
  );
}

export function browseRecipes(input: BrowseInput): BrowseResult {
  const { choices } = input;
  const canMake = choices.inPantry ? makeable(input) : null;
  const fitsPantry = input.recipes.filter((recipe) => !canMake || canMake.has(recipe.id));
  const fits = choices.under30
    ? fitsPantry.filter((recipe) => (usableMinutes(recipe) ?? QUICK_MINUTES) < QUICK_MINUTES)
    : fitsPantry;
  return {
    recipes: sortRecipes([...fits].reverse(), choices.sort, input.log),
    hidden: input.recipes.length - fits.length,
    unknownTime: choices.under30 ? fitsPantry.filter((recipe) => usableMinutes(recipe) === null).length : 0,
  };
}

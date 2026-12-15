import { type AllergenFacts, hasAnyAllergen } from "./allergens";
import { coursesOf } from "./courses";
import { cuisineOf } from "./cuisines";
import { dislikedIn } from "./dislikes";
import { type Macro, type MacroLevel, type MacroShares, macroLevel } from "./macros";
import { searchByTitle } from "./titleSearch";
import type { Course, Diet, Profile, Recipe } from "./types";

/**
 * The filters chosen on the search screen. Within cuisines or courses any one choice will do (Indian or Thai);
 * every chosen diet and nutrient level must hold (vegan and gluten-free, high protein and low carb); and each kind of
 * filter narrows the others.
 */
export interface SearchFilters {
  diets: Diet[];
  courses: Course[];
  cuisines: string[];
  /** The most ingredients a recipe may list, or null for any number. */
  maxIngredients: number | null;
  /** The level chosen for each macronutrient; one left out may be anything. */
  macros: Partial<Record<Macro, MacroLevel>>;
  /**
   * "Uses what I have": only recipes that use something in the pantry, ranked by how little is missing. The search
   * screen does the ranking, since it needs the pantry and the nutrition data; it does not change which recipes fit.
   */
  usePantry: boolean;
}

/** The choices offered for the number of ingredients. */
export const INGREDIENT_LIMITS = [5, 8, 12] as const;

export function noFilters(): SearchFilters {
  return { diets: [], courses: [], cuisines: [], maxIngredients: null, macros: {}, usePantry: false };
}

/** How many filters are chosen, for the "Filters (3)" button. */
export function filterCount(filters: SearchFilters): number {
  return (
    filters.diets.length +
    filters.courses.length +
    filters.cuisines.length +
    (filters.maxIngredients === null ? 0 : 1) +
    Object.keys(filters.macros).length +
    (filters.usePantry ? 1 : 0)
  );
}

/** The list with the value added, or taken out if it was already there. */
export function toggled<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/**
 * What was worked out ahead of time about each recipe, by id: the diets it was checked to fit, and its share of
 * calories from protein, carbs and fat. A recipe that is not listed fits no diet and has no known shares.
 */
export interface RecipeFacts {
  diets: ReadonlyMap<string, readonly Diet[]>;
  macros: ReadonlyMap<string, MacroShares>;
  /** The allergens each recipe contains or may contain. A recipe that is not listed has none the app found. */
  allergens: ReadonlyMap<string, AllergenFacts>;
}

/** True when the recipe fits every chosen filter. Anything its source does not say counts as not fitting. */
export function fitsFilters(recipe: Recipe, filters: SearchFilters, facts: RecipeFacts): boolean {
  if (filters.maxIngredients !== null && recipe.ingredients.length > filters.maxIngredients) return false;
  if (filters.cuisines.length && !filters.cuisines.includes(cuisineOf(recipe) ?? "")) return false;
  if (filters.courses.length && !coursesOf(recipe).some((course) => filters.courses.includes(course))) return false;
  if (filters.diets.length) {
    const fits = facts.diets.get(recipe.id) ?? [];
    if (!filters.diets.every((diet) => fits.includes(diet))) return false;
  }
  const levels = Object.entries(filters.macros) as [Macro, MacroLevel][];
  if (levels.length) {
    const shares = facts.macros.get(recipe.id);
    if (!shares || !levels.every(([macro, level]) => macroLevel(macro, shares[macro]) === level)) return false;
  }
  return true;
}

export interface CuisineOption {
  name: string;
  /** How many recipes have this cuisine, so the most common can be offered first. */
  count: number;
}

/** Every cuisine the recipes name, most recipes first. */
export function cuisineOptions(recipes: readonly Recipe[]): CuisineOption[] {
  const counts = new Map<string, number>();
  for (const recipe of recipes) {
    const cuisine = cuisineOf(recipe);
    if (cuisine) counts.set(cuisine, (counts.get(cuisine) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "en"));
}

/**
 * The recipes that fit the filters and, when words were typed, have every word in their title. With words, each
 * collection's closest titles come first and the collections keep their order (TheMealDB's first, as it has a
 * photo for every recipe). With filters alone, recipes with a photo come first, then by title. With `close` set,
 * slightly misspelled words count too (the search uses this only when the exact spelling finds nothing).
 */
export function findRecipes(
  collections: readonly (readonly Recipe[])[],
  query: string,
  filters: SearchFilters,
  facts: RecipeFacts,
  options: { close?: boolean } = {},
): Recipe[] {
  const fitting = collections.map((recipes) => recipes.filter((recipe) => fitsFilters(recipe, filters, facts)));
  if (query.trim()) {
    return fitting.flatMap(
      (recipes) => searchByTitle(recipes, query, Number.POSITIVE_INFINITY, { close: options.close }).matches,
    );
  }
  return fitting
    .flat()
    .sort((a, b) => Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl)) || a.title.localeCompare(b.title, "en"));
}

/** True when the profile has anything that changes a search. */
export function profileIsSet(profile: Profile): boolean {
  return (
    profile.diets.length + profile.allergies.length + profile.favoriteCuisines.length + profile.dislikes.length > 0
  );
}

/** The chosen filters with the profile's diets added, so both must hold. */
export function filtersWithProfile(filters: SearchFilters, profile: Profile): SearchFilters {
  return { ...filters, diets: [...new Set([...filters.diets, ...profile.diets])] };
}

/**
 * The results as the profile shapes them: recipes that contain or may contain one of the person's allergens, and
 * recipes that use a food they don't like, are taken out (and counted, so the page can say so), and recipes from a
 * favorite cuisine move to the front, each group keeping its order.
 */
export function applyProfile(
  recipes: readonly Recipe[],
  profile: Profile,
  facts: RecipeFacts,
): { recipes: Recipe[]; hiddenForAllergies: number; hiddenForDislikes: number } {
  const safe = recipes.filter((recipe) => {
    const found = facts.allergens.get(recipe.id);
    return !found || !hasAnyAllergen(found, profile.allergies);
  });
  const allowed = safe.filter((recipe) => !dislikedIn(recipe.ingredients, profile.dislikes).length);
  const isFavorite = (recipe: Recipe) => profile.favoriteCuisines.includes(cuisineOf(recipe) ?? "");
  return {
    recipes: [...allowed.filter(isFavorite), ...allowed.filter((recipe) => !isFavorite(recipe))],
    hiddenForAllergies: recipes.length - safe.length,
    hiddenForDislikes: safe.length - allowed.length,
  };
}

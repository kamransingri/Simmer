/**
 * Diets and allergens for the person's saved recipes. The facts bundled with the app cover only the two recipe
 * collections, as they were downloaded: not recipes the person wrote or pasted, nor changes they made to a saved copy.
 */
import { ALLERGENS, type AllergenFacts, allergenFacts } from "./allergens";
import { dietsOfRecipe } from "./diet";
import type { FoodDb } from "./nutrition";
import type { RecipeFacts } from "./searchFilters";
import type { Diet, Recipe } from "./types";

/** Until a recipe can be checked it may contain anything, so it is left out rather than taken as fine. */
const NOT_CHECKED: AllergenFacts = { contains: [], mayContain: ALLERGENS.map((allergen) => allergen.key) };

/** What was worked out for each recipe. Recipes are replaced, never edited, when they change. */
const checked = new WeakMap<Recipe, { foods: FoodDb; diets: Diet[]; allergens: AllergenFacts }>();

function factsOf(recipe: Recipe, foods: FoodDb) {
  let known = checked.get(recipe);
  if (known?.foods !== foods) {
    known = { foods, diets: dietsOfRecipe(recipe, foods), allergens: allergenFacts(recipe, foods) };
    checked.set(recipe, known);
  }
  return known;
}

let latest: { key: [RecipeFacts, readonly Recipe[], FoodDb | null]; facts: RecipeFacts } | null = null;

/** The bundled facts, with each saved recipe judged by its own ingredients. `foods` is null while it is loading. */
export function withSavedFacts(bundled: RecipeFacts, saved: readonly Recipe[], foods: FoodDb | null): RecipeFacts {
  if (!saved.length) return bundled;
  const key: [RecipeFacts, readonly Recipe[], FoodDb | null] = [bundled, saved, foods];
  // The same answer for the same question, so screens can tell that nothing changed.
  if (latest?.key.every((part, index) => part === key[index])) return latest.facts;
  const diets = new Map(bundled.diets);
  const allergens = new Map(bundled.allergens);
  for (const recipe of saved) {
    const own = foods ? factsOf(recipe, foods) : { diets: [], allergens: NOT_CHECKED };
    diets.set(recipe.id, own.diets);
    allergens.set(recipe.id, own.allergens);
  }
  latest = { key, facts: { ...bundled, diets, allergens } };
  return latest.facts;
}

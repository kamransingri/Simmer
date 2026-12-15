/** Helpers for tests only. */
import { FoodDb, type RawFoods } from "./nutrition";
import type { Ingredient, PantryItem, Recipe } from "./types";

/** Returns the value, or fails the test with a clear message when it is missing. */
export function present<Value>(value: Value | null | undefined, what = "value"): Value {
  if (value === null || value === undefined) throw new Error(`Expected a ${what}, but it was missing`);
  return value;
}

/** A three-food nutrition table, enough to calculate real numbers in tests. */
export function tinyFoodDb(): FoodDb {
  const raw: RawFoods = {
    groups: ["Dairy and Egg Products", "Cereal Grains and Pasta", "Spices and Herbs"],
    foods: [
      [1123, "Egg, whole, raw, fresh", 0, [143, 12.6, 0.7, 9.5, 0, 0.4, 142, 138, 56, 1.8, 0, 160], [[1, "large", 50]]],
      [20120, "Pasta, dry, enriched", 1, [371, 13, 74.7, 1.5, 3.2, 2.7, 6, 223, 21, 3.3, 0, 0], [[1, "cup", 105]]],
      [2047, "Salt, table", 2, [0, 0, 0, 0, 0, 0, 38758, 8, 24, 0.3, 0, 0], [[1, "tsp", 6]]],
    ],
  };
  return new FoodDb(raw);
}

export function ingredient(name: string, qty = 1, unit: Ingredient["unit"] = "", note = ""): Ingredient {
  return { name, qty, unit, note };
}

export function makeRecipe(title: string, ingredients: Ingredient[], extra: Partial<Recipe> = {}): Recipe {
  return { id: `own-${title}`, title, servings: 4, ingredients, steps: [], source: "own", ...extra };
}

/** Pantry items with no amounts, from their names. */
export function stockOf(names: string[]): PantryItem[] {
  return names.map((name) => ({ name }));
}

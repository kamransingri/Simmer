import type { FoodDb } from "./nutrition";
import { matchPantry, recipeGaps } from "./pantry";
import { servingsKnown } from "./servings";
import { newId } from "./state";
import { addAmounts, stockKey } from "./stock";
import { round } from "./text";
import type { AppData, Ingredient, Pantry, PantryItem, PlannedMeal, Recipe, ShoppingItem } from "./types";
import type { Amount } from "./unitSystem";

export const MAX_SHOPPING_ITEMS = 200;

/** A food to add to the list, before it has an id: its name, optional amount, and the recipe it is for. */
export type NewShoppingItem = PantryItem & { forRecipe?: string };

/** An amount as a tidy number: 0.30000000000000004 becomes 0.3. */
const tidy = (qty: number) => round(qty, qty >= 10 ? 1 : 3);

/**
 * What to buy to make a recipe at `factor` times its amounts with what is in the pantry: each ingredient the pantry
 * has none of, at the recipe's amount, and each it has too little of, for just the difference. An ingredient with no
 * amount ("salt, to taste") is never on it, and neither is anything the person always has.
 */
export function missingForRecipe(
  recipe: Recipe,
  factor: number,
  pantry: Pantry,
  foods: FoodDb | null,
): NewShoppingItem[] {
  const scaled = { ...recipe, ingredients: recipe.ingredients.map((item) => ({ ...item, qty: item.qty * factor })) };
  const { missing, short } = recipeGaps(scaled, pantry.items, { assumeBasics: pantry.assumeBasics, foods });
  const forRecipe = recipe.title;
  return [
    ...missing.map(
      (ingredient): NewShoppingItem =>
        ingredient.qty > 0
          ? { name: ingredient.name, qty: tidy(ingredient.qty), unit: ingredient.unit, forRecipe }
          : { name: ingredient.name, forRecipe },
    ),
    ...short.map(
      ({ ingredient, haveQty }): NewShoppingItem => ({
        name: ingredient.name,
        qty: tidy(ingredient.qty - haveQty),
        unit: ingredient.unit,
        forRecipe,
      }),
    ),
  ];
}

/** What tells one line of a week's shopping from another: the food, and its unit. */
export const shoppingKey = (item: Pick<PantryItem, "name" | "unit">): string =>
  `${stockKey(item.name)}|${item.unit ?? ""}`;

/** What a week of planned meals needs: what to buy, what is at home, and how sure the amounts are. */
export interface PlansShopping {
  items: NewShoppingItem[];
  /** The ingredients the pantry already covers. */
  have: string[];
  meals: number;
  /** Meals counted at the whole recipe's amounts, because it doesn't say how many it serves. */
  wholeRecipes: string[];
  /** Meals left out because their recipe is gone. */
  skipped: string[];
}

/** One food's lines with more of it added: onto the line it can be added up with, else on a line of its own. */
function withIngredient(lines: Ingredient[], more: Ingredient, foods: FoodDb | null): Ingredient[] {
  if (more.qty <= 0) return lines.length ? lines : [more];
  const measured = lines.filter((line) => line.qty > 0);
  for (const [index, line] of measured.entries()) {
    const sum = addAmounts(line.name, line, more, foods);
    if (sum) return measured.map((other, at) => (at === index ? { ...line, ...sum } : other));
  }
  return [...measured, more];
}

/**
 * What to buy for several planned meals together, each at its planned servings. The same ingredient in several
 * meals is added up first and compared with the pantry once, so three eggs at home do not count as enough for two
 * meals that need two each. A recipe that does not state its servings can't be scaled, so the whole recipe is counted
 * and the meal is named; one that is no longer saved is left out and named. Every item is listed for `label` ("Meals for Nov 11 – 17").
 */
export function missingForPlans(
  plans: PlannedMeal[],
  recipes: Recipe[],
  pantry: Pantry,
  foods: FoodDb | null,
  label: string,
): PlansShopping {
  const needed = new Map<string, Ingredient[]>();
  const skipped: string[] = [];
  const wholeRecipes: string[] = [];
  let meals = 0;
  for (const plan of plans) {
    const recipe = recipes.find((candidate) => candidate.id === plan.recipeId);
    if (!recipe) {
      skipped.push(`${plan.title} (no longer in My recipes)`);
      continue;
    }
    if (!servingsKnown(recipe)) wholeRecipes.push(plan.title);
    meals += 1;
    const factor = servingsKnown(recipe) ? plan.servings / recipe.servings : 1;
    for (const ingredient of recipe.ingredients) {
      const key = stockKey(ingredient.name);
      const lines = needed.get(key) ?? [];
      needed.set(key, withIngredient(lines, { ...ingredient, qty: ingredient.qty * factor }, foods));
    }
  }
  const week: Recipe = {
    id: "plans",
    title: label,
    servings: 1,
    ingredients: [...needed.values()].flat(),
    steps: [],
    source: "own",
  };
  const { covered } = matchPantry(week, pantry.items, { assumeBasics: pantry.assumeBasics, foods });
  const have = [...new Map(covered.map((ingredient) => [stockKey(ingredient.name), ingredient.name])).values()];
  return { items: missingForRecipe(week, 1, pantry, foods), have, meals, wholeRecipes, skipped };
}

/** True when items listed for `label` are still waiting to be bought, so adding that week again would double them. */
export function weekAlreadyOnList(shopping: ShoppingItem[], label: string): boolean {
  return shopping.some((item) => !item.done && item.forRecipe === label);
}

/** Two amounts of the same food together, or null when it isn't known how they add up. */
function together(kept: PantryItem, more: PantryItem, foods: FoodDb | null): Pick<PantryItem, "qty" | "unit"> | null {
  if (kept.qty === undefined) return more.qty === undefined ? {} : { qty: more.qty, unit: more.unit ?? "" };
  if (more.qty === undefined) return { qty: kept.qty, unit: kept.unit ?? "" };
  const amounts = [kept, more].map(({ qty = 0, unit = "" }) => ({ qty, unit })) as [Amount, Amount];
  const sum = addAmounts(kept.name, ...amounts, foods);
  return sum && { qty: tidy(sum.qty), unit: sum.unit };
}

/**
 * Adds foods to the shopping list. A food already waiting to be bought (ignoring capitals) is not listed twice: its
 * amounts are added up. Only when it isn't known how they add up ("2 cans" and "300 g") does each keep its own line,
 * so nothing needed is lost. A food already ticked off is listed again, since more is needed.
 */
export function addToShopping(
  data: AppData,
  items: NewShoppingItem[],
  foods: FoodDb | null,
): { data: AppData; added: number; updated: number } {
  const shopping = [...data.shopping];
  let added = 0;
  let updated = 0;
  for (const item of items) {
    const name = item.name.trim();
    if (!name) continue;
    const sumWith = (other: ShoppingItem) =>
      other.done || stockKey(other.name) !== stockKey(name) ? null : together(other, item, foods);
    const index = shopping.findIndex((other) => sumWith(other) !== null);
    const existing = shopping[index];
    if (existing) {
      const { qty: _qty, unit: _unit, ...rest } = existing;
      shopping[index] = { ...rest, ...sumWith(existing) };
      updated += 1;
    } else if (shopping.length < MAX_SHOPPING_ITEMS) {
      const amount = item.qty === undefined ? {} : { qty: item.qty, unit: item.unit ?? "" };
      shopping.push({
        id: newId("shopping"),
        name,
        ...amount,
        done: false,
        ...(item.forRecipe ? { forRecipe: item.forRecipe } : {}),
      });
      added += 1;
    }
  }
  return { data: { ...data, shopping }, added, updated };
}

/** Ticks an item off (in the basket), or puts it back on the list. */
export function setShoppingDone(data: AppData, id: string, done: boolean): AppData {
  return { ...data, shopping: data.shopping.map((item) => (item.id === id ? { ...item, done } : item)) };
}

export function removeShoppingItem(data: AppData, id: string): AppData {
  return { ...data, shopping: data.shopping.filter((item) => item.id !== id) };
}

/** Takes everything ticked off out of the list, without putting it in the pantry. */
export function removeTicked(data: AppData): AppData {
  return { ...data, shopping: data.shopping.filter((item) => !item.done) };
}

/**
 * Puts what was bought into the pantry: the pantry's own items, with each bought food added. A food the pantry
 * already has gets the bought amount added; one kept without an amount stays that way (it already counts as enough).
 * The pantry keeps one amount per food, so when it isn't known how the two add up, it keeps the bought one.
 */
export function stockUp(pantryItems: PantryItem[], bought: PantryItem[], foods: FoodDb | null): PantryItem[] {
  const items = [...pantryItems];
  for (const food of bought) {
    const index = items.findIndex((item) => stockKey(item.name) === stockKey(food.name));
    const existing = items[index];
    if (!existing) {
      items.push(
        food.qty === undefined ? { name: food.name } : { name: food.name, qty: food.qty, unit: food.unit ?? "" },
      );
    } else if (existing.qty !== undefined) {
      items[index] = {
        name: existing.name,
        ...(existing.useBy ? { useBy: existing.useBy } : {}),
        ...(together(existing, food, foods) ?? { qty: food.qty, unit: food.unit ?? "" }),
      };
    }
  }
  return items;
}

/** Moves every ticked item into the pantry and off the list. */
export function putTickedInPantry(data: AppData, foods: FoodDb | null): AppData {
  const bought = data.shopping
    .filter((item) => item.done)
    .map(({ name, qty, unit }) => (qty === undefined ? { name } : { name, qty, unit: unit ?? "" }));
  return {
    ...data,
    pantry: { ...data.pantry, items: stockUp(data.pantry.items, bought, foods) },
    shopping: data.shopping.filter((item) => !item.done),
  };
}

/** How many items are still to buy. */
export const toBuyCount = (shopping: readonly ShoppingItem[]): number => shopping.filter((item) => !item.done).length;

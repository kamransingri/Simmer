/**
 * My usual foods: quick-added foods starred with their amount ("coffee, 12 fl oz") so they can be added again in one
 * tap. Each keeps its nutrients, so adding one needs neither a search nor the food data to have loaded.
 */
import { NUTRIENT_COUNT } from "./nutrition";
import type { AppData, LogEntry, UsualFood } from "./types";

/** Enough for someone's regulars without the list becoming a second food search. */
export const MAX_USUAL_FOODS = 24;

/** The same food at the same amount: what makes a logged food one of the usual ones. */
const sameFood = (usual: UsualFood, entry: Pick<LogEntry, "food">) =>
  entry.food !== undefined && usual.foodId === entry.food.id && usual.amount === entry.food.amount;

/** The usual food a logged one matches, if it has been starred. */
export function usualFor(data: AppData, entry: Pick<LogEntry, "food">): UsualFood | null {
  return data.usualFoods.find((usual) => sameFood(usual, entry)) ?? null;
}

/** A usual food as a meal on the given day, with its saved amount, nutrients and meal label. */
export function usualEntry(usual: UsualFood, date: string): Omit<LogEntry, "id"> {
  return {
    date,
    recipeId: `food-${usual.foodId}`,
    title: usual.title,
    servings: 1,
    perServing: usual.perServing,
    missing: 0,
    food: { id: usual.foodId, amount: usual.amount },
    ...(usual.note ? { note: usual.note } : {}),
  };
}

/** The usual foods as saved, dropping any that are damaged. Saves from before they existed have none. */
export function cleanUsualFoods(value: unknown): UsualFood[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((saved): saved is UsualFood => {
      const usual = (saved ?? {}) as Partial<UsualFood>;
      return (
        typeof usual.id === "string" &&
        typeof usual.foodId === "number" &&
        typeof usual.title === "string" &&
        typeof usual.amount === "string" &&
        Array.isArray(usual.perServing) &&
        usual.perServing.length === NUTRIENT_COUNT &&
        usual.perServing.every((amount) => typeof amount === "number") &&
        (usual.note === undefined || typeof usual.note === "string")
      );
    })
    .slice(0, MAX_USUAL_FOODS);
}

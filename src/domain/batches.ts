/**
 * Cooking once and eating it for a few days: planned meals that share a `batch` are one pot of food. The first of them
 * is when it is cooked, for all of them; the later ones only need reheating.
 */
import { EAT_SOON_DAYS } from "./leftovers";
import type { AppData, PlannedMeal } from "./types";

/** The most days one pot is planned for: the day it is cooked and the 3 after, as long as it keeps in the fridge. */
export const MAX_COOK_DAYS = EAT_SOON_DAYS + 1;
/** How many days a pot lasts until the person says otherwise. */
export const DEFAULT_COOK_DAYS = 2;

/** The planned meals of one pot, earliest first; a meal cooked by itself is alone. */
export function batchOf(plans: readonly PlannedMeal[], plan: PlannedMeal): PlannedMeal[] {
  if (!plan.batch) return [plan];
  return plans.filter((other) => other.batch === plan.batch).sort((a, b) => a.date.localeCompare(b.date));
}

/** Whether the meal is eaten from a pot cooked for an earlier one, so there is nothing to cook or buy for it. */
export const isMadeEarlier = (plans: readonly PlannedMeal[], plan: PlannedMeal): boolean =>
  Boolean(plan.cooked) || batchOf(plans, plan)[0]?.id !== plan.id;

/** The servings to cook for the meal: its own, and those of every later meal from the same pot. */
export const servingsToCook = (plans: readonly PlannedMeal[], plan: PlannedMeal): number =>
  batchOf(plans, plan).reduce((sum, meal) => sum + meal.servings, 0);

/** The meals among `shown` that need cooking, each with the servings for its whole pot, for working out what to buy. */
export const plansToCook = (plans: readonly PlannedMeal[], shown: readonly PlannedMeal[]): PlannedMeal[] =>
  shown
    .filter((plan) => !isMadeEarlier(plans, plan))
    .map((plan) => ({ ...plan, servings: servingsToCook(plans, plan) }));

/** Marks the other meals of the pot as cooked, once its first one was eaten. */
export function markCooked(data: AppData, batch: string): AppData {
  return { ...data, plans: data.plans.map((plan) => (plan.batch === batch ? { ...plan, cooked: true } : plan)) };
}

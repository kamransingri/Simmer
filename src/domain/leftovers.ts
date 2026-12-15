/**
 * Leftovers: the servings of a recipe not eaten at the meal, kept to eat on a later day. After "I ate this", Simmer
 * works out how many servings are left and offers to keep them.
 */
import { isDateString, parseDateString, shiftDate, weekdayOf } from "./daily";
import { NUTRIENT_COUNT } from "./nutrition";
import { formatCount } from "./quickAdd";
import { servingsKnown } from "./servings";
import type { AppData, Leftover, LogEntry, Recipe } from "./types";

/** Enough for a full fridge and freezer without the list becoming a history. */
export const MAX_LEFTOVERS = 30;
/** Less than half a serving left isn't worth keeping. */
export const MIN_LEFTOVER_SERVINGS = 0.5;

/** Leftovers about to be kept: everything but the id. */
export type LeftoverOffer = Omit<Leftover, "id">;

/** How many servings of the recipe are left after eating `eaten` of them, or 0 when its servings aren't stated. */
export function servingsLeft(recipe: Pick<Recipe, "servings" | "servingsAssumed">, eaten: number): number {
  if (!servingsKnown(recipe)) return 0;
  const left = Math.round((recipe.servings - eaten) * 100) / 100;
  return left >= MIN_LEFTOVER_SERVINGS ? left : 0;
}

/**
 * The leftovers to offer after a recipe meal was logged, or null when nothing is left, it's a single food, or that
 * recipe's leftovers from the same day are kept already (a second "I ate this" that day was most likely from them).
 */
export function leftoverOffer(
  data: Pick<AppData, "leftovers">,
  meal: Omit<LogEntry, "id">,
  recipe: Pick<Recipe, "servings" | "servingsAssumed">,
): LeftoverOffer | null {
  if (meal.food) return null;
  const servings = servingsLeft(recipe, meal.servings);
  if (!servings) return null;
  if (data.leftovers.some((kept) => kept.recipeId === meal.recipeId && kept.made === meal.date)) return null;
  return {
    recipeId: meal.recipeId,
    title: meal.title,
    servings,
    perServing: meal.perServing,
    missing: meal.missing,
    made: meal.date,
  };
}

/** From this many days old, leftovers should be eaten that day or frozen. */
export const EAT_SOON_DAYS = 3;
/** From this many days old, leftovers have probably been in the fridge too long (USDA: 3 to 4 days). */
export const THROW_OUT_DAYS = 4;

/** How many whole days old leftovers made on `made` are on `today`: 0 on the day they were made. */
export function ageInDays(made: string, today: string): number {
  const start = parseDateString(made);
  const end = parseDateString(today);
  if (!start || !end) return 0;
  // Rounded, so a day that is 23 or 25 hours long (when the clocks change) still counts as one.
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / 86_400_000));
}

/** "made today", "made yesterday", "made 3 days ago". */
export function ageText(days: number): string {
  if (days === 0) return "made today";
  if (days === 1) return "made yesterday";
  return `made ${days} days ago`;
}

/** Whether leftovers this old are fine, should be eaten today or frozen, or have probably gone too long. */
export type Freshness = "fine" | "eat-soon" | "throw-out";

export function freshness(days: number): Freshness {
  if (days >= THROW_OUT_DAYS) return "throw-out";
  return days >= EAT_SOON_DAYS ? "eat-soon" : "fine";
}

/**
 * Until when leftovers made on `made` are good, for planning: "eat by Thu" (or "eat by tomorrow"), "eat today" on
 * day 3, and "probably past its best" from day 4.
 */
export function eatByText(made: string, today: string): string {
  const days = ageInDays(made, today);
  if (freshness(days) === "throw-out") return "probably past its best";
  if (freshness(days) === "eat-soon") return "eat today";
  const lastDay = shiftDate(made, EAT_SOON_DAYS);
  return `eat by ${lastDay === shiftDate(today, 1) ? "tomorrow" : weekdayOf(lastDay)}`;
}

/** The servings eaten by "Eat 1 serving": one, or what is left when that's less. */
export const servingsToEat = (leftover: Pick<Leftover, "servings">) => Math.min(1, leftover.servings);

/** A serving of the leftovers as a meal on `date`, with the nutrients it was kept with. */
export function leftoverMeal(leftover: Leftover, date: string): Omit<LogEntry, "id"> {
  return {
    date,
    recipeId: leftover.recipeId,
    title: leftover.title,
    servings: servingsToEat(leftover),
    perServing: leftover.perServing,
    missing: leftover.missing,
  };
}

/** "3 servings of Chicken Curry", or several joined: "3 servings of Curry and 1 serving of Soup". */
export function leftoverText(offers: Pick<Leftover, "servings" | "title">[]): string {
  const parts = offers.map(
    (offer) => `${formatCount(offer.servings)} serving${offer.servings === 1 ? "" : "s"} of ${offer.title}`,
  );
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "");
}

/** The leftovers as saved, dropping any that are damaged. Saves from before they existed have none. */
export function cleanLeftovers(value: unknown): Leftover[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((saved): saved is Leftover => {
      const kept = (saved ?? {}) as Partial<Leftover>;
      return (
        typeof kept.id === "string" &&
        typeof kept.recipeId === "string" &&
        typeof kept.title === "string" &&
        typeof kept.servings === "number" &&
        Number.isFinite(kept.servings) &&
        kept.servings > 0 &&
        Array.isArray(kept.perServing) &&
        kept.perServing.length === NUTRIENT_COUNT &&
        kept.perServing.every((amount) => typeof amount === "number") &&
        typeof kept.missing === "number" &&
        typeof kept.made === "string" &&
        isDateString(kept.made)
      );
    })
    .slice(0, MAX_LEFTOVERS);
}

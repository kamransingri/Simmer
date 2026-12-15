/**
 * Eating it again: copying a whole day's meals onto another day ("Same as yesterday"), and the meals eaten recently,
 * each ready to log again. A copy keeps the meal's servings, amount, label and nutrients as they were logged, so it
 * needs neither the recipe nor the food data.
 */
import { shiftDate } from "./daily";
import type { LogEntry } from "./types";

/** How far back "recent" reaches, counting today. */
export const RECENT_DAYS = 14;
/** How many recent meals are offered: enough for a week's habits without a long list. */
export const MAX_RECENT = 8;

/** A logged meal as a new meal on `date`, exactly as it was eaten. */
export function mealAgain(entry: LogEntry, date: string): Omit<LogEntry, "id"> {
  const { id: _id, ...meal } = entry;
  return { ...meal, date };
}

/** What makes two logged meals the same one: the recipe, or the food at the same amount. */
export function mealKey(entry: Pick<LogEntry, "recipeId" | "food">): string {
  return entry.food ? `${entry.recipeId}|${entry.food.amount}` : entry.recipeId;
}

/** Whether `day` already has a meal the same as `meal`, at the same servings. */
const hasMeal = (day: LogEntry[], meal: LogEntry) =>
  day.some((other) => mealKey(other) === mealKey(meal) && other.servings === meal.servings);

/**
 * The meals of `from` to copy onto `to`, or none when `from` has nothing or every one of its meals is on `to` already
 * (so a second tap, or a day copied before, doesn't offer the same meals twice).
 */
export function dayCopy(log: LogEntry[], from: string, to: string): Omit<LogEntry, "id">[] {
  const source = log.filter((entry) => entry.date === from);
  const target = log.filter((entry) => entry.date === to);
  if (source.every((meal) => hasMeal(target, meal))) return [];
  return source.map((meal) => mealAgain(meal, to));
}

/**
 * The different meals eaten in the last RECENT_DAYS days up to `today`, the most recently eaten first, each as it
 * was last logged. Meals whose key is in `leaveOut` (the usual foods, already offered) are left out.
 */
export function recentMeals(log: LogEntry[], today: string, leaveOut: ReadonlySet<string> = new Set()): LogEntry[] {
  const since = shiftDate(today, -(RECENT_DAYS - 1));
  const seen = new Set(leaveOut);
  const recent: LogEntry[] = [];
  // Later entries in the log were logged later, so on the same day the newest comes first.
  const newestFirst = log
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry.date >= since && entry.date <= today)
    .sort((a, b) => (a.entry.date === b.entry.date ? b.index - a.index : b.entry.date.localeCompare(a.entry.date)));
  for (const { entry } of newestFirst) {
    const key = mealKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    recent.push(entry);
    if (recent.length === MAX_RECENT) break;
  }
  return recent;
}

import { type DaySummary, entriesOn, shiftDate, sumMeals } from "./daily";
import { KCAL_PER_GRAM, MACROS, type Macro } from "./macros";
import type { LogEntry } from "./types";

export const WEEK_LENGTH = 7;

/** The days up to and including `end`, oldest first, each with its totals; a day with nothing logged has no meals. */
export function lastDays(log: LogEntry[], end: string, count = WEEK_LENGTH): DaySummary[] {
  return Array.from({ length: count }, (_, index) => {
    const date = shiftDate(end, index - count + 1);
    const entries = entriesOn(log, date);
    return { date, meals: entries.length, totals: sumMeals(entries) };
  });
}

/** The average of one nutrient over the days that have something logged, or null when none do. */
export function loggedAverage(days: readonly DaySummary[], nutrient: number): number | null {
  const logged = days.filter((day) => day.meals > 0);
  if (!logged.length) return null;
  return logged.reduce((sum, day) => sum + (day.totals[nutrient] ?? 0), 0) / logged.length;
}

/** A round number at or above `value` for the top of a chart, such as 150, 2000 or 2500, so its ticks read cleanly. */
export function niceCeiling(value: number): number {
  if (!(value > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((multiple) => multiple * power >= value - 1e-9) ?? 10;
  return step * power;
}

/** The parts a day's calories are split into in the stacked bars, bottom to top. */
export const CALORIE_PARTS = [...MACROS, "other"] as const;
export type CaloriePart = (typeof CALORIE_PARTS)[number];

/** A day's calories from protein, carbs and fat, and what is left of its total (fiber, rounding) as "other". */
export function calorieSources(day: Record<"kcal" | Macro, number>): Record<CaloriePart, number> {
  const protein = day.protein * KCAL_PER_GRAM.protein;
  const carbs = day.carbs * KCAL_PER_GRAM.carbs;
  const fat = day.fat * KCAL_PER_GRAM.fat;
  return { protein, carbs, fat, other: Math.max(0, day.kcal - protein - carbs - fat) };
}

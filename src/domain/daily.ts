import { NUTRIENT_COUNT, type NutritionResult, perServing } from "./nutrition";
import type { LogEntry, Recipe } from "./types";

/** Fewest and most servings of one meal that can be entered. */
export const MIN_MEAL_SERVINGS = 0.1;
export const MAX_MEAL_SERVINGS = 50;

/** One meal's nutrition, per serving, and how many of its ingredients could not be counted. */
export interface MealNutrition {
  perServing: number[];
  missing: number;
}

export function mealNutrition(recipe: Recipe, result: NutritionResult): MealNutrition {
  return {
    perServing: perServing(result.totals, recipe.servings),
    // "To taste" and optional items are left out on purpose, so they are not counted as missing.
    missing: result.lines.filter((line) => line.skipped !== null && line.skipped !== "to-taste").length,
  };
}

export const MAX_NOTE_LENGTH = 60;

/** The suggestions offered for a meal's note. Anything can still be typed. */
export const MEAL_LABELS = ["Breakfast", "Lunch", "Dinner", "Snack"];

/** Tidies a note typed by the user: no extra spaces, and not too long. An empty note is "". */
export function cleanNote(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_NOTE_LENGTH);
}

/** The meal as it is kept in the history: the recipe's nutrition per serving as of now, for the given day. */
export function newLogEntry(
  recipe: Recipe,
  meal: MealNutrition,
  servings: number,
  date: string,
  note = "",
): Omit<LogEntry, "id"> {
  const label = cleanNote(note);
  return {
    date,
    recipeId: recipe.id,
    title: recipe.title,
    servings,
    perServing: meal.perServing,
    missing: meal.missing,
    ...(label ? { note: label } : {}),
  };
}

/** Anything with nutrition per serving and a number of servings: a planned meal or a logged one. */
export interface Serving {
  perServing: number[];
  servings: number;
}

/** The nutrient totals of all the meals together. */
export function sumMeals(meals: Serving[]): number[] {
  const totals = new Array<number>(NUTRIENT_COUNT).fill(0);
  for (const meal of meals) {
    meal.perServing.forEach((amount, index) => {
      totals[index] = (totals[index] ?? 0) + amount * meal.servings;
    });
  }
  return totals;
}

/** A servings amount typed by the user, or null if it is not a sensible number of servings. */
export function parseServings(text: string): number | null {
  const value = Number(text);
  if (!Number.isFinite(value) || value < MIN_MEAL_SERVINGS || value > MAX_MEAL_SERVINGS) return null;
  return Math.round(value * 100) / 100;
}

// --- days ------------------------------------------------------------------

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Today's date in the user's own time zone, as "YYYY-MM-DD" (the form a date box uses). */
export function toDateString(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Today, as "YYYY-MM-DD". */
export function todayString(): string {
  return toDateString(new Date());
}

/** Turns "YYYY-MM-DD" into a date at local midnight, or null if it is not a real date. */
export function parseDateString(text: string): Date | null {
  const match = DATE_PATTERN.exec(text);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  const real = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return real ? date : null;
}

export function isDateString(text: string): boolean {
  return parseDateString(text) !== null;
}

/** The date a number of days before (negative) or after (positive) the given one. */
export function shiftDate(text: string, days: number): string {
  const date = parseDateString(text) ?? new Date();
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

/** "Today", "Yesterday", "Tomorrow", or a short date such as "Mon, Oct 12". */
export function describeDay(text: string, today: string): string {
  if (text === today) return "Today";
  if (text === shiftDate(today, -1)) return "Yesterday";
  if (text === shiftDate(today, 1)) return "Tomorrow";
  return shortDay(text);
}

/** A day as a short date: "Mon, Oct 12". */
export function shortDay(text: string): string {
  const date = parseDateString(text);
  return date ? date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : text;
}

/** The short name of a date's weekday, such as "Mon". */
export function weekdayOf(text: string): string {
  return parseDateString(text)?.toLocaleDateString("en-US", { weekday: "short" }) ?? text;
}

/** The meals logged on one day. */
export function entriesOn(log: LogEntry[], date: string): LogEntry[] {
  return log.filter((entry) => entry.date === date);
}

export interface DaySummary {
  date: string;
  meals: number;
  totals: number[];
}

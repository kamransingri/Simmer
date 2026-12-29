/**
 * The person's usual week: which meals to plan on each day, the time to cook, vegetarian or not, and how many are
 * eating, set once and used every time a week is planned. A day with no rule gets a dinner of any kind. How they cook
 * (how many days one pot lasts, and for how many) is kept beside it.
 */
import { MAX_COOK_DAYS } from "./batches";
import type { DayRule, DayRules, MealTime, Settings } from "./types";

/** Monday first, by the number JavaScript gives each day (Sunday is 0). */
export const WEEKDAYS: readonly { key: string; name: string }[] = [
  { key: "1", name: "Monday" },
  { key: "2", name: "Tuesday" },
  { key: "3", name: "Wednesday" },
  { key: "4", name: "Thursday" },
  { key: "5", name: "Friday" },
  { key: "6", name: "Saturday" },
  { key: "0", name: "Sunday" },
];

/** The cooking times offered, in minutes. */
export const TIME_LIMITS = [30, 60] as const;
export const timeLimitText = (minutes: number): string => (minutes === 60 ? "Under 1 hour" : `Under ${minutes} min`);

const FOODS: readonly NonNullable<DayRule["food"]>[] = ["vegetarian", "meat-or-fish"];
const MAX_SERVINGS = 50;

/** The day of the week a date falls on, as the key its rule is kept under. */
export const weekdayKey = (date: string): string => String(new Date(`${date}T12:00:00`).getDay());

export const ruleFor = (rules: DayRules | undefined, date: string): DayRule => rules?.[weekdayKey(date)] ?? {};

/** The meals to plan on a day with this rule, in the order of the day. */
export const mealsOf = (rule: DayRule | undefined): MealTime[] => [
  ...(rule?.breakfast ? (["breakfast"] as const) : []),
  ...(rule?.lunch ? (["lunch"] as const) : []),
  ...(rule?.skip ? [] : (["dinner"] as const)),
];

const isServings = (value: unknown): value is number => typeof value === "number" && value > 0 && value <= MAX_SERVINGS;

/** How the person cooks, keeping only choices the app knows; undefined when nothing is set. */
export function cleanCooking(value: unknown): Settings["cooking"] {
  const { days, servings } = (value ?? {}) as { days?: unknown; servings?: unknown };
  const knownDays = Number.isInteger(days) && (days as number) >= 1 && (days as number) <= MAX_COOK_DAYS;
  if (!knownDays && !isServings(servings)) return undefined;
  return { ...(knownDays ? { days: days as number } : {}), ...(isServings(servings) ? { servings } : {}) };
}

/** Saved rules, keeping only days and choices the app knows; undefined when no day has one. */
export function cleanDayRules(value: unknown): DayRules | undefined {
  if (!value || typeof value !== "object") return undefined;
  const rules: DayRules = {};
  for (const { key } of WEEKDAYS) {
    const saved = (value as Record<string, Partial<Record<keyof DayRule, unknown>> | undefined>)[key];
    if (!saved || typeof saved !== "object") continue;
    const time = TIME_LIMITS.find((limit) => limit === saved.maxMinutes);
    const food = FOODS.find((choice) => choice === saved.food);
    const { servings } = saved;
    const rule: DayRule = {
      ...(saved.breakfast === true ? { breakfast: true } : {}),
      ...(saved.lunch === true ? { lunch: true } : {}),
      ...(saved.skip === true ? { skip: true } : {}),
      ...(time ? { maxMinutes: time } : {}),
      ...(food ? { food } : {}),
      ...(isServings(servings) ? { servings } : {}),
    };
    if (Object.keys(rule).length) rules[key] = rule;
  }
  return Object.keys(rules).length ? rules : undefined;
}

/** A day's rule in a few words: "Lunch and dinner · Under 30 min · Vegetarian · 4 servings", or "Dinner". */
export function dayRuleText(rule: DayRule | undefined): string {
  const meals = mealsOf(rule);
  if (!meals.length) return "Nothing planned";
  const names = meals.length > 1 ? `${meals.slice(0, -1).join(", ")} and ${meals.at(-1)}` : String(meals[0]);
  const parts = [
    names.charAt(0).toUpperCase() + names.slice(1),
    rule?.maxMinutes ? timeLimitText(rule.maxMinutes) : "",
    rule?.food === "vegetarian" ? "Vegetarian" : rule?.food ? "With meat or fish" : "",
    rule?.servings ? `${rule.servings} serving${rule.servings === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

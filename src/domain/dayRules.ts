/**
 * "My usual week": what each day of the week allows for dinner (time to cook, vegetarian or not, how many are eating),
 * set once and used every time a week is planned. A day with no rule is open to anything.
 */
import type { DayRule, DayRules } from "./types";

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
      ...(saved.skip === true ? { skip: true } : {}),
      ...(time ? { maxMinutes: time } : {}),
      ...(food ? { food } : {}),
      ...(typeof servings === "number" && servings > 0 && servings <= MAX_SERVINGS ? { servings } : {}),
    };
    if (Object.keys(rule).length) rules[key] = rule;
  }
  return Object.keys(rules).length ? rules : undefined;
}

/** A day's rule in a few words: "Under 30 min · Vegetarian · 4 servings", or "Anything". */
export function dayRuleText(rule: DayRule | undefined): string {
  if (rule?.skip) return "No dinner planned";
  const parts = [
    rule?.maxMinutes ? timeLimitText(rule.maxMinutes) : "",
    rule?.food === "vegetarian" ? "Vegetarian" : rule?.food ? "With meat or fish" : "",
    rule?.servings ? `${rule.servings} serving${rule.servings === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  return parts.join(" · ") || "Anything";
}

import { parseDateString, shiftDate, toDateString } from "./daily";
import type { AppData, MealTime, PlannedMeal } from "./types";

export const MAX_PLANS = 2000;

/** The times a planned meal can be set for, in the order of a day, with the hour its calendar event starts. */
export const MEAL_TIMES: readonly { key: MealTime; label: string; hour: number }[] = [
  { key: "breakfast", label: "Breakfast", hour: 8 },
  { key: "lunch", label: "Lunch", hour: 12 },
  { key: "snack", label: "Snack", hour: 15 },
  { key: "dinner", label: "Dinner", hour: 18 },
];

export const mealTimeLabel = (meal: MealTime | undefined): string =>
  MEAL_TIMES.find((time) => time.key === meal)?.label ?? "";

export function isMealTime(value: unknown): value is MealTime {
  return MEAL_TIMES.some((time) => time.key === value);
}

/** Adds a planned meal, unless the calendar is already full. */
export function addPlan(data: AppData, plan: PlannedMeal): AppData {
  return data.plans.length >= MAX_PLANS ? data : { ...data, plans: [...data.plans, plan] };
}

export function removePlan(data: AppData, planId: string): AppData {
  return { ...data, plans: data.plans.filter((plan) => plan.id !== planId) };
}

/** The meals planned for a day, breakfast first and meals for any time last. */
export function plansOn(plans: readonly PlannedMeal[], date: string): PlannedMeal[] {
  const order = (plan: PlannedMeal) => {
    const index = MEAL_TIMES.findIndex((time) => time.key === plan.meal);
    return index < 0 ? MEAL_TIMES.length : index;
  };
  return plans.filter((plan) => plan.date === date).sort((a, b) => order(a) - order(b));
}

/** A month as "YYYY-MM", from a day in it. */
export const monthOf = (date: string): string => date.slice(0, 7);

/** The month a number of months before (negative) or after (positive) the given one. */
export function shiftMonth(month: string, months: number): string {
  const first = parseDateString(`${month}-01`) ?? new Date();
  return monthOf(toDateString(new Date(first.getFullYear(), first.getMonth() + months, 1)));
}

/** A short date without the weekday: "Nov 7". */
function shortDate(date: string): string {
  const day = parseDateString(date);
  return day ? day.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : date;
}

/** The 7 days from `start`. */
export function weekFrom(start: string): string[] {
  return Array.from({ length: 7 }, (_, index) => shiftDate(start, index));
}

/** How to name the 7 days from `start` together: "Nov 7 – 13", or "Nov 28 – Dec 4" across a month. */
export function weekLabel(start: string): string {
  const end = shiftDate(start, 6);
  return `${shortDate(start)} – ${monthOf(end) === monthOf(start) ? Number(end.slice(8)) : shortDate(end)}`;
}

/** "November 2026". */
export function monthLabel(month: string): string {
  const first = parseDateString(`${month}-01`);
  return first ? first.toLocaleDateString("en-US", { month: "long", year: "numeric" }) : month;
}

/**
 * The days a month's calendar shows, in weeks from Sunday to Saturday: the month's own days with the end of the
 * month before and the start of the month after filling the first and last weeks.
 */
export function monthGrid(month: string): string[][] {
  const first = parseDateString(`${month}-01`);
  if (!first) return [];
  let day = shiftDate(`${month}-01`, -first.getDay());
  const weeks: string[][] = [];
  while (weeks.length === 0 || monthOf(day) === month) {
    const week = Array.from({ length: 7 }, (_, index) => shiftDate(day, index));
    weeks.push(week);
    day = shiftDate(day, 7);
  }
  return weeks;
}

/** Text made safe for a calendar file: backslashes, commas, semicolons and line breaks escaped. */
function icsText(text: string): string {
  return text.replace(/[\\,;]/g, (match) => `\\${match}`).replace(/\r?\n/g, "\\n");
}

const compactDate = (date: string) => date.replaceAll("-", "");
const twoDigits = (value: number) => String(value).padStart(2, "0");

/** The time as a calendar file writes it in UTC: "20261107T150405Z". */
function utcStamp(time: Date): string {
  return time.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
}

/**
 * A calendar file (.ics) with the planned meal as one event, so a phone's own calendar can remind about it even
 * when Simmer is closed. A meal with a time starts at that hour and alerts an hour before, to leave time to cook;
 * a meal for any time is an all-day event that alerts at 9 that morning.
 */
export function calendarFile(plan: PlannedMeal, link: string, now: Date): string {
  const time = MEAL_TIMES.find((entry) => entry.key === plan.meal);
  const title = time ? `${time.label}: ${plan.title}` : plan.title;
  const servings = `${plan.servings} serving${plan.servings === 1 ? "" : "s"}`;
  const when = time
    ? [
        `DTSTART:${compactDate(plan.date)}T${twoDigits(time.hour)}0000`,
        `DTEND:${compactDate(plan.date)}T${twoDigits(time.hour + 1)}0000`,
      ]
    : [`DTSTART;VALUE=DATE:${compactDate(plan.date)}`, `DTEND;VALUE=DATE:${compactDate(shiftDate(plan.date, 1))}`];
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Simmer//Meal plan//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${plan.id}@simmer`,
    `DTSTAMP:${utcStamp(now)}`,
    ...when,
    `SUMMARY:${icsText(title)}`,
    `DESCRIPTION:${icsText(`${servings}, planned in Simmer. Open the recipe: ${link}`)}`,
    `URL:${link}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(title)}`,
    `TRIGGER:${time ? "-PT1H" : "PT9H"}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

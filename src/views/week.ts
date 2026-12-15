import { GOALS } from "../domain/goals";
import type { Macro } from "../domain/macros";
import type { Goals } from "../domain/types";
import { CALORIE_PARTS, type CaloriePart, calorieSources, niceCeiling } from "../domain/week";
import { esc } from "./common";
import { emptyState } from "./emptyState";

export type WeekNutrient = keyof Goals;
/** One nutrient's bars, or "all": each day's calories stacked by where they came from. */
export type WeekChoice = WeekNutrient | "all";

export interface WeekDay {
  date: string;
  /** A short name under the bar ("Mon"), and the full one for the tooltip and table ("Yesterday", "Mon, Nov 2"). */
  weekday: string;
  label: string;
  meals: number;
  totals: Record<WeekNutrient, number>;
}

export interface WeekView {
  /** The last 7 days, oldest first, today last. */
  days: WeekDay[];
  choice: WeekChoice;
  /** Parts of the stacked bars turned off with their colour keys. */
  hidden: Macro[];
  /** The day open on Today, marked in the chart. */
  selected: string;
  /** Each nutrient's average over the days with meals logged; null when none have. */
  averages: Record<WeekNutrient, number | null>;
  goals: Goals;
}

const CHOICES: { key: WeekChoice; label: string }[] = [
  { key: "all", label: "All" },
  ...GOALS.map(({ key, label }) => ({ key, label })),
];

const PART_LABELS: Record<CaloriePart, string> = { protein: "Protein", carbs: "Carbs", fat: "Fat", other: "Other" };

const unitOf = (nutrient: WeekNutrient) => GOALS.find((goal) => goal.key === nutrient)?.unit ?? "";
const number = (value: number) => Math.round(value).toLocaleString("en-US");

/** "1,840 kcal" or "62 g". */
function quantity(value: number, nutrient: WeekNutrient): string {
  return `${number(value)} ${unitOf(nutrient)}`;
}

/** An axis tick: "1.5K" from 1,000 up, otherwise the number. */
function tick(value: number): string {
  return value >= 1000 ? `${Number((value / 1000).toFixed(1))}K` : String(value);
}

/** " over 5 days" when some of the week has nothing logged, so the average says what it covers. */
function overDays(view: WeekView): string {
  const logged = view.days.filter((day) => day.meals > 0).length;
  return logged < view.days.length ? ` over ${logged} day${logged === 1 ? "" : "s"}` : "";
}

function goalKey(goal: number | undefined): string {
  return goal
    ? `<span class="week-goal-key"><span class="week-dash" aria-hidden="true"></span>goal ${goal.toLocaleString("en-US")}</span>`
    : "";
}

const mealsText = (day: WeekDay) => (day.meals ? ` · ${day.meals} meal${day.meals === 1 ? "" : "s"}` : "");

/** A day's slot in the chart: the bar, its tooltip and its name, all one button that opens the day. */
function slot(view: WeekView, day: WeekDay, bar: string, tip: string, spoken: string): string {
  const on = day.date === view.selected;
  return `<li><button type="button" class="week-day${on ? " on" : ""}${day.meals ? "" : " blank"}" data-action="day-open" data-date="${esc(day.date)}" aria-label="${esc(day.label)}: ${spoken}${mealsText(day)}. Open this day">
    <span class="week-slot">${bar}</span>
    <span class="week-tip" aria-hidden="true">${tip}<span class="week-tip-day">${esc(day.label)}${mealsText(day)}</span></span>
    <span class="week-label">${esc(day.weekday)}</span>
  </button></li>`;
}

/** The value printed on the open day's bar. */
function capValue(view: WeekView, day: WeekDay, height: number, value: number): string {
  return day.date === view.selected && day.meals
    ? `<span class="week-value" style="bottom:${height}%">${number(value)}</span>`
    : "";
}

/** The plot: two clean ticks, the goal as a dashed line, and the 7 day slots. */
function plot(top: number, goal: number, slots: string): string {
  return `<div class="week-plot">
      <div class="week-grid" aria-hidden="true">
        <span style="bottom:100%"><i class="week-tick">${tick(top)}</i></span><span style="bottom:50%"><i class="week-tick">${tick(top / 2)}</i></span><span style="bottom:0"><i class="week-tick">0</i></span>
        ${goal ? `<span class="week-goal" style="bottom:${Math.min((goal / top) * 100, 100)}%"></span>` : ""}
      </div>
      <ol class="week-bars">${slots}</ol>
    </div>`;
}

/** One nutrient's 7 bars, each opening its day, with its goal as a dashed line. */
function singleChart(view: WeekView, nutrient: WeekNutrient): string {
  const goal = view.goals[nutrient] ?? 0;
  // A little room above the tallest bar or the goal, so neither sits on the top edge.
  const top = niceCeiling(Math.max(goal, ...view.days.map((day) => day.totals[nutrient])) * 1.1);
  const slots = view.days
    .map((day) => {
      const value = day.totals[nutrient];
      const height = Math.min((value / top) * 100, 100);
      const valueText = day.meals ? quantity(value, nutrient) : "Nothing logged";
      return slot(
        view,
        day,
        `${capValue(view, day, height, value)}<span class="week-bar" style="height:${height}%"></span>`,
        `<b>${valueText}</b>`,
        valueText,
      );
    })
    .join("");
  const average = view.averages[nutrient];
  const averageText = average === null ? "" : `<span>Avg <b>${quantity(average, nutrient)}</b>${overDays(view)}</span>`;
  return `<figure class="week-chart week-${nutrient}">
    <figcaption class="week-head">${averageText}${goalKey(goal)}</figcaption>
    ${plot(top, goal, slots)}
  </figure>`;
}

/** The parts drawn in the stacked bars: the macros left on, plus "other" when all three are, so the bar is the day's whole total. */
function shownParts(view: WeekView): CaloriePart[] {
  return CALORIE_PARTS.filter((part) => (part === "other" ? view.hidden.length === 0 : !view.hidden.includes(part)));
}

/** The colour keys above the stacked bars; each macro's key turns its part on and off. */
function partKeys(view: WeekView, parts: CaloriePart[]): string {
  return CALORIE_PARTS.map((part) => {
    const swatch = `<span class="week-swatch week-fill-${part}"></span>${PART_LABELS[part]}`;
    if (part === "other") return parts.includes("other") ? `<span class="week-key other">${swatch}</span>` : "";
    const on = !view.hidden.includes(part);
    return `<button type="button" class="week-key${on ? " on" : ""}" data-action="week-part" data-part="${part}" aria-pressed="${on}">${swatch}</button>`;
  }).join("");
}

/** Each day's calories as one bar split into protein, carbs and fat (and other), coloured by part. */
function stackedChart(view: WeekView): string {
  const parts = shownParts(view);
  const whole = view.hidden.length === 0;
  // The calorie goal only means something against the whole bar.
  const goal = whole ? (view.goals.kcal ?? 0) : 0;
  const stacks = view.days.map((day) => {
    const sources = calorieSources(day.totals);
    return { day, sources, total: parts.reduce((sum, part) => sum + sources[part], 0) };
  });
  const top = niceCeiling(Math.max(goal, ...stacks.map((stack) => stack.total)) * 1.1);
  const slots = stacks
    .map(({ day, sources, total }) => {
      const height = Math.min((total / top) * 100, 100);
      const pieces = parts
        .filter((part) => sources[part] > 0)
        .map((part) => `<span class="week-fill-${part}" style="flex-grow:${Math.round(sources[part])}"></span>`)
        .join("");
      const rows = parts
        .map((part) => {
          const grams = part === "other" ? "" : ` · ${number(day.totals[part])} g`;
          return `<span class="week-tip-row"><i class="week-line week-fill-${part}"></i>${PART_LABELS[part]} ${number(sources[part])} kcal${grams}</span>`;
        })
        .join("");
      const spoken = day.meals
        ? `${number(total)} kcal (${parts.map((part) => `${PART_LABELS[part].toLowerCase()} ${number(sources[part])}`).join(", ")})`
        : "Nothing logged";
      return slot(
        view,
        day,
        `${capValue(view, day, height, total)}<span class="week-stack" style="height:${height}%">${pieces}</span>`,
        day.meals ? `<b>${number(total)} kcal</b>${rows}` : "<b>Nothing logged</b>",
        spoken,
      );
    })
    .join("");

  const logged = stacks.filter((stack) => stack.day.meals > 0);
  const average = logged.reduce((sum, stack) => sum + stack.total, 0) / logged.length;
  const from = whole ? "" : ` from ${parts.map((part) => PART_LABELS[part].toLowerCase()).join(" and ")}`;
  return `<figure class="week-chart week-stacked">
    <figcaption class="week-head"><span>Avg <b>${number(average)} kcal</b>${from}${overDays(view)}</span>${goalKey(goal)}</figcaption>
    <div class="week-keys" role="group" aria-label="Parts of the calories to show">${partKeys(view, parts)}</div>
    ${plot(top, goal, slots)}
  </figure>`;
}

/** Every day's four numbers, for reading without the bars. */
function table(view: WeekView): string {
  const rows = [...view.days]
    .reverse()
    .map(
      (day) =>
        `<tr><th scope="row">${esc(day.label)}</th>${GOALS.map(({ key }) => `<td>${day.meals ? number(day.totals[key]) : "–"}</td>`).join("")}<td>${day.meals}</td></tr>`,
    )
    .join("");
  return `<details class="week-table"><summary>Show as a table</summary>
    <table><thead><tr><th scope="col">Day</th>${GOALS.map(({ label, unit }) => `<th scope="col">${label} <small class="week-unit">${unit}</small></th>`).join("")}<th scope="col">Meals</th></tr></thead><tbody>${rows}</tbody></table>
  </details>`;
}

/** "Last 7 days" on Today: calories stacked by source, or one nutrient's bars, with the goal and the average; a tap opens a day. */
export function weekPanel(view: WeekView): string {
  const anyLogged = view.days.some((day) => day.meals > 0);
  if (!anyLogged)
    return `<section class="panel day-week"><h2>Last 7 days</h2>
      ${emptyState({ art: "chart", title: "Nothing logged this week", text: "Each day you log a meal shows here as a bar.", size: "small" })}</section>`;
  const chips = CHOICES.map(
    ({ key, label }) =>
      `<button type="button" class="chip${key === view.choice ? " on" : ""}" data-action="week-show" data-choice="${key}" aria-pressed="${key === view.choice}">${label}</button>`,
  ).join("");
  return `<section class="panel day-week">
    <h2>Last 7 days</h2>
    <div class="chips week-choices" role="group" aria-label="What the bars show">${chips}</div>
    ${view.choice === "all" ? stackedChart(view) : singleChart(view, view.choice)}
    <p class="muted week-hint">${view.choice === "all" ? "Tap a colour to hide or show it. " : ""}Tap a day to open it.</p>
    ${table(view)}
  </section>`;
}

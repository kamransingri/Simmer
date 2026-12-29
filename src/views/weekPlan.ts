/**
 * The week "Plan my week for me" suggests, shown on the Calendar before anything is saved, with its options, the
 * person's usual week, and what the week's meals need from the shop.
 */
import { dayRuleText, TIME_LIMITS, timeLimitText, WEEKDAYS } from "../domain/dayRules";
import { type NewShoppingItem, type PlansShopping, shoppingKey } from "../domain/shopping";
import type { DayRule, DayRules } from "../domain/types";
import { DEFAULT_WEEK_OPTIONS, type WeekNight, type WeekOptions, type WeekPlan } from "../domain/weekPlan";
import { esc, stockAmount } from "./common";

/** What the week's meals need: what to buy, with a tick for each, and what is at home. */
export interface WeekShopping extends PlansShopping {
  /** The keys of the things the person doesn't want on their list. */
  unticked: ReadonlySet<string>;
  haveOpen: boolean;
  /** Whether this week's things were already added and are still to buy. */
  onList: boolean;
}

export type WeekPreview =
  | { status: "loading" }
  | { status: "failed" }
  | {
      status: "ready";
      week: WeekPlan;
      servings: number;
      options: WeekOptions;
      cuisines: string[];
      dayRules: DayRules;
      /** Which panel is open, and which day in the usual week. */
      panel: "options" | "days" | null;
      openDay: string | null;
      /** True when the recipe collections couldn't be loaded, so only saved recipes were used. */
      newUnavailable: boolean;
      shopping: WeekShopping;
      /** How to name each night's day: "Today", "Wed, Dec 30". */
      dayName: (date: string) => string;
    };

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** A bar for how much is at home, with the same in words beside it. */
function haveBar(have: number, needed: number, words: string): string {
  const share = needed ? Math.round((have / needed) * 100) : 0;
  return `<div class="have"><span class="have-bar" aria-hidden="true"><span style="width:${share}%"></span></span><span class="have-words">${esc(words)}</span></div>`;
}

function nightHtml(night: WeekNight, day: string): string {
  switch (night.kind) {
    case "taken":
      return `<p>${esc(night.title)}</p><p class="note">Already planned, so it stays.</p>`;
    case "leftovers":
      return `<p>Leftovers: ${esc(night.title)}</p><p class="note">In your fridge, ${esc(night.eatBy)}.</p>`;
    case "skipped":
      return `<p class="muted">No dinner, as in your usual week</p>`;
    case "empty":
      return `<p class="muted">Nothing fits this day</p>`;
    case "recipe": {
      const about = [
        plural(night.servings, "serving"),
        night.minutes === null ? "" : `about ${night.minutes} min (estimate)`,
        night.servingsKnown ? "" : "servings not stated, so its nutrition isn't known",
      ].filter(Boolean);
      const notes = [
        night.why,
        about.join(" · "),
        night.unchecked.length ? `Couldn't check for your allergies: ${night.unchecked.join(", ")}` : "",
      ].filter(Boolean);
      const place = night.isNew ? "found" : "recipe";
      return `<p><a class="week-dinner" href="#/${place}/${encodeURIComponent(night.recipe.id)}">${esc(night.recipe.title)}</a>${night.isNew ? ` <span class="tag">New</span>` : ""}</p>
        ${haveBar(night.have, night.needed, `${night.have} of ${night.needed} at home`)}
        ${notes.map((note) => `<p class="note">${esc(note)}</p>`).join("")}
        <button type="button" class="btn sm" data-action="week-swap" data-date="${esc(night.date)}" aria-label="Something else for ${esc(day)}">Something else</button>`;
    }
  }
}

type Choice = readonly [value: string, label: string];

function selectField(id: string, label: string, choices: readonly Choice[], chosen: string, attributes = ""): string {
  const options = choices
    .map(([value, text]) => `<option value="${esc(value)}"${value === chosen ? " selected" : ""}>${esc(text)}</option>`)
    .join("");
  return `<label class="field"><span>${esc(label)}</span><select id="${id}" data-role="${id}"${attributes}>${options}</select></label>`;
}

const TIMES: readonly Choice[] = [
  ["", "Any time"],
  ...TIME_LIMITS.map((limit): Choice => [String(limit), timeLimitText(limit)]),
];

function optionsPanel(options: WeekOptions, cuisines: string[], servings: number): string {
  return `<div class="week-panel" id="week-options">
    <div class="week-fields">
      ${selectField(
        "week-from",
        "Recipes from",
        [
          ["both", "Saved and new"],
          ["saved", "Only my saved recipes"],
          ["new", "Only new recipes"],
        ],
        options.from,
      )}
      ${selectField("week-cuisine", "Cuisine", [["", "Any cuisine"], ...cuisines.map((name): Choice => [name, name])], options.cuisine)}
      ${selectField("week-time", "Time to cook", TIMES, String(options.maxMinutes ?? ""))}
      <label class="field"><span>Servings</span><input id="week-servings" type="number" min="0.1" max="50" step="any" value="${servings}" data-role="week-servings"></label>
    </div>
    <label class="check"><input id="week-pantry" type="checkbox" data-role="week-pantry"${options.usePantry ? " checked" : ""}> Use what I have in my pantry</label>
    ${options.maxMinutes ? `<p class="note">Times are added up from the steps. Recipes whose steps don't give enough times are left out.</p>` : ""}
    ${options.cuisine ? `<p class="note">Recipes that don't say their cuisine are left out.</p>` : ""}
    <p class="note">Your allergies, diets and the foods you don't like always count. <a href="#/profile">Change them</a></p>
  </div>`;
}

function dayFields(name: string, rule: DayRule): string {
  const off = rule.skip ? " disabled" : "";
  return `<div class="week-day-fields">
      <label class="check"><input id="day-skip" type="checkbox" data-role="day-skip"${rule.skip ? " checked" : ""}> Don't plan dinner on ${name}s</label>
      <div class="week-fields">
        ${selectField("day-time", "Time to cook", TIMES, String(rule.maxMinutes ?? ""), off)}
        ${selectField(
          "day-food",
          "Food",
          [
            ["", "Anything"],
            ["vegetarian", "Vegetarian"],
            ["meat-or-fish", "With meat or fish"],
          ],
          rule.food ?? "",
          off,
        )}
        <label class="field"><span>Servings</span><input id="day-servings" type="number" min="0.1" max="50" step="any" placeholder="Same as the week" value="${rule.servings ?? ""}" data-role="day-servings"${off}></label>
      </div>
    </div>`;
}

/** The person's usual week, one line for each day; the day tapped opens to be changed. */
function daysPanel(rules: DayRules, openDay: string | null): string {
  const days = WEEKDAYS.map(({ key, name }) => {
    const rule = rules[key];
    const open = key === openDay;
    return `<li><button type="button" class="week-day-row" data-action="week-day" data-day="${key}" aria-expanded="${open}"><b>${name}</b><span class="${rule ? "" : "muted"}">${esc(dayRuleText(rule))}</span></button>${open ? dayFields(name, rule ?? {}) : ""}</li>`;
  }).join("");
  return `<div class="week-panel" id="week-days"><p class="note">Set a day once and every week is planned around it. Days you leave alone can be anything.</p><ul class="week-days">${days}</ul></div>`;
}

/** Why some nights are empty, naming the saved recipes that were passed over, so the person knows what to change. */
function emptyNote(week: WeekPlan): string {
  if (!week.empty) return "";
  const reasons = [
    week.notDinners ? `${plural(week.notDinners, "saved recipe")} not filed as a dinner by the source` : "",
    week.offProfile
      ? `${plural(week.offProfile, "saved recipe")} that ${week.offProfile === 1 ? "doesn't" : "don't"} fit your profile`
      : "",
  ].filter(Boolean);
  return `<p class="note" role="status">${plural(week.empty, "night")} ${week.empty === 1 ? "is" : "are"} still empty, because no other recipe fits.${reasons.length ? ` Left out: ${reasons.join(" and ")}.` : ""} Try changing the options or your usual week.</p>`;
}

const buyRow = (item: NewShoppingItem, ticked: boolean) => {
  const amount = stockAmount(item);
  const key = shoppingKey(item);
  return `<li><label class="check"><input type="checkbox" data-role="week-buy" data-key="${esc(key)}"${ticked ? " checked" : ""}> <span>${esc(item.name)}${amount ? ` <span class="pantry-amount">${esc(amount)}</span>` : ""}</span></label></li>`;
};

/**
 * What the week's meals need: how much is at home, what to buy, each with a tick, and what is there already. Once the
 * meals are planned, a button puts the ticked things on the shopping list.
 */
export function weekShoppingHtml(shopping: WeekShopping, planned: boolean): string {
  const { items, have, unticked, haveOpen, wholeRecipes, skipped } = shopping;
  const needed = items.length + have.length;
  if (!needed) return "";
  const chosen = items.filter((item) => !unticked.has(shoppingKey(item))).length;
  const add = !items.length
    ? `<p class="shop-have-all">You have everything for these meals.</p>`
    : planned
      ? `<button type="button" class="btn primary" data-action="shop-week"${chosen ? "" : " disabled"}>🛒 Add ${plural(chosen, "item")} to my shopping list</button>${shopping.onList ? `<p class="note">This week's items are already on your shopping list.</p>` : ""}`
      : `<p class="note">Untick anything you don't need. Once you plan these dinners, one tap adds the rest to your shopping list.</p>`;
  const notes = [
    wholeRecipes.length
      ? `Amounts for ${wholeRecipes.join(", ")} are for the whole recipe, because it isn't stated how many it serves.`
      : "",
    skipped.length ? `Left out: ${skipped.join(", ")}.` : "",
  ].filter(Boolean);
  return `<section class="week-shopping" aria-labelledby="week-shopping-title"><h3 id="week-shopping-title">Ingredients for the week</h3>
    ${haveBar(have.length, needed, `${have.length} of ${needed} at home`)}
    ${items.length ? `<h4>To buy (${items.length})</h4><ul class="week-buy">${items.map((item) => buyRow(item, !unticked.has(shoppingKey(item)))).join("")}</ul>` : ""}
    ${add}
    ${have.length ? `<h4><button type="button" class="link-btn" data-action="week-have" aria-expanded="${haveOpen}">You have (${have.length}) ${haveOpen ? "▴" : "▾"}</button></h4>${haveOpen ? `<p>${esc(have.join(", "))}</p>` : ""}` : ""}
    ${notes.map((note) => `<p class="note">${esc(note)}</p>`).join("")}</section>`;
}

const CANCEL = `<button type="button" class="btn" data-action="week-cancel">Cancel</button>`;

/** How many options differ from the usual ones, for "Options (2)". */
const optionCount = (options: WeekOptions) =>
  (Object.keys(DEFAULT_WEEK_OPTIONS) as (keyof WeekOptions)[]).filter(
    (key) => options[key] !== DEFAULT_WEEK_OPTIONS[key],
  ).length;

export function weekPreviewHtml(preview: WeekPreview): string {
  const panel = (body: string) =>
    `<section class="panel cal-month week-preview" id="week-preview" aria-labelledby="week-preview-title"><h2 id="week-preview-title" tabindex="-1">Your week of dinners</h2>${body}</section>`;
  if (preview.status === "loading") return panel(`<p class="status" role="status">Picking dinners…</p>${CANCEL}`);
  if (preview.status === "failed") {
    return panel(
      `<p class="notice error" role="alert">The food data couldn't be loaded, so dinners can't be picked. Check your connection and reload the page.</p>${CANCEL}`,
    );
  }
  const { week, dayName, options, dayRules } = preview;
  const dinners = week.nights.filter((night) => night.kind === "recipe");
  const nights = week.nights
    .map((night) => {
      const day = dayName(night.date);
      return `<li class="cal-week-day"><b>${esc(day)}</b><div class="week-night">${nightHtml(night, day)}</div></li>`;
    })
    .join("");
  const toggle = (name: "options" | "days", label: string, count: number) =>
    `<button type="button" class="btn sm" data-action="week-panel" data-panel="${name}" aria-expanded="${preview.panel === name}">${label}${count ? ` (${count})` : ""} ${preview.panel === name ? "▴" : "▾"}</button>`;
  const repeats = week.repeats.length
    ? `<p class="note" role="status">Two nights in a row have ${esc(week.repeats.join(" and "))}, because not enough other recipes fit.</p>`
    : "";
  return panel(`<p class="muted">Nothing is planned until you accept. New recipes you accept are saved to My recipes.</p>
    <div class="actions week-tools">${toggle("options", "Options", optionCount(options))}${toggle("days", "My usual week", Object.keys(dayRules).length)}</div>
    ${preview.panel === "options" ? optionsPanel(options, preview.cuisines, preview.servings) : ""}
    ${preview.panel === "days" ? daysPanel(dayRules, preview.openDay) : ""}
    ${preview.newUnavailable ? `<p class="notice" role="status">New recipes couldn't be loaded, so this week uses only your saved ones. Check your connection and try again.</p>` : ""}
    <ol class="cal-week">${nights}</ol>
    ${repeats}${emptyNote(week)}
    <div class="actions">${dinners.length ? `<button type="button" class="btn primary" data-action="week-accept">Plan ${dinners.length === 1 ? "this dinner" : `these ${dinners.length} dinners`}</button>` : ""}${CANCEL}</div>
    ${weekShoppingHtml(preview.shopping, false)}`);
}

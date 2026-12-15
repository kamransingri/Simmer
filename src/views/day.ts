import { singleFoodIcon } from "../domain/foodIcon";
import { type GoalProgress, goalProgress, hasGoals, remainingText } from "../domain/goals";
import type { Freshness } from "../domain/leftovers";
import { formatCount, shortFoodName } from "../domain/quickAdd";
import type { Goals } from "../domain/types";
import { type PlanRow, planRowHtml } from "./calendar";
import { esc, header, mealLabelSuggestions, pageHead } from "./common";
import { drawing, emptyState } from "./emptyState";
import { nutrientSummary } from "./nutrients";
import { type QuickAddView, quickAddSheet } from "./quickAdd";
import { type WeekView, weekPanel } from "./week";

/** A saved recipe that can be added to the combination. */
export interface PickableRecipe {
  id: string;
  title: string;
  /** Calories in one serving, or null while the nutrition data is still loading or the servings are not stated. */
  kcal: number | null;
  /** False when the recipe does not say how many servings it makes, so it cannot be added until that is entered. */
  servingsStated: boolean;
  inPlate: boolean;
}

/** A meal in the combination being tried. */
export interface PlateRow {
  /** The optional label typed for this meal, such as "lunch". */
  note: string;
  recipeId: string;
  title: string;
  servings: number;
  kcalPerServing: number | null;
  /** Ingredients that could not be counted, so this meal's numbers may be low. */
  missing: number;
}

/** A meal logged as eaten. */
export interface EntryRow {
  note: string;
  id: string;
  recipeId: string;
  title: string;
  servings: number;
  kcalPerServing: number;
  missing: number;
  /** Whether the recipe is still saved, so the title can link to it. */
  recipeSaved: boolean;
  /** For a single food from Quick add, how much was eaten ("1 medium · 118 g"); null for a recipe. */
  food: string | null;
  /** Whether this food, at this amount, is starred as a usual one. */
  usual: boolean;
}

export interface DayView {
  /** Whether the "Plan a meal" section (trying a combination of saved recipes) is open. */
  planOpen: boolean;
  /** The day being logged to or looked at, as "YYYY-MM-DD", and how to say it ("Today"). */
  date: string;
  dateLabel: string;
  isToday: boolean;
  nutritionStatus: "loading" | "failed" | "ready";
  filter: string;
  /** Saved recipes matching the filter, and how many there are in all. */
  recipes: PickableRecipe[];
  savedCount: number;
  plate: PlateRow[];
  plateTotals: number[];
  entries: EntryRow[];
  dayTotals: number[];
  /** The meals planned for the day shown, as a reminder at the top. */
  planned: PlanRow[];
  /** Whether the day shown is after today, so its planned meals can't be eaten yet. */
  isFuture: boolean;
  /** The last 7 days' bars. */
  week: WeekView;
  /** Whether logging meals from the combination also takes what they use out of the pantry. */
  usePantry: boolean;
  /** The daily goals from the person's profile; empty when none are set. */
  goals: Goals;
  /** Quick add's sheet, or null while it is closed. */
  quick: QuickAddView | null;
  /** The starred foods, to add in one tap. */
  usuals: { id: string; title: string; amount: string }[];
  /**
   * The day before's meals, offered to copy onto the day shown ("Same as yesterday"); null when that day has none,
   * when they're all on the day shown already, or when the day shown is still to come.
   */
  copyFrom: { label: string; meals: number; kcal: number } | null;
  /** The servings kept from meals, the newest first. */
  leftovers: LeftoverRow[];
}

/** Servings of a recipe kept to eat later. */
export interface LeftoverRow {
  id: string;
  title: string;
  servings: number;
  kcalPerServing: number;
  /** How old: "made today", "made 2 days ago". */
  age: string;
  /** Whether they're fine, should be eaten today or frozen, or have probably been kept too long. */
  freshness: Freshness;
}

function goalRow(progress: GoalProgress): string {
  const amount = Math.round(progress.amount);
  // Going over is only marked for calories: more protein than planned is not a problem in the same way.
  const over = progress.percent > 100 && progress.key === "kcal" ? " over" : "";
  return `<div class="goal-row${over}">
    <div class="goal-head"><b>${progress.label}</b><span>${amount} of ${progress.goal} ${progress.unit} · ${remainingText(progress)}</span></div>
    <div class="goal-track" role="progressbar" aria-label="${progress.label}" aria-valuemin="0" aria-valuemax="${progress.goal}" aria-valuenow="${amount}"><span class="goal-fill" style="width:${Math.min(progress.percent, 100)}%"></span></div>
  </div>`;
}

/** Progress toward each daily goal, or a pointer to set goals when there are none. */
function goalsHtml(totals: number[], goals: Goals, title: string): string {
  if (!hasGoals(goals)) {
    return `<p class="note"><a href="#/profile">Set daily goals in your profile</a> to see how close you are to them.</p>`;
  }
  return `<div class="goals"><h3>${title}</h3>${goalProgress(totals, goals).map(goalRow).join("")}</div>`;
}

function incompleteNote(missingMeals: number): string {
  return missingMeals
    ? `<p class="note warn">${missingMeals === 1 ? "One meal has" : `${missingMeals} meals have`} ingredients without nutrition data, so these totals are lower than the real values. Open the recipe to fix the matches.</p>`
    : "";
}

function totalsPanel(
  title: string,
  subtitle: string,
  totals: number[],
  missingMeals: number,
  empty: string | null,
  goals: string,
): string {
  const body = empty
    ? `<p class="muted">${empty}</p>${goals}`
    : `<p class="muted">${subtitle}</p>${goals}${nutrientSummary(totals)}${incompleteNote(missingMeals)}
       <p class="note">Based on USDA food data. Treat the numbers as estimates.</p>`;
  return `<section class="panel nutrition" id="day-totals"><h2>${title}</h2>${body}</section>`;
}

function statusMessage(status: DayView["nutritionStatus"]): string {
  if (status === "failed") {
    return `<p class="status error" role="alert">Couldn't load the nutrition data. Refresh the page to try again.</p>`;
  }
  return status === "loading" ? `<p class="status" role="status">Loading nutrition data…</p>` : "";
}

/** The saved recipes that can be added, on their own so the list can refresh while the user types a filter. */
export function dayRecipesHtml(view: Pick<DayView, "recipes" | "savedCount" | "filter">): string {
  if (!view.savedCount) {
    return `<div id="day-recipes">${emptyState({
      art: "recipes",
      title: "No saved recipes yet",
      text: "Recipes you save show up here, to try together before you eat them.",
      action: `<a class="btn primary" href="#/search">Find a recipe</a>`,
      size: "small",
    })}</div>`;
  }
  if (!view.recipes.length) {
    return `<div id="day-recipes"><p class="muted">No saved recipe matches "${esc(view.filter)}".</p></div>`;
  }
  const rows = view.recipes
    .map((recipe) => {
      if (!recipe.servingsStated) {
        // The numbers would rest on a guess, so the recipe waits until its servings are entered.
        return `<li class="pick-row">
      <span class="pick-title">${esc(recipe.title)} <small class="muted">servings not stated</small></span>
      <a class="btn sm" href="#/recipe/${encodeURIComponent(recipe.id)}" title="Enter how many servings it makes, then it can be added">Set servings</a>
    </li>`;
      }
      return `<li class="pick-row">
      <span class="pick-title">${esc(recipe.title)}${recipe.kcal === null ? "" : ` <small class="muted">${Math.round(recipe.kcal)} kcal per serving</small>`}</span>
      <button type="button" class="btn sm${recipe.inPlate ? "" : " primary"}" data-action="plate-toggle" data-recipe-id="${esc(recipe.id)}" aria-pressed="${recipe.inPlate}">${recipe.inPlate ? "Remove" : "Add"}</button>
    </li>`;
    })
    .join("");
  return `<div id="day-recipes"><ul class="pick-list">${rows}</ul></div>`;
}

function dateBox(view: DayView): string {
  return `<input type="date" data-role="day-date" value="${esc(view.date)}" aria-label="Day">`;
}

function planPanels(view: DayView): string {
  const rows = view.plate
    .map(
      (meal) => `<li class="meal-row">
      <div class="meal-main"><b>${esc(meal.title)}</b>
        <small class="muted">${meal.kcalPerServing === null ? "" : `${Math.round(meal.kcalPerServing)} kcal per serving`}${meal.missing ? ` · <span class="skipped">${meal.missing} ingredient${meal.missing === 1 ? "" : "s"} not counted</span>` : ""}</small>
        <input type="text" class="note-input" list="meal-labels" maxlength="60" placeholder="Note (optional), e.g. lunch" value="${esc(meal.note)}" data-role="plate-note" data-recipe-id="${esc(meal.recipeId)}" aria-label="Note for ${esc(meal.title)}"></div>
      <label class="servings-box">Servings <input type="number" min="0.1" max="50" step="any" value="${meal.servings}" data-role="plate-servings" data-recipe-id="${esc(meal.recipeId)}" aria-label="Servings of ${esc(meal.title)}"></label>
      <button type="button" class="btn sm" data-action="log-one" data-recipe-id="${esc(meal.recipeId)}">I ate this</button>
      <button type="button" class="icon-btn" data-action="plate-remove" data-recipe-id="${esc(meal.recipeId)}" aria-label="Remove ${esc(meal.title)}">×</button>
    </li>`,
    )
    .join("");
  const plate = view.plate.length
    ? `<ul class="meal-list">${rows}</ul>
      <div class="log-all">
        <button type="button" class="btn primary" data-action="log-all">I ate all of these</button>
        <button type="button" class="btn" data-action="plate-clear">Clear</button>
      </div>
      <label class="check"><input type="checkbox" data-role="plate-use-pantry"${view.usePantry ? " checked" : ""}> Also take what these use out of my pantry</label>
      <p class="note">"I ate this" adds a meal to ${esc(view.dateLabel.toLowerCase())}, the day shown at the top, so it counts toward that day's totals.</p>`
    : `<p class="muted">Pick meals from the list to try a combination. Each starts at 1 serving.</p>`;
  const missingMeals = view.plate.filter((meal) => meal.missing > 0).length;
  const totals = totalsPanel(
    "Combination totals",
    `${view.plate.length} meal${view.plate.length === 1 ? "" : "s"} together`,
    view.plateTotals,
    missingMeals,
    view.plate.length ? null : "Add a meal to see its nutrients here.",
    goalsHtml(view.plateTotals, view.goals, "Against your daily goals"),
  );
  return `<div class="day-layout">
    <div>
      <section class="panel"><h2>Pick meals</h2>
        <label class="field"><span>Find a saved recipe</span>
          <input type="search" data-role="day-filter" value="${esc(view.filter)}" placeholder="Search your recipes" autocomplete="off"></label>
        ${dayRecipesHtml(view)}
      </section>
      <section class="panel"><h2>Your combination</h2>${plate}</section>
    </div>
    <div>${statusMessage(view.nutritionStatus)}${totals}</div>
  </div>`;
}

/** The logged meals of the day shown, each with servings and a note that can be changed, or how to log one. */
/** A single food from Quick add: its icon, name and amount, with its note; no recipe to open, no servings. */
function foodRow(meal: EntryRow): string {
  const icon = singleFoodIcon(meal.title);
  return `<li class="meal-row food-row">
      <span class="tile tone-${icon.tone} meal-food-icon" aria-hidden="true">${icon.emoji}</span>
      <div class="meal-main"><b>${esc(meal.title)}</b>
        <small class="muted">${esc(meal.food ?? "")} · ${Math.round(meal.kcalPerServing)} kcal</small>
        <input type="text" class="note-input" list="meal-labels" maxlength="60" placeholder="Note (optional), e.g. lunch" value="${esc(meal.note)}" data-role="entry-note" data-entry-id="${esc(meal.id)}" aria-label="Note for ${esc(meal.title)}"></div>
      <button type="button" class="icon-btn star-btn${meal.usual ? " on" : ""}" data-action="entry-star" data-entry-id="${esc(meal.id)}" aria-pressed="${meal.usual}" aria-label="${meal.usual ? `Remove ${esc(meal.title)} from your usual foods` : `Save ${esc(meal.title)} as a usual food`}" title="${meal.usual ? "Remove from your usual foods" : "Save as a usual food"}">${meal.usual ? "★" : "☆"}</button>
      <button type="button" class="icon-btn" data-action="entry-remove" data-entry-id="${esc(meal.id)}" aria-label="Remove ${esc(meal.title)} from this day">×</button>
    </li>`;
}

/** The starred foods as chips under What you ate, each adding itself to the day shown in one tap. */
function usualChips(view: DayView): string {
  if (!view.usuals.length) return "";
  const chips = view.usuals
    .map((usual) => {
      const icon = singleFoodIcon(usual.title);
      return `<button type="button" class="chip usual-chip" data-action="usual-add" data-usual-id="${esc(usual.id)}" aria-label="Add ${esc(usual.title)}, ${esc(usual.amount)}"><span aria-hidden="true">${icon.emoji}</span> ${esc(shortFoodName(usual.title))} <small class="usual-amount">${esc(usual.amount.replace(/ · .*$/, ""))}</small></button>`;
    })
    .join("");
  return `<div class="usual-chips" role="group" aria-label="Your usual foods: tap one to add it"><span class="usual-chips-label">Add a usual:</span>${chips}</div>`;
}

/** "Same as yesterday": the day before's meals copied onto the day shown in one tap, with how much that is. */
function copyDayHtml(view: DayView): string {
  const copy = view.copyFrom;
  if (!copy) return "";
  return `<div class="day-copy">
    <button type="button" class="btn sm" data-action="day-copy">Same as ${esc(copy.label)}</button>
    <small class="muted">${copy.meals} meal${copy.meals === 1 ? "" : "s"} · ${Math.round(copy.kcal).toLocaleString("en-US")} kcal</small>
  </div>`;
}

function mealsPanel(view: DayView): string {
  const rows = view.entries
    .map((meal) =>
      meal.food !== null
        ? foodRow(meal)
        : `<li class="meal-row">
      <div class="meal-main"><b>${meal.recipeSaved ? `<a href="#/recipe/${encodeURIComponent(meal.recipeId)}">${esc(meal.title)}</a>` : esc(meal.title)}</b>
        <small class="muted">${Math.round(meal.kcalPerServing)} kcal per serving${meal.missing ? ` · <span class="skipped">${meal.missing} ingredient${meal.missing === 1 ? "" : "s"} not counted</span>` : ""}</small>
        <input type="text" class="note-input" list="meal-labels" maxlength="60" placeholder="Note (optional), e.g. lunch" value="${esc(meal.note)}" data-role="entry-note" data-entry-id="${esc(meal.id)}" aria-label="Note for ${esc(meal.title)}"></div>
      <label class="servings-box">Servings <input type="number" min="0.1" max="50" step="any" value="${meal.servings}" data-role="entry-servings" data-entry-id="${esc(meal.id)}" aria-label="Servings of ${esc(meal.title)}"></label>
      <button type="button" class="icon-btn" data-action="entry-remove" data-entry-id="${esc(meal.id)}" aria-label="Remove ${esc(meal.title)} from this day">×</button>
    </li>`,
    )
    .join("");
  const meals = view.entries.length
    ? `<ul class="meal-list">${rows}</ul>`
    : emptyState({
        art: "plate",
        title: `Nothing logged for ${view.dateLabel.toLowerCase()}`,
        text: 'Use Quick add for a single food, or open a recipe and tap "I ate this".',
        // With recipes saved, the quickest way to one is My recipes; with none, finding one.
        action: view.savedCount
          ? `<a class="btn primary" href="#/kitchen">My recipes</a>`
          : `<a class="btn primary" href="#/search">Find a recipe</a>`,
        size: "small",
      });
  const count = view.entries.length;
  return `<section class="panel day-meals" id="day-meals">
    <div class="panel-head"><h2>What you ate${count ? ` <span class="count">${count}</span>` : ""}</h2>
      <button type="button" class="btn sm primary" data-action="quick-open">+ Quick add</button></div>
    ${usualChips(view)}
    ${copyDayHtml(view)}
    ${meals}
  </section>`;
}

/** What the card says about leftovers that have been kept a while. */
const FRESHNESS_WARNING: Record<Freshness, string> = {
  fine: "",
  "eat-soon": "Eat today or freeze",
  "throw-out": "Probably time to throw out",
};

function leftoverRow(leftover: LeftoverRow): string {
  const servings = `${formatCount(leftover.servings)} serving${leftover.servings === 1 ? "" : "s"} left`;
  const warning = FRESHNESS_WARNING[leftover.freshness];
  return `<li class="leftover-row">
      <div class="leftover-main">
        <b>${esc(leftover.title)}</b>
        <span class="leftover-meta"><span class="age-chip${leftover.freshness === "throw-out" ? " old" : ""}">${esc(leftover.age)}</span>
          <small class="muted">${servings} · ${Math.round(leftover.kcalPerServing)} kcal each</small></span>
        ${warning ? `<p class="leftover-warning">${warning}</p>` : ""}
      </div>
      <div class="leftover-actions">
        <button type="button" class="btn sm primary" data-action="leftover-eat" data-leftover-id="${esc(leftover.id)}">${leftover.servings > 1 ? "Eat 1 serving" : "Eat the rest"}</button>
        <button type="button" class="btn sm" data-action="leftover-toss" data-leftover-id="${esc(leftover.id)}" aria-label="Throw out ${esc(leftover.title)}">Throw out</button>
      </div>
    </li>`;
}

/**
 * The leftovers kept from meals: each with how old it is, how many servings are left, "Eat 1 serving" and "Throw out",
 * and a nudge once it has been kept a while. Left out when there are none.
 */
function leftoversPanel(view: DayView): string {
  if (!view.leftovers.length) return "";
  const kept = view.leftovers.some((leftover) => leftover.freshness !== "fine");
  return `<section class="panel day-leftovers leftovers-card" id="day-leftovers">
    <div class="leftovers-head">${drawing("fridge", "leftovers-art")}<h2>Leftovers <span class="count">${view.leftovers.length}</span></h2></div>
    <ul class="leftover-list">${view.leftovers.map(leftoverRow).join("")}</ul>
    ${kept ? `<p class="note">Cooked food generally keeps 3 to 4 days in the fridge, and much longer frozen (USDA). A guide, not a rule.</p>` : ""}
  </section>`;
}

/** The meals planned on the calendar for the day shown: the reminder that greets the day. */
function plannedPanel(view: DayView): string {
  if (!view.planned.length) return "";
  const rows = view.planned
    .map((plan) => planRowHtml(plan, { canEat: !view.isFuture, canCook: view.isToday || view.isFuture }))
    .join("");
  return `<section class="panel day-planned">
    <div class="panel-head"><h2>Planned for ${view.isToday ? "today" : esc(view.dateLabel)}</h2><a class="btn sm" href="#/calendar/${esc(view.date)}">Calendar</a></div>
    <ul class="plan-list">${rows}</ul>
  </section>`;
}

/** "Plan a meal": trying saved recipes together before eating them, folded until it is opened. */
function planSection(view: DayView): string {
  const toggle = `<button type="button" class="btn${view.planOpen ? "" : " primary"}" data-action="toggle-plan" aria-expanded="${view.planOpen}" aria-controls="plan-body">${view.planOpen ? "Close" : "Plan a meal"}</button>`;
  return `<section class="plan-section" id="plan-section">
    <div class="panel-head"><h2>Plan a meal</h2>${toggle}</div>
    <p class="muted">Try saved recipes together to see their nutrients before you eat them, then log them in one go.</p>
    ${view.planOpen ? `<div id="plan-body">${planPanels(view)}</div>` : ""}
  </section>`;
}

/**
 * Today: one page, no tabs. The day shown (today unless the arrows chose another) with its goals, the meals eaten,
 * all its nutrients and the last 7 days as bars; then "Plan a meal" at the bottom. On a wide screen the nutrients sit on the right.
 */
export function dayPage(view: DayView): string {
  const missingMeals = view.entries.filter((meal) => meal.missing > 0).length;
  const totals = totalsPanel(
    `${esc(view.dateLabel)}'s nutrients`,
    `${view.entries.length} meal${view.entries.length === 1 ? "" : "s"} eaten`,
    view.dayTotals,
    missingMeals,
    view.entries.length ? null : "Log a meal to see this day's nutrients.",
    "",
  );
  return `${header("day")}<main class="page today">
    ${pageHead({ title: view.dateLabel })}
    <div class="day-nav">
      <button type="button" class="btn sm" data-action="day-prev" aria-label="Previous day">←</button>
      ${dateBox(view)}
      <button type="button" class="btn sm" data-action="day-next" aria-label="Next day">→</button>
      ${view.isToday ? "" : `<button type="button" class="btn sm" data-action="day-today">Back to today</button>`}
    </div>
    ${plannedPanel(view)}
    <div class="today-grid">
      <section class="panel day-goals">${goalsHtml(view.dayTotals, view.goals, "Your daily goals")}</section>
      ${mealsPanel(view)}
      ${leftoversPanel(view)}
      <div class="day-totals">${statusMessage(view.nutritionStatus)}${totals}</div>
      ${weekPanel(view.week)}
    </div>
    ${planSection(view)}
    ${mealLabelSuggestions()}
    ${view.quick ? quickAddSheet(view.quick) : ""}
  </main>`;
}

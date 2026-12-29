import {
  commit,
  commitWithUndo,
  ensureFoods,
  foodsState,
  foundRecipes,
  getData,
  getFoodDb,
  render,
  savedRecipe,
  toast,
} from "../app";
import { confirmAction } from "../confirm";
import { describeDay, isDateString, parseServings, shiftDate, shortDay, todayString } from "../domain/daily";
import { cleanDayRules, weekdayKey } from "../domain/dayRules";
import { eatByText } from "../domain/leftovers";
import {
  addPlan,
  isMealTime,
  monthGrid,
  monthLabel,
  monthOf,
  plansOn,
  shiftMonth,
  weekFrom,
  weekLabel,
} from "../domain/plans";
import { addToShopping, missingForPlans, shoppingKey, weekAlreadyOnList } from "../domain/shopping";
import { changeSettings, newId, saveRecipe } from "../domain/state";
import type { DayRule, MealTime, PlannedMeal, Recipe } from "../domain/types";
import {
  DEFAULT_WEEK_OPTIONS,
  pickedRecipes,
  planWeek,
  refreshWeek,
  swapDinner,
  type WeekInput,
  type WeekOptions,
  type WeekPlan,
  weekCuisines,
} from "../domain/weekPlan";
import { currentRoute } from "../router";
import { loadSearchData, searchData } from "../services/searchData";
import { type CalendarMode, type CalendarView, calendarPage, calendarRecipesHtml } from "../views/calendar";
import type { WeekPreview, WeekShopping } from "../views/weekPlan";
import { cookPlanned, eatPlanned, planRecipe, planRow, removePlanned, sendToPhoneCalendar } from "./mealActions";
import type { PageController } from "./page";

const MODE_KEY = "mise.calendarView";

/** Week or Month, as last chosen on this device; Week unless changed. */
function savedMode(): CalendarMode {
  try {
    return localStorage.getItem(MODE_KEY) === "month" ? "month" : "week";
  } catch {
    return "week";
  }
}

let mode = savedMode();
/** The first day of the week shown: today, unless the arrows moved it. */
let weekStart = todayString();
let month = monthOf(todayString());
let selected = todayString();
let filter = "";
let meal: MealTime | "" = "";
let servings = 1;

/**
 * The week being suggested: its first day, the recipe picked for each night (null until the first pick, which waits for
 * the recipes and the food data), and the recipes already turned down for each night. Null when none is shown.
 */
let suggested: { start: string; picked: Map<string, string> | null; seen: Map<string, Set<string>> } | null = null;
/** False while the recipes and food data load, so "Picking dinners…" shows before the work starts. */
let readyToPick = false;
/** The choices for the week, kept while the app is open. The usual week is saved with the settings instead. */
let options: WeekOptions = DEFAULT_WEEK_OPTIONS;
let panel: "options" | "days" | null = null;
let openDay: string | null = null;
/** What the person doesn't want from the week's things to buy, by `shoppingKey`. */
const unticked = new Set<string>();
let haveOpen = false;

/** Starts a suggested week: shows that it's working, loads what it needs, and then picks. */
async function startWeek(): Promise<void> {
  const start = weekStart;
  suggested = { start, picked: null, seen: new Map() };
  readyToPick = false;
  unticked.clear();
  ensureFoods();
  render();
  document.getElementById("week-preview-title")?.focus();
  // Without the collections, the week still works with saved recipes, and says so.
  await loadSearchData().catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve)); // lets "Picking dinners…" show before the work starts
  readyToPick = true;
  if (currentRoute().name === "calendar") render();
}

function weekInput(start: string): WeekInput | null {
  const foods = getFoodDb();
  if (!foods || !readyToPick) return null;
  const loaded = searchData();
  return {
    data: getData(),
    foods,
    start,
    today: todayString(),
    servings,
    options,
    // Without the facts, a new recipe can't be held against the profile, so none are suggested.
    ...(loaded && !loaded.factsMissing
      ? { collections: { recipes: allCollections(loaded), facts: loaded.facts } }
      : {}),
  };
}

let joined: { from: ReturnType<typeof searchData>; recipes: Recipe[] } | null = null;

/** Both collections as one list, the same list each time so the planner can tell that nothing changed. */
function allCollections(loaded: NonNullable<ReturnType<typeof searchData>>): Recipe[] {
  if (joined?.from !== loaded) joined = { from: loaded, recipes: [...loaded.mealdb, ...loaded.wikibooks] };
  return joined.recipes;
}

/** The suggested week with the recipes picked so far, brought up to date with what is saved now. */
function suggestedWeek(): WeekPlan | null {
  const input = suggested && weekInput(suggested.start);
  if (!suggested || !input) return null;
  const week = suggested.picked ? refreshWeek(input, suggested.picked) : planWeek(input);
  suggested.picked = pickedRecipes(week);
  return week;
}

/** The suggested dinners as planned meals, and the new recipes among them. */
function dinnersOf(week: WeekPlan): { plans: Omit<PlannedMeal, "id">[]; newRecipes: Recipe[] } {
  const nights = week.nights.filter((night) => night.kind === "recipe");
  return {
    plans: nights.map(({ date, recipe, servings: count }) => ({
      date,
      recipeId: recipe.id,
      title: recipe.title,
      servings: count,
      meal: "dinner",
    })),
    newRecipes: nights.filter((night) => night.isNew).map((night) => night.recipe),
  };
}

const shoppingLabel = () => `Meals for ${weekLabel(weekStart)}`;

/** What these meals need, compared with the pantry. */
function shoppingFor(plans: PlannedMeal[], recipes: Recipe[]): WeekShopping {
  const { pantry, shopping } = getData();
  const label = shoppingLabel();
  return {
    ...missingForPlans(plans, recipes, pantry, getFoodDb(), label),
    unticked,
    haveOpen,
    onList: weekAlreadyOnList(shopping, label),
  };
}

function weekPreview(): WeekPreview | null {
  if (!suggested) return null;
  const input = weekInput(suggested.start);
  const week = suggestedWeek();
  if (!input || !week) return { status: foodsState() === "failed" ? "failed" : "loading" };
  const { plans, newRecipes } = dinnersOf(week);
  for (const recipe of newRecipes) foundRecipes.set(recipe.id, recipe); // so each can be opened and read
  const all = [...weekPlansAhead(), ...plans.map((plan) => ({ ...plan, id: "" }))];
  return {
    status: "ready",
    week,
    servings,
    options,
    cuisines: weekCuisines(input),
    dayRules: getData().settings.dayRules ?? {},
    panel,
    openDay,
    newUnavailable: !input.collections && options.from !== "saved",
    shopping: shoppingFor(all, [...getData().recipes, ...newRecipes]),
    dayName: (date) => describeDay(date, todayString()),
  };
}

/** Redraws and puts the focus back on the control that was used. */
function renderKeeping(selector: string): void {
  render();
  document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
}

/** Changes this week's options and picks again from the start. */
function changeOptions(changes: Partial<WeekOptions>, id: string): void {
  options = { ...options, ...changes };
  if (suggested) suggested = { ...suggested, picked: null, seen: new Map() };
  renderKeeping(`#${id}`);
}

/** Saves a change to the open day of the usual week. That day's dinner is picked again; the others stay. */
function changeDay(changes: { [Key in keyof DayRule]: DayRule[Key] | undefined }, id: string): void {
  if (openDay === null) return;
  const rules = getData().settings.dayRules ?? {};
  const dayRules = cleanDayRules({ ...rules, [openDay]: { ...rules[openDay], ...changes } }) ?? {};
  if (commit(changeSettings(getData(), { dayRules }))) toast("Your usual week is saved");
  const day = openDay;
  for (const date of [...(suggested?.picked?.keys() ?? [])]) {
    if (weekdayKey(date) === day) suggested?.picked?.delete(date);
  }
  renderKeeping(`#${id}`);
}

function swapNight(date: string): void {
  const input = suggested && weekInput(suggested.start);
  const week = suggestedWeek();
  if (!suggested || !input || !week) return;
  const seen = suggested.seen.get(date) ?? new Set();
  suggested.seen.set(date, seen);
  const next = swapDinner(input, week, date, seen);
  if (!next) {
    toast("No other recipe fits that night. Try changing the options or your usual week.");
    return;
  }
  suggested.picked = pickedRecipes(next);
  render();
  document.querySelector<HTMLElement>(`[data-action="week-swap"][data-date="${date}"]`)?.focus({ preventScroll: true });
}

/** Puts the suggested dinners on the calendar, all at once, with Undo. */
function acceptWeek(): void {
  const week = suggestedWeek();
  if (!week) return;
  const before = getData();
  const { plans, newRecipes } = dinnersOf(week);
  let next = newRecipes.reduce(saveRecipe, before);
  for (const plan of plans) next = addPlan(next, { ...plan, id: newId("plan") });
  const planned = next.plans.length - before.plans.length;
  if (planned < plans.length) {
    toast("Your calendar is full. Remove some old plans first.");
    return;
  }
  suggested = null;
  mode = "week";
  const saved = newRecipes.length ? ` and saved ${plural(newRecipes.length, "new recipe")} to My recipes` : "";
  commitWithUndo(next, `Planned ${plural(planned, "dinner")}${saved}`);
  render();
}

/** The meals planned in the week shown, leaving out days that have passed. */
function weekPlansAhead(): PlannedMeal[] {
  const today = todayString();
  const days = weekFrom(weekStart).filter((date) => date >= today);
  return getData().plans.filter((plan) => days.includes(plan.date));
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Puts what the week's planned meals need, beyond the pantry and what was unticked, on the shopping list. */
function addWeekToShopping(): void {
  const data = getData();
  const week = shoppingFor(weekPlansAhead(), data.recipes);
  const result = addToShopping(
    data,
    week.items.filter((item) => !unticked.has(shoppingKey(item))),
  );
  const count = result.added + result.updated;
  if (!count) {
    toast("Nothing was added. Your shopping list may be full.");
    return;
  }
  commitWithUndo(
    result.data,
    `Added ${plural(count, "item")} for ${plural(week.meals, "meal")} to your shopping list`,
    { open: { label: "Open", href: "#/shopping" } },
  );
  render();
}

function viewData(): CalendarView {
  const data = getData();
  const today = todayString();
  const words = filter.trim().toLowerCase();
  const recipes = data.recipes
    .filter((recipe) => !words || recipe.title.toLowerCase().includes(words))
    .map((recipe) => ({ id: recipe.id, title: recipe.title }));
  return {
    mode,
    week: weekFrom(weekStart).map((date) => {
      const name = describeDay(date, today);
      return {
        date,
        name,
        // "Today" and "Tomorrow" also get their date; other days already show it.
        dateText: name === "Today" || name === "Tomorrow" ? shortDay(date) : "",
        isToday: date === today,
        plans: plansOn(data.plans, date).map(planRow),
        leftovers:
          date === today
            ? data.leftovers.map((leftover) => ({
                title: leftover.title,
                servings: leftover.servings,
                eatBy: eatByText(leftover.made, today),
              }))
            : [],
      };
    }),
    weekLabel: weekLabel(weekStart),
    isThisWeek: weekStart === today,
    month,
    monthLabel: monthLabel(month),
    isThisMonth: month === monthOf(today),
    weeks: monthGrid(month).map((week) =>
      week.map((date) => ({
        date,
        label: describeDay(date, today),
        day: Number(date.slice(8)),
        inMonth: monthOf(date) === month,
        isToday: date === today,
        isPast: date < today,
        planned: data.plans.filter((plan) => plan.date === date).length,
      })),
    ),
    selected,
    selectedLabel: describeDay(selected, today),
    selectedPast: selected < today,
    plans: plansOn(data.plans, selected).map(planRow),
    recipes,
    savedCount: data.recipes.length,
    filter,
    meal,
    servings,
    shopping: weekPlansAhead().length ? shoppingFor(weekPlansAhead(), data.recipes) : null,
    canPlanWeek: shiftDate(weekStart, 6) >= today,
    preview: weekPreview(),
  };
}

/** The Calendar tab, at #/calendar, or #/calendar/2026-11-14 to open on that day. */
export const calendarController: PageController = {
  handles: (route) => route.name === "calendar",

  enter(route) {
    const date = route.name === "calendar" && route.date && isDateString(route.date) ? route.date : todayString();
    selected = date;
    month = monthOf(date);
    // A day within the next week shows in it; a later one starts its own week.
    weekStart = date < shiftDate(todayString(), 7) ? todayString() : date;
    filter = "";
    // Coming back from a recipe in the suggested week finds it as it was; another day or week starts over.
    if (suggested?.start !== weekStart) suggested = null;
  },

  render: () => calendarPage(viewData()),

  afterRender() {
    if (weekPlansAhead().length) ensureFoods(); // the pantry's amounts are compared using the food data
  },

  action(name, element) {
    const planId = element.dataset.planId ?? "";
    switch (name) {
      case "week-plan":
        void startWeek();
        break;
      case "week-panel": {
        const chosen = element.dataset.panel === "days" ? "days" : "options";
        panel = panel === chosen ? null : chosen;
        renderKeeping(`[data-panel="${chosen}"]`);
        break;
      }
      case "week-day": {
        const day = element.dataset.day ?? "";
        openDay = openDay === day ? null : day;
        renderKeeping(`[data-action="week-day"][data-day="${day}"]`);
        break;
      }
      case "week-have":
        haveOpen = !haveOpen;
        renderKeeping('[data-action="week-have"]');
        break;
      case "week-swap":
        swapNight(element.dataset.date ?? "");
        break;
      case "week-accept":
        acceptWeek();
        break;
      case "week-cancel":
        suggested = null;
        render();
        break;
      case "cal-mode":
        suggested = null;
        mode = element.dataset.mode === "month" ? "month" : "week";
        month = monthOf(mode === "month" ? selected : month);
        try {
          localStorage.setItem(MODE_KEY, mode);
        } catch {
          // A private window may not keep it; the calendar then opens on the week again.
        }
        render();
        break;
      case "cal-step": {
        const step = Number(element.dataset.step) || 0;
        if (mode === "month") month = shiftMonth(month, step);
        else {
          // The day shown below follows the week, so it never shows a day that isn't in the list.
          weekStart = shiftDate(weekStart, step * 7);
          selected = weekStart;
        }
        render();
        break;
      }
      case "cal-today":
        selected = todayString();
        weekStart = selected;
        month = monthOf(selected);
        render();
        break;
      case "cal-pick":
        if (!isDateString(element.dataset.date ?? "")) return;
        selected = element.dataset.date as string;
        month = monthOf(selected);
        render();
        // On a phone the day's meals sit below the month, so bring them into view.
        if (window.matchMedia("(max-width: 860px)").matches)
          document.getElementById("cal-dayplan")?.scrollIntoView({ behavior: "smooth", block: "start" });
        break;
      case "cal-plan": {
        const recipe = savedRecipe(element.dataset.recipeId ?? "");
        if (!recipe) return;
        planRecipe(recipe, selected, servings, meal, false);
        filter = "";
        render();
        break;
      }
      case "plan-eat":
        eatPlanned(planId);
        break;
      case "plan-cook":
        cookPlanned(planId);
        break;
      case "plan-phone":
        sendToPhoneCalendar(planId);
        break;
      case "plan-remove":
        removePlanned(planId);
        break;
      case "shop-week":
        // Adding the same week twice would double every amount, so the person is asked first.
        if (!weekAlreadyOnList(getData().shopping, shoppingLabel())) {
          addWeekToShopping();
          break;
        }
        void confirmAction({
          title: "Add this week again?",
          text: "This week's meals are already on your shopping list and not bought yet. Adding them again would double every amount.",
          confirmLabel: "Add again",
        }).then((sure) => {
          if (sure) addWeekToShopping();
        });
        break;
    }
  },

  change(target) {
    const { role } = target.dataset;
    switch (role) {
      case "cal-meal":
        meal = isMealTime(target.value) ? target.value : "";
        break;
      case "cal-servings":
      case "week-servings": {
        const parsed = parseServings(target.value);
        if (parsed === null) toast("Enter a number of servings between 0.1 and 50.");
        else servings = parsed;
        // The pantry may no longer have enough, so the suggested week's reasons change.
        if (parsed === null || suggested) renderKeeping(`[data-role="${role}"]`);
        break;
      }
      case "week-from":
        changeOptions({ from: target.value === "saved" || target.value === "new" ? target.value : "both" }, role);
        break;
      case "week-cuisine":
        changeOptions({ cuisine: target.value }, role);
        break;
      case "week-time":
        changeOptions({ maxMinutes: Number(target.value) || null }, role);
        break;
      case "week-pantry":
        changeOptions({ usePantry: target.checked }, role);
        break;
      case "day-skip":
        changeDay({ skip: target.checked || undefined }, role);
        break;
      case "day-time":
        changeDay({ maxMinutes: Number(target.value) || undefined }, role);
        break;
      case "day-food":
        changeDay(
          { food: target.value === "vegetarian" || target.value === "meat-or-fish" ? target.value : undefined },
          role,
        );
        break;
      case "day-servings": {
        const parsed = target.value.trim() ? parseServings(target.value) : undefined;
        if (parsed === null) {
          toast("Enter a number of servings between 0.1 and 50, or leave it empty.");
          renderKeeping("#day-servings");
        } else changeDay({ servings: parsed }, role);
        break;
      }
      case "week-buy": {
        const key = target.dataset.key ?? "";
        if (target.checked) unticked.delete(key);
        else unticked.add(key);
        renderKeeping(`[data-role="week-buy"][data-key="${CSS.escape(key)}"]`);
        break;
      }
    }
  },

  input(target) {
    if (target.dataset.role !== "cal-filter") return;
    filter = target.value; // refresh only the list, so the box keeps focus while typing
    const list = document.getElementById("cal-recipes");
    if (list) list.outerHTML = calendarRecipesHtml(viewData());
  },
};

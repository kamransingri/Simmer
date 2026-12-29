/**
 * "Plan my week", on a page of its own in two steps: choosing the meals (#/plan), then what to buy for them
 * (#/plan-shopping). Each address may end in the week's first day; without one it is today's week.
 */
import {
  commit,
  commitWithUndo,
  ensureFoods,
  foodsState,
  foundRecipes,
  getData,
  getFoodDb,
  render,
  toast,
} from "../app";
import { confirmAction } from "../confirm";
import { DEFAULT_COOK_DAYS, plansToCook } from "../domain/batches";
import { describeDay, isDateString, parseServings, todayString } from "../domain/daily";
import { cleanCooking, cleanDayRules, WEEKDAYS, weekdayKey } from "../domain/dayRules";
import { addPlan, weekFrom, weekLabel } from "../domain/plans";
import { addToShopping, missingForPlans, shoppingKey, weekAlreadyOnList } from "../domain/shopping";
import { changeSettings, newId, saveRecipe } from "../domain/state";
import type { DayRule, MealTime, PlannedMeal, Recipe, Settings } from "../domain/types";
import {
  DEFAULT_WEEK_OPTIONS,
  pickedRecipes,
  planWeek,
  refreshWeek,
  swapMeal,
  type WeekInput,
  type WeekOptions,
  type WeekPlan,
  weekCuisines,
} from "../domain/weekPlan";
import { currentRoute, goTo } from "../router";
import { loadSearchData, searchData } from "../services/searchData";
import { type PlanPageView, planPage, planShoppingPage, type WeekShopping } from "../views/weekPlan";
import type { PageController } from "./page";

/** The first day of the week being planned or shopped for. */
let start = todayString();
/**
 * The week being suggested: its first day, the recipe picked for each pot (null until the first pick, which waits for
 * the recipes and the food data), and the recipes already turned down for each. Null when none is shown.
 */
let suggested: { start: string; picked: Map<string, string> | null; seen: Map<string, Set<string>> } | null = null;
/** False while the recipes and food data load, so "Picking your meals…" shows before the work starts. */
let readyToPick = false;
/** The choices for the week, kept while the app is open. The usual week is saved with the settings instead. */
let options: WeekOptions = DEFAULT_WEEK_OPTIONS;
let settingsOpen = false;
let openDay: string | null = null;
let needsOpen = false;
let haveOpen = false;
/** What the person doesn't want from the week's things to buy, by `shoppingKey`. */
const unticked = new Set<string>();

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const isPlanning = () => currentRoute().name === "plan";

/** Starts a suggested week: loads what it needs, and then picks. */
async function startWeek(): Promise<void> {
  suggested = { start, picked: null, seen: new Map() };
  readyToPick = false;
  unticked.clear();
  // Without the collections, the week still works with saved recipes, and says so.
  await loadSearchData().catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve)); // lets "Picking your meals…" show before the work starts
  readyToPick = true;
  if (isPlanning()) render();
}

const cookDays = () => getData().settings.cooking?.days ?? DEFAULT_COOK_DAYS;
const usualServings = () => getData().settings.cooking?.servings ?? 1;

/** Today's meals it is too late to plan: breakfast from 11, lunch from 3 in the afternoon. */
function pastMeals(): MealTime[] {
  const hour = new Date().getHours();
  return [...(hour >= 11 ? (["breakfast"] as const) : []), ...(hour >= 15 ? (["lunch"] as const) : [])];
}

function weekInput(): WeekInput | null {
  const foods = getFoodDb();
  if (!foods || !readyToPick) return null;
  const loaded = searchData();
  return {
    data: getData(),
    foods,
    start,
    today: todayString(),
    servings: usualServings(),
    cookDays: cookDays(),
    past: pastMeals(),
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
function suggestedWeek(input: WeekInput | null): WeekPlan | null {
  if (!suggested || !input) return null;
  const week = suggested.picked ? refreshWeek(input, suggested.picked) : planWeek(input);
  suggested.picked = pickedRecipes(week);
  return week;
}

/** The suggested meals as planned ones, those from one pot sharing a batch, and the new recipes among them. */
function mealsOfWeek(week: WeekPlan): { plans: PlannedMeal[]; newRecipes: Recipe[] } {
  const plans: PlannedMeal[] = [];
  const newRecipes: Recipe[] = [];
  const pots = new Map<string, string>();
  for (const meal of week.meals) {
    if (meal.kind !== "recipe" && meal.kind !== "again") continue;
    const { date, recipe, servings } = meal;
    const pot = `${meal.kind === "recipe" ? date : meal.cookedOn} ${meal.meal}`;
    if (meal.kind === "recipe") {
      if (meal.isNew) newRecipes.push(recipe);
      if (meal.days.length > 1) pots.set(pot, newId("batch"));
    }
    const batch = pots.get(pot);
    plans.push({
      id: newId("plan"),
      date,
      recipeId: recipe.id,
      title: recipe.title,
      servings,
      meal: meal.meal,
      ...(batch ? { batch } : {}),
    });
  }
  return { plans, newRecipes };
}

const shoppingLabel = (from: string) => `Meals for ${weekLabel(from)}`;

/** The meals planned in the 7 days from `from`, leaving out days that have passed. */
function plansAhead(from: string): PlannedMeal[] {
  const today = todayString();
  const days = weekFrom(from).filter((date) => date >= today);
  return getData().plans.filter((plan) => days.includes(plan.date));
}

/** What the week's meals need, compared with the pantry: those planned, and `more` that are only suggested yet. */
function shoppingFor(from: string, more: PlannedMeal[] = [], moreRecipes: Recipe[] = []): WeekShopping {
  const { pantry, plans, recipes, shopping } = getData();
  const label = shoppingLabel(from);
  const toCook = plansToCook([...plans, ...more], [...plansAhead(from), ...more]);
  return {
    ...missingForPlans(toCook, [...recipes, ...moreRecipes], pantry, getFoodDb(), label),
    unticked,
    haveOpen,
    onList: weekAlreadyOnList(shopping, label),
  };
}

/** What the planned week needs, for the Calendar's way into the shopping step; null when there is nothing to cook. */
export function weekNeeds(from: string): WeekShopping | null {
  if (!plansAhead(from).length) return null;
  ensureFoods(); // the pantry's amounts are compared using the food data
  const shopping = shoppingFor(from);
  return shopping.meals ? shopping : null;
}

function planView(): PlanPageView {
  const base = {
    start,
    weekLabel: weekLabel(start),
    cookDays: cookDays(),
    servings: usualServings(),
    dayRules: getData().settings.dayRules ?? {},
  };
  const input = weekInput();
  const week = suggestedWeek(input);
  if (!input || !week) return { ...base, status: foodsState() === "failed" ? "failed" : "loading" };
  const { plans, newRecipes } = mealsOfWeek(week);
  for (const recipe of newRecipes) foundRecipes.set(recipe.id, recipe); // so each can be opened and read
  return {
    ...base,
    status: "ready",
    week,
    goals: getData().profile.goals,
    options,
    cuisines: weekCuisines(input),
    settingsOpen,
    openDay,
    newUnavailable: !input.collections && options.from !== "saved",
    shopping: shoppingFor(start, plans, newRecipes),
    needsOpen,
    dayName: (date) => describeDay(date, todayString()),
  };
}

/** Redraws and puts the focus back on the control that was used. */
function renderKeeping(selector: string): void {
  render();
  document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
}

function pickAgain(): void {
  if (suggested) suggested = { ...suggested, picked: null, seen: new Map() };
}

/** Changes this week's options and picks again from the start. */
function changeOptions(changes: Partial<WeekOptions>, id: string): void {
  options = { ...options, ...changes };
  pickAgain();
  renderKeeping(`#${id}`);
}

/** Saves how the person cooks, and picks again to suit it. */
function changeCooking(changes: NonNullable<Settings["cooking"]>, id: string): void {
  const cooking = cleanCooking({ ...getData().settings.cooking, ...changes });
  if (cooking && commit(changeSettings(getData(), { cooking }))) toast("Saved for every week");
  pickAgain();
  renderKeeping(`#${id}`);
}

/** Saves a change to the open day of the usual week. That day's meals are picked again; the others stay. */
function changeDay(changes: { [Key in keyof DayRule]: DayRule[Key] | undefined }, id: string): void {
  if (openDay === null) return;
  const rules = getData().settings.dayRules ?? {};
  const dayRules = cleanDayRules({ ...rules, [openDay]: { ...rules[openDay], ...changes } }) ?? {};
  if (commit(changeSettings(getData(), { dayRules }))) toast("Saved for every week");
  const day = openDay;
  for (const key of [...(suggested?.picked?.keys() ?? [])]) {
    if (weekdayKey(key.slice(0, 10)) === day) suggested?.picked?.delete(key);
  }
  renderKeeping(`#${id}`);
}

/** Gives every day the open day's settings, with Undo. */
function copyDay(): void {
  if (openDay === null) return;
  const rule = getData().settings.dayRules?.[openDay];
  const dayRules = rule ? Object.fromEntries(WEEKDAYS.map(({ key }) => [key, rule])) : {};
  commitWithUndo(changeSettings(getData(), { dayRules }), "Every day now has these settings");
  pickAgain();
  renderKeeping('[data-action="day-copy"]');
}

function swap(key: string): void {
  const input = weekInput();
  const week = suggestedWeek(input);
  if (!suggested || !input || !week) return;
  const seen = suggested.seen.get(key) ?? new Set();
  suggested.seen.set(key, seen);
  const next = swapMeal(input, week, key, seen);
  if (!next) {
    toast("No other recipe fits here. Try changing the settings.");
    return;
  }
  suggested.picked = pickedRecipes(next);
  renderKeeping(`[data-action="week-swap"][data-key="${key}"]`);
}

/** Puts the suggested meals on the calendar, all at once, with Undo, and goes on to what to buy. */
function acceptWeek(): void {
  const week = suggestedWeek(weekInput());
  if (!week) return;
  const before = getData();
  const { plans, newRecipes } = mealsOfWeek(week);
  const next = plans.reduce(addPlan, newRecipes.reduce(saveRecipe, before));
  if (next.plans.length - before.plans.length < plans.length) {
    toast("Your calendar is full. Remove some old plans first.");
    return;
  }
  const saved = newRecipes.length ? ` and saved ${plural(newRecipes.length, "new recipe")} to My recipes` : "";
  commitWithUndo(next, `Planned ${plural(plans.length, "meal")}${saved}`);
  if (getData() === before) return; // it couldn't be saved, and a message said so
  suggested = null;
  goTo(`#/plan-shopping/${start}`);
}

/** Puts what the week's planned meals need, beyond the pantry and what was unticked, on the shopping list. */
function addWeekToShopping(): void {
  const week = shoppingFor(start);
  const result = addToShopping(
    getData(),
    week.items.filter((item) => !unticked.has(shoppingKey(item))),
    getFoodDb(),
  );
  const count = result.added + result.updated;
  if (!count) {
    toast("Nothing was added. Your shopping list may be full.");
    return;
  }
  commitWithUndo(result.data, `Added ${plural(count, "item")} to your shopping list`, {
    open: { label: "Open", href: "#/shopping" },
  });
  render();
}

export const planController: PageController = {
  handles: (route) => route.name === "plan" || route.name === "plan-shopping",

  enter(route) {
    if (route.name !== "plan" && route.name !== "plan-shopping") return;
    const asked = route.start && isDateString(route.start) ? route.start : todayString();
    // A week that began before today still has the days left in it.
    if (start !== asked) unticked.clear();
    start = asked;
    ensureFoods();
    // Coming back from reading a recipe finds the suggested week as it was; another week starts over.
    if (route.name === "plan" && suggested?.start !== start) void startWeek();
  },

  render(route) {
    if (route.name === "plan") return planPage(planView());
    return planShoppingPage({
      weekLabel: weekLabel(start),
      calendarHref: `#/calendar/${start}`,
      planned: plansAhead(start).length,
      shopping: shoppingFor(start),
    });
  },

  action(name, element) {
    switch (name) {
      case "plan-settings":
        settingsOpen = !settingsOpen;
        renderKeeping('[data-action="plan-settings"]');
        break;
      case "week-day": {
        const day = element.dataset.day ?? "";
        openDay = openDay === day ? null : day;
        renderKeeping(`[data-action="week-day"][data-day="${day}"]`);
        break;
      }
      case "day-copy":
        copyDay();
        break;
      case "week-needs":
        needsOpen = !needsOpen;
        renderKeeping('[data-action="week-needs"]');
        break;
      case "week-have":
        haveOpen = !haveOpen;
        renderKeeping('[data-action="week-have"]');
        break;
      case "week-swap":
        swap(element.dataset.key ?? "");
        break;
      case "week-accept":
        acceptWeek();
        break;
      case "week-cancel":
        suggested = null;
        goTo("#/calendar");
        break;
      case "shop-week":
        // Adding the same week twice would double every amount, so the person is asked first.
        if (!weekAlreadyOnList(getData().shopping, shoppingLabel(start))) {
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
    const { role = "" } = target.dataset;
    switch (role) {
      case "cook-days":
        changeCooking({ days: Number(target.value) }, role);
        break;
      case "week-servings": {
        const servings = parseServings(target.value);
        if (servings === null) {
          toast("Enter a number of servings between 0.1 and 50.");
          renderKeeping("#week-servings");
        } else changeCooking({ servings }, role);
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
      case "day-breakfast":
        changeDay({ breakfast: target.checked || undefined }, role);
        break;
      case "day-lunch":
        changeDay({ lunch: target.checked || undefined }, role);
        break;
      case "day-dinner":
        changeDay({ skip: target.checked ? undefined : true }, role);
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
};

import {
  caloriesPerServing,
  commit,
  commitWithUndo,
  ensureFoods,
  getData,
  getFoodDb,
  mealNutritionFor,
  nutritionFor,
  render,
  savedRecipe,
  toast,
} from "../app";
import {
  cleanNote,
  describeDay,
  entriesOn,
  isDateString,
  newLogEntry,
  parseServings,
  shiftDate,
  sumMeals,
  todayString,
  weekdayOf,
} from "../domain/daily";
import { dayCopy } from "../domain/eatAgain";
import { progressSummary } from "../domain/goals";
import { ageInDays, ageText, freshness, leftoverText, servingsToEat } from "../domain/leftovers";
import { MACROS, type Macro } from "../domain/macros";
import { N } from "../domain/nutrition";
import { planUseUpForServings } from "../domain/pantry";
import { plansOn } from "../domain/plans";
import { formatCount } from "../domain/quickAdd";
import { servingsKnown } from "../domain/servings";
import {
  addLogEntries,
  applyPantryChanges,
  eatLeftover,
  removeLogEntry,
  setLogNote,
  setLogServings,
  throwOutLeftover,
} from "../domain/state";
import type { Recipe } from "../domain/types";
import { usualFor } from "../domain/usualFoods";
import { lastDays, loggedAverage } from "../domain/week";
import { type DayView, dayPage, dayRecipesHtml, type PlateRow } from "../views/day";
import type { WeekChoice, WeekNutrient, WeekView } from "../views/week";
import { askToKeepLeftovers, type LoggedMeal } from "./leftovers";
import { cookPlanned, eatPlanned, planRow, removePlanned, sendToPhoneCalendar } from "./mealActions";
import type { PageController } from "./page";
import {
  quickAction,
  quickAddView,
  quickAfterRender,
  quickChange,
  quickInput,
  quickSubmit,
  resetQuickAdd,
} from "./quickAdd";

/** A meal in the combination being tried, kept only while the page is open. */
interface PlateItem {
  recipeId: string;
  servings: number;
  note: string;
}

const WEEK_CHOICES: WeekChoice[] = ["all", "kcal", "protein", "carbs", "fat"];
const WEEK_CHART_KEY = "mise.week";

/** What the last 7 days' bars show, as last chosen on this device: calories split by source unless changed. */
function savedWeekChart(): { choice: WeekChoice; hidden: Macro[] } {
  try {
    const saved = JSON.parse(localStorage.getItem(WEEK_CHART_KEY) ?? "null") as { choice?: unknown; hidden?: unknown };
    const hiddenList: unknown[] = Array.isArray(saved?.hidden) ? saved.hidden : [];
    const hidden = MACROS.filter((macro) => hiddenList.includes(macro));
    return {
      choice: WEEK_CHOICES.find((choice) => choice === saved?.choice) ?? "all",
      hidden: hidden.length < MACROS.length ? hidden : [],
    };
  } catch {
    return { choice: "all", hidden: [] };
  }
}

function saveWeekChart(): void {
  try {
    localStorage.setItem(WEEK_CHART_KEY, JSON.stringify({ choice: weekChoice, hidden: weekHidden }));
  } catch {
    // A private window may not keep it; the bars then start split by source again next time.
  }
}

/** Whether "Plan a meal" is open. It opens again by itself while meals are being planned. */
let planOpen = false;
let plate: PlateItem[] = [];
let filter = "";
/** Whether eating meals from the combination also takes what they use out of the pantry. */
let usePantry = true;
let date = todayString();
/** What the last 7 days' bars show, and the parts of the stacked bars turned off. */
let { choice: weekChoice, hidden: weekHidden } = savedWeekChart();

const today = todayString;

function nutritionStatus(): DayView["nutritionStatus"] {
  const first = getData().recipes[0];
  if (!first) return "ready";
  return nutritionFor(first).status;
}

/** A day's calories, protein, carbs and fat, from all its nutrient totals. */
function mainNumbers(totals: readonly number[]): Record<WeekNutrient, number> {
  return {
    kcal: totals[N.kcal] ?? 0,
    protein: totals[N.protein] ?? 0,
    carbs: totals[N.carbs] ?? 0,
    fat: totals[N.fat] ?? 0,
  };
}

/** The last 7 days up to today, with each day's four main numbers and their averages. */
function weekData(): WeekView {
  const data = getData();
  const days = lastDays(data.log, today());
  return {
    days: days.map((day) => ({
      date: day.date,
      weekday: day.date === today() ? "Today" : weekdayOf(day.date),
      label: describeDay(day.date, today()),
      meals: day.meals,
      totals: mainNumbers(day.totals),
    })),
    choice: weekChoice,
    hidden: weekHidden,
    selected: date,
    averages: {
      kcal: loggedAverage(days, N.kcal),
      protein: loggedAverage(days, N.protein),
      carbs: loggedAverage(days, N.carbs),
      fat: loggedAverage(days, N.fat),
    },
    goals: data.profile.goals,
  };
}

function viewData(): DayView {
  const data = getData();
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const inPlate = new Set(plate.map((item) => item.recipeId));
  const recipes = data.recipes
    .filter((recipe) => words.every((word) => recipe.title.toLowerCase().includes(word)))
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((recipe) => ({
      id: recipe.id,
      title: recipe.title,
      kcal: caloriesPerServing(recipe),
      servingsStated: servingsKnown(recipe),
      inPlate: inPlate.has(recipe.id),
    }));

  const plateRows: PlateRow[] = [];
  const plateMeals: { perServing: number[]; servings: number }[] = [];
  for (const item of plate) {
    const recipe = savedRecipe(item.recipeId);
    if (!recipe) continue;
    const meal = mealNutritionFor(recipe);
    plateRows.push({
      recipeId: recipe.id,
      title: recipe.title,
      servings: item.servings,
      kcalPerServing: meal ? (meal.perServing[N.kcal] ?? 0) : null,
      missing: meal?.missing ?? 0,
      note: item.note,
    });
    if (meal) plateMeals.push({ perServing: meal.perServing, servings: item.servings });
  }

  const entries = entriesOn(data.log, date);
  return {
    planOpen,
    date,
    dateLabel: describeDay(date, today()),
    isToday: date === today(),
    nutritionStatus: nutritionStatus(),
    filter,
    recipes,
    savedCount: data.recipes.length,
    plate: plateRows,
    plateTotals: sumMeals(plateMeals),
    entries: entries.map((entry) => ({
      id: entry.id,
      recipeId: entry.recipeId,
      title: entry.title,
      servings: entry.servings,
      kcalPerServing: entry.perServing[N.kcal] ?? 0,
      missing: entry.missing,
      note: entry.note ?? "",
      recipeSaved: Boolean(savedRecipe(entry.recipeId)),
      food: entry.food?.amount ?? null,
      usual: Boolean(usualFor(data, entry)),
    })),
    dayTotals: sumMeals(entries),
    usePantry,
    goals: data.profile.goals,
    week: weekData(),
    planned: plansOn(data.plans, date).map(planRow),
    isFuture: date > today(),
    quick: quickAddView(dayWord()),
    usuals: data.usualFoods.map((usual) => ({ id: usual.id, title: usual.title, amount: usual.amount })),
    copyFrom: copyFromView(),
    // Leftovers are what's in the fridge now, so they show on today only.
    leftovers:
      date === today()
        ? data.leftovers.map((leftover) => {
            const days = ageInDays(leftover.made, today());
            return {
              id: leftover.id,
              title: leftover.title,
              servings: leftover.servings,
              kcalPerServing: leftover.perServing[N.kcal] ?? 0,
              age: ageText(days),
              freshness: freshness(days),
            };
          })
        : [],
  };
}

/** A day as it reads in a sentence: "today", "yesterday", "tomorrow", or "Sat, Nov 22". */
function dayInSentence(day: string): string {
  const label = describeDay(day, today());
  return ["Today", "Yesterday", "Tomorrow"].includes(label) ? label.toLowerCase() : label;
}

/** The day before the one shown, as it reads in a sentence: "yesterday", or "Sat, Nov 22". */
const dayBeforeWord = () => dayInSentence(shiftDate(date, -1));

/** The day before's meals to offer for copying onto the day shown, unless it's still to come. */
function copyFromView(): DayView["copyFrom"] {
  if (date > today()) return null;
  const copies = dayCopy(getData().log, shiftDate(date, -1), date);
  if (!copies.length) return null;
  return { label: dayBeforeWord(), meals: copies.length, kcal: sumMeals(copies)[N.kcal] ?? 0 };
}

/** Logs a serving of the leftovers as eaten on the day shown, saying how many are left and how the day stands. */
function eatLeftoverServing(leftoverId: string): void {
  const leftover = getData().leftovers.find((kept) => kept.id === leftoverId);
  if (!leftover) return;
  const next = eatLeftover(getData(), leftoverId, date);
  const rest = next.leftovers.find((kept) => kept.id === leftoverId);
  const progress = progressSummary(sumMeals(entriesOn(next.log, date)), next.profile.goals);
  const eaten = leftoverText([{ title: leftover.title, servings: servingsToEat(leftover) }]);
  commitWithUndo(
    next,
    `Added ${eaten} to ${dayWord()}. ${rest ? `${formatCount(rest.servings)} left` : "That was the last of it"}${progress ? `. So far: ${progress}` : ""}`,
  );
  render();
}

/** Copies the day before's meals onto the day shown, saying how the day now stands, with an Undo. */
function copyDayBefore(): void {
  const copies = dayCopy(getData().log, shiftDate(date, -1), date);
  if (!copies.length) return;
  const next = addLogEntries(getData(), copies);
  const progress = progressSummary(sumMeals(entriesOn(next.log, date)), next.profile.goals);
  const meals = `${copies.length} meal${copies.length === 1 ? "" : "s"}`;
  commitWithUndo(
    next,
    `Copied ${meals} from ${dayBeforeWord()} to ${dayWord()}${progress ? `. So far: ${progress}` : ""}`,
  );
  render();
}

/** The day shown, as it reads in a sentence: "today", "yesterday", or "Mon, Nov 17". */
const dayWord = () => dayInSentence(date);

/**
 * Logs planned meals as eaten on the chosen day and, if chosen, takes what each one uses out of the pantry.
 * Returns how many meals were logged, whether the pantry changed, and the meals with their recipes.
 */
function logMeals(items: PlateItem[]): { logged: number; pantryChanged: boolean; meals: LoggedMeal[] } {
  const entries = [];
  const eaten: { recipe: Recipe; servings: number }[] = [];
  const meals: LoggedMeal[] = [];
  for (const item of items) {
    const recipe = savedRecipe(item.recipeId);
    const meal = recipe ? mealNutritionFor(recipe) : null;
    if (!recipe || !meal) continue;
    const entry = newLogEntry(recipe, meal, item.servings, date, item.note);
    entries.push(entry);
    eaten.push({ recipe, servings: item.servings });
    meals.push({ meal: entry, recipe });
  }
  if (!entries.length) {
    const unstated = items.some((item) => {
      const recipe = savedRecipe(item.recipeId);
      return recipe && !servingsKnown(recipe);
    });
    toast(
      unstated
        ? "Enter how many servings that recipe makes first. Open it from My recipes."
        : "The nutrition data is still loading. Try again in a moment.",
    );
    return { logged: 0, pantryChanged: false, meals: [] };
  }

  let next = addLogEntries(getData(), entries);
  let pantryChanged = false;
  const foods = getFoodDb();
  if (usePantry && foods) {
    for (const { recipe, servings } of eaten) {
      const plan = planUseUpForServings(recipe, servings, next.pantry.items, foods);
      if (!plan.changes.length) continue;
      next = applyPantryChanges(
        next,
        plan.changes.map((change) => ({ name: change.name, after: change.after })),
      );
      pantryChanged = true;
    }
  }
  commit(next);
  const logged = new Set(entries.map((entry) => entry.recipeId));
  plate = plate.filter((item) => !logged.has(item.recipeId));
  return { logged: entries.length, pantryChanged, meals };
}

/** Says the meals were logged, with how the day stands, asking about leftovers when servings are left. */
function sayLogged(result: { pantryChanged: boolean; meals: LoggedMeal[] }): void {
  const progress = progressSummary(sumMeals(entriesOn(getData().log, date)), getData().profile.goals);
  const message = `Added to ${describeDay(date, today()).toLowerCase()}${result.pantryChanged ? " and your pantry updated" : ""}${progress ? `. So far: ${progress}` : ""}`;
  if (!askToKeepLeftovers(result.meals, message)) toast(message);
}

/** Takes meals out of the plan, saying so with an Undo that puts the plan back as it was. */
function changePlan(next: PlateItem[], message: string): void {
  const before = plate;
  plate = next;
  toast(message, {
    undo() {
      plate = before;
      render();
      toast("Undone");
    },
  });
  render();
}

const titleOf = (recipeId: string) => savedRecipe(recipeId)?.title ?? "That meal";

/** Changes the day being looked at. */
function goToDate(next: string): void {
  if (!isDateString(next)) return;
  date = next;
  render();
}

export const dayController: PageController = {
  handles: (route) => route.name === "day",

  enter() {
    date = today(); // arriving fresh means today, even if the page was left open overnight
    planOpen = plate.length > 0;
    resetQuickAdd();
  },

  render: () => dayPage(viewData()),
  afterRender() {
    ensureFoods();
    quickAfterRender();
  },

  action(name, element) {
    if (quickAction(name, element, { date, label: dayWord() })) return;
    const recipeId = element.dataset.recipeId ?? "";
    switch (name) {
      case "toggle-plan":
        planOpen = !planOpen;
        render();
        if (planOpen) document.getElementById("plan-section")?.scrollIntoView({ block: "start", behavior: "smooth" });
        break;
      case "plate-toggle": {
        const wanted = savedRecipe(recipeId);
        if (wanted && !servingsKnown(wanted) && !plate.some((item) => item.recipeId === recipeId)) {
          toast("Enter how many servings that recipe makes first. Open it from My recipes.");
          break;
        }
        if (plate.some((item) => item.recipeId === recipeId)) {
          changePlan(
            plate.filter((item) => item.recipeId !== recipeId),
            `Removed ${titleOf(recipeId)} from your plan`,
          );
        } else {
          plate = [...plate, { recipeId, servings: 1, note: "" }];
          toast(`Added ${titleOf(recipeId)} to your plan`);
          render();
        }
        break;
      }
      case "plate-remove":
        changePlan(
          plate.filter((item) => item.recipeId !== recipeId),
          `Removed ${titleOf(recipeId)} from your plan`,
        );
        break;
      case "plate-clear":
        changePlan([], `Cleared your plan (${plate.length} meal${plate.length === 1 ? "" : "s"})`);
        break;
      case "log-one": {
        const item = plate.find((candidate) => candidate.recipeId === recipeId);
        const result = item ? logMeals([item]) : null;
        if (result?.logged) {
          sayLogged(result);
          render();
        }
        break;
      }
      case "log-all":
        {
          const result = logMeals(plate);
          if (result.logged) {
            sayLogged(result);
            render();
            // Show the result straight away: the meals now listed for the day.
            document.getElementById("day-meals")?.scrollIntoView({ block: "start", behavior: "smooth" });
          }
        }
        break;
      case "entry-remove": {
        const entry = getData().log.find((meal) => meal.id === element.dataset.entryId);
        commitWithUndo(
          removeLogEntry(getData(), element.dataset.entryId ?? ""),
          `Removed ${entry?.title ?? "the meal"} from ${describeDay(date, today()).toLowerCase()}`,
        );
        render();
        break;
      }
      case "day-copy":
        copyDayBefore();
        break;
      case "leftover-eat":
        eatLeftoverServing(element.dataset.leftoverId ?? "");
        break;
      case "leftover-toss": {
        const leftover = getData().leftovers.find((kept) => kept.id === element.dataset.leftoverId);
        if (!leftover) break;
        commitWithUndo(throwOutLeftover(getData(), leftover.id), `Threw out the ${leftover.title} leftovers`);
        render();
        break;
      }
      case "day-prev":
        goToDate(shiftDate(date, -1));
        break;
      case "day-next":
        goToDate(shiftDate(date, 1));
        break;
      case "day-today":
        goToDate(today());
        break;
      case "week-show":
        weekChoice = WEEK_CHOICES.find((choice) => choice === element.dataset.choice) ?? "all";
        saveWeekChart();
        render();
        break;
      case "week-part": {
        const part = MACROS.find((macro) => macro === element.dataset.part);
        if (!part) break;
        const next = weekHidden.includes(part) ? weekHidden.filter((macro) => macro !== part) : [...weekHidden, part];
        if (next.length === MACROS.length) {
          toast("Keep at least one of protein, carbs or fat showing.");
          break;
        }
        weekHidden = next;
        saveWeekChart();
        render();
        break;
      }
      case "plan-eat":
        eatPlanned(element.dataset.planId ?? "");
        break;
      case "plan-cook":
        cookPlanned(element.dataset.planId ?? "");
        break;
      case "plan-phone":
        sendToPhoneCalendar(element.dataset.planId ?? "");
        break;
      case "plan-remove":
        removePlanned(element.dataset.planId ?? "");
        break;
      case "day-open":
        goToDate(element.dataset.date ?? "");
        window.scrollTo({ top: 0, behavior: "smooth" });
        break;
    }
  },

  change(target) {
    if (quickChange(target)) return;
    switch (target.dataset.role) {
      case "plate-servings": {
        const servings = parseServings(target.value);
        if (servings === null) toast("Enter a number of servings between 0.1 and 50.");
        else plate = plate.map((item) => (item.recipeId === target.dataset.recipeId ? { ...item, servings } : item));
        render();
        break;
      }
      case "entry-servings": {
        const servings = parseServings(target.value);
        if (servings === null) toast("Enter a number of servings between 0.1 and 50.");
        else commit(setLogServings(getData(), target.dataset.entryId ?? "", servings));
        render();
        break;
      }
      case "plate-use-pantry":
        usePantry = target.checked;
        break;
      case "plate-note":
        plate = plate.map((item) =>
          item.recipeId === target.dataset.recipeId ? { ...item, note: cleanNote(target.value) } : item,
        );
        break;
      case "entry-note":
        commit(setLogNote(getData(), target.dataset.entryId ?? "", target.value));
        break;
      case "day-date":
        if (isDateString(target.value)) goToDate(target.value);
        else render();
        break;
    }
  },

  input(target) {
    if (quickInput(target)) return;
    if (target.dataset.role !== "day-filter") return;
    filter = target.value; // refresh only the list, so the box keeps focus while typing
    const list = document.getElementById("day-recipes");
    if (list) list.outerHTML = dayRecipesHtml(viewData());
  },

  submit(kind) {
    quickSubmit(kind, { date, label: dayWord() });
  },
};

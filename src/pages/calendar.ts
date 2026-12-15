import { commitWithUndo, getData, getFoodDb, render, savedRecipe, toast } from "../app";
import { confirmAction } from "../confirm";
import { describeDay, isDateString, parseServings, shiftDate, shortDay, todayString } from "../domain/daily";
import { eatByText } from "../domain/leftovers";
import { isMealTime, monthGrid, monthLabel, monthOf, plansOn, shiftMonth, weekFrom, weekLabel } from "../domain/plans";
import { addToShopping, missingForPlans, weekAlreadyOnList } from "../domain/shopping";
import type { MealTime, PlannedMeal } from "../domain/types";
import { type CalendarMode, type CalendarView, calendarPage, calendarRecipesHtml } from "../views/calendar";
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

/** The meals planned in the week shown, leaving out days that have passed. */
function weekPlansAhead(): PlannedMeal[] {
  const today = todayString();
  const days = weekFrom(weekStart).filter((date) => date >= today);
  return getData().plans.filter((plan) => days.includes(plan.date));
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * Puts what the week's planned meals need, beyond the pantry, on the shopping list, all labelled for the week. Says
 * which meals were left out, and why, rather than guessing for them.
 */
function addWeekToShopping(label: string): void {
  const data = getData();
  const week = missingForPlans(weekPlansAhead(), data.recipes, data.pantry, getFoodDb(), label);
  const left = week.skipped.length ? ` Left out: ${week.skipped.join(", ")}.` : "";
  if (!week.meals) {
    toast(`Nothing was added.${left}`);
    return;
  }
  const result = addToShopping(data, week.items);
  if (!result.added && !result.updated) {
    toast(`Your pantry already has everything for ${plural(week.meals, "meal")}.${left}`);
    return;
  }
  commitWithUndo(
    result.data,
    `Added ${plural(result.added + result.updated, "item")} for ${plural(week.meals, "meal")} to your shopping list.${left}`,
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
    weekMealsAhead: weekPlansAhead().length,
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
  },

  render: () => calendarPage(viewData()),

  action(name, element) {
    const planId = element.dataset.planId ?? "";
    switch (name) {
      case "cal-mode":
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
      case "shop-week": {
        const label = `Meals for ${weekLabel(weekStart)}`;
        // Adding the same week twice would double every amount, so the person is asked first.
        if (!weekAlreadyOnList(getData().shopping, label)) {
          addWeekToShopping(label);
          break;
        }
        void confirmAction({
          title: "Add this week again?",
          text: "This week's meals are already on your shopping list and not bought yet. Adding them again would double every amount.",
          confirmLabel: "Add again",
        }).then((sure) => {
          if (sure) addWeekToShopping(label);
        });
        break;
      }
    }
  },

  change(target) {
    if (target.dataset.role === "cal-meal") {
      meal = isMealTime(target.value) ? target.value : "";
    } else if (target.dataset.role === "cal-servings") {
      const parsed = parseServings(target.value);
      if (parsed === null) {
        toast("Enter a number of servings between 0.1 and 50.");
        render();
      } else servings = parsed;
    }
  },

  input(target) {
    if (target.dataset.role !== "cal-filter") return;
    filter = target.value; // refresh only the list, so the box keeps focus while typing
    const list = document.getElementById("cal-recipes");
    if (list) list.outerHTML = calendarRecipesHtml(viewData());
  },
};

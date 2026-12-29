import { getData, render, savedRecipe, toast } from "../app";
import { describeDay, isDateString, parseServings, shiftDate, shortDay, todayString } from "../domain/daily";
import { eatByText } from "../domain/leftovers";
import { isMealTime, monthGrid, monthLabel, monthOf, plansOn, shiftMonth, weekFrom, weekLabel } from "../domain/plans";
import type { MealTime } from "../domain/types";
import { type CalendarMode, type CalendarView, calendarPage, calendarRecipesHtml } from "../views/calendar";
import { cookPlanned, eatPlanned, planRecipe, planRow, removePlanned, sendToPhoneCalendar } from "./mealActions";
import type { PageController } from "./page";
import { weekNeeds } from "./plan";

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

/** Whether the form to add a meal to the day is open. */
let adding = false;

/** The way to what the week's meals need from the shop, with how much is at home. */
function weekNeedsLink(): CalendarView["needs"] {
  const shopping = mode === "week" ? weekNeeds(weekStart) : null;
  if (!shopping) return null;
  const have = shopping.have.length;
  return { href: `#/plan-shopping/${weekStart}`, have, needed: have + shopping.items.length };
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
    adding,
    planHref: shiftDate(weekStart, 6) >= today ? `#/plan/${weekStart}` : null,
    needs: weekNeedsLink(),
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
    adding = false;
  },

  render: () => calendarPage(viewData()),

  action(name, element) {
    const planId = element.dataset.planId ?? "";
    switch (name) {
      case "cal-add":
        adding = !adding;
        render();
        document.querySelector<HTMLElement>(adding ? '[data-role="cal-meal"]' : '[data-action="cal-add"]')?.focus();
        break;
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
          adding = false;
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
        adding = false;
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
        adding = false;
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
    }
  },

  change(target) {
    const { role } = target.dataset;
    if (role === "cal-meal") meal = isMealTime(target.value) ? target.value : "";
    if (role !== "cal-servings") return;
    const parsed = parseServings(target.value);
    if (parsed !== null) {
      servings = parsed;
      return;
    }
    toast("Enter a number of servings between 0.1 and 50.");
    render();
    document.querySelector<HTMLElement>('[data-role="cal-servings"]')?.focus();
  },

  input(target) {
    if (target.dataset.role !== "cal-filter") return;
    filter = target.value; // refresh only the list, so the box keeps focus while typing
    const list = document.getElementById("cal-recipes");
    if (list) list.outerHTML = calendarRecipesHtml(viewData());
  },
};

/**
 * What can be done with a meal from more than one screen: cooking a recipe, and planning, eating, removing or
 * sending a planned meal to the phone's calendar (from the Calendar, Today and a recipe page).
 */
import { commit, commitWithUndo, getData, getFoodDb, mealNutritionFor, render, savedRecipe, toast } from "../app";
import { confirmAction } from "../confirm";
import { cookHref, cookingSession, startCooking } from "../cooking";
import { describeDay, newLogEntry, todayString } from "../domain/daily";
import { planUseUpForServings } from "../domain/pantry";
import { addPlan, calendarFile, MAX_PLANS, mealTimeLabel, removePlan } from "../domain/plans";
import { servingsKnown } from "../domain/servings";
import { addLogEntries, applyPantryChanges, newId, saveRecipe } from "../domain/state";
import type { MealTime, PlannedMeal, Recipe } from "../domain/types";
import { downloadFile } from "../download";
import { goTo } from "../router";
import type { PlanRow } from "../views/calendar";
import { askToKeepLeftovers, leftoverOffers } from "./leftovers";

/**
 * Opens cook mode for the recipe, its amounts multiplied by `factor`. A recipe already being cooked carries on where
 * it was; cooking another one first asks, since switching ends the other one and its timers.
 */
export async function cook(recipe: Recipe, factor = 1): Promise<void> {
  const current = cookingSession();
  if (current?.recipe.id === recipe.id) {
    goTo(cookHref(recipe.id));
    return;
  }
  if (current) {
    const running = current.timers.filter((timer) => !timer.done).length;
    const sure = await confirmAction({
      title: `Switch to cooking "${recipe.title}"?`,
      text: `You're cooking "${current.recipe.title}"${running ? ` with ${running} timer${running === 1 ? "" : "s"} running` : ""}. Switching ends it.`,
      confirmLabel: "Switch recipe",
    });
    if (!sure) return;
  }
  startCooking(recipe, factor, location.hash);
  goTo(cookHref(recipe.id));
}

/** A planned meal as the Calendar and Today list it. */
export function planRow(plan: PlannedMeal): PlanRow {
  return {
    id: plan.id,
    recipeId: plan.recipeId,
    title: plan.title,
    mealLabel: mealTimeLabel(plan.meal),
    servings: plan.servings,
    recipeSaved: Boolean(savedRecipe(plan.recipeId)),
  };
}

const findPlan = (planId: string) => getData().plans.find((plan) => plan.id === planId);
const dayName = (date: string) => describeDay(date, todayString());

/**
 * Plans the recipe for a day, saving it to My recipes first if it isn't saved, so it can be opened and counted
 * when the day comes. Says so, with a link to the day on the calendar when planned from elsewhere.
 */
export function planRecipe(
  recipe: Recipe,
  date: string,
  servings: number,
  meal: MealTime | "",
  linkToCalendar: boolean,
): void {
  const data = getData();
  if (data.plans.length >= MAX_PLANS) {
    toast("Your calendar is full. Remove some old plans first.");
    return;
  }
  const wasSaved = Boolean(savedRecipe(recipe.id));
  const plan: PlannedMeal = {
    id: newId("plan"),
    date,
    recipeId: recipe.id,
    title: recipe.title,
    servings,
    ...(meal ? { meal } : {}),
  };
  const withRecipe = wasSaved ? data : saveRecipe(data, recipe);
  commitWithUndo(
    addPlan(withRecipe, plan),
    `Planned for ${dayName(date) === "Today" ? "today" : dayName(date)}${wasSaved ? "" : " and saved to My recipes"}`,
    linkToCalendar ? { open: { label: "Open", href: `#/calendar/${date}` } } : {},
  );
}

/** Takes a meal off the plan, with Undo. */
export function removePlanned(planId: string): void {
  const plan = findPlan(planId);
  if (!plan) return;
  commitWithUndo(
    removePlan(getData(), planId),
    `Removed ${plan.title} from ${dayName(plan.date).toLowerCase()}'s plan`,
  );
  render();
}

/**
 * Counts a planned meal as eaten on its day, like "I ate this", and takes it off the plan. What it uses comes out of
 * the pantry, as it does when meals are logged on Today; Undo puts everything back.
 */
export function eatPlanned(planId: string): void {
  const plan = findPlan(planId);
  const recipe = plan ? savedRecipe(plan.recipeId) : undefined;
  if (!plan) return;
  if (!recipe) {
    toast("That recipe is no longer in My recipes, so it can't be counted.");
    return;
  }
  if (!servingsKnown(recipe)) {
    toast("Enter how many servings that recipe makes first. Open it from My recipes.");
    return;
  }
  const meal = mealNutritionFor(recipe);
  if (!meal) {
    toast("The nutrition data is still loading. Try again in a moment.");
    return;
  }
  const logged = newLogEntry(recipe, meal, plan.servings, plan.date, mealTimeLabel(plan.meal));
  let next = addLogEntries(removePlan(getData(), plan.id), [logged]);
  const foods = getFoodDb();
  const used = foods ? planUseUpForServings(recipe, plan.servings, next.pantry.items, foods).changes : [];
  if (used.length)
    next = applyPantryChanges(
      next,
      used.map((change) => ({ name: change.name, after: change.after })),
    );
  const message = `Added ${plan.title} to ${dayName(plan.date).toLowerCase()}${used.length ? " and your pantry updated" : ""}`;
  const meals = [{ meal: logged, recipe }];
  // The message can ask one thing: with servings left it asks about leftovers, and the meal is removed with its ×.
  if (leftoverOffers(meals).length) {
    if (commit(next)) askToKeepLeftovers(meals, message);
  } else {
    commitWithUndo(next, message);
  }
  render();
}

/** Opens cook mode for a planned meal's recipe, as written. */
export function cookPlanned(planId: string): void {
  const plan = findPlan(planId);
  const recipe = plan ? savedRecipe(plan.recipeId) : undefined;
  if (recipe) void cook(recipe);
  else toast("That recipe is no longer in My recipes.");
}

/**
 * Hands the planned meal to the phone's own calendar as a calendar file, which the phone offers to add (with an
 * alert), so it reminds even when Simmer is closed.
 */
export function sendToPhoneCalendar(planId: string): void {
  const plan = findPlan(planId);
  if (!plan) return;
  const link = `${location.origin}${location.pathname}#/recipe/${encodeURIComponent(plan.recipeId)}`;
  downloadFile(
    `${plan.title.replace(/[^\w -]+/g, "").trim() || "meal"} ${plan.date}.ics`,
    new Blob([calendarFile(plan, link, new Date())], { type: "text/calendar" }),
  );
  toast("Tap Add (or open the downloaded file) to put it in your calendar with a reminder.");
}

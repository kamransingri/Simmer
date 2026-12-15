/**
 * Quick add's state and handling, for Today: whether the sheet is open, what is typed, and the food picked with its
 * amount, and the usual foods (starred to add again in one tap). Today's controller passes its clicks, typing and
 * submits here first.
 */
import { commit, commitWithUndo, foodsState, getData, getFoodDb, render, toast } from "../app";
import { entriesOn, sumMeals, todayString } from "../domain/daily";
import { mealAgain, mealKey, recentMeals } from "../domain/eatAgain";
import { progressSummary } from "../domain/goals";
import { type Food, N } from "../domain/nutrition";
import {
  amountText,
  defaultPortion,
  findFoods,
  formatCount,
  gramsOf,
  MAX_QUICK_GRAMS,
  nutrientsFor,
  type PortionChoice,
  portionChoices,
  quickAddEntry,
} from "../domain/quickAdd";
import { addLogEntries, starFood, unstarFood } from "../domain/state";
import type { AppData, LogEntry } from "../domain/types";
import { MAX_USUAL_FOODS, usualEntry, usualFor } from "../domain/usualFoods";
import {
  type QuickAddView,
  type QuickNutrients,
  type QuickPicked,
  quickPreviewHtml,
  quickResultsHtml,
  type RecentRow,
} from "../views/quickAdd";

interface Picked {
  foodId: number;
  amount: string;
  portionKey: string;
  note: string;
  /** Whether to star the food as a usual one when it is added. */
  star: boolean;
}

/** The day food is added to: its date, and how it reads in a sentence ("today", "Mon, Nov 17"). */
export interface Day {
  date: string;
  label: string;
}

let open = false;
let query = "";
let picked: Picked | null = null;

const units = () => (getData().settings.units === "metric" ? "metric" : "us");

function macros(n: number[]): QuickNutrients {
  return { kcal: n[N.kcal] ?? 0, protein: n[N.protein] ?? 0, carbs: n[N.carbs] ?? 0, fat: n[N.fat] ?? 0 };
}

function choicesFor(food: Food): PortionChoice[] {
  return portionChoices(food, units());
}

/** The amount typed, or why it can't be used. */
function readAmount(food: Food): { amount: number; choice: PortionChoice } | { problem: string } {
  if (!picked) return { problem: "Pick a food first." };
  const choice = choicesFor(food).find((candidate) => candidate.key === picked?.portionKey);
  const amount = Number(picked.amount);
  if (!choice || !picked.amount.trim() || !Number.isFinite(amount) || amount <= 0) {
    return { problem: "Enter an amount above 0." };
  }
  if (gramsOf(amount, choice) === null) {
    return { problem: `That's more than ${MAX_QUICK_GRAMS / 1000} kg. Check the amount and the portion.` };
  }
  return { amount, choice };
}

function pickedView(): QuickPicked | null {
  const food = picked ? getFoodDb()?.get(picked.foodId) : null;
  if (!picked || !food) return null;
  const read = readAmount(food);
  return {
    id: food.id,
    name: food.name,
    amount: picked.amount,
    portionKey: picked.portionKey,
    choices: choicesFor(food),
    note: picked.note,
    star: picked.star,
    preview: "problem" in read ? null : macros(nutrientsFor(food, read.amount * read.choice.grams)),
    problem: "problem" in read ? read.problem : null,
  };
}

/** The meals eaten lately that aren't usual foods (those are listed already), each at the amount last eaten. */
function recentRows(data: AppData): RecentRow[] {
  const usualKeys = new Set(data.usualFoods.map((usual) => mealKey(usualEntry(usual, ""))));
  return recentMeals(data.log, todayString(), usualKeys).map((entry) => ({
    entryId: entry.id,
    title: entry.title,
    amount: entry.food ? entry.food.amount : `${formatCount(entry.servings)} serving${entry.servings === 1 ? "" : "s"}`,
    isFood: entry.food !== undefined,
    nutrients: macros(entry.perServing.map((amount) => amount * entry.servings)),
  }));
}

/** Quick add as shown, for the day labelled `dayLabel`. */
export function quickAddView(dayLabel: string): QuickAddView | null {
  if (!open) return null;
  const db = getFoodDb();
  const search = db && query.trim() ? findFoods(db, query) : null;
  return {
    status: foodsState(),
    query,
    results: (search?.foods ?? []).map((food) => {
      const start = defaultPortion(choicesFor(food));
      const choice = choicesFor(food).find((candidate) => candidate.key === start.key);
      const grams = choice ? start.amount * choice.grams : 100;
      return {
        id: food.id,
        name: food.name,
        portion: choice ? amountText(start.amount, choice).replace(/ · .*$/, "") : "100 g",
        nutrients: macros(nutrientsFor(food, grams)),
      };
    }),
    corrected: search?.corrected ?? null,
    partial: search?.partial ?? false,
    picked: pickedView(),
    dayLabel,
    usuals: getData().usualFoods.map((usual) => ({
      id: usual.id,
      name: usual.title,
      amount: usual.amount,
      nutrients: macros(usual.perServing),
    })),
    recent: recentRows(getData()),
  };
}

/** Logs meals to the day, closing the sheet, with a message saying how the day stands and an Undo. */
function logToDay(next: AppData, title: string, day: Day): void {
  const progress = progressSummary(sumMeals(entriesOn(next.log, day.date)), next.profile.goals);
  open = false;
  picked = null;
  commitWithUndo(next, `Added ${title} to ${day.label}${progress ? `. So far: ${progress}` : ""}`);
  render();
}

/** Stars a logged food as a usual one, or says why it couldn't be. */
function star(data: AppData, entry: LogEntry): AppData {
  const result = starFood(data, entry);
  if (result.full) toast(`You have ${MAX_USUAL_FOODS} usual foods, the most there can be. Remove one first.`);
  return result.data;
}

/** Arriving at Today starts with the sheet shut. */
export function resetQuickAdd(): void {
  open = false;
  picked = null;
  query = "";
}

export function openQuickAdd(): void {
  open = true;
  picked = null;
  query = "";
  render();
  document.querySelector<HTMLInputElement>('[data-role="quick-search"]')?.focus();
}

export function closeQuickAdd(): void {
  open = false;
  picked = null;
  render();
}

/** After Today is redrawn (the food data arriving, say), the search box keeps the cursor if nothing else has it. */
export function quickAfterRender(): void {
  if (!open || picked || document.activeElement !== document.body) return;
  const box = document.querySelector<HTMLInputElement>('[data-role="quick-search"]');
  box?.focus();
  box?.setSelectionRange(box.value.length, box.value.length);
}

/** Handles Quick add's buttons. Returns false for anything that isn't Quick add's. */
export function quickAction(name: string, element: HTMLElement, day: Day): boolean {
  switch (name) {
    case "usual-add": {
      const usual = getData().usualFoods.find((candidate) => candidate.id === element.dataset.usualId);
      if (usual) logToDay(addLogEntries(getData(), [usualEntry(usual, day.date)]), usual.title, day);
      return true;
    }
    case "meal-again": {
      const entry = getData().log.find((meal) => meal.id === element.dataset.entryId);
      if (entry) logToDay(addLogEntries(getData(), [mealAgain(entry, day.date)]), entry.title, day);
      return true;
    }
    case "usual-remove": {
      const usual = getData().usualFoods.find((candidate) => candidate.id === element.dataset.usualId);
      if (usual) commitWithUndo(unstarFood(getData(), usual.id), `Removed ${usual.title} from your usual foods`);
      render();
      return true;
    }
    case "entry-star": {
      const entry = getData().log.find((meal) => meal.id === element.dataset.entryId);
      if (!entry?.food) return true;
      const usual = usualFor(getData(), entry);
      if (usual) {
        commitWithUndo(unstarFood(getData(), usual.id), `Removed ${entry.title} from your usual foods`);
      } else {
        const next = star(getData(), entry);
        if (next !== getData() && commit(next)) {
          toast(`Saved ${entry.title} as a usual food. Add it again in one tap under What you ate.`);
        }
      }
      render();
      return true;
    }
    case "quick-open":
      openQuickAdd();
      return true;
    case "quick-close":
      closeQuickAdd();
      return true;
    case "quick-back":
      picked = null;
      render();
      document.querySelector<HTMLInputElement>('[data-role="quick-search"]')?.focus();
      return true;
    case "quick-pick": {
      const food = getFoodDb()?.get(Number(element.dataset.foodId));
      if (!food) return true;
      const start = defaultPortion(choicesFor(food));
      picked = { foodId: food.id, amount: String(start.amount), portionKey: start.key, note: "", star: false };
      render();
      document.querySelector<HTMLInputElement>('[data-role="quick-amount"]')?.focus();
      return true;
    }
    default:
      return false;
  }
}

/** Handles typing in Quick add, redrawing only the part that changes so the box keeps the cursor. */
export function quickInput(target: HTMLInputElement): boolean {
  const role = target.dataset.role;
  if (role === "quick-search") {
    query = target.value;
    const view = quickAddView("");
    const results = document.getElementById("quick-results");
    if (view && results) results.outerHTML = quickResultsHtml(view);
    return true;
  }
  if (role === "quick-amount" && picked) {
    picked = { ...picked, amount: target.value };
    const view = pickedView();
    const preview = document.getElementById("quick-preview");
    if (view && preview) preview.outerHTML = quickPreviewHtml(view);
    return true;
  }
  if (role === "quick-note" && picked) {
    picked = { ...picked, note: target.value };
    return true;
  }
  return false;
}

/**
 * Handles a change of portion. Moving between counting ("1 medium") and weighing (grams, ounces) carries the
 * weight over, so 1 medium banana becomes 118 g rather than 1 g.
 */
export function quickChange(target: HTMLInputElement): boolean {
  if (target.dataset.role === "quick-usual" && picked) {
    picked = { ...picked, star: target.checked };
    return true;
  }
  if (target.dataset.role !== "quick-portion" || !picked) return false;
  const food = getFoodDb()?.get(picked.foodId);
  const choices = food ? choicesFor(food) : [];
  const before = choices.find((choice) => choice.key === picked?.portionKey);
  const after = choices.find((choice) => choice.key === target.value);
  if (!after) return true;
  const amount = Number(picked.amount);
  let nextAmount = picked.amount;
  if (before && Number.isFinite(amount) && amount > 0 && before.isWeight !== after.isWeight) {
    const weight = (amount * before.grams) / after.grams;
    nextAmount = String(after.isWeight ? Math.round(weight) : Math.max(1, Math.round(weight * 4) / 4));
  } else if (before?.isWeight && after.isWeight && Number.isFinite(amount) && amount > 0) {
    nextAmount = String(Math.round(((amount * before.grams) / after.grams) * 10) / 10);
  }
  picked = { ...picked, portionKey: after.key, amount: nextAmount };
  render();
  return true;
}

/** Adds the picked food to the day shown (starring it if asked), with Undo, and closes the sheet. */
export function quickSubmit(kind: string, day: Day): boolean {
  if (kind !== "quick-add") return false;
  const food = picked ? getFoodDb()?.get(picked.foodId) : null;
  if (!food || !picked) return true;
  const read = readAmount(food);
  if ("problem" in read) {
    render();
    document.querySelector<HTMLInputElement>('[data-role="quick-amount"]')?.focus();
    return true;
  }
  const entry = quickAddEntry(food, read.amount, read.choice, day.date, picked.note);
  if (!entry) return true;
  let next = addLogEntries(getData(), [entry]);
  const added = next.log[next.log.length - 1];
  if (picked.star && added) next = star(next, added);
  logToDay(next, food.name, day);
  return true;
}

// Escape closes the sheet, as it would any pop-up.
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && open) closeQuickAdd();
});

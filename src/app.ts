/**
 * State and helpers shared by every screen: the saved data, the pop-up messages, the nutrition
 * food data and the recipes seen so far. Each screen's own state stays in that screen's file.
 */
import { applyAppearance } from "./appearance";
import { type MealNutrition, mealNutrition, todayString } from "./domain/daily";
import {
  computeNutrition,
  FoodDb,
  N,
  type NutritionResult,
  type NutritionState,
  perServing,
  type RawFoods,
} from "./domain/nutrition";
import { servingsKnown } from "./domain/servings";
import { toBuyCount } from "./domain/shopping";
import { loadData, persistData } from "./domain/state";
import type { AppData, Recipe } from "./domain/types";
import { currentRoute } from "./router";
import { PhotoError, shrinkPhoto } from "./services/photoResize";
import { deletePhoto, loadPhotos, savePhoto } from "./services/photos";
import { setHeaderPhoto, setPlannedToday, setShoppingCount, setSidebarFolders, setUnitSystem } from "./views/common";

/** How many meals are planned for today, for the reminder on the Today tab. */
function plannedTodayCount(data: AppData): number {
  const today = todayString();
  return data.plans.filter((plan) => plan.date === today).length;
}

let data: AppData = loadData(localStorage);
setSidebarFolders(data.folders);
setShoppingCount(toBuyCount(data.shopping));
setPlannedToday(plannedTodayCount(data));
setUnitSystem(data.settings.units);
applyAppearance(data.settings.theme, data.settings.textSize);
export const getData = (): AppData => data;

let onChange: (photos: boolean) => void = () => {};

/** Runs `listener` after the person changes their data, or their photos (then it is given true). */
export function setChangeListener(listener: (photos: boolean) => void): void {
  onChange = listener;
}

/** Makes `next` the app's data and saves it. Returns false (after saying so) when the browser refused to save it. */
export function commit(next: AppData): boolean {
  const saved = adopt(next);
  onChange(false);
  return saved;
}

/** Like `commit`, for data that comes from the person's account: it isn't a change to send back there. */
export function adopt(next: AppData): boolean {
  data = next;
  setSidebarFolders(data.folders);
  setShoppingCount(toBuyCount(data.shopping));
  setPlannedToday(plannedTodayCount(data));
  setUnitSystem(data.settings.units);
  applyAppearance(data.settings.theme, data.settings.textSize);
  const saved = persistData(localStorage, data);
  if (!saved) toast("Couldn't save to this browser. Your changes will be lost when you close the page.");
  return saved;
}

export const savedRecipe = (id: string): Recipe | undefined => data.recipes.find((recipe) => recipe.id === id);

/** Recipes seen in search results or the database, so a recipe page can open without another network call. */
export const foundRecipes = new Map<string, Recipe>();

// --- the person's own photos -------------------------------------------------

/** The address of each photo the person added, by recipe id. The photos themselves are kept in this browser. */
const userPhotos = new Map<string, string>();

export const hasUserPhoto = (recipeId: string): boolean => userPhotos.has(recipeId);

/**
 * The recipe as it should be shown: with the person's own photo in place of any other picture.
 * Only for drawing a screen. The result must never be saved, because the photo's address works only on this page.
 */
export function withUserPhoto(recipe: Recipe): Recipe {
  const photo = userPhotos.get(recipe.id);
  return photo ? { ...recipe, imageUrl: photo, thumbnailUrl: photo, imageCredit: undefined } : recipe;
}

/** The key the person's own profile photo is kept under, next to the recipe photos. */
export const PROFILE_PHOTO_ID = "profile-photo";

/** The person's profile photo, or null when they have not added one. */
export const profilePhotoUrl = (): string | null => userPhotos.get(PROFILE_PHOTO_ID) ?? null;

function showPhoto(recipeId: string, photo: Blob): void {
  const old = userPhotos.get(recipeId);
  if (old) URL.revokeObjectURL(old);
  userPhotos.set(recipeId, URL.createObjectURL(photo));
  if (recipeId === PROFILE_PHOTO_ID) setHeaderPhoto(profilePhotoUrl());
}

/** Keeps a photo for the recipe. False when the browser would not store it. */
export async function setUserPhoto(recipeId: string, photo: Blob): Promise<boolean> {
  if (!(await adoptPhoto(recipeId, photo))) return false;
  onChange(true);
  return true;
}

/** Like `setUserPhoto`, for a photo that comes from the person's account. */
export async function adoptPhoto(recipeId: string, photo: Blob): Promise<boolean> {
  if (!(await savePhoto(recipeId, photo))) return false;
  showPhoto(recipeId, photo);
  return true;
}

/** Removes a photo that was removed from the person's account on another device. */
export async function dropPhoto(recipeId: string): Promise<void> {
  await deletePhoto(recipeId);
  hideUserPhoto(recipeId);
}

/**
 * Takes the person's photo off the screen at once but keeps it, so the removal can be undone: `restore` shows it
 * again, `forget` deletes it for good. Nothing happens when there is no photo.
 */
export function hideUserPhoto(recipeId: string): { restore: () => void; forget: () => void } {
  const url = userPhotos.get(recipeId);
  userPhotos.delete(recipeId);
  if (recipeId === PROFILE_PHOTO_ID) setHeaderPhoto(null);
  return {
    restore() {
      if (!url) return;
      userPhotos.set(recipeId, url);
      if (recipeId === PROFILE_PHOTO_ID) setHeaderPhoto(url);
    },
    forget() {
      if (!url || userPhotos.get(recipeId) === url) return; // shown again (undone), or there was none
      void deletePhoto(recipeId).then(() => onChange(true));
      URL.revokeObjectURL(url);
    },
  };
}

/**
 * Keeps the picture chosen in a file box as the person's photo for `key` (a recipe id, or PROFILE_PHOTO_ID), shrunk
 * first, and says how it went. The box is emptied so that choosing the same file again still counts as a change.
 */
export async function keepChosenPhoto(input: HTMLInputElement, key: string): Promise<void> {
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  toast("Adding your photo…");
  try {
    const stored = await setUserPhoto(key, await shrinkPhoto(file));
    toast(
      stored ? "Photo added" : "Couldn't keep the photo in this browser. It may be in private mode or out of space.",
    );
  } catch (error) {
    toast(error instanceof PhotoError ? error.message : "That picture couldn't be added. Try another one.");
  }
  render();
}

/** Every photo the person added, by recipe id (or the profile's), for a backup. */
export const allUserPhotos = loadPhotos;

/**
 * Makes `next` the person's photos, in the browser and on screen, replacing all others. Returns the ones it
 * replaced, so a restore can be undone, and whether the browser kept them all.
 */
export async function replaceAllPhotos(next: Map<string, Blob>): Promise<{ before: Map<string, Blob>; kept: boolean }> {
  const before = await loadPhotos();
  for (const id of before.keys()) if (!next.has(id)) await deletePhoto(id);
  for (const [id, url] of userPhotos) {
    if (next.has(id)) continue;
    URL.revokeObjectURL(url);
    userPhotos.delete(id);
    if (id === PROFILE_PHOTO_ID) setHeaderPhoto(null);
  }
  let kept = true;
  for (const [id, photo] of next) {
    if (await savePhoto(id, photo)) showPhoto(id, photo);
    else kept = false;
  }
  onChange(true);
  return { before, kept };
}

// Photos load a moment after the page opens; the screen is drawn again once they are ready.
void loadPhotos().then((photos) => {
  for (const [recipeId, photo] of photos) showPhoto(recipeId, photo);
  // Redrawing while someone types in the recipe form would throw away what they have typed so far.
  if (photos.size && !["new", "edit"].includes(currentRoute().name)) render();
});

// --- redrawing -------------------------------------------------------------

let redraw: () => void = () => {};

/** Called once by main.ts, which owns drawing the current screen. */
export function setRedraw(draw: () => void): void {
  redraw = draw;
}

/** Draws the current screen again from the current state. */
export function render(): void {
  redraw();
}

// --- pop-up messages -------------------------------------------------------

/** Long enough to read a message and reach its Undo button. */
const TOAST_MILLISECONDS = 5000;
/** A message asking something stays longer, so there's time to read it and answer. */
const QUESTION_MILLISECONDS = 12000;

export interface ToastOptions {
  /** Offers an Undo button that runs this. It should put things back and say so. */
  undo?: () => void;
  /** Runs when the message goes away without Undo (timed out, tapped away or replaced): the change is final. */
  settle?: () => void;
  /** A button that goes to a place, such as the folder a recipe was just put in. */
  open?: { label: string; href: string };
  /** Makes the message a question with Yes and No; Yes runs this. No, or letting it go, does nothing. */
  yes?: () => void;
}

let toastBox: HTMLElement | null = null;
let toastTimer: number | undefined;
let showing: ToastOptions = {};

/** Hides the message. Unless `undone`, whatever was waiting on it becomes final. */
function closeToast(undone: boolean): void {
  const { settle } = showing;
  showing = {};
  window.clearTimeout(toastTimer);
  if (toastBox) toastBox.hidden = true;
  if (!undone) settle?.();
}

/**
 * Shows a short message at the bottom of the screen for 5 seconds. Tapping it closes it. With `undo` it has an Undo
 * button; a new message replaces the old one, which makes the old change final.
 */
export function toast(message: string, options: ToastOptions = {}): void {
  if (!toastBox) {
    const box = document.createElement("div");
    box.className = "toast";
    box.setAttribute("role", "status");
    box.addEventListener("click", (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>("button.toast-undo");
      const undo = button && !button.dataset.answer ? showing.undo : undefined;
      const yes = button?.dataset.answer === "yes" ? showing.yes : undefined;
      closeToast(Boolean(undo));
      undo?.();
      yes?.();
    });
    document.body.append(box);
    toastBox = box;
  }
  closeToast(false);
  showing = options;
  const text = document.createElement("span");
  text.textContent = message;
  toastBox.replaceChildren(text);
  if (options.open) {
    const link = document.createElement("a");
    link.className = "toast-undo";
    link.href = options.open.href;
    link.textContent = options.open.label;
    toastBox.append(link);
  }
  const addButton = (label: string, answer?: "yes" | "no") => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "toast-undo";
    button.textContent = label;
    if (answer) button.dataset.answer = answer;
    toastBox?.append(button);
  };
  if (options.yes) {
    addButton("Yes", "yes");
    addButton("No", "no");
  }
  if (options.undo) addButton("Undo");
  toastBox.title = "Tap to close";
  toastBox.hidden = false;
  toastTimer = window.setTimeout(() => closeToast(false), options.yes ? QUESTION_MILLISECONDS : TOAST_MILLISECONDS);
}

/**
 * Saves a change that removes or moves something, and says so with an Undo button. Undo puts the data back as it was,
 * but only when nothing else has changed since, so it can never undo something else by mistake.
 */
export function commitWithUndo(
  next: AppData,
  message: string,
  options: { onUndo?: () => void; settle?: () => void; open?: ToastOptions["open"] } = {},
): void {
  const before = data;
  if (!commit(next)) return;
  const after = data;
  toast(message, {
    undo() {
      if (data !== after) {
        toast("Couldn't undo, because something else has changed since.");
        return;
      }
      commit(before);
      options.onUndo?.();
      render();
      toast("Undone");
    },
    settle: options.settle,
    open: options.open,
  });
}

// --- nutrition food data ---------------------------------------------------

let foodDb: FoodDb | null = null;
let foodsStatus: "idle" | "loading" | "ready" | "failed" = "idle";

export const getFoodDb = (): FoodDb | null => foodDb;
/** Whether the food data has loaded, for screens that search it directly (Quick add). */
export const foodsState = (): "idle" | "loading" | "ready" | "failed" => foodsStatus;

/**
 * Loads the USDA food data (about 1.3 MB) the first time a screen needs nutrition, not at startup,
 * because the search and pantry screens never use it. Safe to call repeatedly.
 */
export function ensureFoods(): void {
  if (foodsStatus !== "idle") return;
  foodsStatus = "loading";
  void (async () => {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}foods.json`);
      if (!response.ok) throw new Error("foods.json not found");
      foodDb = new FoodDb((await response.json()) as RawFoods);
      foodsStatus = "ready";
    } catch {
      foodsStatus = "failed";
    }
    // Redrawing while someone types in the recipe form would throw away what they have typed so far.
    if (!["new", "edit"].includes(currentRoute().name)) render();
  })();
}

/** Nutrition for each recipe, worked out once. Recipes are replaced, never edited, when they change. */
const nutritionCache = new WeakMap<Recipe, NutritionResult>();

function nutritionOf(recipe: Recipe, db: FoodDb): NutritionResult {
  let result = nutritionCache.get(recipe);
  if (!result) {
    result = computeNutrition(recipe, db);
    nutritionCache.set(recipe, result);
  }
  return result;
}

export function nutritionFor(recipe: Recipe): NutritionState {
  if (foodsStatus === "failed") return { status: "failed" };
  if (!foodDb) return { status: "loading" };
  return { status: "ready", result: nutritionOf(recipe, foodDb) };
}

/**
 * What one serving of a recipe contributes to a day. Null while the nutrition data is not ready, and for a recipe
 * whose servings are not stated, because there is no honest number for one serving of it.
 */
export function mealNutritionFor(recipe: Recipe): MealNutrition | null {
  if (!servingsKnown(recipe)) return null;
  const nutrition = nutritionFor(recipe);
  return nutrition.status === "ready" ? mealNutrition(recipe, nutrition.result) : null;
}

/** Calories in one serving, or null while the data loads or when the recipe's servings are not stated. */
export function caloriesPerServing(recipe: Recipe): number | null {
  if (!foodDb || !servingsKnown(recipe)) return null;
  return perServing(nutritionOf(recipe, foodDb).totals, recipe.servings)[N.kcal] ?? null;
}

import {
  commit,
  commitWithUndo,
  ensureFoods,
  foundRecipes,
  getData,
  getFoodDb,
  hasUserPhoto,
  hideUserPhoto,
  keepChosenPhoto,
  mealNutritionFor,
  nutritionFor,
  render,
  savedRecipe,
  toast,
  withUserPhoto,
} from "../app";
import { confirmAction } from "../confirm";
import { cookingSession } from "../cooking";
import { checkAllergens } from "../domain/allergens";
import { cuisineOf } from "../domain/cuisines";
import {
  describeDay,
  entriesOn,
  isDateString,
  newLogEntry,
  parseServings,
  sumMeals,
  todayString,
} from "../domain/daily";
import { dietFit } from "../domain/diet";
import { dislikedIn } from "../domain/dislikes";
import { progressSummary } from "../domain/goals";
import { suggestFoodQuery } from "../domain/nutrition";
import { planUseUpForServings, type UseUpPlan } from "../domain/pantry";
import { isMealTime } from "../domain/plans";
import { noteProblem, rateRecipe, ratingAfterTap, setRecipeNote } from "../domain/recipeNotes";
import { profileIsSet } from "../domain/searchFilters";
import { servingsKnown, withServings } from "../domain/servings";
import { addToShopping, missingForRecipe } from "../domain/shopping";
import {
  addFolder,
  addLogEntries,
  applyPantryChanges,
  deleteRecipe,
  folderNameProblem,
  foldersContaining,
  recordView,
  saveRecipe,
  toggleInFolder,
} from "../domain/state";
import type { Recipe } from "../domain/types";
import { goTo, type Route } from "../router";
import { canBeLiked, fetchLikes, type LikeState, setLike } from "../services/likes";
import { lookupMeal, MEALDB_PREFIX } from "../services/mealdb";
import { lookupWikibooksRecipe, WIKIBOOKS_PREFIX } from "../services/wikibooks";
import { messagePage, type Notice } from "../views/common";
import {
  adjustedFor,
  adjustLiveParts,
  foodResultsHtml,
  pantryPreviewHtml,
  type RecipeViewData,
  type RecipeViewState,
  recipePage,
} from "../views/recipe";
import { askToKeepLeftovers } from "./leftovers";
import { cook, planRecipe } from "./mealActions";
import type { PageController } from "./page";

const FOOD_RESULT_LIMIT = 12;

/** Everything here describes what the screen is showing, and starts fresh each time a recipe is opened. */
/** Which small pop-up is open under the recipe's buttons. Only one can be open at a time. */
type Popup = "folders" | "eat" | "plan" | "more" | null;
let popup: Popup = null;
/** The answer to the last "Create and add" in the Folder pop-up, shown in the pop-up until it closes. */
let folderNotice: Notice | null = null;
let view: RecipeViewState = freshView();
/** Whether the box for writing the person's note is open. */
let noteEditing = false;
/** Which ingredient's "which food is this?" box is open, and what is typed in it. */
let foodPicker: { index: number; query: string } | null = null;
/** Recipes that could not be fetched from the recipe database, and ones being fetched now. */
const lookupFailed = new Set<string>();
const lookingUp = new Set<string>();

function freshView(): RecipeViewState {
  return { adjusting: false, scale: 1, nutrient: "protein", target: null };
}

/** The recipe a route is about: the saved copy if there is one, else one seen in search or the database. */
export function recipeForRoute(route: Route): Recipe | undefined {
  if (route.name === "recipe") return savedRecipe(route.id);
  if (route.name === "found") return savedRecipe(route.id) ?? foundRecipes.get(route.id);
  return undefined;
}

function needsLookup(route: Route): route is Route & { name: "found" } {
  return (
    route.name === "found" &&
    !recipeForRoute(route) &&
    (route.id.startsWith(MEALDB_PREFIX) || route.id.startsWith(WIKIBOOKS_PREFIX)) &&
    !lookupFailed.has(route.id)
  );
}

async function loadFoundRecipe(id: string): Promise<void> {
  if (lookingUp.has(id)) return;
  lookingUp.add(id);
  try {
    const recipe = id.startsWith(WIKIBOOKS_PREFIX) ? await lookupWikibooksRecipe(id) : await lookupMeal(id);
    if (recipe) foundRecipes.set(id, recipe);
    else lookupFailed.add(id);
  } catch {
    lookupFailed.add(id);
  }
  lookingUp.delete(id);
  render();
}

/** Each shared recipe's like total, once fetched this visit: "loading", "failed" (the heart is left out) or the total. */
const likes = new Map<string, LikeState | "loading" | "failed">();

/** Fetches a shared recipe's like total the first time its page is shown, then redraws with the heart. */
function loadLikes(recipeId: string): void {
  if (!canBeLiked(recipeId) || likes.has(recipeId)) return;
  likes.set(recipeId, "loading");
  fetchLikes(recipeId)
    .then((state) => likes.set(recipeId, state))
    .catch(() => likes.set(recipeId, "failed"))
    .finally(() => render());
}

/** Likes or unlikes at once on screen, then keeps the server's total; if the server can't be reached, puts it back. */
function toggleLike(recipeId: string): void {
  const before = likes.get(recipeId);
  if (!before || typeof before === "string") return;
  const liked = !before.liked;
  likes.set(recipeId, { liked, count: Math.max(0, before.count + (liked ? 1 : -1)) });
  render();
  setLike(recipeId, liked)
    .then((state) => likes.set(recipeId, state))
    .catch(() => {
      likes.set(recipeId, before);
      toast("Couldn't reach the likes server, so your like wasn't saved. Try again in a moment.");
    })
    .finally(() => render());
}

function viewData(recipe: Recipe): RecipeViewData {
  const data = getData();
  const db = getFoodDb();
  const like = likes.get(recipe.id);
  return {
    likes: like && typeof like !== "string" ? like : null,
    recipe: withUserPhoto(recipe),
    hasUserPhoto: hasUserPhoto(recipe.id),
    saved: Boolean(savedRecipe(recipe.id)),
    folders: data.folders,
    memberOf: foldersContaining(data, recipe.id),
    popOpen: popup === "folders",
    moreOpen: popup === "more",
    folderNotice: popup === "folders" ? folderNotice : null,
    eatOpen: popup === "eat",
    planOpen: popup === "plan",
    noteEditing,
    eatPlan: popup === "eat" && servingsKnown(recipe) ? eatPlan(recipe, 1) : null,
    today: todayString(),
    nutrition: nutritionFor(recipe),
    ui: view,
    picker: foodPicker && db ? { ...foodPicker, results: db.searchLoosely(foodPicker.query, FOOD_RESULT_LIMIT) } : null,
    disliked: dislikedIn(recipe.ingredients, data.profile.dislikes),
    cookingStep: cookingSession()?.recipe.id === recipe.id ? (cookingSession()?.step ?? null) : null,
    // What the pantry lacks at the amounts shown, worked out once the food data is here to compare amounts.
    shopping: db
      ? {
          missing: missingForRecipe(recipe, shownFactor(recipe), data.pantry, db).length,
          pantryEmpty: !data.pantry.items.length,
        }
      : undefined,
    fit: {
      profileSet: profileIsSet(data.profile),
      diets: db ? data.profile.diets.map((diet) => dietFit(recipe, diet, db)) : null,
      favoriteCuisine: data.profile.favoriteCuisines.find((cuisine) => cuisine === cuisineOf(recipe)) ?? null,
      hasDislikes: data.profile.dislikes.length > 0,
    },
    allergies: data.profile.allergies.length
      ? {
          asked: data.profile.allergies,
          check: db ? checkAllergens(recipe, db, data.profile.allergies) : null,
        }
      : null,
  };
}

/** Saves a changed copy of the recipe: into the library if it is saved, else just for this visit. */
function updateRecipe(recipe: Recipe, updated: Recipe): void {
  if (savedRecipe(recipe.id)) commit(saveRecipe(getData(), updated));
  else foundRecipes.set(recipe.id, updated);
}

/** Saves a food choice for one ingredient, or clears it (undefined) to go back to the automatic match. */
function setIngredientFood(recipe: Recipe, index: number, foodId: number | undefined): void {
  const ingredients = recipe.ingredients.map((ingredient, i) => {
    if (i !== index) return ingredient;
    const { foodId: _previous, ...rest } = ingredient;
    return foodId === undefined ? rest : { ...rest, foodId };
  });
  updateRecipe(recipe, { ...recipe, ingredients });
}

/** Refreshes only the parts that depend on the slider, so dragging it is not interrupted. */
function updateAdjustLive(route: Route): void {
  const recipe = recipeForRoute(route);
  const parts = recipe ? adjustLiveParts(viewData(recipe)) : null;
  if (!parts) return;
  const ingredients = document.getElementById("ingredients-panel");
  const steps = document.getElementById("steps-panel");
  const result = document.getElementById("adjust-result");
  if (ingredients) ingredients.outerHTML = parts.ingredients;
  if (steps) steps.outerHTML = parts.steps;
  if (result) result.outerHTML = parts.result;
}

/** What eating this many servings would take out of the pantry. Null until the nutrition data is ready. */
function eatPlan(recipe: Recipe, servings: number): UseUpPlan | null {
  const db = getFoodDb();
  return db ? planUseUpForServings(recipe, servings, getData().pantry.items, db) : null;
}

/** Keeps the picture chosen in the file box as the person's own photo of this saved recipe. */
async function addPhoto(recipe: Recipe | undefined, input: HTMLInputElement): Promise<void> {
  if (!recipe || !savedRecipe(recipe.id)) {
    input.value = "";
    return;
  }
  await keepChosenPhoto(input, recipe.id);
}

/**
 * Takes a recipe out of My recipes, after asking. A recipe from search stays open, so its Save button can save it
 * again; one the person wrote or pasted is gone for good, so My recipes opens instead.
 */
async function unsave(recipe: Recipe, route: Route): Promise<void> {
  const writtenHere = recipe.source === "own" || recipe.source === "imported";
  const sure = await confirmAction({
    title: `Remove "${recipe.title}" from My recipes?`,
    text: writtenHere
      ? "You added this recipe yourself, so once the Undo message is gone, so is the recipe."
      : "It also leaves its folders, and your photo of it is removed. You can find it again by searching, and undo this for a few seconds.",
    confirmLabel: "Remove recipe",
  });
  if (!sure) return;
  // The photo stays hidden until the message goes, so Undo can bring it back with the recipe.
  const photo = hideUserPhoto(recipe.id);
  popup = null;
  commitWithUndo(deleteRecipe(getData(), recipe.id), `Removed "${recipe.title}" from My recipes`, {
    onUndo: photo.restore,
    settle: photo.forget,
  });
  if (writtenHere) {
    goTo("#/kitchen");
    return;
  }
  foundRecipes.set(recipe.id, recipe);
  if (route.name === "recipe") goTo(`#/found/${encodeURIComponent(recipe.id)}`);
  else render();
}

/** The amounts the recipe page shows: the ½× 1× 2× choice, or what Adjust by nutrient worked out. */
function shownFactor(recipe: Recipe): number {
  if (!view.adjusting) return view.scale;
  const nutrition = nutritionFor(recipe);
  return nutrition.status === "ready" ? (adjustedFor(recipe, nutrition.result, view)?.factor ?? 1) : 1;
}

/** Which pop-up each of the recipe's buttons opens. */
const POPUPS: Record<string, Popup> = {
  "toggle-pop": "folders",
  "toggle-eat": "eat",
  "toggle-plan-pop": "plan",
  "toggle-more": "more",
};

/** Puts the recipe on the calendar for the day, meal and servings chosen in the "Plan it" pop-up. */
function planFromForm(form: HTMLFormElement, recipe: Recipe | undefined): void {
  const field = (name: string) => (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "";
  const date = field("date");
  const servings = parseServings(field("servings"));
  const meal = field("meal");
  if (!recipe) return;
  if (!isDateString(date) || date < todayString()) {
    toast("Pick today or a day after it.");
  } else if (servings === null) {
    toast("Enter a number of servings between 0.1 and 50.");
  } else {
    planRecipe(recipe, date, servings, isMealTime(meal) ? meal : "", true);
    popup = null;
    render();
  }
}

/** Adds a serving of the recipe to the history for the day chosen in the pop-up. */
function logMeal(form: HTMLFormElement, recipe: Recipe | undefined): void {
  const servings = parseServings((form.elements.namedItem("servings") as HTMLInputElement).value);
  const date = (form.elements.namedItem("date") as HTMLInputElement).value;
  const note = (form.elements.namedItem("note") as HTMLInputElement).value;
  const meal = recipe ? mealNutritionFor(recipe) : null;
  if (recipe && !servingsKnown(recipe)) {
    toast("Enter how many servings this recipe makes first.");
  } else if (servings === null) {
    toast("Enter a number of servings between 0.1 and 50.");
  } else if (!isDateString(date)) {
    toast("Pick a day.");
  } else if (!recipe || !meal) {
    toast("The nutrition data is still loading. Try again in a moment.");
  } else {
    const logged = newLogEntry(recipe, meal, servings, date, note);
    const withMeal = addLogEntries(getData(), [logged]);
    const takeFromPantry = (form.elements.namedItem("usePantry") as HTMLInputElement | null)?.checked ?? false;
    const plan = takeFromPantry ? eatPlan(recipe, servings) : null;
    const changes = plan?.changes.map((change) => ({ name: change.name, after: change.after })) ?? [];
    commit(changes.length ? applyPantryChanges(withMeal, changes) : withMeal);
    popup = null;
    // With goals set, the message also says how the day now stands, so progress shows the moment a meal is logged.
    const progress = progressSummary(sumMeals(entriesOn(getData().log, date)), getData().profile.goals);
    const message = `Added to ${describeDay(date, todayString()).toLowerCase()}${changes.length ? " and your pantry updated" : ""}${progress ? `. So far: ${progress}` : ""}`;
    if (!askToKeepLeftovers([{ meal: logged, recipe }], message)) toast(message);
    render();
  }
}

/** ", and saved to My recipes" when giving stars or a note just saved the recipe, since it isn't otherwise said. */
const alsoSaved = (wasSaved: boolean) => (wasSaved ? "" : ", and saved to My recipes");

/** Gives the recipe the stars tapped, or clears them when the chosen star is tapped again (with Undo). */
function rate(recipe: Recipe, tapped: number): void {
  const wasSaved = Boolean(savedRecipe(recipe.id));
  const rating = ratingAfterTap(recipe.rating, tapped);
  const next = rateRecipe(getData(), recipe, rating);
  if (rating === null) commitWithUndo(next, "Stars cleared");
  else if (commit(next)) toast(`Gave it ${rating} star${rating === 1 ? "" : "s"}${alsoSaved(wasSaved)}`);
  render();
}

/** Keeps the note as written, or removes it (with Undo) when the box was emptied. */
function saveNote(recipe: Recipe, text: string): void {
  const problem = noteProblem(text);
  if (problem) {
    toast(problem);
    return;
  }
  const wasSaved = Boolean(savedRecipe(recipe.id));
  noteEditing = false;
  if (!text.trim()) {
    if (recipe.note) commitWithUndo(setRecipeNote(getData(), recipe, ""), "Note removed");
  } else if (commit(setRecipeNote(getData(), recipe, text))) {
    toast(`Note saved${alsoSaved(wasSaved)}`);
  }
  render();
}

export const recipeController: PageController = {
  handles: (route) => route.name === "recipe" || route.name === "found",

  enter(route) {
    popup = null;
    view = freshView();
    foodPicker = null;
    noteEditing = false;
    // Remembered for the For you screen's "Pick up where you left off".
    if (route.name === "recipe" || route.name === "found") commit(recordView(getData(), route.id));
  },

  render(route) {
    const recipe = recipeForRoute(route);
    if (!recipe) {
      return needsLookup(route)
        ? `<main class="page"><p class="status" role="status">Loading recipe…</p></main>`
        : messagePage("search", "Recipe not found", "It may have been removed, or the recipe database is unavailable.");
    }
    return recipePage(viewData(recipe));
  },

  afterRender(route) {
    ensureFoods();
    if (needsLookup(route)) void loadFoundRecipe(route.id);
    if (route.name === "recipe" || route.name === "found") loadLikes(route.id);
  },

  action(name, element, route) {
    const recipe = recipeForRoute(route);
    switch (name) {
      case "toggle-like":
        if (recipe) toggleLike(recipe.id);
        break;
      case "rate":
        if (recipe) rate(recipe, Number(element.dataset.stars));
        break;
      case "edit-note": {
        noteEditing = true;
        render();
        const box = document.querySelector<HTMLTextAreaElement>('[data-form="recipe-note"] textarea');
        box?.focus();
        box?.setSelectionRange(box.value.length, box.value.length);
        break;
      }
      case "cancel-note":
        noteEditing = false;
        render();
        break;
      case "toggle-pop":
      case "toggle-eat":
      case "toggle-plan-pop":
      case "toggle-more": {
        const wanted: Popup = POPUPS[name] ?? null;
        popup = popup === wanted ? null : wanted;
        folderNotice = null;
        render();
        break;
      }
      case "add-missing": {
        if (!recipe) return;
        const needed = missingForRecipe(recipe, shownFactor(recipe), getData().pantry, getFoodDb());
        if (!needed.length) {
          toast("Your pantry has everything for this recipe.");
          return;
        }
        const { data } = addToShopping(getData(), needed, getFoodDb());
        commitWithUndo(data, `Added ${needed.length} item${needed.length === 1 ? "" : "s"} to your shopping list`, {
          open: { label: "Open", href: "#/shopping" },
        });
        render();
        break;
      }
      case "start-cooking":
        if (recipe) void cook(recipe, shownFactor(recipe));
        break;
      case "toggle-adjust":
        view.adjusting = !view.adjusting;
        render();
        document.querySelector<HTMLElement>('[data-action="toggle-adjust"]')?.focus();
        break;
      case "set-scale":
        view.scale = Number(element.dataset.scale);
        render();
        break;
      case "open-food-picker": {
        const index = Number(element.dataset.index);
        const ingredient = recipe?.ingredients[index];
        if (!ingredient) return;
        foodPicker = { index, query: suggestFoodQuery(ingredient.name) };
        render();
        document.querySelector<HTMLInputElement>('[data-role="food-search"]')?.focus();
        break;
      }
      case "close-food-picker":
        foodPicker = null;
        render();
        break;
      case "choose-food":
        if (!recipe) return;
        setIngredientFood(recipe, Number(element.dataset.index), Number(element.dataset.foodId));
        foodPicker = null;
        toast("Nutrition updated for that ingredient");
        render();
        break;
      case "reset-food":
        if (!recipe) return;
        setIngredientFood(recipe, Number(element.dataset.index), undefined);
        foodPicker = null;
        toast("Back to the automatic match");
        render();
        break;
      case "toggle-save":
        if (!recipe) return;
        if (savedRecipe(recipe.id)) {
          void unsave(recipe, route);
          return;
        }
        commit(saveRecipe(getData(), recipe));
        toast("Saved to My recipes");
        render();
        break;
      case "choose-photo":
        // The menu closes with the redraw after the photo is added; redrawing now would drop the file box mid-choice.
        popup = null;
        document.querySelector<HTMLInputElement>('[data-role="photo-file"]')?.click();
        break;
      case "remove-photo": {
        if (!recipe) return;
        popup = null;
        render();
        void confirmAction({
          title: "Remove your photo?",
          text: "The recipe goes back to its own picture, or a food tile. You can undo this for a few seconds.",
          confirmLabel: "Remove photo",
        }).then((sure) => {
          if (!sure) return;
          const photo = hideUserPhoto(recipe.id);
          toast("Photo removed", {
            undo() {
              photo.restore();
              render();
              toast("Undone");
            },
            settle: photo.forget,
          });
          render();
        });
        break;
      }
    }
  },

  clickAway(target) {
    if (popup && !target.closest(".pop-wrap")) {
      popup = null;
      render();
    }
  },

  change(target, route) {
    const recipe = recipeForRoute(route);
    if (target.dataset.role === "photo-file") {
      void addPhoto(recipe, target);
      return;
    }
    if (target.dataset.action === "toggle-folder" && recipe && target.dataset.folderId) {
      const wasSaved = Boolean(savedRecipe(recipe.id));
      const folder = getData().folders.find((candidate) => candidate.id === target.dataset.folderId);
      commit(toggleInFolder(getData(), target.dataset.folderId, recipe));
      // Ticking a folder says so; a recipe put in a folder is also saved, so that is said too when it just happened.
      const name = folder?.name ?? "the folder";
      toast(
        target.checked ? `Added to ${name}${wasSaved ? "" : " and saved to My recipes"}` : `Taken out of ${name}`,
        target.checked && folder ? { open: { label: "Open", href: `#/kitchen/${encodeURIComponent(folder.id)}` } } : {},
      );
      render();
    } else if (target.dataset.role === "servings" && recipe) {
      const servings = Number(target.value);
      if (Number.isInteger(servings) && servings >= 1 && servings <= 100) {
        updateRecipe(recipe, withServings(recipe, servings)); // stating them clears "not stated"
        view.target = null; // the slider's "one serving" starting point just changed
      } else {
        toast("Servings must be a whole number from 1 to 100.");
      }
      render();
    } else if (target.dataset.role === "scale-custom") {
      const scale = Number(target.value);
      if (scale >= 0.1 && scale <= 50) view.scale = scale;
      else toast("Pick a multiplier between 0.1 and 50.");
      render();
    } else if (target.dataset.role === "adjust-nutrient") {
      view.nutrient = target.value as RecipeViewState["nutrient"];
      view.target = null;
      render();
    }
  },

  input(target, route) {
    const db = getFoodDb();
    if (target.dataset.role === "food-search" && foodPicker && db) {
      foodPicker.query = target.value; // update only the list, so the search box keeps focus while typing
      const results = document.getElementById("food-results");
      if (results) {
        results.outerHTML = foodResultsHtml(
          db.searchLoosely(target.value, FOOD_RESULT_LIMIT),
          foodPicker.index,
          target.value,
        );
      }
      return;
    }
    if (target.dataset.role === "eat-servings") {
      // Redraw only the pantry preview, so the box keeps focus while the servings are typed.
      const servings = parseServings(target.value);
      const recipe = recipeForRoute(route);
      const preview = document.getElementById("eat-pantry");
      if (servings !== null && recipe && preview)
        preview.outerHTML = pantryPreviewHtml(eatPlan(recipe, servings), servings);
      return;
    }
    const isSlider = target.dataset.role === "adjust-slider";
    if (!isSlider && target.dataset.role !== "adjust-target") return;
    const value = Number(target.value);
    if (!(value > 0)) return; // an empty or zero box while typing: wait for a real number
    view.target = value;
    const other = document.querySelector<HTMLInputElement>(
      isSlider ? '[data-role="adjust-target"]' : '[data-role="adjust-slider"]',
    );
    if (other) {
      other.value = isSlider
        ? String(Math.round(value * (value >= 10 ? 1 : 10)) / (value >= 10 ? 1 : 10))
        : String(value);
    }
    updateAdjustLive(route);
  },

  submit(kind, form, route) {
    if (kind === "recipe-note") {
      const recipe = recipeForRoute(route);
      const text = (form.elements.namedItem("note") as HTMLTextAreaElement | null)?.value ?? "";
      if (recipe) saveNote(recipe, text);
      return;
    }
    if (kind === "log-meal") {
      logMeal(form, recipeForRoute(route));
      return;
    }
    if (kind === "plan-meal") {
      planFromForm(form, recipeForRoute(route));
      return;
    }
    if (kind !== "new-folder-here") return;
    const name = (form.elements.namedItem("name") as HTMLInputElement | null)?.value ?? "";
    const problem = folderNameProblem(getData(), name);
    const created = problem ? null : addFolder(getData(), name);
    if (!created) {
      folderNotice = { ok: false, text: problem ?? "That name can't be used." };
      render();
      const box = document.querySelector<HTMLInputElement>('[data-form="new-folder-here"] input');
      if (box) {
        box.value = name;
        box.focus();
      }
      return;
    }
    commit(created.data);
    const recipe = recipeForRoute(route);
    const wasSaved = recipe ? Boolean(savedRecipe(recipe.id)) : true;
    if (recipe) commit(toggleInFolder(getData(), created.folder.id, recipe));
    // Putting a recipe in a folder also saves it, so the message says so when that just happened.
    folderNotice = {
      ok: true,
      text: `Folder "${created.folder.name}" created and this recipe added to it${wasSaved ? "" : " (and saved to My recipes)"}.`,
      link: { label: "Open the folder", href: `#/kitchen/${encodeURIComponent(created.folder.id)}` },
    };
    render();
  },
};

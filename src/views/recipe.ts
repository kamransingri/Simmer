import { type AllergenWarning, allergenLabel } from "../domain/allergens";
import { DIETS, type DietFit } from "../domain/diet";
import {
  type Adjusted,
  adjustForTarget,
  type Food,
  type IngredientLine,
  N,
  NUTRIENT_INFO,
  type NutrientInfo,
  type NutrientKey,
  type NutritionResult,
  type NutritionState,
  perServing,
} from "../domain/nutrition";
import type { UseUpPlan } from "../domain/pantry";
import { MEAL_TIMES } from "../domain/plans";
import { MAX_NOTE_LENGTH, STAR_COUNT } from "../domain/recipeNotes";
import { servingsKnown } from "../domain/servings";
import { scaleStepHtml } from "../domain/stepScaling";
import { round } from "../domain/text";
import type { Allergen, Folder, Ingredient, Recipe } from "../domain/types";
import {
  esc,
  FOLDER_ICON,
  foodTile,
  formatIngredientAmount,
  header,
  mealLabelSuggestions,
  type Notice,
  noticeHtml,
  stockAmount,
} from "./common";
import { amount, infoFor, nutrientSummary } from "./nutrients";

/** Wikibooks text may be reused if the authors are credited and the license is named and linked. */
const WIKIBOOKS_LICENSE = { name: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/" };

/** A nutrient name for the middle of a sentence: "protein", but "Vitamin C" keeps its capitals. */
function inSentence(info: NutrientInfo): string {
  return info.key === "vitC" || info.key === "vitA" ? info.label : info.label.toLowerCase();
}

/** What the recipe page is showing. None of this is saved with the recipe. */
export interface RecipeViewState {
  /** Whether "Adjust by nutrient" is open in the Nutrition section; while it is, it decides the amounts. */
  adjusting: boolean;
  /** Multiplier for ingredient amounts while not adjusting (0.5 = half the recipe). */
  scale: number;
  nutrient: NutrientKey;
  /** Target amount of `nutrient` while adjusting, or null for "one serving's worth". */
  target: number | null;
}

/** The open "which food is this?" box for one ingredient. */
export interface FoodPickerView {
  index: number;
  query: string;
  results: Food[];
}

export interface RecipeViewData {
  recipe: Recipe;
  saved: boolean;
  /**
   * How many people like this recipe and whether this device does. Null for a recipe only this person has, while the
   * total is loading, or when the likes server can't be reached; the heart is then left out.
   */
  likes?: { count: number; liked: boolean } | null;
  folders: Folder[];
  memberOf: Set<string>;
  /** Whether the Folder pop-up is open. */
  popOpen: boolean;
  /** Whether the More menu (edit, photo, original recipe) is open. */
  moreOpen: boolean;
  /** What "Create and add" in the Folder pop-up just did, or why it could not. */
  folderNotice?: Notice | null;
  /** Whether the "I ate this" box is open, and today's date for its day box. */
  eatOpen: boolean;
  /** Whether the "Plan it" box is open. */
  planOpen: boolean;
  /** Whether the box for writing the person's note is open. */
  noteEditing?: boolean;
  /** What eating one serving would take out of the pantry; null until the nutrition data is ready. */
  eatPlan: UseUpPlan | null;
  today: string;
  nutrition: NutritionState;
  ui: RecipeViewState;
  picker: FoodPickerView | null;
  /** Whether the person added their own photo to this recipe, which is shown in place of any other. */
  hasUserPhoto: boolean;
  /** Foods from the person's "don't like" list that the recipe uses. */
  disliked: string[];
  /** How the recipe stands against the person's profile, for "How this fits you"; left out when not worked out. */
  fit?: ProfileFit;
  /** The step this recipe is being cooked at in cook mode (0 for the first), or null when it is not being cooked. */
  cookingStep?: number | null;
  /**
   * How many of the recipe's ingredients the pantry lacks (none of, or too little of) at the amounts shown, and whether
   * the pantry has anything in it; left out while the food data loads.
   */
  shopping?: { missing: number; pantryEmpty: boolean };
  /**
   * The allergens in the person's profile and what the recipe's ingredients say about them, or null when the profile
   * lists none. `check` is null while the food data is loading.
   */
  allergies: { asked: Allergen[]; check: { warnings: AllergenWarning[]; unchecked: string[] } | null } | null;
}

/** What "How this fits you" needs beyond the allergies and disliked foods. */
export interface ProfileFit {
  /** Whether the person has a profile at all. Without one the box only offers to set one up. */
  profileSet: boolean;
  /** Each diet in the profile and how the recipe stands against it, or null while the food data loads. */
  diets: DietFit[] | null;
  /** The recipe's cuisine when it is one of the person's favorites. */
  favoriteCuisine: string | null;
  /** Whether the profile lists foods the person doesn't like, so "none of them" is worth saying. */
  hasDislikes: boolean;
}

const dietLabel = (fit: DietFit) => DIETS.find((diet) => diet.key === fit.diet)?.label ?? fit.diet;

/** One diet's line: fits (checked against every ingredient), doesn't (and what rules it out), or can't be told. */
function dietLine(fit: DietFit): string {
  const label = dietLabel(fit);
  const names = fit.ingredients.map((name) => esc(name)).join(", ");
  if (fit.answer === "yes") {
    return `<li class="fit yes"><span class="fit-mark" aria-hidden="true">✓</span><span><b>${esc(label)}</b>: checked against every ingredient</span></li>`;
  }
  if (fit.answer === "no") {
    return `<li class="fit no"><span class="fit-mark" aria-hidden="true">✗</span><span><b>Not ${esc(label.toLowerCase())}</b>: uses ${names}</span></li>`;
  }
  return `<li class="fit unsure"><span class="fit-mark" aria-hidden="true">?</span><span><b>Not sure it's ${esc(label.toLowerCase())}</b>: the app can't tell from ${names || "some ingredients"}</span></li>`;
}

/**
 * "How this fits you": the person's diets, favorite cuisine, foods they don't like and allergies, against this recipe,
 * each with its reason. Without a profile it offers to set one up.
 */
function fitBox(view: RecipeViewData): string {
  const { fit } = view;
  if (fit && !fit.profileSet) {
    return `<p class="note fit-none"><a href="#/profile">Set up your profile</a> to see how recipes fit your diet, allergies and the foods you like.</p>`;
  }
  const lines = [
    ...(fit?.diets === null
      ? [`<li class="fit"><span class="fit-mark" aria-hidden="true">…</span><span>Checking your diets…</span></li>`]
      : []),
    ...(fit?.diets ?? []).map(dietLine),
    fit?.favoriteCuisine
      ? `<li class="fit yes"><span class="fit-mark" aria-hidden="true">★</span><span><b>${esc(fit.favoriteCuisine)}</b>, one of your favorite cuisines</span></li>`
      : "",
    view.disliked.length
      ? `<li class="fit no"><span class="fit-mark" aria-hidden="true">✗</span><span><b>Uses foods you don't like</b>: ${view.disliked.map((food) => esc(food)).join(", ")}</span></li>`
      : fit?.hasDislikes
        ? `<li class="fit yes"><span class="fit-mark" aria-hidden="true">✓</span><span>None of the foods you don't like</span></li>`
        : "",
  ].join("");
  const allergies = view.allergies ? allergyAlert(view.allergies) : "";
  if (!lines && !allergies) return "";
  return `<section class="fit-box" aria-labelledby="fit-title">
    <h2 id="fit-title">How this fits you</h2>
    ${lines ? `<ul class="fit-list">${lines}</ul>` : ""}
    ${allergies}
    <p class="note"><a href="#/profile">Edit your profile</a></p>
  </section>`;
}

/** The warning box for the allergies in the person's profile. It can say what was found, never that a recipe is safe. */
function allergyAlert(allergies: NonNullable<RecipeViewData["allergies"]>): string {
  const { asked, check } = allergies;
  const list = asked.map((key) => allergenLabel(key).toLowerCase()).join(", ");
  if (!check)
    return `<div class="allergy-alert clear" role="status"><p class="muted">Checking for ${esc(list)}…</p></div>`;
  const unchecked = check.unchecked.length
    ? `<p class="note">Not checked, because the app doesn't know these foods: ${check.unchecked.map((name) => esc(name)).join(", ")}.</p>`
    : "";
  if (!check.warnings.length) {
    return `<div class="allergy-alert clear"><p><b>Your allergies:</b> the app didn't find ${esc(list)} in these ingredients. It can miss things, so check labels yourself.</p>${unchecked}</div>`;
  }
  const items = check.warnings
    .map(
      (warning) =>
        `<li><b>${warning.certain ? "Contains" : "May contain"} ${esc(allergenLabel(warning.allergen).toLowerCase())}:</b> ${warning.ingredients.map((name) => esc(name)).join(", ")}</li>`,
    )
    .join("");
  return `<div class="allergy-alert" role="alert"><p><b>⚠ Allergy warning (from your profile)</b></p><ul>${items}</ul>
    <p class="note">The app checks ingredient names and can miss things, so check labels yourself.</p>${unchecked}</div>`;
}

const SKIP_REASON: Record<Exclude<IngredientLine["skipped"], "to-taste" | null>, string> = {
  "no-amount": "no amount given. Use Edit to add one",
  "no-food": "no matching food found",
  "cannot-convert": "can't convert this unit to a weight",
};

const SCALE_CHOICES: [number, string][] = [
  [0.5, "½×"],
  [1, "1×"],
  [2, "2×"],
  [3, "3×"],
];

export function servingsText(servings: number): string {
  const rounded = servings >= 10 ? Math.round(servings) : round(servings, 2);
  return `${rounded} serving${rounded === 1 ? "" : "s"}`;
}

/** The list of foods matching a search, as buttons the user can pick from. */
export function foodResultsHtml(results: Food[], index: number, query: string): string {
  if (!results.length) {
    return `<p class="muted" id="food-results">${query.trim() ? 'No foods found. Try a simpler word, like "chicken" instead of "chicken thighs".' : "Type a food to search."}</p>`;
  }
  const options = results
    .map(
      (
        food,
      ) => `<li><button type="button" class="food-option" data-action="choose-food" data-index="${index}" data-food-id="${food.id}">
      ${esc(food.name)}<small class="muted"> ${Math.round(food.n[N.kcal] ?? 0)} kcal per 100 g</small></button></li>`,
    )
    .join("");
  return `<ul class="food-results" id="food-results">${options}</ul>`;
}

function foodPicker(picker: FoodPickerView, ingredient: Ingredient): string {
  return `<div class="food-picker">
    <label class="field"><span>Which food is "${esc(ingredient.name)}"?</span>
      <input type="search" data-role="food-search" value="${esc(picker.query)}" placeholder="Search foods, e.g. chicken stock" autocomplete="off"></label>
    ${foodResultsHtml(picker.results, picker.index, picker.query)}
    <div class="actions">
      ${ingredient.foodId === undefined ? "" : `<button type="button" class="btn" data-action="reset-food" data-index="${picker.index}">Use the automatic match</button>`}
      <button type="button" class="btn" data-action="close-food-picker">Cancel</button>
    </div>
  </div>`;
}

function foodDetail(line: IngredientLine, index: number): string {
  const change = (label: string) =>
    `<button type="button" class="link-btn" data-action="open-food-picker" data-index="${index}">${label}</button>`;
  if (line.skipped === "to-taste")
    return `<small class="muted">Left out of the nutrition numbers (to taste or optional)</small>`;
  if (line.skipped === "no-food")
    return `<small class="skipped">Not in totals: ${SKIP_REASON["no-food"]}.</small> ${change("Pick a food")}`;
  if (line.skipped === "no-amount") return `<small class="skipped">Not in totals: ${SKIP_REASON["no-amount"]}.</small>`;
  const counted = line.food ? `Counted as: ${esc(line.food.name)}${line.chosenByUser ? " (your choice)" : ""}` : "";
  if (line.skipped === "cannot-convert") {
    return `<small class="skipped">Not in totals: ${SKIP_REASON["cannot-convert"]}.</small> <small class="muted">${counted}</small> ${change("Change food")}`;
  }
  return `<small class="muted">${counted}</small> ${change("Change")}`;
}

function ingredientItem(
  ingredient: Ingredient,
  line: IngredientLine | undefined,
  factor: number,
  index: number,
  picker: FoodPickerView | null,
): string {
  const detail = line ? foodDetail(line, index) : "";
  const note = ingredient.qty > 0 && ingredient.note ? `, ${esc(ingredient.note)}` : "";
  const pickerHtml = picker && picker.index === index ? foodPicker(picker, ingredient) : "";
  return `<li><span class="amount">${esc(formatIngredientAmount(ingredient, factor))}</span>
    <span>${esc(ingredient.name)}${note}${detail ? `<br>${detail}` : ""}</span>${pickerHtml}</li>`;
}

/**
 * What the pantry lacks for the recipe, ready to go on the shopping list with one tap; or, when it has everything,
 * saying so. Nothing while the food data loads.
 */
function shoppingButton(shopping: RecipeViewData["shopping"]): string {
  if (!shopping) return "";
  if (!shopping.missing) return `<p class="note shop-have-all">✓ Your pantry has everything for this recipe.</p>`;
  const what = shopping.pantryEmpty
    ? `Add all ${shopping.missing} to shopping list`
    : `Add ${shopping.missing} missing to shopping list`;
  return `<div class="shop-add"><button type="button" class="btn" data-action="add-missing">🛒 ${what}</button></div>`;
}

/**
 * The ingredients, headed by how many servings the recipe makes and the buttons that multiply it. `scale` is null
 * while "Adjust by nutrient" decides the amounts instead.
 */
function ingredientsPanel(
  recipe: Recipe,
  lines: IngredientLine[],
  factor: number,
  picker: FoodPickerView | null,
  scale: number | null,
  shopping?: RecipeViewData["shopping"],
): string {
  const stated = servingsKnown(recipe);
  const writtenAmounts = stated
    ? `Amounts shown for ${servingsText(recipe.servings * factor)}. The saved recipe makes ${servingsText(recipe.servings)}.`
    : `Amounts shown at ${round(factor, 3)}× the written amounts.`;
  const scaledNote = Math.abs(factor - 1) > 0.001 ? `<p class="note scaled">${writtenAmounts}</p>` : "";
  // A recipe that states its servings shows them in the heading; one that doesn't asks, as a question the person can
  // answer. The app never fills in a number itself.
  const servings = stated
    ? `<label class="servings">Makes <input type="number" min="1" max="100" step="1" value="${recipe.servings}" placeholder="?" data-role="servings" aria-label="Servings the recipe makes"> servings</label>`
    : "";
  const servingsAsk = stated
    ? ""
    : `<div class="servings-ask">
      <label for="servings-box">The recipe doesn't say how many people it serves. How many plates would it fill?</label>
      <span class="servings-ask-row"><input id="servings-box" type="number" min="1" max="100" step="1" value="" placeholder="?" data-role="servings"> servings</span>
      <p class="muted">Until then, nutrition is shown for the whole recipe.</p>
    </div>`;
  const multiply =
    scale === null
      ? `<p class="note">The amounts follow Adjust by nutrient. Press Done there to choose ½×, 1× or 2× again.</p>`
      : scaleControls(scale, stated ? recipe.servings : null);
  return `<section class="panel" id="ingredients-panel">
    <div class="panel-head"><h2>Ingredients</h2>${servings}</div>
    ${servingsAsk}${multiply}${scaledNote}${shoppingButton(shopping)}
    <ul class="ingredients">${recipe.ingredients.map((ing, i) => ingredientItem(ing, lines[i], factor, i, picker)).join("")}</ul></section>`;
}

function stepsPanel(recipe: Recipe, factor: number, cookingStep: number | null = null): string {
  const scaled = Math.abs(factor - 1) > 0.001;
  const items = recipe.steps.map((step) => `<li>${scaleStepHtml(step, factor, recipe.ingredients)}</li>`).join("");
  const list = recipe.steps.length
    ? `<ol class="steps">${items}</ol>`
    : `<p class="muted">No steps written yet. Use Edit to add some.</p>`;
  let note = "";
  if (scaled && recipe.steps.length) {
    note = `<p class="note scaled">Amounts in the steps are scaled too (highlighted). Check them against the ingredient list.</p>`;
    if (items.includes("unsure-amt")) {
      note += `<p class="note">Numbers with a dotted underline were not changed because the app couldn't tell if they are ingredient amounts. Check them yourself.</p>`;
    }
  }
  // Cook mode goes through the steps one at a time; a recipe being cooked offers to carry on where it was left.
  const cook = !recipe.steps.length
    ? ""
    : cookingStep === null
      ? `<button type="button" class="btn primary" data-action="start-cooking">Start cooking</button>`
      : `<button type="button" class="btn primary" data-action="start-cooking">Continue cooking (step ${cookingStep + 1})</button>`;
  return `<section class="panel" id="steps-panel"><div class="panel-head"><h2>Steps</h2>${cook}</div>${note}${list}</section>`;
}

/** The buttons that multiply the recipe. `servings` is null when the recipe does not state them, so no count is shown. */
function scaleControls(scale: number, servings: number | null): string {
  const buttons = SCALE_CHOICES.map(
    ([value, label]) =>
      `<button class="chip${scale === value ? " on" : ""}" data-action="set-scale" data-scale="${value}" aria-pressed="${scale === value}">${label}</button>`,
  ).join("");
  return `<div class="scale-bar"><span class="scale-label">Make</span>${buttons}
    <label class="scale-custom">or <input type="number" min="0.1" max="50" step="any" value="${round(scale, 3)}" data-role="scale-custom" aria-label="Recipe multiplier"> ×</label>
    ${servings === null ? "" : `<span class="muted">= ${servingsText(servings * scale)}</span>`}</div>`;
}

function statusPanel(title: string, state: NutritionState): string {
  const message =
    state.status === "failed"
      ? `<p class="status error" role="alert">Couldn't load the nutrition data. Refresh the page to try again.</p>`
      : `<p class="status" role="status">Loading nutrition data…</p>`;
  return `<section class="panel nutrition"><h2>${title}</h2>${message}</section>`;
}

function nutritionPanel(recipe: Recipe, result: NutritionResult): string {
  const stated = servingsKnown(recipe);
  // With no servings stated there is nothing honest to divide by, so the whole recipe is shown, as it is.
  const shown = stated ? perServing(result.totals, recipe.servings) : result.totals;
  const heading = stated
    ? `Per serving (the recipe makes ${servingsText(recipe.servings)})`
    : "The recipe doesn't say how many servings it makes. Enter them under Ingredients to see one serving.";
  // "To taste" and optional items are left out on purpose, so they are neither counted nor missing.
  const matters = result.lines.filter((line) => line.skipped !== "to-taste");
  const missing = matters.filter((line) => line.skipped);
  const total = matters.length;
  const warning = missing.length
    ? `<p class="note warn">Counted ${result.counted} of ${total} ingredients. Missing: ${missing.map((l) => esc(l.ingredient.name)).join(", ")}. The numbers above are lower than the real values. Use "Pick a food" or "Change" next to an ingredient to fix a match.</p>`
    : `<p class="note">Counted all ${total} ingredients${total < result.lines.length ? " (not counting items marked to taste or optional)" : ""}.</p>`;
  return `<section class="panel nutrition" id="nutrition-panel">
    <div class="panel-head"><h2>Nutrition</h2>${adjustToggle(false)}</div>
    <p class="muted">${heading}</p>
    ${nutrientSummary(shown, { dailyValue: stated, kcalFor: stated ? "per serving" : "for the whole recipe" })}
    ${warning}
    ${result.estimated ? `<p class="note">Some volume amounts were converted assuming the food weighs the same as water.</p>` : ""}
    <p class="note">Based on USDA food data. Treat the numbers as estimates.</p>
  </section>`;
}

/** The button that opens "Adjust by nutrient" in the Nutrition section, and closes it again ("Done"). */
function adjustToggle(open: boolean): string {
  return `<button type="button" class="btn" data-action="toggle-adjust" aria-expanded="${open}">${open ? "Done" : "Adjust by nutrient"}</button>`;
}

/** The amount of the chosen nutrient on the slider: one serving's worth unless the user moved it. */
function adjustTarget(
  recipe: Recipe,
  result: NutritionResult,
  ui: RecipeViewState,
): { perServingAmount: number; target: number } {
  const perServingAmount = perServing(result.totals, recipe.servings)[N[ui.nutrient]] ?? 0;
  return { perServingAmount, target: ui.target ?? perServingAmount };
}

export function adjustedFor(recipe: Recipe, result: NutritionResult, ui: RecipeViewState): Adjusted | null {
  if (!servingsKnown(recipe)) return null;
  return adjustForTarget(result.totals, recipe.servings, ui.nutrient, adjustTarget(recipe, result, ui).target);
}

function adjustResult(recipe: Recipe, result: NutritionResult, ui: RecipeViewState): string {
  const info = infoFor(ui.nutrient);
  const adjusted = adjustedFor(recipe, result, ui);
  if (!adjusted) {
    return `<div id="adjust-result"><p class="status">None of the counted ingredients contain ${inSentence(info)}, so there is nothing to slide. Pick another nutrient.</p></div>`;
  }
  const rows = NUTRIENT_INFO.map((entry) => {
    const value = adjusted.totals[N[entry.key]] ?? 0;
    return `<div class="micro${entry.key === ui.nutrient ? " chosen" : ""}"><span>${entry.label}</span><b>${amount(value, entry.unit)}</b></div>`;
  }).join("");
  const perServingNote =
    Math.abs(adjusted.servings - recipe.servings) < 0.001
      ? "That is the whole recipe."
      : `The saved recipe makes ${servingsText(recipe.servings)}.`;
  return `<div id="adjust-result">
    <p class="kcal"><span class="big">${round(adjusted.servings, adjusted.servings >= 10 ? 0 : 2)}</span> ${adjusted.servings === 1 ? "serving" : "servings"}</p>
    <p class="muted">of this recipe give you the amount of ${inSentence(info)} above. ${perServingNote} The ingredient list now shows these amounts.</p>
    <h3>Everything you'd get</h3>
    <div class="micros">${rows}</div>
  </div>`;
}

function adjustPanel(recipe: Recipe, result: NutritionResult, ui: RecipeViewState): string {
  if (!servingsKnown(recipe)) {
    return `<section class="panel nutrition adjust" id="nutrition-panel">
      <div class="panel-head"><h2>Adjust by nutrient</h2>${adjustToggle(true)}</div>
      <p class="muted">This works in servings, and the recipe doesn't say how many it makes. Enter that under Ingredients, then you can slide to the amount of protein, fat or any other nutrient you want.</p></section>`;
  }
  const info = infoFor(ui.nutrient);
  const { perServingAmount, target } = adjustTarget(recipe, result, ui);
  const options = NUTRIENT_INFO.map(
    (entry) => `<option value="${entry.key}"${entry.key === ui.nutrient ? " selected" : ""}>${entry.label}</option>`,
  ).join("");
  const controls =
    perServingAmount > 0
      ? `<input type="range" data-role="adjust-slider" aria-label="Amount of ${inSentence(info)}"
        min="${perServingAmount * 0.25}" max="${perServingAmount * 4}" step="any"
        value="${Math.min(Math.max(target, perServingAmount * 0.25), perServingAmount * 4)}">
       <div class="slider-scale"><span>${amount(perServingAmount * 0.25, info.unit)}</span><span>${amount(perServingAmount * 4, info.unit)}</span></div>
       <label class="target">I want <input type="number" min="0" step="any" value="${round(target, target >= 10 ? 0 : 1)}" data-role="adjust-target" aria-label="Target ${inSentence(info)}"> ${info.unit} of ${inSentence(info)}</label>`
      : "";
  return `<section class="panel nutrition adjust" id="nutrition-panel">
    <div class="panel-head"><h2>Adjust by nutrient</h2>${adjustToggle(true)}</div>
    <p class="muted">Choose a nutrient and slide to the amount you want. The servings and every other nutrient follow. Your saved recipe doesn't change.</p>
    <label class="field"><span>Nutrient</span><select data-role="adjust-nutrient">${options}</select></label>
    ${controls}
    ${adjustResult(recipe, result, ui)}
  </section>`;
}

/** The two pieces that change while the slider moves, so the slider itself is not re-created mid-drag. */
export function adjustLiveParts(view: RecipeViewData): { ingredients: string; steps: string; result: string } | null {
  if (view.nutrition.status !== "ready") return null;
  const { result } = view.nutrition;
  const factor = adjustedFor(view.recipe, result, view.ui)?.factor ?? 1;
  return {
    ingredients: ingredientsPanel(view.recipe, result.lines, factor, view.picker, null, view.shopping),
    steps: stepsPanel(view.recipe, factor, view.cookingStep ?? null),
    result: adjustResult(view.recipe, result, view.ui),
  };
}

/**
 * What eating this many servings would take out of the pantry, shown before anything is changed. It sits in
 * its own box so it can be redrawn as the number of servings is typed.
 */
export function pantryPreviewHtml(plan: UseUpPlan | null, servings: number): string {
  if (!plan) return `<div id="eat-pantry"><p class="muted">Loading nutrition data…</p></div>`;
  const left = plan.notChanged.length
    ? `<p class="note">Left as they are: ${plan.notChanged.map((item) => `${esc(item.name)} (${esc(item.reason)})`).join(", ")}.</p>`
    : "";
  if (!plan.changes.length) {
    return `<div id="eat-pantry"><p class="muted">Nothing in your pantry has an amount that matches this recipe, so nothing will be taken out.</p>${left}
      <p class="note">Add amounts (like "chicken 500 g") in your <a href="#/pantry">Pantry</a> to have it keep track.</p></div>`;
  }
  const rows = plan.changes
    .map((change) => {
      const less = change.hadLess ? ` <small class="skipped">(you had less than this needs)</small>` : "";
      const after = change.after ? stockAmount(change.after) : "used up";
      return `<li><b>${esc(change.name)}</b>: ${esc(stockAmount(change.before))} → ${esc(after)}${less}</li>`;
    })
    .join("");
  return `<div id="eat-pantry"><p class="muted">Eating ${servingsText(servings)} takes this out of your pantry:</p>
    <ul class="use-up">${rows}</ul>${left}</div>`;
}

/** The small form that records a serving of this recipe in the daily history and takes it out of the pantry. */
function eatPopover(view: RecipeViewData): string {
  if (view.nutrition.status !== "ready") {
    const message =
      view.nutrition.status === "failed"
        ? "Couldn't load the nutrition data, so this can't be added to your day. Refresh the page to try again."
        : "Loading nutrition data… try again in a moment.";
    return `<div class="pop" role="dialog" aria-label="I ate this"><p class="muted">${message}</p></div>`;
  }
  if (!servingsKnown(view.recipe)) {
    return `<div class="pop" role="dialog" aria-label="I ate this">
      <label class="field"><span>How many servings does this recipe make?</span>
        <input type="number" min="1" max="100" step="1" placeholder="e.g. 4" data-role="servings"></label>
      <p class="note">The source doesn't say, and the app won't guess: a wrong number would put the wrong calories into your day. Enter it, and the form to add this to your day appears.</p>
    </div>`;
  }
  const takesFromPantry = Boolean(view.eatPlan?.changes.length);
  return `<div class="pop pop-wide" role="dialog" aria-label="I ate this">
    <form class="eat-form" data-form="log-meal">
      <label class="field"><span>Servings you ate</span>
        <input name="servings" type="number" min="0.1" max="50" step="any" value="1" data-role="eat-servings" required></label>
      <label class="field"><span>Day</span>
        <input name="date" type="date" value="${esc(view.today)}" required></label>
      <label class="field"><span>Note (optional)</span>
        <input name="note" type="text" list="meal-labels" maxlength="60" placeholder="e.g. lunch or snack" autocomplete="off"></label>
      ${mealLabelSuggestions()}
      ${takesFromPantry ? `<label class="check"><input type="checkbox" name="usePantry" checked> Take this out of my pantry</label>` : ""}
      ${pantryPreviewHtml(view.eatPlan, 1)}
      <button class="btn primary" type="submit">Add to my day</button>
    </form>
    <p class="note">It counts toward that day's totals in <a href="#/day">Today</a>.</p>
  </div>`;
}

/** "Plan it": the day, the meal and the servings, to put this recipe on the calendar. */
function planPopover(view: RecipeViewData): string {
  const meals = [{ key: "", label: "Any time" }, ...MEAL_TIMES]
    .map(({ key, label }) => `<option value="${key}">${label}</option>`)
    .join("");
  return `<div class="pop pop-wide" role="dialog" aria-label="Plan it">
    <form class="eat-form" data-form="plan-meal">
      <label class="field"><span>Day</span>
        <input name="date" type="date" value="${esc(view.today)}" min="${esc(view.today)}" required></label>
      <label class="field"><span>Meal</span><select name="meal">${meals}</select></label>
      <label class="field"><span>Servings</span>
        <input name="servings" type="number" min="0.1" max="50" step="any" value="1" required></label>
      <button class="btn primary" type="submit">Add to calendar</button>
    </form>
    <p class="note">It shows on your <a href="#/calendar">Calendar</a>, and on Today when the day comes.${view.saved ? "" : " Planning it also saves it to My recipes."}</p>
  </div>`;
}

function folderPopover(view: RecipeViewData): string {
  const items = view.folders.length
    ? view.folders
        .map(
          (folder) =>
            `<label class="check"><input type="checkbox" data-action="toggle-folder" data-folder-id="${folder.id}"${view.memberOf.has(folder.id) ? " checked" : ""}> ${esc(folder.name)}</label>`,
        )
        .join("")
    : `<p class="muted">No folders yet. Create one below.</p>`;
  return `<div class="pop" role="dialog" aria-label="Save to folders">
    ${items}
    <form class="inline-form" data-form="new-folder-here">
      <input name="name" placeholder="New folder" aria-label="New folder name" maxlength="40">
      <button class="btn" type="submit">Create &amp; add</button>
    </form>
    ${noticeHtml(view.folderNotice)}
  </div>`;
}

/** The big picture beside the title: the photo with its credit line, or a food tile when there is no photo. */
function heroPicture(recipe: Recipe): string {
  if (!recipe.imageUrl) return foodTile(recipe, "hero");
  const credit = recipe.imageCredit
    ? `<figcaption class="credit"><a href="${esc(recipe.imageCredit.url)}" target="_blank" rel="noopener noreferrer">${esc(recipe.imageCredit.text)}</a></figcaption>`
    : "";
  return `<figure class="hero-figure"><img class="hero" src="${esc(recipe.imageUrl)}" alt="">${credit}</figure>`;
}

/** Line icons for the recipe's four buttons. A saved recipe's bookmark is drawn filled. */
const ACTION_ICONS = {
  ate: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16 9.8"/></svg>`,
  save: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 4h10v16l-5-3.6L7 20z"/></svg>`,
  plan: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>`,
  folder: FOLDER_ICON,
  more: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="6" cy="12" r="1.4" class="dot"/><circle cx="12" cy="12" r="1.4" class="dot"/><circle cx="18" cy="12" r="1.4" class="dot"/></svg>`,
};

/**
 * The More menu: editing and the person's own photo (for a saved recipe) and the page the recipe came from. Removing
 * a recipe is done with its Save button, so it is not here.
 */
function moreMenu(view: RecipeViewData): string {
  const { recipe } = view;
  const items = [
    view.saved ? `<a class="menu-item" href="#/edit/${encodeURIComponent(recipe.id)}">Edit recipe</a>` : "",
    view.saved
      ? `<button type="button" class="menu-item" data-action="choose-photo">${view.hasUserPhoto ? "Change my photo" : "Add my photo"}</button>`
      : "",
    view.saved && view.hasUserPhoto
      ? `<button type="button" class="menu-item" data-action="remove-photo">Remove my photo</button>`
      : "",
    recipe.sourceUrl
      ? `<a class="menu-item" href="${esc(recipe.sourceUrl)}" target="_blank" rel="noopener noreferrer">Open original recipe ↗</a>`
      : "",
  ].join("");
  const unsaved = view.saved ? "" : `<p class="note">Save the recipe to edit it or add your own photo.</p>`;
  return `<div class="pop more-menu" role="dialog" aria-label="More">${items}${unsaved}</div>`;
}

const HEART = `<svg class="like-heart" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>`;

/** The heart and the running total of everyone's likes, beside the recipe's details. */
function likeButton(view: RecipeViewData): string {
  if (!view.likes) return "";
  const { count, liked } = view.likes;
  const total = count === 1 ? "1 like" : `${count.toLocaleString("en-US")} likes`;
  const action = liked ? "Unlike" : "Like";
  return `<button type="button" class="like-button${liked ? " on" : ""}" data-action="toggle-like" aria-pressed="${liked}" aria-label="${action} this recipe. ${total} so far" title="${action}">${HEART}<span>${total}</span></button>`;
}

const STAR = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/></svg>`;

/** The person's own stars: five to tap, filled up to the rating. Tapping the chosen star again clears them. */
function starsRow(recipe: Recipe): string {
  const rating = recipe.rating ?? 0;
  const stars = Array.from({ length: STAR_COUNT }, (_, index) => {
    const count = index + 1;
    const label =
      count === rating ? `${count} stars. Tap again to clear them` : `Give it ${count} star${count === 1 ? "" : "s"}`;
    return `<button type="button" class="star${count <= rating ? " on" : ""}" aria-pressed="${count === rating}" data-action="rate" data-stars="${count}" aria-label="${label}" title="${label}">${STAR}</button>`;
  }).join("");
  return `<span class="stars" role="group" aria-label="Your stars">${stars}</span>`;
}

/** The person's private note, a box to write it in, or a link to add one. */
function noteBlock(view: RecipeViewData): string {
  const { note } = view.recipe;
  if (view.noteEditing) {
    return `<form class="note-form" data-form="recipe-note">
      <label for="recipe-note-text">Your note, only on this device</label>
      <textarea id="recipe-note-text" name="note" rows="3" maxlength="${MAX_NOTE_LENGTH}" placeholder="Less salt next time">${esc(note ?? "")}</textarea>
      <div class="note-form-buttons"><button class="btn primary" type="submit">Save note</button><button type="button" class="btn" data-action="cancel-note">Cancel</button></div>
    </form>`;
  }
  if (!note) return `<button type="button" class="link-button add-note" data-action="edit-note">+ Add a note</button>`;
  return `<div class="recipe-note"><p><b>Your note:</b> ${esc(note)}</p><button type="button" class="link-button" data-action="edit-note">Edit</button></div>`;
}

/** "In your folders: Dinners, Quick", each a link to the folder, so it is clear where the recipe is kept. */
function inFoldersLine(view: RecipeViewData): string {
  const folders = view.folders.filter((folder) => view.memberOf.has(folder.id));
  if (!folders.length) return "";
  const links = folders
    .map((folder) => `<a href="#/kitchen/${encodeURIComponent(folder.id)}">${esc(folder.name)}</a>`)
    .join(", ");
  return `<p class="in-folders">${FOLDER_ICON}<span>In your folder${folders.length === 1 ? "" : "s"}: ${links}</span></p>`;
}

/**
 * The recipe's five labelled buttons: I ate this, Plan it (on the calendar), Save (a bookmark, filled once saved;
 * pressing it again removes the recipe), Folder and More. A heart is kept free for liking recipes later.
 */
function recipeActions(view: RecipeViewData): string {
  const button = (action: string, label: string, icon: string, state: string, extraClass = "") =>
    `<button type="button" class="action${extraClass}" data-action="${action}" ${state}><span class="action-icon">${icon}</span><span class="action-label">${label}</span></button>`;
  const folders = view.memberOf.size;
  const save = view.saved
    ? button(
        "toggle-save",
        "Saved",
        ACTION_ICONS.save,
        `aria-pressed="true" title="Saved to My recipes. Press to remove it."`,
        " on",
      )
    : button("toggle-save", "Save", ACTION_ICONS.save, `aria-pressed="false" title="Save to My recipes"`);
  return `<div class="recipe-actions">
    <span class="pop-wrap">${button("toggle-eat", "I ate this", ACTION_ICONS.ate, `aria-expanded="${view.eatOpen}"`, " main")}${view.eatOpen ? eatPopover(view) : ""}</span>
    <span class="pop-wrap">${button("toggle-plan-pop", "Plan it", ACTION_ICONS.plan, `aria-expanded="${view.planOpen}"`)}${view.planOpen ? planPopover(view) : ""}</span>
    ${save}
    <span class="pop-wrap">${button("toggle-pop", folders ? `Folder (${folders})` : "Folder", ACTION_ICONS.folder, `aria-expanded="${view.popOpen}"`)}${view.popOpen ? folderPopover(view) : ""}</span>
    <span class="pop-wrap">${button("toggle-more", "More", ACTION_ICONS.more, `aria-expanded="${view.moreOpen}"`)}${view.moreOpen ? moreMenu(view) : ""}</span>
  </div>${view.saved ? `<input type="file" accept="image/*" data-role="photo-file" hidden>` : ""}`;
}

export function recipePage(view: RecipeViewData): string {
  const { recipe, ui } = view;
  const ready = view.nutrition.status === "ready" ? view.nutrition.result : null;
  const lines = ready ? ready.lines : [];
  const onAdjust = ui.adjusting;
  const factor = onAdjust ? (ready ? (adjustedFor(recipe, ready, ui)?.factor ?? 1) : 1) : ui.scale;
  // A recipe can be reached from For you, search, My recipes or Today, so Back returns to wherever it was.
  const back = `<button type="button" class="link-button" data-action="go-back">← Back</button>`;
  const meta = [recipe.category, recipe.area].filter(Boolean).join(" · ");
  const wikibooksNote =
    recipe.source === "wikibooks"
      ? `<p class="note">From the <a href="https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents" target="_blank" rel="noopener noreferrer">Wikibooks Cookbook</a>, written by its contributors (listed in the page's History tab) and shared under <a href="${WIKIBOOKS_LICENSE.url}" target="_blank" rel="noopener noreferrer">${WIKIBOOKS_LICENSE.name}</a>. Amounts were read automatically, so check any that look off.</p>`
      : "";
  const importedNote =
    recipe.source === "imported"
      ? `<p class="note">Imported from a website. Amounts were read automatically, so use Edit to fix any that look off.</p>`
      : "";
  const original = recipe.sourceUrl
    ? `<p class="note">Original recipe: <a href="${esc(recipe.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(recipe.sourceUrl)}</a></p>`
    : "";
  const about = `${original}${importedNote}${wikibooksNote}`;
  const side = !ready
    ? statusPanel(onAdjust ? "Adjust by nutrient" : "Nutrition", view.nutrition)
    : onAdjust
      ? adjustPanel(recipe, ready, ui)
      : nutritionPanel(recipe, ready);
  return `${header(view.saved ? "kitchen" : "search")}<main class="page recipe">
    <p class="back">${back}</p>
    <div class="recipe-head">
      ${heroPicture(recipe)}
      <div>
        <h1>${esc(recipe.title)}</h1>
        <div class="recipe-meta">${meta ? `<span class="muted">${esc(meta)}</span>` : ""}${starsRow(recipe)}${likeButton(view)}</div>
        ${recipeActions(view)}
        ${noteBlock(view)}
        ${inFoldersLine(view)}
        ${fitBox(view)}
      </div>
    </div>
    <div class="columns">
      <div>
        ${ingredientsPanel(recipe, lines, factor, view.picker, onAdjust ? null : ui.scale, view.shopping)}
        ${stepsPanel(recipe, factor, view.cookingStep ?? null)}
      </div>
      ${side}
    </div>
    ${about ? `<section class="about-recipe"><h2>About this recipe</h2>${about}</section>` : ""}
  </main>`;
}

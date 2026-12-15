import { parseIngredientLine } from "./ingredientLine";
import type { PastedRecipe } from "./recipeText";
import { PLACEHOLDER_SERVINGS, servingsKnown, withoutServings, withServings } from "./servings";
import { newId } from "./state";
import { cleanSteps, hasBrokenSteps } from "./steps";
import type { Ingredient, Recipe } from "./types";
import { parseNumber, UNIT_OPTIONS, type Unit } from "./units";

export interface DraftIngredient {
  qty: string;
  unit: Unit;
  name: string;
  note: string;
  /** A food the user picked on the recipe page. It is kept while the ingredient name is unchanged. */
  foodId?: number;
  /** The ingredient name when the food was picked, so a renamed ingredient is matched afresh. */
  foodPickedFor?: string;
}

/** The recipe form as typed so far: every field is still text. */
export interface Draft {
  /** Id of the recipe being edited, or null for a new recipe. */
  id: string | null;
  title: string;
  servings: string;
  ingredients: DraftIngredient[];
  steps: string;
  error: string;
  /** The web page a pasted recipe came from, so saving keeps the link. */
  sourceUrl: string | null;
}

export function blankIngredient(): DraftIngredient {
  return { qty: "", unit: "g", name: "", note: "" };
}

export function blankDraft(): Draft {
  return {
    id: null,
    title: "",
    servings: "",
    ingredients: [blankIngredient(), blankIngredient(), blankIngredient()],
    steps: "",
    error: "",
    sourceUrl: null,
  };
}

/** A form row for an ingredient: the amount becomes text, and an empty amount stays blank. */
function rowFromIngredient(ingredient: Ingredient): DraftIngredient {
  return {
    qty: ingredient.qty > 0 ? String(Math.round(ingredient.qty * 1000) / 1000) : "",
    unit: ingredient.unit,
    name: ingredient.name,
    note: ingredient.note,
  };
}

/** The form for a recipe pasted as text, with an optional link to where it came from. */
export function draftFromPastedText(pasted: PastedRecipe, sourceUrl: string | null): Draft {
  return {
    id: null,
    title: pasted.title,
    // Pasted text rarely says how many it makes; the box stays blank rather than guessing.
    servings: pasted.servings === null ? "" : String(pasted.servings),
    ingredients: pasted.ingredients.map((line) => rowFromIngredient(parseIngredientLine(line))),
    steps: pasted.steps.join("\n"),
    error: "",
    sourceUrl,
  };
}

export function draftFromRecipe(recipe: Recipe): Draft {
  return {
    id: recipe.id,
    title: recipe.title,
    servings: servingsKnown(recipe) ? String(recipe.servings) : "",
    ingredients: recipe.ingredients.map((ingredient) => ({
      ...rowFromIngredient(ingredient),
      foodId: ingredient.foodId,
      foodPickedFor: ingredient.foodId === undefined ? undefined : ingredient.name,
    })),
    steps: recipe.steps.join("\n"),
    error: "",
    sourceUrl: null,
  };
}

export type DraftResult = { recipe: Recipe } | { error: string };

/** Checks the form and builds a recipe, or explains the first thing to fix. */
export function draftToRecipe(draft: Draft, existing?: Recipe): DraftResult {
  const title = draft.title.trim();
  if (!title) return { error: "Give the recipe a title." };

  // A blank box is allowed: the recipe is then saved as not stating its servings, and nothing is worked out per serving.
  const statesServings = draft.servings.trim() !== "";
  const servings = Number(draft.servings);
  if (statesServings && (!Number.isInteger(servings) || servings < 1 || servings > 100)) {
    return { error: "Servings must be a whole number from 1 to 100, or left blank if you don't know." };
  }

  const ingredients: Recipe["ingredients"] = [];
  for (const [index, row] of draft.ingredients.entries()) {
    const name = row.name.trim();
    const note = row.note.trim();
    const qtyText = row.qty.trim();
    if (!name && !qtyText && !note) continue; // a row the user never filled in
    if (!name) return { error: `Ingredient ${index + 1} needs a name.` };
    let qty = 0;
    if (qtyText) {
      const parsed = parseNumber(qtyText);
      if (parsed === null || parsed < 0) {
        return { error: `Ingredient ${index + 1}: "${qtyText}" is not an amount. Use a number like 2, 1.5 or 1/2.` };
      }
      qty = parsed;
    }
    if (!UNIT_OPTIONS.includes(row.unit)) return { error: `Ingredient ${index + 1} has an unknown unit.` };
    const keepPickedFood = row.foodId !== undefined && row.foodPickedFor === name;
    ingredients.push({ name, qty, unit: row.unit, note, ...(keepPickedFood ? { foodId: row.foodId } : {}) });
  }
  if (!ingredients.length) return { error: "Add at least one ingredient." };

  const typedSteps = draft.steps
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  // Steps pasted with their numbers on lines of their own are put right, so no step is only a number.
  const steps = hasBrokenSteps(typedSteps) ? cleanSteps(typedSteps) : typedSteps;
  const base: Recipe = existing ?? {
    id: newId(draft.sourceUrl ? "web" : "own"),
    title,
    servings: PLACEHOLDER_SERVINGS,
    ingredients,
    steps,
    source: draft.sourceUrl ? "imported" : "own",
    sourceUrl: draft.sourceUrl ?? undefined,
  };
  const edited: Recipe = { ...base, title, ingredients, steps };
  return { recipe: statesServings ? withServings(edited, servings) : withoutServings(edited) };
}

import type { Draft, DraftIngredient } from "../domain/editor";
import { UNIT_OPTIONS } from "../domain/units";
import { esc, header, pageHead } from "./common";

/** How the "paste a recipe" box is doing: nothing yet, a problem to explain, or a good result to check. */
export interface PasteState {
  status: "idle" | "error" | "done";
  message: string;
}

function ingredientRow(draft: DraftIngredient, index: number): string {
  const units = UNIT_OPTIONS.map(
    (unit) => `<option value="${unit}"${unit === draft.unit ? " selected" : ""}>${unit || "(count)"}</option>`,
  ).join("");
  return `<div class="ing-row" data-index="${index}" data-food-id="${draft.foodId ?? ""}" data-food-picked-for="${esc(draft.foodPickedFor ?? "")}">
    <input data-f="qty" value="${esc(draft.qty)}" placeholder="Amount" inputmode="decimal" aria-label="Amount for ingredient ${index + 1}">
    <select data-f="unit" aria-label="Unit for ingredient ${index + 1}">${units}</select>
    <input data-f="name" value="${esc(draft.name)}" placeholder="Ingredient, e.g. chicken breast" aria-label="Name of ingredient ${index + 1}">
    <input data-f="note" value="${esc(draft.note)}" placeholder="Note (optional)" aria-label="Note for ingredient ${index + 1}">
    <button type="button" class="icon-btn" data-action="remove-ingredient" data-index="${index}" aria-label="Remove ingredient ${index + 1}">×</button>
  </div>`;
}

function pastePanel(state: PasteState): string {
  const feedback =
    state.status === "error"
      ? `<p class="status error" role="alert">${esc(state.message)}</p>`
      : state.status === "done"
        ? `<p class="note scaled" role="status">${esc(state.message)}</p>`
        : "";
  return `<section class="panel import">
    <h2>Add a recipe from a website</h2>
    <p class="muted">Copy the recipe from the page and paste it here. It fills in below, so you can check it and save it.</p>
    <h3>Paste the recipe's text</h3>
    <form class="paste-form" data-form="import-text">
      <textarea name="text" rows="6" aria-label="Recipe text" placeholder="Copy the recipe from the page, including the ingredient list and the steps, and paste it here." required></textarea>
      <input name="source" type="url" inputmode="url" placeholder="Link to where it came from (optional)" aria-label="Link to the original recipe (optional)">
      <button class="btn" type="submit">Fill in the recipe</button>
    </form>
    ${feedback}
  </section>`;
}

export function editorPage(draft: Draft, pasteState: PasteState): string {
  return `${header("new")}<main class="page">
    ${pageHead({ title: draft.id ? "Edit recipe" : "New recipe" })}
    ${draft.id ? "" : pastePanel(pasteState)}
    <form class="editor" data-form="recipe" novalidate>
      <label class="field"><span>Title</span><input name="title" value="${esc(draft.title)}" placeholder="e.g. Peanut noodles" maxlength="100"></label>
      <label class="field"><span>Servings</span><input name="servings" type="number" min="1" max="100" step="1" value="${esc(draft.servings)}" placeholder="Not sure" aria-describedby="servings-hint"></label>
      <p class="muted" id="servings-hint">How many people the recipe feeds. Leave it blank if you don't know: nutrition is then shown for the whole recipe, not per serving, until you fill it in.</p>
      <fieldset class="field"><legend>Ingredients</legend>
        <p class="muted">Nutrition is worked out from these amounts. Use grams, cups, tablespoons and so on. Leave the amount blank for things like "salt, to taste".</p>
        <div class="ing-list">${draft.ingredients.map(ingredientRow).join("")}</div>
        <button type="button" class="btn" data-action="add-ingredient">+ Add ingredient</button>
      </fieldset>
      <label class="field"><span>Steps (one per line)</span><textarea name="steps" rows="8" placeholder="Boil the noodles.&#10;Whisk the sauce.">${esc(draft.steps)}</textarea></label>
      ${draft.error ? `<p class="status error" role="alert">${esc(draft.error)}</p>` : ""}
      <div class="actions">
        <button class="btn primary" type="submit">Save recipe</button>
        <button class="btn" type="button" data-action="cancel-edit">Cancel</button>
      </div>
    </form>
  </main>`;
}

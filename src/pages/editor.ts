import { commit, getData, render, savedRecipe, toast } from "../app";
import {
  blankDraft,
  blankIngredient,
  type Draft,
  draftFromPastedText,
  draftFromRecipe,
  draftToRecipe,
} from "../domain/editor";
import { parseRecipeText } from "../domain/recipeText";
import { saveRecipe } from "../domain/state";
import type { Unit } from "../domain/units";
import { goTo } from "../router";
import { messagePage } from "../views/common";
import { editorPage, type PasteState } from "../views/editor";
import type { PageController } from "./page";

let draft: Draft = blankDraft();
let pasteState: PasteState = { status: "idle", message: "" };

/** Copies what is typed in the recipe form into `draft`, so a redraw does not lose it. */
function syncDraft(): void {
  const form = document.querySelector<HTMLFormElement>('form[data-form="recipe"]');
  if (!form) return;
  draft.title = (form.elements.namedItem("title") as HTMLInputElement).value;
  draft.servings = (form.elements.namedItem("servings") as HTMLInputElement).value;
  draft.steps = (form.elements.namedItem("steps") as HTMLTextAreaElement).value;
  draft.ingredients = [...form.querySelectorAll<HTMLElement>(".ing-row")].map((row) => {
    const field = (name: string) =>
      row.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-f="${name}"]`)?.value ?? "";
    const foodId = row.dataset.foodId ? Number(row.dataset.foodId) : undefined;
    return {
      qty: field("qty"),
      unit: field("unit") as Unit,
      name: field("name"),
      note: field("note"),
      foodId,
      foodPickedFor: foodId === undefined ? undefined : row.dataset.foodPickedFor,
    };
  });
}

/** Only a secure link is kept as the recipe's source; anything else is dropped without fuss. */
function usableLink(text: string): string | null {
  if (!text) return null;
  try {
    const parsed = new URL(text);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/** Fills the form from pasted text. Nothing is sent anywhere, so this works offline. */
function fillFromPastedText(text: string, sourceLink: string): void {
  const pasted = parseRecipeText(text);
  if (!pasted.ingredients.length) {
    pasteState = {
      status: "error",
      message:
        "Couldn't find an ingredient list in that text. Make sure you copied the ingredients as well as the steps.",
    };
    render();
    return;
  }
  draft = draftFromPastedText(pasted, usableLink(sourceLink));
  const missingSteps = pasted.steps.length ? "" : " No steps were found, so add them below.";
  const missingTitle = pasted.title ? "" : " Add a title.";
  pasteState = {
    status: "done",
    message: `Filled in ${pasted.ingredients.length} ingredients. Check everything below, then save.${missingSteps}${missingTitle}`,
  };
  render();
}

export const editorController: PageController = {
  handles: (route) => route.name === "new" || route.name === "edit",

  enter(route) {
    pasteState = { status: "idle", message: "" };
    if (route.name === "new") draft = blankDraft();
    if (route.name === "edit") {
      const recipe = savedRecipe(route.id);
      if (recipe) draft = draftFromRecipe(recipe);
    }
  },

  render(route) {
    if (route.name === "edit" && !savedRecipe(route.id)) {
      return messagePage("kitchen", "Recipe not found", "It may have been removed.");
    }
    return editorPage(draft, pasteState);
  },

  action(name, element) {
    switch (name) {
      case "add-ingredient":
        syncDraft();
        draft.ingredients.push(blankIngredient());
        render();
        document.querySelector<HTMLInputElement>('.ing-row:last-child [data-f="name"]')?.focus();
        break;
      case "remove-ingredient":
        syncDraft();
        draft.ingredients.splice(Number(element.dataset.index), 1);
        if (!draft.ingredients.length) draft.ingredients.push(blankIngredient());
        render();
        break;
      case "cancel-edit":
        goTo(draft.id ? `#/recipe/${encodeURIComponent(draft.id)}` : "#/kitchen");
        break;
    }
  },

  submit(kind, form, route) {
    if (kind === "import-text") {
      const text = (form.elements.namedItem("text") as HTMLTextAreaElement).value;
      const source = (form.elements.namedItem("source") as HTMLInputElement).value.trim();
      if (text.trim()) fillFromPastedText(text, source);
    } else if (kind === "recipe") {
      syncDraft();
      const existing = route.name === "edit" ? savedRecipe(route.id) : undefined;
      const result = draftToRecipe(draft, existing);
      if ("error" in result) {
        draft.error = result.error;
        render();
        return;
      }
      commit(saveRecipe(getData(), result.recipe));
      toast("Recipe saved");
      goTo(`#/recipe/${encodeURIComponent(result.recipe.id)}`);
    }
  },
};

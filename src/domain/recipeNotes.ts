/**
 * The person's own stars (1 to 5) and private note on a recipe. They live on the saved copy, so giving stars or a note
 * to a recipe from search saves it to My recipes first. They are not the shared likes (the heart), which others see.
 */
import type { AppData, Recipe } from "./types";

export const STAR_COUNT = 5;
export const MAX_NOTE_LENGTH = 300;

export const isRating = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= STAR_COUNT;

/** The stars after one is tapped: that many, or none when the star already chosen is tapped again. */
export function ratingAfterTap(current: number | undefined, tapped: number): number | null {
  return current === tapped ? null : tapped;
}

/** "4 of 5 stars", for screen readers and the cards' labels. */
export const starsLabel = (rating: number): string => `${rating} of ${STAR_COUNT} stars`;

/** "★★★★☆": filled stars for the rating, hollow ones for the rest. */
export const starsText = (rating: number): string => "★".repeat(rating) + "☆".repeat(STAR_COUNT - rating);

/** Why a note can't be kept, or null when it can. */
export function noteProblem(text: string): string | null {
  const length = text.trim().length;
  return length > MAX_NOTE_LENGTH ? `A note can be up to ${MAX_NOTE_LENGTH} characters. This one has ${length}.` : null;
}

/** The recipe without the stars or note, so a cleared one leaves no empty field behind. */
function without(recipe: Recipe, field: "rating" | "note"): Recipe {
  const { [field]: _left, ...rest } = recipe;
  return rest;
}

/** Changes the saved copy of the recipe, saving the recipe to My recipes first when it isn't there yet. */
function changeSaved(data: AppData, recipe: Recipe, change: (saved: Recipe) => Recipe): AppData {
  const saved = data.recipes.find((candidate) => candidate.id === recipe.id);
  if (!saved) return { ...data, recipes: [...data.recipes, change(recipe)] };
  return { ...data, recipes: data.recipes.map((candidate) => (candidate === saved ? change(saved) : candidate)) };
}

/** Gives the recipe this many stars, or clears them with null. */
export function rateRecipe(data: AppData, recipe: Recipe, rating: number | null): AppData {
  return changeSaved(data, recipe, (saved) =>
    rating !== null && isRating(rating) ? { ...saved, rating } : without(saved, "rating"),
  );
}

/** Keeps the note, trimmed, or clears it when it's empty. A note that's too long is cut to fit; check `noteProblem` first. */
export function setRecipeNote(data: AppData, recipe: Recipe, text: string): AppData {
  const note = text.trim().slice(0, MAX_NOTE_LENGTH);
  return changeSaved(data, recipe, (saved) => (note ? { ...saved, note } : without(saved, "note")));
}

/** The recipe with only stars and a note that can be trusted, for reading a save or a backup. */
export function cleanRatingAndNote(recipe: Recipe): Recipe {
  let clean = recipe;
  if ("rating" in clean && !isRating(clean.rating)) clean = without(clean, "rating");
  if ("note" in clean) {
    const note = typeof clean.note === "string" ? clean.note.trim().slice(0, MAX_NOTE_LENGTH) : "";
    clean = note ? { ...clean, note } : without(clean, "note");
  }
  return clean;
}

/** The person's stars and note from a saved copy, to carry over when the recipe is saved again (edited, or put in a folder). */
export function yourStarsAndNote(saved: Recipe | undefined): Pick<Recipe, "rating" | "note"> {
  return {
    ...(saved?.rating !== undefined ? { rating: saved.rating } : {}),
    ...(saved?.note !== undefined ? { note: saved.note } : {}),
  };
}

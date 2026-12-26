import { describe, expect, it } from "vitest";
import {
  cleanRatingAndNote,
  MAX_NOTE_LENGTH,
  noteProblem,
  rateRecipe,
  ratingAfterTap,
  setRecipeNote,
  starsLabel,
} from "./recipeNotes";
import { addFolder, emptyData, loadData, persistData, saveRecipe, toggleInFolder } from "./state";
import { ingredient, makeRecipe } from "./testSupport";
import type { Recipe } from "./types";

const curry = makeRecipe("Chicken curry", [ingredient("chicken")], { id: "mealdb-1", source: "mealdb" });
const saved = (data: ReturnType<typeof emptyData>, id = curry.id) => data.recipes.find((recipe) => recipe.id === id);

/** A browser's storage, kept in memory. */
function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
  };
}

describe("stars on a recipe", () => {
  it("gives a recipe 5 stars", () => {
    const data = rateRecipe(saveRecipe(emptyData(), curry), curry, 5);
    expect(saved(data)?.rating).toBe(5);
  });

  it("changes the stars to the one tapped, and clears them when the same star is tapped again", () => {
    expect(ratingAfterTap(undefined, 5)).toBe(5);
    expect(ratingAfterTap(5, 3)).toBe(3);
    expect(ratingAfterTap(3, 3)).toBeNull();
    const cleared = rateRecipe(rateRecipe(saveRecipe(emptyData(), curry), curry, 3), curry, null);
    expect(saved(cleared)).not.toHaveProperty("rating");
  });

  it("says how many stars in words, for screen readers", () => {
    expect(starsLabel(4)).toBe("4 of 5 stars");
    expect(starsLabel(1)).toBe("1 of 5 stars");
  });
});

describe("a note on a recipe", () => {
  it("keeps a note like 'less salt next time', trimmed", () => {
    const data = setRecipeNote(saveRecipe(emptyData(), curry), curry, "  less salt next time ");
    expect(saved(data)?.note).toBe("less salt next time");
  });

  it("clears the note when it's emptied", () => {
    const withNote = setRecipeNote(saveRecipe(emptyData(), curry), curry, "less salt");
    expect(saved(setRecipeNote(withNote, curry, "   "))).not.toHaveProperty("note");
  });

  it(`refuses a note over ${MAX_NOTE_LENGTH} characters, and says why`, () => {
    expect(noteProblem("less salt")).toBeNull();
    expect(noteProblem("a".repeat(MAX_NOTE_LENGTH + 1))).toBe(
      `A note can be up to ${MAX_NOTE_LENGTH} characters. This one has ${MAX_NOTE_LENGTH + 1}.`,
    );
  });
});

describe("stars and notes on a recipe that isn't in My recipes yet", () => {
  it("saves a recipe from search to My recipes when it's rated", () => {
    const data = rateRecipe(emptyData(), curry, 4);
    expect(saved(data)).toMatchObject({ title: "Chicken curry", rating: 4 });
  });

  it("saves a recipe from search to My recipes when it's given a note", () => {
    const data = setRecipeNote(emptyData(), curry, "less salt next time");
    expect(saved(data)).toMatchObject({ title: "Chicken curry", note: "less salt next time" });
  });
});

describe("keeping stars and notes", () => {
  const rated = setRecipeNote(rateRecipe(saveRecipe(emptyData(), curry), curry, 5), curry, "less salt next time");

  it("keeps them when the recipe is edited", () => {
    const edited: Recipe = { ...curry, title: "Chicken curry, milder" };
    expect(saved(saveRecipe(rated, edited))).toMatchObject({ rating: 5, note: "less salt next time" });
  });

  it("keeps them when the recipe is put in a folder from its search copy", () => {
    const folder = addFolder(rated, "Dinners");
    if (!folder) throw new Error("The folder wasn't made");
    expect(saved(toggleInFolder(folder.data, folder.folder.id, curry))).toMatchObject({
      rating: 5,
      note: "less salt next time",
    });
  });

  it("keeps them after a reload", () => {
    const storage = memoryStorage();
    persistData(storage, rated);
    expect(saved(loadData(storage))).toMatchObject({ rating: 5, note: "less salt next time" });
  });

  it("drops stars and notes a damaged save can't vouch for, keeping the recipe", () => {
    expect(cleanRatingAndNote({ ...curry, rating: 7, note: "" })).toEqual(curry);
    expect(cleanRatingAndNote({ ...curry, rating: 2.5 } as Recipe)).toEqual(curry);
    expect(cleanRatingAndNote({ ...curry, note: 12 } as unknown as Recipe)).toEqual(curry);
    expect(cleanRatingAndNote({ ...curry, rating: 3, note: "ok" })).toEqual({ ...curry, rating: 3, note: "ok" });

    const storage = memoryStorage();
    persistData(storage, saveRecipe(emptyData(), { ...curry, rating: 9 }));
    expect(saved(loadData(storage))).toEqual(curry);
  });
});

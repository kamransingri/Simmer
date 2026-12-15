import { describe, expect, it } from "vitest";
import { blankDraft, draftFromPastedText, draftFromRecipe, draftToRecipe } from "./editor";
import { servingsKnown } from "./servings";
import { present } from "./testSupport";

function filled() {
  const draft = blankDraft();
  draft.title = "Peanut noodles";
  draft.ingredients[0] = { qty: "200", unit: "g", name: "noodles", note: "" };
  draft.ingredients[1] = { qty: "1/2", unit: "cup", name: "peanut butter", note: "smooth" };
  draft.steps = "Boil noodles.\n\nMix sauce.\n";
  return draft;
}

describe("steps typed or pasted into the form", () => {
  it("never saves a step that is only a number", () => {
    const draft = filled();
    draft.steps = "1\nBoil noodles.\n2\nMix sauce.";
    const result = draftToRecipe(draft);
    if (!("recipe" in result)) throw new Error(result.error);
    expect(result.recipe.steps).toEqual(["Boil noodles.", "Mix sauce."]);
  });

  it("leaves steps that are already fine exactly as written", () => {
    const draft = filled();
    draft.steps = "boil noodles\nand drain them";
    const result = draftToRecipe(draft);
    if (!("recipe" in result)) throw new Error(result.error);
    expect(result.recipe.steps).toEqual(["boil noodles", "and drain them"]);
  });
});

describe("draftFromPastedText", () => {
  const pasted = {
    title: "Best Guacamole",
    servings: null,
    ingredients: ["2 ripe avocados", "1/4 teaspoon salt, plus more to taste", "Cilantro"],
    steps: ["Cut the avocados.", "Mash."],
  };

  it("fills the form with parsed ingredients and leaves servings blank when the text gives none", () => {
    const draft = draftFromPastedText(pasted, null);
    expect(draft.servings).toBe("");
    expect(draft.ingredients[1]).toEqual({ qty: "0.25", unit: "tsp", name: "salt", note: "plus more to taste" });
    expect(draft.ingredients[2]?.qty).toBe("");
    expect(draft.steps).toBe("Cut the avocados.\nMash.");
  });

  it("saves as an imported recipe that remembers the page it came from", () => {
    const result = draftToRecipe(draftFromPastedText(pasted, "https://www.simplyrecipes.com/guac/"));
    if (!("recipe" in result)) throw new Error(result.error);
    expect(result.recipe.source).toBe("imported");
    expect(result.recipe.sourceUrl).toBe("https://www.simplyrecipes.com/guac/");
    expect(result.recipe.id.startsWith("web-")).toBe(true);
  });

  it("saves as an ordinary recipe when no source link was given", () => {
    const result = draftToRecipe(draftFromPastedText(pasted, null));
    if (!("recipe" in result)) throw new Error(result.error);
    expect(result.recipe.source).toBe("own");
    expect(result.recipe.sourceUrl).toBeUndefined();
  });
});

describe("draftToRecipe", () => {
  it("builds a recipe, skipping empty rows and blank step lines", () => {
    const result = draftToRecipe(filled());
    if (!("recipe" in result)) throw new Error(result.error);
    expect(result.recipe.ingredients).toHaveLength(2);
    expect(result.recipe.ingredients[1]).toEqual({ name: "peanut butter", qty: 0.5, unit: "cup", note: "smooth" });
    expect(result.recipe.steps).toEqual(["Boil noodles.", "Mix sauce."]);
    expect(result.recipe.source).toBe("own");
  });

  it("keeps a food the user picked while the ingredient name is unchanged, and drops it once renamed", () => {
    const saved = {
      id: "own-1",
      title: "Eggs",
      servings: 2,
      source: "own" as const,
      steps: [],
      ingredients: [{ name: "eggs", qty: 2, unit: "" as const, note: "", foodId: 1124 }],
    };
    const unchanged = draftToRecipe(draftFromRecipe(saved), saved);
    if (!("recipe" in unchanged)) throw new Error(unchanged.error);
    expect(unchanged.recipe.ingredients[0]?.foodId).toBe(1124);

    const renamed = draftFromRecipe(saved);
    present(renamed.ingredients[0], "first row").name = "duck eggs";
    const result = draftToRecipe(renamed, saved);
    if (!("recipe" in result)) throw new Error(result.error);
    expect(result.recipe.ingredients[0]?.foodId).toBeUndefined();
  });

  it("requires a title", () => {
    const draft = filled();
    draft.title = "  ";
    expect(draftToRecipe(draft)).toEqual({ error: "Give the recipe a title." });
  });

  it("requires at least one ingredient", () => {
    const draft = blankDraft();
    draft.title = "Empty";
    expect(draftToRecipe(draft)).toEqual({ error: "Add at least one ingredient." });
  });

  it("rejects an amount that is not a number", () => {
    const draft = filled();
    present(draft.ingredients[0], "first row").qty = "lots";
    expect(draftToRecipe(draft)).toHaveProperty("error");
  });

  it("rejects a row with an amount but no name", () => {
    const draft = filled();
    draft.ingredients[2] = { qty: "3", unit: "g", name: "", note: "" };
    expect(draftToRecipe(draft)).toEqual({ error: "Ingredient 3 needs a name." });
  });

  it("rejects fractional servings", () => {
    const draft = filled();
    draft.servings = "2.5";
    expect(draftToRecipe(draft)).toHaveProperty("error");
  });

  it("saves a blank servings box as 'not stated' instead of inventing a number", () => {
    const draft = filled();
    draft.servings = "";
    const result = draftToRecipe(draft);
    if (!("recipe" in result)) throw new Error(result.error);
    expect(servingsKnown(result.recipe)).toBe(false);
  });

  it("saves a typed servings number as stated", () => {
    const draft = filled();
    draft.servings = "6";
    const result = draftToRecipe(draft);
    if (!("recipe" in result)) throw new Error(result.error);
    expect(result.recipe.servings).toBe(6);
    expect(servingsKnown(result.recipe)).toBe(true);
  });

  it("shows a recipe with unstated servings as a blank box when it is edited again", () => {
    const draft = filled();
    draft.servings = "";
    const saved = draftToRecipe(draft);
    if (!("recipe" in saved)) throw new Error(saved.error);
    expect(draftFromRecipe(saved.recipe).servings).toBe("");
  });

  it("lets a stated number replace unstated servings, and the other way round", () => {
    const unstated = draftToRecipe({ ...filled(), servings: "" });
    if (!("recipe" in unstated)) throw new Error(unstated.error);
    const stated = draftToRecipe({ ...draftFromRecipe(unstated.recipe), servings: "3" }, unstated.recipe);
    if (!("recipe" in stated)) throw new Error(stated.error);
    expect(servingsKnown(stated.recipe)).toBe(true);
    expect(stated.recipe.servings).toBe(3);

    const cleared = draftToRecipe({ ...draftFromRecipe(stated.recipe), servings: "" }, stated.recipe);
    if (!("recipe" in cleared)) throw new Error(cleared.error);
    expect(servingsKnown(cleared.recipe)).toBe(false);
  });

  it("keeps the id when editing an existing recipe", () => {
    const first = draftToRecipe(filled());
    if (!("recipe" in first)) throw new Error(first.error);
    const draft = draftFromRecipe(first.recipe);
    draft.title = "Better peanut noodles";
    const second = draftToRecipe(draft, first.recipe);
    if (!("recipe" in second)) throw new Error(second.error);
    expect(second.recipe.id).toBe(first.recipe.id);
    expect(second.recipe.title).toBe("Better peanut noodles");
  });
});

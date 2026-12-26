import { describe, expect, it } from "vitest";
import { computeNutrition } from "../domain/nutrition";
import { ingredient, makeRecipe, tinyFoodDb } from "../domain/testSupport";
import type { Recipe } from "../domain/types";
import { recipeCard } from "./common";
import { type RecipeViewData, recipePage } from "./recipe";

const curry = makeRecipe("Chicken Curry", [ingredient("chicken", 1, "")]);
const db = tinyFoodDb();

const view = (recipe: Recipe = curry, changes: Partial<RecipeViewData> = {}): RecipeViewData => ({
  recipe,
  saved: true,
  folders: [],
  memberOf: new Set(),
  popOpen: false,
  moreOpen: false,
  hasUserPhoto: false,
  eatOpen: false,
  planOpen: false,
  eatPlan: null,
  today: "2026-12-26",
  nutrition: { status: "ready", result: computeNutrition(recipe, db) },
  ui: { adjusting: false, scale: 1, nutrient: "protein", target: null },
  picker: null,
  allergies: null,
  disliked: [],
  ...changes,
});

describe("stars on the recipe page", () => {
  it("offers five stars to tap, none chosen on a recipe that has no stars yet", () => {
    const html = recipePage(view());
    for (const stars of [1, 2, 3, 4, 5]) expect(html).toContain(`data-action="rate" data-stars="${stars}"`);
    expect(html).not.toContain('aria-pressed="true" data-action="rate"');
    expect(html).toContain("Your stars");
  });

  it("fills the stars up to the rating and marks the chosen one", () => {
    const html = recipePage(view({ ...curry, rating: 4 }));
    expect(html.match(/class="star on"/g)).toHaveLength(4);
    expect(html).toContain('aria-pressed="true" data-action="rate" data-stars="4"');
    expect(html).toContain('aria-label="4 stars. Tap again to clear them"');
  });
});

describe("a note on the recipe page", () => {
  it("offers to add a note when there is none", () => {
    expect(recipePage(view())).toContain('data-action="edit-note">+ Add a note</button>');
  });

  it("shows the note near the top, with Edit", () => {
    const html = recipePage(view({ ...curry, note: "less salt next time" }));
    expect(html).toContain("Your note:</b> less salt next time");
    expect(html).toContain('data-action="edit-note">Edit</button>');
    expect(html.indexOf("less salt next time")).toBeLessThan(html.indexOf("Ingredients"));
  });

  it("escapes what was typed, since a note is the person's own text", () => {
    const html = recipePage(view({ ...curry, note: "<b>less</b> salt" }));
    expect(html).toContain("&lt;b&gt;less&lt;/b&gt; salt");
  });

  it("opens a box to write in, filled with the note, with Save and Cancel", () => {
    const html = recipePage(view({ ...curry, note: "less salt" }, { noteEditing: true }));
    expect(html).toContain('data-form="recipe-note"');
    expect(html).toContain('maxlength="300"');
    expect(html).toContain(">less salt</textarea>");
    expect(html).toContain('data-action="cancel-note"');
  });
});

describe("stars on a My recipes card", () => {
  it("shows the recipe's stars", () => {
    const html = recipeCard({ ...curry, rating: 4 }, "#/recipe/x", null);
    expect(html).toContain('aria-label="4 of 5 stars"');
    expect(html).toContain("★★★★☆");
  });

  it("shows nothing for a recipe without stars", () => {
    expect(recipeCard(curry, "#/recipe/x", null)).not.toContain("★");
  });
});

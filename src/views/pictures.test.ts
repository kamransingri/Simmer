import { describe, expect, it } from "vitest";
import { computeNutrition } from "../domain/nutrition";
import { ingredient, makeRecipe, tinyFoodDb } from "../domain/testSupport";
import { recipeCard, recipeThumb } from "./common";
import { type RecipeViewData, recipePage } from "./recipe";

const plain = makeRecipe("Chicken Soup", [ingredient("chicken", 1, "")]);
const withPhoto = makeRecipe("Jollof Rice", [ingredient("rice", 1, "cup")], {
  source: "wikibooks",
  imageUrl: "https://commons.wikimedia.org/wiki/Special:FilePath/Jollof_Rice.jpg?width=960",
  thumbnailUrl: "https://commons.wikimedia.org/wiki/Special:FilePath/Jollof_Rice.jpg?width=500",
  imageCredit: {
    text: "Photo of Jollof rice: Jane & Co, CC BY 4.0, via Wikimedia Commons",
    url: "https://commons.wikimedia.org/wiki/File:Jollof_Rice.jpg",
  },
});

describe("the picture on a recipe card", () => {
  it("offers both sizes of a Wikimedia photo, so a sharp phone screen can have the larger one", () => {
    const html = recipeThumb(withPhoto);
    expect(html).toContain('src="https://commons.wikimedia.org/wiki/Special:FilePath/Jollof_Rice.jpg?width=500"');
    expect(html).toContain(
      'srcset="https://commons.wikimedia.org/wiki/Special:FilePath/Jollof_Rice.jpg?width=500 500w, https://commons.wikimedia.org/wiki/Special:FilePath/Jollof_Rice.jpg?width=960 960w"',
    );
    expect(html).toContain('sizes="(max-width: 560px) 92vw, 320px"');
    expect(html).toContain('loading="lazy"');
  });

  it("offers one size when a small original makes both addresses the same", () => {
    const small = { ...withPhoto, imageUrl: withPhoto.thumbnailUrl };
    expect(recipeThumb(small)).not.toContain("srcset");
  });

  it("offers TheMealDB's 350, 500 and 800 pixel versions, never its blurry 150 pixel one", () => {
    const meal = makeRecipe("Carbonara", [ingredient("egg")], {
      source: "mealdb",
      imageUrl: "https://example.test/c.jpg",
    });
    const html = recipeThumb(meal);
    expect(html).toContain(
      'srcset="https://example.test/c.jpg/medium 350w, https://example.test/c.jpg/large 500w, https://example.test/c.jpg 800w"',
    );
    expect(html).not.toContain("/small");
    expect(recipeThumb(meal, "180px")).toContain('sizes="180px"');
  });

  it("uses the photo as it is when it is the person's own", () => {
    const own = makeRecipe("My Stew", [ingredient("beef")], { imageUrl: "blob:abc", thumbnailUrl: "blob:abc" });
    expect(recipeThumb(own)).toContain('src="blob:abc"');
    expect(recipeThumb(own)).not.toContain("srcset");
  });

  it("shows a food tile when a recipe has no photo, so no card is left without a picture", () => {
    const html = recipeCard(plain, "#/recipe/x", null);
    expect(html).toContain('class="tile tone-');
    expect(html).toContain("🍲");
    expect(html).not.toContain("<img");
  });
});

describe("the picture on a recipe page", () => {
  const db = tinyFoodDb();
  const view = (recipe = plain, changes: Partial<RecipeViewData> = {}): RecipeViewData => ({
    recipe,
    saved: false,
    folders: [],
    memberOf: new Set(),
    popOpen: false,
    moreOpen: false,
    hasUserPhoto: false,
    eatOpen: false,
    planOpen: false,
    eatPlan: null,
    today: "2026-10-13",
    nutrition: { status: "ready", result: computeNutrition(recipe, db) },
    ui: { adjusting: false, scale: 1, nutrient: "protein", target: null },
    picker: null,
    allergies: null,
    disliked: [],
    ...changes,
  });

  it("shows the photo with a credit line that links to the file's page", () => {
    const html = recipePage(view(withPhoto));
    expect(html).toContain(
      '<img class="hero" src="https://commons.wikimedia.org/wiki/Special:FilePath/Jollof_Rice.jpg?width=960"',
    );
    expect(html).toContain('href="https://commons.wikimedia.org/wiki/File:Jollof_Rice.jpg"');
    expect(html).toContain("Photo of Jollof rice: Jane &amp; Co, CC BY 4.0, via Wikimedia Commons");
  });

  it("shows a large food tile instead when there is no photo", () => {
    const html = recipePage(view());
    expect(html).toContain('class="tile tone-');
    expect(html).toContain("hero");
    expect(html).not.toContain("<figcaption");
  });

  it("offers to add the person's own photo to a saved recipe only, from More", () => {
    expect(recipePage(view(plain, { saved: false, moreOpen: true }))).not.toContain("photo-file");
    const saved = recipePage(view(plain, { saved: true, moreOpen: true }));
    expect(saved).toContain("Add my photo");
    expect(saved).toContain('type="file" accept="image/*"');
    expect(saved).not.toContain("Remove my photo");
  });

  it("offers to change or remove a photo the person already added", () => {
    const html = recipePage(view(plain, { saved: true, hasUserPhoto: true, moreOpen: true }));
    expect(html).toContain("Change my photo");
    expect(html).toContain('data-action="remove-photo"');
  });
});

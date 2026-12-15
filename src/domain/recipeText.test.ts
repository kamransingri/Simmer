import { describe, expect, it } from "vitest";
import { parseRecipeText } from "./recipeText";

describe("parseRecipeText", () => {
  it("reads a recipe copied with Ingredients and Instructions headings", () => {
    const parsed = parseRecipeText(`Best Chocolate Chip Cookies
Servings: 48

Ingredients
1 cup butter, softened
▢ 2 eggs
• 3 cups all-purpose flour

Instructions
1. Preheat the oven to 350 degrees F.
2. Beat the butter and sugar together until creamy.

Notes
Store in an airtight container.`);
    expect(parsed).toEqual({
      title: "Best Chocolate Chip Cookies",
      servings: 48,
      ingredients: ["1 cup butter, softened", "2 eggs", "3 cups all-purpose flour"],
      steps: ["Preheat the oven to 350 degrees F.", "Beat the butter and sugar together until creamy."],
    });
  });

  it("drops step numbers written without punctuation, and numbers on their own line", () => {
    const parsed = parseRecipeText(`Guac
Ingredients
2 ripe avocados
Instructions
1 Cut the avocados in half and remove the pit.
2
Mash the flesh with a fork until chunky.`);
    expect(parsed.steps).toEqual([
      "Cut the avocados in half and remove the pit.",
      "Mash the flesh with a fork until chunky.",
    ]);
  });

  it("keeps an ingredient like '2 Eggs' when there are no headings", () => {
    const parsed = parseRecipeText(`Omelette
2 Eggs
1 tbsp Butter
Whisk the eggs, then cook them gently in the melted butter until just set.`);
    expect(parsed.ingredients).toEqual(["2 Eggs", "1 tbsp Butter"]);
  });

  it("skips sub-headings inside the ingredient list", () => {
    const parsed = parseRecipeText(`Pasta
Ingredients
For the sauce:
2 tbsp olive oil
For the pasta:
400 g spaghetti
Directions
Boil the pasta in salted water for ten minutes.`);
    expect(parsed.ingredients).toEqual(["2 tbsp olive oil", "400 g spaghetti"]);
    expect(parsed.steps).toEqual(["Boil the pasta in salted water for ten minutes."]);
  });

  it("works without any headings by telling ingredients from sentences", () => {
    const parsed = parseRecipeText(`Quick Guacamole
2 ripe avocados
1/4 teaspoon salt
Cut the avocados in half and mash them with the salt until smooth.`);
    expect(parsed.title).toBe("Quick Guacamole");
    expect(parsed.ingredients).toEqual(["2 ripe avocados", "1/4 teaspoon salt"]);
    expect(parsed.steps).toEqual(["Cut the avocados in half and mash them with the salt until smooth."]);
  });

  it("splits the ingredients from the steps when only the Ingredients heading is present", () => {
    const parsed = parseRecipeText(`Toast
Ingredients
2 slices bread
1 tbsp butter
Toast the bread until golden and spread the butter on top while it is hot.`);
    expect(parsed.ingredients).toEqual(["2 slices bread", "1 tbsp butter"]);
    expect(parsed.steps).toHaveLength(1);
  });

  it("returns nothing for text that has no recipe in it", () => {
    const parsed = parseRecipeText("Hello there");
    expect(parsed.ingredients).toEqual([]);
  });
});

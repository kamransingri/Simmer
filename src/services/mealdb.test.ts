import { describe, expect, it } from "vitest";
import { servingsKnown } from "../domain/servings";
import { lookupMeal, mealToRecipe, searchMeals, splitSteps } from "./mealdb";

const carbonara = {
  idMeal: "52982",
  strMeal: "Spaghetti alla Carbonara",
  strCategory: "Pasta",
  strArea: "Italian",
  strInstructions: "STEP 1\r\nBoil water.\r\n\r\nSTEP 2\r\nCook 350g spaghetti.",
  strMealThumb: "https://example.test/carbonara.jpg",
  strIngredient1: "Spaghetti",
  strMeasure1: "350g",
  strIngredient2: "Eggs",
  strMeasure2: "3 large",
  strIngredient3: "Salt",
  strMeasure3: "Pinch",
  strIngredient4: "",
  strMeasure4: " ",
};

describe("mealToRecipe", () => {
  const recipe = mealToRecipe(carbonara);

  it("keeps the dish name, source and id", () => {
    expect(recipe.title).toBe("Spaghetti alla Carbonara");
    expect(recipe.id).toBe("mealdb-52982");
    expect(recipe.source).toBe("mealdb");
  });

  it("turns measures into amounts and units, skipping empty slots", () => {
    expect(recipe.ingredients).toEqual([
      { name: "Spaghetti", qty: 350, unit: "g", note: "" },
      { name: "Eggs", qty: 3, unit: "", note: "large" },
      { name: "Salt", qty: 1, unit: "pinch", note: "" },
    ]);
  });

  it("splits instructions into steps without STEP headings", () => {
    expect(recipe.steps).toEqual(["Boil water.", "Cook 350g spaghetti."]);
  });

  it("writes the cuisine the way every other recipe does, and keeps only courses and diets its category names", () => {
    expect(recipe.area).toBe("Italian");
    expect(recipe.courses).toBeUndefined(); // "Pasta" names a main ingredient, not a course
    expect(mealToRecipe({ ...carbonara, strArea: "France", strCategory: "Dessert" })).toMatchObject({
      area: "French",
      courses: ["dessert"],
    });
    expect(mealToRecipe({ ...carbonara, strCategory: "Vegan" }).statedDiets).toEqual(["vegetarian", "vegan"]);
    expect(mealToRecipe({ ...carbonara, strArea: "Unknown" }).area).toBeUndefined();
  });

  it("says its servings are not stated, because TheMealDB never gives them", () => {
    expect(recipe.servingsAssumed).toBe(true);
    expect(servingsKnown(recipe)).toBe(false);
  });
});

describe("splitSteps", () => {
  it("removes leading step numbers", () => {
    expect(splitSteps("1. Chop onions.\n2) Fry them.")).toEqual(["Chop onions.", "Fry them."]);
  });

  it("never makes a step out of a number on its own line, as in BBQ Pork Sloppy Joes", () => {
    const steps = splitSteps("1\r\nHeat the oil in a pan.\r\n2\r\nAdd the pork and cook.\r\n3\r\nServe on buns.");
    expect(steps).toEqual(["Heat the oil in a pan.", "Add the pork and cook.", "Serve on buns."]);
  });

  it("joins a STEP heading to the instructions under it", () => {
    const steps = splitSteps(
      "STEP 1 - MARINATING THE BEEF\r\nMix the beef with soy.\r\nSTEP 2 - NOODLES\r\nBoil them.",
    );
    expect(steps).toEqual(["Marinating the beef: Mix the beef with soy.", "Noodles: Boil them."]);
  });
});

describe("searching", () => {
  const respondWith =
    (body: unknown, ok = true) =>
    async () => ({ ok, json: async () => body });

  it("returns an empty list when no dish matches", async () => {
    expect(await searchMeals("zzzz", respondWith({ meals: null }))).toEqual([]);
  });

  it("returns recipes for a match", async () => {
    const results = await searchMeals("carbonara", respondWith({ meals: [carbonara] }));
    expect(results.map((recipe) => recipe.title)).toEqual(["Spaghetti alla Carbonara"]);
  });

  it("fails clearly when the database is unavailable", async () => {
    await expect(searchMeals("pasta", respondWith({}, false))).rejects.toThrow();
  });

  it("looks a saved search result up again by its recipe id", async () => {
    const recipe = await lookupMeal("mealdb-52982", respondWith({ meals: [carbonara] }));
    expect(recipe?.id).toBe("mealdb-52982");
  });
});

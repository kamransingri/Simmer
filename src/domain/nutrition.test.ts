import { describe, expect, it } from "vitest";
import { adjustForTarget, computeNutrition, FoodDb, N, perServing, type RawFoods, suggestFoodQuery } from "./nutrition";
import type { Recipe } from "./types";

// kcal, protein, carbs, fat, fiber, sugar, sodium, potassium, calcium, iron, vitC, vitA per 100 g
const raw: RawFoods = {
  groups: ["Dairy and Egg Products", "Cereal Grains and Pasta"],
  foods: [
    [
      1123,
      "Egg, whole, raw, fresh",
      0,
      [143, 12.6, 0.7, 9.5, 0, 0.4, 142, 138, 56, 1.8, 0, 160],
      [
        [1, "large", 50],
        [1, "cup", 243],
      ],
    ],
    [20120, "Pasta, dry, enriched", 1, [371, 13, 74.7, 1.5, 3.2, 2.7, 6, 223, 21, 3.3, 0, 0], [[1, "cup", 105]]],
    [1124, "Egg, white, raw, fresh", 0, [52, 10.9, 0.7, 0.2, 0, 0.7, 166, 163, 7, 0.1, 0, 0], [[1, "large", 33]]],
    [
      11980,
      "Peppers, serrano, raw",
      1,
      [32, 1.7, 7, 0.4, 3.7, 3.9, 10, 305, 11, 0.9, 44.9, 47],
      [[1, "cup, chopped", 105]],
    ],
    [
      11979,
      "Peppers, jalapeno, raw",
      1,
      [29, 0.9, 6.5, 0.4, 2.8, 4.1, 3, 248, 12, 0.3, 118.6, 54],
      [[1, "cup, sliced", 90]],
    ],
    [2047, "Salt, table", 0, [0, 0, 0, 0, 0, 0, 38758, 8, 24, 0.3, 0, 0], [[1, "tsp", 6]]],
  ],
};
const db = new FoodDb(raw);

function recipe(ingredients: Recipe["ingredients"], servings = 1): Recipe {
  return { id: "own-test", title: "Test", servings, ingredients, steps: [], source: "own" };
}

describe("computeNutrition", () => {
  it("scales a weight in grams from the per-100 g values", () => {
    const result = computeNutrition(recipe([{ name: "spaghetti", qty: 200, unit: "g", note: "" }]), db);
    expect(result.totals[N.kcal]).toBeCloseTo(742);
    expect(result.totals[N.protein]).toBeCloseTo(26);
    expect(result.counted).toBe(1);
  });

  it("converts a counted ingredient using its portion size", () => {
    const result = computeNutrition(recipe([{ name: "eggs", qty: 2, unit: "", note: "large" }]), db);
    expect(result.lines[0]?.grams).toBe(100);
    expect(result.totals[N.protein]).toBeCloseTo(12.6);
  });

  it("converts a volume using the food's own cup weight", () => {
    const result = computeNutrition(recipe([{ name: "spaghetti", qty: 1, unit: "cup", note: "" }]), db);
    expect(result.lines[0]?.grams).toBeCloseTo(105);
  });

  it("reports ingredients it cannot count instead of guessing", () => {
    const result = computeNutrition(
      recipe([
        { name: "unobtainium", qty: 100, unit: "g", note: "" },
        { name: "eggs", qty: 0, unit: "", note: "to taste" },
      ]),
      db,
    );
    expect(result.counted).toBe(0);
    expect(result.lines.map((line) => line.skipped)).toEqual(["no-food", "to-taste"]);
  });
});

describe("matching an ingredient name to a food", () => {
  it("ignores accents and bracketed alternatives in the name", () => {
    expect(db.match("serrano (or jalapeño) chiles")?.name).toBe("Peppers, serrano, raw");
    expect(db.match("fresh jalapeño chilies")?.name).toBe("Peppers, jalapeno, raw");
  });

  it("uses the food the user picked instead of the automatic match", () => {
    const eggs = recipe([{ name: "eggs", qty: 2, unit: "", note: "large" }]);
    const automatic = computeNutrition(eggs, db);
    expect(automatic.lines[0]?.food?.id).toBe(1123);
    expect(automatic.lines[0]?.chosenByUser).toBe(false);

    const picked = computeNutrition(recipe([{ name: "eggs", qty: 2, unit: "", note: "large", foodId: 1124 }]), db);
    expect(picked.lines[0]?.food?.id).toBe(1124);
    expect(picked.lines[0]?.chosenByUser).toBe(true);
    expect(picked.totals[N.protein]).toBeCloseTo(10.9 * 0.66);
  });

  it("falls back to the automatic match when a picked food no longer exists", () => {
    const result = computeNutrition(recipe([{ name: "eggs", qty: 1, unit: "", note: "", foodId: 99999 }]), db);
    expect(result.lines[0]?.food?.id).toBe(1123);
    expect(result.lines[0]?.chosenByUser).toBe(false);
  });
});

describe("helping a person choose a food", () => {
  it("suggests a short search from a long ingredient name", () => {
    expect(suggestFoodQuery("minced red onion or thinly sliced green onion")).toBe("red onion");
    expect(suggestFoodQuery("Pecorino Romano, finely grated")).toBe("pecorino romano");
  });

  it("falls back to foods containing any one word when no food has them all", () => {
    expect(db.search("serrano ghost")).toEqual([]);
    expect(db.searchLoosely("serrano ghost").map((food) => food.name)).toEqual(["Peppers, serrano, raw"]);
  });

  it("returns the exact matches when there are some", () => {
    expect(db.searchLoosely("egg").map((food) => food.id)).toContain(1123);
  });
});

describe("ingredients with no amount", () => {
  it("treats 'to taste' and optional items as negligible instead of missing data", () => {
    const result = computeNutrition(
      recipe([
        { name: "salt", qty: 0, unit: "", note: "to taste" },
        { name: "chives", qty: 0, unit: "", note: "optional garnish" },
        { name: "pasta", qty: 0, unit: "", note: "" },
      ]),
      db,
    );
    expect(result.lines.map((line) => line.skipped)).toEqual(["to-taste", "to-taste", "no-amount"]);
  });
});

describe("adjustForTarget", () => {
  // A 4-serving recipe with 80 g of protein in total: 20 g per serving.
  const totals = new Array<number>(12).fill(0);
  totals[N.protein] = 80;
  totals[N.kcal] = 1600;

  it("finds the servings that reach a protein target and scales every nutrient to match", () => {
    const adjusted = adjustForTarget(totals, 4, "protein", 30);
    expect(adjusted?.servings).toBeCloseTo(1.5);
    expect(adjusted?.factor).toBeCloseTo(0.375);
    expect(adjusted?.totals[N.kcal]).toBeCloseTo(600);
  });

  it("returns null when the recipe has none of the nutrient", () => {
    expect(adjustForTarget(totals, 4, "vitC", 10)).toBeNull();
  });

  it("keeps the servings within a sensible range", () => {
    expect(adjustForTarget(totals, 4, "protein", 100000)?.servings).toBe(100);
    expect(adjustForTarget(totals, 4, "protein", 0.001)?.servings).toBe(0.05);
  });
});

describe("perServing", () => {
  it("divides the totals by the number of servings", () => {
    expect(perServing([100, 20], 4)).toEqual([25, 5]);
  });
});

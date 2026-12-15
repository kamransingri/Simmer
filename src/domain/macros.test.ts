import { describe, expect, it } from "vitest";
import { levelDescription, macroLevel, macroShares } from "./macros";
import { computeNutrition, N } from "./nutrition";
import { ingredient, makeRecipe, tinyFoodDb } from "./testSupport";

/** A nutrition result with the given grams of protein, carbs and fat, every ingredient counted unless told. */
function result(protein: number, carbs: number, fat: number, missing = false) {
  const totals = new Array<number>(12).fill(0);
  totals[N.protein] = protein;
  totals[N.carbs] = carbs;
  totals[N.fat] = fat;
  const line = { ingredient: ingredient("x"), food: null, grams: null, chosenByUser: false };
  return {
    totals,
    counted: 1,
    estimated: false,
    lines: [
      { ...line, skipped: null },
      { ...line, skipped: "to-taste" as const },
      ...(missing ? [{ ...line, skipped: "no-food" as const }] : []),
    ],
  };
}

describe("macroShares", () => {
  it("gives each macronutrient's share of the calories, adding up to 100", () => {
    // 30 g protein = 120 kcal, 30 g carbs = 120 kcal, 40 g fat = 360 kcal: 600 kcal in all.
    expect(macroShares(result(30, 30, 40))).toEqual({ protein: 20, carbs: 20, fat: 60 });
  });

  it("gives no split when an ingredient was not counted, since it could change it", () => {
    expect(macroShares(result(30, 30, 40, true))).toBeNull();
  });

  it("gives no split for a recipe with almost no calories, such as tea", () => {
    expect(macroShares(result(1, 5, 0))).toBeNull();
  });

  it("works from a real recipe's nutrition", () => {
    const db = tinyFoodDb();
    const shares = macroShares(computeNutrition(makeRecipe("Noodles", [ingredient("spaghetti", 200, "g")]), db));
    expect(shares).not.toBeNull();
    expect((shares?.protein ?? 0) + (shares?.carbs ?? 0) + (shares?.fat ?? 0)).toBeGreaterThanOrEqual(99);
  });
});

describe("macroLevel", () => {
  it("puts a share in low, medium or high", () => {
    expect(macroLevel("protein", 30)).toBe("high");
    expect(macroLevel("protein", 25)).toBe("high");
    expect(macroLevel("protein", 15)).toBe("medium");
    expect(macroLevel("protein", 8)).toBe("low");
    expect(macroLevel("carbs", 20)).toBe("low");
    expect(macroLevel("fat", 45)).toBe("high");
  });

  it("describes each level with its numbers", () => {
    expect(levelDescription("protein", "high")).toBe("High (25% of calories or more)");
    expect(levelDescription("carbs", "low")).toBe("Low (under 25% of calories)");
    expect(levelDescription("fat", "medium")).toBe("Medium (20–39% of calories)");
  });
});

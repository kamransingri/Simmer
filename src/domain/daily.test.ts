import { describe, expect, it } from "vitest";
import {
  cleanNote,
  describeDay,
  entriesOn,
  isDateString,
  MAX_NOTE_LENGTH,
  mealNutrition,
  newLogEntry,
  parseDateString,
  parseServings,
  shiftDate,
  sumMeals,
  toDateString,
} from "./daily";
import { computeNutrition, N, NUTRIENT_COUNT } from "./nutrition";
import { ingredient, makeRecipe, tinyFoodDb } from "./testSupport";
import type { LogEntry } from "./types";

function perServing(values: Partial<Record<keyof typeof N, number>>): number[] {
  const result = new Array<number>(NUTRIENT_COUNT).fill(0);
  for (const [key, value] of Object.entries(values)) result[N[key as keyof typeof N]] = value;
  return result;
}

function entry(date: string, servings: number, values: Partial<Record<keyof typeof N, number>>): LogEntry {
  return {
    id: `meal-${date}-${servings}`,
    date,
    recipeId: "own-x",
    title: "X",
    servings,
    perServing: perServing(values),
    missing: 0,
  };
}

describe("sumMeals", () => {
  it("adds up nutrients across meals, each multiplied by its servings", () => {
    const totals = sumMeals([
      { perServing: perServing({ kcal: 500, protein: 30 }), servings: 1 },
      { perServing: perServing({ kcal: 200, protein: 5, fat: 10 }), servings: 2.5 },
    ]);
    expect(totals[N.kcal]).toBe(1000);
    expect(totals[N.protein]).toBe(42.5);
    expect(totals[N.fat]).toBe(25);
  });

  it("gives all zeros for no meals", () => {
    expect(sumMeals([])).toEqual(new Array(NUTRIENT_COUNT).fill(0));
  });
});

describe("mealNutrition", () => {
  const db = tinyFoodDb();

  it("gives the nutrients in one serving of a recipe", () => {
    const recipe = makeRecipe("Eggs", [ingredient("eggs", 4, "", "large")], { servings: 2 });
    const meal = mealNutrition(recipe, computeNutrition(recipe, db));
    expect(meal.perServing[N.protein]).toBeCloseTo((12.6 * 2 * 50) / 100 / 1); // 4 eggs = 200 g, shared by 2
    expect(meal.missing).toBe(0);
  });

  it("counts ingredients it could not count, but not 'to taste' ones", () => {
    const recipe = makeRecipe("Mystery", [
      ingredient("eggs", 2),
      ingredient("unobtainium", 100, "g"),
      ingredient("pepper", 0, "", "to taste"),
    ]);
    expect(mealNutrition(recipe, computeNutrition(recipe, db)).missing).toBe(1);
  });
});

describe("notes", () => {
  const db = tinyFoodDb();
  const recipe = makeRecipe("Eggs", [ingredient("eggs", 2)]);
  const meal = mealNutrition(recipe, computeNutrition(recipe, db));

  it("tidies a note: no extra spaces, and not too long", () => {
    expect(cleanNote("  Lunch   with  Sam ")).toBe("Lunch with Sam");
    expect(cleanNote("   ")).toBe("");
    expect(cleanNote("x".repeat(200))).toHaveLength(MAX_NOTE_LENGTH);
  });

  it("keeps a note on a new log entry only when there is one", () => {
    expect(newLogEntry(recipe, meal, 1, "2026-10-13", " Snack ").note).toBe("Snack");
    expect("note" in newLogEntry(recipe, meal, 1, "2026-10-13")).toBe(false);
    expect("note" in newLogEntry(recipe, meal, 1, "2026-10-13", "   ")).toBe(false);
  });
});

describe("parseServings", () => {
  it("accepts sensible amounts, including fractions of a serving", () => {
    expect(parseServings("1")).toBe(1);
    expect(parseServings("0.5")).toBe(0.5);
    expect(parseServings("2.333")).toBe(2.33);
  });

  it("rejects blanks, words, zero and absurd amounts", () => {
    for (const bad of ["", "abc", "0", "-1", "0.01", "500", "Infinity"]) expect(parseServings(bad), bad).toBeNull();
  });
});

describe("dates", () => {
  it("writes and reads the YYYY-MM-DD form", () => {
    expect(toDateString(new Date(2026, 9, 3))).toBe("2026-10-03");
    expect(parseDateString("2026-10-03")?.getDate()).toBe(3);
  });

  it("rejects text that is not a real date", () => {
    for (const bad of ["", "tomorrow", "2026-13-01", "2026-02-30", "26-10-03"])
      expect(isDateString(bad), bad).toBe(false);
  });

  it("steps across month and year boundaries", () => {
    expect(shiftDate("2026-10-31", 1)).toBe("2026-11-01");
    expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDate("2024-03-01", -1)).toBe("2024-02-29");
  });

  it("describes today, yesterday and tomorrow in words and other days as a short date", () => {
    expect(describeDay("2026-10-13", "2026-10-13")).toBe("Today");
    expect(describeDay("2026-10-12", "2026-10-13")).toBe("Yesterday");
    expect(describeDay("2026-10-14", "2026-10-13")).toBe("Tomorrow");
    expect(describeDay("2026-10-05", "2026-10-13")).toMatch(/Oct/);
  });
});

describe("the meal log", () => {
  const log = [
    entry("2026-10-12", 1, { kcal: 400 }),
    entry("2026-10-13", 1, { kcal: 300 }),
    entry("2026-10-13", 2, { kcal: 100 }),
    entry("2026-10-01", 1, { kcal: 700 }),
  ];

  it("picks out one day's meals", () => {
    expect(entriesOn(log, "2026-10-13")).toHaveLength(2);
    expect(entriesOn(log, "2026-10-20")).toEqual([]);
  });
});

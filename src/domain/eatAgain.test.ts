import { describe, expect, it } from "vitest";
import { dayCopy, MAX_RECENT, mealAgain, mealKey, recentMeals } from "./eatAgain";
import { N, NUTRIENT_COUNT } from "./nutrition";
import type { LogEntry } from "./types";

const kcal = (amount: number) => {
  const n = new Array<number>(NUTRIENT_COUNT).fill(0);
  n[N.kcal] = amount;
  return n;
};

let nextId = 1;
function meal(date: string, recipeId: string, extra: Partial<LogEntry> = {}): LogEntry {
  return {
    id: `meal-${nextId++}`,
    date,
    recipeId,
    title: recipeId,
    servings: 1,
    perServing: kcal(100),
    missing: 0,
    ...extra,
  };
}

describe("eating a meal again", () => {
  it("copies a meal to another day exactly as it was eaten, without its id", () => {
    const oats = meal("2026-11-22", "oats", { servings: 2, note: "Breakfast", missing: 1 });
    const again = mealAgain(oats, "2026-11-23");
    expect(again).toEqual({
      date: "2026-11-23",
      recipeId: "oats",
      title: "oats",
      servings: 2,
      perServing: kcal(100),
      missing: 1,
      note: "Breakfast",
    });
    expect("id" in again).toBe(false);
  });

  it("counts a food at another amount as a different meal, but a recipe at other servings as the same one", () => {
    const coffee = { recipeId: "food-2", food: { id: 2, amount: "8 fl oz · 237 g" } };
    expect(mealKey(coffee)).not.toBe(mealKey({ ...coffee, food: { id: 2, amount: "16 fl oz · 474 g" } }));
    expect(mealKey(meal("2026-11-22", "oats"))).toBe(mealKey(meal("2026-11-22", "oats", { servings: 3 })));
  });
});

describe("Same as yesterday", () => {
  const log = [
    meal("2026-11-22", "oats"),
    meal("2026-11-22", "food-2", { food: { id: 2, amount: "8 fl oz · 237 g" } }),
    meal("2026-11-21", "curry"),
  ];

  it("copies every meal of the day before, and only that day's", () => {
    const copies = dayCopy(log, "2026-11-22", "2026-11-23");
    expect(copies.map((copy) => copy.recipeId)).toEqual(["oats", "food-2"]);
    expect(copies.every((copy) => copy.date === "2026-11-23")).toBe(true);
  });

  it("offers nothing when the day before is empty or its meals are all on the day shown already", () => {
    expect(dayCopy(log, "2026-11-20", "2026-11-23")).toEqual([]);
    const copied = [...log, ...dayCopy(log, "2026-11-22", "2026-11-23").map((copy, i) => ({ ...copy, id: `c${i}` }))];
    expect(dayCopy(copied, "2026-11-22", "2026-11-23")).toEqual([]);
  });

  it("still offers the day when only some of its meals are on the day shown", () => {
    const partly = [...log, meal("2026-11-23", "oats")];
    expect(dayCopy(partly, "2026-11-22", "2026-11-23")).toHaveLength(2);
  });
});

describe("recent meals", () => {
  it("lists each meal once, the most recently eaten first, as it was last logged", () => {
    const log = [
      meal("2026-11-20", "oats", { servings: 1 }),
      meal("2026-11-22", "curry"),
      meal("2026-11-22", "soup"),
      meal("2026-11-21", "oats", { servings: 2 }),
    ];
    const recent = recentMeals(log, "2026-11-23");
    expect(recent.map((entry) => entry.recipeId)).toEqual(["soup", "curry", "oats"]);
    expect(recent[2]?.servings).toBe(2);
  });

  it("leaves out meals from before the last two weeks, after today, and those asked to be left out", () => {
    const log = [
      meal("2026-11-09", "old"),
      meal("2026-11-10", "kept"),
      meal("2026-11-24", "tomorrow"),
      meal("2026-11-23", "usual"),
    ];
    expect(recentMeals(log, "2026-11-23", new Set(["usual"])).map((entry) => entry.recipeId)).toEqual(["kept"]);
  });

  it("stops at the most it offers", () => {
    const log = Array.from({ length: MAX_RECENT + 3 }, (_, i) => meal("2026-11-23", `recipe-${i}`));
    expect(recentMeals(log, "2026-11-23")).toHaveLength(MAX_RECENT);
  });
});

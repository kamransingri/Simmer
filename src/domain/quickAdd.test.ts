import { describe, expect, it } from "vitest";
import { FoodDb, N, NUTRIENT_COUNT, type RawFoods } from "./nutrition";
import {
  amountText,
  defaultPortion,
  findFoods,
  MAX_QUICK_GRAMS,
  nutrientsFor,
  portionChoices,
  quickAddEntry,
  shortFoodName,
} from "./quickAdd";
import { emptyData, loadData, persistData } from "./state";
import type { AppData } from "./types";

const nutrients = (kcal: number, protein: number, carbs: number, fat: number) => {
  const n = new Array<number>(NUTRIENT_COUNT).fill(0);
  n[N.kcal] = kcal;
  n[N.protein] = protein;
  n[N.carbs] = carbs;
  n[N.fat] = fat;
  return n;
};

const raw: RawFoods = {
  groups: ["Fruits", "Baked Products", "Beverages", "Dairy", "Grains"],
  foods: [
    [
      1,
      "Bananas, raw",
      0,
      nutrients(89, 1.1, 22.8, 0.3),
      [
        [1, "cup, sliced", 150],
        [1, 'small (6" to 6-7/8" long)', 101],
        [1, 'medium (7" to 7-7/8" long)', 118],
      ],
    ],
    [2, "Coffeecake, cheese", 1, nutrients(339, 7, 44, 15), [[1, "piece", 76]]],
    [3, "Beverages, coffee, brewed, breakfast blend", 2, nutrients(2, 0.3, 0, 0), [[8, "fl oz", 237]]],
    [
      4,
      "Cheese, cheddar",
      3,
      nutrients(403, 23, 3, 33),
      [
        [1, "oz", 28.35],
        [1, "slice", 28],
      ],
    ],
    [5, "Milk, whole, 3.25% milkfat", 3, nutrients(61, 3.2, 4.8, 3.3), [[1, "cup", 244]]],
    [6, "Oat bran, raw", 4, nutrients(246, 17, 66, 7), [[1, "cup", 94]]],
  ],
};
const db = new FoodDb(raw);
const names = (query: string) => findFoods(db, query).foods.map((food) => food.name);
const banana = () => db.get(1) ?? expect.unreachable();

describe("finding a food to quick add", () => {
  it("puts a food named by the word itself before one whose name only starts with it", () => {
    expect(names("coffee")[0]).toBe("Beverages, coffee, brewed, breakfast blend");
    expect(names("coffee")).toContain("Coffeecake, cheese");
  });

  it("corrects a misspelt word and says what it searched for", () => {
    const search = findFoods(db, "bananna");
    expect(search.foods[0]?.name).toBe("Bananas, raw");
    expect(search.corrected).toMatch(/^banana/);
    expect(findFoods(db, "chedar").foods[0]?.name).toBe("Cheese, cheddar");
  });

  it("says so when no food has every word, rather than passing off a near match", () => {
    const search = findFoods(db, "oat milk");
    expect(search.partial).toBe(true);
    expect(search.foods.length).toBeGreaterThan(0);
    expect(findFoods(db, "banana").partial).toBe(false);
  });

  it("finds nothing for an empty search", () => {
    expect(findFoods(db, "   ")).toEqual({ foods: [], corrected: null, partial: false });
  });
});

describe("portions", () => {
  it("offers the food's own portions, then ounces and grams, with grams first in metric", () => {
    const us = portionChoices(banana(), "us").map((choice) => choice.label);
    expect(us.slice(0, 3)).toEqual(["cup, sliced", 'small (6" to 6-7/8" long)', 'medium (7" to 7-7/8" long)']);
    expect(us.slice(3)).toEqual(["ounces (oz)", "grams (g)"]);
    expect(
      portionChoices(banana(), "metric")
        .slice(3)
        .map((choice) => choice.key),
    ).toEqual(["g", "oz"]);
  });

  it("leaves out a plain 1 oz portion, which the weights already cover, and names a portion of several", () => {
    const cheddar = db.get(4) ?? expect.unreachable();
    expect(portionChoices(cheddar, "us").map((choice) => choice.label)).toEqual(["slice", "ounces (oz)", "grams (g)"]);
    const coffee = db.get(3) ?? expect.unreachable();
    expect(portionChoices(coffee, "us")[0]?.label).toBe("8 fl oz");
  });

  it("starts at one medium one, or the first portion, or 100 g", () => {
    expect(defaultPortion(portionChoices(banana(), "us"))).toEqual({ key: "p2", amount: 1 });
    expect(defaultPortion(portionChoices(db.get(6) ?? expect.unreachable(), "us"))).toEqual({ key: "p0", amount: 1 });
    const noPortions = new FoodDb({ groups: ["x"], foods: [[9, "Salt", 0, nutrients(0, 0, 0, 0), []]] });
    expect(defaultPortion(portionChoices(noPortions.get(9) ?? expect.unreachable(), "us"))).toEqual({
      key: "g",
      amount: 100,
    });
  });

  it("says the amount in words with its weight", () => {
    const [cup, , medium, ounces, grams] = portionChoices(banana(), "us");
    expect(amountText(1, medium ?? expect.unreachable())).toBe('1 medium (7" to 7-7/8" long) · 118 g');
    expect(amountText(1.5, cup ?? expect.unreachable())).toBe("1.5 cup, sliced · 225 g");
    expect(amountText(150, grams ?? expect.unreachable())).toBe("150 g");
    expect(amountText(2, ounces ?? expect.unreachable())).toBe("2 oz · 57 g");
    const coffee = portionChoices(db.get(3) ?? expect.unreachable(), "us")[0] ?? expect.unreachable();
    expect(amountText(2, coffee)).toBe("2 × 8 fl oz · 474 g");
  });
});

describe("logging a quick-added food", () => {
  it("counts the nutrients of the amount eaten, as one serving", () => {
    expect(nutrientsFor(banana(), 118)[N.kcal]).toBeCloseTo(105, 0);
    const medium = portionChoices(banana(), "us")[2] ?? expect.unreachable();
    const entry = quickAddEntry(banana(), 1, medium, "2026-11-22", "  Breakfast ");
    expect(entry).toMatchObject({
      date: "2026-11-22",
      recipeId: "food-1",
      title: "Bananas, raw",
      servings: 1,
      missing: 0,
      note: "Breakfast",
      food: { id: 1, amount: '1 medium (7" to 7-7/8" long) · 118 g' },
    });
    expect(entry?.perServing[N.kcal]).toBeCloseTo(105, 0);
  });

  it("refuses an amount that is zero, not a number, or more than anyone eats at once", () => {
    const grams = portionChoices(banana(), "us").find((choice) => choice.key === "g") ?? expect.unreachable();
    expect(quickAddEntry(banana(), 0, grams, "2026-11-22")).toBeNull();
    expect(quickAddEntry(banana(), Number.NaN, grams, "2026-11-22")).toBeNull();
    expect(quickAddEntry(banana(), MAX_QUICK_GRAMS + 1, grams, "2026-11-22")).toBeNull();
    expect(quickAddEntry(banana(), MAX_QUICK_GRAMS, grams, "2026-11-22")).not.toBeNull();
  });

  it("keeps a quick-added food through a save and reload, and drops a damaged food field's meal", () => {
    const medium = portionChoices(banana(), "us")[2] ?? expect.unreachable();
    const entry = { ...(quickAddEntry(banana(), 1, medium, "2026-11-22") ?? expect.unreachable()), id: "meal-1" };
    const saved = (log: unknown[]) => {
      const store = new Map<string, string>();
      persistData({ setItem: (key: string, value: string) => store.set(key, value) }, {
        ...emptyData(),
        log,
      } as AppData);
      return loadData({ getItem: (key: string) => store.get(key) ?? null }).log;
    };
    expect(saved([entry])).toEqual([entry]);
    expect(saved([{ ...entry, food: { id: "1", amount: 5 } }])).toEqual([]);
  });
});

describe("short food names", () => {
  it("keep the part that names the food, for a chip", () => {
    expect(shortFoodName("Beverages, coffee, brewed, breakfast blend")).toBe("Coffee, brewed");
    expect(shortFoodName("Milk, whole, 3.25% milkfat")).toBe("Milk, whole");
    expect(shortFoodName("Bananas, raw")).toBe("Bananas, raw");
    expect(shortFoodName("Oats")).toBe("Oats");
  });
});

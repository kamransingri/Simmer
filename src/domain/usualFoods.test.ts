import { describe, expect, it } from "vitest";
import { dataSummary } from "./backup";
import { N, NUTRIENT_COUNT } from "./nutrition";
import { addLogEntries, emptyData, loadData, persistData, starFood, unstarFood } from "./state";
import type { AppData, LogEntry } from "./types";
import { cleanUsualFoods, MAX_USUAL_FOODS, usualEntry, usualFor } from "./usualFoods";

const perServing = (kcal: number) => {
  const n = new Array<number>(NUTRIENT_COUNT).fill(0);
  n[N.kcal] = kcal;
  return n;
};

const coffee: LogEntry = {
  id: "meal-1",
  date: "2026-11-21",
  recipeId: "food-2",
  title: "Beverages, coffee, brewed",
  servings: 1,
  perServing: perServing(5),
  missing: 0,
  note: "Breakfast",
  food: { id: 2, amount: "1.5 × 8 fl oz · 356 g" },
};

describe("my usual foods", () => {
  it("stars a quick-added food at the amount it was logged, newest first, and finds it again", () => {
    const { data, full } = starFood(emptyData(), coffee);
    expect(full).toBe(false);
    expect(data.usualFoods).toHaveLength(1);
    expect(data.usualFoods[0]).toMatchObject({
      foodId: 2,
      title: "Beverages, coffee, brewed",
      amount: "1.5 × 8 fl oz · 356 g",
      note: "Breakfast",
    });
    expect(usualFor(data, coffee)?.id).toBe(data.usualFoods[0]?.id);
    // The same food at another amount is a different usual food.
    expect(usualFor(data, { food: { id: 2, amount: "8 fl oz · 237 g" } })).toBeNull();
  });

  it("does nothing for a recipe or a food already starred, and stops at the most there can be", () => {
    const recipeMeal = { ...coffee, food: undefined };
    expect(starFood(emptyData(), recipeMeal).data).toEqual(emptyData());
    const once = starFood(emptyData(), coffee).data;
    expect(starFood(once, coffee).data).toBe(once);

    let data: AppData = emptyData();
    for (let i = 0; i < MAX_USUAL_FOODS; i++) {
      data = starFood(data, { ...coffee, food: { id: i, amount: "1 cup" } }).data;
    }
    const result = starFood(data, { ...coffee, food: { id: 999, amount: "1 cup" } });
    expect(result.full).toBe(true);
    expect(result.data.usualFoods).toHaveLength(MAX_USUAL_FOODS);
  });

  it("unstars one", () => {
    const data = starFood(emptyData(), coffee).data;
    expect(unstarFood(data, data.usualFoods[0]?.id ?? "").usualFoods).toEqual([]);
  });

  it("adds a usual food to any day with its saved amount, nutrients and meal label", () => {
    const usual = starFood(emptyData(), coffee).data.usualFoods[0] ?? expect.unreachable();
    const logged = addLogEntries(emptyData(), [usualEntry(usual, "2026-11-22")]).log[0];
    expect(logged).toMatchObject({
      date: "2026-11-22",
      recipeId: "food-2",
      servings: 1,
      note: "Breakfast",
      food: { id: 2, amount: "1.5 × 8 fl oz · 356 g" },
    });
    expect(logged?.perServing[N.kcal]).toBe(5);
  });

  it("keeps them through a save and a reload, drops damaged ones, and counts them in a backup's summary", () => {
    const data = starFood(emptyData(), coffee).data;
    const store = new Map<string, string>();
    persistData({ setItem: (key, value) => store.set(key, value) }, data);
    expect(loadData({ getItem: (key) => store.get(key) ?? null }).usualFoods).toEqual(data.usualFoods);
    expect(cleanUsualFoods([{ id: "x", foodId: "2" }, null, "coffee"])).toEqual([]);
    expect(cleanUsualFoods(undefined)).toEqual([]);
    expect(dataSummary(data)).toBe("1 usual food");
  });
});

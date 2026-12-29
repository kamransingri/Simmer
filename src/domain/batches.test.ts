import { describe, expect, it } from "vitest";
import { batchOf, isMadeEarlier, markCooked, plansToCook } from "./batches";
import { emptyData, loadData, persistData } from "./state";
import type { PlannedMeal } from "./types";

const plan = (id: string, date: string, extra: Partial<PlannedMeal> = {}): PlannedMeal => ({
  id,
  date,
  recipeId: "stew",
  title: "Stew",
  servings: 2,
  meal: "dinner",
  ...extra,
});
const alone = plan("alone", "2026-12-28");
const second = plan("second", "2026-12-30", { batch: "pot" });
const first = plan("first", "2026-12-29", { batch: "pot" });
const plans = [alone, second, first];

describe("meals from one pot", () => {
  it("is cooked for its first meal, and only reheated for the later ones", () => {
    expect(batchOf(plans, second).map((meal) => meal.id)).toEqual(["first", "second"]);
    expect(plans.map((meal) => isMadeEarlier(plans, meal))).toEqual([false, true, false]);
  });

  it("is bought for once, with the servings of all its meals", () => {
    expect(plansToCook(plans, plans).map(({ id, servings }) => [id, servings])).toEqual([
      ["alone", 2],
      ["first", 4],
    ]);
    // Looking only at the later day, the food was bought for the earlier one.
    expect(plansToCook(plans, [second])).toEqual([]);
  });

  it("is cooked on the next day when the first meal is taken off the plan, but not once it was cooked", () => {
    expect(isMadeEarlier([second], second)).toBe(false);
    const { plans: cooked } = markCooked({ ...emptyData(), plans: [second, alone] }, "pot");
    expect(cooked.map((meal) => isMadeEarlier(cooked, meal))).toEqual([true, false]);
  });

  it("is still one pot after a reload, and older plans still load", () => {
    const kept = new Map<string, string>();
    const box = {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    };
    const saved = [alone, { ...second, cooked: true as const }];
    persistData(box, { ...emptyData(), plans: saved });
    expect(loadData(box).plans).toEqual(saved);
  });
});

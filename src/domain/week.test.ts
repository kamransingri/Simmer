import { describe, expect, it } from "vitest";
import { N, NUTRIENT_COUNT } from "./nutrition";
import type { LogEntry } from "./types";
import { calorieSources, lastDays, loggedAverage, niceCeiling } from "./week";

function entry(date: string, servings: number, kcal: number, protein = 0): LogEntry {
  const perServing = new Array<number>(NUTRIENT_COUNT).fill(0);
  perServing[N.kcal] = kcal;
  perServing[N.protein] = protein;
  return { id: `meal-${date}-${kcal}`, date, recipeId: "own-x", title: "X", servings, perServing, missing: 0 };
}

describe("the last 7 days", () => {
  const log = [
    entry("2026-11-07", 1, 500, 20),
    entry("2026-11-07", 2, 300, 10),
    entry("2026-11-05", 1, 900, 40),
    entry("2026-10-30", 1, 2000), // eight days back, so not in the week
    entry("2026-11-08", 1, 2000), // after the last day
  ];

  it("gives every day ending on the chosen one, oldest first, even days with nothing logged", () => {
    const days = lastDays(log, "2026-11-07");
    expect(days.map((day) => day.date)).toEqual([
      "2026-11-01",
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
      "2026-11-07",
    ]);
    expect(days.map((day) => day.meals)).toEqual([0, 0, 0, 0, 1, 0, 2]);
    expect(days[6]?.totals[N.kcal]).toBe(1100);
  });

  it("steps back across the end of a month", () => {
    expect(lastDays([], "2026-11-02")[0]?.date).toBe("2026-10-27");
  });

  it("averages only the days that have meals logged, so a forgotten day does not pull the average down", () => {
    const days = lastDays(log, "2026-11-07");
    expect(loggedAverage(days, N.kcal)).toBe(1000);
    expect(loggedAverage(days, N.protein)).toBe(40);
    expect(loggedAverage(lastDays([], "2026-11-07"), N.kcal)).toBeNull();
  });
});

describe("niceCeiling", () => {
  it("rounds the top of a chart up to a clean number", () => {
    expect(niceCeiling(1840)).toBe(2000);
    expect(niceCeiling(2100)).toBe(2500);
    expect(niceCeiling(2600)).toBe(3000);
    expect(niceCeiling(87)).toBe(100);
    expect(niceCeiling(120)).toBe(150);
    expect(niceCeiling(2000)).toBe(2000);
    expect(niceCeiling(0)).toBe(1);
  });
});

describe("calorieSources", () => {
  it("splits a day's calories into protein, carbs and fat at 4, 4 and 9 a gram, with the rest as other", () => {
    expect(calorieSources({ kcal: 2000, protein: 100, carbs: 250, fat: 60 })).toEqual({
      protein: 400,
      carbs: 1000,
      fat: 540,
      other: 60,
    });
  });

  it("never gives a negative other when the grams add up to more than the total", () => {
    expect(calorieSources({ kcal: 500, protein: 50, carbs: 50, fat: 20 }).other).toBe(0);
  });
});

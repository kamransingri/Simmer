import { describe, expect, it } from "vitest";
import { goalProgress, hasGoals, parseGoal, progressSummary, remainingText } from "./goals";
import { present } from "./testSupport";

const totals = [1450, 112, 180, 60, 0, 0, 0, 0, 0, 0, 0, 0];

describe("parseGoal", () => {
  it("reads a whole number in range, a blank box as no goal, and refuses anything else", () => {
    expect(parseGoal("protein", "150")).toBe(150);
    expect(parseGoal("protein", "149.6")).toBe(150);
    expect(parseGoal("kcal", "  ")).toBeNull();
    expect(parseGoal("kcal", "20")).toBeUndefined();
    expect(parseGoal("fat", "lots")).toBeUndefined();
    expect(parseGoal("carbs", "-5")).toBeUndefined();
  });
});

describe("goal progress", () => {
  it("covers only the goals that are set", () => {
    const progress = goalProgress(totals, { kcal: 2200, protein: 150 });
    expect(progress.map((entry) => [entry.key, Math.round(entry.amount), entry.goal])).toEqual([
      ["kcal", 1450, 2200],
      ["protein", 112, 150],
    ]);
    expect(goalProgress(totals, {})).toEqual([]);
    expect(hasGoals({})).toBe(false);
    expect(hasGoals({ fat: 70 })).toBe(true);
  });

  it("says how much is left, that a goal is reached, or how far over it is", () => {
    const [kcal, protein, fat] = goalProgress(totals, { kcal: 1450, protein: 150, fat: 50 });
    expect(remainingText(present(kcal))).toBe("Goal reached");
    expect(remainingText(present(protein))).toBe("38 g to go");
    expect(remainingText(present(fat))).toBe("10 g over");
  });

  it("sums up the day in a short line for the message after logging a meal", () => {
    expect(progressSummary(totals, { kcal: 2200, protein: 150 })).toBe("1450 of 2200 kcal, 112 of 150 g protein");
    expect(progressSummary(totals, {})).toBe("");
  });
});

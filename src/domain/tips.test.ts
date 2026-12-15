import { describe, expect, it } from "vitest";
import { emptyData, saveRecipe } from "./state";
import { isFreshStart, TIPS } from "./tips";
import type { Recipe } from "./types";

const soup: Recipe = {
  id: "user-1",
  title: "Soup",
  servings: 2,
  ingredients: [{ name: "carrot", qty: 2, unit: "", note: "" }],
  steps: ["Cook it."],
  source: "own",
};

describe("first-time tips", () => {
  it("count as a fresh start only when nothing is saved", () => {
    expect(isFreshStart(emptyData())).toBe(true);
    expect(isFreshStart(saveRecipe(emptyData(), soup))).toBe(false);
  });

  it("are a few short ones, each with somewhere to point", () => {
    expect(TIPS.length).toBeGreaterThanOrEqual(3);
    expect(TIPS.length).toBeLessThanOrEqual(4);
    for (const tip of TIPS) {
      expect(tip.text.length).toBeLessThanOrEqual(80);
      expect(tip.targets.length).toBeGreaterThan(0);
    }
  });
});

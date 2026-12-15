import { describe, expect, it } from "vitest";
import { FOOD_NAMES, foodSuggestions, lastItem, withChosenFood } from "./suggestions";

const labels = (text: string, names?: string[]) => foodSuggestions(text, names).map((suggestion) => suggestion.label);

describe("food suggestions", () => {
  const names = ["garlic", "garlic powder", "ginger", "green beans", "red bell pepper", "bell pepper", "eggs"];

  it("offers names that start with what was typed first, then names with a word that does, shortest first", () => {
    expect(labels("gar", names)).toEqual(["garlic", "garlic powder"]);
    expect(labels("pe", names)).toEqual(["bell pepper", "red bell pepper"]);
  });

  it("offers close spellings when no name starts with what was typed", () => {
    expect(labels("gralic", names)).toEqual(["garlic", "garlic powder"]);
    expect(labels("brocoli")).toContain("broccoli");
  });

  it("waits for two letters, and stops once the name is typed in full", () => {
    expect(labels("g", names)).toEqual([]);
    expect(labels("ginger", names)).toEqual([]);
  });

  it("looks only at the food being typed in a comma list, after any amount", () => {
    expect(labels("chicken 500 g, 2 eg", names)).toEqual(["eggs"]);
    expect(lastItem("chicken, 2 eg")).toEqual({ before: "chicken,", amount: "2 ", food: "eg" });
  });

  it("puts the chosen food in place of what was typed, keeping the rest", () => {
    expect(withChosenFood("chicken, 2 eg", "eggs")).toBe("chicken, 2 eggs");
    expect(withChosenFood("gar", "garlic")).toBe("garlic");
  });

  it("uses the app's common foods, each once, preferring the plural", () => {
    expect(FOOD_NAMES).toContain("eggs");
    expect(FOOD_NAMES).not.toContain("egg");
    expect(FOOD_NAMES).toContain("eggplant");
    expect(FOOD_NAMES).not.toContain("egg plant");
    expect(new Set(FOOD_NAMES).size).toBe(FOOD_NAMES.length);
    expect(labels("mushr")).toContain("mushrooms");
  });
});

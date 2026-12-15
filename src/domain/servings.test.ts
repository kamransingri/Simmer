import { describe, expect, it } from "vitest";
import { PLACEHOLDER_SERVINGS, servingsKnown, withoutServings, withServings } from "./servings";
import { ingredient, makeRecipe } from "./testSupport";

describe("servings that are stated or not", () => {
  const recipe = makeRecipe("Soup", [ingredient("water")], { servings: 6 });

  it("treats servings as stated unless the recipe is marked as not stating them", () => {
    expect(servingsKnown(recipe)).toBe(true);
    expect(servingsKnown({ ...recipe, servingsAssumed: true })).toBe(false);
  });

  it("states the servings at the number given, whatever was there before", () => {
    const unstated = { ...recipe, servings: 4, servingsAssumed: true };
    const stated = withServings(unstated, 8);
    expect(stated.servings).toBe(8);
    expect(servingsKnown(stated)).toBe(true);
    expect("servingsAssumed" in stated).toBe(false);
  });

  it("marks servings as not stated while keeping a placeholder number in the data", () => {
    const unstated = withoutServings(recipe);
    expect(servingsKnown(unstated)).toBe(false);
    expect(unstated.servings).toBe(PLACEHOLDER_SERVINGS);
  });

  it("keeps the number a recipe already holds when it is already marked as not stated", () => {
    const again = withoutServings({ ...recipe, servings: 5, servingsAssumed: true });
    expect(again.servings).toBe(5);
    expect(servingsKnown(again)).toBe(false);
  });
});

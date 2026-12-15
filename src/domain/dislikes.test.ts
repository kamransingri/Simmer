import { describe, expect, it } from "vitest";
import { cleanDislike, dislikedIn } from "./dislikes";
import { ingredient } from "./testSupport";

describe("cleanDislike", () => {
  it("tidies what was typed, and refuses an empty or very long name", () => {
    expect(cleanDislike("  Mushrooms! ")).toBe("mushrooms");
    expect(cleanDislike("Crème fraîche")).toBe("creme fraiche");
    expect(cleanDislike(" , ")).toBeNull();
    expect(cleanDislike("x".repeat(41))).toBeNull();
  });
});

describe("dislikedIn", () => {
  const ingredients = ["button mushrooms", "cream of celery soup", "coconut milk", "cherries"].map((name) =>
    ingredient(name),
  );

  it("finds a disliked food by whole word, singular or plural", () => {
    expect(dislikedIn(ingredients, ["mushroom"])).toEqual(["mushroom"]);
    expect(dislikedIn(ingredients, ["mushrooms"])).toEqual(["mushrooms"]);
    expect(dislikedIn(ingredients, ["cherry"])).toEqual(["cherry"]);
    expect(dislikedIn(ingredients, ["celery"])).toEqual(["celery"]);
  });

  it("does not find a food inside a longer word", () => {
    expect(dislikedIn(ingredients, ["nut", "cream cheese"])).toEqual([]);
  });
});

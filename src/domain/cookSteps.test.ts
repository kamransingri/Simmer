import { describe, expect, it } from "vitest";
import { countdownText, durationText, ingredientsInStep, stepTimers } from "./cookSteps";
import { ingredient } from "./testSupport";

const times = (step: string) => stepTimers(step).map(({ seconds, upToSeconds }) => [seconds, upToSeconds]);

describe("finding the times a step gives", () => {
  it("reads minutes, hours and seconds, written as numbers or words", () => {
    expect(times("Simmer for 20 minutes.")).toEqual([[1200, null]]);
    expect(times("Bake for 1 hour.")).toEqual([[3600, null]]);
    expect(times("Whisk for 30 seconds")).toEqual([[30, null]]);
    expect(times("Leave for ten mins")).toEqual([[600, null]]);
    expect(times("Rest for a minute, then serve.")).toEqual([[60, null]]);
    expect(times("Roast for half an hour.")).toEqual([[1800, null]]);
    expect(times("Braise for 1½ hours.")).toEqual([[5400, null]]);
    expect(times("Braise for 1 1/2 hrs.")).toEqual([[5400, null]]);
  });

  it("times the shorter end of a range and keeps the longer end", () => {
    expect(times("Bake 30-35 minutes until golden.")).toEqual([[1800, 2100]]);
    expect(times("Cook for 8 to 10 mins.")).toEqual([[480, 600]]);
    expect(times("Rest 1–2 hours.")).toEqual([[3600, 7200]]);
  });

  it("adds minutes written after hours", () => {
    expect(times("Slow cook for 1 hour 15 minutes.")).toEqual([[4500, null]]);
    expect(times("Roast for 2 hours and 30 minutes.")).toEqual([[9000, null]]);
  });

  it("finds each time in a step that gives several", () => {
    expect(times("Fry the onion for 5 minutes, then add the rice and cook for 15 minutes.")).toEqual([
      [300, null],
      [900, null],
    ]);
  });

  it("guesses nothing: vague times, repeats and things that only look like times are left out", () => {
    expect(times("Cook for a few minutes until soft.")).toEqual([]);
    expect(times("Stir every 5 minutes.")).toEqual([]);
    expect(times("Preheat the oven to 180C and use a 20 cm tin.")).toEqual([]);
    expect(times("Add 2 tbsp of oil.")).toEqual([]);
    expect(times("Wrap the cake a second time.")).toEqual([]);
  });

  it("names a timer from the step's own words for what it is timing", () => {
    expect(stepTimers("Simmer the sauce for 20 minutes.")[0]?.label).toBe("simmer the sauce");
    expect(stepTimers("Add the rice and cook for about 15 minutes.")[0]?.label).toBe("cook");
    expect(stepTimers("Add the oil and fry the onions over a medium heat for 10 minutes.")[0]?.label).toBe(
      "fry the onions over a medium heat",
    );
    const [onion, rice] = stepTimers("Fry the onion for 5 minutes, then add the rice and cook for 15 minutes.");
    expect(onion?.label).toBe("fry the onion");
    expect(rice?.label).toBe("cook");
    expect(stepTimers("After 10 minutes, turn the chicken over.")[0]?.label).toBe("turn the chicken");
    expect(stepTimers("Bake 30-35 minutes until golden.")[0]?.text).toBe("30-35 minutes");
    expect(stepTimers("Cook until the onion is soft, about 3 minutes.")[0]?.label).toBe("cook until the onion is soft");
    const [loaf, muffins] = stepTimers(
      "Bake at 350 °F (175°C) for about 50 minutes in loaf pans, or about 25 minutes for muffins.",
    );
    expect(loaf?.label).toBe("bake at 350 °F");
    expect(muffins?.label).not.toBe("or");
    expect(muffins?.label).not.toContain("(");
  });
});

describe("saying a length of time", () => {
  it("as words, and as a countdown", () => {
    expect(durationText(1200)).toBe("20 minutes");
    expect(durationText(4500)).toBe("1 hour 15 minutes");
    expect(durationText(30)).toBe("30 seconds");
    expect(countdownText(872)).toBe("14:32");
    expect(countdownText(3909)).toBe("1:05:09");
    expect(countdownText(-4)).toBe("0:00");
  });
});

describe("the ingredients a step uses", () => {
  const ingredients = [
    ingredient("olive oil", 2, "tbsp"),
    ingredient("chicken thighs", 4),
    ingredient("red onion", 1),
    ingredient("fresh basil", 10, "g"),
  ];
  const names = (step: string) => ingredientsInStep(step, ingredients).map((item) => item.name);

  it("finds an ingredient by its food words", () => {
    expect(names("Heat the oil in a large pan.")).toEqual(["olive oil"]);
    expect(names("Add the chicken and brown on both sides.")).toEqual(["chicken thighs"]);
    expect(names("Fry the onions until soft, then tear in the basil.")).toEqual(["red onion", "fresh basil"]);
  });

  it("lets a whole name use up its words, so olive oil does not bring in olives", () => {
    const withOlives = [...ingredients, ingredient("black olives", 100, "g")];
    expect(ingredientsInStep("Add a little more olive oil.", withOlives).map((item) => item.name)).toEqual([
      "olive oil",
    ]);
    expect(ingredientsInStep("Scatter over the olives.", withOlives).map((item) => item.name)).toEqual([
      "black olives",
    ]);
  });

  it("does not count a describing word on its own", () => {
    expect(names("Add the red wine and fresh thyme.")).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { scaleStepHtml } from "./stepScaling";
import type { Ingredient } from "./types";

const ingredients: Ingredient[] = [
  { name: "Spaghetti", qty: 350, unit: "g", note: "" },
  { name: "Eggs", qty: 3, unit: "", note: "large" },
  { name: "Garlic Clove", qty: 2, unit: "", note: "" },
  { name: "Butter", qty: 50, unit: "g", note: "" },
];

const text = (html: string) => html.replace(/<\/?mark[^>]*>/g, "");

describe("scaleStepHtml", () => {
  it("scales a weight written next to its unit", () => {
    expect(text(scaleStepHtml("Cook 350g spaghetti for 10 minutes.", 2, ingredients))).toBe(
      "Cook 700g spaghetti for 10 minutes.",
    );
  });

  it("scales a count that names an ingredient", () => {
    expect(text(scaleStepHtml("Beat the 3 large eggs in a bowl.", 0.5, ingredients))).toBe(
      "Beat the 1 ½ large eggs in a bowl.",
    );
  });

  it("leaves times and temperatures alone", () => {
    const step = "Bake at 350°F for 12 minutes, then rest 5 min.";
    expect(scaleStepHtml(step, 2, ingredients)).toBe(step);
  });

  it("scales both ends of a range and keeps cloves plural", () => {
    expect(text(scaleStepHtml("Add 1-2 tbsp butter and 1 clove garlic.", 2, ingredients))).toBe(
      "Add 2-4 tbsp butter and 2 cloves garlic.",
    );
  });

  it("scales a count a few words before the ingredient", () => {
    expect(text(scaleStepHtml("Squash 2 peeled plump garlic cloves.", 2, ingredients))).toBe(
      "Squash 4 peeled plump garlic cloves.",
    );
  });

  it("scales a common food named in the step even when it is not in the ingredient list", () => {
    const withoutGarlic = ingredients.filter((ingredient) => ingredient.name !== "Garlic Clove");
    expect(text(scaleStepHtml("Squash 2 peeled plump garlic cloves.", 2, withoutGarlic))).toBe(
      "Squash 4 peeled plump garlic cloves.",
    );
  });

  it("leaves an unreadable amount unchanged and marks it for checking", () => {
    const html = scaleStepHtml("Cut into 8 wedges and add 1 more tablespoon.", 2, ingredients);
    expect(html).toContain('<span class="unsure-amt"');
    expect(html.replace(/<[^>]+>/g, "")).toBe("Cut into 8 wedges and add 1 more tablespoon.");
  });

  it("does not flag step numbers, people, pan sizes, oven temperatures or extra minutes", () => {
    const step =
      "See step 2. Serves 4 people. Use a 20 x 30cm tin or a 9x13 dish. Preheat to 180 C, or 350 F. Cook 5 more minutes.";
    expect(scaleStepHtml(step, 2, ingredients)).toBe(step);
  });

  it("flags a count of pieces instead of silently leaving it", () => {
    const html = scaleStepHtml("Divide the dough into 12 equal portions.", 2, ingredients);
    expect(html).toContain('<span class="unsure-amt"');
  });

  it("does not scale amounts that are per item or at a time, but flags them", () => {
    for (const step of ["Add the butter, 2 tbsp at a time.", "Roll into portions of 170g each."]) {
      const html = scaleStepHtml(step, 2, ingredients);
      expect(html).toContain('<span class="unsure-amt"');
      expect(html).not.toContain("<mark");
      expect(html.replace(/<[^>]+>/g, "")).toBe(step);
    }
  });

  it("does not scale a step that gives amounts for a different number of servings", () => {
    const step = "Add 1 tsp sugar (2 tsp for 4 servings).";
    const html = scaleStepHtml(step, 2, ingredients);
    expect(html).not.toContain("<mark");
    expect(html.replace(/<[^>]+>/g, "")).toBe(step);
  });

  it("does not half-scale an amount that has an alternate measurement", () => {
    for (const step of ["Add 650ml/11fl oz water.", "Add 1 cup (240 ml) of stock."]) {
      const html = scaleStepHtml(step, 2, ingredients);
      expect(html.replace(/<[^>]+>/g, "")).toBe(step);
      expect(html).not.toContain("<mark");
    }
  });

  it("reads '2 and 1/2' as one amount", () => {
    expect(text(scaleStepHtml("Whisk with 2 and 1/2 tablespoons of water.", 2, ingredients))).toBe(
      "Whisk with 5 tablespoons of water.",
    );
  });

  it("does not scale amounts handed out piece by piece", () => {
    const steps = [
      "Shape 2 tbsp balls and bake.",
      "Place 1/2 cup of filling on one circle.",
      "Sandwich: 445 calories, 48g fat.",
      "Spoon into six 300ml ramekins.",
      "Use small (about 400ml) moulds.",
    ];
    for (const step of steps) {
      const html = scaleStepHtml(step, 2, ingredients);
      expect(html).not.toContain("<mark");
      expect(html.replace(/<[^>]+>/g, "")).toBe(step);
    }
  });

  it("does not read a number stuck to a look-alike fraction slash", () => {
    const step = "Add 1⁄4 cup water.";
    expect(scaleStepHtml(step, 2, ingredients)).toBe(step);
  });

  it("keeps size words like heaping with the unit", () => {
    expect(text(scaleStepHtml("Add 1 heaping tbsp butter.", 2, ingredients))).toBe("Add 2 heaping tbsp butter.");
  });

  it("scales a range written with the word to", () => {
    expect(text(scaleStepHtml("Add 1 to 2 tbsp butter.", 2, ingredients))).toBe("Add 2-4 tbsp butter.");
  });

  it("marks what it changed", () => {
    expect(scaleStepHtml("Add 50g butter.", 2, ingredients)).toBe('Add <mark class="scaled-amt">100g</mark> butter.');
  });

  it("returns the step unchanged, with HTML escaped, when nothing is scaled", () => {
    expect(scaleStepHtml("Stir <gently> & serve.", 1, ingredients)).toBe("Stir &lt;gently&gt; &amp; serve.");
  });

  it("escapes HTML in scaled steps too", () => {
    expect(scaleStepHtml("Add 50g butter <now>.", 2, ingredients)).toBe(
      'Add <mark class="scaled-amt">100g</mark> butter &lt;now&gt;.',
    );
  });
});

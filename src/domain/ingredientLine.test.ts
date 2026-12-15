import { describe, expect, it } from "vitest";
import { parseIngredientLine } from "./ingredientLine";

describe("parseIngredientLine", () => {
  it("splits amount, unit, name and preparation", () => {
    expect(parseIngredientLine("1 1/2 cups all-purpose flour, sifted")).toEqual({
      name: "all-purpose flour",
      qty: 1.5,
      unit: "cup",
      note: "sifted",
    });
  });

  it("reads a count with no unit", () => {
    expect(parseIngredientLine("2 ripe avocados")).toEqual({ name: "ripe avocados", qty: 2, unit: "", note: "" });
  });

  it("keeps a trailing note after the comma", () => {
    expect(parseIngredientLine("1/4 teaspoon salt, plus more to taste")).toEqual({
      name: "salt",
      qty: 0.25,
      unit: "tsp",
      note: "plus more to taste",
    });
  });

  it("turns a packaged item into a weight so nutrition can use it", () => {
    const parsed = parseIngredientLine("1 (14.5 ounce) can diced tomatoes");
    expect(parsed.name).toBe("diced tomatoes");
    expect(parsed.qty).toBeCloseTo(14.5);
    expect(parsed.unit).toBe("oz");
    expect(parsed.note).toContain("1 package");
  });

  it("multiplies the package size by the number of packages", () => {
    const parsed = parseIngredientLine("2 (15 ounce) cans black beans, drained");
    expect(parsed.qty).toBe(30);
    expect(parsed.name).toBe("black beans");
    expect(parsed.note).toContain("drained");
  });

  it("uses the middle of a range and says what the site wrote", () => {
    const parsed = parseIngredientLine("2-4 tablespoons minced red onion or thinly sliced green onion");
    expect(parsed.qty).toBe(3);
    expect(parsed.unit).toBe("tbsp");
    expect(parsed.name).toBe("minced red onion or thinly sliced green onion");
    expect(parsed.note).toContain("2-4 as written");
  });

  it("moves a bracketed alternate measure into the note", () => {
    expect(parseIngredientLine("1 cup (200 g) sugar")).toEqual({ name: "sugar", qty: 1, unit: "cup", note: "200 g" });
  });

  it("drops an alternate measure after a slash", () => {
    expect(parseIngredientLine("400g/14oz plain flour")).toEqual({
      name: "plain flour",
      qty: 400,
      unit: "g",
      note: "",
    });
  });

  it("reads a pinch written in words", () => {
    expect(parseIngredientLine("A pinch of salt")).toEqual({ name: "salt", qty: 1, unit: "pinch", note: "" });
  });

  it("keeps a line with no amount but marks it as having none", () => {
    expect(parseIngredientLine("Salt and pepper, to taste")).toEqual({
      name: "Salt and pepper",
      qty: 0,
      unit: "",
      note: "to taste",
    });
    expect(parseIngredientLine("Kosher salt").qty).toBe(0);
  });
});

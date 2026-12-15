import { describe, expect, it } from "vitest";
import {
  formatStock,
  formatStockAmount,
  pantryEntriesFrom,
  parsePantryEntry,
  readAmount,
  splitPantryInput,
  stockGrams,
  stockKey,
} from "./stock";
import { tinyFoodDb } from "./testSupport";

describe("parsePantryEntry", () => {
  it("reads an amount after the name, before the name, or not at all", () => {
    expect(parsePantryEntry("chicken 500 g")).toEqual({ name: "chicken", qty: 500, unit: "g" });
    expect(parsePantryEntry("500g chicken")).toEqual({ name: "chicken", qty: 500, unit: "g" });
    expect(parsePantryEntry("2 eggs")).toEqual({ name: "eggs", qty: 2, unit: "" });
    expect(parsePantryEntry("eggs 12")).toEqual({ name: "eggs", qty: 12, unit: "" });
    expect(parsePantryEntry("garlic")).toEqual({ name: "garlic" });
  });

  it("reads fractions, decimals and spelled-out units", () => {
    expect(parsePantryEntry("flour 1 1/2 cups")).toEqual({ name: "flour", qty: 1.5, unit: "cup" });
    expect(parsePantryEntry("rice 2.5 kg")).toEqual({ name: "rice", qty: 2.5, unit: "kg" });
    expect(parsePantryEntry("milk 1 litre")).toEqual({ name: "milk", qty: 1, unit: "l" });
  });

  it("keeps a multi-word name together", () => {
    expect(parsePantryEntry("olive oil 500 ml")).toEqual({ name: "olive oil", qty: 500, unit: "ml" });
    expect(parsePantryEntry("2 cups brown rice")).toEqual({ name: "brown rice", qty: 2, unit: "cup" });
  });

  it("treats a word that is not a unit as part of the name, and ignores blanks", () => {
    expect(parsePantryEntry("   ")).toBeNull();
    expect(parsePantryEntry("- tomatoes")).toEqual({ name: "tomatoes" });
  });
});

describe("splitPantryInput", () => {
  it("splits on commas, semicolons and new lines, keeping amounts, and drops blanks and repeats", () => {
    expect(splitPantryInput("chicken 500 g, Pasta;garlic\n  \nchicken, - rice")).toEqual([
      { name: "chicken", qty: 500, unit: "g" },
      { name: "Pasta" },
      { name: "garlic" },
      { name: "rice" },
    ]);
  });
});

describe("showing an amount", () => {
  it("writes an item the way it is typed, with its amount when it has one", () => {
    expect(formatStock({ name: "chicken", qty: 500, unit: "g" })).toBe("chicken 500 g");
    expect(formatStock({ name: "flour", qty: 1.5, unit: "cup" })).toBe("flour 1 ½ cup");
    expect(formatStock({ name: "garlic" })).toBe("garlic");
    expect(formatStockAmount({ name: "eggs", qty: 12, unit: "" })).toBe("12");
    expect(formatStockAmount({ name: "garlic" })).toBe("");
  });

  it("keeps small metric amounts precise, so a small change is visible", () => {
    expect(formatStockAmount({ name: "rice", qty: 0.95, unit: "kg" })).toBe("0.95 kg");
    expect(formatStockAmount({ name: "oil", qty: 12.5, unit: "ml" })).toBe("12.5 ml");
    expect(formatStockAmount({ name: "flour", qty: 1250, unit: "g" })).toBe("1250 g");
  });

  it("compares names ignoring capitals and spacing", () => {
    expect(stockKey("  Olive   Oil ")).toBe("olive oil");
  });
});

describe("stockGrams", () => {
  const db = tinyFoodDb();

  it("converts an amount to grams using the nutrition data", () => {
    expect(stockGrams({ name: "spaghetti", qty: 2, unit: "cup" }, db)).toBeCloseTo(210);
    expect(stockGrams({ name: "spaghetti", qty: 0.5, unit: "kg" }, db)).toBe(500);
    expect(stockGrams({ name: "eggs", qty: 3, unit: "" }, db)).toBe(150);
  });

  it("says nothing when no amount is kept or the food is unknown", () => {
    expect(stockGrams({ name: "spaghetti" }, db)).toBeNull();
    expect(stockGrams({ name: "unobtainium", qty: 5, unit: "g" }, db)).toBeNull();
  });
});

describe("the add form: a food, then an optional amount and unit", () => {
  it("adds the food with the amount and unit from their own boxes", () => {
    expect(pantryEntriesFrom("chicken", "500", "g")).toEqual([{ name: "chicken", qty: 500, unit: "g" }]);
    expect(pantryEntriesFrom(" Eggs ", "12", "")).toEqual([{ name: "Eggs", qty: 12, unit: "" }]);
    expect(pantryEntriesFrom("milk", "1.5", "l")).toEqual([{ name: "milk", qty: 1.5, unit: "l" }]);
  });

  it("keeps no amount when the amount box is empty, so the food counts as enough for any recipe", () => {
    expect(pantryEntriesFrom("garlic", "", "g")).toEqual([{ name: "garlic" }]);
    expect(pantryEntriesFrom("garlic", "   ", "")).toEqual([{ name: "garlic" }]);
  });

  it("still reads an amount typed with the food, or several foods, when the amount box is empty", () => {
    expect(pantryEntriesFrom("chicken 500 g", "", "")).toEqual([{ name: "chicken", qty: 500, unit: "g" }]);
    expect(pantryEntriesFrom("garlic, onion", "", "")).toEqual([{ name: "garlic" }, { name: "onion" }]);
  });

  it("lets the amount box win over an amount typed with the food", () => {
    expect(pantryEntriesFrom("chicken 500 g", "2", "lb")).toEqual([{ name: "chicken", qty: 2, unit: "lb" }]);
  });

  it("refuses an amount that is not a number above 0, and an unknown unit", () => {
    for (const bad of ["0", "-2", "abc", "1e9"]) {
      expect(pantryEntriesFrom("rice", bad, "g")).toEqual({ error: "Enter an amount above 0, or leave it empty." });
    }
    expect(pantryEntriesFrom("rice", "2", "bucket")).toEqual({ error: "Pick a unit from the list." });
  });

  it("adds nothing for an empty food box", () => {
    expect(pantryEntriesFrom("  ", "", "")).toEqual([]);
    expect(pantryEntriesFrom("", "3", "")).toEqual([]);
  });

  it("reads an amount on its own, for changing one in its row", () => {
    expect(readAmount("", "g")).toBeNull();
    expect(readAmount("250", "ml")).toEqual({ qty: 250, unit: "ml" });
  });
});

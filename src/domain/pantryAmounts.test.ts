import { describe, expect, it } from "vitest";
import { planUseUp, planUseUpForServings, rankByPantry } from "./pantry";
import { ingredient, makeRecipe, present, tinyFoodDb } from "./testSupport";
import type { PantryItem } from "./types";

const db = tinyFoodDb();

describe("comparing amounts", () => {
  const options = { assumeBasics: true, query: "", foods: db };
  const carbonara = makeRecipe("Carbonara", [ingredient("spaghetti", 400, "g"), ingredient("eggs", 3, "", "large")]);
  const rank = (stock: PantryItem[]) => present(rankByPantry([carbonara], stock, options)[0], "match");

  it("counts an ingredient as enough when the pantry holds the amount, in any unit", () => {
    expect(
      rank([
        { name: "pasta", qty: 1, unit: "kg" },
        { name: "eggs", qty: 6, unit: "" },
      ]).short,
    ).toEqual([]);
    // 4 cups of pasta is about 420 g, which covers 400 g
    expect(rank([{ name: "pasta", qty: 4, unit: "cup" }, { name: "eggs" }]).short).toEqual([]);
  });

  it("counts an ingredient as short, and says how much is held in the recipe's own unit", () => {
    const match = rank([
      { name: "pasta", qty: 200, unit: "g" },
      { name: "eggs", qty: 2, unit: "" },
    ]);
    expect(match.missing).toEqual([]);
    expect(match.short.map((entry) => entry.ingredient.name)).toEqual(["spaghetti", "eggs"]);
    expect(match.short[0]?.haveQty).toBeCloseTo(200);
    expect(match.short[1]?.haveQty).toBeCloseTo(2);
    expect(match.have).toBe(0);
  });

  it("converts the held amount into the recipe's unit when the units differ", () => {
    const match = rank([{ name: "pasta", qty: 1, unit: "cup" }, { name: "eggs" }]);
    expect(match.short[0]?.haveQty).toBeCloseTo(105); // a cup of pasta is 105 g
  });

  it("assumes enough when no amount is kept, when it cannot be converted, or when there is no nutrition data", () => {
    expect(rank([{ name: "pasta" }, { name: "eggs" }]).short).toEqual([]);
    // a food the nutrition data does not know, in a different unit from the recipe, cannot be converted
    const odd = makeRecipe("Odd", [ingredient("unobtainium", 10, "g")]);
    expect(rankByPantry([odd], [{ name: "unobtainium", qty: 1, unit: "cup" }], options)[0]?.short).toEqual([]);
    // no nutrition data yet, and different units
    const noData = rankByPantry([carbonara], [{ name: "pasta", qty: 1, unit: "cup" }, { name: "eggs" }], {
      assumeBasics: true,
      query: "",
    });
    expect(noData[0]?.short).toEqual([]);
  });

  it("compares directly when the pantry uses the recipe's own unit, even for unknown foods or without nutrition data", () => {
    const odd = makeRecipe("Odd", [ingredient("unobtainium", 10, "g")]);
    expect(rankByPantry([odd], [{ name: "unobtainium", qty: 5, unit: "g" }], options)[0]?.short).toHaveLength(1);
    expect(rankByPantry([odd], [{ name: "unobtainium", qty: 50, unit: "g" }], options)[0]?.short).toEqual([]);
    const noData = rankByPantry([carbonara], [{ name: "pasta", qty: 100, unit: "g" }, { name: "eggs" }], {
      assumeBasics: true,
      query: "",
    });
    expect(noData[0]?.short[0]?.haveQty).toBe(100);
  });

  it("compares counts directly, whatever size the eggs are", () => {
    const three = makeRecipe("Three eggs", [ingredient("eggs", 3, "", "large")]);
    expect(rankByPantry([three], [{ name: "eggs", qty: 2, unit: "" }], options)[0]?.short[0]?.haveQty).toBe(2);
    expect(rankByPantry([three], [{ name: "eggs", qty: 3, unit: "" }], options)[0]?.short).toEqual([]);
  });

  it("adds up several pantry items that are the same food", () => {
    const enough = rank([
      { name: "pasta", qty: 250, unit: "g" },
      { name: "spaghetti", qty: 200, unit: "g" },
      { name: "eggs" },
    ]);
    expect(enough.short).toEqual([]);
    const notEnough = rank([
      { name: "pasta", qty: 150, unit: "g" },
      { name: "spaghetti", qty: 100, unit: "g" },
      { name: "eggs" },
    ]);
    expect(notEnough.short).toHaveLength(1);
  });

  it("ranks a recipe with enough ahead of one that is short", () => {
    const plenty = makeRecipe("Plenty", [ingredient("spaghetti", 100, "g")]);
    const little = makeRecipe("Little", [ingredient("spaghetti", 900, "g")]);
    const ranked = rankByPantry([little, plenty], [{ name: "pasta", qty: 300, unit: "g" }], options);
    expect(ranked.map((match) => match.recipe.title)).toEqual(["Plenty", "Little"]);
  });

  it("does not count an ingredient with no amount in the recipe as short", () => {
    const loose = makeRecipe("Loose", [ingredient("spaghetti", 0, "", "some")]);
    expect(rankByPantry([loose], [{ name: "pasta", qty: 5, unit: "g" }], options)[0]?.short).toEqual([]);
  });
});

describe("eating servings", () => {
  // written for 4 servings
  const stew = makeRecipe("Stew", [ingredient("spaghetti", 400, "g"), ingredient("eggs", 4, "")], { servings: 4 });
  const stock: PantryItem[] = [
    { name: "pasta", qty: 1, unit: "kg" },
    { name: "eggs", qty: 12, unit: "" },
  ];

  it("takes out only the share that was eaten", () => {
    const one = planUseUpForServings(stew, 1, stock, db);
    expect(one.changes.find((change) => change.name === "pasta")?.after?.qty).toBe(0.9);
    expect(one.changes.find((change) => change.name === "eggs")?.after?.qty).toBe(11);
    const two = planUseUpForServings(stew, 2, stock, db);
    expect(two.changes.find((change) => change.name === "pasta")?.after?.qty).toBe(0.8);
    expect(two.changes.find((change) => change.name === "eggs")?.after?.qty).toBe(10);
  });

  it("takes out the whole recipe when all of its servings are eaten, and more for extra servings", () => {
    expect(planUseUpForServings(stew, 4, stock, db).changes.find((c) => c.name === "eggs")?.after?.qty).toBe(8);
    expect(planUseUpForServings(stew, 8, stock, db).changes.find((c) => c.name === "eggs")?.after?.qty).toBe(4);
  });

  it("allows a part of a serving", () => {
    expect(planUseUpForServings(stew, 0.5, stock, db).changes.find((c) => c.name === "eggs")?.after?.qty).toBe(11.5);
  });
});

describe("using up pantry amounts", () => {
  const carbonara = makeRecipe("Carbonara", [
    ingredient("spaghetti", 400, "g"),
    ingredient("eggs", 3, "", "large"),
    ingredient("salt", 1, "tsp"),
  ]);
  const stock: PantryItem[] = [
    { name: "pasta", qty: 1, unit: "kg" },
    { name: "eggs", qty: 12, unit: "" },
  ];

  it("takes the amounts the recipe uses out of the matching pantry items", () => {
    const plan = planUseUp(carbonara, 1, stock, db);
    expect(plan.changes.find((change) => change.name === "pasta")?.after).toEqual({
      name: "pasta",
      qty: 0.6,
      unit: "kg",
    });
    expect(plan.changes.find((change) => change.name === "eggs")?.after).toEqual({ name: "eggs", qty: 9, unit: "" });
    expect(plan.changes.every((change) => !change.hadLess)).toBe(true);
  });

  it("scales what is used with the amount being cooked", () => {
    const plan = planUseUp(carbonara, 2, stock, db);
    expect(plan.changes.find((change) => change.name === "pasta")?.after?.qty).toBe(0.2);
    expect(plan.changes.find((change) => change.name === "eggs")?.after?.qty).toBe(6);
  });

  it("uses an item up when the recipe needs all of it or more, and says it had less", () => {
    const [change] = planUseUp(carbonara, 1, [{ name: "pasta", qty: 300, unit: "g" }], db).changes;
    expect(change?.after).toBeNull();
    expect(change?.hadLess).toBe(true);
  });

  it("leaves items with no amount alone and says so, and ignores foods the pantry does not hold", () => {
    const plan = planUseUp(carbonara, 1, [{ name: "salt" }, { name: "rice", qty: 1, unit: "kg" }], db);
    expect(plan.changes).toEqual([]);
    expect(plan.notChanged).toEqual([{ name: "salt", reason: "no amount is kept for it" }]);
  });

  it("subtracts exactly when the pantry uses the recipe's own unit, with no conversion", () => {
    const eggs = makeRecipe("Eggs", [ingredient("eggs", 4, "", "large")]);
    const [change] = planUseUp(eggs, 1, [{ name: "eggs", qty: 12, unit: "" }], db).changes;
    expect(change?.after?.qty).toBe(8);
    const odd = makeRecipe("Odd", [ingredient("unobtainium", 4, "g")]);
    expect(planUseUp(odd, 1, [{ name: "unobtainium", qty: 10, unit: "g" }], db).changes[0]?.after?.qty).toBe(6);
    expect(planUseUp(odd, 2, [{ name: "unobtainium", qty: 10, unit: "g" }], db).changes[0]?.after?.qty).toBe(2);
  });

  it("keeps track of what is left when two ingredients use the same pantry item", () => {
    const twice = makeRecipe("Twice", [ingredient("spaghetti", 100, "g"), ingredient("pasta", 100, "g")]);
    const [change] = planUseUp(twice, 1, [{ name: "pasta", qty: 500, unit: "g" }], db).changes;
    expect(change?.before).toEqual({ name: "pasta", qty: 500, unit: "g" });
    expect(change?.after?.qty).toBe(300);
  });
});

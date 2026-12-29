import { describe, expect, it } from "vitest";
import {
  addToShopping,
  missingForPlans,
  missingForRecipe,
  putTickedInPantry,
  removeShoppingItem,
  removeTicked,
  setShoppingDone,
  stockUp,
  toBuyCount,
  weekAlreadyOnList,
} from "./shopping";
import { emptyData } from "./state";
import { ingredient, makeRecipe, tinyFoodDb } from "./testSupport";
import type { Recipe } from "./types";

const pasta = makeRecipe("Garlic Pasta", [
  ingredient("pasta", 200, "g"),
  ingredient("garlic", 2, "clove"),
  ingredient("parmesan", 30, "g"),
  ingredient("salt", 0, "", "to taste"),
]);

describe("what a week of planned meals needs from the shop", () => {
  const omelette = makeRecipe("Omelette", [ingredient("eggs", 2), ingredient("milk", 50, "ml")], { servings: 1 });
  const frittata = makeRecipe("Frittata", [ingredient("eggs", 4), ingredient("spinach", 100, "g")], { servings: 2 });
  const plan = (recipe: Recipe, date: string, servings = 1) => ({
    id: `plan-${recipe.title}-${date}`,
    date,
    recipeId: recipe.id,
    title: recipe.title,
    servings,
  });
  const label = "Meals for Nov 11 – 17";

  it("adds up an ingredient shared by several meals before comparing it with the pantry, so nothing is undercounted", () => {
    // Each meal alone needs 2 eggs, and 3 are in the pantry, but the week needs 4.
    const plans = [plan(omelette, "2026-11-11"), plan(frittata, "2026-11-12", 1)];
    const week = missingForPlans(
      plans,
      [omelette, frittata],
      { items: [{ name: "eggs", qty: 3, unit: "" }], assumeBasics: true },
      null,
      label,
    );
    expect(week.items).toContainEqual({ name: "eggs", qty: 1, unit: "", forRecipe: label });
    expect(week.items).toContainEqual({ name: "milk", qty: 50, unit: "ml", forRecipe: label });
    expect(week.items).toContainEqual({ name: "spinach", qty: 50, unit: "g", forRecipe: label });
    expect(week.meals).toBe(2);
  });

  it("scales each meal to its planned servings", () => {
    const week = missingForPlans(
      [plan(omelette, "2026-11-11", 3)],
      [omelette],
      { items: [], assumeBasics: true },
      null,
      label,
    );
    expect(week.items).toContainEqual({ name: "eggs", qty: 6, unit: "", forRecipe: label });
  });

  it("counts the whole recipe, and names it, when its servings aren't stated, and leaves out one whose recipe is gone", () => {
    const unknown = { ...omelette, id: "own-Unknown", title: "Mystery Stew", servingsAssumed: true };
    const plans = [
      plan(unknown, "2026-11-11"),
      { ...plan(frittata, "2026-11-12"), recipeId: "own-gone", title: "Old Soup" },
    ];
    const week = missingForPlans(plans, [unknown, frittata], { items: [], assumeBasics: true }, null, label);
    expect(week.items).toContainEqual({ name: "eggs", qty: 2, unit: "", forRecipe: label });
    expect(week.meals).toBe(1);
    expect(week.wholeRecipes).toEqual(["Mystery Stew"]);
    expect(week.skipped).toEqual(["Old Soup (no longer in My recipes)"]);
  });

  it("adds up a food its recipes measure in different units, and compares the total with the pantry", () => {
    const bake = makeRecipe("Pasta Bake", [ingredient("pasta", 2, "cup")], { servings: 1 }); // 105 g a cup
    const salad = makeRecipe("Pasta Salad", [ingredient("pasta", 100, "g")], { servings: 1 });
    const plans = [plan(bake, "2026-11-11"), plan(salad, "2026-11-12")];
    const at = (qty: number) => ({ items: [{ name: "pasta", qty, unit: "g" as const }], assumeBasics: true });
    const need = (qty: number) => missingForPlans(plans, [bake, salad], at(qty), tinyFoodDb(), label).items;
    // 250 g is enough for either meal alone, but the week needs 310 g.
    expect(need(250)).toEqual([{ name: "pasta", qty: expect.closeTo(60 / 105, 2), unit: "cup", forRecipe: label }]);
    expect(need(310)).toEqual([]);
  });

  it("lists what is at home beside what to buy", () => {
    const pantry = { items: [{ name: "milk" }], assumeBasics: true };
    const week = missingForPlans([plan(omelette, "2026-11-11")], [omelette], pantry, null, label);
    expect(week.have).toEqual(["milk"]);
    expect(week.items.map((item) => item.name)).toEqual(["eggs"]);
  });

  it("can tell that this week's meals are already on the list and not yet bought, so adding again would double them", () => {
    const added = addToShopping(emptyData(), [{ name: "eggs", qty: 1, unit: "", forRecipe: label }], null).data;
    expect(weekAlreadyOnList(added.shopping, label)).toBe(true);
    expect(weekAlreadyOnList(added.shopping, "Meals for Nov 18 – 24")).toBe(false);
    const bought = setShoppingDone(added, added.shopping[0]?.id ?? "", true);
    expect(weekAlreadyOnList(bought.shopping, label)).toBe(false);
  });
});

describe("what a recipe needs from the shop", () => {
  it("lists what the pantry has none of, at the recipe's amount, for that recipe", () => {
    const items = missingForRecipe(pasta, 1, { items: [{ name: "pasta" }], assumeBasics: true }, null);
    expect(items).toEqual([
      { name: "garlic", qty: 2, unit: "clove", forRecipe: "Garlic Pasta" },
      { name: "parmesan", qty: 30, unit: "g", forRecipe: "Garlic Pasta" },
    ]);
  });

  it("asks only for the difference when the pantry has too little, and scales with the recipe", () => {
    const pantry = {
      items: [{ name: "pasta", qty: 150, unit: "g" as const }, { name: "garlic" }, { name: "parmesan" }],
      assumeBasics: true,
    };
    expect(missingForRecipe(pasta, 1, pantry, null)).toEqual([
      { name: "pasta", qty: 50, unit: "g", forRecipe: "Garlic Pasta" },
    ]);
    expect(missingForRecipe(pasta, 2, pantry, null)).toEqual([
      { name: "pasta", qty: 250, unit: "g", forRecipe: "Garlic Pasta" },
    ]);
  });

  it("needs nothing when the pantry has it all, and never lists to-taste items", () => {
    const pantry = { items: [{ name: "pasta" }, { name: "garlic" }, { name: "parmesan" }], assumeBasics: false };
    expect(missingForRecipe(pasta, 1, pantry, null)).toEqual([]);
  });
});

describe("the shopping list", () => {
  it("adds foods with their amounts, unticked, with the recipe they are for", () => {
    const { data, added } = addToShopping(
      emptyData(),
      [
        { name: "eggs", qty: 6, unit: "" },
        { name: "milk", forRecipe: "Pancakes" },
      ],
      null,
    );
    expect(added).toBe(2);
    expect(data.shopping.map(({ id: _id, ...item }) => item)).toEqual([
      { name: "eggs", qty: 6, unit: "", done: false },
      { name: "milk", done: false, forRecipe: "Pancakes" },
    ]);
    expect(toBuyCount(data.shopping)).toBe(2);
  });

  it("adds up a food already on the list in the same unit, instead of listing it twice", () => {
    const first = addToShopping(emptyData(), [{ name: "Rice", qty: 200, unit: "g" }], null).data;
    const { data, updated } = addToShopping(first, [{ name: "rice", qty: 300, unit: "g" }], null);
    expect(updated).toBe(1);
    expect(data.shopping).toHaveLength(1);
    expect(data.shopping[0]).toMatchObject({ name: "Rice", qty: 500, unit: "g" });
  });

  const list = (...items: Parameters<typeof addToShopping>[1]) =>
    addToShopping(emptyData(), items, tinyFoodDb()).data.shopping.map(({ name, qty, unit }) => ({ name, qty, unit }));

  it("adds up a food needed in two units, in the unit of the larger amount", () => {
    expect(list({ name: "rice", qty: 1, unit: "kg" }, { name: "rice", qty: 250, unit: "g" })).toEqual([
      { name: "rice", qty: 1.25, unit: "kg" },
    ]);
    expect(list({ name: "milk", qty: 3, unit: "tsp" }, { name: "milk", qty: 2, unit: "cup" })).toEqual([
      { name: "milk", qty: expect.closeTo(2.0625, 2), unit: "cup" },
    ]);
  });

  it("adds cups to grams using the food's own weight", () => {
    expect(list({ name: "pasta", qty: 400, unit: "g" }, { name: "pasta", qty: 1, unit: "cup" })).toEqual([
      { name: "pasta", qty: 505, unit: "g" },
    ]);
  });

  it("keeps both amounts, on a line each, when it isn't known how they add up", () => {
    // Nothing says what a cup of egg or of an unknown food weighs, so no total is guessed.
    expect(list({ name: "eggs", qty: 2, unit: "" }, { name: "eggs", qty: 1, unit: "cup" })).toHaveLength(2);
    const twice = list(
      { name: "unobtainium", qty: 11, unit: "oz" },
      { name: "unobtainium", qty: 2, unit: "tbsp" },
      { name: "unobtainium", qty: 1, unit: "tbsp" },
    );
    expect(twice).toEqual([
      { name: "unobtainium", qty: 11, unit: "oz" },
      { name: "unobtainium", qty: 3, unit: "tbsp" },
    ]);
  });

  it("lists a food again when the earlier one is already ticked off, and ignores blank names", () => {
    const listed = addToShopping(emptyData(), [{ name: "bread" }], null).data;
    const ticked = setShoppingDone(listed, listed.shopping[0]?.id ?? "", true);
    expect(addToShopping(ticked, [{ name: "bread" }, { name: "  " }], null).data.shopping).toHaveLength(2);
  });

  it("ticks, unticks and removes items", () => {
    const data = addToShopping(emptyData(), [{ name: "eggs" }, { name: "milk" }], null).data;
    const [eggs, milk] = data.shopping;
    const ticked = setShoppingDone(data, eggs?.id ?? "", true);
    expect(toBuyCount(ticked.shopping)).toBe(1);
    expect(setShoppingDone(ticked, eggs?.id ?? "", false).shopping[0]?.done).toBe(false);
    expect(removeShoppingItem(ticked, milk?.id ?? "").shopping.map((item) => item.name)).toEqual(["eggs"]);
    expect(removeTicked(ticked).shopping.map((item) => item.name)).toEqual(["milk"]);
  });
});

describe("putting what was bought in the pantry", () => {
  it("adds amounts in the same unit, keeps an untracked food untracked, and adds new foods", () => {
    const pantry = [{ name: "rice", qty: 500, unit: "g" as const }, { name: "garlic" }];
    expect(
      stockUp(
        pantry,
        [
          { name: "Rice", qty: 1000, unit: "g" },
          { name: "garlic", qty: 3, unit: "clove" },
          { name: "eggs", qty: 6, unit: "" },
        ],
        null,
      ),
    ).toEqual([{ name: "rice", qty: 1500, unit: "g" }, { name: "garlic" }, { name: "eggs", qty: 6, unit: "" }]);
  });

  it("adds up what was bought and what was there across units", () => {
    const pantry = [{ name: "pasta", qty: 500, unit: "g" as const }];
    expect(stockUp(pantry, [{ name: "pasta", qty: 1, unit: "cup" }], tinyFoodDb())).toEqual([
      { name: "pasta", qty: 605, unit: "g" },
    ]);
  });

  it("moves only the ticked items, and takes them off the list", () => {
    let data = addToShopping(emptyData(), [{ name: "eggs", qty: 6, unit: "" }, { name: "milk" }], null).data;
    data = setShoppingDone(data, data.shopping[0]?.id ?? "", true);
    const after = putTickedInPantry(data, null);
    expect(after.pantry.items).toEqual([{ name: "eggs", qty: 6, unit: "" }]);
    expect(after.shopping.map((item) => item.name)).toEqual(["milk"]);
  });
});

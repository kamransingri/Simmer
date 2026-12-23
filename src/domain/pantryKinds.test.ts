import { describe, expect, it } from "vitest";
import foodsText from "../../public/foods.json?raw";
import { FoodDb, type RawFoods } from "./nutrition";
import { groupPantry, pantryKind } from "./pantryKinds";
import { tinyFoodDb } from "./testSupport";

// The real food data, so the kinds are checked against the foods people actually type.
const foods = new FoodDb(JSON.parse(foodsText) as RawFoods);

describe("the kind of a pantry food", () => {
  it("comes from the food its name matches", () => {
    const kinds = Object.fromEntries(
      [
        "chicken",
        "salmon",
        "ground beef",
        "garlic",
        "apples",
        "milk",
        "eggs",
        "rice",
        "bread",
        "black beans",
        "almonds",
      ].map((name) => [name, pantryKind(name, foods)]),
    );
    expect(kinds).toEqual({
      chicken: "Meat and fish",
      salmon: "Meat and fish",
      "ground beef": "Meat and fish",
      garlic: "Produce",
      apples: "Produce",
      milk: "Dairy and eggs",
      eggs: "Dairy and eggs",
      rice: "Grains, pasta and bread",
      bread: "Grains, pasta and bread",
      "black beans": "Beans, nuts and seeds",
      almonds: "Beans, nuts and seeds",
    });
    expect(pantryKind("olive oil", foods)).toBe("Spices, oils and sauces");
    expect(pantryKind("cumin", foods)).toBe("Spices, oils and sauces");
  });

  it("puts fish with meat and fish, like chicken, even though no one fish can be counted for nutrition", () => {
    expect(pantryKind("fish", foods)).toBe("Meat and fish");
    expect(pantryKind("Fish", foods)).toBe("Meat and fish");
    expect(pantryKind("white fish", foods)).toBe("Meat and fish");
    expect(pantryKind("frozen fish", foods)).toBe("Meat and fish");
  });

  it("sorts other general names into their kind too: meat, nuts, vegetables, cheese, herbs", () => {
    const kinds = Object.fromEntries(
      ["meat", "nuts", "beans", "vegetables", "fruit", "cheese", "herbs", "spices", "stock"].map((name) => [
        name,
        pantryKind(name, foods),
      ]),
    );
    expect(kinds).toEqual({
      meat: "Meat and fish",
      nuts: "Beans, nuts and seeds",
      beans: "Beans, nuts and seeds",
      vegetables: "Produce",
      fruit: "Produce",
      cheese: "Dairy and eggs",
      herbs: "Spices, oils and sauces",
      spices: "Spices, oils and sauces",
      stock: "Spices, oils and sauces",
    });
  });

  it("is Other for a food the app doesn't know", () => {
    expect(pantryKind("grandma's mystery jar", foods)).toBe("Other");
  });
});

describe("grouping the pantry", () => {
  it("keeps the kinds in a fixed order, sorts each A to Z, and leaves out empty kinds", () => {
    // The small test data knows eggs, pasta and salt only, so the other names land in Other.
    const groups = groupPantry(
      [{ name: "salt" }, { name: "zest jar" }, { name: "Pasta" }, { name: "eggs" }, { name: "basil jar" }],
      tinyFoodDb(),
    );
    expect(groups.map((group) => group.kind)).toEqual([
      "Dairy and eggs",
      "Grains, pasta and bread",
      "Spices, oils and sauces",
      "Other",
    ]);
    expect(groups[3]?.items.map((item) => item.name)).toEqual(["basil jar", "zest jar"]);
  });

  it("is empty for an empty pantry", () => {
    expect(groupPantry([], tinyFoodDb())).toEqual([]);
  });
});

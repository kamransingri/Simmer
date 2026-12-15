import { describe, expect, it } from "vitest";
import foodsText from "../../public/foods.json?raw";
import { allergenFacts, checkAllergens, decodeAllergens, encodeAllergens, hasAnyAllergen } from "./allergens";
import { FoodDb, type RawFoods } from "./nutrition";
import { ingredient } from "./testSupport";
import type { Allergen } from "./types";

const foods = new FoodDb(JSON.parse(foodsText) as RawFoods);
const facts = (...names: string[]) => allergenFacts({ ingredients: names.map((name) => ingredient(name)) }, foods);

describe("finding allergens in ingredients", () => {
  it.each([
    ["peanut butter", "peanuts"],
    ["chopped walnuts", "tree-nuts"],
    ["ground almonds", "tree-nuts"],
    ["butter", "milk"],
    ["parmesan cheese", "milk"],
    ["eggs", "eggs"],
    ["mayonnaise", "eggs"],
    ["anchovies", "fish"],
    ["Worcestershire sauce", "fish"],
    ["shrimp", "shellfish"],
    ["oyster sauce", "shellfish"],
    ["all-purpose flour", "gluten"],
    ["soy sauce", "soy"],
    ["tofu", "soy"],
    ["tahini", "sesame"],
    ["toasted sesame oil", "sesame"],
  ] as [string, Allergen][])("%s contains %s", (name, allergen) => {
    expect(facts(name).contains).toContain(allergen);
  });

  it("is not fooled by names that only look like an allergen", () => {
    expect(
      facts("butternut squash", "nutmeg", "water chestnuts", "coconut milk", "oyster mushrooms", "eggplant"),
    ).toEqual({
      contains: [],
      mayContain: [],
    });
  });

  it("does not call a tree nut a peanut, or refined soybean oil and plain broth soy", () => {
    for (const name of ["almonds", "pine nuts", "cashew nuts", "walnuts"]) {
      expect(facts(name).mayContain).not.toContain("peanuts");
      expect(facts(name).contains).not.toContain("peanuts");
    }
    for (const name of ["shortening", "beef broth", "soybean oil"]) {
      expect([...facts(name).contains, ...facts(name).mayContain]).not.toContain("soy");
    }
    expect(facts("fish sauce").mayContain).not.toContain("shellfish");
  });

  it("says 'may contain' when a name is too vague to tell", () => {
    expect(facts("chopped nuts").mayContain).toEqual(expect.arrayContaining(["peanuts", "tree-nuts"]));
    expect(facts("stock").mayContain).toContain("gluten");
    expect(facts("butter or olive oil").mayContain).toContain("milk");
  });

  it("names the ingredients behind each warning, and the ones it could not look up", () => {
    const recipe = { ingredients: ["eggs", "flour", "zzyzx paste", "salt"].map((name) => ingredient(name)) };
    const { warnings, unchecked } = checkAllergens(recipe, foods, ["eggs", "peanuts"]);
    expect(warnings).toEqual([{ allergen: "eggs", certain: true, ingredients: ["eggs"] }]);
    expect(unchecked).toEqual(["zzyzx paste"]);
  });

  it("only reports the allergens asked about", () => {
    const recipe = { ingredients: [ingredient("peanut butter"), ingredient("milk")] };
    expect(checkAllergens(recipe, foods, ["milk"]).warnings.map((warning) => warning.allergen)).toEqual(["milk"]);
  });
});

describe("storing allergen facts", () => {
  it("writes them as short codes and reads them back", () => {
    const stored = { contains: ["milk", "eggs"] as Allergen[], mayContain: ["soy"] as Allergen[] };
    expect(encodeAllergens(stored)).toBe("ME|Y");
    expect(decodeAllergens("ME|Y")).toEqual(stored);
    expect(decodeAllergens("|")).toEqual({ contains: [], mayContain: [] });
  });

  it("matches a recipe that contains or may contain any of a person's allergens", () => {
    const stored = { contains: ["milk"] as Allergen[], mayContain: ["gluten"] as Allergen[] };
    expect(hasAnyAllergen(stored, ["gluten"])).toBe(true);
    expect(hasAnyAllergen(stored, ["peanuts", "milk"])).toBe(true);
    expect(hasAnyAllergen(stored, ["peanuts"])).toBe(false);
  });
});

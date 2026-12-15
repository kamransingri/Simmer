import { describe, expect, it } from "vitest";
import foodsText from "../../public/foods.json?raw";
import { dietFit, dietsOfRecipe, recipeDietAnswers } from "./diet";
import { FoodDb, type RawFoods } from "./nutrition";
import { ingredient } from "./testSupport";
import type { Diet } from "./types";

// The real food data, because the answers depend on which food each ingredient is matched to.
const foods = new FoodDb(JSON.parse(foodsText) as RawFoods);
const answers = (names: string[], statedDiets: Diet[] = []) =>
  recipeDietAnswers({ ingredients: names.map((name) => ingredient(name)), statedDiets }, foods);
const fits = (names: string[], statedDiets: Diet[] = []) =>
  dietsOfRecipe({ ingredients: names.map((name) => ingredient(name)), statedDiets }, foods);

describe("recipes the app can vouch for", () => {
  it("finds a plain vegetable dish fits every diet", () => {
    expect(fits(["chickpeas", "onion", "garlic", "olive oil", "cumin", "salt", "water"])).toEqual([
      "vegetarian",
      "vegan",
      "gluten-free",
      "dairy-free",
    ]);
  });

  it("knows carbonara fits none of them", () => {
    expect(fits(["spaghetti", "egg yolks", "bacon", "pecorino", "black pepper"])).toEqual([]);
  });

  it("tells eggs from dairy: an omelette is vegetarian, gluten-free and dairy-free, but not vegan", () => {
    expect(fits(["eggs", "spinach", "salt", "olive oil"])).toEqual(["vegetarian", "gluten-free", "dairy-free"]);
  });

  it("finds a cheese dish vegetarian but not vegan or dairy-free", () => {
    expect(answers(["cheddar cheese", "potatoes", "onion"])).toMatchObject({
      vegetarian: "yes",
      vegan: "no",
      "dairy-free": "no",
    });
  });
});

describe("names that only look like an animal food or gluten", () => {
  it.each([
    ["peanut butter", "dairy-free"],
    ["coconut milk", "vegan"],
    ["eggplant", "vegan"],
    ["butternut squash", "vegan"],
    ["cream of tartar", "dairy-free"],
    ["honeydew melon", "vegan"],
    ["oyster mushrooms", "vegetarian"],
    ["buckwheat flour", "gluten-free"],
    ["rice noodles", "gluten-free"],
    ["corn tortillas", "gluten-free"],
    ["tamari", "gluten-free"],
    ["goat cheese", "vegetarian"],
    ["tahini", "dairy-free"],
    ["tahini", "vegan"],
    ["baking soda", "gluten-free"],
    ["baking powder", "gluten-free"],
    ["chicken eggs", "vegetarian"],
    ["imitation bacon bits", "vegetarian"],
    ["raw pumpkin seeds", "vegan"],
    ["dried TVP", "vegan"],
    ["nutritional yeast flakes", "dairy-free"],
  ] as [string, Diet][])("%s fits %s", (name, diet) => {
    expect(answers([name])[diet]).toBe("yes");
  });
});

describe("ingredients that rule a diet out", () => {
  it.each([
    ["chicken stock", "vegetarian"],
    ["fish sauce", "vegetarian"],
    ["Worcestershire sauce", "vegetarian"],
    ["gelatin", "vegetarian"],
    ["honey", "vegan"],
    ["butter", "vegan"],
    ["mayonnaise", "vegan"],
    ["soy sauce", "gluten-free"],
    ["all-purpose flour", "gluten-free"],
    ["beer", "gluten-free"],
    ["couscous", "gluten-free"],
    ["milk", "dairy-free"],
    ["ghee", "dairy-free"],
  ] as [string, Diet][])("%s rules out %s", (name, diet) => {
    expect(answers([name])[diet]).toBe("no");
  });
});

describe("ingredients too vague to say", () => {
  it("is unsure about plain stock, oats, margarine and anything with no food match", () => {
    expect(answers(["stock", "carrots"]).vegetarian).toBe("unsure");
    expect(answers(["rolled oats"])["gluten-free"]).toBe("unsure");
    expect(answers(["margarine"])["dairy-free"]).toBe("unsure");
    expect(answers(["oyster sauce"])["gluten-free"]).toBe("unsure");
    expect(answers(["vegetable stock cube"])["gluten-free"]).toBe("unsure");
    expect(answers(["zzyzx paste"])).toEqual({
      vegetarian: "unsure",
      vegan: "unsure",
      "gluten-free": "unsure",
      "dairy-free": "unsure",
    });
  });

  it("judges 'A or B' by each choice: fits when both do, unsure when only one does", () => {
    expect(fits(["paprika or cayenne pepper", "salt or to taste"])).toEqual([
      "vegetarian",
      "vegan",
      "gluten-free",
      "dairy-free",
    ]);
    expect(answers(["butter or olive oil"])["dairy-free"]).toBe("unsure");
    expect(answers(["chicken or vegetable broth"]).vegetarian).toBe("unsure");
    expect(answers(["butter or ghee"])["dairy-free"]).toBe("no");
  });

  it("counts calf-rennet cheeses such as parmesan as unsure for vegetarians", () => {
    expect(answers(["parmesan cheese", "basil"]).vegetarian).toBe("unsure");
  });

  it("lets a recipe's own claim settle what is unsure, but never what is ruled out", () => {
    expect(answers(["vegetable oil", "stock", "carrots"], ["vegetarian"]).vegetarian).toBe("yes");
    expect(answers(["margarine", "flour"], ["vegetarian", "vegan"])).toMatchObject({
      vegan: "yes",
      "dairy-free": "yes",
    });
    expect(answers(["honey", "oats"], ["vegetarian", "vegan"]).vegan).toBe("no");
  });

  it("trusts words that say an ingredient was made to fit", () => {
    expect(answers(["vegan butter"]).vegan).toBe("yes");
    expect(answers(["gluten-free flour"])["gluten-free"]).toBe("yes");
    expect(answers(["vegetarian sausages"]).vegetarian).toBe("yes");
  });

  it("uses the food the person picked by hand instead of the automatic match", () => {
    const tofu = foods.match("tofu");
    if (!tofu) throw new Error("expected tofu in the food data");
    const recipe = { ingredients: [{ ...ingredient("house special"), foodId: tofu.id }] };
    expect(dietsOfRecipe(recipe, foods)).toContain("vegan");
  });
});

describe("explaining a diet answer", () => {
  const recipe = (names: string[]) => ({ ingredients: names.map((name) => ingredient(name)) });

  it("names nothing when the recipe fits", () => {
    expect(dietFit(recipe(["chickpeas", "onion", "olive oil"]), "vegan", foods)).toEqual({
      diet: "vegan",
      answer: "yes",
      ingredients: [],
    });
  });

  it("names the ingredients that rule a diet out", () => {
    const fit = dietFit(recipe(["spaghetti", "bacon", "eggs", "parmesan", "black pepper"]), "vegetarian", foods);
    expect(fit.answer).toBe("no");
    expect(fit.ingredients).toContain("bacon");
    expect(fit.ingredients).not.toContain("spaghetti");
    expect(fit.ingredients).not.toContain("black pepper");
  });

  it('names the vague ingredients behind a "not sure"', () => {
    const fit = dietFit(recipe(["rice", "stock", "onion"]), "vegetarian", foods);
    expect(fit).toEqual({ diet: "vegetarian", answer: "unsure", ingredients: ["stock"] });
  });
});

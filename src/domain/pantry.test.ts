import { describe, expect, it } from "vitest";
import { foodWords, isBasic, matchesQuery, rankByPantry, sameFood } from "./pantry";
import { stockOf } from "./testSupport";
import type { Ingredient, Recipe } from "./types";

const ing = (name: string, qty = 1, unit: Ingredient["unit"] = "", note = ""): Ingredient => ({
  name,
  qty,
  unit,
  note,
});

function recipe(title: string, ingredients: Ingredient[], extra: Partial<Recipe> = {}): Recipe {
  return { id: `own-${title}`, title, servings: 4, ingredients, steps: [], source: "own", ...extra };
}

describe("sameFood", () => {
  it("matches a general pantry item to a more specific ingredient and back", () => {
    expect(sameFood("chicken", "Chicken Breast")).toBe(true);
    expect(sameFood("chicken breast", "chicken")).toBe(true);
    expect(sameFood("onion", "red onion")).toBe(true);
    expect(sameFood("garlic", "garlic cloves")).toBe(true);
  });

  it("matches plurals, accents and notes in brackets", () => {
    expect(sameFood("tomato", "Tomatoes")).toBe(true);
    expect(sameFood("jalapeño", "jalapeno (sliced)")).toBe(true);
  });

  it("treats the kinds of pasta, and other regional names, as the same food", () => {
    expect(sameFood("pasta", "spaghetti")).toBe(true);
    expect(sameFood("penne", "fettuccine")).toBe(true);
    expect(sameFood("shrimp", "prawns")).toBe(true);
    expect(sameFood("cilantro", "fresh coriander")).toBe(true);
    expect(sameFood("green onion", "spring onions")).toBe(true);
  });

  it("treats the usual variations of cream and cheese as the same food", () => {
    expect(sameFood("cream", "Heavy Cream")).toBe(true);
    expect(sameFood("parmesan", "Parmesan Cheese")).toBe(true);
    expect(sameFood("pasta", "Vermicelli Pasta")).toBe(true);
    expect(sameFood("cream", "sour cream")).toBe(false);
  });

  it("keeps cream cheese apart from cream, and bell peppers apart from pepper", () => {
    expect(sameFood("cream", "cream cheese")).toBe(false);
    expect(sameFood("cream cheese", "Cream Cheese")).toBe(true);
    expect(sameFood("pepper", "green pepper")).toBe(false);
    expect(sameFood("pepper", "black pepper")).toBe(true);
    expect(sameFood("bell pepper", "red pepper")).toBe(true);
    expect(sameFood("pepper", "red pepper flakes")).toBe(false);
  });

  it("counts either choice in an 'X or Y' ingredient", () => {
    expect(sameFood("lime juice", "fresh lime or lemon juice")).toBe(true);
    expect(sameFood("lemon", "fresh lime or lemon juice")).toBe(true);
    expect(sameFood("onion", "minced red onion or thinly sliced green onion")).toBe(true);
    expect(sameFood("jalapeno", "serrano (or jalapeño) chiles")).toBe(false); // an aside in brackets is ignored
    expect(sameFood("orange", "fresh lime or lemon juice")).toBe(false);
  });

  it("does not confuse different foods that share a word", () => {
    expect(sameFood("butter", "peanut butter")).toBe(false);
    expect(sameFood("potato", "sweet potato")).toBe(false);
    expect(sameFood("chicken", "chicken stock")).toBe(false);
    expect(sameFood("pepper", "bell pepper")).toBe(false);
    expect(sameFood("milk", "coconut milk")).toBe(false);
  });

  it("ignores words that do not identify a food", () => {
    expect(foodWords("2 large ripe tomatoes, chopped")).toContain("tomato");
    expect(sameFood("", "")).toBe(false);
  });
});

describe("fish in the pantry", () => {
  it("covers any fish a recipe asks for, like salmon or cod", () => {
    expect(sameFood("fish", "salmon fillets")).toBe(true);
    expect(sameFood("fish", "Cod")).toBe(true);
    expect(sameFood("frozen fish", "tuna steaks")).toBe(true);
    expect(sameFood("fish", "sea bass fillets")).toBe(true);
    expect(sameFood("fish", "anchovies")).toBe(true);
  });

  it("doesn't cover shellfish, so a shrimp recipe still counts the shrimp as missing", () => {
    for (const shellfish of ["shrimp", "prawns", "crab meat", "mussels", "scallops", "lobster"]) {
      expect(sameFood("fish", shellfish)).toBe(false);
    }
  });

  it("doesn't cover fish sauce, fish stock or anchovy paste", () => {
    expect(sameFood("fish", "fish sauce")).toBe(false);
    expect(sameFood("fish", "fish stock")).toBe(false);
    expect(sameFood("fish", "anchovy paste")).toBe(false);
  });

  it("stays exact the other way round: a pantry salmon never fits a recipe that asks for tuna", () => {
    expect(sameFood("salmon", "salmon fillets")).toBe(true);
    expect(sameFood("salmon", "tuna")).toBe(false);
    expect(sameFood("fish sauce", "salmon")).toBe(false);
  });

  it("says which fish the recipe asks for when the pantry's fish stands in for it", () => {
    const teriyaki = recipe("Salmon teriyaki", [ing("salmon fillets", 2), ing("soy sauce", 3, "tbsp")]);
    const [withFish] = rankByPantry([teriyaki], stockOf(["fish", "soy sauce"]), { assumeBasics: true, query: "" });
    expect(withFish?.missing).toEqual([]);
    expect(withFish?.standIns).toEqual([{ ingredient: teriyaki.ingredients[0], item: "fish" }]);

    const [withSalmon] = rankByPantry([teriyaki], stockOf(["salmon", "soy sauce"]), { assumeBasics: true, query: "" });
    expect(withSalmon?.standIns).toEqual([]);
  });
});

describe("isBasic", () => {
  it("recognises salt, pepper and water in their usual forms", () => {
    for (const name of ["Salt", "freshly ground black pepper", "Sea salt", "cold water", "boiling water", "Pepper"]) {
      expect(isBasic(name), name).toBe(true);
    }
  });

  it("does not treat other peppers or salty foods as basics", () => {
    for (const name of ["bell pepper", "red pepper flakes", "salted butter", "coconut water"]) {
      expect(isBasic(name), name).toBe(false);
    }
  });
});

describe("rankByPantry", () => {
  const stirFry = recipe("Chicken Stir Fry", [
    ing("chicken breast", 300, "g"),
    ing("broccoli", 1),
    ing("soy sauce", 2, "tbsp"),
    ing("salt", 0, "", "to taste"),
  ]);
  const carbonara = recipe("Carbonara", [
    ing("spaghetti", 400, "g"),
    ing("eggs", 4),
    ing("pecorino", 50, "g"),
    ing("black pepper", 1, "tsp"),
  ]);
  const toast = recipe("Toast", [ing("bread", 2, "", "slices")]);
  const all = [stirFry, carbonara, toast];
  const basics = { assumeBasics: true, query: "" };

  it("puts the recipes with the fewest missing ingredients first", () => {
    const ranked = rankByPantry(all, stockOf(["bread", "chicken", "broccoli"]), basics);
    expect(ranked.map((match) => match.recipe.title)).toEqual(["Toast", "Chicken Stir Fry"]);
    expect(ranked[1]?.missing.map((i) => i.name)).toEqual(["soy sauce"]);
    expect(ranked[1]?.have).toBe(2);
    expect(ranked[1]?.needed).toBe(3);
  });

  it("puts the user's own recipe first when it fits as well as another", () => {
    const mine = recipe("Zucchini Bake", [ing("zucchini", 2)], { id: "own-mine" });
    const theirs = recipe("Apple Zucchini Cake", [ing("zucchini", 2)], { id: "mealdb-1", source: "mealdb" });
    const ranked = rankByPantry([theirs, mine], stockOf(["zucchini"]), {
      ...basics,
      preferredIds: new Set(["own-mine"]),
    });
    expect(ranked.map((match) => match.recipe.id)).toEqual(["own-mine", "mealdb-1"]);
  });

  it("does not list recipes that use nothing from the pantry", () => {
    expect(rankByPantry(all, stockOf(["bread"]), basics).map((match) => match.recipe.title)).toEqual(["Toast"]);
    expect(rankByPantry(all, stockOf([]), basics)).toEqual([]);
  });

  it("assumes salt, pepper and water only when asked", () => {
    const withBasics = rankByPantry([carbonara], stockOf(["spaghetti", "eggs", "pecorino"]), basics);
    expect(withBasics[0]?.missing).toEqual([]);
    const without = rankByPantry([carbonara], stockOf(["spaghetti", "eggs", "pecorino"]), {
      assumeBasics: false,
      query: "",
    });
    expect(without[0]?.missing.map((i) => i.name)).toEqual(["black pepper"]);
  });

  it("never counts optional or to-taste ingredients as missing", () => {
    const soup = recipe("Soup", [
      ing("carrot", 2),
      ing("parsley", 0, "", "to garnish"),
      ing("chives", 1, "", "optional"),
    ]);
    const [match] = rankByPantry([soup], stockOf(["carrot"]), basics);
    expect(match?.needed).toBe(1);
    expect(match?.missing).toEqual([]);
  });

  it("lists only recipes containing the searched dish words, even when nothing in the pantry matches", () => {
    const query = { assumeBasics: true, query: "chicken pasta" };
    const chickenPasta = recipe("Creamy Chicken Alfredo", [
      ing("fettuccine", 300, "g"),
      ing("chicken breast", 2),
      ing("cream", 1, "cup"),
    ]);
    const ranked = rankByPantry([stirFry, carbonara, chickenPasta], stockOf(["chicken"]), query);
    expect(ranked.map((match) => match.recipe.title)).toEqual(["Creamy Chicken Alfredo"]);
    expect(rankByPantry([chickenPasta], stockOf([]), query)).toHaveLength(1);
  });
});

describe("matchesQuery", () => {
  const dish = recipe("Spicy Noodle Soup", [ing("noodles", 200, "g")], { category: "Seafood", area: "Thai" });

  it("looks in the title, category, area and ingredients", () => {
    expect(matchesQuery(dish, ["spicy"])).toBe(true);
    expect(matchesQuery(dish, ["thai", "seafood"])).toBe(true);
    expect(matchesQuery(dish, ["noodle"])).toBe(true);
    expect(matchesQuery(dish, ["pizza"])).toBe(false);
  });

  it("does not count a flavouring like chicken stock as the main food of a dish", () => {
    const duck = recipe("Duck Ragu", [ing("duck legs", 2), ing("chicken stock cube", 1), ing("tagliatelle", 300, "g")]);
    expect(matchesQuery(duck, ["chicken", "pasta"])).toBe(false);
    expect(matchesQuery(duck, ["duck", "pasta"])).toBe(true);
  });

  it("accepts the start of a word while the user is still typing", () => {
    expect(matchesQuery(dish, ["noo"])).toBe(true);
  });
});

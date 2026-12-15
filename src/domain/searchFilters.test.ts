import { describe, expect, it } from "vitest";
import { coursesFromLabels, coursesOf, dietsFromLabels } from "./courses";
import { cuisineFromCategory, cuisineName } from "./cuisines";
import type { MacroShares } from "./macros";
import {
  applyProfile,
  cuisineOptions,
  filterCount,
  filtersWithProfile,
  findRecipes,
  fitsFilters,
  noFilters,
  profileIsSet,
  type SearchFilters,
  toggled,
} from "./searchFilters";
import { ingredient, makeRecipe } from "./testSupport";
import type { Allergen, Diet, Profile } from "./types";

const ingredients = (count: number) => Array.from({ length: count }, (_, index) => ingredient(`food ${index}`));

const dal = makeRecipe("Red Lentil Dal", ingredients(6), { id: "w-dal", area: "Indian", courses: ["main"] });
const curry = makeRecipe("Chicken Curry", ingredients(10), { id: "m-curry", area: "Indian", imageUrl: "x.jpg" });
const tiramisu = makeRecipe("Tiramisu", ingredients(7), { id: "m-tiramisu", area: "Italian", category: "Dessert" });
const pesto = makeRecipe("Pesto Pasta", ingredients(4), { id: "w-pesto", area: "Italian", courses: ["main"] });
const plain = makeRecipe("Plain Rice", ingredients(2), { id: "w-rice" });

const DIETS_BY_ID: Record<string, Diet[]> = {
  "w-dal": ["vegetarian", "vegan", "gluten-free", "dairy-free"],
  "m-tiramisu": ["vegetarian"],
  "w-pesto": ["vegetarian"],
  "w-rice": ["vegetarian", "vegan", "gluten-free", "dairy-free"],
};
// Shares of calories from protein, carbs and fat. The rice and the curry are not listed: an ingredient was not counted.
const MACROS_BY_ID: Record<string, MacroShares> = {
  "w-dal": { protein: 26, carbs: 60, fat: 14 },
  "m-tiramisu": { protein: 8, carbs: 40, fat: 52 },
  "w-pesto": { protein: 12, carbs: 50, fat: 38 },
};
const facts = {
  diets: new Map(Object.entries(DIETS_BY_ID)),
  macros: new Map(Object.entries(MACROS_BY_ID)),
  allergens: new Map<string, { contains: Allergen[]; mayContain: Allergen[] }>([
    ["w-pesto", { contains: ["tree-nuts", "milk"], mayContain: [] }],
    ["m-tiramisu", { contains: ["milk", "eggs"], mayContain: ["gluten"] }],
  ]),
};
const mealdb = [curry, tiramisu];
const wikibooks = [dal, pesto, plain];
const titles = (query: string, filters: Partial<SearchFilters>) =>
  findRecipes([mealdb, wikibooks], query, { ...noFilters(), ...filters }, facts).map((recipe) => recipe.title);

describe("choosing filters", () => {
  it("uses no filter at all when none is chosen, so every recipe fits", () => {
    for (const recipe of [...mealdb, ...wikibooks]) expect(fitsFilters(recipe, noFilters(), facts)).toBe(true);
  });

  it("filters by one choice", () => {
    expect(titles("", { cuisines: ["Italian"] })).toEqual(["Pesto Pasta", "Tiramisu"]);
    expect(titles("", { diets: ["vegan"] })).toEqual(["Plain Rice", "Red Lentil Dal"]);
    expect(titles("", { courses: ["dessert"] })).toEqual(["Tiramisu"]);
    expect(titles("", { maxIngredients: 5 })).toEqual(["Pesto Pasta", "Plain Rice"]);
  });

  it("takes any of several cuisines or courses, but needs every chosen diet", () => {
    expect(titles("", { cuisines: ["Italian", "Indian"] })).toHaveLength(4);
    expect(titles("", { courses: ["main", "dessert"] })).toEqual(["Pesto Pasta", "Red Lentil Dal", "Tiramisu"]);
    expect(titles("", { diets: ["vegetarian", "gluten-free"] })).toEqual(["Plain Rice", "Red Lentil Dal"]);
  });

  it("narrows by each kind of filter when they are mixed", () => {
    expect(titles("", { cuisines: ["Indian", "Italian"], diets: ["vegetarian"], courses: ["main"] })).toEqual([
      "Pesto Pasta",
      "Red Lentil Dal",
    ]);
    expect(titles("", { cuisines: ["Italian"], diets: ["vegetarian"], maxIngredients: 5 })).toEqual(["Pesto Pasta"]);
  });

  it("leaves out a recipe whose source does not say, instead of guessing", () => {
    expect(titles("", { cuisines: ["Indian", "Italian"] })).not.toContain("Plain Rice");
    // TheMealDB's "Chicken" category names a main ingredient, not a course, so the curry is not called a main.
    expect(titles("", { courses: ["main"] })).not.toContain("Chicken Curry");
    expect(titles("", { diets: ["vegetarian"] })).not.toContain("Chicken Curry");
  });

  it("works together with the words typed in the search box", () => {
    expect(titles("pasta", {})).toEqual(["Pesto Pasta"]);
    expect(titles("curry", { diets: ["vegetarian"] })).toEqual([]);
    expect(titles("dal", { cuisines: ["Indian"], diets: ["vegan"] })).toEqual(["Red Lentil Dal"]);
  });

  it("filters by a nutrition level, and by several at once", () => {
    expect(titles("", { macros: { protein: "high" } })).toEqual(["Red Lentil Dal"]);
    expect(titles("", { macros: { fat: "high" } })).toEqual(["Tiramisu"]);
    expect(titles("", { macros: { protein: "medium", carbs: "medium" } })).toEqual(["Pesto Pasta"]);
    expect(titles("", { macros: { protein: "high", fat: "high" } })).toEqual([]);
    expect(titles("pasta", { macros: { carbs: "medium" }, diets: ["vegetarian"] })).toEqual(["Pesto Pasta"]);
  });

  it("leaves out a recipe whose split is not known when a nutrition level is chosen", () => {
    expect(titles("", { macros: { protein: "low" } })).toEqual(["Tiramisu"]);
    expect(titles("", { macros: { protein: "low" } })).not.toContain("Plain Rice");
  });

  it("lists recipes with a photo first when only filters are used", () => {
    expect(titles("", { cuisines: ["Indian"] })).toEqual(["Chicken Curry", "Red Lentil Dal"]);
  });

  it("counts the chosen filters and turns a choice on and off", () => {
    expect(filterCount(noFilters())).toBe(0);
    expect(
      filterCount({
        diets: ["vegan"],
        courses: ["main"],
        cuisines: ["Thai", "Indian"],
        maxIngredients: 8,
        macros: { protein: "high" },
        usePantry: true,
      }),
    ).toBe(7);
    expect(toggled(["vegan"], "vegetarian")).toEqual(["vegan", "vegetarian"]);
    expect(toggled(["vegan", "vegetarian"], "vegan")).toEqual(["vegetarian"]);
  });

  it("offers the cuisines found in the recipes, most common first", () => {
    expect(cuisineOptions([...mealdb, ...wikibooks])).toEqual([
      { name: "Indian", count: 2 },
      { name: "Italian", count: 2 },
    ]);
  });
});

describe("using the profile", () => {
  const empty: Profile = { diets: [], allergies: [], favoriteCuisines: [], goals: {}, dislikes: [] };
  const shaped = (changes: Partial<Profile>) => {
    const profile = { ...empty, ...changes };
    const found = findRecipes([mealdb, wikibooks], "", filtersWithProfile(noFilters(), profile), facts);
    const result = applyProfile(found, profile, facts);
    return { titles: result.recipes.map((recipe) => recipe.title), hidden: result.hiddenForAllergies };
  };

  it("counts as set only when it has something in it", () => {
    expect(profileIsSet(empty)).toBe(false);
    expect(profileIsSet({ ...empty, favoriteCuisines: ["Thai"] })).toBe(true);
  });

  it("applies the profile's diets on top of the chosen filters", () => {
    expect(shaped({ diets: ["vegan"] }).titles).toEqual(["Plain Rice", "Red Lentil Dal"]);
    const both = filtersWithProfile(
      { ...noFilters(), diets: ["vegan"] },
      { ...empty, diets: ["vegan", "gluten-free"] },
    );
    expect(both.diets).toEqual(["vegan", "gluten-free"]);
  });

  it("hides recipes that contain or may contain an allergen, and counts them", () => {
    expect(shaped({ allergies: ["tree-nuts"] }).hidden).toBe(1);
    expect(shaped({ allergies: ["tree-nuts"] }).titles).not.toContain("Pesto Pasta");
    expect(shaped({ allergies: ["gluten"] }).titles).not.toContain("Tiramisu");
    expect(shaped({ allergies: ["milk"], diets: ["vegetarian"] })).toEqual({
      titles: ["Plain Rice", "Red Lentil Dal"],
      hidden: 2,
    });
  });

  it("hides recipes that use a food the person doesn't like, and counts them", () => {
    const withPesto = { ...pesto, ingredients: [ingredient("basil"), ingredient("Kalamata olives")] };
    const profile = { ...empty, dislikes: ["olive"] };
    const result = applyProfile([withPesto, dal], profile, facts);
    expect(result.recipes.map((recipe) => recipe.title)).toEqual(["Red Lentil Dal"]);
    expect(result).toMatchObject({ hiddenForDislikes: 1, hiddenForAllergies: 0 });
    expect(profileIsSet(profile)).toBe(true);
  });

  it("puts favorite cuisines first and keeps the order otherwise", () => {
    const others = (titles: string[]) => titles.filter((title) => !["Pesto Pasta", "Tiramisu"].includes(title));
    const without = shaped({}).titles;
    const withItalian = shaped({ favoriteCuisines: ["Italian"] }).titles;
    expect(withItalian.slice(0, 2).sort()).toEqual(["Pesto Pasta", "Tiramisu"]);
    expect(others(withItalian)).toEqual(others(without));
  });
});

describe("cuisine names", () => {
  it("writes every source's wording the same way", () => {
    expect(cuisineName("France")).toBe("French");
    expect(cuisineName("United States")).toBe("American");
    expect(cuisineName("Cuisine of the United Kingdom")).toBe("British");
    expect(cuisineName("Southern cuisine")).toBe("American");
    expect(cuisineName("Saudi Arabian")).toBe("Saudi Arabian");
    expect(cuisineName("Unknown")).toBeNull();
    expect(cuisineName("African cuisines")).toBeNull();
  });

  it("only reads a category as a cuisine when it is written as one", () => {
    expect(cuisineFromCategory("Thai recipes")).toBe("Thai");
    expect(cuisineFromCategory("Turkey recipes")).toBeNull();
    expect(cuisineFromCategory("Recipes using butter")).toBeNull();
  });
});

describe("courses and diets a source names", () => {
  it("reads whole category names only", () => {
    expect(coursesFromLabels(["Recipes for dessert"])).toEqual(["dessert"]);
    expect(coursesFromLabels(["Side dish recipes", "Sauces"])).toEqual(["side", "sauce"]);
    expect(coursesFromLabels(["Beef"])).toEqual([]);
    expect(coursesOf({ category: "Starter" })).toEqual(["starter"]);
    expect(coursesOf({ courses: ["drink"], category: "Dessert" })).toEqual(["drink"]);
  });

  it("reads a claimed diet, counting a vegan one as vegetarian too", () => {
    expect(dietsFromLabels(["Vegan"])).toEqual(["vegetarian", "vegan"]);
    expect(dietsFromLabels(["Vegetarian"])).toEqual(["vegetarian"]);
    expect(dietsFromLabels(["Seafood"])).toEqual([]);
  });
});

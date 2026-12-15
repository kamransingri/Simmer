import { beforeEach, describe, expect, it } from "vitest";
import {
  fromStored,
  loadWikibooks,
  lookupWikibooksRecipe,
  resetWikibooksForTests,
  type StoredWikibooksRecipe,
  toStored,
  wikibooksPageUrl,
} from "./wikibooks";

const stored: StoredWikibooksRecipe = {
  pageId: 442369,
  title: "Banana Bread I",
  servings: 0,
  category: "Bread",
  ingredients: [
    ["White sugar", 1, "cup", ""],
    ["Bananas", 3, "", "mashed"],
  ],
  steps: ["Mix.", "Bake."],
};

const respondWith =
  (body: unknown, ok = true) =>
  async () => ({ ok, json: async () => body });
const snapshot = {
  source: "Wikibooks Cookbook",
  license: "CC BY-SA 4.0",
  downloaded: "2026-10-13",
  recipes: [stored, { ...stored, pageId: 7, title: "Chicken Soup", servings: 6, category: "" }],
};

beforeEach(resetWikibooksForTests);

describe("turning the saved form into a recipe", () => {
  it("builds the same kind of recipe as the other sources, with its source and a link to the page", () => {
    expect(fromStored(stored)).toEqual({
      id: "wikibooks-442369",
      title: "Banana Bread I",
      servings: 4,
      servingsAssumed: true,
      ingredients: [
        { name: "White sugar", qty: 1, unit: "cup", note: "" },
        { name: "Bananas", qty: 3, unit: "", note: "mashed" },
      ],
      steps: ["Mix.", "Bake."],
      source: "wikibooks",
      category: "Bread",
      sourceUrl: "https://en.wikibooks.org/wiki/Cookbook:Banana_Bread_I",
    });
  });

  it("uses the servings the page gave, and does not call them a guess", () => {
    const recipe = fromStored({ ...stored, servings: 6, category: "" });
    expect(recipe.servings).toBe(6);
    expect(recipe.servingsAssumed).toBeUndefined();
    expect(recipe.category).toBeUndefined();
  });

  it("saves a recipe in the compact form, with 0 for servings the page did not give", () => {
    const wiki = {
      title: "Pancakes",
      servings: null,
      category: "",
      cuisine: null,
      courses: [],
      statedDiets: [],
      steps: ["Cook."],
      ingredients: [],
    };
    expect(toStored(5, wiki)).toEqual({
      pageId: 5,
      title: "Pancakes",
      servings: 0,
      category: "",
      ingredients: [],
      steps: ["Cook."],
    });
  });

  it("keeps the cuisine, courses and claimed diets the page names, so search can filter by them", () => {
    const wiki = {
      title: "Dal",
      servings: 4,
      category: "",
      cuisine: "Indian",
      courses: ["main" as const],
      statedDiets: ["vegetarian" as const, "vegan" as const],
      steps: ["Cook."],
      ingredients: [],
    };
    const recipe = fromStored(toStored(9, wiki));
    expect(recipe.area).toBe("Indian");
    expect(recipe.courses).toEqual(["main"]);
    expect(recipe.statedDiets).toEqual(["vegetarian", "vegan"]);
  });

  it("writes page links that survive spaces, apostrophes and question marks", () => {
    expect(wikibooksPageUrl("Mac & Cheese?")).toBe("https://en.wikibooks.org/wiki/Cookbook:Mac_%26_Cheese%3F");
    expect(wikibooksPageUrl("'Out of Salad Dressing' Salad Dressing")).toBe(
      "https://en.wikibooks.org/wiki/Cookbook:'Out_of_Salad_Dressing'_Salad_Dressing",
    );
  });
});

describe("loading", () => {
  it("loads the snapshot once per visit", async () => {
    let requests = 0;
    const fetchFn = async () => {
      requests += 1;
      return { ok: true, json: async () => snapshot };
    };
    expect((await loadWikibooks(fetchFn)).map((recipe) => recipe.title)).toEqual(["Banana Bread I", "Chicken Soup"]);
    await loadWikibooks(fetchFn);
    expect(requests).toBe(1);
  });

  it("looks a recipe up by its id", async () => {
    expect((await lookupWikibooksRecipe("wikibooks-7", respondWith(snapshot)))?.title).toBe("Chicken Soup");
    expect(await lookupWikibooksRecipe("wikibooks-999", respondWith(snapshot))).toBeNull();
  });

  it("fails when the file cannot be loaded, and tries again on the next search", async () => {
    await expect(loadWikibooks(respondWith({}, false))).rejects.toThrow();
    expect((await loadWikibooks(respondWith(snapshot))).length).toBe(2);
  });
});

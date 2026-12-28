import { describe, expect, it } from "vitest";
import { type BrowseInput, browseRecipes, DEFAULT_BROWSE } from "./browseRecipes";
import { ingredient, makeRecipe } from "./testSupport";
import type { LogEntry, Recipe } from "./types";

const recipe = (title: string, foods: string[], steps: string[], extra: Partial<Recipe> = {}) =>
  makeRecipe(
    title,
    foods.map((food) => ingredient(food)),
    { id: title, steps, ...extra },
  );

// Oldest first, the order they are saved in.
const stew = recipe("Stew", ["beef", "carrot"], ["Simmer for 2 hours."], { rating: 3 });
const omelette = recipe("Omelette", ["egg"], ["Fry for 12 minutes."], { rating: 5 });
const salmon = recipe("Baked Salmon", ["salmon"], ["Bake for 20 minutes."]);
const stroganoff = recipe("Stroganoff", ["beef"], ["Stir for 3 minutes, then cook until done."]);
const salad = recipe("Salad", ["lettuce"], ["Toss."], { rating: 5 });
const recipes = [stew, omelette, salmon, stroganoff, salad];

const eaten = (recipeId: string, date: string): LogEntry => ({
  id: `${recipeId}${date}`,
  date,
  recipeId,
  title: recipeId,
  servings: 1,
  perServing: [],
  missing: 0,
});

const browse = (changes: Partial<BrowseInput> = {}) =>
  browseRecipes({
    recipes,
    choices: DEFAULT_BROWSE,
    log: [],
    pantry: { items: [], assumeBasics: true },
    foods: null,
    ...changes,
  });
const titles = (changes: Partial<BrowseInput> = {}) => browse(changes).recipes.map((item) => item.title);
const sorted = (sort: BrowseInput["choices"]["sort"], log: LogEntry[] = []) =>
  titles({ choices: { ...DEFAULT_BROWSE, sort }, log });

describe("sorting My recipes", () => {
  it("puts the newest saved recipe first to begin with", () => {
    expect(titles()).toEqual(["Salad", "Stroganoff", "Baked Salmon", "Omelette", "Stew"]);
  });

  it("puts 5-star recipes first with Highest rated, and recipes without stars last", () => {
    expect(sorted("rating")).toEqual(["Salad", "Omelette", "Stew", "Stroganoff", "Baked Salmon"]);
  });

  it("puts the last recipe eaten first with Recently cooked, and never-cooked ones last", () => {
    const log = [eaten("Stew", "2026-12-20"), eaten("Omelette", "2026-12-24"), eaten("Stew", "2026-12-01")];
    expect(sorted("cooked", log)).toEqual(["Omelette", "Stew", "Salad", "Stroganoff", "Baked Salmon"]);
  });

  it("tells two recipes eaten on the same day apart by which was logged last", () => {
    const log = [eaten("Stew", "2026-12-24"), eaten("Omelette", "2026-12-24")];
    expect(sorted("cooked", log).slice(0, 2)).toEqual(["Omelette", "Stew"]);
  });

  it("puts the shortest estimate first with Quickest, and recipes with too few times last", () => {
    expect(sorted("quickest")).toEqual(["Omelette", "Baked Salmon", "Stew", "Salad", "Stroganoff"]);
  });

  it("sorts by name with A–Z", () => {
    expect(sorted("name")).toEqual(["Baked Salmon", "Omelette", "Salad", "Stew", "Stroganoff"]);
  });
});

describe("filtering My recipes", () => {
  const quick = { ...DEFAULT_BROWSE, under30: true };
  const canMake = { ...DEFAULT_BROWSE, inPantry: true };
  const pantryOf = (...names: string[]) => ({ items: names.map((name) => ({ name })), assumeBasics: true });

  it("shows only recipes whose steps add up to less than 30 minutes, and counts the ones it can't tell", () => {
    const result = browse({ choices: quick });
    expect(result.recipes.map((item) => item.title)).toEqual(["Baked Salmon", "Omelette"]);
    expect(result).toMatchObject({ hidden: 3, unknownTime: 2 });
  });

  it("leaves out a recipe of exactly 30 minutes", () => {
    const half = recipe("Half hour", ["egg"], ["Bake for 30 minutes."]);
    expect(titles({ recipes: [half], choices: quick })).toEqual([]);
  });

  it("shows only recipes the pantry has everything for, and a pantry fish covers salmon", () => {
    expect(titles({ choices: canMake, pantry: pantryOf("fish", "egg", "beef") })).toEqual([
      "Stroganoff",
      "Baked Salmon",
      "Omelette",
    ]);
  });

  it("doesn't say the pantry has everything for a recipe that lists no ingredients", () => {
    const blank = recipe("Blank", [], ["Cook."]);
    expect(titles({ recipes: [blank], choices: canMake, pantry: pantryOf("egg") })).toEqual([]);
  });

  it("uses both filters together, with any sort", () => {
    const choices = { sort: "name" as const, under30: true, inPantry: true };
    expect(titles({ choices, pantry: pantryOf("fish", "egg", "beef") })).toEqual(["Baked Salmon", "Omelette"]);
  });

  it("hides nothing without filters", () => {
    expect(browse()).toMatchObject({ hidden: 0, unknownTime: 0 });
  });
});

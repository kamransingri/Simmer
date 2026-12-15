import { describe, expect, it } from "vitest";
import { type ForYouInput, forYouShelves, MAX_SHELVES } from "./forYou";
import { N } from "./nutrition";
import { emptyProfile } from "./state";
import { ingredient, makeRecipe } from "./testSupport";
import type { Allergen, LogEntry, Recipe } from "./types";

const few = (count: number) => Array.from({ length: count }, (_, index) => ingredient(`food ${index}`));
const recipe = (id: string, area: string, ingredients = 8, extra: Partial<Recipe> = {}) =>
  makeRecipe(id, few(ingredients), { id, area, imageUrl: `${id}.jpg`, ...extra });

const curry = recipe("curry", "Indian");
const dal = recipe("dal", "Indian", 4);
const tikka = recipe("tikka", "Indian");
const pizza = recipe("pizza", "Italian", 4);
const pesto = recipe("pesto", "Italian");
const tacos = recipe("tacos", "Mexican", 3);
const all = [curry, dal, tikka, pizza, pesto, tacos];

const eaten = (recipeId: string, date: string): LogEntry => ({
  id: `${recipeId}-${date}`,
  date,
  recipeId,
  title: recipeId,
  servings: 1,
  perServing: new Array<number>(12).fill(0),
  missing: 0,
});

const base: ForYouInput = {
  recipes: all,
  viewed: [],
  log: [],
  profile: emptyProfile(),
  useProfile: true,
  facts: { diets: new Map(), macros: new Map(), allergens: new Map() },
  todayTotals: new Array<number>(12).fill(0),
  today: "2026-10-25",
};
const shelves = (changes: Partial<ForYouInput>) => forYouShelves({ ...base, ...changes });
const ids = (recipes: Recipe[]) => recipes.map((entry) => entry.id);

describe("the For you rows", () => {
  it("offers only quick recipes to someone who has done nothing yet", () => {
    const rows = shelves({});
    expect(rows.map((row) => row.key)).toEqual(["quick"]);
    expect(ids(rows[0]?.recipes ?? []).sort()).toEqual(["dal", "pizza", "tacos"]);
  });

  it("starts with recently opened recipes and meals eaten most often", () => {
    const rows = shelves({
      viewed: ["pesto", "curry"],
      log: [eaten("tacos", "2026-10-20"), eaten("dal", "2026-10-21"), eaten("tacos", "2026-10-22")],
    });
    expect(rows[0]).toMatchObject({ key: "recent", title: "Pick up where you left off" });
    expect(ids(rows[0]?.recipes ?? [])).toEqual(["pesto", "curry"]);
    expect(rows[1]?.key).toBe("again");
    expect(ids(rows[1]?.recipes ?? [])).toEqual(["tacos", "dal"]);
  });

  it("suggests more of the cuisine opened and eaten most, leaving out what was already tried", () => {
    const like = shelves({ viewed: ["curry"] }).find((row) => row.key === "like");
    expect(like?.reason).toBe("Indian recipes, like curry");
    expect(ids(like?.recipes ?? []).sort()).toEqual(["dal", "tikka"]);
  });

  it("suggests favorite cuisines from the profile", () => {
    const profile = { ...emptyProfile(), favoriteCuisines: ["Italian"] };
    const row = shelves({ profile }).find((entry) => entry.key === "cuisines");
    expect(row?.reason).toBe("Italian");
    expect(ids(row?.recipes ?? []).sort()).toEqual(["pesto", "pizza"]);
  });

  it("suggests recipes high in the macronutrient furthest from today's goal", () => {
    const facts = {
      ...base.facts,
      macros: new Map([
        ["tikka", { protein: 40, carbs: 20, fat: 40 }],
        ["pizza", { protein: 10, carbs: 60, fat: 30 }],
      ]),
    };
    const totals = [...base.todayTotals];
    totals[N.protein] = 60;
    const profile = { ...emptyProfile(), goals: { protein: 150 } };
    const row = shelves({ profile, facts, todayTotals: totals }).find((entry) => entry.key === "goals");
    expect(row?.title).toBe("High protein, for what's left today");
    expect(row?.reason).toBe("You still need 90 g protein today");
    expect(ids(row?.recipes ?? [])).toEqual(["tikka"]);
    totals[N.protein] = 140;
    expect(shelves({ profile, facts, todayTotals: totals }).some((entry) => entry.key === "goals")).toBe(false);
  });

  it("follows the profile in its suggestions: no allergens, no disliked foods", () => {
    const facts = {
      ...base.facts,
      allergens: new Map([["pizza", { contains: ["milk" as Allergen], mayContain: [] as Allergen[] }]]),
    };
    const withFood = all.map((entry) =>
      entry.id === "dal" ? { ...entry, ingredients: [ingredient("mushrooms"), ...entry.ingredients] } : entry,
    );
    const profile = { ...emptyProfile(), allergies: ["milk" as Allergen], dislikes: ["mushroom"] };
    const quick = shelves({ recipes: withFood, facts, profile }).find((row) => row.key === "quick");
    expect(ids(quick?.recipes ?? [])).toEqual(["tacos"]);
    const off = shelves({ recipes: withFood, facts, profile, useProfile: false }).find((row) => row.key === "quick");
    expect(ids(off?.recipes ?? []).sort()).toEqual(["dal", "pizza", "tacos"]);
  });

  it("never suggests the same recipe in two rows, and shows a few rows at most", () => {
    const profile = { ...emptyProfile(), favoriteCuisines: ["Indian", "Italian", "Mexican"] };
    const rows = shelves({ profile, viewed: ["curry"], log: [eaten("pesto", "2026-10-24")] });
    expect(rows.length).toBeLessThanOrEqual(MAX_SHELVES);
    const suggested = rows.filter((row) => !["recent", "again"].includes(row.key)).flatMap((row) => ids(row.recipes));
    expect(new Set(suggested).size).toBe(suggested.length);
  });

  it("orders suggestions differently from one day to the next, but the same all day", () => {
    const many = Array.from({ length: 30 }, (_, index) => recipe(`r${index}`, "Thai", 3));
    const order = (today: string) => ids(shelves({ recipes: many, today })[0]?.recipes ?? []);
    expect(order("2026-10-25")).toEqual(order("2026-10-25"));
    expect(order("2026-10-25")).not.toEqual(order("2026-10-26"));
  });
});

import { describe, expect, it } from "vitest";
import { mergeData, same } from "./merge";
import { emptyData } from "./state";
import type { AppData, Recipe } from "./types";

const recipe = (id: string, changes: Partial<Recipe> = {}): Recipe => ({
  id,
  title: id,
  servings: 2,
  ingredients: [],
  steps: ["Cook."],
  source: "own",
  ...changes,
});
const having = (changes: Partial<AppData>): AppData => ({ ...emptyData(), ...changes });
const ids = (items: { id: string }[]) => items.map((item) => item.id);

describe("Merging two devices", () => {
  it("keeps what each device added", () => {
    const base = having({ recipes: [recipe("soup")] });
    const laptop = having({ recipes: [recipe("soup"), recipe("stew")] });
    const phone = having({ recipes: [recipe("soup"), recipe("cake")] });
    expect(ids(mergeData(base, laptop, phone, "local").recipes).sort()).toEqual(["cake", "soup", "stew"]);
  });

  it("deletes what one device deleted, and keeps it if the other changed it meanwhile", () => {
    const base = having({ recipes: [recipe("soup"), recipe("stew")] });
    const gone = having({ recipes: [] });
    const edited = having({ recipes: [recipe("soup"), recipe("stew", { note: "less salt" })] });
    expect(ids(mergeData(base, gone, edited, "local").recipes)).toEqual(["stew"]);
    expect(ids(mergeData(base, edited, gone, "local").recipes)).toEqual(["stew"]);
  });

  it("keeps a star from one device and an edit from the other on the same recipe", () => {
    const base = having({ recipes: [recipe("soup")] });
    const starred = having({ recipes: [recipe("soup", { rating: 5 })] });
    const edited = having({ recipes: [recipe("soup", { steps: ["Simmer."] })] });
    expect(mergeData(base, starred, edited, "local").recipes[0]).toMatchObject({ rating: 5, steps: ["Simmer."] });
  });

  it("lets the newer side win when both changed the same thing", () => {
    const base = having({ recipes: [recipe("soup", { title: "Soup" })] });
    const local = having({ recipes: [recipe("soup", { title: "Laptop soup" })] });
    const remote = having({ recipes: [recipe("soup", { title: "Phone soup" })] });
    expect(mergeData(base, local, remote, "local").recipes[0]?.title).toBe("Laptop soup");
    expect(mergeData(base, local, remote, "remote").recipes[0]?.title).toBe("Phone soup");
  });

  it("joins folders of the same name, and what each device filed in one folder", () => {
    const folder = (id: string, name: string, recipeIds: string[]) => ({ id, name, recipeIds });
    const first = having({ folders: [folder("a", "Dinner", ["soup"])] });
    const second = having({ folders: [folder("b", "dinner", ["stew"])] });
    const joined = mergeData(emptyData(), first, second, "local").folders;
    expect(joined).toHaveLength(1);
    expect(joined[0]?.recipeIds.sort()).toEqual(["soup", "stew"]);

    const base = having({ folders: [folder("a", "Dinner", ["soup"])] });
    const more = having({ folders: [folder("a", "Dinner", ["soup", "stew"])] });
    const renamed = having({ folders: [folder("a", "Suppers", ["soup"])] });
    expect(mergeData(base, more, renamed, "local").folders).toEqual([folder("a", "Suppers", ["soup", "stew"])]);
  });

  it("merges the profile, pantry and settings piece by piece", () => {
    const base = emptyData();
    const local = having({
      pantry: { items: [{ name: "rice" }], assumeBasics: false },
      profile: { ...base.profile, diets: ["vegan"], goals: { kcal: 2000 } },
    });
    const remote = having({
      pantry: { items: [{ name: "beans" }], assumeBasics: true },
      profile: { ...base.profile, dislikes: ["olives"], goals: { protein: 90 } },
      settings: { ...base.settings, theme: "dark" },
    });
    const merged = mergeData(base, local, remote, "local");
    expect(merged.pantry.items.map((item) => item.name).sort()).toEqual(["beans", "rice"]);
    expect(merged.pantry.assumeBasics).toBe(false);
    expect(merged.profile).toMatchObject({
      diets: ["vegan"],
      dislikes: ["olives"],
      goals: { kcal: 2000, protein: 90 },
    });
    expect(merged.settings.theme).toBe("dark");
  });

  it("sees no change when only the order of fields differs", () => {
    expect(same({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true);
    expect(same({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(same([1, 2], [2, 1])).toBe(false);
  });
});

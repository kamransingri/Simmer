import { describe, expect, it } from "vitest";
import { fetchCatalog } from "./catalog";

const meal = (id: string, name: string) => ({
  idMeal: id,
  strMeal: name,
  strInstructions: "Cook.",
  strIngredient1: "Rice",
  strMeasure1: "1 cup",
});

describe("fetchCatalog", () => {
  it("combines the recipes from every letter and removes duplicates", async () => {
    const fetchFn = async (url: string) => ({
      ok: true,
      json: async () => ({
        meals: url.endsWith("f=a")
          ? [meal("1", "Apple Pie"), meal("2", "Arepas")]
          : url.endsWith("f=b")
            ? [meal("2", "Arepas"), meal("3", "Bread")]
            : null,
      }),
    });
    const recipes = await fetchCatalog(fetchFn);
    expect(recipes.map((recipe) => recipe.id).sort()).toEqual(["mealdb-1", "mealdb-2", "mealdb-3"]);
  });

  it("still returns what it got when some letters fail", async () => {
    const fetchFn = async (url: string) => {
      if (url.endsWith("f=c")) throw new Error("network");
      return { ok: true, json: async () => ({ meals: url.endsWith("f=a") ? [meal("1", "Apple Pie")] : null }) };
    };
    expect((await fetchCatalog(fetchFn)).map((recipe) => recipe.title)).toEqual(["Apple Pie"]);
  });

  it("fails clearly when the database cannot be reached at all", async () => {
    await expect(
      fetchCatalog(async () => {
        throw new Error("offline");
      }),
    ).rejects.toThrow("did not respond");
  });
});

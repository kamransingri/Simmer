import { describe, expect, it } from "vitest";
import { withSavedFacts } from "./savedFacts";
import { applyProfile, type RecipeFacts } from "./searchFilters";
import { emptyProfile } from "./state";
import { ingredient, makeRecipe, tinyFoodDb } from "./testSupport";

const bundled: RecipeFacts = { diets: new Map(), macros: new Map(), allergens: new Map() };
const profile = { ...emptyProfile(), allergies: ["eggs" as const] };
const omelette = makeRecipe("My omelette", [ingredient("egg", 2)]);
const pasta = makeRecipe("Plain pasta", [ingredient("pasta")]);
const shown = (facts: RecipeFacts) => applyProfile([omelette, pasta], profile, facts).recipes.map((r) => r.title);

describe("allergens and diets of the person's own recipes", () => {
  it("leaves out an own recipe with an allergen from the profile", () => {
    expect(shown(withSavedFacts(bundled, [omelette, pasta], tinyFoodDb()))).toEqual(["Plain pasta"]);
  });

  it("leaves out own recipes that couldn't be checked yet, rather than taking them as fine", () => {
    expect(shown(withSavedFacts(bundled, [omelette, pasta], null))).toEqual([]);
  });

  it("goes by the person's changes to a saved copy, not by the recipe as it was downloaded", () => {
    const copy = { ...omelette, id: "mealdb-1", source: "mealdb" as const };
    const facts = withSavedFacts(bundled, [copy], tinyFoodDb());
    expect(facts.allergens.get("mealdb-1")?.contains).toContain("eggs");
  });

  it("finds the diets an own recipe fits", () => {
    const facts = withSavedFacts(bundled, [omelette], tinyFoodDb());
    expect(facts.diets.get(omelette.id)).toContain("vegetarian");
    expect(facts.diets.get(omelette.id)).not.toContain("vegan");
  });
});

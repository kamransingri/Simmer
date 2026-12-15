import { type Concern, ingredientFinding, isUnchecked } from "./diet";
import type { FoodDb } from "./nutrition";
import type { Allergen, Recipe } from "./types";

/** The common food allergens a profile can list, in the order they are shown, and the code each is stored under. */
export const ALLERGENS: readonly { key: Allergen; label: string; code: string; concern: Concern }[] = [
  { key: "peanuts", label: "Peanuts", code: "P", concern: "peanut" },
  { key: "tree-nuts", label: "Tree nuts", code: "T", concern: "treenut" },
  { key: "milk", label: "Milk", code: "M", concern: "dairy" },
  { key: "eggs", label: "Eggs", code: "E", concern: "egg" },
  { key: "fish", label: "Fish", code: "F", concern: "fish" },
  { key: "shellfish", label: "Shellfish", code: "S", concern: "shellfish" },
  { key: "gluten", label: "Wheat / gluten", code: "W", concern: "gluten" },
  { key: "soy", label: "Soy", code: "Y", concern: "soy" },
  { key: "sesame", label: "Sesame", code: "Z", concern: "sesame" },
];

export function allergenLabel(key: Allergen): string {
  return ALLERGENS.find((allergen) => allergen.key === key)?.label ?? key;
}

/** Which allergens a recipe contains, and which it may contain because an ingredient is too vague to tell. */
export interface AllergenFacts {
  contains: Allergen[];
  mayContain: Allergen[];
}

/** One allergen found in a recipe, with the ingredients that have it. */
export interface AllergenWarning {
  allergen: Allergen;
  /** True for "contains", false for "may contain". */
  certain: boolean;
  ingredients: string[];
}

/**
 * The allergens (of those asked about) the recipe contains or may contain, and the ingredients the app could not
 * look up at all. An unchecked ingredient is only judged by its name, so the person is told which ones to check.
 * Nothing here ever says a recipe is safe: it can only warn.
 */
export function checkAllergens(
  recipe: Pick<Recipe, "ingredients">,
  foods: FoodDb,
  asked: readonly Allergen[] = ALLERGENS.map((allergen) => allergen.key),
): { warnings: AllergenWarning[]; unchecked: string[] } {
  const warnings: AllergenWarning[] = [];
  for (const { key, concern } of ALLERGENS) {
    if (!asked.includes(key)) continue;
    const has: string[] = [];
    const maybe: string[] = [];
    for (const ingredient of recipe.ingredients) {
      const finding = ingredientFinding(ingredient, foods, concern, "none");
      if (finding === "has") has.push(ingredient.name);
      else if (finding === "maybe") maybe.push(ingredient.name);
    }
    if (has.length) warnings.push({ allergen: key, certain: true, ingredients: has });
    else if (maybe.length) warnings.push({ allergen: key, certain: false, ingredients: maybe });
  }
  const unchecked = recipe.ingredients
    .filter((ingredient) => isUnchecked(ingredient, foods))
    .map((ingredient) => ingredient.name);
  return { warnings, unchecked };
}

/** The allergen facts of a recipe, for storing ahead of time. */
export function allergenFacts(recipe: Pick<Recipe, "ingredients">, foods: FoodDb): AllergenFacts {
  const { warnings } = checkAllergens(recipe, foods);
  return {
    contains: warnings.filter((warning) => warning.certain).map((warning) => warning.allergen),
    mayContain: warnings.filter((warning) => !warning.certain).map((warning) => warning.allergen),
  };
}

const BY_CODE = new Map(ALLERGENS.map((allergen) => [allergen.code, allergen.key]));
const CODE_OF = new Map(ALLERGENS.map((allergen) => [allergen.key, allergen.code]));

/** {contains: [milk, eggs], mayContain: [soy]} <-> "ME|Y", to keep the stored file small. */
export function encodeAllergens(facts: AllergenFacts): string {
  const codes = (list: Allergen[]) => list.map((key) => CODE_OF.get(key) ?? "").join("");
  return `${codes(facts.contains)}|${codes(facts.mayContain)}`;
}

export function decodeAllergens(text: string): AllergenFacts {
  const [contains = "", mayContain = ""] = text.split("|");
  const keys = (codes: string) =>
    [...codes].map((code) => BY_CODE.get(code)).filter((key): key is Allergen => key !== undefined);
  return { contains: keys(contains), mayContain: keys(mayContain) };
}

/** True when the recipe contains or may contain any of the allergens. */
export function hasAnyAllergen(facts: AllergenFacts, allergens: readonly Allergen[]): boolean {
  return allergens.some((allergen) => facts.contains.includes(allergen) || facts.mayContain.includes(allergen));
}

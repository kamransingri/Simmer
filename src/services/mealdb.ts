import { coursesFromLabels, dietsFromLabels } from "../domain/courses";
import { cuisineName } from "../domain/cuisines";
import { PLACEHOLDER_SERVINGS } from "../domain/servings";
import { cleanSteps } from "../domain/steps";
import type { Ingredient, Recipe } from "../domain/types";
import { parseMeasure } from "../domain/units";

const API = "https://www.themealdb.com/api/json/v1/1";
export const MEALDB_PREFIX = "mealdb-";

type RawMeal = Record<string, string | null>;
type FetchFn = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

const MAX_INGREDIENTS = 20;

/** Splits instructions into steps. Step numbers that sit on lines of their own are not steps. */
export function splitSteps(instructions: string): string[] {
  return cleanSteps(instructions.split(/\r?\n/));
}

export function mealToRecipe(meal: RawMeal): Recipe {
  const ingredients: Ingredient[] = [];
  for (let i = 1; i <= MAX_INGREDIENTS; i++) {
    const name = meal[`strIngredient${i}`]?.trim();
    if (!name) continue;
    const parsed = parseMeasure(meal[`strMeasure${i}`] ?? "");
    ingredients.push({ name, ...parsed });
  }
  // TheMealDB's category is either a course ("Dessert", "Side") or a main ingredient ("Beef"), and two of them are
  // diets ("Vegetarian", "Vegan"). Only what it actually says is kept; "Beef" is not taken to mean a main course.
  const category = meal.strCategory || undefined;
  const labels = category ? [category] : [];
  const courses = coursesFromLabels(labels);
  const statedDiets = dietsFromLabels(labels);
  return {
    id: `${MEALDB_PREFIX}${meal.idMeal}`,
    title: meal.strMeal ?? "Untitled recipe",
    // TheMealDB never says how many servings a recipe makes, so they are marked as not stated.
    servings: PLACEHOLDER_SERVINGS,
    servingsAssumed: true,
    ingredients,
    steps: splitSteps(meal.strInstructions ?? ""),
    source: "mealdb",
    imageUrl: meal.strMealThumb || undefined,
    category,
    // Written the same way as every other recipe's cuisine: "France" becomes "French"; "Unknown" is left out.
    area: cuisineName(meal.strArea ?? "") ?? (meal.strArea && meal.strArea !== "Unknown" ? meal.strArea : undefined),
    ...(courses.length ? { courses } : {}),
    ...(statedDiets.length ? { statedDiets } : {}),
    sourceUrl: meal.strSource || undefined,
  };
}

async function request(url: string, fetchFn: FetchFn): Promise<Recipe[]> {
  const response = await fetchFn(url);
  if (!response.ok) throw new Error("The recipe database did not respond.");
  const body = (await response.json()) as { meals: RawMeal[] | null };
  return (body.meals ?? []).map(mealToRecipe);
}

/** Searches recipes by dish name. An unknown dish gives an empty list, not an error. */
export function searchMeals(query: string, fetchFn: FetchFn = fetch): Promise<Recipe[]> {
  return request(`${API}/search.php?s=${encodeURIComponent(query.trim())}`, fetchFn);
}

/** Every recipe whose name starts with the letter. */
export function listMealsByLetter(letter: string, fetchFn: FetchFn = fetch): Promise<Recipe[]> {
  return request(`${API}/search.php?f=${encodeURIComponent(letter)}`, fetchFn);
}

export async function lookupMeal(recipeId: string, fetchFn: FetchFn = fetch): Promise<Recipe | null> {
  const mealId = recipeId.slice(MEALDB_PREFIX.length);
  const [recipe] = await request(`${API}/lookup.php?i=${encodeURIComponent(mealId)}`, fetchFn);
  return recipe ?? null;
}

import { commonsPageUrl, commonsPictureUrl, type DishPhoto, photoCaption } from "../domain/dishImages";
import { PLACEHOLDER_SERVINGS } from "../domain/servings";
import type { Course, Diet, Ingredient, Recipe } from "../domain/types";
import type { Unit } from "../domain/units";
import type { WikiRecipe } from "../domain/wikitext";

export const WIKIBOOKS_PREFIX = "wikibooks-";

/** One recipe as saved in public/wikibooks.json. Ingredients are [name, qty, unit, note] to keep the file small. */
export interface StoredWikibooksRecipe {
  pageId: number;
  title: string;
  /** 0 when the page does not say. */
  servings: number;
  category: string;
  /** The cuisine the page names. Left out when it names none, like the fields below. */
  cuisine?: string;
  courses?: Course[];
  statedDiets?: Diet[];
  ingredients: [string, number, string, string][];
  steps: string[];
  /** A free photo, found by `npm run update:wikibooks-images`. Left out when there is none. */
  image?: DishPhoto;
}

export interface WikibooksSnapshot {
  source: string;
  license: string;
  downloaded: string;
  recipes: StoredWikibooksRecipe[];
}

export function toStored(pageId: number, recipe: WikiRecipe, image?: DishPhoto): StoredWikibooksRecipe {
  return {
    pageId,
    title: recipe.title,
    servings: recipe.servings ?? 0,
    category: recipe.category,
    ...(recipe.cuisine ? { cuisine: recipe.cuisine } : {}),
    ...(recipe.courses.length ? { courses: recipe.courses } : {}),
    ...(recipe.statedDiets.length ? { statedDiets: recipe.statedDiets } : {}),
    ingredients: recipe.ingredients.map(({ name, qty, unit, note }) => [name, qty, unit, note]),
    steps: recipe.steps,
    ...(image ? { image } : {}),
  };
}

/** The page on Wikibooks, which is where the recipe's authors are listed (its "History" tab). */
export function wikibooksPageUrl(title: string): string {
  const path = encodeURI(`Cookbook:${title.replaceAll(" ", "_")}`).replace(
    /[?#&+]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `https://en.wikibooks.org/wiki/${path}`;
}

export function fromStored(stored: StoredWikibooksRecipe): Recipe {
  const ingredients: Ingredient[] = stored.ingredients.map(([name, qty, unit, note]) => ({
    name,
    qty,
    unit: unit as Unit,
    note,
  }));
  return {
    id: `${WIKIBOOKS_PREFIX}${stored.pageId}`,
    title: stored.title,
    servings: stored.servings || PLACEHOLDER_SERVINGS,
    ...(stored.servings ? {} : { servingsAssumed: true }),
    ingredients,
    steps: stored.steps,
    source: "wikibooks",
    category: stored.category || undefined,
    ...(stored.cuisine ? { area: stored.cuisine } : {}),
    ...(stored.courses ? { courses: stored.courses } : {}),
    ...(stored.statedDiets ? { statedDiets: stored.statedDiets } : {}),
    sourceUrl: wikibooksPageUrl(stored.title),
    ...(stored.image
      ? {
          imageUrl: commonsPictureUrl(stored.image, "page"),
          thumbnailUrl: commonsPictureUrl(stored.image, "card"),
          imageCredit: { text: photoCaption(stored.image), url: commonsPageUrl(stored.image.file) },
        }
      : {}),
  };
}

type FetchFn = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

let loading: Promise<Recipe[]> | null = null;

/** Every Wikibooks recipe, downloaded once per visit (the browser keeps its own copy after that). */
export function loadWikibooks(fetchFn: FetchFn = fetch): Promise<Recipe[]> {
  loading ??= (async () => {
    const response = await fetchFn(`${import.meta.env.BASE_URL}wikibooks.json`);
    if (!response.ok) throw new Error("The Wikibooks recipes did not load.");
    const snapshot = (await response.json()) as WikibooksSnapshot;
    return snapshot.recipes.map(fromStored);
  })().catch((error: unknown) => {
    loading = null; // so a later search tries again
    throw error;
  });
  return loading;
}

/** Forgets what was loaded. Only the tests need this. */
export function resetWikibooksForTests(): void {
  loading = null;
}

export async function lookupWikibooksRecipe(recipeId: string, fetchFn: FetchFn = fetch): Promise<Recipe | null> {
  return (await loadWikibooks(fetchFn)).find((recipe) => recipe.id === recipeId) ?? null;
}

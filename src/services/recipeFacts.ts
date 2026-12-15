import { decodeAllergens } from "../domain/allergens";
import type { RecipeFacts } from "../domain/searchFilters";
import type { Diet } from "../domain/types";

/**
 * public/recipe-facts.json, made by `npm run update:facts`: by recipe id, the diets each recipe was checked to fit,
 * its share of calories from protein, carbs and fat as [protein, carbs, fat] in percent, and the allergens it
 * contains and may contain, as codes ("ME|Y": contains milk and eggs, may contain soy; see allergens.ts).
 */
export interface RecipeFactsSnapshot {
  made: string;
  checked: number;
  diets: Record<string, Diet[]>;
  macros: Record<string, [number, number, number]>;
  allergens: Record<string, string>;
}

type FetchFn = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

let loading: Promise<RecipeFacts> | null = null;

/** The facts for every searchable recipe, loaded once per visit. */
export function loadRecipeFacts(fetchFn: FetchFn = fetch): Promise<RecipeFacts> {
  loading ??= (async () => {
    const response = await fetchFn(`${import.meta.env.BASE_URL}recipe-facts.json`);
    if (!response.ok) throw new Error("The diet and nutrition information did not load.");
    const snapshot = (await response.json()) as RecipeFactsSnapshot;
    return {
      diets: new Map(Object.entries(snapshot.diets)),
      macros: new Map(
        Object.entries(snapshot.macros).map(([id, [protein, carbs, fat]]) => [id, { protein, carbs, fat }]),
      ),
      allergens: new Map(Object.entries(snapshot.allergens).map(([id, codes]) => [id, decodeAllergens(codes)])),
    };
  })().catch((error: unknown) => {
    loading = null; // so a later search tries again
    throw error;
  });
  return loading;
}

/** Forgets what was loaded. Only the tests need this. */
export function resetRecipeFactsForTests(): void {
  loading = null;
}

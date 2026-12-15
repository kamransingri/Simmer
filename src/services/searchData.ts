import type { RecipeFacts } from "../domain/searchFilters";
import type { Recipe } from "../domain/types";
import { loadMealdbCatalog } from "./catalog";
import { loadRecipeFacts } from "./recipeFacts";
import { loadWikibooks } from "./wikibooks";

/** Every searchable recipe and what was worked out about each, loaded once per visit. */
export interface SearchData {
  mealdb: Recipe[];
  wikibooks: Recipe[];
  facts: RecipeFacts;
  /** True when TheMealDB's or Wikibooks' recipes could not be loaded. */
  incomplete: boolean;
  /** True when the diet and nutrition facts could not be loaded. */
  factsMissing: boolean;
}

let data: SearchData | null = null;
let loading: Promise<SearchData> | null = null;

/** What has been loaded so far, or null before the first load finishes. */
export const searchData = (): SearchData | null => data;

/**
 * Loads both recipe collections and the diet and nutrition facts, for search and the For you screen. A collection or
 * the facts file that fails to load is noted rather than fatal; only when neither collection loads is it an error.
 * After a partial load the next call tries again.
 */
export function loadSearchData(): Promise<SearchData> {
  if (data && !data.incomplete && !data.factsMissing) return Promise.resolve(data);
  loading ??= (async () => {
    const [mealdb, wikibooks, facts] = await Promise.allSettled([
      loadMealdbCatalog(),
      loadWikibooks(),
      loadRecipeFacts(),
    ]);
    if (mealdb.status === "rejected" && wikibooks.status === "rejected") throw new Error("No recipes could be loaded.");
    data = {
      mealdb: mealdb.status === "fulfilled" ? mealdb.value : [],
      wikibooks: wikibooks.status === "fulfilled" ? wikibooks.value : [],
      facts: facts.status === "fulfilled" ? facts.value : { diets: new Map(), macros: new Map(), allergens: new Map() },
      incomplete: mealdb.status === "rejected" || wikibooks.status === "rejected",
      factsMissing: facts.status === "rejected",
    };
    return data;
  })().finally(() => {
    loading = null;
  });
  return loading;
}

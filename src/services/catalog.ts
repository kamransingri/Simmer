import type { Recipe } from "../domain/types";
import { listMealsByLetter } from "./mealdb";

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const DB_NAME = "mise-catalog";
const STORE = "catalog";
// Change the key when the way recipes are read changes, so copies saved by older versions are not reused.
const KEY = "recipes-v3";

type FetchFn = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/**
 * Downloads the whole TheMealDB recipe collection (one request per starting letter, run together).
 * A few failed letters are tolerated; if every request fails it throws so the caller can say so.
 */
export async function fetchCatalog(fetchFn: FetchFn = fetch): Promise<Recipe[]> {
  const results = await Promise.allSettled(Array.from(LETTERS, (letter) => listMealsByLetter(letter, fetchFn)));
  const byId = new Map<string, Recipe>();
  let succeeded = 0;
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    succeeded += 1;
    for (const recipe of result.value) byId.set(recipe.id, recipe);
  }
  if (succeeded === 0) throw new Error("The recipe database did not respond.");
  return [...byId.values()];
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** The recipes saved by an earlier visit, or null if there are none or the browser will not say. */
export async function loadCachedCatalog(): Promise<Recipe[] | null> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).get(KEY);
      request.onsuccess = () =>
        resolve(Array.isArray(request.result) && request.result.length ? (request.result as Recipe[]) : null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
}

/** Every TheMealDB recipe: the copy kept on this device if there is one, else downloaded once and kept. */
export async function loadMealdbCatalog(): Promise<Recipe[]> {
  const cached = await loadCachedCatalog();
  if (cached) return cached;
  const fresh = await fetchCatalog();
  void saveCachedCatalog(fresh);
  return fresh;
}

/** Keeps a copy in the browser so the next visit does not need the network. A failure is harmless. */
export async function saveCachedCatalog(recipes: Recipe[]): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).put(recipes, KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } catch {
    // Without a saved copy the catalog is simply downloaded again next time.
  }
}

import { ALLERGENS } from "./allergens";
import { isTextSize, isTheme } from "./appearance";
import { cleanBody } from "./bodyGoals";
import { cuisineName } from "./cuisines";
import { cleanNote, isDateString } from "./daily";
import { cleanCooking, cleanDayRules } from "./dayRules";
import { DIETS } from "./diet";
import { cleanDislike, MAX_DISLIKES } from "./dislikes";
import { GOALS } from "./goals";
import { cleanLeftovers, type LeftoverOffer, leftoverMeal, MAX_LEFTOVERS, servingsToEat } from "./leftovers";
import { NUTRIENT_COUNT } from "./nutrition";
import { isMealTime } from "./plans";
import { cleanRatingAndNote, yourStarsAndNote } from "./recipeNotes";
import { PLACEHOLDER_SERVINGS, withoutServings, withServings } from "./servings";
import { cleanSteps, hasBrokenSteps } from "./steps";
import { stockKey } from "./stock";
import type {
  Allergen,
  AppData,
  Diet,
  Folder,
  Goals,
  LogEntry,
  PantryItem,
  PlannedMeal,
  Profile,
  Recipe,
  Settings,
  ShoppingItem,
  UsualFood,
} from "./types";
import { DEFAULT_UNIT_SYSTEM, isUnitSystem } from "./unitSystem";
import { UNIT_OPTIONS, type Unit } from "./units";
import { cleanUsualFoods, MAX_USUAL_FOODS, usualFor } from "./usualFoods";

export const STORAGE_KEY = "mise.v1";

export const MAX_PANTRY_ITEMS = 300;
export const MAX_LOG_ENTRIES = 5000;

export function emptyData(): AppData {
  return {
    recipes: [],
    folders: [],
    pantry: { items: [], assumeBasics: true },
    shopping: [],
    log: [],
    plans: [],
    profile: emptyProfile(),
    viewed: [],
    settings: { units: DEFAULT_UNIT_SYSTEM, theme: "system", textSize: "normal" },
    usualFoods: [],
    leftovers: [],
  };
}

export function emptyProfile(): Profile {
  return { diets: [], allergies: [], favoriteCuisines: [], goals: {}, dislikes: [] };
}

/** How many recently opened recipes are remembered. */
export const MAX_VIEWED = 30;

/** Notes that a recipe was opened, moving it to the front if it was opened before. */
export function recordView(data: AppData, recipeId: string): AppData {
  if (data.viewed[0] === recipeId) return data;
  return { ...data, viewed: [recipeId, ...data.viewed.filter((id) => id !== recipeId)].slice(0, MAX_VIEWED) };
}

/** Saves the person's profile. */
export function setProfile(data: AppData, profile: Profile): AppData {
  return { ...data, profile: cleanProfile(profile) };
}

export function newId(prefix: string): string {
  const random = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
  return `${prefix}-${random.slice(0, 8)}`;
}

/**
 * Adds the recipe, or replaces the saved copy with the same id. The person's stars and note on the saved copy are kept,
 * since an edited recipe or the search's copy of it doesn't carry them; `rateRecipe` and `setRecipeNote` change them.
 */
export function saveRecipe(data: AppData, recipe: Recipe): AppData {
  const exists = data.recipes.some((saved) => saved.id === recipe.id);
  const recipes = exists
    ? data.recipes.map((saved) => (saved.id === recipe.id ? { ...recipe, ...yourStarsAndNote(saved) } : saved))
    : [...data.recipes, recipe];
  return { ...data, recipes };
}

export function deleteRecipe(data: AppData, recipeId: string): AppData {
  return {
    ...data,
    recipes: data.recipes.filter((recipe) => recipe.id !== recipeId),
    folders: data.folders.map((folder) => ({
      ...folder,
      recipeIds: folder.recipeIds.filter((id) => id !== recipeId),
    })),
  };
}

/** Creates a folder. Returns null for a blank or duplicate name. */
/** What is wrong with a name for a new folder, or null when it can be used. */
export function folderNameProblem(data: AppData, name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Type a name for the folder first.";
  const taken = data.folders.find((folder) => folder.name.toLowerCase() === trimmed.toLowerCase());
  return taken ? `You already have a folder called "${taken.name}". Pick another name.` : null;
}

export function addFolder(data: AppData, name: string): { data: AppData; folder: Folder } | null {
  const trimmed = name.trim();
  if (!trimmed || data.folders.some((folder) => folder.name.toLowerCase() === trimmed.toLowerCase())) return null;
  const folder: Folder = { id: newId("folder"), name: trimmed, recipeIds: [] };
  return { data: { ...data, folders: [...data.folders, folder] }, folder };
}

export function deleteFolder(data: AppData, folderId: string): AppData {
  return { ...data, folders: data.folders.filter((folder) => folder.id !== folderId) };
}

/**
 * Puts the recipe in the folder, or takes it out if it is already there.
 * Adding also saves the recipe to the library, so a searched recipe is kept.
 */
export function toggleInFolder(data: AppData, folderId: string, recipe: Recipe): AppData {
  const withRecipe = saveRecipe(data, recipe);
  return {
    ...withRecipe,
    folders: withRecipe.folders.map((folder) => {
      if (folder.id !== folderId) return folder;
      const isIn = folder.recipeIds.includes(recipe.id);
      return {
        ...folder,
        recipeIds: isIn ? folder.recipeIds.filter((id) => id !== recipe.id) : [...folder.recipeIds, recipe.id],
      };
    }),
  };
}

/**
 * Moves a saved recipe into one folder, taking it out of any others, as dragging it onto a folder does. With
 * `folderId` null (dropped on "All recipes") it is taken out of every folder but stays saved.
 */
export function moveToFolder(data: AppData, recipeId: string, folderId: string | null): AppData {
  if (!data.recipes.some((recipe) => recipe.id === recipeId)) return data;
  return {
    ...data,
    folders: data.folders.map((folder) => {
      const others = folder.recipeIds.filter((id) => id !== recipeId);
      return { ...folder, recipeIds: folder.id === folderId ? [...others, recipeId] : others };
    }),
  };
}

export function foldersContaining(data: AppData, recipeId: string): Set<string> {
  return new Set(data.folders.filter((folder) => folder.recipeIds.includes(recipeId)).map((folder) => folder.id));
}

export function recipesInFolder(data: AppData, folderId: string): Recipe[] {
  const folder = data.folders.find((candidate) => candidate.id === folderId);
  if (!folder) return [];
  return data.recipes.filter((recipe) => folder.recipeIds.includes(recipe.id));
}

/**
 * Adds foods to the saved pantry. A food already there (ignoring capital letters) is not added twice:
 * if the new entry has an amount it replaces the old amount, otherwise the old one is kept.
 */
export function addPantryItems(data: AppData, items: PantryItem[]): { data: AppData; added: number; updated: number } {
  const pantryItems = [...data.pantry.items];
  let added = 0;
  let updated = 0;
  for (const item of items) {
    const name = item.name.trim();
    if (!name) continue;
    const index = pantryItems.findIndex((existing) => stockKey(existing.name) === stockKey(name));
    if (index >= 0) {
      if (item.qty !== undefined) {
        pantryItems[index] = { ...(pantryItems[index] as PantryItem), qty: item.qty, unit: item.unit ?? "" };
        updated += 1;
      }
    } else if (pantryItems.length < MAX_PANTRY_ITEMS) {
      pantryItems.push(item.qty === undefined ? { name } : { name, qty: item.qty, unit: item.unit ?? "" });
      added += 1;
    }
  }
  return { data: { ...data, pantry: { ...data.pantry, items: pantryItems } }, added, updated };
}

/** Sets the amount kept of one pantry food, or stops keeping one (null), so it counts as enough for any recipe. */
export function setPantryAmount(data: AppData, name: string, amount: { qty: number; unit: Unit } | null): AppData {
  const items = data.pantry.items.map((item) => {
    if (item.name !== name) return item;
    const { qty: _qty, unit: _unit, ...rest } = item;
    return amount ? { ...rest, qty: amount.qty, unit: amount.unit } : rest;
  });
  return { ...data, pantry: { ...data.pantry, items } };
}

/** Sets the day to use one pantry food by, or takes it away (null). */
export function setPantryUseBy(data: AppData, name: string, useBy: string | null): AppData {
  const items = data.pantry.items.map((item) => {
    if (item.name !== name) return item;
    const { useBy: _useBy, ...rest } = item;
    return useBy ? { ...rest, useBy } : rest;
  });
  return { ...data, pantry: { ...data.pantry, items } };
}

export function removePantryItem(data: AppData, name: string): AppData {
  return { ...data, pantry: { ...data.pantry, items: data.pantry.items.filter((item) => item.name !== name) } };
}

/** What cooking did to one pantry item: the new amount, or null when it was used up and should go. */
export interface PantryChange {
  name: string;
  after: PantryItem | null;
}

export function applyPantryChanges(data: AppData, changes: PantryChange[]): AppData {
  const items = data.pantry.items.flatMap((item): PantryItem[] => {
    const change = changes.find((candidate) => candidate.name === item.name);
    if (!change) return [item];
    return change.after ? [change.after] : [];
  });
  return { ...data, pantry: { ...data.pantry, items } };
}

export function clearPantry(data: AppData): AppData {
  return { ...data, pantry: { ...data.pantry, items: [] } };
}

export function setAssumeBasics(data: AppData, assumeBasics: boolean): AppData {
  return { ...data, pantry: { ...data.pantry, assumeBasics } };
}

/** Records meals as eaten. Each keeps the nutrition it has now, so later edits to the recipe do not change history. */
export function addLogEntries(data: AppData, entries: Omit<LogEntry, "id">[]): AppData {
  const room = Math.max(MAX_LOG_ENTRIES - data.log.length, 0);
  const added = entries.slice(0, room).map((entry) => ({ ...entry, id: newId("meal") }));
  return { ...data, log: [...data.log, ...added] };
}

/** Sets a logged meal's note, or clears it when the note is empty. */
export function setLogNote(data: AppData, entryId: string, note: string): AppData {
  const label = cleanNote(note);
  return {
    ...data,
    log: data.log.map((entry) => {
      if (entry.id !== entryId) return entry;
      const { note: _old, ...rest } = entry;
      return label ? { ...rest, note: label } : rest;
    }),
  };
}

export function removeLogEntry(data: AppData, entryId: string): AppData {
  return { ...data, log: data.log.filter((entry) => entry.id !== entryId) };
}

/**
 * Stars a quick-added food, at the amount it was logged. The newest starred food comes first. Returns the data
 * unchanged for a recipe, a food already starred, or a full list (`full` says which).
 */
export function starFood(data: AppData, entry: LogEntry): { data: AppData; full: boolean } {
  if (!entry.food || usualFor(data, entry)) return { data, full: false };
  if (data.usualFoods.length >= MAX_USUAL_FOODS) return { data, full: true };
  const usual: UsualFood = {
    id: newId("usual"),
    foodId: entry.food.id,
    title: entry.title,
    amount: entry.food.amount,
    perServing: entry.perServing,
    ...(entry.note ? { note: entry.note } : {}),
  };
  return { data: { ...data, usualFoods: [usual, ...data.usualFoods] }, full: false };
}

export function unstarFood(data: AppData, usualId: string): AppData {
  return { ...data, usualFoods: data.usualFoods.filter((usual) => usual.id !== usualId) };
}

/** Keeps the servings offered as leftovers, the newest first; the oldest go once there are MAX_LEFTOVERS. */
export function keepLeftovers(data: AppData, offers: LeftoverOffer[]): AppData {
  const kept = offers.map((offer) => ({ ...offer, id: newId("leftover") }));
  return { ...data, leftovers: [...kept, ...data.leftovers].slice(0, MAX_LEFTOVERS) };
}

/**
 * Logs a serving of the leftovers as eaten on `date` and takes it off them; the leftovers go once the last of them is
 * eaten. Returns the data unchanged when there are no such leftovers.
 */
export function eatLeftover(data: AppData, leftoverId: string, date: string): AppData {
  const leftover = data.leftovers.find((kept) => kept.id === leftoverId);
  if (!leftover) return data;
  const left = Math.round((leftover.servings - servingsToEat(leftover)) * 100) / 100;
  const leftovers =
    left > 0
      ? data.leftovers.map((kept) => (kept.id === leftoverId ? { ...kept, servings: left } : kept))
      : data.leftovers.filter((kept) => kept.id !== leftoverId);
  return addLogEntries({ ...data, leftovers }, [leftoverMeal(leftover, date)]);
}

/** Throws the leftovers out. */
export function throwOutLeftover(data: AppData, leftoverId: string): AppData {
  return { ...data, leftovers: data.leftovers.filter((kept) => kept.id !== leftoverId) };
}

export function setLogServings(data: AppData, entryId: string, servings: number): AppData {
  return { ...data, log: data.log.map((entry) => (entry.id === entryId ? { ...entry, servings } : entry)) };
}

/**
 * Gives saved Wikibooks recipes the photo the recipe collection has for them. Recipes saved before photos existed have
 * none. Returns the same object when nothing changes, so the caller can tell.
 */
export function withCatalogPhotos(data: AppData, catalog: readonly Recipe[]): AppData {
  const photographed = new Map(catalog.filter((recipe) => recipe.imageUrl).map((recipe) => [recipe.id, recipe]));
  let changed = false;
  const recipes = data.recipes.map((saved) => {
    const found = saved.source === "wikibooks" && !saved.imageUrl ? photographed.get(saved.id) : undefined;
    if (!found) return saved;
    changed = true;
    return { ...saved, imageUrl: found.imageUrl, thumbnailUrl: found.thumbnailUrl, imageCredit: found.imageCredit };
  });
  return changed ? { ...data, recipes } : data;
}

/** What is stored: the app's data plus the version of the saved shape, so older saves can be upgraded. */
type StoredData = Record<string, unknown> & { version?: number };

/** One saved pantry item. Older saves kept just the name as text, so that is accepted too. */
function cleanPantryItem(value: unknown): PantryItem | null {
  if (typeof value === "string") return value.trim() ? { name: value.trim() } : null;
  const item = value as Partial<PantryItem> | null;
  if (typeof item !== "object" || item === null || typeof item.name !== "string" || !item.name.trim()) return null;
  const name = item.name.trim();
  const hasAmount = typeof item.qty === "number" && Number.isFinite(item.qty) && item.qty > 0;
  const unit = UNIT_OPTIONS.find((candidate) => candidate === item.unit) ?? "";
  const useBy = typeof item.useBy === "string" && isDateString(item.useBy) ? { useBy: item.useBy } : {};
  return hasAmount ? { name, qty: item.qty, unit, ...useBy } : { name, ...useBy };
}

/** The shopping list as saved: each item a food (with an amount, as in the pantry), its id, and whether it is ticked. */
function cleanShopping(value: unknown): ShoppingItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry, index): ShoppingItem[] => {
    const food = cleanPantryItem(entry);
    if (!food) return [];
    const saved = entry as Partial<ShoppingItem>;
    const forRecipe =
      typeof saved.forRecipe === "string" && saved.forRecipe.trim() ? saved.forRecipe.trim() : undefined;
    return [
      {
        ...food,
        id: typeof saved.id === "string" && saved.id ? saved.id : `shopping-${index}`,
        done: saved.done === true,
        ...(forRecipe ? { forRecipe } : {}),
      },
    ];
  });
}

function cleanPantry(value: unknown): AppData["pantry"] {
  const pantry = (value ?? {}) as { items?: unknown; assumeBasics?: unknown };
  const items = Array.isArray(pantry.items) ? pantry.items.flatMap((item) => cleanPantryItem(item) ?? []) : [];
  return { items, assumeBasics: pantry.assumeBasics !== false };
}

/** The profile as saved, keeping only diets, allergens and cuisines the app knows, each once. */
function cleanProfile(value: unknown): Profile {
  const profile = (value ?? {}) as Partial<Record<keyof Profile, unknown>>;
  const known = <T extends string>(list: unknown, allowed: readonly T[]): T[] =>
    Array.isArray(list) ? allowed.filter((item) => list.includes(item)) : [];
  const cuisines = Array.isArray(profile.favoriteCuisines) ? profile.favoriteCuisines : [];
  const body = cleanBody(profile.body);
  return {
    diets: known<Diet>(
      profile.diets,
      DIETS.map((diet) => diet.key),
    ),
    allergies: known<Allergen>(
      profile.allergies,
      ALLERGENS.map((allergen) => allergen.key),
    ),
    favoriteCuisines: [
      ...new Set(cuisines.flatMap((name) => (typeof name === "string" ? (cuisineName(name) ?? []) : []))),
    ],
    goals: cleanGoals(profile.goals),
    dislikes: [
      ...new Set(
        (Array.isArray(profile.dislikes) ? profile.dislikes : []).flatMap((food) =>
          typeof food === "string" ? (cleanDislike(food) ?? []) : [],
        ),
      ),
    ].slice(0, MAX_DISLIKES),
    // Optional: only there once goals were suggested from it.
    ...(body ? { body } : {}),
  };
}

/** Saved goals, keeping only whole numbers in each goal's sensible range. */
function cleanGoals(value: unknown): Goals {
  const saved = (value ?? {}) as Record<string, unknown>;
  const goals: Goals = {};
  for (const { key, min, max } of GOALS) {
    const goal = saved[key];
    if (typeof goal === "number" && Number.isFinite(goal) && goal >= min && goal <= max) goals[key] = Math.round(goal);
  }
  return goals;
}

function cleanViewed(value: unknown): string[] {
  const ids = Array.isArray(value) ? value.filter((id): id is string => typeof id === "string" && id.length > 0) : [];
  return [...new Set(ids)].slice(0, MAX_VIEWED);
}

function isLogEntry(value: unknown): value is LogEntry {
  const entry = value as Partial<LogEntry> | null;
  return (
    typeof entry === "object" &&
    entry !== null &&
    typeof entry.id === "string" &&
    typeof entry.date === "string" &&
    typeof entry.recipeId === "string" &&
    typeof entry.title === "string" &&
    typeof entry.servings === "number" &&
    typeof entry.missing === "number" &&
    (entry.note === undefined || typeof entry.note === "string") &&
    (entry.food === undefined ||
      (typeof entry.food === "object" &&
        entry.food !== null &&
        typeof entry.food.id === "number" &&
        typeof entry.food.amount === "string")) &&
    Array.isArray(entry.perServing) &&
    entry.perServing.length === NUTRIENT_COUNT &&
    entry.perServing.every((amount) => typeof amount === "number")
  );
}

/** The planned meals as saved, dropping any that are not whole (a day, a recipe and a number of servings). */
function cleanPlans(value: unknown): PlannedMeal[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): PlannedMeal[] => {
    const saved = (entry ?? {}) as Partial<PlannedMeal>;
    const whole =
      typeof saved.id === "string" &&
      typeof saved.date === "string" &&
      isDateString(saved.date) &&
      typeof saved.recipeId === "string" &&
      typeof saved.title === "string" &&
      typeof saved.servings === "number" &&
      saved.servings > 0;
    if (!whole) return [];
    const { id, date, recipeId, title, servings } = saved as PlannedMeal;
    return [
      {
        id,
        date,
        recipeId,
        title,
        servings,
        ...(isMealTime(saved.meal) ? { meal: saved.meal } : {}),
        // Optional: plans from before cooking for several days existed are each cooked by themselves.
        ...(typeof saved.batch === "string" ? { batch: saved.batch } : {}),
        ...(saved.cooked === true ? { cooked: true } : {}),
      },
    ];
  });
}

/** Saved settings, with the default for anything missing or unknown. */
function cleanSettings(value: unknown): Settings {
  const saved = (value ?? {}) as Partial<Record<keyof Settings, unknown>>;
  const dayRules = cleanDayRules(saved.dayRules);
  const cooking = cleanCooking(saved.cooking);
  return {
    units: isUnitSystem(saved.units) ? saved.units : DEFAULT_UNIT_SYSTEM,
    theme: isTheme(saved.theme) ? saved.theme : "system",
    textSize: isTextSize(saved.textSize) ? saved.textSize : "normal",
    ...(dayRules ? { dayRules } : {}),
    ...(cooking ? { cooking } : {}),
  };
}

/** Changes some settings, keeping the others. */
export function changeSettings(data: AppData, changes: Partial<Settings>): AppData {
  return { ...data, settings: { ...data.settings, ...changes } };
}

function cleanLog(value: unknown): LogEntry[] {
  return Array.isArray(value) ? value.filter(isLogEntry) : [];
}

/**
 * Servings that were only a guess become "not stated". TheMealDB recipes and pasted ones started at 4 with nothing to
 * tell a guess from an answer, so a 4 on those counts as a guess; any other number was typed by the person. A recipe
 * flagged as not stating its servings but holding a different number was changed by the person, so it is stated.
 */
function markGuessedServings(recipe: Recipe): Recipe {
  const isPlaceholder = recipe.servings === PLACEHOLDER_SERVINGS;
  if (recipe.servingsAssumed) return isPlaceholder ? recipe : withServings(recipe, recipe.servings);
  const mayHaveBeenGuessed = recipe.source === "mealdb" || recipe.source === "imported";
  return mayHaveBeenGuessed && isPlaceholder ? withoutServings(recipe) : recipe;
}

/** A saved recipe with its steps put right if they came apart from their numbers; others are left exactly as written. */
function repairSteps(recipe: Recipe): Recipe {
  return Array.isArray(recipe.steps) && hasBrokenSteps(recipe.steps)
    ? { ...recipe, steps: cleanSteps(recipe.steps) }
    : recipe;
}

/**
 * Upgrades a save one version at a time. Add a step here whenever the saved shape changes;
 * the step at position N turns version N into version N + 1.
 */
const MIGRATIONS: ((stored: StoredData) => StoredData)[] = [
  // 0 -> 1: saves from before the pantry existed get an empty pantry.
  (stored) => ({ ...stored, pantry: cleanPantry(stored.pantry) }),
  // 1 -> 2: saves from before meals could be logged get an empty log.
  (stored) => ({ ...stored, log: cleanLog(stored.log) }),
  // 2 -> 3: pantry items were plain text; they can now carry an amount.
  (stored) => ({ ...stored, pantry: cleanPantry(stored.pantry) }),
  // 3 -> 4: recipes saved with step numbers on lines of their own get real steps.
  (stored) => ({ ...stored, recipes: (stored.recipes as Recipe[]).map(repairSteps) }),
  // 4 -> 5: servings that were only a guess are marked as not stated, so no per-serving number rests on them.
  (stored) => ({ ...stored, recipes: (stored.recipes as Recipe[]).map(markGuessedServings) }),
];

export const DATA_VERSION = MIGRATIONS.length;

/** Reads saved data from its text, upgrading an older version. Null when it is missing or damaged. */
export function readStored(raw: string): AppData | null {
  try {
    let stored = JSON.parse(raw) as StoredData;
    if (!Array.isArray(stored.recipes) || !Array.isArray(stored.folders)) return null;
    for (let version = typeof stored.version === "number" ? stored.version : 0; version < DATA_VERSION; version++) {
      stored = { ...(MIGRATIONS[version] as (stored: StoredData) => StoredData)(stored), version: version + 1 };
    }
    return {
      // Stars and notes are optional, so older saves load as they are; damaged ones are dropped.
      recipes: (stored.recipes as AppData["recipes"]).map(cleanRatingAndNote),
      folders: stored.folders as AppData["folders"],
      pantry: cleanPantry(stored.pantry),
      // Optional: saves from before the shopping list existed start with an empty one.
      shopping: cleanShopping(stored.shopping),
      log: cleanLog(stored.log),
      // Optional: saves from before the calendar existed start with nothing planned.
      plans: cleanPlans(stored.plans),
      // A profile is optional, so saves from before it existed simply get an empty one.
      profile: cleanProfile(stored.profile),
      // Also optional: saves from before it existed start with nothing viewed.
      viewed: cleanViewed(stored.viewed),
      // Optional: saves from before Settings existed start with US units.
      settings: cleanSettings(stored.settings),
      // Optional: saves from before My usual foods existed start with none.
      usualFoods: cleanUsualFoods(stored.usualFoods),
      // Optional: saves from before leftovers existed start with none.
      leftovers: cleanLeftovers(stored.leftovers),
    };
  } catch {
    return null;
  }
}

/** The data saved in this browser, or an empty library if it is missing or damaged. */
export function loadData(storage: Pick<Storage, "getItem">): AppData {
  try {
    return readStored(storage.getItem(STORAGE_KEY) ?? "") ?? emptyData();
  } catch {
    return emptyData();
  }
}

/** Returns false when the browser refused the write (private mode or full storage). */
export function persistData(storage: Pick<Storage, "setItem">, data: AppData): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: DATA_VERSION, ...data }));
    return true;
  } catch {
    return false;
  }
}

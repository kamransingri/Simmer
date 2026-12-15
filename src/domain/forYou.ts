import { cuisineOf } from "./cuisines";
import { GOALS } from "./goals";
import { type Macro, macroLevel } from "./macros";
import { N } from "./nutrition";
import {
  applyProfile,
  filtersWithProfile,
  fitsFilters,
  noFilters,
  profileIsSet,
  type RecipeFacts,
} from "./searchFilters";
import type { LogEntry, Profile, Recipe } from "./types";

/** The rows the For you screen can show, in the order they are offered. */
export type ShelfKey = "recent" | "again" | "goals" | "cuisines" | "like" | "quick";

/** One row of recipes, with a line saying why it fits the person. `recipes` is the whole row, for "See all". */
export interface Shelf {
  key: ShelfKey;
  title: string;
  reason: string;
  recipes: Recipe[];
}

/** Recipes shown in a row before "See all", rows shown at most, and the longest a row's full list gets. */
export const SHELF_PREVIEW = 8;
export const MAX_SHELVES = 4;
const MAX_SHELF_LENGTH = 60;
/** The most ingredients a recipe in "Quick to make" may have. */
const QUICK_INGREDIENTS = 5;
/** A goal counts as "still to go" when at least this share of it is left. */
const GOAL_LEFT_SHARE = 0.25;

export interface ForYouInput {
  /** Every recipe that can be shown; a saved copy should come before the same recipe from a collection. */
  recipes: readonly Recipe[];
  /** Ids of the recipes opened lately, the most recent first. */
  viewed: readonly string[];
  log: readonly LogEntry[];
  profile: Profile;
  /** Whether the profile is switched on for search; the new-recipe rows follow it too. */
  useProfile: boolean;
  facts: RecipeFacts;
  /** What has been eaten so far today, in the order of `N`. */
  todayTotals: readonly number[];
  /** Today as "YYYY-MM-DD"; the new-recipe rows change with it, so the screen is a little different each day. */
  today: string;
}

/** A number from the text that stays the same all day and changes the next ("FNV-1a" hashing). */
export function dailyNumber(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}

/** Recipes with a photo first, then in an order that changes each day. */
function dailyOrder(recipes: readonly Recipe[], today: string): Recipe[] {
  return [...recipes].sort(
    (a, b) =>
      Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl)) ||
      dailyNumber(`${today}${a.id}`) - dailyNumber(`${today}${b.id}`),
  );
}

/** The recipes eaten before, most often first, then most recently. */
function eatenAgain(log: readonly LogEntry[], byId: ReadonlyMap<string, Recipe>): Recipe[] {
  const eaten = new Map<string, { count: number; last: string }>();
  for (const entry of log) {
    const seen = eaten.get(entry.recipeId);
    eaten.set(entry.recipeId, {
      count: (seen?.count ?? 0) + 1,
      last: seen && seen.last > entry.date ? seen.last : entry.date,
    });
  }
  return [...eaten]
    .sort((a, b) => b[1].count - a[1].count || b[1].last.localeCompare(a[1].last))
    .flatMap(([id]) => byId.get(id) ?? []);
}

/** The macronutrient with the most of its goal still to go today, if one has at least a quarter left. */
export function macroStillToGo(
  profile: Profile,
  todayTotals: readonly number[],
): { macro: Macro; left: number } | null {
  let best: { macro: Macro; left: number; share: number } | null = null;
  for (const { key } of GOALS) {
    const goal = profile.goals[key];
    if (key === "kcal" || !goal) continue;
    const left = goal - (todayTotals[N[key]] ?? 0);
    const share = left / goal;
    if (share >= GOAL_LEFT_SHARE && (!best || share > best.share)) best = { macro: key, left, share };
  }
  return best && { macro: best.macro, left: Math.round(best.left) };
}

/** The cuisines the person opens and eats most, with an example of each, most first. */
function likedCuisines(history: readonly Recipe[]): { cuisine: string; example: Recipe }[] {
  const counts = new Map<string, { count: number; example: Recipe }>();
  for (const recipe of history) {
    const cuisine = cuisineOf(recipe);
    if (!cuisine) continue;
    const seen = counts.get(cuisine);
    counts.set(cuisine, { count: (seen?.count ?? 0) + 1, example: seen?.example ?? recipe });
  }
  return [...counts]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 2)
    .map(([cuisine, { example }]) => ({ cuisine, example }));
}

/**
 * The rows for the For you screen, at most MAX_SHELVES, each with something in it. The first two come from what the
 * person did (opened, ate); the rest suggest recipes they have not tried, following their profile when it is on, and
 * a recipe is suggested in only one of them. With no history and no profile, only "Quick to make" is left.
 */
export function forYouShelves(input: ForYouInput): Shelf[] {
  const byId = new Map<string, Recipe>();
  for (const recipe of input.recipes) if (!byId.has(recipe.id)) byId.set(recipe.id, recipe);
  const all = [...byId.values()];

  const recent = input.viewed.flatMap((id) => byId.get(id) ?? []);
  const again = eatenAgain(input.log, byId);
  const tried = new Set([...recent, ...again].map((recipe) => recipe.id));

  const { profile } = input;
  const usingProfile = input.useProfile && profileIsSet(profile);
  const fitting = usingProfile
    ? applyProfile(
        all.filter((recipe) => fitsFilters(recipe, filtersWithProfile(noFilters(), profile), input.facts)),
        profile,
        input.facts,
      ).recipes
    : all;
  const pool = dailyOrder(
    fitting.filter((recipe) => !tried.has(recipe.id)),
    input.today,
  );

  const shelves: Shelf[] = [];
  const suggested = new Set<string>();
  const add = (key: ShelfKey, title: string, reason: string, recipes: readonly Recipe[], fresh: boolean) => {
    const row = (fresh ? recipes.filter((recipe) => !suggested.has(recipe.id)) : recipes).slice(0, MAX_SHELF_LENGTH);
    if (!row.length || shelves.length >= MAX_SHELVES) return;
    if (fresh) for (const recipe of row) suggested.add(recipe.id);
    shelves.push({ key, title, reason, recipes: row });
  };

  add("recent", "Pick up where you left off", "Recipes you opened lately", recent, false);
  add("again", "Make it again", "Meals you've logged with I ate this", again, false);

  const toGo = macroStillToGo(profile, input.todayTotals);
  if (toGo) {
    const label = GOALS.find((goal) => goal.key === toGo.macro)?.label.toLowerCase() ?? toGo.macro;
    const high = pool.filter((recipe) => {
      const shares = input.facts.macros.get(recipe.id);
      return shares !== undefined && macroLevel(toGo.macro, shares[toGo.macro]) === "high";
    });
    add("goals", `High ${label}, for what's left today`, `You still need ${toGo.left} g ${label} today`, high, true);
  }

  if (usingProfile && profile.favoriteCuisines.length) {
    const loved = pool.filter((recipe) => profile.favoriteCuisines.includes(cuisineOf(recipe) ?? ""));
    add("cuisines", "From cuisines you love", profile.favoriteCuisines.join(", "), loved, true);
  }

  const liked = likedCuisines([...recent, ...again]);
  if (liked.length) {
    const names = liked.map((entry) => entry.cuisine);
    const similar = pool.filter((recipe) => names.includes(cuisineOf(recipe) ?? ""));
    const [first] = liked;
    const reason = first ? `${names.join(" and ")} recipes, like ${first.example.title}` : "";
    add("like", "More like what you enjoy", reason, similar, true);
  }

  const quick = pool.filter((recipe) => recipe.ingredients.length <= QUICK_INGREDIENTS);
  add("quick", "Quick to make", `${QUICK_INGREDIENTS} ingredients or fewer`, quick, true);
  return shelves;
}

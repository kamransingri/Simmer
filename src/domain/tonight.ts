/**
 * "What should I make tonight?": a few dinner ideas for the For you screen, each with the reason it was picked.
 * Leftovers come first, since they should be eaten before cooking more. Then recipes are ranked by how much of them
 * the pantry already has and whether they're rich in what is left of today's goals. Recipes with one of the person's
 * allergens or disliked foods, or outside their diets, are never suggested.
 */
import { estimatedMinutes } from "./cookTime";
import { coursesOf } from "./courses";
import { dailyNumber, macroStillToGo } from "./forYou";
import { GOALS } from "./goals";
import { ageInDays, eatByText, freshness } from "./leftovers";
import { macroLevel } from "./macros";
import type { FoodDb } from "./nutrition";
import { type PantryMatch, rankByPantry, standInText } from "./pantry";
import { formatCount } from "./quickAdd";
import { applyProfile, filtersWithProfile, fitsFilters, noFilters, type RecipeFacts } from "./searchFilters";
import type { Leftover, LogEntry, PantryItem, Profile, Recipe } from "./types";

/** Ideas shown at once, and how many "Show me others" goes through before starting again. */
export const IDEAS_SHOWN = 3;
export const IDEAS_KEPT = 15;
/** How many missing ingredients a reason names before saying "and more". */
const NAMED_MISSING = 2;

/** One dinner idea: a recipe (or leftovers) and why it was picked, in one line. */
export interface Idea {
  /** The recipe; null for leftovers whose recipe is no longer saved. */
  recipe: Recipe | null;
  title: string;
  why: string;
  /** Estimated from the step times, or null when the steps give none. */
  minutes: number | null;
  /** Set when the idea is to eat leftovers, which are eaten from Today. */
  leftoverId?: string;
}

export interface TonightInput {
  /** Every recipe that can be suggested, each once, a saved copy before the same recipe from a collection. */
  recipes: readonly Recipe[];
  savedIds: ReadonlySet<string>;
  pantry: { items: PantryItem[]; assumeBasics: boolean };
  foods: FoodDb | null;
  profile: Profile;
  facts: RecipeFacts;
  /** What has been eaten so far today, in the order of `N`. */
  todayTotals: readonly number[];
  today: string;
  log: readonly LogEntry[];
  leftovers: readonly Leftover[];
}

/** The fewest ingredients a found recipe needs to count as a dinner, so a poached egg or ghee isn't suggested. */
export const MIN_DINNER_INGREDIENTS = 5;
/**
 * Below this, the step times add up to too little to say how long a recipe takes (most of its steps gave no time), so
 * no time is shown.
 */
export const MIN_SHOWN_MINUTES = 10;

/** The courses a dinner can be. */
const DINNER_COURSES = new Set(["main", "soup-salad"]);

/**
 * Whether the recipe can be a dinner: the person's own or saved, or a found one with enough ingredients that its source
 * files as a main or a soup or salad. A found recipe filed under no course isn't suggested, since that covers breads,
 * muffins and puddings as well as dinners. TheMealDB files its dinners by their main food ("Beef", "Pasta") and its
 * other recipes by course ("Dessert", "Side"), so one of its recipes with a category that names no course is a dinner.
 */
function couldBeDinner(recipe: Recipe, savedIds: ReadonlySet<string>): boolean {
  if (savedIds.has(recipe.id) || recipe.source === "own" || recipe.source === "imported") return true;
  if (recipe.ingredients.length < MIN_DINNER_INGREDIENTS) return false;
  const courses = coursesOf(recipe);
  if (courses.length) return courses.some((course) => DINNER_COURSES.has(course));
  return recipe.source === "mealdb" && recipe.category !== undefined;
}

/** The estimated minutes, when they're enough to go by. */
function shownMinutes(recipe: Recipe): number | null {
  const minutes = estimatedMinutes(recipe);
  return minutes !== null && minutes >= MIN_SHOWN_MINUTES ? minutes : null;
}

/**
 * "You have everything", or "You have 5 of 7 ingredients; need lemon and cilantro". When a general pantry food stands
 * in for a specific one, it says so: "You have everything for it, using your fish for the salmon fillets".
 */
function pantryReason(match: PantryMatch): string {
  const lacking = [...match.missing, ...match.short.map((item) => item.ingredient)].map(
    // Lowercased, as in a sentence: sources write "Olive Oil".
    (ingredient) => ingredient.name.toLowerCase(),
  );
  const standIns = standInText(match.standIns);
  if (!lacking.length) return standIns ? `You have everything for it, using ${standIns}` : "You have everything for it";
  const named = lacking.slice(0, NAMED_MISSING).join(" and ");
  const more = lacking.length > NAMED_MISSING ? " and more" : "";
  return `You have ${match.have} of ${match.needed} ingredients; need ${named}${more}`;
}

/** The leftovers to eat first, as an idea: the ones to eat soonest that are still good. */
function leftoverIdea(input: TonightInput, byId: ReadonlyMap<string, Recipe>): Idea | null {
  const good = input.leftovers
    .filter((leftover) => freshness(ageInDays(leftover.made, input.today)) !== "throw-out")
    .sort((a, b) => a.made.localeCompare(b.made));
  const first = good[0];
  if (!first) return null;
  const servings = `${formatCount(first.servings)} serving${first.servings === 1 ? "" : "s"}`;
  return {
    recipe: byId.get(first.recipeId) ?? null,
    title: first.title,
    why: `Your leftovers: ${servings} left, ${eatByText(first.made, input.today)}`,
    minutes: null,
    leftoverId: first.id,
  };
}

/**
 * Tonight's ideas, best first: the leftovers to eat soonest, then recipes ranked by how much of them the pantry has
 * (all of it counts most), whether they're high in the macronutrient most left of today's goal, and whether they're
 * the person's own. Only recipes that could be a dinner are suggested (see `couldBeDinner`), recipes eaten today are
 * left out, and equal ones change order each day.
 */
export function tonightIdeas(input: TonightInput): Idea[] {
  const byId = new Map<string, Recipe>();
  for (const recipe of input.recipes) if (!byId.has(recipe.id)) byId.set(recipe.id, recipe);
  const { profile } = input;
  const eatenToday = new Set(input.log.filter((entry) => entry.date === input.today).map((entry) => entry.recipeId));
  // Allergies, dislikes and diets always count here, whether or not the search's profile switch is on.
  const fitting = applyProfile(
    [...byId.values()].filter(
      (recipe) =>
        !eatenToday.has(recipe.id) &&
        recipe.ingredients.length > 0 &&
        couldBeDinner(recipe, input.savedIds) &&
        fitsFilters(recipe, filtersWithProfile(noFilters(), profile), input.facts),
    ),
    profile,
    input.facts,
  ).recipes;

  const matches = new Map<string, PantryMatch>();
  if (input.pantry.items.length) {
    const ranked = rankByPantry(fitting, input.pantry.items, {
      assumeBasics: input.pantry.assumeBasics,
      query: "",
      foods: input.foods,
    });
    for (const match of ranked) matches.set(match.recipe.id, match);
  }
  const toGo = macroStillToGo(profile, input.todayTotals);
  const macroLabel = toGo ? (GOALS.find((goal) => goal.key === toGo.macro)?.label.toLowerCase() ?? toGo.macro) : "";
  const isHigh = (recipe: Recipe) => {
    const shares = toGo ? input.facts.macros.get(recipe.id) : undefined;
    return toGo !== null && shares !== undefined && macroLevel(toGo.macro, shares[toGo.macro]) === "high";
  };

  const score = (recipe: Recipe) => {
    const match = matches.get(recipe.id);
    const covered = match ? match.have / match.needed : 0;
    const complete = match && !match.missing.length && !match.short.length ? 1 : 0;
    return 3 * covered + complete + (isHigh(recipe) ? 1.5 : 0) + (input.savedIds.has(recipe.id) ? 0.5 : 0);
  };
  const ranked = fitting
    .map((recipe) => ({ recipe, score: score(recipe), tie: dailyNumber(`${input.today}${recipe.id}`) }))
    .sort((a, b) => b.score - a.score || a.tie - b.tie)
    .slice(0, IDEAS_KEPT);

  const ideas: Idea[] = ranked.map(({ recipe }) => {
    const match = matches.get(recipe.id);
    const reasons = [
      match ? pantryReason(match) : "",
      isHigh(recipe) && toGo ? `High ${macroLabel}, for the ${toGo.left} g you still need today` : "",
    ].filter(Boolean);
    if (!reasons.length) reasons.push(input.savedIds.has(recipe.id) ? "One of your recipes" : "Something new to try");
    return { recipe, title: recipe.title, why: reasons.join(" · "), minutes: shownMinutes(recipe) };
  });
  const leftovers = leftoverIdea(input, byId);
  return leftovers ? [leftovers, ...ideas.slice(0, IDEAS_KEPT - 1)] : ideas;
}

/** The ideas shown after "Show me others" was pressed `page` times, going round to the first ones again. */
export function ideasPage(ideas: readonly Idea[], page: number): Idea[] {
  if (ideas.length <= IDEAS_SHOWN) return [...ideas];
  const pages = Math.ceil(ideas.length / IDEAS_SHOWN);
  const start = (page % pages) * IDEAS_SHOWN;
  return ideas.slice(start, start + IDEAS_SHOWN);
}

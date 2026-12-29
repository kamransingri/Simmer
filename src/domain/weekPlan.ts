/**
 * "Plan my week for me": a dinner for each empty night of the next 7 days, from the person's saved recipes and new ones
 * from the two collections, mixed up so the same kind of dish doesn't come night after night. Nothing here is saved;
 * the Calendar shows the week first, and keeps it only when the person accepts it.
 */
import { checkAllergens } from "./allergens";
import { usableMinutes } from "./cookTime";
import { cuisineOf } from "./cuisines";
import { shiftDate } from "./daily";
import { ruleFor } from "./dayRules";
import { dietFit } from "./diet";
import { type DishTraits, dishTraits, isFullMeal, sharedTraits } from "./dishTraits";
import { dislikedIn } from "./dislikes";
import { dailyNumber } from "./forYou";
import { ageInDays, EAT_SOON_DAYS, eatByText } from "./leftovers";
import { computeNutrition, type FoodDb, N } from "./nutrition";
import { isBasic, matchPantry, type PantryMatch, planUseUp } from "./pantry";
import { plansOn, weekFrom } from "./plans";
import { applyProfile, filtersWithProfile, fitsFilters, noFilters, type RecipeFacts } from "./searchFilters";
import { servingsKnown } from "./servings";
import { stockKey } from "./stock";
import { isFiledAsDinner, MIN_DINNER_INGREDIENTS, pantryReason } from "./tonight";
import type { AppData, PantryItem, Profile, Recipe } from "./types";

/** The choices for this one week, on top of the person's profile and their usual week. */
export interface WeekOptions {
  /** Which recipes to pick from. */
  from: "both" | "saved" | "new";
  /** Only recipes that use something in the pantry, and those needing the least first. */
  usePantry: boolean;
  /** One cuisine, or "" for any. */
  cuisine: string;
  /** Only recipes whose step times add up to less than this, or null for any. */
  maxMinutes: number | null;
}

export const DEFAULT_WEEK_OPTIONS: WeekOptions = { from: "both", usePantry: false, cuisine: "", maxMinutes: null };

/** One night of the week shown before it is saved. */
export type WeekNight =
  /** A dinner is already planned or eaten; it is left alone. */
  | { kind: "taken"; date: string; title: string }
  | { kind: "leftovers"; date: string; title: string; eatBy: string }
  /** The person's usual week has no dinner on this day. */
  | { kind: "skipped"; date: string }
  | {
      kind: "recipe";
      date: string;
      recipe: Recipe;
      /** Why it was picked, in one line. */
      why: string;
      /** Not one of the person's saved recipes yet. */
      isNew: boolean;
      servings: number;
      servingsKnown: boolean;
      /** The estimated minutes, or null when the steps don't give enough times. */
      minutes: number | null;
      /** How many of its ingredients the pantry covers, after the dinners picked before it. */
      have: number;
      needed: number;
      /** Ingredients that couldn't be checked for the person's allergies. */
      unchecked: string[];
    }
  /** No recipe was left for it. */
  | { kind: "empty"; date: string };

export interface WeekPlan {
  nights: WeekNight[];
  /** What repeats on nights in a row because nothing else fit ("chicken"), for the page to say so. */
  repeats: string[];
  /** How many nights no recipe was left for, and how many saved recipes were passed over, by reason. */
  empty: number;
  notDinners: number;
  offProfile: number;
}

export interface WeekInput {
  data: AppData;
  foods: FoodDb;
  /** The first of the 7 days; days before `today` are left out. */
  start: string;
  today: string;
  /** Servings to plan for each dinner, on days whose rule doesn't say. */
  servings: number;
  /** Every recipe in the collections and what was worked out about them ahead of time, to suggest new ones from. */
  collections?: { recipes: readonly Recipe[]; facts: RecipeFacts };
  options?: WeekOptions;
}

/** A dinner eaten this lately isn't suggested unless little else fits. */
const RECENT_DAYS = 7;
/** The share of a day's calories that makes a sensible dinner. */
const DINNER_CALORIES = { min: 0.2, max: 0.45 };
/** How many of the best-looking recipes are gone through in full for each night: doing so for every one takes seconds. */
const SHORTLIST = 20;
/** From this share of the day's protein goal, a dinner helps toward it. */
const DINNER_PROTEIN = 0.25;

/** The most dinners of one kind, or with one main protein, in a week. */
const MAX_ALIKE = 2;

/** What decides whether and how well a recipe suits the person, whichever night it is for. */
interface Checked {
  profile: Profile;
  foods: FoodDb;
  fits: boolean;
  /** Ingredients that couldn't be checked for their allergies. */
  unchecked: string[];
  goal: { score: number; reason: string };
}

/** Kept between redraws and swaps: there are over a thousand recipes, and only the profile changes the answer. */
const checkedRecipes = new WeakMap<Recipe, Checked>();

function check(recipe: Recipe, profile: Profile, foods: FoodDb): Checked {
  const known = checkedRecipes.get(recipe);
  if (known && known.profile === profile && known.foods === foods) return known;
  const allergies = profile.allergies.length ? checkAllergens(recipe, foods, profile.allergies) : null;
  const fits =
    !allergies?.warnings.length &&
    !dislikedIn(recipe.ingredients, profile.dislikes).length &&
    profile.diets.every((diet) => dietFit(recipe, diet, foods).answer === "yes");
  const result = {
    profile,
    foods,
    fits,
    unchecked: allergies?.unchecked ?? [],
    goal: fits ? goalFit(recipe, profile, foods) : { score: 0, reason: "" },
  };
  checkedRecipes.set(recipe, result);
  return result;
}

const vegetarian = new WeakMap<Recipe, { foods: FoodDb; yes: boolean }>();

function isVegetarian(recipe: Recipe, foods: FoodDb): boolean {
  let known = vegetarian.get(recipe);
  if (known?.foods !== foods) {
    known = { foods, yes: dietFit(recipe, "vegetarian", foods).answer === "yes" };
    vegetarian.set(recipe, known);
  }
  return known.yes;
}

/** How well one serving suits the daily goals, and the reason to show; nothing when the servings aren't stated. */
function goalFit(recipe: Recipe, profile: Profile, foods: FoodDb): { score: number; reason: string } {
  const { kcal, protein } = profile.goals;
  if (!servingsKnown(recipe) || !(kcal || protein)) return { score: 0, reason: "" };
  const { totals } = computeNutrition(recipe, foods);
  const perServing = (nutrient: number) => (totals[nutrient] ?? 0) / recipe.servings;
  const proteinHelps = protein !== undefined && perServing(N.protein) >= protein * DINNER_PROTEIN;
  const share = kcal ? perServing(N.kcal) / kcal : null;
  const caloriesFit = share !== null && share >= DINNER_CALORIES.min && share <= DINNER_CALORIES.max;
  const reason = proteinHelps
    ? `${Math.round(perServing(N.protein))} g protein of your ${protein} g goal`
    : caloriesFit
      ? `About ${Math.round(perServing(N.kcal))} kcal of your ${kcal} kcal goal`
      : "";
  return { score: Number(proteinHelps) + Number(caloriesFit), reason };
}

/** The servings to plan on a date: the usual week's for that day, or the week's own. */
const servingsOn = (input: WeekInput, date: string) =>
  ruleFor(input.data.settings.dayRules, date).servings ?? input.servings;

/** How many times the recipe's written amounts are needed for the servings planned. */
const cookingFactor = (recipe: Recipe, servings: number) => (servingsKnown(recipe) ? servings / recipe.servings : 1);

const scaledRecipes = new WeakMap<Recipe, { factor: number; recipe: Recipe }>();

/** The recipe at `factor` times its amounts; the last one is kept, since the same few are asked for again and again. */
function scaled(recipe: Recipe, factor: number): Recipe {
  if (factor === 1) return recipe;
  let known = scaledRecipes.get(recipe);
  if (known?.factor !== factor) {
    const ingredients = recipe.ingredients.map((item) => ({ ...item, qty: item.qty * factor }));
    known = { factor, recipe: { ...recipe, ingredients } };
    scaledRecipes.set(recipe, known);
  }
  return known.recipe;
}

/** What is left in the pantry after cooking the recipe, so one box of pasta isn't counted for two dinners. */
function afterCooking(stock: PantryItem[], recipe: Recipe, factor: number, foods: FoodDb): PantryItem[] {
  const { changes } = planUseUp(recipe, factor, stock, foods);
  const after = new Map(changes.map((change) => [change.name, change.after]));
  return stock.flatMap((item) => {
    const left = after.get(item.name);
    if (left === undefined) return [item];
    return left ? [left] : [];
  });
}

/** The nights that aren't for a new recipe: a dinner is planned or eaten, or there are leftovers to finish. */
function fixedNights(input: WeekInput, dates: string[]): Map<string, WeekNight> {
  const { data, today } = input;
  const fixed = new Map<string, WeekNight>();
  for (const date of dates) {
    // A meal planned for any time that day may be the dinner, so that night is left alone too.
    const planned = plansOn(data.plans, date).find((plan) => plan.meal === "dinner" || !plan.meal);
    const eaten =
      date === today && data.log.find((meal) => meal.date === date && meal.note?.trim().toLowerCase() === "dinner");
    const title = planned?.title ?? (eaten ? eaten.title : null);
    if (title !== null) fixed.set(date, { kind: "taken", date, title });
    else if (ruleFor(data.settings.dayRules, date).skip) fixed.set(date, { kind: "skipped", date });
  }
  const leftovers = [...data.leftovers].sort((a, b) => a.made.localeCompare(b.made));
  for (const leftover of leftovers) {
    const date = dates.find((day) => !fixed.has(day));
    if (!date || date > shiftDate(leftover.made, EAT_SOON_DAYS) || leftover.servings < servingsOn(input, date))
      continue;
    fixed.set(date, { kind: "leftovers", date, title: leftover.title, eatBy: eatByText(leftover.made, today) });
  }
  return fixed;
}

let latestNew: { key: unknown[]; recipes: Recipe[] } | null = null;

/**
 * The collections' recipes that could be a dinner and suit the profile, going by the facts worked out ahead of time.
 * Kept until something changes, since a swap asks for the same ones again.
 */
function newDinners({ data, collections }: WeekInput): Recipe[] {
  if (!collections) return [];
  const { profile, recipes: saved } = data;
  const key = [collections.recipes, collections.facts, profile, saved];
  if (latestNew?.key.every((part, index) => part === key[index])) return latestNew.recipes;
  const savedIds = new Set(saved.map((recipe) => recipe.id));
  const dinners = collections.recipes.filter(
    (recipe) =>
      !savedIds.has(recipe.id) &&
      recipe.ingredients.length >= MIN_DINNER_INGREDIENTS &&
      isFiledAsDinner(recipe) &&
      isFullMeal(recipe) &&
      fitsFilters(recipe, filtersWithProfile(noFilters(), profile), collections.facts),
  );
  latestNew = { key, recipes: applyProfile(dinners, profile, collections.facts).recipes };
  return latestNew.recipes;
}

/** The recipes the week can be filled from, saved ones first, and why some saved ones can't be. */
function candidates(input: WeekInput): { recipes: Recipe[]; notDinners: number; offProfile: number } {
  const { data, foods, options = DEFAULT_WEEK_OPTIONS } = input;
  const usable = data.recipes.filter((recipe) => recipe.ingredients.length && isFiledAsDinner(recipe));
  const saved = usable.filter((recipe) => check(recipe, data.profile, foods).fits);
  const fresh = options.from === "saved" ? [] : newDinners(input);
  const recipes = [...(options.from === "new" ? [] : saved), ...fresh].filter(
    (recipe) => !options.cuisine || cuisineOf(recipe) === options.cuisine,
  );
  return { recipes, notDinners: data.recipes.length - usable.length, offProfile: usable.length - saved.length };
}

/** Whether the recipe suits what the day allows: the time to cook, and vegetarian or not. */
function suitsDay(recipe: Recipe, date: string, input: WeekInput): boolean {
  const rule = ruleFor(input.data.settings.dayRules, date);
  const limits = [rule.maxMinutes, input.options?.maxMinutes].filter((limit): limit is number => Boolean(limit));
  if (limits.length) {
    const minutes = usableMinutes(recipe);
    if (minutes === null || minutes >= Math.min(...limits)) return false;
  }
  if (rule.food === "vegetarian") {
    const isSaved = input.data.recipes.some((saved) => saved.id === recipe.id);
    if (!isSaved) return input.collections?.facts.diets.get(recipe.id)?.includes("vegetarian") ?? false;
    return isVegetarian(recipe, input.foods);
  }
  return rule.food !== "meat-or-fish" || dishTraits(recipe).hasMeatOrFish;
}

interface Scored {
  recipe: Recipe;
  score: number;
  tie: number;
}

/** Fills the week, keeping the recipes in `keep` (by date) and not using any in `avoid`. */
function fillWeek(input: WeekInput, keep: ReadonlyMap<string, string>, avoid: ReadonlySet<string>): WeekPlan {
  const { data, foods, today, options = DEFAULT_WEEK_OPTIONS } = input;
  const dates = weekFrom(input.start).filter((date) => date >= today);
  const nights = fixedNights(input, dates);
  const { recipes, notDinners, offProfile } = candidates(input);
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const saved = new Map(data.recipes.map((recipe) => [recipe.id, recipe]));
  const recent = new Set(
    data.log.filter((meal) => ageInDays(meal.date, today) < RECENT_DAYS).map((meal) => meal.recipeId),
  );
  const used = new Set([
    ...keep.values(),
    ...data.plans.filter((plan) => dates.includes(plan.date)).map((plan) => plan.recipeId),
    ...data.leftovers.map((leftover) => leftover.recipeId),
  ]);

  // The dinners already known, so the ones picked around them are different.
  const traits = new Map<string, DishTraits>();
  for (const date of dates) {
    const planned = plansOn(data.plans, date).find((plan) => plan.meal === "dinner" || !plan.meal);
    const recipe = planned ? saved.get(planned.recipeId) : byId.get(keep.get(date) ?? "");
    if (recipe) traits.set(date, dishTraits(recipe));
  }
  const besides = (date: string) => [shiftDate(date, -1), shiftDate(date, 1)].flatMap((day) => traits.get(day) ?? []);
  const repeatsNextTo = (recipe: Recipe, date: string) =>
    besides(date).flatMap((other) => sharedTraits(dishTraits(recipe), other));
  const isOverdone = (recipe: Recipe, date: string) => {
    const { kinds, protein } = dishTraits(recipe);
    const others = [...traits].filter(([day]) => day !== date).map(([, other]) => other);
    return (
      kinds.some((kind) => others.filter((other) => other.kinds.includes(kind)).length >= MAX_ALIKE) ||
      (protein !== null && others.filter((other) => other.protein === protein).length >= MAX_ALIKE)
    );
  };

  const open = dates.filter((date) => !nights.has(date));
  const choicesFor = new Map(open.map((date) => [date, recipes.filter((recipe) => suitsDay(recipe, date, input))]));
  // About half saved and half new, when both are asked for; whichever runs out is filled in by the other.
  const quota = { saved: Math.ceil(open.length / 2), fresh: Math.floor(open.length / 2) };
  for (const date of open) {
    const id = keep.get(date);
    if (id && byId.has(id)) quota[saved.has(id) ? "saved" : "fresh"] -= 1;
  }

  let stock = data.pantry.items;
  /** What the dinners so far use, so later ones can share it and less goes to waste. */
  const cooking = new Set<string>();
  const repeats = new Set<string>();
  // The days with the fewest choices are filled first, so an easy day doesn't take the one recipe a strict day can have.
  const order = [...open].sort((a, b) => (choicesFor.get(a)?.length ?? 0) - (choicesFor.get(b)?.length ?? 0));
  for (const date of order) {
    const fitting = choicesFor.get(date) ?? [];
    const kept = fitting.find((recipe) => recipe.id === keep.get(date));
    const servings = servingsOn(input, date);
    const matches = new Map<string, PantryMatch>();
    const matchFor = (recipe: Recipe) => {
      let match = matches.get(recipe.id);
      if (!match) {
        const { assumeBasics } = data.pantry;
        match = matchPantry(scaled(recipe, cookingFactor(recipe, servings)), stock, { assumeBasics, foods });
        matches.set(recipe.id, match);
      }
      return match;
    };
    const free = kept
      ? [kept]
      : fitting.filter(
          (recipe) =>
            !used.has(recipe.id) &&
            !avoid.has(recipe.id) &&
            (!options.usePantry || matchFor(recipe).have + matchFor(recipe).short.length > 0),
        );
    const inQuota = (recipe: Recipe) => quota[saved.has(recipe.id) ? "saved" : "fresh"] > 0;
    const isVaried = (recipe: Recipe) => !repeatsNextTo(recipe, date).length;
    // Each wish is given up only when nothing meets it: first the half-and-half mix, then the limit for the week, and
    // last not having the same thing two nights in a row.
    const varied = free.filter(isVaried);
    const mixed = varied.filter((recipe) => !isOverdone(recipe, date));
    const tiers = [mixed.filter(inQuota), mixed, varied, free];

    const score = (recipe: Recipe) => {
      const match = matchFor(recipe);
      const covered = match.needed ? match.have / match.needed : 0;
      const complete = match.have > 0 && match.have === match.needed;
      const shared = recipe.ingredients.filter((item) => cooking.has(stockKey(item.name))).length;
      return (
        (options.usePantry ? 8 : 3) * covered +
        (complete ? 1 : 0) +
        (recipe.rating ? (recipe.rating - 3) * 0.4 : 0) +
        (data.profile.favoriteCuisines.includes(cuisineOf(recipe) ?? "") ? 0.5 : 0) +
        Math.min(shared, 3) * 0.25 -
        (recent.has(recipe.id) ? 1.5 : 0) -
        (servingsKnown(recipe) ? 0 : 0.5)
      );
    };
    const byScore = (a: Scored, b: Scored) => b.score - a.score || a.tie - b.tie;
    // Every recipe is checked against its own ingredients before it can be picked. Nobody has looked at a new one yet,
    // so one with an ingredient that can't be checked for an allergy is passed over.
    const mayPick = (recipe: Recipe) => {
      const { fits, unchecked } = check(recipe, data.profile, foods);
      return fits && (saved.has(recipe.id) || !unchecked.length);
    };
    const shortlist: Scored[] = [];
    for (const recipes of tiers) {
      const ranked = recipes
        .map((recipe) => ({ recipe, score: score(recipe), tie: dailyNumber(`${input.start}${recipe.id}`) }))
        .sort(byScore);
      for (const entry of ranked) {
        if (shortlist.length >= SHORTLIST) break;
        if (!mayPick(entry.recipe)) continue;
        shortlist.push({ ...entry, score: entry.score + check(entry.recipe, data.profile, foods).goal.score });
      }
      if (shortlist.length) break;
    }
    const best = shortlist.sort(byScore)[0]?.recipe;
    if (!best) {
      nights.set(date, { kind: "empty", date });
      continue;
    }

    const isNew = !saved.has(best.id);
    if (!kept) quota[isNew ? "fresh" : "saved"] -= 1;
    for (const repeat of repeatsNextTo(best, date)) repeats.add(repeat);
    traits.set(date, dishTraits(best));
    used.add(best.id);
    const match = matchFor(best);
    stock = afterCooking(stock, best, cookingFactor(best, servings), foods);
    for (const item of best.ingredients) if (!isBasic(item.name)) cooking.add(stockKey(item.name));
    const { goal, unchecked } = check(best, data.profile, foods);
    const cuisine = cuisineOf(best);
    const why = [match.have ? pantryReason(match) : "", goal.reason].filter(Boolean).join(" · ");
    const otherwise =
      best.rating && best.rating >= 4
        ? `You gave it ${best.rating} stars`
        : cuisine && data.profile.favoriteCuisines.includes(cuisine)
          ? `${cuisine}, one of your favorite cuisines`
          : isNew
            ? "Something new to try"
            : "One of your recipes";
    nights.set(date, {
      kind: "recipe",
      date,
      recipe: best,
      why: why || otherwise,
      isNew,
      servings,
      servingsKnown: servingsKnown(best),
      minutes: usableMinutes(best),
      have: match.have,
      needed: match.needed,
      unchecked,
    });
  }
  const week = dates.flatMap((date) => nights.get(date) ?? []);
  return {
    nights: week,
    repeats: [...repeats],
    empty: week.filter((night) => night.kind === "empty").length,
    notDinners,
    offProfile,
  };
}

/** The recipe picked for each night, by date. */
export function pickedRecipes(week: WeekPlan): Map<string, string> {
  return new Map(week.nights.flatMap((night) => (night.kind === "recipe" ? [[night.date, night.recipe.id]] : [])));
}

/** A dinner for each empty night, best first. */
export const planWeek = (input: WeekInput): WeekPlan => fillWeek(input, new Map(), new Set());

/** The same week again after something it depends on changed, keeping the recipes already picked. */
export const refreshWeek = (input: WeekInput, picked: ReadonlyMap<string, string>): WeekPlan =>
  fillWeek(input, picked, new Set());

/**
 * The week with another recipe on one night, or null when no other recipe fits. `seen` remembers the recipes
 * already turned down for that night (and is added to), so each gets a turn before the first comes back.
 */
export function swapDinner(input: WeekInput, week: WeekPlan, date: string, seen: Set<string>): WeekPlan | null {
  const picked = pickedRecipes(week);
  const current = picked.get(date);
  if (!current) return null;
  picked.delete(date);
  const swapped = (avoid: ReadonlySet<string>) => {
    const next = fillWeek(input, picked, avoid);
    return pickedRecipes(next).has(date) ? next : null;
  };
  seen.add(current);
  const fresh = swapped(seen);
  if (fresh) return fresh;
  seen.clear();
  seen.add(current);
  return swapped(seen);
}

/** The cuisines a week can be narrowed to, A to Z: those of the recipes it could be filled from. */
export function weekCuisines(input: WeekInput): string[] {
  const { recipes } = candidates({ ...input, options: { ...DEFAULT_WEEK_OPTIONS, ...input.options, cuisine: "" } });
  return [...new Set(recipes.flatMap((recipe) => cuisineOf(recipe) ?? []))].sort((a, b) => a.localeCompare(b, "en"));
}

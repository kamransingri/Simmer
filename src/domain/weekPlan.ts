/**
 * "Plan my week": a meal for each empty place in the next 7 days (dinners, and the breakfasts and lunches the person
 * asked for), from their saved recipes and new ones from the two collections. One pot can last a few days, as people
 * cook, and the week is mixed up so the same kind of dish doesn't come again and again. Nothing here is saved; the
 * planner's page shows the week first, and keeps it only when the person accepts it.
 */

import { checkAllergens } from "./allergens";
import { MAX_COOK_DAYS } from "./batches";
import { usableMinutes } from "./cookTime";
import { cuisineOf } from "./cuisines";
import { shiftDate, shortDay } from "./daily";
import { mealsOf, ruleFor } from "./dayRules";
import { dietFit } from "./diet";
import { type DishTraits, dishTraits, isBestFresh, isBreakfast, isFullMeal, sharedTraits } from "./dishTraits";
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
import type { AppData, Goals, MealTime, PantryItem, Profile, Recipe } from "./types";
import { isUseSoon } from "./useBy";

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

/** One place in the week: a meal on a day. */
export interface Slot {
  date: string;
  meal: MealTime;
}

export const slotKey = ({ date, meal }: Slot): string => `${date} ${meal}`;

/** One meal of the week shown before it is saved. */
export type WeekMeal = Slot &
  (
    | { /** Already planned or eaten; it is left alone. */ kind: "taken"; title: string }
    | { kind: "leftovers"; title: string; eatBy: string }
    /** The person's usual week has no dinner on this day. */
    | { kind: "skipped" }
    | {
        kind: "recipe";
        recipe: Recipe;
        /** Why it was picked, in one line. */
        why: string;
        /** Not one of the person's saved recipes yet. */
        isNew: boolean;
        /** The servings eaten at this meal, the days the pot is eaten on (this one first), and all it has to make. */
        servings: number;
        days: string[];
        toCook: number;
        servingsKnown: boolean;
        /** The estimated minutes, or null when the steps don't give enough times. */
        minutes: number | null;
        /** How many of its ingredients the pantry covers, after the meals picked before it. */
        have: number;
        needed: number;
        /** Ingredients that couldn't be checked for the person's allergies. */
        unchecked: string[];
      }
    /** Eaten from the pot cooked for an earlier meal. */
    | { kind: "again"; recipe: Recipe; cookedOn: string; servings: number }
    /** No recipe was left for it. */
    | { kind: "empty" }
  );

/** What a serving of each of a day's meals adds up to, for a day with more than one that can be counted. */
export interface DayTotal {
  date: string;
  kcal: number;
  protein: number;
  counted: number;
  meals: number;
}

export interface WeekPlan {
  meals: WeekMeal[];
  totals: DayTotal[];
  /** What repeats in meals close together because nothing else fit ("chicken"), for the page to say so. */
  repeats: string[];
  /** How many meals no recipe was left for, and how many saved recipes were passed over, by reason. */
  empty: number;
  notMeals: number;
  offProfile: number;
}

export interface WeekInput {
  data: AppData;
  foods: FoodDb;
  /** The first of the 7 days; days before `today` are left out. */
  start: string;
  today: string;
  /** Servings to plan for each meal, on days whose rule doesn't say. */
  servings: number;
  /** How many days one pot is eaten for: 1 cooks every meal fresh. */
  cookDays?: number;
  /** Today's meals it is too late for. */
  past?: readonly MealTime[];
  /** Every recipe in the collections and what was worked out about them ahead of time, to suggest new ones from. */
  collections?: { recipes: readonly Recipe[]; facts: RecipeFacts };
  options?: WeekOptions;
}

/** A dinner eaten this lately isn't suggested unless little else fits. */
const RECENT_DAYS = 7;
/** The share of a day's calories that makes a sensible meal, and of its protein from which the meal helps toward it. */
const SHARES: Record<MealTime, { min: number; max: number; protein: number }> = {
  breakfast: { min: 0.1, max: 0.3, protein: 0.15 },
  lunch: { min: 0.2, max: 0.4, protein: 0.25 },
  snack: { min: 0, max: 0.15, protein: 0.1 },
  dinner: { min: 0.2, max: 0.45, protein: 0.25 },
};
/** The fewest ingredients a new breakfast needs, so a boiled egg isn't suggested as a recipe. */
const MIN_BREAKFAST_INGREDIENTS = 3;
/** How many of the best-looking recipes are gone through in full for each meal: doing so for every one takes seconds. */
const SHORTLIST = 20;

/** The most dishes of one kind, or with one main protein, for every 7 cooked in a week; always at least this many. */
const MAX_ALIKE = 2;

/** What decides whether and how well a recipe suits the person, whichever meal it is for. */
interface Checked {
  profile: Profile;
  foods: FoodDb;
  fits: boolean;
  /** Ingredients that couldn't be checked for their allergies. */
  unchecked: string[];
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

const servingFacts = new WeakMap<Recipe, { foods: FoodDb; kcal: number; protein: number }>();

/** The calories and protein in one serving, or null when the servings aren't stated. */
function perServing(recipe: Recipe, foods: FoodDb): { kcal: number; protein: number } | null {
  if (!servingsKnown(recipe)) return null;
  let known = servingFacts.get(recipe);
  if (known?.foods !== foods) {
    const { totals } = computeNutrition(recipe, foods);
    const each = (nutrient: number) => (totals[nutrient] ?? 0) / recipe.servings;
    known = { foods, kcal: each(N.kcal), protein: each(N.protein) };
    servingFacts.set(recipe, known);
  }
  return known;
}

/** How well one serving suits the daily goals at this meal, and the reason to show; nothing when it can't be told. */
function goalFit(recipe: Recipe, goals: Goals, meal: MealTime, foods: FoodDb): { score: number; reason: string } {
  const { kcal, protein } = goals;
  const serving = kcal || protein ? perServing(recipe, foods) : null;
  if (!serving) return { score: 0, reason: "" };
  const limits = SHARES[meal];
  const proteinHelps = protein !== undefined && serving.protein >= protein * limits.protein;
  const share = kcal ? serving.kcal / kcal : null;
  const caloriesFit = share !== null && share >= limits.min && share <= limits.max;
  const reason = proteinHelps
    ? `${Math.round(serving.protein)} g protein of your ${protein} g goal`
    : caloriesFit
      ? `About ${Math.round(serving.kcal)} kcal of your ${kcal} kcal goal`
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

/** What is left in the pantry after cooking the recipe, so one box of pasta isn't counted for two meals. */
function afterCooking(stock: PantryItem[], recipe: Recipe, factor: number, foods: FoodDb): PantryItem[] {
  const { changes } = planUseUp(recipe, factor, stock, foods);
  const after = new Map(changes.map((change) => [change.name, change.after]));
  return stock.flatMap((item) => {
    const left = after.get(item.name);
    if (left === undefined) return [item];
    return left ? [left] : [];
  });
}

/** The meals that aren't for a new recipe: one is planned or eaten, or there are leftovers to finish. By `slotKey`. */
function fixedMeals(input: WeekInput, slots: readonly Slot[]): Map<string, WeekMeal> {
  const { data, today } = input;
  const fixed = new Map<string, WeekMeal>();
  for (const slot of slots) {
    const { date, meal } = slot;
    const planned = plannedAt(data, slot);
    const eaten =
      date === today && data.log.find((logged) => logged.date === date && logged.note?.trim().toLowerCase() === meal);
    const title = planned?.title ?? (eaten ? eaten.title : null);
    if (title !== null) fixed.set(slotKey(slot), { ...slot, kind: "taken", title });
  }
  const dinners = slots.filter((slot) => slot.meal === "dinner");
  for (const leftover of [...data.leftovers].sort((a, b) => a.made.localeCompare(b.made))) {
    let left = leftover.servings;
    for (const slot of dinners) {
      if (fixed.has(slotKey(slot))) continue;
      left -= servingsOn(input, slot.date);
      if (left < 0 || slot.date > shiftDate(leftover.made, EAT_SOON_DAYS)) break;
      const eatBy = eatByText(leftover.made, today);
      fixed.set(slotKey(slot), { ...slot, kind: "leftovers", title: leftover.title, eatBy });
    }
  }
  return fixed;
}

/** What is planned for the meal already. One planned for any time that day may be the dinner, so it counts as it. */
const plannedAt = (data: AppData, { date, meal }: Slot) =>
  plansOn(data.plans, date).find((plan) => plan.meal === meal || (meal === "dinner" && !plan.meal));

/** The places in the week to fill, by day and in the order of the day. */
function weekSlots(input: WeekInput, dates: readonly string[]): Slot[] {
  return dates.flatMap((date) =>
    mealsOf(ruleFor(input.data.settings.dayRules, date))
      .filter((meal) => date !== input.today || !input.past?.includes(meal))
      .map((meal) => ({ date, meal })),
  );
}

/**
 * The open places in groups that eat from one pot: the same meal on days close enough together for the food to keep,
 * all allowing the same food, so a vegetarian Wednesday gets a dish of its own. Ordered by when each is cooked.
 */
function intoPots(input: WeekInput, open: readonly Slot[]): Slot[][] {
  const lasts = Math.min(input.cookDays ?? 1, MAX_COOK_DAYS);
  const foodOn = (slot: Slot) => ruleFor(input.data.settings.dayRules, slot.date).food;
  const pots: Slot[][] = [];
  for (const slot of open) {
    const pot = pots.find(
      ([first]) =>
        first?.meal === slot.meal && slot.date < shiftDate(first.date, lasts) && foodOn(first) === foodOn(slot),
    );
    if (pot) pot.push(slot);
    else pots.push([slot]);
  }
  return pots;
}

let latestNew: { key: unknown[]; recipes: Recipe[] } | null = null;

/** Whether a new recipe makes a lunch or dinner by itself. */
const isNewMain = (recipe: Recipe) =>
  recipe.ingredients.length >= MIN_DINNER_INGREDIENTS && isFiledAsDinner(recipe) && isFullMeal(recipe);
const isNewBreakfast = (recipe: Recipe) =>
  recipe.ingredients.length >= MIN_BREAKFAST_INGREDIENTS && isBreakfast(recipe);

/**
 * The collections' recipes that make a meal and suit the profile, going by the facts worked out ahead of time. Kept
 * until something changes, since a swap asks for the same ones again.
 */
function newMeals({ data, collections }: WeekInput): Recipe[] {
  if (!collections) return [];
  const { profile, recipes: saved } = data;
  const key = [collections.recipes, collections.facts, profile, saved];
  if (latestNew?.key.every((part, index) => part === key[index])) return latestNew.recipes;
  const savedIds = new Set(saved.map((recipe) => recipe.id));
  const meals = collections.recipes.filter(
    (recipe) =>
      !savedIds.has(recipe.id) &&
      (isNewMain(recipe) || isNewBreakfast(recipe)) &&
      fitsFilters(recipe, filtersWithProfile(noFilters(), profile), collections.facts),
  );
  latestNew = { key, recipes: applyProfile(meals, profile, collections.facts).recipes };
  return latestNew.recipes;
}

/** The recipes the week can be filled from, saved ones first, and why some saved ones can't be. */
function candidates(input: WeekInput): { recipes: Recipe[]; notMeals: number; offProfile: number } {
  const { data, foods, options = DEFAULT_WEEK_OPTIONS } = input;
  const usable = data.recipes.filter(
    (recipe) => recipe.ingredients.length && (isFiledAsDinner(recipe) || isBreakfast(recipe)),
  );
  const saved = usable.filter((recipe) => check(recipe, data.profile, foods).fits);
  const fresh = options.from === "saved" ? [] : newMeals(input);
  const recipes = [...(options.from === "new" ? [] : saved), ...fresh].filter(
    (recipe) => !options.cuisine || cuisineOf(recipe) === options.cuisine,
  );
  return { recipes, notMeals: data.recipes.length - usable.length, offProfile: usable.length - saved.length };
}

/** Whether the recipe can be this meal: a breakfast for breakfast, a main dish for lunch or dinner. */
const suitsMeal = (recipe: Recipe, meal: MealTime, isSaved: boolean): boolean =>
  meal === "breakfast" ? isBreakfast(recipe) : isSaved ? isFiledAsDinner(recipe) : isNewMain(recipe);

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

/** A dish in the week and the days it is eaten, to compare the ones close to each other. */
interface Dish {
  isBreakfast: boolean;
  from: string;
  to: string;
  traits: DishTraits;
}

/** Fills the week, keeping the recipes in `keep` (by the `slotKey` they are cooked for) and not using any in `avoid`. */
function fillWeek(input: WeekInput, keep: ReadonlyMap<string, string>, avoid: ReadonlySet<string>): WeekPlan {
  const { data, foods, today, options = DEFAULT_WEEK_OPTIONS } = input;
  const dates = weekFrom(input.start).filter((date) => date >= today);
  const slots = weekSlots(input, dates);
  const meals = fixedMeals(input, slots);
  const { recipes, notMeals, offProfile } = candidates(input);
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const saved = new Map(data.recipes.map((recipe) => [recipe.id, recipe]));
  const recent = new Set(
    data.log.filter((meal) => ageInDays(meal.date, today) < RECENT_DAYS).map((meal) => meal.recipeId),
  );
  const pots = intoPots(
    input,
    slots.filter((slot) => !meals.has(slotKey(slot))),
  );
  const keptFor = (pot: readonly Slot[]) => (pot[0] ? keep.get(slotKey(pot[0])) : undefined);
  const used = new Set([
    ...pots.flatMap((pot) => keptFor(pot) ?? []),
    ...data.plans.filter((plan) => dates.includes(plan.date)).map((plan) => plan.recipeId),
    ...data.leftovers.map((leftover) => leftover.recipeId),
  ]);

  // The dishes already known, so the ones picked around them are different.
  const dishes = new Map<string, Dish>();
  const addDish = (recipe: Recipe, eaten: readonly Slot[]) => {
    const [first] = eaten;
    if (!first) return;
    const id = `${recipe.id} ${first.meal === "breakfast"}`;
    const earlier = dishes.get(id);
    dishes.set(id, {
      isBreakfast: first.meal === "breakfast",
      from: earlier?.from ?? first.date,
      to: eaten.at(-1)?.date ?? first.date,
      traits: dishTraits(recipe),
    });
  };
  for (const slot of slots) {
    const recipe = saved.get(plannedAt(data, slot)?.recipeId ?? "");
    if (recipe) addDish(recipe, [slot]);
  }
  for (const pot of pots) {
    const recipe = byId.get(keptFor(pot) ?? "");
    if (recipe) addDish(recipe, pot);
  }

  const choicesFor = new Map(
    pots.map((pot) => {
      const [first] = pot;
      const fits = (recipe: Recipe) =>
        first !== undefined &&
        suitsMeal(recipe, first.meal, saved.has(recipe.id)) &&
        suitsDay(recipe, first.date, input);
      return [pot, recipes.filter(fits)];
    }),
  );
  // About half saved and half new, when both are asked for; whichever runs out is filled in by the other.
  const quota = { saved: Math.ceil(pots.length / 2), fresh: Math.floor(pots.length / 2) };
  for (const pot of pots) {
    const id = keptFor(pot);
    if (id && byId.has(id)) quota[saved.has(id) ? "saved" : "fresh"] -= 1;
  }

  let stock = data.pantry.items;
  /** What the meals so far use, so later ones can share it and less goes to waste. */
  const cooking = new Set<string>();
  /** The pantry foods with a use-by date coming up that a meal already uses. */
  const usedInTime = new Set<string>();
  const repeats = new Set<string>();
  // The pots with the fewest choices are filled first, so an easy day doesn't take the one recipe a strict day can have.
  const order = [...pots].sort((a, b) => (choicesFor.get(a)?.length ?? 0) - (choicesFor.get(b)?.length ?? 0));
  for (const pot of order) {
    const [first] = pot;
    if (!first) continue;
    const { meal } = first;
    const lastDate = pot.at(-1)?.date ?? first.date;
    const lastsDays = pot.length > 1;
    const toCook = pot.reduce((sum, slot) => sum + servingsOn(input, slot.date), 0);
    const fitting = choicesFor.get(pot) ?? [];
    const kept = fitting.find((recipe) => recipe.id === keptFor(pot));
    const matches = new Map<string, PantryMatch>();
    const matchFor = (recipe: Recipe) => {
      let match = matches.get(recipe.id);
      if (!match) {
        const { assumeBasics } = data.pantry;
        match = matchPantry(scaled(recipe, cookingFactor(recipe, toCook)), stock, { assumeBasics, foods });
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

    // Breakfasts are compared with breakfasts, and lunches and dinners with each other.
    const others = [...dishes]
      .filter(([id, dish]) => dish.isBreakfast === (meal === "breakfast") && id !== `${kept?.id} ${dish.isBreakfast}`)
      .map(([, dish]) => dish);
    const close = others.filter((dish) => dish.from <= shiftDate(lastDate, 1) && dish.to >= shiftDate(first.date, -1));
    const repeatsOf = (recipe: Recipe) => close.flatMap((dish) => sharedTraits(dishTraits(recipe), dish.traits));
    const alike = pots.filter((other) => (other[0]?.meal === "breakfast") === (meal === "breakfast")).length;
    const mostAlike = Math.max(MAX_ALIKE, Math.ceil((alike * MAX_ALIKE) / 7));
    const isOverdone = (recipe: Recipe) => {
      const { kinds, protein } = dishTraits(recipe);
      return (
        kinds.some((kind) => others.filter(({ traits }) => traits.kinds.includes(kind)).length >= mostAlike) ||
        (protein !== null && others.filter(({ traits }) => traits.protein === protein).length >= mostAlike)
      );
    };
    const inQuota = (recipe: Recipe) => quota[saved.has(recipe.id) ? "saved" : "fresh"] > 0;
    // Each wish is given up only when nothing meets it: first the half-and-half mix, then the limit for the week, and
    // last not having the same thing in meals close together.
    const varied = free.filter((recipe) => !repeatsOf(recipe).length);
    const mixed = varied.filter((recipe) => !isOverdone(recipe));
    const tiers = [mixed.filter(inQuota), mixed, varied, free];

    const usesSoon = (recipe: Recipe) =>
      stock.filter(
        (item) =>
          isUseSoon(item, first.date) && !usedInTime.has(item.name) && matchFor(recipe).usedItems.includes(item.name),
      );

    const score = (recipe: Recipe) => {
      const match = matchFor(recipe);
      const covered = match.needed ? match.have / match.needed : 0;
      const complete = match.have > 0 && match.have === match.needed;
      const shared = recipe.ingredients.filter((item) => cooking.has(stockKey(item.name))).length;
      const factor = cookingFactor(recipe, toCook);
      return (
        (options.usePantry ? 8 : 3) * covered +
        (complete ? 1 : 0) +
        // More than having everything for another dish, whose food can wait.
        (usesSoon(recipe).length ? 4.5 : 0) +
        (recipe.rating ? (recipe.rating - 3) * 0.4 : 0) +
        (data.profile.favoriteCuisines.includes(cuisineOf(recipe) ?? "") ? 0.5 : 0) +
        Math.min(shared, 3) * 0.25 -
        (recent.has(recipe.id) ? 1.5 : 0) -
        // Nobody can say a recipe lasts for days when it doesn't say how much it makes.
        (servingsKnown(recipe) ? 0 : lastsDays ? 10 : 0.5) +
        // For several days: a recipe that makes about that much as written, and that is still good reheated.
        (lastsDays && factor >= 0.75 && factor <= 1.25 ? 0.5 : 0) -
        (lastsDays && isBestFresh(recipe) ? 1.5 : 0)
      );
    };
    const byScore = (a: Scored, b: Scored) => b.score - a.score || a.tie - b.tie;
    // Every recipe is checked against its own ingredients before it can be picked. Nobody has looked at a new one yet,
    // so one with an ingredient that can't be checked for an allergy is passed over.
    const mayPick = (recipe: Recipe) => {
      const { fits, unchecked } = check(recipe, data.profile, foods);
      return fits && (saved.has(recipe.id) || !unchecked.length);
    };
    const goalOf = (recipe: Recipe) => goalFit(recipe, data.profile.goals, meal, foods);
    const shortlist: Scored[] = [];
    for (const tier of tiers) {
      const ranked = tier
        .map((recipe) => ({ recipe, score: score(recipe), tie: dailyNumber(`${input.start}${recipe.id}`) }))
        .sort(byScore);
      for (const entry of ranked) {
        if (shortlist.length >= SHORTLIST) break;
        if (!mayPick(entry.recipe)) continue;
        shortlist.push({ ...entry, score: entry.score + goalOf(entry.recipe).score });
      }
      if (shortlist.length) break;
    }
    const best = shortlist.sort(byScore)[0]?.recipe;
    if (!best) {
      for (const slot of pot) meals.set(slotKey(slot), { ...slot, kind: "empty" });
      continue;
    }

    const isNew = !saved.has(best.id);
    if (!kept) quota[isNew ? "fresh" : "saved"] -= 1;
    for (const repeat of repeatsOf(best)) repeats.add(repeat);
    addDish(best, pot);
    used.add(best.id);
    const match = matchFor(best);
    const soon = usesSoon(best);
    for (const item of soon) usedInTime.add(item.name);
    stock = afterCooking(stock, best, cookingFactor(best, toCook), foods);
    for (const item of best.ingredients) if (!isBasic(item.name)) cooking.add(stockKey(item.name));
    const cuisine = cuisineOf(best);
    const inTime = soon.map((item) => `${item.name} by ${shortDay(item.useBy ?? "")}`).join(" and ");
    const why = [inTime ? `Uses your ${inTime}` : "", match.have ? pantryReason(match) : "", goalOf(best).reason]
      .filter(Boolean)
      .join(" · ");
    const otherwise =
      best.rating && best.rating >= 4
        ? `You gave it ${best.rating} stars`
        : cuisine && data.profile.favoriteCuisines.includes(cuisine)
          ? `${cuisine}, one of your favorite cuisines`
          : isNew
            ? "Something new to try"
            : "One of your recipes";
    for (const slot of pot) {
      const servings = servingsOn(input, slot.date);
      meals.set(slotKey(slot), { ...slot, kind: "again", recipe: best, cookedOn: first.date, servings });
    }
    meals.set(slotKey(first), {
      ...first,
      kind: "recipe",
      recipe: best,
      why: why || otherwise,
      isNew,
      servings: servingsOn(input, first.date),
      days: pot.map((slot) => slot.date),
      toCook,
      servingsKnown: servingsKnown(best),
      minutes: usableMinutes(best),
      have: match.have,
      needed: match.needed,
      unchecked: check(best, data.profile, foods).unchecked,
    });
  }
  const week = dates.flatMap((date) => {
    const day = slots.filter((slot) => slot.date === date).flatMap((slot) => meals.get(slotKey(slot)) ?? []);
    const noDinner = ruleFor(data.settings.dayRules, date).skip;
    return noDinner ? [...day, { date, meal: "dinner" as const, kind: "skipped" as const }] : day;
  });
  return {
    meals: week,
    totals: dayTotals(week, input),
    repeats: [...repeats],
    empty: week.filter((meal) => meal.kind === "empty").length,
    notMeals,
    offProfile,
  };
}

/** One serving of each of a day's meals added up, for days where at least two can be counted. */
function dayTotals(week: readonly WeekMeal[], { data, foods }: WeekInput): DayTotal[] {
  const saved = new Map(data.recipes.map((recipe) => [recipe.id, recipe]));
  const days = new Map<string, DayTotal>();
  for (const meal of week) {
    if (meal.kind === "skipped" || meal.kind === "empty") continue;
    const recipe = "recipe" in meal ? meal.recipe : saved.get(plannedAt(data, meal)?.recipeId ?? "");
    const serving = recipe ? perServing(recipe, foods) : null;
    const day = days.get(meal.date) ?? { date: meal.date, kcal: 0, protein: 0, counted: 0, meals: 0 };
    days.set(meal.date, {
      ...day,
      kcal: day.kcal + (serving?.kcal ?? 0),
      protein: day.protein + (serving?.protein ?? 0),
      counted: day.counted + (serving ? 1 : 0),
      meals: day.meals + 1,
    });
  }
  return [...days.values()].filter((day) => day.counted > 1);
}

/** The recipe picked for each pot, by the `slotKey` it is cooked for. */
export function pickedRecipes(week: WeekPlan): Map<string, string> {
  return new Map(week.meals.flatMap((meal) => (meal.kind === "recipe" ? [[slotKey(meal), meal.recipe.id]] : [])));
}

/** A meal for each empty place, best first. */
export const planWeek = (input: WeekInput): WeekPlan => fillWeek(input, new Map(), new Set());

/** The same week again after something it depends on changed, keeping the recipes already picked. */
export const refreshWeek = (input: WeekInput, picked: ReadonlyMap<string, string>): WeekPlan =>
  fillWeek(input, picked, new Set());

/**
 * The week with another recipe for one pot, or null when no other recipe fits. `seen` remembers the recipes already
 * turned down for it (and is added to), so each gets a turn before the first comes back.
 */
export function swapMeal(input: WeekInput, week: WeekPlan, key: string, seen: Set<string>): WeekPlan | null {
  const picked = pickedRecipes(week);
  const current = picked.get(key);
  if (!current) return null;
  picked.delete(key);
  const swapped = (avoid: ReadonlySet<string>) => {
    const next = fillWeek(input, picked, avoid);
    return pickedRecipes(next).has(key) ? next : null;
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

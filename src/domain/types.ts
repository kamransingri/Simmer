import type { TextSize, Theme } from "./appearance";
import type { BodyStats } from "./bodyGoals";
import type { UnitSystem } from "./unitSystem";
import type { Unit } from "./units";

export interface Ingredient {
  name: string;
  /** 0 means "no amount", for example "to taste". */
  qty: number;
  unit: Unit;
  /** Extra words such as "chopped" or "large"; holds the whole measure text when qty is 0. */
  note: string;
  /** The food (USDA id) the user picked for the nutrition numbers; the app matches by name when absent. */
  foodId?: number;
}

/** A part of a meal that a source can say a recipe is, used to filter search results. */
export type Course = "breakfast" | "main" | "side" | "soup-salad" | "starter" | "dessert" | "drink" | "sauce";

/** A diet the search can filter by. */
export type Diet = "vegetarian" | "vegan" | "gluten-free" | "dairy-free";

/** A common food allergen a person can list in their profile. */
export type Allergen = "peanuts" | "tree-nuts" | "milk" | "eggs" | "fish" | "shellfish" | "gluten" | "soy" | "sesame";

/** What the person told the app about themselves, used to tailor search and to warn on recipe pages. */
export interface Profile {
  diets: Diet[];
  allergies: Allergen[];
  /** Cuisine names as the app shows them ("Italian"). */
  favoriteCuisines: string[];
  /** Daily targets; a nutrient left out has no goal. */
  goals: Goals;
  /** Foods the person does not like, as typed and tidied ("mushrooms"); recipes using them are left out of search. */
  dislikes: string[];
  /** Their body and aim, as last used to suggest goals. */
  body?: BodyStats;
}

/** Daily targets: calories in kcal, protein, carbs and fat in grams. */
export interface Goals {
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export interface Recipe {
  /** "own-..." for recipes the user wrote or imported, "mealdb-..." or "wikibooks-..." for recipes found by searching. */
  id: string;
  title: string;
  servings: number;
  /** True when the source does not say how many servings the recipe makes; `servings` then holds a placeholder that is never shown. */
  servingsAssumed?: boolean;
  ingredients: Ingredient[];
  steps: string[];
  source: "own" | "mealdb" | "imported" | "wikibooks";
  imageUrl?: string;
  /** A smaller picture for lists of recipes, when the source has one. */
  thumbnailUrl?: string;
  /** Who to thank for the picture, as a line of text and a page that shows the author and license. */
  imageCredit?: { text: string; url: string };
  category?: string;
  /** The cuisine, as the source names it. */
  area?: string;
  /** The courses the source files the recipe under. Left out when it names none. */
  courses?: Course[];
  /** Diets the recipe's own source says it fits. The app still checks the ingredients before trusting it. */
  statedDiets?: Diet[];
  sourceUrl?: string;
  /** The person's own stars for a saved recipe, a whole number from 1 to 5. */
  rating?: number;
  /** The person's own private note on a saved recipe ("less salt next time"). */
  note?: string;
}

export interface Folder {
  id: string;
  name: string;
  recipeIds: string[];
}

/** A food the user keeps on hand. With no amount it means "I have some". */
export interface PantryItem {
  /** As typed: "chicken", "olive oil". */
  name: string;
  /** How much is on hand, in `unit`. Left out when the amount is not tracked. */
  qty?: number;
  unit?: Unit;
  /** The day to use it by, as "YYYY-MM-DD", when the person gave one. */
  useBy?: string;
}

export interface Pantry {
  items: PantryItem[];
  /** Treat salt, pepper and water as always available when ranking recipes. */
  assumeBasics: boolean;
}

/** A meal the user ate. It keeps the nutrition the recipe had at the time, so editing the recipe later does not rewrite history. */
export interface LogEntry {
  id: string;
  /** The day, as "YYYY-MM-DD" in the user's own time zone. */
  date: string;
  recipeId: string;
  title: string;
  servings: number;
  /** The nutrients in one serving, in the order of `N` in nutrition.ts. */
  perServing: number[];
  /** How many of the recipe's ingredients could not be counted, so the numbers may be low. */
  missing: number;
  /** An optional label the user added, such as "lunch" or "snack". */
  note?: string;
  /**
   * Set when this is a single food from Quick add rather than a recipe: its USDA food and how much was eaten
   * ("1 medium · 118 g"). `perServing` then holds that amount's nutrients, as one serving.
   */
  food?: { id: number; amount: string };
}

/** A quick-added food starred with its amount, to add again in one tap. */
export interface UsualFood {
  id: string;
  /** The USDA food. */
  foodId: number;
  title: string;
  /** How much, as logged: "8 fl oz · 237 g". */
  amount: string;
  /** The nutrients of that amount, so adding it again needs no food data. */
  perServing: number[];
  /** The meal label it was logged with, if any. */
  note?: string;
}

/** Servings of a recipe kept in the fridge after a meal, to eat on a later day. */
export interface Leftover {
  id: string;
  recipeId: string;
  title: string;
  /** How many servings are left. */
  servings: number;
  /** The nutrients in one serving, as logged with the meal, so eating one needs no food data. */
  perServing: number[];
  /** How many of the recipe's ingredients could not be counted, as with the meal. */
  missing: number;
  /** The day it was made (the day of the meal it was left from), as "YYYY-MM-DD". */
  made: string;
}

/** Something to buy: a food with an optional amount, ticked once it is in the basket. */
export interface ShoppingItem extends PantryItem {
  id: string;
  /** Ticked off in the shop, waiting to go into the pantry. */
  done: boolean;
  /** The recipe it was added for, if any: "Chicken Basquaise". */
  forRecipe?: string;
}

/** A time of day a planned meal can be set for. */
export type MealTime = "breakfast" | "lunch" | "snack" | "dinner";

/** A meal planned for a day, shown on the calendar and on Today when the day comes. */
export interface PlannedMeal {
  id: string;
  /** The day, as "YYYY-MM-DD". */
  date: string;
  recipeId: string;
  title: string;
  servings: number;
  /** Breakfast, lunch, a snack or dinner; none means any time that day. */
  meal?: MealTime;
  /** Shared by the meals cooked together in one pot, the earliest of them on the day it is cooked. */
  batch?: string;
  /** Set once the pot it comes from was cooked. */
  cooked?: true;
}

export interface AppData {
  recipes: Recipe[];
  folders: Folder[];
  pantry: Pantry;
  /** The shopping list, in the order things were added. */
  shopping: ShoppingItem[];
  /** Meals eaten, in the order they were logged. */
  log: LogEntry[];
  /** Meals planned for days ahead, in the order they were planned. */
  plans: PlannedMeal[];
  profile: Profile;
  /** Ids of the recipes opened lately, the most recent first, for the For you screen. */
  viewed: string[];
  /** How the person has set up the app. */
  settings: Settings;
  /** Quick-added foods starred to add again in one tap, the newest first. */
  usualFoods: UsualFood[];
  /** Servings kept from meals to eat later, the newest first. */
  leftovers: Leftover[];
}

/** What one day of the week is like when a week is planned; anything left out is open. */
export interface DayRule {
  /** Plan these too; without them only dinner is planned. */
  breakfast?: true;
  lunch?: true;
  /** Never plan a dinner on this day. */
  skip?: true;
  /** Only recipes whose step times add up to less than this. */
  maxMinutes?: number;
  food?: "vegetarian" | "meat-or-fish";
  servings?: number;
}

/** The rules by day of the week, "0" (Sunday) to "6"; a day without one is open to anything. */
export type DayRules = Partial<Record<string, DayRule>>;

/** Choices that change how the app shows things, set on the Settings page. */
export interface Settings {
  /** Whether amounts show in US units, metric, or as each recipe wrote them. */
  units: UnitSystem;
  /** Light or dark, or following the phone. */
  theme: Theme;
  /** How big text is on every screen. */
  textSize: TextSize;
  /** The person's usual week, set on the Calendar for "Plan my week for me". */
  dayRules?: DayRules;
  /** How the person cooks for the week: how many days one pot lasts, and the servings of each meal. */
  cooking?: { days?: number; servings?: number };
}

import { describe, expect, it } from "vitest";
import { allergenFacts } from "./allergens";
import type { RecipeFacts } from "./searchFilters";
import { emptyData } from "./state";
import { ingredient, makeRecipe, present, tinyFoodDb } from "./testSupport";
import type { AppData, Recipe } from "./types";
import {
  DEFAULT_WEEK_OPTIONS,
  pickedRecipes,
  planWeek,
  refreshWeek,
  swapMeal,
  type WeekInput,
  type WeekOptions,
} from "./weekPlan";

const today = "2026-12-28"; // a Monday
const dinner = (title: string, foods: string[], extra: Partial<Recipe> = {}) =>
  makeRecipe(
    title,
    foods.map((food) => ingredient(food)),
    { id: title, steps: ["Cook."], ...extra },
  );
const eight = Array.from({ length: 8 }, (_, index) => dinner(`Dinner ${index}`, [`food${"abcdefgh"[index]}`]));

const input = (recipes: Recipe[], changes: Partial<AppData> = {}, servings = 1): WeekInput => ({
  data: { ...emptyData(), recipes, ...changes },
  foods: tinyFoodDb(),
  start: today,
  today,
  servings,
});
const titles = (week: ReturnType<typeof planWeek>) =>
  week.meals.flatMap((meal) => (meal.kind === "recipe" ? [meal.recipe.title] : []));
const profile = emptyData().profile;

describe("Plan my week for me", () => {
  it("fills the next 7 days with seven different dinners", () => {
    const week = planWeek(input(eight));
    expect(week.meals.map((meal) => meal.date).at(-1)).toBe("2027-01-03");
    expect(new Set(titles(week)).size).toBe(7);
    expect(week.empty).toBe(0);
  });

  it("leaves nights that already have a dinner, and never repeats that dinner", () => {
    const plans = [
      { id: "p", date: "2026-12-29", recipeId: "Dinner 0", title: "Dinner 0", servings: 1, meal: "dinner" as const },
    ];
    const week = planWeek(input(eight, { plans }));
    expect(week.meals[1]).toEqual({
      kind: "taken",
      date: "2026-12-29",
      meal: "dinner",
      title: "Dinner 0",
    });
    expect(titles(week)).toHaveLength(6);
    expect(titles(week)).not.toContain("Dinner 0");
  });

  it("still fills a night that only has a breakfast planned", () => {
    const plans = [{ id: "p", date: today, recipeId: "x", title: "Oats", servings: 1, meal: "breakfast" as const }];
    expect(planWeek(input(eight, { plans })).meals[0]?.kind).toBe("recipe");
  });

  it("puts what the pantry has first, and says why", () => {
    const week = planWeek(
      input([...eight, dinner("Egg pasta", ["egg", "pasta"])], {
        pantry: { items: [{ name: "egg" }, { name: "pasta" }], assumeBasics: true },
      }),
    );
    expect(week.meals[0]).toMatchObject({ recipe: { title: "Egg pasta" }, why: "You have everything for it" });
  });

  it("cooks a food with a use-by date coming up in time, and only once", () => {
    const pies = ["Egg pie", "Egg curry"].map((title) => dinner(title, ["egg", `${title} spice`, "leek", "kale"]));
    const plan = (useBy?: string) =>
      planWeek(
        input([...eight, ...pies], {
          pantry: {
            items: [{ name: "egg", ...(useBy ? { useBy } : {}) }, ...["fooda", "foodb"].map((name) => ({ name }))],
            assumeBasics: true,
          },
        }),
      ).meals;
    const why = (meals: ReturnType<typeof plan>) => meals.map((meal) => (meal.kind === "recipe" ? meal.why : ""));
    const dated = why(plan("2026-12-29"));
    expect(dated.filter((text) => text.includes("Uses your egg by Tue, Dec 29"))).toHaveLength(1);
    expect(dated.slice(0, 2).some((text) => text.includes("Uses your egg"))).toBe(true);
    expect(why(plan("2026-12-27")).join()).not.toContain("Uses your"); // past its date
  });

  it("doesn't count the same pantry food for two dinners", () => {
    const recipes = ["One", "Two"].map((title) =>
      makeRecipe(title, [ingredient("egg", 2)], { id: title, servings: 1 }),
    );
    const week = planWeek(
      input(recipes, { pantry: { items: [{ name: "egg", qty: 2, unit: "" }], assumeBasics: true } }),
    );
    const whys = week.meals.flatMap((meal) => (meal.kind === "recipe" ? [meal.why] : []));
    expect(whys.filter((why) => why.includes("You have everything"))).toHaveLength(1);
  });

  it("prefers a dinner that suits the person's goals", () => {
    const eggs = makeRecipe("Eggs", [ingredient("egg", 6)], { id: "Eggs", servings: 1 }); // 38 g of protein
    const week = planWeek(input([...eight, eggs], { profile: { ...profile, goals: { protein: 100 } } }));
    expect(week.meals[0]).toMatchObject({ recipe: { title: "Eggs" }, why: "38 g protein of your 100 g goal" });
  });

  it("never picks a food the person doesn't like or is allergic to, in their own recipes too", () => {
    const recipes = [dinner("Omelette", ["egg"]), dinner("Mushrooms", ["mushrooms"]), dinner("Rice", ["rice"])];
    const week = planWeek(input(recipes, { profile: { ...profile, allergies: ["eggs"], dislikes: ["mushroom"] } }));
    expect(titles(week)).toEqual(["Rice"]);
    expect(week).toMatchObject({ empty: 6, offProfile: 2 });
  });

  it("names the ingredients it couldn't check for an allergy", () => {
    const week = planWeek(input([dinner("Odd", ["zorbleweed"])], { profile: { ...profile, allergies: ["eggs"] } }));
    expect(week.meals[0]).toMatchObject({ unchecked: ["zorbleweed"] });
  });

  it("leaves out saved recipes not filed as a dinner by their source, and counts them", () => {
    const cake = dinner("Cake", ["flour"], { source: "wikibooks", courses: ["dessert"] });
    const bread = dinner("Bread", ["flour"], { source: "wikibooks" });
    const week = planWeek(input([cake, bread, dinner("Rice", ["rice"])]));
    expect(titles(week)).toEqual(["Rice"]);
    expect(week).toMatchObject({ empty: 6, notMeals: 2 });
  });

  it("puts leftovers that are still good on the first nights", () => {
    const leftover = {
      id: "l",
      recipeId: "Dinner 1",
      title: "Dinner 1",
      servings: 2,
      perServing: [],
      missing: 0,
      made: "2026-12-27",
    };
    const old = { ...leftover, id: "o", title: "Old", made: "2026-12-20" };
    const week = planWeek(input(eight, { leftovers: [leftover, old] }));
    expect(week.meals[0]).toMatchObject({ kind: "leftovers", title: "Dinner 1" });
    expect(week.meals.filter((meal) => meal.kind === "leftovers")).toHaveLength(2); // one night for each serving
    expect(titles(week)).not.toContain("Dinner 1");
  });

  it("says when a recipe's servings aren't stated", () => {
    const week = planWeek(input([dinner("Stew", ["egg"], { servingsAssumed: true })]));
    expect(week.meals[0]).toMatchObject({ servingsKnown: false });
  });
});

describe("swapping a dinner", () => {
  it("changes only that night, to one not shown yet, until every recipe had a turn", () => {
    const start = input(eight);
    const week = planWeek(start);
    const seen = new Set<string>();
    const next = present(swapMeal(start, week, "2026-12-29 dinner", seen));
    expect(titles(next)[1]).not.toBe(titles(week)[1]);
    expect(titles(next).filter((_, index) => index !== 1)).toEqual(titles(week).filter((_, index) => index !== 1));
    // Only 8 recipes: the next swap goes round to the first one again.
    expect(titles(present(swapMeal(start, next, "2026-12-29 dinner", seen)))).toEqual(titles(week));
  });

  it("has nothing to offer when no other recipe fits", () => {
    const start = input(eight.slice(0, 2));
    expect(swapMeal(start, planWeek(start), `${today} dinner`, new Set())).toBeNull();
  });
});

/** The facts bundled with the app, as they'd be for these recipes: only "Ok" is vegetarian. */
const factsOf = (recipes: Recipe[]): RecipeFacts => ({
  diets: new Map(recipes.map((recipe) => [recipe.id, recipe.title === "Ok" ? ["vegetarian" as const] : []])),
  macros: new Map(),
  allergens: new Map(recipes.map((recipe) => [recipe.id, allergenFacts(recipe, tinyFoodDb())])),
});

/** A dinner from one of the collections, with enough ingredients to count as one. */
const found = (title: string, foods: string[], extra: Partial<Recipe> = {}) =>
  dinner(title, [...foods, "salt", "pepper", "water", "sugar", "sea salt"], {
    source: "wikibooks",
    courses: ["main"],
    ...extra,
  });
const withNew = (
  saved: Recipe[],
  collections: Recipe[],
  options: Partial<WeekOptions> = {},
  changes = {},
): WeekInput => ({
  ...input(saved, changes),
  collections: { recipes: collections, facts: factsOf(collections) },
  options: { ...DEFAULT_WEEK_OPTIONS, ...options },
});
const newOnes = (week: ReturnType<typeof planWeek>) =>
  week.meals.filter((meal) => meal.kind === "recipe" && meal.isNew).length;
const fresh = Array.from({ length: 8 }, (_, index) => found(`New ${index}`, []));

describe("new recipes in the week", () => {
  it("mixes about half saved and half new", () => {
    const week = planWeek(withNew(eight, fresh));
    expect(titles(week)).toHaveLength(7);
    expect(newOnes(week)).toBe(3);
  });

  it("fills the gaps with new recipes when few are saved", () => {
    const week = planWeek(withNew(eight.slice(0, 2), fresh));
    expect(week.empty).toBe(0);
    expect(newOnes(week)).toBe(5);
  });

  it("uses only saved or only new recipes when asked", () => {
    expect(newOnes(planWeek(withNew(eight, fresh, { from: "saved" })))).toBe(0);
    expect(newOnes(planWeek(withNew(eight, fresh, { from: "new" })))).toBe(7);
  });

  it("never suggests a new recipe with an allergen, a disliked food, or one outside the diet", () => {
    const collections = [
      found("Eggs", ["egg"]),
      found("Mushrooms", ["mushrooms"]),
      found("Beef", ["beef"]),
      found("Ok", ["brown sugar"]),
    ];
    const strict = { ...profile, allergies: ["eggs" as const], dislikes: ["mushroom"], diets: ["vegetarian" as const] };
    expect(titles(planWeek(withNew([], collections, {}, { profile: strict })))).toEqual(["Ok"]);
  });

  it("leaves out a new recipe with an ingredient it can't check, only when there is an allergy", () => {
    const odd = [found("Odd", ["zorbleweed"])];
    expect(titles(planWeek(withNew([], odd, {}, { profile: { ...profile, allergies: ["eggs"] } })))).toEqual([]);
    expect(titles(planWeek(withNew([], odd)))).toEqual(["Odd"]);
  });

  it("doesn't suggest breads, desserts or a recipe that is already saved as new", () => {
    const collections = [
      found("Bread", ["yeast"], { courses: [] }),
      found("Cake", ["cocoa"], { courses: ["dessert"] }),
    ];
    expect(titles(planWeek(withNew([], collections)))).toEqual([]);
    const saved = found("Stew", ["potatoes"]);
    const week = planWeek(withNew([saved], [saved]));
    expect(titles(week)).toEqual(["Stew"]);
    expect(newOnes(week)).toBe(0);
  });
});

describe("mixing the week up", () => {
  it("doesn't plan a noodle dish two nights in a row, nor more than twice a week", () => {
    const noodles = Array.from({ length: 7 }, (_, index) => found(`Noodles ${index}`, ["noodles"]));
    const pantry = { items: [{ name: "noodles" }], assumeBasics: true };
    const week = planWeek(withNew(eight, noodles, {}, { pantry }));
    const isNoodles = titles(week).map((title) => title.startsWith("Noodles"));
    expect(isNoodles.filter(Boolean)).toHaveLength(2);
    expect(isNoodles.some((is, index) => is && isNoodles[index + 1])).toBe(false);
    expect(week.repeats).toEqual([]);
  });

  it("repeats rather than leaving nights empty when nothing else fits, and says what repeats", () => {
    const chicken = Array.from({ length: 7 }, (_, index) => dinner(`Dish ${index}`, ["chicken"]));
    const week = planWeek(input(chicken));
    expect(week.empty).toBe(0);
    expect(week.repeats).toEqual(["chicken"]);
  });
});

describe("options for the week", () => {
  const steps = (minutes: number) => [`Simmer for ${minutes} minutes.`];

  it("keeps to a cuisine and a cooking time", () => {
    const collections = [
      found("Quick Thai", ["lime"], { area: "Thai", steps: steps(20) }),
      found("Slow Thai", ["basil"], { area: "Thai", steps: steps(90) }),
      found("Thai without times", ["mint"], { area: "Thai" }),
      found("Quick French", ["leek"], { area: "French", steps: steps(20) }),
    ];
    expect(titles(planWeek(withNew([], collections, { cuisine: "Thai", maxMinutes: 30 })))).toEqual(["Quick Thai"]);
  });

  it("uses only recipes with something from the pantry when asked to use what I have", () => {
    const pantry = { items: [{ name: "rice" }], assumeBasics: true };
    const collections = [found("Rice bowl", ["rice"]), found("Leeks", ["leek"])];
    expect(titles(planWeek(withNew([], collections, { usePantry: true }, { pantry })))).toEqual(["Rice bowl"]);
  });
});

describe("the usual week", () => {
  const settings = (dayRules: AppData["settings"]["dayRules"]) => ({ settings: { ...emptyData().settings, dayRules } });
  const on = (week: ReturnType<typeof planWeek>, date: string) => week.meals.find((meal) => meal.date === date);

  it("keeps each day to its own time, food and servings", () => {
    const recipes = [
      dinner("Beef", ["beef"], { steps: ["Roast for 90 minutes."] }),
      dinner("Quick greens", ["kale"], { statedDiets: ["vegetarian"], steps: ["Fry for 15 minutes."] }),
      dinner("Slow greens", ["cabbage"], { statedDiets: ["vegetarian"], steps: ["Bake for 2 hours."] }),
    ];
    const rules = {
      "2": { maxMinutes: 30 },
      "3": { food: "vegetarian" as const, servings: 4 },
      "4": { food: "meat-or-fish" as const },
    };
    const week = planWeek(input(recipes, settings(rules)));
    expect(on(week, "2026-12-29")).toMatchObject({ recipe: { title: "Quick greens" }, servings: 1 });
    expect(on(week, "2026-12-30")).toMatchObject({ recipe: { title: "Slow greens" }, servings: 4 });
    expect(on(week, "2026-12-31")).toMatchObject({ recipe: { title: "Beef" } });
  });

  it("plans nothing on a day without dinner, and doesn't call it empty", () => {
    const week = planWeek(input(eight, settings({ "5": { skip: true } })));
    expect(on(week, "2027-01-01")).toEqual({ kind: "skipped", date: "2027-01-01", meal: "dinner" });
    expect(week.empty).toBe(0);
    expect(titles(week)).toHaveLength(6);
  });

  it("swaps a dinner that no longer suits its day after the day is changed, and keeps the others", () => {
    const before = planWeek(input([...eight, dinner("Beef", ["beef"])]));
    const after = refreshWeek(
      input([...eight, dinner("Beef", ["beef"])], settings({ "1": { food: "meat-or-fish" } })),
      pickedRecipes(before),
    );
    expect(on(after, today)).toMatchObject({ recipe: { title: "Beef" } });
  });
});

describe("cooking once and eating it for a few days", () => {
  const kinds = (week: ReturnType<typeof planWeek>) => week.meals.map((meal) => meal.kind);

  it("cooks for 2 days at a time, with enough servings for both", () => {
    const week = planWeek({ ...input(eight, {}, 2), cookDays: 2 });
    expect(kinds(week)).toEqual(["recipe", "again", "recipe", "again", "recipe", "again", "recipe"]);
    expect(week.meals[0]).toMatchObject({ servings: 2, toCook: 4, days: [today, "2026-12-29"] });
    expect(week.meals[1]).toMatchObject({ recipe: { title: titles(week)[0] }, cookedOn: today, servings: 2 });
  });

  it("never plans one pot for longer than it keeps in the fridge", () => {
    const week = planWeek({ ...input(eight), cookDays: 7 });
    expect(week.meals.map((meal) => (meal.kind === "recipe" ? meal.days.length : 0)).filter(Boolean)).toEqual([4, 3]);
  });

  it("gives a vegetarian day its own dish, and cooks the days around it together", () => {
    const greens = dinner("Greens", ["kale"], { statedDiets: ["vegetarian"] });
    const dayRules = { "2": { food: "vegetarian" as const } };
    const changes = { settings: { ...emptyData().settings, dayRules } };
    const week = planWeek({ ...input([...eight, greens], changes), cookDays: 3 });
    expect(week.meals[1]).toMatchObject({ kind: "recipe", recipe: { title: "Greens" }, days: ["2026-12-29"] });
    expect(week.meals[0]).toMatchObject({ days: [today, "2026-12-30"] });
  });

  it("prefers a recipe that says how many it serves, and one that keeps", () => {
    const recipes = [
      dinner("Unknown", ["egg"], { servingsAssumed: true }),
      dinner("Crab salad", ["crab"]),
      dinner("Bean stew", ["beans"]),
    ];
    const week = planWeek({ ...input(recipes), cookDays: 4 });
    expect(titles(week)).toEqual(["Bean stew", "Crab salad"]);
  });

  it("swaps the dish for all of its days", () => {
    const start = { ...input(eight), cookDays: 2 };
    const week = planWeek(start);
    const next = present(swapMeal(start, week, `${today} dinner`, new Set()));
    expect(titles(next)[0]).not.toBe(titles(week)[0]);
    expect(next.meals[1]).toMatchObject({ kind: "again", recipe: { title: titles(next)[0] } });
    expect(titles(next).slice(1)).toEqual(titles(week).slice(1));
  });
});

describe("breakfast and lunch", () => {
  const withRules = (dayRules: AppData["settings"]["dayRules"]) => ({
    settings: { ...emptyData().settings, dayRules },
  });
  const oats = dinner("Oatmeal", ["oats"]);

  it("plans them only on the days that ask for them, a breakfast dish for breakfast", () => {
    const week = planWeek(input([...eight, oats], withRules({ "1": { breakfast: true, lunch: true } })));
    expect(week.meals.slice(0, 4).map((meal) => `${meal.date} ${meal.meal}`)).toEqual([
      `${today} breakfast`,
      `${today} lunch`,
      `${today} dinner`,
      "2026-12-29 dinner",
    ]);
    expect(week.meals[0]).toMatchObject({ recipe: { title: "Oatmeal" } });
    expect(new Set(titles(week)).size).toBe(titles(week).length);
  });

  it("says a breakfast is missing rather than suggesting a dinner for it", () => {
    const week = planWeek(input(eight, withRules({ "1": { breakfast: true } })));
    expect(week.meals[0]).toMatchObject({ meal: "breakfast", kind: "empty" });
  });

  it("suggests new breakfasts the collections file as one, but not breakfast desserts", () => {
    const collections = [
      dinner("Porridge", ["oats", "milk", "salt"], { source: "wikibooks", courses: ["breakfast"] }),
      dinner("Sweet buns", ["flour", "milk", "sugar"], { source: "wikibooks", courses: ["breakfast", "dessert"] }),
    ];
    const week = planWeek(
      withNew([], collections, {}, withRules({ "1": { breakfast: true }, "2": { breakfast: true } })),
    );
    expect(titles(week)).toEqual(["Porridge"]);
  });

  it("doesn't plan a meal it is too late for today", () => {
    const start = input([...eight, oats], withRules({ "1": { breakfast: true } }));
    expect(planWeek({ ...start, past: ["breakfast"] }).meals[0]?.meal).toBe("dinner");
  });

  it("adds up the day's meals, and says when one can't be counted", () => {
    const eggs = (title: string, extra: Partial<Recipe> = {}) =>
      makeRecipe(title, [ingredient("egg", 2)], { id: title, servings: 1, ...extra });
    const day = { "1": { breakfast: true as const, lunch: true as const } };
    const recipes = [eggs("Omelette"), eggs("Egg pie"), eggs("Egg bake", { servingsAssumed: true })];
    const week = planWeek(input(recipes, withRules(day)));
    expect(week.totals).toMatchObject([{ date: today, counted: 2, meals: 3 }]);
    expect(week.totals[0]?.protein).toBeCloseTo(25.2, 0);
  });
});

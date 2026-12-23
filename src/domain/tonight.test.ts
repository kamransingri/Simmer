import { describe, expect, it } from "vitest";
import { estimatedMinutes, minutesText } from "./cookTime";
import { N, NUTRIENT_COUNT } from "./nutrition";
import type { RecipeFacts } from "./searchFilters";
import { emptyProfile } from "./state";
import { ingredient, makeRecipe, stockOf } from "./testSupport";
import { IDEAS_SHOWN, type Idea, ideasPage, type TonightInput, tonightIdeas } from "./tonight";
import type { Leftover, Recipe } from "./types";

const today = "2026-11-23";
const zeros = () => new Array<number>(NUTRIENT_COUNT).fill(0);

/** A recipe big enough to be a dinner: its foods, plus salt, pepper and water (always on hand, so never missing). */
const dish = (title: string, foods: string[], extra: Partial<Recipe> = {}) =>
  makeRecipe(
    title,
    [...foods, "salt", "pepper", "water"].map((name) => ingredient(name)),
    extra,
  );

const omelette = dish("Omelette", ["eggs", "butter"]);
const chickenRice = dish("Chicken and rice", ["chicken", "rice"]);
const lemonChicken = dish("Lemon chicken", ["chicken", "lemon", "Garlic", "thyme"]);
const peanutNoodles = dish("Peanut noodles", ["noodles", "peanut butter"]);
const mushroomSoup = dish("Mushroom soup", ["mushrooms", "onion"]);

const noFacts: RecipeFacts = { diets: new Map(), macros: new Map(), allergens: new Map() };

function input(changes: Partial<TonightInput> = {}): TonightInput {
  return {
    recipes: [omelette, chickenRice, lemonChicken, peanutNoodles, mushroomSoup],
    savedIds: new Set(),
    pantry: { items: [], assumeBasics: true },
    foods: null,
    profile: emptyProfile(),
    facts: noFacts,
    todayTotals: zeros(),
    today,
    log: [],
    leftovers: [],
    ...changes,
  };
}

const titles = (ideas: Idea[]) => ideas.map((idea) => idea.title);

describe("tonight's ideas", () => {
  it("puts the recipe the pantry fully covers first, and says what's missing from the next", () => {
    const ideas = tonightIdeas(input({ pantry: { items: stockOf(["chicken", "rice", "lemon"]), assumeBasics: true } }));
    expect(ideas[0]).toMatchObject({ title: "Chicken and rice", why: "You have everything for it" });
    expect(ideas[1]).toMatchObject({
      title: "Lemon chicken",
      why: "You have 2 of 4 ingredients; need garlic and thyme",
    });
  });

  it("says which fish a recipe asks for when the pantry's fish stands in for it", () => {
    const teriyaki = dish("Salmon teriyaki", ["salmon fillets", "soy sauce"]);
    const pantry = { items: stockOf(["fish", "soy sauce"]), assumeBasics: true };
    const [first] = tonightIdeas(input({ recipes: [teriyaki], pantry }));
    expect(first?.why).toBe("You have everything for it, using your fish for the salmon fillets");
  });

  it("picks recipes high in the nutrient most left of today's goal, and says how much is left", () => {
    const profile = { ...emptyProfile(), goals: { protein: 120 } };
    const todayTotals = zeros();
    todayTotals[N.protein] = 60;
    const facts: RecipeFacts = {
      ...noFacts,
      macros: new Map([[omelette.id, { protein: 35, carbs: 5, fat: 60 }]]),
    };
    const ideas = tonightIdeas(input({ profile, todayTotals, facts }));
    expect(ideas[0]).toMatchObject({ title: "Omelette", why: "High protein, for the 60 g you still need today" });
  });

  it("never suggests a recipe with one of the person's allergens or foods they dislike", () => {
    const profile = { ...emptyProfile(), allergies: ["peanuts" as const], dislikes: ["mushrooms"] };
    const facts: RecipeFacts = {
      ...noFacts,
      allergens: new Map([[peanutNoodles.id, { contains: ["peanuts" as const], mayContain: [] }]]),
    };
    const shown = titles(tonightIdeas(input({ profile, facts })));
    expect(shown).not.toContain("Peanut noodles");
    expect(shown).not.toContain("Mushroom soup");
    expect(shown).toContain("Omelette");
  });

  it("suggests only what could be a dinner: not a dessert or a drink, unless it's the person's own recipe", () => {
    const cake = dish("Carrot cake", ["carrots", "flour"], { id: "mealdb-1", source: "mealdb", category: "Dessert" });
    const tea = dish("Hawthorn tea", ["hawthorn", "honey"], {
      id: "wikibooks-1",
      source: "wikibooks",
      courses: ["drink"],
    });
    const stew = dish("Beef stew", ["beef", "carrots"], { id: "mealdb-2", source: "mealdb", courses: ["main"] });
    const myCake = makeRecipe("My cake", [ingredient("flour")], { category: "Dessert" });
    const shown = titles(tonightIdeas(input({ recipes: [cake, tea, stew, myCake], savedIds: new Set([myCake.id]) })));
    expect(shown.sort()).toEqual(["Beef stew", "My cake"]);
  });

  it("doesn't suggest a found recipe its source files under no course, like a bread or muffins", () => {
    const bread = dish("Pain au levain", ["flour", "water", "salt", "starter"], {
      id: "wikibooks-3",
      source: "wikibooks",
    });
    const muffins = dish("Marzipan muffins", ["flour", "marzipan", "eggs"], { id: "wikibooks-4", source: "wikibooks" });
    const soup = dish("Tomato soup", ["tomatoes", "onion"], {
      id: "wikibooks-5",
      source: "wikibooks",
      courses: ["soup-salad"],
    });
    expect(titles(tonightIdeas(input({ recipes: [bread, muffins, soup] })))).toEqual(["Tomato soup"]);
  });

  it("keeps TheMealDB's dinners, which it files by their main food (Beef, Chicken) rather than as a main", () => {
    const stew = dish("Beef stew", ["beef", "carrots"], { id: "mealdb-3", source: "mealdb", category: "Beef" });
    const unfiled = dish("Mystery dish", ["beef", "carrots"], { id: "mealdb-4", source: "mealdb" });
    expect(titles(tonightIdeas(input({ recipes: [stew, unfiled] })))).toEqual(["Beef stew"]);
  });

  it("leaves out found recipes too small for a dinner, like a poached egg", () => {
    const egg = makeRecipe("Poached egg", [ingredient("egg"), ingredient("vinegar")], {
      id: "wikibooks-2",
      source: "wikibooks",
      courses: ["main"],
    });
    expect(titles(tonightIdeas(input({ recipes: [egg, omelette] })))).toEqual(["Omelette"]);
  });

  it("gives a time only when the steps add up to enough to go by", () => {
    const quick = dish("Quick", ["eggs", "butter"], { steps: ["Fry for 2 minutes."] });
    const slow = dish("Slow", ["beef", "onion"], { steps: ["Simmer for 40 minutes."] });
    const ideas = tonightIdeas(input({ recipes: [quick, slow] }));
    expect(ideas.find((idea) => idea.title === "Quick")?.minutes).toBeNull();
    expect(ideas.find((idea) => idea.title === "Slow")?.minutes).toBe(40);
  });

  it("leaves out what was already eaten today", () => {
    const log = [
      { id: "m1", date: today, recipeId: omelette.id, title: "Omelette", servings: 1, perServing: zeros(), missing: 0 },
    ];
    expect(titles(tonightIdeas(input({ log })))).not.toContain("Omelette");
  });

  it("offers the leftovers to eat soonest first, and skips ones that have been kept too long", () => {
    const leftover = (title: string, made: string): Leftover => ({
      id: `leftover-${title}`,
      recipeId: `own-${title}`,
      title,
      servings: 3,
      perServing: zeros(),
      missing: 0,
      made,
    });
    const ideas = tonightIdeas(
      input({
        leftovers: [leftover("Curry", "2026-11-22"), leftover("Stew", "2026-11-21"), leftover("Old pie", "2026-11-18")],
      }),
    );
    expect(ideas[0]).toMatchObject({
      title: "Stew",
      leftoverId: "leftover-Stew",
      why: "Your leftovers: 3 servings left, eat by tomorrow",
      recipe: null,
    });
    expect(titles(ideas)).not.toContain("Old pie");
    expect(titles(ideas).filter((title) => title === "Curry")).toEqual([]);
  });

  it("says why even with nothing to go on, and tells the person's own recipes apart", () => {
    const ideas = tonightIdeas(input({ savedIds: new Set([omelette.id]) }));
    expect(ideas[0]).toMatchObject({ title: "Omelette", why: "One of your recipes" });
    expect(ideas[1]?.why).toBe("Something new to try");
  });
});

describe("Show me others", () => {
  const ideas = Array.from({ length: 7 }, (_, i) => ({ recipe: null, title: `Idea ${i}`, why: "", minutes: null }));

  it("shows the next three each time, and goes round to the first ones after the last", () => {
    expect(titles(ideasPage(ideas, 0))).toEqual(["Idea 0", "Idea 1", "Idea 2"]);
    expect(titles(ideasPage(ideas, 1))).toEqual(["Idea 3", "Idea 4", "Idea 5"]);
    expect(titles(ideasPage(ideas, 2))).toEqual(["Idea 6"]);
    expect(titles(ideasPage(ideas, 3))).toEqual(["Idea 0", "Idea 1", "Idea 2"]);
    expect(ideasPage(ideas.slice(0, 2), 5)).toHaveLength(2);
    expect(IDEAS_SHOWN).toBe(3);
  });
});

describe("how long a recipe takes", () => {
  it("adds up the times its steps give, and has no estimate when they give none", () => {
    const stew = makeRecipe("Stew", [], {
      steps: ["Brown the meat for 10 minutes.", "Simmer for 1 hour.", "Chop the parsley."],
    });
    expect(estimatedMinutes(stew)).toBe(70);
    expect(estimatedMinutes(makeRecipe("Salad", [], { steps: ["Toss everything."] }))).toBeNull();
  });

  it("says it simply", () => {
    expect(minutesText(35)).toBe("about 35 min");
    expect(minutesText(60)).toBe("about 1 h");
    expect(minutesText(80)).toBe("about 1 h 20 min");
  });
});

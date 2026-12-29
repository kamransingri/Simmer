import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_BROWSE } from "../domain/browseRecipes";
import { blankDraft } from "../domain/editor";
import { computeNutrition, N } from "../domain/nutrition";
import { rankByPantry } from "../domain/pantry";
import { groupPantry } from "../domain/pantryKinds";
import { noFilters } from "../domain/searchFilters";
import { emptyProfile } from "../domain/state";
import { ingredient, makeRecipe, tinyFoodDb } from "../domain/testSupport";
import type { Folder } from "../domain/types";
import {
  esc,
  formatIngredientAmount,
  header,
  messagePage,
  recipeCard,
  setHeaderFilters,
  setHeaderPhoto,
  setSidebarCollapsed,
  setSidebarFolders,
  setUnitSystem,
} from "./common";
import { type DayView, dayPage, dayRecipesHtml, type PlateRow } from "./day";
import { editorPage } from "./editor";
import { type HomeView, homePage } from "./home";
import { kitchenPage } from "./kitchen";
import { type PantryView, pantryListHtml, pantryPage } from "./pantry";
import { pantryMatchesHtml } from "./pantryParts";
import { cuisineResultsHtml, profilePage } from "./profile";
import { type ProfileFit, pantryPreviewHtml, type RecipeViewData, recipePage } from "./recipe";
import { type FilterGroup, type SearchView, searchPage } from "./search";

// These tests check amounts as each recipe writes them; Settings' US and metric units are tested in settings.test.ts.
beforeEach(() => setUnitSystem("original"));

const carbonara = makeRecipe(
  "Carbonara",
  [ingredient("spaghetti", 2, "cup"), ingredient("eggs", 2, "", "large"), ingredient("salt", 0, "", "to taste")],
  { steps: ["Boil 2 cups of spaghetti.", "Beat the 2 large eggs."] },
);

describe("shared pieces", () => {
  it("escapes anything that could be read as HTML", () => {
    expect(esc(`<b>"Tom" & 'Jerry'</b>`)).toBe("&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;");
    expect(esc(undefined)).toBe("");
  });

  it("lists the five places in the sidebar, and marks only the current one", () => {
    const html = header("day");
    expect(html.match(/class="side-link on" aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/class="side-link on" aria-current="page">Today/);
    for (const label of ["For you", "My recipes", "Pantry", "Today", "Me"]) expect(html).toContain(`>${label}</a>`);
    expect(header("home")).toMatch(/class="side-link on" aria-current="page">For you/);
    // The search in the top bar is how recipes are found, and "See what I can make" is in the Pantry.
    expect(html).not.toContain(">Find recipes</a>");
    expect(html).not.toContain("What can I make?");
  });

  it("has a bar of the five places for phones, one tap each, with the current one marked", () => {
    const html = header("kitchen");
    expect(html).toContain('<nav class="bottom-bar" aria-label="Main">');
    for (const [href, label] of [
      ["#/home", "For you"],
      ["#/kitchen", "Recipes"],
      ["#/pantry", "Pantry"],
      ["#/day", "Today"],
      ["#/calendar", "Calendar"],
    ])
      expect(html).toMatch(new RegExp(`href="${href}" class="place[^"]*"[^>]*><svg[^]*?<span>${label}</span></a>`));
    expect(html.match(/class="place/g)).toHaveLength(5);
    // The profile has no tab of its own; the picture at the top right opens it.
    expect(html).not.toContain('href="#/profile" class="place');
    expect(html).toContain('<a class="avatar-link" href="#/profile" aria-label="My profile"');
    expect(html).toContain('href="#/kitchen" class="place on" aria-current="page"');
    expect(html.match(/class="place on"/g)).toHaveLength(1);
    expect(html).not.toContain("toggle-menu");
    expect(header("pantry")).toContain('href="#/pantry" class="place on" aria-current="page"');
  });

  it("has a button at the top of the sidebar that folds it into a strip and opens it again", () => {
    expect(header("day")).toContain(
      'data-action="toggle-sidebar" aria-expanded="true" aria-controls="sidebar-links" aria-label="Collapse the sidebar"',
    );
    setSidebarCollapsed(true);
    expect(header("day")).toContain(
      'aria-expanded="false" aria-controls="sidebar-links" aria-label="Open the sidebar"',
    );
    setSidebarCollapsed(false);
  });

  it("puts a Filters button beside the search, with the number of filters chosen", () => {
    expect(header("day")).toContain(
      'data-action="toggle-filters" aria-expanded="false" aria-controls="filter-panel">Filters</button>',
    );
    setHeaderFilters({ count: 3, open: true });
    expect(header("search")).toContain('aria-expanded="true" aria-controls="filter-panel">Filters (3)</button>');
    expect(header("day")).toContain('aria-expanded="false" aria-controls="filter-panel">Filters (3)</button>');
    setHeaderFilters({ count: 0, open: false });
  });

  it("is called Simmer in the top bar", () => {
    expect(header("home")).toContain('<a class="brand" href="#/home">Simmer</a>');
    expect(header("home")).not.toContain("Mise");
  });

  it("puts a recipe search in the top bar of every screen, filled in when given", () => {
    for (const page of ["home", "day", "kitchen", "pantry", "profile"] as const) {
      expect(header(page)).toContain('data-form="top-search"');
    }
    expect(header("search", { query: 'a"b' })).toContain('value="a&quot;b"');
    expect(header("day")).toContain('data-suggest="dishes"');
  });

  it("lists the folders under My recipes, behind an arrow, and opens them inside a folder", () => {
    setSidebarFolders([
      { id: "f1", name: "Dinners", recipeIds: ["a", "b"] },
      { id: "f2", name: "Baking", recipeIds: [] },
    ]);
    const closed = header("search");
    expect(closed).toContain('data-action="toggle-folders" aria-expanded="false"');
    expect(closed).toContain('id="sidebar-folders" hidden');
    expect(closed).toContain('href="#/kitchen/f1"');
    expect(closed).toContain('Dinners <span class="count">2</span>');
    const inFolder = header("kitchen", { folderId: "f2" });
    expect(inFolder).toContain('aria-expanded="true"');
    expect(inFolder).not.toContain('id="sidebar-folders" hidden');
    expect(inFolder).toContain(
      'href="#/kitchen/f2" class="side-link sub on" data-drop-folder="f2" aria-current="page"',
    );
    expect(inFolder).not.toContain('href="#/kitchen" class="side-link on"');
    setSidebarFolders([]);
    expect(header("search")).not.toContain("toggle-folders");
  });

  it("shows a profile picture in the top bar that opens the profile, instead of a Profile link", () => {
    const html = header("search");
    expect(html).toContain('class="avatar-link" href="#/profile" aria-label="My profile"');
    expect(html).toContain("<svg");
    expect(html).not.toContain(">Profile<");
    expect(header("profile")).toContain('class="avatar-link on" href="#/profile"');
    setHeaderPhoto("blob:me");
    expect(header("search")).toContain('<img src="blob:me" alt="">');
    setHeaderPhoto(null);
  });

  it("scales an ingredient amount for display", () => {
    expect(formatIngredientAmount(ingredient("flour", 1.5, "cup"), 2)).toBe("3 cup");
    expect(formatIngredientAmount(ingredient("flour", 250, "g"), 0.5)).toBe("125 g");
    expect(formatIngredientAmount(ingredient("salt", 0, "", "to taste"), 2)).toBe("to taste");
  });

  it("shows a recipe card with its calories only when they are known", () => {
    expect(recipeCard(carbonara, "#/recipe/x", null)).not.toContain("kcal");
    expect(recipeCard(carbonara, "#/recipe/x", 584.4)).toContain("about 584 kcal per serving");
    expect(recipeCard(makeRecipe("<script>", [ingredient("x")]), "#/recipe/x", null)).not.toContain("<script>");
  });

  it("explains a missing recipe", () => {
    expect(messagePage("kitchen", "Recipe not found", "It may have been removed.")).toContain("Recipe not found");
  });
});

describe("For you screen", () => {
  const many = Array.from({ length: 10 }, (_, index) => makeRecipe(`Dish ${index}`, [ingredient("rice")]));
  const shelf = { key: "quick" as const, title: "Quick to make", reason: "5 ingredients or fewer", recipes: many };
  const view = (changes: Partial<HomeView> = {}): HomeView => ({
    status: "ready",
    shelves: [shelf],
    open: null,
    shown: 24,
    profileSet: true,
    hrefFor: (recipe) => `#/found/${recipe.id}`,
    tonight: null,
    ...changes,
  });

  it("shows each row with its reason, a few recipes, and See all for the rest", () => {
    const html = homePage(view());
    expect(html).toContain("<h1>For you</h1>");
    expect(html).toContain("Quick to make");
    expect(html).toContain("5 ingredients or fewer");
    expect(html.match(/class="card"/g)).toHaveLength(8);
    expect(html).toContain('data-action="open-shelf" data-key="quick">See all 10</button>');
    expect(html).toContain('href="#/found/own-Dish 0"');
  });

  it("shows a whole row after See all, with a way back", () => {
    const html = homePage(view({ open: "quick" }));
    expect(html).toContain('data-action="close-shelf">← For you</button>');
    expect(html.match(/class="card"/g)).toHaveLength(10);
  });

  it("covers loading and failing, and points to the profile until there is one", () => {
    expect(homePage(view({ status: "loading", shelves: [] }))).toContain("Picking recipes for you…");
    expect(homePage(view({ status: "failed", shelves: [] }))).toContain("Couldn't load the recipes");
    expect(homePage(view({ profileSet: false }))).toContain('<a href="#/profile">Set up your profile</a>');
    expect(homePage(view())).not.toContain("Set up your profile");
  });

  describe("What should I make tonight?", () => {
    const curry = makeRecipe("Chicken Curry", [ingredient("chicken")]);
    const tonight = {
      ideas: [
        { recipe: curry, title: "Chicken Curry", why: "You have everything for it", minutes: 35 },
        {
          recipe: null,
          title: "Stew",
          why: "Your leftovers: 2 servings left, eat by Wed",
          minutes: null,
          leftoverId: "l1",
        },
      ],
      canRefresh: true,
      hasPantry: false,
    };

    it("shows each idea with its picture, why it was picked and an estimated time, and Show me others", () => {
      const html = homePage(view({ tonight }));
      expect(html).toContain("What should I make tonight?");
      expect(html).toContain('<a class="idea-card" href="#/found/own-Chicken Curry">');
      expect(html).toContain('<p class="idea-why">You have everything for it</p>');
      expect(html).toContain("about 35 min (estimate)");
      expect(html).toContain('data-action="tonight-others">Show me others</button>');
      // Leftovers open Today, where a serving can be eaten.
      expect(html).toContain('<a class="idea-card" href="#/day">');
      expect(html).toContain("Add what's in your pantry");
    });

    it("leaves out Show me others when there are no others, the pantry note once it has food, and itself in See all", () => {
      const html = homePage(view({ tonight: { ...tonight, canRefresh: false, hasPantry: true } }));
      expect(html).not.toContain("tonight-others");
      expect(html).not.toContain("Add what's in your pantry");
      expect(homePage(view({ tonight, open: "quick" }))).not.toContain("What should I make tonight?");
      expect(homePage(view())).not.toContain("What should I make tonight?");
    });
  });
});

describe("search screen", () => {
  const idle: SearchView = {
    typed: "",
    query: "",
    filters: noFilters(),
    status: "idle",
    results: [],
    total: 0,
    shares: {},
    incomplete: false,
    factsMissing: false,
    profile: emptyProfile(),
    useProfile: true,
    hiddenForAllergies: 0,
    hiddenForDislikes: 0,
    closeMatch: false,
    filtersOpen: false,
    openFilterGroup: null,
    allCuisines: false,
    cuisines: [
      { name: "Italian", count: 90 },
      { name: "Indian", count: 80 },
    ],
    pantry: null,
  };
  const found = (changes: Partial<SearchView> = {}) =>
    searchPage({ ...idle, query: "carbonara", status: "done", results: [carbonara], total: 1, ...changes });

  it("covers every state: start, searching, failed, nothing found and found", () => {
    expect(searchPage(idle)).toContain("What do you want to cook?");
    expect(searchPage({ ...idle, query: "soup", status: "loading" })).toContain('Searching for "soup"');
    expect(searchPage({ ...idle, status: "loading", filters: { ...noFilters(), diets: ["vegan"] } })).toContain(
      "Finding recipes…",
    );
    expect(searchPage({ ...idle, query: "soup", status: "error" })).toContain("Couldn't reach the recipe database");
    expect(searchPage({ ...idle, query: "zzz", status: "done" })).toContain("No recipes found for &quot;zzz&quot;");
    expect(found()).toContain("1 recipe for");
    expect(found()).toContain('href="#/found/own-Carbonara"');
  });

  it("offers dish suggestions under the search box in the top bar as the person types", () => {
    const html = searchPage(idle);
    expect(html).toContain('data-suggest="dishes" role="combobox" aria-autocomplete="list" aria-expanded="false"');
    expect(html).toContain('<ul class="suggestions" id="top-dish-suggestions" role="listbox" hidden></ul>');
    expect(html).not.toContain('data-form="search"');
  });

  it("keeps what was typed in the box, safely, and lets the box be empty when only filters are used", () => {
    const html = searchPage({ ...idle, typed: 'a"b' });
    expect(html).toContain('value="a&quot;b"');
    expect(html).not.toMatch(/name="query"[^>]*required/);
  });

  it("offers every filter, each in its own group, with the chosen ones pressed", () => {
    const filters = {
      diets: ["vegan" as const],
      courses: ["dessert" as const],
      cuisines: ["Indian"],
      maxIngredients: 8,
      macros: {},
      usePantry: false,
    };
    const open = (group: FilterGroup) => searchPage({ ...idle, filtersOpen: true, openFilterGroup: group, filters });
    for (const label of ["Vegetarian", "Gluten-free", "Dairy-free"]) {
      expect(open("diet")).toContain(`aria-pressed="false">${label}<`);
    }
    for (const label of ["Breakfast", "Main", "Soup or salad"]) {
      expect(open("course")).toContain(`aria-pressed="false">${label}<`);
    }
    expect(open("cuisine")).toContain('aria-pressed="false">Italian<');
    expect(open("diet")).toContain('data-group="diet" data-value="vegan" aria-pressed="true"');
    expect(open("course")).toContain('data-group="course" data-value="dessert" aria-pressed="true"');
    expect(open("cuisine")).toContain('data-group="cuisine" data-value="Indian" aria-pressed="true"');
    expect(open("ingredients")).toContain('data-group="ingredients" data-value="8" aria-pressed="true"');
    expect(open("ingredients")).toContain('data-group="ingredients" data-value="any" aria-pressed="false"');
  });

  describe("folded filter groups", () => {
    const filters = {
      diets: ["vegan" as const],
      courses: ["main" as const],
      cuisines: ["Indian", "Thai", "Italian"],
      maxIngredients: 5,
      macros: { protein: "high" as const },
      usePantry: false,
    };

    it("shows each group as one line saying what is chosen, with no options until one is opened", () => {
      const html = searchPage({ ...idle, filtersOpen: true, filters });
      for (const group of ["have", "diet", "course", "cuisine", "nutrition", "ingredients"]) {
        expect(html).toContain(`data-action="toggle-filter-group" data-filter-group="${group}" aria-expanded="false"`);
      }
      expect(html).toContain('<span class="filter-summary">Off</span>');
      expect(html).toContain('<span class="filter-summary">Vegan</span>');
      expect(html).toContain('<span class="filter-summary">Main</span>');
      expect(html).toContain('<span class="filter-summary">Indian, Thai +1</span>');
      expect(html).toContain('<span class="filter-summary">High protein</span>');
      expect(html).toContain('<span class="filter-summary">5 or fewer</span>');
      expect(html).not.toContain('data-group="diet" data-value="vegetarian"');
      expect(html).not.toContain('data-role="macro-level"');
    });

    it("says Any for a group with nothing chosen", () => {
      const html = searchPage({ ...idle, filtersOpen: true });
      expect(html).toContain('<span class="filter-summary">Any</span>');
    });

    it("opens only the group that was tapped", () => {
      const html = searchPage({ ...idle, filtersOpen: true, filters, openFilterGroup: "course" });
      expect(html).toContain('data-filter-group="course" aria-expanded="true"');
      expect(html).toContain('data-group="course" data-value="dessert" aria-pressed="false"');
      expect(html).not.toContain('data-group="diet" data-value="vegetarian"');
      expect(html).toContain('data-filter-group="diet" aria-expanded="false"');
    });
  });

  it("offers a low, medium or high menu for protein, carbs and fat, with the chosen level selected", () => {
    const html = searchPage({
      ...idle,
      filtersOpen: true,
      openFilterGroup: "nutrition",
      filters: { ...noFilters(), macros: { protein: "high" } },
    });
    for (const macro of ["protein", "carbs", "fat"]) expect(html).toContain(`data-macro="${macro}"`);
    expect(html).toContain('<option value="high" selected>High (25% of calories or more)</option>');
    expect(html).toContain("Low (under 25% of calories)");
    expect(html).not.toContain("Fiber");
  });

  it("shows a chosen nutrition level as a chip, and each result's split so the match can be checked", () => {
    const filters = { ...noFilters(), macros: { protein: "high" as const, carbs: "low" as const } };
    const shares = { "own-Carbonara": { protein: 30, carbs: 20, fat: 50 } };
    const html = found({ filters, shares });
    expect(html).toContain('aria-label="Remove filter: High protein"');
    expect(html).toContain('aria-label="Remove filter: Low carbs"');
    expect(html).toContain("30% protein · 20% carbs · 50% fat");
    expect(html).toContain("only worked out for recipes where every ingredient could be counted");
    expect(found({ shares })).not.toContain("30% protein");
  });

  describe("with a profile", () => {
    const profile = {
      diets: ["vegetarian" as const],
      allergies: ["peanuts" as const],
      favoriteCuisines: ["Italian"],
      goals: {},
      dislikes: ["olives"],
    };
    const italian = { ...carbonara, area: "Italian" };

    it("offers to set one up when there is none", () => {
      expect(searchPage(idle)).toContain('<a href="#/profile">Set up your profile</a>');
      expect(searchPage(idle)).not.toContain('data-role="use-profile"');
    });

    it("has a switch to use it, saying what it does", () => {
      const html = searchPage({ ...idle, profile });
      expect(html).toContain('data-role="use-profile" checked');
      expect(html).toContain("Vegetarian · avoids peanuts · skips olives · Italian first");
      expect(searchPage({ ...idle, profile, useProfile: false })).not.toContain('data-role="use-profile" checked');
    });

    it("marks favorite cuisines, says recipes were hidden for allergies, and says the profile was used", () => {
      const html = found({ profile, results: [italian], hiddenForAllergies: 3 });
      expect(html).toContain("★ a favorite cuisine");
      expect(html).toContain("3 recipes were hidden because they contain or may contain something you're allergic to.");
      expect(html).toContain("(using your profile)");
    });

    it("says the profile may be why nothing was found, and how to see every match", () => {
      const html = searchPage({ ...idle, query: "peanut", status: "done", profile, hiddenForAllergies: 15 });
      expect(html).toContain("Your profile is switched on and may be what rules these out.");
      expect(html).toContain("15 recipes were hidden");
      expect(searchPage({ ...idle, query: "zzz", status: "done" })).not.toContain("Your profile");
    });

    it("says how many recipes were hidden for using a food the person doesn't like", () => {
      expect(found({ profile, hiddenForDislikes: 2 })).toContain(
        "2 recipes were hidden because they use a food you don't like.",
      );
      expect(found({ profile, hiddenForDislikes: 0 })).not.toContain("a food you don't like");
    });

    it("does none of that while it is switched off", () => {
      const html = found({ profile, useProfile: false, results: [italian], hiddenForAllergies: 0 });
      expect(html).not.toContain("★ a favorite cuisine");
      expect(html).not.toContain("using your profile");
    });
  });

  it("hides the filter panel until asked, but always shows the chosen filters and how many there are", () => {
    const filters = { ...noFilters(), diets: ["vegan" as const], cuisines: ["Indian"] };
    const closed = searchPage({ ...idle, filters });
    expect(closed).toContain('id="filter-panel" hidden');
    expect(closed).toContain("Filters (2)");
    expect(closed).toContain('aria-label="Remove filter: Vegan"');
    expect(closed).toContain('aria-label="Remove filter: Indian"');
    expect(closed).toContain('data-action="clear-filters"');
    expect(searchPage({ ...idle, filtersOpen: true })).not.toContain('id="filter-panel" hidden');
    expect(searchPage(idle)).not.toContain('data-action="clear-filters"');
  });

  it("lists the most common cuisines first, with a button for the rest that keeps a chosen one in view", () => {
    const many = Array.from({ length: 20 }, (_, index) => ({ name: `Cuisine ${index}`, count: 20 - index }));
    const cuisineOpen = { ...idle, filtersOpen: true, openFilterGroup: "cuisine" as const };
    const short = searchPage({ ...cuisineOpen, cuisines: many });
    expect(short).toContain("Cuisine 11<");
    expect(short).not.toContain("Cuisine 12<");
    expect(short).toContain("Show all 20 cuisines");
    const chosen = searchPage({
      ...cuisineOpen,
      cuisines: many,
      filters: { ...noFilters(), cuisines: ["Cuisine 19"] },
    });
    expect(chosen).toContain('data-value="Cuisine 19" aria-pressed="true"');
    expect(searchPage({ ...cuisineOpen, cuisines: many, allCuisines: true })).toContain("Cuisine 15<");
    expect(searchPage({ ...cuisineOpen, cuisines: null })).toContain("Loading cuisines…");
  });

  it("says how many recipes fit the filters, and offers more when the list is cut short", () => {
    const html = found({ query: "", total: 120, filters: { ...noFilters(), courses: ["main"] } });
    expect(html).toContain("120 recipes fit your filters");
    expect(html).toContain("Showing 1 of 120.");
    expect(html).toContain('data-action="show-more"');
    expect(found({ total: 2, filters: { ...noFilters(), diets: ["vegan"] } })).toContain(
      '2 recipes for "carbonara" that fit your filters',
    );
    expect(found({ query: "", filters: { ...noFilters(), courses: ["main"] } })).toContain(
      "1 recipe fits your filters",
    );
    expect(found({ total: 120, filtersOpen: true })).toContain('data-action="show-results">Show 120 recipes<');
    expect(found()).not.toContain('data-action="show-more"');
  });

  it("explains an empty result from filters differently from one for words", () => {
    const html = searchPage({ ...idle, status: "done", filters: { ...noFilters(), diets: ["vegan"] } });
    expect(html).toContain("No recipes fit these filters");
    expect(html).toContain("Try removing a filter");
  });

  it("explains how diets are checked, and says so when the diet information is missing", () => {
    const vegan = { ...noFilters(), diets: ["vegan" as const] };
    expect(found({ filters: vegan })).toContain("Diets are checked against every ingredient");
    expect(found({ filters: vegan, factsMissing: true })).toContain(
      "The diet and nutrition information couldn't be loaded",
    );
    expect(found()).not.toContain("Diets are checked");
    expect(found({ filters: { ...noFilters(), cuisines: ["Italian"] } })).toContain("Cuisine and course come from");
  });

  it("says when the results are close spellings of what was typed", () => {
    expect(found({ query: "chiken curry", closeMatch: true })).toContain(
      'Showing close matches for "chiken curry": no recipe title has it spelled that way.',
    );
    expect(found()).not.toContain("close matches");
  });

  describe("Uses what I have", () => {
    const recipes = [
      makeRecipe("Garlic Pasta", [
        ingredient("pasta", 200, "g"),
        ingredient("garlic", 2),
        ingredient("parmesan", 30, "g"),
      ]),
      makeRecipe("Plain Pasta", [ingredient("pasta", 200, "g")]),
    ];
    const items = [{ name: "pasta", qty: 500, unit: "g" as const }, { name: "garlic" }];
    const matches = rankByPantry(recipes, items, { assumeBasics: true, query: "" });
    const withPantry = (changes: Partial<SearchView> = {}) =>
      searchPage({
        ...idle,
        status: "done",
        filters: { ...noFilters(), usePantry: true },
        results: matches.map((match) => match.recipe),
        total: matches.length,
        pantry: { matches, savedCount: 2, today: [], assumeBasics: true, savedIds: new Set() },
        ...changes,
      });

    it("is a filter chip, and shows as a chosen filter that can be removed", () => {
      expect(searchPage({ ...idle, filtersOpen: true, openFilterGroup: "have" })).toContain(
        'data-group="pantry" data-value="on" aria-pressed="false">Uses what I have<',
      );
      const html = withPantry();
      expect(html).toContain('aria-label="Remove filter: Uses what I have"');
      expect(html).toContain("Filters (1)");
    });

    it("ranks recipes by what is missing, saying how many of the ingredients the person has", () => {
      const html = withPantry();
      expect(html.indexOf("Ready to cook")).toBeLessThan(html.indexOf("1 ingredient missing or short"));
      expect(html).toContain("You have 2 of 3");
      expect(html).toContain("Missing: parmesan");
      expect(html).toContain("2 recipes use what you have, closest to ready first");
      expect(withPantry({ filters: { ...noFilters(), usePantry: true, diets: ["vegan"] } })).toContain(
        "2 recipes use what you have and fit your filters",
      );
    });

    it("offers foods for today, with a keep button, and the basics switch", () => {
      const html = withPantry({
        filtersOpen: true,
        openFilterGroup: "have",
        pantry: { matches, savedCount: 2, today: [{ name: "cream" }], assumeBasics: true, savedIds: new Set() },
      });
      expect(html).toContain('Ranked by 2 foods in <a href="#/pantry">my pantry</a> and 1 food for today');
      expect(html).toContain('data-form="today-add"');
      expect(html).toContain('data-action="keep-today" data-name="cream"');
      expect(html).toContain('data-action="edit-today-item" data-name="cream"');
      expect(html).toContain('data-role="assume-basics" checked');
    });

    it("says to add foods in the Pantry when there are none", () => {
      const html = withPantry({
        results: [],
        total: 0,
        pantry: { matches: [], savedCount: 0, today: [], assumeBasics: true, savedIds: new Set() },
      });
      expect(html).toContain("Your pantry is empty");
      expect(html).toContain('<a class="btn primary" href="#/pantry">Open my pantry</a>');
    });

    it("tags the person's own recipes and opens their saved copy", () => {
      const html = pantryMatchesHtml(matches, new Set(["own-Garlic Pasta"]));
      expect(html).toContain("In my recipes");
      expect(html).toContain('href="#/recipe/own-Garlic%20Pasta"');
      expect(html).toContain('href="#/found/own-Plain%20Pasta"');
    });

    it("says what is not enough, with how much is held against how much is needed", () => {
      const match = {
        recipe: makeRecipe("Big Pasta", [ingredient("pasta", 800, "g"), ingredient("eggs", 3, "", "large")]),
        have: 0,
        needed: 2,
        covered: [],
        missing: [ingredient("eggs", 3, "", "large")],
        short: [{ ingredient: ingredient("pasta", 800, "g"), haveQty: 500 }],
        usedItems: [],
        standIns: [],
      };
      const html = pantryMatchesHtml([match], new Set());
      expect(html).toContain("Not enough: pasta (have 500 g of 800 g)");
      expect(html).toContain("2 ingredients missing or short");
      expect(html).not.toContain("Nothing missing");
    });

    it("says which fish the recipe asks for when the pantry's fish stands in for it", () => {
      const salmon = ingredient("Salmon Fillets", 2);
      const match = {
        recipe: makeRecipe("Salmon teriyaki", [salmon]),
        have: 1,
        needed: 1,
        covered: [salmon],
        missing: [],
        short: [],
        usedItems: ["fish"],
        standIns: [{ ingredient: salmon, item: "fish" }],
      };
      const html = pantryMatchesHtml([match], new Set());
      expect(html).toContain("Using your fish for the salmon fillets");
      expect(html).not.toContain("Uses your fish");
    });
  });

  it("warns when one collection of recipes could not be reached, but still shows the other's recipes", () => {
    const html = found({ incomplete: true });
    expect(html).toContain("Some recipes couldn't be loaded");
    expect(html).toContain("Carbonara");
    expect(found()).not.toContain("couldn't be loaded");
  });
});

describe("Pantry screen", () => {
  const items = [
    { name: "pasta", qty: 500, unit: "g" as const },
    { name: "eggs", qty: 12, unit: "" as const },
    { name: "garlic" },
  ];
  const view = (changes: Partial<PantryView> = {}): PantryView => ({
    items,
    today: "2026-12-29",
    soon: [],
    groups: groupPantry(items, tinyFoodDb()),
    filter: "",
    folded: new Set(),
    editing: null,
    ...changes,
  });

  it("is its own place, marked in the navigation", () => {
    const html = pantryPage(view());
    expect(html).toContain("<h1>My pantry</h1>");
    expect(html).toContain('href="#/pantry" class="side-link on" aria-current="page"');
  });

  it("adds a food with its amount and unit in boxes of their own, the amount optional", () => {
    const html = pantryPage(view());
    expect(html).toContain('data-form="pantry-add"');
    expect(html).toContain('data-suggest="foods"');
    expect(html).toMatch(/<span>Amount<\/span>\s*<input name="qty" type="number"[^>]*placeholder="Optional"/);
    expect(html).not.toMatch(/name="qty"[^>]*required/);
    expect(html).toContain(
      '<select name="unit"><option value="" selected>no unit</option><option value="g">g</option>',
    );
  });

  it("lists the foods as rows in groups by kind, A to Z, with how many each holds", () => {
    const html = pantryPage(view());
    expect(html).toContain("<h2>3 foods</h2>");
    const dairy = html.indexOf("Dairy and eggs");
    const grains = html.indexOf("Grains, pasta and bread");
    const other = html.indexOf("Other");
    expect(dairy).toBeGreaterThan(0);
    expect(grains).toBeGreaterThan(dairy);
    expect(other).toBeGreaterThan(grains);
    expect(html).toContain('<span class="pantry-name">pasta</span>\n    <span class="pantry-amount">500 g</span>');
    // A food with no amount shows just its name.
    expect(html).toContain('<span class="pantry-name">garlic</span>\n    <span class="pantry-amount"></span>');
  });

  it("folds a group up, and opens every group while finding a food", () => {
    const folded = pantryPage(view({ folded: new Set(["Other"]) }));
    expect(folded).toMatch(/data-kind="Other" aria-expanded="false"[\s\S]*?hidden>/);
    expect(folded).toContain('data-kind="Dairy and eggs" aria-expanded="true"');
    const found = pantryListHtml(view({ folded: new Set(["Other"]), filter: "GAR" }));
    expect(found).toContain('data-kind="Other" aria-expanded="true"');
    expect(found).toContain(">garlic<");
    expect(found).not.toContain(">pasta<");
    expect(pantryListHtml(view({ filter: "zzz" }))).toContain('No food in your pantry matches "zzz".');
  });

  it("changes a food's amount in its row, and removes a food", () => {
    const html = pantryPage(view());
    expect(html).toContain(
      'data-action="edit-pantry-item" data-name="pasta" aria-label="Change the amount or use-by date of pasta"',
    );
    expect(html).toContain('data-action="remove-pantry" data-name="garlic"');
    const editing = pantryPage(view({ editing: "pasta" }));
    expect(editing).toContain('data-form="pantry-edit" data-name="pasta"');
    expect(editing).toContain('value="500" placeholder="Amount"');
    expect(editing).toContain('<option value="g" selected>g</option>');
  });

  it("shows a plain list while the kinds are loading, and a find box only for a longer pantry", () => {
    expect(pantryPage(view({ groups: null }))).not.toContain("kind-head");
    expect(pantryPage(view({ groups: null }))).toContain(">garlic<");
    expect(pantryPage(view())).not.toContain('data-role="pantry-filter"');
    const many = Array.from({ length: 8 }, (_, index) => ({ name: `food ${index}` }));
    expect(pantryPage(view({ items: many, groups: null }))).toContain('data-role="pantry-filter"');
  });

  it("explains an empty pantry and offers nothing to clear or cook with", () => {
    const html = pantryPage(view({ items: [], groups: [] }));
    expect(html).toContain("Your pantry is empty");
    expect(html).not.toContain('data-action="clear-pantry"');
    expect(html).not.toContain('data-action="cook-with-pantry"');
    expect(pantryPage(view())).toContain('data-action="cook-with-pantry">See what I can make</button>');
  });
});

describe("My recipes screen", () => {
  const folders: Folder[] = [{ id: "f1", name: "Dinners", recipeIds: ["own-Carbonara"] }];
  const base = {
    folders,
    selectedFolderId: null,
    totalRecipes: 1,
    recipes: [carbonara],
    browse: { choices: DEFAULT_BROWSE, hidden: 0, unknownTime: 0, pantryEmpty: false },
    caloriesFor: () => 584,
  };

  it("offers sorting and filters once there are two recipes to sort", () => {
    expect(kitchenPage(base)).not.toContain("sort-recipes");
    expect(kitchenPage({ ...base, totalRecipes: 2 })).toContain('data-sort="rating"');
  });

  it("points to the Pantry when filtering by an empty one", () => {
    const browse = { ...base.browse, choices: { ...DEFAULT_BROWSE, inPantry: true }, hidden: 1, pantryEmpty: true };
    const html = kitchenPage({ ...base, recipes: [], browse });
    expect(html).toContain("Your pantry is empty");
    expect(html).toContain('href="#/pantry"');
    expect(html).toContain("show-all-recipes");
  });

  it("has the recipes and a New recipe button, and no pantry", () => {
    const html = kitchenPage(base);
    expect(html).toContain("<h1>My recipes</h1>");
    expect(html).toContain('<a class="btn primary" href="#/new">+ New recipe</a>');
    expect(html).not.toContain('data-form="pantry-add"');
    expect(html).not.toContain("jump-to-pantry");
  });

  it("shows recipes with their calories and the folders as filters", () => {
    const html = kitchenPage(base);
    expect(html).toContain("All recipes");
    expect(html).toContain("about 584 kcal per serving");
    expect(html).toContain('href="#/kitchen/f1"');
  });

  it("marks a recipe whose servings are not stated, and no other", () => {
    const unstated = { ...carbonara, servingsAssumed: true };
    expect(kitchenPage({ ...base, recipes: [unstated], caloriesFor: () => null })).toContain("servings not stated");
    expect(kitchenPage(base)).not.toContain("servings not stated");
  });

  it("lets each recipe be dragged and each folder, and All recipes, take a dropped recipe", () => {
    const html = kitchenPage(base);
    expect(html).toContain('<div class="drag-item" data-drag-recipe="own-Carbonara">');
    expect(html).toContain('href="#/kitchen" data-drop-folder="all"');
    expect(html).toContain('href="#/kitchen/f1" data-drop-folder="f1"');
    expect(html).toContain("press and hold a recipe, then drag it onto a folder");
    expect(kitchenPage({ ...base, folders: [] })).not.toContain("drag it onto a folder");
  });

  it("shows the folders as tiles under Your folders, each with its recipe count, above the recipes", () => {
    const html = kitchenPage(base);
    expect(html).toContain('<h2 id="kitchen-folders-title">Your folders</h2>');
    expect(html).toMatch(
      /href="#\/kitchen\/f1" data-drop-folder="f1">\s*<svg[\s\S]*?<b>Dinners<\/b><span class="muted">1 recipe<\/span>/,
    );
    expect(html).toMatch(/href="#\/kitchen" data-drop-folder="all" aria-current="page">/);
    expect(html.indexOf("Your folders")).toBeLessThan(html.indexOf('id="kitchen-recipes-title"'));
    expect(html).toContain(">+ New folder</button>");
    expect(kitchenPage({ ...base, folders: [] })).toContain("Make folders to sort your recipes");
  });

  it("confirms a new folder right under the Add folder box, says how to fill it, and highlights its chip", () => {
    const text = 'Folder "Dinners" created. To add recipes, press and hold one below and drag it onto "Dinners".';
    const html = kitchenPage({ ...base, folderNotice: { ok: true, text }, newFolderId: "f1" });
    const form = html.indexOf('data-form="new-folder"');
    const notice = html.indexOf(
      '<p class="notice ok" role="status"><span aria-hidden="true">✓</span> Folder &quot;Dinners&quot; created.',
    );
    expect(notice).toBeGreaterThan(form);
    expect(html).toContain('class="folder-tile just-made" href="#/kitchen/f1"');
    expect(kitchenPage(base)).not.toContain('class="notice');
    expect(kitchenPage(base)).not.toContain("just-made");
  });

  it("says why a folder name can't be used under the box, keeping what was typed to fix", () => {
    const html = kitchenPage({
      ...base,
      folderNotice: { ok: false, text: 'You already have a folder called "Dinners". Pick another name.' },
      typedFolderName: "dinners",
    });
    expect(html).toContain(
      '<p class="notice error" role="alert">You already have a folder called &quot;Dinners&quot;.',
    );
    expect(html).toContain('maxlength="40" value="dinners"');
  });

  it("explains no saved recipes and an empty folder differently", () => {
    expect(kitchenPage({ ...base, totalRecipes: 0, recipes: [] })).toContain("No recipes saved yet");
    const emptyFolder = kitchenPage({ ...base, selectedFolderId: "f1", recipes: [] });
    expect(emptyFolder).toContain("This folder is empty");
    expect(emptyFolder).toContain('<h2 id="kitchen-recipes-title">Dinners</h2>');
    expect(emptyFolder).toContain('data-action="delete-folder"');
  });
});

describe("recipe screen", () => {
  const db = tinyFoodDb();
  const ready = { status: "ready", result: computeNutrition(carbonara, db) } as const;
  const view = (changes: Partial<RecipeViewData> = {}): RecipeViewData => ({
    recipe: carbonara,
    saved: false,
    folders: [],
    memberOf: new Set(),
    popOpen: false,
    moreOpen: false,
    hasUserPhoto: false,
    eatOpen: false,
    planOpen: false,
    eatPlan: null,
    today: "2026-10-13",
    nutrition: ready,
    ui: { adjusting: false, scale: 1, nutrient: "protein", target: null },
    picker: null,
    allergies: null,
    disliked: [],
    ...changes,
  });

  it("has four labelled buttons, I ate this, Save, Folder and More, and no tabs", () => {
    const html = recipePage(view());
    for (const [action, label] of [
      ["toggle-eat", "I ate this"],
      ["toggle-save", "Save"],
      ["toggle-pop", "Folder"],
      ["toggle-more", "More"],
    ])
      expect(html).toMatch(new RegExp(`data-action="${action}"[^>]*>.*?<span class="action-label">${label}</span>`));
    expect(html).not.toContain('role="tab"');
  });

  it("shows Save as a bookmark that is filled once saved, and pressing it again removes the recipe", () => {
    expect(recipePage(view())).toContain('class="action" data-action="toggle-save" aria-pressed="false"');
    const saved = recipePage(view({ saved: true }));
    expect(saved).toContain('class="action on" data-action="toggle-save" aria-pressed="true"');
    expect(saved).toContain('<span class="action-label">Saved</span>');
    expect(saved).not.toContain("delete-recipe");
  });

  it("confirms a folder made from the Folder pop-up inside the pop-up", () => {
    const text = 'Folder "Quick" created and this recipe added to it.';
    const html = recipePage(view({ popOpen: true, folderNotice: { ok: true, text } }));
    const popup = html.slice(html.indexOf('aria-label="Save to folders"'));
    expect(popup).toContain("✓</span> Folder &quot;Quick&quot; created and this recipe added to it.");
  });

  it("offers Start cooking above the steps, or Continue at the step a recipe is being cooked at", () => {
    const html = recipePage(view());
    const steps = html.slice(html.indexOf('id="steps-panel"'));
    expect(steps).toContain('data-action="start-cooking">Start cooking</button>');
    expect(recipePage(view({ cookingStep: 3 }))).toContain(
      'data-action="start-cooking">Continue cooking (step 4)</button>',
    );
    expect(recipePage(view({ recipe: { ...carbonara, steps: [] } }))).not.toContain("start-cooking");
  });

  it("says which folders a recipe is in, each a link to the folder", () => {
    const folders = [
      { id: "f1", name: "Dinners", recipeIds: ["own-Carbonara"] },
      { id: "f2", name: "Quick", recipeIds: ["own-Carbonara"] },
      { id: "f3", name: "Baking", recipeIds: [] },
    ];
    const html = recipePage(view({ saved: true, folders, memberOf: new Set(["f1", "f2"]) }));
    expect(html).toContain(
      'In your folders: <a href="#/kitchen/f1">Dinners</a>, <a href="#/kitchen/f2">Quick</a></span>',
    );
    expect(html).not.toContain('href="#/kitchen/f3"');
    expect(recipePage(view())).not.toContain("In your folder");
  });

  it("links to the folder made from the Folder pop-up", () => {
    const html = recipePage(
      view({
        popOpen: true,
        folderNotice: { ok: true, text: "Folder made.", link: { label: "Open the folder", href: "#/kitchen/f9" } },
      }),
    );
    expect(html).toContain('Folder made. <a href="#/kitchen/f9">Open the folder</a></p>');
  });

  it("says how many folders a recipe is in on its Folder button", () => {
    expect(recipePage(view({ memberOf: new Set(["f1", "f2"]) }))).toContain(
      '<span class="action-label">Folder (2)</span>',
    );
  });

  it("keeps editing, the photo and the original recipe in More, and edit and photo for saved recipes only", () => {
    const withSource = { ...carbonara, sourceUrl: "https://example.test/carbonara" };
    const saved = recipePage(view({ recipe: withSource, saved: true, moreOpen: true }));
    expect(saved).toContain('<a class="menu-item" href="#/edit/own-Carbonara">Edit recipe</a>');
    expect(saved).toContain('data-action="choose-photo">Add my photo</button>');
    expect(saved).toContain(
      'href="https://example.test/carbonara" target="_blank" rel="noopener noreferrer">Open original recipe',
    );
    expect(recipePage(view({ saved: true }))).not.toContain("Edit recipe");
    const unsaved = recipePage(view({ recipe: withSource, moreOpen: true }));
    expect(unsaved).not.toContain("Edit recipe");
    expect(unsaved).not.toContain("choose-photo");
    expect(unsaved).toContain("Open original recipe");
    expect(unsaved).toContain("Save the recipe to edit it or add your own photo.");
  });

  it("has the servings box and the multiplier in the Ingredients section, and the source notes at the bottom", () => {
    const html = recipePage(
      view({ recipe: { ...carbonara, source: "wikibooks", sourceUrl: "https://example.test/c" } }),
    );
    const ingredients = html.slice(html.indexOf('id="ingredients-panel"'), html.indexOf('id="steps-panel"'));
    expect(ingredients).toContain('data-role="servings"');
    expect(ingredients).toContain('data-action="set-scale"');
    expect(html.indexOf("About this recipe")).toBeGreaterThan(html.indexOf('id="steps-panel"'));
    expect(html.indexOf("Wikibooks Cookbook")).toBeGreaterThan(html.indexOf("About this recipe"));
  });

  it("shows nutrition when ready, and a plain message while loading or if loading failed", () => {
    expect(recipePage(view())).toContain("kcal");
    expect(recipePage(view({ nutrition: { status: "loading" } }))).toContain("Loading nutrition data");
    expect(recipePage(view({ nutrition: { status: "failed" } }))).toContain("Couldn't load the nutrition data");
  });

  it("scales ingredient amounts and the amounts written in the steps", () => {
    const html = recipePage(view({ ui: { adjusting: false, scale: 2, nutrient: "protein", target: null } }));
    expect(html).toContain("Amounts shown for 8 servings");
    expect(html).toContain('<span class="amount">4 cup</span>');
    expect(html).toContain('<mark class="scaled-amt">4 cups</mark>');
  });

  it("leaves 'to taste' out of the nutrition count without a warning", () => {
    const html = recipePage(view());
    expect(html).toContain("Counted all 2 ingredients");
    expect(html).toContain("Left out of the nutrition numbers");
  });

  it("has a Plan it button whose form picks a day from today on, a meal and servings", () => {
    expect(recipePage(view())).toContain('data-action="toggle-plan-pop"');
    expect(recipePage(view())).not.toContain('data-form="plan-meal"');
    const open = recipePage(view({ planOpen: true }));
    expect(open).toContain('data-form="plan-meal"');
    expect(open).toContain('name="date" type="date" value="2026-10-13" min="2026-10-13"');
    expect(open).toContain('<option value="dinner">Dinner</option>');
    expect(open).toContain('name="servings" type="number" min="0.1" max="50" step="any" value="1"');
    expect(open).toContain("Add to calendar");
  });

  it("offers an optional note in the I ate this form, with suggestions", () => {
    const open = recipePage(view({ eatOpen: true }));
    expect(open).toContain('name="note"');
    expect(open).toContain('list="meal-labels"');
    expect(open).toContain('<datalist id="meal-labels">');
  });

  it("has an I ate this button, and its open form starts at 1 serving today and accepts any amount", () => {
    expect(recipePage(view())).toContain("I ate this");
    expect(recipePage(view())).not.toContain('data-form="log-meal"');
    const open = recipePage(view({ eatOpen: true }));
    expect(open).toContain('data-form="log-meal"');
    expect(open).toContain('value="2026-10-13"');
    // "step=any" matters: with a fixed step the browser refuses ordinary values such as 1 or 2.
    expect(open).toMatch(/name="servings" type="number" min="0.1" max="50" step="any" value="1"/);
  });

  it("explains why it cannot log while the nutrition data is loading", () => {
    const loading = recipePage(view({ eatOpen: true, nutrition: { status: "loading" } }));
    expect(loading).toContain("Loading nutrition data… try again in a moment.");
    expect(loading).not.toContain('data-form="log-meal"');
  });

  describe("I ate this and the pantry", () => {
    const plan = {
      changes: [
        {
          name: "pasta",
          before: { name: "pasta", qty: 1, unit: "kg" as const },
          after: { name: "pasta", qty: 0.9, unit: "kg" as const },
          hadLess: false,
        },
        { name: "eggs", before: { name: "eggs", qty: 1, unit: "" as const }, after: null, hadLess: true },
      ],
      notChanged: [{ name: "salt", reason: "no amount is kept for it" }],
    };

    it("has no separate cooking button, just I ate this", () => {
      const html = recipePage(view());
      expect(html).toContain("I ate this");
      expect(html).not.toContain("I cooked this");
      expect(html).not.toContain("toggle-cook");
    });

    it("asks for the servings, the day and a note, and shows what will come out of the pantry", () => {
      const html = recipePage(view({ eatOpen: true, eatPlan: plan }));
      expect(html).toContain("Servings you ate");
      expect(html).toContain('data-role="eat-servings"');
      expect(html).toContain('name="note"');
      expect(html).toContain("Eating 1 serving takes this out of your pantry:");
      expect(html).toContain("<b>pasta</b>: 1 kg → 0.9 kg");
      expect(html).toContain("<b>eggs</b>: 1 → used up");
      expect(html).toContain("you had less than this needs");
      expect(html).toContain("Left as they are: salt (no amount is kept for it)");
    });

    it("lets the user choose whether to take it out of the pantry, on by default", () => {
      expect(recipePage(view({ eatOpen: true, eatPlan: plan }))).toMatch(/name="usePantry" checked/);
    });

    it("explains when nothing in the pantry matches, and offers no pantry checkbox", () => {
      const html = recipePage(view({ eatOpen: true, eatPlan: { changes: [], notChanged: [] } }));
      expect(html).toContain("nothing will be taken out");
      expect(html).not.toContain('name="usePantry"');
    });

    it("redraws only the preview for another number of servings", () => {
      const html = pantryPreviewHtml(plan, 2.5);
      expect(html).toContain('id="eat-pantry"');
      expect(html).toContain("Eating 2.5 servings takes this out of your pantry:");
      expect(pantryPreviewHtml(null, 1)).toContain("Loading nutrition data");
    });
  });

  it("offers a way to fix each food match, and shows the open picker", () => {
    expect(recipePage(view())).toContain('data-action="open-food-picker"');
    const open = recipePage(view({ picker: { index: 0, query: "pasta", results: db.search("pasta") } }));
    expect(open).toContain('data-role="food-search"');
    expect(open).toContain('data-action="choose-food"');
  });

  it("opens Adjust by nutrient from the Nutrition section, with its slider, and a Done button to close it", () => {
    const closed = recipePage(view());
    const nutrition = closed.slice(closed.indexOf('id="nutrition-panel"'));
    expect(nutrition).toContain('data-action="toggle-adjust" aria-expanded="false">Adjust by nutrient</button>');
    const open = recipePage(view({ ui: { adjusting: true, scale: 1, nutrient: "protein", target: null } }));
    expect(open).toContain('data-role="adjust-slider"');
    expect(open).toContain('data-action="toggle-adjust" aria-expanded="true">Done</button>');
    // While adjusting, the slider decides the amounts, so the multiplier steps aside and says so.
    expect(open).not.toContain('data-action="set-scale"');
    expect(open).toContain("The amounts follow Adjust by nutrient.");
  });

  describe("when the recipe does not say how many servings it makes", () => {
    const unstated = { ...carbonara, servingsAssumed: true };
    const unknown = (changes: Partial<RecipeViewData> = {}) =>
      view({ recipe: unstated, nutrition: { status: "ready", result: computeNutrition(unstated, db) }, ...changes });

    it("asks how many plates it would fill, with an empty box, instead of showing the placeholder number", () => {
      const html = recipePage(unknown());
      expect(html).toContain(
        `<label for="servings-box">The recipe doesn't say how many people it serves. How many plates would it fill?</label>`,
      );
      expect(html).toContain(
        'id="servings-box" type="number" min="1" max="100" step="1" value="" placeholder="?" data-role="servings"',
      );
      expect(html).toContain("Until then, nutrition is shown for the whole recipe.");
      // A question to answer, not an error in red.
      expect(html).not.toContain("the app won't guess");
      expect(recipePage(view())).toContain('value="4" placeholder="?" data-role="servings"');
      expect(recipePage(view())).not.toContain("servings-ask");
    });

    it("shows the whole recipe's nutrition, with no per-serving heading and no share of the daily value", () => {
      const html = recipePage(unknown());
      expect(html).toContain('kcal <span class="kcal-for">for the whole recipe</span>');
      expect(html).not.toContain("Per serving");
      expect(html).not.toContain("per serving</span>");
      expect(html).not.toContain("% of daily value");
      expect(recipePage(view())).toContain("Per serving (the recipe makes 4 servings)");
      expect(recipePage(view())).toContain('kcal <span class="kcal-for">per serving</span>');
    });

    it("shows the whole recipe's calories rather than a quarter of them", () => {
      const totals = computeNutrition(unstated, db).totals;
      const whole = Math.round(totals[N.kcal] ?? 0);
      expect(whole).toBeGreaterThan(0);
      expect(recipePage(unknown())).toContain(
        `<span class="big">${whole}</span> kcal <span class="kcal-for">for the whole recipe</span>`,
      );
    });

    it("scales by a multiplier without claiming a number of servings", () => {
      const html = recipePage(unknown({ ui: { adjusting: false, scale: 2, nutrient: "protein", target: null } }));
      expect(html).toContain("Amounts shown at 2× the written amounts.");
      expect(html).not.toContain("Amounts shown for");
      expect(html).not.toContain("= 8 servings");
    });

    it("explains Adjust by nutrient instead of sliding by servings", () => {
      const html = recipePage(unknown({ ui: { adjusting: true, scale: 1, nutrient: "protein", target: null } }));
      expect(html).toContain("This works in servings, and the recipe doesn't say how many it makes.");
      expect(html).not.toContain('data-role="adjust-slider"');
    });

    it("asks for the servings in the I ate this pop-up instead of offering the form", () => {
      const html = recipePage(unknown({ eatOpen: true }));
      expect(html).toContain("How many servings does this recipe make?");
      expect(html).toContain('placeholder="e.g. 4" data-role="servings"');
      expect(html).not.toContain('data-form="log-meal"');
    });
  });
});

describe("allergy warnings on a recipe page", () => {
  const db = tinyFoodDb();
  const base = {
    recipe: carbonara,
    saved: true,
    folders: [],
    memberOf: new Set<string>(),
    popOpen: false,
    moreOpen: false,
    hasUserPhoto: false,
    eatOpen: false,
    planOpen: false,
    eatPlan: null,
    today: "2026-10-20",
    nutrition: { status: "ready", result: computeNutrition(carbonara, db) } as const,
    ui: { adjusting: false, scale: 1, nutrient: "protein", target: null } as const,
    picker: null,
    disliked: [],
  };

  it("names each allergen found and the ingredients it is in, and what could not be checked", () => {
    const html = recipePage({
      ...base,
      allergies: {
        asked: ["eggs", "gluten"],
        check: {
          warnings: [
            { allergen: "eggs", certain: true, ingredients: ["eggs"] },
            { allergen: "gluten", certain: false, ingredients: ["stock"] },
          ],
          unchecked: ["garam masala"],
        },
      },
    });
    expect(html).toContain("Allergy warning (from your profile)");
    expect(html).toContain("<b>Contains eggs:</b> eggs");
    expect(html).toContain("<b>May contain wheat / gluten:</b> stock");
    expect(html).toContain("Not checked, because the app doesn't know these foods: garam masala.");
  });

  it("never calls a recipe safe, even when nothing was found", () => {
    const html = recipePage({ ...base, allergies: { asked: ["sesame"], check: { warnings: [], unchecked: [] } } });
    expect(html).toContain("the app didn't find sesame in these ingredients. It can miss things");
    expect(html).not.toMatch(/\bsafe\b/i);
  });

  it("points out foods from the person's 'don't like' list", () => {
    expect(recipePage({ ...base, allergies: null, disliked: ["olives"] })).toContain(
      "<b>Uses foods you don't like</b>: olives",
    );
    expect(recipePage({ ...base, allergies: null })).not.toContain("don't like");
  });

  describe("How this fits you", () => {
    const profileFit = (changes: Partial<ProfileFit> = {}): ProfileFit => ({
      profileSet: true,
      diets: [],
      favoriteCuisine: null,
      hasDislikes: false,
      ...changes,
    });
    const page = (changes: Partial<ProfileFit> = {}, more = {}) =>
      recipePage({ ...base, allergies: null, fit: profileFit(changes), ...more });

    it("says which diets the recipe fits, which it doesn't and why, and which it can't tell", () => {
      const html = page({
        diets: [
          { diet: "gluten-free", answer: "yes", ingredients: [] },
          { diet: "vegetarian", answer: "no", ingredients: ["bacon", "chicken stock"] },
          { diet: "vegan", answer: "unsure", ingredients: ["stock"] },
        ],
      });
      expect(html).toContain('<h2 id="fit-title">How this fits you</h2>');
      expect(html).toContain("<b>Gluten-free</b>: checked against every ingredient");
      expect(html).toContain("<b>Not vegetarian</b>: uses bacon, chicken stock");
      expect(html).toContain("<b>Not sure it's vegan</b>: the app can't tell from stock");
    });

    it("names a favorite cuisine, and says when none of the disliked foods are used", () => {
      const html = page({ favoriteCuisine: "Italian", hasDislikes: true });
      expect(html).toContain("<b>Italian</b>, one of your favorite cuisines");
      expect(html).toContain("None of the foods you don't like");
    });

    it("keeps the allergy findings in the same box", () => {
      const html = page(
        {},
        {
          allergies: {
            asked: ["eggs"],
            check: { warnings: [{ allergen: "eggs", certain: true, ingredients: ["eggs"] }], unchecked: [] },
          },
        },
      );
      const box = html.slice(html.indexOf('class="fit-box"'));
      expect(box).toContain("<b>Contains eggs:</b> eggs");
    });

    it("says it is checking while the food data loads", () => {
      expect(page({ diets: null })).toContain("Checking your diets…");
    });

    it("offers to set up a profile when there is none", () => {
      const html = page({ profileSet: false });
      expect(html).toContain('<a href="#/profile">Set up your profile</a> to see how recipes fit');
      expect(html).not.toContain("How this fits you");
    });
  });

  it("shows nothing about allergies when the profile lists none", () => {
    expect(recipePage({ ...base, allergies: null })).not.toContain("allergy-alert");
  });
});

describe("profile screen", () => {
  it("offers diets and the common allergens, with the chosen ones pressed", () => {
    const html = profilePage({
      diets: ["vegan"],
      allergies: ["sesame"],
      favoriteCuisines: ["Thai"],
      goals: {},
      dislikes: [],
    });
    expect(html).toContain('data-group="diet" data-value="vegan" aria-pressed="true"');
    expect(html).toContain('data-group="diet" data-value="vegetarian" aria-pressed="false"');
    expect(html).toContain('data-group="allergy" data-value="sesame" aria-pressed="true"');
    for (const label of ["Peanuts", "Tree nuts", "Shellfish", "Wheat / gluten"]) expect(html).toContain(`>${label}<`);
    expect(html).toContain("Saved on this device as you go");
  });

  describe("favorite cuisines", () => {
    const profile = { diets: [], allergies: [], favoriteCuisines: ["Thai"], goals: {}, dislikes: [] };

    it("shows the chosen cuisines and a box to find more, instead of every cuisine at once", () => {
      const html = profilePage(profile);
      expect(html).toContain('data-group="cuisine" data-value="Thai" aria-pressed="true"');
      expect(html).toContain('data-role="cuisine-find"');
      expect(html).not.toContain('data-value="Italian"');
      expect(html).toContain('data-action="show-all-cuisines"');
    });

    it("says when no cuisine is chosen yet", () => {
      expect(profilePage({ ...profile, favoriteCuisines: [] })).toContain("No favorites yet.");
    });

    it("lists the cuisines that match what is typed, ready to choose, keeping the words in the box", () => {
      const html = profilePage(profile, null, { query: "ital", showAll: false });
      expect(html).toContain('data-group="cuisine" data-value="Italian" aria-pressed="false"');
      expect(html).toContain('value="ital"');
      expect(html).not.toContain('data-value="Mexican"');
    });

    it("leaves a chosen cuisine out of the matches, since it is already at the top", () => {
      const html = cuisineResultsHtml(["Thai"], "tha", false);
      expect(html).not.toContain('data-value="Thai"');
      expect(html).toContain("Thai is already one of your favorites");
    });

    it("explains when nothing matches", () => {
      expect(cuisineResultsHtml([], "zzzz", false)).toContain('No cuisine matches "zzzz"');
    });

    it("can still show every cuisine for someone who would rather browse", () => {
      const html = profilePage(profile, null, { query: "", showAll: true });
      expect(html).toContain('data-value="Italian" aria-pressed="false"');
      expect(html).toContain('data-value="Mexican" aria-pressed="false"');
      expect(html).not.toContain('data-group="cuisine" data-value="Thai" aria-pressed="false"');
    });
  });

  it("offers to add a profile photo, and to change or remove one that is there", () => {
    const profile = { diets: [], allergies: [], favoriteCuisines: [], goals: {}, dislikes: [] };
    const without = profilePage(profile, null);
    expect(without).toContain('data-action="choose-photo">Add a profile photo<');
    expect(without).not.toContain('data-action="remove-photo"');
    const withPhoto = profilePage(profile, "blob:me");
    expect(withPhoto).toContain('<span class="avatar large"><img src="blob:me" alt=""></span>');
    expect(withPhoto).toContain('data-action="choose-photo">Change photo<');
    expect(withPhoto).toContain('data-action="remove-photo"');
  });

  it("shows how to add Simmer to the home screen in the way this phone allows, and nothing once it is there", () => {
    const profile = { diets: [], allergies: [], favoriteCuisines: [], goals: {}, dislikes: [] };
    const finder = { query: "", showAll: false };
    const iphone = profilePage(profile, null, finder, "iphone");
    expect(iphone).toContain("<h2>Add Simmer to your home screen</h2>");
    expect(iphone).toContain("In Safari, tap the <b>Share</b> button");
    expect(iphone).toContain("<b>Add to Home Screen</b>");
    expect(profilePage(profile, null, finder, "button")).toContain('data-action="install-app">Install app</button>');
    expect(profilePage(profile, null, finder, "other")).toContain("from the browser's menu");
    expect(profilePage(profile, null, finder, "installed")).not.toContain("home screen</h2>");
  });

  it("has a box for each daily goal, filled in when a goal is set and empty otherwise", () => {
    const html = profilePage({ diets: [], allergies: [], favoriteCuisines: [], goals: { protein: 150 }, dislikes: [] });
    expect(html).toContain('placeholder="No goal" value="150" data-role="goal" data-goal="protein"');
    expect(html).toContain('placeholder="No goal" value="" data-role="goal" data-goal="kcal"');
    expect(html).toContain("Calories (kcal)");
  });

  it("suggests foods in the box for foods the person doesn't like", () => {
    const html = profilePage({ diets: [], allergies: [], favoriteCuisines: [], goals: {}, dislikes: [] });
    expect(html).toContain('name="food"');
    expect(html).toContain('data-suggest="foods"');
  });

  it("lists the foods the person doesn't like, each removable, with a box to add more", () => {
    const html = profilePage({ diets: [], allergies: [], favoriteCuisines: [], goals: {}, dislikes: ["mushrooms"] });
    expect(html).toContain('data-action="remove-dislike" data-value="mushrooms" aria-label="Remove mushrooms"');
    expect(html).toContain('data-form="add-dislike"');
    expect(profilePage({ diets: [], allergies: [], favoriteCuisines: [], goals: {}, dislikes: [] })).toContain(
      "None yet.",
    );
  });
});

describe("recipe editor screen", () => {
  const paste = { status: "idle", message: "" } as const;

  it("shows the paste box for a new recipe but not when editing", () => {
    expect(editorPage(blankDraft(), paste)).toContain("Paste the recipe's text");
    expect(editorPage({ ...blankDraft(), id: "own-1" }, paste)).not.toContain("Paste the recipe's text");
  });

  it("shows a problem with the form, and the result of pasting", () => {
    expect(editorPage({ ...blankDraft(), error: "Give the recipe a title." }, paste)).toContain(
      "Give the recipe a title.",
    );
    const done = editorPage(blankDraft(), { status: "done", message: "Filled in 3 ingredients." });
    expect(done).toContain("Filled in 3 ingredients.");
    expect(editorPage(blankDraft(), { status: "error", message: "No ingredients." })).toContain(
      'role="alert">No ingredients.',
    );
  });

  it("tells the writer that the servings box may be left blank", () => {
    const html = editorPage(blankDraft(), paste);
    expect(html).toContain('placeholder="Not sure"');
    expect(html).toContain("Leave it blank if you don't know");
  });

  it("keeps a typed ingredient safely inside its field", () => {
    const draft = blankDraft();
    draft.ingredients[0] = { qty: "1", unit: "cup", name: 'a "quoted" <name>', note: "" };
    const html = editorPage(draft, paste);
    expect(html).toContain('value="a &quot;quoted&quot; &lt;name&gt;"');
    expect(html).toContain('<option value="cup" selected>cup</option>');
  });
});

/** A week ending on 2026-10-13 with meals on the given days (0 = six days ago, 6 = today), each with these totals. */
function weekOf(
  logged: Record<number, { kcal: number; protein: number; carbs: number; fat: number }>,
): DayView["week"] {
  const names = ["Wed", "Thu", "Fri", "Sat", "Sun", "Mon", "Today"];
  const days = names.map((weekday, index) => ({
    date: `2026-10-${String(7 + index).padStart(2, "0")}`,
    weekday,
    label: index === 6 ? "Today" : index === 5 ? "Yesterday" : `${weekday}, Oct ${7 + index}`,
    meals: logged[index] ? 2 : 0,
    totals: logged[index] ?? { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  }));
  const loggedDays = Object.values(logged);
  const average = (key: "kcal" | "protein" | "carbs" | "fat") =>
    loggedDays.length ? loggedDays.reduce((sum, day) => sum + day[key], 0) / loggedDays.length : null;
  return {
    days,
    choice: "kcal",
    hidden: [],
    selected: "2026-10-13",
    averages: { kcal: average("kcal"), protein: average("protein"), carbs: average("carbs"), fat: average("fat") },
    goals: {},
  };
}

describe("Today screen", () => {
  const empty = new Array<number>(12).fill(0);
  // "Plan a meal" open, so the planning tool's parts can be checked; the day itself is always shown.
  const base: DayView = {
    planOpen: true,
    quick: null,
    usuals: [],
    copyFrom: null,
    leftovers: [],
    date: "2026-10-13",
    dateLabel: "Today",
    isToday: true,
    nutritionStatus: "ready",
    filter: "",
    recipes: [
      { id: "own-a", title: "Oats", kcal: 565, servingsStated: true, inPlate: true },
      { id: "own-b", title: "Soup <b>", kcal: null, servingsStated: true, inPlate: false },
    ],
    savedCount: 2,
    plate: [{ recipeId: "own-a", title: "Oats", servings: 1.5, kcalPerServing: 565, missing: 0, note: "" }],
    plateTotals: [847, ...empty.slice(1)],
    entries: [],
    dayTotals: empty,
    week: weekOf({}),
    planned: [],
    isFuture: false,
    usePantry: true,
    goals: {},
  };

  it("shows progress toward each goal that is set, and says how much is left or over", () => {
    const totals = [2400, 112, 200, 70, ...new Array<number>(8).fill(0)];
    const html = dayPage({
      ...base,
      entries: [
        {
          id: "m",
          recipeId: "own-a",
          title: "Oats",
          servings: 1,
          kcalPerServing: 2400,
          missing: 0,
          note: "",
          recipeSaved: true,
          food: null,
          usual: false,
        },
      ],
      dayTotals: totals,
      goals: { kcal: 2200, protein: 150 },
    });
    expect(html).toContain("Your daily goals");
    expect(html).toContain("<b>Protein</b><span>112 of 150 g · 38 g to go</span>");
    expect(html).toContain("<b>Calories</b><span>2400 of 2200 kcal · 200 kcal over</span>");
    expect(html).toContain('class="goal-row over"');
    expect(html).not.toContain("<b>Carbs</b>");
  });

  it("compares a combination with the goals, and points to the profile when there are none", () => {
    expect(dayPage({ ...base, goals: { protein: 100 } })).toContain("Against your daily goals");
    expect(dayPage(base)).toContain('<a href="#/profile">Set daily goals in your profile</a>');
  });

  it("is one page with no tabs: goals, what was eaten, the day's nutrients and the last 7 days, then Plan a meal", () => {
    const html = dayPage({ ...base, planOpen: false });
    expect(html).not.toContain('role="tab"');
    expect(html).toContain("<h1>Today</h1>");
    const order = ['class="panel day-goals"', 'id="day-meals"', "Today's nutrients", 'id="plan-section"'].map((part) =>
      html.indexOf(part),
    );
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("keeps Plan a meal folded until it is opened", () => {
    const folded = dayPage({ ...base, planOpen: false });
    expect(folded).toContain(
      'data-action="toggle-plan" aria-expanded="false" aria-controls="plan-body">Plan a meal</button>',
    );
    expect(folded).not.toContain('data-action="plate-toggle"');
    expect(dayPage(base)).toContain(
      'data-action="toggle-plan" aria-expanded="true" aria-controls="plan-body">Close</button>',
    );
  });

  it("lets you add and remove meals, and shows each with its servings and the combined totals", () => {
    const html = dayPage(base);
    expect(html).toContain('data-action="plate-toggle" data-recipe-id="own-a" aria-pressed="true">Remove');
    expect(html).toContain('data-action="plate-toggle" data-recipe-id="own-b" aria-pressed="false">Add');
    expect(html).toContain('data-role="plate-servings" data-recipe-id="own-a"');
    expect(html).toContain('value="1.5"');
    expect(html).toContain("1 meal together");
    expect(html).toContain("847");
    expect(html).toContain('data-action="log-one"');
    expect(html).toContain("I ate all of these");
  });

  it("lets you choose to take what the meals use out of the pantry when logging them", () => {
    expect(dayPage(base)).toMatch(/data-role="plate-use-pantry" checked/);
    expect(dayPage({ ...base, usePantry: false })).not.toMatch(/data-role="plate-use-pantry" checked/);
  });

  it("keeps a recipe with unstated servings out of the combination until its servings are entered", () => {
    const html = dayPage({
      ...base,
      recipes: [{ id: "own-c", title: "Mystery stew", kcal: null, servingsStated: false, inPlate: false }],
    });
    expect(html).toContain("servings not stated");
    expect(html).toContain('href="#/recipe/own-c"');
    expect(html).not.toContain('data-action="plate-toggle" data-recipe-id="own-c"');
  });

  it("keeps recipe names safe in the list", () => {
    expect(dayPage(base)).not.toContain("Soup <b>");
    expect(dayPage(base)).toContain("Soup &lt;b&gt;");
  });

  it("explains an empty combination, and a library with nothing saved", () => {
    const none = dayPage({ ...base, plate: [], plateTotals: empty });
    expect(none).toContain("Add a meal to see its nutrients here.");
    expect(none).not.toContain("I ate all of these");
    expect(dayRecipesHtml({ recipes: [], savedCount: 0, filter: "" })).toContain("No saved recipes yet");
    expect(dayRecipesHtml({ recipes: [], savedCount: 3, filter: "pie" })).toContain('No saved recipe matches "pie"');
  });

  it("warns when a meal has ingredients without nutrition data", () => {
    const html = dayPage({ ...base, plate: [{ ...(base.plate[0] as PlateRow), missing: 2 }] });
    expect(html).toContain("2 ingredients not counted");
    expect(html).toContain("One meal has ingredients without nutrition data");
  });

  it("says when the nutrition data is loading or failed", () => {
    expect(dayPage({ ...base, nutritionStatus: "loading" })).toContain("Loading nutrition data");
    expect(dayPage({ ...base, nutritionStatus: "failed" })).toContain("Couldn't load the nutrition data");
  });

  describe("the day's meals", () => {
    const history: DayView = {
      ...base,
      entries: [
        {
          id: "meal-1",
          recipeId: "own-a",
          title: "Oats",
          servings: 2,
          kcalPerServing: 565,
          missing: 0,
          recipeSaved: true,
          food: null,
          usual: false,
          note: "Lunch",
        },
        {
          id: "meal-2",
          recipeId: "gone",
          title: "Old soup",
          servings: 1,
          kcalPerServing: 300,
          missing: 1,
          recipeSaved: false,
          food: null,
          usual: false,
          note: "",
        },
      ],
      dayTotals: [1430, ...empty.slice(1)],
      week: weekOf({
        5: { kcal: 700, protein: 30, carbs: 80, fat: 20 },
        6: { kcal: 1430, protein: 60, carbs: 150, fat: 50 },
      }),
    };

    it("stars a quick-added food, and lists the starred ones as chips that add in one tap", () => {
      const html = dayPage({
        ...history,
        entries: [
          {
            id: "meal-9",
            recipeId: "food-2",
            title: "Beverages, coffee, brewed",
            servings: 1,
            kcalPerServing: 5,
            missing: 0,
            recipeSaved: false,
            food: "8 fl oz · 237 g",
            usual: true,
            note: "",
          },
        ],
        usuals: [{ id: "usual-1", title: "Beverages, coffee, brewed", amount: "8 fl oz · 237 g" }],
      });
      expect(html).toContain('data-action="entry-star" data-entry-id="meal-9" aria-pressed="true"');
      expect(html).toContain("Remove Beverages, coffee, brewed from your usual foods");
      expect(html).toContain('data-action="usual-add" data-usual-id="usual-1"');
      expect(html).toContain('Coffee, brewed <small class="usual-amount">8 fl oz</small>');
      expect(dayPage(history)).not.toContain("usual-chips");
    });

    describe("leftovers", () => {
      const curry = {
        id: "leftover-1",
        title: "Chicken Curry",
        servings: 3,
        kcalPerServing: 450,
        age: "made yesterday",
        freshness: "fine" as const,
      };

      it("shows each with its age, servings left, Eat 1 serving and Throw out, and only when there are some", () => {
        const html = dayPage({ ...history, leftovers: [curry] });
        expect(html).toContain('Leftovers <span class="count">1</span>');
        expect(html).toContain('<span class="age-chip">made yesterday</span>');
        expect(html).toContain("3 servings left · 450 kcal each");
        expect(html).toContain('data-action="leftover-eat" data-leftover-id="leftover-1">Eat 1 serving</button>');
        expect(html).toContain('data-action="leftover-toss" data-leftover-id="leftover-1"');
        expect(html).not.toContain("Eat today or freeze");
        expect(html).not.toContain("3 to 4 days in the fridge");
        expect(dayPage(history)).not.toContain("day-leftovers");
      });

      it("says to eat or freeze them from day 3, and to throw them out from day 4 with a tomato chip and a note", () => {
        const soon = dayPage({ ...history, leftovers: [{ ...curry, age: "made 3 days ago", freshness: "eat-soon" }] });
        expect(soon).toContain("Eat today or freeze");
        expect(soon).toContain('<span class="age-chip">made 3 days ago</span>');
        const old = dayPage({ ...history, leftovers: [{ ...curry, age: "made 4 days ago", freshness: "throw-out" }] });
        expect(old).toContain("Probably time to throw out");
        expect(old).toContain('<span class="age-chip old">made 4 days ago</span>');
        expect(old).toContain("3 to 4 days in the fridge");
      });

      it("offers to eat the rest when a serving or less is left", () => {
        expect(dayPage({ ...history, leftovers: [{ ...curry, servings: 0.5 }] })).toContain(">Eat the rest</button>");
      });
    });

    it('offers "Same as yesterday" with how much it copies, only when there is something to copy', () => {
      const html = dayPage({ ...history, copyFrom: { label: "yesterday", meals: 3, kcal: 1850 } });
      expect(html).toContain('data-action="day-copy">Same as yesterday</button>');
      expect(html).toContain("3 meals · 1,850 kcal");
      expect(dayPage({ ...history, copyFrom: null })).not.toContain("day-copy");
    });

    it("shows the day's meals, links the ones whose recipe still exists, and the day's totals", () => {
      const html = dayPage(history);
      expect(html).toContain('<a href="#/recipe/own-a">Oats</a>');
      expect(html).not.toContain('href="#/recipe/gone"');
      expect(html).toContain('data-role="entry-servings" data-entry-id="meal-1"');
      expect(html).toContain("Today's nutrients");
      expect(html).toContain("2 meals eaten");
      expect(html).toContain("1430");
    });

    it("starts the day with what was planned for it, ready to eat, cook or remove", () => {
      const soup = {
        id: "plan-1",
        recipeId: "own-a",
        title: "Oats",
        mealLabel: "Breakfast",
        servings: 1,
        recipeSaved: true,
        food: null,
        usual: false,
      };
      const html = dayPage({ ...history, planned: [soup] });
      expect(html).toContain("<h2>Planned for today</h2>");
      expect(html.indexOf("Planned for today")).toBeLessThan(html.indexOf('class="panel day-goals"'));
      expect(html).toContain('data-action="plan-eat" data-plan-id="plan-1"');
      expect(html).toContain('data-action="plan-cook" data-plan-id="plan-1"');
      expect(html).toContain('href="#/calendar/2026-10-13"');
      expect(dayPage(history)).not.toContain("Planned for");
      const ahead = dayPage({ ...history, planned: [soup], isToday: false, isFuture: true, dateLabel: "Sat, Oct 17" });
      expect(ahead).toContain("<h2>Planned for Sat, Oct 17</h2>");
      expect(ahead).not.toContain('data-action="plan-eat"');
    });

    it("hides the Today button on today", () => {
      const html = dayPage(history);
      expect(html).not.toContain('data-action="day-today"');
      expect(dayPage({ ...history, date: "2026-10-12", dateLabel: "Yesterday", isToday: false })).toContain(
        'data-action="day-today"',
      );
    });

    describe("last 7 days", () => {
      const week = history.week;
      const goals = { kcal: 2000, protein: 100 };

      it("shows a calorie bar for each of the 7 days, today last, and a tap on one opens that day", () => {
        const html = dayPage(history);
        expect(html).toContain("<h2>Last 7 days</h2>");
        expect(html.match(/class="week-day/g)).toHaveLength(7);
        expect(html).toContain('data-action="day-open" data-date="2026-10-12"');
        expect(html.indexOf('data-date="2026-10-07"')).toBeLessThan(html.indexOf('data-date="2026-10-13"'));
        expect(html).toContain('aria-label="Yesterday: 700 kcal · 2 meals. Open this day"');
        expect(html).toContain('class="week-chart week-kcal"');
      });

      it("marks days with nothing logged and leaves them out of the average", () => {
        const html = dayPage(history);
        expect(html).toContain('aria-label="Wed, Oct 7: Nothing logged. Open this day"');
        expect(html).toContain("Avg <b>1,065 kcal</b> over 2 days</span>");
      });

      it("draws the goal as a line and says it beside the average", () => {
        const html = dayPage({ ...history, week: { ...week, goals } });
        expect(html).toContain('class="week-goal" style="bottom:80%"');
        expect(html).toContain("goal 2,000");
        expect(dayPage(history)).not.toContain('class="week-goal"');
      });

      it("switches to protein, carbs or fat with the chips, marking the one shown", () => {
        const html = dayPage({ ...history, week: { ...week, choice: "protein", goals } });
        expect(html).toContain('data-action="week-show" data-choice="protein" aria-pressed="true"');
        expect(html).toContain('data-choice="kcal" aria-pressed="false"');
        expect(html).toContain('class="week-chart week-protein"');
        expect(html).toContain("Avg <b>45 g</b> over 2 days");
        expect(html).toContain("goal 100");
      });

      it("stacks each day's calories by where they came from, with a colour key for each part", () => {
        const html = dayPage({ ...history, week: { ...week, choice: "all", goals } });
        expect(html).toContain('data-choice="all" aria-pressed="true"');
        expect(html).toContain('class="week-chart week-stacked"');
        expect(html.match(/class="week-day/g)).toHaveLength(7);
        // Today: 60 g protein, 150 g carbs and 50 g fat are 240, 600 and 450 kcal; the other 140 of its 1,430 is "other".
        expect(html).toContain(
          '<span class="week-fill-protein" style="flex-grow:240"></span><span class="week-fill-carbs" style="flex-grow:600"></span><span class="week-fill-fat" style="flex-grow:450"></span><span class="week-fill-other" style="flex-grow:140"></span>',
        );
        expect(html).toContain(
          'aria-label="Today: 1,430 kcal (protein 240, carbs 600, fat 450, other 140) · 2 meals. Open this day"',
        );
        expect(html).toContain("Protein 240 kcal · 60 g");
        for (const part of ["protein", "carbs", "fat"])
          expect(html).toContain(`data-action="week-part" data-part="${part}" aria-pressed="true"`);
        expect(html).toContain('class="week-key other"');
        expect(html).toContain("Avg <b>1,065 kcal</b> over 2 days");
        expect(html).toContain("goal 2,000");
      });

      it("leaves out a part that is turned off, and the goal line, since the bars are no longer the whole total", () => {
        const html = dayPage({ ...history, week: { ...week, choice: "all", hidden: ["fat"], goals } });
        expect(html).toContain('data-part="fat" aria-pressed="false"');
        expect(html).not.toContain('<span class="week-fill-fat" style');
        expect(html).not.toContain("week-fill-other");
        expect(html).toContain("Avg <b>640 kcal</b> from protein and carbs over 2 days");
        expect(html).not.toContain('class="week-goal"');
      });

      it("has a table of every day's numbers for reading without the bars", () => {
        const html = dayPage(history);
        expect(html).toContain("<summary>Show as a table</summary>");
        expect(html).toContain(
          '<tr><th scope="row">Today</th><td>1,430</td><td>60</td><td>150</td><td>50</td><td>2</td></tr>',
        );
      });

      it("says so instead of empty bars when nothing was logged all week", () => {
        const html = dayPage(base);
        expect(html).toContain("Nothing logged this week");
        expect(html).not.toContain("week-day");
      });
    });

    it("shows each logged meal's note in a box that can be edited, with Breakfast / Lunch / Dinner / Snack as suggestions", () => {
      const html = dayPage(history);
      expect(html).toContain('data-role="entry-note" data-entry-id="meal-1"');
      expect(html).toContain('value="Lunch"');
      expect(html).toContain(
        '<datalist id="meal-labels"><option value="Breakfast"><option value="Lunch"><option value="Dinner"><option value="Snack"></datalist>',
      );
    });

    it("explains a day with nothing logged", () => {
      const html = dayPage({ ...history, entries: [], dayTotals: empty, dateLabel: "Yesterday", isToday: false });
      expect(html).toContain("Nothing logged for yesterday");
      expect(html).toContain("Log a meal to see this day's nutrients.");
    });
  });
});

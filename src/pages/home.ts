import { ensureFoods, foundRecipes, getData, getFoodDb, render, savedRecipe, withUserPhoto } from "../app";
import { entriesOn, sumMeals, todayString } from "../domain/daily";
import { forYouShelves, type ShelfKey } from "../domain/forYou";
import { withSavedFacts } from "../domain/savedFacts";
import { profileIsSet } from "../domain/searchFilters";
import { IDEAS_SHOWN, type Idea, ideasPage, tonightIdeas } from "../domain/tonight";
import type { Recipe } from "../domain/types";
import { currentRoute } from "../router";
import { loadSearchData, searchData } from "../services/searchData";
import { type HomeView, homePage } from "../views/home";
import type { PageController } from "./page";
import { isProfileOn } from "./search";

/** Recipes shown at first in a row opened with "See all", and added each time "Show more recipes" is pressed. */
const PAGE_SIZE = 24;

const ui = { open: null as ShelfKey | null, shown: PAGE_SIZE, failed: false, ideasPage: 0 };

/** Tonight's ideas, worked out again only when something they depend on changed (ranking every recipe takes a moment). */
let ideasCache: { key: unknown[]; ideas: Idea[] } | null = null;

function ideasFor(recipes: Recipe[], facts: NonNullable<ReturnType<typeof searchData>>["facts"]): Idea[] {
  const data = getData();
  const today = todayString();
  const foods = getFoodDb();
  const key = [data, recipes.length, facts, today, foods];
  if (ideasCache?.key.every((part, index) => part === key[index])) return ideasCache.ideas;
  const ideas = tonightIdeas({
    recipes,
    savedIds: new Set(data.recipes.map((recipe) => recipe.id)),
    pantry: data.pantry,
    foods,
    profile: data.profile,
    facts,
    todayTotals: sumMeals(entriesOn(data.log, today)),
    today,
    log: data.log,
    leftovers: data.leftovers,
  });
  ideasCache = { key, ideas };
  return ideas;
}

function hrefFor(recipe: Recipe): string {
  const id = encodeURIComponent(recipe.id);
  return savedRecipe(recipe.id) ? `#/recipe/${id}` : `#/found/${id}`;
}

function viewData(): HomeView {
  const data = getData();
  const loaded = searchData();
  const base = { open: ui.open, shown: ui.shown, profileSet: profileIsSet(data.profile), hrefFor, tonight: null };
  if (!loaded) return { ...base, status: ui.failed ? "failed" : "loading", shelves: [] };
  const today = todayString();
  // Saved recipes first, so the person's own copy (with their edits and photo) is the one shown.
  const recipes = [...data.recipes.map(withUserPhoto), ...loaded.mealdb, ...loaded.wikibooks];
  const facts = withSavedFacts(loaded.facts, data.recipes, getFoodDb());
  const ideas = ideasFor(recipes, facts);
  const shown = ideasPage(ideas, ui.ideasPage);
  for (const idea of shown) if (idea.recipe) foundRecipes.set(idea.recipe.id, idea.recipe);
  const tonight = shown.length
    ? { ideas: shown, canRefresh: ideas.length > IDEAS_SHOWN, hasPantry: data.pantry.items.length > 0 }
    : null;
  const shelves = forYouShelves({
    recipes,
    viewed: data.viewed,
    log: data.log,
    profile: data.profile,
    useProfile: isProfileOn(),
    facts,
    todayTotals: sumMeals(entriesOn(data.log, today)),
    today,
  });
  for (const shelf of shelves) for (const recipe of shelf.recipes) foundRecipes.set(recipe.id, recipe);
  return { ...base, tonight, status: "ready", shelves };
}

export const homeController: PageController = {
  handles: (route) => route.name === "home",

  enter() {
    ui.open = null;
    ui.shown = PAGE_SIZE;
  },

  render: () => homePage(viewData()),

  afterRender() {
    const { profile, recipes } = getData();
    // The person's own recipes are checked for their allergies and diets using the food data.
    if (recipes.length && (profile.allergies.length || profile.diets.length)) ensureFoods();
    if (searchData()) return;
    loadSearchData()
      .catch(() => {
        ui.failed = true;
      })
      .finally(() => {
        if (currentRoute().name === "home") render();
      });
  },

  action(name, element) {
    switch (name) {
      case "open-shelf":
        ui.open = (element.dataset.key as ShelfKey | undefined) ?? null;
        ui.shown = PAGE_SIZE;
        render();
        window.scrollTo(0, 0);
        break;
      case "close-shelf":
        ui.open = null;
        render();
        break;
      case "show-more":
        ui.shown += PAGE_SIZE;
        render();
        break;
      case "tonight-others":
        ui.ideasPage += 1;
        render();
        break;
    }
  },
};

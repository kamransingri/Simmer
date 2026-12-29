import { commit, ensureFoods, foundRecipes, getData, getFoodDb, render, toast, withUserPhoto } from "../app";
import { cuisineOf } from "../domain/cuisines";
import { todayString } from "../domain/daily";
import { MACROS, type Macro, type MacroLevel, type MacroShares } from "../domain/macros";
import type { FoodDb } from "../domain/nutrition";
import { type PantryMatch, rankByPantry } from "../domain/pantry";
import { withSavedFacts } from "../domain/savedFacts";
import {
  applyProfile,
  type CuisineOption,
  cuisineOptions,
  filterCount,
  filtersWithProfile,
  findRecipes,
  noFilters,
  profileIsSet,
  type RecipeFacts,
  type SearchFilters,
  toggled,
} from "../domain/searchFilters";
import { addPantryItems, setAssumeBasics } from "../domain/state";
import { stockKey } from "../domain/stock";
import { MAX_SUGGESTIONS } from "../domain/suggestions";
import { searchByTitle } from "../domain/titleSearch";
import type { Course, Diet, PantryItem, Recipe } from "../domain/types";
import { useSoonFirst } from "../domain/useBy";
import { currentRoute, goTo } from "../router";
import { searchMeals } from "../services/mealdb";
import { loadSearchData as loadAllRecipes, type SearchData } from "../services/searchData";
import { registerSuggestions } from "../suggest";
import { cuisineOptionsHtml, type FilterGroup, type SearchView, searchPage } from "../views/search";
import type { PageController } from "./page";
import { editInAddBox, focusAddBox, readAddForm } from "./pantryInput";

/** Results shown at first, and added each time "Show more recipes" is pressed. */
const PAGE_SIZE = 48;

const state = {
  typed: "",
  query: "",
  filters: noFilters(),
  status: "idle" as SearchView["status"],
  matches: [] as Recipe[],
  /** Whether search uses the profile; it can be switched off for a while without changing the profile. */
  useProfile: true,
  hiddenForAllergies: 0,
  hiddenForDislikes: 0,
  /** True when the results are close spellings of the words, because nothing had them as typed. */
  closeMatch: false,
  shown: PAGE_SIZE,
  incomplete: false,
  factsMissing: false,
  filtersOpen: false,
  /** The filter group unfolded, if any; only one is open at a time so the panel stays short. */
  openFilterGroup: null as FilterGroup | null,
  allCuisines: false,
  cuisines: null as CuisineOption[] | null,
  /** Foods the person has just for today, used by "Uses what I have" with the pantry. They are not saved. */
  today: [] as PantryItem[],
};

let data: SearchData | null = null;
let latestSearch = 0;
/** True when the last search came before the food data, so the person's own recipes couldn't be checked yet. */
let ownNotChecked = false;

/** Loads the recipes (shared with the For you screen) and lists their cuisines for the filters once. */
async function loadSearchData(): Promise<SearchData> {
  const loaded = await loadAllRecipes();
  data = loaded;
  state.cuisines ??= cuisineOptions([...loaded.mealdb, ...loaded.wikibooks]);
  return loaded;
}

/**
 * The recipes found for some words with the chosen filters and, while it is on, the profile, with how many the
 * profile hid. Used by the search and by the suggestions, so both always agree.
 */
function shapedResults(mealdb: Recipe[], wikibooks: Recipe[], facts: RecipeFacts, query: string, own: Recipe[] = []) {
  const profile = getData().profile;
  const usingProfile = state.useProfile && profileIsSet(profile);
  const filters = usingProfile ? filtersWithProfile(state.filters, profile) : state.filters;
  // Close spellings ("chiken") are only tried when no title at all has the words as typed, so a correctly spelled
  // "pasta" never brings in "paste". The filters do not decide this: a filter that leaves nothing is not a typo.
  const close = Boolean(query.trim()) && !searchByTitle([...mealdb, ...wikibooks], query, 1).total;
  const ownIds = new Set(own.map((recipe) => recipe.id));
  const fromCatalog = (recipes: Recipe[]) =>
    own.length ? recipes.filter((recipe) => !ownIds.has(recipe.id)) : recipes;
  const found = findRecipes([own, fromCatalog(mealdb), fromCatalog(wikibooks)], query, filters, facts, { close });
  const shaped = usingProfile
    ? applyProfile(found, profile, facts)
    : { recipes: found, hiddenForAllergies: 0, hiddenForDislikes: 0 };
  return { ...shaped, close };
}

// While the person types a dish, the first few recipes a search would find are offered; choosing one opens it.
// Pressing Enter or Search still searches with the words as typed.
registerSuggestions("dishes", {
  find(text) {
    if (text.trim().length < 2) return [];
    if (!data) {
      // The search bar is on every screen; the first few letters start loading the recipes for the next ones.
      loadSearchData().catch(() => undefined);
      return [];
    }
    // Closest titles first across both collections, so "chicken curry" offers "Chicken Curry" at the top.
    const { recipes, close } = shapedResults(data.mealdb, data.wikibooks, data.facts, text);
    return searchByTitle(recipes, text, MAX_SUGGESTIONS, { close }).matches.map((recipe) => ({
      label: recipe.title,
      detail: [cuisineOf(recipe), recipe.category].filter(Boolean).join(" · ") || undefined,
      value: recipe.id,
    }));
  },
  choose(suggestion) {
    const recipe = data && [...data.mealdb, ...data.wikibooks].find((candidate) => candidate.id === suggestion.value);
    if (recipe) foundRecipes.set(recipe.id, recipe);
    goTo(`#/found/${encodeURIComponent(suggestion.value)}`);
  },
});

/** The search box's current text, which the person may have typed without pressing Search. */
function typedText(): string {
  return document.querySelector<HTMLInputElement>('.top-search input[name="query"]')?.value ?? state.typed;
}

/**
 * The Filters button in the top bar: on Find a recipe it opens or closes the filters; elsewhere it goes there with
 * them open.
 */
export function toggleFilters(): void {
  if (currentRoute().name !== "search") {
    state.filtersOpen = true;
    goTo("#/search");
    return;
  }
  state.typed = typedText();
  state.filtersOpen = !state.filtersOpen;
  render();
  refocus('[data-action="toggle-filters"]');
}

/** Whether the profile is applied to searches just now (the switch on Find a recipe). */
export const isProfileOn = (): boolean => state.useProfile;

/** Searches for the words from the top bar, which is on every screen, and shows the results on Find a recipe. */
export function searchFor(words: string): void {
  state.typed = words;
  if (currentRoute().name !== "search") goTo("#/search");
  void runSearch();
}

/**
 * Finds the recipes for the words in the box and the chosen filters. With neither, the screen goes back to its
 * starting state. TheMealDB's full list normally comes from this device; if it cannot be had, its own website is
 * asked for the words instead, so a search still finds its recipes.
 */
async function runSearch(): Promise<void> {
  const thisSearch = ++latestSearch;
  state.query = state.typed.trim();
  state.shown = PAGE_SIZE;
  if (!state.query && !filterCount(state.filters)) {
    state.status = "idle";
    render();
    return;
  }
  if (!data) {
    state.status = "loading";
    render();
  }
  try {
    const loaded = await loadSearchData();
    let mealdb = loaded.mealdb;
    let incomplete = loaded.incomplete;
    if (!mealdb.length && state.query) {
      mealdb = await searchMeals(state.query).catch(() => []);
      incomplete = !mealdb.length || !loaded.wikibooks.length;
    }
    if (thisSearch !== latestSearch) return; // a newer search replaced this one
    // "Uses what I have" also looks through the person's own recipes, as "What can I make?" did.
    const own = state.filters.usePantry ? getData().recipes.map(withUserPhoto) : [];
    const foods = getFoodDb();
    ownNotChecked = own.length > 0 && !foods;
    const facts = own.length ? withSavedFacts(loaded.facts, getData().recipes, foods) : loaded.facts;
    const shaped = shapedResults(mealdb, loaded.wikibooks, facts, state.query, own);
    state.matches = shaped.recipes;
    state.hiddenForAllergies = shaped.hiddenForAllergies;
    state.hiddenForDislikes = shaped.hiddenForDislikes;
    state.closeMatch = shaped.close;
    state.incomplete = incomplete;
    state.factsMissing = loaded.factsMissing;
    state.status = "done";
  } catch {
    if (thisSearch !== latestSearch) return;
    state.status = "error";
  }
  render();
}

/** The last pantry ranking, kept so a redraw that changes nothing does not work it out again. */
let ranking: { matches: Recipe[]; key: string; foods: FoodDb | null; ranked: PantryMatch[] } | null = null;

/**
 * The results ranked by the pantry plus today's foods: a few that use foods to use soon, then fewest missing or short
 * ingredients first. Only recipes that use at least one of the foods are kept.
 */
function rankedByPantry(): PantryMatch[] {
  const { pantry, recipes } = getData();
  const items = [...pantry.items, ...state.today];
  const foods = getFoodDb();
  const today = todayString(); // use-by dates come closer overnight
  const key = JSON.stringify([items, pantry.assumeBasics, today]);
  if (ranking?.matches !== state.matches || ranking.key !== key || ranking.foods !== foods) {
    const ranked = rankByPantry(state.matches, items, {
      assumeBasics: pantry.assumeBasics,
      query: "", // the words were already matched against the titles
      preferredIds: new Set(recipes.map((recipe) => recipe.id)),
      foods,
    });
    ranking = { matches: state.matches, key, foods, ranked: useSoonFirst(ranked, items, today) };
  }
  return ranking.ranked;
}

function viewData(): SearchView {
  const { pantry, recipes } = getData();
  const ranked = state.filters.usePantry ? rankedByPantry() : null;
  const shownMatches = ranked?.slice(0, state.shown) ?? null;
  const results = shownMatches?.map((match) => match.recipe) ?? state.matches.slice(0, state.shown);
  const shares: Record<string, MacroShares> = {};
  for (const recipe of results) {
    foundRecipes.set(recipe.id, recipe);
    const known = data?.facts.macros.get(recipe.id);
    if (known) shares[recipe.id] = known;
  }
  return {
    typed: state.typed,
    query: state.query,
    filters: state.filters,
    status: state.status,
    results,
    total: ranked?.length ?? state.matches.length,
    pantry: shownMatches && {
      matches: shownMatches,
      savedCount: pantry.items.length,
      today: state.today,
      assumeBasics: pantry.assumeBasics,
      savedIds: new Set(recipes.map((recipe) => recipe.id)),
    },
    shares,
    profile: getData().profile,
    useProfile: state.useProfile,
    hiddenForAllergies: state.hiddenForAllergies,
    hiddenForDislikes: state.hiddenForDislikes,
    closeMatch: state.closeMatch,
    incomplete: state.incomplete,
    factsMissing: state.factsMissing,
    filtersOpen: state.filtersOpen,
    openFilterGroup: state.openFilterGroup,
    allCuisines: state.allCuisines,
    cuisines: state.cuisines,
  };
}

/** The filters after one chip is pressed: on if it was off, off if it was on. */
function withChip(filters: SearchFilters, group: string, value: string): SearchFilters {
  switch (group) {
    case "diet":
      return { ...filters, diets: toggled(filters.diets, value as Diet) };
    case "course":
      return { ...filters, courses: toggled(filters.courses, value as Course) };
    case "cuisine":
      return { ...filters, cuisines: toggled(filters.cuisines, value) };
    case "ingredients": {
      const limit = Number(value);
      const unchanged = value === "any" || filters.maxIngredients === limit;
      return { ...filters, maxIngredients: unchanged ? null : limit };
    }
    case "macro":
      return withMacroLevel(filters, value as Macro, null);
    case "pantry":
      return { ...filters, usePantry: !filters.usePantry };
    default:
      return filters;
  }
}

/** The filters with one macronutrient set to a level, or to any level when `level` is null. */
function withMacroLevel(filters: SearchFilters, macro: Macro, level: MacroLevel | null): SearchFilters {
  const { [macro]: _previous, ...others } = filters.macros;
  return { ...filters, macros: level ? { ...others, [macro]: level } : others };
}

/** Puts the keyboard focus back on the button that was pressed, which the redraw replaced. */
function refocus(selector: string): void {
  document.querySelector<HTMLElement>(selector)?.focus();
}

/** "See what I can make" in the Pantry: every recipe that uses the pantry, closest to ready first. */
export function searchWithPantry(): void {
  state.typed = "";
  state.filters = { ...state.filters, usePantry: true };
  state.filtersOpen = false;
  if (currentRoute().name !== "search") goTo("#/search");
  void runSearch();
}

/** Adds foods for today only. One already in the pantry is left out, unless it gives an amount to use instead. */
function addTodayFoods(entries: PantryItem[]): void {
  const saved = getData().pantry.items;
  for (const entry of entries) {
    const index = state.today.findIndex((item) => stockKey(item.name) === stockKey(entry.name));
    if (index >= 0) {
      if (entry.qty !== undefined) state.today[index] = { ...entry, name: (state.today[index] as PantryItem).name };
    } else if (!saved.some((item) => stockKey(item.name) === stockKey(entry.name))) {
      state.today.push(entry);
    }
  }
}

export const searchController: PageController = {
  handles: (route) => route.name === "search",
  render: () => searchPage(viewData()),
  afterRender() {
    if (state.filters.usePantry) ensureFoods(); // amounts are compared using the nutrition data
    if (ownNotChecked && getFoodDb()) {
      ownNotChecked = false;
      void runSearch();
    }
    // Start loading the recipes while the person is still typing, so the first search is quick and the cuisines
    // can be listed. If it fails here, the search itself tries again and says so.
    if (data) return;
    loadSearchData()
      .then(() => {
        const options = document.getElementById("cuisine-options");
        if (options) options.outerHTML = cuisineOptionsHtml(viewData());
      })
      .catch(() => undefined);
  },

  action(name, element) {
    state.typed = typedText();
    switch (name) {
      case "example-search":
        goTo("#/search");
        state.typed = element.dataset.query ?? "";
        void runSearch();
        break;
      case "filter": {
        const { group = "", value = "" } = element.dataset;
        state.filters = withChip(state.filters, group, value);
        void runSearch().then(() =>
          refocus(`[data-action="filter"][data-group="${group}"][data-value="${CSS.escape(value)}"]`),
        );
        break;
      }
      case "clear-filters":
        state.filters = noFilters();
        void runSearch().then(() => refocus('[data-action="toggle-filters"]'));
        break;
      case "toggle-filter-group": {
        const group = element.dataset.filterGroup as FilterGroup;
        state.openFilterGroup = state.openFilterGroup === group ? null : group;
        render();
        refocus(`[data-action="toggle-filter-group"][data-filter-group="${group}"]`);
        break;
      }
      case "toggle-all-cuisines":
        state.allCuisines = !state.allCuisines;
        render();
        refocus('[data-action="toggle-all-cuisines"]');
        break;
      case "show-results":
        state.filtersOpen = false;
        render();
        document.querySelector(".results-line, main .empty")?.scrollIntoView({ block: "start" });
        refocus('[data-action="toggle-filters"]');
        break;
      case "show-more":
        state.shown += PAGE_SIZE;
        render();
        refocus('[data-action="show-more"]');
        break;
      case "remove-today": {
        const before = state.today;
        state.today = state.today.filter((item) => item.name !== element.dataset.name);
        toast(`Removed ${element.dataset.name ?? "that food"} from today's foods`, {
          undo() {
            state.today = before;
            render();
            toast("Undone");
          },
        });
        render();
        break;
      }
      case "keep-today": {
        const item = state.today.find((other) => other.name === element.dataset.name);
        if (!item) return;
        commit(addPantryItems(getData(), [item]).data);
        state.today = state.today.filter((other) => other.name !== item.name);
        toast(`Saved "${item.name}" to your pantry`);
        render();
        break;
      }
      case "edit-today-item":
        editInAddBox(
          state.today.find((item) => item.name === element.dataset.name),
          "today-add",
        );
        break;
    }
  },

  change(target) {
    if (target.dataset.role === "assume-basics") {
      state.typed = typedText();
      commit(setAssumeBasics(getData(), target.checked));
      render();
      refocus('[data-role="assume-basics"]');
      return;
    }
    if (target.dataset.role === "use-profile") {
      state.typed = typedText();
      state.useProfile = target.checked;
      void runSearch().then(() => refocus('[data-role="use-profile"]'));
      return;
    }
    const macro = target.dataset.macro as Macro | undefined;
    if (target.dataset.role !== "macro-level" || !macro || !MACROS.includes(macro)) return;
    const level = ["low", "medium", "high"].includes(target.value) ? (target.value as MacroLevel) : null;
    state.typed = typedText();
    state.filters = withMacroLevel(state.filters, macro, level);
    void runSearch().then(() => refocus(`[data-role="macro-level"][data-macro="${macro}"]`));
  },

  submit(kind, form) {
    if (kind !== "today-add") return;
    const entries = readAddForm(form);
    if ("error" in entries) {
      toast(entries.error);
      return;
    }
    if (!entries.length) return;
    state.typed = typedText();
    addTodayFoods(entries);
    render();
    focusAddBox("today-add");
  },
};

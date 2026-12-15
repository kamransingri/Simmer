import { allergenLabel } from "../domain/allergens";
import { COURSES } from "../domain/courses";
import { cuisineOf } from "../domain/cuisines";
import { DIETS } from "../domain/diet";
import { levelDescription, MACRO_LEVELS, MACROS, type MacroLevel, type MacroShares } from "../domain/macros";
import type { PantryMatch } from "../domain/pantry";
import {
  type CuisineOption,
  filterCount,
  INGREDIENT_LIMITS,
  profileIsSet,
  type SearchFilters,
} from "../domain/searchFilters";
import type { PantryItem, Profile, Recipe } from "../domain/types";
import { esc, header, pageHead, recipeCard, setHeaderFilters } from "./common";
import { emptyState } from "./emptyState";
import { pantryAddForm, pantryMatchesHtml, todayChip } from "./pantryParts";

export interface SearchView {
  /** What is in the search box, which may not have been searched for yet. */
  typed: string;
  /** The words the results are for. Empty when only filters were used. */
  query: string;
  filters: SearchFilters;
  status: "idle" | "loading" | "done" | "error";
  /** The results being shown, which may be the first part of a longer list. */
  results: Recipe[];
  /** How many recipes matched in all. */
  total: number;
  /** True when one of the recipe collections could not be reached, so the list may be missing recipes. */
  incomplete: boolean;
  /** Each shown recipe's share of calories from protein, carbs and fat, when it is known. */
  shares: Record<string, MacroShares>;
  profile: Profile;
  /** Whether the profile is applied to this search; the person can switch it off. */
  useProfile: boolean;
  /** Recipes that matched but were hidden because they contain or may contain one of the person's allergens. */
  hiddenForAllergies: number;
  /** Recipes that matched but were hidden because they use a food the person doesn't like. */
  hiddenForDislikes: number;
  /** True when no title had the words as typed, so the results are close spellings of them ("chiken"). */
  closeMatch: boolean;
  /** True when the diet and nutrition facts could not be loaded, so no recipe can be shown as fitting them. */
  factsMissing: boolean;
  filtersOpen: boolean;
  /** The one filter group unfolded to show its options, or null when they are all folded. */
  openFilterGroup: FilterGroup | null;
  /** Whether every cuisine is listed, rather than only the most common ones. */
  allCuisines: boolean;
  /** The cuisines to choose from, or null while the recipes are still loading. */
  cuisines: CuisineOption[] | null;
  /** While "Uses what I have" is on: the shown results ranked by the pantry, and what they are ranked by. */
  pantry: PantryResults | null;
}

export interface PantryResults {
  /** The shown results with how much of each the person has, closest to ready first. */
  matches: PantryMatch[];
  /** How many foods are in the saved pantry. */
  savedCount: number;
  /** Foods for today only. */
  today: PantryItem[];
  /** Whether salt, pepper and water count as always on hand. */
  assumeBasics: boolean;
  /** The person's own recipes, which open on their own page rather than as a found recipe. */
  savedIds: ReadonlySet<string>;
}

/** The groups of the Filters panel, each folded into one line until it is opened. */
export type FilterGroup = "have" | "diet" | "course" | "cuisine" | "nutrition" | "ingredients";

/** Cuisines listed before "Show all cuisines" is pressed. */
const COMMON_CUISINES = 12;

const INCOMPLETE_NOTE = `<p class="note">Some recipes couldn't be loaded, so this list may be missing a few. Check your connection and search again.</p>`;
const DIET_NOTE = `<p class="note">Diets are checked against every ingredient. A recipe with an ingredient the app can't be sure about, such as plain "stock" or "soy sauce", is left out. If you have an allergy, still check the labels on packaged foods.</p>`;
const SOURCE_NOTE = `<p class="note">Cuisine and course come from each recipe's source; recipes whose source doesn't name them are not included.</p>`;
const MACRO_NOTE = `<p class="note">Protein, carbs and fat are shares of each recipe's calories. They are only worked out for recipes where every ingredient could be counted, so recipes with a missing ingredient are left out.</p>`;
const FACTS_MISSING_NOTE = `<p class="status error" role="alert">The diet and nutrition information couldn't be loaded, so no recipe can be shown as fitting those filters. Refresh the page to try again.</p>`;
const LEVELS: MacroLevel[] = ["low", "medium", "high"];

function chip(group: string, value: string, label: string, on: boolean): string {
  return `<button type="button" class="chip${on ? " on" : ""}" data-action="filter" data-group="${group}" data-value="${esc(value)}" aria-pressed="${on}">${esc(label)}</button>`;
}

function ingredientLabel(limit: number): string {
  return `${limit} or fewer ingredients`;
}

/** "High protein", for the chip of a chosen level. */
function macroChipLabel(macro: keyof typeof MACRO_LEVELS, level: MacroLevel): string {
  return `${level.charAt(0).toUpperCase()}${level.slice(1)} ${MACRO_LEVELS[macro].label.toLowerCase()}`;
}

/** A menu for each macronutrient: any level, or low, medium or high. */
function macroMenus(filters: SearchFilters): string {
  return MACROS.map((macro) => {
    const chosen = filters.macros[macro];
    const options = [
      `<option value="any"${chosen ? "" : " selected"}>Any</option>`,
      ...LEVELS.map(
        (level) =>
          `<option value="${level}"${chosen === level ? " selected" : ""}>${levelDescription(macro, level)}</option>`,
      ),
    ].join("");
    return `<label class="field macro-menu"><span>${MACRO_LEVELS[macro].label}</span>
      <select data-role="macro-level" data-macro="${macro}">${options}</select></label>`;
  }).join("");
}

/** "30% protein · 12% carbs · 58% fat" on a recipe card. */
function sharesText(shares: MacroShares): string {
  return `${shares.protein}% protein · ${shares.carbs}% carbs · ${shares.fat}% fat`;
}

/** The cuisine choices, on their own so they can be filled in when the recipes finish loading. */
export function cuisineOptionsHtml(view: Pick<SearchView, "cuisines" | "filters" | "allCuisines">): string {
  if (!view.cuisines) {
    return `<div id="cuisine-options"><p class="muted">Loading cuisines…</p></div>`;
  }
  const chosen = view.filters.cuisines;
  // The most common cuisines, plus any chosen one, so a choice never disappears when the list is shortened.
  const listed = view.allCuisines
    ? view.cuisines
    : view.cuisines.filter((option, index) => index < COMMON_CUISINES || chosen.includes(option.name));
  const more =
    view.cuisines.length > COMMON_CUISINES
      ? `<button type="button" class="btn" data-action="toggle-all-cuisines" aria-expanded="${view.allCuisines}">${view.allCuisines ? "Show fewer cuisines" : `Show all ${view.cuisines.length} cuisines`}</button>`
      : "";
  return `<div id="cuisine-options"><div class="chips">${listed
    .map((option) => chip("cuisine", option.name, option.name, chosen.includes(option.name)))
    .join("")}</div>${more}</div>`;
}

/** Under "Uses what I have": what the recipes are ranked by, foods to add just for today, and the basics. */
function pantryOptions(pantry: PantryResults): string {
  const foods = (count: number) => `${count} food${count === 1 ? "" : "s"}`;
  const today = pantry.today.length ? ` and ${foods(pantry.today.length)} for today` : "";
  const pills = pantry.today.length ? `<ul class="pills">${pantry.today.map(todayChip).join("")}</ul>` : "";
  return `<p class="muted">Ranked by ${foods(pantry.savedCount)} in <a href="#/pantry">my pantry</a>${today}: fewest missing ingredients first.</p>
    ${pantryAddForm("today-add", "Also have today", "Leftover rice…")}
    ${pills}
    <label class="check"><input type="checkbox" data-role="assume-basics"${pantry.assumeBasics ? " checked" : ""}> I always have salt, pepper and water</label>`;
}

/** What a folded group has chosen, in a few words: "Vegan", "Indian, Thai +1", "Any". */
function groupSummary(labels: string[], none = "Any"): string {
  if (!labels.length) return none;
  return labels.length > 2 ? `${labels.slice(0, 2).join(", ")} +${labels.length - 2}` : labels.join(", ");
}

function filterPanel(view: SearchView): string {
  const { filters } = view;
  // Each group is one line with what it has chosen; tapping the line opens its options, and closes any other.
  const group = (key: FilterGroup, title: string, summary: string, body: () => string) => {
    const open = view.openFilterGroup === key;
    return `<div class="filter-group${open ? " open" : ""}">
      <button type="button" class="filter-group-head" data-action="toggle-filter-group" data-filter-group="${key}" aria-expanded="${open}" aria-controls="filter-group-${key}">
        <span class="filter-title">${title}</span><span class="filter-summary">${esc(summary)}</span><span class="chevron" aria-hidden="true">${open ? "▾" : "▸"}</span></button>
      ${open ? `<div class="filter-group-body" id="filter-group-${key}">${body()}</div>` : ""}
    </div>`;
  };
  const labelOf = <T extends { key: string; label: string }>(list: readonly T[], key: string) =>
    list.find((item) => item.key === key)?.label ?? key;
  const macroLabels = MACROS.flatMap((macro) => {
    const level = filters.macros[macro];
    return level ? [macroChipLabel(macro, level)] : [];
  });
  const diets = DIETS.map((diet) => chip("diet", diet.key, diet.label, filters.diets.includes(diet.key))).join("");
  const courses = COURSES.map((course) =>
    chip("course", course.key, course.label, filters.courses.includes(course.key)),
  ).join("");
  const sizes = [
    chip("ingredients", "any", "Any number", filters.maxIngredients === null),
    ...INGREDIENT_LIMITS.map((limit) =>
      chip("ingredients", String(limit), ingredientLabel(limit), filters.maxIngredients === limit),
    ),
  ].join("");
  const have = view.pantry ? pantryOptions(view.pantry) : "";
  // On a phone the open panel hides the results, so it ends with the count and a way back to them.
  const showResults =
    view.status === "done"
      ? `<button type="button" class="btn primary" data-action="show-results">Show ${view.total} recipe${view.total === 1 ? "" : "s"}</button>`
      : "";
  return `<section class="panel filter-panel" id="filter-panel"${view.filtersOpen ? "" : " hidden"} aria-label="Filters">
    <p class="muted">Tap a group to choose. Pick as many as you like.</p>
    ${group("have", "What I have", filters.usePantry ? "On" : "Off", () => `<div class="chips">${chip("pantry", "on", "Uses what I have", filters.usePantry)}</div>${have}`)}
    ${group(
      "diet",
      "Diet",
      groupSummary(filters.diets.map((key) => labelOf(DIETS, key))),
      () => `<p class="muted">A recipe must fit every diet you pick.</p><div class="chips">${diets}</div>`,
    )}
    ${group(
      "course",
      "Course",
      groupSummary(filters.courses.map((key) => labelOf(COURSES, key))),
      () => `<div class="chips">${courses}</div>`,
    )}
    ${group("cuisine", "Cuisine", groupSummary(filters.cuisines), () => cuisineOptionsHtml(view))}
    ${group(
      "nutrition",
      "Nutrition",
      groupSummary(macroLabels),
      () =>
        `<p class="muted">Share of the recipe's calories from each.</p><div class="macro-menus">${macroMenus(filters)}</div>`,
    )}
    ${group(
      "ingredients",
      "Ingredients",
      filters.maxIngredients === null ? "Any number" : `${filters.maxIngredients} or fewer`,
      () => `<div class="chips">${sizes}</div>`,
    )}
    ${showResults}
  </section>`;
}

/** The chosen filters as chips that remove themselves, so they stay in view when the panel is closed. */
function activeFilters(filters: SearchFilters): string {
  const remove = (group: string, value: string, label: string) =>
    `<button type="button" class="chip on" data-action="filter" data-group="${group}" data-value="${esc(value)}" aria-label="Remove filter: ${esc(label)}">${esc(label)} <span aria-hidden="true">×</span></button>`;
  const chips = [
    ...filters.diets.map((key) => remove("diet", key, DIETS.find((diet) => diet.key === key)?.label ?? key)),
    ...filters.courses.map((key) => remove("course", key, COURSES.find((course) => course.key === key)?.label ?? key)),
    ...filters.cuisines.map((name) => remove("cuisine", name, name)),
    ...MACROS.flatMap((macro) => {
      const level = filters.macros[macro];
      return level ? [remove("macro", macro, macroChipLabel(macro, level))] : [];
    }),
    ...(filters.maxIngredients === null ? [] : [remove("ingredients", "any", ingredientLabel(filters.maxIngredients))]),
    ...(filters.usePantry ? [remove("pantry", "on", "Uses what I have")] : []),
  ];
  return chips.length
    ? `<div class="chips active-filters">${chips.join("")}<button type="button" class="btn" data-action="clear-filters">Clear all</button></div>`
    : "";
}

/** "12 recipes for "soup" that fit your filters", or "40 recipes use what you have, closest to ready first". */
function resultsLine(view: SearchView): string {
  const one = view.total === 1;
  const count = `${view.total} recipe${one ? "" : "s"}`;
  const words = view.query ? ` for "${esc(view.query)}"` : "";
  const that = view.query ? " that" : "";
  const profiled = usingProfile(view) ? " (using your profile)" : "";
  const otherFilters = filterCount(view.filters) - (view.filters.usePantry ? 1 : 0);
  if (view.pantry) {
    const filtered = otherFilters ? ` and ${one ? "fits" : "fit"} your filters` : "";
    const line = `${count}${words}${that} ${one ? "uses" : "use"} what you have${filtered}${profiled}, closest to ready first`;
    return `<p class="muted results-line" role="status">${line}</p>`;
  }
  const filtered = otherFilters ? `${that} ${one ? "fits" : "fit"} your filters` : "";
  return `<p class="muted results-line" role="status">${count}${words}${filtered}${profiled}</p>`;
}

/** How many recipes the allergies hid, and the reminder that the app can miss things. */
function allergyNote(view: SearchView): string {
  const hidden = view.hiddenForAllergies;
  const count = hidden
    ? `${hidden} recipe${hidden === 1 ? " was" : "s were"} hidden because ${hidden === 1 ? "it contains" : "they contain"} or may contain something you're allergic to. `
    : "";
  return `<p class="note">${count}The app checks ingredient names and can miss things, so always check a recipe and its labels yourself.</p>`;
}

function dislikeNote(hidden: number): string {
  return `<p class="note">${hidden} recipe${hidden === 1 ? " was" : "s were"} hidden because ${hidden === 1 ? "it uses" : "they use"} a food you don't like.</p>`;
}

function notes(view: SearchView): string {
  const { filters } = view;
  return [
    view.closeMatch && view.query
      ? `<p class="note">Showing close matches for "${esc(view.query)}": no recipe title has it spelled that way.</p>`
      : "",
    view.incomplete ? INCOMPLETE_NOTE : "",
    (filters.diets.length || Object.keys(filters.macros).length) && view.factsMissing ? FACTS_MISSING_NOTE : "",
    filters.diets.length && !view.factsMissing ? DIET_NOTE : "",
    Object.keys(filters.macros).length && !view.factsMissing ? MACRO_NOTE : "",
    usingProfile(view) && view.profile.allergies.length ? allergyNote(view) : "",
    usingProfile(view) && view.hiddenForDislikes ? dislikeNote(view.hiddenForDislikes) : "",
    filters.cuisines.length || filters.courses.length ? SOURCE_NOTE : "",
  ].join("");
}

function usingProfile(view: SearchView): boolean {
  return view.useProfile && profileIsSet(view.profile);
}

/**
 * A result's card. While a nutrition level is chosen it also shows the split, so the match can be checked, and a
 * recipe from one of the person's favorite cuisines says so.
 */
function card(view: SearchView, recipe: Recipe): string {
  const shares = view.shares[recipe.id];
  const showShares = Object.keys(view.filters.macros).length > 0 && shares;
  const cuisine = cuisineOf(recipe);
  const favorite = usingProfile(view) && cuisine && view.profile.favoriteCuisines.includes(cuisine);
  const extra = [favorite ? "★ a favorite cuisine" : "", showShares ? sharesText(shares) : ""]
    .filter(Boolean)
    .join(" · ");
  return recipeCard(recipe, `#/found/${encodeURIComponent(recipe.id)}`, null, extra || undefined);
}

/** "Vegetarian · avoids peanuts, milk · Italian, Thai first". */
function profileSummary(profile: Profile): string {
  return [
    profile.diets.map((key) => DIETS.find((diet) => diet.key === key)?.label ?? key).join(", "),
    profile.allergies.length
      ? `avoids ${profile.allergies.map((key) => allergenLabel(key).toLowerCase()).join(", ")}`
      : "",
    profile.dislikes.length ? `skips ${profile.dislikes.join(", ")}` : "",
    profile.favoriteCuisines.length ? `${profile.favoriteCuisines.join(", ")} first` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The switch that applies the profile to searches, with what it does; or a pointer to set one up. */
function profileBar(view: SearchView): string {
  if (!profileIsSet(view.profile)) {
    return `<p class="muted profile-bar"><a href="#/profile">Set up your profile</a> to apply your diet, allergies and favorite cuisines to every search.</p>`;
  }
  return `<div class="profile-bar">
    <label class="check"><input type="checkbox" data-role="use-profile"${view.useProfile ? " checked" : ""}> Use my profile</label>
    <span class="muted">${esc(profileSummary(view.profile))}</span>
    <a href="#/profile">Edit</a>
  </div>`;
}

function resultsBody(view: SearchView): string {
  const examples = ["carbonara", "chicken", "curry", "pancakes"];
  if (view.status === "loading") {
    const what = view.query ? `Searching for "${esc(view.query)}"…` : "Finding recipes…";
    return `<p class="status" role="status">${what}</p>`;
  }
  if (view.status === "error") {
    return `<p class="status error" role="alert">Couldn't reach the recipe database. Check your internet connection and search again.</p>`;
  }
  if (view.status === "done" && view.pantry && !view.pantry.savedCount && !view.pantry.today.length) {
    return emptyState({
      art: "pantry",
      title: "Your pantry is empty",
      text: "Add the foods you have, or add some for today under Filters, and the recipes that use them show here.",
      action: `<a class="btn primary" href="#/pantry">Open my pantry</a>`,
    });
  }
  if (view.status === "done" && !view.results.length) {
    const title = view.query ? `No recipes found for "${view.query}"` : "No recipes fit these filters";
    // When the profile is what emptied the list, say so, so the person knows the recipes exist.
    const advice = usingProfile(view)
      ? `Your profile is switched on and may be what rules these out. Untick "Use my profile" above to see every match${filterCount(view.filters) ? ", or remove a filter" : ""}.`
      : filterCount(view.filters)
        ? "Try removing a filter above, or a simpler word."
        : `Try a simpler word, like "chicken" instead of "chicken parmesan". You can also <a href="#/new">write your own recipe</a>.`;
    return `${emptyState({ art: "recipes", title, text: advice })}${notes(view)}`;
  }
  if (view.status === "done") {
    const more =
      view.total > view.results.length
        ? `<div class="show-more"><p class="muted">Showing ${view.results.length} of ${view.total}.</p>
          <button type="button" class="btn" data-action="show-more">Show more recipes</button></div>`
        : "";
    return `${resultsLine(view)}${notes(view)}
      ${view.pantry ? pantryMatchesHtml(view.pantry.matches, view.pantry.savedIds) : `<div class="grid">${view.results.map((r) => card(view, r)).join("")}</div>`}${more}`;
  }
  return emptyState({
    art: "recipes",
    title: "What do you want to cook?",
    text: "Search for a dish in the bar at the top to see its ingredients, steps and nutrition, or use Filters to browse by diet, course or cuisine.",
    action: examples
      .map((word) => `<button class="chip" data-action="example-search" data-query="${word}">${word}</button>`)
      .join(" "),
  });
}

export function searchPage(view: SearchView): string {
  setHeaderFilters({ count: filterCount(view.filters), open: view.filtersOpen });
  return `${header("search", { query: view.typed })}<main class="page">
    ${pageHead({ title: "Find a recipe" })}
    <div class="filter-bar">${activeFilters(view.filters)}</div>
    ${profileBar(view)}
    ${filterPanel(view)}
    ${resultsBody(view)}
  </main>`;
}

import { minutesText } from "../domain/cookTime";
import { SHELF_PREVIEW, type Shelf, type ShelfKey } from "../domain/forYou";
import type { Idea } from "../domain/tonight";
import type { Recipe } from "../domain/types";
import { esc, header, pageHead, recipeCard, recipeThumb } from "./common";
import { drawing } from "./emptyState";

/** "What should I make tonight?": the ideas shown now, and what would make them better. */
export interface TonightView {
  ideas: Idea[];
  /** Whether "Show me others" has others to show. */
  canRefresh: boolean;
  /** False when the pantry is empty, so the section can say that filling it gives ideas that use what's there. */
  hasPantry: boolean;
}

export interface HomeView {
  status: "loading" | "ready" | "failed";
  shelves: Shelf[];
  /** The row being looked at in full after "See all", or null for the screen with every row. */
  open: ShelfKey | null;
  /** How many of an open row's recipes are shown. */
  shown: number;
  /** False until the person has a profile, so the screen can say what one would add. */
  profileSet: boolean;
  /** The link for a recipe: the saved copy for a saved recipe, the found one otherwise. */
  hrefFor: (recipe: Recipe) => string;
  /** Tonight's ideas, or null while the recipes load or when there are none. */
  tonight: TonightView | null;
}

/** An idea's card: its picture, title, why it was picked and how long it takes. Leftovers open Today, to eat them. */
function ideaCard(view: HomeView, idea: Idea): string {
  const href = idea.leftoverId || !idea.recipe ? "#/day" : view.hrefFor(idea.recipe);
  const picture = idea.recipe ? recipeThumb(idea.recipe) : drawing("fridge", "idea-art");
  const time =
    idea.minutes === null
      ? ""
      : `<p class="idea-time muted" title="Added up from the times in the steps, so it's an estimate">⏱ ${minutesText(idea.minutes)} (estimate)</p>`;
  return `<li><a class="idea-card" href="${href}">
      <div class="thumb idea-thumb">${picture}</div>
      <div class="idea-body"><b class="idea-title">${esc(idea.title)}</b><p class="idea-why">${esc(idea.why)}</p>${time}</div>
    </a></li>`;
}

/** Three dinner ideas at the top of For you, each saying why, with "Show me others". */
function tonightSection(view: HomeView): string {
  const tonight = view.tonight;
  if (!tonight || view.open) return "";
  const pantryNote = tonight.hasPantry
    ? ""
    : `<p class="note"><a href="#/pantry">Add what's in your pantry</a> and these ideas will use what you already have.</p>`;
  const others = tonight.canRefresh
    ? `<button type="button" class="btn" data-action="tonight-others">Show me others</button>`
    : "";
  return `<section class="tonight" aria-labelledby="tonight-title">
    <div class="shelf-head"><div><h2 id="tonight-title">What should I make tonight?</h2>
      <p class="muted">Picked from your pantry, your leftovers and what's left of today's goals.</p></div>${others}</div>
    <ul class="idea-list">${tonight.ideas.map((idea) => ideaCard(view, idea)).join("")}</ul>
    ${pantryNote}
  </section>`;
}

function shelfRow(view: HomeView, shelf: Shelf): string {
  const more =
    shelf.recipes.length > SHELF_PREVIEW
      ? `<button type="button" class="btn" data-action="open-shelf" data-key="${shelf.key}">See all ${shelf.recipes.length}</button>`
      : "";
  return `<section class="shelf" aria-labelledby="shelf-${shelf.key}">
    <div class="shelf-head">
      <div><h2 id="shelf-${shelf.key}">${esc(shelf.title)}</h2><p class="muted">${esc(shelf.reason)}</p></div>
      ${more}
    </div>
    <div class="shelf-row">${shelf.recipes
      .slice(0, SHELF_PREVIEW)
      .map((recipe) => recipeCard(recipe, view.hrefFor(recipe), null))
      .join("")}</div>
  </section>`;
}

/** One row in full, as a grid, with a way back to every row. */
function openShelf(view: HomeView, shelf: Shelf): string {
  const more =
    shelf.recipes.length > view.shown
      ? `<div class="show-more"><button type="button" class="btn" data-action="show-more">Show more recipes</button></div>`
      : "";
  return `<button type="button" class="btn back-to-shelves" data-action="close-shelf">← For you</button>
    <h2>${esc(shelf.title)}</h2><p class="muted">${esc(shelf.reason)}</p>
    <div class="grid">${shelf.recipes
      .slice(0, view.shown)
      .map((recipe) => recipeCard(recipe, view.hrefFor(recipe), null))
      .join("")}</div>${more}`;
}

/**
 * The For you screen, where the app opens: a few short rows of recipes picked from what the person opened and ate
 * and from their profile, each saying why, and "See all" for a whole row.
 */
export function homePage(view: HomeView): string {
  let body: string;
  if (view.status === "loading") {
    body = `<p class="status" role="status">Picking recipes for you…</p>`;
  } else if (view.status === "failed") {
    body = `<p class="status error" role="alert">Couldn't load the recipes. Check your internet connection and refresh the page.</p>`;
  } else {
    const open = view.shelves.find((shelf) => shelf.key === view.open);
    body = open
      ? openShelf(view, open)
      : `${tonightSection(view)}${view.shelves.map((shelf) => shelfRow(view, shelf)).join("")}`;
  }
  const profileNote =
    view.profileSet || view.open
      ? ""
      : `<p class="note"><a href="#/profile">Set up your profile</a> with your diets, allergies and favorite cuisines, and this screen will pick recipes that fit you.</p>`;
  return `${header("home")}<main class="page">
    ${pageHead({ title: "For you", subtitle: "Picked from what you've opened and eaten, and from your profile. Search at the top for anything else." })}
    ${profileNote}
    ${body}
  </main>`;
}

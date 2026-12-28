import { type BrowseChoices, FILTERS, SORTS } from "../domain/browseRecipes";
import { minutesText, usableMinutes } from "../domain/cookTime";
import { servingsKnown } from "../domain/servings";
import type { Folder, Recipe } from "../domain/types";
import { esc, FOLDER_ICON, header, type Notice, noticeHtml, pageHead, recipeCard } from "./common";
import { emptyState } from "./emptyState";

export interface KitchenView {
  folders: Folder[];
  selectedFolderId: string | null;
  totalRecipes: number;
  /** The recipes to show, sorted and filtered. */
  recipes: Recipe[];
  /** How My recipes is sorted and filtered, and what the filters left out. */
  browse: { choices: BrowseChoices; hidden: number; unknownTime: number; pantryEmpty: boolean };
  caloriesFor: (recipe: Recipe) => number | null;
  /** What the Add folder form just did, or why it could not. */
  folderNotice?: Notice | null;
  /** The folder just made, whose chip is highlighted so the eye finds it. */
  newFolderId?: string | null;
  /** The name typed when it could not be used, kept in the box to fix. */
  typedFolderName?: string;
}

/** What a card adds after the calories: the estimated time, and that the servings aren't known. */
function cardExtra(recipe: Recipe): string | undefined {
  const minutes = usableMinutes(recipe);
  const parts = [
    minutes === null ? "" : `${minutesText(minutes)} (estimate)`,
    servingsKnown(recipe) ? "" : "servings not stated",
  ];
  return parts.filter(Boolean).join(" · ") || undefined;
}

const recipeCount = (count: number) => `${count} recipe${count === 1 ? "" : "s"}`;

/**
 * "Your folders": All recipes and each folder as a tile with its name and how many recipes it holds, so folders are
 * easy to spot, and the form to make a new one. Each tile is also a place to drop a dragged recipe ("all" takes it
 * out of every folder).
 */
function foldersSection(view: KitchenView, selected: Folder | null): string {
  const tile = (href: string, label: string, count: number, on: boolean, dropOn: string) =>
    `<a class="folder-tile${on ? " on" : ""}${dropOn === view.newFolderId ? " just-made" : ""}" href="${href}" data-drop-folder="${esc(dropOn)}"${on ? ' aria-current="page"' : ""}>
      ${FOLDER_ICON}<b>${esc(label)}</b><span class="muted">${recipeCount(count)}</span></a>`;
  const tiles = [
    tile("#/kitchen", "All recipes", view.totalRecipes, !selected, "all"),
    ...view.folders.map((folder) =>
      tile(`#/kitchen/${folder.id}`, folder.name, folder.recipeIds.length, folder.id === selected?.id, folder.id),
    ),
  ].join("");
  const none = view.folders.length
    ? ""
    : `<p class="muted">Make folders to sort your recipes, like "Weeknight dinners" or "Baking".</p>`;
  return `<section class="kitchen-folders" aria-labelledby="kitchen-folders-title">
    <h2 id="kitchen-folders-title">Your folders</h2>
    <div class="folder-tiles">${tiles}</div>
    ${none}
    <form class="inline-form" data-form="new-folder">
      <input name="name" placeholder="New folder name" aria-label="New folder name" maxlength="40" value="${esc(view.typedFolderName ?? "")}">
      <button class="btn" type="submit">+ New folder</button>
    </form>
    ${noticeHtml(view.folderNotice)}
  </section>`;
}

/** Chips to sort and filter the recipes. */
function browseChips({ choices }: KitchenView["browse"]): string {
  const chip = (action: string, data: string, label: string, on: boolean) =>
    `<button type="button" class="chip${on ? " on" : ""}" data-action="${action}" ${data} aria-pressed="${on}">${label}</button>`;
  const sorts = SORTS.map(({ key, label }) =>
    chip("sort-recipes", `data-sort="${key}"`, label, choices.sort === key),
  ).join("");
  const filters = FILTERS.map(({ key, label }) =>
    chip("filter-recipes", `data-filter="${key}"`, label, choices[key]),
  ).join("");
  return `<div class="browse">
    <div class="browse-row"><span class="browse-label" id="browse-sort">Sort by</span><div class="chips" role="group" aria-labelledby="browse-sort">${sorts}</div></div>
    <div class="browse-row"><span class="browse-label" id="browse-filter">Show only</span><div class="chips" role="group" aria-labelledby="browse-filter">${filters}</div></div>
  </div>`;
}

const SHOW_ALL = `<button type="button" class="btn" data-action="show-all-recipes">Show all recipes</button>`;

/** How many recipes the filters hide, and how many of those only because their time isn't known. */
function hiddenText({ hidden, unknownTime }: KitchenView["browse"]): string {
  const unknown = unknownTime
    ? `, ${unknownTime} because ${unknownTime === 1 ? "its" : "their"} steps don't give enough times`
    : "";
  return `${recipeCount(hidden)} hidden${unknown}.`;
}

function recipesSection(view: KitchenView, selected: Folder | null): string {
  let body: string;
  if (view.totalRecipes === 0) {
    body = emptyState({
      art: "recipes",
      title: "No recipes saved yet",
      text: "Find a dish and save it, or write your own with + New recipe.",
      action: `<a class="btn primary" href="#/search">Find a recipe</a>`,
    });
  } else if (!view.recipes.length && view.browse.hidden) {
    const noPantry = view.browse.choices.inPantry && view.browse.pantryEmpty;
    body = emptyState({
      art: noPantry ? "pantry" : "recipes",
      title: noPantry ? "Your pantry is empty" : "No recipes fit",
      text: noPantry ? "Add the foods you have in Pantry to see what you can make." : hiddenText(view.browse),
      action: noPantry ? `<a class="btn primary" href="#/pantry">Open Pantry</a> ${SHOW_ALL}` : SHOW_ALL,
    });
  } else if (!view.recipes.length) {
    body = emptyState({
      art: "folder",
      title: "This folder is empty",
      text: "Drag a recipe onto this folder, or open a recipe and tap Folder.",
    });
  } else {
    // Each card can be pressed and held, then dragged onto a folder (see dragToFolder.ts).
    const card = (r: Recipe) =>
      `<div class="drag-item" data-drag-recipe="${esc(r.id)}">${recipeCard(
        r,
        `#/recipe/${encodeURIComponent(r.id)}`,
        view.caloriesFor(r),
        cardExtra(r),
      )}</div>`;
    const tip = view.folders.length
      ? `<p class="note drag-tip">Tip: press and hold a recipe, then drag it onto a folder to move it there.</p>`
      : "";
    const note = view.browse.hidden
      ? `<div class="browse-note" role="status"><p>${hiddenText(view.browse)}</p>${SHOW_ALL}</div>`
      : "";
    body = `${note}${tip}<div class="grid">${view.recipes.map(card).join("")}</div>`;
  }
  // With one recipe there is nothing to sort, but filters already on can always be turned off.
  const chips = view.browse.hidden || (view.totalRecipes > 1 && view.recipes.length) ? browseChips(view.browse) : "";
  return `<section class="kitchen-recipes" id="kitchen-recipes" aria-labelledby="kitchen-recipes-title">
    <div class="panel-head"><h2 id="kitchen-recipes-title">${selected ? esc(selected.name) : "All recipes"}</h2>
      ${selected ? `<button class="btn danger" type="button" data-action="delete-folder" data-folder-id="${selected.id}">Delete this folder</button>` : ""}</div>
    ${chips}
    ${body}
  </section>`;
}

/** My recipes: the person's recipes and folders, and a way to write a new recipe. */
export function kitchenPage(view: KitchenView): string {
  const selected = view.folders.find((folder) => folder.id === view.selectedFolderId) ?? null;
  return `${header("kitchen", { folderId: selected?.id ?? null })}<main class="page kitchen">
    ${pageHead({
      title: "My recipes",
      subtitle: "Recipes you've saved or written, and your folders.",
      action: `<a class="btn primary" href="#/new">+ New recipe</a>`,
    })}
    ${foldersSection(view, selected)}
    ${recipesSection(view, selected)}
  </main>`;
}

import { servingsKnown } from "../domain/servings";
import type { Folder, Recipe } from "../domain/types";
import { esc, FOLDER_ICON, header, type Notice, noticeHtml, pageHead, recipeCard } from "./common";
import { emptyState } from "./emptyState";

export interface KitchenView {
  folders: Folder[];
  selectedFolderId: string | null;
  totalRecipes: number;
  recipes: Recipe[];
  caloriesFor: (recipe: Recipe) => number | null;
  /** What the Add folder form just did, or why it could not. */
  folderNotice?: Notice | null;
  /** The folder just made, whose chip is highlighted so the eye finds it. */
  newFolderId?: string | null;
  /** The name typed when it could not be used, kept in the box to fix. */
  typedFolderName?: string;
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

function recipesSection(view: KitchenView, selected: Folder | null): string {
  let body: string;
  if (view.totalRecipes === 0) {
    body = emptyState({
      art: "recipes",
      title: "No recipes saved yet",
      text: "Find a dish and save it, or write your own with + New recipe.",
      action: `<a class="btn primary" href="#/search">Find a recipe</a>`,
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
        servingsKnown(r) ? undefined : "servings not stated",
      )}</div>`;
    const tip = view.folders.length
      ? `<p class="note drag-tip">Tip: press and hold a recipe, then drag it onto a folder to move it there.</p>`
      : "";
    body = `${tip}<div class="grid">${view.recipes.map(card).join("")}</div>`;
  }
  return `<section class="kitchen-recipes" id="kitchen-recipes" aria-labelledby="kitchen-recipes-title">
    <div class="panel-head"><h2 id="kitchen-recipes-title">${selected ? esc(selected.name) : "All recipes"}</h2>
      ${selected ? `<button class="btn danger" type="button" data-action="delete-folder" data-folder-id="${selected.id}">Delete this folder</button>` : ""}</div>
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

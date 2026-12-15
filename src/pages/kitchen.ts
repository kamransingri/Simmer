import { caloriesPerServing, commit, commitWithUndo, ensureFoods, getData, render, withUserPhoto } from "../app";
import { confirmAction } from "../confirm";
import { addFolder, deleteFolder, folderNameProblem, recipesInFolder } from "../domain/state";
import { goTo } from "../router";
import type { Notice } from "../views/common";
import { kitchenPage } from "../views/kitchen";
import type { PageController } from "./page";

/**
 * The answer to the last Add folder, shown under the form until the person does something else here or leaves:
 * the message, the new folder (highlighted), and a name that could not be used (kept in the box).
 */
let folderForm: { notice: Notice; newFolderId: string | null; typed: string } | null = null;

/** What to do with a folder that was just made, depending on whether there are recipes to put in it yet. */
function createdMessage(name: string, hasRecipes: boolean): string {
  return hasRecipes
    ? `Folder "${name}" created. To add recipes, press and hold one below and drag it onto "${name}", or open a recipe and tap Folder.`
    : `Folder "${name}" created. Save a recipe first, then open it and tap Folder to put it in "${name}".`;
}

/** My recipes (the "kitchen" route): the person's recipes and folders. */
export const kitchenController: PageController = {
  handles: (route) => route.name === "kitchen",

  render(route) {
    const data = getData();
    const folderId = route.name === "kitchen" ? route.folderId : null;
    const selected = data.folders.find((folder) => folder.id === folderId);
    return kitchenPage({
      folders: data.folders,
      selectedFolderId: selected?.id ?? null,
      totalRecipes: data.recipes.length,
      recipes: (selected ? recipesInFolder(data, selected.id) : data.recipes).map(withUserPhoto),
      caloriesFor: caloriesPerServing,
      folderNotice: folderForm?.notice ?? null,
      newFolderId: folderForm?.newFolderId ?? null,
      typedFolderName: folderForm?.typed ?? "",
    });
  },

  enter() {
    folderForm = null;
  },

  afterRender: ensureFoods,

  action(name, element) {
    const data = getData();
    folderForm = null;
    switch (name) {
      case "delete-folder": {
        const folder = data.folders.find((candidate) => candidate.id === element.dataset.folderId);
        if (!folder) return;
        const count = folder.recipeIds.length;
        void confirmAction({
          title: `Delete the folder "${folder.name}"?`,
          text: `${count ? `Its ${count} recipe${count === 1 ? "" : "s"} stay in All recipes; only the folder goes.` : "It has no recipes in it."} You can undo this for a few seconds.`,
          confirmLabel: "Delete folder",
        }).then((sure) => {
          if (!sure) return;
          commitWithUndo(
            deleteFolder(getData(), folder.id),
            `Deleted the folder "${folder.name}". Its recipes are still in All recipes.`,
          );
          goTo("#/kitchen");
        });
        break;
      }
    }
  },

  submit(kind, form) {
    if (kind !== "new-folder") return;
    const name = (form.elements.namedItem("name") as HTMLInputElement | null)?.value ?? "";
    const problem = folderNameProblem(getData(), name);
    const created = problem ? null : addFolder(getData(), name);
    if (!created) {
      folderForm = {
        notice: { ok: false, text: problem ?? "That name can't be used." },
        newFolderId: null,
        typed: name,
      };
      render();
      document.querySelector<HTMLInputElement>('[data-form="new-folder"] input')?.focus();
      return;
    }
    commit(created.data);
    const message = createdMessage(created.folder.name, created.data.recipes.length > 0);
    folderForm = { notice: { ok: true, text: message }, newFolderId: created.folder.id, typed: "" };
    render();
  },
};

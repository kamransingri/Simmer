import { commit, commitWithUndo, ensureFoods, getData, getFoodDb, render, toast } from "../app";
import { confirmAction } from "../confirm";
import { isDateString, todayString } from "../domain/daily";
import { groupPantry } from "../domain/pantryKinds";
import { toBuyCount } from "../domain/shopping";
import { addPantryItems, clearPantry, removePantryItem, setPantryAmount, setPantryUseBy } from "../domain/state";
import { readAmount } from "../domain/stock";
import { splitUseSoon } from "../domain/useBy";
import { type PantryView, pantryListHtml, pantryPage } from "../views/pantry";
import type { PageController } from "./page";
import { focusAddBox, readAddForm } from "./pantryInput";
import { searchWithPantry } from "./search";

/** What the Pantry screen is showing. The folded kinds are kept while the app is open; the rest starts fresh. */
const ui = {
  filter: "",
  folded: new Set<string>(),
  editing: null as string | null,
};

function viewData(): PantryView {
  const { items } = getData().pantry;
  const foods = getFoodDb();
  const today = todayString();
  const { soon, rest } = splitUseSoon(items, today);
  return {
    items,
    today,
    soon,
    groups: foods ? groupPantry(rest, foods) : null,
    filter: ui.filter,
    folded: ui.folded,
    editing: ui.editing,
    toBuy: toBuyCount(getData().shopping),
  };
}

/** The Pantry: the foods the person keeps, grouped by kind, and "See what I can make". */
export const pantryController: PageController = {
  handles: (route) => route.name === "pantry",

  render: () => pantryPage(viewData()),

  enter() {
    ui.filter = "";
    ui.editing = null;
  },

  afterRender: ensureFoods, // the kinds and the food suggestions come from the nutrition data

  action(name, element) {
    const data = getData();
    switch (name) {
      case "remove-pantry": {
        const food = element.dataset.name ?? "";
        commitWithUndo(removePantryItem(data, food), `Removed ${food} from your pantry`);
        render();
        break;
      }
      case "edit-pantry-item":
        ui.editing = element.dataset.name ?? null;
        render();
        document.querySelector<HTMLInputElement>('[data-form="pantry-edit"] input[name="qty"]')?.focus();
        break;
      case "cancel-edit":
        ui.editing = null;
        render();
        break;
      case "toggle-kind": {
        const kind = element.dataset.kind ?? "";
        if (ui.folded.has(kind)) ui.folded.delete(kind);
        else ui.folded.add(kind);
        render();
        document.querySelector<HTMLElement>(`[data-action="toggle-kind"][data-kind="${CSS.escape(kind)}"]`)?.focus();
        break;
      }
      case "clear-pantry":
        void confirmAction({
          title: "Clear your pantry?",
          text: `All ${data.pantry.items.length} food${data.pantry.items.length === 1 ? "" : "s"} and their amounts will be removed. You can undo this for a few seconds.`,
          confirmLabel: "Clear pantry",
        }).then((sure) => {
          if (!sure) return;
          const items = getData().pantry.items.length;
          commitWithUndo(clearPantry(getData()), `Cleared your pantry (${items} food${items === 1 ? "" : "s"})`);
          render();
        });
        break;
      case "cook-with-pantry":
        searchWithPantry();
        break;
    }
  },

  input(target) {
    if (target.dataset.role !== "pantry-filter") return;
    ui.filter = target.value; // redraw only the list, so the find box keeps focus while typing
    const list = document.getElementById("pantry-list");
    if (list) list.outerHTML = pantryListHtml(viewData());
  },

  submit(kind, form) {
    if (kind === "pantry-edit") {
      const name = form.dataset.name ?? "";
      const qty = (form.elements.namedItem("qty") as HTMLInputElement).value;
      const amount = readAmount(qty, (form.elements.namedItem("unit") as HTMLSelectElement).value);
      if (amount && "error" in amount) {
        toast(amount.error);
        return;
      }
      const dateBox = form.elements.namedItem("useBy") as HTMLInputElement;
      // A half-typed date reads as empty, which would take the old one away without saying so.
      if (dateBox.validity?.badInput || (dateBox.value && !isDateString(dateBox.value))) {
        toast("Enter the whole use-by date, or clear it.");
        return;
      }
      commit(setPantryUseBy(setPantryAmount(getData(), name, amount), name, dateBox.value || null));
      ui.editing = null;
      toast(`Updated ${name}`);
      render();
      return;
    }
    if (kind !== "pantry-add") return;
    const entries = readAddForm(form);
    if ("error" in entries) {
      toast(entries.error);
      return;
    }
    if (!entries.length) return;
    const result = addPantryItems(getData(), entries);
    commit(result.data);
    if (!result.added && !result.updated) toast("That's already in your pantry.");
    else if (result.updated && !result.added) toast("Amount updated");
    else toast(result.added === 1 ? `Added ${entries[0]?.name}` : `Added ${result.added} foods`);
    render();
    focusAddBox("pantry-add");
  },
};

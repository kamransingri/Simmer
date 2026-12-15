import { commit, commitWithUndo, ensureFoods, getData, getFoodDb, render, toast } from "../app";
import { groupPantry } from "../domain/pantryKinds";
import {
  addToShopping,
  putTickedInPantry,
  removeShoppingItem,
  removeTicked,
  setShoppingDone,
} from "../domain/shopping";
import { shoppingPage } from "../views/shopping";
import type { PageController } from "./page";
import { focusAddBox, readAddForm } from "./pantryInput";

const items = (n: number) => `${n} item${n === 1 ? "" : "s"}`;

/** The shopping list, at #/shopping, part of the Pantry. */
export const shoppingController: PageController = {
  handles: (route) => route.name === "shopping",

  render() {
    const { shopping } = getData();
    const foods = getFoodDb();
    const toBuy = shopping.filter((item) => !item.done);
    return shoppingPage({ items: shopping, groups: foods ? groupPantry(toBuy, foods) : null });
  },

  afterRender: ensureFoods, // the kinds and the food suggestions come from the nutrition data

  change(target) {
    if (target.dataset.role !== "shop-done") return;
    commit(setShoppingDone(getData(), target.dataset.id ?? "", target.checked));
    render();
  },

  action(name, element) {
    const data = getData();
    switch (name) {
      case "shop-remove": {
        const item = data.shopping.find((candidate) => candidate.id === element.dataset.id);
        commitWithUndo(
          removeShoppingItem(data, element.dataset.id ?? ""),
          `Removed ${item?.name ?? "it"} from the list`,
        );
        render();
        break;
      }
      case "shop-stock-up": {
        const ticked = data.shopping.filter((item) => item.done).length;
        commitWithUndo(putTickedInPantry(data), `Put ${items(ticked)} in your pantry`, {
          open: { label: "Open", href: "#/pantry" },
        });
        render();
        break;
      }
      case "shop-clear-ticked": {
        const ticked = data.shopping.filter((item) => item.done).length;
        commitWithUndo(removeTicked(data), `Removed ${items(ticked)} from the list`);
        render();
        break;
      }
    }
  },

  submit(kind, form) {
    if (kind !== "shopping-add") return;
    const entries = readAddForm(form);
    if ("error" in entries) {
      toast(entries.error);
      return;
    }
    if (!entries.length) return;
    const result = addToShopping(getData(), entries);
    commit(result.data);
    toast(
      result.added
        ? `Added ${result.added === 1 ? entries[0]?.name : items(result.added)} to the list`
        : "Already on the list, so the amounts were added together",
    );
    render();
    focusAddBox("shopping-add");
  },
};

import { commit, commitWithUndo, ensureFoods, getData, getFoodDb, render, toast } from "../app";
import { groupPantry } from "../domain/pantryKinds";
import {
  addToShopping,
  putTickedInPantry,
  removeShoppingItem,
  removeTicked,
  setShoppingDone,
} from "../domain/shopping";
import { shoppingText } from "../domain/shoppingText";
import { shareText } from "../share";
import { currentUnitSystem } from "../views/common";
import { shoppingPage } from "../views/shopping";
import type { PageController } from "./page";
import { focusAddBox, readAddForm } from "./pantryInput";

const items = (n: number) => `${n} item${n === 1 ? "" : "s"}`;

/** Shares what is left to buy as text, or copies it, and says so when it was copied or couldn't be. */
async function shareList(): Promise<void> {
  const result = await shareText(shoppingText(getData().shopping, getFoodDb(), currentUnitSystem()));
  if (result === "copied") toast("Shopping list copied. Paste it into a message to send it.");
  if (result === "failed") toast("Couldn't share or copy the list. Try opening Simmer in another browser.");
}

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
      case "shop-share":
        void shareList();
        break;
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
        commitWithUndo(putTickedInPantry(data, getFoodDb()), `Put ${items(ticked)} in your pantry`, {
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
    const result = addToShopping(getData(), entries, getFoodDb());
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

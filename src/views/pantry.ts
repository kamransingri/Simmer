import type { PantryGroup } from "../domain/pantryKinds";
import { stockKey } from "../domain/stock";
import type { PantryItem } from "../domain/types";
import { esc, header, pageHead, stockAmount } from "./common";
import { emptyState, focusAddButton } from "./emptyState";
import { pantryAddForm, unitOptions } from "./pantryParts";
import { shoppingCard } from "./shopping";

export interface PantryView {
  items: PantryItem[];
  /** The foods grouped by kind, or null while the food data that tells the kinds apart is loading. */
  groups: PantryGroup[] | null;
  /** What is typed in "Find in my pantry". */
  filter: string;
  /** The kinds folded up. */
  folded: ReadonlySet<string>;
  /** The food whose amount is being changed in its row, if any. */
  editing: string | null;
  /** How many things are on the shopping list to buy. */
  toBuy?: number;
}

/** A food's row: name and amount, a button to change the amount and one to remove it; or, while changing, a form. */
function pantryRow(item: PantryItem, editing: boolean): string {
  const name = esc(item.name);
  if (editing) {
    return `<li class="pantry-row editing"><form class="pantry-edit" data-form="pantry-edit" data-name="${name}">
      <span class="pantry-name">${name}</span>
      <input name="qty" type="number" min="0" step="any" inputmode="decimal" value="${item.qty ?? ""}" placeholder="Amount" aria-label="Amount of ${name}">
      <select name="unit" aria-label="Unit">${unitOptions(item.unit)}</select>
      <button class="btn primary" type="submit">Save</button>
      <button class="btn" type="button" data-action="cancel-edit">Cancel</button>
    </form></li>`;
  }
  return `<li class="pantry-row"><span class="pantry-name">${name}</span>
    <span class="pantry-amount">${esc(stockAmount(item))}</span>
    <button type="button" class="icon-btn" data-action="edit-pantry-item" data-name="${name}" aria-label="Change the amount of ${name}" title="Change the amount">✎</button>
    <button type="button" class="icon-btn" data-action="remove-pantry" data-name="${name}" aria-label="Remove ${name}" title="Remove">×</button></li>`;
}

/**
 * The list of foods: in folding groups by kind, or one plain list while the kinds are still loading. While something
 * is typed in the find box, only the foods that match show, with every group open.
 */
export function pantryListHtml(view: PantryView): string {
  const words = stockKey(view.filter);
  const matches = (item: PantryItem) => !words || stockKey(item.name).includes(words);
  const rows = (items: PantryItem[]) =>
    items
      .filter(matches)
      .map((item) => pantryRow(item, item.name === view.editing))
      .join("");
  let body: string;
  if (!view.items.length) {
    body = emptyState({
      art: "pantry",
      title: "Your pantry is empty",
      text: "Add the foods you keep at home, and recipes will show what you can make.",
      action: focusAddButton("pantry-add", "Add a food"),
      size: "small",
    });
  } else if (!view.items.some(matches)) {
    body = `<p class="muted">No food in your pantry matches "${esc(view.filter.trim())}".</p>`;
  } else if (!view.groups) {
    body = `<ul class="pantry-rows">${rows(view.items)}</ul>`;
  } else {
    body = view.groups
      .filter((group) => group.items.some(matches))
      .map((group, index) => {
        const open = Boolean(words) || !view.folded.has(group.kind);
        const id = `pantry-kind-${index}`;
        return `<section class="pantry-kind">
          <h3><button type="button" class="kind-head" data-action="toggle-kind" data-kind="${esc(group.kind)}" aria-expanded="${open}" aria-controls="${id}">
            <span class="chevron" aria-hidden="true">${open ? "▾" : "▸"}</span> ${esc(group.kind)} <span class="count">${group.items.filter(matches).length}</span></button></h3>
          <ul class="pantry-rows" id="${id}"${open ? "" : " hidden"}>${rows(group.items)}</ul>
        </section>`;
      })
      .join("");
  }
  return `<div id="pantry-list">${body}</div>`;
}

/**
 * The Pantry: the foods the person keeps at home, saved on this device, and a way to see the recipes they can make
 * with them. Foods for today only and the basics switch sit with the "Uses what I have" filter, where they are used.
 */
export function pantryPage(view: PantryView): string {
  const count = view.items.length;
  const find =
    count > 5
      ? `<input type="search" class="pantry-find" data-role="pantry-filter" value="${esc(view.filter)}" placeholder="Find in my pantry" aria-label="Find in my pantry" autocomplete="off">`
      : "";
  return `${header("pantry")}<main class="page pantry-page">
    ${pageHead({ title: "My pantry", subtitle: "The foods you keep at home. Recipes use them to show what you can make and what you're missing." })}
    ${shoppingCard(view.toBuy ?? 0)}
    <section class="panel">
      ${pantryAddForm("pantry-add", "Food", "Chicken, eggs, garlic…")}
      <p class="note">With an amount, recipes tell you if you have enough.</p>
    </section>
    <section class="panel">
      <div class="panel-head"><h2>${count ? `${count} food${count === 1 ? "" : "s"}` : "Your foods"}</h2>${find}</div>
      ${pantryListHtml(view)}
      <div class="actions">
        ${count ? `<button type="button" class="btn primary" data-action="cook-with-pantry">See what I can make</button>` : ""}
        ${count ? `<button type="button" class="btn danger" data-action="clear-pantry">Clear my pantry</button>` : ""}
      </div>
    </section>
  </main>`;
}

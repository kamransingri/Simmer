import type { PantryGroup } from "../domain/pantryKinds";
import type { ShoppingItem } from "../domain/types";
import { esc, header, pageHead, stockAmount } from "./common";
import { emptyState, focusAddButton } from "./emptyState";
import { pantryAddForm } from "./pantryParts";

export interface ShoppingView {
  items: ShoppingItem[];
  /** The items still to buy, grouped by kind, or null while the food data that tells the kinds apart is loading. */
  groups: PantryGroup<ShoppingItem>[] | null;
}

/** One thing to buy: a big tick box with its name and amount, what recipe it is for, and a button to remove it. */
function row(item: ShoppingItem): string {
  const name = esc(item.name);
  const amount = stockAmount(item);
  return `<li class="shop-row${item.done ? " done" : ""}">
    <label class="shop-check"><input type="checkbox" data-role="shop-done" data-id="${esc(item.id)}"${item.done ? " checked" : ""}>
      <span class="shop-name">${name}${amount ? ` <span class="pantry-amount">${esc(amount)}</span>` : ""}</span></label>
    ${item.forRecipe ? `<span class="shop-for muted">for ${esc(item.forRecipe)}</span>` : ""}
    <button type="button" class="icon-btn" data-action="shop-remove" data-id="${esc(item.id)}" aria-label="Remove ${name} from the list" title="Remove">×</button>
  </li>`;
}

function toBuyHtml(view: ShoppingView, toBuy: ShoppingItem[]): string {
  if (!toBuy.length) {
    return emptyState({
      art: "shopping",
      title: "Nothing to buy yet",
      text: "Add things you need, or open a recipe and tap <b>Add missing to shopping list</b>.",
      action: focusAddButton("shopping-add", "Add an item"),
      size: "small",
    });
  }
  if (!view.groups) return `<ul class="shop-rows">${toBuy.map(row).join("")}</ul>`;
  return view.groups
    .map(
      (group) =>
        `<h3 class="shop-kind">${esc(group.kind)}</h3><ul class="shop-rows">${group.items.map(row).join("")}</ul>`,
    )
    .join("");
}

/**
 * The shopping list, part of the Pantry: what to buy, grouped by kind like the pantry, each ticked off in the shop;
 * ticked items wait "In your basket" until they are put in the pantry with one tap.
 */
export function shoppingPage(view: ShoppingView): string {
  const toBuy = view.items.filter((item) => !item.done);
  const basket = view.items.filter((item) => item.done);
  const count = (n: number) => `${n} item${n === 1 ? "" : "s"}`;
  const summary = view.items.length
    ? `${toBuy.length} to buy${basket.length ? ` · ${basket.length} in your basket` : ""}`
    : "Things to buy, from your recipes or your own.";
  const basketHtml = basket.length
    ? `<section class="panel basket" aria-labelledby="basket-title">
        <h2 id="basket-title">In your basket <span class="count">${basket.length}</span></h2>
        <ul class="shop-rows">${basket.map(row).join("")}</ul>
        <div class="actions">
          <button type="button" class="btn primary" data-action="shop-stock-up">Put ${count(basket.length)} in my pantry</button>
          <button type="button" class="btn" data-action="shop-clear-ticked">Remove ticked items</button>
        </div>
      </section>`
    : "";
  return `${header("pantry", { shopping: true })}<main class="page shopping">
    ${pageHead({
      title: "Shopping list",
      subtitle: summary,
      back: { href: "#/pantry", label: "Pantry" },
      action: toBuy.length ? `<button type="button" class="btn" data-action="shop-share">Share list</button>` : "",
    })}
    <section class="panel">
      ${pantryAddForm("shopping-add", "Add to the list", "Milk, eggs, bread…")}
    </section>
    <section class="panel" aria-labelledby="to-buy-title">
      <h2 id="to-buy-title">To buy${toBuy.length ? ` <span class="count">${toBuy.length}</span>` : ""}</h2>
      ${toBuyHtml(view, toBuy)}
      ${toBuy.length ? `<p class="note">Tick things off as they go in your basket.</p>` : ""}
    </section>
    ${basketHtml}
  </main>`;
}

/** The way into the list from the Pantry screen, with how many things are waiting to be bought. */
export function shoppingCard(toBuy: number): string {
  return `<a class="shop-card" href="#/shopping"><span class="shop-card-icon" aria-hidden="true">🛒</span>
    <span><b>Shopping list</b><span class="muted">${toBuy ? `${toBuy} to buy` : "Nothing to buy yet"}</span></span><span class="shop-card-go" aria-hidden="true">›</span></a>`;
}

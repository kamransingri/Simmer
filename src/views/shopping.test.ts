import { beforeEach, describe, expect, it } from "vitest";
import { computeNutrition } from "../domain/nutrition";
import { groupPantry } from "../domain/pantryKinds";
import { ingredient, makeRecipe, tinyFoodDb } from "../domain/testSupport";
import type { ShoppingItem } from "../domain/types";
import { header, setShoppingCount, setUnitSystem } from "./common";
import { type RecipeViewData, recipePage } from "./recipe";
import { shoppingCard, shoppingPage } from "./shopping";

// These tests check amounts as each recipe writes them; Settings' US and metric units are tested in settings.test.ts.
beforeEach(() => setUnitSystem("original"));

const eggs: ShoppingItem = { id: "s1", name: "eggs", qty: 6, unit: "", done: false };
const pasta: ShoppingItem = { id: "s2", name: "pasta", qty: 200, unit: "g", done: false, forRecipe: "Garlic Pasta" };
const milk: ShoppingItem = { id: "s3", name: "milk", done: true };

describe("the shopping list screen", () => {
  it("lists what to buy grouped by kind, each with a tick box, its amount, its recipe and a remove button", () => {
    const toBuy = [eggs, pasta];
    const html = shoppingPage({ items: [...toBuy, milk], groups: groupPantry(toBuy, tinyFoodDb()) });
    expect(html).toContain("<h1>Shopping list</h1>");
    expect(html).toContain("2 to buy · 1 in your basket");
    expect(html).toContain('<h3 class="shop-kind">Dairy and eggs</h3>');
    expect(html).toContain('<h3 class="shop-kind">Grains, pasta and bread</h3>');
    expect(html).toContain('data-role="shop-done" data-id="s1">');
    expect(html).toContain('pasta <span class="pantry-amount">200 g</span>');
    expect(html).toContain('<span class="shop-for muted">for Garlic Pasta</span>');
    expect(html).toContain('data-action="shop-remove" data-id="s2"');
  });

  it("keeps ticked items in the basket, ready to go into the pantry with one tap", () => {
    const html = shoppingPage({ items: [eggs, milk], groups: null });
    const basket = html.slice(html.indexOf("In your basket"));
    expect(basket).toContain('data-role="shop-done" data-id="s3" checked>');
    expect(basket).toContain('data-action="shop-stock-up">Put 1 item in my pantry</button>');
    expect(basket).toContain('data-action="shop-clear-ticked"');
    expect(shoppingPage({ items: [eggs], groups: null })).not.toContain("In your basket");
  });

  it("adds things with the same food, amount and unit boxes as the pantry, and explains an empty list", () => {
    const html = shoppingPage({ items: [], groups: [] });
    expect(html).toContain('data-form="shopping-add"');
    expect(html).toContain("<span>Add to the list</span>");
    expect(html).toContain("open a recipe and tap <b>Add missing to shopping list</b>");
    expect(html).toContain('href="#/pantry">← Pantry</a>');
  });
});

describe("finding the shopping list", () => {
  it("is a card at the top of the Pantry saying how much is to buy", () => {
    expect(shoppingCard(5)).toContain('<a class="shop-card" href="#/shopping"');
    expect(shoppingCard(5)).toContain("5 to buy");
    expect(shoppingCard(0)).toContain("Nothing to buy yet");
  });

  it("is under Pantry in the sidebar, with a count, marked while it is open", () => {
    setShoppingCount(3);
    expect(header("pantry")).toContain(
      'href="#/shopping" class="side-link sub">Shopping list <span class="count">3</span>',
    );
    expect(header("pantry", { shopping: true })).toContain(
      'href="#/shopping" class="side-link sub on" aria-current="page"',
    );
    // The Pantry place in the bottom bar stays lit on the list, so it is clear where it belongs.
    expect(header("pantry", { shopping: true })).toContain('href="#/pantry" class="place on"');
    setShoppingCount(0);
  });
});

describe("adding a recipe's missing ingredients", () => {
  const recipe = makeRecipe("Garlic Pasta", [ingredient("pasta", 200, "g"), ingredient("garlic", 2, "clove")]);
  const view = (shopping: RecipeViewData["shopping"]): RecipeViewData => ({
    recipe,
    saved: false,
    folders: [],
    memberOf: new Set(),
    popOpen: false,
    moreOpen: false,
    hasUserPhoto: false,
    eatOpen: false,
    planOpen: false,
    eatPlan: null,
    today: "2026-11-04",
    nutrition: { status: "ready", result: computeNutrition(recipe, tinyFoodDb()) },
    ui: { adjusting: false, scale: 1, nutrient: "protein", target: null },
    picker: null,
    allergies: null,
    disliked: [],
    shopping,
  });

  it("offers it in the Ingredients section, counting what is missing", () => {
    const html = recipePage(view({ missing: 2, pantryEmpty: false }));
    const ingredients = html.slice(html.indexOf('id="ingredients-panel"'), html.indexOf('id="steps-panel"'));
    expect(ingredients).toContain('data-action="add-missing">🛒 Add 2 missing to shopping list</button>');
    expect(recipePage(view({ missing: 2, pantryEmpty: true }))).toContain("Add all 2 to shopping list");
  });

  it("says when the pantry has everything, and offers nothing while the food data loads", () => {
    expect(recipePage(view({ missing: 0, pantryEmpty: false }))).toContain(
      "Your pantry has everything for this recipe.",
    );
    expect(recipePage(view(undefined))).not.toContain("add-missing");
  });
});

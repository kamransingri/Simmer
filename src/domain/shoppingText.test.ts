import { describe, expect, it } from "vitest";
import { shoppingText } from "./shoppingText";
import { tinyFoodDb } from "./testSupport";
import type { ShoppingItem } from "./types";

const item = (name: string, extra: Partial<ShoppingItem> = {}): ShoppingItem => ({
  id: name,
  name,
  done: false,
  ...extra,
});
const list = [
  item("pasta", { qty: 200, unit: "g", forRecipe: "Garlic Pasta" }),
  item("eggs", { qty: 6, unit: "" }),
  item("salt"),
];

describe("the shopping list as text", () => {
  it("is plain text grouped by kind, with amounts", () => {
    expect(shoppingText(list, tinyFoodDb(), "original")).toBe(
      [
        "Shopping list",
        "",
        "Dairy and eggs",
        "- eggs, 6",
        "",
        "Grains, pasta and bread",
        "- pasta, 200 g",
        "",
        "Spices, oils and sauces",
        "- salt",
      ].join("\n"),
    );
  });

  it("leaves out what is already in the basket", () => {
    expect(shoppingText([item("eggs"), item("milk", { done: true })], tinyFoodDb(), "original")).not.toContain("milk");
  });

  it("is one plain list while the kinds aren't known yet", () => {
    expect(shoppingText(list, null, "original")).toBe("Shopping list\n\n- pasta, 200 g\n- eggs, 6\n- salt");
  });
});

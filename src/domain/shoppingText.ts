/** The shopping list as plain text, to send to someone or copy. */
import type { FoodDb } from "./nutrition";
import { groupPantry } from "./pantryKinds";
import { formatStockAmount } from "./stock";
import type { ShoppingItem } from "./types";
import type { UnitSystem } from "./unitSystem";

/**
 * What is still to buy, grouped by kind like the list on screen ("- pasta, 200 g" under "Grains, pasta and bread").
 * Ticked items are left out, since they are already in the basket. Without the food data, it is one list.
 */
export function shoppingText(items: ShoppingItem[], foods: FoodDb | null, units: UnitSystem): string {
  const toBuy = items.filter((item) => !item.done);
  const lines = (group: ShoppingItem[]) =>
    group.map((item) => `- ${[item.name, formatStockAmount(item, units)].filter(Boolean).join(", ")}`).join("\n");
  const parts = foods
    ? groupPantry(toBuy, foods).map((group) => `${group.kind}\n${lines(group.items)}`)
    : [lines(toBuy)];
  return ["Shopping list", ...parts].join("\n\n");
}

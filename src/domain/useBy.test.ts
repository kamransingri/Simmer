import { describe, expect, it } from "vitest";
import { planUseUp, rankByPantry } from "./pantry";
import { stockUp } from "./shopping";
import {
  addPantryItems,
  applyPantryChanges,
  emptyData,
  loadData,
  persistData,
  setPantryAmount,
  setPantryUseBy,
} from "./state";
import { ingredient, makeRecipe, tinyFoodDb } from "./testSupport";
import type { AppData, PantryItem } from "./types";
import { isUseSoon, splitUseSoon, useByText, useSoonFirst } from "./useBy";

const today = "2026-12-29";
const milk: PantryItem = { name: "milk", qty: 500, unit: "ml", useBy: "2026-12-30" };
const withPantry = (items: PantryItem[]): AppData => ({ ...emptyData(), pantry: { items, assumeBasics: true } });

describe("use-by dates", () => {
  it("puts what is due within 3 days, or past its date, in Use soon, the earliest first", () => {
    const item = (name: string, useBy?: string) => ({ name, ...(useBy ? { useBy } : {}) });
    const { soon, rest } = splitUseSoon(
      [item("rice"), item("ham", "2027-01-01"), item("cream", "2027-01-02"), milk, item("cod", "2026-12-27")],
      today,
    );
    expect(soon.map(({ name }) => name)).toEqual(["cod", "milk", "ham"]);
    expect(rest.map(({ name }) => name)).toEqual(["rice", "cream"]);
  });

  it("says the date in words, and when it has passed", () => {
    expect(useByText("2026-12-29", today)).toBe("Use by today");
    expect(useByText("2026-12-30", today)).toBe("Use by tomorrow");
    expect(useByText("2027-01-01", today)).toBe("Use by Fri, Jan 1");
    expect(useByText("2026-12-27", today)).toBe("Use-by date passed Sun, Dec 27");
  });

  it("never counts food past its date as food to cook with soon", () => {
    expect(isUseSoon({ name: "cod", useBy: "2026-12-28" }, today)).toBe(false);
    expect(isUseSoon(milk, today)).toBe(true);
    expect(isUseSoon({ name: "rice" }, today)).toBe(false);
  });

  it("sets and clears a food's date", () => {
    const data = setPantryUseBy(withPantry([{ name: "milk" }]), "milk", "2026-12-30");
    expect(data.pantry.items).toEqual([{ name: "milk", useBy: "2026-12-30" }]);
    expect(setPantryUseBy(data, "milk", null).pantry.items).toEqual([{ name: "milk" }]);
  });

  it("keeps the date when the amount changes: by hand, by adding it again, by cooking, or by buying more", () => {
    const data = withPantry([milk]);
    const dateOf = (items: PantryItem[]) => items[0]?.useBy;
    expect(dateOf(setPantryAmount(data, "milk", null).pantry.items)).toBe(milk.useBy);
    expect(dateOf(addPantryItems(data, [{ name: "Milk", qty: 1, unit: "l" }]).data.pantry.items)).toBe(milk.useBy);
    expect(dateOf(stockUp([milk], [{ name: "milk", qty: 1, unit: "l" }], null))).toBe(milk.useBy);
    const custard = makeRecipe("Custard", [ingredient("milk", 200, "ml")]);
    const cooked = applyPantryChanges(data, planUseUp(custard, 1, [milk], tinyFoodDb()).changes);
    expect(cooked.pantry.items).toEqual([{ ...milk, qty: 300 }]);
  });

  it("survives a reload, and older saves without dates still load", () => {
    const kept = new Map<string, string>();
    const storage = {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    };
    persistData(storage, withPantry([milk, { name: "rice" }]));
    expect(loadData(storage).pantry.items).toEqual([milk, { name: "rice" }]);
    persistData(storage, withPantry([{ name: "milk", useBy: "soon" }]));
    expect(loadData(storage).pantry.items).toEqual([{ name: "milk" }]);
  });

  it("puts recipes that use them first, says why, and leaves food past its date out of it", () => {
    const rice = makeRecipe("Rice", [ingredient("rice")]);
    const pudding = makeRecipe("Pudding", [ingredient("milk"), ingredient("rice"), ingredient("sugar")]);
    const pantry = [milk, { name: "rice" }];
    const ranked = rankByPantry([rice, pudding], pantry, { assumeBasics: true, query: "" });
    expect(ranked.map(({ recipe }) => recipe.title)).toEqual(["Rice", "Pudding"]);
    const first = useSoonFirst(ranked, pantry, today);
    expect(first.map(({ recipe }) => recipe.title)).toEqual(["Pudding", "Rice"]);
    expect(first[0]?.useSoon).toEqual([milk]);
    expect(useSoonFirst(ranked, pantry, "2026-12-31")).toEqual(ranked);
  });
});

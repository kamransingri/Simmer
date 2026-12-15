import { describe, expect, it } from "vitest";
import { addPantryItems, applyPantryChanges, emptyData, loadData, STORAGE_KEY } from "./state";

function fakeStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("pantry amounts", () => {
  it("keeps an amount with an item, and a repeat entry updates the amount but not the name", () => {
    const first = addPantryItems(emptyData(), [{ name: "chicken", qty: 500, unit: "g" }, { name: "garlic" }]);
    expect(first.data.pantry.items).toEqual([{ name: "chicken", qty: 500, unit: "g" }, { name: "garlic" }]);

    const again = addPantryItems(first.data, [{ name: "Chicken", qty: 2, unit: "kg" }]);
    expect(again.added).toBe(0);
    expect(again.updated).toBe(1);
    expect(again.data.pantry.items[0]).toEqual({ name: "chicken", qty: 2, unit: "kg" });
  });

  it("keeps the old amount when the repeat entry has none", () => {
    const first = addPantryItems(emptyData(), [{ name: "rice", qty: 1, unit: "kg" }]);
    const again = addPantryItems(first.data, [{ name: "RICE" }]);
    expect(again.added + again.updated).toBe(0);
    expect(again.data.pantry.items).toEqual([{ name: "rice", qty: 1, unit: "kg" }]);
  });

  it("applies what cooking changed: a new amount, or removing an item that was used up", () => {
    const data = addPantryItems(emptyData(), [
      { name: "rice", qty: 1, unit: "kg" },
      { name: "eggs", qty: 12, unit: "" },
      { name: "salt" },
    ]).data;
    const next = applyPantryChanges(data, [
      { name: "rice", after: { name: "rice", qty: 0.4, unit: "kg" } },
      { name: "eggs", after: null },
    ]);
    expect(next.pantry.items).toEqual([{ name: "rice", qty: 0.4, unit: "kg" }, { name: "salt" }]);
  });

  it("upgrades a save whose pantry items were plain text, and drops junk", () => {
    const storage = fakeStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 2,
        recipes: [],
        folders: [],
        log: [],
        pantry: {
          items: ["rice", { name: "eggs", qty: 12, unit: "" }, { name: "x", qty: -4 }, 7, null, { name: " " }],
          assumeBasics: true,
        },
      }),
    );
    expect(loadData(storage).pantry.items).toEqual([
      { name: "rice" },
      { name: "eggs", qty: 12, unit: "" },
      { name: "x" },
    ]);
  });
});

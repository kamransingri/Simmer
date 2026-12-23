import type { FoodDb } from "./nutrition";
import type { PantryItem } from "./types";

/** The kinds the pantry list is grouped into, in the order they are shown. */
export const PANTRY_KINDS = [
  "Meat and fish",
  "Produce",
  "Dairy and eggs",
  "Grains, pasta and bread",
  "Beans, nuts and seeds",
  "Spices, oils and sauces",
  "Other",
] as const;

export type PantryKind = (typeof PANTRY_KINDS)[number];

/** The USDA food groups behind each kind. A group not listed here (drinks, sweets, snacks) is "Other". */
const KIND_OF_GROUP: Readonly<Record<string, PantryKind>> = {
  "Poultry Products": "Meat and fish",
  "Beef Products": "Meat and fish",
  "Pork Products": "Meat and fish",
  "Lamb, Veal, and Game Products": "Meat and fish",
  "Sausages and Luncheon Meats": "Meat and fish",
  "Finfish and Shellfish Products": "Meat and fish",
  "Fruits and Fruit Juices": "Produce",
  "Vegetables and Vegetable Products": "Produce",
  "Dairy and Egg Products": "Dairy and eggs",
  "Cereal Grains and Pasta": "Grains, pasta and bread",
  "Baked Products": "Grains, pasta and bread",
  "Breakfast Cereals": "Grains, pasta and bread",
  "Legumes and Legume Products": "Beans, nuts and seeds",
  "Nut and Seed Products": "Beans, nuts and seeds",
  "Spices and Herbs": "Spices, oils and sauces",
  "Fats and Oils": "Spices, oils and sauces",
  "Soups, Sauces, and Gravies": "Spices, oils and sauces",
};

/**
 * General names that match no one food, because no single food gives their numbers (see `AMBIGUOUS_NAMES` in
 * `foodAliases.ts`), but whose kind is still clear: any fish is meat and fish.
 */
const KIND_OF_GENERAL_NAME: Readonly<Record<string, PantryKind>> = {
  fish: "Meat and fish",
  meat: "Meat and fish",
  nut: "Beans, nuts and seeds",
  nuts: "Beans, nuts and seeds",
  bean: "Beans, nuts and seeds",
  beans: "Beans, nuts and seeds",
  vegetable: "Produce",
  vegetables: "Produce",
  fruit: "Produce",
  squash: "Produce",
  cheese: "Dairy and eggs",
  herb: "Spices, oils and sauces",
  herbs: "Spices, oils and sauces",
  spice: "Spices, oils and sauces",
  spices: "Spices, oils and sauces",
  seasoning: "Spices, oils and sauces",
  stock: "Spices, oils and sauces",
  gravy: "Spices, oils and sauces",
};

/**
 * The kind of food a pantry item is, from the USDA food its name matches. A name that matches no food is sorted by its
 * last word when that is a general name ("fish", "frozen fish", "white fish"), and is "Other" otherwise.
 */
export function pantryKind(name: string, foods: FoodDb): PantryKind {
  const food = foods.match(name);
  if (food) return KIND_OF_GROUP[food.group] ?? "Other";
  const lastWord = name.trim().toLowerCase().split(/\s+/).at(-1) ?? "";
  return KIND_OF_GENERAL_NAME[lastWord] ?? "Other";
}

export interface PantryGroup<T extends PantryItem = PantryItem> {
  kind: PantryKind;
  /** The foods of this kind, A to Z. */
  items: T[];
}

/** The pantry in groups by kind, in the order of PANTRY_KINDS, leaving out kinds with nothing in them. */
export function groupPantry<T extends PantryItem>(items: readonly T[], foods: FoodDb): PantryGroup<T>[] {
  const byKind = new Map<PantryKind, T[]>();
  for (const item of items) {
    const kind = pantryKind(item.name, foods);
    byKind.set(kind, [...(byKind.get(kind) ?? []), item]);
  }
  return PANTRY_KINDS.flatMap((kind) => {
    const inKind = byKind.get(kind);
    if (!inKind) return [];
    return [{ kind, items: [...inKind].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" })) }];
  });
}

import { amountFromGrams, type FoodDb, gramsFor } from "./nutrition";
import { round } from "./text";
import type { PantryItem } from "./types";
import { inUnitSystem, type UnitSystem } from "./unitSystem";
import { formatQty, parseMeasure, UNIT_OPTIONS, UNITS, type Unit, unitLabel } from "./units";

const MAX_NAME_LENGTH = 60;
const MAX_QTY = 100000;

/** An amount as it reads in a kitchen: "500 g", "1 ½ cup", "12". */
export function formatQuantity(qty: number, unit: PantryItem["unit"] = ""): string {
  const metric = unit === "g" || unit === "kg" || unit === "ml" || unit === "l";
  // Two decimals below 10 so that 0.95 kg does not show as "1 kg" and hide a small change.
  const number = metric ? String(round(qty, qty >= 100 ? 0 : qty >= 10 ? 1 : 2)) : formatQty(qty);
  return [number, unit ? unitLabel(unit, qty) : ""].filter(Boolean).join(" ");
}

/** The amount on hand as text, in the given units (as kept, unless said), or "" when no amount is kept. */
export function formatStockAmount(item: PantryItem, system: UnitSystem = "original"): string {
  if (item.qty === undefined) return "";
  const shown = inUnitSystem(item.qty, item.unit ?? "", system);
  return formatQuantity(shown.qty, shown.unit);
}

/** The item the way it is typed to add it: "chicken 500 g", or just "chicken". */
export function formatStock(item: PantryItem): string {
  return [item.name, formatStockAmount(item)].filter(Boolean).join(" ");
}

/** The same food, ignoring capital letters and spacing, so "Chicken" and "chicken" are one item. */
export function stockKey(name: string): string {
  return name.toLowerCase().replace(/\s+/g, " ").trim();
}

const TRAILING_AMOUNT = /^(.*?\S)\s+((?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s*[a-zA-Z]*\.?)$/;

/**
 * Reads one thing typed into the pantry box. The amount may come after the name ("chicken 500 g",
 * "eggs 12") or before it ("500 g chicken", "2 eggs"), or be left out ("garlic").
 */
export function parsePantryEntry(text: string): PantryItem | null {
  const cleaned = text
    .replace(/^[\s•\-*]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;

  const trailing = TRAILING_AMOUNT.exec(cleaned);
  if (trailing) {
    const amount = parseMeasure(trailing[2] ?? "");
    if (amount.qty > 0 && amount.note === "" && amount.qty <= MAX_QTY) {
      return { name: (trailing[1] ?? "").slice(0, MAX_NAME_LENGTH), qty: amount.qty, unit: amount.unit };
    }
  }
  const leading = parseMeasure(cleaned);
  if (leading.qty > 0 && leading.qty <= MAX_QTY && leading.note) {
    return { name: leading.note.slice(0, MAX_NAME_LENGTH), qty: leading.qty, unit: leading.unit };
  }
  return { name: cleaned.slice(0, MAX_NAME_LENGTH) };
}

/** Splits "chicken 500 g, pasta; garlic" into separate pantry items, without blanks or repeats. */
export function splitPantryInput(text: string): PantryItem[] {
  const seen = new Set<string>();
  const items: PantryItem[] = [];
  for (const piece of text.split(/[,;\n]+/)) {
    const item = parsePantryEntry(piece);
    if (item && !seen.has(stockKey(item.name))) {
      seen.add(stockKey(item.name));
      items.push(item);
    }
  }
  return items;
}

/**
 * An amount typed into its own box, with the unit chosen beside it. Empty means no amount is kept, which is fine;
 * anything else must be a number above 0 (and not absurdly large) with a known unit.
 */
export function readAmount(amount: string, unit: string): { qty: number; unit: Unit } | null | { error: string } {
  const text = amount.trim();
  if (!text) return null;
  const qty = Number(text);
  if (!Number.isFinite(qty) || qty <= 0 || qty > MAX_QTY)
    return { error: "Enter an amount above 0, or leave it empty." };
  const known = UNIT_OPTIONS.find((option) => option === unit);
  if (known === undefined) return { error: "Pick a unit from the list." };
  return { qty, unit: known };
}

/**
 * The foods from an add form with a food box, an optional amount box and a unit menu. With an amount, the food box
 * holds one food. Without one, the food box is read the old way too, so "chicken 500 g" or "garlic, onion" still work.
 */
export function pantryEntriesFrom(food: string, amount: string, unit: string): PantryItem[] | { error: string } {
  const read = readAmount(amount, unit);
  if (read && "error" in read) return read;
  if (!read) return splitPantryInput(food);
  const name = parsePantryEntry(food)?.name;
  return name ? [{ name, qty: read.qty, unit: read.unit }] : [];
}

/** An amount of a food: how much, in which unit, and any words that say its size ("large"). */
type FoodAmount = { qty: number; unit: Unit; note?: string };

/**
 * Two amounts of one food added up, in the unit of the larger one: 1 kg and 250 g make 1.25 kg. Cups and grams are
 * added using what the food weighs in the nutrition data. Null when that isn't known, so no total is guessed.
 */
export function addAmounts(name: string, a: FoodAmount, b: FoodAmount, foods: FoodDb | null): FoodAmount | null {
  if (a.unit === b.unit) return { ...a, qty: a.qty + b.qty };
  const [unitA, unitB] = [UNITS[a.unit], UNITS[b.unit]];
  if (unitA.kind === unitB.kind && (unitA.kind === "weight" || unitA.kind === "volume")) {
    const [baseA, baseB] = [a.qty * unitA.factor, b.qty * unitB.factor];
    const larger = baseA >= baseB ? a : b;
    return { ...larger, qty: (baseA + baseB) / UNITS[larger.unit].factor };
  }
  const food = foods?.match(name);
  if (!food) return null;
  const [weightA, weightB] = [a, b].map((amount) => gramsFor({ note: "", ...amount, name }, food));
  if (!weightA || !weightB || weightA.estimated || weightB.estimated) return null;
  const larger = weightA.grams >= weightB.grams ? a : b;
  const qty = amountFromGrams({ note: "", ...larger, name }, food, weightA.grams + weightB.grams);
  return qty === null ? null : { ...larger, qty };
}

/** How many grams of the item are on hand, or null when no amount is kept or it cannot be converted. */
export function stockGrams(item: PantryItem, foods: FoodDb): number | null {
  if (item.qty === undefined || item.qty <= 0) return null;
  const food = foods.match(item.name);
  if (!food) return null;
  const known = UNITS[item.unit ?? ""];
  if (!known) return null;
  return gramsFor({ name: item.name, qty: item.qty, unit: item.unit ?? "", note: "" }, food)?.grams ?? null;
}

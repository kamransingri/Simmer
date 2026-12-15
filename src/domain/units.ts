export type UnitKind = "weight" | "volume" | "count" | "pinch";

/** `factor` converts one unit to grams (weight, pinch) or millilitres (volume). */
export const UNITS = {
  "": { kind: "count", factor: 1 },
  g: { kind: "weight", factor: 1 },
  kg: { kind: "weight", factor: 1000 },
  oz: { kind: "weight", factor: 28.3495 },
  lb: { kind: "weight", factor: 453.592 },
  tsp: { kind: "volume", factor: 4.92892 },
  tbsp: { kind: "volume", factor: 14.7868 },
  cup: { kind: "volume", factor: 236.588 },
  "fl oz": { kind: "volume", factor: 29.5735 },
  ml: { kind: "volume", factor: 1 },
  l: { kind: "volume", factor: 1000 },
  clove: { kind: "count", factor: 1 },
  slice: { kind: "count", factor: 1 },
  can: { kind: "count", factor: 1 },
  pinch: { kind: "pinch", factor: 0.36 },
} as const satisfies Record<string, { kind: UnitKind; factor: number }>;

export type Unit = keyof typeof UNITS;
export const UNIT_OPTIONS = Object.keys(UNITS) as Unit[];

const UNIT_ALIASES = new Map<string, Unit>([
  ["g", "g"],
  ["gr", "g"],
  ["gram", "g"],
  ["grams", "g"],
  ["kg", "kg"],
  ["kilo", "kg"],
  ["kilogram", "kg"],
  ["kilograms", "kg"],
  ["oz", "oz"],
  ["ounce", "oz"],
  ["ounces", "oz"],
  ["lb", "lb"],
  ["lbs", "lb"],
  ["pound", "lb"],
  ["pounds", "lb"],
  ["tsp", "tsp"],
  ["teaspoon", "tsp"],
  ["teaspoons", "tsp"],
  ["tbsp", "tbsp"],
  ["tbs", "tbsp"],
  ["tblsp", "tbsp"],
  ["tablespoon", "tbsp"],
  ["tablespoons", "tbsp"],
  ["cup", "cup"],
  ["cups", "cup"],
  ["ml", "ml"],
  ["millilitre", "ml"],
  ["millilitres", "ml"],
  ["milliliter", "ml"],
  ["milliliters", "ml"],
  ["l", "l"],
  ["litre", "l"],
  ["litres", "l"],
  ["liter", "l"],
  ["liters", "l"],
  ["clove", "clove"],
  ["cloves", "clove"],
  ["slice", "slice"],
  ["slices", "slice"],
  ["can", "can"],
  ["cans", "can"],
  ["tin", "can"],
  ["tins", "can"],
  ["pinch", "pinch"],
  ["pinches", "pinch"],
  ["dash", "pinch"],
]);

const FRACTION_TEXT: Record<string, string> = {
  "¼": "1/4",
  "½": "1/2",
  "¾": "3/4",
  "⅓": "1/3",
  "⅔": "2/3",
  "⅕": "1/5",
  "⅖": "2/5",
  "⅗": "3/5",
  "⅘": "4/5",
  "⅙": "1/6",
  "⅚": "5/6",
  "⅛": "1/8",
  "⅜": "3/8",
  "⅝": "5/8",
  "⅞": "7/8",
};

/** Writes fraction symbols as plain digits, so "1½ cups" becomes "1 1/2 cups" and "¼–1" becomes "1/4–1". */
export function asciiFractions(text: string): string {
  return text.replace(
    /(\d)?\s*([¼½¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/g,
    (_match, digit: string | undefined, symbol: string) =>
      `${digit ? `${digit} ` : ""}${FRACTION_TEXT[symbol] ?? symbol}`,
  );
}

/** Parses "1", "1.5", "1/2", "1 1/2", "1 and 1/2" or "½". Returns null when the text is not a number. */
export function parseNumber(text: string): number | null {
  const cleaned = asciiFractions(text.trim().replace(/\s+and\s+/i, " ")).trim();
  if (!cleaned) return null;
  let total = 0;
  for (const part of cleaned.split(/\s+/)) {
    if (part.includes("/")) {
      const [top, bottom] = part.split("/").map(Number);
      if (top === undefined || !bottom || Number.isNaN(top)) return null;
      total += top / bottom;
    } else {
      const value = Number(part);
      if (Number.isNaN(value)) return null;
      total += value;
    }
  }
  return total;
}

export interface ParsedMeasure {
  qty: number;
  unit: Unit;
  note: string;
}

const LEADING_NUMBER = /^\s*(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)(?:\s*-\s*\d+(?:\.\d+)?)?\s*(.*)$/;

/**
 * Turns free text such as "350g", "1/2 cup", "3 large" or "to taste" into a
 * quantity, a unit and a leftover note. Text with no leading number keeps qty 0
 * and is preserved whole in `note`.
 */
export function parseMeasure(text: string): ParsedMeasure {
  const trimmed = text.trim();
  const unitless = /^(pinch|dash)\b/i.exec(trimmed);
  if (unitless) return { qty: 1, unit: "pinch", note: "" };

  const match = LEADING_NUMBER.exec(asciiFractions(trimmed));
  if (!match) return { qty: 0, unit: "", note: trimmed };

  const qty = parseNumber(match[1] ?? "");
  if (qty === null || qty <= 0) return { qty: 0, unit: "", note: trimmed };

  const rest = (match[2] ?? "").trim();
  const word = /^([a-zA-Z]+)\.?\s*(.*)$/.exec(rest);
  const unit = word ? UNIT_ALIASES.get((word[1] ?? "").toLowerCase()) : undefined;
  if (unit && word) return { qty, unit, note: (word[2] ?? "").replace(/^\/.*$/, "").trim() };
  return { qty, unit: "", note: rest };
}

const FRACTIONS: [number, string][] = [
  [0, ""],
  [1 / 8, "⅛"],
  [1 / 4, "¼"],
  [1 / 3, "⅓"],
  [3 / 8, "⅜"],
  [1 / 2, "½"],
  [5 / 8, "⅝"],
  [2 / 3, "⅔"],
  [3 / 4, "¾"],
  [7 / 8, "⅞"],
  [1, ""],
];

/** Formats a quantity the way a recipe would: 0.5 -> "½", 2.25 -> "2 ¼", 350 -> "350". */
export function formatQty(qty: number): string {
  if (qty >= 20) return String(Math.round(qty));
  if (qty < 0.1) return String(Math.round(qty * 100) / 100);
  let whole = Math.floor(qty);
  const remainder = qty - whole;
  let best = FRACTIONS[0] as [number, string];
  for (const candidate of FRACTIONS) {
    if (Math.abs(remainder - candidate[0]) < Math.abs(remainder - best[0])) best = candidate;
  }
  if (Math.abs(remainder - best[0]) > 0.04) return String(Math.round(qty * 100) / 100);
  if (best[0] === 1) whole += 1;
  const symbol = best[0] === 1 ? "" : best[1];
  return `${whole || ""}${whole && symbol ? " " : ""}${symbol}`;
}

export function unitLabel(unit: Unit, qty: number): string {
  if (unit === "pinch") return qty > 1.01 ? "pinches" : "pinch";
  if (unit === "clove" || unit === "slice" || unit === "can") return qty > 1.01 ? `${unit}s` : unit;
  return unit;
}

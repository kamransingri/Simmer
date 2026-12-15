import type { Ingredient } from "./types";
import { asciiFractions, parseMeasure, parseNumber, UNITS, type Unit } from "./units";

const PACKAGE_WORDS =
  "cans?|tins?|packages?|packets?|jars?|tubs?|containers?|bottles?|cartons?|bags?|boxes|box|sticks?";
/** "1 (14.5 ounce) can tomatoes": a count, a size in brackets, then the package word. */
const PACKAGED = new RegExp(
  String.raw`^(\d+(?:\.\d+)?|\d+/\d+|\d+\s+\d+/\d+)\s*\(\s*(?:about\s+)?(\d+(?:\.\d+)?)\s*-?\s*(ounces?|oz\.?|pounds?|lbs?\.?|grams?|g|millilitres?|milliliters?|ml|fluid ounces?|fl\.? ?oz\.?)\s*\)\s*(?:${PACKAGE_WORDS})?\s*(.*)$`,
  "i",
);
const PACKAGE_UNIT_NAMES: Record<string, Unit> = {
  ounce: "oz",
  ounces: "oz",
  oz: "oz",
  pound: "lb",
  pounds: "lb",
  lb: "lb",
  lbs: "lb",
  gram: "g",
  grams: "g",
  g: "g",
  millilitre: "ml",
  millilitres: "ml",
  milliliter: "ml",
  milliliters: "ml",
  ml: "ml",
  "fluid ounce": "fl oz",
  "fluid ounces": "fl oz",
  "fl oz": "fl oz",
  floz: "fl oz",
};
const LEADING_PINCH = /^(?:a\s+)?(pinch|dash)(?:es)?\s+(?:of\s+)?(.*)$/i;
const RANGE = /^(\d+(?:\.\d+)?|\d+\/\d+|\d+\s+\d+\/\d+)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?|\d+\/\d+|\d+\s+\d+\/\d+)\s+/i;

function splitNameAndNote(rest: string): { name: string; note: string } {
  const text = rest.trim();
  // A leading bracket such as "(200 g) sugar" is a note, not part of the name.
  const bracket = /^\(([^)]*)\)\s*(.*)$/.exec(text);
  const body = bracket ? (bracket[2] ?? "") : text;
  const bracketNote = bracket ? (bracket[1] ?? "").trim() : "";
  const comma = body.indexOf(",");
  const name = (comma < 0 ? body : body.slice(0, comma)).trim().replace(/^of\s+/i, "");
  const afterComma = comma < 0 ? "" : body.slice(comma + 1).trim();
  return { name, note: [bracketNote, afterComma].filter(Boolean).join(", ") };
}

/**
 * Turns a line as written on a recipe site into an ingredient the app can compute with:
 * "1 1/2 cups all-purpose flour, sifted" -> 1.5 cup "all-purpose flour" note "sifted".
 * A line with no readable amount keeps qty 0, so nutrition lists it as not counted
 * instead of guessing.
 */
export function parseIngredientLine(line: string): Ingredient {
  // "400g/14oz flour": keep the first measure and drop the alternate one.
  const text = asciiFractions(line)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(\d[\d./ ]*[a-zA-Z]+)\s*\/\s*\d[\d.]*\s*[a-zA-Z]+\s+/, "$1 ");

  const packaged = PACKAGED.exec(text);
  if (packaged) {
    const count = parseNumber(packaged[1] ?? "") ?? 1;
    const size = Number(packaged[2]);
    const unit = PACKAGE_UNIT_NAMES[(packaged[3] ?? "").toLowerCase().replace(/\.$/, "").replace(/\s+/g, " ")];
    const { name, note } = splitNameAndNote(packaged[4] ?? "");
    if (unit && name)
      return {
        name,
        qty: count * size,
        unit,
        note: [`${count} package${count === 1 ? "" : "s"} of ${size} ${unit}`, note].filter(Boolean).join(", "),
      };
  }

  const pinch = LEADING_PINCH.exec(text);
  if (pinch) {
    const { name, note } = splitNameAndNote(pinch[2] ?? "");
    if (name) return { name, qty: 1, unit: "pinch", note };
  }

  const range = RANGE.exec(text);
  if (range) {
    const low = parseNumber(range[1] ?? "");
    const high = parseNumber(range[2] ?? "");
    if (low !== null && high !== null) {
      // Use the middle of the range and keep what the site wrote, so nothing is hidden.
      const parsed = parseMeasure(`${(low + high) / 2} ${text.slice(range[0].length)}`);
      const { name, note } = splitNameAndNote(parsed.note);
      return {
        name: name || text,
        qty: parsed.qty,
        unit: parsed.unit,
        note: [`${range[1]}-${range[2]} as written`, note].filter(Boolean).join(", "),
      };
    }
  }

  const parsed = parseMeasure(text);
  if (parsed.qty <= 0) {
    // No readable amount ("salt, to taste"): keep the words, leave the amount empty.
    const comma = text.indexOf(",");
    const name = (comma < 0 ? text : text.slice(0, comma)).replace(/\bto taste\b/i, "").trim() || text;
    return {
      name,
      qty: 0,
      unit: "",
      note: comma < 0 ? (/to taste/i.test(text) ? "to taste" : "") : text.slice(comma + 1).trim(),
    };
  }
  const { name, note } = splitNameAndNote(parsed.note);
  if (!name) return { name: text, qty: 0, unit: "", note: "" };
  return { name, qty: parsed.qty, unit: parsed.unit in UNITS ? parsed.unit : "", note };
}

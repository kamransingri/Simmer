import { FOOD_ALIASES } from "./foodAliases";
import { escapeHtml, trimPlural } from "./text";
import type { Ingredient } from "./types";
import { formatQty, parseNumber } from "./units";

const NUMBER = String.raw`\d+\s+and\s+\d+/\d+|\d+\s*[¼½¾⅓⅔⅛]|\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?|[¼½¾⅓⅔⅛]`;
const NUMBER_OR_RANGE = String.raw`(${NUMBER})(?:\s*(?:[-–]|\bto\b|\bor\b)\s*(${NUMBER}))?`;
// "⁄" and "∕" are look-alike fraction slashes; a number touching one is not read at all.
const NUMBER_PATTERN = new RegExp(String.raw`(?<![\d./⁄∕])${NUMBER_OR_RANGE}(?![⁄∕])`, "g");

const SIZE_WORD = "heaping|heaped|level|rounded|scant|generous|large|small|medium|big";
const UNIT_WORD =
  "g|gm|gr|grams?|kg|kilograms?|oz|ounces?|lbs?|pounds?|tsp|teaspoons?|tbsp|tbs|tblsp|tablespoons?|cups?|ml|millilitres?|milliliters?|l|litres?|liters?|cloves?|slices?|cans?|tins?|pinch(?:es)?";
/** After a number: optional spaces, optional size words ("heaping"), then a unit. */
const UNIT_AFTER_NUMBER = new RegExp(String.raw`^(\s*)((?:(?:${SIZE_WORD})\s+){0,2})(${UNIT_WORD})(?![a-z])`, "i");
const WORDS_AFTER_NUMBER = /^\s+([a-z]+)(?:\s+([a-z]+))?(?:\s+([a-z]+))?/i;
const PLURALIZABLE_UNIT =
  /^(cloves?|slices?|cans?|tins?|cups?|teaspoons?|tablespoons?|ounces?|pounds?|litres?|liters?)$/i;
const METRIC_UNITS = /^(g|gm|gr|grams?|kg|kilograms?|ml|millilitres?|milliliters?|l|litres?|liters?)$/i;

/**
 * A number followed by one of these is a time, size, temperature or part of a utensil,
 * never an amount of food, so it is left alone without any warning.
 */
const NOT_AN_AMOUNT_WORDS = new Set([
  "minute",
  "min",
  "second",
  "sec",
  "hour",
  "hr",
  "day",
  "week",
  "month",
  "year",
  "time",
  "degree",
  "grade",
  "celsius",
  "fahrenheit",
  "c",
  "f",
  "gas",
  "fan",
  "inch",
  "cm",
  "mm",
  "centimeter",
  "centimetre",
  "millimeter",
  "millimetre",
  "qt",
  "quart",
  "calorie",
  "kcal",
  "people",
  "person",
  "fork",
  "knife",
  "hand",
  "finger",
  "hole",
  "edge",
  "corner",
  "border",
]);
const FILLER_WORDS = new Set([
  "and",
  "or",
  "then",
  "until",
  "add",
  "the",
  "to",
  "for",
  "in",
  "on",
  "with",
  "a",
  "of",
  "by",
  "at",
  "about",
  "over",
]);
const LEADING_ADVERBS = new Set(["more", "additional", "extra", "further", "full"]);

/**
 * Steps like these describe amounts per item, per serving or per batch ("2 tbsp at a time",
 * "170g each", "1 cup for 4 servings"). Multiplying them would be wrong, so they are only flagged.
 */
const PER_ITEM_STEP =
  /\b(each|per|every|apiece|at a time|servings?|batch(?:es)?|calories|kcal|cholesterol)\b|\bfor\s+\d+\s*\)/i;
/** Verbs that hand out an amount to items one by one ("place 1/2 cup of filling on a wrapper"). */
const SHARING_VERB = /\b(place|spoon|fill|stuff|scoop|ladle|dollop|spread|shape|divide|share|brush)\b/i;
/** "2 tbsp balls", "1/3 cup portions": the amount belongs to each piece, not to the whole recipe. */
const PER_PIECE_NOUN_AFTER =
  /^\s+(?:of\s+)?(?:balls?|portions?|pieces?|patt(?:y|ies)|dollops?|scoops?|spoonfuls?|rounds?)\b/i;
/** "400ml ramekins", "a 2 litre pie dish": the amount is the size of a utensil, not food. */
const UTENSIL_NOUN_AFTER =
  /^\s+(?:[a-z-]+\s+)?(?:ramekins?|tins?|dish(?:es)?|pans?|bowls?|moulds?|molds?|pots?|jugs?|glass(?:es)?|trays?|jars?|bottles?|containers?|capacity)\b/i;
const ALTERNATE_MEASURE_AFTER = /^\s*(?:\/\s*\d|\(\s*(?:\d|[¼½¾⅓⅔⅛]))/;
const ALTERNATE_MEASURE_BEFORE = /[(/]\s*(?:about|approximately|approx\.?|around)?\s*$/i;
const NOT_AN_AMOUNT_BEFORE = /\b(step|steps|section|page|number|no)\.?\s*$|[£$€]\s*$|\d\s*[x×]\s*$|\sx\s*$/i;
const NOT_AN_AMOUNT_AFTER = /^\s*(?:°|%|[x×]\s*\d)/i;

/** True for "minute", "minutes", "inches" and the like. */
function isNotAnAmountWord(word: string): boolean {
  const lower = word.toLowerCase();
  return (
    NOT_AN_AMOUNT_WORDS.has(lower) ||
    NOT_AN_AMOUNT_WORDS.has(lower.replace(/s$/, "")) ||
    NOT_AN_AMOUNT_WORDS.has(trimPlural(lower))
  );
}

/** The main word of each common food ("oil" for "olive oil"), so "2 garlic cloves" counts as an amount of food. */
const COMMON_FOOD_STEMS = new Set(
  Object.keys(FOOD_ALIASES).map((name) => trimPlural(name.split(/[\s-]+/).pop() ?? name)),
);

/**
 * Word stems that tell us a number is an amount of food: the recipe's own
 * ingredient names, plus common foods in case a step mentions one the list lacks.
 */
function ingredientStems(ingredients: Ingredient[]): Set<string> {
  const stems = new Set<string>(COMMON_FOOD_STEMS);
  for (const ingredient of ingredients) {
    for (const word of ingredient.name.toLowerCase().match(/[a-z]{3,}/g) ?? []) {
      if (!FILLER_WORDS.has(word)) stems.add(trimPlural(word));
    }
  }
  return stems;
}

function scaledNumber(text: string, factor: number, metric: boolean): string {
  const value = parseNumber(text);
  if (value === null) return text;
  const scaled = value * factor;
  if (metric) return String(Math.round(scaled * (scaled >= 10 ? 1 : 10)) / (scaled >= 10 ? 1 : 10));
  return formatQty(scaled);
}

/** Matches the number of units to the scaled amount: one clove, two cloves. */
function matchPlural(unit: string, scaledQty: number): string {
  if (unit.toLowerCase().startsWith("pinch")) return unit.slice(0, 5) + (scaledQty > 1.01 ? "es" : "");
  if (!PLURALIZABLE_UNIT.test(unit)) return unit; // abbreviations like tbsp and g never change
  const base = unit.toLowerCase().endsWith("s") ? unit.slice(0, -1) : unit;
  return scaledQty > 1.01 ? `${base}s` : base;
}

const UNSURE_HINT = "Not changed: the app couldn't be sure this amount should scale. Check it.";

function unsureSpan(text: string): string {
  return `<span class="unsure-amt" title="${UNSURE_HINT}">${escapeHtml(text)}</span>`;
}

/**
 * Multiplies the amounts written inside a recipe step ("add 350g spaghetti",
 * "beat the 3 large eggs") by `factor` and returns HTML with each changed amount
 * wrapped in <mark>.
 *
 * It prefers leaving a number alone to getting it wrong. Times, temperatures,
 * sizes and step numbers are ignored. An amount that might be per item, per serving,
 * an alternate measurement or otherwise unclear is left as written and wrapped in an
 * "unsure-amt" span so the cook knows to check it.
 */
export function scaleStepHtml(step: string, factor: number, ingredients: Ingredient[]): string {
  if (Math.abs(factor - 1) < 0.001) return escapeHtml(step);
  const stems = ingredientStems(ingredients);
  const perItemStep = PER_ITEM_STEP.test(step);
  let output = "";
  let cursor = 0;

  for (const match of step.matchAll(NUMBER_PATTERN)) {
    const start = match.index ?? 0;
    if (start < cursor) continue;
    const end = start + match[0].length;
    const before = step.slice(0, start);
    const rest = step.slice(end);
    if (NOT_AN_AMOUNT_BEFORE.test(before) || NOT_AN_AMOUNT_AFTER.test(rest)) continue;
    if (start === 0 && /^\s+[A-Z]/.test(rest)) continue; // a list label such as "1 Prepare the pan"

    const unitMatch = UNIT_AFTER_NUMBER.exec(rest);
    let replacement: string | null = null;
    let consumed = 0;

    if (unitMatch) {
      const unit = unitMatch[3] as string;
      const metric = METRIC_UNITS.test(unit);
      const first = scaledNumber(match[1] as string, factor, metric);
      const second = match[2] ? scaledNumber(match[2], factor, metric) : null;
      const lastValue = parseNumber(match[2] ?? (match[1] as string)) ?? 1;
      replacement = `${second ? `${first}-${second}` : first}${unitMatch[1]}${unitMatch[2]}${matchPlural(unit, lastValue * factor)}`;
      consumed = unitMatch[0].length;
    } else {
      // "3 large eggs": an ingredient name within the next three words, with no filler words in between
      const words = (WORDS_AFTER_NUMBER.exec(rest) ?? []).slice(1).filter((word): word is string => Boolean(word));
      const firstWord = words[0] ?? "";
      const wordToJudge = LEADING_ADVERBS.has(firstWord.toLowerCase()) ? (words[1] ?? "") : firstWord;
      if (!wordToJudge || isNotAnAmountWord(wordToJudge) || FILLER_WORDS.has(firstWord.toLowerCase())) continue;
      const namesFood = words.some(
        (word, index) =>
          stems.has(trimPlural(word)) &&
          words.slice(0, index + 1).every((earlier) => !FILLER_WORDS.has(earlier.toLowerCase())),
      );
      if (namesFood) {
        const first = scaledNumber(match[1] as string, factor, false);
        replacement = match[2] ? `${first}-${scaledNumber(match[2], factor, false)}` : first;
      }
    }

    const looksLikeAmount = replacement !== null;
    const afterAmount = rest.slice(consumed);
    const isAlternateMeasure = ALTERNATE_MEASURE_BEFORE.test(before) || ALTERNATE_MEASURE_AFTER.test(afterAmount);
    const sentenceSoFar = before.slice(
      Math.max(before.lastIndexOf(". "), before.lastIndexOf("! "), before.lastIndexOf("? "), 0),
    );
    const isHandedOut =
      SHARING_VERB.test(sentenceSoFar) ||
      (consumed > 0 && (PER_PIECE_NOUN_AFTER.test(afterAmount) || UTENSIL_NOUN_AFTER.test(afterAmount)));
    if (!looksLikeAmount || perItemStep || isAlternateMeasure || isHandedOut) {
      // Might be an amount we can't safely change: leave it exactly as written and flag it.
      output += escapeHtml(before.slice(cursor)) + unsureSpan(step.slice(start, end + consumed));
      cursor = end + consumed;
      continue;
    }
    output += `${escapeHtml(before.slice(cursor))}<mark class="scaled-amt">${escapeHtml(replacement as string)}</mark>`;
    cursor = end + consumed;
  }
  return output + escapeHtml(step.slice(cursor));
}

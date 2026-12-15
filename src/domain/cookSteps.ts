import { DESCRIBING_WORDS } from "./foodAliases";
import { foodWords } from "./pantry";
import type { Ingredient } from "./types";

/** A time a step gives, which cook mode offers as a timer. */
export interface StepTimer {
  /** How long to time, in seconds: the shorter end when the step gives a range. */
  seconds: number;
  /** The longer end of a range ("30-35 minutes"), in seconds, or null for a single time. */
  upToSeconds: number | null;
  /** What the time is for, from the step's own words: "simmer the sauce". */
  label: string;
  /** The words of the time as written: "30-35 minutes". */
  text: string;
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  "forty-five": 45,
  fifty: 50,
  sixty: 60,
};
const FRACTIONS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };

// A number as steps write it: 20, 1.5, 1/2, 1 1/2, 1½, ½, a word ("ten"), or "half an".
const NUMBER = String.raw`(?:\d+(?:\.\d+)?(?:\s+\d+\/\d+|\s*[½¼¾⅓⅔])?|\d+\/\d+|[½¼¾⅓⅔]|half\s+an?|forty-five|${Object.keys(
  NUMBER_WORDS,
)
  .filter((word) => word !== "forty-five")
  .join("|")})`;
const UNIT = "(hours?|hrs?|minutes?|mins?|seconds?|secs?)";
const TIME = new RegExp(
  String.raw`(?<![\w.\/])(${NUMBER})(?:\s*(?:-|–|—|to|or)\s*(${NUMBER}))?\s*${UNIT}\b(?:,?\s*(?:and\s+)?(${NUMBER})\s*(minutes?|mins?)\b)?`,
  "gi",
);

function numberValue(text: string): number | null {
  const words = text.toLowerCase().trim();
  if (/^half\s+an?$/.test(words)) return 0.5;
  if (words in NUMBER_WORDS) return NUMBER_WORDS[words] ?? null;
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(words);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fraction = /^(\d+)\/(\d+)$/.exec(words);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]);
  const withSymbol = /^(\d*)\s*([½¼¾⅓⅔])$/.exec(words);
  if (withSymbol) return Number(withSymbol[1] || 0) + (FRACTIONS[withSymbol[2] ?? ""] ?? 0);
  const plain = Number(words);
  return Number.isFinite(plain) ? plain : null;
}

function unitSeconds(unit: string): number {
  const lower = unit.toLowerCase();
  if (lower.startsWith("h")) return 3600;
  if (lower.startsWith("m")) return 60;
  return 1;
}

// Words that tie the time to its action but say nothing about what is being done ("simmer *for about* 20 minutes").
const LINKING_WORDS =
  /\b(?:for|about|around|approximately|approx\.?|roughly|another|a\s+further|further|or\s+until|until|in|after|within|over|up\s+to|at\s+least|a\s+total\s+of|or)\s*$/i;
const CLAUSE_MARKS = [".", ";", ",", " and ", " then ", ":"];

/** Where the clause holding position `at` starts: just after the last comma, "and", "then" or the like before it. */
function clauseStartBefore(step: string, at: number): number {
  return Math.max(
    0,
    ...CLAUSE_MARKS.map((mark) => {
      const found = step.lastIndexOf(mark, at - 1);
      return found < 0 ? 0 : found + mark.length;
    }),
  );
}

/** The words of a piece of a step that say what is being done: no brackets, linking words or loose "or". */
function actionWords(text: string): string[] {
  let cleaned = text.replace(/\([^)]*\)?/g, " ").trim();
  for (let previous = ""; previous !== cleaned; ) {
    previous = cleaned;
    cleaned = cleaned
      .replace(LINKING_WORDS, "")
      .replace(/^(?:or|and|then)\b\s*/i, "")
      .trim();
  }
  return cleaned.split(/\s+/).filter(Boolean);
}

/**
 * What a time is for: the words of its own part of the step, before the time ("Add the rice and cook for 15
 * minutes" gives "cook"), at most eight words. When that part has none ("cook until soft, about 3 minutes"), the part
 * before it in the same sentence is used; then the words after the time; then the start of the sentence.
 */
function labelFor(step: string, start: number, end: number): string {
  const clauseStart = clauseStartBefore(step, start);
  let words = actionWords(step.slice(clauseStart, start));
  const sentenceStart = step.lastIndexOf(".", start - 1) + 1;
  if (!words.length && clauseStart > sentenceStart) {
    const markLength =
      CLAUSE_MARKS.find((mark) => step.slice(clauseStart - mark.length, clauseStart) === mark)?.length ?? 1;
    const previousEnd = clauseStart - markLength;
    words = actionWords(step.slice(Math.max(clauseStartBefore(step, previousEnd), sentenceStart), previousEnd));
  }
  if (!words.length) {
    const after = step.slice(end).replace(/^[\s,]*(?:or\s+until\s+|until\s+)?/i, "");
    const clauseEnd = after.search(/[.;,]/);
    words = actionWords(after.slice(0, clauseEnd < 0 ? undefined : clauseEnd));
  }
  if (!words.length) words = actionWords(step.slice(sentenceStart, start)).slice(0, 8);
  const label = words
    .slice(-8)
    .join(" ")
    .replace(/[,:;.!]+$/, "");
  return label.charAt(0).toLowerCase() + label.slice(1);
}

/**
 * The times a step gives, to offer as timers: "simmer for 20 minutes", "bake 30-35 minutes" (timed at 30, up to 35),
 * "1 hour 15 minutes", "half an hour". Times the step does not give exactly ("a few minutes", "until golden") are left
 * out rather than guessed, and so is "every 5 minutes", which is a reminder to repeat, not a time to wait.
 */
export function stepTimers(step: string): StepTimer[] {
  const timers: StepTimer[] = [];
  for (const match of step.matchAll(TIME)) {
    const [text, from = "", to, unit = "", extra, extraUnit] = match;
    const start = match.index ?? 0;
    if (/\bevery\s*$/i.test(step.slice(0, start))) continue;
    // "a second time" means again, not one second.
    if (/^an?$/i.test(from.trim()) && /^sec/i.test(unit)) continue;
    const perUnit = unitSeconds(unit);
    const low = numberValue(from);
    const high = to === undefined ? null : numberValue(to);
    if (low === null || low <= 0 || (to !== undefined && (high === null || high <= low))) continue;
    const added = extra === undefined ? 0 : (numberValue(extra) ?? 0) * unitSeconds(extraUnit ?? "m");
    timers.push({
      seconds: Math.round(low * perUnit + added),
      upToSeconds: high === null ? null : Math.round(high * perUnit + added),
      label: labelFor(step, start, start + text.length),
      text: text.trim(),
    });
  }
  return timers;
}

/** "20 minutes", "1 hour 15 minutes", "45 seconds": a length of time as people say it. */
export function durationText(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const part = (count: number, unit: string) => (count ? `${count} ${unit}${count === 1 ? "" : "s"}` : "");
  return [part(hours, "hour"), part(minutes, "minute"), part(rest, "second")].filter(Boolean).join(" ") || "0 seconds";
}

/** A countdown: "14:32", or "1:05:09" for an hour or more. */
export function countdownText(seconds: number): string {
  const left = Math.max(0, Math.ceil(seconds));
  const hours = Math.floor(left / 3600);
  const minutes = Math.floor((left % 3600) / 60);
  const rest = String(left % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

const DESCRIBING = new Set(DESCRIBING_WORDS.flatMap((words) => foodWords(words)));

/** Where `part` appears as a run of words in `words`, or -1. */
function runAt(words: readonly string[], part: readonly string[]): number {
  if (!part.length) return -1;
  for (let at = 0; at + part.length <= words.length; at++) {
    if (part.every((word, offset) => words[at + offset] === word)) return at;
  }
  return -1;
}

/**
 * The ingredients a step mentions, so cook mode can show their amounts beside it. An ingredient whose whole name
 * appears ("olive oil") counts first, and its words are then used up, so "olive oil" does not also bring in black
 * olives. After that, an ingredient counts when one of its food words appears in the step ("Heat the oil" uses
 * "olive oil"), but not a describing word like "fresh" or "large", and not a word that is another ingredient's main
 * word ("olives" means the black olives, not the olive oil).
 */
export function ingredientsInStep(step: string, ingredients: readonly Ingredient[]): Ingredient[] {
  const mainWord = (ingredient: Ingredient) => foodWords(ingredient.name).at(-1);
  const words: (string | null)[] = step.split(/[^A-Za-z]+/).flatMap((word) => foodWords(word));
  const found = new Set<Ingredient>();
  const longestFirst = [...ingredients].sort((a, b) => foodWords(b.name).length - foodWords(a.name).length);
  for (const ingredient of longestFirst) {
    const name = foodWords(ingredient.name);
    const at = runAt(words as string[], name);
    if (name.length > 1 && at >= 0) {
      found.add(ingredient);
      words.fill(null, at, at + name.length);
    }
  }
  const left = new Set(words.filter((word): word is string => word !== null));
  for (const ingredient of ingredients) {
    const othersMainWords = new Set(ingredients.filter((other) => other !== ingredient).map(mainWord));
    const counts = (word: string) =>
      left.has(word) && !DESCRIBING.has(word) && (word === mainWord(ingredient) || !othersMainWords.has(word));
    if (foodWords(ingredient.name).some(counts)) found.add(ingredient);
  }
  return ingredients.filter((ingredient) => found.has(ingredient));
}

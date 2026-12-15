import { coursesFromLabels, dietsFromLabels } from "./courses";
import { cuisineFromCategory, cuisineName } from "./cuisines";
import { parseIngredientLine } from "./ingredientLine";
import { cleanSteps } from "./steps";
import type { Course, Diet, Ingredient } from "./types";

/** A recipe read from a Wikibooks page, before it gets an id and the rest of what the app keeps. */
export interface WikiRecipe {
  title: string;
  /** Null when the page does not say, so the app never shows a guessed number. */
  servings: number | null;
  category: string;
  /** The cuisine the page names, or null when it names none. */
  cuisine: string | null;
  courses: Course[];
  /** Diets the page says the recipe fits ("Vegan recipes"). */
  statedDiets: Diet[];
  ingredients: Ingredient[];
  steps: string[];
}

const MAX_INGREDIENTS = 60;
const MAX_STEPS = 60;
const MAX_INGREDIENT_LINE_LENGTH = 140;
const MAX_NAME_LENGTH = 70;
const MAX_CATEGORY_LENGTH = 30;

const ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
  deg: "°",
  ndash: "–",
  mdash: "—",
  frac12: "½",
  frac13: "⅓",
  frac14: "¼",
  frac15: "⅕",
  frac16: "⅙",
  frac18: "⅛",
  frac23: "⅔",
  frac34: "¾",
  frac38: "⅜",
  frac58: "⅝",
  frac78: "⅞",
};

/**
 * Removes the wiki markup that can span several lines: comments, footnotes, templates and tags.
 * `{{frac|1|2}}` is kept as the fraction it shows.
 */
function stripBlockMarkup(text: string): string {
  let result = text
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[^>]*\/>/gi, "")
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/\{\{\s*frac\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\}\}/gi, "$1 $2/$3")
    .replace(/\{\{\s*frac\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\}\}/gi, "$1/$2");
  // Templates can contain other templates, so the innermost ones are removed first.
  for (let previous = ""; previous !== result; ) {
    previous = result;
    result = result.replace(/\{\{[^{}]*\}\}/g, "");
  }
  return result.replace(/<br\s*\/?>/gi, " ").replace(/<\/?[a-zA-Z][^>]*>/g, "");
}

/** Removes the markup that sits inside one line: links, bold and italics, entities. */
function stripLineMarkup(line: string): string {
  return line
    .replace(/\[\[(?:File|Image|Category):[^\]]*\]\]/gi, "")
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2")
    .replace(/\[\[([^\]]*)\]\]/g, (_link, target: string) => target.replace(/^.*:/, ""))
    .replace(/\[(?:https?:)?\/\/\S+\s+([^\]]+)\]/g, "$1")
    .replace(/\[(?:https?:)?\/\/[^\]\s]+\]/g, "")
    .replace(/'{2,5}/g, "")
    .replace(/&#(\d+);/g, (_entity, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&([a-z0-9]+);/gi, (entity, name: string) => ENTITIES[name.toLowerCase()] ?? entity)
    .replace(/\s+/g, " ")
    .trim();
}

/** Text with the wiki markup taken out, on one line. */
export function plainText(wikitext: string): string {
  return stripLineMarkup(stripBlockMarkup(wikitext));
}

/** The pieces of a page between its `== headings ==`; a section runs until a heading of the same or higher level. */
interface Section {
  heading: string;
  body: string[];
}

function sectionsOf(lines: string[]): Section[] {
  const headings = lines.flatMap((line, index) => {
    const match = /^(={2,6})\s*(.+?)\s*\1\s*$/.exec(line);
    return match ? [{ index, level: (match[1] ?? "").length, heading: stripLineMarkup(match[2] ?? "") }] : [];
  });
  return headings.map((current, position) => {
    const end = headings.slice(position + 1).find((next) => next.level <= current.level)?.index ?? lines.length;
    return { heading: current.heading, body: lines.slice(current.index + 1, end) };
  });
}

/** "Makes 12", "4-6 servings", "Serves 4" and plain "4" are read; "1 loaf" or "a crowd" are not guessed at. */
export function servingsFrom(text: string): number | null {
  const match =
    /^(?:serves|feeds|makes)?\s*(\d{1,3})\s*(?:[-–]\s*(\d{1,3}))?\s*(?:servings?|people|persons?|portions?)?$/i.exec(
      plainText(text),
    );
  if (!match) return null;
  const low = Number(match[1]);
  const high = match[2] ? Number(match[2]) : low;
  const servings = Math.round((low + high) / 2);
  return servings >= 1 && servings <= 100 ? servings : null;
}

/** The `{{Recipe summary}}` box at the top of a page (also written `{{recipesummary}}`): its category and servings. */
function readSummary(wikitext: string): { category: string; servings: number | null } {
  const start = wikitext.search(/\{\{\s*recipe[ _]?summary/i);
  if (start < 0) return { category: "", servings: null };
  let depth = 0;
  let end = start;
  for (; end < wikitext.length; end++) {
    if (wikitext.startsWith("{{", end)) {
      depth += 1;
      end += 1;
    } else if (wikitext.startsWith("}}", end)) {
      depth -= 1;
      end += 1;
      if (depth === 0) break;
    }
  }
  const inner = wikitext.slice(start + 2, end - 1).replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2");
  const fields = new Map<string, string>();
  // Newer pages name their fields ("servings = 4"); older ones list them in order: category, servings, time.
  // Unnamed pieces after the first named field are left over from a picture's settings ("thumb", "300px").
  const parts = inner.split("|").slice(1);
  const named = parts.map((part) => /^\s*([a-z]+)\s*=([\s\S]*)$/i.exec(part));
  const firstNamed = named.findIndex(Boolean);
  const unnamed = firstNamed < 0 ? parts : parts.slice(0, firstNamed);
  ["category", "servings", "time", "difficulty"].forEach((field, index) => {
    const part = unnamed[index];
    if (part !== undefined) fields.set(field, part);
  });
  for (const match of named) if (match) fields.set((match[1] ?? "").toLowerCase(), match[2] ?? "");
  // "Bread recipes" and "Recipes for dessert" both become a plain "Bread" or "Dessert"; text that is not a short
  // label (a stray "Yield:5 pints") is dropped.
  const category = plainText(fields.get("category") ?? "")
    .replace(/\p{Cf}/gu, "")
    .replace(/^recipes?\s+for\s+/i, "")
    .replace(/\s+recipes?$/i, "")
    .trim();
  const isLabel = category.length > 0 && category.length <= MAX_CATEGORY_LENGTH && !/[\d:]/.test(category);
  return {
    category: isLabel ? category.charAt(0).toUpperCase() + category.slice(1) : "",
    servings: servingsFrom(fields.get("servings") ?? ""),
  };
}

/**
 * What the page files itself under: the links on its `{{recipe}}` line at the top ("Cuisine of India",
 * "Vegan cuisine", "Dessert") and its `[[Category:...]]` tags. Links in the body text are left out, because they
 * mention other dishes and cuisines as often as this one.
 */
function pageLabels(wikitext: string): { links: string[]; categories: string[] } {
  const topLine = wikitext.split(/\r?\n/).find((line) => /\{\{\s*recipe\s*\}\}/i.test(line)) ?? "";
  const links = [...topLine.matchAll(/\[\[\s*Cookbook:([^|\]]+)/gi)].map((match) => (match[1] ?? "").trim());
  const categories = [...wikitext.matchAll(/\[\[\s*Category:([^|\]]+)/gi)].map((match) => (match[1] ?? "").trim());
  return { links, categories };
}

/** The first cuisine the page names: a "Cuisine of X" or "X cuisine" link at the top, else a "Thai recipes" tag. */
function cuisineOfPage(links: string[], categories: string[]): string | null {
  for (const link of links) {
    const cuisine = /^cuisines? of |\bcuisines?$/i.test(link.replace(/_/g, " ")) ? cuisineName(link) : null;
    if (cuisine) return cuisine;
  }
  for (const category of categories) {
    const cuisine = cuisineFromCategory(category);
    if (cuisine) return cuisine;
  }
  return null;
}

/**
 * "½ a cup of flour" reads as "½ cup flour": the "a" between an amount and its unit is dropped, and so is a hedge
 * such as "about" in front of the amount. Commas inside brackets are changed to semicolons so that
 * "mustard (a green one, if you can)" stays whole.
 */
function tidyMeasureWords(line: string): string {
  return line
    .replace(/^(?:about|approx\.?|approximately|around|roughly|circa|ca\.|~)\s*(?=[\d¼½¾⅓⅔⅛⅜⅝⅞])/i, "")
    .replace(/^(\S+)\s+(?:a|an)\s+(?=[a-z])/i, "$1 ")
    .replace(/\([^)]*\)/g, (aside) => aside.replace(/,/g, ";"));
}

/**
 * Brackets in the name ("Bananas (the riper the better)") and explanations after a colon belong in the note,
 * which is where the app shows asides, so that names read the same way on every recipe.
 */
function moveAsidesToNote(ingredient: Ingredient): Ingredient {
  const asides: string[] = [];
  const withoutBrackets = ingredient.name
    .replace(/\s*\(([^)]*)\)/g, (_aside, text: string) => {
      asides.push(text.trim());
      return "";
    })
    .trim();
  const colon = withoutBrackets.indexOf(": ");
  const name = colon > 0 ? withoutBrackets.slice(0, colon).trim() : withoutBrackets;
  if (colon > 0) asides.push(withoutBrackets.slice(colon + 2).trim());
  if (!asides.length || !name) return ingredient;
  return { ...ingredient, name, note: [...asides, ingredient.note].filter(Boolean).join(", ") };
}

const MEASURE_IN_NAME =
  /\d\s*(?:\/\s*\d+\s*)?(?:cups?|tbsp|tsp|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml|l|litres?|liters?)\b/i;

/**
 * True when the name reads like a food. A name that starts with a number or a sign, or holds an amount of its
 * own ("chicken broth or 1/2 litre of water"), means the line was not read correctly.
 */
function hasReadableName(ingredient: Ingredient): boolean {
  const { name } = ingredient;
  return (
    /^(?:\d+%\s*)?\p{L}/u.test(name) &&
    /\p{L}{3}/u.test(name) &&
    name.length <= MAX_NAME_LENGTH &&
    !MEASURE_IN_NAME.test(name) &&
    !/^(?:or|plus|about|approx)\b/i.test(name)
  );
}

function ingredientsFromBullets(body: string[]): string[] {
  const lines: string[] = [];
  for (const raw of body) {
    if (!/^\*/.test(raw)) continue;
    // A line that is only bold text, such as "* '''For the sauce'''", names a group instead of an ingredient.
    if (/^\*+\s*'''[^']+'''\s*:?\s*$/.test(raw)) continue;
    // Some lists put a dash in front of every item ("* – Palm oil"); it is decoration, not part of the name.
    const text = stripLineMarkup(raw.replace(/^\*+\s*/, "")).replace(/^[–—•·-]\s*/, "");
    if (!text || text.endsWith(":") || text.length > MAX_INGREDIENT_LINE_LENGTH) continue;
    lines.push(tidyMeasureWords(text));
  }
  return lines;
}

/** Links are replaced by their text first, because a link such as [[Cookbook:Cup|cup]] contains the cell divider. */
function withoutLinks(line: string): string {
  return line.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2");
}

/** The cells of one table line: "| a || b" has two; a cell may start with display settings ("style=x | text"). */
function cellsOf(line: string): string[] {
  const cells = withoutLinks(line)
    .slice(1)
    .split(/\|\||!!/);
  return cells.map((cell) => stripLineMarkup(cell.includes("|") ? (cell.split("|").pop() ?? "") : cell));
}

/** A table with a column for the ingredient and columns for the amount (Count, Volume or Weight). */
function ingredientsFromTable(body: string[]): string[] {
  const rows: { header: boolean; cells: string[] }[] = [];
  let current: { header: boolean; cells: string[] } | null = null;
  for (const line of body) {
    if (/^\|-/.test(line) || /^\{\|/.test(line) || /^\|\}/.test(line)) {
      current = null;
    } else if (/^[|!]/.test(line) && !/^\|\+/.test(line)) {
      if (!current) {
        current = { header: line.startsWith("!"), cells: [] };
        rows.push(current);
      }
      current.cells.push(...cellsOf(line));
    }
  }
  const headerRow = rows.find((row) => row.header) ?? rows[0];
  if (!headerRow) return [];
  const column = (pattern: RegExp) => headerRow.cells.findIndex((cell) => pattern.test(cell));
  const nameColumn = Math.max(column(/ingredient/i), 0);
  const amountColumns = [column(/count|number|qty|quantity|amount/i), column(/volume/i), column(/weight|mass/i)].filter(
    (index) => index >= 0 && index !== nameColumn,
  );
  if (!amountColumns.length) return [];

  const lines: string[] = [];
  for (const row of rows) {
    if (row === headerRow || row.header) continue;
    const name = row.cells[nameColumn] ?? "";
    // A row with a single cell is a group heading such as "Sauce"; the totals row is not an ingredient.
    if (!name || /^total\b/i.test(name) || row.cells.length < 2) continue;
    // A lone dash or "n/a" in a cell means there is no value there, not an amount.
    const amount = amountColumns
      .map((index) => (row.cells[index] ?? "").replace(/\s*\b(?:ea|each)\b\.?$/i, "").trim())
      .find((cell) => cell && !/^(?:[-–—]+|n\/?a)$/i.test(cell));
    lines.push(tidyMeasureWords(amount ? `${amount} ${name}` : name));
  }
  return lines;
}

function stepsFrom(body: string[]): string[] {
  const numbered = body.filter((line) => /^#/.test(line));
  const bullets = body.filter((line) => /^\*/.test(line));
  const paragraphs = body.filter((line) => line.trim() && !/^[=#*:;{|!]/.test(line));
  const chosen = numbered.length ? numbered : bullets.length ? bullets : paragraphs;
  const lines = chosen
    .map((line) => stripLineMarkup(line.replace(/^[#*:]+\s*/, "")))
    .filter((line) => /\p{L}/u.test(line));
  return cleanSteps(lines);
}

/**
 * Reads a recipe from the text of a Wikibooks Cookbook page, or returns null when the page is not a recipe
 * the app can show completely: no ingredients, no steps, or a page that only points to other recipes.
 * Anything it cannot read confidently is left out instead of guessed.
 */
export function wikitextToRecipe(pageTitle: string, wikitext: string): WikiRecipe | null {
  if (/^\s*#redirect/i.test(wikitext)) return null;
  const summary = readSummary(wikitext);
  const lines = stripBlockMarkup(wikitext).split(/\r?\n/);
  const sections = sectionsOf(lines);
  const ingredientSection = sections.find((section) => /^ingredients?\b/i.test(section.heading));
  const stepsSection = sections.find((section) =>
    /^(procedure|directions?|instructions?|method|preparation|steps?)\b/i.test(section.heading),
  );
  if (!ingredientSection || !stepsSection) return null;

  const ingredientLines = [
    ...ingredientsFromBullets(ingredientSection.body),
    ...ingredientsFromTable(ingredientSection.body),
  ];
  const ingredients = ingredientLines.map((line) => moveAsidesToNote(parseIngredientLine(line)));
  const steps = stepsFrom(stepsSection.body);
  if (!ingredients.length || !steps.length) return null;
  // A recipe with an ingredient that could not be read would be missing something, so it is left out.
  if (!ingredients.every(hasReadableName)) return null;
  if (ingredients.length > MAX_INGREDIENTS || steps.length > MAX_STEPS) return null;

  const { links, categories } = pageLabels(wikitext);
  const labels = [summary.category, ...categories, ...links];
  return {
    title: pageTitle.replace(/^Cookbook:/i, "").trim(),
    servings: summary.servings,
    category: summary.category,
    cuisine: cuisineOfPage(links, [...categories, summary.category]),
    courses: coursesFromLabels(labels),
    statedDiets: dietsFromLabels(labels),
    ingredients,
    steps,
  };
}

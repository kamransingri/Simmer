/**
 * Rules for finding a free photo of a dish: which Wikipedia articles to look for, whether an article is about
 * food, and which Wikimedia Commons photos may be shown (a free license, a real photo, with an author to credit).
 */

/** The photo chosen for a recipe, as kept in the recipe data. */
export interface DishPhoto {
  /** The file name on Wikimedia Commons, such as "Jollof Rice with Stew.jpg". */
  file: string;
  /** Who took it. */
  by: string;
  /** The license, such as "CC BY-SA 4.0". */
  license: string;
  /** The width of the original picture, so a smaller size is asked for when the original is small. */
  width: number;
  /** Set when the photo comes from a Wikipedia article about the dish, not from the recipe's own page. */
  article?: string;
}

const SIZE_FOR_CARD = 500;
const SIZE_FOR_PAGE = 960;
const MIN_WIDTH = 400;
const MIN_HEIGHT = 300;
const MAX_AUTHOR_LENGTH = 80;

// --- the photo a recipe page names itself --------------------------------------------------------------

/** File names that are pictures of something other than the dish. */
const NOT_A_DISH_PHOTO =
  /logo|icon|flag|\bmap\b|symbol|stub|question|nuvola|commons-|wikibooks|button|diagram|chart|emblem|banner/i;

/**
 * The first photo a Wikibooks recipe page names, from its summary box or from a [[File:...]] link.
 * Only JPEG and PNG pictures count; icons, flags and the like are skipped.
 */
export function imageFileFromWikitext(wikitext: string): string | null {
  const names: string[] = [];
  const field = /\|\s*image\s*=\s*([^\n|}]+)/i.exec(wikitext);
  if (field?.[1]) names.push(field[1]);
  for (const link of wikitext.matchAll(/\[\[\s*(?:File|Image)\s*:\s*([^\]|]+)/gi)) names.push(link[1] ?? "");
  for (const raw of names) {
    // The summary box may hold a plain file name or a whole link, "[[Image:Name.jpg|thumb]]".
    const name = raw
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/^\s*\[*\s*(?:File|Image)\s*:/i, "")
      .replace(/\]+\s*$/, "")
      .replaceAll("_", " ")
      .trim();
    if (/\.(?:jpe?g|png)$/i.test(name) && !NOT_A_DISH_PHOTO.test(name)) return name;
  }
  return null;
}

// --- the Wikipedia article about the dish --------------------------------------------------------------

const ROMAN_NUMERAL_AT_END = /\s+(?:i{1,3}|iv|v|vi{1,3}|ix|x)$/i;
const MAX_TITLE_WORDS = 6;
const MAX_PHRASES = 3;
const CONNECTING_WORDS = new Set([
  "a",
  "an",
  "and",
  "the",
  "of",
  "with",
  "in",
  "on",
  "for",
  "to",
  "au",
  "de",
  "du",
  "la",
  "le",
  "al",
  "con",
  "y",
  "el",
]);

/** Words that join a dish to what goes with it: "Chicken with Rice", "Steak and Mushrooms". */
const JOINING_WORDS = new Set(["with", "and", "in", "on", "over", "for", "from", "&", "n", "plus"]);

/** Articles that are lists or about a plant or animal rather than a dish, so their picture would mislead. */
const NOT_A_DISH_ARTICLE =
  /^(?:lists?|outline|index) of |\((?:plant|animal|genus|species|biology|botany|fish|bird)\)$/i;

/** True when an article's title does not show it to be a list or a plant or animal page. */
export function isUsableArticleTitle(title: string): boolean {
  return !NOT_A_DISH_ARTICLE.test(title);
}

/** Words that do not tell one dish from another when comparing an article's title with a recipe's. */
const IGNORED_TITLE_WORDS = new Set(["a", "an", "the", "of", "and", "as", "food", "with", "in", "on", "for", "to"]);

/** The meaningful words of a title: no brackets, accents, small words or plural endings ("Pork Chops" -> pork, chop). */
function titleWords(title: string): string[] {
  return title
    .replace(/\([^)]*\)/g, " ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !IGNORED_TITLE_WORDS.has(word))
    .map((word) => word.replace(/(?<=[^s])s$/, ""));
}

/**
 * True when a Wikipedia article is about this dish and not a different one. Every word of the article's title must be in
 * the recipe's title, and the article must end in the dish's own main word: "Fried rice" fits "Barbecue Fried Rice", but
 * "Cauliflower" does not fit "Cauliflower Rice", "S'more" does not fit "Smore (Beef Stew)", and "Fanta cake" does not fit
 * "Cola Cake". For a dish served with something ("Rice with Ground Turkey"), the main word is the one before "with".
 */
export function articleFitsRecipe(articleTitle: string, recipeTitle: string): boolean {
  const article = titleWords(articleTitle);
  const recipe = titleWords(
    recipeTitle
      .replace(/\brecipe\b/gi, " ")
      .replace(ROMAN_NUMERAL_AT_END, "")
      .replace(/\s+\d+$/, ""),
  );
  const wordsOfRecipeTitle = recipeTitle.replace(/\([^)]*\)/g, " ").split(/\s+/);
  const joined = wordsOfRecipeTitle.findIndex((word, index) => index > 0 && JOINING_WORDS.has(word.toLowerCase()));
  const mainPart = titleWords(joined > 0 ? wordsOfRecipeTitle.slice(0, joined).join(" ") : recipeTitle);
  const head = mainPart.at(-1);
  return (
    article.length > 0 &&
    head !== undefined &&
    article.at(-1) === head &&
    article.every((word) => recipe.includes(word))
  );
}

function sentenceCase(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

/** "Rum Balls" -> "Rum Ball", "Fritters" -> "Fritter", "Pies" -> "Pie". Words that are not plural are kept. */
function singular(phrase: string): string {
  return phrase.replace(/(\w+?)(ies|(?<=ch|sh|x|z|o)es|(?<=[^s])s)$/i, (_match, stem: string, ending: string) =>
    ending.toLowerCase() === "ies" ? `${stem}y` : stem,
  );
}

/**
 * Names a Wikipedia article about this dish could have, best first. The whole recipe title comes first, then
 * its last words ("Native Jollof Rice" -> "Jollof Rice"). A lone word is only tried when it is the whole title,
 * because "Steak and Mushrooms" is not the article "Mushroom".
 */
export function candidateArticleTitles(recipeTitle: string): string[] {
  const cleaned = recipeTitle
    .replace(/\([^)]*\)/g, " ")
    .replace(/\brecipe\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[,:;-]+$/, "")
    .replace(ROMAN_NUMERAL_AT_END, "")
    .replace(/\s+\d+$/, "")
    .trim();
  const words = cleaned.split(" ").filter(Boolean);
  if (!words.length || words.length > MAX_TITLE_WORDS) return [];

  const phrases = [words.join(" ")];
  const joined = words.findIndex((word, index) => index > 0 && JOINING_WORDS.has(word.toLowerCase()));
  if (joined > 1) {
    // "Rice with Ground Turkey" is a rice dish: only the part before "with" can name it, never the turkey.
    phrases.push(words.slice(0, joined).join(" "));
  } else if (joined < 0) {
    for (let start = 1; start <= words.length - 2 && phrases.length < MAX_PHRASES; start++) {
      // "au Vin" is not a dish: a shorter title must not start with a small connecting word.
      if (!CONNECTING_WORDS.has((words[start] ?? "").toLowerCase())) phrases.push(words.slice(start).join(" "));
    }
  }
  const titles: string[] = [];
  for (const phrase of phrases) {
    for (const form of [phrase, singular(phrase)]) {
      for (const title of [sentenceCase(form), form]) {
        if (!titles.includes(title)) titles.push(title);
      }
    }
  }
  return titles;
}

const FOOD_CATEGORY =
  /\b(?:dish|dishes|foods?|cuisines?|cookery|cooking|desserts?|sauces?|breads?|soups?|stews?|beverages?|drinks?|confectionery|snacks?|pastr(?:y|ies)|sandwiches|salads?|puddings?|cakes?|cookies?|biscuits?|pies?|porridges?|rice|noodles?|pasta|sausages?|cheeses?|condiments?|dumplings?|fritters?|curries|breakfast|meats?|seafood|spreads?|dough|pancakes?|candy|candies|spices?|herbs?|fruits?|vegetables?|legumes?|beans?|eggs?|dairy|cocktails?|liqueurs?|wines?|beers?|teas?|coffees?|casseroles?|omelettes?|tarts?|baked goods|flatbreads?|crackers|chocolates?|ice cream|jams?|pickles?|fish|poultry|tofu|nuts?|syrups?|sweets?|doughnuts?|wraps?|tacos?|pizzas?)\b/i;
const NOT_FOOD_CATEGORY =
  /\b(?:bands?|albums?|songs?|singles|music|musical|groups|records|artists|films?|television|novels?|books?|people|births|deaths|companies|brands?|restaurants?|villages?|towns?|cities|rivers?|surnames?|given names|software|video games?)\b/i;

/** True when an article's categories show that it is about a food or drink. */
export function isFoodArticle(categories: readonly string[]): boolean {
  const names = categories.map((category) => category.replace(/^Category:/, ""));
  return names.some((name) => FOOD_CATEGORY.test(name)) && !names.some((name) => NOT_FOOD_CATEGORY.test(name));
}

// --- which Commons photos may be shown ---------------------------------------------------------------

/** What Wikimedia Commons says about a file. */
export interface CommonsFileInfo {
  mime: string;
  width: number;
  height: number;
  /** For example "CC BY-SA 4.0". */
  license: string;
  /** The author, which Commons gives as HTML. */
  authorHtml: string;
}

const HTML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** The words of an HTML snippet: tags removed, entities read, spaces tidied. */
export function plainTextFromHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_entity, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&([a-z]+);/gi, (entity, name: string) => HTML_ENTITIES[name.toLowerCase()] ?? entity)
    .replace(/\s+/g, " ")
    .trim();
}

const NEEDS_CREDIT = /^CC[ -]BY/i;
const FREE_LICENSE = /^CC[ -]BY|^CC0|public domain|^PD\b/i;

function authorName(html: string): string {
  // Commons often writes "User Jane on en.wikipedia"; the reader only needs "Jane on en.wikipedia".
  const text = plainTextFromHtml(html).replace(/^User[: ]\s*/i, "");
  return text.length > MAX_AUTHOR_LENGTH ? `${text.slice(0, MAX_AUTHOR_LENGTH - 1).trimEnd()}…` : text;
}

/**
 * The author and license to show for a Commons file, or null when the file should not be used: not a real
 * JPEG or PNG photo, too small, not freely licensed, or a license that needs credit but names no author.
 */
export function acceptedPhoto(info: CommonsFileInfo): { by: string; license: string } | null {
  if (!/^image\/(?:jpeg|png)$/.test(info.mime) || info.width < MIN_WIDTH || info.height < MIN_HEIGHT) return null;
  const license = plainTextFromHtml(info.license);
  if (!FREE_LICENSE.test(license)) return null;
  const by = authorName(info.authorHtml);
  if (!by && NEEDS_CREDIT.test(license)) return null;
  return { by: by || "Unknown author", license };
}

// --- showing the photo ---------------------------------------------------------------------------------

function fileNameForUrl(file: string): string {
  return encodeURIComponent(file.replaceAll(" ", "_"));
}

/** A picture of the file at about this width, from Commons (a smaller original is shown at its own width). */
export function commonsPictureUrl(photo: Pick<DishPhoto, "file" | "width">, kind: "card" | "page"): string {
  const wanted = kind === "card" ? SIZE_FOR_CARD : SIZE_FOR_PAGE;
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${fileNameForUrl(photo.file)}?width=${Math.min(wanted, photo.width)}`;
}

/** The file's page on Commons, which shows the author and the license in full. */
export function commonsPageUrl(file: string): string {
  return `https://commons.wikimedia.org/wiki/File:${fileNameForUrl(file)}`;
}

/** The line shown under a photo. */
export function photoCaption(photo: DishPhoto): string {
  const credit = `${photo.by}, ${photo.license}, via Wikimedia Commons`;
  return photo.article ? `Photo of ${photo.article}: ${credit}` : `Photo: ${credit}`;
}

export interface PastedRecipe {
  title: string;
  servings: number | null;
  ingredients: string[];
  steps: string[];
}

const INGREDIENT_HEADER = /^(?:ingredients?|what you(?:'|’)ll need|you will need)\b[^.]{0,40}$/i;
const STEP_HEADER = /^(?:instructions?|directions?|method|steps?|preparation|how to make(?: it)?)\b[^.]{0,40}$/i;
const END_OF_RECIPE =
  /^(?:notes?|recipe notes?|tips?|storage|nutrition(?: facts| information)?|reviews?|comments?|you might also like|related|print|save|share|rate)\b/i;
const SERVINGS = /\b(?:serves|servings?|yields?|makes)\s*:?\s*(\d{1,3})\b/i;
const STARTS_WITH_AMOUNT = /^(?:\d|[¼½¾⅓⅔⅛]|(?:a\s+)?(?:pinch|dash)\b)/i;
const BULLET = /^[\s•·▪▫■□☐▢✓✔*–—-]+/;
const STEP_NUMBER = /^(?:step\s*)?\d{1,2}\s*[.):]\s+/i;
/** A step label inside the steps section, with or without punctuation: "1.", "Step 2:" or "3 Mash the ...". */
const STEP_LABEL = /^(?:step\s*)?\d{1,2}(?:\s*[.):]\s+|\s+(?=[A-Z]))/i;
const MAX_INGREDIENT_LENGTH = 120;

function cleanLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(BULLET, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** A line that begins with a quantity and is short enough to be an ingredient rather than a sentence. */
function looksLikeIngredient(line: string): boolean {
  return STARTS_WITH_AMOUNT.test(line) && line.length <= MAX_INGREDIENT_LENGTH && !STEP_NUMBER.test(line);
}

/** "For the sauce:" style headings inside an ingredient list. */
function isSubheading(line: string): boolean {
  return /:$/.test(line) && !/\d/.test(line) && line.length <= 60;
}

function titleFrom(lines: string[]): string {
  const candidate = lines.find((line) => line.length <= 100 && !looksLikeIngredient(line) && !SERVINGS.test(line));
  return candidate ?? "";
}

/**
 * Reads recipe text copied from a web page, an email or a note. It looks for
 * "Ingredients" and "Instructions" headings. With none, it treats lines that start
 * with an amount as ingredients and the longer sentences as steps.
 * Anything it cannot place is left out rather than guessed at.
 */
export function parseRecipeText(text: string): PastedRecipe {
  const lines = cleanLines(text);
  const servings = Number(SERVINGS.exec(text)?.[1]) || null;
  const ingredientAt = lines.findIndex((line) => INGREDIENT_HEADER.test(line));
  const stepsAt = lines.findIndex((line, index) => index > ingredientAt && STEP_HEADER.test(line));

  let ingredientLines: string[];
  let stepLines: string[];
  let beforeHeading: string[];

  if (ingredientAt >= 0 && stepsAt > ingredientAt) {
    beforeHeading = lines.slice(0, ingredientAt);
    ingredientLines = lines.slice(ingredientAt + 1, stepsAt);
    stepLines = lines.slice(stepsAt + 1);
  } else if (ingredientAt >= 0) {
    // No steps heading: the ingredients run until the first line that reads like a sentence.
    beforeHeading = lines.slice(0, ingredientAt);
    const rest = lines.slice(ingredientAt + 1);
    const firstSentence = rest.findIndex(
      (line) => !looksLikeIngredient(line) && !isSubheading(line) && line.length > 40,
    );
    ingredientLines = firstSentence < 0 ? rest : rest.slice(0, firstSentence);
    stepLines = firstSentence < 0 ? [] : rest.slice(firstSentence);
  } else {
    beforeHeading = lines.filter((line) => !looksLikeIngredient(line)).slice(0, 1);
    ingredientLines = lines.filter(looksLikeIngredient);
    stepLines = lines.filter((line) => !looksLikeIngredient(line) && !beforeHeading.includes(line) && line.length > 25);
  }

  const endAt = stepLines.findIndex((line) => END_OF_RECIPE.test(line));
  if (endAt >= 0) stepLines = stepLines.slice(0, endAt);

  return {
    title: titleFrom(beforeHeading),
    servings,
    ingredients: ingredientLines.filter(
      (line) => !isSubheading(line) && !SERVINGS.test(line) && line.length <= MAX_INGREDIENT_LENGTH,
    ),
    steps: stepLines.map((line) => line.replace(STEP_LABEL, "")).filter((line) => !/^\d{1,2}$/.test(line)),
  };
}

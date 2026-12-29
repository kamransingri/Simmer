/**
 * What makes two dinners feel alike: the kind of dish (pasta, rice, soup) and its main protein. "Plan my week for me"
 * uses this to mix the week up. A dish the words here don't place has no traits, so it never counts as a repeat.
 */
import { coursesOf } from "./courses";
import { namesFish } from "./pantry";
import type { Recipe } from "./types";

const KINDS: readonly { kind: string; title: RegExp; ingredient?: RegExp }[] = [
  {
    kind: "pasta and noodles",
    title:
      /\b(pastas?|spaghetti|noodles?|lasagn[ae]|macaroni|mac (?:and|&|n) cheese|penne|linguin[ei]|fettuccin[ei]|tagliatelle|rigatoni|ravioli|tortellini|gnocchi|orzo|ramen|udon|soba|pho|pad thai|lo mein|chow mein|vermicelli|carbonara|bolognese|stroganoff)\b/i,
    ingredient:
      /\b(pastas?|spaghetti|noodles?|lasagn[ae]|macaroni|penne|linguin[ei]|fettuccin[ei]|tagliatelle|rigatoni|farfalle|fusilli|ravioli|tortellini|gnocchi|orzo|ramen|udon|soba|vermicelli)\b/i,
  },
  {
    kind: "rice",
    title: /\b(rice|risotto|biryani|pilaf|pilau|paella|jollof|jambalaya|sushi|bibimbap|congee|kedgeree)\b/i,
    ingredient: /\brice\b(?!\s*(?:wine|vinegar|flour|noodles?|paper|vermicelli|syrup|bran))/i,
  },
  {
    kind: "soup and stew",
    title: /\b(soups?|stews?|chowder|chili|chilli|gumbo|broth|bisque|goulash|borscht|gazpacho)\b/i,
  },
  { kind: "curry", title: /\b(curr(?:y|ies)|masala|korma|vindaloo|tikka|dal|dahl|balti|jalfrezi|madras|rendang)\b/i },
  { kind: "salad", title: /\bsalads?\b/i },
  {
    kind: "tacos, wraps and sandwiches",
    title:
      /\b(tacos?|burritos?|fajitas?|quesadillas?|enchiladas?|wraps?|sandwich(?:es)?|burgers?|hamburgers?|gyros?|kebabs?)\b/i,
  },
  { kind: "pizza", title: /\bpizzas?\b/i },
  { kind: "pies and bakes", title: /\b(pies?|casseroles?|bakes?|quiche|gratin|pasties|moussaka)\b/i },
];

const PROTEINS: readonly { protein: string; words: RegExp }[] = [
  { protein: "chicken", words: /\b(chicken|turkey|duck|hen|goose)\b/i },
  { protein: "beef", words: /\b(beef|steaks?|veal|brisket|oxtail|sirloin|hamburger)\b/i },
  { protein: "lamb", words: /\b(lamb|mutton|goat|venison)\b/i },
  {
    protein: "shellfish",
    words: /\b(shrimps?|prawns?|crabs?|lobsters?|mussels?|clams?|scallops?|oysters?|squid|crayfish)\b/i,
  },
  { protein: "pork", words: /\b(pork|ham|bacon|sausages?|chorizo|pancetta|prosciutto|salami|gammon)\b/i },
  { protein: "beans and lentils", words: /\b(beans?|lentils?|chickpeas?|garbanzos?)\b(?!\s*(?:sprouts?|curd))/i },
  { protein: "tofu", words: /\b(tofu|tempeh|seitan|bean curd)\b/i },
  { protein: "eggs", words: /\beggs?\b(?!\s*(?:plants?|noodles?|wash))/i },
];

const ANIMAL = new Set(["chicken", "beef", "lamb", "shellfish", "pork", "fish"]);

/** Flavorings named after a protein aren't one: chicken stock, fish sauce, bacon fat. */
const FLAVORING =
  /\b(stocks?|broths?|bouillon|cubes?|sauces?|paste|fat|drippings?|powder|seasoning|gravy|extract|vanilla|green beans?|coffee|cocoa)\b/i;

export interface DishTraits {
  /** Every kind the dish is: a chicken noodle soup is both noodles and soup. */
  kinds: string[];
  /** The main protein, or null when none is named. */
  protein: string | null;
  /** Whether any ingredient is meat, fish or shellfish. */
  hasMeatOrFish: boolean;
}

function proteinsIn(text: string): string[] {
  if (FLAVORING.test(text)) return [];
  const found = PROTEINS.filter(({ words }) => words.test(text)).map(({ protein }) => protein);
  return namesFish(text) ? ["fish", ...found] : found;
}

const known = new WeakMap<Recipe, DishTraits>();

export function dishTraits(recipe: Recipe): DishTraits {
  const cached = known.get(recipe);
  if (cached) return cached;
  const names = recipe.ingredients.map((ingredient) => ingredient.name);
  const inIngredients = names.flatMap(proteinsIn);
  const animals = inIngredients.filter((protein) => ANIMAL.has(protein));
  // The title says it best; then meat or fish in the order listed, since a little egg or bean often comes along too.
  const inTitle = proteinsIn(recipe.title).find((protein) => inIngredients.includes(protein));
  const traits: DishTraits = {
    kinds: KINDS.filter(
      ({ title, ingredient }) =>
        title.test(recipe.title) || (ingredient && names.some((name) => ingredient.test(name))),
    ).map(({ kind }) => kind),
    protein: inTitle ?? animals[0] ?? inIngredients[0] ?? null,
    hasMeatOrFish: animals.length > 0,
  };
  known.set(recipe, traits);
  return traits;
}

/** A title that names something to put on a dinner ("Taco Sauce"), not a dinner with it ("Ribs in Peanut Sauce"). */
const TOPPING =
  /^(?!.*\b(?:with|in|and)\b).*\b(?:sauce|dressing|vinaigrette|stock|gravy|salsa|slaw|marinade|relish|chutney|dip)$/i;

/**
 * Whether a recipe filed as a main, soup or salad makes a dinner by itself. The collections also file sauces as mains
 * and side salads as salads, so a salad, or a dish filed with soups that isn't one, needs a protein.
 */
export function isFullMeal(recipe: Recipe): boolean {
  if (recipe.title.split(/[()]/).some((part) => TOPPING.test(part.trim()))) return false;
  const courses = coursesOf(recipe);
  if (courses.includes("dessert") || courses.includes("breakfast")) return false;
  const { kinds, protein } = dishTraits(recipe);
  if (protein !== null || kinds.includes("soup and stew")) return true;
  return !courses.includes("soup-salad") && !kinds.includes("salad");
}

/** Breakfast dishes by name, for the person's own recipes, which no source has filed. */
const BREAKFAST =
  /\b(breakfast|brunch|oats?|oatmeal|porridge|granola|muesli|pancakes?|waffles?|omelett?es?|scrambled eggs?|frittatas?|smoothies?|muffins?|french toast|bagels?|chia pudding|yogh?urt (?:bowl|parfait))\b/i;

/** Whether the recipe makes a breakfast: its source files it as one, or the person's own recipe is named like one. */
export function isBreakfast(recipe: Recipe): boolean {
  if (recipe.source === "own" || recipe.source === "imported") return BREAKFAST.test(recipe.title);
  const courses = coursesOf(recipe);
  return courses.includes("breakfast") && !courses.includes("dessert") && !courses.includes("sauce");
}

/** Dishes best eaten the day they're made, picked less when one pot is to last for days. */
export function isBestFresh(recipe: Recipe): boolean {
  const { kinds, protein } = dishTraits(recipe);
  return (
    kinds.includes("salad") ||
    kinds.includes("tacos, wraps and sandwiches") ||
    ["fish", "shellfish", "eggs"].includes(protein ?? "")
  );
}

/** What two dishes share ("rice", "chicken"), empty when nothing. */
export function sharedTraits(a: DishTraits, b: DishTraits): string[] {
  const kinds = a.kinds.filter((kind) => b.kinds.includes(kind));
  return a.protein !== null && a.protein === b.protein ? [...kinds, a.protein] : kinds;
}

import type { Course, Diet } from "./types";

/** The courses offered as search filters, in the order they are shown. */
export const COURSES: readonly { key: Course; label: string }[] = [
  { key: "breakfast", label: "Breakfast" },
  { key: "main", label: "Main" },
  { key: "side", label: "Side" },
  { key: "soup-salad", label: "Soup or salad" },
  { key: "starter", label: "Starter or snack" },
  { key: "dessert", label: "Dessert" },
  { key: "drink", label: "Drink" },
  { key: "sauce", label: "Sauce or seasoning" },
];

/**
 * The names sources file recipes under, with "recipes", "recipes for" and plurals taken off ("Recipes for
 * dessert" and "Cake recipes" become "dessert" and "cake"). Only whole names count, so "Fish cake recipes" is not a
 * dessert and "Salad dressing recipes" is a sauce, not a salad. Names that say what a dish is made of ("Chicken
 * recipes", "Stew recipes") name no course and are left alone rather than guessed.
 */
const COURSE_NAMES: Record<Course, string[]> = {
  breakfast: ["breakfast", "brunch"],
  main: ["main course", "main dish", "main", "entree"],
  side: ["side dish", "side"],
  "soup-salad": ["soup", "salad", "chowder", "bisque"],
  starter: ["appetizer", "starter", "snack", "hors d'oeuvre", "dip", "tapa", "finger food"],
  dessert: ["dessert", "cake", "cookie", "confection", "candy", "frozen dessert", "ice cream"],
  drink: ["beverage", "drink", "cocktail", "smoothie", "tea", "coffee", "punch", "juice", "liqueur", "mocktail"],
  sauce: [
    "sauce",
    "sauces and condiments",
    "condiment",
    "salad dressing",
    "dressing",
    "marinade",
    "spice mix",
    "seasoning",
    "relish",
    "chutney",
    "salsa",
    "gravy",
  ],
};

const DIET_NAMES: Record<string, Diet> = { vegetarian: "vegetarian", vegan: "vegan" };

/** "Recipes for desserts", "Cookbook:Soups" or "Vegan cuisine" -> "desserts", "soups", "vegan". */
function baseName(label: string): string {
  return label
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^cookbook:/, "")
    .replace(/^recipes?\s+(?:for|from)\s+/, "")
    .replace(/\s+(?:recipes?|cuisines?)$/, "")
    .trim();
}

/** A name and its plurals: "candy", "candys", "candies"; only the forms that are real words will ever be met. */
function withPlurals(name: string): string[] {
  return [name, `${name}s`, `${name}es`, ...(name.endsWith("y") ? [`${name.slice(0, -1)}ies`] : [])];
}

const COURSE_BY_NAME = new Map(
  Object.entries(COURSE_NAMES).flatMap(([course, names]) =>
    names.flatMap(withPlurals).map((name) => [name, course as Course] as const),
  ),
);

/** The courses named by a source's category labels, each once, in the order of `COURSES`. */
export function coursesFromLabels(labels: readonly string[]): Course[] {
  const found = new Set(labels.map((label) => COURSE_BY_NAME.get(baseName(label))));
  return COURSES.map((course) => course.key).filter((key) => found.has(key));
}

/** The diets a source's labels claim ("Vegetarian recipes", "Vegan cuisine"). A vegan recipe is vegetarian too. */
export function dietsFromLabels(labels: readonly string[]): Diet[] {
  const found = new Set(labels.map((label) => DIET_NAMES[baseName(label)]).filter((diet) => diet !== undefined));
  if (found.has("vegan")) found.add("vegetarian");
  return (["vegetarian", "vegan"] as const).filter((diet) => found.has(diet));
}

/** The recipe's courses: those its source filed it under, or none when the source names no course. */
export function coursesOf(recipe: { courses?: Course[]; category?: string }): Course[] {
  return recipe.courses ?? coursesFromLabels(recipe.category ? [recipe.category] : []);
}

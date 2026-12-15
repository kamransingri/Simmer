import type { Food, FoodDb } from "./nutrition";
import { normalizeText } from "./text";
import type { Diet, Ingredient, Recipe } from "./types";

/** The diets offered as search filters, in the order they are shown. */
export const DIETS: readonly { key: Diet; label: string }[] = [
  { key: "vegetarian", label: "Vegetarian" },
  { key: "vegan", label: "Vegan" },
  { key: "gluten-free", label: "Gluten-free" },
  { key: "dairy-free", label: "Dairy-free" },
];

/** "unsure" means the recipe may fit, but an ingredient is too vague to say, so it is never shown as fitting. */
export type DietAnswer = "yes" | "no" | "unsure";

/** Something an ingredient can contain that a diet rules out. "Fining" is the animal products used to clear wine and beer. */
/**
 * Something an ingredient can contain. The first six are what diets rule out; the rest are allergens checked for a
 * person's profile (see allergens.ts), which also uses "dairy", "egg" and "gluten".
 */
export type Concern =
  | "meat"
  | "dairy"
  | "egg"
  | "honey"
  | "gluten"
  | "fining"
  | "peanut"
  | "treenut"
  | "soy"
  | "sesame"
  | "fish"
  | "shellfish";

/** The concerns diets are judged by. */
const DIET_CONCERNS: Concern[] = ["meat", "dairy", "egg", "honey", "gluten", "fining"];

const CONCERNS_BY_DIET: Record<Diet, Concern[]> = {
  vegetarian: ["meat"],
  vegan: ["meat", "dairy", "egg", "honey", "fining"],
  "gluten-free": ["gluten"],
  "dairy-free": ["dairy"],
};

/**
 * The wording that settles each concern. `has`: the ingredient contains it ("bacon" has meat). `maybe`: it often
 * does and the name cannot say ("stock" may be chicken stock). `notThis`: names that only look like it ("peanut
 * butter" is not dairy, "eggplant" is not egg); they are removed before the other two lists are checked.
 */
interface ConcernWords {
  has: string[];
  maybe: string[];
  notThis: string[];
}

const RULES: Record<Concern, ConcernWords> = {
  meat: {
    has: [
      "meat",
      "mince",
      "mincemeat",
      "beef",
      "steak",
      "veal",
      "pork",
      "bacon",
      "ham",
      "gammon",
      "prosciutto",
      "pancetta",
      "guanciale",
      "lardon",
      "chorizo",
      "salami",
      "pepperoni",
      "sausage",
      "bratwurst",
      "kielbasa",
      "frankfurter",
      "wiener",
      "hot dog",
      "hotdog",
      "hamburger",
      "burger",
      "meatball",
      "pastrami",
      "jerky",
      "spam",
      "bresaola",
      "lamb",
      "mutton",
      "goat",
      "venison",
      "deer",
      "rabbit",
      "hare",
      "bison",
      "boar",
      "elk",
      "moose",
      "kangaroo",
      "game meat",
      "chicken",
      "hen",
      "turkey",
      "duck",
      "goose",
      "quail",
      "pheasant",
      "partridge",
      "pigeon",
      "squab",
      "poultry",
      "giblet",
      "liver",
      "oxtail",
      "tripe",
      "tongue",
      "sweetbread",
      "bone marrow",
      "bone broth",
      "brisket",
      "sirloin",
      "tenderloin",
      "spare rib",
      "sparerib",
      "short rib",
      "trotter",
      "hock",
      "jowl",
      "foie gras",
      "pate",
      "gelatin",
      "gelatine",
      "aspic",
      "jello",
      "marshmallow",
      "lard",
      "suet",
      "tallow",
      "dripping",
      "schmaltz",
      "fish",
      "anchovy",
      "salmon",
      "tuna",
      "cod",
      "haddock",
      "halibut",
      "pollock",
      "tilapia",
      "trout",
      "sardine",
      "mackerel",
      "herring",
      "kipper",
      "sprat",
      "whitebait",
      "snapper",
      "grouper",
      "bass",
      "catfish",
      "carp",
      "perch",
      "pike",
      "eel",
      "swordfish",
      "mahi mahi",
      "monkfish",
      "sole",
      "plaice",
      "flounder",
      "hake",
      "whiting",
      "smelt",
      "bream",
      "barramundi",
      "seafood",
      "shellfish",
      "crustacean",
      "mollusk",
      "shrimp",
      "prawn",
      "crab",
      "lobster",
      "crayfish",
      "crawfish",
      "langoustine",
      "clam",
      "mussel",
      "oyster",
      "scallop",
      "cockle",
      "whelk",
      "abalone",
      "squid",
      "calamari",
      "octopus",
      "cuttlefish",
      "sea urchin",
      "roe",
      "caviar",
      "surimi",
      "bonito",
      "katsuobushi",
      "dashi",
      "fish sauce",
      "nam pla",
      "oyster sauce",
      "shrimp paste",
      "belacan",
      "worcestershire",
      "caesar dressing",
      "rennet",
      "escargot",
      "snail",
      "frog",
      "turtle",
      "alligator",
    ],
    maybe: [
      "stock",
      "broth",
      "bouillon",
      "consomme",
      "gravy",
      "jus",
      "demi glace",
      "curry paste",
      "kimchi",
      "sambal",
      "ponzu",
      "furikake",
      // These cheeses are made with rennet from calves, which many vegetarians avoid.
      "parmesan",
      "parmigiano",
      "pecorino",
      "grana padano",
      "pesto",
    ],
    notThis: [
      "chicken egg",
      "imitation bacon",
      "beefsteak tomato",
      "oyster mushroom",
      "mushrooms oyster",
      "crab apple",
      "chicken of the woods",
      "hen of the woods",
      "lamb s lettuce",
      "lambs lettuce",
      "goat cheese",
      "goat s cheese",
      "goats cheese",
      "goat milk",
      "goat s milk",
      "goats milk",
      "cheese goat",
      "milk goat",
      "coconut meat",
      "nut meat",
      "walnut meat",
      "pecan meat",
      "hamburger bun",
      "hot dog bun",
      "burger bun",
      "hamburger roll",
      "hot dog roll",
      "duck sauce",
      "poultry seasoning",
      "steak seasoning",
      "steak sauce",
      "meat tenderizer",
      "vegetable stock",
      "vegetable broth",
      "vegetable bouillon",
      "veggie stock",
      "veggie broth",
      "mushroom stock",
      "mushroom broth",
      "kombu dashi",
    ],
  },
  dairy: {
    has: [
      "milk",
      "buttermilk",
      "butter",
      "ghee",
      "cream",
      "creme fraiche",
      "half and half",
      "cheese",
      "cheddar",
      "mozzarella",
      "parmesan",
      "parmigiano",
      "pecorino",
      "romano",
      "ricotta",
      "feta",
      "brie",
      "camembert",
      "gouda",
      "gruyere",
      "emmental",
      "emmentaler",
      "provolone",
      "mascarpone",
      "paneer",
      "halloumi",
      "manchego",
      "asiago",
      "fontina",
      "gorgonzola",
      "roquefort",
      "stilton",
      "edam",
      "havarti",
      "monterey jack",
      "colby",
      "queso",
      "cotija",
      "burrata",
      "quark",
      "fromage frais",
      "labneh",
      "skyr",
      "yogurt",
      "yoghurt",
      "yogourt",
      "kefir",
      "curd",
      "whey",
      "casein",
      "lactose",
      "custard",
      "ice cream",
      "gelato",
      "dulce de leche",
      "pesto",
      "bechamel",
      "alfredo",
      "hollandaise",
      "bearnaise",
      "butterscotch",
      "brioche",
      "croissant",
      "eggnog",
    ],
    maybe: [
      "margarine",
      "spread",
      "chocolate",
      "candies",
      "caramel",
      "toffee",
      "fudge",
      "nougat",
      "praline",
      "frosting",
      "icing",
      "naan",
      "bread",
      "pastry",
      "shortcrust",
      "pie crust",
      "pie shell",
      "biscuit",
      "cake",
      "cookie",
      "pancake mix",
      "cake mix",
      "salad dressing",
    ],
    notThis: [
      "peanut butter",
      "almond butter",
      "cashew butter",
      "nut butter",
      "seed butter",
      "sunflower butter",
      "sunflower seed butter",
      "apple butter",
      "cocoa butter",
      "shea butter",
      "coconut butter",
      "butter bean",
      "butterbean",
      "butternut",
      "butternut squash",
      "butter lettuce",
      "coconut milk",
      "coconut cream",
      "cream of coconut",
      "coconut yogurt",
      "coconut yoghurt",
      "almond milk",
      "soy milk",
      "soya milk",
      "oat milk",
      "rice milk",
      "cashew milk",
      "hemp milk",
      "hazelnut milk",
      "nut milk",
      "nuts coconut milk",
      "soy yogurt",
      "soy yoghurt",
      "cream of tartar",
      "bean curd",
      "soy curd",
      "milk thistle",
      "cream soda",
      "icing sugar",
      "romano bean",
      "bread and butter pickle",
    ],
  },
  egg: {
    has: [
      "egg",
      "yolk",
      "egg white",
      "albumen",
      "mayonnaise",
      "mayo",
      "aioli",
      "meringue",
      "custard",
      "hollandaise",
      "bearnaise",
      "eggnog",
      "brioche",
      "challah",
      "lemon curd",
      "ladyfinger",
      "savoiardi",
    ],
    maybe: [
      "fresh pasta",
      "pasta dough",
      "wonton wrapper",
      "dumpling wrapper",
      "cake",
      "cookie",
      "biscuit",
      "waffle",
      "crepe",
      "pastry",
      "pancake mix",
      "cake mix",
      "marzipan",
      "salad dressing",
    ],
    notThis: ["eggplant", "egg plant", "egg replacer", "flax egg", "chia egg"],
  },
  honey: {
    has: ["honey", "honeycomb", "bee pollen", "royal jelly", "beeswax"],
    maybe: ["granola", "graham cracker", "cereal"],
    notThis: ["honeydew", "honeydew melon", "honey mushroom"],
  },
  gluten: {
    has: [
      "wheat",
      "flour",
      "semolina",
      "durum",
      "farina",
      "spelt",
      "farro",
      "kamut",
      "freekeh",
      "bulgur",
      "bulghur",
      "bulgar",
      "burghul",
      "couscous",
      "barley",
      "rye",
      "triticale",
      "seitan",
      "gluten",
      "malt",
      "malted",
      "beer",
      "ale",
      "lager",
      "stout",
      "bread",
      "breadcrumb",
      "bread crumb",
      "panko",
      "crouton",
      "stuffing",
      "breading",
      "roux",
      "pasta",
      "spaghetti",
      "spaghettini",
      "macaroni",
      "lasagna",
      "lasagne",
      "fettuccine",
      "fettucine",
      "linguine",
      "penne",
      "fusilli",
      "rigatoni",
      "tagliatelle",
      "pappardelle",
      "orzo",
      "ravioli",
      "tortellini",
      "cannelloni",
      "manicotti",
      "farfalle",
      "vermicelli",
      "orecchiette",
      "gnocchi",
      "noodle",
      "udon",
      "ramen",
      "lo mein",
      "chow mein",
      "wonton",
      "dumpling wrapper",
      "gyoza wrapper",
      "spring roll wrapper",
      "phyllo",
      "filo",
      "fillo",
      "pastry",
      "shortcrust",
      "pie crust",
      "pie shell",
      "pie dough",
      "pizza dough",
      "pizza base",
      "dough",
      "pita",
      "pitta",
      "naan",
      "chapati",
      "roti",
      "paratha",
      "bagel",
      "bun",
      "roll",
      "croissant",
      "brioche",
      "challah",
      "baguette",
      "ciabatta",
      "focaccia",
      "sourdough",
      "muffin",
      "crumpet",
      "scone",
      "biscuit",
      "cracker",
      "matzo",
      "matzah",
      "pretzel",
      "cookie",
      "cake",
      "sponge",
      "ladyfinger",
      "savoiardi",
      "wafer",
      "breadstick",
      "crispbread",
      "rusk",
      "bran",
      "wheat germ",
      "soy sauce",
      "shoyu",
      "teriyaki",
      "baking mix",
      "pancake mix",
      "cake mix",
      "brownie mix",
      "biscuit mix",
    ],
    maybe: [
      "oat",
      "oats",
      "oatmeal",
      "granola",
      "muesli",
      "cereal",
      "soba",
      "tortilla",
      "hoisin",
      "miso",
      "worcestershire",
      "stock cube",
      "bouillon",
      "stock",
      "broth",
      "gravy",
      "seasoning",
      "licorice",
      "liquorice",
      "sausage",
      "meatball",
      "burger",
      "hot dog",
      "surimi",
      "tempeh",
      "brewer s yeast",
      "curry roux",
      // Sauces that are often thickened or fermented with wheat.
      "oyster sauce",
      "black bean sauce",
      "bean paste",
      "chili bean sauce",
      "doubanjiang",
      "gochujang",
      "barbecue sauce",
      "bbq sauce",
      "brown sauce",
      "steak sauce",
      // Made from barley yeast.
      "marmite",
      "vegemite",
      "yeast extract",
    ],
    notThis: [
      "buckwheat flour",
      "rice flour",
      "brown rice flour",
      "sweet rice flour",
      "glutinous rice flour",
      "almond flour",
      "coconut flour",
      "corn flour",
      "cornflour",
      "maize flour",
      "masa harina",
      "chickpea flour",
      "gram flour",
      "garbanzo flour",
      "besan",
      "potato flour",
      "tapioca flour",
      "cassava flour",
      "sorghum flour",
      "teff flour",
      "millet flour",
      "quinoa flour",
      "arrowroot flour",
      "banana flour",
      "soy flour",
      "lentil flour",
      "chestnut flour",
      "hazelnut flour",
      "rice noodle",
      "rice stick",
      "rice vermicelli",
      "glass noodle",
      "cellophane noodle",
      "bean thread",
      "mung bean noodle",
      "sweet potato noodle",
      "shirataki",
      "kelp noodle",
      "zucchini noodle",
      "rice paper",
      "rice cake",
      "corn tortilla",
      "rice pasta",
      "corn pasta",
      "quinoa pasta",
      "chickpea pasta",
      "lentil pasta",
      "tamari",
      "coconut aminos",
      "cream of tartar",
      "ginger ale",
      "ginger beer",
      "root beer",
      "pasta sauce",
      "spaghetti sauce",
      "sauce pasta",
      "sauce spaghetti",
      "bread and butter pickle",
    ],
  },
  fining: {
    has: [],
    maybe: ["wine", "sherry", "vermouth", "champagne", "prosecco", "cider", "beer", "ale", "lager", "stout"],
    notThis: [
      "wine vinegar",
      "sherry vinegar",
      "cider vinegar",
      "apple cider vinegar",
      "rice wine vinegar",
      "ginger ale",
      "ginger beer",
      "root beer",
    ],
  },
  peanut: {
    has: ["peanut", "peanut butter", "peanut oil", "groundnut", "ground nut", "monkey nut", "satay"],
    maybe: ["nut", "mixed nuts", "nut butter", "nut oil", "trail mix", "praline", "nougat"],
    // A named tree nut is not a peanut, even when its name says "nut".
    notThis: [
      "butternut",
      "butternut squash",
      "water chestnut",
      "pine nut",
      "cashew nut",
      "pecan nut",
      "brazil nut",
      "macadamia nut",
      "pistachio nut",
      "hazel nut",
      "tiger nut",
    ],
  },
  treenut: {
    has: [
      "almond",
      "walnut",
      "pecan",
      "cashew",
      "pistachio",
      "hazelnut",
      "filbert",
      "macadamia",
      "brazil nut",
      "pine nut",
      "pignoli",
      "chestnut",
      "marzipan",
      "frangipane",
      "praline",
      "nutella",
      "gianduja",
      "amaretti",
      "baklava",
    ],
    maybe: [
      "nut",
      "mixed nuts",
      "nut butter",
      "nut milk",
      "nut oil",
      "trail mix",
      "granola",
      "muesli",
      "pesto",
      "nougat",
      "amaretto",
    ],
    notThis: ["butternut", "butternut squash", "water chestnut", "nutmeg", "tiger nut", "ground nut"],
  },
  soy: {
    has: [
      "soy",
      "soya",
      "soybean",
      "soymilk",
      "tofu",
      "tempeh",
      "edamame",
      "miso",
      "shoyu",
      "tamari",
      "natto",
      "tvp",
      "textured vegetable protein",
      "bean curd",
      "yuba",
      "teriyaki",
      "hoisin",
      "black bean sauce",
      "gochujang",
    ],
    maybe: [
      "lecithin",
      "margarine",
      "stock cube",
      "bouillon cube",
      "doubanjiang",
      "bean paste",
      "vegetarian sausage",
      "veggie burger",
    ],
    // Highly refined soybean oil is not treated as a soy allergen in US food labeling.
    notThis: ["soybean oil", "soy oil", "soya oil"],
  },
  sesame: {
    has: ["sesame", "tahini", "tahina", "halva", "halvah", "hummus", "houmous", "gomasio", "zaatar", "za atar"],
    maybe: ["furikake", "dukkah", "bagel"],
    notThis: [],
  },
  fish: {
    has: [
      "fish",
      "anchovy",
      "salmon",
      "tuna",
      "cod",
      "haddock",
      "halibut",
      "pollock",
      "tilapia",
      "trout",
      "sardine",
      "mackerel",
      "herring",
      "kipper",
      "sprat",
      "whitebait",
      "snapper",
      "grouper",
      "bass",
      "catfish",
      "carp",
      "perch",
      "pike",
      "eel",
      "swordfish",
      "mahi mahi",
      "monkfish",
      "sole",
      "plaice",
      "flounder",
      "hake",
      "whiting",
      "smelt",
      "bream",
      "barramundi",
      "roe",
      "caviar",
      "surimi",
      "bonito",
      "katsuobushi",
      "dashi",
      "nam pla",
      "worcestershire",
      "caesar dressing",
    ],
    maybe: ["seafood", "kimchi", "curry paste", "sambal", "ponzu", "furikake"],
    notThis: ["kombu dashi", "goldfish"],
  },
  shellfish: {
    has: [
      "shellfish",
      "crustacean",
      "mollusk",
      "shrimp",
      "prawn",
      "crab",
      "lobster",
      "crayfish",
      "crawfish",
      "langoustine",
      "clam",
      "mussel",
      "oyster",
      "scallop",
      "cockle",
      "whelk",
      "abalone",
      "squid",
      "calamari",
      "octopus",
      "cuttlefish",
      "periwinkle",
      "sea urchin",
      "oyster sauce",
      "shrimp paste",
      "belacan",
      "xo sauce",
    ],
    maybe: ["seafood", "kimchi", "curry paste", "sambal"],
    notThis: ["oyster mushroom", "mushrooms oyster", "crab apple"],
  },
};

/** Words in a name that say it was made to fit, and the concerns they clear ("vegan butter", "gluten-free flour"). */
const QUALIFIERS: [string[], Concern[]][] = [
  [
    ["vegan", "plant based"],
    ["meat", "dairy", "egg", "honey", "fining", "fish", "shellfish"],
  ],
  [
    ["vegetarian", "veggie", "meatless", "meat free"],
    ["meat", "fish", "shellfish"],
  ],
  [["nut free"], ["peanut", "treenut"]],
  [["soy free"], ["soy"]],
  [["gluten free", "gf"], ["gluten"]],
  [["dairy free", "non dairy", "nondairy", "milk free"], ["dairy"]],
  [["egg free", "eggless"], ["egg"]],
];

/** Plain kitchen basics that need no food match to be known: they fit every diet here. */
const BASICS = new Set(
  [
    "water",
    "cold water",
    "warm water",
    "hot water",
    "boiling water",
    "ice",
    "ice cube",
    "salt",
    "sea salt",
    "kosher salt",
    "table salt",
    "pepper",
    "black pepper",
    "ground black pepper",
    "white pepper",
    "salt and pepper",
    "sugar",
    "white sugar",
    "granulated sugar",
    "caster sugar",
    "brown sugar",
    "baking soda",
    "bicarbonate of soda",
    "baking powder",
    "yeast",
    "dry yeast",
    "active dry yeast",
    "instant yeast",
    "cornstarch",
    "oil",
    "cooking oil",
    "vegetable oil",
    "olive oil",
    "canola oil",
    "sunflower oil",
  ].flatMap((name) => [` ${name} `, ` ${name}s `]),
);

/**
 * Plant foods the food data lacks or names differently. A name that contains one is known to be free of animal
 * products; gluten is still judged from the name ("seitan" has it, "marmite" may).
 */
const PLANT_STAPLES = padded([
  "tofu",
  "tvp",
  "textured vegetable protein",
  "soy chunks",
  "soya chunks",
  "nutritional yeast",
  "marmite",
  "vegemite",
  "yeast extract",
  "tahini",
  "miso",
  "tempeh",
  "seitan",
  "agar",
  "aquafaba",
  "jackfruit",
  "liquid smoke",
]);

/** Words that are not a food: the "to taste" in "salt or to taste". */
const NOT_A_FOOD = new Set(["to", "taste", "as", "needed", "more", "less", "desired", "optional", "if", "you", "like"]);

/** USDA files nut and seed butters and milks ("Seeds, sesame butter", "Soymilk") here: they are not dairy. */
const PLANT_GROUPS = new Set(["Nut and Seed Products", "Legumes and Legume Products"]);

/** USDA groups of foods that are animal flesh. */
const MEAT_GROUPS = new Set([
  "Beef Products",
  "Pork Products",
  "Poultry Products",
  "Lamb, Veal, and Game Products",
  "Finfish and Shellfish Products",
  "Sausages and Luncheon Meats",
]);
/** USDA groups of mixed dishes, whose contents the name alone does not tell. */
const MIXED_GROUPS = new Set([
  "Fast Foods",
  "Restaurant Foods",
  "Meals, Entrees, and Side Dishes",
  "American Indian/Alaska Native Foods",
  "Snacks",
  "Baby Foods",
]);

/** " a phrase " and its plurals, padded with spaces so only whole words match. */
function padded(phrases: string[]): string[] {
  return phrases
    .flatMap((phrase) => [
      phrase,
      `${phrase}s`,
      `${phrase}es`,
      ...(phrase.endsWith("y") ? [`${phrase.slice(0, -1)}ies`] : []),
    ])
    .map((phrase) => ` ${phrase} `)
    .sort((a, b) => b.length - a.length);
}

const PADDED_RULES = Object.fromEntries(
  Object.entries(RULES).map(([concern, words]) => [
    concern,
    { has: padded(words.has), maybe: padded(words.maybe), notThis: padded(words.notThis) },
  ]),
) as Record<Concern, ConcernWords>;

const PADDED_QUALIFIERS = QUALIFIERS.map(([words, concerns]) => [padded(words), concerns] as const);
/** USDA soups and gravies may be made with meat stock, flour or milk; plain sauces such as salsa are not. */
const SOUP_WORDS = padded(["soup", "stock", "broth", "gravy"]);

/** Lower case, no accents or brackets, words separated by single spaces, with a space at each end. */
function wordsOf(text: string): string {
  return ` ${normalizeText(text)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

function containsAny(text: string, phrases: string[]): boolean {
  return phrases.some((phrase) => text.includes(phrase));
}

/** The text with names that only look like the concern taken out, and whether there were any. */
function withoutLookalikes(text: string, concern: Concern): { text: string; hadLookalike: boolean } {
  let result = text;
  for (const phrase of PADDED_RULES[concern].notThis) result = result.replaceAll(phrase, " | ");
  return { text: result, hadLookalike: result !== text };
}

/** Whether an ingredient has a concern, may have it (the name cannot tell), or does not. */
export type Finding = "has" | "maybe" | "none";

function findInWords(text: string, concern: Concern): Finding {
  const rules = PADDED_RULES[concern];
  if (containsAny(text, rules.has)) return "has";
  return containsAny(text, rules.maybe) ? "maybe" : "none";
}

/** What the matched food's USDA group says that its name may not. */
function findInGroup(food: Food, concern: Concern): Finding {
  const name = wordsOf(food.name);
  if (MIXED_GROUPS.has(food.group)) return "maybe";
  switch (food.group) {
    case "Sausages and Luncheon Meats":
      return concern === "meat" ? "has" : concern === "gluten" || concern === "dairy" ? "maybe" : "none";
    case "Dairy and Egg Products":
      if (name.startsWith(" egg")) return concern === "egg" ? "has" : "none";
      return concern === "dairy" ? "has" : "none";
    case "Baked Products":
      // USDA files baking soda, baking powder and yeast here too ("Leavening agents, ...").
      if (name.startsWith(" leavening")) return "none";
      if (concern === "gluten") return "has";
      return concern === "dairy" || concern === "egg" ? "maybe" : "none";
    case "Breakfast Cereals":
      return concern === "gluten" || concern === "honey" || concern === "dairy" ? "maybe" : "none";
    case "Soups, Sauces, and Gravies":
      return ["meat", "gluten", "dairy"].includes(concern) && containsAny(name, SOUP_WORDS) ? "maybe" : "none";
    default:
      return MEAT_GROUPS.has(food.group) && concern === "meat" ? "has" : "none";
  }
}

/** What one food name means for one concern, from the name first and then from the food it was matched to. */
function nameFinding(name: string, food: Food | null, concern: Concern, unknown: Finding): Finding {
  const nameWords = wordsOf(name);
  if (PADDED_QUALIFIERS.some(([words, cleared]) => cleared.includes(concern) && containsAny(nameWords, words))) {
    return "none";
  }
  const fromName = withoutLookalikes(nameWords, concern);
  const named = findInWords(fromName.text, concern);
  // A name that is clearly something else ("peanut butter", "tamari") is trusted over a food match that may be wrong.
  if (named !== "none" || fromName.hadLookalike) return named;
  if (!food) return BASICS.has(nameWords) || containsAny(nameWords, PLANT_STAPLES) ? "none" : unknown;
  // The food's name is not read where it would mislead: nut and seed "butters" and "milks" are not dairy, and the
  // refined soybean oil in USDA's fats and oils is not a soy allergen. "Nuts, almonds" starts with USDA's category.
  const plantMilkOrButter = concern === "dairy" && PLANT_GROUPS.has(food.group);
  const refinedOil = concern === "soy" && food.group === "Fats and Oils";
  const foodWords = wordsOf(food.name).replace(/^ nuts /, " ");
  const fromFood =
    plantMilkOrButter || refinedOil ? "none" : findInWords(withoutLookalikes(foodWords, concern).text, concern);
  const fromGroup = findInGroup(food, concern);
  if (fromFood === "has" || fromGroup === "has") return "has";
  return fromFood === "maybe" || fromGroup === "maybe" ? "maybe" : "none";
}

/** "paprika or cayenne pepper" -> ["paprika", "cayenne pepper"]; words that are not a food are dropped. */
function alternativesOf(name: string): string[] {
  return normalizeText(name)
    .split(/\s+or\s+|\s+\/\s+|(?<=[a-z])\/(?=[a-z])/)
    .map((part) => part.trim())
    .filter((part) => part.split(/[^a-z]+/).some((word) => word && !NOT_A_FOOD.has(word)));
}

/**
 * What one ingredient means for one concern. "A or B" is judged by each choice: when every choice has it, the
 * ingredient has it; when only some do ("butter or olive oil"), the recipe may or may not, depending on the cook.
 * `unknown` is the answer for a name that matches no food and none of the words: "maybe" for diets, which must be
 * sure; allergens report such ingredients as unchecked instead.
 */
export function ingredientFinding(
  ingredient: Ingredient,
  foods: FoodDb,
  concern: Concern,
  unknown: Finding = "maybe",
): Finding {
  if (ingredient.foodId !== undefined) {
    return nameFinding(ingredient.name, foods.get(ingredient.foodId), concern, unknown);
  }
  const choices = alternativesOf(ingredient.name);
  if (choices.length <= 1) return nameFinding(ingredient.name, foods.match(ingredient.name), concern, unknown);
  const findings = choices.map((choice) => nameFinding(choice, foods.match(choice), concern, unknown));
  if (findings.every((finding) => finding === "has")) return "has";
  return findings.some((finding) => finding !== "none") ? "maybe" : "none";
}

/**
 * True when the app could not look an ingredient up at all: some choice in its name matches no food and is not a
 * kitchen basic, so only its name was checked.
 */
export function isUnchecked(ingredient: Ingredient, foods: FoodDb): boolean {
  if (ingredient.foodId !== undefined) return false;
  const choices = alternativesOf(ingredient.name);
  return (choices.length ? choices : [ingredient.name]).some((choice) => {
    const words = wordsOf(choice);
    return !foods.match(choice) && !BASICS.has(words) && !containsAny(words, PLANT_STAPLES);
  });
}

/**
 * Whether the recipe fits each diet, judged from every ingredient. One ingredient that rules a diet out makes it
 * "no". An ingredient that may or may not (plain "stock", an ingredient with no food match) makes it "unsure",
 * unless the recipe's own source says it fits that diet: the author knows it meant vegetable stock. A source's
 * claim never outweighs an ingredient that clearly rules the diet out.
 */
export function recipeDietAnswers(
  recipe: Pick<Recipe, "ingredients" | "statedDiets">,
  foods: FoodDb,
): Record<Diet, DietAnswer> {
  const findings = new Map<Concern, Finding>();
  for (const concern of DIET_CONCERNS) {
    let worst: Finding = "none";
    for (const ingredient of recipe.ingredients) {
      const finding = ingredientFinding(ingredient, foods, concern);
      if (finding === "has") {
        worst = "has";
        break;
      }
      if (finding === "maybe") worst = "maybe";
    }
    findings.set(concern, worst);
  }
  const stated = new Set(recipe.statedDiets ?? []);
  const answers = {} as Record<Diet, DietAnswer>;
  for (const { key } of DIETS) {
    const concerns = CONCERNS_BY_DIET[key].map((concern) => findings.get(concern));
    const claimed = stated.has(key) || (stated.has("vegan") && (key === "vegetarian" || key === "dairy-free"));
    answers[key] = concerns.includes("has") ? "no" : concerns.includes("maybe") && !claimed ? "unsure" : "yes";
  }
  return answers;
}

/** The diets the recipe certainly fits. */
export function dietsOfRecipe(recipe: Pick<Recipe, "ingredients" | "statedDiets">, foods: FoodDb): Diet[] {
  const answers = recipeDietAnswers(recipe, foods);
  return DIETS.map((diet) => diet.key).filter((key) => answers[key] === "yes");
}

/** Whether a recipe fits one diet, and the ingredients that rule it out ("no") or leave it uncertain ("unsure"). */
export interface DietFit {
  diet: Diet;
  answer: DietAnswer;
  /** The ingredients behind a "no" or an "unsure", each once; empty for "yes". */
  ingredients: string[];
}

/** How the recipe stands against one diet, saying which ingredients decide it, so the answer can be explained. */
export function dietFit(recipe: Pick<Recipe, "ingredients" | "statedDiets">, diet: Diet, foods: FoodDb): DietFit {
  const answer = recipeDietAnswers(recipe, foods)[diet];
  if (answer === "yes") return { diet, answer, ingredients: [] };
  const deciding: Finding = answer === "no" ? "has" : "maybe";
  const names = recipe.ingredients
    .filter((ingredient) =>
      CONCERNS_BY_DIET[diet].some((concern) => ingredientFinding(ingredient, foods, concern) === deciding),
    )
    .map((ingredient) => ingredient.name);
  return { diet, answer, ingredients: [...new Set(names)] };
}

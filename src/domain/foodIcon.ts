/** The picture shown for a recipe that has no photo: an emoji for its kind of food, on a background colour. */
export interface FoodIcon {
  emoji: string;
  /** 0 to 4: which of the tile colours to use, the same for the same recipe every time. */
  tone: number;
}

const TONES = 5;
const DEFAULT_EMOJI = "🍽️";

/** The first rule that matches the recipe's name or category decides the emoji, so specific foods come first. */
const RULES: [RegExp, string][] = [
  [/\bice[- ]?cream|sorbet|gelato|sundae/i, "🍨"],
  [/\bsushi\b/i, "🍣"],
  [/\b(ramen|pho|udon|noodles?|lo mein|chow mein|vermicelli)\b/i, "🍜"],
  [/\b(spaghetti|pasta|lasagn[ae]|macaroni|linguine|fettuccine|gnocchi|ravioli|penne|carbonara)\b/i, "🍝"],
  [/\b(curry|dal|dhal|masala|korma|tikka)\b/i, "🍛"],
  [/\b(soup|broth|chowder|bisque|stew|goulash|casserole|chili|chilli|hotpot|gumbo)\b/i, "🍲"],
  [/\b(salad|slaw|coleslaw)\b/i, "🥗"],
  [/\b(pancakes?|waffles?|crepes?|crêpes?)\b/i, "🥞"],
  [/\b(pizza|focaccia)\b/i, "🍕"],
  [/\b(burger|hamburger|sloppy joe)/i, "🍔"],
  [/\b(taco|burrito|quesadilla|enchilada|fajita|nachos?)/i, "🌮"],
  [/\b(sandwich|sub|wrap|toast|bagel|panini)/i, "🥪"],
  [/\b(dumplings?|pierogi|empanadas?|samosas?|wontons?|gyoza|momos?)\b/i, "🥟"],
  [/\b(cookies?|biscuits?|brownies?|shortbread|macarons?)\b/i, "🍪"],
  [/\b(cupcakes?|muffins?)\b/i, "🧁"],
  [/\b(pie|tart|cobbler|crumble|crisp)\b/i, "🥧"],
  [/\b(cake|cheesecake|gateau|torte|pudding|custard|mousse|tiramisu)\b/i, "🍰"],
  [/\b(chocolate|fudge|truffles?|candy|caramel|toffee|brittle)\b/i, "🍫"],
  [/\b(croissants?|pastry|pastries|danish|doughnuts?|donuts?)\b/i, "🥐"],
  [/\b(bread|loaf|rolls?|buns?|baguette|flatbread|pita|naan|scones?|cornbread)\b/i, "🍞"],
  [/\b(porridge|oatmeal|oats|granola|cereal|muesli)\b/i, "🥣"],
  [/\b(rice|pilaf|pilau|risotto|biryani|jollof|paella|congee)\b/i, "🍚"],
  [/\b(omelet|omelette|eggs?|frittata|quiche|scrambled)\b/i, "🍳"],
  [/\b(bacon)\b/i, "🥓"],
  [/\b(shrimp|prawns?|crab|lobster|scallops?|calamari|squid|oysters?|mussels?)\b/i, "🍤"],
  [/\b(fish|salmon|tuna|cod|trout|haddock|tilapia|sardines?|anchov|seafood)/i, "🐟"],
  [/\b(chicken|turkey|duck|wings?|drumsticks?|poultry)\b/i, "🍗"],
  [/\b(beef|steak|lamb|pork|ribs?|ham|sausages?|meatballs?|meatloaf|meat|brisket|kebabs?|roast)\b/i, "🥩"],
  [/\b(potatoes?|fries|chips|hash ?browns?|mash)\b/i, "🥔"],
  [/\b(mushrooms?)\b/i, "🍄"],
  [/\b(tomato(?:es)?|ketchup|marinara)\b/i, "🍅"],
  [/\b(corn|polenta|grits)\b/i, "🌽"],
  [/\b(avocado|guacamole)\b/i, "🥑"],
  [/\b(cheese|fondue|mac and cheese)\b/i, "🧀"],
  [/\brum balls?\b/i, "🍫"],
  [/\b(coffee|tea|cocoa|latte|chai)\b/i, "☕"],
  [/\b(wine|sangria|beer|cider|liqueur|cocktail|punch|margarita|whisk(?:e)?y|rum)\b/i, "🍷"],
  [/\b(smoothie|juice|lemonade|shake|soda|ginger ale|drink|beverage|milkshake)/i, "🥤"],
  [
    /\b(vegetables?|veggies?|stir[- ]?fry|broccoli|carrots?|cabbage|spinach|kale|beans?|lentils?|peas|chickpeas?|tofu|falafel)\b/i,
    "🥦",
  ],
  [
    /\b(apples?|bananas?|berry|berries|strawberr|blueberr|raspberr|lemon|lime|orange|mango|peach|pear|plum|cherry|cherries|fruit|jam|compote)/i,
    "🍎",
  ],
  [
    /\b(sauce|dressing|dip|salsa|hummus|gravy|marinade|spread|pesto|relish|chutney|vinaigrette|syrup|paste|rub|seasoning)\b/i,
    "🥫",
  ],
  [/\b(popcorn|snack|nuts?|trail mix|crackers?|pretzels?)\b/i, "🍿"],
];

function stableNumber(text: string): number {
  let hash = 0;
  for (const character of text) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 100000;
  return hash;
}

/** The emoji and background colour for a recipe that has no photo. */
export function foodIcon(recipe: { title: string; category?: string }): FoodIcon {
  const text = `${recipe.title} ${recipe.category ?? ""}`;
  const emoji = RULES.find(([pattern]) => pattern.test(text))?.[1] ?? DEFAULT_EMOJI;
  return { emoji, tone: stableNumber(recipe.title) % TONES };
}

/** Single foods with a picture of their own, for Quick add. Checked against one part of a USDA name at a time. */
const SINGLE_FOOD_RULES: [RegExp, string][] = [
  [/\bbananas?\b/i, "🍌"],
  [/\bapples?\b/i, "🍎"],
  [/\b(oranges?|tangerines?|mandarin|clementines?)\b/i, "🍊"],
  [/\blemons?\b/i, "🍋"],
  [/\bgrapes?\b/i, "🍇"],
  [/\bstrawberr/i, "🍓"],
  [/\bblueberr/i, "🫐"],
  [/\bcherr(y|ies)\b/i, "🍒"],
  [/\bpeach(es)?\b/i, "🍑"],
  [/\bpears?\b/i, "🍐"],
  [/\bpineapples?\b/i, "🍍"],
  [/\b(watermelon|melons?|cantaloupe|honeydew)\b/i, "🍉"],
  [/\bmangos?(es)?\b/i, "🥭"],
  [/\bkiwi/i, "🥝"],
  [/\bcoconut/i, "🥥"],
  [/\bavocados?\b/i, "🥑"],
  [/\bcarrots?\b/i, "🥕"],
  [/\bbroccoli\b/i, "🥦"],
  [/\bcucumbers?\b/i, "🥒"],
  [/\bonions?\b/i, "🧅"],
  [/\bgarlic\b/i, "🧄"],
  [/\bpotato(es)?\b/i, "🥔"],
  [/\btomato(es)?\b/i, "🍅"],
  [/\b(coffee|espresso|tea)\b/i, "☕"],
  [/\bmilk\b/i, "🥛"],
  [/\begg\b/i, "🥚"],
  [/\bcheese\b/i, "🧀"],
  [/\bbutter\b/i, "🧈"],
  [/\b(yogurt|yoghurt)\b/i, "🥣"],
  [/\b(nuts?|almonds?|peanuts?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?)\b/i, "🥜"],
  [/\bhoney\b/i, "🍯"],
];

/** First words of USDA names that only say what kind of thing follows ("Beverages, coffee, brewed"). */
const GENERAL_FIRST_PARTS =
  /^(beverages?|alcoholic beverages?|spices|babyfood|snacks|candies|fast foods?|restaurant)\b/i;

/**
 * The picture for a single USDA food in Quick add: "Bananas, raw" is a banana and "Beverages, coffee, brewed" a
 * coffee, while "Pie, banana cream" stays a pie. Falls back to the recipe pictures.
 */
export function singleFoodIcon(name: string): FoodIcon {
  const parts = name.split(",").map((part) => part.trim());
  const first = parts[0] ?? name;
  const named = GENERAL_FIRST_PARTS.test(first) ? (parts[1] ?? first) : first;
  const own = SINGLE_FOOD_RULES.find(([pattern]) => pattern.test(named))?.[1];
  const recipeLike = foodIcon({ title: named });
  const emoji = own ?? (recipeLike.emoji === DEFAULT_EMOJI ? foodIcon({ title: name }).emoji : recipeLike.emoji);
  return { emoji, tone: stableNumber(name) % TONES };
}

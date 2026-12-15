import { closeSpelling } from "./spelling";
import type { Recipe } from "./types";

/**
 * Each cuisine's name as the app shows it, then the ways sources write it: TheMealDB says "France" or "United
 * States", Wikibooks pages link "Cuisine of India" or file a recipe under "Nigerian recipes". Regional styles of
 * one country count as that country ("Southern" and "Texas" are American). Whole continents ("African",
 * "European") are not cuisines here: they say too little to filter by.
 */
const CUISINES: [string, ...string[]][] = [
  [
    "American",
    "united states",
    "usa",
    "america",
    "american",
    "southern",
    "texas",
    "southwestern",
    "midwestern",
    "california",
    "new england",
    "cajun",
    "creole",
    "louisiana",
    "hawaii",
    "hawaiian",
    "soul food",
    "italian-american",
  ],
  [
    "British",
    "united kingdom",
    "uk",
    "britain",
    "british",
    "england",
    "english",
    "scotland",
    "scottish",
    "wales",
    "welsh",
  ],
  ["Irish", "ireland", "irish"],
  ["French", "france", "french"],
  ["Italian", "italy", "italian"],
  ["Spanish", "spain", "spanish"],
  ["Portuguese", "portugal", "portuguese"],
  ["Greek", "greece", "greek"],
  ["German", "germany", "german"],
  ["Austrian", "austria", "austrian"],
  ["Swiss", "switzerland", "swiss"],
  ["Dutch", "netherlands", "holland", "dutch"],
  ["Belgian", "belgium", "belgian"],
  ["Polish", "poland", "polish"],
  ["Russian", "russia", "russian"],
  ["Ukrainian", "ukraine", "ukrainian"],
  ["Hungarian", "hungary", "hungarian"],
  ["Czech", "czech republic", "czechia", "czech"],
  ["Slovak", "slovakia", "slovak"],
  ["Croatian", "croatia", "croatian"],
  ["Serbian", "serbia", "serbian"],
  ["Bulgarian", "bulgaria", "bulgarian"],
  ["Romanian", "romania", "romanian"],
  ["Albanian", "albania", "albanian"],
  ["Turkish", "turkey", "turkiye", "turkish"],
  ["Swedish", "sweden", "swedish"],
  ["Norwegian", "norway", "norwegian"],
  ["Danish", "denmark", "danish"],
  ["Finnish", "finland", "finnish"],
  ["Icelandic", "iceland", "icelandic"],
  ["Indian", "india", "indian"],
  ["Pakistani", "pakistan", "pakistani"],
  ["Bangladeshi", "bangladesh", "bangladeshi"],
  ["Sri Lankan", "sri lanka", "sri lankan"],
  ["Nepalese", "nepal", "nepalese", "nepali"],
  ["Chinese", "china", "chinese"],
  ["Japanese", "japan", "japanese"],
  ["Korean", "korea", "south korea", "korean"],
  ["Thai", "thailand", "thai"],
  ["Vietnamese", "vietnam", "vietnamese"],
  ["Filipino", "philippines", "filipino"],
  ["Indonesian", "indonesia", "indonesian"],
  ["Malaysian", "malaysia", "malaysian"],
  ["Singaporean", "singapore", "singaporean"],
  ["Mexican", "mexico", "mexican"],
  ["Tex-Mex", "tex-mex", "tex mex"],
  ["Caribbean", "caribbean"],
  ["Jamaican", "jamaica", "jamaican"],
  ["Trinidadian", "trinidad and tobago", "trinidad", "trinidadian"],
  ["Puerto Rican", "puerto rico", "puerto rican"],
  ["Cuban", "cuba", "cuban"],
  ["Brazilian", "brazil", "brazilian"],
  ["Peruvian", "peru", "peruvian"],
  ["Colombian", "colombia", "colombian"],
  ["Venezuelan", "venezuela", "venezuelan"],
  ["Argentinian", "argentina", "argentinian", "argentine"],
  ["Uruguayan", "uruguay", "uruguayan"],
  ["Chilean", "chile", "chilean"],
  ["Canadian", "canada", "canadian", "ontario", "quebec", "newfoundland"],
  ["Australian", "australia", "australian"],
  ["New Zealand", "new zealand"],
  ["Nigerian", "nigeria", "nigerian"],
  ["Ghanaian", "ghana", "ghanaian"],
  ["Ethiopian", "ethiopia", "ethiopian"],
  ["Kenyan", "kenya", "kenyan"],
  ["South African", "south africa", "south african"],
  ["Moroccan", "morocco", "moroccan"],
  ["Algerian", "algeria", "algerian"],
  ["Tunisian", "tunisia", "tunisian"],
  ["Egyptian", "egypt", "egyptian"],
  ["Lebanese", "lebanon", "lebanese"],
  ["Syrian", "syria", "syrian"],
  ["Israeli", "israel", "israeli"],
  ["Iranian", "iran", "persia", "iranian", "persian"],
  ["Iraqi", "iraq", "iraqi"],
  ["Saudi Arabian", "saudi arabia", "saudi arabian", "saudi"],
  ["Middle Eastern", "middle east", "middle eastern"],
  ["Jewish", "jewish"],
  ["Native American", "native american"],
];

/** Every cuisine the app knows, by name, A to Z. */
export const CUISINE_NAMES: readonly string[] = CUISINES.map(([label]) => label).sort((a, b) =>
  a.localeCompare(b, "en"),
);

const CUISINE_BY_NAME = new Map(
  CUISINES.flatMap(([label, ...names]) => [label.toLowerCase(), ...names].map((name) => [name, label] as const)),
);

/**
 * The cuisine a source's wording names, as the app shows it ("France" and "Cuisine of France" are both
 * "French"), or null when it names none the app knows, such as TheMealDB's "Unknown".
 */
export function cuisineName(text: string): string | null {
  const name = text
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^(?:cookbook:)?\s*cuisines? of\s+/, "")
    .replace(/\s+(?:cuisines?|recipes?|food)$/, "")
    .replace(/^the\s+/, "")
    .trim();
  return CUISINE_BY_NAME.get(name) ?? null;
}

/**
 * The cuisines that fit what someone typed, for finding one to choose: a name or a country starting with it, in any
 * capitals ("ital", "india"), then close spellings ("mexcan"). Empty when nothing is typed.
 */
export function findCuisines(typed: string): string[] {
  const words = typed.toLowerCase().trim();
  if (!words) return [];
  // A source's name that mentions another cuisine ("italian-american" for American) would offer the wrong one.
  const labels = CUISINES.map(([label]) => label.toLowerCase());
  const names = (label: string, aliases: string[]) => [
    label.toLowerCase(),
    ...aliases.filter((alias) => !labels.some((other) => other !== label.toLowerCase() && alias.includes(other))),
  ];
  const starts = CUISINES.filter(([label, ...aliases]) =>
    names(label, aliases).some((name) => name.startsWith(words)),
  ).map(([label]) => label);
  const close = CUISINES.filter(
    ([label, ...aliases]) =>
      !starts.includes(label) && names(label, aliases).some((name) => closeSpelling(words, name)),
  ).map(([label]) => label);
  const byName = (a: string, b: string) => a.localeCompare(b, "en");
  return [...starts.sort(byName), ...close.sort(byName)];
}

/**
 * Words that name a cuisine in a category such as "Turkish recipes". Only adjectives count here: "Turkey recipes" and
 * "Chile recipes" are about the bird and the pepper, not the countries.
 */
const CUISINE_ADJECTIVES = new Set([
  ...CUISINES.map(([label]) => label.toLowerCase()),
  ...["english", "scottish", "welsh", "persian", "nepali", "argentine", "cajun", "creole", "southern", "soul food"],
  ...["hawaiian", "tex mex", "southwestern", "midwestern"],
]);

/** The cuisine a category label names ("Nigerian recipes" -> "Nigerian"), or null. */
export function cuisineFromCategory(label: string): string | null {
  const name = label
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\s+(?:recipes?|cuisines?|food|dishes)$/, "")
    .trim();
  return CUISINE_ADJECTIVES.has(name) ? (CUISINE_BY_NAME.get(name) ?? null) : null;
}

/** The recipe's cuisine, or null when its source does not name one. */
export function cuisineOf(recipe: Pick<Recipe, "area">): string | null {
  return recipe.area ? cuisineName(recipe.area) : null;
}

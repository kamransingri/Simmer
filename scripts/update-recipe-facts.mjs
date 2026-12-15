// Works out, for every searchable recipe, which diets it certainly fits, which allergens it contains or may contain,
// and how its calories split between protein, carbs and fat, and writes public/recipe-facts.json. Run with: npm run update:facts
// Run it again after `npm run update:wikibooks` or after changing the rules in src/domain/diet.ts or
// src/domain/macros.ts or src/domain/allergens.ts. It reads the Wikibooks recipes from public/wikibooks.json and downloads TheMealDB's list
// (26 requests, free, no key). Checking every ingredient against the food data takes about 10 seconds, which is why
// the app does not do it on each visit.
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { ALLERGENS, allergenFacts, encodeAllergens } from "../src/domain/allergens";
import { DIETS, dietsOfRecipe } from "../src/domain/diet";
import { MACROS, macroLevel, macroShares } from "../src/domain/macros";
import { computeNutrition, FoodDb } from "../src/domain/nutrition";
import { fetchCatalog } from "../src/services/catalog";
import { fromStored } from "../src/services/wikibooks";

const OUTPUT_FILE = "public/recipe-facts.json";

const foods = new FoodDb(JSON.parse(readFileSync("public/foods.json", "utf8")));
const wikibooks = JSON.parse(readFileSync("public/wikibooks.json", "utf8")).recipes.map(fromStored);
console.log("Downloading TheMealDB's recipes...");
const mealdb = await fetchCatalog();

const diets = {};
const macros = {};
const allergens = {};
const allergenCounts = Object.fromEntries(ALLERGENS.map((allergen) => [allergen.key, 0]));
const dietCounts = Object.fromEntries(DIETS.map((diet) => [diet.key, 0]));
const levelCounts = Object.fromEntries(MACROS.map((macro) => [macro, { low: 0, medium: 0, high: 0 }]));
for (const recipe of [...mealdb, ...wikibooks]) {
  const fits = dietsOfRecipe(recipe, foods);
  if (fits.length) diets[recipe.id] = fits;
  for (const diet of fits) dietCounts[diet] += 1;
  const found = allergenFacts(recipe, foods);
  if (found.contains.length || found.mayContain.length) allergens[recipe.id] = encodeAllergens(found);
  for (const allergen of [...found.contains, ...found.mayContain]) allergenCounts[allergen] += 1;
  const shares = macroShares(computeNutrition(recipe, foods));
  if (!shares) continue;
  macros[recipe.id] = [shares.protein, shares.carbs, shares.fat];
  for (const macro of MACROS) levelCounts[macro][macroLevel(macro, shares[macro])] += 1;
}

const checked = mealdb.length + wikibooks.length;
const snapshot = { made: new Date().toISOString().slice(0, 10), checked, diets, macros, allergens };
writeFileSync(OUTPUT_FILE, JSON.stringify(snapshot));
console.log(`Checked ${mealdb.length} TheMealDB and ${wikibooks.length} Wikibooks recipes.`);
for (const { key, label } of DIETS) console.log(`  ${label}: ${dietCounts[key]}`);
for (const { key, label } of ALLERGENS) console.log(`  Contains or may contain ${label}: ${allergenCounts[key]}`);
console.log(`  Protein, carbs and fat worked out for ${Object.keys(macros).length} recipes:`);
for (const macro of MACROS) console.log(`    ${macro}: ${JSON.stringify(levelCounts[macro])}`);
console.log(`Wrote ${OUTPUT_FILE} (${Math.round(statSync(OUTPUT_FILE).size / 1024)} KB).`);

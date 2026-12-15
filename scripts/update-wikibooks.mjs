// Rebuilds public/wikibooks.json from the Wikibooks Cookbook. Run with: npm run update:wikibooks
// Pages are downloaded once into .cache/ (add --refresh to start over); the download can be stopped and
// resumed, and after it finishes the conversion can be re-run as often as needed without contacting Wikibooks.
// The recipe text on Wikibooks is CC BY-SA 4.0, so the file this writes is shared under the same license.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { wikitextToRecipe } from "../src/domain/wikitext";
import { toStored } from "../src/services/wikibooks";
import { fetchPageTexts, listRecipePages } from "../src/services/wikibooksApi";

const LIST_FILE = ".cache/wikibooks-list.json";
const PAGES_FILE = ".cache/wikibooks-pages.json";
const OUTPUT_FILE = "public/wikibooks.json";
const PHOTOS_FILE = ".cache/wikibooks-images.json"; // made by npm run update:wikibooks-images

function readJson(file, fallback) {
  return existsSync(file) && !process.argv.includes("--refresh") ? JSON.parse(readFileSync(file, "utf8")) : fallback;
}

async function downloadPages() {
  mkdirSync(".cache", { recursive: true });
  let listed = readJson(LIST_FILE, null);
  if (!listed) {
    console.log("Listing the recipe pages (about a minute)...");
    listed = await listRecipePages();
    writeFileSync(LIST_FILE, JSON.stringify(listed));
  }
  const pages = readJson(PAGES_FILE, []);
  const have = new Set(pages.map((page) => page.pageId));
  const missing = listed.map((page) => page.pageId).filter((id) => !have.has(id));
  console.log(`${listed.length} recipe pages; ${have.size} already downloaded, ${missing.length} to go.`);
  await fetchPageTexts(missing, (batch, done, total) => {
    pages.push(...batch);
    writeFileSync(PAGES_FILE, JSON.stringify(pages));
    console.log(`  ${done} of ${total}`);
  });
  return pages;
}

const pages = await downloadPages();

const photos = readJson(PHOTOS_FILE, {});
const recipes = [];
for (const page of pages) {
  const recipe = wikitextToRecipe(page.title, page.wikitext);
  if (recipe) recipes.push(toStored(page.pageId, recipe, photos[page.pageId]));
}
recipes.sort((a, b) => a.title.localeCompare(b.title, "en"));

const snapshot = {
  source: "Wikibooks Cookbook (en.wikibooks.org), https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents",
  license: "CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/",
  downloaded: new Date().toISOString().slice(0, 10),
  recipes,
};
writeFileSync(OUTPUT_FILE, JSON.stringify(snapshot));

const ingredients = recipes.flatMap((recipe) => recipe.ingredients);
const withAmount = ingredients.filter(([, qty]) => qty > 0).length;
const withServings = recipes.filter((recipe) => recipe.servings > 0).length;
console.log(
  `${pages.length} pages downloaded; ${recipes.length} became recipes, ${pages.length - recipes.length} were left out.`,
);
console.log(
  `${withAmount} of ${ingredients.length} ingredients have an amount; ${withServings} recipes state their servings.`,
);
console.log(`Wrote ${OUTPUT_FILE} (${Math.round(statSync(OUTPUT_FILE).size / 1024)} KB).`);

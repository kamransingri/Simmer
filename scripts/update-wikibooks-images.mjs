// Finds a free photo for each Wikibooks recipe and saves it in public/wikibooks.json. Run with: npm run update:wikibooks-images
// 1. A recipe's own photo: the picture its Wikibooks page names, looked up on Wikimedia Commons.
// 2. Otherwise a photo of the dish: the main picture of the Wikipedia article with the same name, only if the
//    article is about food. Photos must be free (CC BY, CC BY-SA, CC0 or public domain) and name their author.
// Answers are kept in .cache/ as they arrive, so a stopped run picks up where it stopped. Requests are paced
// under Wikimedia's limit, so the first run takes about half an hour.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  articleFitsRecipe,
  candidateArticleTitles,
  imageFileFromWikitext,
  isUsableArticleTitle,
} from "../src/domain/dishImages";
import { lookUpArticles, lookUpPhotos } from "../src/services/wikimediaImages";

const PAGES_FILE = ".cache/wikibooks-pages.json";
const SNAPSHOT_FILE = "public/wikibooks.json";
const PHOTO_CACHE = ".cache/images-commons.json"; // Commons file name -> photo that may be shown, or null
const ARTICLE_CACHE = ".cache/images-articles.json"; // asked Wikipedia title -> what it led to
const RESULT_FILE = ".cache/wikibooks-images.json"; // recipe page id -> chosen photo
const REVIEW_FILE = ".cache/wikibooks-images-review.txt";

function readJson(file, fallback) {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : fallback;
}

mkdirSync(".cache", { recursive: true });
const snapshot = readJson(SNAPSHOT_FILE, null);
const pages = new Map(readJson(PAGES_FILE, []).map((page) => [page.pageId, page]));
if (!snapshot || !pages.size) throw new Error("Run npm run update:wikibooks first.");

const photos = new Map(Object.entries(readJson(PHOTO_CACHE, {})));
const articles = new Map(Object.entries(readJson(ARTICLE_CACHE, {})));

async function findPhotos(files) {
  const wanted = [...new Set(files)].filter((file) => !photos.has(file));
  console.log(`Commons: ${wanted.length} files to look up (${files.length} asked about).`);
  await lookUpPhotos(wanted, (found, done, total) => {
    for (const [file, photo] of found) photos.set(file, photo);
    writeFileSync(PHOTO_CACHE, JSON.stringify(Object.fromEntries(photos)));
    console.log(`  files ${done} of ${total}`);
  });
}

// 1. Each recipe's own photo.
const recipes = snapshot.recipes;
const ownFile = new Map(
  recipes.map((recipe) => [recipe.pageId, imageFileFromWikitext(pages.get(recipe.pageId)?.wikitext ?? "")]),
);
await findPhotos([...ownFile.values()].filter(Boolean));
const ownPhoto = (recipe) => {
  const file = ownFile.get(recipe.pageId);
  return file ? (photos.get(file) ?? null) : null;
};

// 2. For the others, the Wikipedia article about the dish.
const needArticle = recipes.filter((recipe) => !ownPhoto(recipe));
const candidates = new Map(needArticle.map((recipe) => [recipe.pageId, candidateArticleTitles(recipe.title)]));
const titles = [...new Set([...candidates.values()].flat())].filter((title) => !articles.has(title));
console.log(`Wikipedia: ${titles.length} titles to look up for ${needArticle.length} recipes without their own photo.`);
await lookUpArticles(titles, (found, done, total) => {
  for (const [title, info] of found) articles.set(title, info);
  writeFileSync(ARTICLE_CACHE, JSON.stringify(Object.fromEntries(articles)));
  console.log(`  titles ${done} of ${total}`);
});

// An article may give its photo to a recipe only if it is about that dish and not a different one.
const usableArticle = (title, recipe) => {
  const info = articles.get(title);
  return info?.title &&
    info.pictureFile &&
    info.isFood &&
    !info.isDisambiguation &&
    isUsableArticleTitle(info.title) &&
    articleFitsRecipe(info.title, recipe.title)
    ? info
    : null;
};
await findPhotos(
  needArticle.flatMap((recipe) =>
    (candidates.get(recipe.pageId) ?? [])
      .map((title) => usableArticle(title, recipe)?.pictureFile?.replaceAll("_", " "))
      .filter(Boolean),
  ),
);

// 3. Choose a photo for each recipe: its own, else the first article that has a photo that may be shown.
const chosen = {};
const review = [];
for (const recipe of recipes) {
  const own = ownPhoto(recipe);
  if (own) {
    chosen[recipe.pageId] = own;
    review.push(`recipe   ${recipe.title}  <-  ${own.file} (${own.license}, ${own.by})`);
    continue;
  }
  for (const title of candidates.get(recipe.pageId) ?? []) {
    const info = usableArticle(title, recipe);
    const photo = info && photos.get(info.pictureFile.replaceAll("_", " "));
    if (info && photo) {
      chosen[recipe.pageId] = { ...photo, article: info.title };
      review.push(
        `dish     ${recipe.title}  <-  article "${info.title}", ${photo.file} (${photo.license}, ${photo.by})`,
      );
      break;
    }
  }
}
writeFileSync(RESULT_FILE, JSON.stringify(chosen));
writeFileSync(REVIEW_FILE, review.join("\n"));

for (const recipe of recipes) {
  if (chosen[recipe.pageId]) recipe.image = chosen[recipe.pageId];
  else delete recipe.image;
}
writeFileSync(SNAPSHOT_FILE, JSON.stringify(snapshot));

const own = Object.values(chosen).filter((photo) => !photo.article).length;
const dish = Object.values(chosen).filter((photo) => photo.article).length;
console.log(
  `${recipes.length} recipes: ${own} with their own photo, ${dish} with a photo of the dish, ${recipes.length - own - dish} without.`,
);
console.log(`The list to review is in ${REVIEW_FILE}.`);

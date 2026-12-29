# Developing Simmer

Notes for working on the code: checks, layout, where the data comes from, and publishing. For what the app is and how to run it, see the [README](../README.md).

## Check your work

```bash
npm run verify   # formatting and lint, type check, all tests, and a production build
npm test         # tests only
npm run lint     # formatting and lint only
npm run format   # fix formatting and import order automatically
```

Most tests check the app's rules and what each screen shows. `src/flows.test.ts` is different: it runs the whole app in a pretend browser ([happy-dom](https://github.com/capricorn86/happy-dom)) and uses it the way a person would, typing, pressing buttons and reloading, to check that the top search, the pantry, the filters and favorite cuisines keep working as new features are added. It uses a handful of made-up recipes instead of the real collections, so it needs no internet.

## How the code is organized

```
src/
  main.ts        starts the app and passes clicks, typing and forms to the screen that is showing
  account.ts     who is signed in, and when to sync; sync.ts does one round of it
  app.ts         state every screen shares: saved data, pop-up messages, nutrition food data
  router.ts      which screen the address (#/kitchen, #/recipe/...) points to
  pages/         one controller per screen: its own state, and what clicks and forms do
  views/         one file per screen that turns state into HTML (no browser needed, easy to test)
  domain/        the rules of the app, with no screens or browser in them:
                 nutrition, pantry matching, daily totals, recipe scaling, the recipe form, saved-data format
  services/      talking to the outside world: the TheMealDB recipe database and its local copy, the Wikibooks recipes
scripts/         update-wikibooks.mjs rebuilds public/wikibooks.json (npm run update:wikibooks),
                 update-wikibooks-images.mjs finds its photos (npm run update:wikibooks-images),
                 update-recipe-facts.mjs works out public/recipe-facts.json (npm run update:facts)
```

A new screen is a new `views/<name>.ts` plus a new `pages/<name>.ts` added to the list in `main.ts`. Things that are just calculations belong in `domain/` with a test next to them.

## Adding recipes

- **Search:** find a dish in the recipe database and open it.
- **Paste from a website:** on the New recipe page, copy a recipe from any page and paste its text. The form fills in so you can check it before saving.
- **Write your own:** the same page, by hand.

## Where things come from

- **Recipes you search for:** two free collections, searched together.
  - [TheMealDB](https://www.themealdb.com/api.php) (free test key, about 790 recipes). Search and the pantry filter download the whole collection once and keep a copy in the browser.
  - The [Wikibooks Cookbook](https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents) (about 3,500 recipes), saved with the app in `public/wikibooks.json`. Its text is shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), so that file is under the same license and every Wikibooks recipe page in the app credits the source and links to the original page, whose History tab lists the authors.
- **Photos:** every recipe card and page shows a picture. TheMealDB recipes use TheMealDB's photo. Wikibooks recipes use, in this order, the photo their own Wikibooks page names, then the main photo of the Wikipedia article about the same dish (only articles about food, and the line under the photo says "Photo of …" so it is clear it shows the dish rather than that exact recipe), and every photo shows its author and license (CC BY, CC BY-SA, CC0 or public domain) with a link to its page on Wikimedia Commons. A recipe with no free photo shows a tile with an emoji for its kind of food (`src/domain/foodIcon.ts`). On a saved recipe, "Add my photo" lets the person use a picture from their phone or computer; it is shrunk to at most 1200 pixels and kept in this browser (IndexedDB), and uploaded only to the person's own private account if they are signed in.
- **Updating the photos:** `npm run update:wikibooks-images` looks the photos up on Wikipedia and Commons (one request every 7 seconds, so the first run takes about an hour), keeps its answers in `.cache/` so a stopped run resumes, writes the photos into `public/wikibooks.json` and writes `.cache/wikibooks-images-review.txt`, a list of which photo each recipe got.
- **Updating the Wikibooks recipes:** `npm run update:wikibooks` downloads the recipe pages through Wikibooks' free API (one request every 7 seconds, which is under Wikimedia's limit for clients without contact details, so the first run takes about 10 minutes), keeps them in `.cache/`, and rewrites `public/wikibooks.json`. It can be stopped and run again, and re-running after changing how pages are read uses the saved download instead of contacting Wikibooks (`--refresh` starts over). Recipes it cannot read completely, such as one with an ingredient line it cannot make sense of, are left out instead of shown incomplete.
- **Search filters:** cuisine and course come from what each recipe's source says (TheMealDB's area and category; a Wikibooks page's "Cuisine of …" link and categories), so a recipe whose source names none is left out when that filter is on (`src/domain/cuisines.ts`, `src/domain/courses.ts`). Diets are checked ingredient by ingredient in `src/domain/diet.ts`: a recipe fits only when no ingredient rules the diet out and none is too vague to tell (plain "stock", "soy sauce" for gluten-free), unless its own source says it fits and nothing rules it out. Protein, carbs and fat are rated low, medium or high by their share of the recipe's calories (`src/domain/macros.ts`), only for recipes where every ingredient was counted. Allergens (peanuts, tree nuts, milk, eggs, fish, shellfish, wheat / gluten, soy, sesame) are found the same way in `src/domain/allergens.ts`, as "contains" or "may contain"; the profile hides both from search and recipe pages warn about them, but the app never says a recipe is free of an allergen. Checking every recipe takes about 10 seconds, so `npm run update:facts` does all three ahead of time and writes `public/recipe-facts.json`; run it again after `npm run update:wikibooks` or after changing the rules.
- **Nutrition:** USDA food data bundled in `public/foods.json`, loaded only on screens that show nutrition. Each ingredient is matched to a food, so the numbers are estimates, and you can change a match. The matching prefers leaving an ingredient blank to guessing: `src/domain/foodAliases.ts` lists the common foods, the harmless extra words for each, and names too vague to match, and `FoodDb.match` in `src/domain/nutrition.ts` applies them. To fix a wrong match, add the food there (find its id in `foods.json`) and a line to `src/domain/foodMatching.test.ts`.
- **Your recipes, folders, pantry, meal history and profile:** saved in this browser's local storage, with a version number so future versions can upgrade older saves. They stay on the device and browser you used, unless the person signs in to an account: then they are also kept in Supabase and are the same on every device (see [ACCOUNTS.md](ACCOUNTS.md)).

## Publishing

The app is live at **https://mise-recipe-box.netlify.app**, a free Netlify site. It is plain static files; `netlify.toml` says how to build them. To publish the latest version, from this folder:

```bash
npx netlify-cli deploy --build --prod
```

That builds the app and replaces the live site. It needs to be signed in to the Netlify account once on this computer (`npx netlify-cli login`, then Authorize in the browser) and linked to the site, which the `.netlify/` folder (kept out of git) does; on a fresh clone, run `npx netlify-cli link` and pick `mise-recipe-box` first. The site's Visitor access in Netlify must be public, or visitors get a Netlify sign-in page instead of the app.

### On Cloudflare

Simmer is also published at **https://simmer-recipes.pages.dev** (Cloudflare Pages), which will replace the Netlify address; `wrangler.jsonc` holds the settings. Sign in once with `npx wrangler@4 login`, then:

```bash
npm run publish:cloudflare
```

A new address starts with an empty Simmer in every browser, so download a backup from the old address first. It must also be added in Supabase (see [ACCOUNTS.md](ACCOUNTS.md), step 2).

Each browser keeps its own recipes, pantry and history, so the live site on a phone starts empty and does not share data with the laptop, unless accounts are set up and the person signs in on both.

### On the phone's home screen

Simmer can be added to a phone's home screen (iPhone: Safari, Share, Add to Home Screen; Android: Install app), where it opens full screen with its own icon. `public/manifest.webmanifest` gives its name, colours and icons; `public/sw.js` keeps the app on the phone after the first visit, so it opens quickly and works with a weak signal. Pages are fetched fresh whenever there is a signal, so a newly published version shows the next time the app is opened online. The icons in `public/icons` are drawn by `python scripts/make-icons.py` (needs Pillow); run it again after changing the drawing. The phone keeps the app only on the published site, never on `npm run dev`.

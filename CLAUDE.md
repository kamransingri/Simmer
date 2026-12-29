# Simmer

A recipe box web app, built and used by its owner.

## The app

Simmer is for people who find recipes on random websites and want one good place to keep them. You can write your own recipes or paste one from a website, search two free recipe collections (TheMealDB and the Wikibooks Cookbook), keep recipes in folders, and see macro and micro nutrients for each recipe, which is the main focus. Optional features: a pantry that finds recipes you can make from what you have, a profile of diets, allergies, dislikes and favorite cuisines that shapes search, daily nutrient totals and goals across meals, leftovers, a meal calendar, a shopping list, and cook mode with timers. It grew out of the "Mise" prototype on claude.ai.

`README.md` introduces the app; `docs/DEVELOPMENT.md` covers the code layout, where the data comes from, and publishing. `PLAN.md` has the history, what is next, and the reasons behind each decision.

## Platform and stack

- Web app, phone-friendly (it is used with a phone nearby while cooking) and used on a laptop. It installs to a phone's home screen (`public/manifest.webmanifest`, `public/sw.js`).
- TypeScript and Vite, with no UI framework: each screen has a view that turns state into HTML. Vitest for tests, happy-dom for click-through tests, Biome for formatting and lint.
- All data is kept in the browser: recipes, folders, pantry, meal history and profile in local storage, with a version number; photos in IndexedDB. Accounts are optional: signed in, the same data is also kept in Supabase and synced between devices (`docs/ACCOUNTS.md`).
- Nutrition comes from USDA food data bundled in `public/foods.json`. Recipes come from TheMealDB's free API and `public/wikibooks.json` (CC BY-SA 4.0).
- Hosted on Netlify at https://mise-recipe-box.netlify.app, published from this computer.

## Run, test, deploy

```bash
npm install
npm run dev          # http://localhost:5173; `npm run dev -- --host` to open it on a phone on the same Wi-Fi
npm run verify       # formatting and lint, type check, all tests, production build
npm test             # tests only
npm run format       # fix formatting and import order
npx netlify-cli deploy --build --prod   # publish the live site
```

`npm run update:wikibooks`, `npm run update:wikibooks-images` and `npm run update:facts` rebuild the bundled recipe data; they pause between requests on purpose to stay under Wikimedia's rate limit (see `docs/DEVELOPMENT.md`).

Code layout: `src/pages/` has one controller per screen, `src/views/` the HTML for each screen, `src/domain/` the app's rules with a test next to each, and `src/services/` the outside data sources. A new screen is `views/<name>.ts` plus `pages/<name>.ts`, added to the list in `main.ts`. `src/flows.test.ts` uses the whole app in happy-dom, with a handful of made-up recipes and no internet.

## Conventions

- **Never guess a number.** The app does not fill in what its source did not give: a recipe with unknown servings shows nutrition for the whole recipe and asks; an ingredient the matcher cannot place is left blank rather than guessed; timers are offered only for times a step states; and the app never says a recipe is free of an allergen.
- To fix a wrong food match, add the food to `src/domain/foodAliases.ts` and a line to `src/domain/foodMatching.test.ts`.
- Saved data carries a version number. A change to its shape needs an upgrade for older saves, with a test. The storage keys keep their old `mise.*` names so existing data is not lost.
- Every Wikibooks recipe and every photo credits its source, author and license.

## Working together

- **Collaboration style:** conversational. Claude does the coding; the owner steers and reviews. Explain code when asked.
- **Learning:** teach with examples, including where a thing works best and where it should not be used. Stop to explain when asked, and ask questions to clarify what the owner is trying to understand.
- **Standing correction:** the owner says what done looks like before asking for a change. That is the finish line: build toward it and check against it before saying the change is done. When a change comes without it, ask how they will know it works.
- **Expectations as tests:** where a test can check a "done looks like" sentence, it becomes click-through tests named in the owner's words; what only a person can judge is left for the owner to try.
- **Finishing a feature:** check it yourself first (`npm run verify`, then use it in the browser at laptop and phone width), then name one quick thing for the owner to try in the app and ask what happened. It is not done, in `PLAN.md` or a commit message, until they have tried it, unless they say to skip it.
- **When something is wrong:** ask what they did, what they expected and what happened before chasing a diagnosis.
- **Choices:** when you make a choice they did not ask for, say so in a sentence so they can overrule it (`PLAN.md` records these as "Claude's choices, open to change"). When corrected, take it and move on, and offer to record lasting corrections in this file.

## Keeping PLAN.md

`PLAN.md` is the running plan and history, and Claude keeps it. Read it at the start of every session and update it whenever something below changes, and before each commit, so someone who never saw the conversation can follow the project.

- **The app:** what it does, who it is for, and why.
- **Done:** features that work, newest last, one line each.
- **Next:** what to build next, in order.
- **Decisions:** each significant choice with the reason and the alternatives considered, with the owner's reasoning in their own terms.
- **Problems:** bugs or obstacles that took real effort, what caused them, and how they were resolved.

Keep entries short and dated. Do not invent progress or reasons; if a reason is unclear, ask.

## Git

- Commit when something works: it passes `npm run verify` and the owner has tried it. One logical change per commit, with a message that says why. Push after committing when the repository has a remote.
- When the owner stops for the day, update `PLAN.md` and commit even if something is unfinished, saying what is unfinished in the commit message and under **Next**.
- Never force-push, rewrite history or delete branches. Never commit secrets (`.env` files, keys, tokens) or build output.

## Code quality

- Use Biome's formatting and import order (`npm run format`). Treat type errors and lint warnings as bugs: fix the cause rather than suppressing them, and explain in a comment if one really is a false positive.
- Descriptive names (`fetchRecipes()`, not `getData()`; `RecipeDetail`, not `Screen2`).
- No dead code, commented-out code or `TODO`s that will not get done.
- Extract a helper when the same five or more lines repeat; three similar lines are fine.

## Testing

- Run `npm run verify` before every commit. If the build breaks, fix it before adding anything else.
- Test what matters to someone using the app: does search find it, does the form reject bad input, does saving survive a reload.
- When fixing a bug, add a test that would have caught it.
- No tests that only assert `true`.

## Usability

- Someone opening the app for the first time must be able to use it without being told how.
- Every screen handles loading, empty, populated and error states.
- Every action gives visible feedback: saving confirms, loading shows progress, errors say what went wrong and what to try.
- Keep patterns consistent across screens, text comfortable to read, and controls easy to hit on a phone.

## Security

- No secrets in source code; keep them in git-ignored files such as `.env`, or in Netlify's settings.
- Validate input: non-empty strings, numbers in range, well-formed URLs. Escape any text that comes from a recipe before putting it in HTML.
- HTTPS for every network request.
- Do not log personal data.

# Simmer

Simmer is a recipe box for people who find recipes all over the web and want one place to keep them, with the nutrition worked out for each one. Search thousands of free recipes or add your own, see calories, macros and key micronutrients per serving, and plan, log and shop for your meals. It is made to be used on a phone in the kitchen, and works on a laptop too.

<!-- Screenshot goes here -->

## Try it

Open **https://mise-recipe-box.netlify.app** on a phone or computer. No account is needed: everything you save stays in that browser. On a phone you can add it to your home screen (iPhone: Safari, Share, Add to Home Screen; Android: Install app).

What you can do:

- Search about 4,300 recipes by name, with filters for diet, course, cuisine, protein, carbs and fat; typos are fine.
- Write your own recipe, or paste one copied from any website and check it before saving.
- See nutrition per serving, scale a recipe, or work out the servings for a nutrient target.
- Keep recipes in folders, and set a profile of diets, allergies, foods you don't like and favorite cuisines.
- Keep a pantry and find what you can cook from it, with amounts so it knows whether you have enough.
- Log what you eat against daily goals for calories, protein, carbs and fat, with leftovers and a 7-day view.
- Plan meals on a calendar, build a shopping list, and cook step by step with timers.
- Dark mode, larger text, US or metric units, and a backup file you can restore.

Simmer never guesses a number: when a recipe doesn't say how many servings it makes, you see the whole recipe's nutrition and can enter the servings yourself.

## Run it from the code

You need [Node.js](https://nodejs.org) (LTS).

```bash
npm install
npm run dev       # open the address it prints, usually http://localhost:5173
npm run verify    # lint, type check, tests and a production build
```

To open it on a phone on the same Wi-Fi, run `npm run dev -- --host` and open the "Network" address it prints. [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) covers the code layout, the tests, updating the recipe data and publishing.

## Built with

- TypeScript and [Vite](https://vite.dev), with no UI framework
- [Vitest](https://vitest.dev) and [happy-dom](https://github.com/capricorn86/happy-dom) for tests, [Biome](https://biomejs.dev) for formatting and lint
- Browser storage for all personal data (local storage and IndexedDB); no server or accounts
- Hosted on [Netlify](https://www.netlify.com)

Recipes come from [TheMealDB](https://www.themealdb.com) and the [Wikibooks Cookbook](https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents). The Wikibooks recipes, in `public/wikibooks.json`, are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and each one links to its original page. Photos come from TheMealDB and Wikimedia Commons, with their authors and licenses shown in the app. Nutrition comes from USDA food data, so the numbers are estimates.

## How it was made

I built Simmer by directing [Claude Code](https://claude.com/claude-code): I decided what the app should do and what "done" looks like for each feature, tried the changes myself, and Claude wrote the code. [PLAN.md](PLAN.md) records each feature, decision and problem along the way.

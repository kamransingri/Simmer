# Simmer

Simmer is a recipe box for people who find recipes all over the web and want one place to keep them, with the nutrition worked out for each one. Search thousands of free recipes or add your own, see calories, macros and key micronutrients per serving, and plan, log and shop for your meals. It is made to be used on a phone in the kitchen, and works on a laptop too.

<!-- Screenshot goes here -->

## Try it

Open **https://simmer-recipes.pages.dev** on a phone or computer. No account is needed: everything you save stays in that browser. On a phone you can add it to your home screen (iPhone: Safari, Share, Add to Home Screen; Android: Install app).

Accounts, which keep the same recipes on every device, are still being tested, so signing in only works for invited testers for now.

## Features

- **Find recipes:** search about 4,300 by name, with filters for diet, course, cuisine, protein, carbs and fat; typos are fine. "What should I make tonight?" suggests three dinners from your pantry, leftovers and goals.
- **Add your own:** write a recipe, or paste one copied from any website and check it before saving.
- **Nutrition:** see it per serving, scale a recipe, or work out the servings for a nutrient target.
- **Keep them organized:** folders, your own star ratings and private notes, and sorting and filters such as "Highest rated", "Under 30 min" and "Everything in my pantry".
- **Your profile:** diets, allergies, foods you don't like and favorite cuisines shape what you are shown.
- **Pantry:** find what you can cook from what you have, with amounts so it knows whether you have enough, and use-by dates so food that is due soon gets used first.
- **Plan the week:** get a varied week of meals from saved and new recipes, cook one pot for several days, and see what to buy. You can also add single meals to the calendar.
- **Shopping list:** add what a recipe or a week is missing, and share the list as text.
- **Cook mode:** follow a recipe step by step, with timers.
- **Log what you eat:** track calories, protein, carbs and fat against daily goals, with leftovers and a 7-day view.
- **Settings:** dark mode, larger text, US or metric units, and a backup file you can restore.

Simmer never guesses a number: when a recipe doesn't say how many servings it makes, you see the whole recipe's nutrition and can enter the servings yourself.

## Run it from the code

You need [Node.js](https://nodejs.org) (LTS).

```bash
npm install
npm run dev       # open the address it prints, usually http://localhost:5173
npm run verify    # lint, type check, tests and a production build
```

To open it on a phone on the same Wi-Fi, run `npm run dev -- --host` and open the "Network" address it prints. [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) covers the code layout, the tests, updating the recipe data and publishing. Sign-in stays hidden unless you connect your own Supabase project, as described in [docs/ACCOUNTS.md](docs/ACCOUNTS.md).

## Built with

- TypeScript and [Vite](https://vite.dev), with no UI framework
- [Vitest](https://vitest.dev) and [happy-dom](https://github.com/capricorn86/happy-dom) for tests, [Biome](https://biomejs.dev) for formatting and lint
- Browser storage for all personal data (local storage and IndexedDB), and [Supabase](https://supabase.com) for optional accounts that sync it between devices
- Hosted on [Cloudflare Pages](https://pages.cloudflare.com)

Recipes come from [TheMealDB](https://www.themealdb.com) and the [Wikibooks Cookbook](https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents). The Wikibooks recipes, in `public/wikibooks.json`, are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and each one links to its original page. Photos come from TheMealDB and Wikimedia Commons, with their authors and licenses shown in the app. Nutrition comes from USDA food data, so the numbers are estimates.

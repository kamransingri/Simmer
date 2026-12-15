# Simmer superprompt: the next six phases

Written 2026-11-16 at the owner's request, from the ideas list Claude gave him that day. This is the brief Claude works from, one phase at a time. **After each phase Claude stops, shows the owner the result, and waits for his approval before starting the next.**

## Who Simmer is for and what it should feel like

Simmer is a recipe box and nutrition tracker for people who cook with a phone on the counter: they find recipes everywhere, want one place to keep them, and want to know what they're eating without doing maths. It should feel **calm, warm and quick**, like a well-kept kitchen notebook: soft cards, the cream and tomato palette, big readable text, nothing that needs explaining. Someone opening it cold must be able to use every feature without being told how.

The daily struggles these phases fix:

1. Logging food that isn't a recipe (a banana, a coffee, takeout), so daily totals are wrong.
2. Cooked food forgotten in the fridge (leftovers).
3. "What should I make tonight?", the most common kitchen question.
4. Planning a week of meals and shopping for it.
5. Food going bad in the pantry.
6. Eating the same meals again and rebuilding them every time.
7. Browsing a growing recipe collection and remembering what was good.

## Rules for every phase

These come from `CLAUDE.md` and the habits the owner and Claude settled on. They hold in every phase.

- **Start each phase by agreeing the finish line.** Claude proposes "done looks like" in the owner's terms (what he does in the app, what he sees), and changes nothing until he confirms it. The finish lines below are proposals, not agreements.
- **One feature at a time, end to end.** Rules in `src/domain/` with tests; HTML in `src/views/`; one controller per screen in `src/pages/`. Match the surrounding code's naming and comment style.
- **Keep the data safe.** Saved data stays under the `mise.v1` key. New fields are optional and cleaned in `loadData`, so older saves and backups still load. Anything new is also included in backups, and Undo is offered for anything that removes or replaces.
- **Phone first.** Design at 375 px, then check at 1280 px. Touch targets at least 44 px. Every screen handles its empty, loading, filled and error states, and every action shows visible feedback (a toast, with Undo where it removes something).
- **Look.** Use the soft-card style (`--radius-card`, `--shadow-soft`, `--hairline`), pill buttons and chips. Use the existing colour tokens, and add new ones as tokens, never as hex in a rule. Text wears ink colours, never a data colour. No new outlines or stripes.
- **Check before saying done.** `npm run verify` (Biome, types, tests, build) passes with no warnings. Each feature gets rule tests, view tests and, where it's a journey, a click-through test in `src/flows.test.ts`. Claude uses it in the browser pane at 375 and 1280 px with sample data, restores the test data afterwards, and fixes what it finds.
- **Finish each feature with one quick check for the owner** (under two minutes), then wait for his answer. A feature isn't done in `PLAN.md` until he has tried it.
- **Git and publishing only on his word.** Commit and push only when he says "commit and push". Publish to Netlify only when he says "publish it". Never force-push.
- **Record it.** `PLAN.md` gets a Done entry ("built, waiting…", then "the owner tried it…"), the Decisions (his reasons in his words, and Claude's choices marked "open to change"), and any Problems.
- **No new services.** No accounts, servers or API keys. Everything runs in the browser, with the nutrition data Simmer already has.

## The phase gate

At the end of every phase Claude:

1. Lists what was built, what was checked and what is left out, and names any choice the owner didn't make, so he can overrule it.
2. Gives him one quick check per feature in the phase.
3. Asks: **"Approve phase N and start phase N+1?"**, and does nothing more until he answers. He may also reorder, trim or skip phases.

---

## Phase 1: Look and feel foundations

**Why:** every later feature is built on these screens, so polishing them first means new features arrive looking finished. Classmates hesitated on some screens in the first test.

**Build:**

- **Design tokens pass.** Gather spacing (4/8/12/16/24), type sizes (body, small, h1–h3, numbers), radii and shadows into tokens on `:root`, then replace one-off values screen by screen. Nothing should move by more than a few pixels; the point is consistency.
- **Dark mode** in Settings: *Match my phone* (default), *Light*, *Dark*. Dark versions of every colour token, chosen (not just inverted) and checked for contrast, including the chart colours (re-run `validate_palette.js` against the dark surface).
- **Text size** in Settings: *Normal*, *Large*, *Larger*, scaling the root font size so every screen follows. Cook mode stays readable from arm's length at every size.
- **Screen headers.** Every screen gets the same pattern: a title, an optional one-line subtitle, and its main action in the same place (top right on a laptop, full width under the title on a phone).
- **Empty states.** Each one says what the screen is for and offers the one action that fills it (e.g. an empty pantry: "Add what's in your kitchen" with the add box focused).
- **First-time tips.** The first time someone opens Simmer, three or four short tips point at saving recipes, Today and the Calendar. "Skip" ends them, and Settings has "Show tips again".

**Proposed finish line:** *"On my phone I switch Simmer to dark mode and Larger text in Settings, and every screen I open looks right and is easy to read. Screens have their title and main button in the same place. On a fresh device, a few short tips show me where things are, and I can skip them."*

**Out of scope:** new features; changing what any screen does.

---

## Phase 2: Logging that matches real life

**Why:** a nutrition tracker is only as good as its logging, and real days include food that isn't a saved recipe.

**Build:**

- **Quick add on Today:** a search box over Simmer's food data ("banana", "oat milk", "cheddar"). Pick a food, set the amount (grams, or a common portion like "1 medium" where the data has one), choose a meal label, and add it. Its nutrients count toward the day like any meal. Typo-tolerant search, as the rest of the app has.
- **My usual foods:** star a quick-added food ("my usual coffee: 12 oz with 2% milk") so it's one tap next time. Starred foods sit at the top of Quick add.
- **Eat it again:** on Today, "Same as yesterday" copies yesterday's meals (with Undo), and each recent meal has "Again" to log it on the day shown.
- **Look:** Quick add opens as a sheet from the bottom on a phone and a panel on a laptop. A food row shows its name, the portion, and calories in ink with a small macro bar. Logged quick-add foods sit in "What you ate" beside recipes, marked with a small food icon.

**Proposed finish line:** *"On Today I tap Quick add, type 'banana', pick it, and it shows in What you ate with its calories counted in my goal bars. I star my usual coffee and next time add it with one tap. 'Same as yesterday' copies yesterday's meals."*

**Out of scope:** barcode scanning (needs a camera library and a product database); restaurant menus.

---

## Phase 3: Leftovers

**Why:** people cook four servings, eat one, and forget the rest until it's spoiled.

**Build:**

- After "I ate this" (from a recipe, Today or the Calendar), when servings are left, a toast asks: "Keep 3 servings as leftovers?" (Yes or No).
- **Leftovers on Today:** a card showing each leftover, how many servings and how old it is ("made 2 days ago"), with "Eat 1 serving" (logs it, nutrition already known) and "Throw out".
- **Safety nudge:** from day 3 the card says "Eat today or freeze"; past day 4 it says "Probably time to throw out". These are general guidance (USDA: 3–4 days in the fridge) with a short note, not a rule.
- Leftovers also show on the Calendar's week view as "Leftovers: Chicken Basquaise (2)", so planning can use them.
- **Look:** a soft card with a small fridge icon and the age as a quiet chip, which turns tomato on day 4.

**Proposed finish line:** *"After I log 1 serving of a 4-serving recipe, Simmer offers to keep 3 as leftovers. Today shows them with how old they are. 'Eat 1 serving' logs one with its nutrition. After 4 days the card tells me it's time to throw it out."*

---

## Phase 4: Deciding what to cook

**Why:** "what's for dinner?" is asked every day, and a growing collection gets hard to browse.

**Build:**

- **"What should I make tonight?"** at the top of For you: three suggestions ranked by:
  - what the pantry already has
  - what's left of today's goals ("you still need 60 g protein")
  - leftovers to use first
  - dislikes and allergies

  Each suggestion says why in one line, and "Show me others" refreshes.
- **Notes and stars on recipes:** 1–5 stars and a private note ("less salt next time") on any saved recipe, shown at the top of the recipe page.
- **Better browsing in My recipes:** sort by *Recently cooked*, *Highest rated*, *A–Z* or *Quickest*; filter by *Under 30 min* and *Has everything in my pantry*. Cooking time is estimated from the step timers Simmer already reads, and marked as an estimate.
- **Look:** suggestion cards with the photo, title, a "why" line and the time. Stars are drawn as a quiet row of small icons, the note is a tinted callout, and sorting and filtering are chips in one row above the list.

**Proposed finish line:** *"On For you I see three dinner ideas with a reason for each, based on my pantry and what's left of my goals today. I give a recipe 5 stars and a note, and My recipes can sort by my stars and show only recipes under 30 minutes."*

---

## Phase 5: The week, planned and shopped

**Why:** planning a week and buying for it is where people give up. Simmer already has the calendar, shopping list and pantry; this joins them up.

**Build:**

- **"Plan my week for me"** on the Calendar fills the empty dinner slots (or the slots chosen) for the next 7 days from saved recipes. It balances the goals, avoids repeating a recipe, reuses ingredients across days so less is wasted, and works leftovers in. It's shown as a preview to accept, swap one ("Something else"), or cancel. Nothing is saved until accepted.
- **Use-by dates in the pantry:** an optional date per item. A "Use soon" group sits at the top of the pantry, and recipes using those items come first in What can I make and in the week planner.
- **Share the shopping list** as plain text through the phone's share sheet, grouped by kind, for a roommate or a store trip. It uses the Web Share API, with "Copy" where sharing isn't available.
- **Look:** the week preview is a 7-row list (like the week view) with swap buttons. Use-soon items get a small calendar chip; the share button sits in the shopping list's header.

**Proposed finish line:** *"On the Calendar I tap 'Plan my week for me', see seven dinners that fit my goals and use my pantry, swap one I don't want, and accept. One tap puts what I'm missing on the shopping list, and I can share that list by text. Pantry items with a use-by date soon show at the top."*

---

## Phase 6: Cooking comfort and a final usability pass

**Why:** to finish with the moments in the kitchen, then check the whole app the way a stranger would.

**Build:**

- **Tick off ingredients** on the recipe page and in cook mode; the ticks last while cooking that recipe.
- **Oven temperatures** in step text shown in °F or °C to match the units setting ("180°C" → "350°F"), with tests on real recipe text.
- **Cook mode settings:** the timer picture (moved here from cook mode), timer sound and vibration, and keeping the screen awake.
- **Usability pass:**
  - Claude walks every journey at 375 px as a first-time user (find and save a recipe, log a meal, quick add, plan a week, shop, cook) and lists every hesitation, unclear word and dead end. It fixes them, and records anything left over.
  - Check keyboard and screen-reader basics (labels, focus order, headings), and that nothing scrolls sideways on a phone.
- **A second test with a new user:** a short script of 5 tasks for the owner to give someone who has not used Simmer, and a place in `PLAN.md` to record what they struggled with.

**Proposed finish line:** *"In cook mode I tick off ingredients and see oven temperatures in my units. Claude's walkthrough list is fixed or recorded. I have a 5-task script ready for a test with a new user."*

---

## After phase 6

Publish (on the owner's word), run the test with a new user, and plan the next round from what they struggled with.

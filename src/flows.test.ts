// @vitest-environment happy-dom
/**
 * Click-through tests: the whole app runs in a pretend browser and each test uses it the way a person would, typing,
 * pressing buttons and reloading the page. They guard the features Kamran relies on, so a new feature that breaks one
 * of them fails here. The recipe collections are replaced by a handful of known recipes, so nothing goes to the internet.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shiftDate, todayString } from "./domain/daily";
import { emptyData, persistData, saveRecipe } from "./domain/state";
import type { Recipe } from "./domain/types";

// Each test starts the whole app, which takes a second or more; on a busy computer that passed the usual 5-second
// limit, so these get longer. A real hang still fails.
vi.setConfig({ testTimeout: 20_000 });

const recipes = vi.hoisted(() => {
  const recipe = (id: number, title: string, area: string, foods: string[]) => ({
    id: `mealdb-${id}`,
    title,
    servings: 4,
    ingredients: foods.map((name) => ({ name, qty: 1, unit: "" as const, note: "" })),
    steps: ["Cook it."],
    source: "mealdb" as const,
    area,
  });
  return [
    recipe(1, "Chicken Curry", "Indian", ["chicken", "curry powder", "onion"]),
    recipe(2, "Chicken Soup", "American", ["chicken", "carrot", "celery"]),
    recipe(3, "Chicken Parmesan", "Italian", ["chicken", "parmesan", "tomato"]),
    recipe(4, "Garlic Pasta", "Italian", ["pasta", "garlic"]),
    recipe(5, "Chocolate Mousse", "French", ["chocolate", "cream", "sugar"]),
    recipe(6, "Salmon Teriyaki", "Japanese", ["salmon fillets", "soy sauce"]),
    recipe(7, "Baked Cod", "Spanish", ["cod", "lemon"]),
    recipe(8, "Garlic Shrimp", "Spanish", ["shrimp", "garlic"]),
    recipe(9, "Thai Dressing", "Thai", ["fish sauce", "lime"]),
  ];
});

vi.mock("./services/searchData", () => {
  const data = {
    mealdb: recipes,
    wikibooks: [],
    facts: { diets: new Map(), macros: new Map(), allergens: new Map() },
    incomplete: false,
    factsMissing: false,
  };
  return { loadSearchData: async () => data, searchData: () => data };
});

/** Ways to remove the listeners the app added, so a "reload" starts a fresh app instead of running two at once. */
const cleanups: (() => void)[] = [];

/**
 * Records every listener the app adds to the page for as long as it runs (some are added after it starts, such as
 * the suggestion lists'), so closing it removes them all.
 */
function trackListeners(target: Document | Window): void {
  const add = target.addEventListener;
  target.addEventListener = function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) {
    cleanups.push(() => target.removeEventListener(type, listener, options));
    add.call(this, type, listener, options);
  } as typeof add;
  cleanups.push(() => {
    target.addEventListener = add;
  });
}

function closeApp(): void {
  // Newest first, so the original addEventListener is put back only after every listener is removed.
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
}

/** Opens the app on a screen, as typing its address or reloading the page would. What was saved is kept. */
async function openApp(hash: string): Promise<void> {
  closeApp();
  document.body.innerHTML = '<div id="app"></div>';
  location.hash = hash;
  vi.resetModules();
  trackListeners(document);
  trackListeners(window);
  await import("./main");
  await settle();
}

const screen = () => document.querySelector("main")?.textContent ?? "";

function find<T extends HTMLElement = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Nothing on the screen matches ${selector}`);
  return element;
}

async function click(selector: string): Promise<void> {
  find(selector).click();
  await settle();
}

async function type(selector: string, text: string): Promise<void> {
  const box = find<HTMLInputElement>(selector);
  box.focus();
  box.value = text;
  box.dispatchEvent(new Event("input", { bubbles: true }));
  await settle();
}

async function submit(selector: string): Promise<void> {
  find<HTMLFormElement>(selector).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await settle();
}

/** Lets the app finish what it started: redraws, address changes and searches. */
async function settle(): Promise<void> {
  for (let round = 0; round < 5; round++) await new Promise((resolve) => setTimeout(resolve, 0));
}

/** The titles of the recipe cards on the screen, top to bottom. */
const cardTitles = () =>
  [...document.querySelectorAll("main .card h3, main .match h4")].map((h) => h.textContent?.trim());

/** The words on the pantry result card for a recipe. */
function matchCardText(title: string): string {
  const card = [...document.querySelectorAll("main .match")].find(
    (match) => match.querySelector("h4")?.textContent?.trim() === title,
  );
  if (!card) throw new Error(`No result card for ${title}`);
  return card.textContent ?? "";
}

beforeEach(() => {
  localStorage.clear();
  // The nutrition data is not needed here; refusing it keeps the tests off the internet.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("", { status: 404 })),
  );
});

afterEach(() => {
  closeApp();
  vi.unstubAllGlobals();
});

describe("What should I make tonight?", () => {
  it("shows three ideas with a reason each at the top of For you, and Show me others brings new ones", async () => {
    localStorage.setItem("mise.tipsSeen", "1");
    // The stand-in recipes are too small to be found dinners, so they're saved as the person's own.
    persistData(
      localStorage,
      recipes.reduce((data, recipe) => saveRecipe(data, recipe), emptyData()),
    );
    await openApp("#/home");
    await vi.waitFor(() => expect(document.querySelectorAll(".idea-card")).toHaveLength(3));
    expect(find(".tonight").textContent).toContain("What should I make tonight?");
    expect(document.querySelectorAll(".idea-why")).toHaveLength(3);
    const first = [...document.querySelectorAll(".idea-title")].map((title) => title.textContent);
    await click('[data-action="tonight-others"]');
    const next = [...document.querySelectorAll(".idea-title")].map((title) => title.textContent);
    expect(next.length).toBeGreaterThan(0);
    expect(next).not.toEqual(first);
  });
});

describe("the search in the top bar", () => {
  it("shows every recipe with a general word when Enter is pressed without choosing a suggestion", async () => {
    await openApp("#/home");
    await type('.top-search input[name="query"]', "chicken");
    await submit('[data-form="top-search"]');
    await vi.waitFor(() => expect(cardTitles().length).toBeGreaterThan(0));
    expect(location.hash).toBe("#/search");
    expect(cardTitles()).toEqual(expect.arrayContaining(["Chicken Curry", "Chicken Soup", "Chicken Parmesan"]));
    expect(cardTitles()).not.toContain("Chocolate Mousse");
    // The words stay in the box, so the person can see what they searched for.
    expect(find<HTMLInputElement>('.top-search input[name="query"]').value).toBe("chicken");
  });
});

describe("the pantry", () => {
  it("keeps a food after a reload, and See what I can make finds recipes that use it", async () => {
    await openApp("#/pantry");
    await type('[data-form="pantry-add"] input[name="items"]', "pasta");
    await submit('[data-form="pantry-add"]');
    expect(find("#pantry-list").textContent).toContain("pasta");

    await openApp("#/pantry");
    expect(find("#pantry-list").textContent).toContain("pasta");

    await click('[data-action="cook-with-pantry"]');
    await vi.waitFor(() => expect(cardTitles()).toContain("Garlic Pasta"));
    expect(location.hash).toBe("#/search");
    expect(cardTitles()).not.toContain("Chocolate Mousse");
  });

  it("with fish in the pantry, See what I can make lists salmon and cod recipes and says which fish each asks for", async () => {
    await openApp("#/pantry");
    await type('[data-form="pantry-add"] input[name="items"]', "fish, garlic");
    await submit('[data-form="pantry-add"]');
    await click('[data-action="cook-with-pantry"]');
    await vi.waitFor(() => expect(cardTitles()).toContain("Salmon Teriyaki"));
    expect(cardTitles()).toContain("Baked Cod");
    expect(matchCardText("Salmon Teriyaki")).toContain("Using your fish for the salmon fillets");
    expect(matchCardText("Baked Cod")).toContain("Using your fish for the cod");
  });

  it("shows pantry items with a use-by date soon at the top, and recipes that use them first", async () => {
    await openApp("#/pantry");
    await type('[data-form="pantry-add"] input[name="items"]', "pasta, garlic, fish");
    await submit('[data-form="pantry-add"]');
    expect(document.querySelector(".use-soon")).toBeNull();
    await click('[data-action="edit-pantry-item"][data-name="fish"]');
    find<HTMLInputElement>('[data-form="pantry-edit"] [name="useBy"]').value = shiftDate(todayString(), 1);
    await submit('[data-form="pantry-edit"]');
    await openApp("#/pantry"); // still there after a reload
    expect(find(".use-soon").textContent).toMatch(/Use soon\s*1[\s\S]*fish\s*Use by tomorrow/);
    expect(find("#pantry-list").firstElementChild?.className).toBe("use-soon");

    await click('[data-action="cook-with-pantry"]');
    await vi.waitFor(() => expect(cardTitles()).toContain("Garlic Pasta"));
    expect(find("h3.group").textContent).toBe("Use soon");
    expect(["Salmon Teriyaki", "Baked Cod"]).toContain(cardTitles()[0]);
    expect(find("a.match").textContent).toContain("Uses your fish (use by tomorrow)");
  });

  it("with fish in the pantry, a shrimp recipe still counts the shrimp as missing, and fish sauce isn't covered", async () => {
    await openApp("#/pantry");
    await type('[data-form="pantry-add"] input[name="items"]', "fish, garlic");
    await submit('[data-form="pantry-add"]');
    await click('[data-action="cook-with-pantry"]');
    await vi.waitFor(() => expect(cardTitles()).toContain("Garlic Shrimp"));
    expect(matchCardText("Garlic Shrimp")).toContain("Missing: shrimp");
    expect(cardTitles()).not.toContain("Thai Dressing");
  });
});

describe("the filters", () => {
  it("narrows the results to a chosen cuisine, says so on its line, and widens them again when it is removed", async () => {
    await openApp("#/search");
    await click('[data-action="toggle-filters"]');
    await click('[data-action="toggle-filter-group"][data-filter-group="cuisine"]');
    await vi.waitFor(() => find('[data-group="cuisine"][data-value="Italian"]'));
    await click('[data-group="cuisine"][data-value="Italian"]');
    await vi.waitFor(() => expect(cardTitles()).toContain("Garlic Pasta"));
    expect([...cardTitles()].sort()).toEqual(["Chicken Parmesan", "Garlic Pasta"]);
    expect(find('[data-filter-group="cuisine"] .filter-summary').textContent).toBe("Italian");

    await click('[aria-label="Remove filter: Italian"]');
    expect(cardTitles()).toEqual([]);
    expect(find('[data-filter-group="cuisine"] .filter-summary').textContent).toBe("Any");
  });

  it("combines a filter with words typed in the search", async () => {
    await openApp("#/search");
    await type('.top-search input[name="query"]', "chicken");
    await submit('[data-form="top-search"]');
    await vi.waitFor(() => expect(cardTitles()).toContain("Chicken Curry"));
    await click('[data-action="toggle-filters"]');
    await click('[data-action="toggle-filter-group"][data-filter-group="cuisine"]');
    await vi.waitFor(() => find('[data-group="cuisine"][data-value="Indian"]'));
    await click('[data-group="cuisine"][data-value="Indian"]');
    await vi.waitFor(() => expect(cardTitles()).toEqual(["Chicken Curry"]));
  });
});

describe("favorite cuisines in the profile", () => {
  it("finds one by typing, keeps it after a reload, and puts its recipes first in search", async () => {
    await openApp("#/profile");
    await type('[data-role="cuisine-find"]', "ital");
    await click('#cuisine-results [data-value="Italian"]');
    expect(find('[data-group="cuisine"][data-value="Italian"]').getAttribute("aria-pressed")).toBe("true");

    await openApp("#/profile");
    expect(find('[data-group="cuisine"][data-value="Italian"]').getAttribute("aria-pressed")).toBe("true");

    await type('.top-search input[name="query"]', "chicken");
    await submit('[data-form="top-search"]');
    await vi.waitFor(() => expect(cardTitles().length).toBe(3));
    expect(cardTitles()[0]).toBe("Chicken Parmesan");
    expect(screen()).toContain("★ a favorite cuisine");
  });
});

describe("a fresh device", () => {
  it("shows a drawing, a line and a button on every screen that has nothing yet", async () => {
    for (const hash of ["#/kitchen", "#/pantry", "#/shopping", "#/day", "#/calendar"]) {
      await openApp(hash);
      const empty = document.querySelectorAll("main .empty");
      expect(empty.length, hash).toBeGreaterThan(0);
      for (const box of empty) {
        expect(box.querySelector(".empty-art svg"), hash).not.toBeNull();
        expect(box.querySelector("p")?.textContent?.trim(), hash).toBeTruthy();
      }
      expect(document.querySelector("main .empty .btn"), hash).not.toBeNull();
    }
  });

  it("puts the cursor in the add box when an empty Pantry's Add a food is pressed", async () => {
    await openApp("#/pantry");
    await click('[data-action="focus-add"]');
    expect(document.activeElement).toBe(find('[data-form="pantry-add"] input[name="items"]'));
  });
});

describe("the first-time tips", () => {
  const tip = () => document.querySelector(".tip")?.textContent ?? "";

  it("walks through four tips with Next and Done, and stays gone after a reload", async () => {
    await openApp("#/home");
    expect(tip()).toContain("Tip 1 of 4");
    expect(tip()).toContain("Find any dish here");
    for (const step of [2, 3, 4]) {
      await click('.tip [data-tip="next"]');
      expect(tip()).toContain(`Tip ${step} of 4`);
    }
    expect(find('.tip [data-tip="next"]').textContent).toBe("Done");
    await click('.tip [data-tip="next"]');
    expect(document.querySelector(".tip")).toBeNull();

    await openApp("#/home");
    expect(document.querySelector(".tip")).toBeNull();
  });

  it("stops with Skip, and Settings' Show tips again starts them from the first", async () => {
    await openApp("#/day");
    await click('.tip [data-tip="skip"]');
    expect(document.querySelector(".tip")).toBeNull();

    await openApp("#/settings");
    expect(document.querySelector(".tip")).toBeNull();
    await click('[data-action="show-tips"]');
    expect(tip()).toContain("Tip 1 of 4");
  });

  it("doesn't start on a device that already has something saved", async () => {
    await openApp("#/pantry");
    await type('[data-form="pantry-add"] input[name="items"]', "pasta");
    await submit('[data-form="pantry-add"]');

    await openApp("#/home");
    expect(document.querySelector(".tip")).toBeNull();
  });
});

describe("Quick add on Today", () => {
  /** A tiny food list served in place of foods.json: a banana and a coffee, per 100 g. */
  const foods = {
    groups: ["Fruits", "Beverages"],
    foods: [
      [
        1,
        "Bananas, raw",
        0,
        [89, 1.1, 22.8, 0.3, 2.6, 12.2, 1, 358, 5, 0.3, 8.7, 0],
        [[1, 'medium (7" to 7-7/8" long)', 118]],
      ],
      [2, "Beverages, coffee, brewed", 1, [1, 0.1, 0, 0, 0, 0, 2, 49, 2, 0, 0, 0], [[8, "fl oz", 237]]],
    ],
  };

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("foods.json") ? Response.json(foods) : new Response("", { status: 404 }),
      ),
    );
  });

  it("finds a misspelt food, adds one medium to the day with its calories, and keeps it after a reload", async () => {
    localStorage.setItem("mise.tipsSeen", "1");
    await openApp("#/day");
    await click('[data-action="quick-open"]');
    await type('[data-role="quick-search"]', "bananna");
    await vi.waitFor(() => expect(find("#quick-results").textContent).toContain("Bananas, raw"));
    expect(find("#quick-results").textContent).toContain('Showing foods for "banana"');

    await click('[data-action="quick-pick"][data-food-id="1"]');
    expect(find<HTMLInputElement>('[data-role="quick-amount"]').value).toBe("1");
    expect(find("#quick-preview").textContent).toContain("105 kcal");
    await submit('[data-form="quick-add"]');

    expect(document.querySelector(".sheet")).toBeNull();
    expect(find("#day-meals").textContent).toContain("Bananas, raw");
    expect(find("#day-meals").textContent).toContain("118 g · 105 kcal");
    expect(find(".day-totals").textContent).toContain("105");

    await openApp("#/day");
    expect(find("#day-meals").textContent).toContain("Bananas, raw");
  });

  it("won't add an amount of zero, and says why", async () => {
    localStorage.setItem("mise.tipsSeen", "1");
    await openApp("#/day");
    await click('[data-action="quick-open"]');
    await type('[data-role="quick-search"]', "coffee");
    await vi.waitFor(() => expect(document.querySelector('[data-food-id="2"]')).not.toBeNull());
    await click('[data-action="quick-pick"][data-food-id="2"]');
    await type('[data-role="quick-amount"]', "0");
    expect(find("#quick-preview").textContent).toContain("Enter an amount above 0");
    await submit('[data-form="quick-add"]');
    expect(document.querySelector(".sheet")).not.toBeNull();
    expect(find("#day-meals").textContent).not.toContain("coffee");
  });
});

describe("my usual foods", () => {
  const foods = {
    groups: ["Beverages"],
    foods: [[2, "Beverages, coffee, brewed", 0, [1, 0.1, 0, 0, 0, 0, 2, 49, 2, 0, 0, 0], [[8, "fl oz", 237]]]],
  };

  beforeEach(() => {
    localStorage.setItem("mise.tipsSeen", "1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("foods.json") ? Response.json(foods) : new Response("", { status: 404 }),
      ),
    );
  });

  async function quickAddCoffee(star: boolean): Promise<void> {
    await click('[data-action="quick-open"]');
    await type('[data-role="quick-search"]', "coffee");
    await vi.waitFor(() => expect(document.querySelector('[data-food-id="2"]')).not.toBeNull());
    await click('[data-action="quick-pick"][data-food-id="2"]');
    if (star) {
      const box = find<HTMLInputElement>('[data-role="quick-usual"]');
      box.checked = true;
      box.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await submit('[data-form="quick-add"]');
  }

  it("stars a coffee from What you ate, then adds it again in one tap, also after a reload", async () => {
    await openApp("#/day");
    await quickAddCoffee(false);
    expect(document.querySelectorAll("#day-meals .meal-row")).toHaveLength(1);
    expect(document.querySelector(".usual-chip")).toBeNull();

    await click('[data-action="entry-star"]');
    expect(find('[data-action="entry-star"]').getAttribute("aria-pressed")).toBe("true");
    expect(find(".usual-chip").textContent).toContain("Coffee, brewed");

    await openApp("#/day");
    await click(".usual-chip");
    expect(document.querySelectorAll("#day-meals .meal-row")).toHaveLength(2);
  });

  it("saves one as a usual food while adding it, and lists it at the top of Quick add", async () => {
    await openApp("#/day");
    await quickAddCoffee(true);
    expect(find(".usual-chip").textContent).toContain("Coffee, brewed");

    await click('[data-action="quick-open"]');
    expect(find(".usual-section").textContent).toContain("Your usual foods");
    await click('.usual-item [data-action="usual-add"]');
    expect(document.querySelector(".sheet")).toBeNull();
    expect(document.querySelectorAll("#day-meals .meal-row")).toHaveLength(2);
  });
});

describe("eating it again", () => {
  const foods = {
    groups: ["Beverages"],
    foods: [[2, "Beverages, coffee, brewed", 0, [1, 0.1, 0, 0, 0, 0, 2, 49, 2, 0, 0, 0], [[8, "fl oz", 237]]]],
  };

  beforeEach(() => {
    localStorage.setItem("mise.tipsSeen", "1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("foods.json") ? Response.json(foods) : new Response("", { status: 404 }),
      ),
    );
  });

  /** Goes to yesterday and quick-adds a coffee there, then comes back to today. */
  async function coffeeYesterday(): Promise<void> {
    await openApp("#/day");
    await click('[data-action="day-prev"]');
    await click('[data-action="quick-open"]');
    await type('[data-role="quick-search"]', "coffee");
    await vi.waitFor(() => expect(document.querySelector('[data-food-id="2"]')).not.toBeNull());
    await click('[data-action="quick-pick"][data-food-id="2"]');
    await submit('[data-form="quick-add"]');
    await click('[data-action="day-today"]');
  }

  it('copies the meals of the day before with "Same as yesterday", and Undo takes them back', async () => {
    await coffeeYesterday();
    expect(document.querySelectorAll("#day-meals .meal-row")).toHaveLength(0);
    await click('[data-action="day-copy"]');
    expect(document.querySelectorAll("#day-meals .meal-row")).toHaveLength(1);
    expect(find(".toast").textContent).toContain("Copied 1 meal from yesterday to today");
    // Once copied, it isn't offered again.
    expect(document.querySelector('[data-action="day-copy"]')).toBeNull();

    await click("button.toast-undo");
    expect(document.querySelectorAll("#day-meals .meal-row")).toHaveLength(0);
    expect(document.querySelector('[data-action="day-copy"]')).not.toBeNull();
  });

  it('logs a recent meal again from Quick add with "Again"', async () => {
    await coffeeYesterday();
    await click('[data-action="quick-open"]');
    expect(find(".sheet").textContent).toContain("Recent meals");
    await click('[data-action="meal-again"]');
    expect(document.querySelector(".sheet")).toBeNull();
    expect(find("#day-meals").textContent).toContain("Beverages, coffee, brewed");
  });
});

describe("leftovers", () => {
  // Any food data will do: the recipe's nutrients only need to have loaded, not to be right.
  const foods = {
    groups: ["Beverages"],
    foods: [[2, "Beverages, coffee, brewed", 0, [1, 0.1, 0, 0, 0, 0, 2, 49, 2, 0, 0, 0], [[8, "fl oz", 237]]]],
  };

  beforeEach(() => {
    localStorage.setItem("mise.tipsSeen", "1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("foods.json") ? Response.json(foods) : new Response("", { status: 404 }),
      ),
    );
  });

  /** Saves a 4-serving Chicken Curry, then eats 1 serving of it today from its recipe page. */
  async function eatOneServing(): Promise<void> {
    const curry: Recipe = {
      id: "own-curry",
      title: "Chicken Curry",
      servings: 4,
      ingredients: [{ name: "chicken", qty: 1, unit: "", note: "" }],
      steps: ["Cook it."],
      source: "own",
    };
    persistData(localStorage, saveRecipe(emptyData(), curry));
    await openApp("#/recipe/own-curry");
    await click('[data-action="toggle-eat"]');
    await vi.waitFor(() => expect(document.querySelector('[data-form="log-meal"]')).not.toBeNull());
    await submit('[data-form="log-meal"]');
  }

  it("offers to keep the 3 servings left after eating 1 of 4, and Today lists them after Yes", async () => {
    await eatOneServing();
    expect(find(".toast").textContent).toContain("Keep 3 servings of Chicken Curry as leftovers?");
    await click('.toast [data-answer="yes"]');
    expect(find(".toast").textContent).toContain("Kept 3 servings of Chicken Curry as leftovers");

    await openApp("#/day");
    expect(find("#day-leftovers").textContent).toContain("Chicken Curry");
    expect(find("#day-leftovers").textContent).toContain("made today");
    expect(find("#day-leftovers").textContent).toContain("3 servings left");

    // Eating a serving logs it with its nutrition and leaves 2.
    await click('[data-action="leftover-eat"]');
    expect(document.querySelectorAll("#day-meals .meal-row")).toHaveLength(2);
    expect(find("#day-leftovers").textContent).toContain("2 servings left");
    expect(find(".toast").textContent).toContain("Added 1 serving of Chicken Curry to today. 2 left");

    // Throwing out takes them off, and Undo puts them back.
    await click('[data-action="leftover-toss"]');
    expect(document.querySelector("#day-leftovers")).toBeNull();
    await click("button.toast-undo");
    expect(find("#day-leftovers").textContent).toContain("2 servings left");
  });

  it("keeps nothing after No", async () => {
    await eatOneServing();
    await click('.toast [data-answer="no"]');
    await openApp("#/day");
    expect(document.querySelector("#day-leftovers")).toBeNull();
    expect(find("#day-meals").textContent).toContain("Chicken Curry");
  });
});

describe("stars and notes", () => {
  const curry: Recipe = {
    id: "own-curry",
    title: "Chicken Curry",
    servings: 4,
    ingredients: [{ name: "chicken", qty: 1, unit: "", note: "" }],
    steps: ["Cook it."],
    source: "own",
  };

  beforeEach(() => {
    localStorage.setItem("mise.tipsSeen", "1");
  });

  /** Writes a note on the recipe that is open, and saves it. */
  async function writeNote(text: string): Promise<void> {
    await click('[data-action="edit-note"]');
    await type('[data-form="recipe-note"] textarea[name="note"]', text);
    await submit('[data-form="recipe-note"]');
  }

  it("gives a recipe 5 stars and the note 'less salt next time', and both are still there after a reload", async () => {
    persistData(localStorage, saveRecipe(emptyData(), curry));
    await openApp("#/recipe/own-curry");
    await click('[data-action="rate"][data-stars="5"]');
    expect(find(".toast").textContent).toContain("5 stars");
    await writeNote("less salt next time");
    expect(find(".recipe-note").textContent).toContain("less salt next time");

    await openApp("#/recipe/own-curry");
    expect(find('[data-action="rate"][data-stars="5"]').getAttribute("aria-pressed")).toBe("true");
    expect(find(".recipe-note").textContent).toContain("less salt next time");

    await openApp("#/kitchen");
    expect(find("main .card").textContent).toContain("★★★★★");
  });

  it("changes the stars and the note, and clears both", async () => {
    persistData(localStorage, saveRecipe(emptyData(), curry));
    await openApp("#/recipe/own-curry");
    await click('[data-action="rate"][data-stars="5"]');
    await click('[data-action="rate"][data-stars="3"]');
    expect(find('[data-action="rate"][data-stars="3"]').getAttribute("aria-pressed")).toBe("true");
    await click('[data-action="rate"][data-stars="3"]');
    expect(document.querySelectorAll('[data-action="rate"][aria-pressed="true"]')).toHaveLength(0);
    expect(find(".toast").textContent).toContain("Stars cleared");

    await writeNote("less salt next time");
    await writeNote("more garlic");
    expect(find(".recipe-note").textContent).toContain("more garlic");
    await writeNote("");
    expect(document.querySelector(".recipe-note")).toBeNull();
    expect(find(".toast").textContent).toContain("Note removed");
    await click("button.toast-undo");
    expect(find(".recipe-note").textContent).toContain("more garlic");
  });

  it("saves a recipe from search to My recipes when it's given stars or a note", async () => {
    await openApp("#/search");
    await type('.top-search input[name="query"]', "chicken curry");
    await submit('[data-form="top-search"]');
    await vi.waitFor(() => expect(cardTitles()).toContain("Chicken Curry"));
    location.hash = find<HTMLAnchorElement>("main a.card").getAttribute("href") ?? "";
    await settle();
    expect(find('[data-action="toggle-save"]').getAttribute("aria-pressed")).toBe("false");

    await click('[data-action="rate"][data-stars="4"]');
    expect(find(".toast").textContent).toContain("saved to My recipes");
    expect(find('[data-action="toggle-save"]').getAttribute("aria-pressed")).toBe("true");

    await openApp("#/kitchen");
    expect(cardTitles()).toEqual(["Chicken Curry"]);
    expect(find("main .card").textContent).toContain("★★★★☆");
  });
});

describe("sorting and filtering My recipes", () => {
  const recipe = (title: string, food: string, step: string, rating?: number): Recipe => ({
    id: `own-${title}`,
    title,
    servings: 2,
    ingredients: [{ name: food, qty: 1, unit: "", note: "" }],
    steps: [step],
    source: "own",
    ...(rating ? { rating } : {}),
  });

  beforeEach(async () => {
    localStorage.setItem("mise.tipsSeen", "1");
    const saved = [
      recipe("Omelette", "egg", "Fry for 12 minutes.", 5),
      recipe("Stew", "beef", "Simmer for 2 hours.", 3),
      recipe("Salad", "lettuce", "Toss."),
    ].reduce(saveRecipe, emptyData());
    persistData(localStorage, { ...saved, pantry: { ...saved.pantry, items: [{ name: "beef" }] } });
    await openApp("#/kitchen");
  });

  it("taps Highest rated and the 5-star recipes come first", async () => {
    expect(cardTitles()).toEqual(["Salad", "Stew", "Omelette"]);
    await click('[data-action="sort-recipes"][data-sort="rating"]');
    expect(cardTitles()).toEqual(["Omelette", "Stew", "Salad"]);
    expect(find('[data-sort="rating"]').getAttribute("aria-pressed")).toBe("true");
  });

  it("taps Under 30 min and only sees recipes under 30 minutes with their time, then shows them all again", async () => {
    await click('[data-action="filter-recipes"][data-filter="under30"]');
    expect(cardTitles()).toEqual(["Omelette"]);
    expect(find("main .card").textContent).toContain("about 12 min (estimate)");
    expect(find(".browse-note").textContent).toContain("2 recipes hidden");
    expect(find(".browse-note").textContent).toContain("1 because its steps don't give enough times");
    await click('[data-action="show-all-recipes"]');
    expect(cardTitles()).toHaveLength(3);
    expect(document.querySelector(".browse-note")).toBeNull();
  });

  it("taps Everything in my pantry and only sees recipes that can be made now", async () => {
    await click('[data-action="filter-recipes"][data-filter="inPantry"]');
    expect(cardTitles()).toEqual(["Stew"]);
  });

  it("says so when no recipe fits, and offers to show them all", async () => {
    await click('[data-filter="inPantry"]');
    await click('[data-filter="under30"]');
    expect(cardTitles()).toEqual([]);
    expect(screen()).toContain("No recipes fit");
    await click('[data-action="show-all-recipes"]');
    expect(cardTitles()).toHaveLength(3);
  });

  it("starts again from Recently added with nothing hidden after a reload", async () => {
    await click('[data-sort="name"]');
    await click('[data-filter="under30"]');
    await openApp("#/kitchen");
    expect(cardTitles()).toEqual(["Salad", "Stew", "Omelette"]);
  });
});

describe("the shopping list", () => {
  it("keeps the full amount when a food is needed in two units", async () => {
    localStorage.setItem("mise.tipsSeen", "1");
    await openApp("#/shopping");
    find<HTMLInputElement>('[data-form="shopping-add"] [name="items"]').value = "flour 2 cup";
    await submit('[data-form="shopping-add"]');
    find<HTMLInputElement>('[data-form="shopping-add"] [name="items"]').value = "flour 8 tbsp";
    await submit('[data-form="shopping-add"]');
    expect(document.querySelectorAll(".shop-row")).toHaveLength(1);
    expect(find(".shop-row").textContent).toContain("2 ½ cup");
    expect(find(".toast").textContent).toContain("added together");
  });
});

describe("sharing the shopping list", () => {
  beforeEach(async () => {
    localStorage.setItem("mise.tipsSeen", "1");
    const shopping = [
      { id: "s1", name: "eggs", qty: 6, unit: "" as const, done: false },
      { id: "s2", name: "milk", done: true },
    ];
    persistData(localStorage, { ...emptyData(), shopping });
    await openApp("#/shopping");
  });

  afterEach(() => vi.unstubAllGlobals());

  /** Gives the pretend browser a share sheet and a clipboard, or takes them away. */
  function device(share: unknown, writeText: unknown): void {
    vi.stubGlobal("navigator", { share, clipboard: writeText ? { writeText } : undefined });
  }

  it("taps Share and the phone's share sheet gets the list as text, without what's in the basket", async () => {
    const share = vi.fn(async () => {});
    device(share, undefined);
    await click('[data-action="shop-share"]');
    expect(share).toHaveBeenCalledWith({ text: "Shopping list\n\n- eggs, 6" });
  });

  it("copies the list and says so where sharing isn't available", async () => {
    const writeText = vi.fn(async () => {});
    device(undefined, writeText);
    await click('[data-action="shop-share"]');
    expect(writeText).toHaveBeenCalledWith("Shopping list\n\n- eggs, 6");
    expect(find(".toast").textContent).toContain("Shopping list copied");
  });

  it("copies nothing when the share sheet is closed without sharing", async () => {
    const writeText = vi.fn(async () => {});
    device(async () => Promise.reject(new DOMException("Cancelled", "AbortError")), writeText);
    await click('[data-action="shop-share"]');
    expect(writeText).not.toHaveBeenCalled();
  });

  it("says what went wrong when it can neither share nor copy", async () => {
    device(undefined, undefined);
    await click('[data-action="shop-share"]');
    expect(find(".toast").textContent).toContain("Couldn't share or copy the list");
  });

  it("offers no Share button when there is nothing to buy", async () => {
    persistData(localStorage, emptyData());
    await openApp("#/shopping");
    expect(document.querySelector('[data-action="shop-share"]')).toBeNull();
  });
});

describe("Plan my week for me", () => {
  const saved = Array.from(
    { length: 8 },
    (_, index): Recipe => ({
      id: `own-${index}`,
      title: `Dinner ${index}`,
      servings: 2,
      ingredients: [{ name: `food${"abcdefgh"[index]}`, qty: 1, unit: "", note: "" }],
      steps: ["Cook it."],
      source: "own",
    }),
  );
  const foods = {
    groups: ["Beverages"],
    foods: [[2, "Beverages, coffee, brewed", 0, [1, 0.1, 0, 0, 0, 0, 2, 49, 2, 0, 0, 0], [[8, "fl oz", 237]]]],
  };

  beforeEach(() => {
    localStorage.setItem("mise.tipsSeen", "1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("foods.json") ? Response.json(foods) : new Response("", { status: 404 }),
      ),
    );
  });

  const dinners = () => [...document.querySelectorAll(".week-dinner")].map((dinner) => dinner.textContent?.trim());
  const open = async (recipes: Recipe[], cookDays = 1) => {
    // One pot for each meal, unless a test is about cooking for several days.
    const data = recipes.reduce(saveRecipe, emptyData());
    data.settings.cooking = { days: cookDays };
    persistData(localStorage, data);
    await openApp("#/calendar");
    await click('a[href^="#/plan/"]');
    await vi.waitFor(() => expect(dinners().length).toBeGreaterThan(0));
  };
  const kept = () => JSON.parse(localStorage.getItem("mise.v1") ?? "{}");
  const change = async (selector: string, value: string | boolean) => {
    const box = find(selector) as HTMLInputElement;
    if (typeof value === "boolean") box.checked = value;
    else box.value = value;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    await settle();
  };

  it("shows seven dinners, swaps one I don't want, and saves nothing until I accept", async () => {
    await open(saved);
    const first = dinners();
    expect(new Set(first).size).toBe(7);
    await click('[data-action="week-swap"]');
    expect(dinners()[0]).not.toBe(first[0]);
    expect(dinners().slice(1)).toEqual(first.slice(1));
    expect(localStorage.getItem("mise.v1")).not.toContain('"meal":"dinner"');

    const chosen = dinners();
    await click('[data-action="week-accept"]');
    expect(find(".toast").textContent).toContain("Planned 7 meals");
    await openApp("#/calendar");
    expect([...document.querySelectorAll(".cal-week-meals a")].map((link) => link.textContent)).toEqual(chosen);

    // Shopping for them is a page of its own, one tap from the Calendar and one more to the shopping list.
    await click('a[href^="#/plan-shopping/"]');
    await click('[data-action="shop-week"]');
    expect(find(".toast").textContent).toContain("Added 7 items to your shopping list");
  });

  it("cancels without planning anything", async () => {
    await open(saved);
    await click('[data-action="week-cancel"]');
    expect(dinners()).toEqual([]);
    expect(find("h1").textContent).toBe("Calendar");
    expect(screen()).toContain("Nothing planned");
  });

  it("fills what it can and says so when there aren't enough saved recipes for seven dinners", async () => {
    await open(saved.slice(0, 2));
    expect(dinners()).toHaveLength(2);
    expect(screen()).toContain("5 meals are still empty");
  });

  it("keeps planning the week apart from adding one meal to a day", async () => {
    persistData(localStorage, saved.reduce(saveRecipe, emptyData()));
    await openApp("#/calendar");
    expect(document.querySelector('[data-action="cal-plan"]')).toBeNull();
    await click('[data-action="cal-add"]');
    await click('[data-action="cal-plan"]');
    expect(kept().plans).toHaveLength(1);
    await click('a[href^="#/plan/"]');
    expect(find("h1").textContent).toBe("Plan my week");
    expect(document.querySelector("#cal-dayplan")).toBeNull();
  });

  it("lets me cook in bulk and eat it for a few days, buying and cooking it once", async () => {
    await open(saved);
    await click('[data-action="plan-settings"]');
    await change("#cook-days", "4");
    expect(dinners()).toHaveLength(2);
    expect(screen()).toContain("Cook 4 servings, for");
    expect(document.querySelectorAll(".week-meal")).toHaveLength(7);
    await click('[data-action="week-accept"]');
    // Straight on to shopping: two pots, so two things to buy, not seven.
    expect(find("h1").textContent).toBe("Shop for the week");
    expect(document.querySelectorAll('[data-role="week-buy"]')).toHaveLength(2);
    expect(kept().plans).toHaveLength(7);

    await openApp("#/calendar");
    expect(find("#cal-dayplan").textContent).toContain("cook 4 servings, enough through");
    expect(document.querySelectorAll(".cal-week")[0]?.textContent?.match(/already cooked/g)).toHaveLength(5);
    await openApp("#/plan");
    await click('[data-action="plan-settings"]');
    expect(find("#cook-days option[selected]").textContent).toBe("Once for 4 days");
  });

  it("includes breakfast and lunch when I ask for them, for one day or every day", async () => {
    await open([...saved, { ...(saved[0] as Recipe), id: "own-oats", title: "Oatmeal" }]);
    await click('[data-action="plan-settings"]');
    await click('[data-day="1"]');
    await change("#day-lunch", true);
    expect(find('[data-day="1"]').textContent).toContain("Lunch and dinner");
    await change("#day-breakfast", true);
    await click('[data-action="day-copy"]');
    expect(find('[data-day="4"]').textContent).toContain("Breakfast, lunch and dinner");
    const breakfasts = [...document.querySelectorAll(".week-meal")].filter((meal) =>
      meal.textContent?.startsWith("Breakfast"),
    );
    expect(breakfasts.length).toBeGreaterThanOrEqual(6); // today's may be over
    expect(breakfasts.some((meal) => meal.textContent?.includes("Oatmeal"))).toBe(true);
  });

  describe("with new recipes", () => {
    const fresh = Array.from({ length: 6 }, (_, index) => ({
      id: `mealdb-10${index}`,
      title: `New dish ${index}`,
      servings: 4,
      servingsAssumed: true,
      ingredients: ["leek", "kale", "corn", "beet", index === 0 ? "peanuts" : "peas"].map((name) => ({
        name,
        qty: 1,
        unit: "" as const,
        note: "",
      })),
      steps: [index === 1 ? "Fry for 15 minutes." : "Bake for 50 minutes."],
      source: "mealdb" as const,
      category: "Vegetarian",
      area: index === 2 ? "Thai" : "French",
    }));
    beforeEach(() => void recipes.push(...(fresh as typeof recipes)));
    afterEach(() => void recipes.splice(-fresh.length));

    it("suggests new recipes beside my saved ones, and saves those I accept to My recipes", async () => {
      await open(saved.slice(0, 2));
      expect(dinners()).toHaveLength(7);
      expect(document.querySelectorAll(".week-night .tag")).toHaveLength(5);
      await click('[data-action="week-accept"]');
      expect(find(".toast").textContent).toContain("Planned 7 meals and saved 5 new recipes to My recipes");
      expect(kept().recipes).toHaveLength(7);
      expect(kept().plans).toHaveLength(7);
    });

    it("lets me untick what I don't need and add the rest to my shopping list in one tap", async () => {
      await open(saved.slice(0, 2));
      await click('[data-action="week-accept"]');
      const boxes = document.querySelectorAll<HTMLInputElement>('[data-role="week-buy"]').length;
      const first = find('[data-role="week-buy"]') as HTMLInputElement;
      first.checked = false;
      first.dispatchEvent(new Event("change", { bubbles: true }));
      await click('[data-action="shop-week"]');
      expect(kept().shopping).toHaveLength(boxes - 1);
    });

    it("narrows the week in Settings", async () => {
      await open([]);
      await click('[data-action="plan-settings"]');
      await change("#week-cuisine", "Thai");
      expect(dinners()).toEqual(["New dish 2"]);
      expect(screen()).toContain("6 meals are still empty");
    });

    it("plans around my usual week, which is still set after a reload", async () => {
      await open([]);
      await click('[data-action="plan-settings"]');
      for (const day of ["1", "2", "3", "4", "5", "6"]) {
        await click(`[data-day="${day}"]`);
        await change("#day-dinner", false);
      }
      await click('[data-day="0"]');
      await change("#day-time", "30");
      expect(dinners()).toEqual(["New dish 1"]);

      await openApp("#/plan");
      await vi.waitFor(() => expect(dinners()).toEqual(["New dish 1"]));
      await click('[data-action="plan-settings"]');
      expect(find('[data-day="0"]').textContent).toContain("Under 30 min");
      expect(find('[data-day="1"]').textContent).toContain("Nothing planned");
    });
  });
});

describe("eating from a pot that lasts a few days", () => {
  it("takes the food out of the pantry once, with the first meal", async () => {
    localStorage.setItem("mise.tipsSeen", "1");
    const nutrients = [143, 12.6, 0.7, 9.5, 0, 0.4, 142, 138, 56, 1.8, 0, 160];
    const foods = {
      groups: ["Dairy and Egg Products"],
      foods: [[1123, "Egg, whole, raw, fresh", 0, nutrients, [[1, "large", 50]]]],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("foods.json") ? Response.json(foods) : new Response("", { status: 404 }),
      ),
    );
    const pie: Recipe = {
      id: "own-pie",
      title: "Egg Pie",
      servings: 4,
      ingredients: [{ name: "egg", qty: 4, unit: "", note: "" }],
      steps: ["Bake it."],
      source: "own",
    };
    const data = saveRecipe(emptyData(), pie);
    data.pantry.items = [{ name: "egg", qty: 6, unit: "" }];
    const pot = { recipeId: pie.id, title: pie.title, servings: 1, meal: "dinner" as const, batch: "pot" };
    const day = (days: number) => shiftDate(todayString(), days);
    data.plans = [
      { ...pot, id: "a", date: day(0) },
      { ...pot, id: "b", date: day(1) },
      { ...pot, id: "c", date: day(2) },
    ];
    persistData(localStorage, data);
    await openApp("#/calendar");
    const kept = () => JSON.parse(localStorage.getItem("mise.v1") ?? "{}");
    await vi.waitFor(async () => {
      await click('[data-action="plan-eat"]');
      expect(kept().log).toHaveLength(1);
    });
    expect(kept().pantry.items).toEqual([{ name: "egg", qty: 3, unit: "" }]);
    // The rest is planned already, so it isn't offered as leftovers, and nothing is left to buy or cook.
    expect(find(".toast").textContent).not.toContain("leftovers");
    expect(document.querySelector('a[href^="#/plan-shopping/"]')).toBeNull();
    expect(find(".cal-week").textContent).toContain("already cooked");
  });
});

describe("allergies and the person's own recipes", () => {
  const omelette: Recipe = {
    id: "own-omelette",
    title: "My Omelette",
    servings: 1,
    ingredients: [{ name: "egg", qty: 3, unit: "", note: "" }],
    steps: ["Cook it."],
    source: "own",
  };
  const rice: Recipe = {
    ...omelette,
    id: "own-rice",
    title: "My Rice",
    ingredients: [{ name: "rice", qty: 1, unit: "cup", note: "" }],
  };

  beforeEach(() => {
    localStorage.setItem("mise.tipsSeen", "1");
    const nutrients = [143, 12.6, 0.7, 9.5, 0, 0.4, 142, 138, 56, 1.8, 0, 160];
    const foods = {
      groups: ["Dairy and Egg Products"],
      foods: [[1123, "Egg, whole, raw, fresh", 0, nutrients, [[1, "large", 50]]]],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("foods.json") ? Response.json(foods) : new Response("", { status: 404 }),
      ),
    );
    const data = [omelette, rice].reduce(saveRecipe, emptyData());
    data.pantry.items = [{ name: "egg" }, { name: "rice" }];
    data.profile.allergies = ["eggs"];
    persistData(localStorage, data);
  });

  it("never suggests my own recipe with my allergen for tonight, but still suggests my others", async () => {
    await openApp("#/home");
    await vi.waitFor(() => expect(find("main").textContent).toContain("My Rice"));
    expect(find("main").textContent).not.toContain("My Omelette");
  });

  it("hides it from what I can make, but still shows my others", async () => {
    await openApp("#/pantry");
    await click('[data-action="cook-with-pantry"]');
    await vi.waitFor(() => expect(find("main").textContent).toContain("My Rice"));
    expect(find("main").textContent).not.toContain("My Omelette");
  });
});

import { describe, expect, it } from "vitest";
import {
  addFolder,
  addLogEntries,
  addPantryItems,
  changeSettings,
  clearPantry,
  DATA_VERSION,
  deleteFolder,
  deleteRecipe,
  emptyData,
  emptyProfile,
  folderNameProblem,
  foldersContaining,
  loadData,
  MAX_VIEWED,
  moveToFolder,
  persistData,
  recipesInFolder,
  recordView,
  removeLogEntry,
  removePantryItem,
  STORAGE_KEY,
  saveRecipe,
  setAssumeBasics,
  setLogNote,
  setLogServings,
  setPantryAmount,
  setProfile,
  toggleInFolder,
} from "./state";
import { present, stockOf } from "./testSupport";
import type { Recipe } from "./types";

const found: Recipe = {
  id: "mealdb-1",
  title: "Carbonara",
  servings: 4,
  source: "mealdb",
  ingredients: [{ name: "spaghetti", qty: 350, unit: "g", note: "" }],
  steps: ["Boil pasta."],
};

function fakeStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("folders", () => {
  it("saves a searched recipe into the library when it is added to a folder", () => {
    const created = addFolder(emptyData(), "Dinners");
    expect(created).not.toBeNull();
    const folder = present(created, "folder");
    const data = toggleInFolder(folder.data, folder.folder.id, found);
    expect(data.recipes).toHaveLength(1);
    expect(recipesInFolder(data, folder.folder.id).map((recipe) => recipe.title)).toEqual(["Carbonara"]);
  });

  it("moves a recipe into one folder, out of any others, as dragging it there does", () => {
    const dinners = present(addFolder(emptyData(), "Dinners"), "folder");
    const quick = present(addFolder(dinners.data, "Quick"), "folder");
    let data = toggleInFolder(quick.data, dinners.folder.id, found);
    data = toggleInFolder(data, quick.folder.id, found);
    const moved = moveToFolder(data, found.id, quick.folder.id);
    expect(recipesInFolder(moved, quick.folder.id).map((recipe) => recipe.id)).toEqual([found.id]);
    expect(recipesInFolder(moved, dinners.folder.id)).toEqual([]);
    const unfiled = moveToFolder(moved, found.id, null);
    expect(foldersContaining(unfiled, found.id).size).toBe(0);
    expect(unfiled.recipes).toHaveLength(1);
    expect(moveToFolder(emptyData(), "nope", quick.folder.id)).toEqual(emptyData());
  });

  it("removes the recipe from the folder when toggled again but keeps it saved", () => {
    const created = present(addFolder(emptyData(), "Dinners"), "folder");
    const once = toggleInFolder(created.data, created.folder.id, found);
    const twice = toggleInFolder(once, created.folder.id, found);
    expect(foldersContaining(twice, found.id).size).toBe(0);
    expect(twice.recipes).toHaveLength(1);
  });

  it("rejects blank and duplicate folder names", () => {
    const created = present(addFolder(emptyData(), "Dinners"), "folder");
    expect(addFolder(created.data, "   ")).toBeNull();
    expect(addFolder(created.data, "dinners")).toBeNull();
  });

  it("keeps recipes when a folder is deleted", () => {
    const created = present(addFolder(emptyData(), "Dinners"), "folder");
    const data = deleteFolder(toggleInFolder(created.data, created.folder.id, found), created.folder.id);
    expect(data.folders).toHaveLength(0);
    expect(data.recipes).toHaveLength(1);
  });

  it("removes a deleted recipe from every folder", () => {
    const created = present(addFolder(emptyData(), "Dinners"), "folder");
    const data = deleteRecipe(toggleInFolder(created.data, created.folder.id, found), found.id);
    expect(data.recipes).toHaveLength(0);
    expect(data.folders[0]?.recipeIds).toEqual([]);
  });
});

describe("saveRecipe", () => {
  it("replaces an existing recipe instead of duplicating it", () => {
    const once = saveRecipe(emptyData(), found);
    const twice = saveRecipe(once, { ...found, servings: 2 });
    expect(twice.recipes).toHaveLength(1);
    expect(twice.recipes[0]?.servings).toBe(2);
  });
});

describe("naming a new folder", () => {
  it("says what is wrong with an empty or already used name, and nothing for a good one", () => {
    const data = addFolder(emptyData(), "Dinners")?.data ?? emptyData();
    expect(folderNameProblem(data, "   ")).toBe("Type a name for the folder first.");
    expect(folderNameProblem(data, "dinners")).toBe('You already have a folder called "Dinners". Pick another name.');
    expect(folderNameProblem(data, "Lunches")).toBeNull();
  });
});

describe("pantry", () => {
  it("sets a food's amount, or stops keeping one so it counts as enough again", () => {
    const start = addPantryItems(emptyData(), [{ name: "rice" }, { name: "milk", qty: 1, unit: "l" }]).data;
    const set = setPantryAmount(start, "rice", { qty: 2, unit: "kg" });
    expect(set.pantry.items).toEqual([
      { name: "rice", qty: 2, unit: "kg" },
      { name: "milk", qty: 1, unit: "l" },
    ]);
    expect(setPantryAmount(set, "milk", null).pantry.items[1]).toEqual({ name: "milk" });
    expect(setPantryAmount(set, "nothing", null).pantry.items).toEqual(set.pantry.items);
  });

  it("adds items, skipping blanks and repeats that differ only in capitals", () => {
    const first = addPantryItems(emptyData(), stockOf(["Chicken", "  ", "rice"]));
    expect(first.added).toBe(2);
    const second = addPantryItems(first.data, stockOf(["chicken", "garlic"]));
    expect(second.added).toBe(1);
    expect(second.data.pantry.items).toEqual([{ name: "Chicken" }, { name: "rice" }, { name: "garlic" }]);
  });

  it("removes and clears items without touching recipes", () => {
    const withItems = addPantryItems(saveRecipe(emptyData(), found), stockOf(["chicken", "rice"])).data;
    expect(removePantryItem(withItems, "rice").pantry.items).toEqual([{ name: "chicken" }]);
    const cleared = clearPantry(withItems);
    expect(cleared.pantry.items).toEqual([]);
    expect(cleared.recipes).toHaveLength(1);
  });

  it("keeps the pantry when a recipe is deleted", () => {
    const data = addPantryItems(saveRecipe(emptyData(), found), stockOf(["chicken"])).data;
    expect(deleteRecipe(data, found.id).pantry.items).toEqual([{ name: "chicken" }]);
  });

  it("is still there after a reload, and old saved data without a pantry still loads", () => {
    const storage = fakeStorage();
    persistData(storage, setAssumeBasics(addPantryItems(emptyData(), stockOf(["chicken", "pasta"])).data, false));
    expect(loadData(storage).pantry).toEqual({ items: [{ name: "chicken" }, { name: "pasta" }], assumeBasics: false });

    const old = fakeStorage();
    old.setItem(STORAGE_KEY, JSON.stringify({ recipes: [found], folders: [] }));
    expect(loadData(old).pantry).toEqual({ items: [], assumeBasics: true });
    expect(loadData(old).recipes).toHaveLength(1);
  });
});

describe("storage", () => {
  it("brings back what was saved, as after a page reload", () => {
    const storage = fakeStorage();
    const created = present(addFolder(emptyData(), "Dinners"), "folder");
    expect(persistData(storage, toggleInFolder(created.data, created.folder.id, found))).toBe(true);
    const restored = loadData(storage);
    expect(restored.recipes[0]?.title).toBe("Carbonara");
    expect(restored.folders[0]?.recipeIds).toEqual(["mealdb-1"]);
  });

  it("writes a version number, and reads data saved before there was one", () => {
    const storage = fakeStorage();
    persistData(storage, emptyData());
    expect(JSON.parse(storage.getItem(STORAGE_KEY) as string).version).toBe(DATA_VERSION);

    const unversioned = fakeStorage();
    unversioned.setItem(
      STORAGE_KEY,
      JSON.stringify({ recipes: [found], folders: [{ id: "f", name: "Dinners", recipeIds: [found.id] }] }),
    );
    const loaded = loadData(unversioned);
    expect(loaded.recipes).toHaveLength(1);
    expect(loaded.folders[0]?.name).toBe("Dinners");
    expect(loaded.pantry).toEqual({ items: [], assumeBasics: true });
  });

  it("ignores junk inside a saved pantry instead of failing", () => {
    const storage = fakeStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: DATA_VERSION,
        recipes: [],
        folders: [],
        pantry: { items: ["rice", 7, null], assumeBasics: false },
      }),
    );
    expect(loadData(storage).pantry).toEqual({ items: [{ name: "rice" }], assumeBasics: false });
  });

  it("starts empty when the saved data is damaged", () => {
    const storage = fakeStorage();
    storage.setItem(STORAGE_KEY, "{not json");
    expect(loadData(storage)).toEqual(emptyData());
  });

  it("reports a failed save", () => {
    const full = {
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(persistData(full, emptyData())).toBe(false);
  });
});

describe("meal log", () => {
  const meal = {
    date: "2026-10-13",
    recipeId: "own-1",
    title: "Soup",
    servings: 1,
    perServing: new Array<number>(12).fill(1),
    missing: 0,
  };

  it("adds, changes and removes logged meals without touching recipes or the pantry", () => {
    const start = addPantryItems(saveRecipe(emptyData(), found), stockOf(["rice"])).data;
    const logged = addLogEntries(start, [meal, { ...meal, title: "Salad" }]);
    expect(logged.log.map((entry) => entry.title)).toEqual(["Soup", "Salad"]);
    expect(new Set(logged.log.map((entry) => entry.id)).size).toBe(2);

    const [first] = logged.log;
    const changed = setLogServings(logged, present(first).id, 2.5);
    expect(changed.log[0]?.servings).toBe(2.5);
    expect(changed.log[1]?.servings).toBe(1);

    const removed = removeLogEntry(changed, present(first).id);
    expect(removed.log.map((entry) => entry.title)).toEqual(["Salad"]);
    expect(removed.recipes).toHaveLength(1);
    expect(removed.pantry.items).toEqual([{ name: "rice" }]);
  });

  it("sets, changes and clears a logged meal's note", () => {
    const logged = addLogEntries(emptyData(), [
      { ...meal, note: "Lunch" },
      { ...meal, title: "Salad" },
    ]);
    const first = present(logged.log[0], "first meal");
    const second = present(logged.log[1], "second meal");
    expect(first.note).toBe("Lunch");
    expect(second.note).toBeUndefined();

    const renamed = setLogNote(logged, first.id, "  Dinner  with Sam ");
    expect(renamed.log[0]?.note).toBe("Dinner with Sam");
    expect(setLogNote(renamed, second.id, "Snack").log[1]?.note).toBe("Snack");

    const cleared = setLogNote(renamed, first.id, "   ");
    expect("note" in present(cleared.log[0])).toBe(false);
    expect(cleared.log[1]?.title).toBe("Salad");
  });

  it("keeps notes through a reload, and drops an entry whose note is not text", () => {
    const storage = fakeStorage();
    persistData(storage, addLogEntries(emptyData(), [{ ...meal, note: "Snack" }]));
    expect(loadData(storage).log[0]?.note).toBe("Snack");

    const damaged = fakeStorage();
    damaged.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: DATA_VERSION,
        recipes: [],
        folders: [],
        pantry: {},
        log: [{ ...meal, id: "a", note: 5 }],
      }),
    );
    expect(loadData(damaged).log).toEqual([]);
  });

  it("keeps a logged meal when its recipe is deleted", () => {
    const data = addLogEntries(saveRecipe(emptyData(), found), [{ ...meal, recipeId: found.id }]);
    expect(deleteRecipe(data, found.id).log).toHaveLength(1);
  });

  it("is still there after a reload, and a save from before meals could be logged still opens", () => {
    const storage = fakeStorage();
    persistData(storage, addLogEntries(emptyData(), [meal]));
    expect(loadData(storage).log[0]?.title).toBe("Soup");

    const older = fakeStorage();
    older.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, recipes: [found], folders: [], pantry: { items: ["rice"], assumeBasics: true } }),
    );
    const loaded = loadData(older);
    expect(loaded.log).toEqual([]);
    expect(loaded.pantry.items).toEqual([{ name: "rice" }]);
    expect(loaded.recipes).toHaveLength(1);
  });

  it("repairs saved recipes whose step numbers had come apart from their instructions, and only those", () => {
    const garbled = { ...found, id: "mealdb-1", steps: ["1", "Mix the flour.", "2", "Bake it.", "▢"] };
    const fine = { ...found, id: "own-1", steps: ["mix the flour", "bake 12 minutes"] };
    const storage = fakeStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 3, recipes: [garbled, fine], folders: [], pantry: { items: [] }, log: [] }),
    );
    const loaded = loadData(storage);
    expect(loaded.recipes[0]?.steps).toEqual(["Mix the flour.", "Bake it."]);
    expect(loaded.recipes[1]?.steps).toEqual(["mix the flour", "bake 12 minutes"]);
  });

  it("marks a guessed 4 servings as not stated when an older save is opened, and leaves stated ones alone", () => {
    const fromSearch = { ...found, id: "mealdb-1" };
    const pasted = { ...found, id: "web-1", source: "imported" as const };
    const typedByHand = { ...found, id: "own-1", source: "own" as const };
    const changedToSix = { ...found, id: "mealdb-2", servings: 6 };
    const wikibooksGuess = { ...found, id: "wikibooks-1", source: "wikibooks" as const, servingsAssumed: true };
    const wikibooksChanged = { ...wikibooksGuess, id: "wikibooks-2", servings: 8 };
    const storage = fakeStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 4,
        recipes: [fromSearch, pasted, typedByHand, changedToSix, wikibooksGuess, wikibooksChanged],
        folders: [],
        pantry: { items: [] },
        log: [],
      }),
    );
    const [first, second, third, fourth, fifth, sixth] = loadData(storage).recipes;
    expect(first?.servingsAssumed).toBe(true);
    expect(second?.servingsAssumed).toBe(true);
    expect(third?.servingsAssumed).toBeUndefined();
    expect(fourth?.servingsAssumed).toBeUndefined();
    expect(fifth?.servingsAssumed).toBe(true);
    expect(sixth?.servingsAssumed).toBeUndefined();
    expect(sixth?.servings).toBe(8);
  });

  it("does not mark servings again once a save is already up to date", () => {
    const storage = fakeStorage();
    persistData(storage, saveRecipe(emptyData(), { ...found, servings: 4 }));
    expect(loadData(storage).recipes[0]?.servingsAssumed).toBeUndefined();
  });

  it("keeps the profile through a reload, and gives older saves an empty one", () => {
    const storage = fakeStorage();
    const profile = {
      diets: ["vegan" as const],
      allergies: ["sesame" as const],
      favoriteCuisines: ["Thai"],
      goals: { kcal: 2200, protein: 150 },
      dislikes: ["mushrooms"],
    };
    persistData(storage, setProfile(emptyData(), profile));
    expect(loadData(storage).profile).toEqual(profile);

    const older = fakeStorage();
    older.setItem(STORAGE_KEY, JSON.stringify({ version: 5, recipes: [], folders: [], pantry: {}, log: [] }));
    expect(loadData(older).profile).toEqual(emptyProfile());
  });

  it("keeps only diets, allergens and cuisines the app knows in a saved profile", () => {
    const storage = fakeStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: DATA_VERSION,
        recipes: [],
        folders: [],
        pantry: {},
        log: [],
        profile: {
          diets: ["vegan", "keto", 3],
          allergies: "peanuts",
          favoriteCuisines: ["France", "Martian", "Thai", "Thai"],
          goals: { kcal: 20, protein: 149.6, carbs: "lots", fat: -5 },
          dislikes: [" Olives! ", 4, "olives", ""],
        },
      }),
    );
    expect(loadData(storage).profile).toEqual({
      diets: ["vegan"],
      allergies: [],
      favoriteCuisines: ["French", "Thai"],
      goals: { protein: 150 },
      dislikes: ["olives"],
    });
  });

  it("remembers the recipes opened lately, most recent first, each once, through a reload", () => {
    let data = emptyData();
    for (const id of ["a", "b", "a", "c"]) data = recordView(data, id);
    expect(data.viewed).toEqual(["c", "a", "b"]);
    const many = Array.from({ length: MAX_VIEWED + 5 }, (_, index) => `r${index}`).reduce(recordView, emptyData());
    expect(many.viewed).toHaveLength(MAX_VIEWED);
    const storage = fakeStorage();
    persistData(storage, data);
    expect(loadData(storage).viewed).toEqual(["c", "a", "b"]);
  });

  it("drops damaged entries from a saved log instead of failing", () => {
    const storage = fakeStorage();
    const good = { ...meal, id: "meal-1" };
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: DATA_VERSION,
        recipes: [],
        folders: [],
        pantry: {},
        log: [good, { id: "x" }, null, { ...good, perServing: [1] }],
      }),
    );
    expect(loadData(storage).log).toEqual([good]);
  });
});

describe("planned meals", () => {
  it("are still there after a reload, and saves from before the calendar load with nothing planned", () => {
    const storage = fakeStorage();
    const plan = { id: "plan-1", date: "2026-11-14", recipeId: "mealdb-1", title: "Carbonara", servings: 2 };
    persistData(storage, { ...emptyData(), plans: [{ ...plan, meal: "dinner" }] });
    expect(loadData(storage).plans).toEqual([{ ...plan, meal: "dinner" }]);

    const old = fakeStorage();
    old.setItem(STORAGE_KEY, JSON.stringify({ recipes: [found], folders: [] }));
    expect(loadData(old).plans).toEqual([]);
  });

  it("drops a planned meal that is missing its day, recipe or servings, and a meal time it doesn't know", () => {
    const storage = fakeStorage();
    const plan = { id: "plan-1", date: "2026-11-14", recipeId: "mealdb-1", title: "Carbonara", servings: 2 };
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: DATA_VERSION,
        recipes: [],
        folders: [],
        plans: [{ ...plan, meal: "brunch" }, { ...plan, date: "soon" }, { ...plan, servings: 0 }, null, "junk"],
      }),
    );
    expect(loadData(storage).plans).toEqual([plan]);
  });
});

describe("settings", () => {
  it("start with US units, and the units chosen are still there after a reload", () => {
    expect(emptyData().settings).toEqual({ units: "us", theme: "system", textSize: "normal" });
    const storage = fakeStorage();
    persistData(storage, changeSettings(emptyData(), { units: "metric" }));
    expect(loadData(storage).settings.units).toBe("metric");

    const old = fakeStorage();
    old.setItem(STORAGE_KEY, JSON.stringify({ recipes: [found], folders: [], settings: { units: "imperial-ish" } }));
    expect(loadData(old).settings.units).toBe("us");
    expect(loadData(old).settings.theme).toBe("system");
  });
});

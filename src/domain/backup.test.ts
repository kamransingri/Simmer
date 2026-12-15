import { describe, expect, it } from "vitest";
import { backupFileName, dataSummary, makeBackup, readBackup } from "./backup";
import { addFolder, changeSettings, emptyData, saveRecipe } from "./state";
import { ingredient, makeRecipe } from "./testSupport";
import type { AppData } from "./types";

const soup = makeRecipe("Tomato soup", [ingredient("tomatoes", 400, "g")]);
const withSoup = changeSettings(saveRecipe(emptyData(), soup), { units: "metric" });
const full: AppData = {
  ...(addFolder(withSoup, "Dinners")?.data ?? withSoup),
  pantry: { items: [{ name: "eggs", qty: 6, unit: "" }], assumeBasics: true },
  plans: [{ id: "plan-1", date: "2026-11-20", recipeId: soup.id, title: soup.title, servings: 2 }],
  profile: { ...withSoup.profile, goals: { kcal: 2200 } },
};
const photo = { id: soup.id, dataUrl: "data:image/jpeg;base64,AAAA" };

describe("backups", () => {
  it("bring back everything: recipes, folders, pantry, plans, goals, settings and photos", () => {
    const restored = readBackup(makeBackup(full, [photo], new Date(Date.UTC(2026, 10, 14, 12))));
    if ("problem" in restored) throw new Error(restored.problem);
    expect(restored.data).toEqual(full);
    expect(restored.photos).toEqual([photo]);
    expect(restored.savedAt).toBe("2026-11-14T12:00:00.000Z");
  });

  it("are named for the day they were made", () => {
    expect(backupFileName("2026-11-14")).toBe("simmer-backup-2026-11-14.json");
  });

  it("refuse a file that isn't a Simmer backup, or is damaged, without changing anything", () => {
    expect(readBackup("not json at all")).toEqual({ problem: expect.stringContaining("isn't a Simmer backup") });
    expect(readBackup(JSON.stringify({ recipes: [] }))).toEqual({
      problem: expect.stringContaining("isn't a Simmer backup"),
    });
    expect(readBackup(JSON.stringify({ format: "simmer-backup", backupVersion: 1, data: "oops" }))).toEqual({
      problem: "That backup is damaged, so nothing was changed.",
    });
    expect(readBackup(JSON.stringify({ format: "simmer-backup", backupVersion: 9, data: full }))).toEqual({
      problem: expect.stringContaining("newer version of Simmer"),
    });
  });

  it("drop a photo that isn't a picture, and damaged parts of the data, but keep the rest", () => {
    const text = makeBackup(
      { ...full, pantry: { items: [{ name: "eggs", qty: 6, unit: "" }, 42], assumeBasics: true } } as never,
      [photo, { id: "bad", dataUrl: "javascript:alert(1)" }],
      new Date(),
    );
    const restored = readBackup(text);
    if ("problem" in restored) throw new Error(restored.problem);
    expect(restored.photos).toEqual([photo]);
    expect(restored.data.pantry.items).toEqual([{ name: "eggs", qty: 6, unit: "" }]);
  });

  it("say in words what they hold", () => {
    expect(dataSummary(full, 1)).toBe("1 recipe, 1 folder, 1 pantry item, 1 planned meal, 1 photo");
    expect(dataSummary(emptyData())).toBe("nothing saved yet");
    expect(dataSummary({ ...emptyData(), pantry: { items: [{ name: "eggs" }], assumeBasics: true } })).toBe(
      "1 pantry item",
    );
  });
});

import { describe, expect, it } from "vitest";
import { emptyData, withCatalogPhotos } from "./state";
import { ingredient, makeRecipe } from "./testSupport";
import type { AppData } from "./types";

const photo = {
  imageUrl: "https://commons.wikimedia.org/wiki/Special:FilePath/A.jpg?width=960",
  thumbnailUrl: "https://commons.wikimedia.org/wiki/Special:FilePath/A.jpg?width=500",
  imageCredit: {
    text: "Photo: Jane, CC BY 4.0, via Wikimedia Commons",
    url: "https://commons.wikimedia.org/wiki/File:A.jpg",
  },
};
const catalog = [
  makeRecipe("Asida", [ingredient("flour")], { id: "wikibooks-1", source: "wikibooks", ...photo }),
  makeRecipe("Bread", [ingredient("flour")], { id: "wikibooks-2", source: "wikibooks" }),
];
const dataWith = (...recipes: AppData["recipes"]): AppData => ({ ...emptyData(), recipes });

describe("withCatalogPhotos", () => {
  it("gives a saved Wikibooks recipe the photo the collection now has for it", () => {
    const saved = makeRecipe("Asida", [ingredient("flour")], { id: "wikibooks-1", source: "wikibooks" });
    const result = withCatalogPhotos(dataWith(saved), catalog);
    expect(result.recipes[0]).toMatchObject(photo);
    expect(result.recipes[0]?.title).toBe("Asida");
  });

  it("returns the same object when there is nothing to add, so the caller can tell", () => {
    const noPhotoAvailable = makeRecipe("Bread", [ingredient("flour")], { id: "wikibooks-2", source: "wikibooks" });
    const own = makeRecipe("My Soup", [ingredient("water")]);
    const data = dataWith(noPhotoAvailable, own);
    expect(withCatalogPhotos(data, catalog)).toBe(data);
  });

  it("leaves a recipe that already has a picture, and recipes from other places, alone", () => {
    const hasOne = makeRecipe("Asida", [ingredient("flour")], {
      id: "wikibooks-1",
      source: "wikibooks",
      imageUrl: "mine.jpg",
    });
    const meal = makeRecipe("Asida", [ingredient("flour")], { id: "wikibooks-1", source: "own" });
    const data = dataWith(hasOne, meal);
    expect(withCatalogPhotos(data, catalog)).toBe(data);
  });
});

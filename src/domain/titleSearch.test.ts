import { describe, expect, it } from "vitest";
import { searchByTitle } from "./titleSearch";

const titles = (...names: string[]) => names.map((title) => ({ title }));
const found = (recipes: { title: string }[], query: string, limit = 10) =>
  searchByTitle(recipes, query, limit).matches.map((recipe) => recipe.title);

describe("searchByTitle", () => {
  const recipes = titles(
    "Banana Bread I",
    "Banana Bread",
    "Chocolate Banana Bread",
    "Banana Pancakes",
    "Pancake",
    "Crème Brûlée",
    "Tomato Soup",
    "Beef Stew",
  );

  it("finds recipes that have every word, whatever the capitals or accents", () => {
    expect(found(recipes, "banana bread")).toEqual(["Banana Bread", "Banana Bread I", "Chocolate Banana Bread"]);
    expect(found(recipes, "creme brulee")).toEqual(["Crème Brûlée"]);
  });

  it("puts an exact title first, then titles that start with the words, then shorter titles", () => {
    expect(found(recipes, "banana")).toEqual([
      "Banana Bread",
      "Banana Pancakes",
      "Banana Bread I",
      "Chocolate Banana Bread",
    ]);
  });

  it("treats plurals alike and lets a search word be the start of a longer word", () => {
    expect(found(recipes, "pancakes")).toEqual(["Pancake", "Banana Pancakes"]);
    expect(found(recipes, "tomatoes")).toEqual(["Tomato Soup"]);
    expect(found(recipes, "tom")).toEqual(["Tomato Soup"]);
  });

  it("finds nothing for words that are not in any title, or for an empty search", () => {
    expect(found(recipes, "lasagna")).toEqual([]);
    expect(found(recipes, "banana lasagna")).toEqual([]);
    expect(found(recipes, "   ")).toEqual([]);
  });

  it("keeps only the closest recipes but still says how many matched", () => {
    const many = titles(...Array.from({ length: 30 }, (_, index) => `Chicken dish ${index}`));
    const result = searchByTitle(many, "chicken", 12);
    expect(result.matches).toHaveLength(12);
    expect(result.total).toBe(30);
  });
});

describe("close spellings", () => {
  const recipes = ["Chicken Curry", "Spaghetti Carbonara", "Peach Cobbler", "Pasta e Fagioli"].map((title) => ({
    title,
  }));
  const titles = (query: string, close: boolean) =>
    searchByTitle(recipes, query, 10, { close }).matches.map((recipe) => recipe.title);

  it("finds misspelled words only when asked to", () => {
    expect(titles("chiken curry", false)).toEqual([]);
    expect(titles("chiken curry", true)).toEqual(["Chicken Curry"]);
    expect(titles("spagetti carbonera", true)).toEqual(["Spaghetti Carbonara"]);
  });

  it("ignores capitals and accents either way", () => {
    expect(titles("CARBONARA", false)).toEqual(["Spaghetti Carbonara"]);
    expect(titles("chïcken", false)).toEqual(["Chicken Curry"]);
  });

  it("puts titles that need fewer corrections first", () => {
    const more = [...recipes, { title: "Peach Crumble" }];
    expect(searchByTitle(more, "peach cobler", 10, { close: true }).matches[0]?.title).toBe("Peach Cobbler");
  });
});

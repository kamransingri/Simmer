import { describe, expect, it } from "vitest";
import { CUISINE_NAMES, findCuisines } from "./cuisines";

describe("finding a cuisine by typing", () => {
  it("finds a cuisine from the start of its name, in any mix of capitals", () => {
    expect(findCuisines("ital")).toContain("Italian");
    expect(findCuisines("THA")).toEqual(["Thai"]);
  });

  it("does not offer a cuisine just because one of its source names mentions another ('italian-american')", () => {
    expect(findCuisines("ital")).toEqual(["Italian"]);
  });

  it("finds a cuisine by its country's name", () => {
    expect(findCuisines("india")).toContain("Indian");
    expect(findCuisines("france")).toContain("French");
  });

  it("finds a cuisine despite a small typo", () => {
    expect(findCuisines("mexcan")).toContain("Mexican");
    expect(findCuisines("japanes")).toContain("Japanese");
  });

  it("finds nothing for an empty box or a word that names no cuisine", () => {
    expect(findCuisines("")).toEqual([]);
    expect(findCuisines("   ")).toEqual([]);
    expect(findCuisines("zzzz")).toEqual([]);
  });

  it("lists exact starts before close spellings, and only names the app knows", () => {
    const found = findCuisines("kor");
    expect(found[0]).toBe("Korean");
    for (const name of found) expect(CUISINE_NAMES).toContain(name);
  });
});

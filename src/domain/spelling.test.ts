import { describe, expect, it } from "vitest";
import { allowedSlips, closeSpelling, editDistance } from "./spelling";

describe("editDistance", () => {
  it("counts a letter left out, added, changed or two letters swapped as one change", () => {
    expect(editDistance("chiken", "chicken")).toBe(1);
    expect(editDistance("chickken", "chicken")).toBe(1);
    expect(editDistance("carbonera", "carbonara")).toBe(1);
    expect(editDistance("spagehtti", "spaghetti")).toBe(1);
    expect(editDistance("pasta", "pasta")).toBe(0);
  });

  it("stops counting past the limit", () => {
    expect(editDistance("banana", "chicken", 2)).toBe(3);
  });
});

describe("closeSpelling", () => {
  it("allows no slip in short words, one in medium words and two in long ones", () => {
    expect(allowedSlips("egg")).toBe(0);
    expect(allowedSlips("curry")).toBe(1);
    expect(allowedSlips("spaghetti")).toBe(2);
    expect(closeSpelling("egg", "fig")).toBe(false);
    expect(closeSpelling("chiken", "chicken")).toBe(true);
    expect(closeSpelling("spagety", "spaghetti")).toBe(false);
    expect(closeSpelling("spagetti", "spaghetti")).toBe(true);
  });

  it("accepts a misspelled start of a longer word, for words still being typed", () => {
    expect(closeSpelling("chik", "chicken")).toBe(true);
    expect(closeSpelling("chik", "beef")).toBe(false);
  });
});

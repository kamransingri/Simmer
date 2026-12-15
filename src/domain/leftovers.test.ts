import { describe, expect, it } from "vitest";
import { dataSummary } from "./backup";
import {
  ageInDays,
  ageText,
  cleanLeftovers,
  eatByText,
  freshness,
  leftoverOffer,
  leftoverText,
  MAX_LEFTOVERS,
  servingsLeft,
} from "./leftovers";
import { N, NUTRIENT_COUNT } from "./nutrition";
import { eatLeftover, emptyData, keepLeftovers, loadData, persistData, throwOutLeftover } from "./state";
import type { LogEntry } from "./types";

const perServing = (kcal: number) => {
  const n = new Array<number>(NUTRIENT_COUNT).fill(0);
  n[N.kcal] = kcal;
  return n;
};

const curryMeal: Omit<LogEntry, "id"> = {
  date: "2026-11-23",
  recipeId: "own-curry",
  title: "Chicken Curry",
  servings: 1,
  perServing: perServing(450),
  missing: 0,
};
const fourServings = { servings: 4 };

describe("how many servings are left", () => {
  it("is what the recipe makes less what was eaten, if that's at least half a serving", () => {
    expect(servingsLeft(fourServings, 1)).toBe(3);
    expect(servingsLeft(fourServings, 1.5)).toBe(2.5);
    expect(servingsLeft(fourServings, 3.75)).toBe(0);
    expect(servingsLeft(fourServings, 6)).toBe(0);
  });

  it("is nothing when the recipe doesn't say how many servings it makes", () => {
    expect(servingsLeft({ servings: 4, servingsAssumed: true }, 1)).toBe(0);
  });
});

describe("offering leftovers after a meal", () => {
  it("offers the servings left, with the meal's nutrients per serving and the day it was made", () => {
    expect(leftoverOffer(emptyData(), curryMeal, fourServings)).toEqual({
      recipeId: "own-curry",
      title: "Chicken Curry",
      servings: 3,
      perServing: perServing(450),
      missing: 0,
      made: "2026-11-23",
    });
  });

  it("offers nothing for a single food, or when that day's leftovers of the recipe are kept already", () => {
    const food = { ...curryMeal, food: { id: 1, amount: "1 medium · 118 g" } };
    expect(leftoverOffer(emptyData(), food, fourServings)).toBeNull();
    const offer = leftoverOffer(emptyData(), curryMeal, fourServings) ?? expect.unreachable();
    const kept = keepLeftovers(emptyData(), [offer]);
    expect(leftoverOffer(kept, curryMeal, fourServings)).toBeNull();
    // The same recipe made again another day is new leftovers.
    expect(leftoverOffer(kept, { ...curryMeal, date: "2026-11-24" }, fourServings)?.servings).toBe(3);
  });

  it("says what would be kept in a sentence", () => {
    expect(leftoverText([{ title: "Chicken Curry", servings: 3 }])).toBe("3 servings of Chicken Curry");
    expect(
      leftoverText([
        { title: "Curry", servings: 2.5 },
        { title: "Soup", servings: 1 },
      ]),
    ).toBe("2.5 servings of Curry and 1 serving of Soup");
  });
});

describe("keeping leftovers", () => {
  const offer = leftoverOffer(emptyData(), curryMeal, fourServings) ?? expect.unreachable();

  it("keeps them newest first, up to the most there can be", () => {
    let data = emptyData();
    for (let i = 0; i < MAX_LEFTOVERS + 2; i++) data = keepLeftovers(data, [{ ...offer, title: `Meal ${i}` }]);
    expect(data.leftovers).toHaveLength(MAX_LEFTOVERS);
    expect(data.leftovers[0]?.title).toBe(`Meal ${MAX_LEFTOVERS + 1}`);
  });

  it("keeps them through a save and a reload, drops damaged ones, and counts them in a backup's summary", () => {
    const data = keepLeftovers(emptyData(), [offer]);
    const store = new Map<string, string>();
    persistData({ setItem: (key, value) => store.set(key, value) }, data);
    expect(loadData({ getItem: (key) => store.get(key) ?? null }).leftovers).toEqual(data.leftovers);
    expect(cleanLeftovers([{ ...data.leftovers[0], made: "yesterday" }, { id: "x" }, null])).toEqual([]);
    expect(cleanLeftovers(undefined)).toEqual([]);
    expect(dataSummary(data)).toBe("1 leftover");
  });
});

describe("how old leftovers are", () => {
  it("counts whole days since they were made, across a month and a change of clocks", () => {
    expect(ageInDays("2026-11-23", "2026-11-23")).toBe(0);
    expect(ageInDays("2026-11-28", "2026-12-02")).toBe(4);
    expect(ageInDays("2026-10-31", "2026-11-03")).toBe(3);
    expect(ageInDays("2026-11-25", "2026-11-23")).toBe(0);
  });

  it("says until when they're good, for planning", () => {
    // 2026-11-23 is a Monday: made then, they're good through Thursday.
    expect(eatByText("2026-11-23", "2026-11-23")).toBe("eat by Thu");
    expect(eatByText("2026-11-23", "2026-11-25")).toBe("eat by tomorrow");
    expect(eatByText("2026-11-23", "2026-11-26")).toBe("eat today");
    expect(eatByText("2026-11-23", "2026-11-27")).toBe("probably past its best");
  });

  it("says it in words", () => {
    expect([0, 1, 2].map(ageText)).toEqual(["made today", "made yesterday", "made 2 days ago"]);
  });

  it("is fine for two days, eat-or-freeze on day 3, and throw out from day 4", () => {
    expect([0, 1, 2, 3, 4, 9].map(freshness)).toEqual(["fine", "fine", "fine", "eat-soon", "throw-out", "throw-out"]);
  });
});

describe("eating and throwing out leftovers", () => {
  const offer = leftoverOffer(emptyData(), curryMeal, fourServings) ?? expect.unreachable();
  const kept = keepLeftovers(emptyData(), [offer]);
  const id = kept.leftovers[0]?.id ?? "";

  it("logs one serving with the nutrients it was kept with, and leaves the rest", () => {
    const next = eatLeftover(kept, id, "2026-11-25");
    expect(next.leftovers[0]?.servings).toBe(2);
    expect(next.log).toHaveLength(1);
    expect(next.log[0]).toMatchObject({ date: "2026-11-25", recipeId: "own-curry", servings: 1 });
    expect(next.log[0]?.perServing[N.kcal]).toBe(450);
  });

  it("eats what's left when it's less than a serving, and then the leftovers are gone", () => {
    const half = keepLeftovers(emptyData(), [{ ...offer, servings: 0.5 }]);
    const next = eatLeftover(half, half.leftovers[0]?.id ?? "", "2026-11-25");
    expect(next.leftovers).toEqual([]);
    expect(next.log[0]?.servings).toBe(0.5);
  });

  it("throws them out without logging anything, and ignores leftovers that aren't there", () => {
    expect(throwOutLeftover(kept, id).leftovers).toEqual([]);
    expect(throwOutLeftover(kept, id).log).toEqual([]);
    expect(eatLeftover(kept, "gone", "2026-11-25")).toBe(kept);
  });
});

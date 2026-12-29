import { describe, expect, it } from "vitest";
import { cleanCooking, cleanDayRules, dayRuleText, ruleFor, weekdayKey } from "./dayRules";
import { changeSettings, emptyData, loadData, persistData } from "./state";

const storage = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
};

describe("settings for each day of the week", () => {
  it("finds the rule for a date by its weekday", () => {
    expect(weekdayKey("2026-12-28")).toBe("1"); // a Monday
    expect(ruleFor({ "1": { maxMinutes: 30 } }, "2027-01-04")).toEqual({ maxMinutes: 30 });
    expect(ruleFor(undefined, "2027-01-04")).toEqual({});
  });

  it("is still there after a reload, and saves from before it existed still load", () => {
    const box = storage();
    persistData(box, emptyData());
    expect(loadData(box).settings.dayRules).toBeUndefined();
    const dayRules = { "3": { food: "vegetarian" as const, servings: 4 } };
    persistData(box, changeSettings(emptyData(), { dayRules }));
    expect(loadData(box).settings.dayRules).toEqual(dayRules);
  });

  it("keeps how I cook after a reload, and nothing it doesn't know", () => {
    const box = storage();
    const cooking = { days: 3, servings: 2 };
    persistData(box, changeSettings(emptyData(), { cooking }));
    expect(loadData(box).settings.cooking).toEqual(cooking);
    expect(cleanCooking({ days: 9, servings: "two" })).toBeUndefined();
    expect(cleanCooking(undefined)).toBeUndefined();
  });

  it("drops anything it doesn't know rather than planning by it", () => {
    expect(cleanDayRules({ "1": { maxMinutes: 7, food: "cake", servings: -2 }, "9": { skip: true } })).toBeUndefined();
    expect(cleanDayRules("Monday")).toBeUndefined();
  });

  it("says each day in a few words", () => {
    expect(dayRuleText({ maxMinutes: 30, food: "vegetarian", servings: 4 })).toBe(
      "Dinner · Under 30 min · Vegetarian · 4 servings",
    );
    expect(dayRuleText({ skip: true })).toBe("Nothing planned");
    expect(dayRuleText({ breakfast: true, lunch: true })).toBe("Breakfast, lunch and dinner");
    expect(dayRuleText(undefined)).toBe("Dinner");
  });
});

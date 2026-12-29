import { describe, expect, it } from "vitest";
import { parseRoute } from "./router";

describe("routes", () => {
  it("opens the five places, and the For you screen when the address names none", () => {
    expect(parseRoute("")).toEqual({ name: "home" });
    expect(parseRoute("#/home")).toEqual({ name: "home" });
    expect(parseRoute("#/kitchen")).toEqual({ name: "kitchen", folderId: null });
    expect(parseRoute("#/pantry")).toEqual({ name: "pantry" });
    expect(parseRoute("#/day")).toEqual({ name: "day" });
    expect(parseRoute("#/profile")).toEqual({ name: "profile" });
  });

  it("opens a folder in My recipes, with a folder name that needed escaping", () => {
    expect(parseRoute("#/kitchen/f%201")).toEqual({ name: "kitchen", folderId: "f 1" });
  });

  it("sends the old My recipes address to where that screen is now", () => {
    expect(parseRoute("#/library/f1")).toEqual({ name: "kitchen", folderId: "f1" });
  });

  it("opens the calendar, on a given day when the address names one", () => {
    expect(parseRoute("#/calendar")).toEqual({ name: "calendar", date: null });
    expect(parseRoute("#/calendar/2026-11-14")).toEqual({ name: "calendar", date: "2026-11-14" });
  });

  it("opens the week planner and what to buy for the week, each for a given week when the address names one", () => {
    expect(parseRoute("#/plan")).toEqual({ name: "plan", start: null });
    expect(parseRoute("#/plan/2026-11-14")).toEqual({ name: "plan", start: "2026-11-14" });
    expect(parseRoute("#/plan-shopping/2026-11-14")).toEqual({ name: "plan-shopping", start: "2026-11-14" });
  });

  it("opens Settings", () => {
    expect(parseRoute("#/settings")).toEqual({ name: "settings" });
  });

  it("opens the pages for logging in, signing up and resetting a password", () => {
    expect(parseRoute("#/login")).toEqual({ name: "login" });
    expect(parseRoute("#/signup")).toEqual({ name: "signup" });
    expect(parseRoute("#/reset-password")).toEqual({ name: "reset-password" });
  });

  it("opens the shopping list", () => {
    expect(parseRoute("#/shopping")).toEqual({ name: "shopping" });
  });

  it("opens cook mode for a recipe", () => {
    expect(parseRoute("#/cook/mealdb-52934")).toEqual({ name: "cook", id: "mealdb-52934" });
    expect(parseRoute("#/cook")).toEqual({ name: "kitchen", folderId: null });
  });

  it("goes to My recipes for a recipe or edit address with no recipe in it", () => {
    expect(parseRoute("#/recipe/own-1")).toEqual({ name: "recipe", id: "own-1" });
    expect(parseRoute("#/recipe")).toEqual({ name: "kitchen", folderId: null });
    expect(parseRoute("#/edit")).toEqual({ name: "kitchen", folderId: null });
  });
});

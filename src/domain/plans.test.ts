import { describe, expect, it } from "vitest";
import {
  addPlan,
  calendarFile,
  monthGrid,
  monthLabel,
  plansOn,
  removePlan,
  shiftMonth,
  weekFrom,
  weekLabel,
} from "./plans";
import { emptyData } from "./state";
import type { PlannedMeal } from "./types";

const plan = (id: string, date: string, meal?: PlannedMeal["meal"]): PlannedMeal => ({
  id,
  date,
  recipeId: "own-soup",
  title: "Tomato soup",
  servings: 2,
  ...(meal ? { meal } : {}),
});

describe("planned meals", () => {
  it("adds and removes a planned meal", () => {
    const data = addPlan(emptyData(), plan("plan-1", "2026-11-14", "dinner"));
    expect(data.plans).toHaveLength(1);
    expect(removePlan(data, "plan-1").plans).toEqual([]);
  });

  it("lists a day's meals in the order of the day, with meals for any time last", () => {
    const plans = [
      plan("a", "2026-11-14", "dinner"),
      plan("b", "2026-11-14"),
      plan("c", "2026-11-14", "breakfast"),
      plan("d", "2026-11-15", "lunch"),
    ];
    expect(plansOn(plans, "2026-11-14").map((meal) => meal.id)).toEqual(["c", "a", "b"]);
    expect(plansOn(plans, "2026-11-20")).toEqual([]);
  });
});

describe("the month calendar", () => {
  it("lays a month out in weeks from Sunday, filled out with the days around it", () => {
    const weeks = monthGrid("2026-11");
    // November 2026 starts on a Sunday and ends on a Monday.
    expect(weeks).toHaveLength(5);
    expect(weeks[0]?.[0]).toBe("2026-11-01");
    expect(weeks[4]).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
    expect(monthGrid("2026-10")[0]?.[0]).toBe("2026-09-27");
  });

  it("gives a week's 7 days from its first and names them together", () => {
    expect(weekFrom("2026-11-28")).toEqual([
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
    expect(weekLabel("2026-11-07")).toBe("Nov 7 – 13");
    expect(weekLabel("2026-11-28")).toBe("Nov 28 – Dec 4");
  });

  it("steps between months across a year and names them", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthLabel("2026-11")).toBe("November 2026");
  });
});

describe("the phone calendar file", () => {
  const now = new Date(Date.UTC(2026, 10, 7, 15, 4, 5));
  const link = "https://example.test/#/recipe/own-soup";

  it("makes a dinner an event at 6 pm with an alert an hour before", () => {
    const file = calendarFile(plan("plan-1", "2026-11-14", "dinner"), link, now);
    expect(file).toContain("\r\nSUMMARY:Dinner: Tomato soup\r\n");
    expect(file).toContain("DTSTART:20261114T180000\r\nDTEND:20261114T190000");
    expect(file).toContain("TRIGGER:-PT1H");
    expect(file).toContain("DTSTAMP:20261107T150405Z");
    expect(file).toContain("UID:plan-1@simmer");
    expect(file.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
  });

  it("makes a meal for any time an all-day event that alerts at 9 that morning", () => {
    const file = calendarFile(plan("plan-2", "2026-11-30"), link, now);
    expect(file).toContain("DTSTART;VALUE=DATE:20261130\r\nDTEND;VALUE=DATE:20261201");
    expect(file).toContain("TRIGGER:PT9H");
    expect(file).toContain("SUMMARY:Tomato soup\r\n");
  });

  it("escapes commas and semicolons in a recipe's title", () => {
    const file = calendarFile({ ...plan("plan-3", "2026-11-14"), title: "Rice, beans; greens" }, link, now);
    expect(file).toContain("SUMMARY:Rice\\, beans\\; greens");
  });
});

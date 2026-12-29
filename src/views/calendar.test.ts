import { describe, expect, it } from "vitest";
import { monthGrid } from "../domain/plans";
import { type CalendarLeftover, type CalendarView, calendarPage, calendarRecipesHtml } from "./calendar";

const today = "2026-11-07";

function calendar(overrides: Partial<CalendarView> = {}): CalendarView {
  const planned: Record<string, number> = { "2026-11-14": 2 };
  return {
    mode: "month",
    week: [],
    weekLabel: "Nov 7 – 13",
    isThisWeek: true,
    month: "2026-11",
    monthLabel: "November 2026",
    isThisMonth: true,
    weeks: monthGrid("2026-11").map((week) =>
      week.map((date) => ({
        date,
        label: date,
        day: Number(date.slice(8)),
        inMonth: date.startsWith("2026-11"),
        isToday: date === today,
        isPast: date < today,
        planned: planned[date] ?? 0,
      })),
    ),
    selected: "2026-11-14",
    selectedLabel: "Sat, Nov 14",
    selectedPast: false,
    plans: [
      { id: "plan-1", recipeId: "own-soup", title: "Tomato soup", mealLabel: "Dinner", servings: 2, recipeSaved: true },
    ],
    recipes: [{ id: "own-soup", title: "Tomato soup" }],
    savedCount: 1,
    filter: "",
    meal: "",
    servings: 1,
    shopping: null,
    ...overrides,
  };
}

describe("Calendar screen", () => {
  const soup = {
    id: "plan-1",
    recipeId: "own-soup",
    title: "Tomato soup",
    mealLabel: "Dinner",
    servings: 2,
    recipeSaved: true,
  };
  const week = (plansOn: Record<string, (typeof soup)[]>, leftovers: CalendarLeftover[] = []) =>
    ["2026-11-07", "2026-11-08", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"].map(
      (date, index) => ({
        date,
        name: index === 0 ? "Today" : index === 1 ? "Tomorrow" : date,
        dateText: index < 2 ? date : "",
        isToday: index === 0,
        plans: plansOn[date] ?? [],
        leftovers: index === 0 ? leftovers : [],
      }),
    );

  it("opens on the next 7 days as a list, each day with its planned recipes", () => {
    const html = calendarPage(
      calendar({ mode: "week", week: week({ "2026-11-08": [soup] }), selected: today, selectedLabel: "Today" }),
    );
    expect(html).toContain('data-action="cal-mode" data-mode="week" aria-pressed="true"');
    expect(html).toContain('data-mode="month" aria-pressed="false"');
    expect(html).toContain("<h2>Next 7 days</h2>");
    expect(html.match(/class="cal-week-name"/g)).toHaveLength(7);
    expect(html).not.toContain('data-action="cal-pick" data-date="2026-11-20"');
    expect(html).toContain('<span class="muted">Dinner · </span><a href="#/recipe/own-soup">Tomato soup</a>');
    expect(html.match(/Nothing planned<\/p>/g)).toHaveLength(6);
    expect(html).toContain('<b class="cal-week-title">Tomorrow</b> <small class="muted">2026-11-08</small>');
    expect(html).toContain('aria-label="Next week"');
  });

  it("shows the leftovers on today, each opening Today, with how many servings and until when they're good", () => {
    const leftovers = [{ title: "Chicken Basquaise", servings: 2, eatBy: "eat by Thu" }];
    const html = calendarPage(calendar({ mode: "week", week: week({}, leftovers), selected: today }));
    expect(html).toContain(
      '<a href="#/day">Leftovers: Chicken Basquaise (2)</a> <span class="muted">· eat by Thu</span>',
    );
    // Today has leftovers, so it isn't "Nothing planned"; the other six days are.
    expect(html.match(/Nothing planned<\/p>/g)).toHaveLength(6);
  });

  it("shows what the week's meals need and what is at home, with the ticked things one tap from the shopping list", () => {
    const shopping = {
      items: [{ name: "pasta", qty: 200, unit: "g" as const }, { name: "<b>basil</b>" }],
      have: ["garlic"],
      meals: 1,
      wholeRecipes: ["Roast"],
      skipped: [],
      unticked: new Set(["pasta|g"]),
      haveOpen: true,
      onList: false,
    };
    const html = calendarPage(calendar({ mode: "week", week: week({ "2026-11-08": [soup] }), shopping }));
    expect(html).toContain("1 of 3 at home");
    expect(html).toContain("To buy (2)");
    expect(html).toContain('data-key="pasta|g">');
    expect(html).toContain("Add 1 item to my shopping list");
    expect(html).toContain("<p>garlic</p>");
    expect(html).toContain("Amounts for Roast are for the whole recipe");
    expect(html).not.toContain("<b>basil</b>");
    expect(calendarPage(calendar({ mode: "week", week: week({}) }))).not.toContain('data-action="shop-week"');
  });

  it("names a later week by its dates and offers a way back to today", () => {
    const html = calendarPage(calendar({ mode: "week", week: week({}), isThisWeek: false, weekLabel: "Nov 14 – 20" }));
    expect(html).toContain("<h2>Nov 14 – 20</h2>");
    expect(html).toContain('data-action="cal-today"');
  });

  it("shows the month with its weekdays, today ringed and days with plans marked", () => {
    const html = calendarPage(calendar());
    expect(html).toContain("<h1>Calendar</h1>");
    expect(html).toContain("<h2>November 2026</h2>");
    expect(html.match(/data-action="cal-pick"/g)).toHaveLength(35);
    expect(html).toMatch(/class="cal-day today" data-action="cal-pick" data-date="2026-11-07"/);
    expect(html).toContain('aria-label="2026-11-14, 2 meals planned"');
    expect(html).toContain('data-date="2026-11-14" aria-pressed="true"');
    expect(html).toContain('<a href="#/calendar" class="place on" aria-current="page">');
  });

  it("lists the day tapped with its meals, each able to go to the phone's calendar or be removed", () => {
    const html = calendarPage(calendar());
    expect(html).toContain("<h2>Sat, Nov 14</h2>");
    expect(html).toContain('<a href="#/recipe/own-soup">Tomato soup</a>');
    expect(html).toContain("Dinner · 2 servings");
    expect(html).toContain('data-action="plan-phone" data-plan-id="plan-1"');
    expect(html).toContain('data-action="plan-remove" data-plan-id="plan-1"');
    // A day ahead can be cooked for but not eaten yet.
    expect(html).toContain('data-action="plan-cook"');
    expect(html).not.toContain('data-action="plan-eat"');
  });

  it("lets a meal be planned for the day tapped: when, how many servings, and which saved recipe", () => {
    const html = calendarPage(calendar({ meal: "lunch", plans: [] }));
    expect(html).toContain("Nothing planned for this day yet.");
    expect(html).toContain("Plan a meal for Sat, Nov 14");
    expect(html).toContain('<option value="lunch" selected>Lunch</option>');
    expect(html).toContain('data-action="cal-plan" data-recipe-id="own-soup"');
  });

  it("doesn't offer planning on a day that has passed, but still lets a meal planned for it be eaten", () => {
    const html = calendarPage(calendar({ selected: "2026-11-02", selectedLabel: "Mon, Nov 2", selectedPast: true }));
    expect(html).toContain("This day has passed");
    expect(html).not.toContain('data-action="cal-plan"');
    expect(html).toContain('data-action="plan-eat"');
    expect(html).not.toContain('data-action="plan-cook"');
  });

  it("says what to do when no recipe is saved or none matches the search", () => {
    expect(calendarRecipesHtml({ recipes: [], savedCount: 0, filter: "" })).toContain("No recipes to plan yet");
    expect(calendarRecipesHtml({ recipes: [], savedCount: 3, filter: "taco" })).toContain(
      'No saved recipe matches "taco"',
    );
  });

  it("can't open, eat or cook a recipe that is no longer saved, but can still remove it", () => {
    const gone = { id: "plan-2", recipeId: "gone", title: "Old stew", mealLabel: "", servings: 1, recipeSaved: false };
    const html = calendarPage(calendar({ plans: [gone], selected: today, selectedLabel: "Today" }));
    expect(html).not.toContain('href="#/recipe/gone"');
    expect(html).toContain("no longer in My recipes");
    expect(html).not.toContain('data-action="plan-eat"');
    expect(html).toContain('data-action="plan-remove" data-plan-id="plan-2"');
  });
});

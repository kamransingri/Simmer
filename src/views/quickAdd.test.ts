import { describe, expect, it } from "vitest";
import { macroBar, type QuickAddView, quickAddSheet, quickResultsHtml } from "./quickAdd";

const banana = { kcal: 105, protein: 1.3, carbs: 27, fat: 0.4 };
const base: QuickAddView = {
  status: "ready",
  query: "",
  results: [],
  corrected: null,
  partial: false,
  picked: null,
  dayLabel: "today",
  usuals: [],
  recent: [],
};

describe("Quick add's search", () => {
  it("says what to do in every state: loading, failed, nothing typed and nothing found", () => {
    expect(quickResultsHtml({ ...base, status: "loading" })).toContain("Loading foods");
    expect(quickResultsHtml({ ...base, status: "failed" })).toContain("Couldn't load the food data");
    expect(quickResultsHtml(base)).toContain("Type a food you ate");
    expect(quickResultsHtml({ ...base, query: "zzz" })).toContain('No food matches "zzz"');
  });

  it("lists foods with their usual portion and calories, and says when a spelling was corrected", () => {
    const html = quickResultsHtml({
      ...base,
      query: "bananna",
      corrected: "banana",
      results: [{ id: 1, name: "Bananas, raw", portion: "1 medium", nutrients: banana }],
    });
    expect(html).toContain('data-action="quick-pick" data-food-id="1"');
    expect(html).toContain("1 medium · 105 kcal");
    expect(html).toContain('Showing foods for "banana"');
    expect(html).toContain("🍌");
  });

  it("says so when no food has every word searched for", () => {
    const html = quickResultsHtml({
      ...base,
      query: "oat milk",
      partial: true,
      results: [{ id: 5, name: "Milk, whole", portion: "1 cup", nutrients: banana }],
    });
    expect(html).toContain('No food has every word of "oat milk"');
  });
});

describe("Quick add's picked food", () => {
  const picked = {
    id: 1,
    name: "Bananas, raw",
    amount: "1",
    portionKey: "p0",
    choices: [
      { key: "p0", label: "medium", grams: 118 },
      { key: "g", label: "grams (g)", grams: 1 },
    ],
    note: "",
    star: false,
    preview: banana,
    problem: null,
  };

  it("shows the amount, the portions with their weight, what it adds, and the day it goes to", () => {
    const html = quickAddSheet({ ...base, picked, dayLabel: "yesterday" });
    expect(html).toContain('value="1" data-role="quick-amount"');
    expect(html).toContain('<option value="p0" selected>medium · 118 g</option>');
    expect(html).toContain('<option value="g">grams (g)</option>');
    expect(html).toContain("105 kcal");
    expect(html).toContain("Add to yesterday");
  });

  it("explains a bad amount instead of a preview", () => {
    const html = quickAddSheet({ ...base, picked: { ...picked, preview: null, problem: "Enter an amount above 0." } });
    expect(html).toContain('role="alert">Enter an amount above 0.');
  });

  it("closes from its × and from the backdrop", () => {
    expect(quickAddSheet(base).match(/data-action="quick-close"/g)).toHaveLength(2);
  });
});

describe("the macro bar", () => {
  it("splits calories between protein, carbs and fat, and is left out when there are none", () => {
    expect(macroBar({ kcal: 100, protein: 0, carbs: 25, fat: 0 })).toContain(
      'class="macro-carbs" style="flex-grow:1000"',
    );
    expect(macroBar({ kcal: 0, protein: 0, carbs: 0, fat: 0 })).toBe("");
  });
});

describe("usual foods in Quick add", () => {
  const usuals = [{ id: "usual-1", name: "Beverages, coffee, brewed", amount: "8 fl oz · 237 g", nutrients: banana }];

  it("lists the starred foods before anything is typed, even while the food data loads, each with Add and a star", () => {
    const html = quickResultsHtml({ ...base, status: "loading", usuals });
    expect(html).toContain("Your usual foods");
    expect(html).toContain("Coffee, brewed");
    expect(html).toContain("8 fl oz · 237 g · 105 kcal");
    expect(html).toContain('data-action="usual-add" data-usual-id="usual-1"');
    expect(html).toContain('data-action="usual-remove" data-usual-id="usual-1" aria-pressed="true"');
    expect(html).not.toContain("Loading foods");
  });

  it("hides them once something is typed", () => {
    expect(quickResultsHtml({ ...base, query: "ban", usuals })).not.toContain("Your usual foods");
  });

  it("offers to save the food being added as a usual one", () => {
    const picked = {
      id: 1,
      name: "Bananas, raw",
      amount: "1",
      portionKey: "g",
      choices: [{ key: "g", label: "grams (g)", grams: 1 }],
      note: "",
      star: true,
      preview: banana,
      problem: null,
    };
    expect(quickAddSheet({ ...base, picked })).toContain('data-role="quick-usual" checked');
  });
});

describe("recent meals in Quick add", () => {
  const recent = [
    { entryId: "meal-4", title: "Chicken Curry", amount: "2 servings", isFood: false, nutrients: banana },
    {
      entryId: "meal-5",
      title: "Beverages, coffee, brewed",
      amount: "8 fl oz · 237 g",
      isFood: true,
      nutrients: banana,
    },
  ];

  it("lists meals eaten lately with how much and an Again button, even while the food data loads", () => {
    const html = quickResultsHtml({ ...base, status: "loading", recent });
    expect(html).toContain("Recent meals");
    expect(html).toContain("2 servings · 105 kcal");
    expect(html).toContain("Coffee, brewed");
    expect(html).toContain('data-action="meal-again" data-entry-id="meal-4"');
    expect(html).not.toContain("Loading foods");
  });

  it("hides them once something is typed", () => {
    expect(quickResultsHtml({ ...base, query: "ban", recent })).not.toContain("Recent meals");
  });
});

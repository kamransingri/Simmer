import { describe, expect, it } from "vitest";
import { planShoppingPage } from "./weekPlan";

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
const page = (changes = {}) =>
  planShoppingPage({
    weekLabel: "Nov 7 – 13",
    calendarHref: "#/calendar",
    planned: 1,
    shopping: { ...shopping, ...changes },
  });

describe("Shop for the week", () => {
  it("shows what I have and what I need to buy, with the ticked things one tap from the shopping list", () => {
    const html = page();
    expect(html).toContain("1 of 3 ingredients at home");
    expect(html).toContain("To buy (2)");
    expect(html).toContain('data-key="pasta|g">');
    expect(html).toContain("Add 1 item to my shopping list");
    expect(html).toContain("<p>garlic</p>");
    expect(html).toContain("Amounts for Roast are for the whole recipe");
    expect(html).not.toContain("<b>basil</b>");
  });

  it("says so when everything is at home, and when nothing is planned", () => {
    expect(page({ items: [] })).toContain("You have everything for these meals");
    const empty = page({ items: [], have: [] });
    expect(empty).toContain("Nothing to shop for");
    expect(empty).toContain('href="#/plan"');
  });
});

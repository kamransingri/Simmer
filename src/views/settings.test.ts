import { afterEach, describe, expect, it } from "vitest";
import { ingredient } from "../domain/testSupport";
import { formatIngredientAmount, pageHead, setUnitSystem, stockAmount } from "./common";
import { settingsPage } from "./settings";

afterEach(() => setUnitSystem("us"));

describe("Settings", () => {
  it("offers US, Metric and As written units, with an example of each, and marks the one chosen", () => {
    const html = settingsPage({ units: "us", theme: "system", textSize: "normal" });
    expect(html).toContain("<h1>Settings</h1>");
    expect(html).toContain('value="us" data-role="setting-units" checked');
    expect(html).toContain('value="metric" data-role="setting-units">');
    expect(html).toContain("e.g. 7 oz pasta, 1 cup milk");
    expect(html).toContain("e.g. 200 g pasta, 240 ml milk");
    expect(html).toContain('href="#/profile"');
  });
});

describe("Settings: appearance", () => {
  it("offers Match my phone, Light and Dark, and three text sizes, marking the ones chosen", () => {
    const html = settingsPage({ units: "us", theme: "dark", textSize: "large" });
    expect(html).toContain("<h2>Appearance</h2>");
    expect(html).toContain('value="system" data-role="setting-theme">');
    expect(html).toContain('value="dark" data-role="setting-theme" checked');
    expect(html).toContain('value="large" data-role="setting-text-size" checked');
    expect(html).toContain('style="font-size:1.25em"');
    expect(html.indexOf("<h2>Appearance</h2>")).toBeLessThan(html.indexOf("<h2>Units</h2>"));
  });
});

describe("Settings: your data", () => {
  it("offers a backup download, a restore and deleting everything, and says when the last backup was", () => {
    const never = settingsPage({ units: "us", theme: "system", textSize: "normal" });
    expect(never).toContain('data-action="backup-download"');
    expect(never).toContain('data-action="backup-restore"');
    expect(never).toContain('type="file" accept="application/json,.json" data-role="backup-file" hidden');
    expect(never).toContain('data-action="data-delete"');
    expect(never).toContain("Not backed up yet");
    expect(settingsPage({ units: "us", theme: "system", textSize: "normal" }, "Today")).toContain(
      "Last backup: <b>Today</b>",
    );
  });
});

describe("amounts follow the units chosen in Settings", () => {
  const pasta = ingredient("pasta", 200, "g");
  const milk = ingredient("milk", 1, "cup");

  it("shows recipe amounts in US units by default, scaled first", () => {
    expect(formatIngredientAmount(pasta)).toBe("7 oz");
    expect(formatIngredientAmount(pasta, 2)).toBe("14 oz");
    expect(formatIngredientAmount(milk)).toBe("1 cup");
  });

  it("shows them in metric, or as written, once chosen", () => {
    setUnitSystem("metric");
    expect(formatIngredientAmount(milk)).toBe("240 ml");
    expect(formatIngredientAmount(milk, 0.5)).toBe("120 ml");
    setUnitSystem("original");
    expect(formatIngredientAmount(pasta)).toBe("200 g");
  });

  it("shows pantry and shopping amounts the same way", () => {
    expect(stockAmount({ name: "chicken", qty: 1, unit: "kg" })).toBe("2 ¼ lb");
    setUnitSystem("metric");
    expect(stockAmount({ name: "chicken", qty: 2, unit: "lb" })).toBe("910 g");
    expect(stockAmount({ name: "eggs", qty: 12 })).toBe("12");
  });
});

describe("screen headers", () => {
  it("are the same everywhere: a way back, the title with its main action, and what the screen is for", () => {
    const html = pageHead({
      title: "My recipes",
      subtitle: "Recipes you've saved.",
      action: '<a class="btn primary" href="#/new">+ New recipe</a>',
      back: { href: "#/profile", label: "My profile" },
    });
    expect(html).toBe(
      '<div class="page-head"><a class="link-button page-back" href="#/profile">← My profile</a><div class="page-title-row"><h1>My recipes</h1><div class="page-action"><a class="btn primary" href="#/new">+ New recipe</a></div></div><p class="page-sub muted">Recipes you\'ve saved.</p></div>',
    );
    expect(pageHead({ title: "Today" })).toBe(
      '<div class="page-head"><div class="page-title-row"><h1>Today</h1></div></div>',
    );
  });
});

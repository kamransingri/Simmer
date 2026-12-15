import { describe, expect, it } from "vitest";
import { stepTimers } from "../domain/cookSteps";
import { ingredient, makeRecipe } from "../domain/testSupport";
import { header, setCookingStrip } from "./common";
import { type CookView, cookPage } from "./cook";
import { shareLeft, timerArtHtml } from "./timerArt";

const soup = makeRecipe(
  "Tomato Soup",
  [ingredient("olive oil", 2, "tbsp"), ingredient("onion", 1), ingredient("tomatoes", 400, "g")],
  {
    steps: [
      "Heat the oil and fry the onion for 5 minutes.",
      "Add the tomatoes and simmer for 20-25 minutes.",
      "Blend and serve.",
    ],
  },
);

const view = (step: number, changes: Partial<CookView> = {}): CookView => ({
  recipe: soup,
  factor: 1,
  step,
  offers: stepTimers(soup.steps[step] ?? "").map((offer) => ({ ...offer, running: null })),
  ingredients: [],
  timers: [],
  returnHref: "#/recipe/own-Tomato%20Soup",
  now: 0,
  timerStyle: "pot",
  ...changes,
});

describe("cook mode", () => {
  it("shows one step in large text, how far along it is, and Next", () => {
    const html = cookPage(view(0));
    expect(html).toContain('<p class="cook-count">Step 1 of 3</p>');
    expect(html).toContain('<p class="cook-text">Heat the oil and fry the onion for 5 minutes.</p>');
    expect(html).toContain('data-action="cook-next"');
    expect(html).not.toContain('data-action="cook-back"');
    expect(html).toContain('href="#/recipe/own-Tomato%20Soup">← Recipe</a>');
  });

  it("has Back in the middle, and Finish instead of Next on the last step", () => {
    expect(cookPage(view(1))).toContain('data-action="cook-back"');
    const last = cookPage(view(2));
    expect(last).toContain('data-action="cook-finish">Finish</button>');
    expect(last).not.toContain('data-action="cook-next"');
  });

  it("offers a timer for a time the step gives, saying what it is for, and the longer end of a range", () => {
    expect(cookPage(view(0))).toContain('data-action="cook-start-timer" data-index="0">Start 5 minutes timer</button>');
    expect(cookPage(view(0))).toContain("for fry the onion");
    const range = cookPage(view(1));
    expect(range).toContain("Start 20 minutes timer");
    expect(range).toContain("check it at 20 minutes, it may need up to 25 minutes");
    expect(cookPage(view(2))).not.toContain("cook-start-timer");
  });

  it("lists every running timer by step and what it is for, each opening its step and each stoppable", () => {
    const timer = { id: "t1", step: 1, label: "simmer", endsAt: 872_000, seconds: 1200, done: false };
    const html = cookPage(view(2, { timers: [timer] }));
    expect(html).toContain('data-action="cook-go" data-step="1"');
    expect(html).toContain("<span>Step 2 · simmer</span>");
    expect(html).toContain('data-ends-at="872000">14:32</b>');
    expect(html).toContain('data-action="cook-cancel-timer" data-timer-id="t1"');
  });

  it("shows a running timer in place of its button", () => {
    const running = { id: "t1", step: 0, label: "fry the onion", endsAt: 60_000, seconds: 300, done: false };
    const offers = stepTimers(soup.steps[0] ?? "").map((offer) => ({ ...offer, running }));
    const html = cookPage(view(0, { offers }));
    expect(html).not.toContain('data-action="cook-start-timer"');
    expect(html).toContain('data-ends-at="60000">1:00</b><span>left to fry the onion</span>');
  });

  it("lists the ingredients the step uses, with amounts scaled like the recipe page", () => {
    const html = cookPage(view(0, { factor: 2, ingredients: [ingredient("olive oil", 2, "tbsp")] }));
    expect(html).toContain("<h2>For this step</h2>");
    expect(html).toContain("<li><b>4 tbsp</b> olive oil</li>");
    const pepper = cookPage(view(0, { ingredients: [ingredient("pepper", 0, "", "to serve")] }));
    expect(pepper).toContain('<li>pepper <span class="muted">(to serve)</span></li>');
  });
});

describe("pictures of the time left", () => {
  it("counts the share of a timer left, from 1 when started to 0 when done", () => {
    expect(shareLeft(300_000, 300, 0)).toBe(1);
    expect(shareLeft(300_000, 300, 150_000)).toBe(0.5);
    expect(shareLeft(300_000, 300, 400_000)).toBe(0);
    // A timer saved without its length counts as full until it ends.
    expect(shareLeft(300_000, Number.NaN, 0)).toBe(1);
  });

  it("draws a pot of soup by default, or the pie or egg timer, with --left set and live data to update it", () => {
    const pot = timerArtHtml("pot", "large", 0.5, { endsAt: 60_000, seconds: 120 });
    expect(pot).toContain('class="timer-art large" style="--left:0.5000" data-art-ends="60000" data-art-total="120"');
    expect(pot).toContain('class="art-soup"');
    expect(pot).toContain('class="art-steam"');
    expect(timerArtHtml("pie", "small", 1)).toContain('class="art-pie-filling"');
    expect(timerArtHtml("egg", "small", 1)).toContain('class="art-egg-hand"');
    expect(timerArtHtml("pot", "tiny", 0)).toContain('class="timer-art tiny done"');
  });

  it("shows the picture large for a running timer in its step, and small in the timers list", () => {
    const running = { id: "t1", step: 0, label: "fry the onion", endsAt: 150_000, seconds: 300, done: false };
    const offers = stepTimers(soup.steps[0] ?? "").map((offer) => ({ ...offer, running }));
    const html = cookPage(view(0, { offers, timers: [running] }));
    expect(html).toContain('class="timer-art large" style="--left:0.5000"');
    expect(html).toContain('class="timer-art small" style="--left:0.5000"');
    expect(cookPage(view(0, { offers, timers: [running], timerStyle: "pie" }))).toContain("art-pie-filling");
  });

  it("lets the person pick the look next to the timers, with the chosen one pressed", () => {
    const html = cookPage(view(0));
    expect(html).toContain('role="group" aria-label="Timer look"');
    expect(html).toContain('data-action="cook-timer-style" data-style="pot" aria-pressed="true"');
    expect(html).toContain('data-style="pie" aria-pressed="false"');
    expect(html).toContain("<span>Egg timer</span>");
    expect(cookPage(view(2))).not.toContain("Timer look");
  });
});

describe("the cooking strip on other screens", () => {
  it("shows the recipe, the step and the next timer, linking back to cook mode, but not on cook mode itself", () => {
    setCookingStrip({
      href: "#/cook/own-Tomato%20Soup",
      title: "Tomato Soup",
      step: "Step 2 of 3",
      timer: { label: "simmer", endsAt: Date.now() + 600_000, seconds: 1200 },
      style: "egg",
    });
    const html = header("day");
    expect(html).toContain('<a class="cooking-strip" href="#/cook/own-Tomato%20Soup"');
    expect(html).toContain('<span class="strip-line">Step 2 of 3 · Cooking <b>Tomato Soup</b></span>');
    expect(html).toMatch(
      /<span class="strip-line"><span class="timer-art tiny"[^>]*>[\s\S]*?art-egg-hand[\s\S]*?<\/span> <b class="strip-time" data-ends-at="\d+">\d+:\d\d<\/b> · simmer<\/span>/,
    );
    expect(html).toContain('<span class="strip-go-words">Back to cooking </span>›');
    expect(header("cook")).not.toContain("cooking-strip");
    setCookingStrip(null);
    expect(header("day")).not.toContain("cooking-strip");
  });
});

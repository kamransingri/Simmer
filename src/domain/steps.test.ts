import { describe, expect, it } from "vitest";
import { cleanSteps, hasBrokenSteps } from "./steps";

const ZERO_WIDTH = String.fromCharCode(0x200b);

describe("cleanSteps", () => {
  it("puts the text after a lone step number into that step, and drops the number", () => {
    expect(cleanSteps(["1", "Preheat the oven.", "2", "Mix the batter.", "3", "Bake for 20 minutes."])).toEqual([
      "Preheat the oven.",
      "Mix the batter.",
      "Bake for 20 minutes.",
    ]);
  });

  it("joins several lines that follow one number into a single step", () => {
    expect(cleanSteps(["1", "Chop the onions.", "Fry them until soft.", "2", "Add the stock."])).toEqual([
      "Chop the onions. Fry them until soft.",
      "Add the stock.",
    ]);
  });

  it("handles numbers written as 2., 3) and Step 4", () => {
    expect(cleanSteps(["1.", "Boil water.", "Step 2", "Add pasta.", "3)", "Drain."])).toEqual([
      "Boil water.",
      "Add pasta.",
      "Drain.",
    ]);
  });

  it("joins a STEP heading to its instructions", () => {
    expect(
      cleanSteps([
        "STEP 1 - MARINATING THE BEEF",
        "Mix the beef with soy sauce.",
        "STEP 2 - STIR FRY",
        "Fry the beef.",
      ]),
    ).toEqual(["Marinating the beef: Mix the beef with soy sauce.", "Stir fry: Fry the beef."]);
  });

  it("drops a heading or number that has nothing after it", () => {
    expect(cleanSteps(["1", "Do this.", "2"])).toEqual(["Do this."]);
    expect(cleanSteps(["Mix it.", "STEP 2 - SERVE"])).toEqual(["Mix it."]);
  });

  it("drops checkbox symbols and invisible characters on their own line", () => {
    expect(cleanSteps(["▢", "Mix the flour.", "▢", ZERO_WIDTH, "Bake it."])).toEqual(["Mix the flour.", "Bake it."]);
  });

  it("removes a number written in front of the text, with or without a space", () => {
    expect(cleanSteps(["1. Chop onions.", "2) Fry them.", "02.Melt the butter."])).toEqual([
      "Chop onions.",
      "Fry them.",
      "Melt the butter.",
    ]);
  });

  it("joins the end of a sentence that was broken across two lines", () => {
    expect(cleanSteps(["Mash the potatoes with a fork then press", "down."])).toEqual([
      "Mash the potatoes with a fork then press down.",
    ]);
  });

  it("joins a label such as Notes or Pro Tips: to the line under it, instead of making it a step", () => {
    expect(
      cleanSteps(["1", "Bake it.", "Notes", "Keeps for three days.", "Pro Tips:", "Chill the dough first."]),
    ).toEqual(["Bake it.", "Notes: Keeps for three days.", "Pro Tips: Chill the dough first."]);
  });

  it("takes only one line under a label, so the lines after it stay separate steps", () => {
    expect(cleanSteps(["Filling:", "Mix the cheese.", "Spread it on the base."])).toEqual([
      "Filling: Mix the cheese.",
      "Spread it on the base.",
    ]);
  });

  it("drops a label with nothing under it, and filler that is not a step", () => {
    expect(cleanSteps(["DIRECTIONS:", "Bake it.", "Serves 4", "Enjoy!", "Notes"])).toEqual(["Bake it."]);
    expect(cleanSteps(["Bake it.", "2 Servings"])).toEqual(["Bake it."]);
  });

  it("reads a label that has a number in front of it as a label, as in Mbuzi Choma", () => {
    expect(
      cleanSteps([
        "1. Steps for the Meat: ",
        " Roast it for 50 minutes.",
        "",
        "2. Steps for Ugali:",
        "Boil the water.",
      ]),
    ).toEqual(["Steps for the Meat: Roast it for 50 minutes.", "Steps for Ugali: Boil the water."]);
    expect(cleanSteps(["Bake it.", "2. Enjoy!"])).toEqual(["Bake it."]);
  });

  it("keeps short steps that really are instructions", () => {
    expect(cleanSteps(["Chill 2 hours.", "Serve warm.", "Serve."])).toEqual([
      "Chill 2 hours.",
      "Serve warm.",
      "Serve.",
    ]);
  });

  it("leaves ordinary one-line steps alone, and does not touch numbers inside a sentence", () => {
    expect(cleanSteps(["Preheat the oven to 200 degrees.", "Bake 12 minutes."])).toEqual([
      "Preheat the oven to 200 degrees.",
      "Bake 12 minutes.",
    ]);
  });

  it("never leaves a step that is only a number or symbols", () => {
    const messy = ["1", "2", "▢", "STEP 3", "4)", "Real step.", "5", "", "6."];
    const steps = cleanSteps(messy);
    expect(steps).toEqual(["Real step."]);
    expect(steps.every((step) => /[a-z]{3}/i.test(step))).toBe(true);
  });
});

describe("hasBrokenSteps", () => {
  it("spots saved steps where the numbers got separated from the instructions", () => {
    expect(hasBrokenSteps(["1", "Mix.", "2", "Bake."])).toBe(true);
    expect(hasBrokenSteps(["Step 3", "Mix."])).toBe(true);
    expect(hasBrokenSteps(["Mix.", "Bake 12 minutes."])).toBe(false);
  });

  it("spots symbol-only and heading steps, but not short real ones", () => {
    expect(hasBrokenSteps(["Mix.", "▢"])).toBe(true);
    expect(hasBrokenSteps(["Mix.", ZERO_WIDTH])).toBe(true);
    expect(hasBrokenSteps(["STEP 1 - MARINATING THE BEEF", "Mix."])).toBe(true);
    expect(hasBrokenSteps(["Mix.", "Notes"])).toBe(true);
    expect(hasBrokenSteps(["Mix.", "Enjoy!"])).toBe(true);
    expect(hasBrokenSteps(["Serve warm.", "Serve."])).toBe(false);
    expect(hasBrokenSteps(["Serve.", "Chill 2 hours."])).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { bodyForm } from "../domain/bodyGoals";
import { emptyProfile } from "../domain/state";
import { goalHelperHtml, goalSuggestionHtml } from "./goalHelper";
import { profilePage } from "./profile";

const filled = { ...bodyForm(undefined), aim: "lose" as const, sex: "male" as const, activity: "moderate" as const };
const typed = { ...filled, age: "20", heightFeet: "5", heightInches: "10", weightLb: "170" };

describe("Suggest goals for me", () => {
  it("is a button in Daily goals that opens the form", () => {
    const closed = profilePage(emptyProfile());
    expect(closed).toContain(
      'data-action="goal-helper" aria-expanded="false" aria-controls="goal-helper">Suggest goals for me',
    );
    expect(closed).not.toContain('data-form="goal-helper"');
    const open = profilePage(emptyProfile(), null, undefined, "installed", bodyForm(undefined));
    expect(open).toContain('data-form="goal-helper"');
    expect(open).toContain('aria-expanded="true" aria-controls="goal-helper">Close');
  });

  it("asks for the aim, a pace, sex, units, age, height, weight and how active", () => {
    const html = goalHelperHtml(filled);
    for (const name of ["aim", "pace", "sex", "units", "activity"]) expect(html).toContain(`name="${name}"`);
    for (const name of ["age", "heightFeet", "heightInches", "weightLb"]) expect(html).toContain(`name="${name}"`);
    expect(html).toContain('value="lose" data-role="body" checked>Lose weight');
    expect(html).toContain("Slow, about ½ lb a week");
    expect(html).toContain("Exercise 3–5 days a week");
  });

  it("hides the pace while keeping weight, and shows centimetres and kilograms when chosen", () => {
    expect(goalHelperHtml({ ...filled, aim: "keep" })).toContain('id="goal-pace" hidden');
    const metric = goalHelperHtml({ ...filled, units: "metric" });
    expect(metric).toContain('name="heightCm"');
    expect(metric).toContain('name="weightKg"');
    expect(metric).not.toContain('name="weightLb"');
    expect(metric).toContain("about 0.5 kg a week");
  });

  it("waits for the numbers, then shows the goals, how they were worked out, and a button to use them", () => {
    expect(goalSuggestionHtml(filled)).toContain("Fill in your age, height and weight to see your goals.");
    const html = goalSuggestionHtml(typed);
    expect(html).toContain("<b>2,270 kcal</b> · 139 g protein · 258 g carbs · 76 g fat");
    expect(html).toContain("about 1,787 kcal a day at rest, and about 2,770 with how active you are");
    expect(html).toContain("To lose about 1 lb a week, that's 500 kcal less.");
    expect(html).toContain('data-action="goal-use"');
    expect(html).toContain("not medical advice");
  });

  it("says why an answer can't be used instead of suggesting goals", () => {
    const html = goalSuggestionHtml({ ...typed, age: "16" });
    expect(html).toContain("These formulas are made for adults");
    expect(html).not.toContain('data-action="goal-use"');
  });
});

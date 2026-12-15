import { describe, expect, it } from "vitest";
import { type BodyStats, bodyForm, bodyFromForm, cleanBody, suggestGoals, switchUnits } from "./bodyGoals";

const man: BodyStats = {
  aim: "keep",
  pace: "steady",
  sex: "male",
  age: 30,
  heightCm: 180,
  weightKg: 80,
  activity: "moderate",
  units: "metric",
};

describe("suggested daily goals", () => {
  it("works out calories from the body at rest and activity, then protein, fat and carbs", () => {
    // At rest: 10 × 80 + 6.25 × 180 − 5 × 30 + 5 = 1,780 kcal; active 3–5 days a week: × 1.55 = 2,759.
    const suggestion = suggestGoals(man);
    expect(suggestion.restingKcal).toBe(1780);
    expect(suggestion.dailyKcal).toBe(2759);
    // Protein 1.6 g per kg; fat 30% of calories; carbs the rest (2,760 − 128 × 4 − 92 × 9) / 4.
    expect(suggestion.goals).toEqual({ kcal: 2760, protein: 128, fat: 92, carbs: 355 });
  });

  it("takes 250 or 500 kcal off to lose weight slowly or steadily, with more protein to keep muscle", () => {
    expect(suggestGoals({ ...man, aim: "lose" }).goals).toEqual({ kcal: 2260, protein: 144, fat: 75, carbs: 252 });
    expect(suggestGoals({ ...man, aim: "lose", pace: "slow" }).goals.kcal).toBe(2510);
    expect(suggestGoals({ ...man, aim: "gain", pace: "slow" }).goals.kcal).toBe(3010);
    expect(suggestGoals({ ...man, aim: "gain" }).change).toBe(500);
  });

  it("uses the women's formula, and never suggests losing on fewer than 1,200 kcal for a woman", () => {
    const woman: BodyStats = { ...man, sex: "female", age: 50, heightCm: 160, weightKg: 60, activity: "sitting" };
    // At rest: 600 + 1,000 − 250 − 161 = 1,189; sitting: × 1.2 = 1,427; less 500 would be 927.
    const suggestion = suggestGoals({ ...woman, aim: "lose" });
    expect(suggestion.restingKcal).toBe(1189);
    expect(suggestion.goals.kcal).toBe(1200);
    expect(suggestion.floored).toBe(true);
    expect(suggestGoals(woman).floored).toBe(false);
  });

  it("keeps protein to at most 35% of calories for a heavier person", () => {
    const goals = suggestGoals({ ...man, weightKg: 200, activity: "sitting" }).goals;
    expect(goals.kcal).toBe(3580);
    expect(goals.protein).toBe(313);
  });
});

describe("the suggestion form", () => {
  const typed = { ...bodyForm(undefined), age: "30", heightFeet: "5", heightInches: "11", weightLb: "176" };

  it("reads feet, inches and pounds", () => {
    const body = bodyFromForm(typed);
    expect(body).toMatchObject({ age: 30, heightCm: 180.3, weightKg: 79.8, units: "us" });
  });

  it("waits while a box is empty and says which answer can't be used", () => {
    expect(bodyFromForm({ ...typed, weightLb: "" })).toBe("incomplete");
    expect(bodyFromForm({ ...typed, age: "15" })).toEqual({
      problem: "These formulas are made for adults. For anyone under 18, a doctor or dietitian can suggest goals.",
    });
    expect(bodyFromForm({ ...typed, heightFeet: "9" })).toEqual({ problem: "Enter a height from 4 ft to 7 ft 6 in." });
    expect(bodyFromForm({ ...typed, weightLb: "lots" })).toEqual({ problem: "Enter a weight from 80 to 660 lb." });
  });

  it("keeps what was typed when switching to kilograms and centimetres, and back", () => {
    const metric = switchUnits(typed, "metric");
    expect(metric).toMatchObject({ units: "metric", heightCm: "180", weightKg: "79.8" });
    expect(switchUnits(metric, "us")).toMatchObject({ heightFeet: "5", heightInches: "11", weightLb: "176" });
  });

  it("starts blank in the units chosen in Settings", () => {
    expect(bodyForm(undefined, "metric").units).toBe("metric");
    expect(bodyForm(undefined).units).toBe("us");
  });

  it("starts from the answers saved last time", () => {
    expect(bodyForm({ ...man, units: "us" })).toMatchObject({
      age: "30",
      heightFeet: "5",
      heightInches: "11",
      weightLb: "176",
    });
  });

  it("keeps saved answers only when they are whole and sensible", () => {
    expect(cleanBody(man)).toEqual(man);
    expect(cleanBody({ ...man, age: 12 })).toBeUndefined();
    expect(cleanBody({ ...man, activity: "couch" })).toBeUndefined();
    expect(cleanBody(undefined)).toBeUndefined();
  });
});

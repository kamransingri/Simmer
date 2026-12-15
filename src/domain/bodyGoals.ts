import { KCAL_PER_GRAM } from "./macros";
import type { Goals } from "./types";

export type WeightAim = "lose" | "keep" | "gain";
export type Pace = "slow" | "steady";
export type Sex = "male" | "female" | "unsaid";
export type Activity = "sitting" | "light" | "moderate" | "very" | "extra";
export type BodyUnits = "us" | "metric";

/** What the person told the app about their body and aim, kept to suggest daily goals again later. */
export interface BodyStats {
  aim: WeightAim;
  pace: Pace;
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: Activity;
  units: BodyUnits;
}

export const WEIGHT_AIMS: readonly { key: WeightAim; label: string }[] = [
  { key: "lose", label: "Lose weight" },
  { key: "keep", label: "Keep my weight" },
  { key: "gain", label: "Gain weight" },
];

/** How fast to lose or gain: a change in calories a day, and what it comes to in a week. */
export const PACES: readonly { key: Pace; label: string; kcal: number; perWeek: { us: string; metric: string } }[] = [
  { key: "slow", label: "Slow", kcal: 250, perWeek: { us: "about ½ lb a week", metric: "about 0.25 kg a week" } },
  { key: "steady", label: "Steady", kcal: 500, perWeek: { us: "about 1 lb a week", metric: "about 0.5 kg a week" } },
];

export const SEXES: readonly { key: Sex; label: string }[] = [
  { key: "male", label: "Male" },
  { key: "female", label: "Female" },
  { key: "unsaid", label: "Prefer not to say" },
];

/** How active a person is, with the factor that turns calories burned at rest into calories burned in a day. */
export const ACTIVITIES: readonly { key: Activity; label: string; detail: string; factor: number }[] = [
  { key: "sitting", label: "Mostly sitting", detail: "Desk work and little exercise", factor: 1.2 },
  { key: "light", label: "Lightly active", detail: "Walking or exercise 1–3 days a week", factor: 1.375 },
  { key: "moderate", label: "Active", detail: "Exercise 3–5 days a week", factor: 1.55 },
  { key: "very", label: "Very active", detail: "Hard exercise 6–7 days a week", factor: 1.725 },
  { key: "extra", label: "Extra active", detail: "A physical job and training", factor: 1.9 },
];

/** The ranges a typed answer must fall in. The formulas are made for adults. */
export const BODY_LIMITS = {
  age: { min: 18, max: 100 },
  heightCm: { min: 120, max: 230 },
  weightKg: { min: 35, max: 300 },
};

/** The lowest daily calories suggested when losing weight, below which a doctor should be guiding it. */
const CALORIE_FLOOR: Record<Sex, number> = { male: 1500, female: 1200, unsaid: 1350 };

/** Protein per kilogram of body weight: a little more while losing, to keep muscle. */
const PROTEIN_PER_KG: Record<WeightAim, number> = { lose: 1.8, keep: 1.6, gain: 1.8 };
/** At most this share of calories from protein, so the suggestion stays balanced for heavier people. */
const MAX_PROTEIN_SHARE = 0.35;
const FAT_SHARE = 0.3;

const CM_PER_INCH = 2.54;
const KG_PER_LB = 0.45359237;

export const inchesToCm = (inches: number) => inches * CM_PER_INCH;
export const lbToKg = (lb: number) => lb * KG_PER_LB;
export const kgToLb = (kg: number) => kg / KG_PER_LB;
/** A height in feet and whole inches, as a person would say it. */
export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const total = Math.round(cm / CM_PER_INCH);
  return { feet: Math.floor(total / 12), inches: total % 12 };
}

/** Suggested daily goals, with the numbers behind them so the page can say how they were worked out. */
export interface GoalSuggestion {
  goals: Required<Goals>;
  /** Calories burned at rest (Mifflin-St Jeor), and in a day with the person's activity. */
  restingKcal: number;
  dailyKcal: number;
  /** Calories taken off (negative) or added for the aim and pace. */
  change: number;
  /** Whether the calories were raised to the lowest suggestion rather than the full change. */
  floored: boolean;
  proteinPerKg: number;
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/**
 * Daily goals from a person's body and aim. Calories: the Mifflin-St Jeor estimate of calories burned at rest,
 * times the activity factor, then less or more for losing or gaining, never below a safe floor. Protein from body
 * weight (capped at 35% of calories), fat at 30% of calories, and carbs the rest.
 */
export function suggestGoals(body: BodyStats): GoalSuggestion {
  const sexTerm = body.sex === "male" ? 5 : body.sex === "female" ? -161 : -78;
  const restingKcal = 10 * body.weightKg + 6.25 * body.heightCm - 5 * body.age + sexTerm;
  const factor = ACTIVITIES.find((level) => level.key === body.activity)?.factor ?? 1.2;
  const dailyKcal = restingKcal * factor;
  const pace = PACES.find((entry) => entry.key === body.pace)?.kcal ?? 500;
  const change = body.aim === "lose" ? -pace : body.aim === "gain" ? pace : 0;
  const wanted = dailyKcal + change;
  const floor = body.aim === "lose" ? CALORIE_FLOOR[body.sex] : 0;
  const kcal = roundTo(Math.max(wanted, floor), 10);
  const protein = Math.round(
    Math.min(body.weightKg * PROTEIN_PER_KG[body.aim], (kcal * MAX_PROTEIN_SHARE) / KCAL_PER_GRAM.protein),
  );
  const fat = Math.round((kcal * FAT_SHARE) / KCAL_PER_GRAM.fat);
  const carbs = Math.max(
    0,
    Math.round((kcal - protein * KCAL_PER_GRAM.protein - fat * KCAL_PER_GRAM.fat) / KCAL_PER_GRAM.carbs),
  );
  return {
    goals: { kcal, protein, carbs, fat },
    restingKcal: Math.round(restingKcal),
    dailyKcal: Math.round(dailyKcal),
    change,
    floored: wanted < floor,
    proteinPerKg: PROTEIN_PER_KG[body.aim],
  };
}

/** The suggestion form as typed: the choices, and the numbers as text in the units chosen. */
export interface BodyForm {
  aim: WeightAim;
  pace: Pace;
  sex: Sex;
  activity: Activity;
  units: BodyUnits;
  age: string;
  heightFeet: string;
  heightInches: string;
  heightCm: string;
  weightLb: string;
  weightKg: string;
}

/** The form a person starts from: their saved answers, or blank boxes with a steady pace in the given units. */
export function bodyForm(saved: BodyStats | undefined, units: BodyUnits = "us"): BodyForm {
  if (!saved) {
    return {
      aim: "keep",
      pace: "steady",
      sex: "unsaid",
      activity: "light",
      units,
      age: "",
      heightFeet: "",
      heightInches: "",
      heightCm: "",
      weightLb: "",
      weightKg: "",
    };
  }
  const { feet, inches } = cmToFeetInches(saved.heightCm);
  return {
    aim: saved.aim,
    pace: saved.pace,
    sex: saved.sex,
    activity: saved.activity,
    units: saved.units,
    age: String(saved.age),
    heightFeet: String(feet),
    heightInches: String(inches),
    heightCm: String(Math.round(saved.heightCm)),
    weightLb: String(Math.round(kgToLb(saved.weightKg))),
    weightKg: String(Math.round(saved.weightKg * 10) / 10),
  };
}

/** The form with its numbers moved to the other units, so switching units keeps what was typed. */
export function switchUnits(form: BodyForm, units: BodyUnits): BodyForm {
  if (form.units === units) return form;
  const read = readBodyForm(form);
  const heightCm = read.heightCm;
  const weightKg = read.weightKg;
  const height = heightCm === null ? null : cmToFeetInches(heightCm);
  return {
    ...form,
    units,
    heightFeet: height ? String(height.feet) : "",
    heightInches: height ? String(height.inches) : "",
    heightCm: heightCm === null ? "" : String(Math.round(heightCm)),
    weightLb: weightKg === null ? "" : String(Math.round(kgToLb(weightKg))),
    weightKg: weightKg === null ? "" : String(Math.round(weightKg * 10) / 10),
  };
}

const number = (text: string): number | null => {
  if (!text.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : Number.NaN;
};

/** The age, height and weight read from the form (null where left empty, NaN where not a number). */
function readBodyForm(form: BodyForm): { age: number | null; heightCm: number | null; weightKg: number | null } {
  const age = number(form.age);
  if (form.units === "metric") return { age, heightCm: number(form.heightCm), weightKg: number(form.weightKg) };
  const feet = number(form.heightFeet);
  const inches = number(form.heightInches) ?? 0;
  const weightLb = number(form.weightLb);
  return {
    age,
    heightCm: feet === null ? null : inchesToCm(feet * 12 + inches),
    weightKg: weightLb === null ? null : lbToKg(weightLb),
  };
}

/**
 * The body the form describes, or why it can't be used yet: "incomplete" while a box is empty, or a message saying
 * which answer is outside what the formulas are made for.
 */
export function bodyFromForm(form: BodyForm): BodyStats | "incomplete" | { problem: string } {
  const { age, heightCm, weightKg } = readBodyForm(form);
  if (age === null || heightCm === null || weightKg === null) return "incomplete";
  const { age: ages, heightCm: heights, weightKg: weights } = BODY_LIMITS;
  const metric = form.units === "metric";
  if (!(age >= ages.min && age <= ages.max)) {
    return {
      problem:
        age < ages.min && age > 0
          ? "These formulas are made for adults. For anyone under 18, a doctor or dietitian can suggest goals."
          : `Enter an age from ${ages.min} to ${ages.max}.`,
    };
  }
  if (!(heightCm >= heights.min && heightCm <= heights.max)) {
    return { problem: metric ? "Enter a height from 120 to 230 cm." : "Enter a height from 4 ft to 7 ft 6 in." };
  }
  if (!(weightKg >= weights.min && weightKg <= weights.max)) {
    return { problem: metric ? "Enter a weight from 35 to 300 kg." : "Enter a weight from 80 to 660 lb." };
  }
  return {
    aim: form.aim,
    pace: form.pace,
    sex: form.sex,
    activity: form.activity,
    units: form.units,
    age: Math.round(age),
    heightCm: Math.round(heightCm * 10) / 10,
    weightKg: Math.round(weightKg * 10) / 10,
  };
}

/** Whether a saved value is one of the choices, for reading saved data safely. */
export function isChoice<T extends string>(value: unknown, choices: readonly { key: T }[]): value is T {
  return choices.some((choice) => choice.key === value);
}

/** Saved body answers, or undefined when missing or not whole. */
export function cleanBody(value: unknown): BodyStats | undefined {
  const saved = (value ?? {}) as Partial<Record<keyof BodyStats, unknown>>;
  const inRange = (key: keyof typeof BODY_LIMITS) => {
    const value = saved[key];
    return typeof value === "number" && value >= BODY_LIMITS[key].min && value <= BODY_LIMITS[key].max;
  };
  if (
    !isChoice(saved.aim, WEIGHT_AIMS) ||
    !isChoice(saved.pace, PACES) ||
    !isChoice(saved.sex, SEXES) ||
    !isChoice(saved.activity, ACTIVITIES) ||
    (saved.units !== "us" && saved.units !== "metric") ||
    !inRange("age") ||
    !inRange("heightCm") ||
    !inRange("weightKg")
  )
    return undefined;
  return saved as BodyStats;
}

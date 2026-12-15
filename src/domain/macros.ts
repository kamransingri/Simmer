import { N, type NutritionResult } from "./nutrition";

/** The macronutrients the search can filter by. */
export type Macro = "protein" | "carbs" | "fat";
export type MacroLevel = "low" | "medium" | "high";

/** Each macronutrient's share of a recipe's calories, in whole percent. */
export type MacroShares = Record<Macro, number>;

/** Calories in a gram of each macronutrient. */
export const KCAL_PER_GRAM: Record<Macro, number> = { protein: 4, carbs: 4, fat: 9 };

/**
 * Where low ends and high starts, as a share of calories. Medium is everything between. Based on the ranges US
 * dietary guidelines give for adults (protein 10-35%, carbs 45-65%, fat 20-35% of calories), so "medium" is
 * roughly an ordinary meal and "low" and "high" stand out from it.
 */
export const MACRO_LEVELS: Record<Macro, { label: string; lowBelow: number; highFrom: number }> = {
  protein: { label: "Protein", lowBelow: 12, highFrom: 25 },
  carbs: { label: "Carbs", lowBelow: 25, highFrom: 55 },
  fat: { label: "Fat", lowBelow: 20, highFrom: 40 },
};

export const MACROS = Object.keys(MACRO_LEVELS) as Macro[];

/** A recipe with fewer calories than this (tea, a spice mix) has no meaningful split, so it gets no level. */
const MIN_KCAL = 50;

/**
 * The share of calories from protein, carbs and fat, or null when it cannot be told honestly: an ingredient was
 * not counted (its calories could change the split), or the recipe has almost no calories. Ingredients left out on
 * purpose ("salt, to taste") do not stop it. Shares are of the calories from these three, so they add up to 100.
 */
export function macroShares(result: NutritionResult): MacroShares | null {
  if (result.lines.some((line) => line.skipped !== null && line.skipped !== "to-taste")) return null;
  const kcal = {
    protein: (result.totals[N.protein] ?? 0) * KCAL_PER_GRAM.protein,
    carbs: (result.totals[N.carbs] ?? 0) * KCAL_PER_GRAM.carbs,
    fat: (result.totals[N.fat] ?? 0) * KCAL_PER_GRAM.fat,
  };
  const total = kcal.protein + kcal.carbs + kcal.fat;
  if (total < MIN_KCAL) return null;
  return {
    protein: Math.round((kcal.protein / total) * 100),
    carbs: Math.round((kcal.carbs / total) * 100),
    fat: Math.round((kcal.fat / total) * 100),
  };
}

export function macroLevel(macro: Macro, share: number): MacroLevel {
  const { lowBelow, highFrom } = MACRO_LEVELS[macro];
  return share < lowBelow ? "low" : share >= highFrom ? "high" : "medium";
}

/** "High (25% of calories or more)", for the menu and the chip. */
export function levelDescription(macro: Macro, level: MacroLevel): string {
  const { lowBelow, highFrom } = MACRO_LEVELS[macro];
  if (level === "low") return `Low (under ${lowBelow}% of calories)`;
  if (level === "high") return `High (${highFrom}% of calories or more)`;
  return `Medium (${lowBelow}–${highFrom - 1}% of calories)`;
}

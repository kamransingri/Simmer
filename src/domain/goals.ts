import { N } from "./nutrition";
import { round } from "./text";
import type { Goals } from "./types";

/** The daily goals a person can set, in the order they are shown, with the range a goal must fall in. */
export const GOALS: readonly { key: keyof Goals; label: string; unit: string; min: number; max: number }[] = [
  { key: "kcal", label: "Calories", unit: "kcal", min: 500, max: 10000 },
  { key: "protein", label: "Protein", unit: "g", min: 1, max: 1000 },
  { key: "carbs", label: "Carbs", unit: "g", min: 1, max: 1500 },
  { key: "fat", label: "Fat", unit: "g", min: 1, max: 1000 },
];

/**
 * A typed goal as a whole number, null for a blank box (no goal), or undefined when it is not a sensible goal,
 * so the page can say so instead of saving it.
 */
export function parseGoal(key: keyof Goals, text: string): number | null | undefined {
  if (!text.trim()) return null;
  const value = Number(text);
  const goal = GOALS.find((entry) => entry.key === key);
  if (!goal || !Number.isFinite(value) || value < goal.min || value > goal.max) return undefined;
  return Math.round(value);
}

/** How a day (or a combination of meals) is doing against one goal. */
export interface GoalProgress {
  key: keyof Goals;
  label: string;
  unit: string;
  amount: number;
  goal: number;
  /** Share of the goal reached, 0 to any size (120 means 20% over). */
  percent: number;
}

/** Progress toward each goal that is set, from a day's nutrient totals. */
export function goalProgress(totals: readonly number[], goals: Goals): GoalProgress[] {
  return GOALS.flatMap(({ key, label, unit }) => {
    const goal = goals[key];
    if (!goal) return [];
    const amount = totals[N[key]] ?? 0;
    return [{ key, label, unit, amount, goal, percent: (amount / goal) * 100 }];
  });
}

/** "38 g to go", "Goal reached", "20 g over". */
export function remainingText(progress: GoalProgress): string {
  const left = Math.round(progress.goal - progress.amount);
  if (left > 0) return `${left} ${progress.unit} to go`;
  if (left === 0) return "Goal reached";
  return `${-left} ${progress.unit} over`;
}

/** "112 of 150 g protein", for a short message such as the one after logging a meal. */
export function progressText(progress: GoalProgress): string {
  const amount = round(progress.amount, 0);
  return `${amount} of ${progress.goal} ${progress.unit}${progress.key === "kcal" ? "" : ` ${progress.label.toLowerCase()}`}`;
}

/** "1450 of 2200 kcal, 112 of 150 g protein" for the goals that are set, or "" when none are. */
export function progressSummary(totals: readonly number[], goals: Goals): string {
  return goalProgress(totals, goals).map(progressText).join(", ");
}

/** True when at least one goal is set. */
export function hasGoals(goals: Goals): boolean {
  return GOALS.some(({ key }) => Boolean(goals[key]));
}

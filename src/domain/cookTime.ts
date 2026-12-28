/**
 * How long a recipe takes, estimated from the times its steps give ("simmer for 20 minutes"), the same times cook
 * mode offers as timers. Steps without a time (chopping, "until golden") aren't counted, so it's an estimate.
 */
import { stepTimers } from "./cookSteps";
import type { Recipe } from "./types";

/** The minutes the recipe's steps add up to, or null when no step gives a time. */
export function estimatedMinutes(recipe: Pick<Recipe, "steps">): number | null {
  const seconds = recipe.steps.reduce(
    (total, step) => total + stepTimers(step).reduce((sum, timer) => sum + timer.seconds, 0),
    0,
  );
  return seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : null;
}

/**
 * Below this, the step times add up to too little to say how long a recipe takes (most of its steps gave no time):
 * a "20-Minute Beef Stroganoff" adds up to 3 minutes.
 */
const MIN_USABLE_MINUTES = 10;

/** The estimated minutes when they're enough to go by, else null: the time isn't known. */
export function usableMinutes(recipe: Pick<Recipe, "steps">): number | null {
  const minutes = estimatedMinutes(recipe);
  return minutes !== null && minutes >= MIN_USABLE_MINUTES ? minutes : null;
}

/** "about 35 min", "about 1 h 20 min". */
export function minutesText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `about ${hours ? `${hours} h${rest ? ` ${rest} min` : ""}` : `${rest} min`}`;
}

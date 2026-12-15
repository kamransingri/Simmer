/**
 * Offering to keep leftovers after "I ate this", from a recipe, Today's "Plan a meal" or the Calendar. Each passes
 * the meals it logged here once they are saved.
 */
import { commitWithUndo, getData, render, toast } from "../app";
import { type LeftoverOffer, leftoverOffer, leftoverText } from "../domain/leftovers";
import { keepLeftovers } from "../domain/state";
import type { LogEntry, Recipe } from "../domain/types";

/** A meal just logged, with the recipe it came from. */
export interface LoggedMeal {
  meal: Omit<LogEntry, "id">;
  recipe: Recipe;
}

/** The leftovers the meals leave, one per recipe, as the data stands before they're kept. */
export function leftoverOffers(meals: LoggedMeal[]): LeftoverOffer[] {
  const offers: LeftoverOffer[] = [];
  for (const { meal, recipe } of meals) {
    const offer = leftoverOffer(getData(), meal, recipe);
    if (offer && !offers.some((other) => other.recipeId === offer.recipeId && other.made === offer.made)) {
      offers.push(offer);
    }
  }
  return offers;
}

/**
 * Says `message` about the meals just logged and, when servings are left, asks in the same message whether to keep
 * them as leftovers. Returns false when there is nothing to ask, so the caller shows its own message instead.
 */
export function askToKeepLeftovers(meals: LoggedMeal[], message: string): boolean {
  const offers = leftoverOffers(meals);
  if (!offers.length) return false;
  const what = leftoverText(offers);
  toast(`${message}. Keep ${what} as leftovers?`, {
    yes() {
      commitWithUndo(keepLeftovers(getData(), offers), `Kept ${what} as leftovers. They're on Today.`);
      render();
    },
  });
  return true;
}

import type { Recipe } from "./types";

/**
 * The number kept in a recipe whose servings nobody has stated. It exists only so the data always holds a number.
 * It is never shown as if it were true: while a recipe's servings are not stated, nothing is worked out per serving.
 */
export const PLACEHOLDER_SERVINGS = 4;

/** True when the recipe's source or the person has said how many servings it makes. */
export function servingsKnown(recipe: Pick<Recipe, "servingsAssumed">): boolean {
  return recipe.servingsAssumed !== true;
}

/** The recipe with its servings stated, at this number. */
export function withServings(recipe: Recipe, servings: number): Recipe {
  const { servingsAssumed: _notStated, ...stated } = recipe;
  return { ...stated, servings };
}

/** The recipe with its servings marked as not stated. The number kept in it is only a placeholder. */
export function withoutServings(recipe: Recipe): Recipe {
  return {
    ...recipe,
    servings: recipe.servingsAssumed ? recipe.servings : PLACEHOLDER_SERVINGS,
    servingsAssumed: true,
  };
}

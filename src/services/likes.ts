/** Likes on shared recipes, from the likes server (see src/server/likes.ts). */

export interface LikeState {
  count: number;
  liked: boolean;
}

const DEVICE_KEY = "mise.deviceId";

/** This device's random id, made once, so it counts as one like per recipe. It names no one. */
function deviceId(): string {
  try {
    const saved = localStorage.getItem(DEVICE_KEY);
    if (saved) return saved;
    const made = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, made);
    return made;
  } catch {
    // Without storage this visit still gets an id; its likes just can't be recognised next time.
    return crypto.randomUUID();
  }
}

/** Only recipes everyone has can be liked: a person's own recipes exist only on their device. */
export const canBeLiked = (recipeId: string): boolean => /^(?:mealdb|wikibooks)-/.test(recipeId);

async function answer(response: Response): Promise<LikeState> {
  if (!response.ok) throw new Error(`Likes server answered ${response.status}`);
  return (await response.json()) as LikeState;
}

export async function fetchLikes(recipeId: string): Promise<LikeState> {
  const query = new URLSearchParams({ recipe: recipeId, device: deviceId() });
  return answer(await fetch(`api/likes?${query}`));
}

export async function setLike(recipeId: string, liked: boolean): Promise<LikeState> {
  return answer(
    await fetch("api/likes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipe: recipeId, device: deviceId(), liked }),
    }),
  );
}

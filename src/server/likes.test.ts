import { describe, expect, it } from "vitest";
import { handleLikes, type LikesStore } from "./likes";

/** A store kept in memory, standing in for the shared one. */
function memoryStore(): LikesStore {
  const likers = new Map<string, string[]>();
  return {
    get: async (recipeId) => likers.get(recipeId) ?? [],
    set: async (recipeId, devices) => {
      likers.set(recipeId, devices);
    },
  };
}

const ana = "0f8fad5b-d9cb-469f-a165-70867728950e";
const ben = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

const get = (store: LikesStore, recipe: string, device: string) =>
  handleLikes(new Request(`https://simmer.test/api/likes?recipe=${recipe}&device=${device}`), store);

const like = (store: LikesStore, recipe: string, device: string, liked: boolean) =>
  handleLikes(
    new Request("https://simmer.test/api/likes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipe, device, liked }),
    }),
    store,
  );

describe("the shared likes", () => {
  it("counts each person's like once, so everyone sees the running total", async () => {
    const store = memoryStore();
    await like(store, "mealdb-52772", ana, true);
    await like(store, "mealdb-52772", ana, true);
    await like(store, "mealdb-52772", ben, true);
    const seenByAna = await (await get(store, "mealdb-52772", ana)).json();
    expect(seenByAna).toEqual({ count: 2, liked: true });
    const seenByStranger = await (await get(store, "mealdb-52772", "1b4e28ba-2fa1-41d2-883f-0016d3cca427")).json();
    expect(seenByStranger).toEqual({ count: 2, liked: false });
  });

  it("takes a like back when it is pressed again", async () => {
    const store = memoryStore();
    await like(store, "wikibooks-123", ana, true);
    const after = await (await like(store, "wikibooks-123", ana, false)).json();
    expect(after).toEqual({ count: 0, liked: false });
  });

  it("refuses a recipe that only exists on one person's device, or anything malformed", async () => {
    const store = memoryStore();
    expect((await like(store, "own-Carbonara", ana, true)).status).toBe(400);
    expect((await like(store, "mealdb-52772", "not-a-device", true)).status).toBe(400);
    expect((await get(store, "mealdb-<script>", ana)).status).toBe(400);
    expect((await handleLikes(new Request("https://simmer.test/api/likes", { method: "DELETE" }), store)).status).toBe(
      405,
    );
  });
});

/**
 * The shared likes, the one part of Simmer that is not kept on each person's device. Each recipe from the shared
 * collections (TheMealDB, Wikibooks) keeps the list of devices that like it, so its total is the same for everyone
 * and each device counts once. No names or accounts: a device is a random id made on that device.
 *
 * Written against the web's Request and Response, so the same code answers in the dev server (a JSON file) and on
 * a host's server function (its own storage); only the `LikesStore` changes.
 */

export interface LikesStore {
  /** The devices that like a recipe. */
  get(recipeId: string): Promise<string[]>;
  set(recipeId: string, devices: string[]): Promise<void>;
}

/** Recipes everyone shares. A person's own recipes ("own-…") exist only on their device, so they can't be liked. */
const SHARED_RECIPE = /^(?:mealdb|wikibooks)-[A-Za-z0-9_-]{1,80}$/;
const DEVICE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const valid = (recipe: unknown, device: unknown): recipe is string =>
  typeof recipe === "string" && SHARED_RECIPE.test(recipe) && typeof device === "string" && DEVICE.test(device);

/** GET ?recipe=…&device=… gives { count, liked }; POST { recipe, device, liked } sets that device's like. */
export async function handleLikes(request: Request, store: LikesStore): Promise<Response> {
  if (request.method === "GET") {
    const params = new URL(request.url).searchParams;
    const recipe = params.get("recipe");
    const device = params.get("device");
    if (!valid(recipe, device)) return json({ error: "Unknown recipe or device." }, 400);
    const devices = await store.get(recipe);
    return json({ count: devices.length, liked: devices.includes(device as string) });
  }
  if (request.method === "POST") {
    const body = (await request.json().catch(() => null)) as { recipe?: unknown; device?: unknown; liked?: unknown };
    if (!body || !valid(body.recipe, body.device) || typeof body.liked !== "boolean") {
      return json({ error: "Unknown recipe or device." }, 400);
    }
    const device = body.device as string;
    const others = (await store.get(body.recipe)).filter((other) => other !== device);
    const devices = body.liked ? [...others, device] : others;
    await store.set(body.recipe, devices);
    return json({ count: devices.length, liked: body.liked });
  }
  return json({ error: "Only GET and POST." }, 405);
}

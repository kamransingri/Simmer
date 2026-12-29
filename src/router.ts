/** The screens of the app, chosen by the part of the address after the "#". */
export type Route =
  | { name: "home" }
  | { name: "search" }
  | { name: "day" }
  | { name: "calendar"; date: string | null }
  | { name: "plan"; start: string | null }
  | { name: "plan-shopping"; start: string | null }
  | { name: "profile" }
  | { name: "settings" }
  | { name: "account" }
  | { name: "kitchen"; folderId: string | null }
  | { name: "pantry" }
  | { name: "shopping" }
  | { name: "recipe"; id: string }
  | { name: "found"; id: string }
  | { name: "new" }
  | { name: "edit"; id: string }
  | { name: "cook"; id: string };

export function parseRoute(hash: string): Route {
  const [name, arg] = hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  switch (name) {
    case "search":
      return { name: "search" };
    case "day":
      return { name: "day" };
    case "calendar":
      return { name: "calendar", date: arg || null };
    case "plan":
      return { name: "plan", start: arg || null };
    case "plan-shopping":
      return { name: "plan-shopping", start: arg || null };
    case "profile":
      return { name: "profile" };
    case "settings":
      return { name: "settings" };
    case "account":
      return { name: "account" };
    // "library" is the old name of My recipes, whose address is still #/kitchen.
    case "kitchen":
    case "library":
      return { name: "kitchen", folderId: arg || null };
    case "pantry":
      return { name: "pantry" };
    case "shopping":
      return { name: "shopping" };
    case "recipe":
      return arg ? { name: "recipe", id: arg } : { name: "kitchen", folderId: null };
    case "found":
      return arg ? { name: "found", id: arg } : { name: "search" };
    case "new":
      return { name: "new" };
    case "cook":
      return arg ? { name: "cook", id: arg } : { name: "kitchen", folderId: null };
    case "edit":
      return arg ? { name: "edit", id: arg } : { name: "kitchen", folderId: null };
    default:
      // The app opens on the For you screen.
      return { name: "home" };
  }
}

export const currentRoute = (): Route => parseRoute(location.hash);

/** Moves to another screen. */
export function goTo(hash: string): void {
  location.hash = hash;
}

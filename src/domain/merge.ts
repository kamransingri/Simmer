/**
 * Bringing two devices' data together. Each merge looks at three versions: `base` (what the device and the account
 * last agreed on), `local` (this device now) and `remote` (the account now). Whatever only one side changed is kept;
 * when both changed the same thing, the newer side wins. Something changed on one side and deleted on the other is
 * kept, because losing work is worse than deleting twice.
 */
import { MAX_VIEWED } from "./state";
import type { AppData, Folder, Profile, Recipe } from "./types";

export type Side = "local" | "remote";

/** Text that is equal for equal values, whatever order their fields are in (the account's database reorders them). */
function canonical(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, part: unknown) =>
    part && typeof part === "object" && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)))
      : part,
  );
}

export const same = (a: unknown, b: unknown): boolean => a === b || canonical(a) === canonical(b);

function mergeValue<T>(base: T | undefined, local: T, remote: T, newer: Side): T {
  if (same(local, remote) || same(remote, base)) return local;
  if (same(local, base)) return remote;
  return newer === "local" ? local : remote;
}

/** Merges field by field, so a star given on one device and a step edited on another are both kept. */
export function mergeFields<T extends object>(base: Partial<T> | undefined, local: T, remote: T, newer: Side): T {
  const merged: Partial<T> = {};
  for (const key of new Set([...Object.keys(local), ...Object.keys(remote)]) as Set<keyof T>) {
    const value = mergeValue(base?.[key], local[key], remote[key], newer);
    if (value !== undefined) merged[key] = value;
  }
  return merged as T;
}

type MergeItem<T> = (base: T | undefined, local: T, remote: T, newer: Side) => T;

function mergeList<T>(
  base: readonly T[],
  local: T[],
  remote: T[],
  newer: Side,
  keyOf: (item: T) => string,
  mergeItem: MergeItem<T> = mergeValue,
): T[] {
  if (same(local, remote) || same(remote, base)) return local;
  if (same(local, base)) return remote;
  const byKey = (items: readonly T[]) => new Map(items.map((item) => [keyOf(item), item]));
  const [before, here, there] = [byKey(base), byKey(local), byKey(remote)];

  /** The merged item, or undefined when it was deleted. */
  const settle = (key: string): T | undefined => {
    const [old, mine, theirs] = [before.get(key), here.get(key), there.get(key)];
    if (mine !== undefined && theirs !== undefined) return mergeItem(old, mine, theirs, newer);
    const kept = mine ?? theirs;
    return old !== undefined && same(kept, old) ? undefined : kept;
  };

  // The newer side's order, with the other side's extra items put after the item they followed there.
  const order = [...(newer === "local" ? here : there).keys()];
  const placed = new Set(order);
  let previous: string | null = null;
  for (const key of (newer === "local" ? there : here).keys()) {
    if (!placed.has(key)) {
      order.splice(previous === null ? 0 : order.indexOf(previous) + 1, 0, key);
      placed.add(key);
    }
    previous = key;
  }
  return order.map(settle).filter((item): item is T => item !== undefined);
}

const mergeWords = <T extends string>(base: readonly T[], local: T[], remote: T[], newer: Side): T[] =>
  mergeList(base, local, remote, newer, (word) => word);

const byId = (item: { id: string }): string => item.id;

const mergeFolder: MergeItem<Folder> = (base, local, remote, newer) => ({
  id: local.id,
  name: mergeValue(base?.name, local.name, remote.name, newer),
  recipeIds: mergeWords(base?.recipeIds ?? [], local.recipeIds, remote.recipeIds, newer),
});

/** Two devices may each have made a "Dinner" folder before sharing an account: those become one. */
function joinSameNames(folders: Folder[]): Folder[] {
  const byName = new Map<string, Folder>();
  for (const folder of folders) {
    const name = folder.name.trim().toLowerCase();
    const twin = byName.get(name);
    byName.set(name, twin ? { ...twin, recipeIds: [...new Set([...twin.recipeIds, ...folder.recipeIds])] } : folder);
  }
  return byName.size === folders.length ? folders : [...byName.values()];
}

function mergeProfile(base: Profile, local: Profile, remote: Profile, newer: Side): Profile {
  const body = mergeValue(base.body, local.body, remote.body, newer);
  return {
    diets: mergeWords(base.diets, local.diets, remote.diets, newer),
    allergies: mergeWords(base.allergies, local.allergies, remote.allergies, newer),
    favoriteCuisines: mergeWords(base.favoriteCuisines, local.favoriteCuisines, remote.favoriteCuisines, newer),
    goals: mergeFields(base.goals, local.goals, remote.goals, newer),
    dislikes: mergeWords(base.dislikes, local.dislikes, remote.dislikes, newer),
    ...(body ? { body } : {}),
  };
}

function mergeViewed(base: string[], local: string[], remote: string[], newer: Side): string[] {
  if (same(remote, base) || same(local, remote)) return local;
  if (same(local, base)) return remote;
  const [first, second] = newer === "local" ? [local, remote] : [remote, local];
  return [...new Set([...first, ...second])].slice(0, MAX_VIEWED);
}

export function mergeData(base: AppData, local: AppData, remote: AppData, newer: Side): AppData {
  const list = <T extends { id: string }>(pick: (data: AppData) => T[], mergeItem?: MergeItem<T>): T[] =>
    mergeList(pick(base), pick(local), pick(remote), newer, byId, mergeItem);
  return {
    recipes: list<Recipe>((data) => data.recipes, mergeFields),
    folders: joinSameNames(list((data) => data.folders, mergeFolder)),
    pantry: {
      items: mergeList(base.pantry.items, local.pantry.items, remote.pantry.items, newer, (item) =>
        item.name.trim().toLowerCase(),
      ),
      assumeBasics: mergeValue(base.pantry.assumeBasics, local.pantry.assumeBasics, remote.pantry.assumeBasics, newer),
    },
    shopping: list((data) => data.shopping),
    log: list((data) => data.log),
    plans: list((data) => data.plans),
    profile: mergeProfile(base.profile, local.profile, remote.profile, newer),
    viewed: mergeViewed(base.viewed, local.viewed, remote.viewed, newer),
    settings: mergeFields(base.settings, local.settings, remote.settings, newer),
    usualFoods: list((data) => data.usualFoods),
    leftovers: list((data) => data.leftovers),
  };
}

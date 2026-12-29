/** Use-by dates in the pantry: which foods to use soon, and the recipes that use them. */
import { describeDay, shiftDate, shortDay } from "./daily";
import type { PantryMatch } from "./pantry";
import type { PantryItem } from "./types";

/** A food is in "Use soon" from this many days before its date. */
export const USE_SOON_DAYS = 3;
/** The most recipes put first for using such foods. Something like milk is in hundreds. */
export const MAX_SOON_RECIPES = 6;

/** Whether the food is best cooked on `date`: its use-by date is that day or in the few days after, and not past. */
export const isUseSoon = (item: PantryItem, date: string): boolean =>
  item.useBy !== undefined && item.useBy >= date && item.useBy <= shiftDate(date, USE_SOON_DAYS);

export const isPastUseBy = (item: PantryItem, today: string): boolean => item.useBy !== undefined && item.useBy < today;

/** The foods to use soon, those past their date included, the earliest first; and the rest, as they were. */
export function splitUseSoon(items: readonly PantryItem[], today: string): { soon: PantryItem[]; rest: PantryItem[] } {
  const isSoon = (item: PantryItem) => isUseSoon(item, today) || isPastUseBy(item, today);
  return {
    soon: items.filter(isSoon).sort((a, b) => (a.useBy ?? "").localeCompare(b.useBy ?? "")),
    rest: items.filter((item) => !isSoon(item)),
  };
}

/** "Use by today", "Use by Fri, Jan 1", or "Use-by date passed Sun, Dec 27". */
export function useByText(useBy: string, today: string): string {
  if (useBy < today) return `Use-by date passed ${shortDay(useBy)}`;
  const near = useBy <= shiftDate(today, 1);
  return `Use by ${near ? describeDay(useBy, today).toLowerCase() : shortDay(useBy)}`;
}

/** The ranked recipes with a few that use foods to use soon put first, each saying which. */
export function useSoonFirst(ranked: PantryMatch[], items: readonly PantryItem[], today: string): PantryMatch[] {
  const soon = items.filter((item) => isUseSoon(item, today));
  if (!soon.length) return ranked;
  const first: PantryMatch[] = [];
  const others: PantryMatch[] = [];
  for (const match of ranked) {
    const useSoon = first.length < MAX_SOON_RECIPES ? soon.filter(({ name }) => match.usedItems.includes(name)) : [];
    if (useSoon.length) first.push({ ...match, useSoon });
    else others.push(match);
  }
  return [...first, ...others];
}

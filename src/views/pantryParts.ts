import { todayString } from "../domain/daily";
import { type PantryMatch, standInText } from "../domain/pantry";
import { formatStock } from "../domain/stock";
import type { PantryItem } from "../domain/types";
import { type Unit, unitLabel } from "../domain/units";
import { useByText } from "../domain/useBy";
import { esc, recipeThumb, stockAmount, suggestBox } from "./common";

/** The units offered beside an amount, most used first. No unit means a count ("eggs 12"). */
const PANTRY_UNITS: Unit[] = [
  "",
  "g",
  "kg",
  "oz",
  "lb",
  "ml",
  "l",
  "cup",
  "tbsp",
  "tsp",
  "fl oz",
  "can",
  "slice",
  "clove",
];

/** The unit menu's choices, with `selected` chosen. */
export function unitOptions(selected: Unit = ""): string {
  return PANTRY_UNITS.map(
    (unit) =>
      `<option value="${esc(unit)}"${unit === selected ? " selected" : ""}>${unit ? esc(unitLabel(unit, 2)) : "no unit"}</option>`,
  ).join("");
}

/**
 * The form that adds a food: the food (with suggestions), then an optional amount and its unit in boxes of their
 * own. Used for the pantry and for the foods someone has just for today.
 */
export function pantryAddForm(
  kind: "pantry-add" | "today-add" | "shopping-add",
  foodLabel: string,
  placeholder: string,
): string {
  return `<form class="pantry-add-form" data-form="${kind}">
    <label class="field add-food"><span>${esc(foodLabel)}</span>
      ${suggestBox("foods", `${kind}-suggestions`, `name="items" placeholder="${esc(placeholder)}" autocomplete="off" required`)}</label>
    <label class="field add-amount"><span>Amount</span>
      <input name="qty" type="number" min="0" step="any" inputmode="decimal" placeholder="Optional"></label>
    <label class="field add-unit"><span>Unit</span><select name="unit">${unitOptions()}</select></label>
    <button class="btn primary" type="submit">Add</button>
  </form>`;
}

/**
 * One food the person has just for today, as a pill: its name and amount (press to change the amount), + to keep it
 * in the pantry, and a button to remove it.
 */
export function todayChip(item: PantryItem): string {
  const amount = stockAmount(item);
  const name = esc(item.name);
  return `<li class="pill"><button type="button" class="pill-name" data-action="edit-today-item" data-name="${name}" title="Change the amount" aria-label="Change ${esc(formatStock(item))}">${name}${amount ? ` <small>· ${esc(amount)}</small>` : ""}</button>
    <button type="button" class="pill-btn" data-action="keep-today" data-name="${name}" aria-label="Save ${name} to my pantry" title="Save to my pantry">+</button>
    <button type="button" class="pill-btn" data-action="remove-today" data-name="${name}" aria-label="Remove ${name}">×</button></li>`;
}

/** A recipe ranked by what the person has: how much of it they have, what is missing or short. */
function matchCard(match: PantryMatch, savedIds: ReadonlySet<string>): string {
  const { recipe } = match;
  const href = savedIds.has(recipe.id)
    ? `#/recipe/${encodeURIComponent(recipe.id)}`
    : `#/found/${encodeURIComponent(recipe.id)}`;
  const shownMissing = match.missing
    .slice(0, 6)
    .map((ingredient) => esc(ingredient.name))
    .join(", ");
  const moreMissing = match.missing.length > 6 ? ` and ${match.missing.length - 6} more` : "";
  const shortLines = match.short
    .slice(0, 4)
    .map(
      ({ ingredient, haveQty }) =>
        `${esc(ingredient.name)} (have ${esc(stockAmount({ ...ingredient, qty: haveQty }))} of ${esc(stockAmount(ingredient))})`,
    )
    .join(", ");
  const moreShort = match.short.length > 4 ? ` and ${match.short.length - 4} more` : "";
  const nothingWrong = !match.missing.length && !match.short.length;
  const percent = Math.round((match.have / match.needed) * 100);
  const where = savedIds.has(recipe.id) ? `<span class="tag">In my recipes</span>` : "";
  // A food that stands in for another is named on its own line ("Using your fish for the salmon"), not twice.
  const standingIn = new Set(match.standIns.map(({ item }) => item));
  const useSoon = match.useSoon ?? [];
  const usedItems = match.usedItems.filter(
    (item) => !standingIn.has(item) && !useSoon.some(({ name }) => name === item),
  );
  return `<li><a class="match" href="${href}">
    <div class="thumb">${recipeThumb(recipe, "180px")}</div>
    <div class="match-body">
      <h4>${esc(recipe.title)} ${where}</h4>
      <p class="fit"><b>You have ${match.have} of ${match.needed}</b> ingredients</p>
      <div class="fitbar" role="img" aria-label="${percent}% of the ingredients"><i style="width:${percent}%"></i></div>
      ${match.missing.length ? `<p class="muted">Missing: ${shownMissing}${moreMissing}</p>` : ""}
      ${match.short.length ? `<p class="muted short">Not enough: ${shortLines}${moreShort}</p>` : ""}
      ${nothingWrong ? `<p class="muted ready">Nothing missing</p>` : ""}
      ${useSoon.length ? `<p class="ready">Uses your ${useSoon.map(({ name, useBy = "" }) => `${esc(name)} (${esc(useByText(useBy, todayString()).replace("Use", "use"))})`).join(", ")}</p>` : ""}
      ${usedItems.length ? `<p class="muted">Uses your ${usedItems.slice(0, 6).map(esc).join(", ")}</p>` : ""}
      ${match.standIns.length ? `<p class="muted">Using ${esc(standInText(match.standIns))}</p>` : ""}
    </div></a></li>`;
}

function missingHeading(count: number): string {
  if (count === 0) return "Ready to cook";
  if (count >= 3) return "3 or more ingredients missing or short";
  return `${count} ingredient${count === 1 ? "" : "s"} missing or short`;
}

/** Ranked recipes in groups: those that use foods to use soon, ready to cook, then 1, 2, 3 or more ingredients missing or short. */
export function pantryMatchesHtml(matches: readonly PantryMatch[], savedIds: ReadonlySet<string>): string {
  const groups: string[] = [];
  const soon = matches.filter((match) => match.useSoon);
  if (soon.length) {
    groups.push(
      `<h3 class="group">Use soon</h3><ul class="matches">${soon.map((match) => matchCard(match, savedIds)).join("")}</ul>`,
    );
  }
  let currentGroup = -1;
  let items = "";
  const closeGroup = () => {
    if (items) groups.push(`<h3 class="group">${missingHeading(currentGroup)}</h3><ul class="matches">${items}</ul>`);
    items = "";
  };
  for (const match of matches) {
    if (match.useSoon) continue;
    const group = Math.min(match.missing.length + match.short.length, 3);
    if (group !== currentGroup) {
      closeGroup();
      currentGroup = group;
    }
    items += matchCard(match, savedIds);
  }
  closeGroup();
  return groups.join("");
}

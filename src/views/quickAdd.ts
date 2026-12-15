/**
 * Quick add on Today: a sheet (from the bottom on a phone, a panel in the middle on a laptop) with a search over
 * Simmer's food data, then the picked food's amount, portion and meal label, and what that amount adds to the day.
 */
import { foodIcon, singleFoodIcon } from "../domain/foodIcon";
import { shortFoodName } from "../domain/quickAdd";
import { esc } from "./common";

/** Calories and the three macros in grams. */
export interface QuickNutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

/** A food in the search results, shown at its usual portion. */
export interface QuickFoodRow {
  id: number;
  name: string;
  /** The portion its numbers are for: "1 medium (7" to 7-7/8" long)", or "100 g". */
  portion: string;
  nutrients: QuickNutrients;
}

export interface QuickPicked {
  id: number;
  name: string;
  /** The amount as typed, kept as text so a half-typed "1." isn't rewritten. */
  amount: string;
  portionKey: string;
  choices: { key: string; label: string; grams: number }[];
  note: string;
  /** Whether "Save as a usual food" is ticked. */
  star: boolean;
  /** What the amount adds to the day, or null when the amount isn't usable (with `problem` saying why). */
  preview: QuickNutrients | null;
  problem: string | null;
}

export interface QuickAddView {
  status: "idle" | "loading" | "ready" | "failed";
  query: string;
  results: QuickFoodRow[];
  /** The corrected spelling the results are for ("banana" for "bananna"), if it was corrected. */
  corrected: string | null;
  /** True when no food has every word searched for. */
  partial: boolean;
  /** The food chosen, with its amount; null while searching. */
  picked: QuickPicked | null;
  /** "today", or the day shown ("yesterday", "Mon, Nov 17"). */
  dayLabel: string;
  /** The starred foods, the newest first, each with its saved amount. */
  usuals: UsualRow[];
  /** The meals eaten lately, the most recent first, to log again in one tap. */
  recent: RecentRow[];
}

/** A meal eaten lately, as it was last logged. */
export interface RecentRow {
  /** The logged meal it copies. */
  entryId: string;
  title: string;
  /** How much: the food's amount ("1 medium · 118 g"), or the recipe's servings ("2 servings"). */
  amount: string;
  /** True for a single food from Quick add, false for a recipe. */
  isFood: boolean;
  nutrients: QuickNutrients;
}

/** A starred food in Quick add, ready to add in one tap. */
export interface UsualRow {
  id: string;
  name: string;
  amount: string;
  nutrients: QuickNutrients;
}

/** Calories from each macro (4, 4 and 9 per gram), as a thin bar in the macro colours. */
export function macroBar(n: QuickNutrients): string {
  const parts = [
    ["protein", n.protein * 4],
    ["carbs", n.carbs * 4],
    ["fat", n.fat * 9],
  ] as const;
  const total = parts.reduce((sum, [, kcal]) => sum + kcal, 0);
  if (total <= 0) return "";
  const segments = parts
    .filter(([, kcal]) => kcal > 0)
    .map(
      ([macro, kcal]) => `<span class="macro-${macro}" style="flex-grow:${Math.round((kcal / total) * 1000)}"></span>`,
    )
    .join("");
  return `<span class="macro-bar" aria-hidden="true">${segments}</span>`;
}

const grams = (value: number) => `${value < 10 ? Math.round(value * 10) / 10 : Math.round(value)} g`;

/** "105 kcal · Protein 1.3 g · Carbs 27 g · Fat 0.4 g" */
function nutrientLine(n: QuickNutrients): string {
  return `<b>${Math.round(n.kcal)} kcal</b> · Protein ${grams(n.protein)} · Carbs ${grams(n.carbs)} · Fat ${grams(n.fat)}`;
}

function foodTileFor(name: string): string {
  const icon = singleFoodIcon(name);
  return `<span class="tile tone-${icon.tone} quick-tile" aria-hidden="true">${icon.emoji}</span>`;
}

/** The starred foods, each added in one tap; shown before anything is typed. */
function usualListHtml(view: QuickAddView): string {
  if (!view.usuals.length) return "";
  const rows = view.usuals
    .map(
      (usual) => `<li class="usual-item">
        ${foodTileFor(usual.name)}
        <span class="quick-food-main"><b>${esc(shortFoodName(usual.name))}</b>
          <small class="muted">${esc(usual.amount)} · ${Math.round(usual.nutrients.kcal)} kcal</small>
          ${macroBar(usual.nutrients)}</span>
        <button type="button" class="btn sm primary" data-action="usual-add" data-usual-id="${esc(usual.id)}" aria-label="Add ${esc(usual.name)}, ${esc(usual.amount)}">Add</button>
        <button type="button" class="icon-btn star-btn on" data-action="usual-remove" data-usual-id="${esc(usual.id)}" aria-pressed="true" aria-label="Remove ${esc(usual.name)} from your usual foods" title="Remove from your usual foods">★</button>
      </li>`,
    )
    .join("");
  return `<section class="usual-section"><h3 class="usual-title">Your usual foods</h3><ul class="quick-list">${rows}</ul></section>`;
}

/** The meals eaten lately, each logged again with "Again"; shown before anything is typed. */
function recentListHtml(view: QuickAddView): string {
  if (!view.recent.length) return "";
  const rows = view.recent
    .map((meal) => {
      const icon = meal.isFood ? singleFoodIcon(meal.title) : foodIcon({ title: meal.title });
      return `<li class="usual-item recent-item">
        <span class="tile tone-${icon.tone} quick-tile" aria-hidden="true">${icon.emoji}</span>
        <span class="quick-food-main"><b>${esc(meal.isFood ? shortFoodName(meal.title) : meal.title)}</b>
          <small class="muted">${esc(meal.amount)} · ${Math.round(meal.nutrients.kcal)} kcal</small>
          ${macroBar(meal.nutrients)}</span>
        <button type="button" class="btn sm" data-action="meal-again" data-entry-id="${esc(meal.entryId)}" aria-label="Add ${esc(meal.title)} again, ${esc(meal.amount)}">Again</button>
      </li>`;
    })
    .join("");
  return `<section class="usual-section"><h3 class="usual-title">Recent meals</h3><ul class="quick-list">${rows}</ul></section>`;
}

/** The search results, on their own so they can be redrawn while the person types. */
export function quickResultsHtml(view: QuickAddView): string {
  let body: string;
  if (!view.query.trim() && (view.usuals.length || view.recent.length)) {
    // The starred foods and recent meals need no food data, so they show even while it loads.
    body = `${usualListHtml(view)}${recentListHtml(view)}<p class="muted">Or type any food you ate, like banana, coffee or cheddar.</p>`;
  } else if (view.status === "failed") {
    body = `<p class="status error" role="alert">Couldn't load the food data. Check your connection and open Today again.</p>`;
  } else if (view.status !== "ready") {
    body = `<p class="status" role="status">Loading foods…</p>`;
  } else if (!view.query.trim()) {
    body = `<p class="muted">Type a food you ate, like banana, coffee or cheddar.</p>`;
  } else if (!view.results.length) {
    body = `<p class="muted">No food matches "${esc(view.query.trim())}". Try one simple word, like "cheese".</p>`;
  } else {
    const notes = [
      view.corrected ? `<p class="note">Showing foods for "${esc(view.corrected)}".</p>` : "",
      view.partial
        ? `<p class="note">No food has every word of "${esc(view.query.trim())}", so these have some of them.</p>`
        : "",
    ].join("");
    const rows = view.results
      .map(
        (food) => `<li><button type="button" class="quick-food" data-action="quick-pick" data-food-id="${food.id}">
          ${foodTileFor(food.name)}
          <span class="quick-food-main"><b>${esc(food.name)}</b>
            <small class="muted">${esc(food.portion)} · ${Math.round(food.nutrients.kcal)} kcal</small>
            ${macroBar(food.nutrients)}</span></button></li>`,
      )
      .join("");
    body = `${notes}<ul class="quick-list">${rows}</ul>`;
  }
  return `<div id="quick-results" aria-live="polite">${body}</div>`;
}

/** What the amount chosen adds to the day, redrawn as the amount changes. */
export function quickPreviewHtml(picked: QuickPicked): string {
  const body = picked.preview
    ? `<p class="quick-adds">${nutrientLine(picked.preview)}</p>${macroBar(picked.preview)}`
    : `<p class="notice error" role="alert">${esc(picked.problem ?? "Enter an amount.")}</p>`;
  return `<div id="quick-preview" aria-live="polite">${body}</div>`;
}

function pickedHtml(picked: QuickPicked, dayLabel: string): string {
  const options = picked.choices
    .map(
      (choice) =>
        `<option value="${esc(choice.key)}"${choice.key === picked.portionKey ? " selected" : ""}>${esc(choice.label)}${choice.grams === 1 ? "" : ` · ${Math.round(choice.grams)} g`}</option>`,
    )
    .join("");
  return `<form class="quick-picked" data-form="quick-add" novalidate>
    <button type="button" class="link-button" data-action="quick-back">← Back to results</button>
    <div class="quick-picked-name">${foodTileFor(picked.name)}<h3 class="quick-picked-title">${esc(picked.name)}</h3></div>
    <div class="quick-amount-row">
      <label class="field quick-amount"><span>Amount</span>
        <input type="number" inputmode="decimal" min="0" step="any" value="${esc(picked.amount)}" data-role="quick-amount" required></label>
      <label class="field quick-portion"><span>Portion</span><select data-role="quick-portion">${options}</select></label>
    </div>
    <label class="field"><span>Meal (optional)</span>
      <input type="text" list="meal-labels" maxlength="60" value="${esc(picked.note)}" data-role="quick-note" placeholder="Breakfast, snack…"></label>
    <label class="check"><input type="checkbox" data-role="quick-usual"${picked.star ? " checked" : ""}> Save as a usual food, to add in one tap next time</label>
    ${quickPreviewHtml(picked)}
    <button type="submit" class="btn primary quick-submit">Add to ${esc(dayLabel)}</button>
  </form>`;
}

/** The Quick add sheet, over Today with a dimmed backdrop that closes it when tapped. */
export function quickAddSheet(view: QuickAddView): string {
  const body = view.picked
    ? pickedHtml(view.picked, view.dayLabel)
    : `<label class="field"><span>Find a food</span>
        <input type="search" data-role="quick-search" value="${esc(view.query)}" placeholder="Banana, oat milk, cheddar…" autocomplete="off" enterkeyhint="search"></label>
      ${quickResultsHtml(view)}`;
  return `<div class="sheet-backdrop" data-action="quick-close"></div>
    <section class="sheet quick-add" role="dialog" aria-modal="true" aria-labelledby="quick-title">
      <div class="sheet-head"><h2 id="quick-title">Quick add</h2>
        <button type="button" class="icon-btn" data-action="quick-close" aria-label="Close Quick add">×</button></div>
      <div class="sheet-body">${body}</div>
    </section>`;
}

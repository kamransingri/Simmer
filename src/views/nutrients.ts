import { N, NUTRIENT_INFO, type NutrientInfo, type NutrientKey } from "../domain/nutrition";
import { round } from "../domain/text";

/** A nutrient amount for display: "92.6 g", "453 µg". */
export function amount(value: number, unit: string): string {
  return `${value >= 100 ? Math.round(value) : round(value, 1)} ${unit}`;
}

export function infoFor(key: NutrientKey): NutrientInfo {
  return NUTRIENT_INFO.find((info) => info.key === key) as NutrientInfo;
}

const MICRO_KEYS: NutrientKey[] = ["fiber", "sugar", "sodium", "potassium", "calcium", "iron", "vitC", "vitA"];

function percentBar(info: NutrientInfo, value: number): string {
  if (!info.dailyValue) return "";
  const percent = Math.round((value / info.dailyValue) * 100);
  return `<div class="track" title="${percent}% of daily value"><i style="width:${Math.min(percent, 100)}%"></i></div><small>${percent}%</small>`;
}

function microRows(values: number[], showDailyValue: boolean): string {
  return MICRO_KEYS.map((key) => {
    const info = infoFor(key);
    const value = values[N[key]] ?? 0;
    return `<div class="micro"><span>${info.label}</span><b>${amount(value, info.unit)}</b>${showDailyValue ? percentBar(info, value) : ""}</div>`;
  }).join("");
}

/**
 * The calories, the protein / carbs / fat split and the vitamins and minerals (with their share of the
 * daily value) for one set of nutrient amounts. It shows whatever it is given: one serving, a whole day. The share of the
 * daily value is left out for a whole recipe, where it would mean nothing.
 */
export function nutrientSummary(values: number[], options: { dailyValue?: boolean; kcalFor?: string } = {}): string {
  const showDailyValue = options.dailyValue ?? true;
  const kcal = values[N.kcal] ?? 0;
  const macros = [
    { label: "Protein", grams: values[N.protein] ?? 0, kcalPerGram: 4, className: "protein" },
    { label: "Carbs", grams: values[N.carbs] ?? 0, kcalPerGram: 4, className: "carbs" },
    { label: "Fat", grams: values[N.fat] ?? 0, kcalPerGram: 9, className: "fat" },
  ];
  const macroKcal = macros.reduce((sum, m) => sum + m.grams * m.kcalPerGram, 0) || 1;
  const bar = macros
    .map((m) => `<i class="${m.className}" style="width:${((m.grams * m.kcalPerGram) / macroKcal) * 100}%"></i>`)
    .join("");
  const macroRows = macros
    .map(
      (m) =>
        `<div class="macro"><span class="dot ${m.className}"></span><span>${m.label}</span><b>${amount(m.grams, "g")}</b></div>`,
    )
    .join("");
  // What the calories cover ("for the whole recipe", "per serving"), right beside the number so it can't be misread.
  const kcalFor = options.kcalFor ? ` <span class="kcal-for">${options.kcalFor}</span>` : "";
  return `<p class="kcal"><span class="big">${Math.round(kcal)}</span> kcal${kcalFor}</p>
    <div class="mbar" aria-hidden="true">${bar}</div>
    <div class="macros">${macroRows}</div>
    <h3>Vitamins &amp; minerals${showDailyValue ? " <small>(% of daily value)</small>" : ""}</h3>
    <div class="micros">${microRows(values, showDailyValue)}</div>`;
}

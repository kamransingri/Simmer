import { UNITS, type Unit } from "./units";

/** How amounts are shown: US kitchen units, metric, or as each recipe wrote them. */
export type UnitSystem = "us" | "metric" | "original";

export const UNIT_SYSTEMS: readonly { key: UnitSystem; label: string; detail: string }[] = [
  { key: "us", label: "US", detail: "Cups, tablespoons, ounces and pounds" },
  { key: "metric", label: "Metric", detail: "Grams, kilograms, millilitres and litres" },
  { key: "original", label: "As written", detail: "The units each recipe uses" },
];

export const DEFAULT_UNIT_SYSTEM: UnitSystem = "us";

export function isUnitSystem(value: unknown): value is UnitSystem {
  return UNIT_SYSTEMS.some((system) => system.key === value);
}

export interface Amount {
  qty: number;
  unit: Unit;
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** Grams or millilitres rounded the way a metric recipe writes them: 7.5, 35, 450. */
function roundMetric(value: number): number {
  if (value < 10) return Math.round(value * 10) / 10;
  return roundTo(value, value < 100 ? 5 : 10);
}

function metric(base: number, small: Unit, large: Unit): Amount {
  return base >= 1000 ? { qty: Math.round(base / 100) / 10, unit: large } : { qty: roundMetric(base), unit: small };
}

/** Grams as ounces, or pounds from a pound up, in quarters (and whole ounces from 4 oz). */
function usWeight(grams: number): Amount {
  const ounces = grams / UNITS.oz.factor;
  if (ounces >= 16) return { qty: Math.max(roundTo(ounces / 16, 0.25), 1), unit: "lb" };
  return { qty: Math.max(roundTo(ounces, ounces >= 4 ? 1 : 0.25), 0.25), unit: "oz" };
}

/** Millilitres as teaspoons, tablespoons or cups, whichever a US recipe would use for that much. */
function usVolume(ml: number): Amount {
  if (ml < UNITS.tbsp.factor) return { qty: Math.max(roundTo(ml / UNITS.tsp.factor, 0.25), 0.25), unit: "tsp" };
  if (ml < UNITS.cup.factor / 4) return { qty: roundTo(ml / UNITS.tbsp.factor, 0.5), unit: "tbsp" };
  return { qty: roundTo(ml / UNITS.cup.factor, 0.25), unit: "cup" };
}

/**
 * An amount in the chosen system. Only weights and volumes change; counts ("2 eggs", "1 can") and pinches never do,
 * and teaspoons and tablespoons stay spoons in both systems, since metric recipes use them too.
 */
export function inUnitSystem(qty: number, unit: Unit, system: UnitSystem): Amount {
  if (system === "original" || !(qty > 0)) return { qty, unit };
  const { kind, factor } = UNITS[unit];
  const base = qty * factor;
  if (kind === "weight") {
    if (system === "metric") return unit === "g" || unit === "kg" ? { qty, unit } : metric(base, "g", "kg");
    return unit === "oz" || unit === "lb" ? { qty, unit } : usWeight(base);
  }
  if (kind === "volume") {
    if (unit === "tsp" || unit === "tbsp") return { qty, unit };
    if (system === "metric") return unit === "ml" || unit === "l" ? { qty, unit } : metric(base, "ml", "l");
    return unit === "cup" || unit === "fl oz" ? { qty, unit } : usVolume(base);
  }
  return { qty, unit };
}

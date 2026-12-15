/** Small text helpers shared by the nutrition, pantry and step-scaling code and by the screens. */

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Makes text safe to put inside HTML, so a recipe called "<b>" shows as typed instead of as markup. */
export function escapeHtml(text: unknown): string {
  return String(text ?? "").replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] as string);
}

export function round(value: number, places: number): number {
  const power = 10 ** places;
  return Math.round(value * power) / power;
}

/**
 * Lower-cases, removes accents ("jalapeño" -> "jalapeno") and drops bracketed asides
 * ("serrano (or jalapeño) chiles" -> "serrano chiles"), so wording does not defeat a match.
 */
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\([^)]*\)/g, " ")
    .toLowerCase();
}

/**
 * Trims a plural to something that still starts the singular word ("onions" -> "onion",
 * "tomatoes" -> "tomato"). It is meant for prefix matching, so it never rewrites the ending
 * ("berries" stays a prefix-compatible "berrie").
 */
export function trimPlural(word: string): string {
  const lower = word.toLowerCase();
  if (lower.length > 3 && lower.endsWith("es") && !lower.endsWith("ses")) return lower.slice(0, -2);
  if (lower.length > 3 && lower.endsWith("s")) return lower.slice(0, -1);
  return lower;
}

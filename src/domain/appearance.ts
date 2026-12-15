/** Light or dark: following the phone, or always one of them. */
export type Theme = "system" | "light" | "dark";
/** How big text is on every screen. */
export type TextSize = "normal" | "large" | "larger";

export const THEMES: readonly { key: Theme; label: string; detail: string }[] = [
  { key: "system", label: "Match my phone", detail: "Light by day, dark when your phone is in dark mode" },
  { key: "light", label: "Light", detail: "Cream paper, always" },
  { key: "dark", label: "Dark", detail: "Warm and dim, easy on the eyes at night" },
];

/** Each text size with how much it scales the page's text (1 is the normal size). */
export const TEXT_SIZES: readonly { key: TextSize; label: string; scale: number }[] = [
  { key: "normal", label: "Normal", scale: 1 },
  { key: "large", label: "Large", scale: 1.125 },
  { key: "larger", label: "Larger", scale: 1.25 },
];

export const isTheme = (value: unknown): value is Theme => THEMES.some((theme) => theme.key === value);
export const isTextSize = (value: unknown): value is TextSize => TEXT_SIZES.some((size) => size.key === value);

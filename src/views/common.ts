import { countdownText } from "../domain/cookSteps";
import { MEAL_LABELS } from "../domain/daily";
import { foodIcon } from "../domain/foodIcon";
import { starsLabel, starsText } from "../domain/recipeNotes";
import { formatStockAmount } from "../domain/stock";
import { escapeHtml, round } from "../domain/text";
import type { Folder, Ingredient, PantryItem, Recipe } from "../domain/types";
import { DEFAULT_UNIT_SYSTEM, inUnitSystem, type UnitSystem } from "../domain/unitSystem";
import { formatQty, unitLabel } from "../domain/units";
import { shareLeft, type TimerStyle, timerArtHtml } from "./timerArt";

export const esc = escapeHtml;

/** The meal labels offered as suggestions in any box that uses `list="meal-labels"`. */
export function mealLabelSuggestions(): string {
  return `<datalist id="meal-labels">${MEAL_LABELS.map((label) => `<option value="${esc(label)}">`).join("")}</datalist>`;
}

/**
 * Where the person is: one of the five places (For you, My recipes, Pantry, Today, Me), search results, or the
 * recipe form. My recipes is "kitchen", its name before the pantry got a place of its own.
 */
export type NavItem = "home" | "search" | "kitchen" | "pantry" | "day" | "calendar" | "new" | "profile" | "cook";

/**
 * The address of the person's profile photo for the top bar, or null for the plain person icon. The app sets it
 * when the photo loads or changes, so every screen's header shows it without each screen passing it along.
 */
let headerPhoto: string | null = null;

/** What the "Cooking…" strip shows on other screens while a recipe is being cooked; null when nothing is. */
export interface CookingStrip {
  /** Cook mode's address for the recipe, which the strip goes back to. */
  href: string;
  title: string;
  /** "Step 4 of 8". */
  step: string;
  /** The timer ending soonest, so the strip says what it is for and counts it down. */
  timer: { label: string; endsAt: number; seconds: number } | null;
  /** How timers are drawn. */
  style: TimerStyle;
}

let cookingStrip: CookingStrip | null = null;

export function setCookingStrip(strip: CookingStrip | null): void {
  cookingStrip = strip;
}

/** The strip on every other screen while cooking: the recipe, the step, the next timer, and a way straight back. */
function cookingStripHtml(): string {
  if (!cookingStrip) return "";
  const { href, title, step, timer, style } = cookingStrip;
  const left = timer ? (timer.endsAt - Date.now()) / 1000 : 0;
  // Two lines with the important part first, so a phone cuts off the end of a long name, never the step or the time.
  const countdown = timer
    ? `<span class="strip-line">${timerArtHtml(style, "tiny", shareLeft(timer.endsAt, timer.seconds, Date.now()), timer)} <b class="strip-time" data-ends-at="${timer.endsAt}">${left > 0 ? countdownText(left) : "done"}</b> · ${esc(timer.label)}</span>`
    : "";
  return `<a class="cooking-strip" href="${esc(href)}" aria-label="Back to cooking ${esc(title)}, ${esc(step)}">
    <span class="strip-text"><span class="strip-line">${esc(step)} · Cooking <b>${esc(title)}</b></span>${countdown}</span><span class="strip-go"><span class="strip-go-words">Back to cooking </span>›</span></a>`;
}

export function setHeaderPhoto(url: string | null): void {
  headerPhoto = url;
}

/** The person's folders, listed under "My recipes" in the sidebar. The app sets them whenever the data changes. */
let sidebarFolders: readonly Folder[] = [];
/** Whether the folders under "My recipes" are shown; remembered while the app is open. */
let foldersOpen = false;

let shoppingToBuy = 0;

/** How many things are on the shopping list to buy, for the sidebar. */
export function setShoppingCount(count: number): void {
  shoppingToBuy = count;
}

let plannedToday = 0;

/** How amounts are shown, from Settings. The app sets it whenever the data changes. */
let unitSystem: UnitSystem = DEFAULT_UNIT_SYSTEM;

export function setUnitSystem(system: UnitSystem): void {
  unitSystem = system;
}

export const currentUnitSystem = (): UnitSystem => unitSystem;

/** A pantry or shopping amount in the units chosen in Settings: "7 oz", or "" when none is kept. */
export function stockAmount(item: PantryItem): string {
  return formatStockAmount(item, unitSystem);
}

/** How many meals are planned for today, marked on the Today tab as a reminder. */
export function setPlannedToday(count: number): void {
  plannedToday = count;
}

export function setSidebarFolders(folders: readonly Folder[]): void {
  sidebarFolders = folders;
}

export function setFoldersOpen(open: boolean): void {
  foldersOpen = open;
}

export const areFoldersOpen = (): boolean => foldersOpen;

/** Whether the sidebar is folded into a narrow strip (on wide screens), so the screen has more room. */
let sidebarCollapsed = false;

export function setSidebarCollapsed(collapsed: boolean): void {
  sidebarCollapsed = collapsed;
}

export const isSidebarCollapsed = (): boolean => sidebarCollapsed;

/** How many search filters are chosen and whether their panel is open, for the Filters button in the top bar. */
let searchFilters = { count: 0, open: false };

export function setHeaderFilters(filters: { count: number; open: boolean }): void {
  searchFilters = filters;
}

const SEARCH_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>`;

/** Line icons for the places in the phone's bottom bar. */
const PLACE_ICONS = {
  home: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 11.5 12 5l8 6.5V20h-5v-5h-6v5H4z"/></svg>`,
  kitchen: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 10h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6zM2 10h20M9 6.5c0-1 1-1.5 1-2.5M13 6.5c0-1 1-1.5 1-2.5"/></svg>`,
  pantry: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 3h8M9 3v3M15 3v3M7 6h10a1 1 0 0 1 1 1v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7a1 1 0 0 1 1-1zM6 11h12"/></svg>`,
  day: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 20V12M10 20V6M15 20v-9M20 20V9M3 20h18"/></svg>`,
  calendar: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>`,
};

/** A plain head-and-shoulders outline, for a profile with no photo. */
export const PERSON_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="8.5" r="4"/><path d="M4 20.5c0-4.1 3.6-6.5 8-6.5s8 2.4 8 6.5"/></svg>`;

/** The round profile picture: the person's photo, or the person icon. */
export function profilePicture(url: string | null, className = "avatar"): string {
  return `<span class="${className}">${url ? `<img src="${esc(url)}" alt="">` : PERSON_ICON}</span>`;
}

/** Whether the person is logged in to an account, or accounts aren't available on this copy of Simmer. */
export type AccountLinks = "in" | "out" | "none";

let accountLinks: AccountLinks = "none";

export function setAccountLinks(links: AccountLinks): void {
  accountLinks = links;
}

/** Where the sidebar and My profile lead for the account: Log in and Sign up, or the account once logged in. */
export function accountPlaces(links: AccountLinks): { href: string; label: string }[] {
  if (links === "none") return [];
  if (links === "in") return [{ href: "#/account", label: "Account" }];
  return [
    { href: "#/login", label: "Log in" },
    { href: "#/signup", label: "Sign up" },
  ];
}

/**
 * The top bar (the name, a recipe search that works from every screen, the Filters button, the profile picture) and
 * the five places: For you, My recipes (with the person's folders), Pantry, Today and Me. On a wide screen they are a sidebar;
 * on a phone a bar along the bottom. `query` fills the search box; `folderId` marks the folder being looked at.
 */

export function header(
  active: NavItem,
  options: { query?: string; folderId?: string | null; shopping?: boolean } = {},
): string {
  const here = (on: boolean) => (on ? ' aria-current="page"' : "");
  const link = (page: NavItem, href: string, label: string, on = active === page) =>
    `<a href="${href}" class="side-link${on ? " on" : ""}"${here(on)}>${label}</a>`;
  const inFolder = active === "kitchen" && Boolean(options.folderId);
  const place = (page: NavItem, href: string, label: string, icon: string, mark = "") =>
    `<a href="${href}" class="place${active === page ? " on" : ""}"${here(active === page)}>${icon}<span>${label}</span>${mark}</a>`;
  const plannedMark = plannedToday
    ? `<span class="place-dot"><span class="visually-hidden">, ${plannedToday} meal${plannedToday === 1 ? "" : "s"} planned</span></span>`
    : "";
  const showFolders = foldersOpen || inFolder;
  const folders = sidebarFolders.length
    ? `<button type="button" class="folder-toggle" data-action="toggle-folders" aria-expanded="${showFolders}" aria-controls="sidebar-folders" aria-label="Show my folders">▾</button>`
    : "";
  const folderList = sidebarFolders.length
    ? `<ul class="side-sub" id="sidebar-folders"${showFolders ? "" : " hidden"}>${sidebarFolders
        .map((folder) => {
          const on = inFolder && options.folderId === folder.id;
          return `<li><a href="#/kitchen/${encodeURIComponent(folder.id)}" class="side-link sub${on ? " on" : ""}" data-drop-folder="${esc(folder.id)}"${here(on)}>${esc(folder.name)} <span class="count">${folder.recipeIds.length}</span></a></li>`;
        })
        .join("")}</ul>`
    : "";
  return `<header class="top">
    <a class="brand" href="#/home">Simmer</a>
    <div class="top-find">
    <form class="top-search" data-form="top-search" role="search">
      ${suggestBox("dishes", "top-dish-suggestions", `type="search" name="query" value="${esc(options.query ?? "")}" placeholder="Search recipes, like carbonara" aria-label="Search recipes" autocomplete="off"`)}
      <button class="top-search-button" type="submit" aria-label="Search">${SEARCH_ICON}</button>
    </form>
    <button type="button" class="top-filters" data-action="toggle-filters" aria-expanded="${active === "search" && searchFilters.open}" aria-controls="filter-panel">Filters${searchFilters.count ? ` (${searchFilters.count})` : ""}</button>
    </div>
    <a class="avatar-link${active === "profile" ? " on" : ""}" href="#/profile" aria-label="My profile" title="My profile"${here(active === "profile")}>${profilePicture(headerPhoto)}</a>
  </header>
  <nav class="sidebar" id="sidebar" aria-label="Main">
    <button type="button" class="sidebar-toggle" data-action="toggle-sidebar" aria-expanded="${!sidebarCollapsed}" aria-controls="sidebar-links" aria-label="${sidebarCollapsed ? "Open the sidebar" : "Collapse the sidebar"}" title="${sidebarCollapsed ? "Open the sidebar" : "Collapse the sidebar"}">☰</button>
    <ul id="sidebar-links">
      <li>${link("home", "#/home", "For you")}</li>
      <li><div class="side-row">${link("kitchen", "#/kitchen", "My recipes", active === "kitchen" && !inFolder)}${folders}</div>${folderList}</li>
      <li>${link("pantry", "#/pantry", "Pantry", active === "pantry" && !options.shopping)}
        <ul class="side-sub"><li><a href="#/shopping" class="side-link sub${options.shopping ? " on" : ""}"${here(Boolean(options.shopping))}>Shopping list${shoppingToBuy ? ` <span class="count">${shoppingToBuy}</span>` : ""}</a></li></ul></li>
      <li>${link("day", "#/day", `Today${plannedToday ? ` <span class="count" title="Meals planned for today">${plannedToday}</span>` : ""}`)}</li>
      <li>${link("calendar", "#/calendar", "Calendar")}</li>
      <li>${link("profile", "#/profile", "Me")}
        <ul class="side-sub">${accountPlaces(accountLinks)
          .map(({ href, label }) => `<li><a href="${href}" class="side-link sub">${label}</a></li>`)
          .join("")}<li><a href="#/settings" class="side-link sub">Settings</a></li></ul></li>
    </ul>
  </nav>
  ${active === "cook" ? "" : cookingStripHtml()}
  <nav class="bottom-bar" aria-label="Main">
    ${place("home", "#/home", "For you", PLACE_ICONS.home)}
    ${place("kitchen", "#/kitchen", "Recipes", PLACE_ICONS.kitchen)}
    ${place("pantry", "#/pantry", "Pantry", PLACE_ICONS.pantry)}
    ${place("day", "#/day", "Today", PLACE_ICONS.day, plannedMark)}
    ${place("calendar", "#/calendar", "Calendar", PLACE_ICONS.calendar)}
  </nav>`;
}

/**
 * A recipe's amount multiplied by `factor` (0.5 halves it, 2 doubles it), in the units chosen in Settings unless
 * `system` says otherwise.
 */
export function formatIngredientAmount(ingredient: Ingredient, factor = 1, system = unitSystem): string {
  if (ingredient.qty <= 0) return ingredient.note;
  const { qty, unit } = inUnitSystem(ingredient.qty * factor, ingredient.unit, system);
  const isMetric = ["g", "kg", "ml", "l"].includes(unit);
  const text = isMetric ? String(round(qty, qty >= 10 ? 0 : 1)) : formatQty(qty);
  return [text, unit ? unitLabel(unit, qty) : ""].filter(Boolean).join(" ");
}

/**
 * A screen's header, the same on every screen: an optional way back, the title with the screen's main action beside
 * it (under it, full width, on a phone), and an optional line saying what the screen is for. `action` and `subtitle`
 * are HTML.
 */
export function pageHead(head: {
  title: string;
  subtitle?: string;
  action?: string;
  back?: { href: string; label: string };
}): string {
  const back = head.back
    ? `<a class="link-button page-back" href="${head.back.href}">← ${esc(head.back.label)}</a>`
    : "";
  const action = head.action ? `<div class="page-action">${head.action}</div>` : "";
  const subtitle = head.subtitle ? `<p class="page-sub muted">${head.subtitle}</p>` : "";
  return `<div class="page-head">${back}<div class="page-title-row"><h1>${esc(head.title)}</h1>${action}</div>${subtitle}</div>`;
}

/** A tile for a recipe that has no photo: an emoji for its kind of food on a soft background colour. */
export function foodTile(recipe: Recipe, className = ""): string {
  const icon = foodIcon(recipe);
  return `<div class="tile tone-${icon.tone}${className ? ` ${className}` : ""}" aria-hidden="true">${icon.emoji}</div>`;
}

/** How wide a card's picture is drawn: the whole screen on a phone (one column), at most about 320 pixels otherwise. */
const CARD_PICTURE_SIZES = "(max-width: 560px) 92vw, 320px";

/**
 * The sizes a photo can be had in, as a srcset ("url 500w, url 960w"), so the browser picks one sharp enough for the
 * screen without fetching more than it needs. TheMealDB serves 350, 500 and 800 pixel versions at the same address;
 * Wikimedia pictures carry their width in the address. Anything else (the person's own photo) has just the one.
 */
function photoSizes(recipe: Recipe): string | null {
  if (!recipe.imageUrl) return null;
  if (recipe.source === "mealdb" && !recipe.thumbnailUrl) {
    return `${recipe.imageUrl}/medium 350w, ${recipe.imageUrl}/large 500w, ${recipe.imageUrl} 800w`;
  }
  const widthOf = (url: string) => Number(/[?&]width=(\d+)/.exec(url)?.[1] ?? 0);
  const urls = [...new Set([recipe.thumbnailUrl, recipe.imageUrl].filter((url): url is string => Boolean(url)))];
  if (urls.length < 2 || urls.some((url) => !widthOf(url))) return null;
  return urls.map((url) => `${url} ${widthOf(url)}w`).join(", ");
}

/**
 * The picture on a recipe card: the recipe's photo, or a food tile when it has none. `sizes` says how wide it is
 * drawn, so a phone with a sharp screen gets a large enough version and a small thumbnail does not fetch a big one.
 */
export function recipeThumb(recipe: Recipe, sizes = CARD_PICTURE_SIZES): string {
  if (!recipe.imageUrl) return foodTile(recipe);
  const srcset = photoSizes(recipe);
  const src = recipe.thumbnailUrl ?? (recipe.source === "mealdb" ? `${recipe.imageUrl}/large` : recipe.imageUrl);
  const choices = srcset ? ` srcset="${esc(srcset)}" sizes="${esc(sizes)}"` : "";
  return `<img src="${esc(src)}"${choices} alt="" loading="lazy">`;
}

/** A recipe's card. `extra` is a short note for the end of its details line, such as "servings not stated". */
export function recipeCard(recipe: Recipe, href: string, caloriesPerServing: number | null, extra?: string): string {
  const meta = [recipe.category, recipe.area].filter(Boolean).join(" · ");
  return `<a class="card" href="${href}">
    <div class="thumb">${recipeThumb(recipe)}</div>
    <div class="card-body">
      <h3>${esc(recipe.title)}</h3>
      ${recipe.rating ? `<p class="card-stars"><span role="img" aria-label="${starsLabel(recipe.rating)}">${starsText(recipe.rating)}</span></p>` : ""}
      ${meta ? `<p class="muted">${esc(meta)}</p>` : ""}
      <p class="muted">${recipe.ingredients.length} ingredients${caloriesPerServing === null ? "" : ` · about ${Math.round(caloriesPerServing)} kcal per serving`}${extra ? ` · ${esc(extra)}` : ""}</p>
    </div>
  </a>`;
}

/**
 * A text box that offers suggestions as the person types (handled by suggest.ts for the given kind). `attributes`
 * are the box's own, such as its name and placeholder; `id` names its list and must be unique on the page.
 */
export function suggestBox(kind: string, id: string, attributes: string): string {
  return `<div class="suggest-wrap"><input ${attributes} data-suggest="${kind}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}"><ul class="suggestions" id="${id}" role="listbox" hidden></ul></div>`;
}

/** A message about what a form just did (`ok`) or why it could not, shown right under that form. */
export interface Notice {
  ok: boolean;
  text: string;
  /** A place the message points to, such as the folder a recipe was just put in. */
  link?: { label: string; href: string };
}

/** A line drawing of a folder, for folder tiles and the recipe page's Folder button. */
export const FOLDER_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 7.5A2 2 0 0 1 5 5.5h4l2 2h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`;

/** The message under a form: a check mark and the result, or what went wrong. Nothing when there is none. */
export function noticeHtml(notice: Notice | null | undefined): string {
  if (!notice) return "";
  return notice.ok
    ? `<p class="notice ok" role="status"><span aria-hidden="true">✓</span> ${esc(notice.text)}${notice.link ? ` <a href="${esc(notice.link.href)}">${esc(notice.link.label)}</a>` : ""}</p>`
    : `<p class="notice error" role="alert">${esc(notice.text)}</p>`;
}

export function messagePage(active: NavItem, title: string, text: string): string {
  return `${header(active)}<main class="page"><div class="empty"><b>${esc(title)}</b><p>${esc(text)}</p>
    <p><a class="btn" href="#/home">For you</a> <a class="btn" href="#/kitchen">My recipes</a></p></div></main>`;
}

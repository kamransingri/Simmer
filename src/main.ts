import "./style.css";
import "./account.css";
import "./dragToFolder";
import "./cooking";
import "./install";
import { startAccount } from "./account";
import { commit, getData, setRedraw } from "./app";
import { withCatalogPhotos } from "./domain/state";
import { foodSuggestions, withChosenFood } from "./domain/suggestions";
import { accountController, loginController } from "./pages/account";
import { calendarController } from "./pages/calendar";
import { cookController } from "./pages/cook";
import { dayController } from "./pages/day";
import { editorController } from "./pages/editor";
import { homeController } from "./pages/home";
import { kitchenController } from "./pages/kitchen";
import type { PageController } from "./pages/page";
import { pantryController } from "./pages/pantry";
import { planController } from "./pages/plan";
import { profileController } from "./pages/profile";
import { recipeController } from "./pages/recipe";
import { searchController, searchFor, toggleFilters } from "./pages/search";
import { settingsController } from "./pages/settings";
import { shoppingController } from "./pages/shopping";
import { currentRoute, type Route } from "./router";
import { loadWikibooks } from "./services/wikibooks";
import { registerSuggestions } from "./suggest";
import { placeTip, startTipsIfNew } from "./tips";
import { areFoldersOpen, isSidebarCollapsed, setFoldersOpen, setSidebarCollapsed } from "./views/common";

/** Where the folded-or-open choice for the sidebar is kept, so it stays that way on the next visit. */
const SIDEBAR_KEY = "mise.sidebarCollapsed";

/** One controller for each screen. Every route belongs to exactly one of them. */
const controllers: PageController[] = [
  homeController,
  searchController,
  dayController,
  calendarController,
  planController,
  kitchenController,
  pantryController,
  recipeController,
  editorController,
  profileController,
  settingsController,
  accountController,
  loginController,
  cookController,
  shoppingController,
];

const root = document.getElementById("app") as HTMLElement;

function controllerFor(route: Route): PageController {
  return controllers.find((controller) => controller.handles(route)) ?? searchController;
}

/** Draws the current screen from scratch. */
/**
 * Draws the current screen from scratch. Screens redraw on their own when data finishes loading, and the top bar is
 * part of every screen, so a search being typed there is carried over: its words, cursor and focus.
 */
function draw(): void {
  const route = currentRoute();
  const controller = controllerFor(route);
  const typing = document.activeElement?.closest(".top-search") ? (document.activeElement as HTMLInputElement) : null;
  const words = typing?.value ?? "";
  const cursor = typing?.selectionStart ?? null;
  root.innerHTML = controller.render(route);
  if (typing) {
    const box = root.querySelector<HTMLInputElement>('.top-search input[name="query"]');
    if (box) {
      box.value = words;
      box.focus();
      if (cursor !== null) box.setSelectionRange(cursor, cursor);
    }
  }
  controller.afterRender?.(route);
  // A first-time tip stays on its spot when the screen under it is redrawn.
  placeTip();
}
setRedraw(draw);

/**
 * Folds the sidebar into a strip, or opens it again. It is a convenience for this browser only, so a browser that
 * will not store it simply starts open next time.
 */
function setCollapsed(collapsed: boolean): void {
  setSidebarCollapsed(collapsed);
  document.body.classList.toggle("sidebar-collapsed", collapsed);
  const toggle = document.querySelector(".sidebar-toggle");
  const label = collapsed ? "Open the sidebar" : "Collapse the sidebar";
  toggle?.setAttribute("aria-expanded", String(!collapsed));
  toggle?.setAttribute("aria-label", label);
  toggle?.setAttribute("title", label);
  try {
    localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
  } catch {
    // Not kept for next time; nothing else depends on it.
  }
}

function savedCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Clicks that belong to the top bar and sidebar, which every screen shares, rather than to one screen. They change
 * the page directly instead of redrawing it, so nothing typed on the screen is lost.
 */
function sharedAction(name: string, element: HTMLElement): boolean {
  if (name === "go-back") {
    // Back to the screen this one was opened from; with none (a page opened straight from a link), For you.
    if (history.length > 1) history.back();
    else location.hash = "#/home";
    return true;
  }
  if (name === "focus-add") {
    // An empty Pantry or Shopping list's button: into the add box above it, ready to type.
    const box = document.querySelector<HTMLInputElement>(
      `form[data-form="${element.dataset.form}"] input[name="items"]`,
    );
    box?.scrollIntoView({ block: "center", behavior: "smooth" });
    box?.focus({ preventScroll: true });
    return true;
  }
  if (name === "toggle-sidebar") {
    setCollapsed(!isSidebarCollapsed());
    return true;
  }
  if (name === "toggle-filters") {
    toggleFilters();
    return true;
  }
  if (name === "toggle-folders") {
    setFoldersOpen(!areFoldersOpen());
    document.getElementById("sidebar-folders")?.toggleAttribute("hidden", !areFoldersOpen());
    document.querySelector(".folder-toggle")?.setAttribute("aria-expanded", String(areFoldersOpen()));
    return true;
  }
  return false;
}

// Clicks, typing and forms are caught once for the whole page and handed to the screen that is showing.
document.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  // An "are you sure" box handles its own buttons; the screen behind it must not react to taps on it.
  if (target.closest(".confirm-box")) return;
  const actionElement = target.closest<HTMLElement>("[data-action]");
  if (actionElement && sharedAction(actionElement.dataset.action ?? "", actionElement)) return;
  const route = currentRoute();
  const controller = controllerFor(route);
  // Folder checkboxes carry an action name too, but they are handled when they change, not when clicked.
  if (actionElement && actionElement.dataset.action !== "toggle-folder") {
    controller.action?.(actionElement.dataset.action ?? "", actionElement, route);
    return;
  }
  controller.clickAway?.(target);
});

document.addEventListener("change", (event) => {
  const route = currentRoute();
  controllerFor(route).change?.(event.target as HTMLInputElement, route);
});

document.addEventListener("input", (event) => {
  const route = currentRoute();
  controllerFor(route).input?.(event.target as HTMLInputElement, route);
});

document.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target as HTMLFormElement;
  if (form.dataset.form === "top-search") {
    searchFor((form.elements.namedItem("query") as HTMLInputElement).value);
    return;
  }
  const route = currentRoute();
  controllerFor(route).submit?.(form.dataset.form ?? "", form, route);
});

window.addEventListener("hashchange", () => {
  const route = currentRoute();
  controllerFor(route).enter?.(route);
  window.scrollTo(0, 0);
  draw();
});

// Boxes where foods are typed (the pantry, foods I don't like) suggest common foods for the item being typed.
// Choosing one fills it in; the person still presses Add.
registerSuggestions("foods", {
  find: foodSuggestions,
  choose(suggestion, input) {
    input.value = withChosenFood(input.value, suggestion.value);
    input.focus();
  },
});

setCollapsed(savedCollapsed());

// A page opened or refreshed directly on a screen needs that screen's starting state too.
controllerFor(currentRoute()).enter?.(currentRoute());
draw();
startTipsIfNew(getData());
void startAccount();

// Wikibooks recipes saved before photos existed get their photo once the recipe collection has loaded.
if (getData().recipes.some((recipe) => recipe.source === "wikibooks" && !recipe.imageUrl)) {
  loadWikibooks()
    .then((catalog) => {
      const withPhotos = withCatalogPhotos(getData(), catalog);
      if (withPhotos === getData()) return;
      commit(withPhotos);
      // Redrawing while someone types in the recipe form would throw away what they have typed so far.
      if (!["new", "edit"].includes(currentRoute().name)) draw();
    })
    .catch(() => {
      // Without the collection the saved recipes simply keep showing their food tile.
    });
}

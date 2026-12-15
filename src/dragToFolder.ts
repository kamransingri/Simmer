import { commitWithUndo, getData, render, toast } from "./app";
import { moveToFolder } from "./domain/state";

/**
 * Dragging a saved recipe onto a folder to move it there. A recipe card sits in a `[data-drag-recipe="id"]` box and a
 * folder is any `[data-drop-folder="id"]` element ("all" takes the recipe out of every folder). With a mouse, holding
 * the button for a moment or starting to move picks the recipe up; on a touch screen it takes a short press and hold,
 * so that a swipe still scrolls the page. While a recipe is held over a folder, the folder is marked; letting go there
 * moves it, anywhere else puts it back. Escape also puts it back.
 */

/** How long to hold before the recipe is picked up, and how far a pointer may move before that. */
const MOUSE_HOLD_MS = 250;
const TOUCH_HOLD_MS = 350;
const MOUSE_START_DISTANCE = 6;
const TOUCH_SCROLL_DISTANCE = 10;

interface Pending {
  recipeId: string;
  item: HTMLElement;
  x: number;
  y: number;
  timer: ReturnType<typeof setTimeout>;
  touch: boolean;
}

interface Dragging {
  recipeId: string;
  item: HTMLElement;
  ghost: HTMLElement;
  target: HTMLElement | null;
}

let pending: Pending | null = null;
let dragging: Dragging | null = null;
/** True for the click that ends a drag, which must not open the recipe. */
let swallowClick = false;

function itemAt(target: EventTarget | null): HTMLElement | null {
  return (target as HTMLElement | null)?.closest?.<HTMLElement>("[data-drag-recipe]") ?? null;
}

function cancelPending(): void {
  if (pending) clearTimeout(pending.timer);
  pending = null;
}

/** Picks the recipe up: a small copy follows the pointer, and the card itself fades. */
function begin(x: number, y: number): void {
  if (!pending) return;
  const { recipeId, item, touch } = pending;
  cancelPending();
  const title = item.querySelector("h3")?.textContent ?? "Recipe";
  const ghost = document.createElement("div");
  ghost.className = "drag-ghost";
  ghost.textContent = title;
  ghost.setAttribute("aria-hidden", "true");
  document.body.append(ghost);
  item.classList.add("dragging");
  document.body.classList.add("dragging-recipe");
  dragging = { recipeId, item, ghost, target: null };
  if (touch) navigator.vibrate?.(15);
  move(x, y);
}

/** Moves the copy and marks the folder under the pointer, if any. */
function move(x: number, y: number): void {
  if (!dragging) return;
  dragging.ghost.style.transform = `translate(${x + 12}px, ${y + 12}px)`;
  const target = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop-folder]") ?? null;
  if (target === dragging.target) return;
  dragging.target?.classList.remove("drop-target");
  target?.classList.add("drop-target");
  dragging.target = target;
}

/** Lets go: moves the recipe if it is over a folder, else puts it back. */
function end(drop: boolean): void {
  if (!dragging) return;
  const { recipeId, item, ghost, target } = dragging;
  dragging = null;
  ghost.remove();
  item.classList.remove("dragging");
  target?.classList.remove("drop-target");
  document.body.classList.remove("dragging-recipe");
  swallowClick = true;
  setTimeout(() => {
    swallowClick = false;
  }, 0);
  if (drop && target) moveRecipe(recipeId, target.dataset.dropFolder ?? "");
}

function moveRecipe(recipeId: string, folderKey: string): void {
  const data = getData();
  const recipe = data.recipes.find((candidate) => candidate.id === recipeId);
  const folder = folderKey === "all" ? null : data.folders.find((candidate) => candidate.id === folderKey);
  if (!recipe || (folderKey !== "all" && !folder)) return;
  const inFolders = data.folders.filter((candidate) => candidate.recipeIds.includes(recipeId));
  if (folder && inFolders.length === 1 && inFolders[0]?.id === folder.id) {
    toast(`"${recipe.title}" is already in ${folder.name}`);
    return;
  }
  if (!folder && !inFolders.length) {
    toast(`"${recipe.title}" isn't in any folder`);
    return;
  }
  commitWithUndo(
    moveToFolder(data, recipeId, folder?.id ?? null),
    folder ? `Moved "${recipe.title}" to ${folder.name}` : `Took "${recipe.title}" out of its folders`,
    folder ? { open: { label: "Open", href: `#/kitchen/${encodeURIComponent(folder.id)}` } } : {},
  );
  render();
}

// --- mouse (and pen) -----------------------------------------------------------

document.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "touch" || event.button !== 0) return;
  const item = itemAt(event.target);
  if (!item) return;
  const { clientX: x, clientY: y } = event;
  pending = {
    recipeId: item.dataset.dragRecipe ?? "",
    item,
    x,
    y,
    touch: false,
    timer: setTimeout(() => begin(x, y), MOUSE_HOLD_MS),
  };
});

document.addEventListener("pointermove", (event) => {
  if (event.pointerType === "touch") return;
  if (dragging) {
    event.preventDefault();
    move(event.clientX, event.clientY);
  } else if (pending && Math.hypot(event.clientX - pending.x, event.clientY - pending.y) > MOUSE_START_DISTANCE) {
    begin(event.clientX, event.clientY);
  }
});

document.addEventListener("pointerup", (event) => {
  if (event.pointerType === "touch") return;
  cancelPending();
  end(true);
});

// --- touch ---------------------------------------------------------------------

document.addEventListener(
  "touchstart",
  (event) => {
    const item = itemAt(event.target);
    const touch = event.touches[0];
    if (!item || !touch || event.touches.length > 1) return;
    const { clientX: x, clientY: y } = touch;
    pending = {
      recipeId: item.dataset.dragRecipe ?? "",
      item,
      x,
      y,
      touch: true,
      timer: setTimeout(() => begin(x, y), TOUCH_HOLD_MS),
    };
  },
  { passive: true },
);

document.addEventListener(
  "touchmove",
  (event) => {
    const touch = event.touches[0];
    if (!touch) return;
    if (dragging) {
      event.preventDefault(); // the page must not scroll while a recipe is being dragged
      move(touch.clientX, touch.clientY);
    } else if (pending && Math.hypot(touch.clientX - pending.x, touch.clientY - pending.y) > TOUCH_SCROLL_DISTANCE) {
      cancelPending(); // a swipe: the person is scrolling
    }
  },
  { passive: false },
);

document.addEventListener("touchend", () => {
  cancelPending();
  end(true);
});

document.addEventListener("touchcancel", () => {
  cancelPending();
  end(false);
});

// --- both ----------------------------------------------------------------------

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && dragging) end(false);
});

// The click at the end of a drag would open the recipe; a long press would open the browser's link menu.
document.addEventListener(
  "click",
  (event) => {
    if (swallowClick) {
      event.preventDefault();
      event.stopPropagation();
    }
  },
  true,
);
document.addEventListener("contextmenu", (event) => {
  if (dragging || (pending?.touch && itemAt(event.target))) event.preventDefault();
});
// The browser's own dragging of links and pictures would get in the way.
document.addEventListener("dragstart", (event) => {
  if (itemAt(event.target)) event.preventDefault();
});

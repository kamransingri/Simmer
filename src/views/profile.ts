import { ALLERGENS } from "../domain/allergens";
import type { BodyForm } from "../domain/bodyGoals";
import { CUISINE_NAMES, findCuisines } from "../domain/cuisines";
import { DIETS } from "../domain/diet";
import { GOALS } from "../domain/goals";
import type { Profile } from "../domain/types";
import type { InstallWay } from "../install";
import { esc, header, pageHead, profilePicture, suggestBox } from "./common";
import { goalHelperHtml } from "./goalHelper";

function choice(group: string, value: string, label: string, on: boolean): string {
  return `<button type="button" class="chip${on ? " on" : ""}" data-action="profile-toggle" data-group="${group}" data-value="${esc(value)}" aria-pressed="${on}">${esc(label)}</button>`;
}

/** A number box for each daily goal; an empty box means no goal. */
function goalInputs(profile: Profile): string {
  return GOALS.map(
    ({ key, label, unit, min, max }) => `<label class="field goal-input"><span>${label} (${unit})</span>
      <input type="number" inputmode="numeric" min="${min}" max="${max}" step="1" placeholder="No goal" value="${profile.goals[key] ?? ""}" data-role="goal" data-goal="${key}"></label>`,
  ).join("");
}

/** The foods the person doesn't like, each with a button that takes it off the list. */
function dislikeChips(dislikes: readonly string[]): string {
  if (!dislikes.length) return `<p class="muted">None yet.</p>`;
  return `<div class="chips">${dislikes
    .map(
      (food) =>
        `<button type="button" class="chip on" data-action="remove-dislike" data-value="${esc(food)}" aria-label="Remove ${esc(food)}">${esc(food)} <span aria-hidden="true">×</span></button>`,
    )
    .join("")}</div>`;
}

/** What the person is doing in Favorite cuisines: the words in its find box, and whether every cuisine is shown. */
export interface CuisineFinder {
  query: string;
  showAll: boolean;
}

/**
 * The cuisines to choose from, below the find box: the ones that match what is typed, or every one when asked for,
 * leaving out those already chosen. Redrawn on its own while the person types, so the box keeps focus.
 */
export function cuisineResultsHtml(chosen: readonly string[], query: string, showAll: boolean): string {
  const typed = query.trim();
  const found = typed ? findCuisines(typed) : showAll ? [...CUISINE_NAMES] : [];
  const offered = found.filter((name) => !chosen.includes(name));
  let body: string;
  if (offered.length) {
    body = `<div class="chips">${offered.map((name) => choice("cuisine", name, `+ ${name}`, false)).join("")}</div>`;
  } else if (found.length) {
    body = `<p class="muted">${esc(found.join(", "))} ${found.length === 1 ? "is" : "are"} already ${found.length === 1 ? "one of your favorites" : "your favorites"}.</p>`;
  } else if (typed) {
    body = `<p class="muted">No cuisine matches "${esc(typed)}". Try a country, like Thailand or Thai.</p>`;
  } else {
    body = `<button type="button" class="link-btn" data-action="show-all-cuisines">Show all ${CUISINE_NAMES.length} cuisines</button>`;
  }
  return `<div id="cuisine-results">${body}</div>`;
}

/** The chosen cuisines at the top, each one tap to remove, then a box to find more. */
function favoriteCuisines(chosen: readonly string[], finder: CuisineFinder): string {
  const picked = chosen.length
    ? `<div class="chips">${chosen.map((name) => `<button type="button" class="chip on" data-action="profile-toggle" data-group="cuisine" data-value="${esc(name)}" aria-pressed="true" aria-label="Remove ${esc(name)}">${esc(name)} <span aria-hidden="true">×</span></button>`).join("")}</div>`
    : `<p class="muted">No favorites yet.</p>`;
  return `<section class="panel"><h2>Favorite cuisines</h2>
      <p class="muted">Recipes from these cuisines come first in search results and are marked on their cards.</p>
      ${picked}
      <input type="search" class="cuisine-find" data-role="cuisine-find" value="${esc(finder.query)}" placeholder="Find a cuisine, like Thai or Mexican" aria-label="Find a cuisine" autocomplete="off">
      ${cuisineResultsHtml(chosen, finder.query, finder.showAll)}</section>`;
}

/** The profile screen: goals, diets, allergies, foods disliked and favorite cuisines, each saved as soon as it changes. */
/**
 * How to put Simmer on the home screen, in the way this phone allows: a button where the browser offers one, the
 * Share steps on an iPhone, or general words otherwise. Nothing once it is opened from the home screen.
 */
function installPanel(way: InstallWay): string {
  if (way === "installed") return "";
  const how =
    way === "button"
      ? `<button type="button" class="btn primary" data-action="install-app">Install app</button>`
      : way === "iphone"
        ? `<ol class="install-steps"><li>In Safari, tap the <b>Share</b> button (the square with an arrow pointing up).</li><li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>`
        : `<p class="muted">On your phone, open this site and choose <b>Add to Home Screen</b> or <b>Install app</b> from the browser's menu.</p>`;
  return `<section class="panel install-panel"><h2>Add Simmer to your home screen</h2>
    <p class="muted">It gets its own icon and opens full screen like an app, and quickly, even with a weak signal.</p>
    ${how}</section>`;
}

export function profilePage(
  profile: Profile,
  photoUrl: string | null = null,
  finder: CuisineFinder = { query: "", showAll: false },
  install: InstallWay = "installed",
  /** The "Suggest goals for me" form while it is open. */
  goalHelper: BodyForm | null = null,
  /** The button to the account screen ("Sign in", "Account"); empty when accounts aren't available. */
  accountLabel = "",
): string {
  const diets = DIETS.map((diet) => choice("diet", diet.key, diet.label, profile.diets.includes(diet.key))).join("");
  const allergies = ALLERGENS.map((allergen) =>
    choice("allergy", allergen.key, allergen.label, profile.allergies.includes(allergen.key)),
  ).join("");
  return `${header("profile")}<main class="page">
    ${pageHead({
      title: "My profile",
      subtitle:
        "Tell Simmer about yourself and search fits you: your diets apply, recipes with your allergens are hidden, and favorite cuisines come first. Saved on this device as you go.",
      action: `${accountLabel ? `<a class="btn" href="#/account">${esc(accountLabel)}</a> ` : ""}<a class="btn" href="#/settings">Settings</a>`,
    })}
    <div class="profile-head">
      ${profilePicture(photoUrl, "avatar large")}
      <div class="actions">
        <button type="button" class="btn" data-action="choose-photo">${photoUrl ? "Change photo" : "Add a profile photo"}</button>
        ${photoUrl ? `<button type="button" class="btn" data-action="remove-photo">Remove photo</button>` : ""}
        <input type="file" accept="image/*" data-role="photo-file" hidden>
      </div>
    </div>
    ${installPanel(install)}
    <section class="panel" id="daily-goals">
      <div class="panel-head"><h2>Daily goals</h2><button type="button" class="btn sm${goalHelper ? "" : " primary"}" data-action="goal-helper" aria-expanded="${Boolean(goalHelper)}" aria-controls="goal-helper">${goalHelper ? "Close" : "Suggest goals for me"}</button></div>
      <p class="muted">How much you aim to eat in a day. Today shows how close you are as you log meals with "I ate this". Leave a box empty for no goal, or let Simmer suggest them from your body and aim.</p>
      ${goalHelper ? goalHelperHtml(goalHelper) : ""}
      <div class="macro-menus">${goalInputs(profile)}</div></section>
    <section class="panel"><h2>Diet</h2>
      <div class="chips">${diets}</div></section>
    <section class="panel"><h2>Allergies</h2>
      <p class="muted">Search hides recipes that contain or may contain these, and recipe pages warn you. The app reads ingredient names, so it can miss things: always check labels and the recipe yourself.</p>
      <div class="chips">${allergies}</div></section>
    <section class="panel"><h2>Foods I don't like</h2>
      <p class="muted">Search leaves out recipes that use these while your profile is on, and recipe pages point them out. Add several at once with commas.</p>
      <form class="inline-form" data-form="add-dislike">
        ${suggestBox("foods", "dislike-suggestions", `name="food" placeholder="e.g. mushrooms, olives" aria-label="Foods you don't like" maxlength="200" autocomplete="off"`)}
        <button class="btn" type="submit">Add</button>
      </form>
      ${dislikeChips(profile.dislikes)}</section>
    ${favoriteCuisines(profile.favoriteCuisines, finder)}
  </main>`;
}

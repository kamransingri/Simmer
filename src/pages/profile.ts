import { accountLabel } from "../account";
import {
  commit,
  commitWithUndo,
  getData,
  hideUserPhoto,
  keepChosenPhoto,
  PROFILE_PHOTO_ID,
  profilePhotoUrl,
  render,
  toast,
} from "../app";
import { type BodyForm, bodyForm, bodyFromForm, suggestGoals, switchUnits } from "../domain/bodyGoals";
import { cleanDislike, MAX_DISLIKES } from "../domain/dislikes";
import { GOALS, parseGoal } from "../domain/goals";
import { toggled } from "../domain/searchFilters";
import { setProfile } from "../domain/state";
import type { Allergen, Diet, Goals, Profile } from "../domain/types";
import { installApp, installWay } from "../install";
import { goalSuggestionHtml } from "../views/goalHelper";
import { type CuisineFinder, cuisineResultsHtml, profilePage } from "../views/profile";
import type { PageController } from "./page";

/** The Favorite cuisines find box; it starts empty on each visit. */
const finder: CuisineFinder = { query: "", showAll: false };

/** The "Suggest goals for me" form while it is open, as typed so far. */
let goalHelper: BodyForm | null = null;

/** Takes a typed or picked answer from the suggestion form, and shows the goals it now comes to. */
function updateGoalHelper(target: HTMLInputElement): void {
  if (!goalHelper) return;
  const name = target.name as keyof BodyForm;
  if (name === "units") {
    goalHelper = switchUnits(goalHelper, target.value === "metric" ? "metric" : "us");
    render(); // the height and weight boxes change
    return;
  }
  goalHelper = { ...goalHelper, [name]: target.value } as BodyForm;
  const pace = document.getElementById("goal-pace");
  if (pace) pace.hidden = goalHelper.aim === "keep";
  // Only the result is redrawn, so the box being typed in keeps its cursor.
  const result = document.getElementById("goal-suggestion");
  if (result) result.outerHTML = goalSuggestionHtml(goalHelper);
}

/** Sets the suggested goals and keeps the answers they came from, with Undo. */
function useSuggestedGoals(): void {
  const body = goalHelper ? bodyFromForm(goalHelper) : "incomplete";
  if (body === "incomplete" || "problem" in body) {
    toast("Fill in your age, height and weight first.");
    return;
  }
  const goals = suggestGoals(body).goals;
  commitWithUndo(
    setProfile(getData(), { ...getData().profile, goals, body }),
    `Goals set: ${goals.kcal.toLocaleString("en-US")} kcal, ${goals.protein} g protein, ${goals.carbs} g carbs, ${goals.fat} g fat`,
    { open: { label: "See Today", href: "#/day" } },
  );
  goalHelper = null;
  render();
  document.getElementById("daily-goals")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** The profile with one choice turned on if it was off, or off if it was on. */
function withChoice(profile: Profile, group: string, value: string): Profile {
  switch (group) {
    case "diet":
      return { ...profile, diets: toggled(profile.diets, value as Diet) };
    case "allergy":
      return { ...profile, allergies: toggled(profile.allergies, value as Allergen) };
    case "cuisine":
      return { ...profile, favoriteCuisines: toggled(profile.favoriteCuisines, value) };
    default:
      return profile;
  }
}

/** The profile with one goal set to a number, or removed when `goal` is null. */
function withGoal(profile: Profile, key: keyof Goals, goal: number | null): Profile {
  const { [key]: _previous, ...others } = profile.goals;
  return { ...profile, goals: goal === null ? others : { ...others, [key]: goal } };
}

export const profileController: PageController = {
  handles: (route) => route.name === "profile",
  render: () => profilePage(getData().profile, profilePhotoUrl(), finder, installWay(), goalHelper, accountLabel()),

  enter() {
    goalHelper = null;
    finder.query = "";
    finder.showAll = false;
  },

  input(target) {
    if (target.dataset.role === "body" && target.type !== "radio") {
      updateGoalHelper(target);
      return;
    }
    if (target.dataset.role !== "cuisine-find") return;
    finder.query = target.value; // redraw only the matches, so the box keeps focus while typing
    const results = document.getElementById("cuisine-results");
    if (results)
      results.outerHTML = cuisineResultsHtml(getData().profile.favoriteCuisines, finder.query, finder.showAll);
  },

  action(name, element) {
    if (name === "goal-helper") {
      // A new form starts in the units chosen in Settings; saved answers keep the units they were given in.
      goalHelper = goalHelper
        ? null
        : bodyForm(getData().profile.body, getData().settings.units === "metric" ? "metric" : "us");
      render();
      return;
    }
    if (name === "goal-use") {
      useSuggestedGoals();
      return;
    }
    if (name === "show-all-cuisines") {
      finder.showAll = true;
      render();
      return;
    }
    if (name === "choose-photo") {
      document.querySelector<HTMLInputElement>('[data-role="photo-file"]')?.click();
      return;
    }
    if (name === "install-app") {
      void installApp().then((added) => {
        if (added) toast("Simmer is on your home screen");
      });
      return;
    }
    if (name === "remove-photo") {
      const photo = hideUserPhoto(PROFILE_PHOTO_ID);
      toast("Profile photo removed", {
        undo() {
          photo.restore();
          render();
          toast("Undone");
        },
        settle: photo.forget,
      });
      render();
      return;
    }
    if (name === "remove-dislike") {
      const food = element.dataset.value ?? "";
      const profile = getData().profile;
      commitWithUndo(
        setProfile(getData(), { ...profile, dislikes: profile.dislikes.filter((item) => item !== food) }),
        `Removed ${food} from the foods you don't like`,
      );
      render();
      return;
    }
    if (name !== "profile-toggle") return;
    const { group = "", value = "" } = element.dataset;
    const wasChosen = group === "cuisine" && getData().profile.favoriteCuisines.includes(value);
    const saved = commit(setProfile(getData(), withChoice(getData().profile, group, value)));
    // A cuisine picked from the matches empties the find box, ready for the next one.
    const pickedCuisine = group === "cuisine" && !wasChosen;
    if (pickedCuisine) finder.query = "";
    render();
    const focusTarget = pickedCuisine
      ? '[data-role="cuisine-find"]'
      : `[data-action="profile-toggle"][data-group="${group}"][data-value="${CSS.escape(value)}"]`;
    document.querySelector<HTMLElement>(focusTarget)?.focus();
    if (saved) toast(group === "cuisine" ? `${wasChosen ? "Removed" : "Added"} ${value}` : "Profile saved");
  },

  submit(kind, form) {
    // Enter in the suggestion form uses the goals shown, like the button.
    if (kind === "goal-helper") {
      useSuggestedGoals();
      return;
    }
    if (kind !== "add-dislike") return;
    const box = form.elements.namedItem("food") as HTMLInputElement;
    const profile = getData().profile;
    const typed = box.value.split(",").flatMap((text) => cleanDislike(text) ?? []);
    const added = [...new Set(typed)].filter((food) => !profile.dislikes.includes(food));
    if (!typed.length) {
      toast("Type a food, like mushrooms.");
      return;
    }
    if (profile.dislikes.length + added.length > MAX_DISLIKES) {
      toast(`You can list up to ${MAX_DISLIKES} foods.`);
      return;
    }
    if (commit(setProfile(getData(), { ...profile, dislikes: [...profile.dislikes, ...added] }))) {
      toast(added.length ? `Added ${added.join(", ")}` : "Already on your list");
    }
    render();
    document.querySelector<HTMLInputElement>('[data-form="add-dislike"] input')?.focus();
  },

  change(target) {
    if (target.dataset.role === "body") {
      updateGoalHelper(target);
      return;
    }
    if (target.dataset.role === "photo-file") {
      void keepChosenPhoto(target, PROFILE_PHOTO_ID);
      return;
    }
    const goal = GOALS.find((entry) => entry.key === target.dataset.goal);
    if (target.dataset.role !== "goal" || !goal) return;
    const value = parseGoal(goal.key, target.value);
    if (value === undefined) {
      toast(`${goal.label} must be a number from ${goal.min} to ${goal.max} ${goal.unit}, or empty for no goal.`);
      render(); // puts the saved value back in the box
      return;
    }
    // No redraw here: the box already shows the value, and a redraw would move the cursor out of the next box.
    if (commit(setProfile(getData(), withGoal(getData().profile, goal.key, value)))) toast("Profile saved");
  },
};

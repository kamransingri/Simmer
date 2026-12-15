import { ACTIVITIES, type BodyForm, bodyFromForm, PACES, SEXES, suggestGoals, WEIGHT_AIMS } from "../domain/bodyGoals";
import { esc } from "./common";

const number = (value: number) => Math.round(value).toLocaleString("en-US");

/** A row of choices that look like chips but are radio buttons, so the browser keeps one picked. */
function radios(name: keyof BodyForm, options: readonly { key: string; label: string }[], picked: string): string {
  return `<div class="chips">${options
    .map(
      ({ key, label }) =>
        `<label class="chip radio-chip"><input type="radio" name="${name}" value="${key}" data-role="body"${key === picked ? " checked" : ""}>${esc(label)}</label>`,
    )
    .join("")}</div>`;
}

const numberBox = (name: keyof BodyForm, value: string, label: string, attributes: string) =>
  `<input type="number" inputmode="decimal" name="${name}" value="${esc(value)}" data-role="body" aria-label="${label}" ${attributes}>`;

/** The height and weight boxes, in feet, inches and pounds or in centimetres and kilograms. */
function sizeBoxes(form: BodyForm): string {
  if (form.units === "metric") {
    return `<label class="field"><span>Height</span><span class="unit-box">${numberBox("heightCm", form.heightCm, "Height in centimetres", 'min="120" max="230" step="any" placeholder="e.g. 175"')} cm</span></label>
      <label class="field"><span>Weight</span><span class="unit-box">${numberBox("weightKg", form.weightKg, "Weight in kilograms", 'min="35" max="300" step="any" placeholder="e.g. 70"')} kg</span></label>`;
  }
  return `<div class="field"><span>Height</span><span class="unit-box">${numberBox("heightFeet", form.heightFeet, "Height, feet", 'min="4" max="7" step="1" placeholder="5"')} ft ${numberBox("heightInches", form.heightInches, "Height, inches", 'min="0" max="11" step="1" placeholder="9"')} in</span></div>
      <label class="field"><span>Weight</span><span class="unit-box">${numberBox("weightLb", form.weightLb, "Weight in pounds", 'min="80" max="660" step="any" placeholder="e.g. 160"')} lb</span></label>`;
}

/** The goals worked out from the form, how, and the button to use them; or what is still needed. */
export function goalSuggestionHtml(form: BodyForm): string {
  const body = bodyFromForm(form);
  if (body === "incomplete") {
    return `<div id="goal-suggestion"><p class="muted">Fill in your age, height and weight to see your goals.</p></div>`;
  }
  if ("problem" in body) return `<div id="goal-suggestion"><p class="note warn">${esc(body.problem)}</p></div>`;
  const suggestion = suggestGoals(body);
  const { kcal, protein, carbs, fat } = suggestion.goals;
  const pace = PACES.find((entry) => entry.key === body.pace);
  const metric = body.units === "metric";
  const aimText =
    body.aim === "keep"
      ? "To keep your weight, that's your goal."
      : `To ${body.aim} ${pace?.perWeek[body.units] ?? ""}, that's ${number(Math.abs(suggestion.change))} kcal ${body.aim === "lose" ? "less" : "more"}.`;
  const proteinRate = metric
    ? `${suggestion.proteinPerKg} g per kg`
    : `${Math.round((suggestion.proteinPerKg / 2.20462) * 10) / 10} g per lb`;
  return `<div id="goal-suggestion" class="goal-result" aria-live="polite">
    <p class="goal-numbers"><b>${number(kcal)} kcal</b> · ${protein} g protein · ${carbs} g carbs · ${fat} g fat</p>
    <p class="muted">Your body uses about ${number(suggestion.restingKcal)} kcal a day at rest, and about ${number(suggestion.dailyKcal)} with how active you are. ${aimText} Protein is ${proteinRate} of your weight${body.aim === "lose" ? ", a little more while losing to keep muscle" : ""}; fat is 30% of calories, and carbs are the rest.</p>
    ${suggestion.floored ? `<p class="note warn">That would be very few calories, so this suggests the lowest that's usually safe without a doctor's help: ${number(kcal)} kcal.</p>` : ""}
    <button type="button" class="btn primary" data-action="goal-use">Use these goals</button>
    <p class="note">Estimates from the Mifflin-St Jeor formula, not medical advice. If you're pregnant, nursing or have a health condition, check with a doctor.</p>
  </div>`;
}

/** "Suggest goals for me": the person's aim, body and activity, with the goals they come to below. */
export function goalHelperHtml(form: BodyForm): string {
  const paces = PACES.map(({ key, label, perWeek }) => ({ key, label: `${label}, ${perWeek[form.units]}` }));
  const activities = ACTIVITIES.map(
    ({ key, label, detail }) =>
      `<label class="choice-card"><input type="radio" name="activity" value="${key}" data-role="body"${key === form.activity ? " checked" : ""}><span><b>${label}</b><small class="muted">${detail}</small></span></label>`,
  ).join("");
  return `<form class="goal-helper" data-form="goal-helper" id="goal-helper">
    <fieldset class="field"><legend>Your goal</legend>${radios("aim", WEIGHT_AIMS, form.aim)}</fieldset>
    <fieldset class="field" id="goal-pace"${form.aim === "keep" ? " hidden" : ""}><legend>How fast</legend>${radios("pace", paces, form.pace)}</fieldset>
    <fieldset class="field"><legend>Sex</legend>${radios("sex", SEXES, form.sex)}
      <small class="muted">Bodies burn calories a little differently; "prefer not to say" uses the middle of the two.</small></fieldset>
    <fieldset class="field"><legend>Units</legend>${radios(
      "units",
      [
        { key: "us", label: "lb, ft" },
        { key: "metric", label: "kg, cm" },
      ],
      form.units,
    )}</fieldset>
    <div class="body-sizes">
      <label class="field"><span>Age</span>${numberBox("age", form.age, "Age in years", 'min="18" max="100" step="1" placeholder="e.g. 20"')}</label>
      ${sizeBoxes(form)}
    </div>
    <fieldset class="field"><legend>How active are you?</legend><div class="choice-list">${activities}</div></fieldset>
    ${goalSuggestionHtml(form)}
  </form>`;
}

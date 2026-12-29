import { TEXT_SIZES, THEMES } from "../domain/appearance";
import type { Settings } from "../domain/types";
import { UNIT_SYSTEMS, type UnitSystem } from "../domain/unitSystem";
import { esc, formatIngredientAmount, header, pageHead } from "./common";

/** Two everyday amounts as each choice would show them, so the difference is plain before choosing. */
function example(system: UnitSystem): string {
  const pasta = formatIngredientAmount({ name: "pasta", qty: 200, unit: "g", note: "" }, 1, system);
  const milk = formatIngredientAmount({ name: "milk", qty: 1, unit: "cup", note: "" }, 1, system);
  return `e.g. ${pasta} pasta, ${milk} milk`;
}

/** One choice card: a radio button with its name and a line under it. */
function choiceCard(role: string, value: string, label: string, detail: string, on: boolean): string {
  return `<label class="choice-card"><input type="radio" name="${role}" value="${value}" data-role="${role}"${on ? " checked" : ""}><span><b>${label}</b><small class="muted">${detail}</small></span></label>`;
}

/** Light or dark, and how big text is. */
function appearanceSection(settings: Settings): string {
  const themes = THEMES.map(({ key, label, detail }) =>
    choiceCard("setting-theme", key, label, detail, key === settings.theme),
  ).join("");
  const sizes = TEXT_SIZES.map(
    ({ key, label, scale }) =>
      `<label class="choice-card size-card"><input type="radio" name="setting-text-size" value="${key}" data-role="setting-text-size"${key === settings.textSize ? " checked" : ""}><span class="size-sample" style="font-size:${scale}em" aria-hidden="true">Aa</span><b>${label}</b></label>`,
  ).join("");
  return `<section class="panel"><h2>Appearance</h2>
      <fieldset class="field"><legend>Light or dark</legend><div class="choice-list">${themes}</div></fieldset>
      <fieldset class="field"><legend>Text size</legend><div class="size-choices">${sizes}</div>
        <small class="muted">Bigger text is easier to read from across the counter.</small></fieldset>
    </section>`;
}

/** Whether the person is signed in to an account, or accounts aren't available on this copy of Simmer. */
export type SettingsAccount = "in" | "out" | "none";

function accountSection(account: SettingsAccount): string {
  if (account === "none") return "";
  return `<section class="panel"><h2>Account</h2>
      <p class="muted">${account === "in" ? "You're signed in, so your recipes are the same on every device you sign in on." : "Sign in to have the same recipes on your phone and your laptop. It's optional."}</p>
      <p><a class="btn" href="#/account">${account === "in" ? "Your account" : "Sign in or create an account"}</a></p>
    </section>`;
}

/** "Your data": back up everything to a file, bring a backup back, or start fresh. */
function dataSection(lastBackup: string | null, account: SettingsAccount): string {
  const signedIn = account === "in";
  const kept = signedIn
    ? "Everything in Simmer is saved to your account and kept in this browser too."
    : "Everything in Simmer is kept in this browser only.";
  const everywhere = signedIn ? "on all your devices" : "on this device";
  return `<section class="panel" id="your-data"><h2>Your data</h2>
      <p class="muted">${kept} A backup is one file with all of it: recipes, folders, pantry, shopping list, meals logged, plans, profile, goals, settings and your photos. Keep it somewhere safe, or restore it on another phone or computer.</p>
      <p class="backup-when">${lastBackup ? `Last backup: <b>${esc(lastBackup)}</b>` : "<b>Not backed up yet</b> on this device."}</p>
      <div class="actions">
        <button type="button" class="btn primary" data-action="backup-download">Download a backup</button>
        <button type="button" class="btn" data-action="backup-restore">Restore from a backup</button>
        <input type="file" accept="application/json,.json" data-role="backup-file" hidden>
      </div>
      <p class="note">Restoring replaces everything ${everywhere} with what's in the backup. You'll see what the backup holds first.</p>
      <div class="danger-zone">
        <button type="button" class="btn danger" data-action="data-delete">Delete all my data</button>
        <p class="note">${signedIn ? "Clears everything in your account, on all your devices. To clear only this device, sign out instead." : "Clears everything on this device, for a fresh start or before lending it to someone."}</p>
      </div>
    </section>`;
}

/** The Settings page: choices that change how the app shows things, saved as soon as one is picked, and your data. */
export function settingsPage(
  settings: Settings,
  lastBackup: string | null = null,
  account: SettingsAccount = "none",
): string {
  const units = UNIT_SYSTEMS.map(({ key, label, detail }) =>
    choiceCard("setting-units", key, label, `${detail} · ${esc(example(key))}`, key === settings.units),
  ).join("");
  return `${header("profile")}<main class="page settings">
    ${pageHead({ title: "Settings", subtitle: "Saved as soon as you choose.", back: { href: "#/profile", label: "My profile" } })}
    ${accountSection(account)}
    ${appearanceSection(settings)}
    <section class="panel"><h2>Units</h2>
      <p class="muted">How amounts show in recipes (also when scaled and in cook mode), your pantry and your shopping list. What you type is kept as you typed it.</p>
      <fieldset class="field"><legend class="visually-hidden">Units</legend><div class="choice-list">${units}</div></fieldset>
    </section>
    <section class="panel"><h2>Tips</h2>
      <p class="muted">The short tips from your first visit, on where to find recipes, Today and the Calendar.</p>
      <p><button type="button" class="btn" data-action="show-tips">Show tips again</button></p>
    </section>
    ${dataSection(lastBackup, account)}
  </main>`;
}

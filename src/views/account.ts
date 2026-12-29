import type { SyncState } from "../account";
import { esc, header, pageHead } from "./common";

export const MIN_PASSWORD = 8;
/** Supabase's password scrambling reads no further than this. */
export const MAX_PASSWORD = 72;

/** Where someone is in signing in: `code` confirms a new account, `reset` sets a forgotten password. */
export type SignInStep = "signin" | "signup" | "code" | "forgot" | "reset" | "newpassword";

const PROBLEM = `<p class="note warn" id="account-problem" role="alert"></p>`;

const emailField = (email: string) =>
  `<label class="field"><span>Email</span><input type="email" name="email" value="${esc(email)}" autocomplete="email" required maxlength="254"></label>`;

const newPasswordField = (label: string) =>
  `<label class="field"><span>${label}</span><input type="password" name="password" autocomplete="new-password" required minlength="${MIN_PASSWORD}" maxlength="${MAX_PASSWORD}"><small class="muted">At least ${MIN_PASSWORD} characters.</small></label>`;

const codeField = `<label class="field"><span>Code from the email</span><input type="text" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="\\s*[0-9]{6,10}\\s*" title="The numbers from the email" required></label>`;

const link = (step: SignInStep, label: string) =>
  `<button type="button" class="link-btn" data-action="account-step" data-step="${step}">${label}</button>`;

const google = `<button type="button" class="btn" data-action="account-google">Continue with Google</button><p class="account-or muted">or with your email</p>`;

function form(kind: SignInStep, title: string, fields: string, button: string, below: string, above = ""): string {
  return `<section class="panel account-panel"><h2>${title}</h2>${above}
    <form data-form="account-${kind}">${fields}${PROBLEM}
      <button type="submit" class="btn primary">${button}</button></form>
    <p class="account-links">${below}</p></section>`;
}

function signInPanel(step: SignInStep, email: string): string {
  const sentTo = `<p class="muted">We emailed a code to <b>${esc(email)}</b>. It can take a minute; check your spam folder too.</p>`;
  switch (step) {
    case "signup":
      return form(
        step,
        "Create an account",
        emailField(email) + newPasswordField("Password"),
        "Create account",
        `Already have an account? ${link("signin", "Sign in")}`,
        google,
      );
    case "code":
      return form(
        step,
        "Confirm your email",
        codeField,
        "Confirm",
        `<button type="button" class="link-btn" data-action="account-resend">Send a new code</button> ${link("signin", "I already have an account")}`,
        sentTo,
      );
    case "forgot":
      return form(
        step,
        "Reset your password",
        emailField(email),
        "Email me a code",
        link("signin", "Back to sign in"),
        `<p class="muted">We'll email you a code to choose a new password.</p>`,
      );
    case "reset":
      return form(
        step,
        "Enter your code",
        codeField,
        "Continue",
        `${link("forgot", "Send a new code")} ${link("signin", "Back to sign in")}`,
        `<p class="muted">If <b>${esc(email)}</b> has an account, we emailed it a code. It can take a minute; check your spam folder too.</p>`,
      );
    case "newpassword":
      return form(step, "Choose a new password", newPasswordField("New password"), "Save password", "");
    default:
      return form(
        "signin",
        "Sign in",
        `${emailField(email)}<label class="field"><span>Password</span><input type="password" name="password" autocomplete="current-password" required maxlength="${MAX_PASSWORD}"></label>`,
        "Sign in",
        `${link("signup", "Create an account")} ${link("forgot", "Forgot your password?")}`,
        google,
      );
  }
}

function syncLine(sync: SyncState): string {
  switch (sync.kind) {
    case "saving":
      return "Saving to your account…";
    case "saved":
      return `Everything is saved to your account. Last checked at ${sync.at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`;
    case "offline":
      return "You're offline. Changes are kept on this device and saved to your account when you're back online.";
    case "problem":
      return esc(sync.message);
  }
}

function signedInPanels(email: string, sync: SyncState): string {
  return `<section class="panel account-panel"><h2>Signed in</h2>
      <p>You're signed in as <b>${esc(email)}</b>.</p>
      <p class="${sync.kind === "problem" ? "note warn" : "muted"}" role="status">${syncLine(sync)}</p>
      <div class="actions">
        <button type="button" class="btn" data-action="account-sync"${sync.kind === "saving" ? " disabled" : ""}>Sync now</button>
        <button type="button" class="btn" data-action="account-signout">Sign out</button>
      </div>
      <p class="note">Your recipes, folders, photos, pantry, shopping list, meals, plans, profile and settings are the same on every device you sign in on. Timers stay on the device they run on.</p>
      <div class="danger-zone">
        <button type="button" class="btn danger" data-action="account-delete">Delete my account</button>
        <p class="note">Deletes your account and everything saved in it, for good. What's on this device stays here.</p>
      </div></section>`;
}

/** The Account page. `user` is null when signed out; `available` is false on a copy of Simmer without accounts. */
export function accountPage(view: {
  available: boolean;
  email: string | null;
  sync: SyncState;
  step: SignInStep;
  typedEmail: string;
}): string {
  const body = !view.available
    ? `<section class="panel"><p>Accounts aren't set up on this copy of Simmer. Everything is kept in this browser, and a backup in <a href="#/settings">Settings</a> moves it to another device.</p></section>`
    : view.email !== null && view.step !== "newpassword"
      ? signedInPanels(view.email, view.sync)
      : signInPanel(view.step, view.typedEmail);
  return `${header("profile")}<main class="page">
    ${pageHead({
      title: "Account",
      subtitle: "An account keeps your recipes the same on your phone and your laptop. Simmer works without one too.",
      back: { href: "#/profile", label: "My profile" },
    })}
    ${body}
  </main>`;
}

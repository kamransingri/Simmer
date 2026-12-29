import type { SyncState } from "../account";
import { accountPlaces, esc, header, pageHead } from "./common";

export const MIN_PASSWORD = 8;
/** Supabase's password scrambling reads no further than this. */
export const MAX_PASSWORD = 72;

/** Where someone is in logging in: `code` confirms a new account, `reset` sets a forgotten password. */
export type SignInStep = "signin" | "signup" | "code" | "forgot" | "reset" | "newpassword";

const PROBLEM = `<p class="note warn" id="account-problem" role="alert"></p>`;

const emailField = (email: string) =>
  `<label class="field"><span>Email</span><input type="email" name="email" value="${esc(email)}" autocomplete="email" required maxlength="254"></label>`;

const newPasswordField = (label: string) =>
  `<label class="field"><span>${label}</span><input type="password" name="password" autocomplete="new-password" required minlength="${MIN_PASSWORD}" maxlength="${MAX_PASSWORD}"><small class="muted">At least ${MIN_PASSWORD} characters.</small></label>`;

const codeField = `<label class="field"><span>Code from the email</span><input type="text" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="\\s*[0-9]{6,10}\\s*" title="The numbers from the email" required></label>`;

const LOG_IN = `<a href="#/login">Log in</a>`;

/** Google's own mark, in its own colours, as people know it from other sites. */
const GOOGLE_MARK = `<svg class="google-mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

const google = `<button type="button" class="btn" data-action="account-google">${GOOGLE_MARK} Continue with Google</button><p class="account-or muted">or with your email</p>`;

function form(kind: SignInStep, title: string, fields: string, button: string, below: string, above = ""): string {
  return `<section class="panel account-panel"><h1>${title}</h1>${above}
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
        "Create your account",
        emailField(email) + newPasswordField("Password"),
        "Sign up",
        `<span>Already have an account? ${LOG_IN}</span>`,
        google,
      );
    case "code":
      return form(
        step,
        "Confirm your email",
        codeField,
        "Confirm",
        `<button type="button" class="link-btn" data-action="account-resend">Send a new code</button> <button type="button" class="link-btn" data-action="account-login">Back to log in</button>`,
        sentTo,
      );
    case "forgot":
      return form(
        step,
        "Reset your password",
        emailField(email),
        "Email me a code",
        `<a href="#/login">Back to log in</a>`,
        `<p class="muted">We'll email you a code to choose a new password.</p>`,
      );
    case "reset":
      return form(
        step,
        "Enter your code",
        codeField,
        "Continue",
        `<button type="button" class="link-btn" data-action="account-forgot">Send a new code</button> <a href="#/login">Back to log in</a>`,
        `<p class="muted">If <b>${esc(email)}</b> has an account, we emailed it a code. It can take a minute; check your spam folder too.</p>`,
      );
    case "newpassword":
      return form(step, "Choose a new password", newPasswordField("New password"), "Save password", "");
    default:
      return form(
        "signin",
        "Log in",
        `${emailField(email)}<label class="field"><span>Password</span><input type="password" name="password" autocomplete="current-password" required maxlength="${MAX_PASSWORD}"></label>`,
        "Log in",
        `<a href="#/reset-password">Forgot your password?</a> <span>New to Simmer? <a href="#/signup">Sign up</a></span>`,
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
  return `<section class="panel account-panel"><h2>Logged in</h2>
      <p>You're logged in as <b>${esc(email)}</b>.</p>
      <p class="${sync.kind === "problem" ? "note warn" : "muted"}" role="status">${syncLine(sync)}</p>
      <div class="actions">
        <button type="button" class="btn" data-action="account-sync"${sync.kind === "saving" ? " disabled" : ""}>Sync now</button>
        <button type="button" class="btn" data-action="account-signout">Log out</button>
      </div>
      <p class="note">Your recipes, folders, photos, pantry, shopping list, meals, plans, profile and settings are the same on every device you log in on. Timers stay on the device they run on.</p>
      <div class="danger-zone">
        <button type="button" class="btn danger" data-action="account-delete">Delete my account</button>
        <p class="note">Deletes your account and everything saved in it, for good. What's on this device stays here.</p>
      </div></section>`;
}

const NOT_AVAILABLE = `<section class="panel account-panel"><p>Accounts aren't set up on this copy of Simmer. Everything is kept in this browser, and a backup in <a href="#/settings">Settings</a> moves it to another device.</p></section>`;

/** The Account page. `email` is null when logged out; `available` is false on a copy of Simmer without accounts. */
export function accountPage(view: { available: boolean; email: string | null; sync: SyncState }): string {
  const loggedOut = `<section class="panel account-panel"><p>You're not logged in on this device.</p>
      <div class="actions">${accountPlaces("out")
        .map(({ href, label }) => `<a class="btn" href="${href}">${label}</a>`)
        .join("")}</div></section>`;
  const body = !view.available
    ? NOT_AVAILABLE
    : view.email === null
      ? loggedOut
      : signedInPanels(view.email, view.sync);
  return `${header("profile")}<main class="page">
    ${pageHead({
      title: "Account",
      subtitle: "An account keeps your recipes the same on your phone and your laptop. Simmer works without one too.",
      back: { href: "#/profile", label: "My profile" },
    })}
    ${body}
  </main>`;
}

/** The page for logging in, signing up or resetting a password: on its own, without the rest of Simmer around it. */
export function loginPage(view: { available: boolean; step: SignInStep; typedEmail: string }): string {
  return `<header class="top"><a class="brand" href="#/home">Simmer</a></header>
  <main class="login-page">
    ${view.available ? signInPanel(view.step, view.typedEmail) : NOT_AVAILABLE}
    <p class="login-skip"><a href="#/home">Use Simmer without an account</a></p>
  </main>`;
}

import { goToGoogle, leaveAccount, removeAccount, signedInUser, syncNow, syncState } from "../account";
import { render, toast } from "../app";
import * as cloud from "../services/cloud";
import { accountPage, MAX_PASSWORD, MIN_PASSWORD, type SignInStep } from "../views/account";
import type { PageController } from "./page";

let step: SignInStep = "signin";
let email = "";

function show(next: SignInStep): void {
  step = next;
  render();
}

/** Says what went wrong in the form ("" for nothing), without redrawing it, so nothing typed is lost. */
function showProblem(message: string): void {
  const line = document.getElementById("account-problem");
  if (line) line.textContent = message;
  else if (message) toast(message);
}

/** Runs one step with its button resting, so a second tap can't send it twice. */
async function attempt(button: HTMLButtonElement | null, work: () => Promise<void>): Promise<void> {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  showProblem("");
  try {
    await work();
  } catch (error) {
    showProblem(error instanceof cloud.AccountError ? error.message : "That didn't work. Try again in a moment.");
  } finally {
    if (button) button.disabled = false;
  }
}

const field = (form: HTMLFormElement, name: string): string =>
  (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "";

const typedCode = (form: HTMLFormElement): string => {
  const code = field(form, "code").replace(/\s/g, "");
  if (!/^\d{6,10}$/.test(code)) throw new cloud.AccountError("Enter the numbers from the email.");
  return code;
};

const newPassword = (form: HTMLFormElement): string => {
  const password = field(form, "password");
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD)
    throw new cloud.AccountError(`Choose a password of ${MIN_PASSWORD} to ${MAX_PASSWORD} characters.`);
  return password;
};

function readEmail(form: HTMLFormElement): void {
  const typed = field(form, "email").trim();
  if (!/^\S+@\S+\.\S+$/.test(typed)) throw new cloud.AccountError("Enter your email address, like name@example.com.");
  email = typed;
}

/** What each form does, by its step. */
const steps: Record<SignInStep, (form: HTMLFormElement) => Promise<void>> = {
  async signin(form) {
    readEmail(form);
    const password = field(form, "password");
    if (!password) throw new cloud.AccountError("Enter your password.");
    try {
      await cloud.signIn(email, password);
    } catch (error) {
      if (!(error instanceof cloud.AccountError && error.needsCode)) throw error;
      // They left before entering the code, so it may have expired: send a fresh one.
      await cloud.resendCode(email);
      show("code");
    }
  },
  async signup(form) {
    readEmail(form);
    if (await cloud.signUp(email, newPassword(form))) show("code");
  },
  async code(form) {
    await cloud.confirmEmail(email, typedCode(form));
    step = "signin";
  },
  async forgot(form) {
    readEmail(form);
    await cloud.sendPasswordCode(email);
    show("reset");
  },
  async reset(form) {
    const code = typedCode(form);
    // The code signs them in, and the screen must already be the one for the new password when that shows.
    await cloud.checkPasswordCode(email, code);
    show("newpassword");
  },
  async newpassword(form) {
    await cloud.setPassword(newPassword(form));
    show("signin");
    toast("Your new password is saved.");
  },
};

/** The Account page, at #/account: signing in, creating an account, and the account itself. */
export const accountController: PageController = {
  handles: (route) => route.name === "account",
  render: () =>
    accountPage({
      available: cloud.accountsAvailable(),
      email: signedInUser()?.email ?? null,
      sync: syncState(),
      step,
      typedEmail: email,
    }),

  enter() {
    step = "signin";
  },

  action(name, element) {
    const button = element as HTMLButtonElement;
    if (name === "account-step") {
      email = document.querySelector<HTMLInputElement>('main input[name="email"]')?.value.trim() || email;
      show(element.dataset.step as SignInStep);
    } else if (name === "account-google") void attempt(button, goToGoogle);
    else if (name === "account-resend")
      void attempt(button, async () => {
        await cloud.resendCode(email);
        toast("A new code is on its way.");
      });
    else if (name === "account-sync") void syncNow().then(render);
    else if (name === "account-signout") void leaveAccount();
    else if (name === "account-delete") void removeAccount();
  },

  submit(kind, form) {
    const doStep = steps[kind.replace("account-", "") as SignInStep];
    void attempt(form.querySelector<HTMLButtonElement>('button[type="submit"]'), () => doStep(form));
  },
};

// @vitest-environment happy-dom
/**
 * Click-through tests of accounts: the whole app runs in a pretend browser, and "devices" take turns in it, each with
 * its own saved data, sharing one pretend account service. Nothing goes to the internet.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyData, persistData, readStored, STORAGE_KEY, saveRecipe } from "./domain/state";
import type { AppData, Recipe } from "./domain/types";
import type { Agreed } from "./services/agreed";
import type { AccountUser, CloudBox } from "./services/cloud";

vi.setConfig({ testTimeout: 20_000 });

/** What outlives a reload: the account service, and what the current device remembers of it. */
const world = vi.hoisted(() => ({
  passwords: new Map<string, string>(),
  boxes: new Map<string, unknown>(),
  offline: false,
  user: null as unknown,
  agreed: null as unknown,
  onUser: (_user: unknown): void => {},
}));

vi.mock("./services/searchData", () => {
  const data = { mealdb: [], wikibooks: [], facts: { diets: new Map(), macros: new Map(), allergens: new Map() } };
  return { loadSearchData: async () => data, searchData: () => data };
});

vi.mock("./services/agreed", () => ({
  loadAgreed: async () => structuredClone(world.agreed),
  keepAgreed: async (agreed: Agreed) => {
    world.agreed = structuredClone(agreed);
    return true;
  },
  forgetAgreed: async () => {
    world.agreed = null;
  },
}));

vi.mock("./services/cloud", () => {
  class AccountError extends Error {
    needsCode = false;
  }
  const enter = (email: string) => {
    world.user = { id: `id-${email}`, email };
    world.onUser(world.user);
  };
  const leave = () => {
    world.user = null;
    world.onUser(null);
  };
  return {
    AccountError,
    accountsAvailable: () => true,
    async watchUser(onUser: (user: AccountUser | null) => void) {
      world.onUser = onUser as (user: unknown) => void;
      onUser(world.user as AccountUser | null);
    },
    async signUp(email: string, password: string) {
      world.passwords.set(email, password);
      return true;
    },
    async confirmEmail(email: string, code: string) {
      if (code !== "123456") throw new AccountError("That code is wrong or has expired.");
      enter(email);
    },
    async signIn(email: string, password: string) {
      if (world.passwords.get(email) !== password) throw new AccountError("That email and password don't match.");
      enter(email);
    },
    sendPasswordCode: async () => {},
    async checkPasswordCode(email: string) {
      enter(email);
    },
    async setPassword(password: string) {
      world.passwords.set((world.user as AccountUser).email, password);
    },
    signOut: async () => leave(),
    async deleteAccount(userId: string) {
      world.boxes.delete(userId);
      leave();
    },
    cloudFor: (userId: string) => ({
      async load(known: number | null) {
        if (world.offline) throw new TypeError("Failed to fetch");
        const box = world.boxes.get(userId) as CloudBox | undefined;
        if (!box) return null;
        return box.revision === known ? "unchanged" : structuredClone(box);
      },
      async save(expected: number | null, data: unknown, photos: Record<string, string>) {
        const revision = (expected ?? 0) + 1;
        world.boxes.set(userId, structuredClone({ data, photos, revision, savedAt: new Date().toISOString() }));
        return revision;
      },
      uploadPhoto: async () => true,
      downloadPhoto: async () => null,
      deletePhotos: async () => {},
    }),
  };
});

const cleanups: (() => void)[] = [];

/** Removes what the app listens to when it is closed, so a "reload" doesn't run two at once. */
function trackListeners(target: Document | Window): void {
  const add = target.addEventListener;
  target.addEventListener = function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) {
    cleanups.push(() => target.removeEventListener(type, listener, options));
    add.call(this, type, listener, options);
  } as typeof add;
  cleanups.push(() => {
    target.addEventListener = add;
  });
}

function closeApp(): void {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
}

async function settle(): Promise<void> {
  for (let round = 0; round < 12; round++) await new Promise((resolve) => setTimeout(resolve, 0));
}

async function openApp(hash: string): Promise<void> {
  closeApp();
  document.body.innerHTML = '<div id="app"></div>';
  location.hash = hash;
  vi.resetModules();
  trackListeners(document);
  trackListeners(window);
  await import("./main");
  await settle();
}

interface Memory {
  saved: Record<string, string>;
  user: unknown;
  agreed: unknown;
}

/** Puts this device down and picks up another: a new one, or one used before. Returns the one put down. */
async function switchDevice(to: Memory | null, hash: string): Promise<Memory> {
  const from = { saved: { ...localStorage }, user: world.user, agreed: world.agreed };
  localStorage.clear();
  localStorage.setItem("mise.tipsSeen", "1");
  for (const [key, value] of Object.entries(to?.saved ?? {})) localStorage.setItem(key, value);
  world.user = to?.user ?? null;
  world.agreed = to?.agreed ?? null;
  await openApp(hash);
  return from;
}

const screen = () => document.querySelector("main")?.textContent ?? "";
const message = () => document.querySelector(".toast")?.textContent ?? "";

function find<T extends HTMLElement = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Nothing on the screen matches ${selector}`);
  return element;
}

async function click(selector: string): Promise<void> {
  find(selector).click();
  await settle();
}

async function fillIn(form: string, values: Record<string, string>): Promise<void> {
  for (const [name, value] of Object.entries(values))
    find<HTMLInputElement>(`main input[name="${name}"]`).value = value;
  find(`form[data-form="${form}"]`).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await settle();
}

const recipe = (title: string): Recipe => ({
  id: `own-${title}`,
  title,
  servings: 2,
  ingredients: [{ name: "egg", qty: 1, unit: "", note: "" }],
  steps: ["Cook it."],
  source: "own",
});

const saveHere = (...titles: string[]) =>
  persistData(localStorage, titles.map(recipe).reduce<AppData>(saveRecipe, emptyData()));
const savedHere = () =>
  (readStored(localStorage.getItem(STORAGE_KEY) ?? "")?.recipes ?? []).map((saved) => saved.title).sort();

const EMAIL = "cook@example.org";
const SIGN_IN = { email: EMAIL, password: "long enough" };

/** A laptop with an omelette, signed up with a non-Gmail address. */
async function signUpOnLaptop(): Promise<void> {
  saveHere("Omelette");
  await openApp("#/account");
  await click('[data-step="signup"]');
  await fillIn("account-signup", SIGN_IN);
  await fillIn("account-code", { code: "123456" });
  await click(".confirm-box .btn.primary");
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("mise.tipsSeen", "1");
  Object.assign(world, { offline: false, user: null, agreed: null });
  world.passwords.clear();
  world.boxes.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("", { status: 404 })),
  );
});

afterEach(() => {
  closeApp();
  vi.unstubAllGlobals();
});

describe("An account on several devices", () => {
  it("signs up with a non-Gmail address, and what's on the laptop is on the phone after signing in there", async () => {
    await signUpOnLaptop();
    expect(screen()).toContain(`You're signed in as ${EMAIL}`);
    expect(screen()).toContain("Everything is saved to your account");

    await switchDevice(null, "#/account");
    await fillIn("account-signin", SIGN_IN);
    expect(document.querySelector(".confirm-box")).toBeNull();
    expect(savedHere()).toEqual(["Omelette"]);
    location.hash = "#/kitchen";
    await settle();
    expect(screen()).toContain("Omelette");
  });

  it("shows a change made on the phone when the laptop opens Simmer again", async () => {
    await signUpOnLaptop();
    const laptop = await switchDevice(null, "#/account");
    await fillIn("account-signin", SIGN_IN);
    await click('[data-action="account-sync"]');
    localStorage.setItem("mise.changedAt", String(Date.now()));
    const phoneData = readStored(localStorage.getItem(STORAGE_KEY) ?? "") as AppData;
    persistData(localStorage, saveRecipe(phoneData, recipe("Stew")));
    await openApp("#/kitchen");

    await switchDevice(laptop, "#/kitchen");
    expect(savedHere()).toEqual(["Omelette", "Stew"]);
    expect(screen()).toContain("Stew");
  });

  it("changes nothing on the device when they don't want its recipes in the account", async () => {
    await signUpOnLaptop();
    await switchDevice(null, "#/account");
    saveHere("Someone else's cake");
    await openApp("#/account");
    await fillIn("account-signin", SIGN_IN);
    expect(find(".confirm-box").textContent).toContain("1 recipe");
    await click(".confirm-box .btn:not(.primary)");
    expect(savedHere()).toEqual(["Someone else's cake"]);
    expect(message()).toContain("Nothing on this device was changed");
    expect(screen()).toContain("Sign in");
  });

  it("removes the recipes from this device on signing out, and brings them back on signing in", async () => {
    await signUpOnLaptop();
    await click('[data-action="account-signout"]');
    await click(".confirm-box .btn.primary");
    expect(savedHere()).toEqual([]);
    expect(message()).toContain("Signed out");
    await fillIn("account-signin", SIGN_IN);
    expect(savedHere()).toEqual(["Omelette"]);
  });

  it("warns before signing out loses changes that haven't been saved to the account", async () => {
    await signUpOnLaptop();
    world.offline = true;
    await click('[data-action="account-signout"]');
    await click(".confirm-box .btn.primary");
    expect(find(".confirm-box").textContent).toContain("Sign out without saving?");
    await click(".confirm-box .btn:not(.danger-solid)");
    expect(savedHere()).toEqual(["Omelette"]);
    expect(screen()).toContain("You're offline");
  });

  it("does not empty the account when the browser has lost its copy", async () => {
    await signUpOnLaptop();
    localStorage.removeItem(STORAGE_KEY);
    await openApp("#/kitchen");
    expect(savedHere()).toEqual(["Omelette"]);
  });

  it("resets a forgotten password with an emailed code", async () => {
    await signUpOnLaptop();
    await switchDevice(null, "#/account");
    await click('[data-step="forgot"]');
    await fillIn("account-forgot", { email: EMAIL });
    await fillIn("account-reset", { code: "654321" });
    await fillIn("account-newpassword", { password: "a newer one" });
    expect(message()).toContain("Your new password is saved");
    expect(world.passwords.get(EMAIL)).toBe("a newer one");
    expect(screen()).toContain(`You're signed in as ${EMAIL}`);
  });

  it("deletes the account and keeps what's on this device", async () => {
    await signUpOnLaptop();
    await click('[data-action="account-delete"]');
    expect(find(".confirm-box").textContent).toContain("can't be undone");
    await click(".confirm-box .danger-solid");
    expect(world.boxes.size).toBe(0);
    expect(savedHere()).toEqual(["Omelette"]);
  });
});

describe("Signing in", () => {
  it("says what's wrong next to the form and keeps what was typed", async () => {
    await openApp("#/account");
    await fillIn("account-signin", { email: "not an email", password: "x" });
    expect(find("#account-problem").textContent).toContain("Enter your email address");
    await fillIn("account-signin", SIGN_IN);
    expect(find("#account-problem").textContent).toContain("don't match");
    expect(find<HTMLInputElement>('main input[name="email"]').value).toBe(EMAIL);
    await click('[data-step="signup"]');
    await fillIn("account-signup", { email: EMAIL, password: "short" });
    expect(find("#account-problem").textContent).toContain("8 to 72 characters");
  });

  it("is optional: signed out, recipes are kept on the device as before", async () => {
    saveHere("Omelette");
    await openApp("#/kitchen");
    expect(screen()).toContain("Omelette");
    expect(world.boxes.size).toBe(0);
    location.hash = "#/settings";
    await settle();
    expect(screen()).toContain("Sign in or create an account");
    expect(screen()).toContain("kept in this browser only");
  });
});

/**
 * The person's account: who is signed in, joining this device to the account, and deciding when to sync. Simmer
 * works the same with no account; everything stays on the device too, so it opens without the internet.
 */
import {
  adopt,
  adoptPhoto,
  allUserPhotos,
  dropPhoto,
  getData,
  render,
  replaceAllPhotos,
  setChangeListener,
  toast,
} from "./app";
import { confirmAction } from "./confirm";
import { dataSummary } from "./domain/backup";
import { same } from "./domain/merge";
import { emptyData, readStored, STORAGE_KEY } from "./domain/state";
import { currentRoute, goTo, replaceWith } from "./router";
import { type Agreed, forgetAgreed, keepAgreed, loadAgreed } from "./services/agreed";
import * as cloud from "./services/cloud";
import { type Device, DeviceFullError, NewerVersionError, syncOnce } from "./sync";
import { type AccountLinks, setAccountLinks } from "./views/common";

/** The account this device's data belongs to. */
const JOINED_KEY = "mise.accountUser";
/** The revision that the data saved in this browser was built on. */
const REVISION_KEY = "mise.accountRevision";
const CHANGED_KEY = "mise.changedAt";

/** Changes come in bursts (ticking off a list), so a sync waits for a pause. */
const PAUSE_MILLISECONDS = 2000;
const RETRY_MILLISECONDS = 60_000;

export type SyncState =
  | { kind: "saving" }
  | { kind: "saved"; at: Date }
  | { kind: "offline" }
  | { kind: "problem"; message: string };

let user: cloud.AccountUser | null = null;
let agreed: Agreed | null = null;
let state: SyncState = { kind: "saving" };
let running: Promise<void> | null = null;
let again = false;
let timer: number | undefined;
/** Set while signing out or deleting the account, when a sync would undo the work. */
let leaving = false;

export const signedInUser = (): cloud.AccountUser | null => user;
export const syncState = (): SyncState => state;
export const accountLinks = (): AccountLinks => (cloud.accountsAvailable() ? (user ? "in" : "out") : "none");

function readKey(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeKey(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Without these notes the next sync joins both sides instead of comparing, which deletes nothing.
  }
}

// If the browser lost or damaged its copy, the app starts empty, and that must not look like deleting everything.
const readableAtStart = readStored(readKey(STORAGE_KEY) ?? "") !== null;

// --- this device's side of a sync --------------------------------------------

let fingerprints: Record<string, string> | null = null;

async function fingerprintOf(photo: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await photo.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const device: Device = {
  getData,
  adopt,
  changedAt: () => Number(readKey(CHANGED_KEY) ?? 0),
  async photos() {
    if (!fingerprints) {
      const found: Record<string, string> = {};
      for (const [id, photo] of await allUserPhotos()) found[id] = await fingerprintOf(photo);
      fingerprints = found;
    }
    return { ...fingerprints };
  },
  photo: async (id) => (await allUserPhotos()).get(id) ?? null,
  async addPhoto(id, photo) {
    fingerprints = null;
    return adoptPhoto(id, photo);
  },
  async removePhoto(id) {
    fingerprints = null;
    await dropPhoto(id);
  },
};

// --- syncing -----------------------------------------------------------------

/** Redraws after something came from the account, unless that would throw away what is being typed. */
function redrawGently(): void {
  if (["new", "edit"].includes(currentRoute().name)) return;
  if (document.activeElement?.matches("input, textarea, select")) return;
  render();
}

function setState(next: SyncState): void {
  state = next;
  if (currentRoute().name === "account" && user) redrawGently();
}

function problemState(error: unknown): SyncState {
  if (error instanceof NewerVersionError)
    return {
      kind: "problem",
      message: "Another device has a newer Simmer. Reload this page to update, then it will sync.",
    };
  if (error instanceof DeviceFullError)
    return { kind: "problem", message: "This browser is out of space, so it can't keep everything in your account." };
  const { message = "", code } = (error ?? {}) as { message?: string; code?: string };
  if (!navigator.onLine || (!code && /fetch|network/i.test(message))) return { kind: "offline" };
  return { kind: "problem", message: "Your account couldn't be reached. Simmer will keep trying." };
}

async function syncUntilSettled(): Promise<void> {
  try {
    do {
      again = false;
      if (!user || leaving) return;
      if (state.kind !== "saved") setState({ kind: "saving" });
      const before = getData();
      const photosBefore = await device.photos();
      agreed = await syncOnce(cloud.cloudFor(user.id), device, agreed, user.id);
      writeKey(REVISION_KEY, (await keepAgreed(agreed)) ? String(agreed.revision) : null);
      if (getData() !== before || !same(await device.photos(), photosBefore)) redrawGently();
    } while (again);
    setState({ kind: "saved", at: new Date() });
  } catch (error) {
    setState(problemState(error));
    syncSoon(RETRY_MILLISECONDS);
  }
}

/** Brings this device and the account to the same data now. Never throws: `syncState` says how it went. */
export function syncNow(): Promise<void> {
  window.clearTimeout(timer);
  timer = undefined;
  if (!user || leaving) return Promise.resolve();
  if (running) again = true;
  else
    running = syncUntilSettled().finally(() => {
      running = null;
    });
  return running;
}

function syncSoon(wait = PAUSE_MILLISECONDS): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void syncNow(), wait);
}

function noteChange(photos: boolean): void {
  if (photos) fingerprints = null;
  writeKey(CHANGED_KEY, String(Date.now()));
  if (!user || leaving) return;
  writeKey(REVISION_KEY, agreed ? String(agreed.revision) : null);
  syncSoon();
}

// --- signing in and out --------------------------------------------------------

const pageShowing = (): Promise<void> =>
  document.visibilityState === "visible"
    ? Promise.resolve()
    : new Promise((resolve) => document.addEventListener("visibilitychange", () => resolve(), { once: true }));

/** Asks before this device's data goes into an account it has not been part of. True when there is nothing to ask. */
async function mayJoin(email: string): Promise<boolean> {
  const photos = Object.keys(await device.photos()).length;
  const nothingHere = dataSummary(emptyData());
  const here = dataSummary(getData(), photos);
  if (here === nothingHere && same(getData().profile, emptyData().profile)) return true;
  return confirmAction({
    title: "Add what's on this device to your account?",
    text: `This device has ${here === nothingHere ? "a profile" : here}. It will be saved to ${email}, together with anything already there. Nothing is deleted.`,
    confirmLabel: "Add to my account",
    safe: true,
  });
}

/** Once someone is logged in, the log in and sign up pages have nothing left to do: on to Simmer. */
function leaveLoginPage(): void {
  if (["login", "signup"].includes(currentRoute().name)) replaceWith("#/home");
}

async function changeUser(next: cloud.AccountUser | null): Promise<void> {
  if (next?.id === user?.id) return;
  if (!next) {
    user = null;
    agreed = null;
    setAccountLinks(accountLinks());
    redrawGently();
    return;
  }
  // Signing in reaches every open tab; only the one being looked at should ask.
  if (readKey(JOINED_KEY) !== next.id) await pageShowing();
  const isNew = readKey(JOINED_KEY) !== next.id;
  if (isNew && !(await mayJoin(next.email))) {
    await cloud.signOut().catch(() => {});
    toast("You're not logged in. Nothing on this device was changed.");
    if (currentRoute().name === "reset-password") replaceWith("#/login");
    else render();
    return;
  }
  const kept = isNew ? null : await loadAgreed();
  const usable = kept?.userId === next.id && String(kept.revision) === readKey(REVISION_KEY) && readableAtStart;
  agreed = usable ? kept : null;
  user = next;
  state = { kind: "saving" };
  writeKey(JOINED_KEY, next.id);
  setAccountLinks(accountLinks());
  redrawGently();
  leaveLoginPage();
  await syncNow();
  if (isNew)
    toast(
      syncState().kind === "saved"
        ? "You're logged in. Your recipes are saved to your account."
        : "You're logged in. Your recipes will be saved to your account soon.",
    );
}

function forgetAccount(): void {
  user = null;
  agreed = null;
  for (const key of [JOINED_KEY, REVISION_KEY, CHANGED_KEY]) writeKey(key, null);
  void forgetAgreed();
  setAccountLinks(accountLinks());
}

/** Signs out and clears this device, once everything is safely in the account. */
export async function leaveAccount(): Promise<void> {
  if (!user) return;
  const sure = await confirmAction({
    title: "Log out on this device?",
    text: "Your recipes and everything else stay in your account, and are removed from this device. Log in again to get them back.",
    confirmLabel: "Log out",
    safe: true,
  });
  if (!sure) return;
  await syncNow();
  if (state.kind !== "saved") {
    const anyway = await confirmAction({
      title: "Log out without saving?",
      text: "Your latest changes haven't reached your account. If you log out now, they are lost.",
      confirmLabel: "Log out and lose them",
    });
    if (!anyway) return;
  }
  leaving = true;
  try {
    await cloud.signOut();
    forgetAccount();
    adopt(emptyData());
    await replaceAllPhotos(new Map());
    toast("Logged out. Your recipes are safe in your account.");
  } catch (error) {
    toast(error instanceof cloud.AccountError ? error.message : "Couldn't log out. Try again.");
  } finally {
    leaving = false;
    render();
  }
}

/** Deletes the account for good, after asking. What is on this device stays. */
export async function removeAccount(): Promise<void> {
  if (!user) return;
  const sure = await confirmAction({
    title: "Delete your account?",
    text: `This deletes the account ${user.email} and everything saved in it, for good. It can't be undone. What's on this device stays here.`,
    confirmLabel: "Delete my account",
  });
  if (!sure || !user) return;
  leaving = true;
  toast("Deleting your account…");
  try {
    await running;
    await cloud.deleteAccount(user.id);
    forgetAccount();
    toast("Your account was deleted. What's on this device is still here.");
  } catch (error) {
    toast(error instanceof cloud.AccountError ? error.message : "Couldn't delete your account. Try again.");
  } finally {
    leaving = false;
    render();
  }
}

/** Google sends people back to Simmer's first screen. If it didn't work, they go to the log in page and hear why. */
function backFromGoogle(): void {
  if (!new URLSearchParams(location.search).has("error")) return;
  history.replaceState(null, "", location.pathname);
  toast("Google login didn't finish. Try again, or use your email and a password.");
  goTo("#/login");
}

let watching = false;

async function watch(): Promise<void> {
  if (watching) return;
  watching = true;
  try {
    let turn = Promise.resolve();
    // One at a time, so a quick sign-in and sign-out can't overlap.
    await cloud.watchUser((next) => {
      turn = turn.then(() => changeUser(next));
    });
  } catch {
    watching = false; // Supabase's code couldn't be downloaded: tried again when the internet is back
  }
}

/** Called once by main.ts, after the first screen is drawn. */
export async function startAccount(): Promise<void> {
  if (!cloud.accountsAvailable()) return;
  setAccountLinks(accountLinks());
  setChangeListener(noteChange);
  document.addEventListener("visibilitychange", () => {
    // Looking at Simmer again fetches what other devices saved; leaving it sends what is still waiting.
    if (document.visibilityState === "visible" || timer !== undefined) void syncNow();
  });
  window.addEventListener("online", () => void watch().then(syncNow));
  redrawGently();
  backFromGoogle();
  await watch();
}

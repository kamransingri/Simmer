/**
 * Accounts and the data saved in them, kept by Supabase. This is the only file that talks to Supabase, so moving
 * to another service later means rewriting this one. What each person may reach is decided by the rules in
 * supabase/setup.sql, not here: the key below is public and opens nothing on its own.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

const PROJECT_URL: string = import.meta.env.VITE_SUPABASE_URL ?? "";
const PUBLIC_KEY: string = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
const PHOTO_BUCKET = "photos";

/** False on a copy of Simmer with no Supabase project set up: it then works without accounts, as before. */
export const accountsAvailable = (): boolean => Boolean(PROJECT_URL && PUBLIC_KEY);

export interface AccountUser {
  id: string;
  email: string;
}

/** What an account holds. Photos are a list of recipe ids, each with the fingerprint its picture is filed under. */
export interface CloudBox {
  data: unknown;
  photos: Record<string, string>;
  revision: number;
  savedAt: string;
}

/** The signed-in person's saved data. */
export interface Cloud {
  /** The account's data; "unchanged" when it is still at `knownRevision`; null when nothing was saved yet. */
  load(knownRevision: number | null): Promise<CloudBox | "unchanged" | null>;
  /** Saves over `expectedRevision` (null for the first save). Null when another device saved first. */
  save(expectedRevision: number | null, data: unknown, photos: Record<string, string>): Promise<number | null>;
  /** False when the picture itself was refused, so trying again would not help. */
  uploadPhoto(fingerprint: string, photo: Blob): Promise<boolean>;
  /** Null when the account no longer has the picture. */
  downloadPhoto(fingerprint: string): Promise<Blob | null>;
  deletePhotos(fingerprints: string[]): Promise<void>;
}

/** A problem worded so it can be shown to the person as it is. */
export class AccountError extends Error {
  /** Set when the only thing missing is the code that was emailed. */
  needsCode = false;
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: "That email and password don't match. Check them, or reset your password.",
  email_not_confirmed: "That email isn't confirmed yet. Enter the code we emailed you.",
  user_already_exists: "There's already an account with that email. Sign in instead.",
  email_exists: "There's already an account with that email. Sign in instead.",
  email_address_invalid: "That email address doesn't look right. Check it and try again.",
  email_address_not_authorized: "Simmer can't send email to that address yet. Try again later.",
  weak_password: "That password is too easy to guess. Try a longer one.",
  same_password: "That's already your password. Choose a different one, or go back and sign in.",
  otp_expired: "That code is wrong or has expired. Check it, or send a new one.",
  over_email_send_rate_limit: "Too many emails were sent just now. Wait a few minutes and try again.",
  over_request_rate_limit: "Too many tries just now. Wait a few minutes and try again.",
};

function accountError(error: { code?: string; status?: number }): AccountError {
  const known = MESSAGES[error.code ?? ""];
  if (known) {
    const problem = new AccountError(known);
    problem.needsCode = error.code === "email_not_confirmed";
    return problem;
  }
  return new AccountError(
    error.status
      ? "Something went wrong with accounts. Try again in a few minutes."
      : "Couldn't reach your account. Check your internet connection and try again.",
  );
}

let client: Promise<SupabaseClient> | null = null;

/** Supabase's own code is downloaded only when accounts are set up, and after the first screen has been drawn. */
function supabase(): Promise<SupabaseClient> {
  client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(PROJECT_URL, PUBLIC_KEY, { auth: { flowType: "pkce" } }),
  );
  return client;
}

/** Tells `onUser` who is signed in, now and whenever that changes. */
export async function watchUser(onUser: (user: AccountUser | null) => void): Promise<void> {
  const { auth } = await supabase();
  auth.onAuthStateChange((_event, session) => {
    const user = session ? { id: session.user.id, email: session.user.email ?? "" } : null;
    // Supabase waits for this function to finish, so anything that calls it again must start afterwards.
    setTimeout(() => onUser(user), 0);
  });
}

/** Makes an account. True when it still has to be confirmed with the emailed code. */
export async function signUp(email: string, password: string): Promise<boolean> {
  const { data, error } = await (await supabase()).auth.signUp({ email, password });
  if (error) throw accountError(error);
  return !data.session;
}

export async function confirmEmail(email: string, code: string): Promise<void> {
  const { error } = await (await supabase()).auth.verifyOtp({ email, token: code, type: "signup" });
  if (error) throw accountError(error);
}

export async function resendCode(email: string): Promise<void> {
  const { error } = await (await supabase()).auth.resend({ email, type: "signup" });
  if (error) throw accountError(error);
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await (await supabase()).auth.signInWithPassword({ email, password });
  if (error) throw accountError(error);
}

/** Leaves for Google's sign-in page, which comes back to Simmer. */
export async function signInWithGoogle(): Promise<void> {
  const { error } = await (await supabase()).auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: location.origin + location.pathname },
  });
  if (error) throw accountError(error);
}

export async function sendPasswordCode(email: string): Promise<void> {
  const { error } = await (await supabase()).auth.resetPasswordForEmail(email);
  if (error) throw accountError(error);
}

/** Checks the emailed code, which also signs the person in. The new password is set separately. */
export async function checkPasswordCode(email: string, code: string): Promise<void> {
  const { error } = await (await supabase()).auth.verifyOtp({ email, token: code, type: "recovery" });
  if (error) throw accountError(error);
}

export async function setPassword(password: string): Promise<void> {
  const { error } = await (await supabase()).auth.updateUser({ password });
  if (error) throw accountError(error);
}

/** Signs out on this device only. */
export async function signOut(): Promise<void> {
  const { error } = await (await supabase()).auth.signOut({ scope: "local" });
  if (error) throw accountError(error);
}

/** Deletes the account and everything saved in it, for good. */
export async function deleteAccount(userId: string): Promise<void> {
  const connection = await supabase();
  const bucket = connection.storage.from(PHOTO_BUCKET);
  // Photos first: Supabase refuses to delete a person who still owns files. They are listed 100 at a time.
  for (;;) {
    const { data, error } = await bucket.list(userId, { limit: 100 });
    if (error) throw accountError(error);
    if (!data.length) break;
    const removed = await bucket.remove(data.map((file) => `${userId}/${file.name}`));
    if (removed.error) throw accountError(removed.error);
    // Nothing removed would mean asking for the same files for ever.
    if (!removed.data.length) throw accountError({ status: 500 });
  }
  const { error } = await connection.rpc("delete_my_account");
  if (error) throw accountError({ code: error.code, status: 500 });
  await signOut().catch(() => {
    // The account is gone, so there may be nothing left to sign out of.
  });
}

const DUPLICATE_ROW = "23505";

export function cloudFor(userId: string): Cloud {
  const bucket = async () => (await supabase()).storage.from(PHOTO_BUCKET);
  const path = (fingerprint: string) => `${userId}/${fingerprint}`;
  return {
    async load(knownRevision) {
      const boxes = (await supabase()).from("boxes");
      if (knownRevision !== null) {
        const { data, error } = await boxes.select("revision").eq("user_id", userId).maybeSingle();
        if (error) throw error;
        if (data?.revision === knownRevision) return "unchanged";
        if (!data) return null;
      }
      const { data, error } = await (await supabase())
        .from("boxes")
        .select("data, photos, revision, saved_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data && { data: data.data, photos: data.photos, revision: data.revision, savedAt: data.saved_at };
    },

    async save(expectedRevision, data, photos) {
      const boxes = (await supabase()).from("boxes");
      if (expectedRevision === null) {
        const { data: saved, error } = await boxes
          .insert({ user_id: userId, data, photos })
          .select("revision")
          .single();
        if (error?.code === DUPLICATE_ROW) return null;
        if (error) throw error;
        return saved.revision;
      }
      const { data: saved, error } = await boxes
        .update({ data, photos })
        .eq("user_id", userId)
        .eq("revision", expectedRevision)
        .select("revision")
        .maybeSingle();
      if (error) throw error;
      return saved?.revision ?? null;
    },

    async uploadPhoto(fingerprint, photo) {
      const { error } = await (await bucket()).upload(path(fingerprint), photo, { contentType: photo.type });
      if (!error) return true;
      const status = Number((error as { statusCode?: string }).statusCode);
      if (status === 409) return true; // already there
      if (status === 413 || status === 415) return false;
      throw error;
    },

    async downloadPhoto(fingerprint) {
      const { data, error } = await (await bucket()).download(path(fingerprint));
      if (!error) return data;
      const { status, statusCode } = error as { status?: number; statusCode?: string };
      if (status === 404 || statusCode === "404" || status === 400) return null;
      throw error;
    },

    async deletePhotos(fingerprints) {
      if (fingerprints.length) await (await bucket()).remove(fingerprints.map(path));
    },
  };
}

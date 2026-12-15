/**
 * Polite requests to Wikimedia's free MediaWiki APIs (Wikibooks, Wikipedia, Commons). Only the update scripts use
 * this; the app itself reads the saved results.
 *
 * Wikimedia limits clients that do not identify themselves with contact details to 10 requests a minute, asks for
 * one request at a time, and asks clients to wait as long as `Retry-After` says after a 429. This stays under all
 * three.
 */

const MAX_ATTEMPTS = 6;
/** Seven seconds between requests is under 9 a minute, below the limit of 10. */
export const PAUSE_BETWEEN_REQUESTS_MS = 7000;
const FALLBACK_WAIT_MS = 5000;
/** About ten minutes of waiting in all, which covers a laptop that slept or a Wi-Fi network that was changed. */
const MAX_LOST_CONNECTIONS = 12;
const MAX_CONNECTION_WAIT_MS = 60_000;

export const USER_AGENT =
  "SimmerRecipeBox/0.1 (CS 124 class project, University of Illinois; one-time download, one request at a time)";

export type FetchFn = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }>;
export type SleepFn = (milliseconds: number) => Promise<void>;

export const realSleep: SleepFn = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
export const realFetch = fetch as unknown as FetchFn;

/** How long the server asked us to wait, or a growing wait when it did not say. */
function waitAfterRefusal(retryAfter: string | null, attempt: number): number {
  const seconds = Number(retryAfter);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 + 1000 : FALLBACK_WAIT_MS * 2 ** (attempt - 1);
}

/** One API request, repeated after the wait the server asks for when it says it is busy. */
export async function getJson<Body extends { error?: { code?: string } }>(
  api: string,
  parameters: Record<string, string>,
  fetchFn: FetchFn,
  sleep: SleepFn,
): Promise<Body> {
  const query = new URLSearchParams({ format: "json", formatversion: "2", maxlag: "5", ...parameters });
  let lostConnections = 0;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let response: Awaited<ReturnType<FetchFn>>;
    try {
      response = await fetchFn(`${api}?${query}`, { headers: { "User-Agent": USER_AGENT } });
    } catch (error) {
      // The internet dropped for a moment (Wi-Fi changed, the computer slept): wait and try this request again.
      lostConnections += 1;
      if (lostConnections > MAX_LOST_CONNECTIONS) {
        throw new Error(
          `Couldn't reach Wikimedia (${error instanceof Error ? error.message : "no connection"}). Run the update again when the connection is back; it picks up where it stopped.`,
        );
      }
      await sleep(Math.min(FALLBACK_WAIT_MS * 2 ** (lostConnections - 1), MAX_CONNECTION_WAIT_MS));
      attempt -= 1; // a lost connection says nothing about whether the server is busy
      continue;
    }
    if (response.ok) {
      const body = (await response.json()) as Body;
      if (body.error?.code !== "maxlag") {
        if (body.error) throw new Error(`Wikimedia API error: ${body.error.code}`);
        return body;
      }
    } else if (response.status !== 429 && response.status < 500) {
      throw new Error(`Wikimedia API answered ${response.status}`);
    }
    if (attempt < MAX_ATTEMPTS) await sleep(waitAfterRefusal(response.headers.get("retry-after"), attempt));
  }
  throw new Error("Wikimedia API stayed busy; run the update again later (it picks up where it stopped).");
}

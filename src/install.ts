/**
 * Putting Simmer on the phone's home screen. On the live site this registers sw.js, which keeps the app on the phone
 * so it opens fast. It also works out how the person can install it: already installed (opened from the home
 * screen), a one-tap Install button (Android and Chrome offer one), the Share steps (iPhone and iPad), or neither.
 */
import { render } from "./app";

/** The install offer Chrome gives a page, held until the person presses Install. */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallWay = "installed" | "button" | "iphone" | "other";

let offer: InstallPrompt | null = null;

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault(); // shown from the Me screen's own button instead of the browser's banner
  offer = event as InstallPrompt;
  render();
});
window.addEventListener("appinstalled", () => {
  offer = null;
  render();
});

function openedFromHomeScreen(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** How this person can put Simmer on their home screen, if they can. */
export function installWay(): InstallWay {
  if (openedFromHomeScreen()) return "installed";
  if (offer) return "button";
  const apple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  return apple ? "iphone" : "other";
}

/** Opens Chrome's install box; afterwards the offer is used up either way. */
export async function installApp(): Promise<boolean> {
  if (!offer) return false;
  const current = offer;
  offer = null;
  await current.prompt();
  const { outcome } = await current.userChoice;
  render();
  return outcome === "accepted";
}

// Only on the published site: in development a kept copy would hide changes being made.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => undefined); // without it the app still works, just online
  });
}

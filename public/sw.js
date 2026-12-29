// Keeps Simmer on the phone after the first visit, so it opens quickly from the home screen and still works with
// a weak or no signal. Pages are fetched fresh whenever there is a signal, so a newly published version shows up
// at once; the app's code and pictures (whose names change with each version) are reused from the phone; the
// recipe and nutrition data are shown from the phone at once and refreshed in the background.
const CACHE = "simmer-v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

async function freshFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    return (await cache.match(request)) ?? (await cache.match("./")) ?? Response.error();
  }
}

/**
 * True for a web page. While a new version is being published, a host can answer a request for its code with the main
 * page; kept as code, that would leave Simmer blank on this device.
 */
const isWebPage = (response) => (response.headers.get("content-type") ?? "").includes("text/html");

async function keptFirst(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(request);
  if (kept && !isWebPage(kept)) return kept;
  const response = await fetch(request);
  if (response.ok && !isWebPage(response)) cache.put(request, response.clone());
  return response;
}

async function keptThenRefresh(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(request);
  const refreshed = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => kept ?? Response.error());
  return kept ?? refreshed;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Only this site's own files; recipe photos and TheMealDB are left to the browser as before.
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(freshFirst(request));
  else if (url.pathname.includes("/assets/") || url.pathname.includes("/icons/")) event.respondWith(keptFirst(request));
  else if (url.pathname.endsWith(".json")) event.respondWith(keptThenRefresh(request));
});

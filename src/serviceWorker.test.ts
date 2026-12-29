import { beforeEach, describe, expect, it } from "vitest";
import workerCode from "../public/sw.js?raw";

const CODE_URL = "https://simmer.test/assets/index-abc.js";

/** What the device has kept, by address. */
const kept = new Map<string, Response>();
let online: () => Response;

/** Runs public/sw.js with a pretend device and internet, and returns what it answers for the app's code. */
async function askForCode(): Promise<string> {
  const listeners = new Map<string, (event: unknown) => void>();
  const self = {
    location: { origin: "https://simmer.test" },
    addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
  };
  const cache = {
    match: async (request: Request) => kept.get(request.url)?.clone(),
    put: async (request: Request, response: Response) => void kept.set(request.url, response),
  };
  new Function("self", "caches", "fetch", workerCode)(self, { open: async () => cache }, async () => online());
  let answer: Promise<Response> | undefined;
  listeners.get("fetch")?.({
    request: new Request(CODE_URL),
    respondWith: (response: Promise<Response>) => {
      answer = response;
    },
  });
  return (await answer)?.text() ?? "no answer";
}

const code = () => new Response("the app", { headers: { "content-type": "application/javascript" } });
const mainPage = () => new Response("<!doctype html>", { headers: { "content-type": "text/html; charset=utf-8" } });

beforeEach(() => kept.clear());

describe("What the device keeps of the app's code", () => {
  it("keeps the code, so Simmer opens without the internet", async () => {
    online = code;
    await askForCode();
    online = () => {
      throw new TypeError("Failed to fetch");
    };
    expect(await askForCode()).toBe("the app");
  });

  it("does not keep a web page sent in place of the code while a new version is being published", async () => {
    online = mainPage;
    await askForCode();
    expect(kept.size).toBe(0);
    online = code;
    expect(await askForCode()).toBe("the app");
  });

  it("replaces a web page an earlier version kept as code", async () => {
    kept.set(CODE_URL, mainPage());
    online = code;
    expect(await askForCode()).toBe("the app");
    expect(await kept.get(CODE_URL)?.clone().text()).toBe("the app");
  });
});

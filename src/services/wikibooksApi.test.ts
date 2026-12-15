import { describe, expect, it } from "vitest";
import { fetchPageTexts, listRecipePages, USER_AGENT } from "./wikibooksApi";

interface FakeResponse {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}

const reply = (body: unknown, status = 200, headers: Record<string, string> = {}): FakeResponse => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name) => headers[name.toLowerCase()] ?? null },
  json: async () => body,
});

/** A pretend Wikibooks that answers with the given replies in order and remembers what it was asked. */
function fakeServer(replies: FakeResponse[]) {
  const requests: { url: URL; userAgent: string | undefined }[] = [];
  const waits: number[] = [];
  return {
    requests,
    waits,
    fetchFn: async (url: string, init: { headers: Record<string, string> }) => {
      requests.push({ url: new URL(url), userAgent: init.headers["User-Agent"] });
      const next = replies.shift();
      if (!next) throw new Error("the fake server ran out of replies");
      return next;
    },
    sleep: async (milliseconds: number) => {
      waits.push(milliseconds);
    },
  };
}

describe("listRecipePages", () => {
  it("collects every page of the category by following the continue marker", async () => {
    const server = fakeServer([
      reply({
        query: { categorymembers: [{ pageid: 1, title: "Cookbook:A" }] },
        continue: { cmcontinue: "next-page" },
      }),
      reply({ query: { categorymembers: [{ pageid: 2, title: "Cookbook:B" }] } }),
    ]);
    const pages = await listRecipePages(server.fetchFn, server.sleep);
    expect(pages).toEqual([
      { pageId: 1, title: "Cookbook:A" },
      { pageId: 2, title: "Cookbook:B" },
    ]);
    expect(server.requests[1]?.url.searchParams.get("cmcontinue")).toBe("next-page");
    expect(server.requests[0]?.url.searchParams.get("cmtitle")).toBe("Category:Recipes");
  });

  it("introduces itself with a User-Agent and asks the servers to say when they are busy", async () => {
    const server = fakeServer([reply({ query: { categorymembers: [] } })]);
    await listRecipePages(server.fetchFn, server.sleep);
    expect(server.requests[0]?.userAgent).toBe(USER_AGENT);
    expect(server.requests[0]?.url.searchParams.get("maxlag")).toBe("5");
  });
});

describe("fetchPageTexts", () => {
  const page = (id: number) => ({
    pageid: id,
    title: `Cookbook:Page ${id}`,
    revisions: [{ slots: { main: { content: `text ${id}` } } }],
  });

  it("asks for 50 pages at a time, one request after another with a pause between", async () => {
    const ids = Array.from({ length: 120 }, (_, index) => index + 1);
    const server = fakeServer([
      reply({ query: { pages: ids.slice(0, 50).map(page) } }),
      reply({ query: { pages: ids.slice(50, 100).map(page) } }),
      reply({ query: { pages: ids.slice(100).map(page) } }),
    ]);
    const progress: number[] = [];
    let received = 0;
    await fetchPageTexts(
      ids,
      (pages, done) => {
        received += pages.length;
        progress.push(done);
      },
      server.fetchFn,
      server.sleep,
    );
    expect(received).toBe(120);
    expect(progress).toEqual([50, 100, 120]);
    expect(server.requests.map((request) => request.url.searchParams.get("pageids")?.split("|").length)).toEqual([
      50, 50, 20,
    ]);
    expect(server.waits).toHaveLength(2);
  });

  it("skips pages that no longer exist", async () => {
    const server = fakeServer([reply({ query: { pages: [page(1), { pageid: 2, title: "Cookbook:Gone" }] } })]);
    let titles: string[] = [];
    await fetchPageTexts([1, 2], (pages) => (titles = pages.map((p) => p.title)), server.fetchFn, server.sleep);
    expect(titles).toEqual(["Cookbook:Page 1"]);
  });

  it("waits as long as the server asks after a 429, then carries on", async () => {
    const server = fakeServer([reply({}, 429, { "retry-after": "13" }), reply({ query: { pages: [page(1)] } })]);
    let received = 0;
    await fetchPageTexts([1], (pages) => (received += pages.length), server.fetchFn, server.sleep);
    expect(received).toBe(1);
    expect(server.waits).toEqual([14000]);
  });

  it("waits and tries again when the internet drops for a moment, and gives up with a clear message if it stays down", async () => {
    const waits: number[] = [];
    let calls = 0;
    const flaky = async () => {
      calls += 1;
      if (calls <= 2) throw new TypeError("fetch failed");
      return reply({ query: { pages: [page(1)] } });
    };
    let received = 0;
    await fetchPageTexts(
      [1],
      (pages) => (received += pages.length),
      flaky,
      async (ms) => void waits.push(ms),
    );
    expect(received).toBe(1);
    expect(waits).toEqual([5000, 10000]);

    const down = async () => {
      throw new TypeError("fetch failed");
    };
    await expect(
      fetchPageTexts(
        [1],
        () => {},
        down,
        async () => {},
      ),
    ).rejects.toThrow(/Couldn't reach Wikimedia/);
  });

  it("waits and tries again when the servers report they are lagging", async () => {
    const server = fakeServer([reply({ error: { code: "maxlag" } }), reply({ query: { pages: [page(1)] } })]);
    let received = 0;
    await fetchPageTexts([1], (pages) => (received += pages.length), server.fetchFn, server.sleep);
    expect(received).toBe(1);
    expect(server.waits).toHaveLength(1);
  });

  it("gives up with a clear message if the server stays busy, and on errors that waiting will not fix", async () => {
    const busy = fakeServer(Array.from({ length: 6 }, () => reply({}, 429)));
    await expect(fetchPageTexts([1], () => {}, busy.fetchFn, busy.sleep)).rejects.toThrow(/stayed busy/);
    const refused = fakeServer([reply({}, 403)]);
    await expect(fetchPageTexts([1], () => {}, refused.fetchFn, refused.sleep)).rejects.toThrow(/403/);
  });
});

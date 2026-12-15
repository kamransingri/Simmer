import { describe, expect, it } from "vitest";
import { type ArticleInfo, lookUpArticles, lookUpPhotos } from "./wikimediaImages";

const reply = (body: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });

/** A pretend Wikipedia or Commons that answers with the given replies in order and remembers the questions. */
function fakeServer(replies: unknown[]) {
  const asked: URL[] = [];
  return {
    asked,
    fetchFn: async (url: string) => {
      asked.push(new URL(url));
      return reply(replies.shift() ?? {});
    },
    sleep: async () => {},
  };
}

describe("lookUpArticles", () => {
  it("follows a redirect to the article, and tells food articles from other ones", async () => {
    const server = fakeServer([
      {
        query: {
          normalized: [{ from: "jollof rice", to: "Jollof rice" }],
          redirects: [{ from: "Rum balls", to: "Rum ball" }],
          pages: [
            {
              title: "Jollof rice",
              pageimage: "Jollof_Rice_with_Stew.jpg",
              categories: [{ title: "Category:Rice dishes" }],
            },
            { title: "Rum ball", pageimage: "Rum_ball_cookies.jpg", categories: [{ title: "Category:Cookies" }] },
            { title: "Vanilla Fudge", pageimage: "Band.jpg", categories: [{ title: "Category:Atco Records artists" }] },
            { title: "Nothing here", missing: true },
            { title: "Mix", categories: [{ title: "Category:Food" }], pageprops: { disambiguation: "" } },
          ],
        },
      },
    ]);
    const results = new Map<string, ArticleInfo>();
    await lookUpArticles(
      ["jollof rice", "Rum balls", "Vanilla Fudge", "Nothing here", "Mix"],
      (found) => {
        for (const [title, info] of found) results.set(title, info);
      },
      server.fetchFn,
      server.sleep,
    );
    expect(results.get("jollof rice")).toEqual({
      title: "Jollof rice",
      pictureFile: "Jollof_Rice_with_Stew.jpg",
      isFood: true,
      isDisambiguation: false,
    });
    expect(results.get("Rum balls")?.title).toBe("Rum ball");
    expect(results.get("Vanilla Fudge")?.isFood).toBe(false);
    expect(results.get("Nothing here")).toEqual({
      title: null,
      pictureFile: null,
      isFood: false,
      isDisambiguation: false,
    });
    expect(results.get("Mix")?.isDisambiguation).toBe(true);
    expect(server.asked[0]?.searchParams.get("titles")).toBe("jollof rice|Rum balls|Vanilla Fudge|Nothing here|Mix");
  });

  it("collects a long list of categories that arrives in several parts", async () => {
    const server = fakeServer([
      {
        continue: { clcontinue: "next" },
        query: {
          pages: [{ title: "Asida", pageimage: "Asida.jpg", categories: [{ title: "Category:Pages with errors" }] }],
        },
      },
      { query: { pages: [{ title: "Asida", categories: [{ title: "Category:Sudanese cuisine" }] }] } },
    ]);
    let info: ArticleInfo | undefined;
    await lookUpArticles(["Asida"], (found) => (info = found.get("Asida")), server.fetchFn, server.sleep);
    expect(info?.isFood).toBe(true);
    expect(info?.pictureFile).toBe("Asida.jpg");
    expect(server.asked[1]?.searchParams.get("clcontinue")).toBe("next");
  });
});

describe("lookUpPhotos", () => {
  it("keeps only free photos that name their author and license", async () => {
    const info = (license: string, artist: string, mime = "image/jpeg") => ({
      mime,
      width: 1600,
      height: 1200,
      extmetadata: { LicenseShortName: { value: license }, Artist: { value: artist } },
    });
    const server = fakeServer([
      {
        query: {
          redirects: [{ from: "File:Old name.jpg", to: "File:New name.jpg" }],
          pages: [
            { title: "File:Good.jpg", imageinfo: [info("CC BY-SA 4.0", '<a href="x">Jane</a>')] },
            { title: "File:New name.jpg", imageinfo: [info("CC0", "")] },
            { title: "File:Logo.svg", imageinfo: [info("CC BY 4.0", "Bob", "image/svg+xml")] },
            { title: "File:Paid.jpg", imageinfo: [info("Fair use", "Bob")] },
            { title: "File:Gone.jpg", missing: true },
          ],
        },
      },
    ]);
    let results = new Map<string, unknown>();
    await lookUpPhotos(
      ["Good.jpg", "Old name.jpg", "Logo.svg", "Paid.jpg", "Gone.jpg"],
      (found) => (results = found),
      server.fetchFn,
      server.sleep,
    );
    expect(results.get("Good.jpg")).toEqual({ file: "Good.jpg", by: "Jane", license: "CC BY-SA 4.0", width: 1600 });
    expect(results.get("Old name.jpg")).toEqual({
      file: "New name.jpg",
      by: "Unknown author",
      license: "CC0",
      width: 1600,
    });
    expect(results.get("Logo.svg")).toBeNull();
    expect(results.get("Paid.jpg")).toBeNull();
    expect(results.get("Gone.jpg")).toBeNull();
    expect(server.asked[0]?.searchParams.get("titles")).toContain("File:Good.jpg|File:Old name.jpg");
  });
});

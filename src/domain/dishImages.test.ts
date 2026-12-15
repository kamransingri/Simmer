import { describe, expect, it } from "vitest";
import {
  acceptedPhoto,
  articleFitsRecipe,
  candidateArticleTitles,
  commonsPageUrl,
  commonsPictureUrl,
  imageFileFromWikitext,
  isFoodArticle,
  isUsableArticleTitle,
  photoCaption,
  plainTextFromHtml,
} from "./dishImages";

describe("imageFileFromWikitext", () => {
  it("reads the photo named in the summary box or in a file link", () => {
    expect(imageFileFromWikitext("{{recipesummary|category=Bread|image=Banana_bread.jpg}}")).toBe("Banana bread.jpg");
    expect(imageFileFromWikitext("{{recipesummary\n| Image = File:Afghan bread.jpg\n}}")).toBe("Afghan bread.jpg");
    expect(imageFileFromWikitext("Intro [[File:Agedashi.jpg|thumb|Agedashi tofu]] text")).toBe("Agedashi.jpg");
    expect(imageFileFromWikitext("[[Image:Chicken Adobo.jpg|right]]")).toBe("Chicken Adobo.jpg");
  });

  it("reads a summary box that holds a whole link instead of a plain file name", () => {
    expect(imageFileFromWikitext("{{recipesummary\n| Image = [[Image:Chicken Adobo.jpg|thumb|Adobo]]\n}}")).toBe(
      "Chicken Adobo.jpg",
    );
    expect(imageFileFromWikitext("{{recipesummary|image=[[File:Nice_Cup_of_Tea.jpg]]}}")).toBe("Nice Cup of Tea.jpg");
  });

  it("skips pictures that are not photos of food", () => {
    expect(imageFileFromWikitext("[[File:Wikibooks-logo.png]] [[File:Flag of Italy.png]]")).toBeNull();
    expect(imageFileFromWikitext("[[File:Diagram.svg]]")).toBeNull();
    expect(imageFileFromWikitext("[[File:Flag of Peru.png]] then [[File:Ceviche.jpg]]")).toBe("Ceviche.jpg");
  });

  it("finds nothing on a page with no picture", () => {
    expect(imageFileFromWikitext("{{recipesummary|category=Soup|image=}}\n== Ingredients ==")).toBeNull();
  });
});

describe("candidateArticleTitles", () => {
  it("tries the whole title first, in the forms Wikipedia uses", () => {
    expect(candidateArticleTitles("Jollof Rice")).toEqual(["Jollof rice", "Jollof Rice"]);
    expect(candidateArticleTitles("Coq au Vin III")).toEqual(["Coq au vin", "Coq au Vin"]);
  });

  it("also tries the singular, since articles are usually titled that way", () => {
    expect(candidateArticleTitles("Rum Balls")).toEqual(["Rum balls", "Rum Balls", "Rum ball", "Rum Ball"]);
  });

  it("falls back to the last words of a longer title, but never to a single word of it", () => {
    const titles = candidateArticleTitles("Native Jollof Rice");
    expect(titles).toContain("Jollof rice");
    expect(candidateArticleTitles("Steak and Mushrooms")).not.toContain("Mushrooms");
    expect(candidateArticleTitles("Steak and Mushrooms")).not.toContain("Mushroom");
  });

  it("uses only the part before 'with' or 'and' for a dish served with something, never what goes with it", () => {
    const titles = candidateArticleTitles("Brown Rice with Ground Turkey");
    expect(titles).toContain("Brown rice");
    expect(titles).not.toContain("Ground turkey");
    expect(candidateArticleTitles("Apple with Mustard and Goat Cheese")).not.toContain("Goat cheese");
    expect(candidateArticleTitles("Spaghetti and Meatballs")[0]).toBe("Spaghetti and meatballs");
  });

  it("drops brackets, numerals and the word recipe", () => {
    expect(candidateArticleTitles("Asida (Sudanese Porridge)")[0]).toBe("Asida");
    expect(candidateArticleTitles("Vanilla Fudge I")[0]).toBe("Vanilla fudge");
    expect(candidateArticleTitles("Pancake Recipe")[0]).toBe("Pancake");
  });

  it("gives up on a very long title", () => {
    expect(candidateArticleTitles("A very long and winding title for a recipe that nobody would call")).toEqual([]);
  });
});

describe("isFoodArticle", () => {
  it("accepts articles about dishes, drinks and foods", () => {
    expect(isFoodArticle(["Category:Nigerian cuisine", "Category:Rice dishes"])).toBe(true);
    expect(isFoodArticle(["Category:Soft drinks"])).toBe(true);
    expect(isFoodArticle(["Category:Cookies", "Category:Chocolate-covered foods"])).toBe(true);
  });

  it("rejects an article that is about something else with the same name", () => {
    expect(isFoodArticle(["Category:American psychedelic rock music groups", "Category:Atco Records artists"])).toBe(
      false,
    );
    expect(isFoodArticle(["Category:Villages in Poland"])).toBe(false);
    expect(isFoodArticle([])).toBe(false);
  });
});

describe("isUsableArticleTitle", () => {
  it("rejects lists and plant or animal pages, which would not show the dish", () => {
    expect(isUsableArticleTitle("List of egg dishes")).toBe(false);
    expect(isUsableArticleTitle("Collard (plant)")).toBe(false);
    expect(isUsableArticleTitle("Jollof rice")).toBe(true);
    expect(isUsableArticleTitle("Brown Betty (dessert)")).toBe(true);
  });
});

describe("articleFitsRecipe", () => {
  it.each([
    ["Fried rice", "Barbecue Fried Rice"],
    ["Jollof rice", "Native Jollof Rice"],
    ["Pork chop", "Apple Glazed Pork Chops"],
    ["Taco", "Vegetarian Soft Tacos"],
    ["Cobbler (food)", "Easy Peach Cobbler"],
    ["Brown Betty (dessert)", "Apple Brown Betty"],
    ["Béchamel sauce", "Béchamel Sauce (Basic)"],
    ["Chicken as food", "Grilled Chicken"],
    ["Juk (Korean food)", "Euneo-juk (Korean Sweetfish Porridge)"],
    ["Brown rice", "Brown Rice with Ground Turkey"],
  ])("accepts %s for %s", (article, recipe) => {
    expect(articleFitsRecipe(article, recipe)).toBe(true);
  });

  it.each([
    ["S'more", "Smore (Eurasian Beef Stew)"],
    ["Fanta cake", "Cola Cake"],
    ["Oyster omelette", "Breaded Fried Oysters"],
    ["Wild rice", "Indian Rice"],
    ["Cheesecake", "Goat Cheese Cakes"],
    ["Cauliflower", "Cauliflower Rice"],
    ["Dried and salted cod", "Salt Cod and Potato Casserole"],
    ["Ground turkey", "Brown Rice with Ground Turkey"],
    ["Mexican rice", "Spanish Rice"],
    ["Brown Betty (dessert)", "Apple Pudding"],
  ])("rejects %s for %s, which is a different dish", (article, recipe) => {
    expect(articleFitsRecipe(article, recipe)).toBe(false);
  });
});

describe("acceptedPhoto", () => {
  const good = { mime: "image/jpeg", width: 1600, height: 1200, license: "CC BY-SA 4.0", authorHtml: "Jane Cook" };

  it("accepts a free photo and names its author and license", () => {
    expect(acceptedPhoto(good)).toEqual({ by: "Jane Cook", license: "CC BY-SA 4.0" });
  });

  it("reads the author out of the HTML Commons gives", () => {
    const html = '<a href="//commons.wikimedia.org/wiki/User:Jane" title="User:Jane">Jane &amp; Co</a>';
    expect(acceptedPhoto({ ...good, authorHtml: html })?.by).toBe("Jane & Co");
    expect(plainTextFromHtml("<b>a</b>  &lt;b&gt;")).toBe("a <b>");
    expect(
      acceptedPhoto({ ...good, authorHtml: 'User <a href="x">Paulscf</a> on <a href="y">en.wikipedia</a>' })?.by,
    ).toBe("Paulscf on en.wikipedia");
  });

  it("rejects small pictures, other file types and licenses that are not free", () => {
    expect(acceptedPhoto({ ...good, width: 300 })).toBeNull();
    expect(acceptedPhoto({ ...good, mime: "image/svg+xml" })).toBeNull();
    expect(acceptedPhoto({ ...good, license: "Fair use" })).toBeNull();
    expect(acceptedPhoto({ ...good, license: "Attribution-NonCommercial" })).toBeNull();
  });

  it("needs an author when the license asks for credit, but not for public domain", () => {
    expect(acceptedPhoto({ ...good, authorHtml: "" })).toBeNull();
    expect(acceptedPhoto({ ...good, license: "CC0", authorHtml: "" })).toEqual({
      by: "Unknown author",
      license: "CC0",
    });
    expect(acceptedPhoto({ ...good, license: "Public domain", authorHtml: "" })?.by).toBe("Unknown author");
  });

  it("shortens a very long author line", () => {
    const by = acceptedPhoto({ ...good, authorHtml: "x".repeat(200) })?.by ?? "";
    expect(by.length).toBeLessThanOrEqual(80);
    expect(by.endsWith("…")).toBe(true);
  });
});

describe("showing a photo", () => {
  const photo = { file: "Jollof Rice with Stew.jpg", by: "Jane", license: "CC BY 4.0", width: 2000 };

  it("asks Commons for the size that suits a card or a page, never bigger than the original", () => {
    expect(commonsPictureUrl(photo, "card")).toBe(
      "https://commons.wikimedia.org/wiki/Special:FilePath/Jollof_Rice_with_Stew.jpg?width=500",
    );
    expect(commonsPictureUrl(photo, "page")).toContain("?width=960");
    expect(commonsPictureUrl({ ...photo, width: 420 }, "page")).toContain("?width=420");
  });

  it("links to the file's page on Commons, with awkward characters made safe", () => {
    expect(commonsPageUrl("Pão de queijo (1).jpg")).toBe(
      "https://commons.wikimedia.org/wiki/File:P%C3%A3o_de_queijo_(1).jpg",
    );
  });

  it("says whose photo it is, and when it shows the dish rather than this exact recipe", () => {
    expect(photoCaption(photo)).toBe("Photo: Jane, CC BY 4.0, via Wikimedia Commons");
    expect(photoCaption({ ...photo, article: "Jollof rice" })).toBe(
      "Photo of Jollof rice: Jane, CC BY 4.0, via Wikimedia Commons",
    );
  });
});

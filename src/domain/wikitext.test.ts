import { describe, expect, it } from "vitest";
import { plainText, servingsFrom, wikitextToRecipe } from "./wikitext";

const bulletPage = `__NOTOC__
{{recipesummary|category=Chicken recipes|servings=2|time=30 minutes|difficulty=2}}
{{recipe}} | [[Cookbook:Cuisine of Italy|Italian Cuisine]]

'''Chicken parmigiana''' is a popular dish.

==Ingredients==
* 2 [[Cookbook:Chicken|chicken]] breasts
* 1 [[Cookbook:Teaspoon|teaspoon]] of [[Cookbook:Salt|salt]]
* ½ a teaspoon of dried [[Cookbook:Oregano|oregano]]
* ½ a [[Cookbook:Cup|cup]] of all-purpose [[Cookbook:Flour|flour]]
* ½ a cup of [[Cookbook:Canola Oil|canola oil]] (see below if you wish to use olive oil, or butter)

==Procedure==
#In a heavy [[Cookbook:Skillet|skillet]] (preferably cast iron), heat the oil on medium heat.
# Season the chicken breasts with salt.<ref>A footnote.</ref>
# Bake for '''12''' minutes.

[[Category:Recipes]]`;

const tablePage = `{{recipesummary
| Category = Bread recipes
| Servings =
| Time = 1 hour
}}
== Ingredients ==
{| class="wikitable"
!Ingredient
!Count
!Volume
<ref group="note">Weight conversions from USDA.</ref>
!Weight
|-
|[[Cookbook:Sugar|White sugar]]
|
|1 [[Cookbook:Cup|cup]]
|200 [[Cookbook:Gram|g]]
|-
|[[Cookbook:Banana|Bananas]] (the riper the better), mashed
|3 [[Cookbook:Each|ea]].
|
|243–456 g
|-
|Palm oil
|–
|–
|150 g
|-
|'''Total'''
|
|
|'''996 g'''
|}

== Procedure ==
# Mix everything.
# Bake.`;

describe("wikitextToRecipe with a bullet list of ingredients", () => {
  const recipe = wikitextToRecipe("Cookbook:Chicken Parmigiana", bulletPage);

  it("reads the title, servings and category", () => {
    expect(recipe?.title).toBe("Chicken Parmigiana");
    expect(recipe?.servings).toBe(2);
    expect(recipe?.category).toBe("Chicken");
  });

  it("turns each line into an amount, a unit and a clean name, whatever the wording around it", () => {
    expect(recipe?.ingredients.map(({ name, qty, unit }) => ({ name, qty, unit }))).toEqual([
      { name: "chicken breasts", qty: 2, unit: "" },
      { name: "salt", qty: 1, unit: "tsp" },
      { name: "dried oregano", qty: 0.5, unit: "tsp" },
      { name: "all-purpose flour", qty: 0.5, unit: "cup" },
      { name: "canola oil", qty: 0.5, unit: "cup" },
    ]);
  });

  it("moves bracketed asides into the note, keeping commas inside the brackets together", () => {
    expect(recipe?.ingredients[4]?.note).toBe("see below if you wish to use olive oil; or butter");
  });

  it("writes the steps as plain sentences with no wiki markup or footnotes", () => {
    expect(recipe?.steps).toEqual([
      "In a heavy skillet (preferably cast iron), heat the oil on medium heat.",
      "Season the chicken breasts with salt.",
      "Bake for 12 minutes.",
    ]);
  });
});

describe("wikitextToRecipe with a table of ingredients", () => {
  const recipe = wikitextToRecipe("Cookbook:Banana Bread I", tablePage);

  it("takes the amount from the Count, Volume or Weight column, whichever the row has", () => {
    expect(recipe?.ingredients.map(({ name, qty, unit }) => ({ name, qty, unit }))).toEqual([
      { name: "White sugar", qty: 1, unit: "cup" },
      { name: "Bananas", qty: 3, unit: "" },
      { name: "Palm oil", qty: 150, unit: "g" },
    ]);
  });

  it("ignores the totals row and dashes that mean 'no value'", () => {
    expect(recipe?.ingredients).toHaveLength(3);
  });

  it("keeps the note and says the servings are unknown when the page leaves them blank", () => {
    expect(recipe?.ingredients[1]?.note).toBe("the riper the better, mashed");
    expect(recipe?.servings).toBeNull();
    expect(recipe?.category).toBe("Bread");
  });
});

describe("ingredient lines", () => {
  const withIngredients = (lines: string[]) =>
    wikitextToRecipe(
      "Cookbook:Test",
      `==Ingredients==\n${lines.map((line) => `* ${line}`).join("\n")}\n==Procedure==\n# Cook it.`,
    );

  it("drops a decorative dash and a hedge word in front of an amount", () => {
    const recipe = withIngredients(["– 2 tbsp palm oil", "about 1 pound beef", "~3 tablespoons olive oil"]);
    expect(recipe?.ingredients.map(({ name, qty, unit }) => ({ name, qty, unit }))).toEqual([
      { name: "palm oil", qty: 2, unit: "tbsp" },
      { name: "beef", qty: 1, unit: "lb" },
      { name: "olive oil", qty: 3, unit: "tbsp" },
    ]);
  });

  it("reads fraction symbols, including in a range", () => {
    const recipe = withIngredients(["¼–1 cup whipping cream", "1½ cups milk", "&frac13; cup sugar"]);
    expect(recipe?.ingredients.map(({ qty, unit }) => ({ qty, unit }))).toEqual([
      { qty: 0.625, unit: "cup" },
      { qty: 1.5, unit: "cup" },
      { qty: 1 / 3, unit: "cup" },
    ]);
  });

  it("skips group names such as a bold line or a line ending in a colon", () => {
    const recipe = withIngredients(["'''For the sauce'''", "For the crust:", "2 cups flour"]);
    expect(recipe?.ingredients.map(({ name }) => name)).toEqual(["flour"]);
  });

  it("leaves the whole recipe out when an ingredient cannot be read, instead of showing it incomplete", () => {
    expect(withIngredients(["2 cups flour", "6 Tbsp"])).toBeNull();
    expect(withIngredients(["2 cups flour", "1-inch piece of ginger"])).toBeNull();
    expect(withIngredients(["2 cups flour", "pastry flour or 3 cups all-purpose flour"])).toBeNull();
  });
});

describe("categories", () => {
  const withCategory = (value: string) =>
    wikitextToRecipe(
      "Cookbook:Test",
      `{{recipesummary|category=${value}|servings=4}}\n==Ingredients==\n* 1 egg\n==Procedure==\n# Cook it.`,
    )?.category;

  it("writes every category as a short plain label", () => {
    expect(withCategory("Bread recipes")).toBe("Bread");
    expect(withCategory("Recipes for dessert")).toBe("Dessert");
    expect(withCategory("[[Cookbook:Soup|soup]]")).toBe("Soup");
  });

  it("leaves the category empty when the page put something else there", () => {
    expect(withCategory("Yield:5 pints (1 pound of cabbage fills 1 pint jar)")).toBe("");
    expect(withCategory("")).toBe("");
  });
});

describe("the summary box", () => {
  const page = (summary: string) =>
    wikitextToRecipe("Cookbook:Test", `${summary}\n==Ingredients==\n* 1 egg\n==Procedure==\n# Cook it.`);

  it("is read whether it is written {{Recipe summary}} or {{recipesummary}}", () => {
    const spaced = page("{{Recipe summary\n| Category = Soup recipes\n| Servings = 6\n| Difficulty = 2\n}}");
    expect(spaced?.servings).toBe(6);
    expect(spaced?.category).toBe("Soup");
    expect(page("{{Recipe_summary|Category=Salad recipes|Servings=2}}")?.servings).toBe(2);
  });

  it("does not let a picture's settings take the place of the category or servings", () => {
    const recipe = page("{{Recipe summary\n| Category = Cake recipes\n| Image = [[File:Cake.jpg|thumb|300px]]\n}}");
    expect(recipe?.category).toBe("Cake");
    expect(recipe?.servings).toBeNull();
  });

  it("still reads an unnamed category written before a named picture", () => {
    const recipe = page("{{recipesummary|Salad recipes|4|Image=[[File:Coleslaw.jpg|thumb|250px]]}}");
    expect(recipe?.category).toBe("Salad");
    expect(recipe?.servings).toBe(4);
  });
});

describe("cuisine, course and diet", () => {
  const page = (top: string, tags = "", body = "") =>
    wikitextToRecipe(
      "Cookbook:Test",
      `${top}\n${body}\n==Ingredients==\n* 1 egg\n==Procedure==\n# Cook it.\n${tags}`,
    ) as NonNullable<ReturnType<typeof wikitextToRecipe>>;

  it("takes the cuisine from a 'Cuisine of' link on the top line", () => {
    expect(wikitextToRecipe("Cookbook:Chicken Parmigiana", bulletPage)?.cuisine).toBe("Italian");
    expect(page("{{recipe}} | [[Cookbook:Cuisine of the United States|American recipes]]").cuisine).toBe("American");
    expect(page("{{recipe}} | [[Cookbook:Tex-Mex cuisine|Tex-Mex]]").cuisine).toBe("Tex-Mex");
  });

  it("takes the cuisine from a category only when it is written as one, so 'Turkey recipes' is not Turkish", () => {
    expect(page("{{recipe}}", "[[Category:Nigerian recipes]]").cuisine).toBe("Nigerian");
    expect(page("{{recipe}}", "[[Category:Turkey recipes]]").cuisine).toBeNull();
    expect(page("{{recipe}}", "[[Category:Chile recipes]]").cuisine).toBeNull();
  });

  it("ignores cuisines mentioned in the text, which are often about other dishes", () => {
    expect(
      page("{{recipe}}", "", "Unlike [[Cookbook:Cuisine of France|French]] versions, this one is quick.").cuisine,
    ).toBeNull();
  });

  it("reads courses from the category, the tags and the top line, and leaves out what names no course", () => {
    expect(page("{{recipesummary|category=Recipes for dessert}}\n{{recipe}}").courses).toEqual(["dessert"]);
    expect(page("{{recipe}}", "[[Category:Main course recipes]]\n[[Category:Soup recipes]]").courses).toEqual([
      "main",
      "soup-salad",
    ]);
    expect(page("{{recipe}} | [[Cookbook:Beverages|Beverages]]").courses).toEqual(["drink"]);
    expect(page("{{recipe}}", "[[Category:Salad dressing recipes]]").courses).toEqual(["sauce"]);
    expect(page("{{recipe}}", "[[Category:Chicken recipes]]\n[[Category:Fish cake recipes]]").courses).toEqual([]);
  });

  it("notes the diets the page claims; a vegan recipe is vegetarian too", () => {
    expect(page("{{recipe}}", "[[Category:Vegan recipes]]").statedDiets).toEqual(["vegetarian", "vegan"]);
    expect(page("{{recipe}} | [[Cookbook:Vegetarian cuisine|Vegetarian]]").statedDiets).toEqual(["vegetarian"]);
    expect(page("{{recipe}}", "", "A [[Cookbook:Vegan cuisine|vegan]] version is below.").statedDiets).toEqual([]);
  });
});

describe("pages that are not recipes the app can show", () => {
  it("skips redirects and pages that only point to other recipes", () => {
    expect(wikitextToRecipe("Cookbook:Banana Bread", "#REDIRECT [[Cookbook:Banana Bread I]]")).toBeNull();
    expect(
      wikitextToRecipe(
        "Cookbook:Banana Bread",
        "There are multiple recipes:\n* [[Cookbook:Banana Bread I|Banana Bread I]]",
      ),
    ).toBeNull();
  });

  it("skips a page with ingredients but no steps, or steps but no ingredients", () => {
    expect(wikitextToRecipe("Cookbook:A", "==Ingredients==\n* 1 egg\n")).toBeNull();
    expect(wikitextToRecipe("Cookbook:B", "==Procedure==\n# Boil water.\n")).toBeNull();
  });

  it("uses a plain list or paragraph when the steps are not numbered", () => {
    const recipe = wikitextToRecipe(
      "Cookbook:C",
      "==Ingredients==\n* 1 egg\n==Directions==\nBoil the egg for 8 minutes.\n",
    );
    expect(recipe?.steps).toEqual(["Boil the egg for 8 minutes."]);
  });
});

describe("servingsFrom", () => {
  it("reads plain numbers, ranges and common wordings", () => {
    expect(servingsFrom("4")).toBe(4);
    expect(servingsFrom("Serves 6")).toBe(6);
    expect(servingsFrom("4-6")).toBe(5);
    expect(servingsFrom("2–4 servings")).toBe(3);
    expect(servingsFrom("Makes 12")).toBe(12);
  });

  it("does not guess when the page says something else", () => {
    expect(servingsFrom("")).toBeNull();
    expect(servingsFrom("1 loaf")).toBeNull();
    expect(servingsFrom("a crowd")).toBeNull();
    expect(servingsFrom("0")).toBeNull();
  });
});

describe("plainText", () => {
  it("keeps the words of links, bold text and fractions, and drops comments and templates", () => {
    expect(
      plainText("Mix [[Cookbook:Flour|flour]] and '''salt'''<!-- hidden --> {{frac|1|2}} cup {{recipe}}&nbsp;now"),
    ).toBe("Mix flour and salt 1/2 cup now");
  });

  it("drops the namespace of a link that has no label", () => {
    expect(plainText("[[Cookbook:Sugar]]")).toBe("Sugar");
  });
});

import { describe, expect, it } from "vitest";
import foodsText from "../../public/foods.json?raw";
import { FOOD_ALIASES } from "./foodAliases";
import { FoodDb, type RawFoods } from "./nutrition";

// These use the real food data, so a mistake in a food id or a wrong pick shows up here.
const db = new FoodDb(JSON.parse(foodsText) as RawFoods);
const picked = (ingredientName: string) => db.match(ingredientName)?.name ?? null;

describe("the common-food names", () => {
  it("all point to a food that exists", () => {
    const missing = Object.entries(FOOD_ALIASES).filter(([, id]) => db.get(id) === null);
    expect(missing).toEqual([]);
  });
});

describe("words that change the food", () => {
  it.each([
    ["tomato paste", "paste"],
    ["Tomato Puree", "puree"],
    ["tomato sauce", "sauce"],
    ["evaporated milk", "evaporated"],
    ["sweetened condensed milk", "condensed"],
    ["buttermilk", "buttermilk, fluid"],
    ["cooked rice", "cooked"],
    ["rice flour", "Rice flour"],
    ["cream of tartar", "cream of tartar"],
    ["beef stock", "beef broth"],
    ["red wine", "wine, table, red"],
    ["red wine vinegar", "Vinegar, red wine"],
    ["breadcrumbs", "Bread crumbs"],
    ["peanut oil", "Oil, peanut"],
    ["sesame seed oil", "Oil, sesame"],
    ["hazelnuts", "Nuts, hazelnuts"],
    ["sunflower seeds", "sunflower seed kernels"],
    ["soy milk", "Soymilk"],
    ["beer", "beer, regular"],
    ["hot sauce", "pepper or hot"],
    ["sardines", "sardine"],
    ["Cranberry", "Cranberries, raw"],
    ["scallops", "scallop"],
    ["oysters", "oyster"],
    ["couscous", "Couscous, dry"],
  ])("%s is counted as %s, not as the plainer food", (ingredientName, expected) => {
    expect(picked(ingredientName)).toContain(expected);
  });

  it("keeps meat cuts separate from the animal", () => {
    expect(picked("Lamb")).toMatch(/^Lamb, domestic/);
    expect(picked("pork")).toMatch(/^Pork, fresh, loin/);
    expect(picked("minced pork")).toBe("Pork, fresh, ground, raw");
    expect(picked("whole chicken")).toMatch(/^Chicken, broilers or fryers, meat and skin/);
  });

  it("tells the colours of pepper apart", () => {
    expect(picked("red bell pepper")).toContain("sweet, red");
    expect(picked("green bell pepper")).toContain("sweet, green");
    expect(picked("Green Pepper")).toContain("sweet, green");
    expect(picked("Red Chilli")).toContain("hot chili, red");
    expect(picked("habanero peppers")).toContain("hot chili");
    expect(picked("chile pepper powder")).toContain("cayenne");
    expect(picked("pepper")).toBe("Spices, pepper, black");
    expect(picked("freshly ground black pepper")).toBe("Spices, pepper, black");
  });
});

describe("fresh, dried and ground forms", () => {
  it("does not count a dried herb or ground spice as the fresh plant", () => {
    expect(picked("dried thyme")).toBe("Spices, thyme, dried");
    expect(picked("dried rosemary")).toBe("Spices, rosemary, dried");
    expect(picked("ground ginger")).toBe("Spices, ginger, ground");
    expect(picked("ground coriander")).toBe("Spices, coriander seed");
    expect(picked("thyme")).toBe("Thyme, fresh");
    expect(picked("minced ginger")).toBe("Ginger root, raw");
  });

  it("still reads an ordinary ground spice, dried spice or ground nut as that food", () => {
    expect(picked("ground cumin")).toBe("Spices, cumin seed");
    expect(picked("Ground Cinnamon")).toBe("Spices, cinnamon, ground");
    expect(picked("ground cardamom")).toBe("Spices, cardamom");
    expect(picked("dried oregano")).toBe("Spices, oregano, dried");
    expect(picked("ground almonds")).toContain("almonds");
  });

  it("does not turn milk or coconut milk into powdered milk", () => {
    expect(picked("powdered milk")).toBeNull();
    expect(picked("milk")).toContain("Milk, whole");
  });

  it("prefers the food as bought over the cooked dish unless the ingredient says cooked", () => {
    expect(picked("uncooked rice")).toContain("raw");
    expect(picked("cooked brown rice")).toContain("cooked");
    expect(picked("bacon")).toContain("unprepared");
  });
});

describe("harmless words are ignored", () => {
  it.each([
    ["white granulated sugar", "Sugars, granulated"],
    ["dark brown sugar", "Sugars, brown"],
    ["kosher salt", "Salt, table"],
    ["large onions", "Onions, raw"],
    ["medium-sized onion", "Onions, raw"],
    ["red onion", "Onions, raw"],
    ["garlic cloves", "Garlic, raw"],
    ["freshly-squeezed lemon juice", "Lemon juice, raw"],
    ["boneless skinless chicken breasts", "breast"],
    ["extra-virgin olive oil", "Oil, olive"],
    ["smoked paprika", "Spices, paprika"],
    ["Dijon mustard", "Mustard, prepared"],
    ["rolled oats", "Oats"],
    ["cooking oil", "Oil, canola"],
    ["shredded cheddar cheese", "Cheese, cheddar"],
    ["bay leaves", "bay leaf"],
    ["sausages", "Sausage"],
  ])("%s is counted as %s", (ingredientName, expected) => {
    expect(picked(ingredientName)).toContain(expected);
  });
});

describe("leaving a name blank instead of guessing", () => {
  it.each([
    "meat",
    "chopped nuts",
    "cheese",
    "wine",
    "squash",
    "hot dogs",
    "lemon pepper",
    "ground meat",
    "dried",
    "boneless",
    "cooked",
    "white",
    "water chestnuts",
    "Butter Beans",
  ])("%s", (ingredientName) => {
    expect(picked(ingredientName)).toBeNull();
  });

  it("never picks a brand-name product or a restaurant dish by itself", () => {
    for (const name of ["hamburger buns", "Mint", "peppercorns", "tequila", "icing"]) {
      const found = db.match(name);
      expect(found === null || !/[A-Z]{3,}/.test(found.name)).toBe(true);
      expect(found === null || found.group !== "Restaurant Foods").toBe(true);
    }
  });

  it("matches whole words only, so a name is not found inside a longer unrelated word", () => {
    expect(db.search("lamb", 25).some((food) => /lambsquarters/i.test(food.name))).toBe(true); // the pick-a-food box is loose
    expect(db.search("lamb", 25, true).some((food) => /lambsquarters/i.test(food.name))).toBe(false);
    expect(db.search("pea", 25, true).some((food) => /peanut/i.test(food.name))).toBe(false);
    expect(picked("us large / UK standard egg") ?? "").not.toContain("industrial");
  });
});

describe("ingredients written as 'A or B'", () => {
  it("counts the first food when the alternatives are nutritionally alike", () => {
    expect(picked("butter or margarine")).toBe("Butter, salted");
    expect(picked("cumin seeds or ground cumin")).toBe("Spices, cumin seed");
    expect(picked("salt or to taste")).toBe("Salt, table");
  });

  it("leaves it blank when the alternatives differ, so the person picks", () => {
    expect(picked("evaporated milk or whole milk")).toBeNull();
    expect(picked("chopped almonds or pecans")).toBeNull();
    expect(picked("ground beef or turkey")).toBeNull();
  });

  it("is no longer fooled into pumpkin seeds by 'pumpkin or squash'", () => {
    expect(picked("diced pumpkin or squash")).toBe("Pumpkin, raw");
  });

  it("ignores a part that only describes the food", () => {
    expect(picked("red or yellow bell pepper")).toContain("sweet, yellow");
    expect(picked("mild or hot paprika")).toBe("Spices, paprika");
    expect(picked("frozen or fresh peas") ?? "").toMatch(/^Peas, green/);
    expect(picked("frozen or fresh garden peas") ?? "").not.toContain("yogurt");
  });
});

describe("names that matched the wrong food until the diet check showed it", () => {
  it("counts pumpkin seeds and caraway as the seeds, not a fish or a cheese", () => {
    expect(picked("raw pumpkin seeds")).toMatch(/^Seeds, pumpkin and squash seed kernels/);
    expect(picked("Caraway")).toBe("Spices, caraway seed");
    expect(picked("caraway seeds")).toBe("Spices, caraway seed");
  });

  it("counts gluten flour as wheat gluten, and bulgur as the dry grain it is bought as", () => {
    expect(picked("gluten flour")).toBe("Vital wheat gluten");
    expect(picked("bulgur")).toBe("Bulgur, dry");
    expect(picked("bulghur")).toBe("Bulgur, dry");
    expect(picked("cooked bulgur")).toBe("Bulgur, cooked");
  });

  it("leaves a describing word on its own blank", () => {
    expect(picked("rich")).toBeNull();
    expect(picked("frozen")).toBeNull();
  });
});

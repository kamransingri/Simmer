import { describe, expect, it } from "vitest";
import { dishTraits, isFullMeal, sharedTraits } from "./dishTraits";
import { ingredient, makeRecipe } from "./testSupport";

const traits = (title: string, foods: string[]) =>
  dishTraits(
    makeRecipe(
      title,
      foods.map((food) => ingredient(food)),
    ),
  );

describe("what makes two dinners alike", () => {
  it("sees the same kind of dish under different names", () => {
    const ramen = traits("Miso Ramen", ["ramen noodles", "pork"]);
    expect(sharedTraits(ramen, traits("Weeknight dinner", ["spaghetti", "tomatoes"]))).toEqual(["pasta and noodles"]);
  });

  it("sees the same main protein in different dishes", () => {
    expect(sharedTraits(traits("Chicken Curry", ["chicken thighs"]), traits("Roast", ["chicken"]))).toEqual([
      "chicken",
    ]);
  });

  it("counts any fish as fish, and shellfish on its own", () => {
    expect(traits("Dinner", ["salmon fillets"]).protein).toBe("fish");
    expect(traits("Dinner", ["cod"]).protein).toBe("fish");
    expect(traits("Dinner", ["shrimp"]).protein).toBe("shellfish");
  });

  it("doesn't take stock, sauce, rice vinegar or rice noodles for the food itself", () => {
    const dish = traits("Greens", ["chicken stock", "fish sauce", "rice vinegar"]);
    expect(dish).toEqual({ kinds: [], protein: null, hasMeatOrFish: false });
    expect(traits("Bowl", ["rice noodles"]).kinds).toEqual(["pasta and noodles"]);
  });

  it("goes by the meat rather than the egg that comes with it", () => {
    expect(traits("Meatloaf", ["egg", "ground beef"]).protein).toBe("beef");
  });

  it("never calls two dishes it can't place alike", () => {
    expect(sharedTraits(traits("A", ["kale"]), traits("B", ["kale"]))).toEqual([]);
  });

  it("knows a dinner from a sauce, a side salad or a pudding filed beside dinners", () => {
    const meal = (title: string, foods: string[], courses: ("main" | "soup-salad" | "dessert")[]) =>
      isFullMeal({
        ...makeRecipe(
          title,
          foods.map((food) => ingredient(food)),
        ),
        courses,
      });
    expect(meal("Taco Sauce", ["tomatoes"], ["main"])).toBe(false);
    expect(meal("Kare-Kare (Oxtail in Peanut Sauce)", ["oxtail"], ["main"])).toBe(true);
    expect(meal("Cabbage Salad", ["cabbage"], ["soup-salad"])).toBe(false);
    expect(meal("Bell Pepper Salad", ["peppers"], ["main"])).toBe(false);
    expect(meal("Chicken Salad", ["chicken"], ["soup-salad"])).toBe(true);
    expect(meal("Garlic Soup", ["garlic"], ["soup-salad"])).toBe(true);
    expect(meal("Rice Balls in Coconut Soup", ["rice"], ["soup-salad", "dessert"])).toBe(false);
  });
});

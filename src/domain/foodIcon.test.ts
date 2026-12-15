import { describe, expect, it } from "vitest";
import { foodIcon, singleFoodIcon } from "./foodIcon";

describe("foodIcon", () => {
  it.each([
    ["Spaghetti alla Carbonara", "🍝"],
    ["Chicken Congee", "🍚"],
    ["Jollof Rice", "🍚"],
    ["Banana Bread I", "🍞"],
    ["Tomato Soup", "🍲"],
    ["Caesar Salad", "🥗"],
    ["Chocolate Chip Cookies", "🍪"],
    ["Carrot Cake", "🍰"],
    ["Apple Pie", "🥧"],
    ["Beef Lo Mein", "🍜"],
    ["Grilled Salmon with Lemon Butter Sauce", "🐟"],
    ["BBQ Pork Sloppy Joes", "🍔"],
    ["Hot Cocoa", "☕"],
    ["Mango Smoothie", "🥤"],
    ["Pad Thai Sauce", "🥫"],
    ["Chicken Parmesan", "🍗"],
  ])("%s gets %s", (title, emoji) => {
    expect(foodIcon({ title }).emoji).toBe(emoji);
  });

  it("looks at the category too, and falls back to a plate for anything unrecognised", () => {
    expect(foodIcon({ title: "Grandma's Special", category: "Cookie" }).emoji).toBe("🍪");
    expect(foodIcon({ title: "Mystery" }).emoji).toBe("🍽️");
  });

  it("gives the same colour to the same recipe every time, from the five available", () => {
    const first = foodIcon({ title: "Rum Balls" });
    expect(foodIcon({ title: "Rum Balls" }).tone).toBe(first.tone);
    for (const title of ["Rum Balls", "Pancake", "Asida", "Hot Cocoa", "Tabbouleh", "Egg Foo Young"]) {
      const { tone } = foodIcon({ title });
      expect(tone).toBeGreaterThanOrEqual(0);
      expect(tone).toBeLessThan(5);
    }
  });
});

describe("single foods in Quick add", () => {
  it("get their own picture, from the part of the USDA name that names them", () => {
    expect(singleFoodIcon("Bananas, raw").emoji).toBe("🍌");
    expect(singleFoodIcon("Beverages, coffee, brewed, breakfast blend").emoji).toBe("☕");
    expect(singleFoodIcon("Milk, whole, 3.25% milkfat").emoji).toBe("🥛");
    expect(singleFoodIcon("Egg, whole, raw, fresh").emoji).toBe("🥚");
    expect(singleFoodIcon("Nuts, almonds").emoji).toBe("🥜");
  });

  it("keep a dish's picture when the food is a dish made with something", () => {
    expect(singleFoodIcon("Pie, banana cream, prepared from recipe").emoji).toBe("🥧");
    expect(singleFoodIcon("Bread, banana, prepared from recipe").emoji).toBe("🍞");
  });
});

import { describe, expect, it } from "vitest";
import { inUnitSystem } from "./unitSystem";

describe("showing amounts in US or metric units", () => {
  it("shows grams as ounces, and as pounds from a pound up", () => {
    expect(inUnitSystem(200, "g", "us")).toEqual({ qty: 7, unit: "oz" });
    expect(inUnitSystem(50, "g", "us")).toEqual({ qty: 1.75, unit: "oz" });
    expect(inUnitSystem(1, "kg", "us")).toEqual({ qty: 2.25, unit: "lb" });
  });

  it("shows millilitres as teaspoons, tablespoons or cups, by how much there is", () => {
    expect(inUnitSystem(5, "ml", "us")).toEqual({ qty: 1, unit: "tsp" });
    expect(inUnitSystem(30, "ml", "us")).toEqual({ qty: 2, unit: "tbsp" });
    expect(inUnitSystem(250, "ml", "us")).toEqual({ qty: 1, unit: "cup" });
    expect(inUnitSystem(1, "l", "us")).toEqual({ qty: 4.25, unit: "cup" });
  });

  it("shows ounces, pounds and cups in grams and millilitres, rounded as a metric recipe would", () => {
    expect(inUnitSystem(1, "lb", "metric")).toEqual({ qty: 450, unit: "g" });
    expect(inUnitSystem(1, "oz", "metric")).toEqual({ qty: 30, unit: "g" });
    expect(inUnitSystem(1, "cup", "metric")).toEqual({ qty: 240, unit: "ml" });
    expect(inUnitSystem(3, "lb", "metric")).toEqual({ qty: 1.4, unit: "kg" });
    expect(inUnitSystem(6, "cup", "metric")).toEqual({ qty: 1.4, unit: "l" });
  });

  it("leaves amounts already in the chosen system, spoons, counts and pinches as written", () => {
    expect(inUnitSystem(1.5, "cup", "us")).toEqual({ qty: 1.5, unit: "cup" });
    expect(inUnitSystem(500, "g", "metric")).toEqual({ qty: 500, unit: "g" });
    expect(inUnitSystem(2, "tbsp", "metric")).toEqual({ qty: 2, unit: "tbsp" });
    expect(inUnitSystem(2, "", "metric")).toEqual({ qty: 2, unit: "" });
    expect(inUnitSystem(1, "can", "us")).toEqual({ qty: 1, unit: "can" });
    expect(inUnitSystem(1, "pinch", "metric")).toEqual({ qty: 1, unit: "pinch" });
  });

  it("changes nothing for As written, or for an amount of zero (to taste)", () => {
    expect(inUnitSystem(200, "g", "original")).toEqual({ qty: 200, unit: "g" });
    expect(inUnitSystem(0, "g", "us")).toEqual({ qty: 0, unit: "g" });
  });
});

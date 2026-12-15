import { describe, expect, it } from "vitest";
import { formatQty, parseMeasure, parseNumber } from "./units";

describe("parseMeasure", () => {
  it("reads a glued weight", () => {
    expect(parseMeasure("350g")).toEqual({ qty: 350, unit: "g", note: "" });
  });

  it("reads a fraction and a unit", () => {
    expect(parseMeasure("1/2 cup")).toEqual({ qty: 0.5, unit: "cup", note: "" });
  });

  it("keeps size words as a note when there is no unit", () => {
    expect(parseMeasure("3 large")).toEqual({ qty: 3, unit: "", note: "large" });
  });

  it("drops an alternate measurement after a slash", () => {
    expect(parseMeasure("400g/14oz")).toEqual({ qty: 400, unit: "g", note: "" });
  });

  it("keeps text with no number as a note with no amount", () => {
    expect(parseMeasure("to taste")).toEqual({ qty: 0, unit: "", note: "to taste" });
  });

  it("treats a bare pinch as one pinch", () => {
    expect(parseMeasure("Pinch")).toEqual({ qty: 1, unit: "pinch", note: "" });
  });
});

describe("parseNumber", () => {
  it("reads mixed numbers", () => {
    expect(parseNumber("1 1/2")).toBe(1.5);
  });

  it("rejects text", () => {
    expect(parseNumber("lots")).toBeNull();
  });
});

describe("formatQty", () => {
  it("uses fraction symbols", () => {
    expect(formatQty(0.5)).toBe("½");
    expect(formatQty(2.25)).toBe("2 ¼");
  });

  it("shows whole numbers plainly", () => {
    expect(formatQty(350)).toBe("350");
    expect(formatQty(3)).toBe("3");
  });
});

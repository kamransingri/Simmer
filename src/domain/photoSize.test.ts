import { describe, expect, it } from "vitest";
import { fitWithin, MAX_PHOTO_SIDE } from "./photoSize";

describe("fitWithin", () => {
  it("shrinks a large picture so its longest side fits, keeping its shape", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1200, height: 900 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 900, height: 1200 });
    expect(MAX_PHOTO_SIDE).toBe(1200);
  });

  it("leaves a picture that already fits as it is", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1200, 1200)).toEqual({ width: 1200, height: 1200 });
  });

  it("never makes a side less than one pixel, even for a very thin picture", () => {
    expect(fitWithin(12000, 3)).toEqual({ width: 1200, height: 1 });
  });
});

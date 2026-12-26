import { describe, it, expect } from "vitest";
import { analyzePixels, buildOutfit, getColorCombinations, getShoppingLinks } from "./colorAnalysis";

type RGB = [number, number, number];
type Rect = [number, number, number, number];

/** A w×h picture of a background with filled rectangles [x0, y0, x1, y1]. */
function picture(w: number, h: number, background: RGB, colour: RGB, rects: Rect[]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const on = rects.some(([x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1);
      data.set([...(on ? colour : background), 255], (y * w + x) * 4);
    }
  }
  return analyzePixels(data, w, h);
}

// body plus sleeves
const shirt: Rect[] = [[30, 25, 70, 85], [14, 25, 86, 45]];
// waistband plus two legs
const trousers: Rect[] = [[32, 15, 68, 45], [30, 45, 47, 100], [53, 45, 70, 100]];

describe("analyzePixels", () => {
  it("ignores a coloured background when naming the garment colour", () => {
    const result = picture(100, 100, [215, 195, 170], [25, 35, 90], shirt);
    expect(result.name).toBe("Navy");
    expect(result.clothType).toBe("t-shirt");
  });

  it("reads trousers by their two legs, not the photo's shape", () => {
    const result = picture(100, 120, [255, 255, 255], [30, 120, 70], trousers);
    expect(result.name).toBe("Green");
    expect(result.clothType).toBe("pants");
  });

  it("keeps a white garment on a dark background white", () => {
    expect(picture(100, 100, [40, 40, 40], [250, 250, 250], shirt).name).toBe("White");
  });

  it("uses the middle of the photo when the garment fills the frame", () => {
    const result = picture(100, 100, [200, 30, 45], [200, 30, 45], []);
    expect(result.name).toBe("Red");
    expect(result.clothType).toBe("shirt");
  });
});

describe("matches and links", () => {
  it("never suggests a second bottom for trousers", () => {
    for (const gender of ["men", "women"] as const) {
      const types = getColorCombinations("pants", "Red", gender).map((s) => s.itemType);
      expect(types).not.toContain("Pants");
      expect(types).not.toContain("Skirt");
    }
  });

  it("searches Pinterest for the whole outfit and shops for the tapped piece", () => {
    const all = getColorCombinations("shirt", "Red", "men");
    const links = getShoppingLinks(all[0].colorName, all[0].itemType, "men", buildOutfit("Red Shirt", all[0], all));
    const query = (i: number) => decodeURIComponent(links[i].url.split("=")[1]);
    expect(query(0)).toBe("Red Shirt Dark Blue Denim Pants White Sneakers Shoes outfit men");
    expect(query(1)).toBe("Dark Blue Denim Pants for men");
  });
});

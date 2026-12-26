import { describe, it, expect } from "vitest";
import { analyzePixels, getShoppingLinks } from "./colorAnalysis";
import { bestOf, missingSlots, suggest, type Piece } from "./outfit";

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

const whiteShirt: Piece = { slot: "top", colorName: "White", colorHex: "#f5f5f5" };

describe("outfit matching", () => {
  it("offers three colours for every missing piece", () => {
    const all = suggest("shirt", whiteShirt, "men");
    expect(missingSlots("shirt")).toEqual(["bottom", "layer", "shoes"]);
    for (const slot of missingSlots("shirt")) expect(all.filter((s) => s.slot === slot)).toHaveLength(3);
    expect(suggest("jacket", { ...whiteShirt, slot: "layer" }, "men").some((s) => s.slot === "top")).toBe(true);
  });

  it("never suggests a second bottom for trousers", () => {
    const red: Piece = { slot: "bottom", colorName: "Red", colorHex: "#c8202f" };
    for (const gender of ["men", "women"] as const) {
      expect(suggest("pants", red, gender).some((s) => s.slot === "bottom")).toBe(false);
    }
  });

  it("does not put a white jacket over a white shirt", () => {
    for (const gender of ["men", "women"] as const) {
      const jackets = suggest("shirt", whiteShirt, gender).filter((s) => s.slot === "layer");
      expect(jackets.map((j) => j.colorName).filter((n) => /white|cream/i.test(n))).toEqual([]);
    }
  });

  it("picks shoes that tie in with the chosen jacket", () => {
    const jacket: Piece = { slot: "layer", colorName: "Brown", colorHex: "#7a4a2b" };
    const shoes = [
      { slot: "shoes", colorName: "Black", colorHex: "#1a1a1a" },
      { slot: "shoes", colorName: "Brown", colorHex: "#7a4a2b" },
    ] as Piece[];
    expect(bestOf(shoes, [whiteShirt, jacket])?.colorName).toBe("Brown");
  });

  it("changes the colours near the face with the undertone", () => {
    const jeans: Piece = { slot: "bottom", colorName: "Black", colorHex: "#1a1a1a" };
    const names = (undertone: "warm" | "cool") =>
      suggest("pants", jeans, "women", { skin: "", undertone, shape: "" }).filter((s) => s.slot === "top").map((s) => s.colorName);
    expect(names("warm")).not.toEqual(names("cool"));
  });
});

describe("shopping links", () => {
  it("searches Pinterest for the whole outfit and shops for the tapped piece", () => {
    const links = getShoppingLinks("Navy", "Pants", "men", ["Red Shirt", "Navy Pants", "White Shoes"]);
    const query = (i: number) => decodeURIComponent(links[i].url.split("=")[1]);
    expect(query(0)).toBe("Red Shirt Navy Pants White Shoes outfit men");
    expect(query(1)).toBe("Navy Pants for men");
  });
});

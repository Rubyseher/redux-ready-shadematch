import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { bestGarment, parseModel, scoreGarment } from "./garmentModel";

const file = readFileSync("public/models/garment-v1.bin");
const model = parseModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));

/** Trousers on a white background: a waistband and two legs. */
function trousers() {
  const w = 200, h = 300;
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 30; y < 280; y++) {
    for (let x = 60; x < 140; x++) {
      if (y > 90 && x > 94 && x < 106) continue;
      data.set([40, 60, 110, 255], (y * w + x) * 4);
    }
  }
  return scoreGarment(model, data, w, h);
}

describe("garment model", () => {
  it("loads the model file and reads an outline of trousers as pants", () => {
    expect(bestGarment(trousers(), true)).toBe("pants");
  });

  it("never answers shoes when shoes are not allowed", () => {
    expect(bestGarment([0, 0, 0, 0, 0, 0, 9], false)).toBe("t-shirt");
    expect(bestGarment([0, 0, 0, 0, 0, 0, 9], true)).toBe("shoes");
  });
});

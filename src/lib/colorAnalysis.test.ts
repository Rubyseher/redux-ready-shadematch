import { describe, it, expect } from "vitest";
import { detectClothType } from "./colorAnalysis";

describe("detectClothType", () => {
  it("should detect t-shirt for wide images", () => {
    const img = { naturalWidth: 1300, naturalHeight: 1000 } as HTMLImageElement;
    expect(detectClothType(img)).toBe("t-shirt");
  });

  it("should detect shirt for near-square images", () => {
    const img = { naturalWidth: 900, naturalHeight: 1000 } as HTMLImageElement;
    expect(detectClothType(img)).toBe("shirt");
  });

  it("should detect jacket for slightly portrait images", () => {
    const img = { naturalWidth: 700, naturalHeight: 1000 } as HTMLImageElement;
    expect(detectClothType(img)).toBe("jacket");
  });

  it("should detect dress for tall portrait images", () => {
    const img = { naturalWidth: 500, naturalHeight: 1000 } as HTMLImageElement;
    expect(detectClothType(img)).toBe("dress");
  });

  it("should detect pants for very tall portrait images", () => {
    const img = { naturalWidth: 300, naturalHeight: 1000 } as HTMLImageElement;
    expect(detectClothType(img)).toBe("pants");
  });
});

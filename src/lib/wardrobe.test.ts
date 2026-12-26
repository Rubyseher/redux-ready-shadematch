import { describe, it, expect } from "vitest";
import { buildLooks, shoppingList, type ClosetItem, type ClosetType } from "./wardrobe";

const hex: Record<string, string> = { White: "#f5f5f5", Navy: "#1b2a4a", Beige: "#d6c3a5", Red: "#c8202f", Blue: "#2f6bd6" };
const item = (id: string, clothType: ClosetType, colorName: string): ClosetItem =>
  ({ id, clothType, colorName, colorHex: hex[colorName] });

describe("buildLooks", () => {
  it("builds an outfit from owned pieces and buys only what is missing", () => {
    const [look] = buildLooks([item("t", "shirt", "White"), item("b", "pants", "Navy")], "men");
    expect(look.owned.map((i) => i.id)).toEqual(["t", "b"]);
    expect(look.buy.map((b) => b.slot)).toEqual(["shoes"]);
  });

  it("buys nothing when they own a full outfit", () => {
    const [look] = buildLooks(
      [item("t", "shirt", "White"), item("b", "pants", "Navy"), item("s", "shoes", "White")], "men"
    );
    expect(look.buy).toEqual([]);
  });

  it("does not pair clashing colours", () => {
    const looks = buildLooks([item("t", "shirt", "Red"), item("b", "pants", "Blue")], "men");
    expect(looks.every((l) => l.owned.filter((i) => i.clothType !== "shoes").length === 1)).toBe(true);
  });

  it("gives every piece a look before repeating one", () => {
    const looks = buildLooks(
      [item("t1", "shirt", "White"), item("t2", "t-shirt", "Beige"), item("b", "pants", "Navy")], "men"
    );
    expect(looks.flatMap((l) => l.owned.map((i) => i.id))).toEqual(expect.arrayContaining(["t1", "t2", "b"]));
  });

  it("puts shoes, not trousers, with a dress", () => {
    const [look] = buildLooks([item("d", "dress", "Navy")], "women");
    expect(look.shape).toBe("dress");
    expect(look.buy.map((b) => b.slot)).toEqual(["shoes"]);
  });
});

describe("shoppingList", () => {
  it("suggests bottoms for someone with only tops", () => {
    const buys = shoppingList([item("t1", "shirt", "White"), item("t2", "shirt", "Navy")], "men");
    const bottom = buys.find((b) => b.item.slot === "bottom");
    expect(bottom?.goesWith.length).toBeGreaterThan(0);
  });

  it("suggests no bottoms when the ones they own already fit", () => {
    const buys = shoppingList([item("t", "shirt", "White"), item("b", "pants", "Navy")], "men");
    expect(buys.map((b) => b.item.slot)).not.toContain("bottom");
  });
});

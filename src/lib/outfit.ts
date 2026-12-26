import type { ClothType, ColorSuggestion } from "./colorAnalysis";

export type Slot = "top" | "bottom" | "layer" | "shoes";
export type Gender = "men" | "women";

export interface Suggestion extends ColorSuggestion {
  slot: Slot;
}

export const SLOT_LABELS: Record<Slot, string> = {
  top: "Tops", bottom: "Bottoms", layer: "Jackets", shoes: "Shoes",
};

export interface StyleProfile {
  skin: "" | "light" | "medium" | "deep";
  undertone: "" | "warm" | "cool";
  shape: "" | "straight" | "pear" | "apple" | "hourglass" | "broad-shoulders";
}

export const EMPTY_PROFILE: StyleProfile = { skin: "", undertone: "", shape: "" };

export function slotOf(type: ClothType | "shoes"): Slot {
  if (type === "shoes") return "shoes";
  if (type === "pants" || type === "skirt") return "bottom";
  if (type === "jacket") return "layer";
  return "top";
}

/** Everything still needed to complete an outfit around the photographed piece. */
export function missingSlots(type: ClothType): Slot[] {
  if (type === "dress") return ["layer", "shoes"];
  if (type === "saree") return ["top", "shoes"];
  const have = slotOf(type);
  return (["top", "bottom", "layer", "shoes"] as Slot[]).filter((s) => s !== have);
}

const HEX: Record<string, string> = {
  Black: "#1a1a1a", White: "#f5f5f5", "Off White": "#efe9dc", Cream: "#f3e9d2", "Light Gray": "#bdbdbd",
  "Dark Gray": "#4a4a4a", Charcoal: "#36454f", Navy: "#1b2a4a", Beige: "#c8b88a", Khaki: "#a89968",
  Brown: "#7a4a2b", Tan: "#c69c6d", Nude: "#d2b48c", "Light Blue Denim": "#6ca0dc", "Dark Blue Denim": "#1b3a5c",
  Olive: "#6b7030", Mustard: "#d9a21b", Rust: "#b4532a", Burgundy: "#722f37", Emerald: "#1f7a5a",
  Teal: "#1f8a8a", "Sky Blue": "#9cc3f0", "Blush Pink": "#e3a6b6", Lavender: "#b9a7e0", Gold: "#cfb53b",
};

const NEUTRALS = new Set([
  "Black", "White", "Off White", "Cream", "Light Gray", "Dark Gray", "Charcoal", "Navy", "Beige", "Khaki",
  "Brown", "Tan", "Nude", "Light Blue Denim", "Dark Blue Denim",
]);
const WARM = new Set(["Cream", "Off White", "Beige", "Khaki", "Tan", "Nude", "Brown", "Olive", "Mustard", "Rust", "Gold"]);
const COOL = new Set(["White", "Black", "Light Gray", "Charcoal", "Navy", "Sky Blue", "Lavender", "Blush Pink", "Emerald", "Burgundy", "Teal"]);

type Option = [color: string, itemType: string];
const make = (itemType: string, colors: string[]): Option[] => colors.map((c) => [c, itemType]);

// Listed most versatile first; the order breaks ties.
const WARDROBE: Record<Gender, Record<Slot, Option[]>> = {
  men: {
    top: make("Shirt", ["White", "Navy", "Light Gray", "Sky Blue", "Black", "Olive", "Off White", "Burgundy", "Teal", "Mustard"]),
    bottom: make("Pants", ["Dark Blue Denim", "Black", "Beige", "Charcoal", "Khaki", "Navy", "Light Blue Denim", "Olive", "Off White"]),
    layer: make("Jacket", ["Navy", "Black", "Olive", "Charcoal", "Beige", "Dark Blue Denim", "Brown", "Light Gray"]),
    shoes: make("Shoes", ["White", "Brown", "Black", "Tan", "Light Gray"]),
  },
  women: {
    top: make("Top", ["White", "Black", "Cream", "Blush Pink", "Sky Blue", "Lavender", "Emerald", "Rust", "Burgundy", "Mustard"]),
    bottom: [
      ...make("Pants", ["Light Blue Denim", "Black", "White", "Beige", "Dark Blue Denim"]),
      ...make("Skirt", ["Black", "Beige", "Olive", "Burgundy"]),
    ],
    layer: make("Jacket", ["Dark Blue Denim", "Black", "Beige", "Cream", "Olive", "Navy", "Rust", "Light Gray"]),
    shoes: make("Shoes", ["White", "Nude", "Black", "Tan", "Brown", "Gold"]),
  },
};

export interface Piece {
  slot: Slot;
  colorName: string;
  colorHex: string;
}

function hsl(hex: string): { h: number; s: number; l: number } {
  const full = hex.length === 4 ? hex.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3") : hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  if (!d) return { h: 0, s: 0, l: l * 100 };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

function isNeutral(p: Piece): boolean {
  if (NEUTRALS.has(p.colorName)) return true;
  const c = hsl(p.colorHex);
  return c.s < 18 || c.l < 16 || c.l > 90;
}

/** Colours that read as "the same" when one is worn over the other. */
function family(name: string): string {
  if (/white|cream/i.test(name)) return "white";
  if (/navy|dark blue/i.test(name)) return "navy";
  return name.toLowerCase().replace(/ denim| sneakers/g, "");
}

/** How well a candidate sits with every piece already in the outfit. */
export function score(candidate: Piece, outfit: Piece[], profile: StyleProfile = EMPTY_PROFILE): number {
  const c = hsl(candidate.colorHex);
  const neutral = isNeutral(candidate);
  let total = neutral ? 0.5 : 0;

  for (const piece of outfit) {
    if (piece.slot === candidate.slot) continue;
    const p = hsl(piece.colorHex);
    const pair = [candidate.slot, piece.slot].sort().join("-");
    const contrast = Math.abs(c.l - p.l);
    const same = family(candidate.colorName) === family(piece.colorName);

    // Layering: the jacket has to stand apart from what is under it.
    if (pair === "layer-top") total += same ? -6 : contrast < 18 ? -2 : 1;
    if (pair === "bottom-top") total += same ? -3 : contrast < 15 ? -1.5 : 0.5;
    if (pair === "bottom-layer" && contrast < 10) total -= 0.5;

    if (!neutral && !isNeutral(piece)) {
      const gap = Math.min(Math.abs(c.h - p.h), 360 - Math.abs(c.h - p.h));
      total += gap <= 40 ? 0.5 : gap >= 150 ? 0.3 : -2.5;
    } else if (neutral !== isNeutral(piece)) {
      total += 0.5;
    }

    // Shoes tie in with the jacket or bottoms.
    if (candidate.slot === "shoes" && piece.slot !== "top") {
      const shoe = candidate.colorName;
      const other = piece.colorName;
      if (family(shoe) === family(other)) total += 1;
      if (/brown|tan/i.test(shoe) && /navy|beige|olive|khaki|denim|cream/i.test(other)) total += 0.8;
      if (shoe === "White" && /denim|black|charcoal|gray/i.test(other)) total += 0.6;
    }
  }

  // Colours near the face follow the style profile.
  if (candidate.slot === "top" || candidate.slot === "layer") {
    if (profile.undertone === "warm") total += WARM.has(candidate.colorName) ? 2 : COOL.has(candidate.colorName) ? -0.8 : 0;
    if (profile.undertone === "cool") total += COOL.has(candidate.colorName) ? 2 : WARM.has(candidate.colorName) ? -0.8 : 0;
    if (profile.skin === "deep" && (c.l > 65 || c.s > 55)) total += 0.8;
    if (profile.skin === "medium" && c.s > 35 && c.l > 25 && c.l < 70) total += 0.6;
    if (profile.skin === "light" && c.l > 18 && c.l < 55) total += 0.8;
  }
  return total;
}

/** Every colour we offer for a slot, the best with what is worn first. */
export function rankColours(slot: Slot, worn: Piece[], gender: Gender, profile: StyleProfile = EMPTY_PROFILE): Suggestion[] {
  return WARDROBE[gender][slot]
    .map(([colorName, itemType], index) => {
      const item: Suggestion = { slot, colorName, itemType, colorHex: HEX[colorName] };
      return { item, value: score(item, worn, profile) - index * 0.15 };
    })
    .sort((a, b) => b.value - a.value)
    .map(({ item }) => item);
}

/** Three colours for each missing piece. */
export function suggest(type: ClothType, base: Piece, gender: Gender, profile: StyleProfile = EMPTY_PROFILE): Suggestion[] {
  return missingSlots(type).flatMap((slot) => {
    const picked: Suggestion[] = [];
    for (const item of rankColours(slot, [base], gender, profile)) {
      if (picked.length < 3 && !picked.some((p) => family(p.colorName) === family(item.colorName))) {
        picked.push(type === "saree" && slot === "top" ? { ...item, itemType: "Blouse" } : item);
      }
    }
    return picked;
  });
}

/** The option that goes best with the base piece and everything picked so far. */
export function bestOf<T extends Piece>(options: T[], outfit: Piece[], profile: StyleProfile = EMPTY_PROFILE): T | undefined {
  return options
    .map((item, index) => ({ item, value: score(item, outfit, profile) - index * 0.01 }))
    .sort((a, b) => b.value - a.value)[0]?.item;
}

const FIT_TIPS: Record<Exclude<StyleProfile["shape"], "">, Partial<Record<Slot, string>>> = {
  straight: { top: "Texture or layers add shape.", bottom: "Relaxed or pleated fits add volume." },
  pear: { top: "Structured or brighter tops draw the eye up.", bottom: "Straight or wide legs hang well." },
  apple: { top: "V-necks and soft drape sit comfortably.", layer: "An open, longer layer gives a clean line." },
  hourglass: { top: "Tucked or fitted styles follow the waist.", layer: "Try a cropped or belted jacket." },
  "broad-shoulders": { bottom: "Wide-leg or pleated bottoms balance the look.", layer: "Soft shoulders work well." },
};

export const fitTip = (shape: StyleProfile["shape"], slot: Slot): string | undefined =>
  shape ? FIT_TIPS[shape][slot] : undefined;

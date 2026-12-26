export type ClothType = "shirt" | "t-shirt" | "pants" | "jacket" | "dress" | "skirt" | "hoodie" | "kurta" | "saree";

export interface ImageAnalysis {
  hex: string;
  name: string;
  hsl: [number, number, number];
  clothType: ClothType;
}

type RGB = [number, number, number];

const distance = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Splits the photo into background and garment. Background colours are read
 * from the four corners and flood-filled inwards from the edges, so a beige
 * wall or a white sheet no longer gets averaged into the garment colour.
 * Returns null when nothing stands out (the garment fills the frame).
 */
function findForeground(data: Uint8ClampedArray, width: number, height: number): Uint8Array | null {
  const total = width * height;
  const pixel = (i: number): RGB => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  const transparent = (i: number) => data[i * 4 + 3] < 200;

  const patch = Math.max(2, Math.round(Math.min(width, height) * 0.05));
  const corners: RGB[] = [];
  for (const [x0, y0] of [[0, 0], [width - patch, 0], [0, height - patch], [width - patch, height - patch]]) {
    const sum: RGB = [0, 0, 0];
    let count = 0;
    for (let y = y0; y < y0 + patch; y++) {
      for (let x = x0; x < x0 + patch; x++) {
        const i = y * width + x;
        if (transparent(i)) continue;
        const c = pixel(i);
        sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2];
        count++;
      }
    }
    if (count) corners.push([sum[0] / count, sum[1] / count, sum[2] / count]);
  }

  const toBackground = (c: RGB) => Math.min(...corners.map((k) => distance(c, k)), Infinity);
  const background = new Uint8Array(total);
  const queue: number[] = [];
  const mark = (i: number) => { background[i] = 1; queue.push(i); };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x > 0 && y > 0 && x < width - 1 && y < height - 1) continue;
      const i = y * width + x;
      if (transparent(i) || toBackground(pixel(i)) < 48) mark(i);
    }
  }

  while (queue.length) {
    const i = queue.pop()!;
    const x = i % width;
    const y = (i - x) / width;
    const from = pixel(i);
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (background[j]) continue;
      const c = pixel(j);
      const d = toBackground(c);
      // The second rule follows soft shadows and lighting gradients.
      if (transparent(j) || d < 48 || (d < 90 && distance(c, from) < 8)) mark(j);
    }
  }

  const mask = new Uint8Array(total);
  let count = 0;
  for (let i = 0; i < total; i++) {
    if (!background[i] && !transparent(i)) { mask[i] = 1; count++; }
  }
  return count >= total * 0.04 ? mask : null;
}

/** The most common colour in the selection, not the mean of everything in it. */
function dominantRgb(data: Uint8ClampedArray, include: (i: number) => boolean, total: number): RGB | null {
  const bins = new Map<number, { count: number; sum: RGB }>();
  for (let i = 0; i < total; i++) {
    if (!include(i)) continue;
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const bin = bins.get(key) ?? { count: 0, sum: [0, 0, 0] as RGB };
    bin.count++;
    bin.sum[0] += r; bin.sum[1] += g; bin.sum[2] += b;
    bins.set(key, bin);
  }
  let best: { count: number; sum: RGB } | null = null;
  for (const bin of bins.values()) if (!best || bin.count > best.count) best = bin;
  if (!best) return null;

  const centre: RGB = [best.sum[0] / best.count, best.sum[1] / best.count, best.sum[2] / best.count];
  const sum: RGB = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < total; i++) {
    if (!include(i)) continue;
    const c: RGB = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
    if (distance(c, centre) > 50) continue;
    sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2];
    count++;
  }
  return [Math.round(sum[0] / count), Math.round(sum[1] / count), Math.round(sum[2] / count)];
}

/**
 * A best guess from the garment's outline. It only separates the obvious
 * shapes; the UI lets the user correct it.
 */
function guessClothType(mask: Uint8Array, width: number, height: number): ClothType {
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  const boxWidth = right - left + 1;
  const boxHeight = bottom - top + 1;
  const aspect = boxWidth / boxHeight;
  const centre = left + boxWidth / 2;

  const rows = (from: number, to: number) => {
    const list: number[] = [];
    for (let y = Math.floor(top + boxHeight * from); y < top + boxHeight * to; y++) list.push(y);
    return list;
  };

  // Trousers: the lower half has two legs with a gap around the middle.
  const lower = rows(0.55, 0.95);
  let split = 0;
  for (const y of lower) {
    const runs: [number, number][] = [];
    let start = -1;
    for (let x = left; x <= right + 1; x++) {
      const on = x <= right && mask[y * width + x] === 1;
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        if (x - start >= boxWidth * 0.08) runs.push([start, x - 1]);
        start = -1;
      }
    }
    const gapAtCentre = runs.some((run, k) =>
      k > 0 && runs[k - 1][1] < centre + boxWidth * 0.15 && run[0] > centre - boxWidth * 0.15);
    if (gapAtCentre) split++;
  }
  if (aspect < 0.95 && split > lower.length * 0.5) return "pants";
  if (aspect < 0.5) return "pants";

  const meanWidth = (list: number[]) =>
    list.reduce((sum, y) => {
      let n = 0;
      for (let x = left; x <= right; x++) n += mask[y * width + x];
      return sum + n;
    }, 0) / Math.max(1, list.length);

  if (meanWidth(rows(0.8, 0.95)) > meanWidth(rows(0.05, 0.2)) * 1.35) {
    return aspect < 0.75 ? "dress" : "skirt";
  }
  return aspect >= 1.2 ? "t-shirt" : "shirt";
}

export function analyzePixels(data: Uint8ClampedArray, width: number, height: number): ImageAnalysis {
  const total = width * height;
  const mask = findForeground(data, width, height);
  const inCentre = (i: number) => {
    const x = i % width;
    const y = Math.floor(i / width);
    return x > width * 0.3 && x < width * 0.7 && y > height * 0.3 && y < height * 0.7 && data[i * 4 + 3] >= 200;
  };
  const rgb = dominantRgb(data, mask ? (i) => mask[i] === 1 : inCentre, total);

  if (!rgb) {
    return { hex: "#808080", name: "Dark Gray", hsl: [0, 0, 50], clothType: "shirt" };
  }

  const [r, g, b] = rgb;
  const hex = `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  const hsl = rgbToHsl(r, g, b);
  const clothType = mask ? guessClothType(mask, width, height) : "shirt";

  return { hex, name: getColorName(hsl), hsl, clothType };
}

export function analyzeImage(img: HTMLImageElement): ImageAnalysis {
  // Keep the aspect ratio so the outline is not stretched.
  const scale = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, width, height);
  return analyzePixels(ctx.getImageData(0, 0, width, height).data, width, height);
}

/** Choices offered when the guess is wrong. */
export const COLOR_CHOICES: { name: string; hex: string }[] = [
  { name: "Black", hex: "#1a1a1a" }, { name: "White", hex: "#f5f5f5" },
  { name: "Light Gray", hex: "#bdbdbd" }, { name: "Dark Gray", hex: "#4a4a4a" },
  { name: "Beige", hex: "#d6c3a5" }, { name: "Brown", hex: "#7a4a2b" },
  { name: "Navy", hex: "#1b2a4a" }, { name: "Blue", hex: "#2f6bd6" },
  { name: "Light Blue", hex: "#9cc3f0" }, { name: "Teal", hex: "#1f8a8a" },
  { name: "Green", hex: "#2e7d4f" }, { name: "Light Green", hex: "#a8d8a0" },
  { name: "Olive", hex: "#6b7030" }, { name: "Yellow", hex: "#f2c230" },
  { name: "Orange", hex: "#e8772e" }, { name: "Peach", hex: "#f7b89c" },
  { name: "Red", hex: "#c8202f" }, { name: "Maroon", hex: "#6e1423" },
  { name: "Pink", hex: "#ee8fb0" }, { name: "Magenta", hex: "#b0307a" },
  { name: "Lavender", hex: "#b9a7e0" }, { name: "Purple", hex: "#6a3fa0" },
];

export const CLOTH_LABELS: Record<ClothType, string> = {
  shirt: "Shirt", "t-shirt": "T-Shirt", pants: "Pants", jacket: "Jacket", dress: "Dress",
  skirt: "Skirt", hoodie: "Hoodie", kurta: "Kurta", saree: "Saree",
};

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

function getColorName(hsl: [number, number, number]): string {
  const [h, s, l] = hsl;
  if (l < 15) return "Black";
  if (l > 85 && s < 15) return "White";
  if (s < 12) return l < 50 ? "Dark Gray" : "Light Gray";
  if (l < 30 && h >= 200 && h <= 260) return "Navy";
  if (h >= 20 && h < 55 && l >= 65 && s < 60) return "Beige";
  if (l < 20) {
    if (h >= 200 && h <= 260) return "Navy";
    if (h >= 0 && h <= 30) return "Maroon";
    return "Dark";
  }
  if (h < 15 || h >= 345) return l > 60 ? "Pink" : s > 50 ? "Red" : "Brown";
  if (h < 40) return l > 55 ? "Peach" : s > 40 ? "Orange" : "Brown";
  if (h < 70) return l > 55 ? "Yellow" : "Olive";
  if (h < 160) return l > 55 ? "Light Green" : "Green";
  if (h < 200) return l > 55 ? "Cyan" : "Teal";
  if (h < 260) return l > 55 ? "Light Blue" : "Blue";
  if (h < 300) return l > 55 ? "Lavender" : "Purple";
  return l > 55 ? "Pink" : "Magenta";
}

export interface ColorSuggestion {
  itemType: string;
  colorName: string;
  colorHex: string;
}

export function getColorCombinations(
  clothType: ClothType,
  detectedColor: string,
  gender: "men" | "women"
): ColorSuggestion[] {
  const colorCombos: Record<string, { men: ColorSuggestion[]; women: ColorSuggestion[] }> = {
    White: {
      men: [
        { itemType: "Pants", colorName: "Navy Blue", colorHex: "#1B2A4A" },
        { itemType: "Pants", colorName: "Charcoal Gray", colorHex: "#36454F" },
        { itemType: "Pants", colorName: "Beige", colorHex: "#C8B88A" },
        { itemType: "Shoes", colorName: "White Sneakers", colorHex: "#F5F5F5" },
        { itemType: "Shoes", colorName: "Brown Leather", colorHex: "#8B4513" },
        { itemType: "Shoes", colorName: "Black", colorHex: "#1A1A1A" },
      ],
      women: [
        { itemType: "Pants", colorName: "High-Waist Black", colorHex: "#1A1A1A" },
        { itemType: "Skirt", colorName: "Blush Pink", colorHex: "#DE98AB" },
        { itemType: "Pants", colorName: "Light Blue Denim", colorHex: "#6CA0DC" },
        { itemType: "Shoes", colorName: "Nude Heels", colorHex: "#D2B48C" },
        { itemType: "Shoes", colorName: "White Sneakers", colorHex: "#F5F5F5" },
        { itemType: "Shoes", colorName: "Red Flats", colorHex: "#C41E3A" },
      ],
    },
    Black: {
      men: [
        { itemType: "Pants", colorName: "Dark Gray", colorHex: "#4A4A4A" },
        { itemType: "Pants", colorName: "Khaki", colorHex: "#C3B091" },
        { itemType: "Pants", colorName: "White", colorHex: "#F0F0F0" },
        { itemType: "Shoes", colorName: "Black Formal", colorHex: "#0D0D0D" },
        { itemType: "Shoes", colorName: "White Sneakers", colorHex: "#F5F5F5" },
        { itemType: "Shoes", colorName: "Burgundy", colorHex: "#722F37" },
      ],
      women: [
        { itemType: "Pants", colorName: "White Wide-Leg", colorHex: "#FAFAFA" },
        { itemType: "Skirt", colorName: "Leopard Print", colorHex: "#C19A6B" },
        { itemType: "Pants", colorName: "Red", colorHex: "#C41E3A" },
        { itemType: "Shoes", colorName: "Gold Heels", colorHex: "#CFB53B" },
        { itemType: "Shoes", colorName: "Black Boots", colorHex: "#1A1A1A" },
        { itemType: "Shoes", colorName: "Nude Pumps", colorHex: "#D2B48C" },
      ],
    },
    Blue: {
      men: [
        { itemType: "Pants", colorName: "Beige Chinos", colorHex: "#C8B88A" },
        { itemType: "Pants", colorName: "White", colorHex: "#F0F0F0" },
        { itemType: "Pants", colorName: "Dark Navy", colorHex: "#1B2A4A" },
        { itemType: "Shoes", colorName: "Brown Loafers", colorHex: "#8B4513" },
        { itemType: "Shoes", colorName: "White Sneakers", colorHex: "#F5F5F5" },
        { itemType: "Shoes", colorName: "Tan", colorHex: "#D2B48C" },
      ],
      women: [
        { itemType: "Pants", colorName: "White Skinny", colorHex: "#FAFAFA" },
        { itemType: "Skirt", colorName: "Mustard Yellow", colorHex: "#E1AD01" },
        { itemType: "Pants", colorName: "Coral", colorHex: "#FF7F50" },
        { itemType: "Shoes", colorName: "Nude Sandals", colorHex: "#D2B48C" },
        { itemType: "Shoes", colorName: "White Platforms", colorHex: "#F5F5F5" },
        { itemType: "Shoes", colorName: "Silver", colorHex: "#C0C0C0" },
      ],
    },
    Red: {
      men: [
        { itemType: "Pants", colorName: "Dark Blue Denim", colorHex: "#1B3A5C" },
        { itemType: "Pants", colorName: "Black", colorHex: "#1A1A1A" },
        { itemType: "Pants", colorName: "Charcoal", colorHex: "#36454F" },
        { itemType: "Shoes", colorName: "White Sneakers", colorHex: "#F5F5F5" },
        { itemType: "Shoes", colorName: "Black", colorHex: "#1A1A1A" },
        { itemType: "Shoes", colorName: "Gray", colorHex: "#808080" },
      ],
      women: [
        { itemType: "Pants", colorName: "Black Slim", colorHex: "#1A1A1A" },
        { itemType: "Skirt", colorName: "Black Mini", colorHex: "#1A1A1A" },
        { itemType: "Pants", colorName: "White", colorHex: "#FAFAFA" },
        { itemType: "Shoes", colorName: "Black Heels", colorHex: "#1A1A1A" },
        { itemType: "Shoes", colorName: "Nude Pumps", colorHex: "#D2B48C" },
        { itemType: "Shoes", colorName: "Gold Sandals", colorHex: "#CFB53B" },
      ],
    },
    Green: {
      men: [
        { itemType: "Pants", colorName: "Beige", colorHex: "#C8B88A" },
        { itemType: "Pants", colorName: "Dark Brown", colorHex: "#5C4033" },
        { itemType: "Pants", colorName: "Navy", colorHex: "#1B2A4A" },
        { itemType: "Shoes", colorName: "Brown", colorHex: "#8B4513" },
        { itemType: "Shoes", colorName: "White", colorHex: "#F5F5F5" },
        { itemType: "Shoes", colorName: "Tan", colorHex: "#D2B48C" },
      ],
      women: [
        { itemType: "Pants", colorName: "White", colorHex: "#FAFAFA" },
        { itemType: "Skirt", colorName: "Gold", colorHex: "#CFB53B" },
        { itemType: "Pants", colorName: "Blush Pink", colorHex: "#DE98AB" },
        { itemType: "Shoes", colorName: "Nude", colorHex: "#D2B48C" },
        { itemType: "Shoes", colorName: "Gold Heels", colorHex: "#CFB53B" },
        { itemType: "Shoes", colorName: "Brown Boots", colorHex: "#8B4513" },
      ],
    },
  };

  // Fallback combos
  const fallback: { men: ColorSuggestion[]; women: ColorSuggestion[] } = {
    men: [
      { itemType: "Pants", colorName: "Navy Blue", colorHex: "#1B2A4A" },
      { itemType: "Pants", colorName: "Black", colorHex: "#1A1A1A" },
      { itemType: "Pants", colorName: "Beige", colorHex: "#C8B88A" },
      { itemType: "Shoes", colorName: "White Sneakers", colorHex: "#F5F5F5" },
      { itemType: "Shoes", colorName: "Brown", colorHex: "#8B4513" },
      { itemType: "Shoes", colorName: "Black", colorHex: "#1A1A1A" },
    ],
    women: [
      { itemType: "Pants", colorName: "Black", colorHex: "#1A1A1A" },
      { itemType: "Skirt", colorName: "White", colorHex: "#FAFAFA" },
      { itemType: "Pants", colorName: "Beige", colorHex: "#C8B88A" },
      { itemType: "Shoes", colorName: "Nude", colorHex: "#D2B48C" },
      { itemType: "Shoes", colorName: "Black Heels", colorHex: "#1A1A1A" },
      { itemType: "Shoes", colorName: "White Sneakers", colorHex: "#F5F5F5" },
    ],
  };

  // Map detected color name to our combo keys
  const aliases: Record<string, string> = { Navy: "Blue", Maroon: "Red" };
  const lookup = (aliases[detectedColor] ?? detectedColor).toLowerCase();
  const colorKey = Object.keys(colorCombos).find((k) => lookup.includes(k.toLowerCase()));

  const combos = colorKey ? colorCombos[colorKey] : fallback;

  // A bottom gets tops suggested, and a dress or saree gets no second bottom.
  const replacement =
    clothType === "pants" || clothType === "skirt" ? (gender === "men" ? "Shirt" : "Top")
    : clothType === "dress" ? "Jacket"
    : clothType === "saree" ? "Blouse"
    : null;

  const seen = new Set<string>();
  return combos[gender]
    .map((s) => {
      if (!replacement || (s.itemType !== "Pants" && s.itemType !== "Skirt")) return s;
      const colorName = s.colorName
        .replace(/\b(High-Waist|Wide-Leg|Skinny|Slim|Mini|Chinos|Denim|Print)\b/g, "")
        .trim();
      return { ...s, colorName, itemType: replacement };
    })
    .filter((s) => {
      const key = `${s.colorName}-${s.itemType}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

const safeSearchQuery = (value: string, max = 60) =>
  encodeURIComponent(value.replace(/[^a-zA-Z0-9\s-]/g, "").replace(/\s+/g, " ").trim().slice(0, max));

const safePathSegment = (value: string) =>
  value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

/** The photographed piece, the tapped match, and one match from the other group. */
export function buildOutfit(base: string, picked: ColorSuggestion, all: ColorSuggestion[]): string[] {
  const isShoe = (s: ColorSuggestion) => /shoe|sneaker|heel|boot|sandal/i.test(s.itemType);
  const other = all.find((s) => isShoe(s) !== isShoe(picked));
  return [base, ...[picked, other].filter(Boolean).map((s) => `${s!.colorName} ${s!.itemType}`)];
}

export function getShoppingLinks(
  colorName: string,
  itemType: string,
  gender: "men" | "women",
  outfit?: string[]
): { store: string; url: string; icon: string }[] {
  const genderQuery = gender === "men" ? "men" : "women";
  const item = itemType.split("/")[0].trim();
  const query = safeSearchQuery(`${colorName} ${item} for ${genderQuery}`);
  const outfitQuery = outfit ? safeSearchQuery(`${outfit.join(" ")} outfit ${genderQuery}`, 140) : query;
  const safeItemPath = safePathSegment(item);

  return [
    {
      store: "Pinterest",
      url: `https://www.pinterest.com/search/pins/?q=${outfitQuery}`,
      icon: "push_pin",
    },
    {
      store: "Amazon India",
      url: `https://www.amazon.in/s?k=${query}`,
      icon: "shopping_cart",
    },
    {
      store: "Myntra",
      url: `https://www.myntra.com/${genderQuery}-${safeItemPath}?rawQuery=${query}`,
      icon: "checkroom",
    },
    {
      store: "Flipkart",
      url: `https://www.flipkart.com/search?q=${query}`,
      icon: "storefront",
    },
  ];
}

const fashionPreviewImages: Record<string, string[]> = {
  shirt: [
    "https://images.unsplash.com/photo-1512436991641-6745cdb1723f?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1495121605193-b116b5b9c8ce?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1520975911072-0ccdb0dd2a78?auto=format&fit=crop&w=400&q=80",
  ],
  "t-shirt": [
    "https://images.unsplash.com/photo-1472214103451-9374bd1c798e?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1512436991641-6745cdb1723f?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1495121605193-b116b5b9c8ce?auto=format&fit=crop&w=400&q=80",
  ],
  pants: [
    "https://images.unsplash.com/photo-1512436991641-6745cdb1723f?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1521335629791-ce4aec67ddaf?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1562158070-4c41b44f2ffc?auto=format&fit=crop&w=400&q=80",
  ],
  jacket: [
    "https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1520975911072-0ccdb0dd2a78?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1503341455253-b2e723bb3dbb?auto=format&fit=crop&w=400&q=80",
  ],
  dress: [
    "https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1520975911072-0ccdb0dd2a78?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1495121605193-b116b5b9c8ce?auto=format&fit=crop&w=400&q=80",
  ],
  skirt: [
    "https://images.unsplash.com/photo-1520975911072-0ccdb0dd2a78?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1495121605193-b116b5b9c8ce?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=400&q=80",
  ],
  hoodie: [
    "https://images.unsplash.com/photo-1512436991641-6745cdb1723f?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1521335629791-ce4aec67ddaf?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=400&q=80",
  ],
  kurta: [
    "https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1520975911072-0ccdb0dd2a78?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1495121605193-b116b5b9c8ce?auto=format&fit=crop&w=400&q=80",
  ],
  saree: [
    "https://images.unsplash.com/photo-1495121605193-b116b5b9c8ce?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1520975911072-0ccdb0dd2a78?auto=format&fit=crop&w=400&q=80",
  ],
  default: [
    "https://images.unsplash.com/photo-1512436991641-6745cdb1723f?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1521335629791-ce4aec67ddaf?auto=format&fit=crop&w=400&q=80",
    "https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=400&q=80",
  ],
};


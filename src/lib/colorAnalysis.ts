export type ClothType = "shirt" | "t-shirt" | "pants" | "jacket" | "dress" | "skirt" | "hoodie" | "kurta" | "saree";

export interface ImageAnalysis {
  hex: string;
  name: string;
  hsl: [number, number, number];
  clothType: ClothType;
}

type RGB = [number, number, number];

const distance = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

type Lab = [number, number, number];

function toLab([r, g, b]: RGB): Lab {
  const lin = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const R = lin(r), G = lin(g), B = lin(b);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Lightness counts for less, so creases and shadows stay with their surface. */
const apart = (p: Lab, q: Lab) => Math.hypot((p[0] - q[0]) * LIGHTNESS_WEIGHT, p[1] - q[1], p[2] - q[2]);
const LIGHTNESS_WEIGHT = 0.6;

function cluster(points: Lab[], weights: number[], k: number) {
  if (!points.length) return [];
  const centres: Lab[] = [points[0]];
  while (centres.length < Math.min(k, points.length)) {
    let far = 0, best = -1;
    points.forEach((p, i) => {
      const d = Math.min(...centres.map((c) => apart(p, c)));
      if (d > best) { best = d; far = i; }
    });
    centres.push(points[far]);
  }
  let share: number[] = [];
  for (let round = 0; round < 8; round++) {
    const sums = centres.map(() => [0, 0, 0, 0]);
    points.forEach((p, i) => {
      let at = 0, best = Infinity;
      centres.forEach((c, j) => { const d = apart(p, c); if (d < best) { best = d; at = j; } });
      const s = sums[at], w = weights[i];
      s[0] += p[0] * w; s[1] += p[1] * w; s[2] += p[2] * w; s[3] += w;
    });
    sums.forEach((s, j) => { if (s[3]) centres[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
    share = sums.map((s) => s[3]);
  }
  const total = share.reduce((a, b) => a + b, 0);
  return centres.map((centre, j) => ({ centre, share: share[j] / total }));
}

/**
 * Splits the photo into background and garment. Background colours are read
 * from the whole border and flood-filled inwards, so a patterned floor or a
 * bed sheet is not averaged into the garment colour.
 * Returns null when nothing stands out (the garment fills the frame).
 */
function findForeground(data: Uint8ClampedArray, width: number, height: number, lab: Lab[]): Uint8Array | null {
  const total = width * height;
  const ring = Math.max(2, Math.round(Math.min(width, height) * 0.04));
  const border: Lab[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const edge = x < ring || y < ring || x >= width - ring || y >= height - ring;
      if (edge && data[(y * width + x) * 4 + 3] >= 200) border.push(lab[y * width + x]);
    }
  }
  const grounds = cluster(border, border.map(() => 1), 4).filter((c) => c.share >= 0.08);
  const toGround = (p: Lab) => Math.min(...grounds.map((g) => apart(p, g.centre)), Infinity);

  const background = new Uint8Array(total);
  const queue: number[] = [];
  const mark = (i: number) => { background[i] = 1; queue.push(i); };
  const near = 14, soft = 26, step = 4;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x > 0 && y > 0 && x < width - 1 && y < height - 1) continue;
      const i = y * width + x;
      if (data[i * 4 + 3] < 200 || toGround(lab[i]) < near) mark(i);
    }
  }
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % width;
    const y = (i - x) / width;
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (background[j]) continue;
      const d = toGround(lab[j]);
      // The second rule follows soft shadows and lighting gradients.
      if (data[j * 4 + 3] < 200 || d < near || (d < soft && apart(lab[j], lab[i]) < step)) mark(j);
    }
  }

  const mask = new Uint8Array(total);
  let count = 0;
  for (let i = 0; i < total; i++) if (!background[i] && data[i * 4 + 3] >= 200) { mask[i] = 1; count++; }
  return count >= total * 0.08 ? mask : null;
}

/** The colour covering most of the garment, trusting the middle of the photo more. */
function dominantRgb(data: Uint8ClampedArray, width: number, height: number, lab: Lab[], include: (i: number) => boolean): RGB | null {
  const points: Lab[] = [], weights: number[] = [], at: number[] = [];
  const sigma = 0.25;
  for (let i = 0; i < width * height; i++) {
    if (!include(i)) continue;
    const dx = ((i % width) + 0.5) / width - 0.5;
    const dy = (Math.floor(i / width) + 0.5) / height - 0.5;
    points.push(lab[i]); at.push(i);
    weights.push(Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma)));
  }
  const found = cluster(points, weights, 3);
  if (!found.length) return null;
  const top = found.reduce((a, b) => (b.share > a.share ? b : a)).centre;
  const sum = [0, 0, 0, 0];
  points.forEach((p, n) => {
    if (apart(p, top) > 14) return;
    const i = at[n] * 4, w = weights[n];
    sum[0] += data[i] * w; sum[1] += data[i + 1] * w; sum[2] += data[i + 2] * w; sum[3] += w;
  });
  return [Math.round(sum[0] / sum[3]), Math.round(sum[1] / sum[3]), Math.round(sum[2] / sum[3])];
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
  const lab: Lab[] = [];
  for (let i = 0; i < total; i++) lab.push(toLab([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]));
  const mask = findForeground(data, width, height, lab);
  const inCentre = (i: number) => {
    const x = i % width;
    const y = Math.floor(i / width);
    return x > width * 0.3 && x < width * 0.7 && y > height * 0.3 && y < height * 0.7 && data[i * 4 + 3] >= 200;
  };
  const rgb = dominantRgb(data, width, height, lab, mask ? (i) => mask[i] === 1 : inCentre);

  if (!rgb) {
    return { hex: "#808080", name: "Dark Gray", hsl: [0, 0, 50], clothType: "shirt" };
  }

  const [r, g, b] = rgb;
  const hex = `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  const hsl = rgbToHsl(r, g, b);
  const clothType = mask ? guessClothType(mask, width, height) : "shirt";

  return { hex, name: getColorName(hsl, toLab(rgb)), hsl, clothType };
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

function getColorName(hsl: [number, number, number], lab: Lab): string {
  const [h, s, l] = hsl;
  // Nearly colourless shades are named by lightness, so a shaded white is not called blue.
  if (Math.hypot(lab[1], lab[2]) < 5) {
    return lab[0] < 22 ? "Black" : lab[0] < 45 ? "Dark Gray" : lab[0] < 80 ? "Light Gray" : "White";
  }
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


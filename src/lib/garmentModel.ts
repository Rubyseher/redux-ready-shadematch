/**
 * Guesses the type of clothing with a small neural network that runs in the
 * browser, so the photo never leaves the device. Trained on the CC0 dataset
 * alexeygrigorev/clothing-dataset-small. It cannot tell hoodies, kurtas or
 * sarees apart; the user picks those.
 */
import type { ClothType } from "./colorAnalysis";

const CLASSES = ["t-shirt", "shirt", "pants", "dress", "skirt", "jacket", "shoes"] as const;
export type Garment = ClothType | "shoes";

const SIZE = 112;
/** Output channels and stride of each depthwise + pointwise block. */
const BLOCKS: [channels: number, stride: number][] = [
  [48, 1], [64, 2], [64, 1], [128, 2], [128, 1], [128, 1], [192, 2], [192, 1], [256, 1],
];
const STEM = 24;

interface Layer { weights: Float32Array; bias: Float32Array }
export interface Model { stem: Layer; blocks: [Layer, Layer][]; head: Layer }

/** The file holds half-precision floats, layer by layer. */
export function parseModel(buffer: ArrayBuffer): Model {
  const view = new DataView(buffer);
  let at = 0;
  const read = (n: number) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++, at += 2) {
      const h = view.getUint16(at, true);
      const exp = (h >> 10) & 31, frac = h & 1023, sign = h & 0x8000 ? -1 : 1;
      out[i] = sign * (exp ? (1 + frac / 1024) * 2 ** (exp - 15) : (frac / 1024) * 2 ** -14);
    }
    return out;
  };
  const layer = (weights: number, bias: number): Layer => ({ weights: read(weights), bias: read(bias) });

  const stem = layer(9 * 3 * STEM, STEM);
  let channels = STEM;
  const blocks = BLOCKS.map(([next]) => {
    const pair: [Layer, Layer] = [layer(9 * channels, channels), layer(channels * next, next)];
    channels = next;
    return pair;
  });
  const head = layer(channels * CLASSES.length, CLASSES.length);
  if (at !== buffer.byteLength) throw new Error("Unexpected model file");
  return { stem, blocks, head };
}

interface Map3 { data: Float32Array; size: number; channels: number }

/** 3×3 convolution with "same" padding and ReLU; depthwise when `out` is 0. */
function conv3(input: Map3, layer: Layer, stride: number, out: number): Map3 {
  const { data, size, channels } = input;
  const depthwise = out === 0;
  const outChannels = depthwise ? channels : out;
  const outSize = Math.ceil(size / stride);
  const before = Math.floor(Math.max((outSize - 1) * stride + 3 - size, 0) / 2);
  const result = new Float32Array(outSize * outSize * outChannels);
  const w = layer.weights;

  for (let y = 0; y < outSize; y++) {
    for (let x = 0; x < outSize; x++) {
      const base = (y * outSize + x) * outChannels;
      for (let c = 0; c < outChannels; c++) result[base + c] = layer.bias[c];
      for (let ky = 0; ky < 3; ky++) {
        const iy = y * stride + ky - before;
        if (iy < 0 || iy >= size) continue;
        for (let kx = 0; kx < 3; kx++) {
          const ix = x * stride + kx - before;
          if (ix < 0 || ix >= size) continue;
          const from = (iy * size + ix) * channels;
          const k = ky * 3 + kx;
          if (depthwise) {
            const at = k * channels;
            for (let c = 0; c < channels; c++) result[base + c] += data[from + c] * w[at + c];
          } else {
            for (let i = 0; i < channels; i++) {
              const v = data[from + i];
              const at = (k * channels + i) * outChannels;
              for (let c = 0; c < outChannels; c++) result[base + c] += v * w[at + c];
            }
          }
        }
      }
      for (let c = 0; c < outChannels; c++) if (result[base + c] < 0) result[base + c] = 0;
    }
  }
  return { data: result, size: outSize, channels: outChannels };
}

/** 1×1 convolution with ReLU. */
function pointwise(input: Map3, layer: Layer, out: number): Map3 {
  const { data, size, channels } = input;
  const result = new Float32Array(size * size * out);
  const w = layer.weights;
  for (let p = 0; p < size * size; p++) {
    const base = p * out;
    for (let c = 0; c < out; c++) result[base + c] = layer.bias[c];
    for (let i = 0; i < channels; i++) {
      const v = data[p * channels + i];
      if (v === 0) continue;
      const at = i * out;
      for (let c = 0; c < out; c++) result[base + c] += v * w[at + c];
    }
    for (let c = 0; c < out; c++) if (result[base + c] < 0) result[base + c] = 0;
  }
  return { data: result, size, channels: out };
}

/**
 * Pads the photo to a square with its border colour, so shapes are not
 * stretched, then shrinks it with a triangle filter as in training.
 */
function prepare(rgba: Uint8ClampedArray, width: number, height: number): Float32Array {
  const edge: number[][] = [[], [], []];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const times = Number(y === 0) + Number(y === height - 1) + Number(x === 0) + Number(x === width - 1);
      for (let t = 0; t < times; t++) for (let c = 0; c < 3; c++) edge[c].push(rgba[(y * width + x) * 4 + c]);
    }
  }
  const fill = edge.map((values) => {
    values.sort((a, b) => a - b);
    const mid = values.length >> 1;
    return Math.floor(values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2);
  });

  const side = Math.max(width, height);
  const left = Math.floor((side - width) / 2), top = Math.floor((side - height) / 2);
  const scale = side / SIZE, reach = Math.max(scale, 1);
  const taps = Array.from({ length: SIZE }, (_, i) => {
    const centre = (i + 0.5) * scale;
    const from = Math.max(Math.floor(centre - reach + 0.5), 0);
    const to = Math.min(Math.floor(centre + reach + 0.5), side);
    const weights: number[] = [];
    for (let j = from; j < to; j++) weights.push(Math.max(0, 1 - Math.abs((j - centre + 0.5) / reach)));
    const total = weights.reduce((a, b) => a + b, 0);
    return { from, weights: weights.map((v) => v / total) };
  });

  const across = new Float32Array(side * SIZE * 3);
  for (let y = 0; y < side; y++) {
    const inRow = y >= top && y < top + height;
    for (let x = 0; x < SIZE; x++) {
      const { from, weights } = taps[x];
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = 0; k < weights.length; k++) {
          const sx = from + k - left;
          sum += weights[k] * (inRow && sx >= 0 && sx < width ? rgba[((y - top) * width + sx) * 4 + c] : fill[c]);
        }
        across[(y * SIZE + x) * 3 + c] = Math.round(sum);
      }
    }
  }

  const out = new Float32Array(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y++) {
    const { from, weights } = taps[y];
    for (let x = 0; x < SIZE * 3; x++) {
      let sum = 0;
      for (let k = 0; k < weights.length; k++) sum += weights[k] * across[(from + k) * SIZE * 3 + x];
      out[y * SIZE * 3 + x] = Math.round(sum) / 127.5 - 1;
    }
  }
  return out;
}

/** A score for each class; the highest is the guess. */
export function scoreGarment(model: Model, rgba: Uint8ClampedArray, width: number, height: number): number[] {
  let x = conv3({ data: prepare(rgba, width, height), size: SIZE, channels: 3 }, model.stem, 2, STEM);
  BLOCKS.forEach(([channels, stride], i) => {
    const [depth, point] = model.blocks[i];
    x = pointwise(conv3(x, depth, stride, 0), point, channels);
  });

  const pixels = x.size * x.size;
  const pooled = new Float32Array(x.channels);
  for (let i = 0; i < x.data.length; i++) pooled[i % x.channels] += x.data[i] / pixels;

  return CLASSES.map((_, o) =>
    pooled.reduce((sum, v, i) => sum + v * model.head.weights[i * CLASSES.length + o], model.head.bias[o]));
}

export function bestGarment(scores: number[], allowShoes: boolean): Garment {
  const allowed = CLASSES.map((name, i) => ({ name, score: scores[i] })).filter((c) => allowShoes || c.name !== "shoes");
  return allowed.reduce((a, b) => (b.score > a.score ? b : a)).name;
}

let loading: Promise<Model> | null = null;

function loadModel(): Promise<Model> {
  loading ??= fetch(`${import.meta.env.BASE_URL}models/garment-v1.bin`)
    .then((res) => {
      if (!res.ok) throw new Error(`Model download failed: ${res.status}`);
      return res.arrayBuffer();
    })
    .then(parseModel)
    .catch((error) => {
      loading = null; // try again with the next photo
      throw error;
    });
  return loading;
}

/** Returns null when the model cannot be used, such as when offline. */
export async function guessGarment(img: HTMLImageElement, allowShoes: boolean): Promise<Garment | null> {
  try {
    const model = await loadModel();
    const scale = Math.min(1, 448 / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, width, height);
    return bestGarment(scoreGarment(model, ctx.getImageData(0, 0, width, height).data, width, height), allowShoes);
  } catch (error) {
    console.warn("Clothing model unavailable", error);
    return null;
  }
}

import { GoogleGenerativeAI } from "@google/generative-ai";
import { CLOTH_LABELS, COLOR_CHOICES, type ClothType } from "./colorAnalysis";
import { missingSlots, SLOT_LABELS, type Suggestion } from "./outfit";

const API_KEY = import.meta.env.VITE_GEMINI_API_KEY;
const MODEL =
  import.meta.env.VITE_GEMINI_MODEL?.trim() ||
  // Cost-efficient default. The 2.0 models were shut down on 1 June 2026.
  "gemini-3.1-flash-lite";

let genAI: GoogleGenerativeAI | null = null;
const suggestionCache = new Map<string, Suggestion[]>();
let lastRequestAt = 0;
const MIN_REQUEST_GAP_MS = 3000; // basic throttling to avoid hitting RPM hard limits

function isSafeString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 80;
}

function isValidHexColor(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.test(value.trim())
  );
}

function isValidSuggestion(suggestion: unknown): suggestion is Suggestion {
  return (
    typeof suggestion === "object" &&
    suggestion !== null &&
    ["top", "bottom", "layer", "shoes"].includes((suggestion as any).slot) &&
    isSafeString((suggestion as any).itemType) &&
    isSafeString((suggestion as any).colorName) &&
    isValidHexColor((suggestion as any).colorHex)
  );
}

function getGenAI(): GoogleGenerativeAI | null {
  if (!API_KEY || API_KEY === "your_gemini_api_key_here") return null;
  if (!genAI) genAI = new GoogleGenerativeAI(API_KEY);
  return genAI;
}

/** Models tried in order when the configured one has no quota on this key's
 *  project. A 429 for one model says nothing about the others, since free-tier
 *  allocation is granted per model. */
const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-2.5-flash"];

const modelCandidates = () => [MODEL, ...FALLBACK_MODELS.filter((m) => m !== MODEL)];

/** Note: "rate" alone would match "generateContent" in the error URL, marking
 *  every failure retryable. Match the phrases that actually denote throttling. */
function isRateLimited(error: any) {
  const status = error?.status ?? error?.cause?.status;
  const message = error?.message?.toLowerCase?.() || "";
  return (
    status === 429 ||
    message.includes("429") ||
    message.includes("quota") ||
    message.includes("rate limit") ||
    message.includes("resource_exhausted")
  );
}

function isModelUnavailable(error: any) {
  const status = error?.status ?? error?.cause?.status;
  const message = error?.message?.toLowerCase?.() || "";
  return status === 404 || message.includes("not found") || message.includes("not supported");
}

async function generateWithRetry(model: ReturnType<GoogleGenerativeAI["getGenerativeModel"]>, prompt: string) {
  const maxRetries = 2;
  let lastError: unknown;
  for (let i = 0; i <= maxRetries; i++) {
    try {
      return await model.generateContent(prompt);
    } catch (error: any) {
      lastError = error;
      if (isRateLimited(error) && i < maxRetries) {
        const delay = Math.pow(2, i) * 1000; // 1s, 2s
        await new Promise((res) => setTimeout(res, delay));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

export async function getAIColorSuggestions(
  clothType: ClothType,
  detectedColor: string,
  gender: "men" | "women"
): Promise<Suggestion[] | null> {
  const ai = getGenAI();
  if (!ai) return null; // fallback to rule-based

  // Cache key to avoid duplicate calls for the same input in one session
  const cacheKey = `${clothType}-${detectedColor}-${gender}`;
  const cached = suggestionCache.get(cacheKey);
  if (cached) return cached;

  // Basic throttle to respect RPM limits
  const wait = lastRequestAt + MIN_REQUEST_GAP_MS - Date.now();
  lastRequestAt = Date.now() + Math.max(0, wait);
  if (wait > 0) await new Promise((res) => setTimeout(res, wait));

  const slots = missingSlots(clothType);
  const prompt = `You are a fashion color coordination expert. A user has a ${gender}'s ${clothType} in ${detectedColor}.

Complete the outfit. For each of these pieces, suggest exactly 3 colours: ${slots.map((s) => `"${s}" (${SLOT_LABELS[s]})`).join(", ")}.
Use colour theory. A jacket must contrast with the shirt under it, and the shoes should tie in with the jacket or bottoms.

Return ONLY a JSON array, no extra text. Each element has slot (one of ${slots.join(", ")}), itemType (for example "Shirt", "Pants", "Skirt", "Jacket", "Shoes"), colorName and colorHex. Example:
[{"slot":"shoes","itemType":"Shoes","colorName":"White","colorHex":"#F5F5F5"}]`;

  try {
    // Walk the candidate list until one has quota. A 429/404 costs nothing
    // against the free tier, since the request never ran.
    let result: Awaited<ReturnType<typeof generateWithRetry>> | undefined;
    let lastError: unknown;
    for (const candidate of modelCandidates()) {
      try {
        console.log("🤖 Calling Gemini API with model:", candidate);
        const model = ai.getGenerativeModel({
          model: candidate,
          generationConfig: { maxOutputTokens: 4096, temperature: 0.7 },
        });
        result = await generateWithRetry(model, prompt);
        break;
      } catch (error) {
        lastError = error;
        if (isRateLimited(error) || isModelUnavailable(error)) {
          console.warn(`🤖 "${candidate}" unavailable on this key, trying next model…`);
          continue;
        }
        throw error;
      }
    }
    if (!result) throw lastError;

    const finishReason = result.response.candidates?.[0]?.finishReason;
    console.log("🤖 Gemini finish reason:", finishReason);
    
    if (finishReason === "MAX_TOKENS") {
      console.warn("🤖 Gemini output truncated");
      return null;
    }
    const text = result.response.text().trim();
    console.log("🤖 Gemini raw response:", text.slice(0, 200));
    
    // Extract JSON from response (handle markdown code blocks)
    let cleaned = text
      .replace(/```json\s*/gi, "")
      .replace(/```\s*/g, "")
      .trim();
    
    const jsonMatch = cleaned.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      console.error("🤖 No JSON array found in response");
      return null;
    }

    // Clean common JSON issues
    let jsonStr = jsonMatch[0]
      .replace(/,\s*]/g, "]")  // trailing commas
      .replace(/,\s*}/g, "}")
      .replace(/[\x00-\x1F\x7F]/g, ""); // control characters

    const parsed = JSON.parse(jsonStr) as unknown;
    console.log("🤖 Parsed suggestions:", Array.isArray(parsed) ? parsed.length : 0);

    if (!Array.isArray(parsed) || parsed.length === 0) {
      console.error("🤖 Invalid parsed structure");
      return null;
    }

    const validSuggestions = parsed.filter(isValidSuggestion).map((suggestion) => ({
      slot: suggestion.slot,
      itemType: suggestion.itemType.trim(),
      colorName: suggestion.colorName.trim(),
      colorHex: suggestion.colorHex.trim(),
    }));
    const finalSuggestions = slots.flatMap((slot) => validSuggestions.filter((v) => v.slot === slot).slice(0, 3));

    // An answer that skips a piece is not usable; the built-in rules take over.
    if (slots.some((slot) => !finalSuggestions.some((v) => v.slot === slot))) {
      console.error("🤖 Suggestions failed validation");
      return null;
    }

    suggestionCache.set(cacheKey, finalSuggestions);
    console.log("✅ AI suggestions ready!");
    return finalSuggestions;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isQuota =
      message.includes("429") ||
      message.toLowerCase().includes("quota") ||
      message.toLowerCase().includes("rate limit");

    const isNotFound =
      message.toLowerCase().includes("not found") ||
      message.toLowerCase().includes("not supported");

    if (isQuota) {
      // Every candidate model returned 429, so this is not a per-model quota
      // gap. Either the daily free-tier allowance is spent, or the key's
      // project has no free-tier access at all.
      console.warn(
        `🤖 Every Gemini model returned 429 (tried: ${modelCandidates().join(", ")}).`,
        `\nFalling back to rule-based suggestions.`,
        `\nIf the message below shows a limit of 0, this API key's project has no free-tier access —`,
        `create a fresh key at https://aistudio.google.com/apikey in a project without billing.`,
        `\nOtherwise the daily allowance is spent and it resets on Pacific midnight.`,
        `\nAPI said: ${message}`
      );
      return null;
    }

    if (isNotFound) {
      console.warn(
        `🤖 No usable Gemini model found (tried: ${modelCandidates().join(", ")}).`,
        `\nThe model names may have been retired — check https://ai.google.dev/gemini-api/docs/models`,
        `and set VITE_GEMINI_MODEL to a current one.`
      );
      return null;
    }

    console.error("🤖 Gemini API error:", err);
    return null; // fallback to rule-based
  }
}

export function isGeminiConfigured(): boolean {
  return !!API_KEY && API_KEY !== "your_gemini_api_key_here";
}

export interface PhotoReading {
  clothType: ClothType;
  colorName: string;
  colorHex: string;
}

/** Asks Gemini what the photo shows. Call only after the user has agreed to send it. */
export async function readPhoto(img: HTMLImageElement): Promise<PhotoReading | null> {
  const ai = getGenAI();
  if (!ai) return null;

  const scale = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const data = canvas.toDataURL("image/jpeg", 0.8).split(",")[1];

  const types = Object.keys(CLOTH_LABELS);
  const names = COLOR_CHOICES.map((c) => c.name);
  const prompt = `Identify the main piece of clothing in this photo. Ignore the background and any person.
Return ONLY JSON: {"clothType": one of ${JSON.stringify(types)}, "colorName": one of ${JSON.stringify(names)}, "colorHex": "#rrggbb" of the garment}.
If there is no clothing in the photo, return {"clothType": null}.`;

  for (const candidate of modelCandidates()) {
    try {
      const model = ai.getGenerativeModel({ model: candidate, generationConfig: { temperature: 0 } });
      const result = await model.generateContent([prompt, { inlineData: { mimeType: "image/jpeg", data } }]);
      const json = result.response.text().match(/\{[\s\S]*\}/);
      const parsed = json ? JSON.parse(json[0]) : null;
      if (!parsed || !types.includes(parsed.clothType) || !names.includes(parsed.colorName)) return null;
      const colorHex = isValidHexColor(parsed.colorHex)
        ? parsed.colorHex
        : COLOR_CHOICES.find((c) => c.name === parsed.colorName)!.hex;
      return { clothType: parsed.clothType, colorName: parsed.colorName, colorHex };
    } catch (error) {
      if (isRateLimited(error) || isModelUnavailable(error)) continue;
      console.warn("🤖 Photo reading failed:", error);
      return null;
    }
  }
  return null;
}

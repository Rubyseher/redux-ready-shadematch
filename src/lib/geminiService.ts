import { GoogleGenerativeAI } from "@google/generative-ai";
import type { ClothType, ColorSuggestion } from "./colorAnalysis";

const API_KEY = import.meta.env.VITE_GEMINI_API_KEY;
const MODEL =
  import.meta.env.VITE_GEMINI_MODEL?.trim() ||
  // Cost-efficient default. The 2.0 models were shut down on 1 June 2026.
  "gemini-3.1-flash-lite";

let genAI: GoogleGenerativeAI | null = null;
const suggestionCache = new Map<string, ColorSuggestion[]>();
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

function isValidSuggestion(suggestion: unknown): suggestion is ColorSuggestion {
  return (
    typeof suggestion === "object" &&
    suggestion !== null &&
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
): Promise<ColorSuggestion[] | null> {
  const ai = getGenAI();
  if (!ai) return null; // fallback to rule-based

  // Cache key to avoid duplicate calls for the same input in one session
  const cacheKey = `${clothType}-${detectedColor}-${gender}`;
  const cached = suggestionCache.get(cacheKey);
  if (cached) return cached;

  // Basic throttle to respect RPM limits
  const now = Date.now();
  if (now - lastRequestAt < MIN_REQUEST_GAP_MS) {
    console.warn("🤖 Throttling Gemini call to avoid rate limits");
    return null;
  }
  lastRequestAt = now;

  const prompt = `You are a fashion color coordination expert. A user has a ${gender}'s ${clothType} in ${detectedColor} color.

Suggest exactly 6 complementary clothing items they should pair with it. For each suggestion, provide:
- itemType: the type of clothing/accessory (e.g., "Pants", "Shoes", "Skirt", "Belt", "Watch", "Bag")  
- colorName: a descriptive color name (e.g., "Navy Blue", "Blush Pink", "Charcoal Gray")
- colorHex: the exact hex color code

Return ONLY a valid JSON array with no extra text. Example format:
[{"itemType":"Pants","colorName":"Navy Blue","colorHex":"#1B2A4A"},{"itemType":"Shoes","colorName":"White Sneakers","colorHex":"#F5F5F5"}]

Consider current fashion trends, color theory, and seasonal versatility. Mix different item types that go with a ${clothType}. Never suggest another ${clothType}, and never suggest a second bottom if the user already has pants, a skirt or a dress.`;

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
      itemType: suggestion.itemType.trim(),
      colorName: suggestion.colorName.trim(),
      colorHex: suggestion.colorHex.trim(),
    }));

    if (validSuggestions.length === 0) {
      console.error("🤖 Suggestions failed validation");
      return null;
    }

    const finalSuggestions = validSuggestions.slice(0, 6);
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

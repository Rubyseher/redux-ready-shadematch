import { useState, useCallback, useMemo, useRef } from "react";
import ImageDropZone from "@/components/ImageDropZone";
import GenderSelector from "@/components/GenderSelector";
import DetectionResult from "@/components/DetectionResult";
import OutfitBoard from "@/components/OutfitBoard";
import StyleProfilePanel from "@/components/StyleProfilePanel";
import ClosetPanel from "@/components/ClosetPanel";
import { newId, type ClosetItem } from "@/lib/wardrobe";
import ShoppingLinks from "@/components/ShoppingLinks";
import UserMenu from "@/components/UserMenu";
import ThemeToggle from "@/components/ThemeToggle";
import HistoryButton from "@/components/HistoryButton";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useAuth } from "@/contexts/AuthContext";
import {
  analyzeImage,
  CLOTH_LABELS,
  type ClothType,
} from "@/lib/colorAnalysis";
import { guessGarment } from "@/lib/garmentModel";
import { getAIColorSuggestions, isGeminiConfigured, readPhoto } from "@/lib/geminiService";
import { bestOf, slotOf, suggest, EMPTY_PROFILE, type Piece, type Slot, type StyleProfile, type Suggestion } from "@/lib/outfit";
import { useLocalState } from "@/lib/localStore";
import { saveOutfit } from "@/lib/firebase";
import { createThumbnail } from "@/lib/imageUtils";
import { APP_NAME, APP_DESCRIPTION, APP_EMAIL, APP_GITHUB } from "@/lib/config";
import { Shirt, Lock, Brain, Cpu, Github, Mail, Heart, BookmarkCheck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

const WHAT_IT_DOES = "Add one piece of clothing to get colours that go with it";

export default function Index() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [gender, setGender] = useLocalState<"men" | "women">("gender", "men");
  const [clothType, setClothType] = useState<ClothType | null>(null);
  const [detectedColor, setDetectedColor] = useState<{ name: string; hex: string } | null>(null);
  const [aiSuggestions, setAiSuggestions] = useState<Suggestion[] | null>(null);
  const [picks, setPicks] = useState<Partial<Record<Slot, Suggestion>>>({});
  const [selectedSuggestion, setSelectedSuggestion] = useState<Suggestion | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [profile, setProfile] = useLocalState<StyleProfile>("style-profile", EMPTY_PROFILE);
  const [closet, setCloset] = useLocalState<ClosetItem[]>("my-closet", []);
  const [hidden, setHidden] = useLocalState<Slot[]>("hidden-pieces", []);
  const [aiPhoto, setAiPhoto] = useLocalState<"ask" | "yes" | "no">("ai-photo", "ask");
  const photo = useRef<HTMLImageElement | null>(null);
  /** Lets a slow answer for an earlier photo or choice be ignored. */
  const request = useRef(0);

  const base: Piece | null = useMemo(
    () => (clothType && detectedColor
      ? { slot: slotOf(clothType), colorName: detectedColor.name, colorHex: detectedColor.hex }
      : null),
    [clothType, detectedColor]
  );

  // Built-in rules answer at once; the AI answer replaces them when it arrives.
  // The AI is not told the style profile, so a set profile keeps the rules.
  const usedAi = aiSuggestions !== null && !profile.skin && !profile.undertone;
  const suggestions = useMemo(() => {
    if (!clothType || !base) return [];
    return usedAi ? aiSuggestions! : suggest(clothType, base, gender, profile);
  }, [clothType, base, gender, profile, usedAi, aiSuggestions]);

  const show = useCallback(
    async (type: ClothType, color: { name: string; hex: string }, g: "men" | "women") => {
      const id = ++request.current;
      setClothType(type);
      setDetectedColor(color);
      setAiSuggestions(null);
      setPicks({});
      setSelectedSuggestion(null);
      if (!isGeminiConfigured()) return;
      setIsAiLoading(true);
      const answer = await getAIColorSuggestions(type, color.name, g).catch(() => null);
      if (id !== request.current) return;
      setAiSuggestions(answer);
      setIsAiLoading(false);
    },
    []
  );

  const readWithAi = useCallback(
    async (img: HTMLImageElement, g: "men" | "women") => {
      const id = ++request.current;
      setIsAiLoading(true);
      const reading = await readPhoto(img);
      if (id !== request.current) return;
      setIsAiLoading(false);
      if (reading) await show(reading.clothType, { name: reading.colorName, hex: reading.colorHex }, g);
      else toast.info("AI couldn't read this photo, so this is our own guess.");
    },
    [show]
  );

  const handleImageLoad = useCallback(
    async (img: HTMLImageElement) => {
      photo.current = img;
      setThumbnail(createThumbnail(img));
      const guess = analyzeImage(img);
      const color = { name: guess.name, hex: guess.hex };
      const id = ++request.current;
      setClothType(null);
      setDetectedColor(null);
      setIsAiLoading(false);
      if (aiPhoto === "yes" && isGeminiConfigured()) {
        setIsAiLoading(true);
        const reading = await readPhoto(img);
        if (id !== request.current) return;
        if (reading) return show(reading.clothType, { name: reading.colorName, hex: reading.colorHex }, gender);
      }
      const type = ((await guessGarment(img, false)) as ClothType | null) ?? guess.clothType;
      if (id !== request.current) return;
      await show(type, color, gender);
    },
    [aiPhoto, gender, show]
  );

  const handleGenderChange = useCallback(
    (g: "men" | "women") => {
      setGender(g);
      if (clothType && detectedColor) show(clothType, detectedColor, g);
    },
    [clothType, detectedColor, show, setGender]
  );

  const allowAiPhoto = (allow: boolean) => {
    setAiPhoto(allow ? "yes" : "no");
    if (allow && photo.current) readWithAi(photo.current, gender);
  };

  const handlePick = (item: Suggestion, shop: boolean) => {
    setPicks((current) => ({ ...current, [item.slot]: item }));
    setSelectedSuggestion(shop ? item : null);
  };

  const addToCloset = () => {
    if (!clothType || !detectedColor) return;
    const item: ClosetItem = {
      id: newId(),
      clothType,
      colorName: detectedColor.name,
      colorHex: detectedColor.hex,
      thumbnail: thumbnail ?? undefined,
    };
    if (setCloset([item, ...closet])) toast.success("Added to your closet");
    else toast.error("Your browser's storage is full. Remove something from your closet first.");
  };

  /** What the preview wears: the user's picks, then the best fit for the rest. */
  const outfit = useMemo(() => {
    const worn: Partial<Record<Slot, Piece>> = {};
    if (!base) return worn;
    worn[base.slot] = base;
    Object.assign(worn, picks);
    for (const slot of ["bottom", "top", "layer", "shoes"] as Slot[]) {
      if (worn[slot] || hidden.includes(slot)) continue;
      const best = bestOf(suggestions.filter((s) => s.slot === slot), Object.values(worn), profile);
      if (best) worn[slot] = best;
    }
    return worn;
  }, [base, picks, hidden, suggestions, profile]);

  const outfitNames = useMemo(() => {
    if (!base || !clothType) return undefined;
    const others = Object.values(outfit)
      .filter((p) => p !== base)
      .map((p) => `${p.colorName} ${(p as Suggestion).itemType}`);
    return [`${base.colorName} ${CLOTH_LABELS[clothType]}`, ...others];
  }, [base, clothType, outfit]);

  const handleSaveOutfit = useCallback(async () => {
    if (!user || !clothType || !detectedColor || suggestions.length === 0) return;
    setIsSaving(true);
    try {
      await saveOutfit({
        userId: user.uid,
        clothType,
        detectedColor: detectedColor.name,
        detectedColorHex: detectedColor.hex,
        gender,
        suggestions,
        usedAi,
        thumbnail: thumbnail ?? undefined,
        selectedItem: selectedSuggestion ?? undefined,
      });
      toast.success("Outfit saved to your history!");
    } catch {
      toast.error("Failed to save outfit. Is Firebase configured?");
    } finally {
      setIsSaving(false);
    }
  }, [user, clothType, detectedColor, suggestions, gender, usedAi, thumbnail, selectedSuggestion]);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-border/50 bg-card/80 backdrop-blur-lg">
        <div className="h-1.5 bg-gradient-to-r from-primary via-accent to-success" />
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="rounded-lg bg-primary/10 p-1.5 sm:rounded-xl sm:p-2">
              <Shirt className="h-5 w-5 text-primary sm:h-6 sm:w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">{APP_NAME}</h1>
              <p className="hidden text-xs text-muted-foreground sm:block">{WHAT_IT_DOES}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <GenderSelector value={gender} onChange={handleGenderChange} />
            <ThemeToggle />
            <HistoryButton />
            <UserMenu />
          </div>
        </div>
        <p className="px-4 pb-2 text-xs text-muted-foreground sm:hidden">{WHAT_IT_DOES}</p>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:space-y-8 sm:px-6 sm:py-10">

        {/* Upload / Camera */}
        <section>
          <div className="mb-4 text-center sm:mb-6">
            <div className="mb-3 flex justify-center gap-1.5" aria-hidden="true">
              {["#263580", "#1f8a8a", "#f2c230", "#ff7f5c", "#c8416f"].map((c) => (
                <span key={c} className="h-3 w-8 rounded-full" style={{ backgroundColor: c }} />
              ))}
            </div>
            <h2 className="text-2xl font-bold text-foreground sm:text-3xl">What are you wearing today?</h2>
            <p className="mt-1 text-sm text-muted-foreground">Show me one piece and we'll find what goes with it.</p>
          </div>
          <ErrorBoundary fallbackTitle="Image upload failed">
            <ImageDropZone onImageLoad={handleImageLoad} />
          </ErrorBoundary>
          {isGeminiConfigured() && aiPhoto === "yes" && (
            <p className="mt-2 text-center text-xs text-muted-foreground">
              AI photo reading is on: your photo goes to Google, which may review it and use it to improve its products.{" "}
              <button onClick={() => allowAiPhoto(false)} className="font-semibold text-primary underline">Turn off</button>
            </p>
          )}
          {isGeminiConfigured() && aiPhoto === "no" && (
            <p className="mt-2 text-center text-xs text-muted-foreground">
              AI photo reading is off.{" "}
              <button onClick={() => setAiPhoto("ask")} className="font-semibold text-primary underline">Change</button>
            </p>
          )}
        </section>

        <Link
          to="/wardrobe"
          className="block rounded-2xl border border-primary/30 bg-primary/5 p-4 transition-colors hover:bg-primary/10"
        >
          <span className="block text-sm font-semibold text-foreground">My wardrobe →</span>
          <span className="mt-1 block text-xs text-muted-foreground">
            Add your clothes once and get outfits from what you own, plus what's worth buying.
          </span>
        </Link>

        {isGeminiConfigured() && aiPhoto === "ask" && base && (
          <section className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
            <p className="text-sm font-semibold text-foreground">Want a more accurate reading from AI?</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Your photo would be sent to Google's Gemini. Google may review it and use it to improve its products, so leave faces and personal details out.
            </p>
            <div className="mt-3 flex gap-2">
              <button onClick={() => allowAiPhoto(true)} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Use AI</button>
              <button onClick={() => allowAiPhoto(false)} className="rounded-lg border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground">No thanks</button>
            </div>
          </section>
        )}

        {/* Detection Result */}
        {clothType && detectedColor && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <ErrorBoundary fallbackTitle="Detection display failed">
              <DetectionResult
                clothType={clothType}
                colorName={detectedColor.name}
                colorHex={detectedColor.hex}
                onTypeChange={(type) => show(type, detectedColor, gender)}
                onColorChange={(color) => show(clothType, color, gender)}
              />
              <button
                onClick={addToCloset}
                className="mt-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10"
              >
                + Add to my closet
              </button>
            </ErrorBoundary>
          </section>
        )}

        {/* AI Loading */}
        {isAiLoading && (
          <section className="animate-in fade-in duration-300">
            <div className="flex items-center justify-center gap-3 rounded-xl border border-primary/20 bg-primary/5 p-6">
              <Brain className="h-5 w-5 animate-pulse text-primary" />
              <p className="text-sm font-medium text-foreground">AI is analyzing your outfit...</p>
            </div>
          </section>
        )}

        {/* Color Suggestions */}
        {base && clothType && suggestions.length > 0 && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 delay-100">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-sans text-base font-bold text-foreground sm:text-lg">Complete the outfit</h2>
                {usedAi ? (
                  <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                    <Brain className="h-3 w-3" /> AI Powered
                  </span>
                ) : (
                  <span className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                    <Cpu className="h-3 w-3" /> Rule-Based
                  </span>
                )}
              </div>

              {/* Save button for authenticated users */}
              {user && (
                <button
                  onClick={handleSaveOutfit}
                  disabled={isSaving}
                  className="flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
                >
                  <BookmarkCheck className="h-3.5 w-3.5" />
                  {isSaving ? "Saving…" : "Save Outfit"}
                </button>
              )}
            </div>

            <ErrorBoundary fallbackTitle="Could not render suggestions">
              <OutfitBoard
                clothType={clothType}
                gender={gender}
                base={base}
                suggestions={suggestions}
                picks={picks}
                outfit={outfit}
                closet={closet}
                hidden={hidden}
                profile={profile}
                onHiddenChange={setHidden}
                onPick={handlePick}
              />
            </ErrorBoundary>
          </section>
        )}

        {/* Shopping Links */}
        {selectedSuggestion && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <ErrorBoundary fallbackTitle="Shopping links failed to load">
              <ShoppingLinks
                suggestion={selectedSuggestion}
                gender={gender}
                outfit={outfitNames}
              />
            </ErrorBoundary>
          </section>
        )}

        {/* Sign Up prompt for guests */}
        {selectedSuggestion && !user && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 sm:flex-row sm:items-center">
              <Lock className="h-5 w-5 shrink-0 text-primary" />
              <div className="flex-1">
                <p className="text-sm font-medium text-foreground">Save this outfit combo?</p>
                <p className="text-xs text-muted-foreground">Create a free account to save and revisit your matches</p>
              </div>
              <button
                onClick={() => navigate("/auth")}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                Sign Up Free
              </button>
            </div>
          </section>
        )}

        <section className="space-y-3">
          <StyleProfilePanel profile={profile} onChange={setProfile} />
          <ClosetPanel items={closet} onRemove={(id) => setCloset(closet.filter((c) => c.id !== id))} />
        </section>

      </main>

      {/* Footer */}
      <footer className="border-t border-border/50 bg-card/60 backdrop-blur-lg">
        <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
          <div className="grid gap-8 sm:grid-cols-3">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-primary/10 p-1.5">
                  <Shirt className="h-4 w-4 text-primary" />
                </div>
                <span className="text-sm font-bold text-foreground">{APP_NAME}</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{APP_DESCRIPTION}</p>
            </div>
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground">Resources</h4>
              <ul className="space-y-2 text-xs text-muted-foreground">
                <li>
                  <a href={APP_GITHUB} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground">
                    <Github className="h-3.5 w-3.5" /> GitHub Repository
                  </a>
                </li>
                
              </ul>
            </div>
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground">Built With</h4>
              <ul className="space-y-2 text-xs text-muted-foreground">
                <li>React + TypeScript</li>
                <li>Google Gemini AI</li>
                <li>Firebase Firestore</li>
              </ul>
            </div>
          </div>
          <div className="mt-8 flex flex-col items-center gap-3 border-t border-border/50 pt-6 sm:flex-row sm:justify-between">
            <p className="text-xs text-muted-foreground">
              © {new Date().getFullYear()} {APP_NAME}. All rights reserved.
            </p>
            <div className="flex items-center gap-4">
              <a href={APP_GITHUB} target="_blank" rel="noopener noreferrer" className="text-muted-foreground transition-colors hover:text-foreground">
                <Github className="h-4 w-4" />
              </a>
              <a href={`mailto:${APP_EMAIL}`} className="text-muted-foreground transition-colors hover:text-foreground">
                <Mail className="h-4 w-4" />
              </a>
              <a href="#" className="text-muted-foreground transition-colors hover:text-foreground">
                <Heart className="h-4 w-4" />
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

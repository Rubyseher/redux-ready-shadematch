import { useState, useCallback } from "react";
import ImageDropZone from "@/components/ImageDropZone";
import GenderSelector from "@/components/GenderSelector";
import DetectionResult from "@/components/DetectionResult";
import ColorSuggestionCard from "@/components/ColorSuggestionCard";
import ShoppingLinks from "@/components/ShoppingLinks";
import UserMenu from "@/components/UserMenu";
import ThemeToggle from "@/components/ThemeToggle";
import HistoryButton from "@/components/HistoryButton";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useAuth } from "@/contexts/AuthContext";
import {
  analyzeImage,
  buildOutfit,
  getColorCombinations,
  CLOTH_LABELS,
  type ClothType,
  type ColorSuggestion,
} from "@/lib/colorAnalysis";
import { getAIColorSuggestions, isGeminiConfigured } from "@/lib/geminiService";
import { saveOutfit } from "@/lib/firebase";
import { createThumbnail } from "@/lib/imageUtils";
import { APP_NAME, APP_DESCRIPTION, APP_EMAIL, APP_GITHUB } from "@/lib/config";
import { Shirt, Lock, Brain, Cpu, Github, Mail, Heart, BookmarkCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

const WHAT_IT_DOES = "Add one piece of clothing to get colours that go with it";

export default function Index() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [gender, setGender] = useState<"men" | "women">("men");
  const [clothType, setClothType] = useState<ClothType | null>(null);
  const [detectedColor, setDetectedColor] = useState<{ name: string; hex: string } | null>(null);
  const [suggestions, setSuggestions] = useState<ColorSuggestion[]>([]);
  const [selectedSuggestion, setSelectedSuggestion] = useState<ColorSuggestion | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [usedAi, setUsedAi] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [thumbnail, setThumbnail] = useState<string | null>(null);

  const fetchAISuggestions = useCallback(
    async (type: ClothType, colorName: string, g: "men" | "women") => {
      if (!isGeminiConfigured()) return getColorCombinations(type, colorName, g);
      setIsAiLoading(true);
      try {
        const aiSuggestions = await getAIColorSuggestions(type, colorName, g);
        if (aiSuggestions) { setUsedAi(true); toast.success("AI-powered suggestions ready!", { duration: 2000 }); return aiSuggestions; }
      } catch {
        console.error("AI suggestion failed, using fallback");
      } finally {
        setIsAiLoading(false);
      }
      setUsedAi(false);
      return getColorCombinations(type, colorName, g);
    },
    []
  );

  const handleImageLoad = useCallback(
    async (img: HTMLImageElement) => {
      const color = analyzeImage(img);
      const type = color.clothType;
      setClothType(type);
      setDetectedColor({ name: color.name, hex: color.hex });
      setSelectedSuggestion(null);
      setThumbnail(createThumbnail(img));
      const combos = await fetchAISuggestions(type, color.name, gender);
      setSuggestions(combos);
    },
    [gender, fetchAISuggestions]
  );

  const handleGenderChange = useCallback(
    async (g: "men" | "women") => {
      setGender(g);
      if (clothType && detectedColor) {
        setSelectedSuggestion(null);
        const combos = await fetchAISuggestions(clothType, detectedColor.name, g);
        setSuggestions(combos);
      }
    },
    [clothType, detectedColor, fetchAISuggestions]
  );

  /** The user's correction of the guessed colour or clothing type. */
  const handleCorrection = useCallback(
    async (type: ClothType, color: { name: string; hex: string }) => {
      setClothType(type);
      setDetectedColor(color);
      setSelectedSuggestion(null);
      const combos = await fetchAISuggestions(type, color.name, gender);
      setSuggestions(combos);
    },
    [gender, fetchAISuggestions]
  );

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
        </section>

        {/* Detection Result */}
        {clothType && detectedColor && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <ErrorBoundary fallbackTitle="Detection display failed">
              <DetectionResult
                clothType={clothType}
                colorName={detectedColor.name}
                colorHex={detectedColor.hex}
                onTypeChange={(type) => handleCorrection(type, detectedColor)}
                onColorChange={(color) => handleCorrection(clothType, color)}
              />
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
        {suggestions.length > 0 && !isAiLoading && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 delay-100">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-sans text-base font-bold text-foreground sm:text-lg">
                  Suggested Color Combinations
                </h2>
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

            <p className="mb-3 text-sm text-muted-foreground">Tap a match to see where to shop it.</p>

            <ErrorBoundary fallbackTitle="Could not render suggestions">
              <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                {suggestions.map((s, i) => (
                  <ColorSuggestionCard
                    key={`${s.colorName}-${s.itemType}-${i}`}
                    suggestion={s}
                    onClick={setSelectedSuggestion}
                    isSelected={
                      selectedSuggestion?.colorName === s.colorName &&
                      selectedSuggestion?.itemType === s.itemType
                    }
                  />
                ))}
              </div>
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
                outfit={
                  detectedColor && clothType
                    ? buildOutfit(`${detectedColor.name} ${CLOTH_LABELS[clothType]}`, selectedSuggestion, suggestions)
                    : undefined
                }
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

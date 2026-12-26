import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { subscribeToOutfits, deleteOutfit, type OutfitRecord } from "@/lib/firebase";
import ShoppingLinks from "@/components/ShoppingLinks";
import { buildOutfit } from "@/lib/colorAnalysis";
import ThemeToggle from "@/components/ThemeToggle";
import UserMenu from "@/components/UserMenu";
import { ArrowLeft, History, Trash2, Clock, ImageOff } from "lucide-react";
import { toast } from "sonner";

const formatDate = (createdAt: any) =>
  createdAt?.toDate
    ? new Intl.DateTimeFormat("en", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(createdAt.toDate())
    : "Just now";

/** Photo thumbnail, with a graceful placeholder for records saved without one. */
function Thumb({ outfit, className }: { outfit: OutfitRecord; className?: string }) {
  if (outfit.thumbnail) {
    return (
      <img
        src={outfit.thumbnail}
        alt={`${outfit.detectedColor} ${outfit.clothType}`}
        className={`shrink-0 object-cover ${className}`}
      />
    );
  }
  return (
    <div
      className={`flex shrink-0 items-center justify-center bg-muted ${className}`}
      style={{ backgroundColor: `${outfit.detectedColorHex}22` }}
    >
      <ImageOff className="h-5 w-5 text-muted-foreground" />
    </div>
  );
}

export default function HistoryPage() {
  const { user } = useAuth();
  const [outfits, setOutfits] = useState<OutfitRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setOutfits([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    return subscribeToOutfits(user.uid, (records) => {
      setOutfits(records);
      setLoading(false);
    });
  }, [user]);

  // Keep a row selected at all times: default to the newest outfit, and fall
  // back to it again if the selected one is deleted.
  useEffect(() => {
    setSelectedId((current) =>
      current && outfits.some((o) => o.id === current)
        ? current
        : outfits[0]?.id ?? null
    );
  }, [outfits]);

  const selected = outfits.find((o) => o.id === selectedId) ?? null;

  const handleDelete = async (id: string) => {
    try {
      await deleteOutfit(id);
      toast.success("Outfit removed from history");
    } catch {
      toast.error("Failed to delete outfit");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-border/50 bg-card/80 backdrop-blur-lg">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              to="/"
              aria-label="Back to home"
              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div className="rounded-lg bg-primary/10 p-1.5 sm:rounded-xl sm:p-2">
              <History className="h-5 w-5 text-primary sm:h-6 sm:w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
                Outfit History
              </h1>
              <p className="hidden text-xs text-muted-foreground sm:block">
                Your saved looks and their matches
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />
            <UserMenu />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {!user ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center">
            <p className="text-sm text-muted-foreground">
              Sign in to see the outfits you've saved.
            </p>
            <Link
              to="/auth"
              className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Sign in
            </Link>
          </div>
        ) : loading ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            Loading your history…
          </p>
        ) : outfits.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center">
            <p className="text-sm text-muted-foreground">
              No saved outfits yet. Upload a photo, pick a match, then tap “Save Outfit”.
            </p>
            <Link
              to="/"
              className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Match an outfit
            </Link>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
            {/* ── Left: vertical list of saved outfits ─────────────── */}
            <aside className="rounded-2xl border border-border bg-card p-2 lg:sticky lg:top-24 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto">
              <p className="px-2 py-2 text-xs uppercase tracking-wide text-muted-foreground">
                {outfits.length} saved {outfits.length === 1 ? "outfit" : "outfits"}
              </p>
              <ul className="space-y-1">
                {outfits.map((outfit) => {
                  const isActive = outfit.id === selectedId;
                  return (
                    <li key={outfit.id}>
                      <button
                        onClick={() => outfit.id && setSelectedId(outfit.id)}
                        aria-current={isActive}
                        className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-all ${
                          isActive
                            ? "border-primary/50 bg-primary/5"
                            : "border-transparent hover:border-border hover:bg-muted/50"
                        }`}
                      >
                        <Thumb
                          outfit={outfit}
                          className="h-12 w-12 rounded-lg ring-1 ring-border/50"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">
                            {outfit.detectedColor} {outfit.clothType}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {formatDate(outfit.createdAt)}
                          </p>
                        </div>
                        {outfit.selectedItem && (
                          <span
                            className="h-4 w-4 shrink-0 rounded-full ring-1 ring-border/50"
                            style={{ backgroundColor: outfit.selectedItem.colorHex }}
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </aside>

            {/* ── Right: detail for the selected outfit ─────────────── */}
            <section className="space-y-5">
              {selected && (
                <>
                  <div className="rounded-2xl border border-border bg-card p-4 sm:p-6">
                    <div className="flex flex-col gap-5 sm:flex-row">
                      <Thumb
                        outfit={selected}
                        className="h-48 w-full rounded-xl ring-1 ring-border/50 sm:h-56 sm:w-56"
                      />
                      <div className="min-w-0 flex-1 space-y-4">
                        <div>
                          <p className="text-xs uppercase tracking-wide text-muted-foreground">
                            Detected
                          </p>
                          <div className="mt-1.5 flex items-center gap-2">
                            <span
                              className="h-6 w-6 shrink-0 rounded-md ring-1 ring-border/50"
                              style={{ backgroundColor: selected.detectedColorHex }}
                            />
                            <p className="text-base font-semibold text-foreground">
                              {selected.detectedColor} {selected.clothType}
                            </p>
                          </div>
                        </div>

                        {selected.selectedItem && (
                          <div>
                            <p className="text-xs uppercase tracking-wide text-muted-foreground">
                              You picked
                            </p>
                            <div className="mt-1.5 flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
                              <span
                                className="h-8 w-8 shrink-0 rounded-lg ring-1 ring-border/50"
                                style={{ backgroundColor: selected.selectedItem.colorHex }}
                              />
                              <p className="text-sm font-medium text-foreground">
                                {selected.selectedItem.colorName}{" "}
                                {selected.selectedItem.itemType}
                              </p>
                            </div>
                          </div>
                        )}

                        <p className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          {formatDate(selected.createdAt)}
                          {selected.usedAi && (
                            <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                              AI
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* All suggestions from that session */}
                    <div className="mt-5">
                      <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">
                        Suggested matches
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {selected.suggestions.map((s, i) => (
                          <span
                            key={`${s.colorName}-${s.itemType}-${i}`}
                            className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground"
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: s.colorHex }}
                            />
                            {s.colorName} {s.itemType}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Store links for the picked item, else the first suggestion */}
                  {(selected.selectedItem ?? selected.suggestions[0]) && (
                    <ShoppingLinks
                      suggestion={selected.selectedItem ?? selected.suggestions[0]}
                      gender={selected.gender === "women" ? "women" : "men"}
                      outfit={buildOutfit(
                        `${selected.detectedColor} ${selected.clothType}`,
                        selected.selectedItem ?? selected.suggestions[0],
                        selected.suggestions
                      )}
                    />
                  )}

                  <button
                    onClick={() => selected.id && handleDelete(selected.id)}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-destructive/30 px-3 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete this outfit
                  </button>
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

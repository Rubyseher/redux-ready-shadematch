import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { subscribeToOutfits, deleteOutfit, type OutfitRecord } from "@/lib/firebase";
import ShoppingLinks from "@/components/ShoppingLinks";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { History, Trash2, ChevronLeft, ChevronRight, Clock, ImageOff } from "lucide-react";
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

/** Square photo thumbnail, with a graceful placeholder for older records. */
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
      <ImageOff className="h-4 w-4 text-muted-foreground" />
    </div>
  );
}

export default function OutfitHistoryModal() {
  const { user } = useAuth();
  const [outfits, setOutfits] = useState<OutfitRecord[]>([]);
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setOutfits([]);
      return;
    }
    return subscribeToOutfits(user.uid, setOutfits);
  }, [user]);

  // Reset to the list whenever the dialog is reopened.
  useEffect(() => {
    if (!open) setSelectedId(null);
  }, [open]);

  if (!user) return null;

  const selected = outfits.find((o) => o.id === selectedId) ?? null;

  const handleDelete = async (id: string) => {
    try {
      await deleteOutfit(id);
      if (selectedId === id) setSelectedId(null);
      toast.success("Outfit removed from history");
    } catch {
      toast.error("Failed to delete outfit");
    }
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Outfit history"
        className="relative rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <History className="h-5 w-5" />
        {outfits.length > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
            {outfits.length > 99 ? "99+" : outfits.length}
          </span>
        )}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selected ? (
                <button
                  onClick={() => setSelectedId(null)}
                  className="flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Back
                </button>
              ) : (
                <>
                  <History className="h-5 w-5 text-primary" />
                  Your Outfit History
                </>
              )}
            </DialogTitle>
          </DialogHeader>

          {/* ── Detail view ─────────────────────────────────────── */}
          {selected ? (
            <div className="space-y-5">
              <div className="flex gap-4">
                <Thumb outfit={selected} className="h-28 w-28 rounded-xl ring-1 ring-border/50" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                      Detected
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                      <span
                        className="h-5 w-5 shrink-0 rounded-md ring-1 ring-border/50"
                        style={{ backgroundColor: selected.detectedColorHex }}
                      />
                      <p className="text-sm font-semibold text-foreground">
                        {selected.detectedColor} {selected.clothType}
                      </p>
                    </div>
                  </div>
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

              {/* The suggestion the user clicked on when saving */}
              {selected.selectedItem && (
                <div>
                  <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">
                    You picked
                  </p>
                  <div className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
                    <span
                      className="h-8 w-8 shrink-0 rounded-lg ring-1 ring-border/50"
                      style={{ backgroundColor: selected.selectedItem.colorHex }}
                    />
                    <p className="text-sm font-medium text-foreground">
                      {selected.selectedItem.colorName} {selected.selectedItem.itemType}
                    </p>
                  </div>
                </div>
              )}

              {/* All suggestions from that session */}
              <div>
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

              {/* Store links for the picked item, else the first suggestion */}
              {(selected.selectedItem ?? selected.suggestions[0]) && (
                <ShoppingLinks
                  suggestion={selected.selectedItem ?? selected.suggestions[0]}
                  gender={selected.gender === "women" ? "women" : "men"}
                />
              )}

              <button
                onClick={() => selected.id && handleDelete(selected.id)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-destructive/30 px-3 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete this outfit
              </button>
            </div>
          ) : (
            /* ── List view ─────────────────────────────────────── */
            <div className="space-y-2">
              {outfits.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No saved outfits yet. Upload a photo, pick a match, then tap
                  “Save Outfit”.
                </p>
              ) : (
                outfits.map((outfit) => (
                  <button
                    key={outfit.id}
                    onClick={() => outfit.id && setSelectedId(outfit.id)}
                    className="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-3 text-left transition-all hover:border-primary/40 hover:shadow-sm"
                  >
                    <Thumb outfit={outfit} className="h-12 w-12 rounded-lg ring-1 ring-border/50" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {outfit.detectedColor} {outfit.clothType}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {outfit.selectedItem
                          ? `Picked ${outfit.selectedItem.colorName} ${outfit.selectedItem.itemType}`
                          : `${outfit.suggestions.length} suggestions`}
                        {" · "}
                        {formatDate(outfit.createdAt)}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                ))
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

import ColorSuggestionCard from "@/components/ColorSuggestionCard";
import Mannequin from "@/components/Mannequin";
import type { ClothType } from "@/lib/colorAnalysis";
import { CLOSET_LABELS, type ClosetItem } from "@/lib/wardrobe";
import {
  bestOf, fitTip, missingSlots, score, slotOf, SLOT_LABELS,
  type Gender, type Piece, type Slot, type StyleProfile, type Suggestion,
} from "@/lib/outfit";

interface OutfitBoardProps {
  clothType: ClothType;
  gender: Gender;
  base: Piece;
  suggestions: Suggestion[];
  picks: Partial<Record<Slot, Suggestion>>;
  outfit: Partial<Record<Slot, Piece>>;
  closet: ClosetItem[];
  hidden: Slot[];
  profile: StyleProfile;
  onHiddenChange: (hidden: Slot[]) => void;
  /** `shop` is false for closet items: they are already owned. */
  onPick: (item: Suggestion, shop: boolean) => void;
}

export default function OutfitBoard({
  clothType, base, suggestions, picks, outfit, closet, hidden, profile, onHiddenChange, onPick,
}: OutfitBoardProps) {
  const slots = missingSlots(clothType);
  const shown = slots.filter((s) => !hidden.includes(s));
  const chosen: Piece[] = [base, ...(Object.values(picks) as Piece[])];
  const hasPicks = Object.keys(picks).length > 0;
  const shape =
    clothType === "dress" || clothType === "saree" ? "dress"
    : clothType === "skirt" || outfit.bottom && (outfit.bottom as Suggestion).itemType === "Skirt" ? "skirt"
    : "pants";

  return (
    <div className="space-y-5">
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="mb-2 text-sm text-muted-foreground">Which pieces do you want?</legend>
        {slots.map((slot) => (
          <label key={slot} className="flex cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-sm text-foreground">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={!hidden.includes(slot)}
              onChange={(e) => onHiddenChange(e.target.checked ? hidden.filter((h) => h !== slot) : [...hidden, slot])}
            />
            {SLOT_LABELS[slot]}
          </label>
        ))}
      </fieldset>

      <div className="grid gap-5 lg:grid-cols-[180px_minmax(0,1fr)]">
        <div className="self-start rounded-2xl border border-border bg-card p-3 lg:sticky lg:top-32">
          <Mannequin pieces={outfit} shape={shape} skin={profile.skin} />
          <p className="mt-2 text-center text-xs text-muted-foreground">Your outfit preview</p>
        </div>

        <div className="space-y-5">
          <p className="text-sm text-muted-foreground">
            Tap a match to try it on and see where to shop it. The rest adjusts to what you pick.
          </p>
          {shown.length === 0 && <p className="text-sm text-muted-foreground">Tick a piece to see matches.</p>}
          {shown.map((slot) => {
            const options = suggestions.filter((s) => s.slot === slot);
            const best = hasPicks && !picks[slot] ? bestOf(options, chosen, profile) : undefined;
            const owned = closet
              .filter((c) => slotOf(c.clothType) === slot)
              .map((c) => ({ ...c, slot, itemType: CLOSET_LABELS[c.clothType] }))
              .map((c) => ({ item: c, value: score(c, chosen, profile) }))
              // Low contrast is still wearable; a hue clash or same-colour layering is not.
              .filter((c) => c.value >= -1.5)
              .sort((a, b) => b.value - a.value)
              .slice(0, 3);
            const tip = fitTip(profile.shape, slot);

            return (
              <div key={slot}>
                <h3 className="font-sans text-sm font-bold text-foreground">{SLOT_LABELS[slot]}</h3>
                {tip && <p className="text-xs text-muted-foreground">{tip}</p>}
                {owned.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {owned.map(({ item }) => (
                      <button
                        key={item.id}
                        onClick={() => onPick(item, false)}
                        className="flex items-center gap-2 rounded-xl border border-success/60 bg-success/10 p-2 pr-3 text-left text-xs text-foreground"
                      >
                        {item.thumbnail ? (
                          <img src={item.thumbnail} alt="" className="h-9 w-9 rounded-lg object-cover" />
                        ) : (
                          <span className="h-9 w-9 rounded-lg" style={{ backgroundColor: item.colorHex }} />
                        )}
                        <span>
                          <span className="block font-semibold">From your closet</span>
                          {item.colorName} {item.itemType}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {options.map((s, i) => (
                    <div key={`${s.colorName}-${s.itemType}-${i}`} className="flex flex-col gap-1">
                      <ColorSuggestionCard
                        suggestion={s}
                        onClick={() => onPick(s, true)}
                        isSelected={picks[slot]?.colorName === s.colorName && picks[slot]?.itemType === s.itemType}
                      />
                      {best === s && <span className="text-xs font-semibold text-primary">Best with your picks</span>}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

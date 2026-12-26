import type { ColorSuggestion } from "@/lib/colorAnalysis";
import { ChevronRight } from "lucide-react";

interface ColorSuggestionCardProps {
  suggestion: ColorSuggestion;
  onClick: (suggestion: ColorSuggestion) => void;
  isSelected: boolean;
}

function iconFor(itemType: string) {
  const type = itemType.toLowerCase();
  if (/shoe|sneaker|heel|boot|sandal/.test(type)) return "steps";
  if (type.includes("watch")) return "watch";
  if (type.includes("bag")) return "shopping_bag";
  return "checkroom";
}

/** Dark icon on light swatches, light icon on dark ones. */
function iconColor(hex: string) {
  const full = hex.length === 4 ? hex.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3") : hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 140 ? "#1a1a1a" : "#ffffff";
}

export default function ColorSuggestionCard({ suggestion, onClick, isSelected }: ColorSuggestionCardProps) {
  return (
    <button
      onClick={() => onClick(suggestion)}
      aria-pressed={isSelected}
      aria-label={`Shop ${suggestion.colorName} ${suggestion.itemType}`}
      className={`group flex cursor-pointer items-center gap-3 rounded-xl border border-l-[6px] bg-card p-4 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md
        ${isSelected ? "ring-2 ring-primary/40" : ""}`}
      style={{ borderLeftColor: suggestion.colorHex }}
    >
      <div
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg shadow-inner ring-1 ring-border/50"
        style={{ backgroundColor: suggestion.colorHex }}
      >
        <span className="material-symbols-outlined text-xl" style={{ color: iconColor(suggestion.colorHex) }}>
          {iconFor(suggestion.itemType)}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-foreground">{suggestion.colorName}</p>
        <p className="text-sm text-muted-foreground">{suggestion.itemType}</p>
      </div>
      <span className="flex shrink-0 items-center text-xs font-semibold text-primary">
        Shop
        <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </button>
  );
}

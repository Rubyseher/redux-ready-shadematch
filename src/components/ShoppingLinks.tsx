import { getShoppingLinks } from "@/lib/colorAnalysis";
import type { ColorSuggestion } from "@/lib/colorAnalysis";
import { ExternalLink } from "lucide-react";

interface ShoppingLinksProps {
  suggestion: ColorSuggestion;
  gender: "men" | "women";
  /** Every piece of the outfit, so Pinterest can search the whole look. */
  outfit?: string[];
}

export default function ShoppingLinks({ suggestion, gender, outfit }: ShoppingLinksProps) {
  const links = getShoppingLinks(suggestion.colorName, suggestion.itemType, gender, outfit);

  return (
    <div className="space-y-4">
      <div className="glass-card rounded-2xl p-4 sm:p-6">
        <div className="mb-4 flex items-center gap-3">
          <div
            className="h-8 w-8 rounded-lg ring-1 ring-border/50"
            style={{ backgroundColor: suggestion.colorHex }}
          />
          <div>
            <h3 className="font-sans text-sm font-semibold text-foreground sm:text-base">
              Shop {suggestion.colorName} {suggestion.itemType}
            </h3>
            <p className="text-xs text-muted-foreground sm:text-sm">
              Discover similar looks and shopping options.
            </p>
          </div>
        </div>

        <div className="grid gap-3 grid-cols-1 sm:grid-cols-3">
          {links.map((link) => (
            <a
              key={link.store}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 transition-all duration-200 hover:border-primary/40 hover:shadow-md hover:-translate-y-0.5 sm:p-4"
            >
              <span className="material-symbols-outlined text-2xl text-foreground">
                {link.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">{link.store}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {outfit && link.store === "Pinterest" ? "Full outfit →" : "Search results →"}
                </p>
              </div>
              <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

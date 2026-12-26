import { CLOSET_LABELS, type ClosetItem } from "@/lib/wardrobe";
import { Trash2 } from "lucide-react";
import { Link } from "react-router-dom";

export default function ClosetPanel({ items, onRemove }: { items: ClosetItem[]; onRemove: (id: string) => void }) {
  return (
    <details className="rounded-2xl border border-border bg-card p-4">
      <summary className="cursor-pointer text-sm font-semibold text-foreground">
        My closet <span className="font-normal text-muted-foreground">({items.length})</span>
      </summary>
      {items.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Add a photo of something you own, then tap “Add to my closet”. Matches from your closet show up with your outfits.
        </p>
      ) : (
        <ul className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-6">
          {items.map((item) => (
            <li key={item.id} className="rounded-xl border border-border p-2 text-center">
              {item.thumbnail ? (
                <img src={item.thumbnail} alt="" className="mx-auto h-16 w-16 rounded-lg object-cover" />
              ) : (
                <div className="mx-auto h-16 w-16 rounded-lg" style={{ backgroundColor: item.colorHex }} />
              )}
              <p className="mt-1 truncate text-xs text-foreground">{item.colorName} {CLOSET_LABELS[item.clothType]}</p>
              <button
                onClick={() => onRemove(item.id)}
                className="mt-1 inline-flex items-center gap-1 text-[11px] text-destructive hover:underline"
                aria-label={`Remove ${item.colorName} ${CLOSET_LABELS[item.clothType]}`}
              >
                <Trash2 className="h-3 w-3" /> Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Saved in this browser only.</p>
      <Link to="/wardrobe" className="mt-2 inline-block text-xs font-semibold text-primary underline">
        Add many clothes and see outfits
      </Link>
    </details>
  );
}

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { subscribeToOutfits, deleteOutfit, type OutfitRecord } from "@/lib/firebase";
import { Trash2 } from "lucide-react";

export default function Wardrobe() {
  const { user } = useAuth();
  const [outfits, setOutfits] = useState<OutfitRecord[]>([]);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeToOutfits(user.uid, setOutfits);
    return unsub;
  }, [user]);

  if (!user) return (
    <div className="mx-auto max-w-4xl px-4 py-8">Please sign in to view your wardrobe.</div>
  );

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-bold mb-4">Your Wardrobe</h1>
      {outfits.length === 0 ? (
        <p className="text-sm text-muted-foreground">You haven't saved any outfits yet.</p>
      ) : (
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {outfits.map((o) => (
            <div key={o.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-lg" style={{ backgroundColor: o.detectedColorHex }} />
                <div className="flex-1">
                  <p className="font-medium">{o.detectedColor} {o.clothType}</p>
                  <p className="text-xs text-muted-foreground">{new Date(o.createdAt?.toDate ? o.createdAt.toDate() : Date.now()).toLocaleString()}</p>
                </div>
                <button onClick={() => o.id && deleteOutfit(o.id)} className="text-muted-foreground"><Trash2 className="h-4 w-4" /></button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {o.suggestions.map((s, i) => (
                  <div key={i} className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-xs">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: s.colorHex }} />
                    {s.colorName} {s.itemType}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

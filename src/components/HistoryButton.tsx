import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { subscribeToOutfits } from "@/lib/firebase";
import { History } from "lucide-react";

/** Header entry point to the outfit history page, with a saved-count badge. */
export default function HistoryButton() {
  const { user } = useAuth();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!user) {
      setCount(0);
      return;
    }
    return subscribeToOutfits(user.uid, (outfits) => setCount(outfits.length));
  }, [user]);

  if (!user) return null;

  return (
    <Link
      to="/history"
      aria-label="Outfit history"
      title="Outfit history"
      className="relative rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <History className="h-5 w-5" />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}

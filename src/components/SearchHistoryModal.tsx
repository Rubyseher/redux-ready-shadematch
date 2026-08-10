import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import useSearchHistory from "@/hooks/useSearchHistory";
import { useState } from "react";

export default function SearchHistoryModal() {
  const { list, clear } = useSearchHistory();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Search history">
          <span className="material-symbols-outlined">history</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Search History</DialogTitle>
        </DialogHeader>

        <div className="mt-4 space-y-3">
          {list.length === 0 ? (
            <p className="text-sm text-muted-foreground">No recent searches yet.</p>
          ) : (
            list.map((s) => (
              <div key={s.id} className="flex items-center gap-3 rounded-lg border border-border p-3">
                <div className="h-10 w-10 rounded-lg" style={{ backgroundColor: s.colorHex }} />
                <div className="flex-1">
                  <p className="text-sm font-medium text-foreground">{s.colorName} {s.clothType}</p>
                  <p className="text-xs text-muted-foreground">{new Date(s.timestamp).toLocaleString()}</p>
                </div>
              </div>
            ))
          )}

          {list.length > 0 && (
            <div className="mt-3 flex justify-end">
              <Button variant="ghost" onClick={() => clear()}>Clear</Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

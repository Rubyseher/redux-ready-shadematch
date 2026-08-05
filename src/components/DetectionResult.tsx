import type { ClothType } from "@/lib/colorAnalysis";

interface DetectionResultProps {
  clothType: ClothType;
  colorName: string;
  colorHex: string;
}

const clothIcons: Record<ClothType, string> = {
  shirt: "checkroom",
  "t-shirt": "checkroom",
  pants: "checkroom",
  jacket: "checkroom",
  dress: "checkroom",
  skirt: "checkroom",
  hoodie: "checkroom",
  kurta: "checkroom",
  saree: "checkroom",
};

const clothLabels: Record<ClothType, string> = {
  shirt: "Shirt",
  "t-shirt": "T-Shirt",
  pants: "Pants",
  jacket: "Jacket",
  dress: "Dress",
  skirt: "Skirt",
  hoodie: "Hoodie",
  kurta: "Kurta",
  saree: "Saree",
};

export default function DetectionResult({ clothType, colorName, colorHex }: DetectionResultProps) {
  return (
    <div className="glass-card flex flex-col gap-4 rounded-2xl p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-6">
      <div className="flex items-center gap-4 sm:gap-6">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 sm:h-14 sm:w-14">
          <span className="material-symbols-outlined text-2xl text-primary">
            {clothIcons[clothType] || "checkroom"}
          </span>
        </div>
        <div className="flex-1">
          <p className="text-xs font-medium text-muted-foreground sm:text-sm">Detected Clothing</p>
          <p className="text-lg font-bold text-foreground sm:text-xl">
            {clothLabels[clothType] || clothType}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-3 border-t border-border/50 pt-3 sm:ml-auto sm:border-t-0 sm:pt-0">
        <div
          className="h-10 w-10 rounded-lg shadow-inner ring-1 ring-border/50"
          style={{ backgroundColor: colorHex }}
        />
        <div>
          <p className="text-xs font-medium text-muted-foreground sm:text-sm">Color</p>
          <p className="font-semibold text-foreground">{colorName}</p>
        </div>
      </div>
    </div>
  );
}

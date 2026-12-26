import { CLOTH_LABELS, COLOR_CHOICES, type ClothType } from "@/lib/colorAnalysis";

interface DetectionResultProps {
  clothType: ClothType;
  colorName: string;
  colorHex: string;
  onTypeChange: (type: ClothType) => void;
  onColorChange: (color: { name: string; hex: string }) => void;
}

const selectClass =
  "mt-0.5 cursor-pointer rounded-lg border border-border bg-card px-2 py-1 text-base font-semibold text-foreground";

export default function DetectionResult({ clothType, colorName, colorHex, onTypeChange, onColorChange }: DetectionResultProps) {
  const known = COLOR_CHOICES.some((c) => c.name === colorName);

  return (
    <div className="glass-card rounded-2xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-4 sm:gap-6">
        <div
          className="h-12 w-12 rounded-xl shadow-inner ring-1 ring-border/50 sm:h-14 sm:w-14"
          style={{ backgroundColor: colorHex }}
        />
        <label className="flex flex-col text-xs font-medium text-muted-foreground sm:text-sm">
          Colour
          <select
            className={selectClass}
            value={colorName}
            onChange={(e) => {
              const choice = COLOR_CHOICES.find((c) => c.name === e.target.value);
              if (choice) onColorChange(choice);
            }}
          >
            {!known && <option value={colorName}>{colorName}</option>}
            {COLOR_CHOICES.map((c) => (
              <option key={c.name} value={c.name}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col text-xs font-medium text-muted-foreground sm:text-sm">
          Clothing
          <select
            className={selectClass}
            value={clothType}
            onChange={(e) => onTypeChange(e.target.value as ClothType)}
          >
            {Object.entries(CLOTH_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        This is our best guess. If it's wrong, change it here and the matches update.
      </p>
    </div>
  );
}

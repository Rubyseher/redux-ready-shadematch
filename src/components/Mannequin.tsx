import type { Piece, Slot, StyleProfile } from "@/lib/outfit";

interface MannequinProps {
  pieces: Partial<Record<Slot, Piece>>;
  shape: "pants" | "skirt" | "dress";
  skin?: StyleProfile["skin"];
}

/** The figure follows the chosen tone, and stays neutral when none is chosen. */
const TONES: Record<StyleProfile["skin"], string> = {
  "": "#b9b2a9", light: "#e8c4a2", medium: "#b98460", deep: "#704832",
};

/** A simple figure that wears the chosen colours. */
export default function Mannequin({ pieces, shape, skin = "" }: MannequinProps) {
  const tone = TONES[skin] ?? TONES[""];
  const { top, bottom, layer, shoes } = pieces;
  const fill = (piece?: Piece) => piece?.colorHex ?? "#d9d4cc";
  const line = { stroke: "hsl(var(--foreground))", strokeOpacity: 0.25, strokeWidth: 1 };
  const label = Object.values(pieces).map((p) => p.colorName).join(", ");

  return (
    <svg viewBox="0 0 120 250" className="mx-auto h-64 w-auto" role="img" aria-label={`Outfit preview: ${label}`}>
      <g fill={tone}>
        <circle cx="60" cy="24" r="15" />
        <rect x="55" y="37" width="10" height="10" />
        <circle cx="24" cy="125" r="5" />
        <circle cx="96" cy="125" r="5" />
      </g>
      {shape === "pants" && <path d="M41 112 H79 L82 224 H66 L60 140 L54 224 H38 Z" fill={fill(bottom)} {...line} />}
      {shape === "skirt" && (
        <>
          <path d="M47 160 H55 V224 H47 Z M65 160 H73 V224 H65 Z" fill={tone} />
          <path d="M42 112 H78 L90 172 H30 Z" fill={fill(bottom)} {...line} />
        </>
      )}
      <path d="M38 50 Q60 40 82 50 L100 116 L91 120 L79 78 L79 118 H41 L41 78 L29 120 L20 116 Z" fill={fill(top)} {...line} />
      {shape === "dress" && (
        <>
          <path d="M47 180 H55 V224 H47 Z M65 180 H73 V224 H65 Z" fill={tone} />
          <path d="M41 78 H79 L92 188 H28 Z" fill={fill(top)} {...line} />
        </>
      )}
      {layer && (
        <path
          d="M38 50 L52 46 L55 122 H40 L41 78 L29 120 L20 116 Z M82 50 L68 46 L65 122 H80 L79 78 L91 120 L100 116 Z"
          fill={fill(layer)} {...line}
        />
      )}
      <path d="M37 224 H55 V232 Q46 236 33 233 Q31 227 37 224 Z M65 224 H83 Q89 227 87 233 Q74 236 65 232 Z" fill={fill(shoes)} {...line} />
    </svg>
  );
}

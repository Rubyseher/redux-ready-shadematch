import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ImagePlus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import GenderSelector from "@/components/GenderSelector";
import ThemeToggle from "@/components/ThemeToggle";
import Mannequin from "@/components/Mannequin";
import { analyzeImage, COLOR_CHOICES, getShoppingLinks } from "@/lib/colorAnalysis";
import { guessGarment } from "@/lib/garmentModel";
import { isGeminiConfigured, readPhoto } from "@/lib/geminiService";
import { createThumbnail } from "@/lib/imageUtils";
import { useLocalState } from "@/lib/localStore";
import { EMPTY_PROFILE, type Gender, type StyleProfile, type Suggestion } from "@/lib/outfit";
import {
  buildLooks, shoppingList, newId, CLOSET_LABELS, type ClosetItem, type ClosetType,
} from "@/lib/wardrobe";

const TYPES = Object.keys(CLOSET_LABELS) as ClosetType[];
const FULL = "Your browser's storage is full. Remove some clothes and try again.";

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { resolve(img); URL.revokeObjectURL(url); };
    img.onerror = () => { reject(new Error("unreadable")); URL.revokeObjectURL(url); };
    img.src = url;
  });
}

function Swatch({ item }: { item: ClosetItem }) {
  return item.thumbnail ? (
    <img src={item.thumbnail} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
  ) : (
    <span className="h-10 w-10 shrink-0 rounded-lg border border-border" style={{ backgroundColor: item.colorHex }} />
  );
}

/** Amazon for the piece and, unless the card has its own, Pinterest for the whole look. */
function BuyLinks({ idea, gender, look, pinterest = false }: { idea: Suggestion; gender: Gender; look: string[]; pinterest?: boolean }) {
  const links = getShoppingLinks(idea.colorName, idea.itemType, gender, look)
    .filter((l) => l.store === "Amazon India" || (pinterest && l.store === "Pinterest"));
  return (
    <span className="flex flex-wrap gap-3">
      {links.map((l) => (
        <a key={l.store} href={l.url} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-primary underline">
          {l.store === "Pinterest" ? "See it on Pinterest" : "Buy on Amazon"}
        </a>
      ))}
    </span>
  );
}

export default function Wardrobe() {
  const [gender, setGender] = useLocalState<Gender>("gender", "men");
  const [profile] = useLocalState<StyleProfile>("style-profile", EMPTY_PROFILE);
  const [closet, setCloset] = useLocalState<ClosetItem[]>("my-closet", []);
  const [aiPhoto] = useLocalState<"ask" | "yes" | "no">("ai-photo", "ask");
  const [adding, setAdding] = useState(0);
  // The list as it is now, for photos that finish after an edit.
  const latest = useRef(closet);
  latest.current = closet;

  const update = (next: ClosetItem[]) => {
    latest.current = next;
    if (!setCloset(next)) toast.error(FULL);
  };

  const guessOnDevice = async (img: HTMLImageElement) => {
    const local = analyzeImage(img);
    return { ...local, clothType: (await guessGarment(img, true)) ?? local.clothType };
  };

  const addPhotos = async (files: File[]) => {
    let failed = 0;
    setAdding(files.length);
    for (const file of files) {
      try {
        const img = await loadImage(file);
        const reading = aiPhoto === "yes" && isGeminiConfigured() ? await readPhoto(img) : null;
        const guess = reading
          ? { clothType: reading.clothType, name: reading.colorName, hex: reading.colorHex }
          : await guessOnDevice(img);
        update([
          {
            id: newId(),
            clothType: guess.clothType,
            colorName: guess.name,
            colorHex: guess.hex,
            thumbnail: createThumbnail(img, 160) ?? undefined,
          },
          ...latest.current,
        ]);
      } catch {
        failed += 1;
      }
      setAdding((n) => n - 1);
    }
    if (failed) toast.error(failed === 1 ? "Couldn't open one photo." : `Couldn't open ${failed} photos.`);
  };

  const edit = (id: string, change: Partial<ClosetItem>) =>
    update(closet.map((c) => (c.id === id ? { ...c, ...change } : c)));

  const looks = useMemo(() => buildLooks(closet, gender, profile), [closet, gender, profile]);
  const buys = useMemo(() => shoppingList(closet, gender, profile), [closet, gender, profile]);
  const name = (item: ClosetItem) => `${item.colorName} ${CLOSET_LABELS[item.clothType]}`;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/50 bg-card/80">
        <div className="h-1.5 bg-gradient-to-r from-primary via-accent to-success" />
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <div className="flex items-center gap-2">
            <GenderSelector value={gender} onChange={setGender} />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-8 px-4 py-6 sm:px-6">
        <section>
          <h1 className="text-2xl font-bold text-foreground">My wardrobe</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Add your clothes and shoes, one piece per photo. Saved in this browser only.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
              <ImagePlus className="h-4 w-4" /> Add photos
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                disabled={adding > 0}
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  if (files.length) addPhotos(files);
                }}
              />
            </label>
            <button
              onClick={() => update([{ id: newId(), clothType: "pants", colorName: "Black", colorHex: "#1a1a1a" }, ...closet])}
              className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground"
            >
              <Plus className="h-4 w-4" /> Add without a photo
            </button>
          </div>
          {adding > 0 && <p role="status" className="mt-2 text-sm text-muted-foreground">Adding {adding} more…</p>}
          {closet.length > 0 && (
            <>
              <p className="mt-4 text-sm font-medium text-foreground">
                Check each piece. The guess can be wrong, so fix the type and colour here.
              </p>
              <ul className="mt-2 grid gap-3 sm:grid-cols-2">
                {closet.map((item) => (
                  <li key={item.id} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
                    <Swatch item={item} />
                    <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                      <select
                        aria-label="Clothing"
                        value={item.clothType}
                        onChange={(e) => edit(item.id, { clothType: e.target.value as ClosetType })}
                        className="min-w-0 rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-foreground"
                      >
                        {TYPES.map((t) => <option key={t} value={t}>{CLOSET_LABELS[t]}</option>)}
                      </select>
                      <select
                        aria-label="Colour"
                        value={item.colorName}
                        onChange={(e) => {
                          const colour = COLOR_CHOICES.find((c) => c.name === e.target.value);
                          if (colour) edit(item.id, { colorName: colour.name, colorHex: colour.hex });
                        }}
                        className="min-w-0 rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-foreground"
                      >
                        {!COLOR_CHOICES.some((c) => c.name === item.colorName) && <option>{item.colorName}</option>}
                        {COLOR_CHOICES.map((c) => <option key={c.name}>{c.name}</option>)}
                      </select>
                    </div>
                    <button
                      onClick={() => update(closet.filter((c) => c.id !== item.id))}
                      aria-label={`Remove ${name(item)}`}
                      className="rounded-lg p-2 text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {looks.length > 0 && (
          <section>
            <h2 className="font-sans text-lg font-bold text-foreground">Outfits from your wardrobe</h2>
            <ul className="mt-3 grid gap-4 sm:grid-cols-2">
              {looks.map((look) => {
                const names = [...look.owned.map(name), ...look.buy.map((b) => `${b.colorName} ${b.itemType}`)];
                return (
                  <li key={look.key} className="flex gap-3 rounded-2xl border border-border bg-card p-3">
                    <div className="w-28 shrink-0">
                      <Mannequin pieces={look.pieces} shape={look.shape} skin={profile.skin} />
                    </div>
                    <ul className="min-w-0 flex-1 space-y-2">
                      {look.owned.map((item) => (
                        <li key={item.id} className="flex items-center gap-2 text-sm text-foreground">
                          <Swatch item={item} /> {name(item)}
                        </li>
                      ))}
                      {look.buy.map((idea) => (
                        <li key={idea.slot} className="rounded-lg border border-dashed border-primary/50 p-2 text-sm text-foreground">
                          <span className="block">To buy: {idea.colorName} {idea.itemType}</span>
                          <BuyLinks idea={idea} gender={gender} look={names} />
                        </li>
                      ))}
                      <li>
                        <a
                          href={getShoppingLinks(look.pieces.top?.colorName ?? "", "outfit", gender, names)[0].url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-primary underline"
                        >
                          See this look on Pinterest
                        </a>
                      </li>
                    </ul>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {buys.length > 0 && (
          <section>
            <h2 className="font-sans text-lg font-bold text-foreground">Worth buying</h2>
            <ul className="mt-3 space-y-3">
              {buys.map(({ item, goesWith }) => (
                <li key={item.slot} className="flex items-start gap-3 rounded-xl border border-border bg-card p-3">
                  <span className="h-10 w-10 shrink-0 rounded-lg border border-border" style={{ backgroundColor: item.colorHex }} />
                  <div className="text-sm text-foreground">
                    <p className="font-semibold">{item.colorName} {item.itemType}</p>
                    <p className="text-xs text-muted-foreground">Goes with your {goesWith.slice(0, 3).map(name).join(", ")}{goesWith.length > 3 ? ` and ${goesWith.length - 3} more` : ""}</p>
                    <BuyLinks pinterest idea={item} gender={gender} look={[`${item.colorName} ${item.itemType}`, name(goesWith[0])]} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

import { CLOTH_LABELS, type ClothType } from "./colorAnalysis";
import {
  rankColours, score, slotOf, EMPTY_PROFILE,
  type Gender, type Piece, type Slot, type StyleProfile, type Suggestion,
} from "./outfit";

/** A closet can also hold shoes, which the photo screen never asks about. */
export type ClosetType = ClothType | "shoes";

export const CLOSET_LABELS: Record<ClosetType, string> = { ...CLOTH_LABELS, shoes: "Shoes" };

export interface ClosetItem {
  id: string;
  clothType: ClosetType;
  colorName: string;
  colorHex: string;
  thumbnail?: string;
}

export interface Look {
  key: string;
  owned: ClosetItem[];
  /** Pieces to buy because nothing they own fills the gap. */
  buy: Suggestion[];
  pieces: Partial<Record<Slot, Piece>>;
  shape: "pants" | "skirt" | "dress";
}

/** Below this, two pieces clash or look like one block of colour. */
const GOOD = -1.5;

export const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const asPiece = (item: ClosetItem): Piece => ({
  slot: slotOf(item.clothType), colorName: item.colorName, colorHex: item.colorHex,
});

const isOnePiece = (item: ClosetItem) => item.clothType === "dress" || item.clothType === "saree";

/** The owned item that goes best with what is already worn, if any goes at all. */
function bestOwned(options: ClosetItem[], worn: Piece[], profile: StyleProfile): ClosetItem | undefined {
  return options
    .map((item) => ({ item, value: score(asPiece(item), worn, profile) }))
    .filter((o) => o.value >= GOOD)
    .sort((a, b) => b.value - a.value)[0]?.item;
}

interface Draft extends Look {
  /** The top, bottom or one-piece the look is built on. */
  core: string[];
  value: number;
}

/** Outfits from their own clothes, naming what to buy only where nothing fits. */
export function buildLooks(
  items: ClosetItem[], gender: Gender, profile: StyleProfile = EMPTY_PROFILE, limit = 6
): Look[] {
  const inSlot = (slot: Slot) => items.filter((i) => !isOnePiece(i) && slotOf(i.clothType) === slot);
  const tops = inSlot("top"), bottoms = inSlot("bottom"), layers = inSlot("layer"), shoes = inSlot("shoes");

  const cores: ClosetItem[][] = items.filter(isOnePiece).map((i) => [i]);
  const paired = new Set<string>();
  for (const top of tops) {
    for (const bottom of bottoms) {
      if (score(asPiece(bottom), [asPiece(top)], profile) < GOOD) continue;
      cores.push([top, bottom]);
      paired.add(top.id).add(bottom.id);
    }
  }
  // A piece with no partner still gets a look, with the partner to buy.
  for (const item of [...tops, ...bottoms]) if (!paired.has(item.id)) cores.push([item]);

  const drafts: Draft[] = cores.map((core) => {
    const owned = [...core];
    const buy: Suggestion[] = [];
    const worn = core.map(asPiece);
    let value = worn.length > 1 ? score(worn[1], [worn[0]], profile) : 0;

    const fill = (slot: Slot, options: ClosetItem[], required: boolean) => {
      const mine = bestOwned(options, worn, profile);
      if (mine) {
        value += score(asPiece(mine), worn, profile);
        owned.push(mine);
        worn.push(asPiece(mine));
      } else if (required) {
        const idea = rankColours(slot, worn, gender, profile)[0];
        buy.push(idea);
        worn.push(idea);
      }
    };

    if (!isOnePiece(core[0])) {
      if (!worn.some((p) => p.slot === "bottom")) fill("bottom", [], true);
      if (!worn.some((p) => p.slot === "top")) fill("top", [], true);
    }
    fill("shoes", shoes, true);
    if (core[0].clothType !== "saree") fill("layer", layers, false);

    const pieces: Look["pieces"] = {};
    for (const p of worn) pieces[p.slot] = p;
    const skirt = core.some((i) => i.clothType === "skirt") || buy.some((b) => b.itemType === "Skirt");

    return {
      key: core.map((i) => i.id).join("+"),
      core: core.map((i) => i.id),
      owned, buy, pieces, value,
      shape: isOnePiece(core[0]) ? "dress" : skirt ? "skirt" : "pants",
    };
  });

  // Least to buy first, then the best colours.
  drafts.sort((a, b) => a.buy.length - b.buy.length || b.value - a.value);

  // Show as many different pieces as possible before repeating any.
  const uses = new Map<string, number>();
  const picked: Draft[] = [];
  for (const round of [0, 1]) {
    for (const draft of drafts) {
      if (picked.length >= limit) break;
      if (picked.includes(draft)) continue;
      const seen = draft.core.map((id) => uses.get(id) ?? 0);
      const fits = round === 0 ? seen.some((n) => n === 0) : seen.every((n) => n < 2);
      if (!fits) continue;
      picked.push(draft);
      for (const id of draft.core) uses.set(id, (uses.get(id) ?? 0) + 1);
    }
  }
  return picked.map(({ key, owned, buy, pieces, shape }) => ({ key, owned, buy, pieces, shape }));
}

export interface Purchase {
  item: Suggestion;
  /** Their own pieces this would be worn with. */
  goesWith: ClosetItem[];
}

/** What is worth buying: a colour they do not own that completes the most of their clothes. */
export function shoppingList(items: ClosetItem[], gender: Gender, profile: StyleProfile = EMPTY_PROFILE): Purchase[] {
  const of = (...slots: Slot[]) => items.filter((i) => !isOnePiece(i) && slots.includes(slotOf(i.clothType)));
  const onePieces = items.filter(isOnePiece);

  const needs: [slot: Slot, partners: ClosetItem[]][] = [
    ["bottom", of("top")],
    ["top", of("bottom")],
    ["shoes", [...onePieces, ...(of("bottom").length ? of("bottom") : of("top"))]],
    ["layer", [...of("top"), ...onePieces.filter((i) => i.clothType === "dress")]],
  ];

  return needs.flatMap(([slot, partners]) => {
    const owned = of(slot);
    const unmatched = partners.filter(
      (p) => !owned.some((o) => score(asPiece(o), [asPiece(p)], profile) >= GOOD)
    );
    if (!unmatched.length) return [];

    const best = rankColours(slot, [], gender, profile)
      .filter((idea) => !owned.some((o) => o.colorName === idea.colorName))
      .map((item, index) => {
        const values = unmatched.map((p) => score(item, [asPiece(p)], profile));
        const goesWith = unmatched.filter((_, i) => values[i] >= 0);
        const total = values.reduce((sum, v) => sum + v, 0);
        return { item, goesWith, value: goesWith.length * 10 + total / unmatched.length - index * 0.01 };
      })
      .sort((a, b) => b.value - a.value)[0];

    return best?.goesWith.length ? [{ item: best.item, goesWith: best.goesWith }] : [];
  });
}

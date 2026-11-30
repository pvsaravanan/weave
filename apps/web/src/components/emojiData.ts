import { Car, Flag, Hash, Lightbulb, PawPrint, Smile, Trophy, UtensilsCrossed, type LucideIcon } from 'lucide-react';

/** One emoji from the bundled emojibase data (English, compact). */
export interface EmojiEntry {
  unicode: string;
  label: string;
  tags?: string[];
  group?: number;
  order?: number;
  /** skin-tone variants, light to dark */
  skins?: { unicode: string }[];
}

/** Picker categories, built from emojibase groups (group 2 holds the bare skin-tone modifiers). */
export const EMOJI_GROUPS: { name: string; groups: number[]; icon: LucideIcon }[] = [
  { name: 'Smileys & People', groups: [0, 1], icon: Smile },
  { name: 'Animals & Nature', groups: [3], icon: PawPrint },
  { name: 'Food & Drink', groups: [4], icon: UtensilsCrossed },
  { name: 'Activities', groups: [6], icon: Trophy },
  { name: 'Travel & Places', groups: [5], icon: Car },
  { name: 'Objects', groups: [7], icon: Lightbulb },
  { name: 'Symbols', groups: [8], icon: Hash },
  { name: 'Flags', groups: [9], icon: Flag },
];

export interface EmojiCatalog {
  sections: { name: string; emojis: EmojiEntry[] }[];
  /** base emoji (any tone) → entry, for showing recent picks with the current tone */
  byUnicode: Map<string, EmojiEntry>;
}

let catalog: Promise<EmojiCatalog> | null = null;

/** The emoji catalog, loaded on first use (it's ~500 KB of data, bundled with the app). */
export function loadEmojis(): Promise<EmojiCatalog> {
  catalog ??= import('emojibase-data/en/compact.json')
    .then((m) => {
      const all = (m.default as EmojiEntry[]).filter((e) => e.group !== undefined && e.group !== 2);
      const sections = EMOJI_GROUPS.map((g) => ({
        name: g.name,
        emojis: all.filter((e) => g.groups.includes(e.group!)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
      }));
      const byUnicode = new Map<string, EmojiEntry>();
      for (const e of all) {
        byUnicode.set(e.unicode, e);
        for (const s of e.skins ?? []) byUnicode.set(s.unicode, e);
      }
      return { sections, byUnicode };
    })
    .catch((err) => {
      catalog = null;
      throw err;
    });
  return catalog;
}

/** Every word of the query must start a word of the label or a tag. */
export function emojiMatches(e: EmojiEntry, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [...e.label.toLowerCase().split(/[\s:,-]+/), ...(e.tags ?? [])];
  return words.every((w) => hay.some((h) => h.startsWith(w)));
}

/** The emoji to show for an entry with the chosen skin tone (if it has tones). */
export const withSkin = (e: EmojiEntry, skin: number | undefined) => (skin !== undefined && e.skins?.[skin]?.unicode) || e.unicode;

export const SKIN_TONES = ['👋', '👋🏻', '👋🏼', '👋🏽', '👋🏾', '👋🏿'];

import { describe, expect, it } from 'vitest';
import { EMOJI_GROUPS, emojiMatches, loadEmojis, withSkin } from '../src/components/emojiData';
import { validIcon } from '../src/components/DocIcon';
import { DOC_ICONS, iconColor, iconLabel } from '../src/components/iconSet';
import type { DocIconData } from '@weave/model/types';

describe('icon picker: emoji', () => {
  it('loads every category, in order, without the bare skin-tone modifiers', async () => {
    const { sections, byUnicode } = await loadEmojis();
    expect(sections.map((s) => s.name)).toEqual(EMOJI_GROUPS.map((g) => g.name));
    expect(sections[0].emojis[0].unicode).toBe('😀');
    const all = sections.flatMap((s) => s.emojis);
    expect(all.length).toBeGreaterThan(1800);
    expect(all.some((e) => e.unicode === '🏻')).toBe(false);
    // a toned pick maps back to its emoji, so "Recent" can redraw it with the current tone
    expect(byUnicode.get('👋🏽')?.unicode).toBe('👋');
  });

  it('filters by label and tags, every word matching the start of a word', async () => {
    const all = (await loadEmojis()).sections.flatMap((s) => s.emojis);
    const hits = (q: string) => all.filter((e) => emojiMatches(e, q)).map((e) => e.unicode);
    expect(hits('rocket')).toContain('🚀');
    expect(hits('wave')).toContain('👋');
    expect(hits('red heart')).toContain('❤️');
    expect(hits('ocket')).not.toContain('🚀');
  });

  it('applies the chosen skin tone only to emoji that have one', async () => {
    const { byUnicode } = await loadEmojis();
    expect(withSkin(byUnicode.get('👋')!, 2)).toBe('👋🏽');
    expect(withSkin(byUnicode.get('🚀')!, 2)).toBe('🚀');
    expect(withSkin(byUnicode.get('👋')!, undefined)).toBe('👋');
  });
});

describe('icon picker: icons', () => {
  it('only draws icons it knows, in palette colours', () => {
    expect(validIcon({ type: 'icon', name: 'Rocket', color: 'blue' })).toBeTruthy();
    expect(validIcon({ type: 'icon', name: 'NotAnIcon', color: 'blue' })).toBeUndefined();
    expect(validIcon({ type: 'emoji', unicode: '🚀' })).toBeTruthy();
    expect(validIcon({ type: 'emoji', unicode: 'x'.repeat(50) })).toBeUndefined();
    expect(validIcon('🚀' as unknown as DocIconData)).toBeUndefined();
    expect(iconColor('purple')).toBe('var(--c-purple)');
    expect(iconColor('url(evil)')).toBe('currentColor');
  });

  it('has a searchable label for every icon', () => {
    expect(iconLabel('ChartLine')).toBe('chart line');
    expect(iconLabel('Grid3x3')).toBe('grid 3x3');
    expect(iconLabel('Flower2')).toBe('flower 2');
    expect(Object.keys(DOC_ICONS).length).toBeGreaterThan(140);
  });
});

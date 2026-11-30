import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const { EMOJI_STICKERS, STICKERS, STICKER_SETS, TEMPLATES, TEMPLATE_CATEGORIES, stickerDef } = await import('../src/edgeless/templates');

describe('sticker sets and templates', () => {
  it('has plenty in every set and category', () => {
    const count = Object.fromEntries(STICKER_SETS.map((s) => [s.name, s.items.length]));
    expect(count).toEqual({ Arrows: 30, Doodles: 30, Paper: 30 });
    expect(EMOJI_STICKERS.length).toBeGreaterThanOrEqual(80);
    expect(new Set(EMOJI_STICKERS).size).toBe(EMOJI_STICKERS.length);
    const per = Object.fromEntries(TEMPLATE_CATEGORIES.map((c) => [c, TEMPLATES.filter((t) => t.category === c).length]));
    for (const c of TEMPLATE_CATEGORIES) expect(per[c]).toBeGreaterThanOrEqual(7);
  });

  it('gives every sticker and template its own id, and finds every sticker by id', () => {
    const ids = [...STICKERS, ...STICKER_SETS.flatMap((s) => s.items)].map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(stickerDef(id)?.id).toBe(id);
    const t = TEMPLATES.map((x) => x.id);
    expect(new Set(t).size).toBe(t.length);
  });

  it('every template builds elements with their own ids, and its connectors join its own elements', () => {
    for (const t of TEMPLATES) {
      const els = t.build();
      const ids = new Set(els.map((e) => e.id));
      expect(ids.size, t.name).toBe(els.length);
      for (const e of els)
        if (e.type === 'connector') {
          expect(ids.has(e.source.id!), `${t.name}: connector source`).toBe(true);
          expect(ids.has(e.target.id!), `${t.name}: connector target`).toBe(true);
        }
    }
  });
});

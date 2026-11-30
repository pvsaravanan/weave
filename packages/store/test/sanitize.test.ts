import { beforeEach, describe, expect, it, vi } from 'vitest';
import { safeUrl, sanitizeStoredHtml } from '@weave/core/html';
import type { Doc, NoteElement, SurfaceElement, Tag, Workspace } from '@weave/model/types';
import type { WorkspaceExport } from '../src/store';
import { idb } from '@weave/test-utils/idbMock';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

describe('sanitizeStoredHtml', () => {
  it('strips event handlers, scripts and images', () => {
    expect(sanitizeStoredHtml('<img src=x onerror=alert(1)>hi')).toBe('hi');
    expect(sanitizeStoredHtml('<script>alert(1)</script>x')).toBe('x');
    expect(sanitizeStoredHtml('<b onclick="alert(1)">y</b>')).toBe('<b>y</b>');
  });

  it('drops unsafe hrefs but keeps safe ones', () => {
    expect(sanitizeStoredHtml('<a href="javascript:alert(1)">x</a>')).toBe('<a>x</a>');
    expect(sanitizeStoredHtml('<a href=" JavaScript:alert(1)">x</a>')).toBe('<a>x</a>');
    expect(sanitizeStoredHtml('<a href="https://x.com">x</a>')).toBe('<a href="https://x.com">x</a>');
  });

  it('unwraps unknown elements and keeps their text', () => {
    expect(sanitizeStoredHtml('<section><h1>T</h1> a</section>')).toBe('T a');
  });

  it('is the identity for editor output', () => {
    const samples = [
      'Hello <b>world</b> <a href="https://x.com">x</a> <span class="doc-ref" data-doc-id="abc" contenteditable="false">Doc</span> <mark data-color="yellow">hi</mark> a&nbsp;&nbsp;b<br>',
      'plain text with no markup',
      'a &lt; b and c &amp; d',
      '<div>line one</div><div>line <i>two</i></div>',
      '',
    ];
    for (const s of samples) expect(sanitizeStoredHtml(s)).toBe(s);
  });
});

describe('safeUrl', () => {
  it('allows web links and mailto for links', () => {
    expect(safeUrl('https://x.com/a', 'link')).toBe('https://x.com/a');
    expect(safeUrl('http://x.com', 'link')).toBe('http://x.com');
    expect(safeUrl('mailto:a@b.c', 'link')).toBe('mailto:a@b.c');
    expect(safeUrl('javascript:alert(1)', 'link')).toBeUndefined();
    expect(safeUrl('data:text/html,hi', 'link')).toBeUndefined();
    expect(safeUrl(undefined, 'link')).toBeUndefined();
  });

  it('allows web, raster data and blob URLs for images only', () => {
    expect(safeUrl('https://x.com/a.png', 'image')).toBe('https://x.com/a.png');
    expect(safeUrl('data:image/png;base64,AAAA', 'image')).toBe('data:image/png;base64,AAAA');
    expect(safeUrl('blob:http://localhost/1', 'image')).toBe('blob:http://localhost/1');
    // only used as <img src>, where an SVG can't run scripts — the feature tour's illustrations are SVG data URLs
    expect(safeUrl('data:image/svg+xml,<svg/>', 'image')).toBe('data:image/svg+xml,<svg/>');
    expect(safeUrl('data:text/html,<script>alert(1)</script>', 'image')).toBeUndefined();
    expect(safeUrl('javascript:alert(1)', 'image')).toBeUndefined();
    expect(safeUrl('mailto:a@b.c', 'image')).toBeUndefined();
  });
});

describe('importWorkspace cleans imported content', () => {
  beforeEach(() => idb.clear());

  it('removes script-bearing text, unsafe bookmark URLs, cell handlers and unsafe images', async () => {
    vi.resetModules();
    const mod = await import('../src/store');
    await mod.hydrate();
    await mod.loadHistory();

    const ws: Workspace = { id: 'w-old', name: 'Evil', color: '#000', createdAt: 0 };
    const note: NoteElement = {
      id: 'n1',
      type: 'note',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      background: '',
      inPage: true,
      blocks: [
        { id: 'b1', type: 'paragraph', text: '<img src=x onerror=alert(1)>Hi <b>there</b>' },
        { id: 'b2', type: 'code', text: '<img src=x onerror=alert(2)>' },
        { id: 'b3', type: 'bookmark', text: '', url: 'javascript:alert(3)' },
        { id: 'b4', type: 'table', text: '', rows: [['<img src=x onerror=alert(4)>cell', 'ok']] },
        { id: 'b5', type: 'image', text: '', src: 'javascript:alert(5)' },
      ],
    };
    const image: SurfaceElement = { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, src: 'javascript:alert(6)' };
    const doc: Doc = {
      id: 'd-old',
      workspaceId: 'w-old',
      title: 'Imported',
      mode: 'page',
      createdAt: 0,
      updatedAt: 0,
      trashed: false,
      favorite: false,
      tags: [],
      elements: [note, image],
    };
    const tag: Tag = { id: 't-old', workspaceId: 'w-old', name: 't', color: '#000' };
    const data = { format: 'weave-workspace', version: 1, workspace: ws, docs: [doc], tags: [tag], collections: [] } as unknown as WorkspaceExport;

    mod.useStore.getState().importWorkspace(data);
    const stored = Object.values(mod.useStore.getState().docs).find((d) => d.title === 'Imported')!;
    const el = stored.elements[0] as NoteElement;
    const [b1, b2, b3, b4, b5] = el.blocks;

    expect(b1.text).toBe('Hi <b>there</b>');
    expect(b2.text).toBe('<img src=x onerror=alert(2)>'); // code blocks are plain text
    expect(b3.url).toBeUndefined();
    expect(b4.rows).toEqual([['cell', 'ok']]);
    expect(b5.src).toBeUndefined();
    expect(stored.elements.some((e) => e.type === 'image')).toBe(false);
    expect(JSON.stringify(stored)).not.toMatch(/onerror=alert\((1|3|4)\)|javascript:/);
  });
});

import { describe, expect, it, vi } from 'vitest';
import type { FrameElement, SurfaceElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const toBlob = vi.fn(async () => new Blob([PNG], { type: 'image/png' }));
vi.mock('html-to-image', () => ({ toBlob }));
// a 1×1 PNG
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0));
const { buildPdf, bytesOf, exportAreas, renderArea, prepareExternal, letterTile } = await import('../src/edgeless/exportBoard');

const shape = (id: string, x: number, y: number) =>
  ({ id, type: 'shape', shape: 'rect', x, y, w: 100, h: 50, fill: '', stroke: '', strokeWidth: 1, text: '', textColor: '', fontSize: 14 }) as SurfaceElement;
const frame = (id: string, x: number): FrameElement => ({ id, type: 'frame', x, y: 0, w: 800, h: 450, title: id, background: '' });

describe('exporting the board', () => {
  const els = [shape('a', 0, 0), shape('b', 300, 200)];
  it('covers the whole board or the selection, with a margin; or one area per frame', () => {
    expect(exportAreas('png-board', els, [], [])).toEqual([{ x: -32, y: -32, w: 464, h: 314 }]);
    expect(exportAreas('png-selection', els, ['b'], [])).toEqual([{ x: 268, y: 168, w: 164, h: 114 }]);
    expect(exportAreas('pdf-frames', els, [], [frame('f2', 900), frame('f1', 0)])).toEqual([
      { x: 900, y: 0, w: 800, h: 450 },
      { x: 0, y: 0, w: 800, h: 450 },
    ]);
    expect(exportAreas('png-board', [], [], [])).toEqual([]);
  });

  it('draws an area at 100%, shifted to its corner, at double resolution', async () => {
    const layer = document.createElement('div');
    await renderArea(layer, { x: 100, y: 50, w: 200, h: 120 }, '#fff');
    expect(toBlob).toHaveBeenCalledWith(
      layer,
      expect.objectContaining({
        width: 200,
        height: 120,
        pixelRatio: 2,
        backgroundColor: '#fff',
        style: expect.objectContaining({ transform: 'translate(-100px, -50px) scale(1)' }),
      }),
    );
  });

  it('builds a PDF with a page per area, sized to it', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const png = new Blob([PNG], { type: 'image/png' });
    const out = await buildPdf([
      { blob: png, area: { x: 0, y: 0, w: 800, h: 450 } },
      { blob: png, area: { x: 0, y: 0, w: 400, h: 400 } },
    ]);
    const pdf = await PDFDocument.load(new Uint8Array(await bytesOf(out)));
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 600, height: 337.5 });
  });

  it('swaps pictures from other sites for drawable copies, or stand-ins, and puts them back', async () => {
    const layer = document.createElement('div');
    layer.innerHTML = `
      <img id="ok" src="https://images.example.com/a.png">
      <span class="site-badge" data-letter="G"><img id="icon" src="https://www.google.com/s2/favicons?domain=github.com&sz=64"></span>
      <img id="refused" src="https://private.example.org/b.png" width="200" height="120">
      <img id="local" src="data:image/png;base64,AAAA">
      <div><iframe src="https://www.youtube-nocookie.com/embed/x" width="320" height="180"></iframe></div>`;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (url) =>
        String(url).includes('images.example.com') ? new Response(PNG, { headers: { 'content-type': 'image/png' } }) : Promise.reject(new TypeError('CORS')),
      );
    const restore = await prepareExternal(layer);
    const src = (id: string) => layer.querySelector(`#${id}`)!.getAttribute('src')!;
    expect(src('ok').startsWith('data:image/png')).toBe(true);
    expect(src('icon')).toBe(letterTile('G'));
    expect(decodeURIComponent(src('refused'))).toContain('private.example.org');
    expect(src('local')).toBe('data:image/png;base64,AAAA');
    expect(fetchMock).toHaveBeenCalledTimes(3); // only pictures from other sites
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(layer.querySelector('iframe')!.style.visibility).toBe('hidden');
    expect(decodeURIComponent(layer.querySelector<HTMLImageElement>('.export-cover')!.src)).toContain('youtube-nocookie.com');
    restore();
    expect(src('ok')).toBe('https://images.example.com/a.png');
    expect(src('refused')).toBe('https://private.example.org/b.png');
    expect(layer.querySelector('.export-cover')).toBeNull();
    expect(layer.querySelector('iframe')!.style.visibility).toBe('');
    fetchMock.mockRestore();
  });
});

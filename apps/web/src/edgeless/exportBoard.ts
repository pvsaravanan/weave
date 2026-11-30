import type { FrameElement, SurfaceElement } from '@weave/model/types';
import { boundsOf, type Rect } from '@weave/core/geometry';
import { boundsFor } from './arrange';

/**
 * Exporting the whiteboard as PNG or PDF. The canvas layer is drawn to an image (html-to-image)
 * for each area; a PDF gets one page per area (pdf-lib). Both libraries load only when used.
 */

export type ExportKind = 'png-board' | 'png-selection' | 'pdf-board' | 'pdf-frames';

const PAD = 32;
/** 1×1 transparent GIF, for pictures from other sites that can't be read */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** The areas to draw: the whole board, the selection, or each frame (in presentation order). */
export function exportAreas(kind: ExportKind, elements: SurfaceElement[], selection: string[], frames: FrameElement[]): Rect[] {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const around = (els: SurfaceElement[]): Rect[] => {
    const b = boundsOf(els.map((e) => boundsFor(e, byId)));
    return b ? [{ x: b.x - PAD, y: b.y - PAD, w: b.w + PAD * 2, h: b.h + PAD * 2 }] : [];
  };
  if (kind === 'pdf-frames') return frames.map((f) => ({ x: f.x, y: f.y, w: f.w, h: f.h }));
  if (kind === 'png-selection') return around(elements.filter((e) => selection.includes(e.id)));
  return around(elements.filter((e) => e.type !== 'group'));
}

/** Draw one area of the canvas layer to a PNG. */
export async function renderArea(layer: HTMLElement, area: Rect, background: string, pixelRatio = 2): Promise<Blob> {
  const { toBlob } = await import('html-to-image');
  const options = {
    width: Math.ceil(area.w),
    height: Math.ceil(area.h),
    pixelRatio,
    backgroundColor: background,
    imagePlaceholder: BLANK,
    cacheBust: false,
    // the layer is drawn at 100%, shifted so the area's corner is at the image's corner
    style: { transform: `translate(${-area.x}px, ${-area.y}px) scale(1)`, transformOrigin: '0 0' },
    filter: (n: Node) => !(n instanceof HTMLElement && (n.classList.contains('note-cut') || n.classList.contains('mind-toggle'))),
  };
  let blob: Blob | null = null;
  try {
    blob = await toBlob(layer, options);
  } catch {
    // web fonts from other origins can stop the font step: try again without embedding fonts
    blob = await toBlob(layer, { ...options, skipFonts: true });
  }
  if (!blob) throw new Error('Couldn’t draw the board');
  return blob;
}

/** A blob's bytes (FileReader where Blob.arrayBuffer is missing). */
export function bytesOf(b: Blob): Promise<ArrayBuffer> {
  if (typeof b.arrayBuffer === 'function') return b.arrayBuffer();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(b);
  });
}

/** A PDF with one page per image, each page the size of its area. */
export async function buildPdf(images: { blob: Blob; area: Rect }[]): Promise<Blob> {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  for (const { blob, area } of images) {
    const png = await pdf.embedPng(new Uint8Array(await bytesOf(blob)));
    // CSS pixels to PDF points
    const w = area.w * 0.75;
    const h = area.h * 0.75;
    const page = pdf.addPage([w, h]);
    page.drawImage(png, { x: 0, y: 0, width: w, height: h });
  }
  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/* ---------- pictures from other sites ---------- */

const isExternal = (src: string) => /^https?:/i.test(src) && !src.startsWith(location.origin);

/** A fetched picture as a data URL (from its bytes and type). */
async function responseToDataUrl(res: Response): Promise<string> {
  const type = (res.headers.get('content-type') ?? 'image/png').split(';')[0];
  if (!type.startsWith('image/')) throw new Error('not a picture');
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(bin)}`;
}

const escapeXml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** A site's initial on a tile (for a bookmark icon the site won't let us draw). */
export function letterTile(letter: string): string {
  return svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#eef0f3"/><text x="32" y="43" text-anchor="middle" font-family="-apple-system,Segoe UI,Arial,sans-serif" font-size="32" font-weight="600" fill="#3c4149">${escapeXml(letter)}</text></svg>`,
  );
}

/** A labelled stand-in for a picture or embed from `host` that can't be drawn. */
export function standIn(host: string, w: number, h: number): string {
  const W = Math.max(40, Math.round(w));
  const H = Math.max(30, Math.round(h));
  const fs = Math.max(10, Math.min(16, W / 14));
  return svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8" fill="#f3f4f6" stroke="#d6d9de" stroke-dasharray="6 4"/><text x="${W / 2}" y="${H / 2 + fs / 3}" text-anchor="middle" font-family="-apple-system,Segoe UI,Arial,sans-serif" font-size="${fs}" fill="#6b7280">${escapeXml(host)}</text></svg>`,
  );
}

const hostOf = (src: string) => {
  try {
    return new URL(src).hostname.replace(/^www\./, '');
  } catch {
    return 'external content';
  }
};

/**
 * Get pictures from other sites ready to draw: fetched with CORS and swapped in as data URLs;
 * where a site doesn't allow that, a stand-in (a bookmark's initial, or a labelled box). Loaded
 * embeds (iframes) are covered by a labelled box. Returns a function that puts everything back.
 */
export async function prepareExternal(layer: HTMLElement): Promise<() => void> {
  const undo: (() => void)[] = [];
  const imgs = [...layer.querySelectorAll('img')].filter((img) => isExternal(img.getAttribute('src') ?? ''));
  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute('src')!;
      let next: string;
      try {
        const res = await fetch(src, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!res.ok) throw new Error(String(res.status));
        next = await responseToDataUrl(res);
      } catch {
        const letter = img.closest<HTMLElement>('.site-badge')?.dataset.letter;
        next = letter ? letterTile(letter) : standIn(hostOf(src), img.width || img.clientWidth || 160, img.height || img.clientHeight || 100);
      }
      img.setAttribute('src', next);
      undo.push(() => img.setAttribute('src', src));
    }),
  );
  for (const frame of layer.querySelectorAll('iframe')) {
    const cover = document.createElement('img');
    cover.className = 'export-cover';
    cover.alt = '';
    cover.src = standIn(hostOf(frame.getAttribute('src') ?? ''), frame.clientWidth || 320, frame.clientHeight || 180);
    const prev = frame.style.visibility;
    frame.style.visibility = 'hidden';
    frame.after(cover);
    undo.push(() => {
      cover.remove();
      frame.style.visibility = prev;
    });
  }
  return () => undo.forEach((f) => f());
}

/** Export and download. Returns how many pages or images were made. */
export async function exportBoard(
  kind: ExportKind,
  layer: HTMLElement,
  elements: SurfaceElement[],
  selection: string[],
  frames: FrameElement[],
  background: string,
  name: string,
): Promise<number> {
  const areas = exportAreas(kind, elements, selection, frames);
  if (!areas.length) return 0;
  const images: { blob: Blob; area: Rect }[] = [];
  const restore = await prepareExternal(layer);
  try {
    for (const area of areas) images.push({ blob: await renderArea(layer, area, background), area });
  } finally {
    restore();
  }
  if (kind.startsWith('png')) saveBlob(images[0].blob, `${name}.png`);
  else saveBlob(await buildPdf(images), `${name}.pdf`);
  return images.length;
}

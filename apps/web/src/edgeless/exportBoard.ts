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
  for (const area of areas) images.push({ blob: await renderArea(layer, area, background), area });
  if (kind.startsWith('png')) saveBlob(images[0].blob, `${name}.png`);
  else saveBlob(await buildPdf(images), `${name}.pdf`);
  return images.length;
}

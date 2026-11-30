import { useContext, useEffect, useRef, useState } from 'react';
import { CanvasZoom } from './canvasZoom';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { fileBlob, readBytes } from '@weave/store/files';
import { openPdf, pdfErrorKind, loadPdfjs, type PdfOpenError } from '../lib/pdf';

/**
 * A PDF shown as just its pages, fitted to the width, the same in every browser (rendered with
 * pdf.js rather than the browser's own viewer, which in Firefox can't hide its toolbar).
 * Pages render when scrolled near and are dropped again when far away, so long PDFs stay light.
 * Text stays selectable through pdf.js's text layer.
 */

interface Size {
  w: number;
  h: number;
}

const GAP = 12;
/** how far outside the visible area pages are kept rendered */
const KEEP_MARGIN = '900px 0px';

export function PdfPages({ fileId, name }: { fileId: string; name: string }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<Size[]>([]);
  const [error, setError] = useState<PdfOpenError | 'missing' | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let live = true;
    let opened: PDFDocumentProxy | null = null;
    setDoc(null);
    setSizes([]);
    setError(null);
    (async () => {
      const blob = await fileBlob(fileId);
      if (!blob) return live && setError('missing');
      try {
        const d = await openPdf(await readBytes(blob));
        opened = d;
        if (!live) return void d.destroy();
        // show the pages as soon as the first one is measured: the rest start at its size (most
        // PDFs use one page size) and get their real sizes in the background, in batches
        const first = (await d.getPage(1)).getViewport({ scale: 1 });
        if (!live) return;
        const out: Size[] = Array.from({ length: d.numPages }, () => ({ w: first.width, h: first.height }));
        setSizes(out.slice());
        setDoc(d);
        let changed = false;
        for (let i = 2; i <= d.numPages; i++) {
          const vp = (await d.getPage(i)).getViewport({ scale: 1 });
          if (!live) return;
          if (vp.width !== out[i - 1].w || vp.height !== out[i - 1].h) {
            out[i - 1] = { w: vp.width, h: vp.height };
            changed = true;
          }
          if (changed && (i % 25 === 0 || i === d.numPages)) {
            setSizes(out.slice());
            changed = false;
          }
        }
      } catch (err) {
        if (live) setError(pdfErrorKind(err));
      }
    })();
    return () => {
      live = false;
      void opened?.destroy();
    };
  }, [fileId]);

  // fit pages to the available width; settle resizes before re-rendering at the new size
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const measure = () => setWidth(Math.max(0, Math.floor(el.clientWidth - GAP * 2)));
    measure();
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(measure, 120);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      clearTimeout(t);
    };
  }, []);

  let body: React.ReactNode = null;
  if (error === 'password') body = <div className="pdf-message">This PDF is password-protected. Use “Show PDF tools” to open it with your browser’s viewer.</div>;
  else if (error === 'invalid') body = <div className="pdf-message">This PDF couldn’t be displayed. Try “Show PDF tools” or download it.</div>;
  else if (error === 'missing') body = <div className="pdf-message">This file isn’t in this browser’s storage any more.</div>;
  else if (!doc) body = <div className="pdf-message pdf-loading">Loading PDF…</div>;
  else if (width > 0)
    body = sizes.map((s, i) => <PdfPage key={i} doc={doc} index={i + 1} size={s} width={width} root={scrollRef} />);

  return (
    <div className="pdf-pages" ref={scrollRef} role="document" aria-label={name} aria-busy={!doc && !error} data-pages={doc ? sizes.length : undefined}>
      {body}
    </div>
  );
}

function PdfPage({ doc, index, size, width, root }: { doc: PDFDocumentProxy; index: number; size: Size; width: number; root: React.RefObject<HTMLDivElement> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const height = Math.round((width * size.h) / size.w);
  // device pixels per CSS pixel, including whiteboard zoom; stepped so small zoom changes don't redraw
  const zoom = useContext(CanvasZoom);
  const wanted = Math.min(window.devicePixelRatio || 1, 3) * Math.min(Math.max(zoom, 0.5), 4);
  const stepped = Math.pow(2, Math.ceil(Math.log2(wanted) * 2) / 2);
  // stay under browsers' canvas size limits (Safari: ~16.7M pixels)
  const pixelScale = Math.min(stepped, Math.sqrt(16_000_000 / Math.max(1, width * height)));

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: root.current, rootMargin: KEEP_MARGIN });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !near) return;
    let live = true;
    let task: RenderTask | null = null;
    let textLayer: { cancel(): void } | null = null;
    (async () => {
      const [page, pdfjs] = await Promise.all([doc.getPage(index), loadPdfjs()]);
      if (!live) return;
      const scale = width / size.w;
      const viewport = page.getViewport({ scale });
      const dpr = pixelScale;
      const canvas = document.createElement('canvas');
      canvas.className = 'pdf-canvas';
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      task = page.render({ canvasContext: ctx, canvas, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      try {
        await task.promise;
      } catch {
        return; // cancelled (scrolled away, resized, unmounted)
      }
      if (!live) return;
      // swap in the new canvas only once it's drawn, so a resize never flashes blank
      el.querySelector('.pdf-canvas')?.remove();
      el.prepend(canvas);
      el.querySelector('.textLayer')?.remove();
      const layer = document.createElement('div');
      layer.className = 'textLayer';
      el.style.setProperty('--total-scale-factor', String(scale));
      el.append(layer);
      const tl = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport });
      textLayer = tl;
      await tl.render().catch(() => {});
      if (live) el.dataset.rendered = '1';
    })();
    return () => {
      live = false;
      task?.cancel();
      textLayer?.cancel();
    };
  }, [near, doc, index, width, size.w, pixelScale]);

  // far off-screen: free the bitmap and text (a 3-page doc never hits this; a 300-page one would)
  useEffect(() => {
    if (near) return;
    const el = ref.current;
    if (!el) return;
    el.querySelector('.pdf-canvas')?.remove();
    el.querySelector('.textLayer')?.remove();
    delete el.dataset.rendered;
  }, [near]);

  return <div ref={ref} className="pdf-page" data-page={index} style={{ width, height }} />;
}

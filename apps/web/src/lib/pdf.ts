import type { PDFDocumentProxy } from 'pdfjs-dist';

/**
 * pdf.js, loaded only when a PDF preview is on screen (it's ~1.4 MB with its worker).
 * Its fonts, character maps and decoders are served by the app under pdfjs/ (see vite.config.ts),
 * so nothing is fetched from the internet.
 */
// the "legacy" build includes polyfills: the modern one needs Promise.try etc. (Firefox 134+, Safari 18.2+),
// which would leave Firefox ESR and older Safari on a blank preview
type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let lib: Promise<PdfJs> | null = null;

export function loadPdfjs(): Promise<PdfJs> {
  lib ??= Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')])
    .then(([pdfjs, worker]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    })
    .catch((err) => {
      lib = null; // let a later preview retry (e.g. after a failed chunk load)
      throw err;
    });
  return lib;
}

export type PdfOpenError = 'password' | 'invalid';

/** If the worker dies (e.g. an unsupported browser), getDocument never settles: give up after this. */
const OPEN_TIMEOUT_MS = 20_000;

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfjs();
  const base = new URL('pdfjs/', document.baseURI).href;
  const task = pdfjs.getDocument({
    data,
    // never compile PDF-supplied code into functions; skip interactive XFA forms
    isEvalSupported: false,
    enableXfa: false,
    standardFontDataUrl: `${base}standard_fonts/`,
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      void task.destroy();
      reject(new Error('PDF took too long to open'));
    }, OPEN_TIMEOUT_MS);
  });
  try {
    return await Promise.race([task.promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export function pdfErrorKind(err: unknown): PdfOpenError {
  return (err as { name?: string })?.name === 'PasswordException' ? 'password' : 'invalid';
}

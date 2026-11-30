import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, normalize, sep } from 'node:path';

/**
 * pdf.js loads fonts that PDFs reference without embedding, CJK character maps, image decoders
 * (wasm) and a colour profile at runtime. Serve them from the app itself (dev) and copy them into
 * the build under pdfjs/, so PDF previews work offline and never fetch from a CDN.
 * @returns {import('vite').Plugin}
 */
export function pdfjsAssets() {
  // resolved like an import, so it works wherever the package manager installed it (e.g. hoisted to the workspace root)
  const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const dirs = ['standard_fonts', 'cmaps', 'wasm', 'iccs'];
  /** @type {Record<string, string>} */
  const TYPES = { wasm: 'application/wasm', js: 'text/javascript' };
  return {
    name: 'weave-pdfjs-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = req.url?.split('?')[0].match(/\/pdfjs\/(.+)$/);
        if (!m) return next();
        const file = normalize(join(root, decodeURIComponent(m[1])));
        // only files inside the four asset folders (no ../ escapes)
        const inside = dirs.some((d) => file.startsWith(join(root, d) + sep));
        if (!inside || !statSync(file, { throwIfNoEntry: false })?.isFile()) return next();
        res.setHeader('Content-Type', TYPES[file.split('.').pop() ?? ''] ?? 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const d of dirs)
        for (const name of readdirSync(join(root, d)))
          this.emitFile({ type: 'asset', fileName: `pdfjs/${d}/${name}`, source: readFileSync(join(root, d, name)) });
    },
  };
}

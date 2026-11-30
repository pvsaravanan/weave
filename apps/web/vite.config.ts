import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { pdfjsAssets } from './build-tools/pdfjs-assets.mjs';

export default defineConfig({
  plugins: [react(), pdfjsAssets()],
  base: './',
  test: { environment: 'jsdom', include: ['test/**/*.test.ts'] },
} as any);

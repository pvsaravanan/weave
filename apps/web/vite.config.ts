import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // colors.test.ts reads the CSS files. By default Vitest replaces them with empty ones.
  test: { css: true },
});

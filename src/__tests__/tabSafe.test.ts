import { describe, expect, it } from 'vitest';
import { opensSafelyInTab } from '../store/files';

describe('opensSafelyInTab', () => {
  it('allows types the browser shows inertly', () => {
    for (const t of ['application/pdf', 'image/png', 'image/jpeg', 'IMAGE/GIF', 'image/webp', 'video/mp4', 'audio/mpeg'])
      expect(opensSafelyInTab(t)).toBe(true);
  });

  it('refuses types that can run scripts as the app', () => {
    for (const t of ['image/svg+xml', 'IMAGE/SVG+XML', 'image/svg+xml; charset=utf-8', 'text/html', 'application/xhtml+xml', 'text/xml', 'application/xml', 'application/octet-stream', ''])
      expect(opensSafelyInTab(t)).toBe(false);
  });
});

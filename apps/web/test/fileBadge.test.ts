import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const { FileBadge, SiteBadge, faviconCandidates } = await import('../src/components/FileBadge');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const badge = async (name: string, type: string) => {
  await act(async () => root.render(createElement(FileBadge, { file: { id: 'f', name, type } })));
  const el = host.querySelector<HTMLElement>('.file-badge')!;
  return [el.textContent, el.dataset.tone];
};
const site = async (url: string) => {
  await act(async () => root.render(createElement(SiteBadge, { url })));
  return host.querySelector('.site-badge')!.textContent;
};

describe('file and site marks', () => {
  it('labels a file with its real extension, coloured by kind', async () => {
    expect(await badge('Report.pdf', 'application/pdf')).toEqual(['PDF', 'red']);
    expect(await badge('index.html', 'text/html')).toEqual(['HTML', 'slate']);
    expect(await badge('budget.xlsx', 'application/vnd.ms-excel')).toEqual(['XLSX', 'green']);
    expect(await badge('backup.tar.gz', 'application/gzip')).toEqual(['GZ', 'brown']);
    expect(await badge('notes.markdown', 'text/markdown')).toEqual(['MARK', 'slate']);
    expect(await badge('README', 'text/plain')).toEqual(['FILE', 'slate']);
    expect(await badge('clip', 'video/mp4')).toEqual(['MP4', 'pink']);
  });

  it('asks Google for the declared favicon (domain only), then the site itself, without a referrer', async () => {
    expect(faviconCandidates('http://docs.github.com/en/actions?secret=1')).toEqual([
      'https://www.google.com/s2/favicons?domain=docs.github.com&sz=64',
      'https://docs.github.com/favicon.ico',
      'https://docs.github.com/apple-touch-icon.png',
      'https://github.com/favicon.ico',
    ]);
    expect(faviconCandidates('https://example.com/x')).toEqual([
      'https://www.google.com/s2/favicons?domain=example.com&sz=64',
      'https://example.com/favicon.ico',
      'https://example.com/apple-touch-icon.png',
    ]);
    expect(faviconCandidates('javascript:alert(1)')).toEqual([]);
    expect(faviconCandidates('https://192.168.0.1/admin')).toEqual([]);
    await act(async () => root.render(createElement(SiteBadge, { url: 'https://example.com/guide' })));
    const img = host.querySelector('.site-badge img')!;
    expect(img.getAttribute('src')).toBe('https://www.google.com/s2/favicons?domain=example.com&sz=64');
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it('tries the next place when an icon fails, then falls back to the initial', async () => {
    await act(async () => root.render(createElement(SiteBadge, { url: 'https://docs.sample.org/a' })));
    const fail = () => act(async () => void host.querySelector('.site-badge img')!.dispatchEvent(new Event('error')));
    await fail(); // Google has nothing
    expect(host.querySelector('.site-badge img')!.getAttribute('src')).toBe('https://docs.sample.org/favicon.ico');
    await fail();
    expect(host.querySelector('.site-badge img')!.getAttribute('src')).toBe('https://docs.sample.org/apple-touch-icon.png');
    await fail();
    expect(host.querySelector('.site-badge img')!.getAttribute('src')).toBe('https://sample.org/favicon.ico');
    await fail();
    expect(host.querySelector('.site-badge img')).toBeNull();
    expect(host.querySelector('.site-badge')!.textContent).toBe('S'); // "docs." is skipped
    expect(await site('not a url')).toBe('·');
  });
});

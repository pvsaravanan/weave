import { beforeEach, describe, expect, it, vi } from 'vitest';
import { idb } from '@weave/test-utils/idbMock';
vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { previewKind, defaultView, normalizeUrl, titleFromUrl, hostOf, filesToBlocks, MAX_TEXT_PREVIEW } = await import('../src/editor/ResourceBlocks');
const { useStore, newBlock, referencedFileIds } = await import('@weave/store/store');
const { blocksToMd } = await import('@weave/core/markdown');
const { docPlainText } = await import('../src/components/hooks');

const att = (name: string, type: string, size = 100) => ({ id: 'x', name, type, size, addedAt: 0 });

describe('file previews', () => {
  it('knows which files preview inline', () => {
    expect(previewKind(att('a.pdf', 'application/pdf'))).toBe('pdf');
    expect(previewKind(att('scan.PDF', ''))).toBe('pdf');
    expect(previewKind(att('p.png', 'image/png'))).toBe('image');
    expect(previewKind(att('v.mp4', 'video/mp4'))).toBe('video');
    expect(previewKind(att('s.mp3', 'audio/mpeg'))).toBe('audio');
    expect(previewKind(att('notes.md', ''))).toBe('text');
    expect(previewKind(att('data.json', 'application/json'))).toBe('text');
    expect(previewKind(att('big.log', 'text/plain', MAX_TEXT_PREVIEW + 1))).toBe(null);
    expect(previewKind(att('page.html', 'text/html'))).toBe(null);
    expect(previewKind(att('deck.key', 'application/octet-stream'))).toBe(null);
    expect(previewKind(att('fake.pdf', 'text/html'))).toBe(null);
  });

  it('opens PDFs and media as previews, text and other files as cards', () => {
    expect(defaultView(att('a.pdf', 'application/pdf'))).toBe('preview');
    expect(defaultView(att('v.mp4', 'video/mp4'))).toBe('preview');
    expect(defaultView(att('n.txt', 'text/plain'))).toBe('card');
    expect(defaultView(att('a.zip', 'application/zip'))).toBe('card');
  });

  it('stores dropped files: images as image blocks, others as file blocks', async () => {
    idb.clear();
    const blocks = await filesToBlocks([
      new File(['%PDF-1.4'], 'brief.pdf', { type: 'application/pdf' }),
      new File(['png'], 'pic.png', { type: 'image/png' }),
      new File(['zip'], 'a.zip', { type: 'application/zip' }),
    ]);
    expect(blocks.map((b) => b.type)).toEqual(['file', 'image', 'file']);
    expect(blocks[0]).toMatchObject({ view: 'preview', file: { name: 'brief.pdf', type: 'application/pdf', size: 8 } });
    // images are stored like other files, not inlined into the doc as base64
    expect(blocks[1].src).toBeUndefined();
    expect(blocks[1].file).toMatchObject({ name: 'pic.png', type: 'image/png' });
    expect(idb.has('weave-file:' + blocks[1].file!.id)).toBe(true);
    expect(blocks[2].view).toBe('card');
    expect(idb.has('weave-file:' + blocks[0].file!.id)).toBe(true);
  });
});

describe('bookmarks', () => {
  it('accepts web addresses only', () => {
    expect(normalizeUrl('example.com/guide')).toBe('https://example.com/guide');
    expect(normalizeUrl(' https://a.io ')).toBe('https://a.io/');
    expect(normalizeUrl('http://localhost:5173/x')).toBe('http://localhost:5173/x');
    expect(normalizeUrl('javascript:alert(1)')).toBe(null);
    expect(normalizeUrl('data:text/html,hi')).toBe(null);
    expect(normalizeUrl('not a url')).toBe(null);
    expect(normalizeUrl('hello')).toBe(null);
  });

  it('derives a title and host without fetching anything', () => {
    expect(titleFromUrl('https://www.example.com/docs/getting-started.html')).toBe('Getting started');
    expect(titleFromUrl('https://www.example.com/')).toBe('example.com');
    expect(hostOf('https://www.example.com/a')).toBe('example.com');
  });
});

describe('docs with resources', () => {
  beforeEach(() => {
    useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
    useStore.getState().createWorkspace('W');
  });

  it('keeps file-block bytes (not garbage collected) and indexes names for search', () => {
    const file = { id: 'f9', name: 'Q3 report.pdf', type: 'application/pdf', size: 10, addedAt: 1 };
    const id = useStore.getState().createDoc({
      blocks: [
        newBlock('file', '', { file, view: 'preview' }),
        newBlock('bookmark', '', { url: 'https://example.com/guide', caption: 'The guide' }),
        newBlock('quote', 'Simplicity is prerequisite for reliability.', { caption: 'Edsger Dijkstra' }),
      ],
    });
    expect(referencedFileIds().has('f9')).toBe(true);
    const text = docPlainText(useStore.getState().docs[id]);
    expect(text).toContain('Q3 report.pdf');
    expect(text).toContain('The guide');
    expect(text).toContain('Edsger Dijkstra');
  });

  it('exports to Markdown', () => {
    const md = blocksToMd([
      newBlock('quote', 'Stay hungry', { caption: 'Whole Earth Catalog' }),
      newBlock('quote', 'No source'),
      newBlock('file', '', { file: { id: 'f', name: 'brief [v2].pdf', type: 'application/pdf', size: 1, addedAt: 0 } }),
      newBlock('bookmark', '', { url: 'https://example.com/', caption: 'Example' }),
      newBlock('bookmark'),
    ]);
    expect(md).toContain('> Stay hungry\n> — Whole Earth Catalog');
    expect(md).toContain('> No source\n\n');
    expect(md).toContain('[📎 brief v2.pdf](attachment:brief%20%5Bv2%5D.pdf)');
    expect(md).toContain('[Example](https://example.com/)');
  });
});

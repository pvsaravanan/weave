import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { NoteElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore, newBlock } = await import('@weave/store/store');
const { SLASH_COMMANDS, filterCommands } = await import('../src/editor/commands');
const { InlineMenu } = await import('../src/editor/InlineMenu');
const { EmbedBlock } = await import('../src/editor/EmbedBlock');
const { useEditorUI } = await import('../src/editor/ui');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
let docId: string;
let noteId: string;
const blocks = () => (useStore.getState().docs[docId].elements[0] as NoteElement).blocks;

beforeEach(() => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
  docId = useStore.getState().createDoc({ title: 'Here', blocks: [newBlock('paragraph', '')] });
  noteId = useStore.getState().docs[docId].elements[0].id;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  useEditorUI.getState().closeMenu();
  document.body.innerHTML = '';
});

describe('slash menu layout', () => {
  it('lists its groups in order, with their items', () => {
    const groups = [...new Set(SLASH_COMMANDS.map((c) => c.group))];
    expect(groups).toEqual(['Basic', 'List', 'Align', 'Style', 'Page', 'Content & Media', 'Date', 'Database', 'Actions']);
    const of = (g: string) => SLASH_COMMANDS.filter((c) => c.group === g).map((c) => c.label);
    expect(of('Basic')).toEqual([
      'Text',
      'Heading 1',
      'Heading 2',
      'Heading 3',
      'Other Headings',
      'Code Block',
      'Divider',
      'Quote',
      'Inline equation',
      'Callout',
    ]);
    expect(of('List')).toEqual(['Bulleted List', 'Numbered List', 'To-do List']);
    expect(of('Page')).toEqual(['New Doc', 'Linked Doc']);
    expect(of('Content & Media')).toEqual([
      'Table',
      'Image',
      'Link',
      'Attachment',
      'PDF',
      'Embed',
      'YouTube',
      'GitHub',
      'Figma',
      'Loom',
      'Equation',
      'Footnote',
    ]);
    expect(of('Database')).toEqual(['Table View', 'Kanban View', 'Import CSV / Markdown table']);
    expect(of('Actions')).toEqual(['Move Up', 'Move Down', 'Copy', 'Duplicate', 'Delete']);
    expect(SLASH_COMMANDS.find((c) => c.id === 'other-headings')!.children!.map((c) => c.label)).toEqual(['Heading 4', 'Heading 5', 'Heading 6']);
  });

  it('lists submenu items directly when searching, and keeps old names searchable', () => {
    expect(filterCommands('heading').map((c) => c.label)).toEqual(['Heading 1', 'Heading 2', 'Heading 3', 'Heading 4', 'Heading 5', 'Heading 6']);
    expect(filterCommands('bookmark').map((c) => c.label)).toContain('Link');
    expect(filterCommands('kanban board').map((c) => c.label)).toEqual(['Kanban View']);
    expect(filterCommands('spotify').map((c) => c.label)).toEqual(['Embed']);
  });

  it('opens "Other Headings" with → and picks from it with the keyboard', async () => {
    await act(async () => root.render(createElement(MemoryRouter, null, createElement(InlineMenu))));
    await act(async () =>
      useEditorUI.getState().openMenu({ kind: 'slash', target: 'inline', docId, noteId, blockId: blocks()[0].id, x: 0, y: 0, start: 0, triggerLen: 1, query: '' }),
    );
    const key = (k: string) => act(async () => void useEditorUI.getState().menuKey!(new KeyboardEvent('keydown', { key: k })));
    for (let i = 0; i < 4; i++) await key('ArrowDown'); // from Text: H1, H2, H3, Other Headings
    expect(document.querySelector('.inline-menu-item.active')!.textContent).toContain('Other Headings');
    expect(document.querySelector('.inline-submenu')).toBeNull();
    await key('ArrowRight');
    const sub = document.querySelector('.inline-submenu')!;
    expect([...sub.querySelectorAll('.inline-menu-item')].map((b) => b.textContent)).toEqual(['Heading 4####', 'Heading 5#####', 'Heading 6######']);
    await key('ArrowDown');
    expect(sub.querySelector('.inline-menu-item.active')!.textContent).toContain('Heading 5');
    await key('ArrowLeft');
    expect(document.querySelector('.inline-submenu')).toBeNull();
    await key('Enter'); // opens it again, first item highlighted
    await key('Enter');
    expect(blocks()[0].type).toBe('h4');
  });

  it('"New Doc" makes an empty doc and links it in place of the empty line', () => {
    const before = Object.keys(useStore.getState().docs).length;
    SLASH_COMMANDS.find((c) => c.id === 'new-doc')!.run({ docId, noteId, blockId: blocks()[0].id, el: null });
    const docs = useStore.getState().docs;
    expect(Object.keys(docs).length).toBe(before + 1);
    expect(blocks()[0]).toMatchObject({ type: 'linked' });
    expect(docs[blocks()[0].docId!]).toMatchObject({ title: '', workspaceId: docs[docId].workspaceId });
    expect(blocks()[1].type).toBe('paragraph');
  });
});

describe('embed blocks', () => {
  const render = () =>
    act(async () => root.render(createElement(EmbedBlock, { docId, noteId, block: blocks()[0], readOnly: false } as Parameters<typeof EmbedBlock>[0])));
  const typeAndSubmit = async (text: string) => {
    const input = host.querySelector<HTMLInputElement>('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => host.querySelector('form')!.requestSubmit());
  };

  it('asks for a link, rejects the wrong kind, and loads nothing until "Load" is clicked', async () => {
    useStore.getState().updateDoc(docId, (d) => void ((d.elements[0] as NoteElement).blocks[0] = { ...blocks()[0], type: 'embed', embed: 'youtube' }));
    await render();
    await typeAndSubmit('https://vimeo.com/1');
    expect(host.textContent).toContain('That isn’t a YouTube video link');
    expect(blocks()[0].url).toBeUndefined();
    await typeAndSubmit('youtu.be/dQw4w9WgXcQ');
    expect(blocks()[0].url).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await render();
    expect(host.querySelector('iframe')).toBeNull();
    const load = host.querySelector<HTMLButtonElement>('.embed-load')!;
    expect(load.textContent).toContain('youtube-nocookie.com');
    await act(async () => load.click());
    const frame = host.querySelector('iframe')!;
    expect(frame.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(frame.getAttribute('sandbox')).toContain('allow-scripts');
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Unload embed"]')!.click());
    expect(host.querySelector('iframe')).toBeNull();
  });

  it('never frames a stored link that is not one it can embed', async () => {
    useStore
      .getState()
      .updateDoc(
        docId,
        (d) => void ((d.elements[0] as NoteElement).blocks[0] = { ...blocks()[0], type: 'embed', embed: 'iframe', url: 'http://insecure.example/x' }),
      );
    await render();
    expect(host.querySelector('iframe, .embed-load')).toBeNull();
    expect(host.textContent).toContain('can’t be embedded');
  });

  it('shows GitHub links as a card, not a frame', async () => {
    useStore
      .getState()
      .updateDoc(
        docId,
        (d) => void ((d.elements[0] as NoteElement).blocks[0] = { ...blocks()[0], type: 'embed', embed: 'github', url: 'https://github.com/a/b/issues/3' }),
      );
    await render();
    expect(host.querySelector('.embed-github')!.textContent).toContain('a/b #3');
    expect(host.querySelector('iframe, .embed-load')).toBeNull();
  });
});

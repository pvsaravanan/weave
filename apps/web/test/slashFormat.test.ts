import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { NoteElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore, newBlock } = await import('@weave/store/store');
const { BlockView } = await import('../src/editor/Block');
const { alignBlock, filterCommands, formatBlock } = await import('../src/editor/commands');
const { caretOffset, setCaret } = await import('../src/editor/caret');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
let docId: string;
let noteId: string;
const block = () => (useStore.getState().docs[docId].elements[0] as NoteElement).blocks[0];
const render = () => act(async () => root.render(createElement(MemoryRouter, null, createElement(BlockView, { docId, noteId, block: block() }))));
const ctx = () => ({ docId, noteId, blockId: block().id, el: host.querySelector<HTMLElement>('.rich') });

beforeEach(() => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
  docId = useStore.getState().createDoc({ blocks: [newBlock('paragraph', 'Hello world')] });
  noteId = useStore.getState().docs[docId].elements[0].id;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe('slash menu: align and text style', () => {
  it('lists the text styles under Style and the alignments under Align', () => {
    const ids = (g: string) =>
      filterCommands('')
        .filter((c) => c.group === g)
        .map((c) => c.id);
    expect(ids('Style')).toEqual(expect.arrayContaining(['bold', 'italic', 'underline', 'strikethrough']));
    expect(ids('Align')).toEqual(['align-left', 'align-center', 'align-right']);
    expect(filterCommands('center').map((c) => c.id)).toContain('align-center');
    expect(filterCommands('strike').map((c) => c.id)).toContain('strikethrough');
  });

  it('aligns a text block, and back to left', async () => {
    await render();
    alignBlock(ctx(), 'center');
    expect(block().align).toBe('center');
    await render();
    expect(host.querySelector('.rich')!.classList.contains('align-center')).toBe(true);
    alignBlock(ctx(), 'right');
    await render();
    expect(host.querySelector('.rich')!.className).toContain('align-right');
    alignBlock(ctx(), undefined);
    await render();
    expect(block().align).toBeUndefined();
    expect(host.querySelector('.rich')!.className).not.toContain('align-');
  });

  it('leaves non-text blocks alone', async () => {
    useStore.getState().updateDoc(docId, (d) => void ((d.elements[0] as NoteElement).blocks[0] = { ...block(), type: 'divider' }));
    alignBlock(ctx(), 'center');
    expect(block().align).toBeUndefined();
  });

  it('styles the whole block when it has text, keeping the caret where it was', async () => {
    await render();
    const el = host.querySelector<HTMLElement>('.rich')!;
    el.setAttribute('contenteditable', 'true');
    setCaret(el, 5);
    let selected = '';
    const exec = vi.fn((cmd: string) => ((selected = window.getSelection()!.toString()), cmd === 'bold'));
    document.execCommand = exec as unknown as typeof document.execCommand;
    formatBlock(el, 'bold');
    expect(exec).toHaveBeenCalledWith('bold');
    expect(selected).toBe('Hello world');
    expect(window.getSelection()!.isCollapsed).toBe(true);
    expect(caretOffset(el)).toBe(5);
  });

  it('in an empty block, styles what is typed next', async () => {
    useStore.getState().updateDoc(docId, (d) => void ((d.elements[0] as NoteElement).blocks[0].text = ''));
    await render();
    const el = host.querySelector<HTMLElement>('.rich')!;
    el.setAttribute('contenteditable', 'true');
    const exec = vi.fn(() => true);
    document.execCommand = exec as unknown as typeof document.execCommand;
    formatBlock(el, 'italic');
    expect(exec).toHaveBeenCalledWith('italic');
  });
});

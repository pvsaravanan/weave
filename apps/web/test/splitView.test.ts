import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import type { NoteElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore, newBlock, historyBoundary } = await import('@weave/store/store');
const { DocPage } = await import('../src/pages/DocPage');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.getAnimations ??= () => [];
Element.prototype.animate ??= (() => ({ cancel() {} })) as unknown as Element['animate'];
Element.prototype.scrollIntoView ??= () => {};
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;

let root: Root;
let host: HTMLDivElement;
let a: string;
let b: string;
let path = '';
const blocksOf = (id: string) => (useStore.getState().docs[id].elements[0] as NoteElement).blocks;
const texts = (id: string) => blocksOf(id).map((x) => x.text);

function Where() {
  const l = useLocation();
  path = l.pathname + l.search;
  return null;
}
const render = (url: string) =>
  act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: [url] },
        createElement(Where),
        createElement(Routes, null, createElement(Route, { path: '/doc/:docId', element: createElement(DocPage) })),
      ),
    ),
  );

function transfer() {
  const data = new Map<string, string>();
  return {
    get types() {
      return [...data.keys()];
    },
    setData: (k: string, v: string) => void data.set(k, v),
    getData: (k: string) => data.get(k) ?? '',
    setDragImage: vi.fn(),
    effectAllowed: 'all',
    dropEffect: 'none',
    files: [] as File[],
  };
}
const fire = (el: Element, type: string, dt: ReturnType<typeof transfer>, y = 0) =>
  act(async () => {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: y });
    Object.defineProperty(ev, 'dataTransfer', { value: dt });
    el.dispatchEvent(ev);
  });

beforeEach(() => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
  a = useStore.getState().createDoc({ title: 'Left', blocks: [newBlock('paragraph', 'one'), newBlock('paragraph', 'two')] });
  b = useStore.getState().createDoc({ title: 'Right', blocks: [newBlock('paragraph', 'x')] });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
});

describe('two docs side by side', () => {
  it('shows the ?beside doc on the right, and closes or swaps it', async () => {
    await render(`/doc/${a}?beside=${b}`);
    expect(host.querySelector('.doc-split')).not.toBeNull();
    expect(host.querySelector('.doc-pane .pane-title')!.textContent).toBe('Right');
    expect(host.querySelectorAll('.note-editor').length).toBe(2);
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Swap sides"]')!.click());
    expect(path).toBe(`/doc/${b}?beside=${a}`);
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Close side view"]')!.click());
    expect(path).toBe(`/doc/${b}`);
    expect(host.querySelector('.doc-pane')).toBeNull();
  });

  it('ignores a missing or same doc', async () => {
    await render(`/doc/${a}?beside=${a}`);
    expect(host.querySelector('.doc-pane')).toBeNull();
    await render(`/doc/${a}?beside=nope`);
    expect(host.querySelector('.doc-pane')).toBeNull();
  });

  it('drags blocks from one doc into the other as a copy with new ids', async () => {
    await render(`/doc/${a}?beside=${b}`);
    const [leftNote, rightNote] = [...host.querySelectorAll('.note-editor')];
    rightNote.querySelectorAll<HTMLElement>(':scope > .block').forEach((el) => {
      el.getBoundingClientRect = () => ({ top: 0, bottom: 30, left: 0, right: 400, width: 400, height: 30, x: 0, y: 0, toJSON() {} }) as DOMRect;
    });
    const dt = transfer();
    const handle = leftNote.querySelector(`.block[data-block-id="${blocksOf(a)[1].id}"] .drag-handle`)!;
    await fire(handle, 'dragstart', dt);
    await fire(rightNote, 'dragover', dt, 25);
    expect(document.querySelector('.block-drop-line')).not.toBeNull();
    expect(dt.dropEffect).toBe('copy');
    await fire(rightNote, 'drop', dt, 25);
    await fire(handle, 'dragend', dt);
    expect(texts(b)).toEqual(['x', 'two']);
    expect(texts(a)).toEqual(['one', 'two']);
    expect(blocksOf(b)[1].id).not.toBe(blocksOf(a)[1].id);
  });

  it('⌥-click on a link to another doc opens it beside', async () => {
    useStore
      .getState()
      .updateDoc(
        a,
        (d) => void ((d.elements[0] as NoteElement).blocks[0].text = `see <span class="doc-ref" data-doc-id="${b}" contenteditable="false">Right</span>`),
      );
    await render(`/doc/${a}`);
    const ref = host.querySelector<HTMLElement>('.doc-ref')!;
    await act(async () => void ref.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, altKey: true })));
    expect(path).toBe(`/doc/${a}?beside=${b}`);
  });

  it('undo acts on the side last used', async () => {
    await render(`/doc/${a}?beside=${b}`);
    historyBoundary(b);
    useStore.getState().updateDoc(b, (d) => void (d.title = 'Changed'));
    await act(async () => void host.querySelector('.doc-pane')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
    await act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true })));
    expect(useStore.getState().docs[b].title).toBe('Right');
  });
});

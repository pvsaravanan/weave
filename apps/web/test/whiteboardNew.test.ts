import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { BrushElement, MindmapElement, SurfaceElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const pickFile = vi.fn();
vi.mock('../src/components/ui', async (orig) => ({
  ...(await orig<typeof import('../src/components/ui')>()),
  pickFile: (...args: unknown[]) => pickFile(...args),
}));
const { useStore } = await import('@weave/store/store');
const { Edgeless } = await import('../src/edgeless/Edgeless');
const { TEMPLATES } = await import('../src/edgeless/templates');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
  unobserve() {}
} as unknown as typeof ResizeObserver;
let pointTargets: Element[] = [];
document.elementsFromPoint = () => pointTargets;
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1200 });
Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 800 });

let root: Root;
let host: HTMLDivElement;
let docId: string;
const els = () => useStore.getState().docs[docId].elements;
const mapEl = () => els().find((e): e is MindmapElement => e.type === 'mindmap')!;
const canvas = () => host.querySelector('.edgeless')!;
const pointer = (t: EventTarget, type: string, x: number, y: number, init: MouseEventInit = {}) =>
  act(async () => void t.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...init })));
const key = (k: string, init: KeyboardEventInit = {}) =>
  act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })));

beforeEach(async () => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
  docId = useStore.getState().createDoc({ mode: 'edgeless' });
  useStore.getState().updateDoc(docId, (d) => {
    d.elements = [];
    d.viewport = { x: 0, y: 0, zoom: 1 };
  });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(MemoryRouter, null, createElement(Edgeless, { docId }))));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  pointTargets = [];
});

describe('mind maps', () => {
  it('M places a starter map; Tab adds a child, Enter a sibling, typing writes the topic', async () => {
    await key('m');
    await pointer(canvas(), 'pointerdown', 300, 300);
    const m = mapEl();
    expect(m.root.text).toBe('Central topic');
    expect(m.root.children.length).toBe(3);
    expect(host.querySelectorAll('.mind-node').length).toBe(4);
    // root picked: Tab adds a child and starts typing in it
    await key('Tab');
    expect(mapEl().root.children.length).toBe(4);
    expect(host.querySelector('.mind-node.editing')).not.toBeNull();
    await key('Escape'); // stop typing
    await key('Enter'); // a sibling of the new topic
    expect(mapEl().root.children.length).toBe(5);
    await key('Escape');
    await key('x'); // typing replaces the picked topic's text
    expect(mapEl().root.children[4].text).toBe('x');
  });

  it('drags a topic onto another to move it there, and collapses branches', async () => {
    await key('m');
    await pointer(canvas(), 'pointerdown', 300, 300);
    const [a, b] = mapEl().root.children;
    const nodeA = host.querySelector(`[data-mind-node="${a.id}"]`)!;
    const nodeB = host.querySelector(`[data-mind-node="${b.id}"]`)!;
    pointTargets = [nodeB];
    await pointer(nodeA, 'pointerdown', 500, 280);
    await pointer(window, 'pointermove', 520, 340);
    expect(nodeB.classList.contains('drop-target')).toBe(true);
    await pointer(window, 'pointerup', 520, 340);
    const moved = mapEl();
    expect(moved.root.children.map((c) => c.id)).toEqual([b.id, moved.root.children[1].id]);
    expect(moved.root.children[0].children[0].id).toBe(a.id);
    await act(async () => host.querySelector<HTMLButtonElement>(`[data-mind-node="${b.id}"] .mind-toggle`)!.click());
    expect(mapEl().root.children[0].collapsed).toBe(true);
    expect(host.querySelector(`[data-mind-node="${a.id}"]`)).toBeNull();
  });
});

describe('highlighter, stickers, templates', () => {
  it('⇧P draws a see-through highlighter stroke', async () => {
    await key('P', { shiftKey: true });
    await pointer(canvas(), 'pointerdown', 10, 10);
    await pointer(window, 'pointermove', 100, 20);
    await pointer(window, 'pointerup', 100, 20);
    const b = els().find((e): e is BrushElement => e.type === 'brush')!;
    expect(b.highlighter).toBe(true);
    expect(b.width).toBe(18); // the middle step of the highlighter widths
    expect(host.querySelector('.highlighter-stroke')).not.toBeNull();
  });

  it('inserts a template and a sticker in the middle of the view', async () => {
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Templates and stickers"]')!.click());
    const tab = (name: string) =>
      act(async () => [...document.querySelectorAll<HTMLButtonElement>('.templates-tabs [role="tab"]')].find((x) => x.textContent === name)!.click());
    expect([...document.querySelectorAll('.templates-tabs [role="tab"]')].map((x) => x.textContent)).toEqual([
      'Arrows',
      'Doodles',
      'Paper',
      'Emoji',
      'Brainstorming',
      'Marketing',
      'Presentation',
      'Project Management',
    ]);
    expect(document.querySelectorAll('.sticker-card').length).toBe(30); // the arrows
    await tab('Project Management');
    await act(async () => document.querySelector<HTMLButtonElement>('.template-card[aria-label="Kanban board"]')!.click());
    const frames = els().filter((e) => e.type === 'frame');
    expect(frames.map((f) => (f as Extract<SurfaceElement, { type: 'frame' }>).title)).toEqual(['To do', 'Doing', 'Done']);
    expect(els()[0].type).toBe('frame'); // frames go underneath
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Templates and stickers"]')!.click());
    await act(async () => [...document.querySelectorAll<HTMLButtonElement>('.templates-tabs [role="tab"]')].find((x) => x.textContent === 'Paper')!.click());
    await act(async () => document.querySelector<HTMLButtonElement>('.sticker-card[aria-label="Star"]')!.click());
    const s = els().find((e) => e.type === 'sticker')!;
    expect(s).toMatchObject({ sticker: 'star', x: 552, y: 352, w: 96 });
    expect(host.querySelector('.el-sticker svg')).not.toBeNull();
  });

  it('every template builds elements', () => {
    for (const t of TEMPLATES) expect(t.build().length).toBeGreaterThan(0);
  });

  it('imports a FreeMind file as a mind map, from the mind map tool', async () => {
    pickFile.mockResolvedValue({ name: 'trip.mm', text: async () => '<map><node TEXT="Trip"><node TEXT="Packing"/><node TEXT="Flights"/></node></map>' });
    await key('m');
    await act(async () => host.querySelector<HTMLButtonElement>('.mind-menu [aria-label^="Import a mind map"]')!.click());
    await act(async () => {});
    const m = mapEl();
    expect(m.root.text).toBe('Trip');
    expect(m.root.children.map((c) => c.text)).toEqual(['Packing', 'Flights']);
    expect(host.querySelectorAll('.mind-node').length).toBe(3);
  });
});

describe('the illustrated toolbar', () => {
  const tray = (label: string) => host.querySelector<HTMLButtonElement>(`.tray-tool[aria-label^="${label}"]`)!;

  it('picks tools from the tray, and a note can start as a heading', async () => {
    await act(async () => tray('Note').click());
    expect(tray('Note').classList.contains('active')).toBe(true);
    await act(async () => host.querySelector<HTMLButtonElement>('.note-menu [aria-label="Heading 1"]')!.click());
    await pointer(canvas(), 'pointerdown', 300, 300);
    const note = els().find((e) => e.type === 'note') as Extract<SurfaceElement, { type: 'note' }>;
    expect(note.blocks[0].type).toBe('h1');
    // the menu offers all six heading levels as text, code, quote and the three lists
    await act(async () => tray('Note').click());
    expect([...host.querySelectorAll('.note-kinds button')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Text',
      'Heading 1',
      'Heading 2',
      'Heading 3',
      'Heading 4',
      'Heading 5',
      'Heading 6',
      'Code block',
      'Quote',
      'Bulleted list',
      'Numbered list',
      'To-do list',
    ]);
    expect(host.querySelector('.note-kinds [aria-label="Heading 4"]')!.textContent).toBe('H4');
    await act(async () => host.querySelector<HTMLButtonElement>('.note-menu [aria-label="Code block"]')!.click());
    await pointer(canvas(), 'pointerdown', 600, 300);
    const code = els()
      .filter((e) => e.type === 'note')
      .at(-1) as Extract<SurfaceElement, { type: 'note' }>;
    expect(code.blocks[0]).toMatchObject({ type: 'code', language: 'plain' });
    await act(async () => tray('Pen').click());
    await act(async () => host.querySelector<HTMLButtonElement>('.pen-menu [aria-label="Highlighter"]')!.click());
    expect(tray('Highlighter').classList.contains('active')).toBe(true);
    expect(host.querySelector('.pen-menu .pen-art.active')!.getAttribute('aria-label')).toBe('Highlighter');
  });

  it('links a doc as a card, and a video link as an embed', async () => {
    const other = useStore.getState().createDoc({ title: 'Roadmap' });
    const openLink = () => act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Link a doc or a web page"]')!.click());
    await openLink();
    const docItem = [...document.querySelectorAll<HTMLButtonElement>('.link-picker .menu-item')].find((b) => b.textContent?.includes('Roadmap'))!;
    await act(async () => docItem.click());
    const notes = () => els().filter((e): e is Extract<SurfaceElement, { type: 'note' }> => e.type === 'note');
    expect(notes()[0].blocks[0]).toMatchObject({ type: 'linked', docId: other });
    await openLink();
    const input = document.querySelector<HTMLInputElement>('.link-picker input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'youtu.be/dQw4w9WgXcQ');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(notes()[1].blocks[0]).toMatchObject({ type: 'embed', embed: 'youtube', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
  });

  it('the pen menu sets width (six steps) and colour for the next stroke', async () => {
    await act(async () => tray('Pen').click());
    const steps = host.querySelectorAll<HTMLButtonElement>('.pen-menu .width-step');
    expect(steps.length).toBe(6);
    expect(host.querySelector('.pen-menu .width-step.current')!.getAttribute('aria-label')).toBe('4px');
    await act(async () => steps[4].click());
    await act(async () => host.querySelector<HTMLButtonElement>('.pen-menu [aria-label="purple"]')!.click());
    expect(host.querySelectorAll('.pen-menu .pen-color').length).toBe(10);
    expect(host.querySelector('.pen-menu .pen-color.current')!.getAttribute('aria-label')).toBe('purple');
    await pointer(canvas(), 'pointerdown', 10, 10);
    await pointer(window, 'pointermove', 80, 40);
    await pointer(window, 'pointerup', 80, 40);
    expect(els().find((e) => e.type === 'brush')).toMatchObject({ width: 10, color: 'var(--c-purple)' });
  });

  it('shows a tooltip with the tool’s name and key above the hovered tool', async () => {
    const eraser = tray('Eraser');
    expect(eraser.hasAttribute('title')).toBe(false); // no second, native tooltip
    await act(async () => void eraser.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })));
    const tip = document.querySelector('.tool-tip')!;
    expect(tip.textContent).toBe('EraserE');
    expect(tip.querySelector('kbd')!.textContent).toBe('E');
    await act(async () => void eraser.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body })));
    expect(document.querySelector('.tool-tip')).toBeNull();
    // the select tool says Hand once it's switched to it
    const select = host.querySelector<HTMLButtonElement>('.quick-tool[data-tip="Select"]')!;
    await act(async () => select.click());
    expect(host.querySelector('.quick-tool[data-tip="Hand"]')!.getAttribute('data-tip-key')).toBe('H');
  });

  it('the shape menu picks the kind and fill; S again cycles; one shape gets corner handles and a grip', async () => {
    await act(async () => tray('Shapes').click());
    expect([...host.querySelectorAll('.shape-kinds button')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Rectangle',
      'Ellipse',
      'Diamond',
      'Triangle',
      'Rounded rectangle',
    ]);
    expect(host.querySelectorAll('.shape-menu .pen-color').length).toBe(11);
    await key('s'); // S again: the next shape
    expect(host.querySelector('.shape-kinds .active')!.getAttribute('aria-label')).toBe('Ellipse');
    await act(async () => host.querySelector<HTMLButtonElement>('.shape-menu [aria-label="green"]')!.click());
    await pointer(canvas(), 'pointerdown', 300, 300);
    await pointer(window, 'pointerup', 300, 300);
    const s = els().find((e) => e.type === 'shape')!;
    expect(s).toMatchObject({ shape: 'ellipse', fill: 'var(--c-green)', stroke: 'var(--c-green)' });
    expect([...host.querySelectorAll('.selection-box .handle')].map((h) => h.getAttribute('data-handle'))).toEqual(['nw', 'ne', 'se', 'sw']);
    // drag by the grip
    const grip = host.querySelector('.move-grip')!;
    expect(grip.getAttribute('data-el-id')).toBe(s.id);
    await pointer(grip, 'pointerdown', 200, 200, { metaKey: true });
    await pointer(window, 'pointermove', 260, 230, { metaKey: true });
    await pointer(window, 'pointerup', 260, 230);
    expect([els().find((e) => e.id === s.id)!.x - s.x, els().find((e) => e.id === s.id)!.y - s.y]).toEqual([60, 30]);
    // no fill draws an ink outline
    await act(async () => tray('Shapes').click());
    await act(async () => host.querySelector<HTMLButtonElement>('.shape-menu [aria-label="no fill"]')!.click());
    await pointer(canvas(), 'pointerdown', 800, 300);
    expect(
      els()
        .filter((e) => e.type === 'shape')
        .at(-1),
    ).toMatchObject({ fill: 'transparent', stroke: 'var(--c-ink)' });
  });

  it('the mind map card opens drawn options: pictures, text, four styles and import', async () => {
    await act(async () => tray('Mind map').click());
    const labels = [...host.querySelectorAll('.mind-menu .art-option')].map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual([
      'Pictures and files',
      'Text',
      'Mind map, style 1',
      'Mind map, style 2',
      'Mind map, style 3',
      'Mind map, style 4',
      'Import a mind map (.mm, OPML)',
    ]);
    expect(host.querySelector('.mind-menu [aria-label="Mind map, style 1"]')!.classList.contains('active')).toBe(true);
    await act(async () => host.querySelector<HTMLButtonElement>('.mind-menu [aria-label="Mind map, style 3"]')!.click());
    await pointer(canvas(), 'pointerdown', 300, 300);
    expect(mapEl().style).toBe(3);
    // Text from the same menu
    await act(async () => tray('Mind map').click());
    await act(async () => host.querySelector<HTMLButtonElement>('.mind-menu [aria-label="Text"]')!.click());
    expect(host.querySelector('.mind-menu [aria-label="Text"]')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('the templates panel searches everything, forgiving small typos', async () => {
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Templates and stickers"]')!.click());
    const input = document.querySelector<HTMLInputElement>('.templates-search')!;
    expect(input.placeholder).toBe('Search file or anything...');
    const search = (v: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await search('fishbne');
    expect(document.querySelector('.template-card')!.getAttribute('aria-label')).toBe('Fishbone');
    expect(document.querySelector('.templates-tabs')).toBeNull(); // results come from every tab
    await search('heart');
    expect([...document.querySelectorAll('.sticker-card')].map((c) => c.getAttribute('aria-label'))).toEqual(expect.arrayContaining(['Heart', 'Pixel heart']));
    await search('zzzzqq');
    expect(document.querySelector('.templates-empty')).not.toBeNull();
  });
});

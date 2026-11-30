import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore } = await import('@weave/store/store');
const { DocInfo } = await import('../src/pages/DocInfo');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
let wid: string;
let docId: string;
const doc = () => useStore.getState().docs[docId];

async function render(readOnly = false) {
  await act(async () => root.render(createElement(MemoryRouter, null, createElement(DocInfo, { doc: doc(), readOnly }))));
}
const names = () => [...host.querySelectorAll('.prop-name')].map((n) => n.textContent);
const row = (name: string) => [...host.querySelectorAll<HTMLElement>('.prop')].find((r) => r.querySelector('.prop-name')!.textContent === name)!;
const button = (text: string, scope: ParentNode = host) =>
  [...scope.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text)!;
const menuItem = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('.menu-item')].find((b) => b.textContent?.includes(text))!;

beforeEach(() => {
  useStore.setState({
    workspaces: {},
    docs: {},
    tags: {},
    collections: {},
    settings: { theme: 'system', fullWidth: false, sidebarOpen: true },
  });
  wid = useStore.getState().createWorkspace('W');
  docId = useStore.getState().createDoc({ title: 'Plan' });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.body.innerHTML = '';
});

describe('doc Info section', () => {
  it('shows tags and dates, and the other properties behind "Show more"', async () => {
    await render();
    expect(names()).toEqual(['Tags', 'Created', 'Updated']);
    await act(async () => button('Show 6 more properties').click());
    expect(names()).toEqual(['Tags', 'Doc mode', 'Journal', 'Template', 'Created', 'Updated', 'Created by', 'Edgeless theme', 'Page width']);
    expect(row('Created by').textContent).toContain('Local user');
    await act(async () => button('Hide 6 properties').click());
    expect(names()).toHaveLength(3);
  });

  it('switches doc mode, page width and edgeless theme without an undo step or a new "updated" time', async () => {
    const updated = doc().updatedAt;
    useStore.getState().setPropVisibility(wid, 'mode', 'always');
    useStore.getState().setPropVisibility(wid, 'pageWidth', 'always');
    useStore.getState().setPropVisibility(wid, 'edgelessTheme', 'always');
    await render();
    await act(async () => button('Full width', row('Page width')).click());
    await act(async () => button('Dark', row('Edgeless theme')).click());
    await act(async () => button('Edgeless', row('Doc mode')).click());
    expect(doc()).toMatchObject({
      fullWidth: true,
      edgelessTheme: 'dark',
      mode: 'edgeless',
      updatedAt: updated,
    });
    await render();
    await act(async () => button('Auto', row('Edgeless theme')).click());
    expect(doc().edgelessTheme).toBeUndefined();
    expect(useStore.getState().undo(docId)).toBe(false);
  });

  it('shows "hide when empty" properties once they have a value', async () => {
    await render();
    expect(names()).not.toContain('Template');
    useStore.getState().updateDoc(docId, (d) => void (d.template = true));
    await render();
    expect(names()).toContain('Template');
    const box = row('Template').querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(box.checked).toBe(true);
    await act(async () => box.click());
    expect(doc().template).toBeUndefined();
  });

  it('makes a doc a journal entry for the day it was created', async () => {
    useStore.getState().setPropVisibility(wid, 'journal', 'always');
    await render();
    await act(async () => row('Journal').querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    const d = new Date(doc().createdAt);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(doc().journal).toBe(day);
    await render();
    expect(row('Journal').querySelector<HTMLInputElement>('input[type="date"]')!.value).toBe(day);
  });

  it('adds a custom property, names it, and saves its value on blur', async () => {
    await render();
    await act(async () => button('Add property').click());
    await act(async () => menuItem('Number').click());
    const [def] = useStore.getState().workspaces[wid].docProps!;
    expect(def).toMatchObject({ name: 'Number', type: 'number' });
    // the new property's menu opens with its name ready to change
    const nameInput = document.querySelector<HTMLInputElement>('.prop-menu input')!;
    expect(nameInput).not.toBeNull();
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(nameInput, 'Points');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => nameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(useStore.getState().workspaces[wid].docProps![0].name).toBe('Points');

    await render();
    const input = row('Points').querySelector<HTMLInputElement>('.prop-input')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(input, '42');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(doc().props).toBeUndefined(); // nothing saved while typing
    await act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
    expect(doc().props).toEqual({ [def.id]: 42 });
  });

  it('folds away and remembers it', async () => {
    await render();
    await act(async () => button('Info').click());
    expect(useStore.getState().settings.docInfoCollapsed).toBe(true);
    expect(host.querySelector('.prop')).toBeNull();
  });

  it('is read-only in the trash', async () => {
    await render(true);
    expect(button('Add property')).toBeUndefined();
    expect(host.querySelector<HTMLButtonElement>('.prop-name')!.disabled).toBe(true);
  });
});

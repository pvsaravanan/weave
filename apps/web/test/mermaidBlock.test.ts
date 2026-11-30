import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Block, NoteElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore, newBlock } = await import('@weave/store/store');
const { BlockView } = await import('../src/editor/Block');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
let docId: string;
let noteId: string;
const block = () => (useStore.getState().docs[docId].elements[0] as NoteElement).blocks[0];

async function render() {
  await act(async () => root.render(createElement(BlockView, { docId, noteId, block: block() })));
}

/** Open the language picker and click a language by its shown name. */
async function chooseLanguage(label: string) {
  await act(async () => host.querySelector<HTMLButtonElement>('.lang-button')!.click());
  const item = [...document.querySelectorAll<HTMLButtonElement>('.lang-menu .lang-option')].find((b) => b.textContent?.startsWith(label))!;
  await act(async () => item.click());
}

beforeEach(() => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

function setup(extra: Partial<Block>) {
  docId = useStore.getState().createDoc({ blocks: [newBlock('code', 'graph TD\n  A --> B', { language: 'mermaid', ...extra })] });
  noteId = useStore.getState().docs[docId].elements[0].id;
}

describe('Mermaid code blocks', () => {
  it('shows either the code or the diagram, never both', async () => {
    setup({ view: 'preview' });
    await render();
    expect(host.querySelector('textarea')).toBeNull();
    expect(host.querySelector('.diagram-card')).not.toBeNull();

    const codeTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => b.textContent === 'Code')!;
    await act(async () => codeTab.click());
    expect(block().view).toBeUndefined();
    await render();
    expect(host.querySelector('textarea')).not.toBeNull();
    expect(host.querySelector('.diagram-card')).toBeNull();
    expect(host.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toBe('Code');

    const previewTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => b.textContent === 'Preview')!;
    await act(async () => previewTab.click());
    expect(block().view).toBe('preview');
  });

  it('opens on the diagram when a block with code becomes Mermaid, and on the code when it stops', async () => {
    setup({ language: 'plain' });
    await render();
    await chooseLanguage('Mermaid');
    expect(block()).toMatchObject({ language: 'mermaid', view: 'preview' });
    await render();
    await chooseLanguage('Python');
    expect(block().language).toBe('python');
    expect(block().view).toBeUndefined();
  });

  it('keeps ordinary code blocks as they were (no Code / Preview switch)', async () => {
    setup({ language: 'javascript' });
    await render();
    expect(host.querySelector('[role="tablist"]')).toBeNull();
    expect(host.querySelector('textarea')).not.toBeNull();
  });
});

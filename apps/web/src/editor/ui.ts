import { create } from 'zustand';

export interface InlineMenuState {
  kind: 'slash' | 'mention';
  /** mention picker result goes inline (doc reference) or replaces the block (linked doc card) */
  target: 'inline' | 'block';
  docId: string;
  noteId: string;
  blockId: string;
  x: number;
  y: number;
  /** caret offset right after the trigger character */
  start: number;
  /** characters of the trigger to delete on pick ('/' or '@' = 1, '[[' = 0) */
  triggerLen: number;
  query: string;
}

interface EditorUI {
  menu: InlineMenuState | null;
  /** handler registered by the open menu; returns true when it consumed the key */
  menuKey: ((e: KeyboardEvent | React.KeyboardEvent) => boolean) | null;
  openMenu(m: InlineMenuState): void;
  setQuery(q: string): void;
  closeMenu(): void;
}

export const useEditorUI = create<EditorUI>((set) => ({
  menu: null,
  menuKey: null,
  openMenu: (m) => set({ menu: m }),
  setQuery: (q) => set((s) => (s.menu ? { menu: { ...s.menu, query: q } } : s)),
  closeMenu: () => set({ menu: null, menuKey: null }),
}));

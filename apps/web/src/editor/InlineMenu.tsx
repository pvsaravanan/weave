import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FilePlus2 } from 'lucide-react';
import { useEditorUI } from './ui';
import { filterCommands, type Command } from './commands';
import { useStore, newBlock } from '@weave/store/store';
import { blockOps } from '@weave/store/ops';
import { caretOffset, deleteBeforeCaret, focusBlock, normalizeHtml } from './caret';
import { defaultActive } from './mention';
import { escapeHtml } from '@weave/core/html';
import { usePointerHover } from '../components/usePointerHover';
import { docIconComponent } from '../components/DocIcon';

interface Item {
  key: string;
  label: string;
  group: string;
  icon: React.ComponentType<{ size?: number | string }>;
  hint?: string;
  pick: () => void;
}

export function InlineMenu() {
  const menu = useEditorUI((s) => s.menu);
  const docs = useStore((s) => s.docs);
  const workspaceId = useStore((s) => s.currentWorkspaceId);
  // -1 = nothing highlighted (see defaultActive)
  const [active, setActive] = useState(-1);
  const hover = usePointerHover(setActive);
  const listRef = useRef<HTMLDivElement>(null);

  const items: Item[] = useMemo(() => {
    if (!menu) return [];
    const blockEl = () => document.querySelector<HTMLElement>(`[data-block-id="${menu.blockId}"] [data-editable]`);
    const clearTrigger = () => {
      const el = blockEl();
      if (!el) return null;
      el.focus();
      const count = caretOffset(el) - menu.start + menu.triggerLen;
      if (count > 0) deleteBeforeCaret(el, count);
      blockOps(menu.docId, menu.noteId).update(menu.blockId, { text: normalizeHtml(el.innerHTML) });
      return el;
    };
    if (menu.kind === 'slash') {
      return filterCommands(menu.query).map((c: Command) => ({
        key: c.id,
        label: c.label,
        group: c.group,
        icon: c.icon,
        hint: c.hint,
        pick: () => {
          useEditorUI.getState().closeMenu();
          const el = clearTrigger();
          c.run({ docId: menu.docId, noteId: menu.noteId, blockId: menu.blockId, el });
        },
      }));
    }
    const q = menu.query.trim().toLowerCase();
    const link = (id: string) => {
      useEditorUI.getState().closeMenu();
      const el = clearTrigger();
      if (menu.target === 'block') {
        const ops = blockOps(menu.docId, menu.noteId);
        ops.update(menu.blockId, { type: 'linked', docId: id, text: '' });
        const nid = ops.insertAfter(menu.blockId, newBlock());
        focusBlock(nid, 'start');
      } else if (el) {
        const title = escapeHtml(useStore.getState().docs[id]?.title || 'Untitled');
        document.execCommand(
          'insertHTML',
          false,
          `<span class="doc-ref" data-doc-id="${id}" contenteditable="false">${title}</span>&nbsp;`,
        );
      }
    };
    const matches = Object.values(docs)
      .filter((d) => d.workspaceId === workspaceId && !d.trashed && d.id !== menu.docId)
      .filter((d) => !q || (d.title || 'untitled').toLowerCase().includes(q))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 8)
      .map<Item>((d) => ({
        key: d.id,
        label: d.title || 'Untitled',
        group: 'Link to doc',
        icon: docIconComponent(d),
        pick: () => link(d.id),
      }));
    matches.push({
      key: '__new',
      label: q ? `New doc “${menu.query.trim()}”` : 'New doc',
      group: 'Create',
      icon: FilePlus2,
      pick: () => link(useStore.getState().createDoc({ title: menu.query.trim() })),
    });
    return matches;
  }, [menu, docs, workspaceId]);

  // reset before the browser can deliver the next key (layout effect, and the ref updated at once), so a
  // fast Enter right after the query stops matching can't pick "New doc" through a stale highlight
  useLayoutEffect(() => {
    const a = defaultActive(menu?.kind ?? 'mention', items);
    activeRef.current = a;
    setActive(a);
  }, [menu?.query, menu?.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  // close when the user has clearly moved on
  useEffect(() => {
    if (!menu) return;
    if (menu.kind === 'slash' && (!items.length && menu.query.length > 3 || /^\s/.test(menu.query))) {
      useEditorUI.getState().closeMenu();
    }
    if (menu.query.length > 40) useEditorUI.getState().closeMenu();
  }, [menu, items.length]);

  // register the key handler before the browser can deliver the next keystroke (useLayoutEffect,
  // not useEffect), so Enter typed right after the menu appears picks the item instead of
  // reaching the text block
  useLayoutEffect(() => {
    if (!menu) return;
    useEditorUI.setState({
      menuKey: (e) => {
        if (e.key === 'ArrowDown') {
          setActive((a) => (a < 0 ? 0 : (a + 1) % Math.max(1, items.length)));
          return true;
        }
        if (e.key === 'ArrowUp') {
          setActive((a) => (a < 0 ? Math.max(0, items.length - 1) : (a - 1 + items.length) % Math.max(1, items.length)));
          return true;
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
          // active -1 (nothing highlighted): close and let the key act normally
          const it = activeRef.current >= 0 ? items[activeRef.current] : undefined;
          if (!it) {
            useEditorUI.getState().closeMenu();
            return false;
          }
          it.pick();
          return true;
        }
        if (e.key === 'Escape') {
          useEditorUI.getState().closeMenu();
          return true;
        }
        return false;
      },
    });
  }, [menu, items]);

  const activeRef = useRef(0);
  activeRef.current = active;

  useEffect(() => {
    listRef.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!menu || !items.length) return null;

  let lastGroup = '';
  const top = Math.min(menu.y, window.innerHeight - 340);
  return createPortal(
    <div
      className="popover menu inline-menu"
      style={{ left: Math.min(menu.x, window.innerWidth - 280), top }}
      onMouseDown={(e) => e.preventDefault()}
      ref={listRef}
    >
      {items.map((it, i) => {
        const header = it.group !== lastGroup ? it.group : null;
        lastGroup = it.group;
        const Icon = it.icon;
        return (
          <div key={it.key}>
            {header && <div className="menu-title">{header}</div>}
            <button
              className={`menu-item${i === active ? ' active' : ''}`}
              {...hover(i)}
              onClick={() => it.pick()}
            >
              <Icon size={16} />
              <span className="menu-label">{it.label}</span>
              {it.hint && <span className="menu-hint">{it.hint}</span>}
            </button>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, FilePlus2 } from 'lucide-react';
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
  /** a submenu, opened by hovering, clicking, → or Enter */
  children?: Item[];
  pick: () => void;
}

export function InlineMenu() {
  const menu = useEditorUI((s) => s.menu);
  const docs = useStore((s) => s.docs);
  const workspaceId = useStore((s) => s.currentWorkspaceId);
  // -1 = nothing highlighted (see defaultActive)
  const [active, setActive] = useState(-1);
  // the open submenu: the index of its parent item, and the highlighted item inside it
  const [sub, setSub] = useState<{ parent: number; active: number } | null>(null);
  const hover = usePointerHover((i) => {
    setActive(i);
    setSub((s) => (items[i]?.children ? (s?.parent === i ? s : { parent: i, active: -1 }) : null));
  });
  const subHover = usePointerHover((i) => setSub((s) => (s ? { ...s, active: i } : s)));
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
      const toItem = (c: Command): Item => ({
        key: c.id,
        label: c.label,
        group: c.group,
        icon: c.icon,
        hint: c.hint,
        children: c.children?.map(toItem),
        pick: () => {
          useEditorUI.getState().closeMenu();
          const el = clearTrigger();
          c.run({ docId: menu.docId, noteId: menu.noteId, blockId: menu.blockId, el });
        },
      });
      return filterCommands(menu.query).map(toItem);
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
    setSub(null);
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
        // inside an open submenu: ↑ ↓ move, Enter picks, ← or Escape go back
        const open = subRef.current;
        const kids = open ? items[open.parent]?.children : undefined;
        if (open && kids) {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            const d = e.key === 'ArrowDown' ? 1 : -1;
            setSub({ ...open, active: open.active < 0 ? (d > 0 ? 0 : kids.length - 1) : (open.active + d + kids.length) % kids.length });
            return true;
          }
          if (e.key === 'Enter' || e.key === 'Tab') {
            if (open.active >= 0) kids[open.active].pick();
            else setSub({ ...open, active: 0 });
            return true;
          }
          if (e.key === 'ArrowLeft' || e.key === 'Escape') {
            setSub(null);
            return true;
          }
        }
        const current = activeRef.current >= 0 ? items[activeRef.current] : undefined;
        if (current?.children && (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === 'Tab')) {
          setSub({ parent: activeRef.current, active: 0 });
          return true;
        }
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
  const subRef = useRef(sub);
  subRef.current = sub;
  // moving the highlight off a submenu's item (keyboard) closes the submenu
  useEffect(() => setSub((s) => (s && s.parent !== active ? null : s)), [active]);

  useEffect(() => {
    listRef.current?.querySelector('.active')?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  if (!menu || !items.length) return null;

  let lastGroup = '';
  const top = Math.min(menu.y, window.innerHeight - 340);
  return createPortal(
    <div
      className="popover inline-menu"
      style={{ left: Math.min(menu.x, window.innerWidth - 300), top }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="inline-menu-list" ref={listRef} role="listbox">
        {items.map((it, i) => {
          const header = it.group !== lastGroup ? it.group : null;
          lastGroup = it.group;
          const Icon = it.icon;
          return (
            <div key={it.key}>
              {header && <div className="inline-menu-group">{header}</div>}
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                aria-haspopup={it.children ? 'listbox' : undefined}
                aria-expanded={it.children ? sub?.parent === i : undefined}
                data-index={i}
                className={`inline-menu-item${i === active ? ' active' : ''}`}
                {...hover(i)}
                onClick={() => (it.children ? (setActive(i), setSub({ parent: i, active: 0 })) : it.pick())}
              >
                <span className="inline-menu-icon">
                  <Icon size={16} />
                </span>
                <span className="inline-menu-label">{it.label}</span>
                {it.hint && <kbd className="inline-menu-hint">{it.hint}</kbd>}
                {it.children && <ChevronRight size={15} className="inline-menu-more" />}
              </button>
            </div>
          );
        })}
      </div>
      {sub &&
        items[sub.parent]?.children &&
        createPortal(
          <SubMenu
          anchor={listRef.current?.querySelector(`[data-index="${sub.parent}"]`) ?? null}
          items={items[sub.parent].children!}
          active={sub.active}
            hover={subHover}
          />,
          document.body,
        )}
    </div>,
    document.body,
  );
}

/** A submenu beside its item (to the right, or to the left when there's no room). */
function SubMenu({ anchor, items, active, hover }: { anchor: Element | null; items: Item[]; active: number; hover: ReturnType<typeof usePointerHover> }) {
  const r = anchor?.getBoundingClientRect();
  if (!r) return null;
  const width = 240;
  const left = r.right + 8 + width <= window.innerWidth ? r.right + 8 : Math.max(8, r.left - width - 8);
  const top = Math.max(8, Math.min(r.top - 6, window.innerHeight - items.length * 36 - 24));
  return (
    <div className="popover inline-menu inline-submenu" style={{ left, top, width }} role="listbox" onMouseDown={(e) => e.preventDefault()}>
      <div className="inline-menu-list">
        {items.map((it, i) => {
          const Icon = it.icon;
          return (
            <button
              key={it.key}
              type="button"
              role="option"
              aria-selected={i === active}
              className={`inline-menu-item${i === active ? ' active' : ''}`}
              {...hover(i)}
              onClick={() => it.pick()}
            >
              <span className="inline-menu-icon">
                <Icon size={16} />
              </span>
              <span className="inline-menu-label">{it.label}</span>
              {it.hint && <kbd className="inline-menu-hint">{it.hint}</kbd>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bold, Code, Highlighter, Italic, Link, Strikethrough, Underline, Unlink } from 'lucide-react';

/** Floating toolbar shown over a non-empty text selection inside a rich text block. */
export function FormatToolbar() {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [linkMode, setLinkMode] = useState(false);
  const [url, setUrl] = useState('');
  const saved = useRef<Range | null>(null);
  const linkModeRef = useRef(false);
  linkModeRef.current = linkMode;

  useEffect(() => {
    const onSel = () => {
      if (linkModeRef.current) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return setRect(null);
      const r = sel.getRangeAt(0);
      if (!r.commonAncestorContainer.isConnected) return setRect(null);
      const host = (r.commonAncestorContainer.nodeType === 1
        ? (r.commonAncestorContainer as HTMLElement)
        : r.commonAncestorContainer.parentElement
      )?.closest('.rich[contenteditable="true"]');
      if (!host || !sel.toString().trim()) return setRect(null);
      setRect(r.getBoundingClientRect());
    };
    // removing the selected node (mode switch, navigation) does not always fire selectionchange
    const recheck = () => setTimeout(onSel, 0);
    document.addEventListener('selectionchange', onSel);
    window.addEventListener('pointerdown', recheck, true);
    window.addEventListener('hashchange', recheck);
    return () => {
      document.removeEventListener('selectionchange', onSel);
      window.removeEventListener('pointerdown', recheck, true);
      window.removeEventListener('hashchange', recheck);
    };
  }, []);

  if (!rect) return null;

  const exec = (cmd: string, value?: string) => {
    document.execCommand(cmd, false, value);
  };
  const inlineCode = () => {
    const sel = window.getSelection();
    const t = sel?.toString();
    if (t) exec('insertHTML', `<code>${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code>`);
  };
  const highlight = () => {
    const sel = window.getSelection();
    if (!sel?.rangeCount) return;
    const r = sel.getRangeAt(0);
    const existing = (r.startContainer.parentElement as HTMLElement | null)?.closest('mark');
    if (existing) {
      const host = existing.closest('.rich');
      existing.replaceWith(...Array.from(existing.childNodes));
      host?.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const html = (() => {
      const div = document.createElement('div');
      div.appendChild(r.cloneContents());
      return div.innerHTML;
    })();
    exec('insertHTML', `<mark>${html}</mark>`);
  };

  const top = Math.max(8, rect.top - 44);
  const left = Math.max(8, Math.min(rect.left + rect.width / 2 - 150, window.innerWidth - 310));

  return createPortal(
    <div className="format-toolbar" style={{ top, left }} onMouseDown={(e) => linkMode || e.preventDefault()}>
      {linkMode ? (
        <form
          className="link-form"
          onSubmit={(e) => {
            e.preventDefault();
            const sel = window.getSelection();
            if (saved.current && sel) {
              sel.removeAllRanges();
              sel.addRange(saved.current);
              const host = saved.current.commonAncestorContainer.parentElement?.closest('.rich') as HTMLElement | null;
              host?.focus();
              const href = /^(https?:|mailto:)/i.test(url) ? url : `https://${url}`;
              if (url.trim()) exec('createLink', href);
            }
            setLinkMode(false);
            setUrl('');
            setRect(null);
          }}
        >
          <input
            autoFocus
            className="input sm"
            placeholder="Paste or type a link"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && (setLinkMode(false), setRect(null))}
          />
          <button className="btn btn-primary sm" type="submit">
            Link
          </button>
        </form>
      ) : (
        <>
          <button title="Bold (⌘B)" onClick={() => exec('bold')}>
            <Bold size={15} />
          </button>
          <button title="Italic (⌘I)" onClick={() => exec('italic')}>
            <Italic size={15} />
          </button>
          <button title="Underline (⌘U)" onClick={() => exec('underline')}>
            <Underline size={15} />
          </button>
          <button title="Strikethrough (⌘⇧S)" onClick={() => exec('strikeThrough')}>
            <Strikethrough size={15} />
          </button>
          <button title="Inline code (⌘E)" onClick={inlineCode}>
            <Code size={15} />
          </button>
          <button title="Highlight" onClick={highlight}>
            <Highlighter size={15} />
          </button>
          <span className="sep" />
          <button
            title="Link"
            onClick={() => {
              const sel = window.getSelection();
              saved.current = sel?.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
              setLinkMode(true);
            }}
          >
            <Link size={15} />
          </button>
          <button title="Remove link" onClick={() => exec('unlink')}>
            <Unlink size={15} />
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}

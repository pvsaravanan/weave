import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { Sigma, Trash2 } from 'lucide-react';
import { blockOps } from '@weave/store/ops';
import { newBlock } from '@weave/store/store';
import { Popover } from '../components/ui';
import { renderLatex } from '../lib/katex';
import { focusBlock } from './caret';
import type { BlockProps } from './Block';

/* ---------- rendering inline equations inside rich text ---------- */

/** what each inline-math span currently shows, so unchanged equations aren't re-rendered */
const rendered = new WeakMap<Element, string>();

/** Draw every inline equation in `root` (stored as <span class="inline-math" data-latex>). */
export function renderInlineMath(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('.inline-math').forEach((span) => {
    const latex = span.getAttribute('data-latex') ?? '';
    if (rendered.get(span) === latex && span.childNodes.length) return;
    rendered.set(span, latex);
    // everything drawn goes *inside* the span (stripped when saving); never mark the span itself
    if (!latex.trim()) {
      const ph = document.createElement('span');
      ph.className = 'math-placeholder';
      ph.textContent = 'Equation';
      span.replaceChildren(ph);
      return;
    }
    void renderLatex(span, latex, false).then(() => {
      // edited again while KaTeX was loading: the newer render wins
      if (span.getAttribute('data-latex') !== latex) rendered.delete(span);
    });
  });
}

/* ---------- inline equation editor (popover) ---------- */

interface MathEditState {
  span: HTMLElement | null;
  /** just inserted: cancelling removes it again */
  isNew: boolean;
}
const useMathEdit = create<MathEditState>(() => ({ span: null, isNew: false }));

/** Open the editor for an inline equation span. */
export function editInlineMath(span: HTMLElement, isNew = false) {
  useMathEdit.setState({ span, isNew });
}

/** Insert an empty inline equation at the caret and open its editor. */
export function insertInlineMath(host: HTMLElement) {
  host.focus();
  document.execCommand('insertHTML', false, '<span class="inline-math" data-latex="" contenteditable="false"></span>​');
  const span = Array.from(host.querySelectorAll<HTMLElement>('.inline-math')).find((s) => !s.getAttribute('data-latex'));
  if (span) editInlineMath(span, true);
}

/** Tell the rich-text block its content changed, so the edit is saved (and undoable). */
const commit = (host: Element | null) => host?.dispatchEvent(new Event('input', { bubbles: true }));

export function InlineMathEditor() {
  const { span, isNew } = useMathEdit();
  const [value, setValue] = useState('');
  const preview = useRef<HTMLDivElement>(null);
  useEffect(() => setValue(span?.getAttribute('data-latex') ?? ''), [span]);
  useEffect(() => {
    if (preview.current) void renderLatex(preview.current, value || '\\text{…}', false);
  }, [value, span]);
  if (!span || !span.isConnected) return null;
  const host = span.closest('.rich');
  const close = () => useMathEdit.setState({ span: null, isNew: false });
  const save = () => {
    const v = value.trim();
    if (!v) return remove();
    span.setAttribute('data-latex', v);
    rendered.delete(span);
    commit(host);
    close();
  };
  const remove = () => {
    span.remove();
    commit(host);
    close();
  };
  const cancel = () => (isNew && !span.getAttribute('data-latex') ? remove() : close());
  return (
    <Popover anchor={span.getBoundingClientRect()} onClose={cancel} className="menu math-editor">
      <div className="menu-title">Inline equation (LaTeX)</div>
      <textarea
        className="input math-input"
        autoFocus
        rows={2}
        spellCheck={false}
        value={value}
        placeholder="e.g. E = mc^2"
        onMouseDown={(e) => e.stopPropagation() /* the popover blocks mousedown; let the caret move */}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            save();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            cancel();
          }
        }}
        aria-label="LaTeX"
      />
      <div className="math-preview" ref={preview} aria-live="polite" />
      <div className="math-actions">
        <button className="btn sm" onClick={remove}>
          <Trash2 size={13} /> Remove
        </button>
        <button className="btn btn-primary sm" onClick={save}>
          Save
        </button>
      </div>
    </Popover>
  );
}

/* ---------- equation block ---------- */

export function EquationBlock({ docId, noteId, block, readOnly }: BlockProps) {
  const ops = blockOps(docId, noteId);
  const [editing, setEditing] = useState(!block.text && !readOnly);
  const view = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const latex = block.text;

  useEffect(() => {
    if (view.current && latex.trim()) void renderLatex(view.current, latex, true);
  }, [latex, editing]);
  useLayoutEffect(() => {
    const t = area.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight}px`;
  }, [latex, editing]);

  if (editing && !readOnly) {
    return (
      <div className="equation-block editing" contentEditable={false}>
        <textarea
          ref={area}
          data-editable=""
          className="code-area math-source"
          autoFocus
          spellCheck={false}
          value={latex}
          placeholder="LaTeX, e.g. \int_0^1 x^2\,dx — ⌘↵ to finish"
          onChange={(e) => ops.update(block.id, { text: e.target.value })}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              setEditing(false);
            } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              setEditing(false);
              const id = ops.insertAfter(block.id, newBlock());
              focusBlock(id, 'start');
            }
          }}
          aria-label="Equation (LaTeX)"
        />
        {latex.trim() && <div className="equation-render" ref={view} />}
      </div>
    );
  }
  return (
    <div
      className={`equation-block${latex.trim() ? '' : ' empty'}`}
      contentEditable={false}
      role={readOnly ? undefined : 'button'}
      tabIndex={readOnly ? undefined : 0}
      title={readOnly ? undefined : 'Click to edit'}
      onClick={() => !readOnly && setEditing(true)}
      onKeyDown={(e) => e.key === 'Enter' && !readOnly && (e.preventDefault(), setEditing(true))}
    >
      {latex.trim() ? (
        <div className="equation-render" ref={view} />
      ) : (
        <span className="equation-placeholder">
          <Sigma size={16} /> Add an equation
        </span>
      )}
    </div>
  );
}

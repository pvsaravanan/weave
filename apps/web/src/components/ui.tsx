import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { X } from 'lucide-react';

/* ---------- Popover ---------- */

export interface Anchor {
  x: number;
  y: number;
}

/** Open popovers, in opening order: one opened from inside another is "inside" it, and Escape closes the top one only. */
const openPopovers: HTMLElement[] = [];

export function Popover({
  anchor,
  onClose,
  children,
  className = '',
  align = 'start',
}: {
  anchor: Anchor | DOMRect;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  align?: 'start' | 'end';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: -9999, top: -9999 });
  const ax = 'left' in anchor ? (align === 'end' ? anchor.right : anchor.left) : anchor.x;
  const ay = 'bottom' in anchor ? anchor.bottom + 4 : anchor.y;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let left = align === 'end' ? ax - r.width : ax;
    let top = ay;
    if (left + r.width > window.innerWidth - 8) left = window.innerWidth - r.width - 8;
    if (top + r.height > window.innerHeight - 8) {
      const above = ('top' in anchor ? anchor.top : ay) - r.height - 4;
      top = above > 8 ? above : Math.max(8, window.innerHeight - r.height - 8);
    }
    setPos({ left: Math.max(8, left), top });
  }, [ax, ay, align, anchor]);

  // the opening order is recorded once, when the popover opens
  useEffect(() => {
    const me = ref.current;
    if (!me) return;
    openPopovers.push(me);
    return () => {
      const i = openPopovers.indexOf(me);
      if (i >= 0) openPopovers.splice(i, 1);
    };
  }, []);

  useEffect(() => {
    const me = ref.current;
    const down = (e: PointerEvent) => {
      if (!me || me.contains(e.target as Node)) return;
      // a popover opened from this one (a submenu) counts as part of it
      const later = openPopovers.slice(openPopovers.indexOf(me) + 1);
      if (later.some((p) => p.contains(e.target as Node))) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (me && openPopovers[openPopovers.length - 1] !== me)) return;
      e.stopPropagation();
      onClose();
    };
    const t = setTimeout(() => window.addEventListener('pointerdown', down, true), 0);
    window.addEventListener('keydown', key, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [onClose]);

  return createPortal(
    <div ref={ref} className={`popover ${className}`} style={pos} onMouseDown={(e) => e.preventDefault()}>
      {children}
    </div>,
    document.body,
  );
}

export function MenuItem({
  icon: Icon,
  label,
  hint,
  onClick,
  danger,
  active,
  checked,
}: {
  icon?: React.ComponentType<{ size?: number | string }>;
  label: ReactNode;
  hint?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  active?: boolean;
  checked?: boolean;
}) {
  return (
    <button
      className={`menu-item${danger ? ' danger' : ''}${active ? ' active' : ''}`}
      onClick={onClick}
      type="button"
    >
      {Icon && <Icon size={16} />}
      <span className="menu-label">{label}</span>
      {checked && <span className="menu-check">✓</span>}
      {hint && <span className="menu-hint">{hint}</span>}
    </button>
  );
}

export function MenuDivider() {
  return <div className="menu-divider" />;
}

/** A button that toggles a popover menu anchored to itself. */
export function MenuButton({
  button,
  children,
  align = 'start',
  className,
  title,
  label,
  tip,
  tipKey,
  popoverClassName,
}: {
  button: ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'start' | 'end';
  className?: string;
  title?: string;
  /** accessible name (when there's no visible text and no title) */
  label?: string;
  /** a toolbar tooltip (see ToolTips) instead of the browser's own */
  tip?: string;
  tipKey?: string;
  /** a class for the popover itself (its size and padding) */
  popoverClassName?: string;
}) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const close = () => setRect(null);
  return (
    <>
      <button
        type="button"
        title={title}
        aria-label={label}
        data-tip={tip}
        data-tip-key={tipKey}
        className={className ?? 'icon-btn'}
        onClick={(e) => setRect(rect ? null : e.currentTarget.getBoundingClientRect())}
      >
        {button}
      </button>
      {rect && (
        <Popover anchor={rect} onClose={close} align={align} className={popoverClassName}>
          {children(close)}
        </Popover>
      )}
    </>
  );
}

/* ---------- Escape: only the topmost dialog / sheet closes ---------- */

/** open dialogs and sheets, in opening order (the last one is on top) */
const escapeLayers: object[] = [];

/** Close on Escape, but only while this is the topmost dialog or sheet (a confirm over Settings closes alone). */
export function useEscapeToClose(onClose: () => void) {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    // joins the stack once, when it opens (not whenever onClose changes, which would reorder it)
    const token = {};
    escapeLayers.push(token);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && escapeLayers[escapeLayers.length - 1] === token) latest.current();
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      escapeLayers.splice(escapeLayers.indexOf(token), 1);
    };
  }, []);
}

/* ---------- Modal ---------- */

export function Modal({
  title,
  onClose,
  children,
  width = 520,
}: {
  title?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}) {
  useEscapeToClose(onClose);
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width }} role="dialog">
        {title && (
          <div className="modal-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={16} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** A panel that slides in from the right over a dimmed page (record details, …). */
export function Sheet({ onClose, children, label, width = 560 }: { onClose: () => void; children: ReactNode; label?: string; width?: number }) {
  useEscapeToClose(onClose);
  return createPortal(
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="sheet" role="dialog" aria-label={label} style={{ width }}>
        {children}
      </aside>
    </div>,
    document.body,
  );
}

/** Small circular progress indicator (0–100). */
export function ProgressRing({ value, size = 16 }: { value: number; size?: number }) {
  const v = Math.max(0, Math.min(100, value));
  const r = (size - 3) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg className="progress-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        className="ring-value"
        strokeDasharray={`${(v / 100) * c} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

/** Horizontal progress bar with its percentage (0–100). */
export function ProgressBar({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <span className="progress-bar">
      <span className="progress-track">
        <span className="progress-fill" style={{ width: `${v}%` }} />
      </span>
      <span className="progress-label">{Math.round(v)}%</span>
    </span>
  );
}

/** Initials in a colored circle. */
export function Avatar({ name, color, size = 22 }: { name: string; color: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <span className="avatar" style={{ width: size, height: size, background: color, fontSize: Math.round(size * 0.42) }} title={name} aria-label={name}>
      {initials || '?'}
    </span>
  );
}

/** Overlapping avatars, with a “+N” for the rest. */
export function AvatarStack({ people, max = 3, size = 22 }: { people: { id: string; name: string; color: string }[]; max?: number; size?: number }) {
  const shown = people.slice(0, max);
  return (
    <span className="avatar-stack" title={people.map((p) => p.name).join(', ')}>
      {shown.map((p) => (
        <Avatar key={p.id} name={p.name} color={p.color} size={size} />
      ))}
      {people.length > max && (
        <span className="avatar more" style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}>
          +{people.length - max}
        </span>
      )}
    </span>
  );
}

/** Priority 1–10 as a colored square. */
export function PriorityBadge({ value, color }: { value: number; color: string }) {
  return (
    <span className="priority-badge" style={{ background: color }} title={`Priority ${value}`} aria-label={`Priority ${value}`}>
      {value}
    </span>
  );
}

/** In-app confirmation dialog (no native confirm). */
export function Confirm({
  title,
  message,
  confirmLabel = 'Confirm',
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose} width={420}>
      <p className="muted">{message}</p>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
          autoFocus
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/** Small text-input dialog (no native prompt). */
export function PromptDialog({
  title,
  initial = '',
  placeholder,
  confirmLabel = 'Save',
  onSubmit,
  onClose,
}: {
  title: string;
  initial?: string;
  placeholder?: string;
  confirmLabel?: string;
  onSubmit: (v: string) => void;
  onClose: () => void;
}) {
  const [v, setV] = useState(initial);
  return (
    <Modal title={title} onClose={onClose} width={420}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!v.trim()) return;
          onSubmit(v.trim());
          onClose();
        }}
      >
        <input className="input" autoFocus value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} />
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!v.trim()}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- Toast ---------- */

interface ToastState {
  items: { id: number; text: string; action?: { label: string; run: () => void } }[];
  push(text: string, action?: { label: string; run: () => void }): void;
  dismiss(id: number): void;
}
let toastSeq = 0;
export const useToast = create<ToastState>((set, get) => ({
  items: [],
  push(text, action) {
    const id = ++toastSeq;
    set({ items: [...get().items, { id, text, action }] });
    setTimeout(() => get().dismiss(id), 4000);
  },
  dismiss(id) {
    set({ items: get().items.filter((i) => i.id !== id) });
  },
}));
export const toast = (text: string, action?: { label: string; run: () => void }) => useToast.getState().push(text, action);

export function Toasts() {
  const { items, dismiss } = useToast();
  return createPortal(
    <div className="toasts">
      {items.map((t) => (
        <div className="toast" key={t.id}>
          <span>{t.text}</span>
          {t.action && (
            <button
              className="toast-action"
              onClick={() => {
                t.action!.run();
                dismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>,
    document.body,
  );
}

/* ---------- misc ---------- */

export function download(filename: string, content: string | Blob, type = 'text/plain') {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

export function safeFilename(s: string) {
  return (s || 'Untitled').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80);
}

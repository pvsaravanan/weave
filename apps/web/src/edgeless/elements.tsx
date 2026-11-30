import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import type {
  BrushElement,
  ConnectorElement,
  FrameElement,
  ImageElement,
  NoteElement,
  ShapeElement,
  SurfaceElement,
  TextElement,
} from '@weave/model/types';
import { elementOps } from '@weave/store/ops';
import { NoteEditor } from '../editor/NoteEditor';
import { rectEdgePoint, smoothPath, type Rect } from '@weave/core/geometry';
import { safeUrl } from '@weave/core/html';
import { useFileUrl } from '../components/useFileUrl';

export interface ElProps<T extends SurfaceElement> {
  docId: string;
  el: T;
  editing: boolean;
  pageIndex?: number;
  onDoneEditing: () => void;
}

/** CSS for an element turned about its centre (nothing when it isn't). */
export const turn = (deg?: number): React.CSSProperties => (deg ? { transform: `rotate(${deg}deg)`, transformOrigin: 'center' } : {});

/* ---------- connector geometry ---------- */

export function connectorPoints(c: ConnectorElement, byId: Map<string, SurfaceElement>) {
  const s = c.source.id ? byId.get(c.source.id) : undefined;
  const t = c.target.id ? byId.get(c.target.id) : undefined;
  const sc: [number, number] = s ? [s.x + s.w / 2, s.y + s.h / 2] : [c.source.x, c.source.y];
  const tc: [number, number] = t ? [t.x + t.w / 2, t.y + t.h / 2] : [c.target.x, c.target.y];
  const [sx, sy] = s ? rectEdgePoint(s, tc[0], tc[1], 4) : sc;
  const [tx, ty] = t ? rectEdgePoint(t, sc[0], sc[1], 6) : tc;
  return { sx, sy, tx, ty };
}

export function connectorBounds(c: ConnectorElement, byId: Map<string, SurfaceElement>): Rect {
  const { sx, sy, tx, ty } = connectorPoints(c, byId);
  return { x: Math.min(sx, tx), y: Math.min(sy, ty), w: Math.abs(tx - sx) || 1, h: Math.abs(ty - sy) || 1 };
}

export function elementBounds(e: SurfaceElement, byId: Map<string, SurfaceElement>): Rect {
  return e.type === 'connector' ? connectorBounds(e, byId) : e;
}

export const ConnectorView = memo(function ConnectorView({
  el,
  points,
  selected,
}: {
  el: ConnectorElement;
  points: { sx: number; sy: number; tx: number; ty: number };
  selected: boolean;
}) {
  const { sx, sy, tx, ty } = points;
  const pad = 40;
  const x = Math.min(sx, tx) - pad;
  const y = Math.min(sy, ty) - pad;
  const w = Math.abs(tx - sx) + pad * 2;
  const h = Math.abs(ty - sy) + pad * 2;
  const a = [sx - x, sy - y];
  const b = [tx - x, ty - y];
  let d: string;
  let angle: number;
  if (el.curved) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const c1 = horizontal ? [a[0] + dx / 2, a[1]] : [a[0], a[1] + dy / 2];
    const c2 = horizontal ? [b[0] - dx / 2, b[1]] : [b[0], b[1] - dy / 2];
    d = `M${a[0]},${a[1]} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${b[0]},${b[1]}`;
    angle = Math.atan2(b[1] - c2[1], b[0] - c2[0]);
  } else {
    d = `M${a[0]},${a[1]} L${b[0]},${b[1]}`;
    angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  const size = 6 + el.strokeWidth * 2;
  const arrow = el.arrow
    ? `M${b[0] - size * Math.cos(angle - 0.45)},${b[1] - size * Math.sin(angle - 0.45)} L${b[0]},${b[1]} L${
        b[0] - size * Math.cos(angle + 0.45)
      },${b[1] - size * Math.sin(angle + 0.45)}`
    : '';
  return (
    <svg
      className={`el el-connector${selected ? ' selected' : ''}`}
      style={{ left: x, top: y, width: w, height: h }}
      width={w}
      height={h}
    >
      <path d={d} className="hit" data-el-id={el.id} />
      <path d={d} fill="none" stroke={el.stroke} strokeWidth={el.strokeWidth} strokeLinecap="round" />
      {arrow && (
        <path d={arrow} fill="none" stroke={el.stroke} strokeWidth={el.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
});

/* ---------- shapes ---------- */

function shapePath(kind: ShapeElement['shape'], w: number, h: number, sw: number): React.ReactNode {
  const i = sw / 2;
  switch (kind) {
    case 'ellipse':
      return <ellipse cx={w / 2} cy={h / 2} rx={Math.max(1, w / 2 - i)} ry={Math.max(1, h / 2 - i)} />;
    case 'diamond':
      return <polygon points={`${w / 2},${i} ${w - i},${h / 2} ${w / 2},${h - i} ${i},${h / 2}`} />;
    case 'triangle':
      return <polygon points={`${w / 2},${i} ${w - i},${h - i} ${i},${h - i}`} />;
    case 'rounded':
      return <rect x={i} y={i} width={Math.max(1, w - sw)} height={Math.max(1, h - sw)} rx={Math.min(w, h) * 0.18} />;
    default:
      return <rect x={i} y={i} width={Math.max(1, w - sw)} height={Math.max(1, h - sw)} />;
  }
}

function useEditableText(
  ref: React.RefObject<HTMLDivElement>,
  text: string,
  editing: boolean,
  onDone: () => void,
) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.innerText !== text && document.activeElement !== el) el.innerText = text;
  }, [text, ref]);
  useEffect(() => {
    const el = ref.current;
    if (!editing || !el) return;
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
  }, [editing, ref]);
  return {
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        (e.currentTarget as HTMLElement).blur();
        onDone();
      }
    },
  };
}

export const ShapeView = memo(function ShapeView({ docId, el, editing, onDoneEditing }: ElProps<ShapeElement>) {
  const textRef = useRef<HTMLDivElement>(null);
  const handlers = useEditableText(textRef, el.text, editing, onDoneEditing);
  return (
    <div className="el el-shape" data-el-id={el.id} style={{ left: el.x, top: el.y, width: el.w, height: el.h, ...turn(el.rotate) }}>
      <svg width={el.w} height={el.h} fill={el.fill} stroke={el.stroke} strokeWidth={el.strokeWidth}>
        {shapePath(el.shape, el.w, el.h, el.strokeWidth)}
      </svg>
      <div
        ref={textRef}
        className="shape-text"
        style={{ color: el.textColor, fontSize: el.fontSize, pointerEvents: editing ? 'auto' : 'none' }}
        contentEditable={editing}
        suppressContentEditableWarning
        onInput={(e) => elementOps(docId).patch(el.id, { text: (e.currentTarget as HTMLElement).innerText })}
        {...handlers}
      />
    </div>
  );
});

export const TextView = memo(function TextView({ docId, el, editing, onDoneEditing }: ElProps<TextElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const handlers = useEditableText(ref, el.text, editing, onDoneEditing);
  useLayoutEffect(() => {
    const n = ref.current;
    if (!n) return;
    const w = Math.max(24, n.offsetWidth);
    const h = Math.max(el.fontSize * 1.3, n.offsetHeight);
    if (Math.abs(w - el.w) > 1 || Math.abs(h - el.h) > 1) elementOps(docId).patch(el.id, { w, h }, false);
  });
  return (
    <div
      ref={ref}
      className={`el el-text${editing ? ' editing' : ''}`}
      data-el-id={el.id}
      data-placeholder="Type something"
      style={{ left: el.x, top: el.y, color: el.color, fontSize: el.fontSize, fontWeight: el.bold ? 700 : 400, ...turn(el.rotate) }}
      contentEditable={editing}
      suppressContentEditableWarning
      onInput={(e) => elementOps(docId).patch(el.id, { text: (e.currentTarget as HTMLElement).innerText })}
      {...handlers}
    />
  );
});

export const BrushView = memo(function BrushView({ el }: ElProps<BrushElement>) {
  const d = smoothPath(el.points);
  return (
    <svg
      className="el el-brush"
      style={{ left: el.x, top: el.y, width: Math.max(1, el.w), height: Math.max(1, el.h), overflow: 'visible', ...turn(el.rotate) }}
    >
      <path d={d} className="hit" data-el-id={el.id} strokeWidth={Math.max(12, el.width + 8)} />
      <path d={d} fill="none" stroke={el.color} strokeWidth={el.width} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
});

export const FrameView = memo(function FrameView({ el }: ElProps<FrameElement>) {
  return (
    <div className="el el-frame" data-el-id={el.id} style={{ left: el.x, top: el.y, width: el.w, height: el.h, background: el.background }}>
      <div className="frame-title" data-el-id={el.id}>
        {el.title || 'Frame'}
      </div>
    </div>
  );
});

export const ImageView = memo(function ImageView({ el }: ElProps<ImageElement>) {
  // a stored image, or one by URL — only URLs safe to load (elements can come from the clipboard or an import)
  const stored = useFileUrl(el.file?.id);
  const src = el.file ? stored : safeUrl(el.src, 'image');
  return (
    <div className="el el-image" data-el-id={el.id} style={{ left: el.x, top: el.y, width: el.w, height: el.h, ...turn(el.rotate) }}>
      {src && <img src={src} alt="" draggable={false} />}
    </div>
  );
});

export const NoteView = memo(function NoteView({ docId, el, editing, pageIndex }: ElProps<NoteElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const heightRef = useRef(el.h);
  heightRef.current = el.h;
  useEffect(() => {
    const n = ref.current;
    if (!n) return;
    const ro = new ResizeObserver(() => {
      const h = n.offsetHeight;
      if (Math.abs(h - heightRef.current) > 1) {
        heightRef.current = h;
        elementOps(docId).patch(el.id, { h }, false);
      }
    });
    ro.observe(n);
    return () => ro.disconnect();
  }, [docId, el.id]);
  return (
    <div
      ref={ref}
      className={`el el-note${editing ? ' editing' : ''}`}
      data-el-id={el.id}
      style={{ left: el.x, top: el.y, width: el.w, background: el.background }}
      data-editor-scope=""
    >
      {pageIndex !== undefined && <div className="note-badge">{pageIndex + 1}</div>}
      <NoteEditor docId={docId} noteId={el.id} readOnly={!editing} />
    </div>
  );
});

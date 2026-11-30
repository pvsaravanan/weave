import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Scissors } from 'lucide-react';
import type {
  BrushElement,
  CanvasFont,
  TextAlign,
  ConnectorCap,
  ConnectorElement,
  ConnectorMode,
  LineStyle,
  FrameElement,
  ImageElement,
  NoteElement,
  ShapeElement,
  StickerElement,
  SurfaceElement,
  TextElement,
} from '@weave/model/types';
import { stickerDef } from './templates';
import { elementOps } from '@weave/store/ops';
import { NoteEditor } from '../editor/NoteEditor';
import { rectEdgePoint, smoothPath, type Rect } from '@weave/core/geometry';
import { elbowRoute, polylineMidpoint, roughOutline, shapePoints } from '@weave/core/canvas';
import { safeUrl } from '@weave/core/html';
import { useFileUrl } from '../components/useFileUrl';

export interface ElProps<T extends SurfaceElement> {
  docId: string;
  el: T;
  editing: boolean;
  pageIndex?: number;
  onDoneEditing: () => void;
}

/**
 * Canvas text fonts. They ship with the app (open-licensed, served from Weave itself), so a board
 * looks the same on every computer; system fonts after them only cover characters they lack.
 */
const FONT_STACKS: Record<CanvasFont, string> = {
  sans: 'var(--font-sans)',
  serif: "'Lora Variable', Georgia, 'Times New Roman', serif",
  mono: "'JetBrains Mono Variable', ui-monospace, Menlo, Consolas, monospace",
  hand: "'Caveat Variable', 'Segoe Print', 'Comic Sans MS', cursive",
  rounded: "'Nunito Variable', ui-rounded, var(--font-sans)",
};
export const FONT_LABELS: Record<CanvasFont, string> = { sans: 'Sans', serif: 'Serif', mono: 'Mono', hand: 'Hand-drawn', rounded: 'Rounded' };

/** CSS for a text style (font, weight, italic, alignment). */
export function textCss(s: { font?: CanvasFont; italic?: boolean; weight?: number; align?: TextAlign; bold?: boolean }): React.CSSProperties {
  return {
    fontFamily: FONT_STACKS[s.font ?? 'sans'] ?? FONT_STACKS.sans,
    fontStyle: s.italic ? 'italic' : undefined,
    fontWeight: s.weight ?? (s.bold ? 700 : 400),
    textAlign: s.align,
  };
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

export const connectorMode = (c: ConnectorElement): ConnectorMode => c.mode ?? (c.curved ? 'curve' : 'straight');
export const connectorCaps = (c: ConnectorElement): [ConnectorCap, ConnectorCap] => [c.startStyle ?? 'none', c.endStyle ?? (c.arrow ? 'arrow' : 'none')];

export interface ConnectorGeometry {
  /** SVG path in model coordinates */
  d: string;
  /** the points it passes through (ends, elbows, curve controls) */
  pts: [number, number][];
  start: [number, number];
  end: [number, number];
  /** direction (radians) the line points as it arrives at each end */
  startAngle: number;
  endAngle: number;
  /** where a label sits */
  mid: [number, number];
}

/** A polyline with its corners rounded off (radius r, smaller on short legs). */
function roundedPolyline(pts: [number, number][], r = 10): string {
  if (pts.length < 3) return `M${pts[0][0]},${pts[0][1]} L${pts[pts.length - 1][0]},${pts[pts.length - 1][1]}`;
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [cx, cy] = pts[i];
    const [nx, ny] = pts[i + 1];
    const a = Math.min(r, Math.hypot(cx - px, cy - py) / 2);
    const b = Math.min(r, Math.hypot(nx - cx, ny - cy) / 2);
    const ua = Math.hypot(cx - px, cy - py) || 1;
    const ub = Math.hypot(nx - cx, ny - cy) || 1;
    d += ` L${cx - ((cx - px) / ua) * a},${cy - ((cy - py) / ua) * a} Q${cx},${cy} ${cx + ((nx - cx) / ub) * b},${cy + ((ny - cy) / ub) * b}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L${last[0]},${last[1]}`;
}

/** The connector's line: straight, curved, or right-angled around the boxes it joins. */
export function connectorGeometry(c: ConnectorElement, byId: Map<string, SurfaceElement>): ConnectorGeometry {
  const mode = connectorMode(c);
  if (mode === 'elbow') {
    const s = c.source.id ? byId.get(c.source.id) : undefined;
    const t = c.target.id ? byId.get(c.target.id) : undefined;
    const pts = elbowRoute({ rect: s, x: c.source.x, y: c.source.y }, { rect: t, x: c.target.x, y: c.target.y });
    const n = pts.length;
    return {
      d: roundedPolyline(pts),
      pts,
      start: pts[0],
      end: pts[n - 1],
      startAngle: Math.atan2(pts[0][1] - pts[1][1], pts[0][0] - pts[1][0]),
      endAngle: Math.atan2(pts[n - 1][1] - pts[n - 2][1], pts[n - 1][0] - pts[n - 2][0]),
      mid: polylineMidpoint(pts),
    };
  }
  const { sx, sy, tx, ty } = connectorPoints(c, byId);
  if (mode === 'curve') {
    const dx = tx - sx;
    const dy = ty - sy;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const c1: [number, number] = horizontal ? [sx + dx / 2, sy] : [sx, sy + dy / 2];
    const c2: [number, number] = horizontal ? [tx - dx / 2, ty] : [tx, ty - dy / 2];
    // the curve's halfway point (t = 0.5 on the cubic)
    const mid: [number, number] = [(sx + 3 * c1[0] + 3 * c2[0] + tx) / 8, (sy + 3 * c1[1] + 3 * c2[1] + ty) / 8];
    return {
      d: `M${sx},${sy} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${tx},${ty}`,
      pts: [[sx, sy], c1, c2, [tx, ty]],
      start: [sx, sy],
      end: [tx, ty],
      startAngle: Math.atan2(sy - c1[1], sx - c1[0]),
      endAngle: Math.atan2(ty - c2[1], tx - c2[0]),
      mid,
    };
  }
  return {
    d: `M${sx},${sy} L${tx},${ty}`,
    pts: [
      [sx, sy],
      [tx, ty],
    ],
    start: [sx, sy],
    end: [tx, ty],
    startAngle: Math.atan2(sy - ty, sx - tx),
    endAngle: Math.atan2(ty - sy, tx - sx),
    mid: [(sx + tx) / 2, (sy + ty) / 2],
  };
}

export function connectorBounds(c: ConnectorElement, byId: Map<string, SurfaceElement>): Rect {
  const { pts } = connectorGeometry(c, byId);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) || 1, h: Math.max(...ys) - Math.min(...ys) || 1 };
}

export function elementBounds(e: SurfaceElement, byId: Map<string, SurfaceElement>): Rect {
  return e.type === 'connector' ? connectorBounds(e, byId) : e;
}

/** SVG dash pattern for a line style at a width. */
export const dashArray = (style: LineStyle | undefined, width: number) =>
  style === 'dash' ? `${width * 3 + 4} ${width * 2 + 4}` : style === 'dot' ? `0 ${width * 2 + 2}` : undefined;

/** An end cap drawn at (x, y), pointing along `angle`. */
function capPath(cap: ConnectorCap, [x, y]: [number, number], angle: number, size: number): { d: string; filled: boolean } | null {
  const at = (dist: number, turn: number): [number, number] => [x - dist * Math.cos(angle + turn), y - dist * Math.sin(angle + turn)];
  switch (cap) {
    case 'arrow': {
      const a = at(size, -0.45);
      const b = at(size, 0.45);
      return { d: `M${a[0]},${a[1]} L${x},${y} L${b[0]},${b[1]}`, filled: false };
    }
    case 'triangle': {
      const a = at(size, -0.42);
      const b = at(size, 0.42);
      return { d: `M${x},${y} L${a[0]},${a[1]} L${b[0]},${b[1]} Z`, filled: true };
    }
    case 'diamond': {
      const h = size * 0.55;
      const back = at(size * 1.3, 0);
      const l = [x - (size * 0.65) * Math.cos(angle) + h * Math.sin(angle), y - (size * 0.65) * Math.sin(angle) - h * Math.cos(angle)];
      const r = [x - (size * 0.65) * Math.cos(angle) - h * Math.sin(angle), y - (size * 0.65) * Math.sin(angle) + h * Math.cos(angle)];
      return { d: `M${x},${y} L${l[0]},${l[1]} L${back[0]},${back[1]} L${r[0]},${r[1]} Z`, filled: true };
    }
    case 'circle': {
      const r = size * 0.38;
      const [cx, cy] = at(r, 0);
      return { d: `M${cx - r},${cy} a${r},${r} 0 1,0 ${r * 2},0 a${r},${r} 0 1,0 ${-r * 2},0`, filled: true };
    }
    default:
      return null;
  }
}

export const ConnectorView = memo(function ConnectorView({
  docId,
  el,
  geometry,
  selected,
  editing,
  onDoneEditing,
}: {
  docId: string;
  el: ConnectorElement;
  geometry: ConnectorGeometry;
  selected: boolean;
  editing: boolean;
  onDoneEditing: () => void;
}) {
  const g = geometry;
  const pad = 40;
  const xs = g.pts.map((p) => p[0]);
  const ys = g.pts.map((p) => p[1]);
  const x = Math.min(...xs) - pad;
  const y = Math.min(...ys) - pad;
  const w = Math.max(...xs) - Math.min(...xs) + pad * 2;
  const h = Math.max(...ys) - Math.min(...ys) + pad * 2;
  const size = 6 + el.strokeWidth * 2;
  const [startCap, endCap] = connectorCaps(el);
  const caps = [capPath(startCap, g.start, g.startAngle, size), capPath(endCap, g.end, g.endAngle, size)].filter(Boolean) as { d: string; filled: boolean }[];
  const labelRef = useRef<HTMLDivElement>(null);
  const handlers = useEditableText(labelRef, el.label ?? '', editing, onDoneEditing);
  const showLabel = editing || !!el.label;
  return (
    <>
      <svg className={`el el-connector${selected ? ' selected' : ''}`} style={{ left: x, top: y, width: w, height: h }} width={w} height={h} viewBox={`${x} ${y} ${w} ${h}`}>
        <path d={g.d} className="hit" data-el-id={el.id} />
        <path
          d={g.d}
          fill="none"
          stroke={el.stroke}
          strokeWidth={el.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={dashArray(el.lineStyle, el.strokeWidth)}
        />
        {caps.map((c, i) => (
          <path
            key={i}
            d={c.d}
            fill={c.filled ? el.stroke : 'none'}
            stroke={el.stroke}
            strokeWidth={el.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </svg>
      {showLabel && (
        <div
          ref={labelRef}
          className={`connector-label${editing ? ' editing' : ''}`}
          data-el-id={el.id}
          data-placeholder="Label"
          style={{ left: g.mid[0], top: g.mid[1], color: el.stroke }}
          contentEditable={editing}
          suppressContentEditableWarning
          onInput={(e) => elementOps(docId).patch(el.id, { label: (e.currentTarget as HTMLElement).innerText } as Partial<ConnectorElement>)}
          {...handlers}
        />
      )}
    </>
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

/** A hand-drawn outline for a shape (the same wobble every time for the same shape). */
function sketchPath(el: ShapeElement): string {
  const pts = shapePoints(el.shape === 'rounded' ? 'rect' : el.shape, el.w, el.h, el.strokeWidth / 2 + 1);
  return roughOutline(pts, el.id, Math.min(2.2, Math.max(0.8, Math.min(el.w, el.h) / 60)));
}

export const ShapeView = memo(function ShapeView({ docId, el, editing, onDoneEditing }: ElProps<ShapeElement>) {
  const textRef = useRef<HTMLDivElement>(null);
  const handlers = useEditableText(textRef, el.text, editing, onDoneEditing);
  const dash = dashArray(el.strokeStyle, el.strokeWidth);
  return (
    <div className={`el el-shape${el.shadow ? ' shadow' : ''}`} data-el-id={el.id} style={{ left: el.x, top: el.y, width: el.w, height: el.h, ...turn(el.rotate) }}>
      <svg width={el.w} height={el.h} fill={el.fill} stroke={el.sketch ? 'none' : el.stroke} strokeWidth={el.strokeWidth} strokeDasharray={el.sketch ? undefined : dash}>
        {shapePath(el.shape, el.w, el.h, el.strokeWidth)}
        {el.sketch && el.strokeWidth > 0 && (
          <path d={sketchPath(el)} fill="none" stroke={el.stroke} strokeWidth={Math.max(1, el.strokeWidth * 0.8)} strokeLinecap="round" strokeDasharray={dash} />
        )}
      </svg>
      {/* the wrapper centres; the text itself is a one-line-tall box, so an empty shape's caret starts in the middle */}
      <div
        className={`shape-text${el.align && el.align !== 'center' ? ` align-${el.align}` : ''}`}
        style={{ color: el.textColor, fontSize: el.fontSize, pointerEvents: 'none', ...textCss({ ...el, align: el.align ?? 'center' }) }}
      >
        <div
          ref={textRef}
          className="shape-text-edit"
          style={{ pointerEvents: editing ? 'auto' : 'none' }}
          contentEditable={editing}
          suppressContentEditableWarning
          onInput={(e) => elementOps(docId).patch(el.id, { text: (e.currentTarget as HTMLElement).innerText })}
          {...handlers}
        />
      </div>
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
      style={{ left: el.x, top: el.y, color: el.color, fontSize: el.fontSize, ...textCss(el), ...turn(el.rotate) }}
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
      <path
        d={d}
        fill="none"
        stroke={el.color}
        strokeWidth={el.width}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={el.highlighter ? 'highlighter-stroke' : undefined}
      />
    </svg>
  );
});

export const FrameView = memo(function FrameView({ docId, el, renaming, onDoneRenaming }: ElProps<FrameElement> & { renaming?: boolean; onDoneRenaming?: () => void }) {
  return (
    <div className="el el-frame" data-el-id={el.id} style={{ left: el.x, top: el.y, width: el.w, height: el.h, background: el.background }}>
      {renaming ? (
        <input
          className="frame-title editing"
          autoFocus
          defaultValue={el.title}
          aria-label="Frame name"
          onFocus={(e) => e.currentTarget.select()}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter' || e.key === 'Escape') {
              if (e.key === 'Enter') elementOps(docId).patch(el.id, { title: e.currentTarget.value.trim() || el.title } as Partial<FrameElement>);
              onDoneRenaming?.();
            }
          }}
          onBlur={(e) => {
            const v = e.currentTarget.value.trim();
            if (v && v !== el.title) elementOps(docId).patch(el.id, { title: v } as Partial<FrameElement>);
            onDoneRenaming?.();
          }}
        />
      ) : (
        <div className="frame-title" data-el-id={el.id} title="Double-click to rename">
          {el.title || 'Frame'}
        </div>
      )}
    </div>
  );
});

export const StickerView = memo(function StickerView({ el }: ElProps<StickerElement>) {
  const def = stickerDef(el.sticker);
  const emoji = el.sticker.startsWith('emoji:') ? el.sticker.slice(6) : null;
  return (
    <div className="el el-sticker" data-el-id={el.id} style={{ left: el.x, top: el.y, width: el.w, height: el.h, ...turn(el.rotate) }}>
      {def ? (
        <svg viewBox="0 0 100 100" width="100%" height="100%" aria-label={def.name}>
          {def.draw()}
        </svg>
      ) : (
        <span className="sticker-emoji" style={{ fontSize: Math.min(el.w, el.h) * 0.82 }}>
          {emoji ?? '⭐'}
        </span>
      )}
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

/** Where the slicer can cut a note: between its blocks (offsets from the note's top, by block index). */
function useCutLines(ref: React.RefObject<HTMLDivElement>, on: boolean, blocks: number): { index: number; top: number }[] {
  const [lines, setLines] = useState<{ index: number; top: number }[]>([]);
  useLayoutEffect(() => {
    const n = ref.current;
    if (!on || !n) return setLines([]);
    const rows = [...n.querySelectorAll<HTMLElement>(':scope > .note-editor > .block')];
    const out: { index: number; top: number }[] = [];
    for (let i = 1; i < rows.length; i++) {
      const prev = rows[i - 1];
      const cur = rows[i];
      out.push({ index: i, top: (prev.offsetTop + prev.offsetHeight + cur.offsetTop) / 2 });
    }
    setLines(out);
  }, [on, blocks, ref]);
  return lines;
}

export const NoteView = memo(function NoteView({
  docId,
  el,
  editing,
  pageIndex,
  slicing,
  onSlice,
}: ElProps<NoteElement> & { slicing?: boolean; onSlice?: (index: number, top: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const cuts = useCutLines(ref, !!slicing, el.blocks.length);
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
      className={`el el-note${editing ? ' editing' : ''}${el.shadow ? ` note-shadow-${el.shadow}` : ''}${el.border && el.border !== 'none' ? ` note-border-${el.border}` : ''}${slicing ? ' slicing' : ''}`}
      data-el-id={el.id}
      style={{ left: el.x, top: el.y, width: el.w, background: el.background, borderRadius: el.radius }}
      data-editor-scope=""
    >
      {pageIndex !== undefined && <div className="note-badge">{pageIndex + 1}</div>}
      <NoteEditor docId={docId} noteId={el.id} readOnly={!editing} />
      {cuts.map((c) => (
        <button
          key={c.index}
          className="note-cut"
          style={{ top: c.top }}
          title="Split the note here"
          aria-label={`Split the note before block ${c.index + 1}`}
          onPointerDown={(e) => (e.stopPropagation(), e.preventDefault())}
          onClick={(e) => (e.stopPropagation(), onSlice?.(c.index, c.top))}
        >
          <Scissors size={14} />
        </button>
      ))}
    </div>
  );
});

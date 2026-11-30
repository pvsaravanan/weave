import { memo, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { MindmapElement, MindNode } from '@weave/model/types';
import { elementOps } from '@weave/store/ops';
import { fontSizeAt, layoutMindmap, mapNode, nodeSize, type LaidNode, type MeasureNode, type MindmapLayout } from '@weave/core/mindmap';

/** Branch colours, in order of the root's children. */
export const BRANCH_COLORS = [
  'var(--c-purple)',
  'var(--c-pink)',
  'var(--c-orange)',
  'var(--c-green)',
  'var(--c-blue)',
  'var(--c-teal)',
  'var(--c-red)',
  'var(--c-yellow)',
];
const colorOf = (n: LaidNode) => (n.branch < 0 ? 'var(--c-ink)' : BRANCH_COLORS[n.branch % BRANCH_COLORS.length]);

/* ---------- measuring topics in their real font ---------- */

/** Each style's box around the text: padding and border (px), and its font. */
function boxStyle(style: number, depth: number) {
  const root = depth === 0;
  const fs = fontSizeAt(depth);
  if (style === 2)
    return { padX: 6, padY: 4, border: 0, fs: fs * (root ? 1.35 : 1.2), weight: 700, italic: true, family: "'Caveat Variable', 'Segoe Print', cursive" };
  return {
    padX: root ? 22 : 14,
    padY: root ? 10 : 6,
    border: style === 1 && root ? 3 : style === 4 && root ? 0 : 2,
    fs,
    weight: style === 3 ? 700 : root ? 500 : 400,
    italic: false,
    family: '',
  };
}

const MAX_W = 240;
let ctx: CanvasRenderingContext2D | null | undefined;
function context(): CanvasRenderingContext2D | null {
  if (ctx !== undefined) return ctx;
  // jsdom (tests) has no canvas: fall back to the estimate there
  if (typeof document === 'undefined' || /jsdom/i.test(navigator.userAgent)) return (ctx = null);
  return (ctx = document.createElement('canvas').getContext('2d'));
}

/** A measurer for one style: the text's real width, wrapped at the topic's widest. */
function measurerFor(style: number): MeasureNode {
  const c = context();
  if (!c) return nodeSize;
  const sans = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim() || 'sans-serif';
  return (text, depth) => {
    const s = boxStyle(style, depth);
    c.font = `${s.italic ? 'italic ' : ''}${s.weight} ${s.fs}px ${s.family || sans}`;
    const maxInner = MAX_W - s.padX * 2 - s.border * 2;
    let widest = 0;
    let lines = 0;
    for (const para of (text || ' ').split('\n')) {
      let line = '';
      for (const word of para.split(/(\s+)/)) {
        const next = line + word;
        if (line && c.measureText(next).width > maxInner) {
          widest = Math.max(widest, c.measureText(line).width);
          lines++;
          line = word.trimStart();
        } else line = next;
      }
      widest = Math.max(widest, c.measureText(line).width);
      lines++;
    }
    const inner = Math.min(maxInner, Math.max(s.fs * 1.5, widest));
    // a little room so the browser's own text measure never wraps a word the canvas fitted
    return { w: Math.ceil(inner + s.padX * 2 + s.border * 2 + 4), h: Math.ceil(lines * s.fs * 1.35 + s.padY * 2 + s.border * 2) };
  };
}

/** Bumped when web fonts finish loading, so topics are measured again in the real font. */
let fontsVersion = 0;
const fontListeners = new Set<() => void>();
if (typeof document !== 'undefined' && document.fonts) {
  const bump = () => {
    fontsVersion++;
    fontListeners.forEach((f) => f());
  };
  void document.fonts.ready.then(bump);
  document.fonts.addEventListener?.('loadingdone', bump);
}
const useFontsVersion = () =>
  useSyncExternalStore(
    (f) => (fontListeners.add(f), () => fontListeners.delete(f)),
    () => fontsVersion,
  );

const cache = new WeakMap<MindNode, Map<string, MindmapLayout>>();
/** The map's layout (cached per tree, style and font state; trees are never changed in place). */
export function mindmapLayout(el: Pick<MindmapElement, 'root' | 'layout' | 'style'>): MindmapLayout {
  let m = cache.get(el.root);
  if (!m) cache.set(el.root, (m = new Map()));
  const key = `${el.layout}:${el.style}:${fontsVersion}`;
  let l = m.get(key);
  if (!l) m.set(key, (l = layoutMindmap(el.root, el.layout, measurerFor(el.style))));
  return l;
}

/** Where the map sits on the canvas: `x, y` is the root's top-left; `scale` enlarges it from there. */
export function mindmapBounds(el: MindmapElement) {
  const b = mindmapLayout(el).bounds;
  const s = el.scale ?? 1;
  return { x: el.x + b.x * s, y: el.y + b.y * s, w: b.w * s, h: b.h * s };
}

/** A branch line from parent to child (curved; elbowed in style 3). */
function link(p: LaidNode, c: LaidNode, style: number): string {
  const side = c.side;
  const x1 = side === 1 ? p.x + p.w : p.x;
  const y1 = p.y + p.h / 2;
  const x2 = side === 1 ? c.x : c.x + c.w;
  const y2 = c.y + c.h / 2;
  // style 3: right-angled lines from a trunk halfway across
  if (style === 3) {
    const mx = (x1 + x2) / 2;
    return `M${x1},${y1} H${mx} V${y2} H${x2}`;
  }
  const mx = (x1 + x2) / 2;
  return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
}

function NodeText({ docId, el, node, editing, onDone }: { docId: string; el: MindmapElement; node: LaidNode; editing: boolean; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const n = ref.current;
    if (n && n.innerText !== node.text && document.activeElement !== n) n.innerText = node.text;
  }, [node.text]);
  useEffect(() => {
    const n = ref.current;
    if (!editing || !n) return;
    n.focus();
    const r = document.createRange();
    r.selectNodeContents(n);
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
  }, [editing]);
  return (
    <div
      ref={ref}
      className="mind-text"
      contentEditable={editing}
      suppressContentEditableWarning
      data-placeholder="Topic"
      onInput={(e) => {
        const text = (e.currentTarget as HTMLElement).innerText.replace(/\n+$/, '');
        const cur = elementOps(docId);
        cur.patch(el.id, { root: mapNode(el.root, node.id, (n) => ({ ...n, text })) } as Partial<MindmapElement>);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        // Enter / Escape / Tab finish typing; the canvas then handles Enter and Tab (new sibling / child)
        if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
          e.preventDefault();
          (e.currentTarget as HTMLElement).blur();
          onDone();
          if (e.key !== 'Escape') window.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true }));
        }
      }}
    />
  );
}

export const MindmapView = memo(function MindmapView({
  docId,
  el,
  focus,
  editingNode,
  dropTarget,
  onDoneEditing,
  onToggle,
  resizable,
}: {
  docId: string;
  el: MindmapElement;
  focus: string | null;
  editingNode: string | null;
  dropTarget: string | null;
  onDoneEditing: () => void;
  onToggle: (nodeId: string) => void;
  /** the picked topic shows a resize handle */
  resizable?: boolean;
}) {
  useFontsVersion();
  const { nodes, bounds } = mindmapLayout(el);
  const by = new Map(nodes.map((n) => [n.id, n]));
  const ox = -bounds.x;
  const oy = -bounds.y;
  const s = el.scale ?? 1;
  return (
    <div
      className={`el el-mindmap mind-style-${el.style}`}
      style={{ left: el.x + bounds.x * s, top: el.y + bounds.y * s, width: bounds.w * s, height: bounds.h * s }}
    >
      {/* drawn at 1:1 and scaled as a whole, so text and lines stay in proportion */}
      <div className="mind-inner" style={{ width: bounds.w, height: bounds.h, transform: s !== 1 ? `scale(${s})` : undefined }}>
        <svg className="mind-links" width={bounds.w + 2} height={bounds.h + 2} style={{ left: 0, top: 0 }}>
          <g transform={`translate(${ox} ${oy})`}>
            {nodes
              .filter((n) => n.parentId)
              .map((n) => (
                <path
                  key={n.id}
                  d={link(by.get(n.parentId!)!, n, el.style)}
                  fill="none"
                  stroke={el.style === 3 ? 'var(--c-ink)' : el.style === 4 ? 'var(--mind-yellow)' : colorOf(n)}
                  strokeWidth={n.depth === 1 ? 2.5 : 2}
                  strokeLinecap="round"
                />
              ))}
          </g>
        </svg>
        {nodes.map((n) => (
          <div
            key={n.id}
            className={`mind-node depth-${Math.min(n.depth, 2)}${focus === n.id ? ' focused' : ''}${dropTarget === n.id ? ' drop-target' : ''}${editingNode === n.id ? ' editing' : ''}`}
            data-el-id={el.id}
            data-mind-node={n.id}
            style={
              {
                left: n.x + ox,
                top: n.y + oy,
                width: n.w,
                minHeight: n.h,
                fontSize: fontSizeAt(n.depth),
                '--branch': colorOf(n),
              } as React.CSSProperties
            }
          >
            <NodeText docId={docId} el={el} node={n} editing={editingNode === n.id} onDone={onDoneEditing} />
            {n.childCount > 0 && (
              <button
                className={`mind-toggle ${n.side === 1 ? 'right' : 'left'}${n.collapsed ? ' collapsed' : ''}`}
                title={n.collapsed ? `Show ${n.childCount}` : 'Collapse'}
                aria-label={n.collapsed ? `Expand (${n.childCount})` : 'Collapse'}
                onPointerDown={(e) => (e.stopPropagation(), e.preventDefault())}
                onClick={(e) => (e.stopPropagation(), onToggle(n.id))}
              >
                {n.collapsed ? n.childCount : '−'}
              </button>
            )}
            {resizable && focus === n.id && editingNode !== n.id && (
              <span className="mind-resize" data-el-id={el.id} data-mind-resize={n.id} title="Drag to resize · double-click to fit the text" aria-hidden />
            )}
          </div>
        ))}
      </div>
    </div>
  );
});

import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import type { MindmapElement, MindNode } from '@weave/model/types';
import { elementOps } from '@weave/store/ops';
import { fontSizeAt, layoutMindmap, mapNode, type LaidNode, type MindmapLayout } from '@weave/core/mindmap';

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

const cache = new WeakMap<MindNode, Map<string, MindmapLayout>>();
/** The map's layout (cached per tree; trees are never changed in place). */
export function mindmapLayout(el: Pick<MindmapElement, 'root' | 'layout'>): MindmapLayout {
  let m = cache.get(el.root);
  if (!m) cache.set(el.root, (m = new Map()));
  let l = m.get(el.layout);
  if (!l) m.set(el.layout, (l = layoutMindmap(el.root, el.layout)));
  return l;
}

/** Where the map sits on the canvas: `x, y` is the root's top-left. */
export function mindmapBounds(el: MindmapElement) {
  const b = mindmapLayout(el).bounds;
  return { x: el.x + b.x, y: el.y + b.y, w: b.w, h: b.h };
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
}: {
  docId: string;
  el: MindmapElement;
  focus: string | null;
  editingNode: string | null;
  dropTarget: string | null;
  onDoneEditing: () => void;
  onToggle: (nodeId: string) => void;
}) {
  const { nodes, bounds } = mindmapLayout(el);
  const by = new Map(nodes.map((n) => [n.id, n]));
  const ox = -bounds.x;
  const oy = -bounds.y;
  return (
    <div className={`el el-mindmap mind-style-${el.style}`} style={{ left: el.x + bounds.x, top: el.y + bounds.y, width: bounds.w, height: bounds.h }}>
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
        </div>
      ))}
    </div>
  );
});

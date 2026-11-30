import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import type {
  BrushElement,
  ConnectorElement,
  FrameElement,
  ShapeElement,
  ShapeKind,
  SurfaceElement,
  TextElement,
  Viewport,
  GroupElement,
  MindNode,
  MindmapElement,
  MindmapStyle,
  NoteElement,
  ConnectorMode,
} from '@weave/model/types';
import { useStore, newNote, newBlock, historyBoundary, beginGesture, endGesture } from '@weave/store/store';
import { elementOps } from '@weave/store/ops';
import { copyBlock } from '@weave/core/copy';
import { pageNotes as pageNotesOf } from '@weave/model/pageNotes';
import { uid } from '@weave/core/id';
import { boundsOf, contains, intersects, normRect, simplify, type Rect } from '@weave/core/geometry';
import {
  BrushView,
  ConnectorView,
  FrameView,
  ImageView,
  NoteView,
  ShapeView,
  StickerView,
  TextView,
  connectorGeometry,
} from './elements';
import { applyOffsets, boundsFor, movingSet } from './arrange';
import { alignRects, angleTo, arrangeGrid, distributeRects, rotatePoint, snapMove, snapResize, type Alignment, type GapGuide, type Guide } from '@weave/core/canvas';
import { MainToolbar, ElementToolbar, ZoomBar, FrameOrderButton, FRAME_PRESETS, SHAPES, type FramePreset, type NoteKind, type Tool } from './Toolbars';
import { parseEmbed } from '@weave/core/embeds';
import { MindmapView, mindmapBounds, mindmapLayout } from './mindmapView';
import { newSticker, type Template } from './templates';
import { findNode as findMind, parseMindmapFile, addChild, addSibling, mapNode, newMindNode, parentOf, removeNode, reparent, starterMindmap } from '@weave/core/mindmap';
import { focusBlock } from '../editor/caret';
import { putFile, fileUrl } from '@weave/store/files';
import type { DbAttachment } from '@weave/model/types';
import { PromptDialog, pickFile, safeFilename, toast } from '../components/ui';
import { exportBoard, type ExportKind } from './exportBoard';
import { filesToBlocks, normalizeUrl, titleFromUrl } from '../editor/ResourceBlocks';
import { CanvasZoom } from '../editor/canvasZoom';
import { ArrowRight } from 'lucide-react';

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 6;
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
type Drag =
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { kind: 'move'; start: [number, number]; snap: Map<string, SurfaceElement>; moved: boolean; box: Rect | null; others: Rect[] }
  | { kind: 'marquee'; start: [number, number]; base: string[] }
  | { kind: 'resize'; handle: Handle; start: [number, number]; bounds: Rect; snap: Map<string, SurfaceElement>; keepRatio: boolean; others: Rect[] }
  | { kind: 'create'; id: string; start: [number, number]; elType: 'shape' | 'frame' }
  | { kind: 'brush'; id: string; pts: [number, number][] }
  | { kind: 'connector'; id: string; sourceId?: string }
  | { kind: 'erase'; ids: Set<string> }
  | { kind: 'rotate'; center: [number, number]; startAngle: number; snap: Map<string, SurfaceElement>; single: boolean }
  | { kind: 'mindnode'; el: string; node: string; start: [number, number]; moved: boolean; target: string | null; dx0: number; dy0: number; scale: number }
  | { kind: 'mindsize'; el: string; node: string; start: [number, number]; w0: number; h0: number; scale: number };

/** clipboard type holding copied canvas elements as JSON */
export const ELEMENTS_MIME = 'application/x-weave-elements';

/** Put elements on the clipboard: as Weave elements, plus their text for pasting elsewhere. */
export function writeCopiedElements(data: DataTransfer, els: SurfaceElement[]) {
  data.setData(ELEMENTS_MIME, JSON.stringify(els));
  const text = els
    .map((e) => (e.type === 'shape' || e.type === 'text' ? e.text : e.type === 'frame' ? e.title : ''))
    .filter((t) => t.trim())
    .join('\n');
  data.setData('text/plain', text);
}

/** Elements copied from a canvas, if that is what the clipboard holds (nothing otherwise). */
export function readCopiedElements(data: DataTransfer | null | undefined): SurfaceElement[] {
  const raw = data?.getData(ELEMENTS_MIME);
  if (!raw) return [];
  try {
    const els = JSON.parse(raw);
    return Array.isArray(els) ? els.filter((e) => e && typeof e.id === 'string' && typeof e.type === 'string') : [];
  } catch {
    return [];
  }
}

export function cloneElements(els: SurfaceElement[], offset: number): SurfaceElement[] {
  const map = new Map(els.map((e) => [e.id, uid()]));
  return els.map((e) => {
    const c = JSON.parse(JSON.stringify(e)) as SurfaceElement;
    c.id = map.get(e.id)!;
    c.x += offset;
    c.y += offset;
    // a copy stays in the copied group, or leaves a group that wasn't copied
    if (c.groupId) c.groupId = map.get(c.groupId);
    if (!c.groupId) delete c.groupId;
    if (c.type === 'mindmap') c.root = reId(c.root);
    if (c.type === 'note') c.blocks = c.blocks.map(copyBlock);
    if (c.type === 'connector') {
      c.source = c.source.id && map.has(c.source.id) ? { ...c.source, id: map.get(c.source.id) } : { x: c.source.x + offset, y: c.source.y + offset };
      c.target = c.target.id && map.has(c.target.id) ? { ...c.target, id: map.get(c.target.id) } : { x: c.target.x + offset, y: c.target.y + offset };
    }
    return c;
  });
}

/** A mind map tree with new node ids (for copies). */
function reId(n: MindNode): MindNode {
  return { ...n, id: uid(), children: n.children.map(reId) };
}

/** Elements that get quick-connect arrows when selected on their own. */
const QUICK_TYPES = new Set<SurfaceElement['type']>(['shape', 'note', 'text', 'image', 'sticker']);

/** Rotation applies to these (notes, frames, connectors, groups and mind maps stay upright). */
export const ROTATABLE = new Set<SurfaceElement['type']>(['shape', 'text', 'image', 'brush', 'sticker']);

export function Edgeless({ docId }: { docId: string }) {
  const elements = useStore((s) => s.docs[docId]?.elements ?? []);
  const pageOrderKey = useStore((s) => {
    const d = s.docs[docId];
    return d ? pageNotesOf(d).map((n) => n.id).join(',') : '';
  });
  const savedViewport = useStore.getState().docs[docId]?.viewport;
  const canvasTheme = useStore((s) => s.docs[docId]?.edgelessTheme);
  const byId = useMemo(() => new Map(elements.map((e) => [e.id, e])), [elements]);
  const ops = useMemo(() => elementOps(docId), [docId]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState<Viewport>(savedViewport ?? { x: 0, y: 0, zoom: 1 });
  const vpRef = useRef(vp);
  // zoom for sharp bitmaps (PDF pages), updated once zooming pauses so pages aren't redrawn every frame
  const [settledZoom, setSettledZoom] = useState(vp.zoom);
  useEffect(() => {
    const t = setTimeout(() => setSettledZoom(vp.zoom), 250);
    return () => clearTimeout(t);
  }, [vp.zoom]);
  vpRef.current = vp;

  const [tool, setTool] = useState<Tool>('select');
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rect');
  const [brush, setBrush] = useState({ color: 'var(--c-ink)', width: 4 });
  // the kind of line the connector tool draws (C again cycles it)
  const [connectorTool, setConnectorTool] = useState<ConnectorMode>('curve');
  const [marker, setMarker] = useState({ color: 'var(--c-yellow)', width: 18 });
  // what a new note starts as (the note tool's menu)
  const [noteKind, setNoteKind] = useState<NoteKind>('paragraph');
  // the fill new shapes get (solid, no visible border; "no fill" draws an outline)
  const [shapeColor, setShapeColor] = useState('var(--c-yellow)');
  const [mindStyle, setMindStyle] = useState<MindmapStyle>(1);
  // mind maps: the node picked (keyboard target), the one being typed in, and a drop target while dragging
  const [mindFocus, setMindFocus] = useState<{ el: string; node: string } | null>(null);
  const [mindEditing, setMindEditing] = useState<string | null>(null);
  const [mindDrop, setMindDrop] = useState<string | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  // alignment guides while moving or resizing (hold ⌘ / Ctrl to move freely)
  const [guides, setGuides] = useState<Guide[]>([]);
  const [gapGuides, setGapGuides] = useState<GapGuide[]>([]);
  // double-clicking a group lets you pick what's inside it until you click elsewhere
  const [insideGroup, setInsideGroup] = useState<string | null>(null);
  // the note the slicer is cutting (split lines show between its blocks)
  const [slicing, setSlicing] = useState<string | null>(null);
  const [renamingFrame, setRenamingFrame] = useState<string | null>(null);
  // the frame tool: drag to size, or click to place a preset size
  const [framePreset, setFramePreset] = useState<FramePreset>('free');
  const presentBlack = useStore((s) => !!s.settings.presentBlack);
  const presentHideBar = useStore((s) => !!s.settings.presentHideBar);
  const frameOrder = useStore((s) => s.docs[docId]?.frameOrder);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [renameFrame, setRenameFrame] = useState<FrameElement | GroupElement | null>(null);
  const [presenting, setPresenting] = useState<number | null>(null);
  const drag = useRef<Drag | null>(null);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const spaceDown = useRef(false);
  const lastDown = useRef<{ id: string | null; t: number; x: number; y: number }>({ id: null, t: 0, x: 0, y: 0 });

  const toolRef = useRef(tool);
  toolRef.current = tool;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const elementsRef = useRef(elements);
  elementsRef.current = elements;

  // a gesture cut short (canvas closed mid-drag, pointerup lost) must not keep its undo step open
  useEffect(() => () => endGesture(docId), [docId]);

  // a mind map's node stays picked only while that map is the selection
  useEffect(() => {
    if (mindFocus && (selection.length !== 1 || selection[0] !== mindFocus.el)) {
      setMindFocus(null);
      setMindEditing(null);
    }
  }, [selection, mindFocus]);

  // drop selection entries that no longer exist (undo, delete)
  useEffect(() => {
    setSelection((s) => (s.every((id) => byId.has(id)) ? s : s.filter((id) => byId.has(id))));
    if (editing && !byId.has(editing)) setEditing(null);
  }, [byId, editing]);

  /* ---------- viewport ---------- */

  const toModel = useCallback((cx: number, cy: number): [number, number] => {
    const r = containerRef.current!.getBoundingClientRect();
    const v = vpRef.current;
    return [(cx - r.left - v.x) / v.zoom, (cy - r.top - v.y) / v.zoom];
  }, []);

  const fitTo = useCallback((rect: Rect | null, pad = 80, maxZoom = 1) => {
    const c = containerRef.current;
    if (!c || !rect) return;
    const cw = c.clientWidth;
    const ch = c.clientHeight;
    const zoom = clampZoom(Math.min((cw - pad * 2) / Math.max(rect.w, 1), (ch - pad * 2) / Math.max(rect.h, 1), maxZoom));
    setVp({ zoom, x: cw / 2 - (rect.x + rect.w / 2) * zoom, y: ch / 2 - (rect.y + rect.h / 2) * zoom });
  }, []);

  const contentBounds = useCallback(
    () => boundsOf(elementsRef.current.map((e) => boundsFor(e, new Map(elementsRef.current.map((x) => [x.id, x]))))),
    [],
  );

  useLayoutEffect(() => {
    if (savedViewport) return;
    fitTo(contentBounds());
    // notes report their real height via ResizeObserver after mount; refit once measured
    const t = setTimeout(() => fitTo(contentBounds()), 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      useStore.getState().updateDoc(docId, (d) => void (d.viewport = vp), { history: false, touch: false });
    }, 400);
    return () => clearTimeout(t);
  }, [vp, docId]);

  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
    const c = containerRef.current!;
    const r = c.getBoundingClientRect();
    const px = cx ?? r.left + r.width / 2;
    const py = cy ?? r.top + r.height / 2;
    setVp((v) => {
      const zoom = clampZoom(v.zoom * factor);
      const mx = (px - r.left - v.x) / v.zoom;
      const my = (py - r.top - v.y) / v.zoom;
      return { zoom, x: px - r.left - mx * zoom, y: py - r.top - my * zoom };
    });
  }, []);

  useEffect(() => {
    const c = containerRef.current!;
    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('.edgeless-ui, .popover')) return;
      // let a PDF (or, while editing, anything scrollable) inside a note scroll until it reaches its end
      const note = target.closest('.el-note');
      if (note && !e.ctrlKey && !e.metaKey && canScrollWithin(target, note, e.deltaX, e.deltaY)) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
      else setVp((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  /* ---------- editing ---------- */

  const stopEditing = useCallback(() => {
    setEditing((id) => {
      if (id) {
        const el = useStore.getState().docs[docId]?.elements.find((e) => e.id === id);
        if (el?.type === 'text' && !el.text.trim()) setTimeout(() => ops.remove([id]), 0);
        if (el?.type === 'connector' && el.label !== undefined && !el.label.trim()) ops.patch(id, { label: undefined } as Partial<ConnectorElement>, false);
      }
      return null;
    });
    (document.activeElement as HTMLElement | null)?.blur?.();
    window.getSelection()?.removeAllRanges();
  }, [docId, ops]);

  const startEditing = useCallback((el: SurfaceElement) => {
    if (el.type === 'note') {
      setEditing(el.id);
      setSelection([el.id]);
      const last = el.blocks[el.blocks.length - 1];
      if (last) focusBlock(last.id, 'end');
    } else if (el.type === 'shape' || el.type === 'text') {
      setEditing(el.id);
      setSelection([el.id]);
    } else if (el.type === 'frame') {
      setSelection([el.id]);
      setRenamingFrame(el.id);
    } else if (el.type === 'connector') {
      setEditing(el.id);
      setSelection([el.id]);
    } else if (el.type === 'mindmap') {
      const node = mindFocusRef.current?.el === el.id ? mindFocusRef.current.node : el.root.id;
      setSelection([el.id]);
      setMindFocus({ el: el.id, node });
      setMindEditing(node);
    }
  }, []);
  const mindFocusRef = useRef(mindFocus);
  mindFocusRef.current = mindFocus;

  /* ---------- hit testing ---------- */

  const idAtPoint = (cx: number, cy: number, exclude: string[] = []) => {
    for (const n of document.elementsFromPoint(cx, cy)) {
      const id = (n as HTMLElement).closest?.('[data-el-id]')?.getAttribute('data-el-id');
      if (id && !exclude.includes(id) && byIdRef.current.get(id)?.type !== 'connector') return id;
    }
    return null;
  };
  const byIdRef = useRef(byId);
  byIdRef.current = byId;

  /** Locked itself or through its group. */
  const isLocked = (el: SurfaceElement | undefined): boolean => !!el && (!!el.locked || (!!el.groupId && isLocked(byIdRef.current.get(el.groupId))));

  /** A click on an element selects its outermost group (unless working inside that group). */
  const selectable = (id: string): string => {
    let el = byIdRef.current.get(id);
    while (el?.groupId && el.groupId !== insideGroupRef.current) {
      const g = byIdRef.current.get(el.groupId);
      if (!g) break;
      el = g;
    }
    return el?.id ?? id;
  };
  const insideGroupRef = useRef(insideGroup);
  insideGroupRef.current = insideGroup;

  /** Boxes to snap to: other elements on or near the screen (not connectors or groups). */
  const snapTargets = (exclude: Set<string>): Rect[] => {
    const c = containerRef.current;
    const v = vpRef.current;
    if (!c) return [];
    const pad = 300 / v.zoom;
    const view = { x: -v.x / v.zoom - pad, y: -v.y / v.zoom - pad, w: c.clientWidth / v.zoom + pad * 2, h: c.clientHeight / v.zoom + pad * 2 };
    return elementsRef.current
      .filter((e) => !exclude.has(e.id) && e.type !== 'connector' && e.type !== 'group')
      .map((e) => boundsFor(e, byIdRef.current))
      .filter((b) => intersects(view, b))
      .slice(0, 400);
  };

  /* ---------- pointer interactions ---------- */

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    const target = e.target as HTMLElement;
    // portals (dialogs, popovers) bubble through the React tree; ignore anything outside the canvas DOM
    if (!containerRef.current?.contains(target) || target.closest('.edgeless-ui')) return;
    if (presenting !== null) return;
    if (editing && target.closest(`[data-el-id="${editing}"]`)) return;
    if (editing) stopEditing();
    if (slicing && !target.closest('.note-cut')) setSlicing(null);
    // suppress the compatibility mousedown so it doesn't move focus to <body> right after
    // we focus a note/text we're about to edit (and so canvas drags never select page text)
    e.preventDefault();

    const p = toModel(e.clientX, e.clientY);
    const v = vpRef.current;

    if (e.button === 1 || tool === 'hand' || spaceDown.current) {
      drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: v.x, vy: v.y };
    } else if (tool === 'select') {
      if (target.closest('[data-rotate]')) {
        const sel = selectionRef.current.map((sid) => byId.get(sid)).filter((x): x is SurfaceElement => !!x);
        if (!sel.length || sel.some((s) => isLocked(s))) return;
        // one element turns about its centre; several turn together about the selection's centre
        const single = sel.length === 1 && ROTATABLE.has(sel[0].type) ? sel[0] : null;
        const box = single ? { x: single.x, y: single.y, w: single.w, h: single.h } : boundsOf(sel.map((s) => boundsFor(s, byId)));
        if (!box) return;
        const center: [number, number] = [box.x + box.w / 2, box.y + box.h / 2];
        const moving = movingSet(sel.map((s) => s.id), elements, byId);
        beginGesture(docId);
        drag.current = {
          kind: 'rotate',
          center,
          startAngle: angleTo(center[0], center[1], p[0], p[1]),
          snap: new Map([...moving].map((mid) => [mid, byId.get(mid)!]).filter(([, x]) => x) as [string, SurfaceElement][]),
          single: !!single,
        };
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp, { once: true });
        return;
      }
      const handle = target.closest<HTMLElement>('[data-handle]')?.dataset.handle as Handle | undefined;
      if (handle) {
        const sel = selectionRef.current.map((id) => byId.get(id)!).filter(Boolean);
        if (sel.some((s) => isLocked(s))) return;
        // one turned element resizes along its own sides
        const single = sel.length === 1 && sel[0].rotate ? sel[0] : null;
        const bounds = single ? { x: single.x, y: single.y, w: single.w, h: single.h } : boundsOf(sel.map((s) => boundsFor(s, byId)));
        if (bounds) {
          beginGesture(docId);
          drag.current = {
            kind: 'resize',
            handle,
            start: p,
            bounds,
            snap: new Map(sel.map((s) => [s.id, s])),
            keepRatio: e.shiftKey || sel.some((s) => s.type === 'image' || s.type === 'text' || s.type === 'sticker' || s.type === 'mindmap'),
            others: snapTargets(new Set(sel.map((s) => s.id))),
          };
        }
      } else {
        const hitId = target.closest('[data-el-id]')?.getAttribute('data-el-id') ?? null;
        const id = hitId ? selectable(hitId) : null;
        // clicking outside the group being worked in leaves it
        if (insideGroup && (!hitId || byId.get(hitId)?.groupId !== insideGroup)) setInsideGroup(null);
        const now = Date.now();
        const isDouble =
          now - lastDown.current.t < 380 &&
          lastDown.current.id === id &&
          Math.hypot(e.clientX - lastDown.current.x, e.clientY - lastDown.current.y) < 6;
        lastDown.current = { id, t: now, x: e.clientX, y: e.clientY };
        const mindNode = target.closest<HTMLElement>('[data-mind-node]')?.dataset.mindNode;
        const mindEl = id ? byId.get(id) : undefined;
        // the picked topic's resize handle: drag to make it bigger, double-click to fit its text
        const sizing = target.closest<HTMLElement>('[data-mind-resize]')?.dataset.mindResize;
        if (sizing && mindEl?.type === 'mindmap' && !isLocked(mindEl)) {
          const laid = mindmapLayout(mindEl).nodes.find((n) => n.id === sizing);
          if (isDouble) {
            historyBoundary(docId);
            ops.patch(mindEl.id, { root: mapNode(mindEl.root, sizing, (n) => ({ ...n, w: undefined, h: undefined })) } as Partial<MindmapElement>);
            return;
          }
          if (laid) {
            beginGesture(docId);
            drag.current = { kind: 'mindsize', el: mindEl.id, node: sizing, start: p, w0: laid.w, h0: laid.h, scale: mindEl.scale ?? 1 };
            window.addEventListener('pointermove', onPointerMove);
            window.addEventListener('pointerup', onPointerUp, { once: true });
          }
          return;
        }
        if (mindNode && mindEl?.type === 'mindmap') {
          setSelection([mindEl.id]);
          setMindFocus({ el: mindEl.id, node: mindNode });
          if (isDouble && !isLocked(mindEl)) {
            setMindEditing(mindNode);
            return;
          }
          setMindEditing(null);
          // dragging a topic (not the central one) moves it under another topic
          if (mindNode !== mindEl.root.id && !isLocked(mindEl)) {
            const picked = findMind(mindEl.root, mindNode);
            beginGesture(docId);
            drag.current = { kind: 'mindnode', el: mindEl.id, node: mindNode, start: p, moved: false, target: null, dx0: picked?.dx ?? 0, dy0: picked?.dy ?? 0, scale: mindEl.scale ?? 1 };
            window.addEventListener('pointermove', onPointerMove);
            window.addEventListener('pointerup', onPointerUp, { once: true });
            return;
          }
        }
        if (isDouble) {
          const el = id ? byId.get(id) : undefined;
          // double-click a group: work inside it, starting with what was clicked
          if (el?.type === 'group' && hitId) {
            setInsideGroup(el.id);
            setSelection([byId.get(hitId)?.groupId === el.id ? hitId : selectable(hitId)]);
            return;
          }
          if (el && !isLocked(el)) startEditing(el);
          else if (!el) createText(p);
          return;
        }
        if (id) {
          let sel = selectionRef.current;
          if (e.shiftKey) sel = sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id];
          else if (!sel.includes(id)) sel = [id];
          setSelection(sel);
          // locked things can be selected, but stay where they are
          const free = sel.filter((sid) => !isLocked(byId.get(sid)));
          if (!free.length) return;
          // a frame carries everything inside it, a group its members
          let moving = movingSet(free, elements, byId);
          beginGesture(docId);
          // ⌥-drag: leave the originals and drag copies
          if (e.altKey) {
            const originals = elements.filter((x) => moving.has(x.id));
            const copies = cloneElements(originals, 0);
            const idMap = new Map(originals.map((o, k) => [o.id, copies[k].id]));
            useStore.getState().updateDoc(docId, (d) => void d.elements.push(...copies));
            const copyById = new Map(copies.map((c) => [c.id, c]));
            for (const c of copies) byId.set(c.id, c);
            moving = new Set(copies.map((c) => c.id));
            const picked = free.map((sid) => idMap.get(sid)!).filter(Boolean);
            setSelection(picked);
            drag.current = {
              kind: 'move',
              start: p,
              snap: new Map(copies.map((c) => [c.id, copyById.get(c.id)!])),
              moved: false,
              box: boundsOf(picked.map((pid) => boundsFor(copyById.get(pid)!, byId))),
              others: snapTargets(new Set([...moving, ...idMap.keys()])),
            };
            window.addEventListener('pointermove', onPointerMove);
            window.addEventListener('pointerup', onPointerUp, { once: true });
            return;
          }
          drag.current = {
            kind: 'move',
            start: p,
            snap: new Map([...moving].map((mid) => [mid, byId.get(mid)!]).filter(([, el]) => el) as [string, SurfaceElement][]),
            moved: false,
            box: boundsOf(sel.map((sid) => byId.get(sid)).filter((x): x is SurfaceElement => !!x).map((x) => boundsFor(x, byId))),
            others: snapTargets(moving),
          };
        } else {
          if (!e.shiftKey) setSelection([]);
          drag.current = { kind: 'marquee', start: p, base: e.shiftKey ? selectionRef.current : [] };
          if (!e.shiftKey) setInsideGroup(null);
        }
      }
    } else if (tool === 'note') {
      const first = noteKind === 'code' ? newBlock('code', '', { language: 'plain' }) : newBlock(noteKind);
      const note = newNote([first], { x: p[0] - 180, y: p[1] - 24, w: 360, h: 60, inPage: false, background: 'var(--note-yellow)' });
      ops.add(note);
      setTool('select');
      setSelection([note.id]);
      setEditing(note.id);
      focusBlock(note.blocks[0].id, 'start');
      return;
    } else if (tool === 'text') {
      createText(p);
      setTool('select');
      return;
    } else if (tool === 'frame' && framePreset !== 'free') {
      const [w, h] = FRAME_PRESETS[framePreset];
      const count = elements.filter((x) => x.type === 'frame').length;
      const el: FrameElement = { id: uid(), type: 'frame', x: p[0] - w / 2, y: p[1] - h / 2, w, h, title: `Frame ${count + 1}`, background: 'var(--frame-bg)' };
      historyBoundary(docId);
      useStore.getState().updateDoc(docId, (d) => void d.elements.unshift(el));
      setTool('select');
      setSelection([el.id]);
      return;
    } else if (tool === 'shape' || tool === 'frame') {
      const id = uid();
      beginGesture(docId);
      if (tool === 'shape') {
        const el: ShapeElement = {
          id,
          type: 'shape',
          shape: shapeKind,
          x: p[0],
          y: p[1],
          w: 1,
          h: 1,
          fill: shapeColor,
          // a solid shape's border is its own colour (so it can be shown later); no fill keeps an ink outline
          stroke: shapeColor === 'transparent' ? 'var(--c-ink)' : shapeColor,
          strokeWidth: 2,
          text: '',
          textColor: shapeColor === 'var(--c-ink)' || shapeColor === 'var(--c-purple)' ? '#ffffff' : 'var(--c-ink)',
          fontSize: 18,
        };
        ops.add(el);
      } else {
        const count = elements.filter((x) => x.type === 'frame').length;
        const el: FrameElement = { id, type: 'frame', x: p[0], y: p[1], w: 1, h: 1, title: `Frame ${count + 1}`, background: 'var(--frame-bg)' };
        useStore.getState().updateDoc(docId, (d) => void d.elements.unshift(el));
      }
      drag.current = { kind: 'create', id, start: p, elType: tool };
    } else if (tool === 'mindmap') {
      const el: MindmapElement = { id: uid(), type: 'mindmap', x: p[0] - 70, y: p[1] - 24, w: 1, h: 1, root: starterMindmap(), style: mindStyle, layout: 'right' };
      historyBoundary(docId);
      ops.add(el);
      setTool('select');
      setSelection([el.id]);
      setMindFocus({ el: el.id, node: el.root.id });
      return;
    } else if (tool === 'brush' || tool === 'highlighter') {
      const id = uid();
      const pen = tool === 'highlighter' ? marker : brush;
      const el: BrushElement = {
        id,
        type: 'brush',
        x: p[0],
        y: p[1],
        w: 1,
        h: 1,
        points: [[0, 0]],
        color: pen.color,
        width: pen.width,
        ...(tool === 'highlighter' ? { highlighter: true } : {}),
      };
      beginGesture(docId);
      ops.add(el);
      drag.current = { kind: 'brush', id, pts: [p] };
    } else if (tool === 'connector') {
      const id = uid();
      const sourceId = idAtPoint(e.clientX, e.clientY) ?? undefined;
      const el: ConnectorElement = {
        id,
        type: 'connector',
        x: p[0],
        y: p[1],
        w: 1,
        h: 1,
        source: { id: sourceId, x: p[0], y: p[1] },
        target: { x: p[0], y: p[1] },
        stroke: 'var(--c-ink)',
        strokeWidth: 2,
        curved: true,
        arrow: true,
        mode: connectorTool,
        endStyle: 'arrow',
      };
      beginGesture(docId);
      ops.add(el);
      drag.current = { kind: 'connector', id, sourceId };
    } else if (tool === 'eraser') {
      drag.current = { kind: 'erase', ids: new Set() };
      eraseAt(e.clientX, e.clientY);
    }

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp, { once: true });
  };

  const eraseAt = (cx: number, cy: number) => {
    const d = drag.current;
    if (d?.kind !== 'erase') return;
    for (const n of document.elementsFromPoint(cx, cy)) {
      const id = (n as HTMLElement).closest?.('[data-el-id]')?.getAttribute('data-el-id');
      const el = id ? byIdRef.current.get(id) : undefined;
      if (el && el.type !== 'note' && el.type !== 'frame' && el.type !== 'mindmap' && !isLocked(el) && !d.ids.has(el.id)) {
        d.ids.add(el.id);
        setHidden(new Set(d.ids));
      }
    }
  };

  const createText = (p: [number, number]) => {
    const el: TextElement = { id: uid(), type: 'text', x: p[0], y: p[1] - 16, w: 40, h: 32, text: '', color: 'var(--c-ink)', fontSize: 24 };
    ops.add(el);
    setSelection([el.id]);
    setEditing(el.id);
  };

  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toModel(e.clientX, e.clientY);
    const update = useStore.getState().updateDoc;
    switch (d.kind) {
      case 'pan':
        setVp((v) => ({ ...v, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy }));
        break;
      case 'move': {
        let dx = p[0] - d.start[0];
        let dy = p[1] - d.start[1];
        if (!d.moved && Math.hypot(dx, dy) * vpRef.current.zoom < 3) return;
        d.moved = true;
        if (d.box && !(e.metaKey || e.ctrlKey)) {
          const s = snapMove({ ...d.box, x: d.box.x + dx, y: d.box.y + dy }, d.others, 6 / vpRef.current.zoom);
          dx += s.dx;
          dy += s.dy;
          setGuides(s.guides);
          setGapGuides(s.gaps);
        } else {
          setGuides([]);
          setGapGuides([]);
        }
        update(docId, (doc) => {
          for (const el of doc.elements) {
            const s = d.snap.get(el.id);
            if (!s) continue;
            el.x = s.x + dx;
            el.y = s.y + dy;
            if (el.type === 'connector' && s.type === 'connector') {
              if (!el.source.id) el.source = { x: s.source.x + dx, y: s.source.y + dy };
              if (!el.target.id) el.target = { x: s.target.x + dx, y: s.target.y + dy };
            }
          }
        });
        break;
      }
      case 'marquee': {
        const r = normRect(d.start[0], d.start[1], p[0], p[1]);
        setMarquee(r);
        const hits = elementsRef.current
          .filter((el) => {
            const b = boundsFor(el, byIdRef.current);
            return el.type === 'frame' ? contains(r, b) : intersects(r, b);
          })
          .map((el) => (el.groupId && el.groupId !== insideGroupRef.current ? selectable(el.id) : el.id));
        setSelection([...new Set([...d.base, ...hits])]);
        break;
      }
      case 'resize': {
        const { bounds: b, handle } = d;
        let dx = p[0] - d.start[0];
        let dy = p[1] - d.start[1];
        // a single turned element: measure the drag along its own sides
        const turned = d.snap.size === 1 ? [...d.snap.values()][0].rotate ?? 0 : 0;
        if (turned) [dx, dy] = rotatePoint(dx, dy, 0, 0, -turned);
        let { x, y, w, h } = b;
        if (handle.includes('e')) w = b.w + dx;
        if (handle.includes('w')) (w = b.w - dx), (x = b.x + dx);
        if (handle.includes('s')) h = b.h + dy;
        if (handle.includes('n')) (h = b.h - dy), (y = b.y + dy);
        if (d.keepRatio && handle.length === 2) {
          const ratio = b.w / Math.max(1, b.h);
          if (w / ratio > h) h = w / ratio;
          else w = h * ratio;
          if (handle.includes('w')) x = b.x + b.w - w;
          if (handle.includes('n')) y = b.y + b.h - h;
        }
        if (turned) {
          // keep the opposite side in place: move the centre along the element's own axes
          const c0: [number, number] = [b.x + b.w / 2, b.y + b.h / 2];
          const [ox, oy] = rotatePoint(x + w / 2 - c0[0], y + h / 2 - c0[1], 0, 0, turned);
          w = Math.max(16, w);
          h = Math.max(16, h);
          const id = [...d.snap.keys()][0];
          update(docId, (doc) => {
            const el = doc.elements.find((q) => q.id === id);
            if (!el) return;
            el.x = c0[0] + ox - w / 2;
            el.y = c0[1] + oy - h / 2;
            el.w = w;
            if (el.type !== 'note') el.h = h;
          });
          break;
        }
        if (!d.keepRatio && !(e.metaKey || e.ctrlKey)) {
          const s = snapResize({ x, y, w, h }, handle, d.others, 6 / vpRef.current.zoom);
          ({ x, y, w, h } = s.rect);
          setGuides(s.guides);
        } else setGuides([]);
        w = Math.max(16, w);
        h = Math.max(16, h);
        const sx = w / Math.max(1, b.w);
        const sy = h / Math.max(1, b.h);
        update(docId, (doc) => {
          for (const el of doc.elements) {
            const s = d.snap.get(el.id);
            if (!s) continue;
            el.x = x + (s.x - b.x) * sx;
            el.y = y + (s.y - b.y) * sy;
            if (el.type === 'mindmap' && s.type === 'mindmap') {
              // a mind map scales as a whole (its root keeps its place relative to the box)
              el.scale = Math.round(Math.min(4, Math.max(0.3, (s.scale ?? 1) * sx)) * 1000) / 1000;
              continue;
            }
            el.w = s.w * sx;
            if (el.type !== 'note') el.h = s.h * sy;
            if (el.type === 'brush' && s.type === 'brush') el.points = s.points.map(([px, py]) => [px * sx, py * sy]);
            if (el.type === 'text' && s.type === 'text') el.fontSize = Math.max(8, Math.round(s.fontSize * sy));
            if (el.type === 'connector' && s.type === 'connector') {
              if (!el.source.id) el.source = { x: x + (s.source.x - b.x) * sx, y: y + (s.source.y - b.y) * sy };
              if (!el.target.id) el.target = { x: x + (s.target.x - b.x) * sx, y: y + (s.target.y - b.y) * sy };
            }
          }
        });
        break;
      }
      case 'create': {
        const r = normRect(d.start[0], d.start[1], p[0], p[1]);
        ops.patch(d.id, r);
        break;
      }
      case 'mindnode': {
        if (!d.moved && Math.hypot(p[0] - d.start[0], p[1] - d.start[1]) * vpRef.current.zoom < 5) return;
        d.moved = true;
        let target: string | null = null;
        for (const n of document.elementsFromPoint(e.clientX, e.clientY)) {
          const hit = (n as HTMLElement).closest?.<HTMLElement>(`[data-mind-node][data-el-id="${d.el}"]`)?.dataset.mindNode;
          if (hit && hit !== d.node) {
            target = hit;
            break;
          }
        }
        const map = byIdRef.current.get(d.el);
        if (target && map?.type === 'mindmap' && !reparent(map.root, d.node, target)) target = null;
        d.target = target;
        setMindDrop(target);
        // not over another topic: the topic (with its branch) follows the pointer
        if (map?.type === 'mindmap') {
          const dx = target ? d.dx0 : d.dx0 + (p[0] - d.start[0]) / d.scale;
          const dy = target ? d.dy0 : d.dy0 + (p[1] - d.start[1]) / d.scale;
          ops.patch(d.el, { root: mapNode(map.root, d.node, (n) => ({ ...n, dx: Math.round(dx) || undefined, dy: Math.round(dy) || undefined })) } as Partial<MindmapElement>);
        }
        break;
      }
      case 'mindsize': {
        const map = byIdRef.current.get(d.el);
        if (map?.type !== 'mindmap') break;
        const w = Math.round(d.w0 + (p[0] - d.start[0]) / d.scale);
        const h = Math.round(d.h0 + (p[1] - d.start[1]) / d.scale);
        // the layout keeps it at least as big as its text
        ops.patch(d.el, { root: mapNode(map.root, d.node, (n) => ({ ...n, w: Math.max(20, w), h: Math.max(20, h) })) } as Partial<MindmapElement>);
        break;
      }
      case 'rotate': {
        let delta = angleTo(d.center[0], d.center[1], p[0], p[1]) - d.startAngle;
        const norm = (v: number) => Math.round((((v % 360) + 360) % 360) * 10) / 10;
        if (e.shiftKey) {
          // one element: its angle snaps to 15°; several: the turn does
          const base = d.single ? ([...d.snap.values()][0].rotate ?? 0) : 0;
          delta = Math.round((base + delta) / 15) * 15 - base;
        }
        const [cx, cy] = d.center;
        update(docId, (doc) => {
          for (const el of doc.elements) {
            const s = d.snap.get(el.id);
            if (!s) continue;
            if (el.type === 'connector' && s.type === 'connector') {
              // loose ends swing round; attached ends follow what they're attached to
              if (!s.source.id) el.source = { x: rotatePoint(s.source.x, s.source.y, cx, cy, delta)[0], y: rotatePoint(s.source.x, s.source.y, cx, cy, delta)[1] };
              if (!s.target.id) el.target = { x: rotatePoint(s.target.x, s.target.y, cx, cy, delta)[0], y: rotatePoint(s.target.x, s.target.y, cx, cy, delta)[1] };
              continue;
            }
            if (el.type === 'group') continue;
            const [nx, ny] = rotatePoint(s.x + s.w / 2, s.y + s.h / 2, cx, cy, delta);
            el.x = nx - s.w / 2;
            el.y = ny - s.h / 2;
            // notes, frames and mind maps stay upright and only move
            if (ROTATABLE.has(el.type)) el.rotate = norm((s.rotate ?? 0) + delta) || undefined;
          }
        });
        break;
      }
      case 'brush': {
        // Shift draws a straight line from where the stroke started
        if (e.shiftKey) d.pts.splice(1, d.pts.length, p);
        else d.pts.push(p);
        const xs = d.pts.map((q) => q[0]);
        const ys = d.pts.map((q) => q[1]);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        ops.patch(d.id, {
          x: minX,
          y: minY,
          w: Math.max(...xs) - minX,
          h: Math.max(...ys) - minY,
          points: d.pts.map(([px, py]) => [px - minX, py - minY] as [number, number]),
        } as Partial<BrushElement>);
        break;
      }
      case 'connector': {
        const targetId = idAtPoint(e.clientX, e.clientY, [d.id, d.sourceId ?? '']);
        ops.patch(d.id, { target: { id: targetId ?? undefined, x: p[0], y: p[1] } } as Partial<ConnectorElement>);
        break;
      }
      case 'erase':
        eraseAt(e.clientX, e.clientY);
        break;
    }
  };

  const onPointerUp = () => {
    window.removeEventListener('pointermove', onPointerMove);
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    // the clean-up below (snapping a tiny shape to its default size, simplifying a stroke) still
    // belongs to the gesture's undo step; it ends right after
    queueMicrotask(() => endGesture(docId));
    // the element toolbar is hidden while dragging (drag is a ref): re-render so it shows again,
    // also after a plain click that selected something without moving it
    rerender();
    const cur = useStore.getState().docs[docId]?.elements.find((x) => 'id' in d && x.id === (d as { id?: string }).id);
    if (d.kind === 'marquee') setMarquee(null);
    setGuides([]);
    setGapGuides([]);
    if (d.kind === 'mindnode') {
      setMindDrop(null);
      const map = useStore.getState().docs[docId]?.elements.find((x) => x.id === d.el);
      // dropped on another topic: it moves there, and goes back into the layout's place
      const next = d.target && map?.type === 'mindmap' ? reparent(map.root, d.node, d.target) : null;
      if (next) ops.patch(d.el, { root: mapNode(next, d.node, (n) => ({ ...n, dx: undefined, dy: undefined })) } as Partial<MindmapElement>);
    }
    if (d.kind === 'create' && cur) {
      if (cur.w < 8 || cur.h < 8) {
        const [w, h] = d.elType === 'frame' ? [800, 480] : [160, 100];
        ops.patch(cur.id, { x: d.start[0] - w / 2, y: d.start[1] - h / 2, w, h }, false);
      }
      setSelection([cur.id]);
      setTool('select');
    }
    if (d.kind === 'brush' && cur?.type === 'brush') {
      ops.patch(cur.id, { points: simplify(cur.points) } as Partial<BrushElement>, false);
    }
    if (d.kind === 'connector' && cur?.type === 'connector') {
      const len = Math.hypot(cur.target.x - cur.source.x, cur.target.y - cur.source.y);
      if (!cur.target.id && len < 8) ops.remove([cur.id]);
      else {
        setSelection([cur.id]);
        setTool('select');
      }
    }
    if (d.kind === 'erase' && d.ids.size) {
      ops.remove([...d.ids]);
      setHidden(new Set());
    }
  };

  /* ---------- keyboard ---------- */

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const inField = t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
      if (e.key === 'Escape') {
        if (presenting !== null) return setPresenting(null);
        if (slicing) return setSlicing(null);
        if (editing) return stopEditing();
        if (mindEditing) return setMindEditing(null);
        if (mindFocus) return setMindFocus(null);
        setSelection([]);
        setTool('select');
        return;
      }
      if (inField) return;
      if (e.code === 'Space' && !spaceDown.current) {
        spaceDown.current = true;
        containerRef.current?.classList.add('panning');
        e.preventDefault();
        return;
      }
      if (presenting !== null) {
        if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) setPresenting((i) => (i ?? 0) + 1);
        if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) setPresenting((i) => Math.max(0, (i ?? 0) - 1));
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      const sel = selectionRef.current;
      if (mindKey(e)) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel.length) {
        e.preventDefault();
        removeSelected(sel);
      } else if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (e.shiftKey) ungroup(sel);
        else group(sel);
      } else if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelection(elementsRef.current.map((x) => x.id));
      } else if (mod && e.key.toLowerCase() === 'd' && sel.length) {
        e.preventDefault();
        const copies = cloneElements(elementsRef.current.filter((x) => withMembers(sel).has(x.id)), 24);
        useStore.getState().updateDoc(docId, (d) => void d.elements.push(...copies));
        setSelection(copies.filter((c) => !c.groupId).map((c) => c.id));
      } else if (mod && (e.key.toLowerCase() === 'c' || e.key.toLowerCase() === 'x')) {
        // handled by the copy / cut listeners below, which put the elements on the real clipboard
      } else if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        zoomAt(1.2);
      } else if (mod && e.key === '-') {
        e.preventDefault();
        zoomAt(1 / 1.2);
      } else if (mod && e.key === '0') {
        e.preventDefault();
        setVp((v) => ({ ...v, zoom: 1 }));
      } else if (e.shiftKey && e.key === '!') {
        fitTo(contentBounds());
      } else if (e.key === ']' && sel.length) {
        ops.reorder(sel, mod ? 'front' : 'forward');
      } else if (e.key === '[' && sel.length) {
        ops.reorder(sel, mod ? 'back' : 'backward');
      } else if (e.key.startsWith('Arrow') && sel.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const free = sel.filter((sid) => !isLocked(byIdRef.current.get(sid)));
        if (free.length) useStore.getState().updateDoc(docId, (d) => applyOffsets(d, new Map(free.map((sid) => [sid, [dx, dy] as [number, number]]))));
      } else if (!mod && !e.altKey) {
        const map: Record<string, Tool> = { v: 'select', h: 'hand', n: 'note', t: 'text', s: 'shape', p: 'brush', e: 'eraser', c: 'connector', f: 'frame', m: 'mindmap' };
        let next = map[e.key.toLowerCase()];
        if (next === 'brush' && e.shiftKey) next = 'highlighter';
        // F with something selected wraps it in a frame
        if (next === 'frame' && sel.length && !e.shiftKey) {
          e.preventDefault();
          wrapInFrame(sel);
          return;
        }
        // pressing C again while drawing connectors switches the kind of line
        if (next === 'shape' && toolRef.current === 'shape') {
          // S again: the next shape (Shift+S: the one before)
          const kinds = SHAPES.map((s) => s.kind);
          setShapeKind((k) => kinds[(kinds.indexOf(k) + (e.shiftKey ? kinds.length - 1 : 1)) % kinds.length]);
        } else if (next === 'connector' && toolRef.current === 'connector') {
          const order: ConnectorMode[] = ['curve', 'elbow', 'straight'];
          setConnectorTool((m) => order[(order.indexOf(m) + 1) % order.length]);
        } else if (next) setTool(next);
        if (e.key === 'Enter' && sel.length === 1) {
          const el = byIdRef.current.get(sel[0]);
          if (el) {
            e.preventDefault();
            startEditing(el);
          }
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceDown.current = false;
        containerRef.current?.classList.remove('panning');
      }
    };
    const paste = async (e: ClipboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName)) return;
      // whatever lands should be grabbable straight away: a drawing tool would draw on it instead
      setTool('select');
      const c = containerRef.current!;
      const [mx, my] = toModel(c.getBoundingClientRect().left + c.clientWidth / 2, c.getBoundingClientRect().top + c.clientHeight / 2);
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) {
        e.preventDefault();
        await addFiles(files, mx, my);
        return;
      }
      // canvas elements only when the clipboard still holds the ones copied here; text, a link or an
      // image copied anywhere since replaces them
      const copied = readCopiedElements(e.clipboardData);
      if (copied.length) {
        e.preventDefault();
        const b = boundsOf(copied)!;
        const copies = cloneElements(copied, 0).map((el) => ({ ...el, x: el.x - b.x - b.w / 2 + mx, y: el.y - b.y - b.h / 2 + my }));
        for (const cp of copies) {
          if (cp.type === 'connector') {
            const ox = mx - b.x - b.w / 2;
            const oy = my - b.y - b.h / 2;
            if (!cp.source.id) cp.source = { x: cp.source.x + ox, y: cp.source.y + oy };
            if (!cp.target.id) cp.target = { x: cp.target.x + ox, y: cp.target.y + oy };
          }
        }
        useStore.getState().updateDoc(docId, (d) => void d.elements.push(...copies));
        setSelection(copies.filter((x) => !x.groupId).map((x) => x.id));
        return;
      }
      const text = e.clipboardData?.getData('text/plain');
      // a pasted web address becomes a bookmark card
      const url = text && /^\s*https?:\/\/\S+\s*$/i.test(text) ? normalizeUrl(text) : null;
      if (url) {
        e.preventDefault();
        addNote([newBlock('bookmark', '', { url, caption: titleFromUrl(url) })], mx, my, 420);
        return;
      }
      if (text?.trim()) {
        e.preventDefault();
        const el: TextElement = { id: uid(), type: 'text', x: mx, y: my, w: 100, h: 30, text, color: 'var(--c-ink)', fontSize: 20 };
        ops.add(el);
        setSelection([el.id]);
      }
    };
    /** ⌘C / ⌘X with elements selected (and no text field or text selection in play) */
    const copyOrCut = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName) || !window.getSelection()?.isCollapsed) return;
      const sel = selectionRef.current;
      if (!sel.length || !e.clipboardData) return;
      e.preventDefault();
      writeCopiedElements(e.clipboardData, elementsRef.current.filter((x) => withMembers(sel).has(x.id)));
      if (e.type === 'cut') removeSelected(sel);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('paste', paste);
    window.addEventListener('copy', copyOrCut);
    window.addEventListener('cut', copyOrCut);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('paste', paste);
      window.removeEventListener('copy', copyOrCut);
      window.removeEventListener('cut', copyOrCut);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, editing, presenting, slicing, mindEditing, mindFocus, ops, stopEditing, startEditing, zoomAt, fitTo, contentBounds, toModel]);

  const addImage = async (file: File, mx: number, my: number) => {
    // the bytes go to the file store; the element only references them
    let stored: DbAttachment;
    try {
      stored = await putFile(file);
    } catch (err) {
      toast(err instanceof Error ? err.message : `Couldn’t add “${file.name}”`);
      return;
    }
    const url = await fileUrl(stored.id);
    if (!url) return;
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 600 / Math.max(img.width, img.height));
      const w = img.width * scale;
      const h = img.height * scale;
      const id = uid();
      ops.add({ id, type: 'image', x: mx - w / 2, y: my - h / 2, w, h, src: '', file: stored });
      setSelection([id]);
    };
    img.src = url;
  };

  /** A note holding the given blocks, centred on (mx, my) and selected. */
  const addNote = (blocks: ReturnType<typeof newBlock>[], mx: number, my: number, w: number) => {
    const note = newNote(blocks, { x: mx - w / 2, y: my - 40, w, h: 80, inPage: false });
    ops.add(note);
    setSelection([note.id]);
  };

  /** Dropped or pasted files: images become canvas images; PDFs and other files go in a note. */
  const addFiles = async (files: File[], mx: number, my: number) => {
    const images = files.filter((f) => f.type.startsWith('image/'));
    const others = files.filter((f) => !f.type.startsWith('image/'));
    for (const f of images) await addImage(f, mx, my);
    if (!others.length) return;
    const blocks = await filesToBlocks(others);
    if (!blocks.length) return;
    historyBoundary(docId);
    addNote(blocks, mx, my, blocks.some((b) => b.view === 'preview') ? 600 : 420);
  };

  /* ---------- frames ---------- */

  /** Give the selected frames a preset shape, keeping their width (and top-left corner). */
  const resizeFrames = (preset: Exclude<FramePreset, 'free'>) => {
    const [pw, ph] = FRAME_PRESETS[preset];
    historyBoundary(docId);
    useStore.getState().updateDoc(docId, (d) => {
      for (const x of d.elements) if (x.type === 'frame' && selectionRef.current.includes(x.id)) x.h = Math.round((x.w * ph) / pw);
    });
  };

  /** Frames in presentation order: the saved order first, then any others as they are on the canvas. */
  const presentFrames = useMemo(() => {
    const all = elements.filter((e): e is FrameElement => e.type === 'frame');
    const order = (frameOrder ?? []).map((id) => all.find((f) => f.id === id)).filter((f): f is FrameElement => !!f);
    return [...order, ...all.filter((f) => !order.includes(f))];
  }, [elements, frameOrder]);

  const moveFrameInOrder = (id: string, delta: -1 | 1) => {
    const ids = presentFrames.map((f) => f.id);
    const i = ids.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    useStore.getState().updateDoc(docId, (d) => void (d.frameOrder = ids), { touch: false });
    if (presenting !== null) setPresenting(j);
  };

  const layerRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const doExport = async (kind: ExportKind) => {
    const layer = layerRef.current;
    const c = containerRef.current;
    if (!layer || !c || exporting) return;
    setExporting(true);
    // selection outlines sit outside the drawn layer; finish any typing first
    const keepSel = selectionRef.current;
    stopEditing();
    try {
      const bg = getComputedStyle(c).backgroundColor || '#ffffff';
      const title = useStore.getState().docs[docId]?.title || 'Whiteboard';
      const n = await exportBoard(kind, layer, elementsRef.current, keepSel, presentFrames, bg, safeFilename(title));
      toast(n ? (kind === 'pdf-frames' ? `Exported ${n} page${n === 1 ? '' : 's'}` : 'Exported') : 'Nothing to export');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Couldn’t export the board');
    } finally {
      setExporting(false);
    }
  };

  const toggleFullscreen = () => {
    const c = containerRef.current;
    if (!c) return;
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void c.requestFullscreen?.().catch(() => toast('Full screen isn’t available here'));
  };

  /* ---------- fast creation ---------- */

  /** Quick-connect: a matching element next to `id` (in a direction), joined by a connector. */
  const quickConnect = (id: string, dir: 'top' | 'right' | 'bottom' | 'left') => {
    const src = byIdRef.current.get(id);
    if (!src || isLocked(src)) return;
    const gap = 90;
    const b = boundsFor(src, byIdRef.current);
    let el: SurfaceElement;
    if (src.type === 'note') {
      el = newNote([newBlock()], { x: 0, y: 0, w: src.w, h: 60, inPage: false, background: src.background, shadow: src.shadow, border: src.border, radius: src.radius } as Partial<NoteElement>);
    } else if (src.type === 'text') {
      el = { ...src, id: uid(), text: '', rotate: undefined, groupId: undefined, locked: undefined };
    } else if (src.type === 'shape') {
      el = { ...src, id: uid(), text: '', rotate: undefined, groupId: undefined, locked: undefined };
    } else {
      // images, stickers…: continue with a plain box
      el = { id: uid(), type: 'shape', shape: 'rounded', x: 0, y: 0, w: 160, h: 100, fill: 'var(--f-blue)', stroke: 'var(--c-blue)', strokeWidth: 2, text: '', textColor: 'var(--c-ink)', fontSize: 18 };
    }
    const w = el.w;
    const h = el.type === 'note' ? b.h : el.h;
    el.x = dir === 'right' ? b.x + b.w + gap : dir === 'left' ? b.x - gap - w : b.x + b.w / 2 - w / 2;
    el.y = dir === 'bottom' ? b.y + b.h + gap : dir === 'top' ? b.y - gap - h : b.y + b.h / 2 - h / 2;
    const link: ConnectorElement = {
      id: uid(),
      type: 'connector',
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      source: { id, x: 0, y: 0 },
      target: { id: el.id, x: 0, y: 0 },
      stroke: 'var(--c-ink)',
      strokeWidth: 2,
      curved: false,
      arrow: true,
      mode: 'elbow',
      endStyle: 'arrow',
    };
    historyBoundary(docId);
    useStore.getState().updateDoc(docId, (d) => void d.elements.push(el, link));
    setSelection([el.id]);
    if (el.type === 'shape' || el.type === 'text') setEditing(el.id);
    if (el.type === 'note') {
      setEditing(el.id);
      focusBlock(el.blocks[0].id, 'start');
    }
  };

  /** F with a selection: a frame around it (with a margin), placed underneath. */
  const wrapInFrame = (ids: string[]) => {
    const els = ids.map((id) => byIdRef.current.get(id)).filter((x): x is SurfaceElement => !!x);
    const b = boundsOf(els.map((x) => boundsFor(x, byIdRef.current)));
    if (!b) return;
    const pad = 40;
    const count = elementsRef.current.filter((x) => x.type === 'frame').length;
    const f: FrameElement = { id: uid(), type: 'frame', x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2, title: `Frame ${count + 1}`, background: 'var(--frame-bg)' };
    historyBoundary(docId);
    useStore.getState().updateDoc(docId, (d) => void d.elements.unshift(f));
    setSelection([f.id]);
  };

  /* ---------- mind maps ---------- */

  const patchTree = (elId: string, root: MindNode) => ops.patch(elId, { root } as Partial<MindmapElement>);

  /** Keys while a mind map node is picked. Returns whether the key was used. */
  const mindKey = (e: KeyboardEvent): boolean => {
    const f = mindFocusRef.current;
    if (!f || mindEditing) return false;
    const map = byIdRef.current.get(f.el);
    if (map?.type !== 'mindmap' || isLocked(map)) return false;
    const mod = e.metaKey || e.ctrlKey;
    const focusNew = (root: MindNode, id: string) => {
      historyBoundary(docId);
      patchTree(map.id, root);
      setMindFocus({ el: map.id, node: id });
      setMindEditing(id);
    };
    if (e.key === 'Tab') {
      e.preventDefault();
      const n = newMindNode();
      focusNew(addChild(map.root, f.node, n), n.id);
      return true;
    }
    if (e.key === 'Enter' && !mod) {
      e.preventDefault();
      const n = newMindNode();
      focusNew(f.node === map.root.id ? addChild(map.root, f.node, n) : addSibling(map.root, f.node, n), n.id);
      return true;
    }
    if ((e.key === 'Backspace' || e.key === 'Delete') && f.node !== map.root.id) {
      e.preventDefault();
      const parent = parentOf(map.root, f.node);
      historyBoundary(docId);
      patchTree(map.id, removeNode(map.root, f.node));
      setMindFocus({ el: map.id, node: parent?.id ?? map.root.id });
      return true;
    }
    if (e.key.startsWith('Arrow') && !mod) {
      e.preventDefault();
      const nodes = mindmapLayout(map).nodes;
      const cur = nodes.find((n) => n.id === f.node);
      if (!cur) return true;
      let to: string | undefined;
      const kids = nodes.filter((n) => n.parentId === cur.id);
      const outward = (dir: 1 | -1) => (cur.depth === 0 ? kids.find((k) => k.side === dir)?.id : cur.side === dir ? kids[0]?.id : cur.parentId ?? undefined);
      if (e.key === 'ArrowRight') to = outward(1);
      else if (e.key === 'ArrowLeft') to = outward(-1);
      else {
        const sibs = nodes.filter((n) => n.parentId === cur.parentId && n.side === cur.side).sort((a, b) => a.y - b.y);
        const i = sibs.findIndex((n) => n.id === cur.id);
        to = sibs[i + (e.key === 'ArrowDown' ? 1 : -1)]?.id;
      }
      if (to) setMindFocus({ el: map.id, node: to });
      return true;
    }
    // typing starts writing the picked topic, replacing its text
    if (e.key.length === 1 && !mod && !e.altKey) {
      e.preventDefault();
      historyBoundary(docId);
      patchTree(map.id, mapNode(map.root, f.node, (n) => ({ ...n, text: e.key })));
      setMindEditing(f.node);
      return true;
    }
    if (e.key === 'Escape') return false;
    return false;
  };

  const toggleMindNode = (elId: string, nodeId: string) => {
    const map = byIdRef.current.get(elId);
    if (map?.type !== 'mindmap') return;
    historyBoundary(docId);
    patchTree(elId, mapNode(map.root, nodeId, (n) => ({ ...n, collapsed: n.collapsed ? undefined : true })));
  };

  /* ---------- templates and stickers ---------- */

  const viewCentre = (): [number, number] => {
    const c = containerRef.current!;
    const r = c.getBoundingClientRect();
    return toModel(r.left + c.clientWidth / 2, r.top + c.clientHeight / 2);
  };

  const insertTemplate = (t: Template) => {
    const els = t.build();
    const boxes = els.filter((x) => x.type !== 'connector').map((x) => (x.type === 'mindmap' ? mindmapBounds(x) : x));
    const b = boundsOf(boxes);
    if (!b) return;
    const [cx, cy] = viewCentre();
    const dx = cx - (b.x + b.w / 2);
    const dy = cy - (b.y + b.h / 2);
    for (const x of els) {
      x.x += dx;
      x.y += dy;
    }
    historyBoundary(docId);
    useStore.getState().updateDoc(docId, (d) => {
      // frames go underneath everything else
      d.elements.unshift(...els.filter((x) => x.type === 'frame'));
      d.elements.push(...els.filter((x) => x.type !== 'frame'));
    });
    setTool('select');
    setSelection(els.filter((x) => x.type !== 'connector').map((x) => x.id));
  };

  /** Import a FreeMind (.mm) or OPML file as a mind map in the middle of the view. */
  const importMindmap = async () => {
    const f = await pickFile('.mm,.opml,.xml,application/xml,text/xml,text/x-opml');
    if (!f) return;
    const root = parseMindmapFile(await f.text());
    if (!root) {
      toast(`“${f.name}” isn’t a FreeMind or OPML mind map`);
      return;
    }
    const [cx, cy] = viewCentre();
    const draft: MindmapElement = { id: uid(), type: 'mindmap', x: 0, y: 0, w: 1, h: 1, root, style: mindStyle, layout: root.children.length > 5 ? 'balance' : 'right' };
    const b = mindmapBounds(draft);
    draft.x = cx - b.w / 2 - b.x;
    draft.y = cy - b.h / 2 - b.y;
    historyBoundary(docId);
    ops.add(draft);
    setTool('select');
    setSelection([draft.id]);
    setMindFocus({ el: draft.id, node: root.id });
    toast(`Imported “${f.name}”`);
  };

  /** Link tool: a doc as a linked-doc card, a web page as a bookmark (or an embed for known players). */
  const insertLink = (target: { docId: string } | { url: string }) => {
    const [cx, cy] = viewCentre();
    historyBoundary(docId);
    if ('docId' in target) {
      addNote([newBlock('linked', '', { docId: target.docId })], cx, cy, 380);
    } else {
      const embed = (['youtube', 'figma', 'loom', 'github'] as const).map((p) => parseEmbed(target.url, p)).find(Boolean);
      const url = normalizeUrl(target.url);
      if (embed) addNote([newBlock('embed', '', { embed: embed.provider, url: embed.url })], cx, cy, embed.provider === 'github' ? 420 : 560);
      else if (url) addNote([newBlock('bookmark', '', { url, caption: titleFromUrl(url) })], cx, cy, 420);
      else return toast('That doesn’t look like a web address');
    }
    setTool('select');
  };

  /** The note menu's Picture / Attachment: a note holding the file, in the middle of the view. */
  const fileInNote = async (accept: string) => {
    const f = await pickFile(accept);
    if (!f) return;
    const blocks = await filesToBlocks([f]);
    if (!blocks.length) return;
    const [cx, cy] = viewCentre();
    historyBoundary(docId);
    addNote(blocks, cx, cy, blocks.some((b) => b.view === 'preview' || b.type === 'image') ? 520 : 420);
    setTool('select');
  };

  const pickImage = async () => {
    const f = await pickFile('image/*');
    if (!f) return;
    const [cx, cy] = viewCentre();
    await addFiles([f], cx, cy);
    setTool('select');
  };

  const insertSticker = (sticker: string) => {
    const [cx, cy] = viewCentre();
    const s = newSticker(sticker, cx, cy);
    historyBoundary(docId);
    ops.add(s);
    setTool('select');
    setSelection([s.id]);
  };

  /* ---------- note slicer ---------- */

  /** Split a note before block `index`: the rest becomes a new note just below, next in page order. */
  const sliceNote = (noteId: string, index: number, top: number) => {
    const note = byIdRef.current.get(noteId);
    if (note?.type !== 'note' || index <= 0 || index >= note.blocks.length) return;
    const id = uid();
    historyBoundary(docId);
    useStore.getState().updateDoc(docId, (d) => {
      const i = d.elements.findIndex((x) => x.id === noteId);
      const n = d.elements[i];
      if (n?.type !== 'note') return;
      const rest = n.blocks.splice(index);
      const { id: _old, blocks: _b, ...look } = n;
      d.elements.splice(i + 1, 0, { ...look, id, blocks: rest, y: n.y + top + 32, h: Math.max(60, n.h - top) });
      if (d.pageOrder) {
        const at = d.pageOrder.indexOf(noteId);
        if (at >= 0) d.pageOrder.splice(at + 1, 0, id);
      }
    });
    setSlicing(null);
    setSelection([id]);
  };

  /* ---------- groups, locking, deleting ---------- */

  /** Group the selection (⌘G). Groups in it are dissolved into the new one, so groups don't nest. */
  const group = (ids: string[]) => {
    const els = elementsRef.current;
    const picked = ids.map((id) => byIdRef.current.get(id)).filter((x): x is SurfaceElement => !!x && !isLocked(x));
    const leaves = new Set<string>();
    const oldGroups = new Set<string>();
    for (const el of picked) {
      if (el.type === 'group') {
        oldGroups.add(el.id);
        for (const m of els) if (m.groupId === el.id) leaves.add(m.id);
      } else leaves.add(el.id);
    }
    if (leaves.size < 2) return;
    const gid = uid();
    const count = els.filter((x) => x.type === 'group').length;
    const b = boundsOf([...leaves].map((id) => boundsFor(byIdRef.current.get(id)!, byIdRef.current)))!;
    const g: GroupElement = { id: gid, type: 'group', title: `Group ${count + 1}`, ...b };
    historyBoundary(docId);
    useStore.getState().updateDoc(docId, (d) => {
      d.elements = d.elements.filter((x) => !oldGroups.has(x.id));
      for (const x of d.elements) if (leaves.has(x.id)) x.groupId = gid;
      d.elements.push(g);
    });
    setSelection([gid]);
  };

  /** Ungroup (⌘⇧G): the members stay, selected. */
  const ungroup = (ids: string[]) => {
    const groups = new Set(ids.filter((id) => byIdRef.current.get(id)?.type === 'group'));
    if (!groups.size) return;
    const members = elementsRef.current.filter((x) => x.groupId && groups.has(x.groupId)).map((x) => x.id);
    historyBoundary(docId);
    useStore.getState().updateDoc(docId, (d) => {
      d.elements = d.elements.filter((x) => !groups.has(x.id));
      for (const x of d.elements) if (x.groupId && groups.has(x.groupId)) delete x.groupId;
    });
    setInsideGroup(null);
    setSelection(members);
  };

  /** Delete the selection (not locked things); a group goes with its members. */
  const removeSelected = (ids: string[]) => {
    const gone = new Set<string>();
    for (const id of ids) {
      const el = byIdRef.current.get(id);
      if (!el || isLocked(el)) continue;
      gone.add(id);
      if (el.type === 'group') for (const m of elementsRef.current) if (m.groupId === id) gone.add(m.id);
    }
    if (!gone.size) return;
    ops.remove([...gone]);
    // a group left with fewer than two members dissolves
    const left = useStore.getState().docs[docId]?.elements ?? [];
    const thin = left.filter((g) => g.type === 'group' && left.filter((m) => m.groupId === g.id).length < 2).map((g) => g.id);
    if (thin.length)
      useStore.getState().updateDoc(docId, (d) => {
        d.elements = d.elements.filter((x) => !thin.includes(x.id));
        for (const x of d.elements) if (x.groupId && thin.includes(x.groupId)) delete x.groupId;
      });
    setSelection(ids.filter((id) => !gone.has(id) && byIdRef.current.has(id)));
  };

  /** The ids with the members of any groups among them (what a copy has to include). */
  const withMembers = (ids: string[]) => {
    const out = new Set(ids);
    for (const x of elementsRef.current) if (x.groupId && out.has(x.groupId)) out.add(x.id);
    return out;
  };

  const setLocked = (ids: string[], locked: boolean) => {
    historyBoundary(docId);
    useStore.getState().updateDoc(docId, (d) => {
      for (const x of d.elements) if (ids.includes(x.id)) x.locked = locked || undefined;
    });
  };

  /* ---------- align, distribute, tidy up ---------- */

  const arrange = (how: Alignment | 'distribute-x' | 'distribute-y' | 'tidy') => {
    const units = selectionRef.current.map((id) => byId.get(id)).filter((x): x is SurfaceElement => !!x && x.type !== 'connector' && !x.locked);
    if (units.length < 2) return;
    const rects = units.map((u) => boundsFor(u, byId));
    const pos =
      how === 'distribute-x' ? distributeRects(rects, 'x') : how === 'distribute-y' ? distributeRects(rects, 'y') : how === 'tidy' ? arrangeGrid(rects) : alignRects(rects, how);
    const offsets = new Map(units.map((u, i) => [u.id, [pos[i][0] - rects[i].x, pos[i][1] - rects[i].y] as [number, number]]));
    historyBoundary(docId);
    useStore.getState().updateDoc(docId, (d) => applyOffsets(d, offsets));
  };

  /* ---------- presentation ---------- */

  const frames = presentFrames;
  const vpBeforePresent = useRef<Viewport | null>(null);
  useEffect(() => {
    if (presenting === null) {
      if (vpBeforePresent.current) setVp(vpBeforePresent.current);
      vpBeforePresent.current = null;
      return;
    }
    if (!vpBeforePresent.current) vpBeforePresent.current = vpRef.current;
    if (!frames.length) {
      toast('Add a frame to present');
      setPresenting(null);
      return;
    }
    if (presenting >= frames.length) {
      setPresenting(null);
      return;
    }
    fitTo(frames[presenting], 24, 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presenting]);

  /* ---------- render ---------- */

  const selected = selection.map((id) => byId.get(id)).filter(Boolean) as SurfaceElement[];
  const selBounds = boundsOf(selected.map((s) => boundsFor(s, byId)));
  const screen = (r: Rect) => ({ left: r.x * vp.zoom + vp.x, top: r.y * vp.zoom + vp.y, width: r.w * vp.zoom, height: r.h * vp.zoom });
  // the page-number badges follow page order, which z-order changes don't affect (and which can
  // change on its own, without any element changing)
  const pageNotes = pageOrderKey ? pageOrderKey.split(',') : [];
  const onlyConnectors = selected.length > 0 && selected.every((s) => s.type === 'connector');
  const handles: Handle[] = selected.some((s) => s.type === 'group')
    ? []
    : selected.length === 1 && selected[0].type === 'mindmap'
      ? ['nw', 'ne', 'se', 'sw']
      : selected.length === 1 && selected[0].type === 'note'
      ? ['e', 'w']
      : selected.length === 1 && ['text', 'sticker', 'shape', 'image'].includes(selected[0].type)
        ? ['nw', 'ne', 'se', 'sw']
        : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

  const ordered = [...elements.filter((e) => e.type === 'frame'), ...elements.filter((e) => e.type !== 'frame')];

  return (
    <div
      ref={containerRef}
      className={`edgeless tool-${tool}${presenting !== null ? ' presenting' : ''}${presenting !== null && presentBlack ? ' present-black' : ''}${presenting !== null && presentHideBar ? ' present-autohide' : ''}`}
      data-canvas-theme={canvasTheme}
      onPointerDown={onPointerDown}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        // a block inside the note being edited already took it
        if (e.defaultPrevented) return;
        const files = Array.from(e.dataTransfer.files);
        if (!files.length) return;
        e.preventDefault();
        setTool('select');
        const [mx, my] = toModel(e.clientX, e.clientY);
        void addFiles(files, mx, my);
      }}
      style={{
        backgroundSize: `${24 * vp.zoom}px ${24 * vp.zoom}px`,
        backgroundPosition: `${vp.x}px ${vp.y}px`,
      }}
    >
      <CanvasZoom.Provider value={settledZoom}>
      <div className="edgeless-layer" ref={layerRef} style={{ transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` }}>
        {ordered.map((el) => {
          if (hidden.has(el.id)) return null;
          const common = { docId, editing: editing === el.id, onDoneEditing: stopEditing };
          switch (el.type) {
            case 'note':
              return (
                <NoteView
                  key={el.id}
                  el={el}
                  {...common}
                  pageIndex={el.inPage ? pageNotes.indexOf(el.id) : undefined}
                  slicing={slicing === el.id}
                  onSlice={(i, top) => sliceNote(el.id, i, top)}
                />
              );
            case 'shape':
              return <ShapeView key={el.id} el={el} {...common} />;
            case 'text':
              return <TextView key={el.id} el={el} {...common} />;
            case 'brush':
              return <BrushView key={el.id} el={el} {...common} />;
            case 'frame':
              return <FrameView key={el.id} el={el} {...common} renaming={renamingFrame === el.id} onDoneRenaming={() => setRenamingFrame(null)} />;
            case 'image':
              return <ImageView key={el.id} el={el} {...common} />;
            case 'sticker':
              return <StickerView key={el.id} el={el} {...common} />;
            case 'mindmap':
              return (
                <MindmapView
                  key={el.id}
                  docId={docId}
                  el={el}
                  focus={mindFocus?.el === el.id ? mindFocus.node : null}
                  editingNode={mindFocus?.el === el.id ? mindEditing : null}
                  dropTarget={mindDrop}
                  onDoneEditing={() => setMindEditing(null)}
                  onToggle={(n) => toggleMindNode(el.id, n)}
                  resizable={!isLocked(el)}
                />
              );
            case 'connector':
              return <ConnectorView key={el.id} el={el} geometry={connectorGeometry(el, byId)} selected={selection.includes(el.id)} {...common} />;
          }
        })}
      </div>
      </CanvasZoom.Provider>

      {selBounds && presenting === null && (() => {
        const one = selected.length === 1 ? selected[0] : null;
        const turned = one && one.rotate && ROTATABLE.has(one.type) ? one : null;
        const locked = selected.some((s) => isLocked(s));
        // a single turned element gets a box that turns with it
        const box = turned
          ? { ...screen({ x: turned.x, y: turned.y, w: turned.w, h: turned.h }), transform: `rotate(${turned.rotate}deg)` }
          : screen(selBounds);
        return (
          <div className={`selection-box${editing ? ' editing' : ''}${locked ? ' locked' : ''}`} style={box}>
            {!editing && !onlyConnectors && !locked && handles.map((h) => <div key={h} className={`handle h-${h}`} data-handle={h} />)}
            {!editing && !locked && !onlyConnectors && ((one && ROTATABLE.has(one.type)) || selected.length > 1) && (
              <div className="rotate-handle" data-rotate="" title="Rotate (Shift: 15° steps)" />
            )}
            {locked && <span className="lock-badge" aria-label="Locked">🔒</span>}
            {!editing && !locked && one && one.type !== 'connector' && (
              // a grip to drag the element by (it counts as the element itself)
              <span className="move-grip" data-el-id={one.id} title="Drag to move" aria-hidden />
            )}
          </div>
        );
      })()}
      {presenting === null &&
        !editing &&
        !mindEditing &&
        tool === 'select' &&
        drag.current === null &&
        selected.length === 1 &&
        QUICK_TYPES.has(selected[0].type) &&
        !isLocked(selected[0]) &&
        selBounds &&
        (['top', 'right', 'bottom', 'left'] as const).map((dir) => {
          const r = screen(selBounds);
          const off = 38;
          const pos =
            dir === 'top'
              ? { left: r.left + r.width / 2, top: r.top - off - (ROTATABLE.has(selected[0].type) ? 26 : 0) }
              : dir === 'bottom'
                ? { left: r.left + r.width / 2, top: r.top + r.height + off }
                : dir === 'left'
                  ? { left: r.left - off, top: r.top + r.height / 2 }
                  : { left: r.left + r.width + off, top: r.top + r.height / 2 };
          return (
            <button
              key={dir}
              className={`quick-connect ${dir}`}
              style={pos}
              title="Add a connected one"
              aria-label={`Add a connected one ${dir === 'top' ? 'above' : dir === 'bottom' ? 'below' : `to the ${dir}`}`}
              onPointerDown={(e) => (e.stopPropagation(), e.preventDefault())}
              onClick={() => quickConnect(selected[0].id, dir)}
            >
              <ArrowRight size={13} />
            </button>
          );
        })}
      {presenting === null &&
        elements
          .filter((g): g is GroupElement => g.type === 'group' && (selection.includes(g.id) || insideGroup === g.id))
          .map((g) => {
            const b = boundsFor(g, byId);
            return (
              <div key={g.id} className={`group-outline${insideGroup === g.id ? ' inside' : ''}`} style={screen({ x: b.x - 6, y: b.y - 6, w: b.w + 12, h: b.h + 12 })}>
                <span className="group-title">{g.title}</span>
              </div>
            );
          })}
      {selected.length > 1 &&
        presenting === null &&
        selected.map((s) => <div key={s.id} className="selection-outline" style={screen(boundsFor(s, byId))} />)}
      {marquee && <div className="marquee" style={screen(marquee)} />}
      {gapGuides.map((g, i) => {
        const a = g.from * vp.zoom + (g.axis === 'x' ? vp.x : vp.y);
        const b = g.to * vp.zoom + (g.axis === 'x' ? vp.x : vp.y);
        const at = g.at * vp.zoom + (g.axis === 'x' ? vp.y : vp.x);
        return (
          <div
            key={`gap${i}`}
            className={`gap-guide ${g.axis}`}
            style={g.axis === 'x' ? { left: a, width: b - a, top: at } : { top: a, height: b - a, left: at }}
          />
        );
      })}
      {guides.map((g, i) => (
        <div
          key={i}
          className={`snap-guide ${g.axis}`}
          style={
            g.axis === 'x'
              ? { left: g.pos * vp.zoom + vp.x, top: g.from * vp.zoom + vp.y, height: (g.to - g.from) * vp.zoom }
              : { top: g.pos * vp.zoom + vp.y, left: g.from * vp.zoom + vp.x, width: (g.to - g.from) * vp.zoom }
          }
        />
      ))}

      {presenting === null && (
        <>
          {selBounds && !editing && !mindEditing && drag.current?.kind !== 'move' && (
            <ElementToolbar
              docId={docId}
              selected={selected}
              anchor={screen(selBounds)}
              locked={selected.some((s) => isLocked(s))}
              onLock={(on) => setLocked(selection, on)}
              onGroup={() => group(selection)}
              onUngroup={() => ungroup(selection)}
              onSlice={(id) => setSlicing((s) => (s === id ? null : id))}
              slicing={slicing}
              onLabel={() => {
                const c = selected[0];
                if (c?.type === 'connector') {
                  if (c.label === undefined) ops.patch(c.id, { label: '' } as Partial<ConnectorElement>, false);
                  setEditing(c.id);
                }
              }}
              onDelete={() => removeSelected(selection)}
              onDuplicate={() => {
                const copies = cloneElements(elementsRef.current.filter((x) => withMembers(selection).has(x.id)), 24);
                useStore.getState().updateDoc(docId, (d) => void d.elements.push(...copies));
                setSelection(copies.filter((c) => !c.groupId).map((c) => c.id));
              }}
              onRename={(f) => setRenamingFrame(f.id)}
              onFramePreset={(p) => resizeFrames(p)}
              onRenameGroup={(g) => setRenameFrame(g)}
              onArrange={arrange}
            />
          )}
          <MainToolbar
            tool={tool}
            setTool={setTool}
            shapeKind={shapeKind}
            setShapeKind={setShapeKind}
            brush={brush}
            setBrush={setBrush}
            connectorMode={connectorTool}
            setConnectorMode={setConnectorTool}
            marker={marker}
            setMarker={setMarker}
            framePreset={framePreset}
            setFramePreset={setFramePreset}
            onInsertTemplate={insertTemplate}
            onInsertSticker={insertSticker}
            onImportMindmap={() => void importMindmap()}
            noteKind={noteKind}
            setNoteKind={setNoteKind}
            shapeColor={shapeColor}
            setShapeColor={setShapeColor}
            mindStyle={mindStyle}
            setMindStyle={setMindStyle}
            onImage={() => void pickImage()}
            onLink={insertLink}
            onNoteImage={() => void fileInNote('image/*')}
            onNoteFile={() => void fileInNote('')}
            docId={docId}
          />
          <ZoomBar
            zoom={vp.zoom}
            onZoom={(f) => zoomAt(f)}
            onReset={() => zoomAt(1 / vp.zoom)}
            onFit={() => fitTo(contentBounds())}
            onPresent={frames.length ? () => setPresenting(0) : undefined}
            onExport={doExport}
            canExportSelection={selection.length > 0}
            hasFrames={frames.length > 0}
            exporting={exporting}
            frameOrder={
              frames.length > 1 ? (
                <FrameOrderButton
                  frames={frames}
                  current={null}
                  onJump={(i) => fitTo(frames[i], 60, 2)}
                  onMove={moveFrameInOrder}
                  black={presentBlack}
                  hideBar={presentHideBar}
                />
              ) : null
            }
          />
        </>
      )}
      {presenting !== null && (
        <div className="present-bar edgeless-ui">
          <button className="btn sm" onClick={() => setPresenting((i) => Math.max(0, (i ?? 0) - 1))}>
            ‹ Prev
          </button>
          <span>
            {frames[presenting]?.title} · {presenting + 1}/{frames.length}
          </span>
          <button className="btn sm" onClick={() => setPresenting((i) => (i ?? 0) + 1)}>
            Next ›
          </button>
          <FrameOrderButton
            frames={frames}
            current={presenting}
            onJump={(i) => setPresenting(i)}
            onMove={moveFrameInOrder}
            black={presentBlack}
            hideBar={presentHideBar}
            onFullscreen={toggleFullscreen}
          />
          <button className="btn sm" onClick={() => setPresenting(null)}>
            Exit
          </button>
        </div>
      )}
      {renameFrame && (
        <PromptDialog
          title={renameFrame.type === 'group' ? 'Rename group' : 'Rename frame'}
          initial={renameFrame.title}
          onSubmit={(v) => ops.patch(renameFrame.id, { title: v } as Partial<FrameElement>)}
          onClose={() => setRenameFrame(null)}
        />
      )}
    </div>
  );
}

/** Whether a wheel over `start` would scroll something between it and `stop` (so the canvas shouldn't pan). */
function canScrollWithin(start: HTMLElement, stop: Element, dx: number, dy: number): boolean {
  for (let n: HTMLElement | null = start; n && n !== stop; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.pointerEvents === 'none') continue;
    if (dy && /auto|scroll/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1)
      if (dy < 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1) return true;
    if (dx && /auto|scroll/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 1)
      if (dx < 0 ? n.scrollLeft > 0 : n.scrollLeft + n.clientWidth < n.scrollWidth - 1) return true;
  }
  return false;
}

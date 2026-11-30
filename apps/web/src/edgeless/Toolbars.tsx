import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  ArrowDownToLine,
  ArrowUpToLine,
  LayoutGrid,
  Group as GroupIcon,
  Ungroup,
  ChevronUp,
  Globe,
  List,
  ListOrdered as ListOrderedIcon,
  SquareCheck,
  SquareCode,
  Quote,
  ImagePlus,
  Paperclip,
  Link2,
  Download,
  FileDown,
  Image as ImageIcon,
  ListOrdered,
  ArrowRightFromLine,
  ArrowLeftFromLine,
  LayoutTemplate,
  PanelTop,
  Scissors,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Italic,
  PenTool,
  SquareDashedBottom,
  ArrowLeftRight,
  CornerDownRight,
  MoveUpRight,
  Lock,
  Unlock,
  ArrowDown,
  ArrowUp,
  BringToFront,
  Circle,
  Copy,
  Diamond,
  Frame,
  Hand,
  Maximize,
  Minus,
  MousePointer2,
  Plus,
  Presentation,
  Shapes,
  SendToBack,
  Spline,
  Square,
  Trash2,
  Triangle,
  Type,
  FileText,
  Pencil,
  RectangleHorizontal,
} from 'lucide-react';
import { CANVAS_FONTS, CONNECTOR_CAPS, MINDMAP_STYLES, NOTE_SHADOWS, type MindmapElement, type MindmapStyle, type NoteElement, type NoteShadow, type ConnectorCap, type TextAlign, type TextElement, type ConnectorElement, type ConnectorMode, type FrameElement, type GroupElement, type LineStyle, type ShapeElement, type ShapeKind, type SurfaceElement } from '@weave/model/types';
import { FONT_LABELS, connectorCaps, connectorMode, textCss } from './elements';
import { useStore } from '@weave/store/store';
import { elementOps, pageNotes } from '@weave/store/ops';
import { FILLS, INK, NOTE_BG } from './colors';
import { MenuButton, MenuItem } from '../components/ui';
import { hasHandLayout, tidyMindmap } from '@weave/core/mindmap';
import { EraserArt, ImportMapArt, MarkerArt, MediaArt, MindArt, MindStyleArt, NoteArt, PencilArt, ShapesArt, TemplatesArt, TextArt } from './toolArt';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { boundsOf } from '@weave/core/geometry';
import { EMOJI_STICKERS, STICKERS, STICKER_SETS, TEMPLATES, TEMPLATE_CATEGORIES, type Template } from './templates';
import type { ExportKind } from './exportBoard';
import type { Alignment } from '@weave/core/canvas';

const ALIGN: { how: Alignment; label: string; icon: React.ComponentType<{ size?: number | string }> }[] = [
  { how: 'left', label: 'Align left', icon: AlignStartVertical },
  { how: 'center', label: 'Align centre', icon: AlignCenterVertical },
  { how: 'right', label: 'Align right', icon: AlignEndVertical },
  { how: 'top', label: 'Align top', icon: AlignStartHorizontal },
  { how: 'middle', label: 'Align middle', icon: AlignCenterHorizontal },
  { how: 'bottom', label: 'Align bottom', icon: AlignEndHorizontal },
];

/** Frame sizes for the frame tool and the frame toolbar. */
export const FRAME_PRESETS = { '1:1': [600, 600], '4:3': [800, 600], '16:9': [960, 540], '2:1': [960, 480] } as const;
export type FramePreset = 'free' | keyof typeof FRAME_PRESETS;

export type Tool = 'select' | 'hand' | 'note' | 'text' | 'shape' | 'brush' | 'highlighter' | 'eraser' | 'connector' | 'frame' | 'mindmap';

const PEN_COLORS_BASE = ['var(--c-red)', 'var(--c-orange)', 'var(--c-yellow)', 'var(--c-green)', 'var(--c-blue)', 'var(--c-purple)', 'var(--c-pink)', 'var(--c-gray)', 'var(--c-ink)', '#ffffff'];

export const SHAPES: { kind: ShapeKind; icon: React.ComponentType<{ size?: number | string }>; label: string }[] = [
  { kind: 'rect', icon: Square, label: 'Rectangle' },
  { kind: 'ellipse', icon: Circle, label: 'Ellipse' },
  { kind: 'diamond', icon: Diamond, label: 'Diamond' },
  { kind: 'triangle', icon: Triangle, label: 'Triangle' },
  { kind: 'rounded', icon: RectangleHorizontal, label: 'Rounded rectangle' },
];
/** Fills for new shapes: the drawing colours, plus no fill (an outline). */
export const SHAPE_COLORS = [...PEN_COLORS_BASE, 'transparent'];


export function MainToolbar({
  tool,
  setTool,
  shapeKind,
  setShapeKind,
  brush,
  setBrush,
  connectorMode,
  setConnectorMode,
  marker,
  setMarker,
  framePreset,
  setFramePreset,
  onInsertTemplate,
  onInsertSticker,
  onImportMindmap,
  noteKind,
  setNoteKind,
  shapeColor,
  setShapeColor,
  mindStyle,
  setMindStyle,
  onImage,
  onLink,
  onNoteImage,
  onNoteFile,
  docId,
}: {
  tool: Tool;
  setTool: (t: Tool) => void;
  shapeKind: ShapeKind;
  setShapeKind: (k: ShapeKind) => void;
  brush: { color: string; width: number };
  setBrush: (b: { color: string; width: number }) => void;
  connectorMode: ConnectorMode;
  setConnectorMode: (m: ConnectorMode) => void;
  marker: { color: string; width: number };
  setMarker: (b: { color: string; width: number }) => void;
  framePreset: FramePreset;
  setFramePreset: (p: FramePreset) => void;
  onInsertTemplate: (t: Template) => void;
  onInsertSticker: (sticker: string) => void;
  onImportMindmap: () => void;
  noteKind: NoteKind;
  setNoteKind: (k: NoteKind) => void;
  shapeColor: string;
  setShapeColor: (c: string) => void;
  mindStyle: MindmapStyle;
  setMindStyle: (s: MindmapStyle) => void;
  onImage: () => void;
  onLink: (target: { docId: string } | { url: string }) => void;
  onNoteImage: () => void;
  onNoteFile: () => void;
  docId: string;
}) {
  const penActive = tool === 'brush' || tool === 'highlighter';
  const wrap = useRef<HTMLDivElement>(null);
  return (
    <div className="edgeless-ui main-toolbar-wrap" ref={wrap}>
      <ToolTips scope={wrap} />
      {tool === 'note' && (
        <div className="sub-toolbar note-menu">
          <button title="Picture in a note" aria-label="Picture in a note" onClick={onNoteImage}>
            <ImagePlus size={21} />
          </button>
          <LinkButton docId={docId} onLink={onLink} className="" />
          <button title="Attachment in a note" aria-label="Attachment in a note" onClick={onNoteFile}>
            <Paperclip size={21} />
          </button>
          <span className="sep" />
          <div className="note-kinds" role="radiogroup" aria-label="New note starts as">
            {NOTE_KINDS.map((k) => (
              <button key={k.kind} role="radio" aria-checked={noteKind === k.kind} title={k.label} aria-label={k.label} className={noteKind === k.kind ? 'active' : ''} onClick={() => setNoteKind(k.kind)}>
                {k.text ? <span className="note-kind-text">{k.text}</span> : k.icon && <k.icon size={21} />}
              </button>
            ))}
          </div>
        </div>
      )}
      {penActive && (
        <PenMenu
          tool={tool === 'highlighter' ? 'highlighter' : 'brush'}
          setTool={setTool}
          pen={tool === 'highlighter' ? marker : brush}
          setPen={tool === 'highlighter' ? setMarker : setBrush}
          brushColor={brush.color}
          markerColor={marker.color}
        />
      )}
      {tool === 'shape' && (
        <div className="sub-toolbar shape-menu">
          <div className="shape-kinds" role="radiogroup" aria-label="Shape">
            {SHAPES.map((s) => (
              <button
                key={s.kind}
                role="radio"
                aria-checked={shapeKind === s.kind}
                aria-label={s.label}
                data-tip={s.label}
                data-tip-key="S"
                className={shapeKind === s.kind ? 'active' : ''}
                onClick={() => setShapeKind(s.kind)}
              >
                <s.icon size={22} />
              </button>
            ))}
          </div>
          <span className="sep" />
          <div className="pen-colors" role="radiogroup" aria-label="Fill">
            {SHAPE_COLORS.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={shapeColor === c}
                aria-label={colorName(c)}
                className={`pen-color${shapeColor === c ? ' current' : ''}`}
                onClick={() => setShapeColor(c)}
              >
                <span className={c === 'transparent' ? 'no-fill' : undefined} style={c === 'transparent' ? undefined : { background: c }} />
              </button>
            ))}
          </div>
        </div>
      )}
      {(tool === 'mindmap' || tool === 'text') && (
        <div className="sub-toolbar mind-menu">
          <button className="art-option" aria-label="Pictures and files" data-tip="Pictures and files" onClick={onImage}>
            <MediaArt />
          </button>
          <span className="sep" />
          <button className={`art-option${tool === 'text' ? ' active' : ''}`} aria-label="Text" data-tip="Text" data-tip-key="T" aria-pressed={tool === 'text'} onClick={() => setTool('text')}>
            <TextArt />
          </button>
          <span className="sep" />
          <div className="mind-styles" role="radiogroup" aria-label="Mind map style">
            {MINDMAP_STYLES.map((s) => (
              <button
                key={s}
                role="radio"
                aria-checked={tool === 'mindmap' && mindStyle === s}
                aria-label={`Mind map, style ${s}`}
                data-tip={`Mind map · style ${s}`}
                data-tip-key="M"
                className={`art-option${tool === 'mindmap' && mindStyle === s ? ' active' : ''}`}
                onClick={() => (setMindStyle(s), setTool('mindmap'))}
              >
                <MindStyleArt style={s} />
              </button>
            ))}
            <button className="art-option" aria-label="Import a mind map (.mm, OPML)" data-tip="Import a mind map (.mm, OPML)" onClick={onImportMindmap}>
              <ImportMapArt />
            </button>
          </div>
        </div>
      )}
      {tool === 'frame' && (
        <div className="sub-toolbar">
          {(['free', ...Object.keys(FRAME_PRESETS)] as FramePreset[]).map((p) => (
            <button key={p} className={`text${framePreset === p ? ' active' : ''}`} title={p === 'free' ? 'Drag to any size' : `Click to place ${p}`} onClick={() => setFramePreset(p)}>
              {p === 'free' ? 'Free' : p}
            </button>
          ))}
        </div>
      )}
      {tool === 'connector' && (
        <div className="sub-toolbar">
          {CONNECTOR_MODES.map((m) => (
            <button key={m.mode} title={m.label} className={connectorMode === m.mode ? 'active' : ''} onClick={() => setConnectorMode(m.mode)}>
              <m.icon size={18} />
            </button>
          ))}
        </div>
      )}
      <div className="main-toolbar tray-toolbar">
        <div className="tb-quick">
          {QUICK.map((q) => (
            <button key={q.tool} data-tip={q.tool === 'select' && tool === 'hand' ? 'Hand' : q.tip} data-tip-key={q.tool === 'select' && tool === 'hand' ? 'H' : q.key} aria-label={q.label} className={`quick-tool${tool === q.tool || (q.tool === 'select' && tool === 'hand') ? ' active' : ''}`} onClick={() => setTool(q.tool === 'select' && tool === 'select' ? 'hand' : q.tool)}>
              {q.tool === 'select' && tool === 'hand' ? <Hand size={20} /> : <q.icon size={20} />}
              {q.more && <ChevronUp size={10} className="quick-more" aria-hidden />}
            </button>
          ))}
          <LinkButton docId={docId} onLink={onLink} />
        </div>
        <span className="tb-divider" />
        <div className="tb-tray">
          <TrayTool label="Note" keyHint="N" active={tool === 'note'} onClick={() => setTool('note')}>
            <NoteArt />
          </TrayTool>
          <TrayTool label={tool === 'highlighter' ? 'Highlighter' : 'Pen'} keyHint={tool === 'highlighter' ? '⇧P' : 'P'} active={penActive} onClick={() => setTool(penActive ? tool : 'brush')}>
            {tool === 'highlighter' ? <MarkerArt color={marker.color} /> : <PencilArt color={brush.color} />}
          </TrayTool>
          <TrayTool label="Eraser" keyHint="E" active={tool === 'eraser'} onClick={() => setTool('eraser')}>
            <EraserArt />
          </TrayTool>
          <TrayTool label="Shapes" keyHint="S" active={tool === 'shape'} onClick={() => setTool('shape')}>
            <ShapesArt />
          </TrayTool>
          <TrayTool label="Mind map, text and pictures" keyHint="M" active={tool === 'mindmap' || tool === 'text'} onClick={() => setTool(tool === 'mindmap' || tool === 'text' ? tool : 'mindmap')}>
            <MindArt />
          </TrayTool>
          <TemplatesButton onTemplate={onInsertTemplate} onSticker={onInsertSticker} className="tray-tool" button={<TemplatesArt />} />
        </div>
      </div>
    </div>
  );
}

/** A tool in the illustrated tray: lifts on hover and while in use. */
function TrayTool({
  label,
  keyHint,
  active,
  onClick,
  children,
  wide,
}: {
  label: string;
  keyHint?: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      className={`tray-tool${active ? ' active' : ''}${wide ? ' wide' : ''}`}
      aria-label={label}
      data-tip={label}
      data-tip-key={keyHint}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const QUICK: { tool: Tool; icon: React.ComponentType<{ size?: number | string }>; label: string; tip: string; key: string; more?: boolean }[] = [
  { tool: 'select', icon: MousePointer2, label: 'Select · click again for Hand', tip: 'Select', key: 'V', more: true },
  { tool: 'frame', icon: Frame, label: 'Frame', tip: 'Frame', key: 'F', more: true },
  { tool: 'connector', icon: Spline, label: 'Connector', tip: 'Connector', key: 'C', more: true },
];

/**
 * Toolbar tooltips: the name and key of whatever [data-tip] the pointer is over, in a dark bubble
 * above it (drawn outside the toolbar, so the tray's clipping doesn't cut it off).
 */
export function ToolTips({ scope }: { scope: React.RefObject<HTMLElement> }) {
  const [tip, setTip] = useState<{ text: string; key?: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const root = scope.current;
    if (!root) return;
    const over = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>('[data-tip]');
      if (!el || !root.contains(el)) return setTip(null);
      const r = el.getBoundingClientRect();
      setTip({ text: el.dataset.tip!, key: el.dataset.tipKey, x: r.left + r.width / 2, y: r.top });
    };
    const out = (e: PointerEvent) => {
      if (!(e.relatedTarget as Element | null)?.closest?.('[data-tip]')) setTip(null);
    };
    const down = () => setTip(null);
    root.addEventListener('pointerover', over);
    root.addEventListener('pointerout', out);
    root.addEventListener('pointerdown', down);
    return () => {
      root.removeEventListener('pointerover', over);
      root.removeEventListener('pointerout', out);
      root.removeEventListener('pointerdown', down);
    };
  }, [scope]);
  if (!tip) return null;
  return createPortal(
    <div className="tool-tip" role="tooltip" style={{ left: tip.x, top: tip.y }}>
      {tip.text}
      {tip.key && <kbd>{tip.key}</kbd>}
    </div>,
    document.body,
  );
}

export type NoteKind = 'paragraph' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'code' | 'quote' | 'bulleted' | 'numbered' | 'todo';
const NOTE_KINDS: { kind: NoteKind; label: string; icon?: React.ComponentType<{ size?: number | string }>; text?: string }[] = [
  { kind: 'paragraph', label: 'Text', icon: Type },
  { kind: 'h1', label: 'Heading 1', text: 'H1' },
  { kind: 'h2', label: 'Heading 2', text: 'H2' },
  { kind: 'h3', label: 'Heading 3', text: 'H3' },
  { kind: 'h4', label: 'Heading 4', text: 'H4' },
  { kind: 'h5', label: 'Heading 5', text: 'H5' },
  { kind: 'h6', label: 'Heading 6', text: 'H6' },
  { kind: 'code', label: 'Code block', icon: SquareCode },
  { kind: 'quote', label: 'Quote', icon: Quote },
  { kind: 'bulleted', label: 'Bulleted list', icon: List },
  { kind: 'numbered', label: 'Numbered list', icon: ListOrderedIcon },
  { kind: 'todo', label: 'To-do list', icon: SquareCheck },
];

/** Link: search the workspace's docs, or paste a web address. */
function LinkButton({ docId, onLink, className = 'quick-tool' }: { docId: string; onLink: (target: { docId: string } | { url: string }) => void; className?: string }) {
  const docs = useStore((s) => s.docs);
  const workspaceId = useStore((s) => s.docs[docId]?.workspaceId);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const query = q.trim();
  const url = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(query) && !/\s/.test(query) ? (/^https?:/i.test(query) ? query : `https://${query}`) : null;
  const matches = Object.values(docs)
    .filter((d) => d.workspaceId === workspaceId && !d.trashed && d.id !== docId && (!query || (d.title || 'Untitled').toLowerCase().includes(query.toLowerCase())))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 8);
  const items: ({ kind: 'url'; url: string } | { kind: 'doc'; id: string; title: string })[] = [
    ...(url ? [{ kind: 'url' as const, url }] : []),
    ...matches.map((d) => ({ kind: 'doc' as const, id: d.id, title: d.title || 'Untitled' })),
  ];
  const pick = (i: number, close: () => void) => {
    const it = items[i];
    if (!it) return;
    close();
    setQ('');
    onLink(it.kind === 'url' ? { url: it.url } : { docId: it.id });
  };
  return (
    <MenuButton label="Link a doc or a web page" tip="Link" className={className || undefined} button={<Link2 size={className ? 20 : 21} />} align="start">
      {(close) => (
        <div className="menu link-picker" onPointerDown={(e) => e.stopPropagation()}>
          <input
            className="input sm"
            autoFocus
            placeholder="Search docs or paste a link"
            aria-label="Search docs or paste a link"
            value={q}
            onChange={(e) => (setQ(e.target.value), setActive(0))}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (items.length) setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                pick(active, close);
              }
            }}
          />
          <div className="picker-list">
            {items.map((it, i) => (
              <MenuItem
                key={it.kind === 'url' ? 'url' : it.id}
                icon={it.kind === 'url' ? Globe : FileText}
                label={it.kind === 'url' ? `Link to ${it.url.replace(/^https?:\/\//, '')}` : it.title}
                active={i === active}
                onClick={() => pick(i, close)}
              />
            ))}
            {!items.length && <div className="nav-empty">{query ? 'No docs match' : 'No other docs yet'}</div>}
          </div>
        </div>
      )}
    </MenuButton>
  );
}

/** Drawing colours, in the menu's order (theme colours, so they suit light and dark boards). */
export const PEN_COLORS: string[] = PEN_COLORS_BASE;
/** A colour's name for screen readers. */
export const colorName = (c: string) => (c === 'transparent' ? 'no fill' : c === '#ffffff' ? 'white' : c.replace(/var\(--c-|\)/g, '').replace('ink', 'black'));

/** The six widths of each drawing tool. */
export const PEN_WIDTHS = { brush: [2, 4, 6, 8, 10, 12], highlighter: [10, 14, 18, 24, 30, 36] } as const;

/** Pen / highlighter, a six-step width slider and the colours. */
function PenMenu({
  tool,
  setTool,
  pen,
  setPen,
  brushColor,
  markerColor,
}: {
  tool: 'brush' | 'highlighter';
  setTool: (t: Tool) => void;
  pen: { color: string; width: number };
  setPen: (p: { color: string; width: number }) => void;
  brushColor: string;
  markerColor: string;
}) {
  const widths = PEN_WIDTHS[tool];
  // the step at or just below the current width
  const step = Math.max(0, widths.reduce((best, w, i) => (w <= pen.width ? i : best), 0));
  return (
    <div className="sub-toolbar pen-menu">
      <div className="pen-pick" role="radiogroup" aria-label="Drawing tool">
        <button role="radio" aria-checked={tool === 'brush'} aria-label="Pen" title="Pen (P)" className={`pen-art${tool === 'brush' ? ' active' : ''}`} onClick={() => setTool('brush')}>
          <PencilArt color={brushColor} />
        </button>
        <button role="radio" aria-checked={tool === 'highlighter'} aria-label="Highlighter" title="Highlighter (⇧P)" className={`pen-art${tool === 'highlighter' ? ' active' : ''}`} onClick={() => setTool('highlighter')}>
          <MarkerArt color={markerColor} />
        </button>
      </div>
      <span className="sep" />
      <div className="width-slider" role="radiogroup" aria-label="Width">
        <span className="width-track" />
        <span className="width-fill" style={{ width: `${(step / (widths.length - 1)) * 100}%` }} />
        {widths.map((w, i) => (
          <button
            key={w}
            role="radio"
            aria-checked={i === step}
            aria-label={`${w}px`}
            title={`${w}px`}
            className={`width-step${i < step ? ' before' : ''}${i === step ? ' current' : ''}`}
            onClick={() => setPen({ ...pen, width: w })}
          />
        ))}
      </div>
      <span className="sep" />
      <div className="pen-colors" role="radiogroup" aria-label="Colour">
        {PEN_COLORS.map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={pen.color === c}
            aria-label={colorName(c)}
            className={`pen-color${pen.color === c ? ' current' : ''}`}
            onClick={() => setPen({ ...pen, color: c })}
          >
            <span style={{ background: c }} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Letters of `a` found in order in `b` (longest common subsequence). */
function lcs(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return dp[a.length][b.length];
}

/**
 * How well a search matches a name: each search word against the name's words: whole or prefix
 * matches count most, a word with a typo or two (most letters in order, similar length) less.
 * 0 when any search word matches nothing. Words in `name` come before `extra` ones.
 */
function fuzzy(q: string, name: string, extra = ''): number {
  const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const nameWords = words(name);
  const extraWords = words(extra);
  let total = 0;
  for (const w of words(q)) {
    let best = 0;
    for (const [list, weight] of [
      [nameWords, 1],
      [extraWords, 0.6],
    ] as const)
      for (const x of list) {
        let s = 0;
        if (x === w) s = 120;
        else if (x.startsWith(w)) s = 100;
        else if (x.includes(w)) s = 70;
        else if (w.length >= 4 && Math.abs(x.length - w.length) <= 2) {
          const share = lcs(w, x) / Math.max(w.length, x.length);
          if (share >= 0.75) s = share * 60;
        }
        best = Math.max(best, s * weight);
      }
    if (!best) return 0;
    total += best;
  }
  return total;
}

type PanelItem = { kind: 'sticker'; id: string; name: string; draw: () => React.ReactNode; tab: string } | { kind: 'emoji'; id: string; name: string; tab: string } | { kind: 'template'; t: Template; name: string; tab: string };

/** Everything the panel offers, by tab: sticker sets first, then template categories. */
function panelItems(): { tabs: string[]; items: PanelItem[] } {
  const items: PanelItem[] = [];
  for (const set of STICKER_SETS)
    for (const s of set.id === 'paper' ? [...set.items, ...STICKERS] : set.items) items.push({ kind: 'sticker', id: s.id, name: s.name, draw: s.draw, tab: set.name });
  for (const e of EMOJI_STICKERS) items.push({ kind: 'emoji', id: `emoji:${e}`, name: e, tab: 'Emoji' });
  for (const c of TEMPLATE_CATEGORIES) for (const t of TEMPLATES.filter((x) => x.category === c)) items.push({ kind: 'template', t, name: `${t.name} ${t.keywords}`, tab: c });
  return { tabs: [...STICKER_SETS.map((s) => s.name), 'Emoji', ...TEMPLATE_CATEGORIES], items };
}

/** Templates and stickers: search, category tabs, and a grid of cards (above the toolbar). */
function TemplatesButton({
  onTemplate,
  onSticker,
  button,
  className,
}: {
  onTemplate: (t: Template) => void;
  onSticker: (s: string) => void;
  button?: React.ReactNode;
  className?: string;
}) {
  const { tabs, items } = useMemo(panelItems, []);
  const [tab, setTab] = useState(tabs[0]);
  const [q, setQ] = useState('');
  const query = q.trim();
  const shown = query
    ? items
        .map((it) => ({ it, score: it.kind === 'template' ? fuzzy(query, it.t.name, `${it.t.keywords} ${it.tab}`) : fuzzy(query, it.name, it.tab) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.it)
    : items.filter((it) => it.tab === tab);
  return (
    <MenuButton
      label="Templates and stickers"
      tip="Templates and stickers"
      className={className}
      button={button ?? <LayoutTemplate size={20} />}
      align="end"
      popoverClassName="templates-popover"
    >
      {(close) => (
        <div className="templates-panel" onPointerDown={(e) => e.stopPropagation()}>
          <input
            className="templates-search"
            placeholder="Search file or anything..."
            aria-label="Search templates and stickers"
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onMouseDown={(e) => e.stopPropagation()}
          />
          {!query && (
            <div className="templates-tabs" role="tablist">
              {tabs.map((name) => (
                <button key={name} role="tab" aria-selected={tab === name} className={tab === name ? 'active' : ''} onClick={() => setTab(name)}>
                  {name}
                </button>
              ))}
            </div>
          )}
          <div className={`templates-grid${shown.some((it) => it.kind === 'template') ? ' boards' : ''}`}>
            {shown.map((it) =>
              it.kind === 'template' ? (
                <button key={it.t.id} className="template-card" title={it.t.name} aria-label={it.t.name} onClick={() => (onTemplate(it.t), close())}>
                  <TemplatePreview t={it.t} />
                </button>
              ) : (
                <button key={it.id} className="sticker-card" title={it.name} aria-label={it.name} onClick={() => (onSticker(it.id), close())}>
                  {it.kind === 'emoji' ? (
                    <span className="sticker-card-emoji">{it.name}</span>
                  ) : (
                    <svg viewBox="-4 -4 108 108" width="78" height="78">
                      {it.draw()}
                    </svg>
                  )}
                </button>
              ),
            )}
          </div>
          {!shown.length && <div className="templates-empty">Nothing matches “{query}”</div>}
        </div>
      )}
    </MenuButton>
  );
}

/** A board thumbnail of a template: its elements drawn simply, on a dark card. */
function TemplatePreview({ t }: { t: Template }) {
  const els = useMemo(() => t.build(), [t]);
  const byId = new Map(els.map((e) => [e.id, e]));
  const boxes = els.filter((e) => e.type !== 'connector' && e.type !== 'group');
  const b = boundsOf(boxes.map((e) => (e.type === 'mindmap' ? { x: e.x - 40, y: e.y - 160, w: 520, h: 360 } : e)));
  if (!b) return <span className="template-preview" />;
  const pad = Math.max(b.w, b.h) * 0.06;
  const center = (e: SurfaceElement): [number, number] => [e.x + e.w / 2, e.y + e.h / 2];
  return (
    <svg className="template-preview" viewBox={`${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}`} preserveAspectRatio="xMidYMid meet">
      {els.map((e) => {
        if (e.type === 'connector') {
          const s = e.source.id ? byId.get(e.source.id) : undefined;
          const d = e.target.id ? byId.get(e.target.id) : undefined;
          if (!s || !d) return null;
          const [x1, y1] = center(s);
          const [x2, y2] = center(d);
          const path = e.mode === 'elbow' ? `M${x1},${y1} H${(x1 + x2) / 2} V${y2} H${x2}` : e.mode === 'curve' ? `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}` : `M${x1},${y1} L${x2},${y2}`;
          return <path key={e.id} d={path} fill="none" stroke={e.stroke === 'var(--c-ink)' ? '#d5d8dd' : e.stroke} strokeWidth={Math.max(3, b.w / 260)} />;
        }
        if (e.type === 'mindmap') {
          const w = 4;
          return (
            <g key={e.id} fill="none" strokeWidth={w * 2}>
              <rect x={e.x} y={e.y - 20} width="120" height="50" rx="12" fill="#fff" />
              {[-120, 0, 120].map((dy, i) => (
                <g key={dy} stroke={['#7b55d6', '#cc3f86', '#f0a63a'][i]}>
                  <path d={`M${e.x + 120} ${e.y + 5} C ${e.x + 200} ${e.y + 5}, ${e.x + 200} ${e.y + 5 + dy}, ${e.x + 280} ${e.y + 5 + dy}`} />
                  <rect x={e.x + 280} y={e.y - 15 + dy} width="110" height="40" rx="10" />
                </g>
              ))}
            </g>
          );
        }
        if (e.type === 'text') return <rect key={e.id} x={e.x} y={e.y + e.h * 0.3} width={e.w} height={e.h * 0.4} rx={e.h * 0.2} fill={e.color === 'var(--c-ink)' ? '#e8eaee' : e.color} />;
        if (e.type === 'frame') return <rect key={e.id} x={e.x} y={e.y} width={e.w} height={e.h} rx="12" fill={e.background === 'var(--frame-bg)' ? '#2a2d33' : e.background} />;
        if (e.type === 'note') return <rect key={e.id} x={e.x} y={e.y} width={e.w} height={e.h} rx="10" fill={e.background} />;
        if (e.type !== 'shape') return null;
        const fill = e.fill === 'transparent' ? 'none' : e.fill;
        const stroke = e.fill === 'transparent' ? e.stroke : 'none';
        const sw = e.fill === 'transparent' ? Math.max(4, e.strokeWidth * 2) : 0;
        const rot = e.rotate ? `rotate(${e.rotate} ${e.x + e.w / 2} ${e.y + e.h / 2})` : undefined;
        if (e.shape === 'ellipse') return <ellipse key={e.id} cx={e.x + e.w / 2} cy={e.y + e.h / 2} rx={e.w / 2} ry={e.h / 2} fill={fill} stroke={stroke} strokeWidth={sw} />;
        if (e.shape === 'diamond' || e.shape === 'triangle') {
          const pts = e.shape === 'diamond' ? `${e.x + e.w / 2},${e.y} ${e.x + e.w},${e.y + e.h / 2} ${e.x + e.w / 2},${e.y + e.h} ${e.x},${e.y + e.h / 2}` : `${e.x + e.w / 2},${e.y} ${e.x + e.w},${e.y + e.h} ${e.x},${e.y + e.h}`;
          return <polygon key={e.id} points={pts} fill={fill} stroke={stroke} strokeWidth={sw} transform={rot} />;
        }
        return <rect key={e.id} x={e.x} y={e.y} width={e.w} height={e.h} rx={e.shape === 'rounded' ? Math.min(e.w, e.h) * 0.16 : 2} fill={fill} stroke={stroke} strokeWidth={sw} transform={rot} />;
      })}
    </svg>
  );
}

export function ZoomBar({
  zoom,
  onZoom,
  onReset,
  onFit,
  onPresent,
  frameOrder,
  onExport,
  canExportSelection,
  hasFrames,
  exporting,
}: {
  zoom: number;
  onZoom: (f: number) => void;
  onReset: () => void;
  onFit: () => void;
  onPresent?: () => void;
  frameOrder?: React.ReactNode;
  onExport: (kind: ExportKind) => void;
  canExportSelection: boolean;
  hasFrames: boolean;
  exporting: boolean;
}) {
  return (
    <div className="edgeless-ui zoom-bar">
      <MenuButton title={exporting ? 'Exporting…' : 'Export'} button={<Download size={16} />} align="end">
        {(close) => (
          <div className="menu">
            <div className="menu-title">Export</div>
            <MenuItem icon={ImageIcon} label="PNG: whole board" onClick={() => (close(), onExport('png-board'))} />
            {canExportSelection && <MenuItem icon={ImageIcon} label="PNG: selection" onClick={() => (close(), onExport('png-selection'))} />}
            <MenuItem icon={FileDown} label="PDF: whole board" onClick={() => (close(), onExport('pdf-board'))} />
            {hasFrames && <MenuItem icon={FileDown} label="PDF: a page per frame" onClick={() => (close(), onExport('pdf-frames'))} />}
          </div>
        )}
      </MenuButton>
      {frameOrder}
      {onPresent && (
        <button title="Present frames" onClick={onPresent}>
          <Presentation size={16} />
        </button>
      )}
      <button title="Fit to screen (⇧1)" onClick={onFit}>
        <Maximize size={16} />
      </button>
      <button title="Zoom out (⌘-)" onClick={() => onZoom(1 / 1.2)}>
        <Minus size={16} />
      </button>
      <button className="zoom-label" title="Reset to 100% (⌘0)" onClick={onReset}>
        {Math.round(zoom * 100)}%
      </button>
      <button title="Zoom in (⌘+)" onClick={() => onZoom(1.2)}>
        <Plus size={16} />
      </button>
    </div>
  );
}

function Swatches({ colors, value, onPick }: { colors: string[]; value?: string; onPick: (c: string) => void }) {
  return (
    <div className="swatch-grid">
      {colors.map((c) => (
        <button key={c} className={value === c ? 'active' : ''} onClick={() => onPick(c)} title={c.replace(/var\(--[a-z]-?|\)/g, '')}>
          <span className={`swatch${c === 'transparent' ? ' none' : ''}`} style={{ background: c }} />
        </button>
      ))}
    </div>
  );
}

/** A colour as a hex value for the colour input (theme colours are read from the page). */
function toHex(c: string | undefined): string {
  if (!c) return '#000000';
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  const probe = document.createElement('span');
  probe.style.color = c;
  document.body.appendChild(probe);
  const rgb = getComputedStyle(probe).color.match(/\d+/g)?.map(Number) ?? [0, 0, 0];
  probe.remove();
  return `#${rgb
    .slice(0, 3)
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('')}`;
}

export function ColorButton({ label, value, colors, onPick, ring }: { label: string; value?: string; colors: string[]; onPick: (c: string) => void; ring?: boolean }) {
  const recent = useStore((s) => s.settings.customColors ?? []);
  const remember = (c: string) => useStore.getState().setSettings({ customColors: [c, ...recent.filter((x) => x !== c)].slice(0, 8) });
  return (
    <MenuButton
      title={label}
      className="tb-btn"
      button={<span className={`swatch${ring ? ' ring' : ''}${value === 'transparent' ? ' none' : ''}`} style={ring ? { borderColor: value } : { background: value }} />}
    >
      {(close) => (
        <div className="menu color-menu">
          <div className="menu-title">{label}</div>
          <Swatches
            colors={colors}
            value={value}
            onPick={(c) => {
              onPick(c);
              close();
            }}
          />
          <div className="menu-title">Custom</div>
          <div className="custom-colors">
            <label className="custom-color-pick" title="Pick any colour">
              <input
                type="color"
                defaultValue={toHex(value)}
                aria-label={`${label}: custom colour`}
                onChange={(e) => onPick(e.target.value)}
                onBlur={(e) => remember(e.target.value)}
              />
              <span>＋</span>
            </label>
            {recent.map((c) => (
              <button key={c} className={value === c ? 'active' : ''} title={c} onClick={() => (onPick(c), remember(c), close())}>
                <span className="swatch" style={{ background: c }} />
              </button>
            ))}
          </div>
        </div>
      )}
    </MenuButton>
  );
}

const WEIGHTS: [number, string][] = [
  [300, 'Light'],
  [400, 'Regular'],
  [500, 'Medium'],
  [600, 'Semibold'],
  [700, 'Bold'],
  [800, 'Heavy'],
];
const ALIGNS: { a: TextAlign; icon: React.ComponentType<{ size?: number | string }>; label: string }[] = [
  { a: 'left', icon: AlignLeft, label: 'Left' },
  { a: 'center', icon: AlignCenter, label: 'Centre' },
  { a: 'right', icon: AlignRight, label: 'Right' },
];

/** Font, weight, italic and alignment (shared by text and the text in shapes). */
function TextStyleControls({ el, patchAll, defaultAlign }: { el: ShapeElement | TextElement; patchAll: (p: Record<string, unknown>) => void; defaultAlign: TextAlign }) {
  const font = el.font ?? 'sans';
  const weight = el.weight ?? ((el as { bold?: boolean }).bold ? 700 : 400);
  const align = el.align ?? defaultAlign;
  return (
    <>
      <MenuButton title="Font" className="tb-btn text" button={<span className="font-label">{FONT_LABELS[font]}</span>}>
        {(close) => (
          <div className="menu">
            {CANVAS_FONTS.map((f) => (
              <MenuItem key={f} label={<span style={textCss({ font: f })}>{FONT_LABELS[f]}</span>} checked={font === f} onClick={() => (patchAll({ font: f === 'sans' ? undefined : f }), close())} />
            ))}
          </div>
        )}
      </MenuButton>
      <MenuButton title="Weight" className="tb-btn text" button={<span style={{ fontWeight: weight }}>{WEIGHTS.find((w) => w[0] === weight)?.[1] ?? weight}</span>}>
        {(close) => (
          <div className="menu">
            {WEIGHTS.map(([w, name]) => (
              <MenuItem key={w} label={<span style={{ fontWeight: w }}>{name}</span>} checked={weight === w} onClick={() => (patchAll({ weight: w === 400 ? undefined : w, bold: undefined }), close())} />
            ))}
          </div>
        )}
      </MenuButton>
      <button className={`tb-btn${el.italic ? ' active' : ''}`} title="Italic" aria-pressed={!!el.italic} onClick={() => patchAll({ italic: el.italic ? undefined : true })}>
        <Italic size={16} />
      </button>
      <div className="tb-segmented" role="radiogroup" aria-label="Alignment">
        {ALIGNS.map((x) => (
          <button
            key={x.a}
            role="radio"
            aria-checked={align === x.a}
            className={`tb-btn${align === x.a ? ' active' : ''}`}
            title={x.label}
            onClick={() => patchAll({ align: x.a === defaultAlign ? undefined : x.a })}
          >
            <x.icon size={15} />
          </button>
        ))}
      </div>
    </>
  );
}

const CONNECTOR_MODES: { mode: ConnectorMode; label: string; icon: React.ComponentType<{ size?: number | string }> }[] = [
  { mode: 'straight', label: 'Straight', icon: MoveUpRight },
  { mode: 'curve', label: 'Curved', icon: Spline },
  { mode: 'elbow', label: 'Elbowed', icon: CornerDownRight },
];

/** A small picture of an end style, pointing right. */
function CapIcon({ cap, flip }: { cap: ConnectorCap; flip?: boolean }) {
  const t = flip ? 'scale(-1,1) translate(-24,0)' : undefined;
  return (
    <svg width="24" height="16" viewBox="0 0 24 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <g transform={t}>
        <path d={cap === 'none' ? 'M3 8 H21' : 'M3 8 H17'} />
        {cap === 'arrow' && <path d="M15 4 L21 8 L15 12" />}
        {cap === 'triangle' && <path d="M15 4 L21 8 L15 12 Z" fill="currentColor" />}
        {cap === 'circle' && <circle cx="18" cy="8" r="3" fill="currentColor" />}
        {cap === 'diamond' && <path d="M14 8 L17.5 4.5 L21 8 L17.5 11.5 Z" fill="currentColor" />}
      </g>
    </svg>
  );
}

function ConnectorControls({
  first,
  patchAll,
  onLabel,
  single,
}: {
  first: ConnectorElement;
  patchAll: (p: Record<string, unknown>) => void;
  onLabel: () => void;
  single: boolean;
}) {
  const mode = connectorMode(first);
  const [startCap, endCap] = connectorCaps(first);
  const capMenu = (which: 'startStyle' | 'endStyle', value: ConnectorCap) => (
    <MenuButton title={which === 'startStyle' ? 'Start' : 'End'} className="tb-btn" button={<CapIcon cap={value} flip={which === 'startStyle'} />}>
      {(close) => (
        <div className="menu cap-menu">
          <div className="menu-title">{which === 'startStyle' ? 'Start' : 'End'}</div>
          {CONNECTOR_CAPS.map((c) => (
            <button key={c} className={`cap-option${value === c ? ' active' : ''}`} title={c} aria-label={c} onClick={() => (patchAll({ [which]: c }), close())}>
              <CapIcon cap={c} flip={which === 'startStyle'} />
            </button>
          ))}
        </div>
      )}
    </MenuButton>
  );
  return (
    <>
      <div className="tb-segmented" role="radiogroup" aria-label="Line">
        {CONNECTOR_MODES.map((m) => (
          <button key={m.mode} role="radio" aria-checked={mode === m.mode} className={`tb-btn${mode === m.mode ? ' active' : ''}`} title={m.label} onClick={() => patchAll({ mode: m.mode })}>
            <m.icon size={16} />
          </button>
        ))}
      </div>
      {capMenu('startStyle', startCap)}
      <button className="tb-btn" title="Swap ends" aria-label="Swap ends" onClick={() => patchAll({ startStyle: endCap, endStyle: startCap })}>
        <ArrowLeftRight size={16} />
      </button>
      {capMenu('endStyle', endCap)}
      <ColorButton label="Color" value={first.stroke} colors={INK} onPick={(c) => patchAll({ stroke: c })} />
      <LineStyleButton value={first.lineStyle} width={first.strokeWidth} widths={[1, 2, 3, 4, 6]} onStyle={(s) => patchAll({ lineStyle: s })} onWidth={(w) => patchAll({ strokeWidth: w })} />
      {single && (
        <button className="tb-btn" title="Label (double-click the line)" aria-label="Label" onClick={onLabel}>
          <Type size={16} />
        </button>
      )}
    </>
  );
}

/** Line style and width in one menu. */
export function LineStyleButton({
  value,
  width,
  widths,
  onStyle,
  onWidth,
}: {
  value?: LineStyle;
  width: number;
  widths: number[];
  onStyle: (s: LineStyle | undefined) => void;
  onWidth: (w: number) => void;
}) {
  const styles: { s: LineStyle; label: string; dash?: string }[] = [
    { s: 'solid', label: 'Solid' },
    { s: 'dash', label: 'Dashed', dash: '5 4' },
    { s: 'dot', label: 'Dotted', dash: '0 4' },
  ];
  const current = value ?? 'solid';
  return (
    <MenuButton
      title="Line"
      className="tb-btn"
      button={
        <svg width="20" height="16" viewBox="0 0 20 16">
          <line x1="2" y1="8" x2="18" y2="8" stroke="currentColor" strokeWidth={Math.min(4, Math.max(1.5, width))} strokeLinecap="round" strokeDasharray={styles.find((x) => x.s === current)?.dash} />
        </svg>
      }
    >
      {(close) => (
        <div className="menu line-menu">
          <div className="menu-title">Style</div>
          <div className="line-row">
            {styles.map((x) => (
              <button key={x.s} className={`line-option${current === x.s ? ' active' : ''}`} title={x.label} aria-label={x.label} onClick={() => (onStyle(x.s === 'solid' ? undefined : x.s), close())}>
                <svg width="36" height="12" viewBox="0 0 36 12">
                  <line x1="3" y1="6" x2="33" y2="6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray={x.dash} />
                </svg>
              </button>
            ))}
          </div>
          <div className="menu-title">Width</div>
          <div className="line-row">
            {widths.map((w) => (
              <button key={w} className={`line-option${width === w ? ' active' : ''}`} title={`${w}px`} onClick={() => (onWidth(w), close())}>
                <span className="width-dot" style={{ height: Math.max(1, Math.min(w, 10)) }} />
              </button>
            ))}
          </div>
        </div>
      )}
    </MenuButton>
  );
}

const LAYOUTS: { layout: MindmapElement['layout']; label: string; icon: React.ComponentType<{ size?: number | string }> }[] = [
  { layout: 'right', label: 'Grow right', icon: ArrowRightFromLine },
  { layout: 'balance', label: 'Both sides', icon: ArrowLeftRight },
  { layout: 'left', label: 'Grow left', icon: ArrowLeftFromLine },
];

/** A mind map's style (1–4) and which way it grows. */
function MindmapControls({ map, patchAll }: { map: MindmapElement; patchAll: (p: Record<string, unknown>) => void }) {
  return (
    <>
      <div className="tb-segmented" role="radiogroup" aria-label="Style">
        {MINDMAP_STYLES.map((s) => (
          <button key={s} role="radio" aria-checked={map.style === s} className={`tb-btn mind-style-pick${map.style === s ? ' active' : ''}`} title={`Style ${s}`} onClick={() => patchAll({ style: s })}>
            <svg width="22" height="16" viewBox="0 0 22 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              {s === 1 && <rect x="1" y="5" width="8" height="6" rx="3" fill="currentColor" />}
              {s === 2 && <path d="M1 11 H9" />}
              {s === 3 && <rect x="1" y="5" width="8" height="6" rx="1" />}
              {s === 4 && <rect x="1" y="5" width="8" height="6" rx="3" opacity="0.5" fill="currentColor" stroke="none" />}
              <path d={s === 3 ? 'M9 8 H13 V3 H16 M13 8 V13 H16' : 'M9 8 C13 8 12 3 16 3 M9 8 C13 8 12 13 16 13'} />
              <path d="M16 3 H21 M16 13 H21" />
            </svg>
          </button>
        ))}
      </div>
      <div className="tb-segmented" role="radiogroup" aria-label="Layout">
        {LAYOUTS.map((l) => (
          <button key={l.layout} role="radio" aria-checked={map.layout === l.layout} className={`tb-btn${map.layout === l.layout ? ' active' : ''}`} title={l.label} onClick={() => patchAll({ layout: l.layout })}>
            <l.icon size={16} />
          </button>
        ))}
      </div>
      {hasHandLayout(map.root) && (
        <button className="tb-btn text" title="Put topics back where the layout places them, at their own size" onClick={() => patchAll({ root: tidyMindmap(map.root) })}>
          <LayoutGrid size={16} /> Tidy up
        </button>
      )}
    </>
  );
}

/** The frames in presentation order: reorder them, jump to one, and presentation settings. */
export function FrameOrderButton({
  frames,
  current,
  onJump,
  onMove,
  black,
  hideBar,
  onFullscreen,
}: {
  frames: FrameElement[];
  current: number | null;
  onJump: (i: number) => void;
  onMove: (id: string, delta: -1 | 1) => void;
  black: boolean;
  hideBar: boolean;
  onFullscreen?: () => void;
}) {
  const set = useStore.getState().setSettings;
  return (
    <MenuButton title="Frames and presentation settings" className={current === null ? undefined : 'btn sm'} button={<ListOrdered size={16} />} align="end">
      {(close) => (
        <div className="menu frame-order" onPointerDown={(e) => e.stopPropagation()}>
          <div className="menu-title">Presentation order</div>
          <div className="frame-order-list">
            {frames.map((f, i) => (
              <div key={f.id} className={`frame-order-row${current === i ? ' current' : ''}`}>
                <button className="frame-order-name" onClick={() => (onJump(i), close())}>
                  <span className="frame-order-n">{i + 1}</span>
                  <span className="truncate">{f.title || 'Frame'}</span>
                </button>
                <button className="icon-btn sm" title="Earlier" aria-label={`Move ${f.title} earlier`} disabled={i === 0} onClick={() => onMove(f.id, -1)}>
                  <ArrowUp size={14} />
                </button>
                <button className="icon-btn sm" title="Later" aria-label={`Move ${f.title} later`} disabled={i === frames.length - 1} onClick={() => onMove(f.id, 1)}>
                  <ArrowDown size={14} />
                </button>
              </div>
            ))}
          </div>
          <div className="menu-divider" />
          <MenuItem label="Black background" checked={black} onClick={() => set({ presentBlack: !black || undefined })} />
          <MenuItem label="Hide the slide bar until hovered" checked={hideBar} onClick={() => set({ presentHideBar: !hideBar || undefined })} />
          {onFullscreen && <MenuItem icon={Maximize} label="Full screen" onClick={() => (onFullscreen(), close())} />}
        </div>
      )}
    </MenuButton>
  );
}

const SHADOW_LABEL: Record<NoteShadow, string> = { none: 'None', box: 'Box', float: 'Float', paper: 'Paper', sticker: 'Sticker' };

/** A note's shadow, border and corners. */
function NoteStyleControls({ note, patchAll }: { note: NoteElement; patchAll: (p: Record<string, unknown>) => void }) {
  const border = note.border ?? 'none';
  const radius = note.radius ?? 10;
  return (
    <MenuButton title="Note style" className="tb-btn" button={<PanelTop size={16} />}>
      {(close) => (
        <div className="menu note-style-menu">
          <div className="menu-title">Shadow</div>
          <div className="note-style-grid">
            {NOTE_SHADOWS.map((s) => (
              <button
                key={s}
                className={`note-style-option${(note.shadow ?? 'float') === s ? ' active' : ''}`}
                onClick={() => patchAll({ shadow: s === 'float' ? undefined : s })}
              >
                <span className={`note-style-sample note-shadow-${s}`} />
                {SHADOW_LABEL[s]}
              </button>
            ))}
          </div>
          <div className="menu-title">Border</div>
          <div className="line-row">
            {(['none', 'solid', 'dash', 'dot'] as const).map((b) => (
              <button key={b} className={`line-option${border === b ? ' active' : ''}`} title={b} aria-label={`Border: ${b}`} onClick={() => patchAll({ border: b === 'none' ? undefined : b })}>
                {b === 'none' ? (
                  <span className="muted">None</span>
                ) : (
                  <svg width="36" height="12" viewBox="0 0 36 12">
                    <line x1="3" y1="6" x2="33" y2="6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray={b === 'dash' ? '5 4' : b === 'dot' ? '0 4' : undefined} />
                  </svg>
                )}
              </button>
            ))}
          </div>
          <div className="menu-title">Corners</div>
          <div className="line-row">
            {[0, 4, 10, 16, 24, 32].map((r) => (
              <button key={r} className={`line-option${radius === r ? ' active' : ''}`} title={`${r}px`} onClick={() => (patchAll({ radius: r === 10 ? undefined : r }), close())}>
                <span className="corner-sample" style={{ borderTopLeftRadius: Math.min(r, 14) }} />
              </button>
            ))}
          </div>
        </div>
      )}
    </MenuButton>
  );
}

/** Where an in-page note sits in page mode, with buttons to move it earlier / later there (z-order is separate). */
function PageSectionButtons({ docId, noteId }: { docId: string; noteId: string }) {
  const order = useStore((s) => {
    const d = s.docs[docId];
    return d ? pageNotes(d).map((n) => n.id).join(',') : '';
  }).split(',');
  const i = order.indexOf(noteId);
  if (i < 0 || order.length < 2) return null;
  const move = (delta: -1 | 1) => elementOps(docId).movePageSection(noteId, delta);
  return (
    <>
      <span className="tb-label" title="Position of this note in page mode">
        Section {i + 1}/{order.length}
      </span>
      <button className="tb-btn" title="Earlier in page" aria-label="Move earlier in page" disabled={i === 0} onClick={() => move(-1)}>
        <ArrowUp size={16} />
      </button>
      <button className="tb-btn" title="Later in page" aria-label="Move later in page" disabled={i === order.length - 1} onClick={() => move(1)}>
        <ArrowDown size={16} />
      </button>
    </>
  );
}

export function ElementToolbar({
  docId,
  selected,
  anchor,
  onDelete,
  onDuplicate,
  onRename,
  onFramePreset,
  onRenameGroup,
  onArrange,
  locked,
  onLock,
  onGroup,
  onUngroup,
  onLabel,
  onSlice,
  slicing,
}: {
  docId: string;
  selected: SurfaceElement[];
  anchor: { left: number; top: number; width: number; height: number };
  onDelete: () => void;
  onDuplicate: () => void;
  onRename: (f: FrameElement) => void;
  onRenameGroup: (g: GroupElement) => void;
  onFramePreset: (p: keyof typeof FRAME_PRESETS) => void;
  onArrange: (how: Alignment | 'distribute-x' | 'distribute-y' | 'tidy') => void;
  locked: boolean;
  onLock: (locked: boolean) => void;
  onGroup: () => void;
  onUngroup: () => void;
  onLabel: () => void;
  onSlice: (noteId: string) => void;
  slicing: string | null;
}) {
  const movable = selected.filter((s) => s.type !== 'connector' && !s.locked);
  const ops = elementOps(docId);
  const ids = selected.map((s) => s.id);
  const types = new Set(selected.map((s) => s.type));
  const only = types.size === 1 ? selected[0].type : null;
  const first = selected[0];
  const patchAll = (patch: Record<string, unknown>) =>
    useStore.getState().updateDoc(docId, (d) => {
      for (const el of d.elements) if (ids.includes(el.id)) Object.assign(el, patch);
    });

  const top = anchor.top - 52 < 8 ? anchor.top + anchor.height + 12 : anchor.top - 52;
  const left = Math.max(8, anchor.left + anchor.width / 2);

  if (locked)
    return (
      <div className="edgeless-ui element-toolbar" style={{ top, left }} onPointerDown={(e) => e.stopPropagation()}>
        <button className="tb-btn text" title="Unlock" onClick={() => onLock(false)}>
          <Unlock size={16} /> Unlock
        </button>
        <button className="tb-btn" title="Duplicate (⌘D)" onClick={onDuplicate}>
          <Copy size={16} />
        </button>
      </div>
    );

  return (
    <div className="edgeless-ui element-toolbar" style={{ top, left }} onPointerDown={(e) => e.stopPropagation()}>
      {only === 'group' && (
        <>
          <button className="tb-btn" title="Rename group" onClick={() => onRenameGroup(first as GroupElement)}>
            <Pencil size={16} />
          </button>
          <button className="tb-btn text" title="Ungroup (⌘⇧G)" onClick={onUngroup}>
            <Ungroup size={16} /> Ungroup
          </button>
        </>
      )}
      {selected.length > 1 && (
        <button className="tb-btn" title="Group (⌘G)" aria-label="Group" onClick={onGroup}>
          <GroupIcon size={16} />
        </button>
      )}
      {only === 'shape' && (
        <>
          <MenuButton title="Shape" className="tb-btn" button={<Shapes size={16} />}>
            {(close) => (
              <div className="menu row">
                {SHAPES.map((s) => (
                  <button
                    key={s.kind}
                    className="icon-btn"
                    title={s.label}
                    onClick={() => {
                      patchAll({ shape: s.kind });
                      close();
                    }}
                  >
                    <s.icon size={18} />
                  </button>
                ))}
              </div>
            )}
          </MenuButton>
          <ColorButton label="Fill" value={(first as ShapeElement).fill} colors={FILLS} onPick={(c) => patchAll({ fill: c })} />
          <ColorButton label="Border" ring value={(first as ShapeElement).stroke} colors={['transparent', ...INK]} onPick={(c) => patchAll({ stroke: c })} />
          <LineStyleButton
            value={(first as ShapeElement).strokeStyle}
            width={(first as ShapeElement).strokeWidth}
            widths={[0, 1, 2, 4, 6, 10]}
            onStyle={(s) => patchAll({ strokeStyle: s })}
            onWidth={(w) => patchAll({ strokeWidth: w })}
          />
          <button
            className={`tb-btn${(first as ShapeElement).sketch ? ' active' : ''}`}
            title="Hand-drawn"
            aria-pressed={!!(first as ShapeElement).sketch}
            onClick={() => patchAll({ sketch: (first as ShapeElement).sketch ? undefined : true })}
          >
            <PenTool size={16} />
          </button>
          <button
            className={`tb-btn${(first as ShapeElement).shadow ? ' active' : ''}`}
            title="Shadow"
            aria-pressed={!!(first as ShapeElement).shadow}
            onClick={() => patchAll({ shadow: (first as ShapeElement).shadow ? undefined : true })}
          >
            <SquareDashedBottom size={16} />
          </button>
          <MenuButton title="Text" className="tb-btn" button={<Type size={16} />}>
            {() => (
              <div className="menu text-style-menu">
                <div className="menu-title">Text</div>
                {!(first as ShapeElement).text.trim() && <div className="text-style-hint">No text yet: double-click the shape to type, then style it here.</div>}
                <div className="text-style-row">
                  <ColorButton label="Text color" value={(first as ShapeElement).textColor} colors={INK} onPick={(c) => patchAll({ textColor: c })} />
                  <select className="tb-select" value={(first as ShapeElement).fontSize} onChange={(e) => patchAll({ fontSize: Number(e.target.value) })} title="Font size">
                    {[12, 14, 18, 24, 32, 48].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <TextStyleControls el={first as ShapeElement} patchAll={patchAll} defaultAlign="center" />
                </div>
              </div>
            )}
          </MenuButton>
        </>
      )}
      {only === 'text' && (
        <>
          <ColorButton label="Color" value={'color' in first ? first.color : undefined} colors={INK} onPick={(c) => patchAll({ color: c })} />
          <select className="tb-select" value={'fontSize' in first ? first.fontSize : 24} onChange={(e) => patchAll({ fontSize: Number(e.target.value) })} title="Font size">
            {[14, 18, 24, 32, 48, 64, 96].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <TextStyleControls el={first as TextElement} patchAll={patchAll} defaultAlign="left" />
        </>
      )}
      {only === 'brush' && (
        <>
          <ColorButton label="Color" value={'color' in first ? first.color : undefined} colors={INK} onPick={(c) => patchAll({ color: c })} />
          <select className="tb-select" value={(first as { width: number }).width} onChange={(e) => patchAll({ width: Number(e.target.value) })}>
            {[2, 4, 8, 14].map((w) => (
              <option key={w} value={w}>
                {w}px
              </option>
            ))}
          </select>
        </>
      )}
      {only === 'connector' && (
        <ConnectorControls first={first as ConnectorElement} patchAll={patchAll} onLabel={onLabel} single={selected.length === 1} />
      )}
      {only === 'mindmap' && <MindmapControls map={first as MindmapElement} patchAll={patchAll} />}
      {only === 'note' && (
        <>
          <ColorButton label="Background" value={'background' in first ? first.background : undefined} colors={NOTE_BG} onPick={(c) => patchAll({ background: c })} />
          <button
            className={`tb-btn text${'inPage' in first && first.inPage ? ' active' : ''}`}
            title="Show this note in page mode"
            onClick={() => patchAll({ inPage: !('inPage' in first && first.inPage) })}
          >
            <FileText size={16} /> {'inPage' in first && first.inPage ? 'In page' : 'Canvas only'}
          </button>
          <NoteStyleControls note={first as NoteElement} patchAll={patchAll} />
          {selected.length === 1 && (first as NoteElement).blocks.length > 1 && (
            <button
              className={`tb-btn${slicing === first.id ? ' active' : ''}`}
              title="Split the note (pick where)"
              aria-pressed={slicing === first.id}
              onClick={() => onSlice(first.id)}
            >
              <Scissors size={16} />
            </button>
          )}
          {selected.length === 1 && 'inPage' in first && first.inPage && <PageSectionButtons docId={docId} noteId={first.id} />}
        </>
      )}
      {only === 'frame' && (
        <>
          <button className="tb-btn" title="Rename (double-click the title)" onClick={() => onRename(first as FrameElement)}>
            <Pencil size={16} />
          </button>
          <MenuButton title="Size" className="tb-btn text" button={<span>Size</span>}>
            {(close) => (
              <div className="menu">
                {(Object.keys(FRAME_PRESETS) as (keyof typeof FRAME_PRESETS)[]).map((p) => (
                  <MenuItem key={p} label={p} onClick={() => (onFramePreset(p), close())} />
                ))}
              </div>
            )}
          </MenuButton>
          <ColorButton label="Background" value={(first as FrameElement).background} colors={['var(--frame-bg)', ...FILLS.slice(1)]} onPick={(c) => patchAll({ background: c })} />
        </>
      )}
      {only && only !== 'connector' && <span className="sep" />}
      {movable.length > 1 && (
        <MenuButton title="Align and arrange" className="tb-btn" button={<AlignStartVertical size={16} />}>
          {(close) => (
            <div className="menu align-menu">
              <div className="menu-title">Align</div>
              <div className="align-grid">
                {ALIGN.map((a) => (
                  <button key={a.how} className="icon-btn" title={a.label} aria-label={a.label} onClick={() => (onArrange(a.how), close())}>
                    <a.icon size={17} />
                  </button>
                ))}
              </div>
              <MenuItem
                icon={AlignHorizontalSpaceAround}
                label="Distribute horizontally"
                onClick={() => (onArrange('distribute-x'), close())}
              />
              <MenuItem icon={AlignVerticalSpaceAround} label="Distribute vertically" onClick={() => (onArrange('distribute-y'), close())} />
              <MenuItem icon={LayoutGrid} label="Tidy up" onClick={() => (onArrange('tidy'), close())} />
            </div>
          )}
        </MenuButton>
      )}
      <MenuButton title="Arrange" className="tb-btn" button={<BringToFront size={16} />}>
        {(close) => (
          <div className="menu">
            <MenuItem icon={BringToFront} label="Bring to front" hint="⌘]" onClick={() => (ops.reorder(ids, 'front'), close())} />
            <MenuItem icon={ArrowUpToLine} label="Bring forward" hint="]" onClick={() => (ops.reorder(ids, 'forward'), close())} />
            <MenuItem icon={ArrowDownToLine} label="Send backward" hint="[" onClick={() => (ops.reorder(ids, 'backward'), close())} />
            <MenuItem icon={SendToBack} label="Send to back" hint="⌘[" onClick={() => (ops.reorder(ids, 'back'), close())} />
          </div>
        )}
      </MenuButton>
      <button className="tb-btn" title="Duplicate (⌘D · ⌥-drag)" onClick={onDuplicate}>
        <Copy size={16} />
      </button>
      <button className="tb-btn" title="Lock" aria-label="Lock" onClick={() => onLock(true)}>
        <Lock size={16} />
      </button>
      <button className="tb-btn danger" title="Delete" onClick={onDelete}>
        <Trash2 size={16} />
      </button>
    </div>
  );
}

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
  Lock,
  Unlock,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BringToFront,
  Circle,
  Copy,
  Diamond,
  Eraser,
  Frame,
  Hand,
  Maximize,
  Minus,
  MousePointer2,
  PenLine,
  Plus,
  Presentation,
  Shapes,
  SendToBack,
  Spline,
  Square,
  StickyNote,
  Trash2,
  Triangle,
  Type,
  Bold,
  FileText,
  Pencil,
  RectangleHorizontal,
} from 'lucide-react';
import type { ConnectorElement, FrameElement, GroupElement, ShapeElement, ShapeKind, SurfaceElement } from '@weave/model/types';
import { useStore } from '@weave/store/store';
import { elementOps, pageNotes } from '@weave/store/ops';
import { FILLS, INK, NOTE_BG } from './colors';
import { MenuButton, MenuItem } from '../components/ui';
import type { Alignment } from '@weave/core/canvas';

const ALIGN: { how: Alignment; label: string; icon: React.ComponentType<{ size?: number | string }> }[] = [
  { how: 'left', label: 'Align left', icon: AlignStartVertical },
  { how: 'center', label: 'Align centre', icon: AlignCenterVertical },
  { how: 'right', label: 'Align right', icon: AlignEndVertical },
  { how: 'top', label: 'Align top', icon: AlignStartHorizontal },
  { how: 'middle', label: 'Align middle', icon: AlignCenterHorizontal },
  { how: 'bottom', label: 'Align bottom', icon: AlignEndHorizontal },
];

export type Tool = 'select' | 'hand' | 'note' | 'text' | 'shape' | 'brush' | 'eraser' | 'connector' | 'frame';

const SHAPES: { kind: ShapeKind; icon: React.ComponentType<{ size?: number | string }>; label: string }[] = [
  { kind: 'rect', icon: Square, label: 'Rectangle' },
  { kind: 'rounded', icon: RectangleHorizontal, label: 'Rounded' },
  { kind: 'ellipse', icon: Circle, label: 'Ellipse' },
  { kind: 'diamond', icon: Diamond, label: 'Diamond' },
  { kind: 'triangle', icon: Triangle, label: 'Triangle' },
];

const TOOLS: { tool: Tool; icon: React.ComponentType<{ size?: number | string }>; label: string; key: string }[] = [
  { tool: 'select', icon: MousePointer2, label: 'Select', key: 'V' },
  { tool: 'hand', icon: Hand, label: 'Hand', key: 'H' },
  { tool: 'note', icon: StickyNote, label: 'Note', key: 'N' },
  { tool: 'text', icon: Type, label: 'Text', key: 'T' },
  { tool: 'shape', icon: Shapes, label: 'Shape', key: 'S' },
  { tool: 'brush', icon: PenLine, label: 'Pen', key: 'P' },
  { tool: 'eraser', icon: Eraser, label: 'Eraser', key: 'E' },
  { tool: 'connector', icon: Spline, label: 'Connector', key: 'C' },
  { tool: 'frame', icon: Frame, label: 'Frame', key: 'F' },
];

export function MainToolbar({
  tool,
  setTool,
  shapeKind,
  setShapeKind,
  brush,
  setBrush,
}: {
  tool: Tool;
  setTool: (t: Tool) => void;
  shapeKind: ShapeKind;
  setShapeKind: (k: ShapeKind) => void;
  brush: { color: string; width: number };
  setBrush: (b: { color: string; width: number }) => void;
}) {
  return (
    <div className="edgeless-ui main-toolbar-wrap">
      {tool === 'shape' && (
        <div className="sub-toolbar">
          {SHAPES.map((s) => (
            <button key={s.kind} title={s.label} className={shapeKind === s.kind ? 'active' : ''} onClick={() => setShapeKind(s.kind)}>
              <s.icon size={18} />
            </button>
          ))}
        </div>
      )}
      {tool === 'brush' && (
        <div className="sub-toolbar">
          {[2, 4, 8, 14].map((w) => (
            <button key={w} title={`${w}px`} className={brush.width === w ? 'active' : ''} onClick={() => setBrush({ ...brush, width: w })}>
              <span className="dot" style={{ width: w + 2, height: w + 2, background: 'currentColor' }} />
            </button>
          ))}
          <span className="sep" />
          {INK.map((c) => (
            <button key={c} className={brush.color === c ? 'active' : ''} onClick={() => setBrush({ ...brush, color: c })}>
              <span className="swatch" style={{ background: c }} />
            </button>
          ))}
        </div>
      )}
      <div className="main-toolbar">
        {TOOLS.map((t) => {
          const Icon = t.tool === 'shape' ? SHAPES.find((s) => s.kind === shapeKind)!.icon : t.icon;
          return (
            <button
              key={t.tool}
              title={`${t.label} (${t.key})`}
              className={tool === t.tool ? 'active' : ''}
              onClick={() => setTool(t.tool)}
            >
              <Icon size={20} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ZoomBar({
  zoom,
  onZoom,
  onReset,
  onFit,
  onPresent,
}: {
  zoom: number;
  onZoom: (f: number) => void;
  onReset: () => void;
  onFit: () => void;
  onPresent?: () => void;
}) {
  return (
    <div className="edgeless-ui zoom-bar">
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

function ColorButton({ label, value, colors, onPick, ring }: { label: string; value?: string; colors: string[]; onPick: (c: string) => void; ring?: boolean }) {
  return (
    <MenuButton
      title={label}
      className="tb-btn"
      button={<span className={`swatch${ring ? ' ring' : ''}${value === 'transparent' ? ' none' : ''}`} style={ring ? { borderColor: value } : { background: value }} />}
    >
      {(close) => (
        <div className="menu">
          <div className="menu-title">{label}</div>
          <Swatches
            colors={colors}
            value={value}
            onPick={(c) => {
              onPick(c);
              close();
            }}
          />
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
  onRenameGroup,
  onArrange,
  locked,
  onLock,
  onGroup,
  onUngroup,
}: {
  docId: string;
  selected: SurfaceElement[];
  anchor: { left: number; top: number; width: number; height: number };
  onDelete: () => void;
  onDuplicate: () => void;
  onRename: (f: FrameElement) => void;
  onRenameGroup: (g: GroupElement) => void;
  onArrange: (how: Alignment | 'distribute-x' | 'distribute-y' | 'tidy') => void;
  locked: boolean;
  onLock: (locked: boolean) => void;
  onGroup: () => void;
  onUngroup: () => void;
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
          <ColorButton label="Text color" value={(first as ShapeElement).textColor} colors={INK} onPick={(c) => patchAll({ textColor: c })} />
          <select className="tb-select" value={(first as ShapeElement).strokeWidth} onChange={(e) => patchAll({ strokeWidth: Number(e.target.value) })} title="Border width">
            {[0, 1, 2, 4, 6, 10].map((w) => (
              <option key={w} value={w}>
                {w}px
              </option>
            ))}
          </select>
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
          <button className="tb-btn" title="Bold" onClick={() => patchAll({ bold: !(first as { bold?: boolean }).bold })}>
            <Bold size={16} />
          </button>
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
        <>
          <ColorButton label="Color" value={(first as ConnectorElement).stroke} colors={INK} onPick={(c) => patchAll({ stroke: c })} />
          <select className="tb-select" value={(first as ConnectorElement).strokeWidth} onChange={(e) => patchAll({ strokeWidth: Number(e.target.value) })}>
            {[1, 2, 3, 4, 6].map((w) => (
              <option key={w} value={w}>
                {w}px
              </option>
            ))}
          </select>
          <button
            className={`tb-btn${(first as ConnectorElement).curved ? ' active' : ''}`}
            title="Curved"
            onClick={() => patchAll({ curved: !(first as ConnectorElement).curved })}
          >
            <Spline size={16} />
          </button>
          <button
            className={`tb-btn${(first as ConnectorElement).arrow ? ' active' : ''}`}
            title="Arrow head"
            onClick={() => patchAll({ arrow: !(first as ConnectorElement).arrow })}
          >
            <ArrowUpRight size={16} />
          </button>
        </>
      )}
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
          {selected.length === 1 && 'inPage' in first && first.inPage && <PageSectionButtons docId={docId} noteId={first.id} />}
        </>
      )}
      {only === 'frame' && (
        <>
          <button className="tb-btn" title="Rename" onClick={() => onRename(first as FrameElement)}>
            <Pencil size={16} />
          </button>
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

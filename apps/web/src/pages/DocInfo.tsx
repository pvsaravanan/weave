import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  AlignJustify,
  CalendarDays,
  CalendarRange,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleUserRound,
  Clock,
  ExternalLink,
  FileText,
  Hash,
  History,
  LayoutTemplate,
  Link2,
  Palette,
  Plus,
  Tag as TagIcon,
  Text,
  Trash2,
} from 'lucide-react';
import { useStore } from '@weave/store/store';
import {
  BUILTIN_DOC_PROPS,
  DOC_PROP_TYPES,
  type BuiltinDocProp,
  type Doc,
  type DocPropDef,
  type DocPropType,
  type DocPropValue,
  type PropVisibility,
} from '@weave/model/types';
import { friendlyTimestamp, isoDay } from '@weave/core/date';
import { safeUrl } from '@weave/core/html';
import { Confirm, MenuDivider, MenuItem, Popover } from '../components/ui';
import { TagChip } from '../components/DocList';

type Icon = ComponentType<{ size?: number | string }>;

const BUILTIN_LABEL: Record<BuiltinDocProp, string> = {
  tags: 'Tags',
  mode: 'Doc mode',
  journal: 'Journal',
  template: 'Template',
  created: 'Created',
  updated: 'Updated',
  createdBy: 'Created by',
  edgelessTheme: 'Edgeless theme',
  pageWidth: 'Page width',
};
const BUILTIN_ICON: Record<BuiltinDocProp, Icon> = {
  tags: TagIcon,
  mode: FileText,
  journal: CalendarDays,
  template: LayoutTemplate,
  created: History,
  updated: Clock,
  createdBy: CircleUserRound,
  edgelessTheme: Palette,
  pageWidth: AlignJustify,
};
/** Until changed, the Info section shows tags and dates, and the rest once they have a value. */
const DEFAULT_VISIBILITY: Partial<Record<BuiltinDocProp, PropVisibility>> = {
  tags: 'always',
  created: 'always',
  updated: 'always',
  mode: 'hide',
};

export const PROP_TYPE_LABEL: Record<DocPropType, string> = {
  text: 'Text',
  number: 'Number',
  checkbox: 'Checkbox',
  date: 'Date',
  url: 'URL',
};
const PROP_TYPE_ICON: Record<DocPropType, Icon> = {
  text: Text,
  number: Hash,
  checkbox: CheckSquare,
  date: CalendarRange,
  url: Link2,
};

const VISIBILITY_LABEL: Record<PropVisibility, string> = {
  always: 'Always show',
  'hide-empty': 'Hide when empty',
  hide: 'Always hide',
};

type Row = { id: string; builtin: BuiltinDocProp; def?: undefined } | { id: string; builtin?: undefined; def: DocPropDef };

const isBlank = (v: DocPropValue | undefined) => v === undefined || v === '' || v === false;

/** Whether a property has nothing worth showing on this doc ("Hide when empty" hides it). */
function rowEmpty(doc: Doc, row: Row): boolean {
  if (row.def) return isBlank(doc.props?.[row.id]);
  switch (row.builtin) {
    case 'tags':
      return !doc.tags.length;
    case 'journal':
      return !doc.journal;
    case 'template':
      return !doc.template;
    case 'createdBy':
      return !doc.createdBy;
    case 'edgelessTheme':
      return !doc.edgelessTheme;
    case 'pageWidth':
      return doc.fullWidth === undefined;
    default:
      return false;
  }
}

/** The properties under a doc's title ("Info"), with workspace-wide custom properties. */
export function DocInfo({ doc, readOnly }: { doc: Doc; readOnly?: boolean }) {
  const ws = useStore((s) => s.workspaces[doc.workspaceId]);
  const collapsed = useStore((s) => !!s.settings.docInfoCollapsed);
  const [showAll, setShowAll] = useState(false);
  const [menu, setMenu] = useState<{ id: string; anchor: DOMRect } | null>(null);
  const [addAnchor, setAddAnchor] = useState<DOMRect | null>(null);
  const [renameNew, setRenameNew] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const rows: Row[] = [...BUILTIN_DOC_PROPS.map((id) => ({ id, builtin: id })), ...(ws?.docProps ?? []).map((def) => ({ id: def.id, def }))];
  const visibility = (id: string): PropVisibility =>
    ws?.propVisibility?.[id] ?? DEFAULT_VISIBILITY[id as BuiltinDocProp] ?? (rows.find((r) => r.id === id)?.def ? 'always' : 'hide-empty');
  const shown = (r: Row) => {
    const v = visibility(r.id);
    return v === 'always' || (v === 'hide-empty' && !rowEmpty(doc, r));
  };
  const hiddenCount = rows.filter((r) => !shown(r)).length;
  const visible = showAll ? rows : rows.filter((r) => shown(r) || r.id === renameNew);

  // a property that was just added opens its menu so it can be named straight away
  useEffect(() => {
    if (!renameNew) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-prop-id="${renameNew}"] .prop-name`);
    if (el) setMenu({ id: renameNew, anchor: el.getBoundingClientRect() });
  }, [renameNew]);

  const toggleCollapsed = () => useStore.getState().setSettings({ docInfoCollapsed: !collapsed });

  return (
    <section className={`doc-info${collapsed ? ' collapsed' : ''}`} ref={root} aria-label="Doc info">
      <button className="doc-info-head" onClick={toggleCollapsed} aria-expanded={!collapsed}>
        Info
        {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
      </button>
      {!collapsed && (
        <>
          <div className="doc-info-rows">
            {visible.map((r) => {
              const IconC = r.def ? PROP_TYPE_ICON[r.def.type] : BUILTIN_ICON[r.builtin];
              const name = r.def ? r.def.name : BUILTIN_LABEL[r.builtin];
              return (
                <div className={`prop${shown(r) ? '' : ' hidden-prop'}`} key={r.id} data-prop-id={r.id}>
                  <button
                    className="prop-name"
                    disabled={readOnly}
                    title={readOnly ? undefined : 'Property settings'}
                    onClick={(e) =>
                      setMenu({
                        id: r.id,
                        anchor: e.currentTarget.getBoundingClientRect(),
                      })
                    }
                  >
                    <IconC size={16} />
                    <span className="truncate">{name}</span>
                  </button>
                  <div className="prop-value">
                    {r.def ? <CustomValue doc={doc} def={r.def} readOnly={readOnly} /> : <BuiltinValue doc={doc} prop={r.builtin} readOnly={readOnly} />}
                  </div>
                </div>
              );
            })}
          </div>
          {!readOnly && (
            <button className="prop-add" onClick={(e) => setAddAnchor(e.currentTarget.getBoundingClientRect())}>
              <Plus size={16} /> Add property
            </button>
          )}
          {hiddenCount > 0 && (
            <button className="prop-more" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
              {showAll ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              {showAll ? `Hide ${hiddenCount} propert${hiddenCount === 1 ? 'y' : 'ies'}` : `Show ${hiddenCount} more propert${hiddenCount === 1 ? 'y' : 'ies'}`}
            </button>
          )}
        </>
      )}
      {addAnchor && (
        <Popover anchor={addAnchor} onClose={() => setAddAnchor(null)} className="menu">
          <div className="menu-title">Add a property to every doc</div>
          {DOC_PROP_TYPES.map((t) => (
            <MenuItem
              key={t}
              icon={PROP_TYPE_ICON[t]}
              label={PROP_TYPE_LABEL[t]}
              onClick={() => {
                setAddAnchor(null);
                setRenameNew(useStore.getState().addDocProp(doc.workspaceId, PROP_TYPE_LABEL[t], t));
              }}
            />
          ))}
        </Popover>
      )}
      {menu && ws && (
        <PropMenu
          workspaceId={doc.workspaceId}
          row={rows.find((r) => r.id === menu.id)}
          visibility={visibility(menu.id)}
          anchor={menu.anchor}
          focusName={renameNew === menu.id}
          onClose={() => (setMenu(null), setRenameNew(null))}
        />
      )}
    </section>
  );
}

/** A property's settings: its name (custom ones), when it shows, and delete. */
function PropMenu({
  workspaceId,
  row,
  visibility,
  anchor,
  focusName,
  onClose,
}: {
  workspaceId: string;
  row: Row | undefined;
  visibility: PropVisibility;
  anchor: DOMRect;
  focusName: boolean;
  onClose: () => void;
}) {
  const s = useStore.getState();
  const [name, setName] = useState(row?.def?.name ?? '');
  const [confirm, setConfirm] = useState(false);
  if (!row) return null;
  const commitName = () => row.def && name.trim() && name.trim() !== row.def.name && s.updateDocProp(workspaceId, row.id, { name });

  if (confirm && row.def)
    return (
      <Confirm
        title="Delete property?"
        message={`“${row.def.name}” and its value will be removed from every doc in this workspace.`}
        confirmLabel="Delete"
        danger
        onConfirm={() => s.deleteDocProp(workspaceId, row.id)}
        onClose={onClose}
      />
    );

  return (
    <Popover anchor={anchor} onClose={() => (commitName(), onClose())} className="menu prop-menu">
      {row.def ? (
        <>
          <input
            className="input sm"
            aria-label="Property name"
            value={name}
            autoFocus={focusName}
            onFocus={(e) => focusName && e.currentTarget.select()}
            onChange={(e) => setName(e.target.value)}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.preventDefault(), commitName(), onClose());
              if (e.key === 'Escape') (e.preventDefault(), onClose());
            }}
          />
          <div className="menu-title">Type: {PROP_TYPE_LABEL[row.def.type]}</div>
        </>
      ) : (
        <div className="menu-title">{BUILTIN_LABEL[row.builtin]}</div>
      )}
      <MenuDivider />
      {(Object.keys(VISIBILITY_LABEL) as PropVisibility[]).map((v) => (
        <MenuItem
          key={v}
          label={VISIBILITY_LABEL[v]}
          checked={visibility === v}
          onClick={() => (commitName(), s.setPropVisibility(workspaceId, row.id, v), onClose())}
        />
      ))}
      {row.def && (
        <>
          <MenuDivider />
          <MenuItem icon={Trash2} label="Delete property" danger onClick={() => (commitName(), setConfirm(true))} />
        </>
      )}
    </Popover>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div className="segmented prop-segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          role="radio"
          aria-checked={value === v}
          className={value === v ? 'active' : ''}
          disabled={disabled}
          onClick={() => value !== v && onChange(v)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function Checkbox({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <label className="prop-check">
      <input type="checkbox" checked={checked} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden>{checked && <Check size={13} strokeWidth={3} />}</span>
    </label>
  );
}

function BuiltinValue({ doc, prop, readOnly }: { doc: Doc; prop: BuiltinDocProp; readOnly?: boolean }) {
  const fullWidthDefault = useStore((st) => st.settings.fullWidth);
  const journalTaken = useStore((st) =>
    doc.journal ? Object.values(st.docs).some((d) => d.id !== doc.id && d.workspaceId === doc.workspaceId && !d.trashed && d.journal === doc.journal) : false,
  );
  const s = useStore.getState();
  // display settings are not edits: no undo step, and the doc's "updated" time stays
  const setting = (recipe: (d: Doc) => void) => s.updateDoc(doc.id, recipe, { history: false, touch: false });

  switch (prop) {
    case 'tags':
      return <TagsValue doc={doc} readOnly={readOnly} />;
    case 'mode':
      return (
        <Segmented
          label="Doc mode"
          value={doc.mode}
          disabled={readOnly}
          options={[
            ['page', 'Page'],
            ['edgeless', 'Edgeless'],
          ]}
          onChange={(m) => {
            window.getSelection()?.removeAllRanges();
            setting((d) => void (d.mode = m));
          }}
        />
      );
    case 'journal':
      return (
        <div className="prop-inline">
          <Checkbox
            label="Journal"
            checked={!!doc.journal}
            disabled={readOnly}
            onChange={(on) => s.updateDoc(doc.id, (d) => void (d.journal = on ? isoDay(new Date(d.createdAt)) : undefined))}
          />
          {doc.journal && (
            <input
              type="date"
              className="prop-input date"
              aria-label="Journal day"
              value={doc.journal}
              disabled={readOnly}
              onChange={(e) => e.target.value && s.updateDoc(doc.id, (d) => void (d.journal = e.target.value))}
            />
          )}
          {journalTaken && <span className="prop-warning">Another doc is this day’s journal too</span>}
        </div>
      );
    case 'template':
      return <Checkbox label="Template" checked={!!doc.template} disabled={readOnly} onChange={(on) => setting((d) => void (d.template = on || undefined))} />;
    case 'created':
    case 'updated': {
      const ts = prop === 'created' ? doc.createdAt : doc.updatedAt;
      return (
        <span className="prop-text" title={new Date(ts).toLocaleString()}>
          {friendlyTimestamp(ts)}
        </span>
      );
    }
    case 'createdBy':
      return <span className={`prop-text${doc.createdBy ? '' : ' muted'}`}>{doc.createdBy ?? 'Local user'}</span>;
    case 'edgelessTheme':
      return (
        <Segmented
          label="Edgeless theme"
          value={doc.edgelessTheme ?? 'auto'}
          disabled={readOnly}
          options={[
            ['auto', 'Auto'],
            ['light', 'Light'],
            ['dark', 'Dark'],
          ]}
          onChange={(t) => setting((d) => void (d.edgelessTheme = t === 'auto' ? undefined : t))}
        />
      );
    case 'pageWidth':
      return (
        <Segmented
          label="Page width"
          value={(doc.fullWidth ?? fullWidthDefault) ? 'full' : 'standard'}
          disabled={readOnly}
          options={[
            ['standard', 'Standard'],
            ['full', 'Full width'],
          ]}
          onChange={(w) => setting((d) => void (d.fullWidth = w === 'full'))}
        />
      );
  }
}

/** A text field that saves when it loses focus or on Enter (one undo step per change, not per key). */
function CommitInput({
  value,
  onCommit,
  type = 'text',
  readOnly,
  label,
  placeholder = 'Empty',
}: {
  value: string;
  onCommit: (v: string) => void;
  type?: 'text' | 'number' | 'url';
  readOnly?: boolean;
  label: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input
      className="prop-input"
      type={type === 'number' ? 'number' : 'text'}
      inputMode={type === 'url' ? 'url' : undefined}
      aria-label={label}
      placeholder={readOnly ? '' : placeholder}
      value={draft}
      readOnly={readOnly}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== value && onCommit(draft)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setDraft(value);
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
        }
      }}
    />
  );
}

function CustomValue({ doc, def, readOnly }: { doc: Doc; def: DocPropDef; readOnly?: boolean }) {
  const raw = doc.props?.[def.id];
  const set = (v: DocPropValue | undefined) =>
    useStore.getState().updateDoc(doc.id, (d) => {
      if (isBlank(v)) {
        if (d.props) delete d.props[def.id];
      } else (d.props ??= {})[def.id] = v!;
    });

  switch (def.type) {
    case 'checkbox':
      return <Checkbox label={def.name} checked={raw === true} disabled={readOnly} onChange={(on) => set(on)} />;
    case 'date':
      return (
        <input
          type="date"
          className={`prop-input date${typeof raw === 'string' && raw ? '' : ' empty'}`}
          aria-label={def.name}
          value={typeof raw === 'string' ? raw : ''}
          readOnly={readOnly}
          onChange={(e) => set(e.target.value || undefined)}
        />
      );
    case 'number':
      return (
        <CommitInput
          type="number"
          label={def.name}
          readOnly={readOnly}
          value={typeof raw === 'number' ? String(raw) : ''}
          onCommit={(v) => set(v.trim() === '' || !Number.isFinite(Number(v)) ? undefined : Number(v))}
        />
      );
    case 'url': {
      const href = typeof raw === 'string' ? safeUrl(raw, 'link') : undefined;
      return (
        <div className="prop-inline">
          <CommitInput
            type="url"
            label={def.name}
            readOnly={readOnly}
            value={typeof raw === 'string' ? raw : ''}
            onCommit={(v) => set(v.trim() || undefined)}
          />
          {href && (
            <a className="icon-btn sm" href={href} target="_blank" rel="noopener noreferrer" title="Open link" aria-label="Open link">
              <ExternalLink size={14} />
            </a>
          )}
        </div>
      );
    }
    default:
      return (
        <CommitInput
          label={def.name}
          readOnly={readOnly}
          value={typeof raw === 'string' ? raw : raw === undefined ? '' : String(raw)}
          onCommit={(v) => set(v.trim() ? v : undefined)}
        />
      );
  }
}

function TagsValue({ doc, readOnly }: { doc: Doc; readOnly?: boolean }): ReactNode {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [q, setQ] = useState('');
  const tags = useStore((s) => s.tags);
  const s = useStore.getState();
  const available = Object.values(tags).filter((t) => t.workspaceId === doc.workspaceId);
  const matches = available.filter((t) => t.name.toLowerCase().includes(q.trim().toLowerCase()));
  const exact = available.some((t) => t.name.toLowerCase() === q.trim().toLowerCase());
  const toggle = (id: string) => s.updateDoc(doc.id, (d) => void (d.tags = d.tags.includes(id) ? d.tags.filter((t) => t !== id) : [...d.tags, id]));
  const open = (e: React.MouseEvent<HTMLElement>) => !readOnly && setAnchor(e.currentTarget.getBoundingClientRect());

  return (
    <div className="prop-tags">
      {doc.tags.map((t) => (
        <Link to={`/tag/${t}`} key={t}>
          <TagChip id={t} onRemove={readOnly ? undefined : () => toggle(t)} />
        </Link>
      ))}
      {!doc.tags.length &&
        (readOnly ? (
          <span className="prop-text muted">Empty</span>
        ) : (
          <button className="prop-empty" onClick={open}>
            Empty
          </button>
        ))}
      {!readOnly && !!doc.tags.length && (
        <button className="chip ghost" onClick={open} aria-label="Add tag">
          <Plus size={12} />
        </button>
      )}
      {anchor && (
        <Popover anchor={anchor} onClose={() => (setAnchor(null), setQ(''))} className="menu picker">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = q.trim();
              if (!name) return;
              const hit = available.find((t) => t.name.toLowerCase() === name.toLowerCase());
              const id = hit?.id ?? s.createTag(doc.workspaceId, name);
              if (!doc.tags.includes(id)) toggle(id);
              setQ('');
            }}
          >
            <input className="input sm" autoFocus placeholder="Search or create a tag" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <div className="picker-list">
            {matches.map((t) => (
              <MenuItem key={t.id} label={<TagChip id={t.id} />} checked={doc.tags.includes(t.id)} onClick={() => toggle(t.id)} />
            ))}
            {q.trim() && !exact && (
              <MenuItem
                icon={Plus}
                label={`Create “${q.trim()}”`}
                onClick={() => {
                  toggle(s.createTag(doc.workspaceId, q.trim()));
                  setQ('');
                }}
              />
            )}
            {!matches.length && !q.trim() && <div className="nav-empty">Type to create your first tag</div>}
          </div>
        </Popover>
      )}
    </div>
  );
}

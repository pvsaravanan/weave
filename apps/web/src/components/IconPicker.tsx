import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Search } from 'lucide-react';
import type { CalloutColor, DocIconData } from '@weave/model/types';
import { useStore } from '@weave/store/store';
import { Popover, type Anchor } from './ui';
import { EMOJI_GROUPS, SKIN_TONES, emojiMatches, loadEmojis, withSkin, type EmojiCatalog, type EmojiEntry } from './emojiData';
import { DOC_ICONS, ICON_COLORS, iconColor, iconLabel } from './iconSet';

const RECENT_MAX = 30;

/** Remember a pick (most recent first, no duplicates). */
function remember(key: 'recentEmoji' | 'recentIcons', value: string) {
  const s = useStore.getState();
  const cur = s.settings[key] ?? [];
  s.setSettings({ [key]: [value, ...cur.filter((v) => v !== value)].slice(0, RECENT_MAX) });
}

/**
 * Pick a doc icon: an emoji (with filter, skin tone, recently used and category navigation) or a
 * line icon in one of the palette colours.
 */
export function IconPicker({
  anchor,
  current,
  onPick,
  onRemove,
  onClose,
}: {
  anchor: Anchor | DOMRect;
  current?: DocIconData;
  onPick: (icon: DocIconData) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'emoji' | 'icon'>(current?.type === 'icon' ? 'icon' : 'emoji');
  const pick = (icon: DocIconData) => {
    onPick(icon);
    onClose();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} className="icon-picker">
      <div className="icon-picker-tabs" role="tablist">
        {(['emoji', 'icon'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
            {t === 'emoji' ? 'Emoji' : 'Icons'}
          </button>
        ))}
        <div className="spacer" />
        {onRemove && current && (
          <button className="icon-picker-remove" onClick={() => (onRemove(), onClose())}>
            Remove
          </button>
        )}
      </div>
      {tab === 'emoji' ? (
        <EmojiTab current={current?.type === 'emoji' ? current.unicode : undefined} onPick={(unicode) => pick({ type: 'emoji', unicode })} />
      ) : (
        <IconTab current={current?.type === 'icon' ? current : undefined} onPick={(name, color) => pick({ type: 'icon', name, color })} />
      )}
    </Popover>
  );
}

/* ---------- emoji ---------- */

function EmojiTab({ current, onPick }: { current?: string; onPick: (unicode: string) => void }) {
  const [catalog, setCatalog] = useState<EmojiCatalog | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const [toneOpen, setToneOpen] = useState(false);
  const [active, setActive] = useState('Recent');
  const skin = useStore((s) => s.settings.emojiSkin);
  const recent = useStore((s) => s.settings.recentEmoji ?? []);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    loadEmojis().then((c) => live && setCatalog(c), () => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const query = q.trim();
  const results = useMemo(
    () => (catalog && query ? catalog.sections.flatMap((s) => s.emojis).filter((e) => emojiMatches(e, query)) : null),
    [catalog, query],
  );
  const choose = (e: EmojiEntry) => {
    const u = withSkin(e, skin);
    remember('recentEmoji', u);
    onPick(u);
  };

  // which category is in view, for the bottom bar
  const onScroll = () => {
    const el = body.current;
    if (!el || results) return;
    let name = 'Recent';
    el.querySelectorAll<HTMLElement>('[data-section]').forEach((s) => {
      if (s.offsetTop - el.offsetTop <= el.scrollTop + 8) name = s.dataset.section!;
    });
    setActive(name);
  };
  const jump = (name: string) => {
    setQ('');
    requestAnimationFrame(() => {
      const el = body.current;
      const s = el?.querySelector<HTMLElement>(`[data-section="${CSS.escape(name)}"]`);
      if (el && s) el.scrollTo({ top: s.offsetTop - el.offsetTop, behavior: 'smooth' });
      setActive(name);
    });
  };

  const grid = (list: EmojiEntry[]) => (
    <div className="icon-grid">
      {list.map((e) => {
        const u = withSkin(e, skin);
        return (
          <button key={e.unicode} className={`icon-cell emoji${u === current ? ' active' : ''}`} title={e.label} onClick={() => choose(e)}>
            {u}
          </button>
        );
      })}
    </div>
  );

  const recentEntries = catalog ? recent.map((u) => catalog.byUnicode.get(u)).filter((e): e is EmojiEntry => !!e) : [];

  return (
    <>
      <div className="icon-picker-search">
        <label className="icon-filter">
          <Search size={15} />
          <input
            autoFocus
            placeholder="Filter…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && results?.[0]) choose(results[0]);
            }}
            aria-label="Filter emoji"
          />
        </label>
        <div className="skin-tone">
          <button className="skin-tone-current" title="Skin tone" aria-label="Skin tone" aria-expanded={toneOpen} onClick={() => setToneOpen((v) => !v)}>
            {SKIN_TONES[skin === undefined ? 0 : skin + 1]}
          </button>
          {toneOpen && (
            <div className="skin-tone-menu" role="menu">
              {SKIN_TONES.map((t, i) => (
                <button
                  key={t}
                  role="menuitemradio"
                  aria-checked={(skin === undefined ? 0 : skin + 1) === i}
                  onClick={() => {
                    useStore.getState().setSettings({ emojiSkin: i === 0 ? undefined : i - 1 });
                    setToneOpen(false);
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="icon-picker-body" ref={body} onScroll={onScroll}>
        {failed && <div className="nav-empty">Emoji couldn’t be loaded.</div>}
        {!catalog && !failed && <div className="icon-picker-loading" />}
        {catalog && results && (
          <section>
            <div className="icon-section-title">Results</div>
            {results.length ? grid(results) : <div className="nav-empty">No emoji match “{query}”.</div>}
          </section>
        )}
        {catalog && !results && (
          <>
            {recentEntries.length > 0 && (
              <section data-section="Recent">
                <div className="icon-section-title">Recent</div>
                {grid(recentEntries)}
              </section>
            )}
            {catalog.sections.map((s) => (
              <section key={s.name} data-section={s.name}>
                <div className="icon-section-title">{s.name}</div>
                {grid(s.emojis)}
              </section>
            ))}
          </>
        )}
      </div>
      <nav className="icon-picker-nav" aria-label="Emoji categories">
        <button className={active === 'Recent' ? 'active' : ''} title="Recent" aria-label="Recent" disabled={!recentEntries.length} onClick={() => jump('Recent')}>
          <Clock size={17} />
        </button>
        {EMOJI_GROUPS.map((g) => (
          <button key={g.name} className={active === g.name ? 'active' : ''} title={g.name} aria-label={g.name} onClick={() => jump(g.name)}>
            <g.icon size={17} />
          </button>
        ))}
      </nav>
    </>
  );
}

/* ---------- icons ---------- */

function IconTab({ current, onPick }: { current?: { name: string; color: CalloutColor }; onPick: (name: string, color: CalloutColor) => void }) {
  const [q, setQ] = useState('');
  const [color, setColor] = useState<CalloutColor>(current?.color ?? 'blue');
  const recent = useStore((s) => (s.settings.recentIcons ?? []).filter((n) => DOC_ICONS[n]));
  const query = q.trim().toLowerCase();
  const names = useMemo(
    () => Object.keys(DOC_ICONS).filter((n) => !query || `${iconLabel(n)} ${DOC_ICONS[n].words ?? ''}`.split(/\s+/).some((w) => w.startsWith(query))),
    [query],
  );
  const choose = (name: string) => {
    remember('recentIcons', name);
    onPick(name, color);
  };
  const grid = (list: string[]) => (
    <div className="icon-grid">
      {list.map((n) => {
        const Icon = DOC_ICONS[n].icon;
        return (
          <button
            key={n}
            className={`icon-cell${current?.name === n && current.color === color ? ' active' : ''}`}
            title={iconLabel(n)}
            aria-label={iconLabel(n)}
            onClick={() => choose(n)}
          >
            <Icon size={20} color={iconColor(color)} />
          </button>
        );
      })}
    </div>
  );
  return (
    <>
      <div className="icon-picker-search">
        <label className="icon-filter">
          <Search size={15} />
          <input
            autoFocus
            placeholder="Filter…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && names[0] && choose(names[0])}
            aria-label="Filter icons"
          />
        </label>
      </div>
      <div className="icon-colors" role="radiogroup" aria-label="Icon colour">
        {ICON_COLORS.map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={color === c}
            aria-label={c}
            title={c[0].toUpperCase() + c.slice(1)}
            className={`icon-color${color === c ? ' active' : ''}`}
            style={{ background: iconColor(c) }}
            onClick={() => setColor(c)}
          />
        ))}
      </div>
      <div className="icon-picker-body tall">
        {!query && recent.length > 0 && (
          <section>
            <div className="icon-section-title">Recent</div>
            {grid(recent)}
          </section>
        )}
        <section>
          <div className="icon-section-title">{query ? 'Results' : 'Icons'}</div>
          {names.length ? grid(names) : <div className="nav-empty">No icon matches “{q.trim()}”.</div>}
        </section>
      </div>
    </>
  );
}

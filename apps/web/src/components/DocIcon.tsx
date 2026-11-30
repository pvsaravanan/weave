import { CalendarDays, FileText, Presentation } from 'lucide-react';
import type { Doc, DocIconData } from '@weave/model/types';
import { DOC_ICONS, iconColor } from './iconSet';

type IconProps = { size?: number | string };
type DocLike = Pick<Doc, 'icon' | 'mode' | 'journal'>;

const px = (size: number | string | undefined, fallback = 16) => (typeof size === 'number' ? size : parseFloat(size ?? '') || fallback);

/** A doc icon that is safe to draw: a short emoji, or a known icon (imports can contain anything). */
export function validIcon(icon: DocIconData | undefined): DocIconData | undefined {
  if (!icon || typeof icon !== 'object') return undefined;
  if (icon.type === 'emoji') return typeof icon.unicode === 'string' && icon.unicode && [...icon.unicode].length <= 12 ? icon : undefined;
  if (icon.type === 'icon') return DOC_ICONS[icon.name] ? icon : undefined;
  return undefined;
}

/** Draw an icon (emoji or line icon) at a given size. */
export function IconGlyph({ icon, size = 16 }: { icon: DocIconData; size?: number | string }) {
  const s = px(size);
  if (icon.type === 'emoji') {
    return (
      <span className="doc-emoji" style={{ fontSize: Math.round(s * 0.95), width: s, height: s }} aria-hidden>
        {icon.unicode}
      </span>
    );
  }
  const Icon = DOC_ICONS[icon.name].icon;
  return <Icon size={s} color={iconColor(icon.color)} aria-hidden />;
}

/** The doc's own icon if it has one; otherwise journal, whiteboard or page. */
export function DocIcon({ doc, size = 16, withJournal = false }: { doc: DocLike; size?: number; withJournal?: boolean }) {
  const icon = validIcon(doc.icon);
  if (icon) return <IconGlyph icon={icon} size={size} />;
  if (withJournal && doc.journal) return <CalendarDays size={size} />;
  return doc.mode === 'edgeless' ? <Presentation size={size} /> : <FileText size={size} />;
}

/** Same as DocIcon, as a component type (for menus that take an icon component). */
export function docIconComponent(doc: DocLike): React.ComponentType<IconProps> {
  const icon = validIcon(doc.icon);
  if (icon) {
    return function DocIconGlyph({ size }: IconProps) {
      return <IconGlyph icon={icon} size={size} />;
    };
  }
  return doc.mode === 'edgeless' ? Presentation : FileText;
}

import { useEffect, useState } from 'react';
import type { DbAttachment } from '@weave/model/types';
import { useFileUrl } from './useFileUrl';

/**
 * File and site marks for cards. A file shows as a small page with its real extension on a
 * label (an image shows the picture itself). A site shows its favicon, or its initial when it
 * has none.
 */

type Tone = 'red' | 'blue' | 'green' | 'orange' | 'purple' | 'pink' | 'teal' | 'brown' | 'slate';

const TONES: [Tone, string[]][] = [
  ['red', ['pdf']],
  ['blue', ['doc', 'docx', 'pages', 'odt', 'rtf']],
  ['green', ['xls', 'xlsx', 'csv', 'tsv', 'numbers', 'ods']],
  ['orange', ['ppt', 'pptx', 'key', 'odp']],
  ['purple', ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'heic', 'avif', 'bmp', 'tif', 'tiff', 'psd', 'fig', 'sketch']],
  ['pink', ['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v']],
  ['teal', ['mp3', 'wav', 'm4a', 'flac', 'ogg', 'aac']],
  ['brown', ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'dmg', 'iso']],
];
const BY_EXT = new Map(TONES.flatMap(([tone, exts]) => exts.map((e) => [e, tone] as const)));

const extOf = (name: string) => {
  const m = /\.([a-z0-9]{1,8})$/i.exec(name);
  return m ? m[1].toLowerCase() : '';
};

function toneFor(name: string, type: string): Tone {
  const e = extOf(name);
  const byExt = BY_EXT.get(e);
  if (byExt) return byExt;
  if (type.startsWith('image/')) return 'purple';
  if (type.startsWith('video/')) return 'pink';
  if (type.startsWith('audio/')) return 'teal';
  if (type === 'application/pdf') return 'red';
  return 'slate';
}

/** The label on the page: the extension (up to 4 letters), or the kind when there isn't one. */
function labelFor(name: string, type: string): string {
  const e = extOf(name);
  if (e) return e.length > 4 ? e.slice(0, 4).toUpperCase() : e.toUpperCase();
  if (type === 'application/pdf') return 'PDF';
  const sub = type.split('/')[1];
  return sub && /^[a-z0-9]{1,4}$/i.test(sub) ? sub.toUpperCase() : 'FILE';
}

export function FileBadge({ file, size = 'md' }: { file: Pick<DbAttachment, 'id' | 'name' | 'type'>; size?: 'sm' | 'md' }) {
  const isImage = file.type.startsWith('image/') && !file.type.includes('svg');
  const thumb = useFileUrl(isImage ? file.id : undefined);
  if (isImage && thumb) {
    return (
      <span className="file-badge thumb" data-size={size} aria-hidden>
        <img src={thumb} alt="" draggable={false} />
      </span>
    );
  }
  return (
    <span className="file-badge" data-size={size} data-tone={toneFor(file.name, file.type)} aria-hidden>
      <span className="file-badge-label">{labelFor(file.name, file.type)}</span>
    </span>
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

/**
 * Where a site's icon may be, in order: Google's favicon service (which reads the icon the site
 * declares, the one a browser tab shows; only the domain is sent), then the host's /favicon.ico,
 * its touch icon, and the main domain's /favicon.ico (for subdomains). Always over https.
 */
export function faviconCandidates(url: string): string[] {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return [];
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return [];
  const host = u.hostname;
  if (!host.includes('.') || /^[\d.]+$/.test(host)) return [];
  const parts = host.split('.');
  const root = parts.length > 2 ? parts.slice(-2).join('.') : null;
  const out = [
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`,
    `https://${host}/favicon.ico`,
    `https://${host}/apple-touch-icon.png`,
  ];
  if (root && root !== host) out.push(`https://${root}/favicon.ico`);
  return out;
}

/** Icons that failed this session (so a broken one isn't requested again on every render). */
const failed = new Set<string>();

/**
 * A site's favicon on a plain tile (no referrer is sent with the request). If none can be found,
 * the site's initial instead.
 */
export function SiteBadge({ url, size = 'md' }: { url: string; size?: 'sm' | 'md' }) {
  const candidates = faviconCandidates(url);
  // the first place not yet tried (from `next` on) that hasn't failed before
  const [next, setNext] = useState(0);
  useEffect(() => setNext(0), [url]);
  const at = candidates.findIndex((c, i) => i >= next && !failed.has(c));
  const src = at >= 0 ? candidates[at] : undefined;
  const skip = () => {
    if (src) failed.add(src);
    setNext(at + 1);
  };
  const host = hostOf(url);
  const name = host.split('.').find((p) => !['m', 'app', 'docs', 'en', 'blog'].includes(p)) ?? host;
  const letter = (name.match(/[a-z0-9]/i)?.[0] ?? '·').toUpperCase();
  return (
    <span className={`site-badge${src ? ' has-icon' : ''}`} data-size={size} data-letter={letter} aria-hidden>
      {src ? (
        <img
          key={src}
          src={src}
          alt=""
          width={size === 'sm' ? 14 : 18}
          height={size === 'sm' ? 14 : 18}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={(e) => {
            // some sites answer with a 1×1 placeholder: treat that as no icon
            if (e.currentTarget.naturalWidth < 2) skip();
          }}
          onError={skip}
        />
      ) : (
        letter
      )}
    </span>
  );
}

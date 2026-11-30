/**
 * Web embeds: turn a link someone pastes into what an embed block shows. Every iframe address is
 * rebuilt here from the parts of the link (never taken from stored data as-is), and only over https.
 */

import type { EmbedProvider } from '@weave/model/types';

export { EMBED_PROVIDERS, type EmbedProvider } from '@weave/model/types';

export interface GithubRef {
  owner: string;
  repo: string;
  kind: 'repo' | 'issue' | 'pull';
  number?: number;
}

export interface EmbedInfo {
  provider: EmbedProvider;
  /** the service shown on the card, e.g. "YouTube", "Google Docs", "example.com" */
  service: string;
  /** the link as pasted (normalised), opened by "Open original" */
  url: string;
  /** what the iframe loads; unset for cards that are not iframes (GitHub) */
  src?: string;
  /** width / height of the frame, for video players */
  ratio?: number;
  /** frame height in px when it has no fixed ratio */
  height?: number;
  /** the iframe `allow` permissions */
  allow?: string;
  github?: GithubRef;
}

const VIDEO_ALLOW = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen';

/** Parse a pasted link: adds https:// when there's no scheme; anything but http(s) is rejected. */
function parse(raw: string): URL | null {
  const s = raw.trim();
  if (!s || /\s/.test(s)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!u.hostname.includes('.')) return null;
    return u;
  } catch {
    return null;
  }
}

const host = (u: URL) => u.hostname.toLowerCase().replace(/^(www|m)\./, '');
const segments = (u: URL) => u.pathname.split('/').filter(Boolean);

function youtube(u: URL): EmbedInfo | null {
  const h = host(u);
  let id: string | undefined;
  if (h === 'youtu.be') id = segments(u)[0];
  else if (h === 'youtube.com' || h === 'music.youtube.com' || h === 'youtube-nocookie.com') {
    const [first, second] = segments(u);
    id = first === 'watch' ? (u.searchParams.get('v') ?? undefined) : ['embed', 'shorts', 'live', 'v'].includes(first) ? second : undefined;
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const t = u.searchParams.get('t') ?? u.searchParams.get('start');
  const start = t ? (/^\d+$/.test(t) ? Number(t) : timeToSeconds(t)) : 0;
  return {
    provider: 'youtube',
    service: 'YouTube',
    url: `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}` : ''}`,
    src: `https://www.youtube-nocookie.com/embed/${id}${start ? `?start=${start}` : ''}`,
    ratio: 16 / 9,
    allow: VIDEO_ALLOW,
  };
}

/** "1h2m3s" → 3723 */
function timeToSeconds(t: string): number {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

/** figma.com/<kind>/<key>/… */
const FIGMA = /^https:\/\/([\w-]+\.)*figma\.com\/([\w-]+)\/([0-9a-zA-Z]{22,128})(?:\/.*)?$/;
function figma(u: URL): EmbedInfo | null {
  u.protocol = 'https:';
  const href = u.href;
  if (!FIGMA.test(href)) return null;
  return {
    provider: 'figma',
    service: 'Figma',
    url: href,
    src: `https://www.figma.com/embed?embed_host=weave&url=${encodeURIComponent(href)}`,
    height: 450,
    allow: 'clipboard-write; fullscreen',
  };
}

function loom(u: URL): EmbedInfo | null {
  if (host(u) !== 'loom.com') return null;
  const [kind, id] = segments(u);
  if (!['share', 'embed'].includes(kind) || !id || !/^[a-zA-Z0-9]+$/.test(id)) return null;
  return {
    provider: 'loom',
    service: 'Loom',
    url: `https://www.loom.com/share/${id}`,
    src: `https://www.loom.com/embed/${id}`,
    ratio: 16 / 9,
    allow: VIDEO_ALLOW,
  };
}

const GH_NAME = /^[A-Za-z0-9_.-]+$/;
function github(u: URL): EmbedInfo | null {
  if (host(u) !== 'github.com') return null;
  const [owner, repo, kind, num] = segments(u);
  if (!owner || !repo || !GH_NAME.test(owner) || !GH_NAME.test(repo.replace(/\.git$/, ''))) return null;
  const name = repo.replace(/\.git$/, '');
  let ref: GithubRef = { owner, repo: name, kind: 'repo' };
  if ((kind === 'issues' || kind === 'pull' || kind === 'pulls') && num && /^\d+$/.test(num))
    ref = { owner, repo: name, kind: kind === 'issues' ? 'issue' : 'pull', number: Number(num) };
  const path = ref.kind === 'repo' ? '' : `/${ref.kind === 'issue' ? 'issues' : 'pull'}/${ref.number}`;
  return { provider: 'github', service: 'GitHub', url: `https://github.com/${owner}/${name}${path}`, github: ref };
}

/** Services "Embed" knows by name, then any other https page. */
function iframe(u: URL): EmbedInfo | null {
  const h = host(u);
  const seg = segments(u);
  const known = (service: string, src: string, extra: Partial<EmbedInfo> = {}): EmbedInfo => ({
    provider: 'iframe',
    service,
    url: u.href,
    src,
    height: 480,
    ...extra,
  });
  if (h === 'docs.google.com' && ['document', 'spreadsheets', 'presentation', 'forms'].includes(seg[0]) && seg[1] === 'd' && seg[2]) {
    const id = encodeURIComponent(seg[2]);
    const label = { document: 'Google Docs', spreadsheets: 'Google Sheets', presentation: 'Google Slides', forms: 'Google Forms' }[seg[0]]!;
    const src = seg[0] === 'forms' ? `https://docs.google.com/forms/d/${id}/viewform?embedded=true` : `https://docs.google.com/${seg[0]}/d/${id}/preview`;
    return known(label, src, { height: 600 });
  }
  if (h === 'drive.google.com') {
    if (seg[0] === 'file' && seg[1] === 'd' && seg[2]) return known('Google Drive', `https://drive.google.com/file/d/${encodeURIComponent(seg[2])}/preview`);
    const folder = seg[0] === 'drive' && seg.at(-2) === 'folders' ? seg.at(-1) : undefined;
    if (folder) return known('Google Drive', `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folder)}#list`);
  }
  if (h === 'open.spotify.com') {
    const parts = seg[0]?.startsWith('intl-') ? seg.slice(1) : seg;
    const [kind, id] = parts[0] === 'embed' ? parts.slice(1) : parts;
    if (['track', 'album', 'playlist', 'artist', 'episode', 'show'].includes(kind) && id && /^[A-Za-z0-9]+$/.test(id))
      return known('Spotify', `https://open.spotify.com/embed/${kind}/${id}`, {
        height: kind === 'track' || kind === 'episode' ? 152 : 352,
        allow: 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture',
      });
  }
  if (h === 'miro.com' && seg[0] === 'app' && (seg[1] === 'board' || seg[1] === 'live-embed') && seg[2])
    return known('Miro', `https://miro.com/app/live-embed/${encodeURIComponent(seg[2])}/`, { allow: 'clipboard-read; clipboard-write; fullscreen' });
  if (h === 'excalidraw.com') return known('Excalidraw', `https://excalidraw.com/${u.hash}`, { allow: 'clipboard-read; clipboard-write; fullscreen' });
  if (h === 'bilibili.com' || h === 'player.bilibili.com') {
    const bv = /(BV[0-9A-Za-z]{10})/.exec(u.href)?.[1];
    if (bv) return known('Bilibili', `https://player.bilibili.com/player.html?bvid=${bv}&autoplay=0`, { height: undefined, ratio: 16 / 9, allow: VIDEO_ALLOW });
  }
  // the specific players get their own blocks, but a link to them still embeds here
  for (const p of [youtube, loom]) {
    const hit = p(new URL(u.href));
    if (hit) return { ...hit, provider: 'iframe' };
  }
  if (u.protocol !== 'https:') return null; // a generic page is only framed over https
  return known(h, u.href, { height: 400 });
}

const PARSERS: Record<EmbedProvider, (u: URL) => EmbedInfo | null> = { iframe, youtube, github, figma, loom };

/** What an embed block of `provider` shows for `raw`, or null when the link isn't one it can embed. */
export function parseEmbed(raw: string | undefined, provider: EmbedProvider): EmbedInfo | null {
  const u = raw ? parse(raw) : null;
  if (!u || !PARSERS[provider]) return null;
  return PARSERS[provider](u);
}

/** Names and paste hints for each embed kind. */
export const EMBED_META: Record<EmbedProvider, { label: string; placeholder: string; error: string }> = {
  iframe: { label: 'Embed', placeholder: 'Paste a link (Google Drive, Spotify, Miro…)', error: 'Enter an https link to embed' },
  youtube: { label: 'YouTube', placeholder: 'Paste a YouTube video link', error: 'That isn’t a YouTube video link' },
  github: {
    label: 'GitHub',
    placeholder: 'Paste a GitHub repository, issue or pull request link',
    error: 'That isn’t a GitHub repository, issue or pull request link',
  },
  figma: { label: 'Figma', placeholder: 'Paste a Figma file link', error: 'That isn’t a Figma file link' },
  loom: { label: 'Loom', placeholder: 'Paste a Loom video link', error: 'That isn’t a Loom video link' },
};

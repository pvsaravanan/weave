import { useState } from 'react';
import { AppWindow, CircleDot, ExternalLink, Figma, GitPullRequest, Github, Play, Video, X, Youtube } from 'lucide-react';
import type { EmbedProvider } from '@weave/model/types';
import { blockOps } from '@weave/store/ops';
import { EMBED_META, parseEmbed } from '@weave/core/embeds';
import type { BlockProps } from './Block';

export const EMBED_ICON: Record<EmbedProvider, typeof Youtube> = { iframe: AppWindow, youtube: Youtube, github: Github, figma: Figma, loom: Video };

/**
 * A web embed. Nothing is loaded from the other site until "Load" is clicked (each time the doc is
 * opened), so a doc can be read offline and without telling third parties.
 */
export function EmbedBlock({ docId, noteId, block, readOnly }: BlockProps) {
  const ops = blockOps(docId, noteId);
  const provider: EmbedProvider = block.embed ?? 'iframe';
  const meta = EMBED_META[provider] ?? EMBED_META.iframe;
  const Icon = EMBED_ICON[provider] ?? AppWindow;
  const [draft, setDraft] = useState('');
  const [bad, setBad] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const info = parseEmbed(block.url, provider);

  if (!block.url) {
    return (
      <form
        className="file-empty bookmark-empty embed-empty"
        contentEditable={false}
        onSubmit={(e) => {
          e.preventDefault();
          const hit = parseEmbed(draft, provider);
          if (!hit) return setBad(true);
          ops.update(block.id, { url: hit.url });
        }}
      >
        <Icon size={18} />
        <input
          className={`input sm${bad ? ' invalid' : ''}`}
          placeholder={meta.placeholder}
          aria-label={meta.placeholder}
          value={draft}
          disabled={readOnly}
          autoFocus
          onChange={(e) => (setDraft(e.target.value), setBad(false))}
        />
        <button className="btn" disabled={readOnly || !draft.trim()}>
          Embed
        </button>
        {bad && <span className="file-empty-hint error">{meta.error}</span>}
      </form>
    );
  }

  // a stored link that no longer parses (e.g. edited data): show it, but never frame it
  if (!info) {
    return (
      <div className="embed-card embed-broken" contentEditable={false}>
        <div className="embed-head">
          <Icon size={16} />
          <span className="embed-service">{meta.label}</span>
          <span className="embed-url truncate">{block.url}</span>
        </div>
        <div className="embed-note">This link can’t be embedded.</div>
      </div>
    );
  }

  const open = (
    <a className="icon-btn sm" href={info.url} target="_blank" rel="noopener noreferrer" title="Open original" aria-label="Open original">
      <ExternalLink size={14} />
    </a>
  );

  if (info.github) {
    const g = info.github;
    const KindIcon = g.kind === 'pull' ? GitPullRequest : g.kind === 'issue' ? CircleDot : Github;
    return (
      <div className="embed-card embed-github" contentEditable={false}>
        <span className="file-icon">
          <KindIcon size={18} />
        </span>
        <a className="embed-github-body" href={info.url} target="_blank" rel="noopener noreferrer">
          <span className="embed-github-title">
            {g.owner}/{g.repo}
            {g.number !== undefined && <span className="embed-github-num"> #{g.number}</span>}
          </span>
          <span className="embed-github-kind">{g.kind === 'pull' ? 'Pull request' : g.kind === 'issue' ? 'Issue' : 'Repository'} · github.com</span>
        </a>
        {open}
      </div>
    );
  }

  const host = new URL(info.src!).hostname.replace(/^www\./, '');
  const frameStyle = info.ratio ? { aspectRatio: String(info.ratio) } : { height: info.height ?? 400 };
  return (
    <div className={`embed-card embed-${provider}`} contentEditable={false}>
      <div className="embed-head">
        <Icon size={16} />
        <span className="embed-service">{info.service}</span>
        <a className="embed-url truncate" href={info.url} target="_blank" rel="noopener noreferrer" title={info.url}>
          {info.url.replace(/^https?:\/\/(www\.)?/, '')}
        </a>
        {loaded && (
          <button className="icon-btn sm" title="Unload" aria-label="Unload embed" onClick={() => setLoaded(false)}>
            <X size={14} />
          </button>
        )}
        {open}
      </div>
      <div className="embed-frame" style={frameStyle}>
        {loaded ? (
          <iframe
            src={info.src}
            title={`${info.service} embed`}
            allow={info.allow}
            allowFullScreen
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation allow-forms"
          />
        ) : (
          <button className="embed-load" onClick={() => setLoaded(true)}>
            <span className="embed-load-icon">
              <Play size={18} />
            </span>
            <span className="embed-load-title">Load {info.service}</span>
            <span className="embed-load-note">Loads content from {host}</span>
          </button>
        )}
      </div>
    </div>
  );
}

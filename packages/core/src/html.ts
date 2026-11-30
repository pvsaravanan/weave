const ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'CODE', 'A', 'BR', 'MARK', 'SPAN']);
const RENAME: Record<string, string> = { STRONG: 'b', EM: 'i', STRIKE: 's', DEL: 's' };

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Strip any HTML down to the inline subset the editor understands. */
export function sanitizeInline(html: string): string {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const out = document.createElement('div');
  const walk = (src: Node, dst: Node) => {
    src.childNodes.forEach((n) => {
      if (n.nodeType === Node.TEXT_NODE) {
        dst.appendChild(document.createTextNode((n.textContent ?? '').replace(/\s+/g, ' ')));
        return;
      }
      if (n.nodeType !== Node.ELEMENT_NODE) return;
      const el = n as HTMLElement;
      const tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') return;
      if (!ALLOWED_TAGS.has(tag)) {
        walk(el, dst);
        return;
      }
      if (tag === 'SPAN' && !el.classList.contains('doc-ref')) {
        walk(el, dst);
        return;
      }
      const clean = document.createElement(RENAME[tag] ?? tag.toLowerCase());
      if (tag === 'A') {
        const href = el.getAttribute('href') ?? '';
        if (/^(https?:|mailto:|#)/i.test(href)) clean.setAttribute('href', href);
      }
      if (tag === 'SPAN') {
        clean.className = 'doc-ref';
        clean.setAttribute('data-doc-id', el.getAttribute('data-doc-id') ?? '');
        clean.setAttribute('contenteditable', 'false');
      }
      if (tag === 'MARK') {
        const c = el.getAttribute('data-color');
        if (c) clean.setAttribute('data-color', c);
      }
      dst.appendChild(clean);
      walk(el, clean);
    });
  };
  walk(tpl.content, out);
  return out.innerHTML;
}

export function htmlToText(html: string): string {
  if (!html) return '';
  if (!/[<&]/.test(html)) return html.replace(/\u200b/g, '');
  const tpl = document.createElement('template');
  tpl.innerHTML = html.replace(/<br\s*\/?>/gi, '\n');
  return (tpl.content.textContent ?? '').replace(/\u200b/g, '');
}

const STORED_KEEP = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'CODE', 'A', 'BR', 'MARK', 'SPAN', 'FONT', 'DIV', 'P', 'SUB', 'SUP']);
const STORED_DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'SVG', 'MATH', 'TEMPLATE', 'IMG', 'VIDEO', 'AUDIO', 'SOURCE', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT']);
const STORED_ATTRS = new Set(['href', 'class', 'style', 'data-doc-id', 'data-color', 'contenteditable']);

/**
 * Make stored block HTML safe to render, without changing anything the editor produced itself.
 * Returns the input unchanged when nothing had to be removed, so rendering it never alters content.
 */
export function sanitizeStoredHtml(html: string): string {
  if (!html || !html.includes('<')) return html;
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  let changed = false;
  const clean = (parent: Node) => {
    for (const n of Array.from(parent.childNodes)) {
      if (n.nodeType === Node.TEXT_NODE) continue;
      if (n.nodeType !== Node.ELEMENT_NODE) {
        parent.removeChild(n);
        changed = true;
        continue;
      }
      const el = n as Element;
      const tag = el.tagName;
      if (STORED_DROP.has(tag)) {
        parent.removeChild(el);
        changed = true;
        continue;
      }
      if (!STORED_KEEP.has(tag)) {
        clean(el);
        while (el.firstChild) parent.insertBefore(el.firstChild, el);
        parent.removeChild(el);
        changed = true;
        continue;
      }
      for (const a of Array.from(el.attributes)) {
        const name = a.name.toLowerCase();
        if (!STORED_ATTRS.has(name) || (name === 'href' && !/^(https?:|mailto:|#)/i.test(a.value.trim()))) {
          el.removeAttribute(a.name);
          changed = true;
        }
      }
      clean(el);
    }
  };
  clean(tpl.content);
  return changed ? tpl.innerHTML : html;
}

/**
 * Allow-list for URLs taken from imported or stored data. Returns undefined when the URL is unsafe.
 * 'image' URLs are only ever used as <img src>: an image loaded that way can't run scripts or
 * fetch anything, SVG included, so data:image/* (the feature tour's SVG illustrations) is fine.
 */
export function safeUrl(url: string | undefined, kinds: 'link' | 'image'): string | undefined {
  if (!url) return undefined;
  const u = url.trim();
  const ok =
    kinds === 'link'
      ? /^(https?:|mailto:)/i.test(u)
      : /^https?:/i.test(u) || /^data:image\//i.test(u) || /^blob:/i.test(u);
  return ok ? u : undefined;
}

export function docRefsIn(html: string): string[] {
  const ids: string[] = [];
  const re = /data-doc-id="([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) ids.push(m[1]);
  return ids;
}

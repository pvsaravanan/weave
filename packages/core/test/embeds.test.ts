import { describe, expect, it } from 'vitest';
import { parseEmbed } from '../src/embeds';

describe('web embeds', () => {
  it('YouTube: watch, short, shorts and embed links, with the start time; no-cookie player', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'youtu.be/dQw4w9WgXcQ',
      'https://m.youtube.com/shorts/dQw4w9WgXcQ',
      'http://youtube.com/embed/dQw4w9WgXcQ',
    ])
      expect(parseEmbed(url, 'youtube')?.src).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(parseEmbed('https://youtu.be/dQw4w9WgXcQ?t=1m5s', 'youtube')).toMatchObject({
      src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=65',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=65',
      ratio: 16 / 9,
    });
    expect(parseEmbed('https://www.youtube.com/watch?v=short', 'youtube')).toBeNull();
    expect(parseEmbed('https://vimeo.com/123', 'youtube')).toBeNull();
  });

  it('Figma, Loom and GitHub', () => {
    const f = 'https://www.figma.com/design/AbCdEfGhIjKlMnOpQrStUv/My-file?node-id=1-2';
    expect(parseEmbed(f, 'figma')?.src).toBe(`https://www.figma.com/embed?embed_host=weave&url=${encodeURIComponent(f)}`);
    expect(parseEmbed('https://figma.com/design/short', 'figma')).toBeNull();
    expect(parseEmbed('https://www.loom.com/share/abc123DEF', 'loom')?.src).toBe('https://www.loom.com/embed/abc123DEF');
    expect(parseEmbed('https://github.com/octocat/hello-world/pull/42', 'github')).toMatchObject({
      url: 'https://github.com/octocat/hello-world/pull/42',
      github: { owner: 'octocat', repo: 'hello-world', kind: 'pull', number: 42 },
    });
    expect(parseEmbed('github.com/a/b/issues/7', 'github')?.github).toEqual({ owner: 'a', repo: 'b', kind: 'issue', number: 7 });
    expect(parseEmbed('https://github.com/a/b.git', 'github')?.github).toEqual({ owner: 'a', repo: 'b', kind: 'repo' });
    expect(parseEmbed('https://github.com/a', 'github')).toBeNull();
    expect(parseEmbed('https://github.com/a/b', 'github')?.src).toBeUndefined(); // a card, never a frame
  });

  it('Embed: named services get their embed address, other https pages are framed as they are', () => {
    expect(parseEmbed('https://docs.google.com/document/d/abc_123/edit?usp=sharing', 'iframe')).toMatchObject({
      service: 'Google Docs',
      src: 'https://docs.google.com/document/d/abc_123/preview',
    });
    expect(parseEmbed('https://drive.google.com/file/d/xyz/view', 'iframe')?.src).toBe('https://drive.google.com/file/d/xyz/preview');
    expect(parseEmbed('https://drive.google.com/drive/folders/F1', 'iframe')?.src).toBe('https://drive.google.com/embeddedfolderview?id=F1#list');
    expect(parseEmbed('https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC', 'iframe')).toMatchObject({
      service: 'Spotify',
      src: 'https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC',
      height: 152,
    });
    expect(parseEmbed('https://miro.com/app/board/uXjV=/', 'iframe')?.src).toBe('https://miro.com/app/live-embed/uXjV%3D/');
    expect(parseEmbed('https://www.bilibili.com/video/BV1GJ411x7h7', 'iframe')?.src).toContain('bvid=BV1GJ411x7h7');
    expect(parseEmbed('https://example.com/widget?a=1', 'iframe')).toMatchObject({ service: 'example.com', src: 'https://example.com/widget?a=1' });
  });

  it('never frames anything but https', () => {
    expect(parseEmbed('http://example.com/page', 'iframe')).toBeNull();
    expect(parseEmbed('javascript:alert(1)', 'iframe')).toBeNull();
    expect(parseEmbed('data:text/html,<b>x</b>', 'iframe')).toBeNull();
    expect(parseEmbed('file:///etc/passwd', 'youtube')).toBeNull();
    expect(parseEmbed('not a url', 'iframe')).toBeNull();
    expect(parseEmbed(undefined, 'loom')).toBeNull();
    // even a known service found through http is served from its https embed address
    expect(parseEmbed('http://www.youtube.com/watch?v=dQw4w9WgXcQ', 'iframe')?.src?.startsWith('https://')).toBe(true);
  });
});

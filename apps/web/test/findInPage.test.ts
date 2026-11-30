import { describe, expect, it } from 'vitest';
import { findMatches } from '../src/pages/FindInPage';

describe('find in page', () => {
  it('finds every case-insensitive match in doc text, in order', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>Plan the <b>launch</b>. Launch day!</p><p>pre-launch checklist</p>';
    const hits = findMatches(root, 'LAUNCH');
    expect(hits.map((r) => r.toString())).toEqual(['launch', 'Launch', 'launch']);
    expect(hits[1].startContainer.textContent).toBe('. Launch day!');
  });

  it('skips controls and the find bar itself', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<p>alpha</p><button>alpha</button><div class="find-bar"><span>alpha</span></div><div class="block-gutter">alpha</div><span aria-hidden="true">alpha</span>';
    expect(findMatches(root, 'alpha')).toHaveLength(1);
  });

  it('finds nothing for an empty query and handles overlapping text', () => {
    const root = document.createElement('div');
    root.textContent = 'aaaa';
    expect(findMatches(root, '')).toEqual([]);
    expect(findMatches(root, 'aa')).toHaveLength(2); // non-overlapping, like the browser's find
  });
});

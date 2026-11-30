/*
 * Shows the "grabbing" hand for the whole drag: pressing on anything whose cursor is the grab
 * hand switches the page to the closed hand until the press ends. CSS :active alone can't do
 * this — it stops applying once the pointer leaves the element mid-drag.
 */
let hands: Set<string> | null = null;

/** The computed forms of var(--cursor-grab) and var(--cursor-grabbing), read once from a probe. */
function handCursors(): Set<string> {
  if (!hands) {
    const probe = document.createElement('span');
    probe.hidden = true;
    document.body.appendChild(probe);
    hands = new Set(
      ['var(--cursor-grab)', 'var(--cursor-grabbing)'].map((v) => {
        probe.style.cursor = v;
        return getComputedStyle(probe).cursor;
      }),
    );
    probe.remove();
  }
  return hands;
}

export function installGrabCursor() {
  const root = document.documentElement;
  const end = () => root.classList.remove('is-grabbing');
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      // :active may already apply at this point, so the element can report either hand
      if (handCursors().has(getComputedStyle(e.target).cursor)) root.classList.add('is-grabbing');
    },
    true,
  );
  for (const type of ['pointerup', 'pointercancel', 'dragend', 'drop'] as const) window.addEventListener(type, end, true);
  // only the window losing focus (e.g. switching apps mid-drag) — not an element blurring on press
  window.addEventListener('blur', (e) => e.target === window && end());
}

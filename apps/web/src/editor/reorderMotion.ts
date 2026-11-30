import { flushSync } from 'react-dom';

/*
 * Smooth block reordering (FLIP): measure every block, apply the move, measure again, then
 * play each block from where it was to where it is now. Neighbours slide into their new
 * places; the moved block settles in at its drop spot (it was already carried there by the
 * drag, so it doesn't fly across the page).
 *
 * Only for pointer-initiated moves (drag and drop, menu clicks). Typed commands stay instant.
 */

const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)'; // moving on screen
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'; // settling in
const SLIDE_MS = 250;
const SETTLE_MS = 200;

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function blockRects(scope: ParentNode): Map<string, { el: HTMLElement; top: number }> {
  const out = new Map<string, { el: HTMLElement; top: number }>();
  scope.querySelectorAll<HTMLElement>('.block[data-block-id]').forEach((el) => {
    // includes any in-flight transform, so a move during an animation continues from where it is
    out.set(el.dataset.blockId!, { el, top: el.getBoundingClientRect().top });
  });
  return out;
}

/** Run `move` (a store update that reorders blocks) and animate the result. */
export function animateReorder(moved: string | string[], move: () => void, scope: ParentNode = document) {
  const movedIds = new Set(typeof moved === 'string' ? [moved] : moved);
  const before = blockRects(scope);
  for (const { el } of before.values()) for (const a of el.getAnimations()) if (a.id === 'reorder') a.cancel();
  flushSync(move); // commit the new order now so it can be measured
  const after = blockRects(scope);
  const reduce = reduceMotion();

  for (const [id, { el, top }] of after) {
    if (movedIds.has(id)) {
      el.classList.remove('dragging'); // otherwise it would dim again until the drag fully ends
      // reduced motion: a gentle fade instead of movement
      const frames = reduce
        ? [{ opacity: 0.4 }, { opacity: 1 }]
        : [{ opacity: 0.4, transform: 'scale(0.98)' }, { opacity: 1, transform: 'none' }];
      el.animate(frames, { duration: reduce ? 150 : SETTLE_MS, easing: EASE_OUT, id: 'reorder' });
      continue;
    }
    const was = before.get(id);
    if (!was || reduce) continue;
    const dy = was.top - top;
    if (Math.abs(dy) < 0.5) continue;
    el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: SLIDE_MS, easing: EASE_IN_OUT, id: 'reorder' });
  }
}

import { useRef } from 'react';

/**
 * Hover-to-highlight for keyboard-driven lists (command palettes, slash menus).
 *
 * Browsers fire mouseenter/mouseover when a list appears under a *stationary* pointer, which
 * would silently move the keyboard selection (and make Enter pick the wrong item). This only
 * reacts once the pointer has actually moved since the list opened.
 */
export function usePointerHover(onHover: (index: number) => void) {
  const last = useRef<{ x: number; y: number } | null>(null);
  return (index: number) => ({
    onMouseMove: (e: React.MouseEvent) => {
      const prev = last.current;
      last.current = { x: e.clientX, y: e.clientY };
      // the first event only records where the pointer is; a later one with new coordinates is real movement
      if (!prev || (prev.x === e.clientX && prev.y === e.clientY)) return;
      onHover(index);
    },
  });
}

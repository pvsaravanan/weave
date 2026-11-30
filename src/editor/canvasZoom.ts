import { createContext } from 'react';

/**
 * The whiteboard's zoom once it has settled (1 outside edgeless mode). Blocks that draw bitmaps,
 * like PDF pages, use it to render at the on-screen size so they stay sharp when zoomed in.
 */
export const CanvasZoom = createContext(1);

import type { BlockType } from './types';

/** Heading block types, from the largest (h1) to the smallest (h6). */
export const HEADING_TYPES = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const satisfies readonly BlockType[];
export type HeadingType = (typeof HEADING_TYPES)[number];

/** 1–6 for a heading block type, 0 for anything else. */
export function headingLevel(type: BlockType): number {
  const i = (HEADING_TYPES as readonly BlockType[]).indexOf(type);
  return i + 1;
}

/** The heading type for a level; levels outside 1–6 are clamped. */
export function headingType(level: number): HeadingType {
  return HEADING_TYPES[Math.min(6, Math.max(1, Math.round(level))) - 1];
}

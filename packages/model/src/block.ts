import { v7 as uuidv7 } from 'uuid';
import type { Json } from './json';
import type { RichText } from './rich-text';

export type BlockType =
  | 'page'
  | 'note'
  | 'paragraph'
  | 'heading'
  | 'bulleted'
  | 'numbered'
  | 'todo'
  | 'quote'
  | 'divider';

export type Block = {
  id: string;
  type: BlockType;
  parent: string | null;
  children: string[];
  props: Record<string, Json>;
  text: RichText;
};

export function createBlock(type: Exclude<BlockType, 'page'>, parent: string): Block {
  return { id: uuidv7(), type, parent, children: [], props: {}, text: [] };
}

export function createPageBlock(docId: string): Block {
  return { id: docId, type: 'page', parent: null, children: [], props: {}, text: [] };
}

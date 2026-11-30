import type { Block } from '@weave/model/types';
import { uid } from './id';
import { copyDatabase } from './database';

/**
 * A copy of a block for duplicating a block, a doc or canvas notes: a new id, and an independent
 * database (see copyDatabase). Attachments keep pointing at the same stored bytes, which is safe —
 * files are shared and only deleted when nothing refers to them.
 */
export function copyBlock(b: Block): Block {
  const c: Block = JSON.parse(JSON.stringify(b));
  c.id = uid();
  if (b.db) c.db = copyDatabase(b.db);
  return c;
}

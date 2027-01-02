import { v7 as uuidv7 } from 'uuid';

export type RecordType = 'workspace' | 'doc' | 'tag' | 'collection' | 'person' | 'attachment';

export type RecordBase = {
  id: string;
  type: RecordType;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  version: number;
};

export function createRecordBase(): Omit<RecordBase, 'type'> {
  const now = Date.now();

  return {
    id: uuidv7(),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    version: 1,
  };
}

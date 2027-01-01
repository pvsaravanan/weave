import { v7 as uuidv7 } from 'uuid';

export type RecordBase = {
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  version: number;
};

export function createRecordBase(): RecordBase {
  const now = Date.now();

  return {
    id: uuidv7(),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    version: 1,
  };
}

import { createRecordBase, type RecordBase } from './record';

export type Collection = RecordBase & {
  workspaceId: string;
  name: string;
  docIds: string[];
};

export function createCollection(workspaceId: string, name: string): Collection {
  return { ...createRecordBase(), workspaceId, name, docIds: [] };
}

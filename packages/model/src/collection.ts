import { createRecordBase, type RecordBase } from './record';

export type Collection = RecordBase & {
  type: 'collection';
  workspaceId: string;
  name: string;
  docIds: string[];
};

export function createCollection(workspaceId: string, name: string): Collection {
  return { ...createRecordBase(), type: 'collection', workspaceId, name, docIds: [] };
}

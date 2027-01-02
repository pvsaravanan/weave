import { createRecordBase, type RecordBase } from './record';

export type DocMember = { order: string };

export type Collection = RecordBase & {
  type: 'collection';
  workspaceId: string;
  name: string;
  docs: Record<string, DocMember>;
};

export function createCollection(workspaceId: string, name: string): Collection {
  return { ...createRecordBase(), type: 'collection', workspaceId, name, docs: {} };
}

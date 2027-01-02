import { createRecordBase, type RecordBase } from './record';

export type Tag = RecordBase & {
  type: 'tag';
  workspaceId: string;
  name: string;
  color: string;
};

export function createTag(workspaceId: string, name: string, color: string): Tag {
  return { ...createRecordBase(), type: 'tag', workspaceId, name, color };
}

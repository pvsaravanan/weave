import { createRecordBase, type RecordBase } from './record';

export type Person = RecordBase & {
  type: 'person';
  workspaceId: string;
  name: string;
  color: string;
};

export function createPerson(workspaceId: string, name: string, color: string): Person {
  return { ...createRecordBase(), type: 'person', workspaceId, name, color };
}

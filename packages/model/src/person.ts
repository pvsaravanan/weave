import { createRecordBase, type RecordBase } from './record';

export type Person = RecordBase & {
  workspaceId: string;
  name: string;
  color: string;
};

export function createPerson(workspaceId: string, name: string, color: string): Person {
  return { ...createRecordBase(), workspaceId, name, color };
}

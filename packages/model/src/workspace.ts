import { createRecordBase, type RecordBase } from './record';

export type Workspace = RecordBase & {
  name: string;
};

export function createWorkspace(name: string): Workspace {
  return { ...createRecordBase(), name };
}

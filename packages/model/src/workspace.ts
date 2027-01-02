import type { DocProperty } from './doc-property';
import { createRecordBase, type RecordBase } from './record';

export type Workspace = RecordBase & {
  type: 'workspace';
  name: string;
  docProperties: DocProperty[];
};

export function createWorkspace(name: string): Workspace {
  return { ...createRecordBase(), type: 'workspace', name, docProperties: [] };
}

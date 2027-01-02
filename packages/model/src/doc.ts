import type { Json } from './json';
import { createRecordBase, type RecordBase } from './record';

export type DocIcon =
  { kind: 'emoji'; emoji: string } | { kind: 'line'; name: string; color: string };

export type Doc = RecordBase & {
  type: 'doc';
  workspaceId: string;
  title: string;
  icon: DocIcon | null;
  tags: Record<string, true>;
  favourite: boolean;
  isTemplate: boolean;
  journalDate: string | null;
  databaseId: string | null;
  order: string | null;
  values: Record<string, Json>;
};

export function createDoc(workspaceId: string, title = ''): Doc {
  return {
    ...createRecordBase(),
    type: 'doc',
    workspaceId,
    title,
    icon: null,
    tags: {},
    favourite: false,
    isTemplate: false,
    journalDate: null,
    databaseId: null,
    order: null,
    values: {},
  };
}

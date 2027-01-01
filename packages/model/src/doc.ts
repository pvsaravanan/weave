import { createRecordBase, type RecordBase } from './record';

export type DocIcon =
  { kind: 'emoji'; emoji: string } | { kind: 'line'; name: string; color: string };

export type Doc = RecordBase & {
  workspaceId: string;
  title: string;
  icon: DocIcon | null;
  tagIds: string[];
  favourite: boolean;
  isTemplate: boolean;
  journalDate: string | null;
  databaseId: string | null;
  order: number | null;
  values: Record<string, unknown>;
};

export function createDoc(workspaceId: string, title = ''): Doc {
  return {
    ...createRecordBase(),
    workspaceId,
    title,
    icon: null,
    tagIds: [],
    favourite: false,
    isTemplate: false,
    journalDate: null,
    databaseId: null,
    order: null,
    values: {},
  };
}

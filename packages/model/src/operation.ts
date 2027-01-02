import type { Attachment } from './attachment';
import type { Collection } from './collection';
import type { Doc } from './doc';
import type { Person } from './person';
import type { RecordBase, RecordType } from './record';
import type { Tag } from './tag';
import type { Workspace } from './workspace';

export type AnyRecord = Workspace | Doc | Tag | Collection | Person | Attachment;

/** The fields an update may set: the record's own fields, never the base fields (id, type, timestamps, version). */
export type Changes<R extends AnyRecord = AnyRecord> = R extends AnyRecord
  ? Partial<Omit<R, keyof RecordBase>>
  : never;

type UpdateOperation = {
  [R in AnyRecord as R['type']]: {
    kind: 'update';
    type: R['type'];
    id: string;
    changes: Changes<R>;
  };
}[RecordType];

export type Operation =
  | { kind: 'create'; record: AnyRecord }
  | UpdateOperation
  | { kind: 'softDelete' | 'restore' | 'purge'; type: RecordType; id: string }
  | { kind: 'content'; docId: string; update: Uint8Array };

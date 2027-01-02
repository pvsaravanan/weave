import type { Attachment } from './attachment';
import type { Collection } from './collection';
import type { Doc } from './doc';
import type { Json } from './json';
import type { Person } from './person';
import type { RecordType } from './record';
import type { Tag } from './tag';
import type { Workspace } from './workspace';

export type AnyRecord = Workspace | Doc | Tag | Collection | Person | Attachment;

export type Changes = Record<string, Json>;

export type Operation =
  | { kind: 'create'; record: AnyRecord }
  | { kind: 'update'; type: RecordType; id: string; changes: Changes }
  | { kind: 'softDelete' | 'restore' | 'purge'; type: RecordType; id: string }
  | { kind: 'content'; docId: string; update: Uint8Array };

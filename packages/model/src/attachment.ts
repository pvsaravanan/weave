import { createRecordBase, type RecordBase } from './record';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

export type Attachment = RecordBase & {
  type: 'attachment';
  docId: string;
  name: string;
  mimeType: string;
  size: number;
};

export function createAttachment(
  docId: string,
  name: string,
  mimeType: string,
  size: number,
): Attachment {
  if (size > MAX_ATTACHMENT_BYTES) {
    throw new Error('Attachment is larger than 25 MB');
  }

  return { ...createRecordBase(), type: 'attachment', docId, name, mimeType, size };
}

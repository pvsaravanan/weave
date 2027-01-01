import { createRecordBase, type RecordBase } from './record';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

export type Attachment = RecordBase & {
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

  return { ...createRecordBase(), docId, name, mimeType, size };
}

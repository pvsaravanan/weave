import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAttachment,
  createBlock,
  createCollection,
  createDoc,
  createDocProperty,
  createPageBlock,
  createPerson,
  createTag,
  createWorkspace,
  MAX_ATTACHMENT_BYTES,
} from './index';

const NOW = Date.parse('2026-01-15T10:00:00Z');
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

const records = [
  {
    create: () => createWorkspace('Home'),
    fields: { type: 'workspace', name: 'Home', docProperties: {} },
  },
  {
    create: () => createDoc('workspace-1', 'Trip plan'),
    fields: {
      type: 'doc',
      workspaceId: 'workspace-1',
      title: 'Trip plan',
      icon: null,
      tags: {},
      favourite: false,
      isTemplate: false,
      journalDate: null,
      databaseId: null,
      order: null,
      values: {},
    },
  },
  {
    create: () => createTag('workspace-1', 'Ideas', 'blue'),
    fields: { type: 'tag', workspaceId: 'workspace-1', name: 'Ideas', color: 'blue' },
  },
  {
    create: () => createCollection('workspace-1', 'Trips'),
    fields: { type: 'collection', workspaceId: 'workspace-1', name: 'Trips', docs: {} },
  },
  {
    create: () => createPerson('workspace-1', 'Asha', 'green'),
    fields: { type: 'person', workspaceId: 'workspace-1', name: 'Asha', color: 'green' },
  },
  {
    create: () => createAttachment('doc-1', 'map.png', 'image/png', 1024),
    fields: {
      type: 'attachment',
      docId: 'doc-1',
      name: 'map.png',
      mimeType: 'image/png',
      size: 1024,
    },
  },
];

describe.each(records)('a new $fields.type record', ({ create, fields }) => {
  it('has its own fields, and starts at version 1 and not deleted', () => {
    expect(create()).toStrictEqual({
      id: expect.stringMatching(UUID_V7),
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      version: 1,
      ...fields,
    });
  });
});

const withNewIds = [
  ...records.map(({ create, fields }) => ({ name: fields.type, create })),
  { name: 'block', create: () => createBlock('paragraph', 'note-1') },
  { name: 'doc property', create: () => createDocProperty('Due', 'date', 'a0') },
];

describe.each(withNewIds)('ids of a new $name', ({ create }) => {
  it('are unique and in order, even within one millisecond', () => {
    const ids = Array.from({ length: 1000 }, () => create().id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toStrictEqual(ids.toSorted());
  });

  it('sort after the ids made earlier', () => {
    const earlier = create();
    vi.advanceTimersByTime(1);

    expect(create().id > earlier.id).toBe(true);
  });
});

describe('createDoc', () => {
  it('leaves the title empty when none is given', () => {
    expect(createDoc('workspace-1').title).toBe('');
  });

  it('does not share tags or values between docs', () => {
    const first = createDoc('workspace-1');
    first.tags['tag-1'] = true;
    first.values['column-1'] = 'Done';

    const second = createDoc('workspace-1');
    expect(second.tags).toStrictEqual({});
    expect(second.values).toStrictEqual({});
  });
});

describe('createAttachment', () => {
  it('accepts a file of exactly 25 MB', () => {
    expect(MAX_ATTACHMENT_BYTES).toBe(25 * 1024 * 1024);
    expect(createAttachment('doc-1', 'a.zip', 'application/zip', MAX_ATTACHMENT_BYTES).size).toBe(
      MAX_ATTACHMENT_BYTES,
    );
  });

  it('rejects a file that is one byte larger', () => {
    expect(() =>
      createAttachment('doc-1', 'a.zip', 'application/zip', MAX_ATTACHMENT_BYTES + 1),
    ).toThrow('larger than 25 MB');
  });
});

describe('createDocProperty', () => {
  it('keeps its name, type and order', () => {
    expect(createDocProperty('Due', 'date', 'a0')).toStrictEqual({
      id: expect.stringMatching(UUID_V7),
      name: 'Due',
      type: 'date',
      order: 'a0',
    });
  });
});

describe('blocks', () => {
  it('start empty under their parent', () => {
    expect(createBlock('todo', 'note-1')).toStrictEqual({
      id: expect.stringMatching(UUID_V7),
      type: 'todo',
      parent: 'note-1',
      children: [],
      props: {},
      text: [],
    });
  });

  it('use the id of the doc for the page block, which has no parent', () => {
    const doc = createDoc('workspace-1');

    expect(createPageBlock(doc.id)).toStrictEqual({
      id: doc.id,
      type: 'page',
      parent: null,
      children: [],
      props: {},
      text: [],
    });
  });
});

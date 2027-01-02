# @weave/model

Record types and rules. No I/O. It depends on no other workspace package.

## Public types

| Type                                | What it is                                           |
| ----------------------------------- | ---------------------------------------------------- |
| `RecordBase`, `RecordType`          | The fields every record has, and the kinds of record |
| `Workspace`                         | The top-level container                              |
| `Doc`, `DocIcon`                    | A doc or database row, and its icon                  |
| `DocProperty`, `DocPropertyType`    | A field the workspace adds to every doc              |
| `Tag`                               | A named, coloured label                              |
| `Collection`                        | A hand-picked set of docs                            |
| `Person`                            | A name and colour for assigning rows                 |
| `Attachment`                        | Details of a file stored with a doc                  |
| `RichText`, `TextSpan`              | Text as pieces with formatting                       |
| `Block`, `BlockType`                | One piece of page content                            |
| `Operation`, `AnyRecord`, `Changes` | A change to save                                     |
| `Json`                              | Any value that can be saved as JSON                  |

## Public functions and constants

| Name                   | What it does                                      |
| ---------------------- | ------------------------------------------------- |
| `createWorkspace`      | Makes a workspace                                 |
| `createDoc`            | Makes a doc                                       |
| `createDocProperty`    | Makes a doc property                              |
| `createTag`            | Makes a tag                                       |
| `createCollection`     | Makes an empty collection                         |
| `createPerson`         | Makes a person                                    |
| `createAttachment`     | Makes an attachment, and rejects files over 25 MB |
| `MAX_ATTACHMENT_BYTES` | The attachment size limit                         |
| `createBlock`          | Makes a block under a parent                      |
| `createPageBlock`      | Makes the root block of a page                    |

## Use

```ts
import { createBlock, createDoc, createPageBlock, createWorkspace } from '@weave/model';

const workspace = createWorkspace('Notes');
const doc = createDoc(workspace.id, 'Welcome');
const page = createPageBlock(doc.id);
const heading = createBlock('heading', page.id);
```

## Core concepts

| Concept      | Type, or why there is none                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------- |
| Workspace    | `Workspace`                                                                                           |
| Doc          | `Doc`. Comments have no type yet: nothing uses them before T1.9a, which can add them as a new record. |
| Page mode    | No type. It is a way of viewing a doc.                                                                |
| Canvas mode  | No type. It is a way of viewing a doc.                                                                |
| Element      | `Block`. Canvas kinds come in T4.3a.                                                                  |
| Note         | `Block` of type `note`                                                                                |
| Block        | `Block`                                                                                               |
| Database     | No type yet. It will be a record; T3.1a confirms its design.                                          |
| Row doc      | `Doc` with `databaseId` set                                                                           |
| Person       | `Person`                                                                                              |
| Tag          | `Tag`                                                                                                 |
| Collection   | `Collection`                                                                                          |
| Journal      | `Doc` with `journalDate` set                                                                          |
| Template     | `Doc` with `isTemplate` set                                                                           |
| Doc property | `DocProperty`                                                                                         |
| Attachment   | `Attachment`                                                                                          |
| Trash        | No type. It is the records with `deletedAt` set.                                                      |

# @weave/model

Record types and rules. No I/O. It depends on no other workspace package.

## Core concepts

| Concept      | Type, or why there is none                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------- |
| Workspace    | `Workspace`                                                                                           |
| Doc          | `Doc`. Comments have no type yet: nothing uses them before T1.9a, which can add them as a new record. |
| Page mode    | No type. It is a way of viewing a doc.                                                                |
| Canvas mode  | No type. It is a way of viewing a doc.                                                                |
| Element      | No type yet. Canvas kinds come in T4.3a.                                                              |
| Note         | No type yet. It is a canvas element, which comes in T4.3a.                                            |
| Block        | `Block`                                                                                               |
| Database     | No record type. It is a block; its columns and views come in a later item.                            |
| Row doc      | `Doc` with `databaseId` set                                                                           |
| Person       | `Person`                                                                                              |
| Tag          | `Tag`                                                                                                 |
| Collection   | `Collection`                                                                                          |
| Journal      | `Doc` with `journalDate` set                                                                          |
| Template     | `Doc` with `isTemplate` set                                                                           |
| Doc property | `DocProperty`                                                                                         |
| Attachment   | `Attachment`                                                                                          |
| Trash        | No type. It is the records with `deletedAt` set.                                                      |

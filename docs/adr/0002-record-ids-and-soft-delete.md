# 0002. Use UUIDv7 ids and soft delete for records

- **Status:** Proposed
- **Date:** 2027-01-03
- **Deciders:** Saravanan, Musfira
- **Issue:** #19

## Context

A record is one saved thing that Weave finds without opening a page, such as a doc, a tag or a person. Two choices
about records are hard to change once people have data: how a record gets its id, and what happens when it is deleted.

- Phase 1 has no server, so the browser must create ids by itself, offline.
- Phase 2 adds sync. Two devices that were offline must not have given the same id to different records.
- Links between records store ids, so changing the id format later means rewriting every link.
- Deleted docs go to the trash and can be restored. In Phase 2, a device that was offline must also learn that a
  record was deleted.

Blocks inside a page and doc properties are not records, but they get their ids the same way. How a block is deleted
belongs to the page content layout, so it is not covered here.

## Options considered: ids

### Option A: counting numbers (1, 2, 3)
- Pros: short, in order, built into IndexedDB.
- Cons: two offline devices both create record 5. Sync would have to renumber records and every link to them.

### Option B: UUIDv4 (random)
- Pros: safe to create offline. Browsers have it built in as `crypto.randomUUID()`, so no dependency.
- Cons: the ids have no order, so they say nothing about age, and new rows land all over an index.

### Option C: UUIDv7 (time first, then random)
- Pros: safe to create offline, and later ids sort later. It is a published standard (RFC 9562), so a Phase 2
  database can store it as a normal UUID.
- Cons: browsers do not have it built in, so it needs a small library or our own code. Anyone who sees an id can read
  when the record was created.

## Options considered: deleting

### Option D: remove the row at once
- Pros: simplest, and frees space immediately.
- Cons: no trash and no restore. In Phase 2, a device that still has the row cannot tell "deleted elsewhere" from
  "not synced yet", and may bring it back.

### Option E: move the record to a separate trash table
- Pros: normal lists never see deleted records.
- Cons: each delete and restore moves data between tables, and every lookup by id has two places to check.

### Option F: keep the row and set `deletedAt`
- Pros: restore only clears one field, and links to the record still work. The time shows when it was deleted.
  Sync can send a delete like any other change.
- Cons: every list must leave out deleted records, and deleted data takes space until the trash is emptied.

## Decision

We will use **UUIDv7 ids (C)** and **soft delete with `deletedAt` (F)**.

Ids:

1. Every record, block and doc property id is a UUIDv7, stored as a lowercase string. It is set once and never changed.
   The one exception is the `page` block, which uses the id of its doc.
2. Only the factory functions in `@weave/model` create ids. They use `v7` from the `uuid` package.
3. Whatever creates the ids must keep a counter for ids made in the same millisecond, because the time in a UUIDv7 only
   counts milliseconds. In a trial of 100,000 ids made in a row, about half were out of order without a counter. With
   the `uuid` package, none were.
4. Id order is a convenience, not a promise. If a device's clock is set back and the app is reloaded, new ids sort
   before older ones. Two devices can also disagree about the time. Any order the user sees comes from its own field.

Deleting:

1. A new record has `deletedAt: null`. Deleting sets it to the current time. Restoring sets it back to `null`.
2. Lists leave out deleted records unless the caller asks for them.
3. A row is removed for good only when the user deletes it permanently or empties the trash.

## Consequences

- Good: records can be created offline and synced later without new ids.
- Good: trash and restore need no extra table.
- Bad / costs: UUIDv7 needs the `uuid` dependency until browsers support it.
- Bad / costs: an id shows when its record was created. This matters for exported or shared files, so nothing may
  treat an id as a secret.
- Bad / costs: every new query on records must handle deleted ones. The shared storage tests should cover this.
- Left open for Phase 2: permanent deletion also has to reach other devices, so sync needs to keep a small marker for
  removed records. The sync design decides how.

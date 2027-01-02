# Architecture Decision Records

An ADR records one decision that is hard to reverse: architecture, data format, sync model,
a major dependency, or a process rule. Small choices live in PR descriptions.

## Process

1. **Discuss.** Open a Discussion in the *RFCs* category. The other partner answers within 2 working days.
2. **Write.** The proposer copies `0000-template.md` to `NNNN-short-title.md` (next number) with status `Proposed`,
   on a `docs/<issue#>-adr-<slug>` branch, and opens a PR linking the RFC.
3. **Decide.** Both partners must agree. The PR review is the decision: approval = `Accepted`.
   If you can't agree, follow the disagreement process in CONTRIBUTING.md.
4. **Merge.** Set status to `Accepted` with the date, then merge.
5. **Change later.** Never edit an accepted ADR's decision. Write a new ADR that supersedes it and set the old one
   to `Superseded by NNNN`.

## Index

| # | Title | Status | Date |
| --- | --- | --- | --- |
| 0001 | Record architecture decisions | Accepted | 2026-12-20 |
| 0002 | Use UUIDv7 ids and soft delete for records | Proposed | 2027-01-03 |

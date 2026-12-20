# 0001. Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-20
- **Deciders:** Saravanan, Musfira

## Context

Weave is built by two equal partners. Decisions made in calls or chat get lost, and either of us may later
work on code the other designed. We need a shared, reviewable record of why things are the way they are.

## Decision

We record hard-to-reverse decisions as ADRs in `docs/adr/`, discussed first as an RFC Discussion and accepted
by merging the ADR PR with both partners' agreement.

## Consequences

- Every architecture, data-format or major dependency change starts with an RFC and an ADR.
- Accepted ADRs are not edited; they are superseded by new ones.

# Documentation

Update docs in the same PR as the change. Link to the source of a fact instead of copying it.

| Where | What belongs there |
| --- | --- |
| Root `README.md` | What Weave is and how to run it |
| `CONTRIBUTING.md` | How the two of us work |
| `packages/<name>/README.md` | Purpose, public API and one usage example |
| `docs/adr/` | Decisions that are hard to reverse, and why |
| PR description | Context for one change, including small choices |
| Code comments | Constraints or surprises at that line |

Do not hand-edit `CHANGELOG.md`; release-please writes it. Never add secrets, personal data or private links, because
the repository is public.

## Writing style

- Plain, short sentences. Say what to do, then why if it is not obvious.
- Commands must be copyable and tested. Do not describe planned features as if they exist.

## ADRs

Write one for architecture, data format, the sync model, a major dependency or a process rule. Small choices go in the
PR description.

1. Open a Technical issue labelled `status:needs-decision` and discuss it there.
2. Copy `docs/adr/0000-template.md` to `NNNN-short-title.md`, using the next free number, on a
   `docs/<issue#>-adr-<name>` branch. Status is `Proposed`.
3. Give at least two real options with honest costs. Do not mark an ADR `Accepted` on the developers' behalf.
4. Both partners must agree. The other partner's approval accepts it; then set the status and date, and add it to the
   index in `docs/adr/README.md` before merging.
5. Never rewrite an accepted decision. Write a new ADR and mark the old one `Superseded by NNNN`.

`docs/adr/README.md` still describes an RFC Discussion as the first step. The issue replaces it, and the template's
RFC line can be left out.

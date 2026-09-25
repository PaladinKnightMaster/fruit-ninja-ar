---
name: new-adr
description: Adds the next Architecture Decision Record from the project template, then updates the docs index and changelog. Use when a decision changes or a new architectural choice needs a record.
---

# New ADR

1. List `docs/03-adrs/` and take the next free number after the highest `NNN-*.md`. Skip `000-adr-template.md`.
2. Create `docs/03-adrs/NNN-kebab-title.md` by copying every section in `docs/03-adrs/000-adr-template.md`.
3. Fill Status, Date, Decision owners, Supersedes, Superseded by, Context, Decision, Decision drivers, Considered options, Consequences, Guardrails, Validation, Revisit when, and References.
4. If this supersedes an accepted ADR, set that ADR's **Superseded by** field and leave its Decision text unchanged.
5. Add the ADR link to `docs/INDEX.md` under `03-adrs`.
6. Add a dated bullet to `CHANGELOG.md`.
7. Do not implement the decision in the same step unless the user also asked for the code change.

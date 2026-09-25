---
name: dod-check
description: Walks the Camera Slice Definition of Done for the change type and reports open checklist items. Use before calling a feature, architecture change, visual, or camera change complete.
---

# Definition of Done check

1. Read `docs/05-delivery/04-definition-of-done.md`.
2. Choose every checklist that applies:
   - gameplay or input
   - architectural change
   - visual feature
   - camera or vision change
   - release candidate, only when the user asked for a release check
3. For each item, cite the file, test, or command output that satisfies it. Leave the item open if you cannot.
4. Run `pnpm typecheck`, `pnpm lint`, `pnpm boundaries`, and `pnpm test` when the change includes code.
5. Report open items first. Do not mark the work done while any applicable item is open.

---
name: phase-gate
description: Checks the current roadmap phase exit criteria and milestone acceptance boxes before development advances. Use when asked whether a phase is done or before starting the next phase.
---

# Phase gate

1. Read `docs/05-delivery/01-development-roadmap.md` and `docs/05-delivery/02-milestone-acceptance-criteria.md`.
2. Identify the current phase from the code, not from the calendar. Phase 0 is still current while game-core collision and replay are missing.
3. Quote each exit bullet and each milestone checkbox for that phase.
4. Mark a bullet met only when a test, command, or documented measurement shows it. Do not advance because a stub package exists.
5. If any exit bullet is unmet, name the next concrete task and the package it belongs in. Do not start the following phase.

---
name: writing-plans
description: Use before substantial multi-file Toolcraft app implementations once requirements are clear.
---

# Toolcraft Writing Plans

Use this skill for new apps or multi-file rewrites (skip for quick follow-up edits).

## Plan Content

Write a short, pragmatic plan naming:

1. Files to create or edit under `src/app/` (`app-schema.ts`, `app-composition.tsx`, renderer/shader/helper modules).
2. Controls, runtime modules (including `svgExportModule()` + `scene.vectorFrameRenderer` only and always when the entire rendered object is purely vector/SVG), rendering/export architecture, and how resources stay retained across slider drags.
3. The exact proportional verification step: `pnpm verify` once for initial creation, `pnpm verify:quick` for major new features/render changes, or `pnpm typecheck` only for small follow-up edits.

## Toolcraft Rule

Keep product code under `src/app/` using `defineToolcraft` and `composeToolcraftApp`. Do not edit `src/toolcraft/` or `src/routes/`, and do not replace built-in Toolcraft panels, controls, or export modules.

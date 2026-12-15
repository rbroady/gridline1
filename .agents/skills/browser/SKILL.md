---
name: browser
description: Use ONLY on initial app creation, major rendering/interaction rewrites, or when the user asks to visually check or fix a runtime/lag bug in a Toolcraft app — NOT for routine iterative edits.
---

# Toolcraft Browser Verification

Use browser verification selectively so iterative app edits stay fast:

- **Routine iterative edits** (default values, colors, labels, ranges, small shader/material tweaks, minor control edits): **skip browser verification** — run `pnpm typecheck` only (< 1s) and let the user see updates live via Vite HMR.
- **New feature, rendering rewrite, or reported bug/lag**: run `pnpm verify:quick -- --controls="Control A,Control B"` (reuses the running dev server when active and checks only the touched controls and their FPS in a few seconds).
- **Initial app creation (or major rewrite)**: run `pnpm verify` once when implementation is ready. It checks boundaries, typecheck + build, zero console/page errors, live canvas rendering, smooth slider FPS, switches, and real exports.

Only open an interactive browser manually when investigating a visual layout/shader issue or when the user explicitly asks to preview the app in the browser.

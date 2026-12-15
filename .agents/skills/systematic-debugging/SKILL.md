---
name: systematic-debugging
description: Use when fixing broken Toolcraft controls, build/type errors, visual mismatches, export issues, or frame drops/lag.
---

# Toolcraft Systematic Debugging

Use this skill when a Toolcraft app fails to build, renders incorrectly, fails export, or lags on slider drags.

## Process

1. Reproduce with the smallest targeted command (`pnpm typecheck`, `pnpm check`, or `pnpm verify:quick -- --controls="..."`).
2. Read the full error, stack trace, or frame-time metrics (`p50`/`p95`/`max`).
3. Isolate the root cause in `src/app/` (schema targets, shader/uniform updates, resource reallocation on drag, React re-render churn, or export transform coordinates).
4. Apply one clean targeted fix and re-run only that smallest verification command.

## Toolcraft Rule

Fix product bugs in `src/app/`. Avoid patching `src/toolcraft/` unless the user explicitly asks to customize runtime internals.

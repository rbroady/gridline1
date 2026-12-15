---
name: brainstorming
description: Use before creating a new Toolcraft app or designing a substantial new feature when requirements need structuring.
---

# Toolcraft Brainstorming

Use this skill when starting a new Toolcraft app or a major new feature (skip for small iterative edits).

## Process

1. Read the app's `AGENTS.md` and only the relevant local `docs/toolcraft/*` guides (you can read them in parallel).
2. Identify the product output, controls grouped by user task, required runtime modules (`imageExportModule`, `videoExportModule`, `svgExportModule`, `timelineModule`, `spatialViewModule`, `layersModule`), and how the renderer will keep slider drags smooth at 60 FPS (retained GPU/canvas resources, in-place uniform updates). Include `svgExportModule()` + `scene.vectorFrameRenderer` only and always when the entire rendered graphic is purely vector/SVG (giving users `Export SVG` and `Copy SVG` automatically — never enable it for raster, WebGL, 3D, shader, or mixed scenes).
3. Keep schema and implementation focused: no boilerplate acceptance inventories, worklogs, or unnecessary optional modules.

## Toolcraft Rule

The local `AGENTS.md` and `docs/toolcraft/*` are the source of truth. Do not ask the user to confirm details already clear from the prompt; move directly to implementation once the design is clear.

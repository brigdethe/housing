# Roadmap and limits

[Docs](README.md) · [Changelog](../CHANGELOG.md) · [Handoff](HANDOFF.md)

## Implemented

- Variable floor counts, connected stair flights and continuous support checks.
- Exact dimensions, room editing, construction settings, supported projections, balconies, transforms and alignment.
- Railings, front steps, porch roofs, paths, trees, bushes and grass outside the house.
- Inspection, walkthrough, directional daylight, building-wide finishes and editable roof sections.

See [Features](FEATURES.md) for controls and [verification](better-3d.md#verification) for the last recorded test scope.

## Current boundaries

| Boundary | What it means |
| --- | --- |
| Sketch geometry | The editor checks shapes, clearances and overlap. It cannot determine load capacity or building-code compliance. |
| Supported shapes | Walls are straight. A roof section follows an exposed footprint. Only compatible rectangles support slopes. |
| Appearance | The building shares one wall finish, one roof finish and one trim finish. Wall finishes also affect partitions. |
| Storage | One current house per browser origin. Use exported JSON for backups and transfer. |
| Large models | No fixed floor count. The 5 MiB file limit, object caps and available graphics resources still apply. Very large exploded views spread shadow detail across more space. |
| Outside | The ground is flat. Roof windows, chimneys, trim, wall lamps and fences are not available. |
| Walk placement | The editor looks for a clear start near stairs or within a footprint. A narrow or complex shape can lack a usable start. |

## Suggested follow-up checks

These are candidates for future work. No release date or implementation commitment is attached.

1. **Physical touch devices.** Repeat [the smoke test](TESTING.md#production-smoke-test) on a phone and tablet. Check simultaneous movement and looking, rotation, the first tap after a swipe and file downloads.
2. **Large projects.** Measure time to first drawing, orbit responsiveness and graphics memory on the same multi-floor fixture before changing rendering code.
3. **Bundle size.** The recorded build exceeded the configured JavaScript chunk warning threshold. Measure a cold load and verify subfolder hosting before changing how the renderer loads.

## Outside this phase

The interiors group was explicitly skipped. Furniture, appliances and per-room finishes have no active implementation plan. The current editor has no cloud synchronization or multiplayer editing.

# Architecture

[Docs](README.md) · [File format](FILE_FORMAT.md) · [Testing](TESTING.md)

House builder runs in one browser tab. Vite bundles plain JavaScript modules, local fonts and Three.js. Polygon clipping handles planar unions, intersections and differences. The editor derives the drawing and the 3D scene from the same house.

## Trace a wall drag

1. [Tools](../src/tools.js) interprets the gesture. [Snapping](../src/snap.js), [alignment](../src/alignment.js) and [dimensions](../src/dimensions.js) resolve the proposed endpoints. [Preview](../src/preview.js) draws temporary feedback.
2. [Edits](../src/edits.js) constructs a candidate house. [Walls](../src/walls.js) handles joins. A no-op can return the original object.
3. In [main.js](../src/main.js), `commit` ignores the current object, checks `fitsFile` and calls `support.reject`. [Support feedback](../src/support-feedback.js) compares the proposal with the existing problems. A rejection paints the conflict and ends the edit.
4. [History](../src/history.js) accepts one snapshot. [Saving](../src/saving.js) checks for another tab's newer copy, attempts to save the step and calls `showHouse`. A storage failure leaves the in-memory design editable.
5. `showHouse` updates the model, support checks, visible floors, selection and history buttons. [View](../src/view.js) schedules drawing. Selection and preview objects can change without creating a house snapshot.

## Code map

| Concern | Modules | Design constraint |
| --- | --- | --- |
| Input and UI | [UI](../src/ui.js), [navigation](../src/navigate.js), [picking](../src/pick.js), [menus](../src/menu.js) | A gesture can belong to drawing, navigation or a control. Test cancellation and focus. |
| Floating controls | [Palette and selection](../src/studio.js), [responsive layout](../src/studio.css), [camera](../src/view.js) | Keep the fitted house clear of the expanded palette. Check the two-row phone layout and the single-row tablet layout when changing control sizes. |
| Rooms and groups | [Rooms](../src/rooms.js), [spaces](../src/spaces.js), [transforms](../src/transforms.js) | Geometry identifies rooms. Names reference their boundary walls. Reconcile references after topology changes. |
| Support and clearance | [Support](../src/support.js), [geometry](../src/geometry.js), [stairs](../src/stairs.js) | Support travels up from Floor 1. Clearance checks use the generated roof and slab openings. |
| Drawing and solids | [Plan marks](../src/plan-marks.js), [wall plan](../src/model/wall-plan.js), [building](../src/model/building.js), [openings](../src/model/openings.js) | Use shared dimensions and joins for plans, openings and meshes. |
| Roof design | [Roof editor](../src/roof-editor.js), [roof model](../src/model/roof.js) | Match overrides to exposed footprints. Recompute on outline changes. |
| Outside | [Rules](../src/outside.js), [controls in 3D](../src/outside-controls.js), [geometry](../src/model/garden.js), [railings](../src/model/railing.js) | Steps and porch roofs are stored on openings, and railings on walls and balconies. See [ADR 005](decisions/005-outside-parts.md). |
| Inspection | [View panel](../src/inspection.js), [inspection geometry](../src/model/inspection.js), [camera](../src/view.js) | Separation and cutaway affect displayed geometry. Walk uses the assembled building. |
| Appearance | [Material data](../src/materials.js), [surface patterns](../src/model/finishes.js), [daylight](../src/daylight.js) | Restore temporary material and visibility changes after rendering. |
| Walking | [Controls](../src/walk-controls.js), [navigation](../src/walk.js) | Controls supply direction and time. Movement resolves body clearance, barriers, connected flights and floor elevation. |
| Storage | [Files](../src/files.js), [validation](../src/storage.js), [autosave](../src/saving.js) | Parse into fresh objects and check renderability before replacing the current design. |

## Coordinates and framing

Plan coordinates are `x` and `z` in feet. World height is `y`. The UI counts floors from 1, while the array and a stair's starting floor count from 0. Use `elevations(house)` in [house.js](../src/house.js). For example, a 10.5 ft ceiling plus the 1 ft slab puts the next floor at 11.5 ft.

The orthographic camera handles Plan, lift and orbit. Walk uses a perspective camera. The fit logic distinguishes an automatically framed house from a manually panned or zoomed one. Check both when changing bounds, roof height, isolation or resize handling.

## Debugging a change

The development build exposes `window.houseBuilder` through the `import.meta.env.DEV` guard in [main.js](../src/main.js). Inspect `house`, `lift`, `shownParts` and `view.walk` in a scratch browser session. The [browser helpers](../tests/browser/helpers.js) use this hook. Production checks must exercise the visible UI.

For the reasoning behind these boundaries, read [house and views](decisions/001-house-and-views.md) and [support and lift](decisions/002-support-and-lift.md).

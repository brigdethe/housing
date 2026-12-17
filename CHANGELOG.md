# House builder changelog

[Documentation](docs/README.md) · [Current features](docs/FEATURES.md)

These milestones follow repository history, newest first. They describe changes to the editor and do not imply a public deployment.

## Outside parts

- Added railings, front steps, porch roofs, paths, trees and bushes, placed and changed in 3D, with grass and the height of the house above the ground.
- Balconies and low walls can have railings with bars, posts or glass.
- Walk climbs front steps and stops at railings and plants. Plan shows the parts lightly.

## Wall cutouts

- Added arches, circles and rectangles cut through walls. Place, drag and resize them in 3D, or type exact sizes.
- Plan shows the gaps, and Walk goes through holes that a person fits.

## Wall heights

- Added wall heights, pulled directly in 3D for one wall or a whole room, with quick choices, exact numbers, arrow keys and touch.
- Plan draws walls below the ceiling lighter and shows heights that differ from it.
- Unfinished stairs no longer keep 3D closed. A notice says what the landing needs.

## Compact editor and mobile controls

- Added a folding tool palette, selection highlights and actions for the selected part. Select a wall or room to edit its measurements.
- Added direct access to Materials and Walk from Plan. The 3D palette groups Cutaway, Explode, Sunlight, Roof and Lift.
- Reduced padding in the toolbars, selection row and panels. Phones and tablets use icons with 44 × 44px tap targets. The fitted view uses the extra canvas space.
- Set up [GitHub Pages](https://brigdethe.github.io/housing/) to publish after a successful test and build on the default branch.

## Documentation handoff

- Added a developer handoff, feature index, architecture and decision records, sample house file, test recipes, troubleshooting and a roadmap.

## 3D inspection and walkthrough

- Added camera-aware cutaways and adjustable separation between floors.
- Added first-person navigation with a position map, keyboard and touch movement, door passage, stair travel, barrier checks and orbit restoration.
- Added directional sunlight, cast shadows, surface patterns and saved wall, roof and trim choices.
- Added independent roof sections and pitch. Improved eave clearance, preservation of roof choices and fitted camera behaviour on steep roofs.
- Fixed restoration after resizing during Walk, touch controls on mixed-input devices and hidden sliders in Flat.

[3D milestone checks](docs/better-3d.md)

## Construction and editing

- Added exact dimensions, named rooms, area measurement, connected drags and configurable floor dimensions.
- Added stair details, load-bearing marks, stackable columns, supported projections and balcony rails.
- Added multi-select, rotate, mirror, cross-floor copy and paste, alignment and equal-spacing guides.

[Construction milestone checks](docs/construction-editing.md)

## Multiple floors and support

- Replaced the fixed two-floor model with a variable-length floor list and version 2 files. Version 1 files remain readable.
- Added floor isolation, copying, top-floor removal and stacked stairs.
- Added support checks that highlight invalid edits and protect upper levels when lower geometry changes.

## Initial editor

- Shipped the Flat drawing tools, doors and windows, animated 3D lift, whole-house roofs, undo and redo, local autosave and JSON file exchange.

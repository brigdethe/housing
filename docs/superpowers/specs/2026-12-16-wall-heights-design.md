# Wall heights, pulled in 3D

**Why:** every wall on a floor has the same height. People want half walls, porches, parapets and tall walls, and changing them should feel like Freeform: pull the thing itself.

## What a person does

1. In 3D, tap a wall. It turns blue and gets a handle on top with its height.
2. Pull the handle up or down. The house changes as it moves. Letting go is one undo step.
3. A small panel has an exact number, and **Low** (3.5 ft), **Half** and **Full**.
4. Tapping a floor picks the whole room, and the same handle sets all its walls. A shared wall changes for both rooms.

Plan draws walls that aren't full height lighter, with their height. The handle is a slider, so arrow keys work too.

## Rules

- A height is 1 to 16 ft and moves in steps of 0.5 ft. A wall without one is as high as its floor's ceiling ("Full").
- A wall goes above the ceiling only on the top floor, and not under a roof.
- A wall that holds up a floor above stays full: one under the upper floor's outline, an outside wall of a room beneath it, or a load-bearing wall.
- A wall with a door or window stays at least 7 ft, the top of the opening.
- A roof stays at ceiling height, so a low outside wall leaves a gap. The full outside walls under a roof section may not all lie on one line, or the roof would float.

## How

- `wall.height` is saved only when it isn't Full. Files stay version 2, and old files have no heights.
- The saved height is the person's choice. `src/heights.js` works out the height to show from the rules, like `effectiveRoof` does for roofs. Adding a floor, a roof or a door therefore never fails because of a low wall, and removing it brings the height back.
- Walls of different heights are built as bands, so corners and flush faces get no stray lines.

## Approaches considered

- **A slider in Plan:** smaller, but you can't see the result while changing it.
- **Pulling in 3D (chosen by the user).**

Left out: sloping wall tops.

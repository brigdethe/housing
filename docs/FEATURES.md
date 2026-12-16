# Features and controls

[Docs](README.md) · [Drawing guide](../README.md) · [Troubleshooting](TROUBLESHOOTING.md)

## Floating controls

Tap the active tool to expand the palette. Pick a tool or touch the drawing to fold it. Use **Select** to highlight a room or wall and show actions for that selection. Use **Multi** to combine selections. At the top, the floor number opens the level menu, **+** adds a floor and the three dots open **File**.

## Add a second, third or later floor

1. Close a room on the current floor. Place **Stairs** where the next floor should connect. A flight creates the next level if it is missing.
2. Switch to the level above. If you want a blank level without stairs, tap **+** beside the floor number instead. It always appends a new top floor.
3. Use the grey floor below as a guide. **Copy outside walls** gives you the shell. **Duplicate floor** also copies partitions, openings and columns. Both carry floor dimensions. Add stairs and balconies separately.
4. Enclose the stair opening upstairs. Leave a clear landing at least 1 ft deep across the full width at the arrow end.
5. Choose **3D**. To keep adding floors, repeat from the current top level. **Remove top floor** removes the connecting flight too. Undo restores both.

There is no two-floor cap. File size, geometry limits and the browser's resources bound the practical size of a house.

## Plan editing

| Goal | Control | What to expect |
| --- | --- | --- |
| Draw to a measurement | **Wall** or **Room**, then **Exact size** | Enter decimal feet, apply, then drag from the start in the desired direction. |
| See area or name a space | **Select → Edit room** | Area follows wall centrelines. Enclosed inner rooms are subtracted. |
| Change an outline | Drag a wall, endpoint or room | Connected corners follow. Use **Edit length** for a precise side. |
| Space openings evenly | Drag a third opening along its wall | Matching measurements show the equal-spacing snap. |
| Change a door swing | **Select → Flip** | Keep the swing clear. **Mirror** changes handedness. |
| Transform several items | **Multi** or Shift-click | Move, rotate, mirror, delete, copy or paste the group. |
| Change a storey | Floor menu → **Floor settings** | Set ceiling height and wall thickness for the selected floor. |
| Extend an upper outline | **Load-bearing**, **Column**, **Balcony** | Follow the [projection rules](../README.md#support-an-overhang-or-balcony). A balcony supplies no support to the floor above. |
| Inspect a flight | **Select → Stair details** | Check rise, step count and headroom. Select on the starting floor. |

## Full 3D

Use the floor menu to isolate a level. Tap **3D** for model tools. **Materials** and **Walk** work directly from Plan. **Lift** opens the height slider.

| Control | Effect | Saved with the house? |
| --- | --- | --- |
| **Cutaway** | Hides the roof and near walls as the camera turns. | No |
| **Explode** | Separates levels. Adjust **Floor separation** and combine with Cutaway. Isolating one level collapses the stack. | No |
| **Walk** | Enters at eye height. Move through doorways and approach stairs from either end. Exit to restore orbit. | No |
| **Sunlight** | Changes lighting and shadows. Adjust direction and elevation. | No |
| **Materials** | Choose wall, roof and trim finishes and tint each swatch. Trim includes stairs, slabs, frames and doors. | Yes |
| **Roof** | Select a highlighted footprint. Choose Off, Flat or a compatible slope and edit its pitch. | Yes |

A section follows an exposed roof footprint. Two detached wings can have different roofs. A connected roof cannot be painted or pitched facet by facet. The **Whole roof** menu resets individual overrides. Splitting or merging an outline may require choosing its roof again.

## Keyboard and touch

| Input | Action |
| --- | --- |
| Escape | Cancel the current interaction, close a panel or leave Walk. |
| Ctrl/Cmd+Z | Undo. During a drag, cancel the gesture first. |
| Ctrl/Cmd+Shift+Z or Ctrl+Y | Redo. |
| Ctrl/Cmd+C and Ctrl/Cmd+V | Copy and place within the same house, including across floors. |
| Delete or Backspace | Remove the selection outside a text field. |
| Right-drag in Plan, wheel or two fingers | Pan with a right drag. Zoom with the wheel. Pan and pinch with two fingers. |
| Drag in 3D | Orbit the building. In Walk, drag to look around. |
| WASD, arrows or touch pad in Walk | Move relative to where you face. The plan arrow shows your heading. |

**File → Save a copy** downloads the current design. Keep a separate copy before starting another house. See [storage and recovery](TROUBLESHOOTING.md#my-drawing-is-missing).

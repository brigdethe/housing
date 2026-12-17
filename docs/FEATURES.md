# Features and controls

[Docs](README.md) · [Drawing guide](../README.md) · [Troubleshooting](TROUBLESHOOTING.md)

## Floating controls

Tap the active tool at the bottom to expand the palette. Pick a tool or touch the drawing to fold it. On phones and tablets, look for these icons.

| Icon | Action |
| --- | --- |
| Layers and a number | Switch floors. The number shows the current floor. Tap **+** beside it to add a level. |
| Floor plan, cube, walking figure | Switch to **Plan**, **3D** or **Walk**. On narrow phones these sit below the other top controls. |
| Three dots | Open **File** to load a house, save a copy or try the example. |
| Colour swatches | Open **Materials** directly from Plan. The house lifts automatically. |
| Arrow pointer | Choose **Select**, then tap a room or wall to highlight it and show its actions. |
| Checkmark inside four corners | Choose **Multi** to add or remove items from a selection. |
| Ruler | Edit the selected wall or room. Draw it first, then select it to enter measurements. |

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
| Edit a measurement | Select a wall or room, then choose **Edit length** or **Edit room** (ruler icon) | Enter decimal feet and choose **Apply**. |
| See area or name a space | **Select → Edit room** | Area follows wall centrelines. Enclosed inner rooms are subtracted. |
| Change an outline | Drag a wall, endpoint or room | Connected corners follow. Use **Edit length** for a precise side. |
| Space openings evenly | Drag a third opening along its wall | Matching measurements show the equal-spacing snap. |
| Change a door swing | **Select → Flip** | Keep the swing clear. **Mirror** changes handedness. |
| Transform several items | **Multi** or Shift-click | Move, rotate, mirror, delete, copy or paste the group. |
| Change a storey | Floor menu → **Floor settings** | Set ceiling height and wall thickness for the selected floor. |
| Change a wall's height | 3D → tap a wall, or a floor for the whole room | Pull the handle, or choose **Low**, **Half**, **Full** or a number. The panel says why a wall stops. |
| Cut a hole in a wall | 3D → tap a wall → **Cut out** | Choose **Arch**, **Circle** or **Rectangle**. Drag to move, pull the dots to resize, or type sizes. Tap a hole to change or delete it. |
| Add something outside | 3D → **Outside** | Pick a railing, steps, a porch roof, a path, a tree or a bush, then tap or drag where it goes. Tap it later to change or delete it. |
| Show grass, or raise the house | 3D → **Outside** → **Grass**, **House height** | The height above the ground goes from 0.5 to 4 ft. |
| Extend an upper outline | **Load-bearing**, **Column**, **Balcony** | Follow the [projection rules](../README.md#support-an-overhang-or-balcony). A balcony supplies no support to the floor above. |
| Inspect a flight | **Select → Stair details** | Check rise, step count and headroom. Select on the starting floor. |

## Full 3D

Use the floor menu to isolate a level. Tap **3D** for model tools. **Materials** and **Walk** work directly from Plan. **Lift** opens the height slider.

| Control | Effect | Saved with the house? |
| --- | --- | --- |
| **Cutaway** | Hides the roof and near walls as the camera turns. | No |
| **Explode** | Separates levels. Adjust **Floor separation** and combine with Cutaway. Isolating one level collapses the stack. | No |
| **Walk** | Enters at eye height. Move through doorways and open arches, and approach stairs from either end. Outside, front steps can be climbed, and railings, posts, trunks and bushes are in the way. Exit to restore orbit. | No |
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

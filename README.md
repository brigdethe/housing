# House builder

[Open House builder](https://brigdethe.github.io/housing/) · [Explore 15 templates](https://brigdethe.github.io/housing/templates/) · [Download the collection](https://brigdethe.github.io/housing/templates/House-templates.zip) · [Deployment status](https://github.com/brigdethe/housing/actions/workflows/pages.yml)

To move a drawing from localhost or another device, open **… → Save a copy** in the original editor. Use **… → Open** on the new site to load that file.

A web page for drawing a simple house. Drag to draw walls on a flat, dotted canvas, then tap **3D** and the walls stand up. Add floors, stairs and roofs, try different materials in sunlight, then walk through the house.

It runs entirely in your browser. There is no account, and nothing you draw is sent anywhere.

[Features and controls](docs/FEATURES.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Developer handoff](docs/HANDOFF.md) · [All documentation](docs/README.md)

## Start it on your computer

1. Install [Node.js](https://nodejs.org), version 22.12 or newer.
2. Open a terminal in this folder and run `npm install`. You only need to do this once.
3. Run `npm run dev`.
4. Open the address it prints, usually <http://127.0.0.1:5173>, in your browser.

To stop it, press Ctrl+C in the terminal.

## Start from a template

Choose **File → Templates** to open the gallery in a new tab. Preview each floor and choose **Start editing**. Each template has its own autosave. Choose **File → Templates** in the gallery editor to return. To bring a design into the main editor, use **Save a copy** and then **File → Open** there.

## Draw a house

A new house starts with **Wall**. A saved plan opens with **Select**. Tap the active tool at the bottom to expand the palette. It folds when you choose a tool or touch the drawing.

On phones and tablets, use the layers icon to switch floors and **…** to open **File**. The top controls switch between **Plan**, **3D** and **Walk**. See the [mobile icon guide](docs/FEATURES.md#floating-controls).

1. Choose **Room** and drag a rectangle, or choose **Wall** and drag one wall at a time.
2. Choose **Door** or **Window** and click a wall.
3. Press **3D**. Drag to turn the house, and choose a **Roof** if you like. Choose **Cutaway** to see inside.
4. Press **Plan** to go back to drawing.

If something goes wrong, use **Undo**. To look at a finished house first, choose **File > Open an example**.

## Draw and edit to size

- Fine dashed lines show matching edges and centres as you drag. To space features evenly, drag a third column or opening into line with two others. Pause near the midpoint or just beyond the pair until the two measurements match. Move away to release the snap. Wall joins take priority.
- Red marks show conflicts before you let go. Move clear to continue, or press **Escape** to cancel. Releasing over a conflict explains why the change was blocked.
- Drag to see live measurements. To enter decimal feet, select an existing wall or room and tap the ruler on mobile, or **Edit length** or **Edit room** on desktop.
- In Plan, choose **Select** and tap inside a room. **Edit room** shows its area and lets you name it. For rectangles, change width and depth from the top corner (top left on a level edge). For other shapes, select a side and choose **Edit length**. Its first end stays fixed.
- Drag inside a room to move its walls, openings, columns and stairs together. Neighbouring walls follow shared corners. Drag a wall sideways or pull an end to adjust the outline. **Undo** reverses one drag.
- Areas follow wall centrelines and exclude enclosed rooms inside. Zoom in or select a small room to see details. When a partition creates two new rooms, name each separately.

## Work on several floors

- New houses start with Floor 1. The **+** beside the floor number adds a blank level at the top and takes you to Plan. Use the floor menu to switch levels or **Remove top floor**. Undo restores a removed floor and its connecting stairs.
- Floor 1 is grounded. Build over supported closed outlines below, or extend them locally with bearing walls and columns as described below. You can leave levels empty while planning. Close the walls below before building above. A blocked edit shows the unsupported parts in red and leaves the drawing unchanged.
- Older drawings with unsupported parts still open. Restore missing outlines from the ground up or remove unsupported parts from the top down. Choose **3D** to locate the first problem. Repair one problem at a time. A rejected edit leaves undo, redo and autosave untouched.
- You can sketch upstairs walls one at a time in Plan. Before lifting, enclose them on their own floor so they have a slab beneath them. Open ground-floor walls are fine. These checks use wall centerlines and enclosed areas for support. They do not assess structural loads.
- With **Select**, Shift-click or enable **Multi** and tap to toggle members. Drag a member to move the group. Tap empty space to clear, or press Escape to clear and exit Multi.
- **Rotate** turns a selection clockwise 90° around its bounding centre. **Mirror** reflects left to right, including door hinges and swing. For a door alone Mirror changes handedness on its wall. Use **Delete** to remove the selection. Room edits include attached openings, balconies, interior columns and stairs. Deleting a room keeps its shared walls unless explicitly selected.
- **Copy** and **Paste** (Ctrl/Cmd+C and Ctrl/Cmd+V) work within this house, even across floors. Tap where the centre goes, or press and drag to preview before release. For a single door or window tap a clear span on the destination wall. Choose Paste again for another copy. Use Cancel or Escape to stop. Copies use the destination floor’s construction settings.
- Doors automatically swing to the clear side when placed. Keep the curved swing area clear of other walls, columns and balcony rails. Use **Select > Flip** to change sides when space permits.
- The grey drawing underneath is the floor immediately below. Snap to those walls, **Copy outside walls** from a closed outline, or **Duplicate floor** to include interior walls, doors and windows. Each copy is independent. Place stairs separately.
- In Plan, open the floor menu and choose **Floor settings**. Set wall thickness (0.25 to 1 ft) and ceiling height (8 to 16 ft). **Restore defaults** fills in 0.5 ft and 9 ft. Choose **Apply** to save both values in one undo step. Both floor copy actions carry the settings over.
- In **3D**, tap a wall and pull its handle up or down to change its height. Tap a floor to change all walls of that room. **Low**, **Half**, **Full** and the number box set it exactly. Heights go from 1 ft to the ceiling, or to 16 ft on the top floor where no roof sits. Walls that hold up a floor or a roof stay full, and a wall keeps the top of its doors and windows. Plan draws lower walls lighter, with their height.
- To cut a hole, tap a wall in **3D**, choose **Cut out** and then **Arch**, **Circle** or **Rectangle**. Drag the hole to move it and pull its dots to resize it, or type its size. Tap a hole to change or delete it. Holes stay 0.5 ft from the wall's top and ends and clear of other openings. One that reaches the floor is a way through. For an entrance two floors high, put an arch above a rectangle of the same width.
- For what stands outside, choose **Outside** in **3D**, pick a part and tap where it goes. **Steps** go at an outside door downstairs, and a **Porch roof** over any outside door or window. **Path** and **Railing** can be dragged along the ground. A railing also goes on front steps, a balcony or a wall of 6 ft or lower. **Tree** and **Bush** stay chosen, so that you can plant several.
- Tap an outside part to change it. Pull its dots or type its sizes, choose a style, or delete it. Drag the round handle to move what stands on the ground. Steps and porch roofs move with their door. **Grass** and **House height** are in the Outside panel. The first steps raise the house to 2 ft above the ground if you set no height before.
- Stairs rise one level. If needed, placing them adds that level in the same undo step. Select and edit the flight where it starts. Its outline on the next floor marks the slab opening. Keep walls clear of both the flight and its opening. Flights can stack between levels or touch edges on one level.
- Select a flight and choose **Stair details**. Rise includes the starting ceiling height and a 1 ft slab. Each 12.5 ft run has enough equal steps to keep rise per step at or below 7.5 in. The underside follows the pitch 0.35 ft below the tread edges and levels out at the base.
- Headroom measures the smallest vertical gap over any tread to a slab, flight or roof, accounting for stair openings. **Low headroom** flags less than 6 ft 8 in. A flight touching the last tread from above blocks the edit. These are sketch conventions and give no assurance of code compliance or structural safety.
- To finish a flight, enclose the entire stair opening upstairs. 3D and Walk still work before that, and a notice says what is missing. Leave a clear strip 1 ft deep across the width at the uphill end, in the direction of the arrow on the floor below.
- Tap **3D** to show the model tools. Use **Lift** to adjust the height of the view. **Cutaway** removes the roof and near exterior walls as you turn. **Explode** shows all floors and adds a gap between levels. Adjust **Floor separation** with the slider or arrow keys. You can use both together.
- **Escape** closes the open panel. Tap **Cutaway** or **Explode** again to turn it off. Isolating a floor collapses the stack. **Plan** clears both options. Neither changes your drawing or undo history.
- **Walk** starts at eye height on the current or isolated floor. Move with WASD, the arrow keys or the touch pad. Drag to look. The blue arrow shows your position and facing direction on the plan. Walk through open doorways and approach stairs from either end. Walls, windows, railings, low stair undersides and unsupported upper edges stop you. Choose **Exit walk** or press Escape to restore your orbit, isolation, Cutaway and Explode settings.
- **Sunlight** casts shadows across the house and ground. Direction turns the sun from the bottom of the plan toward the right. Lower the elevation to lengthen shadows. **Plan** turns sunlight off. Lighting stays out of saved files and Undo.
- **Materials** changes walls, roofs and trim across all floors. Trim includes slabs, stairs, doors and frames. Choose a finish, then click the swatch to tint it. **Use sketch** restores one part and **Reset all** restores all three. Sunlight previews plaster, slate and oak on unassigned parts. Material edits appear at full lift and support save, undo and redo.
- In **3D**, choose **Roof**. The blue footprint on the house and plan identifies the selected section, even when off. This shows all floors and turns off Cutaway. Choose Off, Flat, Gable or Hip. Slopes require a rectangular top section. Pitch sets the rise in inches per 12 inches of run. Terraces below stay flat or open for clearance.
- Changes apply immediately. **Undo** restores a step. Choosing **Whole roof** resets section edits. Unchanged outlines keep their choices. Thickness changes and wall resizes can carry choices across a unique overlap. Recheck after changing outlines, especially after splitting or merging sections, which can reset affected choices.
- In 3D, choose **All floors** or isolate a nonempty level. Return to Plan to edit the isolated floor. The roof goes on the highest enclosed level and exposed lower sections get flat roofs. Gable and hip roofs shorten their usual 1 ft eaves near neighbouring buildings.

## Support an overhang or balcony

1. Draw a room on Floor 1. Choose **Select**, click an outside wall, then press **Load-bearing**. A gold line marks the span. Press again to turn it off. Only marked parts of a closed outside edge add support, up to 3 ft perpendicular to the edge.
2. Alternatively choose **Column** and tap outside the wall, up to 4 ft away. A 1 ft square post supports a strip from the wall to its centre, extending 2 ft either side along the wall, clipped at the ends. For an 8 ft wide projection place posts 2 ft and 6 ft along a straight edge, both 4 ft out.
3. Choose **+ Add floor** and **Copy outside walls**. Zoom out if needed. Drag a **Room** outward from the copied edge, or choose **Balcony** and drag from a horizontal or vertical outside wall. For example, on a 12 ft marked edge, start 2 ft from a corner and drag 6 ft along and 3 ft out.
4. A balcony is an open rectangle at least 1 ft each way. One entire side must touch a closed room. This side has no rail. Use **Door** on the host wall for access. Balconies stay clear of rooms, other balconies, stairs and columns. They never create rooms, roofs or usable support above.
5. Use **Select** to drag a column or balcony, or choose **Delete**. Posts upstairs must stand fully on that level's supported room slab or directly over a supported post. On a blank upper level tap the grey post below to stack one. **Duplicate floor** includes columns and bearing marks. Draw balconies separately.

The full area and every wall centreline must fit the union of supported strips and closed outlines. Gaps count even if the corners fit. A projected room must connect to the footprint below along an edge or overlap it. No strip extends another strip. These distances are sketch conventions only.

## Where your house is kept

The house saves by itself after every change, in the browser you drew it in. Another browser or computer won't have it, and clearing the browser's data deletes it.

To keep a house safe or move it to another computer:

1. Choose **File > Save a copy**. This downloads a small file named `house.house.json`.
2. Email the file or copy it to the other computer.
3. Open House builder there and choose **File > Open**.

The house also belongs to the exact address you opened, including the number after the colon, such as `5173`. At another address the page starts empty, but your house is still kept at the first one.

Version 1 files and browser saves open automatically. New saves use version 2 and store each flight’s starting floor as a zero-based `floor` number.

The browser keeps one house at a time, so save a copy before you start another one.

## Limits

- There is no fixed floor count. Files can be up to 5 MiB. Each floor can have 2,000 walls, 2,000 openings, 200 columns and 100 balconies. Each house can have 200 flights of stairs. Large houses depend on available browser storage and graphics memory.
- Doors are 3 ft wide, windows are 4 ft wide and stairs are 12 ft 6 in long.
- Walls are straight. There are no curved walls.
- Whole-house gable and hip roofs need rectangular outlines. Use **Roof sections** to slope a rectangular wing beside an irregular one.
- It is for trying out ideas. It doesn't check whether a house could stand up or meets building rules, so don't use it for real construction plans.
- It has been tested only in Chrome on Windows. Touch was tested with simulated fingers, not on a real tablet or phone.

## For developers

Plain JavaScript modules with [Three.js](https://threejs.org), built with [Vite](https://vite.dev). There is no server code.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the page for development |
| `npm test` | Runs the unit tests |
| `npm run test:browser` | Runs the browser tests. They need Google Chrome and take several minutes |
| `npm run build` | Builds the finished page into `dist` |
| `npm run preview` | Shows the built page on your computer |

### Hosting

Build with `npm run build` and serve the contents of `dist/` over HTTP. Use a trailing slash for a subfolder such as `/house/`. See [preview and static hosting](CONTRIBUTING.md#preview-and-static-hosting).

### Code and contributions

The house is a plain object defined in [house.js](src/house.js). The editor derives the plan and 3D scene from it. [main.js](src/main.js) connects the UI, history, validation and rendering.

Start with the [developer handoff](docs/HANDOFF.md), then use the [architecture map](docs/ARCHITECTURE.md), [contributing guide](CONTRIBUTING.md) and [test recipes](docs/TESTING.md). See the [changelog](CHANGELOG.md) for completed milestones.

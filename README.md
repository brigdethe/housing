# House builder

A web page for drawing a simple house. Drag to draw walls on a flat, dotted canvas, then slide from **Flat** to **3D** and the walls stand up. You can add doors, windows, stairs, more floors and a roof.

It runs entirely in your browser. There is no account, and nothing you draw is sent anywhere.

## Start it on your computer

1. Install [Node.js](https://nodejs.org), version 22.12 or newer.
2. Open a terminal in this folder and run `npm install`. You only need to do this once.
3. Run `npm run dev`.
4. Open the address it prints, usually <http://127.0.0.1:5173>, in your browser.

To stop it, press Ctrl+C in the terminal.

## Draw a house

1. Choose **Room** and drag a rectangle, or choose **Wall** and drag one wall at a time.
2. Choose **Door** or **Window** and click a wall.
3. Press **3D**. Drag to turn the house, and choose a **Roof** if you like. To see inside again, turn the roof off or show a single floor.
4. Press **Flat** to go back to drawing.

If something goes wrong, use **Undo**. To look at a finished house first, choose **File > Open an example**.

## Draw and edit to size

- Drag as usual to see live measurements. For decimal feet, choose **Wall** or **Room**, then **Exact size**. Enter a length (at least 0.5 ft) or width and depth (at least 1 ft each). Press **Enter** or **Apply**, then drag from the starting point in the desired direction. **Escape** cancels.
- In Flat, choose **Select** and tap inside a room. **Edit room** shows its area and lets you name it. For rectangles, change width and depth from the top corner (top left on a level edge). For other shapes, select a side and choose **Edit length**. Its first end stays fixed.
- Drag inside a room to move its walls, openings and stairs together. Neighbouring walls follow shared corners. Drag a wall sideways or pull an end to adjust the outline. **Undo** reverses one drag.
- Areas follow wall centrelines and exclude enclosed rooms inside. Zoom in or select a small room to see details. When a partition creates two new rooms, name each separately.

## Work on several floors

- New houses start with Floor 1. **+ Add floor** adds a blank level at the top and takes you to Flat. Use the floor menu to switch levels or **Remove top floor**. Undo restores a removed floor and its connecting stairs.
- Floor 1 is grounded. Every higher wall, room and stair footprint must fit inside or on closed outlines on every level below it. You can leave levels empty while planning. Close the walls below before building above. A blocked edit shows the unsupported parts in red and leaves the drawing unchanged.
- Older drawings with unsupported parts still open. Restore missing outlines from the ground up or remove unsupported parts from the top down. Choose **3D** to locate the first problem. Repair one problem at a time. A rejected edit leaves undo, redo and autosave untouched.
- You can sketch upstairs walls one at a time in Flat. Before lifting, enclose them on their own floor so they have a slab beneath them. Open ground-floor walls are fine. These checks use wall centerlines and enclosed areas for support. They do not assess structural loads.
- Doors automatically swing to the clear side when placed. Keep the curved swing area clear of other walls. Use **Select > Flip** to change sides when space permits.
- The grey drawing underneath is the floor immediately below. Snap to those walls, **Copy outside walls** from a closed outline, or **Duplicate floor** to include interior walls, doors and windows. Each copy is independent. Place stairs separately.
- In Flat, open the floor menu and choose **Floor settings**. Set wall thickness (0.25 to 1 ft) and ceiling height (8 to 16 ft). **Restore defaults** fills in 0.5 ft and 9 ft. Choose **Apply** to save both values in one undo step. Both floor copy actions carry the settings over.
- Stairs rise one level. If needed, placing them adds that level in the same undo step. Select and edit the flight where it starts. Its outline on the next floor marks the slab opening. Keep walls clear of both the flight and its opening. Flights can stack between levels or touch edges on one level.
- Select a flight and choose **Stair details**. Rise includes the starting ceiling height and a 1 ft slab. Each 12.5 ft run has enough equal steps to keep rise per step at or below 7.5 in. The underside follows the pitch 0.35 ft below the tread edges and levels out at the base.
- Headroom measures the smallest vertical gap over any tread to a slab, flight or roof, accounting for stair openings. **Low headroom** flags less than 6 ft 8 in. A flight touching the last tread from above blocks the edit. These are sketch conventions and give no assurance of code compliance or structural safety.
- Before using 3D, enclose the entire stair opening upstairs. Leave a clear strip 1 ft deep across the width at the uphill end, in the direction of the arrow on the floor below.
- In 3D, choose **All floors** or isolate a nonempty level. Return to Flat to edit the isolated floor. The roof goes on the highest enclosed level and exposed lower sections get flat roofs. Gable and hip roofs shorten their usual 1 ft eaves near neighbouring buildings.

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

- There is no fixed floor count. Files can be up to 5 MiB. Each floor can have 2,000 walls and 2,000 openings. Each house can have 200 flights of stairs. Large houses depend on available browser storage and graphics memory.
- Doors are 3 ft wide, windows are 4 ft wide and stairs are 12 ft 6 in long.
- Walls are straight. There are no curved walls.
- Gable and hip roofs need a rectangular house. Other shapes can have a flat roof.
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

**Hosting:** run `npm run build` and upload everything inside `dist` to any host for static files. It works at the root of a site or in a folder. A folder's address needs the slash at the end: `example.com/house/`, not `example.com/house`. Opening `dist/index.html` by double-clicking doesn't work, because browsers block the page's script that way.

**Code:** the house is one plain object (`src/house.js`). Every change goes through `src/edits.js` and returns a new house. Rooms, floors, roofs and the 3D model are worked out from it. `src/main.js` connects the parts. The design is in `docs/superpowers/specs`.

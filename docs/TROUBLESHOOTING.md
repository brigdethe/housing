# Troubleshooting

[Docs](README.md) · [Controls](FEATURES.md) · [File format](FILE_FORMAT.md)

## My drawing is missing

1. Return to the original browser and profile. Check the full address, including scheme, hostname and port. `localhost` and `127.0.0.1` can have different drawings. Development and preview usually use different ports.
2. If another tab still shows the right version, **File → Save a copy** there before making another edit.
3. If you have a downloaded JSON file, use **File → Open**. Save a copy of the current house first.

Autosave holds one house per origin. Clearing site data removes it. There is no server copy to retrieve.

| Message or symptom | What to do |
| --- | --- |
| Browser cannot save | Download a copy before closing or refreshing. Check whether site storage is blocked or full. |
| Another tab changed the house | Save a copy of the newer design first. Undo can recover the previous state in the current tab. Undo also updates autosave, so keep both files if you need both versions. |
| Last house could not load | Pause before drawing. The next edit can overwrite the unreadable autosave. Keep the original data or any exported file for recovery. |
| File refused | Preserve the original. Check the 5 MiB upload limit and [required fields](FILE_FORMAT.md#version-2-fields). A screenshot or renamed drawing file cannot be imported as house JSON. |

## 3D will not open

Choose **3D** to locate the first issue. Work on the highlighted floor in **Plan**.

| Highlight or symptom | Likely cause | Repair |
| --- | --- | --- |
| Red area under an upper room | Part of the room spans a gap, even if its corners line up. | Close the outline below or move the room over continuous support. Check [overhang rules](../README.md#support-an-overhang-or-balcony). |
| Lower wall cannot be deleted | A level above depends on it. | Move the dependent room first or add another valid source of support. |
| Upper walls have no slab | An outline is still open. | Snap the ends together on that floor. Check tiny gaps at high zoom. |
| Red stair opening or landing | The opening crosses an edge or has no clear exit. This doesn’t stop 3D. | Enclose the flight upstairs. Follow the arrow and leave a clear 1 ft strip at the top. |
| Door placement or flip refused | Its swing crosses a wall, column or rail. | Slide it along the wall or clear the swing area. |
| Walk cannot start | The selected level lacks a clear starting spot. | Pick a larger enclosed level or clear space near the stairs. |

For an older unsupported house, repair the lower levels first. To remove unsupported work, start at the top. Rejected proposals leave the drawing unchanged.

## The view looks wrong

- **The tools folded away.** Tap the active tool at the bottom to expand the palette. For **Cutaway**, **Explode**, **Sunlight**, **Roof**, **Outside** or **Lift**, exit Walk and choose **3D**. You can open **Materials** or **Walk** directly from Plan.
- **A wall will not go lower or higher.** The panel gives the reason while you pull. A wall under an upper floor, a load-bearing wall and the last walls under a roof stay full. A door or window needs 7 ft, and a hole needs 0.5 ft of wall above it. Only top-floor walls without a roof go above the ceiling.
- **A low wall became full again.** Something now rests on it, such as a new floor. Your height is kept and returns when that is removed.
- **This wall has no room for a hole.** A hole needs a free stretch 1 ft wide and 0.5 ft from the wall's ends, and a wall at least 1.5 ft high. Move or delete an opening first.
- **Steps won't go at a door.** They need a door, or a hole that reaches the floor, in an outside wall of Floor 1.
- **Steps or a porch roof disappeared.** The wall no longer has an outside, for example because a room was added in front. They return when it has one again. A railing on a wall disappears while the wall is higher than 6 ft.
- **The house rose.** Adding the first steps raises it to 2 ft. Change **House height** under **Outside**, or undo the steps.
- **I can’t find Exact size.** Draw the wall or room, choose **Select** and tap it. Choose **Edit length** or **Edit room**. On a phone or tablet, tap the ruler.
- **A roof disappeared.** Turn off Cutaway, select All floors and check the section style. A lower terrace or irregular section can be flat or open. A slope requires a compatible rectangle.
- **An upper floor vanished.** Switch from an isolated floor to All floors and choose **Show the whole house**.
- **Walk stops at the front door.** The house stands more than 0.75 ft above the ground. Add **Steps** under **Outside**, or lower **House height**.
- **Walk will not pass a window.** Use a doorway, or a hole that reaches the floor, is over 6 ft high and leaves room for shoulders. Approach stairs from an end, aligned with the run. The railing and the sides of an upper opening block movement.
- **Graphics stopped.** Give the browser a chance to recover. Save a copy if the controls still work before reloading. A browser with WebGL 2 enabled is required even for the flat canvas.
- **The built page is blank.** Serve `dist` over HTTP. For a subfolder, include the trailing slash in the address.

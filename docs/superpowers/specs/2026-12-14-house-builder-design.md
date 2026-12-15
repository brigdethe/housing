# House builder: design

Status: approved on 2026-12-14. Nothing has been built yet.

Items marked **(call)** are my proposals, not something you asked for. Change any of them.

## What it is and why

Your professor liked the Attucks Hall model and asked for a version where they can build houses themselves, without messaging an AI agent. They have no particular assignment in mind. They want to play with it.

You described it as Apple's Freeform, but with lines that form a 3D house, plus doors and similar parts.

**It works if** someone who has never seen it can draw a small house, add a door and lift it into 3D within about two minutes, with no instructions.

**It fails if** it feels like CAD software: setup screens, dialogs, typed coordinates, or drawings that break for reasons the person can't see.

## Goals

- Draw walls and rooms by dragging on a blank dotted canvas.
- Lift that drawing into a 3D house on the same canvas.
- Place doors, windows and stairs.
- Build one or two floors, with an optional roof.
- Undo anything.
- Keep the house between visits, and save it as a file.

## Not in the first version

- Furniture, colors, materials or landscaping
- Curved walls, or sculpting directly in 3D
- More than two floors
- Construction drawings, building-code checks or AutoCAD files
- Accounts, online storage or editing together
- Any AI agent

## Approaches considered

| Approach | Trade-off |
|---|---|
| **Draw flat, see 3D (you picked this)** | Easy to learn and hard to break, but limited to walls, floors and roofs |
| Draw directly in 3D, like SketchUp | Most freedom, but easy to misplace lines and much more to build |
| Snap room blocks together | Simplest, but feels like a puzzle instead of drawing |

For the screen, you picked **one canvas that lifts into 3D** over side-by-side views and a small corner preview. The trade-off is that the finished 3D house isn't visible while drawing, so lifting has to be quick.

## The screen

```
┌──────────────────────────────────────────────────────────┐
│ Select Wall Room Door Window Stairs Erase │ Undo Redo    │
│                                  Floor 1 | Floor 2  File │
├──────────────────────────────────────────────────────────┤
│  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·    │
│  ·  ·  ┏━━━━━━━━━━━━┳━━━━━━┓  ·  ·  ·  ·  ·  ·  ·  ·     │
│  ·  ·  ┃            ┃      ┃  ·  ·  ·  ·  ·  ·  ·  ·     │
│  ·  ·  ┃               20' 0"   ·  ·  ·  ·  ·  ·  ·      │
│  ·  ·  ┗━━━━━  ━━━━━┻━━━━━━┛  ·  ·  ·  ·  ·  ·  ·  ·     │
│                 Flat ●──────────── 3D              + − ⤢ │
└──────────────────────────────────────────────────────────┘
```

White paper, black lines and the same fonts as Attucks **(call)**. Light blue marks whatever is selected.

An empty canvas shows one hint, "Drag to draw a wall", and an **Open an example** button. The Wall tool is already active.

## Drawing

Everything is in feet and inches.

- **Wall:** drag from one end to the other. The length shows beside the line as you draw.
- **Snapping:** wall ends snap first to a nearby wall end, then to a nearby wall, then to a 6-inch grid. A line close to horizontal, vertical or 45 degrees straightens itself. Other angles are allowed.
- **Joining:** walls that cross or touch become connected. Overlapping walls merge into one.
- **Room:** drag a rectangle to get four walls. Along an existing wall, it shares that wall.
- **Closed shapes:** any closed loop of walls gets a floor automatically. Open walls are fine and still lift into 3D. Every enclosed area counts as indoors, so there are no open courtyards in the first version **(call)**.
- **Door and Window:** move over a wall to see a preview, then click to place. They can't overlap each other or run past the end of a wall.
- **Stairs:** click to place one straight flight, and turn it a quarter turn at a time with a Rotate button. Stairs go on Floor 1, cut a matching hole wherever Floor 2 has a floor above them, and appear as an outline when drawing Floor 2.
- **Select:** drag a wall, a wall end, a door, a window or stairs to move it. Connected walls stretch to stay joined. Delete removes the selection.
- **Erase:** click a part to remove it. Removing a wall also removes its doors and windows.
- **Undo and Redo:** one drag or click is one step, including steps that removed attached parts.

- **Moving around while flat:** scroll or pinch to zoom, and right-drag or use two fingers to pan. The ⤢ button fits the whole house on screen.

If an edit shortens a wall, or a new wall crosses a door or window, that part slides to fit. If it can't fit, it is removed, and Undo brings it back.

### Default sizes (call)

| Part | Size |
|---|---|
| Wall | 9 ft high, 6 in thick |
| Floor between levels | 1 ft thick |
| Door | 3 ft wide, 7 ft high |
| Window | 4 ft wide, 4 ft high, starting 3 ft above the floor |
| Stairs | 3 ft wide, 12 ft 6 in long |

These are fixed in the first version. A selected door can flip its swing direction.

## Floors

- **Floor 2** starts empty, with Floor 1 shown underneath in light grey as a guide. Wall ends also snap to the grey walls.
- While Floor 2 is empty, a **Copy outside walls** button fills in its outline from Floor 1, without the doors and windows.
- Floor 2 may extend past Floor 1. The tool does not judge whether a house could stand up.

## Lifting into 3D

- Drag the slider to raise the walls by hand, or click **Flat** or **3D** to animate it in under a second. People who turn off motion on their device get an instant switch.
- The camera tilts from straight above while the walls grow from the lines, so it reads as the same drawing standing up.
- In 3D, drag to turn the house, scroll or pinch to zoom, and right-drag or use two fingers to pan.
- Show Floor 1, Floor 2 or both. **Roof** turns the roof on or off, and starts off so the rooms are visible.
- Drawing happens only when flat. Choosing a drawing tool in 3D lowers the house back to flat first.

### Roof

- **Flat** works on any closed outline.
- **Gable** (two slopes) and **Hip** (four slopes) work only when the top floor's outline is a rectangle. For other shapes they are greyed out with a short explanation.
- The roof sits on the highest floor that has a closed outline. With none, the Roof button explains that the walls need to be closed first.

- If Floor 1 sticks out past Floor 2, the part that sticks out gets a flat roof **(call)**.
- Separate buildings on the same canvas each get their own roof, in the same style. A sloped style needs all of their outlines to be rectangles.

Sloped roofs on L-shaped houses are a lot more work, so they are left for later **(call)**.

## Saving

- The current house saves automatically in that browser after every change.
- The File menu has **New**, **Open**, **Save a copy** and **Open an example**.
- Save a copy downloads a small house file that can be emailed and opened on another computer.
- New, Open and the example replace the current house, so they ask first if there is something to lose.
- Clearing browser data deletes the automatic save. The File menu says so beside Save a copy.

## When something goes wrong

- **Bad or damaged file:** say it couldn't be opened and leave the current house alone.
- **Browser can't autosave:** show a notice recommending Save a copy.
- **3D graphics unavailable:** say so plainly instead of showing a blank canvas.

## Devices

Built for a computer with a mouse or trackpad, and for tablets. On touch, one finger draws, and two fingers pan and zoom **(call)**. Phones can open and turn a house, but drawing there isn't a goal.

Every button works from the keyboard, with Ctrl/Cmd+Z for undo and Delete for removing a selection. Drawing itself needs a pointer.

## How it gets made (all calls)

- **A separate project**, `house-builder`, beside DouglasHall. It must contain no Housing Cloud code, capture files, browser profile or resident data. Start from new files; do not copy the folder or its Git history.
- **Same tools as Attucks:** plain JavaScript, Three.js and Vite, with no server. The finished site is static files.
- **One scene and one camera** for both flat and 3D, so lifting is continuous.
- **The house data is the single source of truth.** It stores walls, openings, stairs and the roof choice. Rooms, floors and all 3D shapes are worked out from it. The drawing screen never stores its own copy.
- **The house file** is JSON with a version number, and is checked before it replaces anything.
- **Reused ideas from Attucks:** white surfaces with black edges, walls with cut openings, door and window details, the hip roof shape, and drawing only when something changes.

Suggested parts, each testable separately:

| Part | Job |
|---|---|
| House data | The house itself, its edits, and undo |
| Geometry | Snapping, joining walls, and finding closed rooms |
| 3D builder | Turns house data into shapes at any lift amount |
| Tools | Turns pointer actions into edits |
| Saving | Autosave, opening and saving files |
| Screen | Toolbar, slider, messages and menus |

## Checking that it works

- Automated tests for snapping, wall joining, room finding, openings that slide or disappear, undo, the stair opening, roof rules and house files.
- A browser run-through: draw a two-room house, add doors and windows, add a second floor with stairs, lift it, turn on the roof, save, reload and reopen.
- The same check on a tablet-sized touch screen.
- Final test: someone who hasn't seen it tries it without help.

## Left to the builder

Exact icons and spacing, snapping distances, animation timing, internal file layout, and the example house.

## Decided later

- **Name:** "House builder" is a placeholder.
- **Where it goes online:** your professor needs a link, but nothing is published without your go-ahead.

# House Builder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A web page where anyone can draw walls on a flat canvas and lift them into a 3D house, with no AI agent involved.

**Architecture:** One plain-data `house` object is the only source of truth. Pure functions edit it and derive rooms, outlines and Three.js shapes. A single scene and orthographic camera show both the flat drawing and the 3D house; "lift" is a number from 0 to 1 that scales wall height and tilts the camera.

**Tech Stack:** JavaScript (ES modules), Three.js, Vite, `polygon-clipping` (joining and cutting outlines), Node's test runner, Playwright using installed Chrome.

**Spec:** `docs/superpowers/specs/2026-12-14-house-builder-design.md`

## Global Constraints

- Project folder: `C:\Users\Bright\Desktop\Projects\house-builder`, its own Git repository. Every path below is relative to it.
- Copy nothing from DouglasHall except this plan and its spec. No Housing Cloud code, HAR files, browser profile or resident data.
- Node 20.19+ or 22.12+. Versions: `three ^0.180.0`, `polygon-clipping ^0.15.7`, dev `vite ^7.1.0`, `playwright ^1.64.1`.
- Static files only: no server code, accounts, analytics or outside requests.
- Fonts match Attucks, bundled with the page instead of loaded from Google: `@fontsource/dm-sans` and `@fontsource/ibm-plex-mono`, both `^5.0.0`.
- Units are feet. Plan coordinates are `{x, z}`: x goes right, z goes down the screen. Height is y.
- Walls 9 ft high, 0.5 ft thick. Floor between levels 1 ft. Door 3 x 7 ft. Window 4 x 4 ft, starting 3 ft up. Stairs 3 x 12.5 ft. Grid 0.5 ft.
- White surfaces, `#171717` lines, light blue `#b3d6f2` selection.
- At most two floors. `floor` arguments are 0 or 1.
- Render only when something changes; no permanent animation loop.
- Edits never change their input. An edit that has no effect returns the same object.
- Do not publish or deploy.

## Review Focus

1. **The autosave is damaged or from another version.** The page opens on a blank canvas, says so, and keeps the old text until the next edit. (Tasks 5, 11)
2. **A house with a sloped roof is reshaped so it's no longer a rectangle.** The roof shows flat; it doesn't vanish or crash. (Task 7)
3. **A drag is interrupted** by Escape, a second finger or lost pointer. No stray wall and no undo step. (Task 9)
4. **Someone clicks with the Wall or Room tool without dragging.** Nothing is created. (Tasks 4, 9)
5. **The window is resized or the tablet turned.** New walls still land under the pointer. (Task 8)

## Files

| File | Responsibility |
|---|---|
| `src/house.js` | Sizes, empty house, door/window positions |
| `src/walls.js` | Joining, splitting and merging walls |
| `src/rooms.js` | Closed rooms and outside outlines |
| `src/snap.js` | Where a pointer position lands |
| `src/edits.js` | Every change a person can make |
| `src/history.js` | Undo and redo |
| `src/storage.js` | House files and autosave |
| `src/example.js` | Example house |
| `src/model/building.js` | Floors, walls, doors, windows, stairs in 3D |
| `src/model/roof.js` | Roof rules and shapes |
| `src/model/ink.js` | Shared materials and outline helper |
| `src/view.js` | Scene, camera, lift, pan, zoom, turn |
| `src/plan-marks.js` | Flat-only marks: door swings, window lines, grid, guide floor, previews, lengths |
| `src/tools.js` | Pointer actions into edits |
| `src/ui.js` | Toolbar, menus, slider, messages |
| `src/main.js` | App state, connecting the parts |
| `tests/*.test.js`, `tests/browser/*.test.js` | Unit and browser tests |

---

### Task 1: Project and house data

**Files:** Create `package.json`, `.gitignore`, `index.html`, `src/house.js`, `docs/` copies of spec and plan. Test: `tests/house.test.js`

**Interfaces:**
- Produces:
  - `SIZES = { wallHeight: 9, wallThickness: .5, slab: 1, grid: .5, openingMargin: .5, door: { width: 3, height: 7, sill: 0 }, window: { width: 4, height: 4, sill: 3 }, stairs: { width: 3, length: 12.5 } }`
  - `createHouse(): House`
  - `wallLength(wall): number`
  - `pointOnWall(wall, offset): {x, z}`
  - `findOpeningSlot(floorData, wallId, type, offset, ignoreId?): number | null`

House shape:

```js
{
  version: 1, nextId: 1, roof: 'none',              // none | flat | gable | hip
  floors: [{ walls: [], openings: [] }, { walls: [], openings: [] }],
  stairs: [],                                       // { id, x, z, turn } centre, turn 0-3
}
// wall:    { id, a: {x, z}, b: {x, z} }
// opening: { id, wallId, type: 'door' | 'window', offset, flip }  offset = a to centre
```

- [ ] **Step 1: Create the project.** `git init`. Scripts: `dev` = `vite --host 127.0.0.1`, `build` = `vite build`, `test` = `node --test "tests/*.test.js"`, `test:browser` = `node --test "tests/browser/*.test.js"`. Ignore `node_modules/` and `dist/`. Run `npm install`.
- [ ] **Step 2: Write the failing test**

```js
const floor = (length, openings = []) => ({ walls: [{ id: 'w1', a: { x: 0, z: 0 }, b: { x: length, z: 0 } }], openings });
test('openings stay inside the wall', () => {
  assert.equal(findOpeningSlot(floor(10), 'w1', 'door', 1), 2);
  assert.equal(findOpeningSlot(floor(10), 'w1', 'door', 99), 8);
  assert.equal(findOpeningSlot(floor(3.9), 'w1', 'door', 2), null);
});
test('openings slide clear of each other', () => {
  const taken = [{ id: 'o1', wallId: 'w1', type: 'window', offset: 2.5, flip: false }];
  assert.equal(findOpeningSlot(floor(10, taken), 'w1', 'door', 3), 6);
  assert.equal(findOpeningSlot(floor(10, taken), 'w1', 'window', 3, 'o1'), 3);
});
```

- [ ] **Step 3: Run `npm test`.** Expected: FAIL, `house.js` not found.
- [ ] **Step 4: Implement `src/house.js`.** A slot is the allowed centre nearest to `offset`. Keep `openingMargin` from wall ends; openings may touch each other.
- [ ] **Step 5: Run `npm test`.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: house data and opening positions`

---

### Task 2: Joining walls and finding rooms

**Files:** Create `src/walls.js`, `src/rooms.js`. Test: `tests/walls.test.js`, `tests/rooms.test.js`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `connectFloor(floorData, nextId): { floor, nextId }`
  - `findRooms(walls): Array<{ points: {x,z}[], area: number }>`
  - `findOutlines(walls): Array<{x,z}[]>` outside boundaries, straight-line points removed
  - `polygonArea(points): number` always positive

`connectFloor` runs in this order:
1. Record each opening's centre as a plan point.
2. Merge wall ends within 0.01 ft.
3. Split walls where they cross or where an end touches another wall.
4. Remove duplicate pieces and pieces shorter than 0.1 ft.
5. Merge two straight-line pieces where nothing else meets them.
6. Put each opening on the piece containing its centre (a tie goes to the first piece), using `findOpeningSlot`; drop it if that returns null.

The first piece along a split wall keeps the original id; a merged wall keeps the lower id. Others use `w${nextId}`.

`findRooms` walks the faces of the wall graph. First remove, repeatedly, any wall with the same face on both sides; this drops loose ends and walls linking separate buildings. `findOutlines` takes the outer face of each connected group, splits it where a corner repeats, and skips outlines inside another outline.

- [ ] **Step 1: Write the failing tests.** Helper `walls(...[x1,z1,x2,z2])` assigns ids `w1`, `w2`, ...; `connect(lines, { door }?)` runs `connectFloor`, with a door at that offset on `w1`; `doorX` is the door's plan x; `shift(lines, dx, dz, scale)` scales, then moves.

```js
const box = [[0,0,20,0],[20,0,20,12],[20,12,0,12],[0,12,0,0]];
test('a divider splits the walls it touches', () => {
  assert.equal(connect([...box, [10,0,10,12]]).walls.length, 7);
});
test('overlapping and continuing walls become one', () => {
  assert.equal(connect([[0,0,10,0],[5,0,15,0]]).walls.length, 1);
  assert.equal(connect([[0,0,10,0],[10,0,20,0]]).walls.length, 1);
});
test('a door slides off a new junction, or goes when it cannot fit', () => {
  assert.equal(doorX(connect([[0,0,20,0],[11,0,11,8]], { door: 10 })), 9);
  assert.equal(connect([[0,0,6,0],[3,0,3,8]], { door: 3 }).openings.length, 0);
});
test('rooms and outline', () => {
  const { walls } = connect([...box, [10,0,10,12]]);
  assert.deepEqual(findRooms(walls).map(r => r.area), [120, 120]);
  assert.equal(findOutlines(walls).length, 1);
  assert.equal(findOutlines(walls)[0].length, 4);
  assert.equal(polygonArea(findOutlines(walls)[0]), 240);
});
test('open walls and loose ends make no room', () => {
  assert.deepEqual(findRooms(connect(box.slice(0, 3)).walls), []);
  assert.equal(findRooms(connect([...box, [20,6,30,6]]).walls).length, 1);
});
test('a room inside a room adds no outline; separate buildings each have one', () => {
  assert.equal(findOutlines(connect([...box, ...shift(box, 5, 3, .25)]).walls).length, 1);
  assert.equal(findOutlines(connect([...box, ...shift(box, 40, 0, 1)]).walls).length, 2);
});
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL, modules not found.
- [ ] **Step 3: Implement both files** as described above.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: join walls and find rooms`

---

### Task 3: Snapping

**Files:** Create `src/snap.js`. Test: `tests/snap.test.js`

**Interfaces:**
- Produces: `snapPoint(raw, walls, { tolerance, from = null }): { x, z, kind: 'end' | 'wall' | 'grid' }`. `tolerance` is in feet. On Floor 2 the caller passes both floors' walls.

Order: nearest wall end within tolerance; nearest wall within tolerance; grid. With `from`, a line within 6 degrees of a 45-degree step is straightened. A straightened line meeting a wall lands on their intersection if that is within tolerance.

- [ ] **Step 1: Write the failing test**

```js
const at = (x, z) => ({ x, z }), zero = at(0, 0);
const wall = (x1, z1, x2, z2) => ({ id: 'w1', a: at(x1, z1), b: at(x2, z2) });
const snap = (raw, walls = [], from = null) => { const { x, z, kind } = snapPoint(raw, walls, { tolerance: 1, from }); return [x, z, kind]; };
test('snap order and straightening', () => {
  assert.deepEqual(snap(at(3.2, 4.3)), [3, 4.5, 'grid']);
  assert.deepEqual(snap(at(10.2, .4), [], zero), [10, 0, 'grid']);
  assert.deepEqual(snap(at(10, 9.6), [], zero), [10, 10, 'grid']);
  assert.deepEqual(snap(at(10, 4.2), [], zero), [10, 4, 'grid']);
  assert.deepEqual(snap(at(11.6, .5), [wall(12, 0, 12, 10)]), [12, 0, 'end']);
  assert.deepEqual(snap(at(11.7, 3.3), [wall(12, -10, 12, 10)]), [12, 3.5, 'wall']);
  assert.deepEqual(snap(at(11.7, .5), [wall(12, -10, 12, 10)], zero), [12, 0, 'wall']);
});
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `snapPoint`.** On horizontal and vertical walls, round the position along the wall to the grid. On angled walls use the nearest point.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: snapping`

---

### Task 4: Edits and undo

**Files:** Create `src/edits.js`, `src/history.js`, `src/example.js`. Test: `tests/edits.test.js`, `tests/history.test.js`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces (every edit returns a `House`):
  - `addWall(house, floor, a, b)`, `addRoom(house, floor, cornerA, cornerB)`
  - `addOpening(house, floor, type, wallId, offset)`, `moveOpening(house, floor, id, wallId, offset)`, `flipDoor(house, floor, id)`
  - `addStairs(house, point)`, `moveStairs(house, id, point)`, `rotateStairs(house, id)`
  - `moveWall(house, floor, id, dx, dz)`, `moveWallEnd(house, floor, from, to)` (moves every wall end at `from`)
  - `removePart(house, { kind: 'wall' | 'opening' | 'stairs', id, floor })`
  - `copyOutsideWalls(house)`, `setRoof(house, roof)`
  - `createHistory(house): { current, canUndo, canRedo, commit(house), undo(), redo(), reset(house) }`, last 200 steps
  - `exampleHouse(): House`

Wall edits finish with `connectFloor`. `moveWall` also moves connected wall ends. Walls under 0.5 ft and rooms under 1 ft on either side are ignored.

- [ ] **Step 1: Write the failing tests**

```js
const p = (x, z) => ({ x, z });
const room = () => addRoom(createHouse(), 0, p(0, 0), p(10, 12));
test('neighbouring rooms share a wall', () => {
  const house = addRoom(room(), 0, p(10, 0), p(20, 12));
  assert.equal(house.floors[0].walls.length, 7);
});
test('a click without a drag changes nothing', () => {
  const house = createHouse();
  assert.equal(addWall(house, 0, p(3, 3), p(3, 3)), house);
  assert.equal(addRoom(house, 0, p(3, 3), p(3, 9)), house);
});
test('moving a wall keeps the room closed', () => {
  const house = room();
  const right = house.floors[0].walls.find(w => w.a.x === 10 && w.b.x === 10);
  const moved = moveWall(house, 0, right.id, 2, 0);
  assert.equal(findRooms(moved.floors[0].walls)[0].area, 144);
  assert.equal(findRooms(house.floors[0].walls)[0].area, 120);
});
test('removing a wall removes its door', () => {
  const house = room(), id = house.floors[0].walls[0].id;
  const withDoor = addOpening(house, 0, 'door', id, 5);
  assert.equal(withDoor.floors[0].openings.length, 1);
  assert.equal(removePart(withDoor, { kind: 'wall', id, floor: 0 }).floors[0].openings.length, 0);
});
test('copy outside walls leaves out dividers, doors and windows', () => {
  const upper = copyOutsideWalls(exampleHouse()).floors[1];
  assert.equal(upper.walls.length, 4);
  assert.equal(upper.openings.length, 0);
});
test('stairs turn a quarter at a time', () => {
  let house = addStairs(createHouse(), p(5, 8));
  for (let i = 0; i < 4; i++) house = rotateStairs(house, house.stairs[0].id);
  assert.equal(house.stairs[0].turn, 0);
});
```

History tests: undo then redo returns the same objects; a commit after undo clears redo; committing the current object adds no step; `reset` clears both directions.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement the three files.** `copyOutsideWalls` acts only when Floor 2 has no walls. Example house, built with these edits: a 36 x 24 ft outside rectangle, a divider from (20, 0) to (20, 24), a second from (20, 12) to (36, 12), a front door on the z = 24 wall, a door from the living room into each small room, and at least one window per room.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: edits, undo and example house`

---

### Task 5: House files and autosave

**Files:** Create `src/storage.js`. Test: `tests/storage.test.js`

**Interfaces:**
- Produces:
  - `serializeHouse(house): string`
  - `parseHouse(text): House`, throws `HouseFileError` with a message fit to show
  - `createAutosave(storage): { load(): { house: House | null, problem: boolean }, save(house): boolean }`, key `house-builder:current`

- [ ] **Step 1: Write the failing tests**

```js
test('a house survives saving and opening', () => {
  assert.deepEqual(parseHouse(serializeHouse(exampleHouse())), exampleHouse());
});
test('damaged files are refused', () => {
  const broken = change => { const h = exampleHouse(); change(h); return JSON.stringify(h); };
  for (const text of ['', '{', '[]', '{"version":2}',
    broken(h => { h.floors[0].walls[0].a.x = null; }),
    broken(h => { h.floors[0].walls[0].a.x = 1e9; }),
    broken(h => { h.floors[0].walls[1].id = h.floors[0].walls[0].id; }),
    broken(h => { h.floors[0].openings[0].wallId = 'missing'; }),
    broken(h => { h.floors.pop(); }),
  ]) assert.throws(() => parseHouse(text), HouseFileError);
});
test('autosave reports trouble and keeps damaged text', () => {
  const store = fakeStorage({ 'house-builder:current': '{oops' });
  assert.deepEqual(createAutosave(store).load(), { house: null, problem: true });
  assert.equal(store.getItem('house-builder:current'), '{oops');
  assert.deepEqual(createAutosave(fakeStorage({})).load(), { house: null, problem: false });
  assert.equal(createAutosave(throwingStorage).save(createHouse()), false);
});
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `src/storage.js`.** Build the result from known fields only. Coordinates must be finite and within ±1000 ft; at most 2000 walls per floor; ids unique across the house; `nextId` above every id in use. Message: "This file isn't a house this page can open."
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: house files and autosave`

---

### Task 6: The 3D house

**Files:** Create `src/model/ink.js`, `src/model/building.js`. Test: `tests/building.test.js`

**Interfaces:**
- Consumes: `findOutlines`, `SIZES`, `pointOnWall`.
- Produces:
  - `outlined(group, geometry, position): Mesh` (white surface with black edges)
  - `buildHouse(house, { show = 'both' }): THREE.Group` where `show` is `'1' | '2' | 'both'`. Children are named `Floor 1`, `Floor 2`, `Stairs` (stairs are left out when `show` is `'2'`); door and window groups are named `Door` and `Window`. Wall tops use the material at `group.userData.wallTop`; parts above and below openings are in `group.userData.fillers`.
  - `toRings(points)` and `fromRings(multiPolygon): THREE.Shape[]`
  - `disposeModel(group)`

How walls avoid messy overlapping corners: join all wall rectangles on a floor with `polygonClipping.union`, cut out the openings, and extrude the result to 9 ft. Add plain boxes above doors and above and below windows. Draw black lines only around the joined shape, before openings were cut: bottom, top and upright at each corner. Doors and windows draw their own outlines.

Heights: ground slab -0.5 to 0; Floor 1 walls 0 to 9; Floor 2 slab 9 to 10; Floor 2 walls 10 to 19. The Floor 2 slab is its outlines minus the stair rectangles. Stairs have 16 equal rises over 10 ft.

- [ ] **Step 1: Write the failing tests.** Put shared helpers in `tests/model-helpers.js`: `top` and `bottom` (bounding-box heights), `firstHit(model, origin, direction)` (first mesh hit by a ray), `named(model, name)`.

```js
test('levels sit at the right heights', () => {
  const model = buildHouse(copyOutsideWalls(exampleHouse()), {});
  assert.equal(top(model.getObjectByName('Floor 1')), 9);
  assert.equal(bottom(model.getObjectByName('Floor 2')), 9);
  assert.equal(top(model.getObjectByName('Floor 2')), 19);
});
test('stairs open a hole in the floor above', () => {
  const plain = copyOutsideWalls(exampleHouse());
  assert.ok(firstHit(buildHouse(plain, { show: '2' }), [10, 30, 12], [0, -1, 0]));
  assert.equal(firstHit(buildHouse(addStairs(plain, { x: 10, z: 12 }), { show: '2' }), [10, 30, 12], [0, -1, 0]), undefined);
});
test('each door and window appears once', () => {
  const house = exampleHouse(), model = buildHouse(house, {});
  const count = type => house.floors[0].openings.filter(o => o.type === type).length;
  assert.equal(named(model, 'Door').length, count('door'));
  assert.equal(named(model, 'Window').length, count('window'));
});
test('a wall has no surface across its doorway', () => {
  // From outside the front door at 4 ft high, the first hit belongs to "Door".
});
test('open walls still stand, without a floor', () => {
  const model = buildHouse(addWall(createHouse(), 0, { x: 0, z: 0 }, { x: 10, z: 0 }), {});
  assert.equal(top(model), 9);
  assert.equal(bottom(model), 0);
});
```

For the doorway test, aim a ray along -z from 5 ft outside the front door's centre and assert that the hit object or one of its parents is named `Door`.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement both files.** An empty house returns an empty group.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: build the house in 3D`

---

### Task 7: Roofs

**Files:** Create `src/model/roof.js`; modify `src/model/building.js` to add a `Roof` child when `show` is `'both'`. Test: `tests/roof.test.js`

**Interfaces:**
- Produces:
  - `roofProblem(house, style): null | 'open' | 'shape'`
  - `effectiveRoof(house): 'none' | 'flat' | 'gable' | 'hip'`
  - `buildRoof(house): THREE.Group | null`

Rules: the roof sits on the highest floor with a closed outline. `open` means no floor has one. `shape` means a sloped style was asked for and some outline on that floor isn't a rectangle; rotated rectangles count. `effectiveRoof` shows `none` for `open` and `flat` for `shape`, leaving the saved choice alone so the slope returns if the shape is fixed.

Shapes: sloped roofs rise 0.5 ft per foot from the long walls, with the ridge along the longer side and a 1 ft overhang. Flat roofs are 0.5 ft thick with no overhang. Floor 1 area not covered by Floor 2 gets a flat roof at 9 ft, using `polygonClipping.difference`.

- [ ] **Step 1: Write the failing tests**

```js
test('a sloped roof falls back to flat when the house is reshaped', () => {
  const gable = setRoof(exampleHouse(), 'gable');
  assert.equal(effectiveRoof(gable), 'gable');
  const lShape = addRoom(gable, 0, { x: 36, z: 0 }, { x: 46, z: 10 });
  assert.equal(roofProblem(lShape, 'gable'), 'shape');
  assert.equal(effectiveRoof(lShape), 'flat');
  assert.equal(lShape.roof, 'gable');
});
test('open walls cannot hold a roof', () => {
  const open = addWall(createHouse(), 0, { x: 0, z: 0 }, { x: 10, z: 0 });
  assert.equal(roofProblem(open, 'flat'), 'open');
  assert.equal(buildRoof(setRoof(open, 'flat')), null);
});
test('ridge height follows the shorter side', () => {
  for (const style of ['gable', 'hip']) assert.equal(top(buildRoof(setRoof(exampleHouse(), style))), 15);
});
test('floor 1 is covered where it sticks out past floor 2', () => {
  const house = setRoof(addRoom(exampleHouse(), 1, { x: 0, z: 0 }, { x: 20, z: 24 }), 'gable');
  const hit = firstHit(buildRoof(house), [30, 60, 12], [0, -1, 0]);
  assert.ok(Math.abs(hit.point.y - 9.5) < .01);
});
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement the roof** and add it to `buildHouse`.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: roofs`

---

### Task 8: Canvas, camera and lifting

**Files:** Create `src/view.js`, `src/plan-marks.js`, `src/ui.js`, `src/main.js`, `src/style.css`; modify `index.html`. Test: `tests/view.test.js`, `tests/browser/helpers.js`, `tests/browser/lift.test.js`

**Interfaces:**
- Consumes: Tasks 4 to 7.
- Produces:
  - `liftPose(t, { azimuth, polar }): { azimuth, polar, heightScale }` (pure)
  - `createView(mount): { lift, setLift(t), animateLift(to), setModel(group), setMarks(group), fit(box), resize(), screenToPlan(clientX, clientY), planToScreen({x, z}), pixelsPerFoot, panBy(dx, dy), zoomAt(factor, clientX, clientY), turnBy(dx, dy), render() }`
  - `buildPlanMarks({ house, floor, selection, preview }): THREE.Group`
  - In development only, `window.houseBuilder = { house, view, lift }` for browser tests
  - Test helpers: `openApp(options?)` starts Vite on a free port and Chrome, returning `{ page, close }`; `dragPlan(page, from, to)` drags between plan points; `getHouse(page)`

`view.js` controls the camera itself, without OrbitControls, because the camera must pass smoothly through straight down. Polar angle is 0 when flat and 55 degrees at the starting 3D view, azimuth -32 degrees; turning stops at 5 and 88 degrees. Lift uses smooth easing. Model height is scaled by `max(lift, .001)`. Animation takes 700 ms, or switches at once when `prefers-reduced-motion` is set.

When flat: wall tops are black, fillers are hidden, and plan marks (door swings, window lines, stair treads, dotted grid) are shown. Wall tops fade to white by lift 0.25. Flat shows only the current floor, with Floor 1 in light grey under Floor 2.

- [ ] **Step 1: Write the failing unit test**

```js
test('lift goes from straight down to the 3D view', () => {
  const view = { azimuth: .56, polar: .96 };
  assert.deepEqual(liftPose(0, view), { azimuth: 0, polar: 0, heightScale: .001 });
  assert.deepEqual(liftPose(1, view), { ...view, heightScale: 1 });
  const polar = [0, .25, .5, .75, 1].map(t => liftPose(t, view).polar);
  assert.deepEqual(polar, [...polar].sort((a, b) => a - b));
});
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement the view and page**, temporarily starting with the example house. The slider has clickable **Flat** and **3D** ends and works with arrow keys. Add + / − / fit buttons. If WebGL fails, show: "This page needs 3D graphics, and this browser has them turned off."
- [ ] **Step 4: Write the browser tests**
  - Clicking 3D ends at lift 1, and Flat at 0. With reduced motion, the change is immediate.
  - In 3D, dragging changes the view and leaves the house data unchanged.
  - `planToScreen` then `screenToPlan` returns the same point within 0.05 ft, at 1280 x 800 and again after resizing to 820 x 1180.
  - Screenshots at lift 0, 0.5 and 1 have no console errors. Look at all three.
- [ ] **Step 5: Run `npm test` and `npm run test:browser`.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: canvas that lifts into 3D`

---

### Task 9: Drawing walls and rooms

**Files:** Create `src/tools.js`; modify `src/main.js`, `src/ui.js`, `src/plan-marks.js`. Test: `tests/tools.test.js`, `tests/browser/draw.test.js`

**Interfaces:**
- Consumes: `snapPoint`, edits, history, view.
- Produces:
  - `createTools({ view, state, commit, showPreview }): { setTool(name), cancel(), pointerDown(e), pointerMove(e), pointerUp(e) }`, names `select wall room door window stairs erase`
  - `state: { house, floor, selection, tool }`; `commit(house)` updates history, autosave and the screen
  - `formatFeet(feet): string`

- [ ] **Step 1: Write the failing unit test:** `formatFeet(20)` is `20' 0"`, `formatFeet(12.5)` is `12' 6"`, `formatFeet(11.999)` is `12' 0"`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement the Wall and Room tools.** The preview follows the pointer with its length beside it (both sides for a room). Snap tolerance is 10 screen pixels, or 18 for touch. Right-drag, or two fingers, pans; scroll or pinch zooms. A second finger cancels the current drag. Choosing a drawing tool in 3D lowers to flat. Undo: Ctrl/Cmd+Z. Redo: Ctrl/Cmd+Shift+Z or Ctrl+Y.
- [ ] **Step 4: Start on an empty house.** Wall is active, and the canvas shows "Drag to draw a wall" and **Open an example** until the first edit.
- [ ] **Step 5: Write the browser tests**
  - Dragging (0,0) to (20,0) makes one 20 ft wall; Undo removes it; Redo restores it.
  - Four wall drags make one room.
  - A Room drag makes four walls in one undo step.
  - Clicking without dragging, with Wall and with Room, leaves the house unchanged and Undo unavailable.
  - Escape during a drag, `pointercancel`, and a second touch each leave the house unchanged.
  - Choosing Wall at lift 1 returns to lift 0.
- [ ] **Step 6: Run both test commands.** Expected: PASS.
- [ ] **Step 7: Commit** `feat: draw walls and rooms`

---

### Task 10: Doors, windows, stairs, selecting and erasing

**Files:** Modify `src/tools.js`, `src/ui.js`, `src/plan-marks.js`. Test: `tests/tools.test.js`, `tests/browser/parts.test.js`

**Interfaces:**
- Produces: `pickPart(house, floor, point, tolerance): { kind: 'end' | 'opening' | 'stairs' | 'wall', id?, point?, floor } | null`

- [ ] **Step 1: Write the failing unit test.** `pickPart` prefers, in order, wall end, opening, stairs, wall; returns null in empty space; and never returns stairs on Floor 2.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement the tools.**
  - Door and Window preview at the `findOpeningSlot` position and show nothing where none fits.
  - Stairs place on click. On Floor 2 the button is disabled with "Stairs start on Floor 1", and existing stairs show as an outline.
  - Select highlights in light blue and drags to move. Small buttons beside the selection: **Flip** (door), **Rotate** (stairs), **Delete** (all). Delete and Backspace also work.
  - Dragging a wall end uses `moveWallEnd`. Dragging previews live and commits once on release.
  - Erase highlights the part under the pointer and removes it on click.
  - Clear the selection if its part no longer exists, including after undo.
- [ ] **Step 4: Write the browser tests**
  - Place a door and a window; a second door in the same spot slides beside the first.
  - Drag a wall out 2 ft: the room stays closed and one Undo restores it.
  - Erase a wall with a door: both go, and one Undo restores both.
  - Rotate stairs, flip a door, and delete with the keyboard.
- [ ] **Step 5: Run both test commands.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: doors, windows, stairs and selection`

---

### Task 11: Floors, roof, saving and messages

**Files:** Modify `src/ui.js`, `src/main.js`, `src/style.css`. Test: `tests/browser/save.test.js`, `tests/browser/floors.test.js`

**Interfaces:**
- Consumes: `copyOutsideWalls`, `setRoof`, `roofProblem`, `createAutosave`, `serializeHouse`, `parseHouse`.

- [ ] **Step 1: Add floor controls.** Flat: Floor 1 / Floor 2, and **Copy outside walls** while Floor 2 is empty and Floor 1 has a closed outline. 3D: Floor 1 / Floor 2 / Both. Lifting starts on Both.
- [ ] **Step 2: Add the Roof menu in 3D:** Off, Flat, Gable, Hip. Unavailable choices are greyed out with "Close the outside walls first" (`open`) or "Sloped roofs need a rectangular house" (`shape`).
- [ ] **Step 3: Add the File menu:** New, Open, Save a copy, Open an example. Beside Save a copy: "Your house is also saved in this browser. Clearing browser data deletes it." Save downloads `house.house.json`. New, Open and the example ask "Replace the current house?" if it has any parts. Opening resets undo.
- [ ] **Step 4: Add messages,** announced to screen readers:
  - Bad file: the `HouseFileError` message
  - Damaged autosave: "Your last house couldn't be loaded, so this is a new one."
  - Autosave failed: "This browser isn't saving your house. Use Save a copy to keep it."
- [ ] **Step 5: Write the browser tests**
  - Draw, reload: the house is still there. Save a copy, New, Open that file: the same house returns.
  - Opening a damaged file shows the message and keeps the current house.
  - Start with damaged autosave text: message shown, blank canvas, stored text unchanged until the first edit.
  - With storage blocked, drawing still works and the notice appears.
  - Copy outside walls gives Floor 2 four walls, with Floor 1 visible as a grey guide.
  - Gable is greyed out for an L-shaped house and available for the example.
- [ ] **Step 6: Run both test commands.** Expected: PASS.
- [ ] **Step 7: Commit** `feat: floors, roof and saving`

---

### Task 12: Full run-through

**Files:** Create `tests/browser/journey.test.js`, `README.md`; modify whatever the run-through shows is wrong.

- [ ] **Step 1: Write one journey test:** draw two rooms, add two doors and two windows, add stairs, copy walls to Floor 2, lift, choose Gable, save a copy, reload, reopen the file, and compare the house data.
- [ ] **Step 2: Repeat the drawing and lifting part** at 820 x 1180 with touch input.
- [ ] **Step 3: Check the keyboard and layout.** Every button is reachable with Tab and has a visible focus ring and a name. At 375 px wide, the page opens and turns a house with no sideways scrolling.
- [ ] **Step 4: Look at screenshots** of the empty canvas, a flat plan, half-lifted, full 3D, each roof and Floor 2 with its guide. Fix anything overlapping, cut off or hard to read.
- [ ] **Step 5: Write the README:** what it is, how to run, test and build it, where houses are saved, and its limits.
- [ ] **Step 6: Run `npm test`, `npm run test:browser` and `npm run build`.** Expected: all pass, and the built page loads with no outside requests.
- [ ] **Step 7: Commit** `test: full run-through and README`
- [ ] **Step 8: Hand over.** Ask for someone who hasn't seen it to try drawing a house with a door and lifting it, without help, in about two minutes. Report this as not yet done until a person has tried it.

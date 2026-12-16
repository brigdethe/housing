import { resizeRoom, resizeWall } from './edits.js';
import { contains } from './rooms.js';
import { stairFootprint, wallLength } from './house.js';
import { inside, renameRoom, spaceById, spaces } from './spaces.js';
import { nearestOnLine } from './walls.js';

const number = (value) => Number(value.toFixed(6));
const areaText = (room) => Number(room.area.toFixed(2)) + ' sq ft';

// Find an interior circle that can hold the label even near a diagonal or hole.
function labelSpot(room, walls, flights) {
  const xs = room.points.map((p) => p.x);
  const zs = room.points.map((p) => p.z);
  const inBox = (point) => contains(room.points, point);
  if (room.box && !room.box.x.z && !room.holes.length &&
    !walls.some((wall) => !room.wallIds.includes(wall.id) && inBox({ x: (wall.a.x + wall.b.x) / 2, z: (wall.a.z + wall.b.z) / 2 })) &&
    !flights.some((ring) => ring.some(inBox))) {
    const { origin, width, depth } = room.box;
    return { p: { x: origin.x + width / 2, z: origin.z + depth / 2 }, width, depth };
  }
  const sample = (coords, i) => Math.min(...coords) + (Math.max(...coords) - Math.min(...coords)) * i / 10;
  let best = null;
  for (const i of [5, 1, 2, 3, 4, 6, 7, 8, 9]) {
    for (const j of [5, 1, 2, 3, 4, 6, 7, 8, 9]) {
      const p = { x: sample(xs, i), z: sample(zs, j) };
      if (!inside(room, p) || flights.some((ring) => contains(ring, p))) continue;
      let radius = Infinity;
      for (const { a, b } of walls) {
        radius = Math.min(radius, nearestOnLine(p, a, b).gap);
        if (radius <= best?.radius) break;
      }
      for (const ring of flights) {
        ring.forEach((a, i) => { radius = Math.min(radius, nearestOnLine(p, a, ring[(i + 1) % ring.length]).gap); });
      }
      if (!best || radius > best.radius) best = { p, radius };
    }
  }
  return best;
}

export function createDimensions(ui, view, state, commit) {
  const button = document.createElement('button');
  button.className = 'dimension-button';
  ui.mount.parentElement.append(button);
  ui.controls.push(button);
  const dialog = document.createElement('dialog');
  dialog.className = 'question sizes';
  dialog.setAttribute('aria-labelledby', 'size-title');
  dialog.innerHTML = `<form novalidate>
    <h2 id="size-title"></h2><p></p>
    <label>Room name<input maxlength="60" name="title"></label>
    <div class="size-pair">
      <label>Length (ft)<input type="number" step="any" inputmode="decimal" name="length"></label>
      <label>Width (ft)<input type="number" step="any" inputmode="decimal" name="width"></label>
      <label>Depth (ft)<input type="number" step="any" inputmode="decimal" name="depth"></label>
    </div>
    <p role="alert"></p>
    <div class="answers"><button type="button" class="answer">Cancel</button>
    <button type="submit" class="answer is-main">Apply</button></div>
  </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form');
  const field = (key) => form.elements.namedItem(key);
  const error = dialog.querySelector('[role=alert]');
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onkeydown = (event) => event.stopPropagation();
  let data;
  let flightsFor;
  let labels = [];
  function update() {
    const { selection, tool, house, floor, exact } = state;
    const current = house.floors[floor];
    if (data !== current || flightsFor !== house.stairs) {
      flightsFor = house.stairs;
      const flights = house.stairs.filter((s) => s.floor === floor || s.floor === floor - 1).map(stairFootprint);
      data = current;
      labels.forEach(({ tag }) => tag.remove());
      labels = [];
      for (const room of spaces(data)) {
        const spot = labelSpot(room, data.walls, flights);
        if (!spot) continue;
        const tag = document.createElement('div');
        tag.className = 'room-label';
        tag.textContent = room.name || 'Room';
        const area = document.createElement('span');
        area.textContent = areaText(room);
        tag.append(area);
        ui.overlay.prepend(tag);
        labels.push({ tag, ...spot });
      }
    }
    const room = selection?.kind === 'room' && spaceById(current, selection.id);
    const wall = selection?.kind === 'wall' && current.walls.find((w) => w.id === selection.id);
    button.hidden = !(room || wall || tool === 'room' || tool === 'wall');
    button.textContent = room ? 'Edit room · ' + areaText(room) : wall ? 'Edit length · ' + number(wallLength(wall)) + ' ft'
      : exact ? 'Draw ' + (exact.length ?? exact.width + ' × ' + exact.depth) + ' ft · Cancel' : 'Exact size';
    button.classList.toggle('armed', Boolean(exact));
    button.onclick = () => {
      if (exact) {
        state.exact = null;
        update();
        return;
      }
      const isWall = Boolean(wall || tool === 'wall');
      const keys = isWall ? ['length'] : room && !room.box ? [] : ['width', 'depth'];
      dialog.querySelector('h2').textContent = room ? 'Edit room · ' + areaText(room) : wall ? 'Edit wall' : 'Exact size';
      dialog.querySelector('p').textContent = !selection ? 'Apply, then drag to set the direction.'
        : wall ? 'The first end stays fixed.' : room.box ? 'The top corner stays fixed.' : 'Select a wall to edit an individual side.';
      error.textContent = '';
      for (const key of ['title', 'length', 'width', 'depth']) {
        const input = field(key);
        input.parentElement.hidden = key === 'title' ? !room : !keys.includes(key);
        input.value = key === 'title' ? room?.name ?? '' : wall && key === 'length' ? number(wallLength(wall))
          : room?.box?.[key] ? number(room.box[key]) : '';
      }
      form.onsubmit = (event) => {
        event.preventDefault();
        const sizes = Object.fromEntries(keys.map((key) => [key, field(key).valueAsNumber]));
        const min = isWall ? 0.5 : 1;
        if (keys.some((key) => !Number.isFinite(sizes[key]) || sizes[key] < min || sizes[key] > 3000)) {
          error.textContent = 'Enter a size of at least ' + min + ' ft within the plan.';
          return;
        }
        if (selection) {
          let next = house;
          if (keys.some((key) => sizes[key] !== number(wall ? wallLength(wall) : room.box[key]))) {
            next = wall ? resizeWall(house, floor, wall.id, sizes.length)
              : resizeRoom(house, floor, room.id, sizes.width, sizes.depth);
            if (next === house) {
              error.textContent = 'That size won’t fit. Check nearby walls and openings.';
              return;
            }
          }
          if (room) next = renameRoom(next, floor, room.id, field('title').value);
          commit(next);
        } else {
          state.exact = sizes;
          update();
        }
        dialog.close();
      };
      dialog.showModal();
      field(room ? 'title' : keys[0]).select();
    };
  }

  function place() {
    if (view.lift || !labels.length) return;
    const { left, top } = view.canvas.getBoundingClientRect();
    for (const { tag, p, radius, width, depth } of labels) {
      const { x, y } = view.planToScreen(p);
      const scale = view.pixelsPerFoot;
      const fits = width ? (width - 0.5) * scale > tag.offsetWidth && (depth - 0.5) * scale > tag.offsetHeight
        : (radius - 0.25) * scale > Math.hypot(tag.offsetWidth, tag.offsetHeight) / 2;
      tag.style.visibility = fits ? 'visible' : 'hidden';
      tag.style.transform = `translate(${Math.round(x - left)}px, ${Math.round(y - top)}px) translate(-50%, -50%)`;
    }
  }
  return { update, place, reset() { dialog.close(); state.exact = null; update(); } };
}

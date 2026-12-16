import { resizeRoom, resizeWall, setConstruction } from './edits.js';
import { contains } from './rooms.js';
import { stairMetrics } from './stairs.js';
import { doorLines, accessoryCorners, FLOOR_LIMITS, SIZES, validSize, stairFootprint, wallLength } from './house.js';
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
    !walls.some((wall) => !room.wallIds.includes(wall.id) && inBox({ x: (wall.a.x + wall.b.x) / 2, z: (wall.a.z + wall.b.z) / 2 }))) {
    const {origin,width,depth}=room.box;
    const x=origin.x+width/2, z=origin.z+depth/2;
    const top=Math.min(...zs), bottom=Math.max(...zs);
    const obstacles=flights.filter(ring=>ring.some(inBox)).map(ring=>({
      left:Math.min(...ring.map(p=>p.x)),right:Math.max(...ring.map(p=>p.x)),
      start:Math.min(...ring.map(p=>p.z)),end:Math.max(...ring.map(p=>p.z))
    })).filter(r=>r.left<x+width/2-.01&&r.right>x-width/2+.01&&r.start<bottom-.01&&r.end>top+.01);
    if(!obstacles.length)return {p:{x,z},width,depth};
    const above=Math.min(...obstacles.map(r=>r.start))-top;
    const below=bottom-Math.max(...obstacles.map(r=>r.end));
    const available=Math.max(above,below);
    if(available>=4 && width>=5) {
      const level=above>=below?Math.min(z,top+above/2):Math.max(z,bottom-below/2);
      return {p:{x,z:level},width,depth:available};
    }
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
  ui.editRow.prepend(button);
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
    <label hidden>Wall thickness (ft)<input type="number" step="any" inputmode="decimal" name="wallThickness"></label>
    <label hidden>Ceiling height (ft)<input type="number" step="any" inputmode="decimal" name="wallHeight"></label>
    <button type="button" class="answer defaults" hidden>Restore defaults</button>
    <p role="alert"></p>
    <div class="answers"><button type="button" class="answer">Cancel</button>
    <button type="submit" class="answer is-main">Apply</button></div>
  </form>`;
  dialog.onclose = () => { if (!dialog.open) dialog.remove(); };
  const form = dialog.querySelector('form');
  const field = (key) => form.elements.namedItem(key);
  const error = dialog.querySelector('[role=alert]');
  const defaults = dialog.querySelector('.defaults');
  const cancel = dialog.querySelector('.answers button');
  const apply = dialog.querySelector('[type=submit]');
  cancel.onclick = () => dialog.close();
  function prepare(title, note, keys) {
    document.body.append(dialog);
    dialog.querySelector('h2').textContent = title;
    dialog.querySelector('p').textContent = note;
    error.textContent = '';
    defaults.hidden = !keys.includes('wallHeight');
    cancel.textContent = keys.length ? 'Cancel' : 'Close';
    apply.hidden = !keys.length;
    for (const input of form.querySelectorAll('input')) {
      input.parentElement.hidden = !keys.includes(input.name);
    }
  }

  function settings() {
    const { house, floor } = state;
    const keys = Object.keys(FLOOR_LIMITS);
    prepare('Floor ' + (floor + 1) + ' settings', 'Changes apply to this floor only.', keys);
    for (const key of keys) {
      const [min, max] = FLOOR_LIMITS[key];
      Object.assign(field(key), { min, max, value: house.floors[floor][key] ?? SIZES[key] });
      field(key).parentElement.firstChild.textContent =
        (key === 'wallHeight' ? 'Ceiling height' : 'Wall thickness') + ' (' + min + '-' + max + ' ft)';
    }
    defaults.onclick = () => keys.forEach((key) => { field(key).value = SIZES[key]; });
    form.onsubmit = (event) => {
      event.preventDefault();
      const sizes = Object.fromEntries(keys.map((key) => [key, field(key).valueAsNumber]));
      const invalid = keys.find((key) => !validSize(key, sizes[key]));
      if (invalid) {
        error.textContent = 'Enter a value between ' + FLOOR_LIMITS[invalid].join(' and ') + ' ft.';
        field(invalid).focus();
        return;
      }
      dialog.close();
      commit(setConstruction(house, floor, sizes));
    };
    dialog.showModal();
    field(keys[0]).select();
  }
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
      for (const door of current.openings.filter(o=>o.type==='door')){
        const host=current.walls.find(w=>w.id===door.wallId);
        if(host){
          const lines=doorLines(host,door);
          flights.push([lines[0][0],...lines.filter((_,i)=>i%4===0).map(pair=>pair[1])]);
        }
      }
      for (const post of current.columns ?? []) flights.push(accessoryCorners('column', post));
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
        labels.push({ id: room.id, tag, ...spot });
      }
    }
    const room = selection?.kind === 'room' && spaceById(current, selection.id);
    const wall = selection?.kind === 'wall' && current.walls.find((w) => w.id === selection.id);
    button.classList.remove('low');
    if (selection?.kind === 'stairs') {
      const stairs = house.stairs.find((s) => s.id === selection.id);
      const { rise, run, count, riser, tread, low, headroom } = stairMetrics(house, stairs);
      const fmt = (v) => Number(v.toFixed(2));
      const clearance = headroom === Infinity ? 'Unobstructed' : fmt(Math.max(0, headroom)) + ' ft';
      button.hidden = false;
      button.classList.toggle('low', low);
      button.textContent = 'Stair details · ' + (low ? 'Low headroom' : count + ' steps');
      button.onclick = () => {
        prepare('Stair details', [
          'Total rise ' + fmt(rise) + ' ft / Run ' + run + ' ft',
          count + ' steps / ' + fmt(riser * 12) + ' in rise per step',
          'Tread depth ' + fmt(tread * 12) + ' in',
          (low ? 'Low headroom' : 'Headroom') + ' · ' + clearance,
          'Sketch estimate to slabs, flights and roofs. Flags clearance below 6 ft 8 in.',
        ].join('\n'), []);
        form.onsubmit = (event) => event.preventDefault();
        dialog.showModal();
      };
      return;
    }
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
      prepare(room ? 'Edit room · ' + areaText(room) : wall ? 'Edit wall' : 'Exact size',
        !selection ? 'Apply, then drag to set the direction.'
          : wall ? 'The first end stays fixed.' : room.box ? 'The top corner stays fixed.' : 'Select a wall to edit an individual side.',
        room ? ['title', ...keys] : keys);
      for (const key of ['title', 'length', 'width', 'depth']) {
        const input = field(key);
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
      const thickness = data.wallThickness ?? SIZES.wallThickness;
      const fits = width ? (width - thickness) * scale > tag.offsetWidth && (depth - thickness) * scale > tag.offsetHeight
        : (radius - thickness / 2) * scale > Math.hypot(tag.offsetWidth, tag.offsetHeight) / 2;
      tag.style.visibility = fits ? 'visible' : 'hidden';
      tag.style.transform = `translate(${Math.round(x - left)}px, ${Math.round(y - top)}px) translate(-50%, -50%)`;
    }
  }
  function hitsRoomLabel(id, { clientX, clientY }) {
    const tag = labels.find((label) => label.id === id)?.tag;
    if (!tag || tag.style.visibility === 'hidden' || view.lift) return false;
    const bounds = tag.getBoundingClientRect();
    return clientX >= bounds.left && clientX <= bounds.right && clientY >= bounds.top && clientY <= bounds.bottom;
  }
  return { update, settings, place, hitsRoomLabel, reset() { dialog.close(); state.exact = null; update(); } };
}

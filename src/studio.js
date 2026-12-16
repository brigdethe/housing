import { add, drawIcon, addButton } from './elements.js';
import { spaces } from './spaces.js';
import { FINISHES } from './materials.js';
import { makePattern } from './model/finishes.js';
import './studio.css';

const paths = {
  floors: 'M12 2.8 2 8l10 5.3L22 8 12 2.8ZM2 12.3l10 5.2 10-5.2M2 16.5l10 5.1 10-5.1',
  down: 'm5.5 9 6.5 6 6.5-6',
  up: 'm5.5 15 6.5-6 6.5 6',
  plan: 'M4 3.75h16v16.5H4zM4 11h7m0-7v10m5-1h4m-9 5v2',
  cube: 'm12 2 9.2 5.2v9.7L12 22 2.8 16.9V7.2L12 2Zm-9 5.3 9 5.2 9-5.2M12 12.5V22',
  walk: 'M14.8 3.8a1.65 1.65 0 1 1-3.3 0 1.65 1.65 0 0 1 3.3 0ZM5 13l2-4 5-2 3.3 4.5 3.4 1.7M12 7l-1 6 4 3.5 1 5.2M10.7 13l-2 5.2-3.5 3.4',
  more: 'M5 12h.15m6.75 0h.15m6.75 0h.15',
  cut: 'M3.5 20V8.7L12 3l8.5 5.7V20H16m-8 0H3.5M12 2v4m0 4v4m0 4v4',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2.5m0 17V23M1 12h2.5m17 0H23M4.2 4.2 6 6m12 12 1.8 1.8M4.2 19.8 6 18m12-12 1.8-1.8',
  roof: 'M1.5 15 8 6.5h9l5.5 8.5h-9L8 6.5M4 15v3h16v-3',
  spread: 'M2.5 7 12 2.5 21.5 7 12 11.5ZM2.5 16.5l9.5 5 9.5-5M2.5 12l9.5 5 9.5-5',
  lift: 'M3 7h3m6 0h9M3 17h9m6 0h3M12 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm6 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  select: 'm4 3.5 16 7.6-7.1 2-2.4 7.1z',
  room: 'M8 4h8m4 4v8m-4 4H8m-4-4V8M2 2h4v4H2zM18 2h4v4h-4zM2 18h4v4H2zM18 18h4v4h-4z',
  wall: 'M5.8 15.2 15.2 5.8m-6.4 12.4 9.4-9.4M19 2a3 3 0 1 1 0 6 3 3 0 1 1 0-6ZM5 16a3 3 0 1 1 0 6 3 3 0 1 1 0-6Z',
  door: 'M2.5 20.5h19M6 20V4h12v16m-12 0L14 22V7L6 4m5 10v.5',
  window: 'M4 3.5h16v16H4zM4 11h16M12 4v15M2 21h20',
  stairs: 'M2.5 20.5h4.7v-4.3h4.6v-4.3h4.6V7.5H21V3.2m-18 8 7-7M4 4h6v6',
  multi: 'M8 3H4a1 1 0 0 0-1 1v4m0 8v4a1 1 0 0 0 1 1h4m8 0h4a1 1 0 0 0 1-1v-4m0-8V4a1 1 0 0 0-1-1h-4M7 12l3 3 7-7',
};
const icon = (k) =>
  paths[k]
    ? `<svg viewBox="0 0 24 24" aria-hidden="true" class="i-` + k + `"><path d="` + paths[k] + `"/></svg>`
    : drawIcon(k);
const paletteIcon = '<span class="swatches" aria-hidden="true"><i></i><i></i><i></i></span>';
const one = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
function label(button, key, name, caption = true) {
  button.setAttribute('aria-label', name);
  button.title = name;
  button.innerHTML =
    (key === 'paint' ? paletteIcon : icon(key)) + (caption ? '<span class="label">' + name + '</span>' : '');
  return button;
}
function action(parent, key, name, run, caption = true) {
  return label(addButton(parent, 'studio-button', run), key, name, caption);
}
export function studio({ ui, view, state, tools, chooseTool, lift, apply, walk, changeRoof }) {
  const {
    paper,
    toolbar,
    drawing: palette,
    tools: buttonsByTool,
    steps: init,
    choosing: floors,
    floors: floorChooser,
    addLevel: addFloor,
    file: fileMenu,
    roof,
    lifting: mode,
    flat: plan,
    solid,
    track: splitter,
    panel: group,
    multi,
    actions,
    captions,
  } = ui.studio;
  const app = paper.parentElement;
  const edit = ui.editRow;
  const file = fileMenu.root;
  const fileBtn = fileMenu.button;
  const floorMenu = floorChooser.button;
  const { panel, cut, explode, sunlight: sun } = ui.inspection;
  const top = add(paper, 'div', 'essentials');
  const left = add(top, 'div', 'island levels');
  left.append(floors);
  const right = add(top, 'div', 'island history-file');
  right.append(init, file);
  label(fileBtn, 'more', 'File', false);
  label(addFloor, 'plus', 'Add floor', false);
  top.append(mode);
  mode.classList.add('island');
  label(plan, 'plan', 'Plan');
  label(solid, 'cube', '3D');
  floorMenu.prepend(makeIcon('floors'));
  floorMenu.append(makeIcon('down'));
  action(mode, 'walk', 'Walk', () => to3D('walk'));
  const dock = add(paper, 'div', 'dock island');
  const active = action(dock, 'select', 'Select', (event) => {
    minimize(false);
    if (event.detail === 0) (view.lift ? cross : buttonsByTool.get(state.tool)).focus();
  });
  active.classList.add('active-tool');
  const toolKeys = [...buttonsByTool.keys()];
  const toolList = [...buttonsByTool.values()];
  toolList.forEach((el, i) => {
    const title = el.title;
    label(el, toolKeys[i], captions[i].label);
    el.title = title;
    el.addEventListener('click', (event) => {
      if (el.getAttribute('aria-disabled') === 'true') return;
      minimize(true);
      if (event.detail === 0) active.focus();
    });
  });
  dock.append(palette);
  const modeling = add(dock, 'div', 'modeling');
  const fold = action(
    dock,
    'down',
    'Minimize tools',
    (event) => {
      minimize(true);
      if (event.detail === 0) active.focus();
    },
    false,
  );
  fold.classList.add('fold');
  const bottom = add(paper, 'div', 'finish-zone');
  const materials = action(bottom, 'paint', 'Materials', () => to3D('paint'));
  materials.classList.add('island');
  // The inspector edits the same material records as save, undo and redo.
  const materialPane = add(bottom, 'section', 'paint-pane sheet', { hidden: true });
  materialPane.setAttribute('aria-label', 'Materials');
  const h = add(materialPane, 'div', 'sheet-head');
  add(h, 'span', '', { textContent: 'Materials' });
  action(h, 'close', 'Close materials', () => hidePaint(true), false);
  const tabRow = add(materialPane, 'div', 'paint-tabs');
  const parts = ['wall', 'roof', 'trim'];
  let target = 'wall';
  const buttons = parts.map((part, i) =>
    addButton(
      tabRow,
      '',
      () => {
        target = part;
        paintSync();
      },
      { textContent: ['Walls', 'Roof', 'Trim'][i] },
    ),
  );
  const swatches = add(materialPane, 'div', 'samples');
  const samples = {};
  for (const [key, color] of Object.entries(FINISHES)) {
    const name = key[0].toUpperCase() + key.slice(1);
    const el = (samples[key] = addButton(swatches, 'sample', () => apply(target, { finish: key, color }), {
      title: name,
    }));
    const patch = add(el, 'span', 'patch');
    const texture = makePattern(key);
    patch.style.backgroundImage = 'url(' + texture.image.toDataURL() + ')';
    patch.style.backgroundColor = color;
    texture.dispose();
    add(el, 'span', '', { textContent: name });
  }
  const tint = add(materialPane, 'label', 'tint');
  add(tint, 'span', '', { textContent: 'Tint' });
  const hex = add(tint, 'span', 'hex');
  const color = add(tint, 'input', '', {
    type: 'color',
    onchange: () =>
      apply(target, { finish: state.house.materials?.[target]?.finish ?? 'plaster', color: color.value }),
  });
  color.setAttribute('aria-label', 'Custom tint');
  const noRoof = addButton(materialPane, 'no-roof', () => changeRoof('flat'), {
    textContent: 'Roof is off · Add a flat roof',
  });
  const hint = add(materialPane, 'div', 'paint-hint');
  const footer = add(materialPane, 'div', 'paint-footer');
  addButton(footer, '', () => apply(target), { textContent: 'Use sketch' });
  addButton(footer, '', () => apply(), { textContent: 'Reset all' });
  function paintSync() {
    if (materialPane.hidden) return;
    const item = state.house.materials?.[target];
    buttons.forEach((el, i) => el.setAttribute('aria-pressed', parts[i] === target));
    for (const [name, el] of Object.entries(samples)) el.setAttribute('aria-pressed', item?.finish === name);
    color.value = item?.color ?? '#ffffff';
    hex.textContent = color.value.toUpperCase();
    hint.textContent = {
      wall: 'Applies to all walls, including partitions.',
      roof: 'Applies to all visible roof sections.',
      trim: 'Includes slabs, steps, doors and frames.',
    }[target];
    noRoof.hidden = target !== 'roof' || state.house.roof !== 'none' || !!state.house.roofSections;
  }
  function hidePaint(focus = false) {
    if (!materialPane.hidden) view.frameSwatches(null);
    materialPane.hidden = true;
    materials.setAttribute('aria-expanded', 'false');
    if (focus) materials.focus({ preventScroll: true });
  }
  const lifting = add(paper, 'div', 'sheet lifting', { hidden: true });
  add(lifting, 'span', '', { textContent: 'Lift' });
  lifting.append(splitter);
  function dismiss() {
    hidePaint();
    lifting.hidden = true;
    inspectionApi.close();
  }
  let pending = '',
    small = false;
  function minimize(yes) {
    const start = dock.getBoundingClientRect();
    const changing = small !== yes;
    small = yes;
    dock.classList.toggle('small', small);
    app.classList.toggle('quiet', small);
    refresh();
    if (changing && start.width && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dock.getAnimations().forEach((a) => a.cancel());
      const end = dock.getBoundingClientRect();
      dock.animate(
        [start, end].map((r) => ({ width: r.width + 'px', height: r.height + 'px' })),
        { duration: 245, easing: 'cubic-bezier(.2,.85,.25,1)' },
      );
    }
  }
  // Opening a 3D action from Plan waits for the lift, including reduced-motion lifts.
  function to3D(which) {
    if (which === 'paint' && !materialPane.hidden) {
      hidePaint();
      return;
    }
    if (which === 'slide') {
      lifting.hidden = !lifting.hidden;
      if (!lifting.hidden) one('input', lifting).focus();
      return;
    }
    dismiss();
    pending = which;
    if (view.lift === 1 && !view.isLowering) reveal();
    else if (!lift()) pending = '';
  }
  function reveal() {
    const key = pending;
    pending = '';
    if (key === 'paint') {
      if (!sun.checked) sun.click();
      minimize(innerWidth <= 900 && innerHeight > 460);
      materialPane.hidden = false;
      view.frameSwatches(materialPane);
      materials.setAttribute('aria-expanded', 'true');
      paintSync();
    } else if (key === 'walk') walk();
    else if (key === 'roof') {
      inspectionApi.openRoof(roofs);
      refresh();
    }
  }
  const inspectionApi = ui.inspection;
  const cross = action(modeling, 'cut', 'Cutaway', () => {
    cut.click();
    refresh();
  });
  const spread = action(modeling, 'spread', 'Explode', () => {
    explode.click();
    if (explode.checked) {
      inspectionApi.options('spread', spread);
    }
    refresh();
  });
  const sunlight = action(modeling, 'sun', 'Sunlight', () => {
    if (!sun.checked) sun.click();
    inspectionApi.options('sun', sunlight);
    refresh();
  });
  const roofs = action(modeling, 'roof', 'Roof', () => to3D('roof'));
  action(modeling, 'lift', 'Lift', () => to3D('slide'));
  const roofMenu = roof.root;
  roofMenu.classList.add('roof-choices');
  panel.prepend(roofMenu);
  toolbar.remove();
  const whole = one('.menu-button', roofMenu);
  whole.textContent = 'Whole roof';
  whole.append(makeIcon('down'));
  function makeIcon(k) {
    const t = document.createElement('template');
    t.innerHTML = icon(k);
    return t.content.firstChild;
  }
  const shortcuts = add(edit, 'div', 'quick-select');

  shortcuts.append(multi);
  label(multi, 'multi', 'Multi', true);
  multi.addEventListener(
    'click',
    () => {
      if (state.tool !== 'select') chooseTool('select');
    },
    true,
  );
  multi.addEventListener('click', () => minimize(true));

  edit.insertBefore(ui.bar, group);
  ui.bar.classList.add('joined');
  for (const b of all('button', group)) {
    const title = b.textContent;
    const symbols = {
      Copy: 'M9 8h11v13H9zM15 8V3H4v13h5',
      Paste: 'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 12h6m-6 4h4',
      Mirror: 'M12 2v20M8 6 2.5 17H8zM16 6l5.5 11H16z',
    };
    if (symbols[title]) paths[title.toLowerCase()] = symbols[title];
    if (title !== 'Cancel') label(b, title.toLowerCase(), title, false);
  }
  for (const [, button] of actions) button.setAttribute('aria-label', button.textContent);
  const toolNames = captions.map((tool) => tool.label);
  // Plan coordinates are in feet. Both highlights follow the camera and ignore pointer events.
  const hoverLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  hoverLayer.classList.add('paint-selection');
  paper.insertBefore(hoverLayer, one('.top'));
  const mark = () => {
    const el = document.createElementNS(hoverLayer.namespaceURI, 'path');
    hoverLayer.append(el);
    return el;
  };
  const pre = mark(),
    sel = mark();
  pre.classList.add('candidate');
  sel.classList.add('chosen');
  let hovering = null;
  function trace(el, part) {
    if (!part || view.lift > 0 || state.tool !== 'select' || tools.isDragging) {
      el.removeAttribute('d');
      return;
    }
    const f = state.house.floors[state.floor],
      r = view.canvas.getBoundingClientRect();
    const xy = (p) => {
      const q = view.planToScreen(p);
      return [q.x - r.left, q.y - r.top].join(' ');
    };
    if (part.kind === 'room') {
      const room = spaces(f).find((o) => o.id === part.id);
      if (!room) {
        el.removeAttribute('d');
        return;
      }
      el.classList.remove('line');
      el.setAttribute('d', [room, ...room.holes].map((a) => 'M' + a.points.map(xy).join('L') + 'Z').join(''));
    } else if (part.kind === 'wall') {
      const w = f.walls.find((w) => w.id === part.id);
      if (!w) {
        el.removeAttribute('d');
        return;
      }
      el.classList.add('line');
      el.setAttribute('d', 'M' + xy(w.a) + 'L' + xy(w.b));
      el.style.setProperty('--thick', Math.max(4, view.pixelsPerFoot * (f.wallThickness ?? 0.5)) + 'px');
    } else el.removeAttribute('d');
  }
  const groupHighlights = [];
  function position() {
    trace(pre, hovering);
    trace(sel, state.selection);
    const parts = state.selection?.parts ?? [];
    while (groupHighlights.length > parts.length) groupHighlights.pop().remove();
    parts.forEach((part, i) => {
      if (!groupHighlights[i]) {
        const item = mark();
        item.classList.add('chosen');
        groupHighlights.push(item);
      }
      trace(groupHighlights[i], part);
    });
    if (!state.selection || !sel.hasAttribute('d') || !small || !edit.offsetWidth || innerHeight < 480) {
      edit.style.removeProperty('--near-x');
      edit.style.removeProperty('--near-y');
      edit.classList.remove('near');
      return;
    }
    const r = sel.getBoundingClientRect(),
      w = edit.offsetWidth,
      h = edit.offsetHeight;
    let x = Math.max(12 + w / 2, Math.min(innerWidth - w / 2 - 12, r.left + r.width / 2));
    const top = mode.getBoundingClientRect().bottom + 10,
      bottom = innerHeight - 100;
    let y = r.top - h - 22 >= top ? r.top - h - 22 : r.bottom + 20;
    if (innerWidth < 651) y = r.bottom + 18 + h < bottom ? bottom - h : top;
    else {
      const spots = [...all('.room-label')].map((l) => l.getBoundingClientRect());
      const count = (at) =>
        spots.filter(
          (b) => b.bottom > y - 8 && b.top < y + h + 8 && b.right > at - w / 2 - 10 && b.left < at + w / 2 + 10,
        ).length;
      for (let d = 20; d <= Math.min(w / 2, 300) && count(x); d += 20)
        for (const at of [x + d, x - d]) {
          if (
            at >= w / 2 + 12 &&
            at <= innerWidth - w / 2 - 12 &&
            Math.abs(at - (r.left + r.width / 2)) < w / 2 &&
            count(at) < count(x)
          )
            x = at;
        }
    }
    edit.classList.toggle('near', y >= top && y + h < bottom);
    edit.style.setProperty('--near-x', x + 'px');
    edit.style.setProperty('--near-y', y + 'px');
  }
  function refresh() {
    const solidMode = view.lift > 0 && !view.isLowering;
    const index = toolKeys.indexOf(state.tool);
    const multiMode = state.tool === 'select' && state.multi;
    const name = solidMode ? '3D tools' : multiMode ? 'Multi' : toolNames[index];
    if (active.title !== name || !active.querySelector('.i-up')) {
      label(active, solidMode ? 'cube' : multiMode ? 'multi' : toolKeys[index], name);
      active.setAttribute('aria-label', 'Expand tools');
      active.append(makeIcon('up'));
    }
    active.hidden = !small;
    fold.hidden = small;
    palette.hidden = small || solidMode;
    modeling.hidden = small || !solidMode;
    dock.classList.toggle('in3d', solidMode);
    plan.setAttribute('aria-pressed', !solidMode);
    solid.setAttribute('aria-pressed', solidMode);
    spread.hidden = state.house.floors.length < 2;
    for (const [b, input] of [
      [cross, cut],
      [spread, explode],
      [sunlight, sun],
    ])
      b.setAttribute('aria-pressed', input.checked);
    const dim = one('.dimension-button', edit);
    if (dim && !dim.hidden) {
      const full = dim.dataset.brief === dim.textContent ? dim.dataset.full : dim.textContent;
      const brief =
        full.startsWith('Edit length ·') || full.startsWith('Edit room ·') ? full.split(' · ')[1] + '  ›' : full;
      dim.dataset.full = full;
      dim.dataset.brief = brief;
      dim.setAttribute('aria-label', full);
      dim.textContent = innerWidth <= 510 ? brief : full;
    }
    const joined = state.tool === 'select' && (!!state.selection || !!state.multi);
    shortcuts.hidden = !joined;
    if (joined && multi.parentNode !== shortcuts) shortcuts.append(multi);
    if (!joined && multi.parentNode !== palette) palette.insertBefore(multi, toolList[1]);
    multi.classList.toggle('tool-button', !joined);
    edit.classList.toggle('picked', !!state.selection);
    edit.classList.toggle('part', !!state.selection && !['wall', 'room', 'group'].includes(state.selection.kind));
    edit.classList.toggle('is-select', state.tool === 'select');

    if (view.lift === 0) hidePaint();
    paintSync();
    position();
  }
  document.addEventListener('focusin', (event) => {
    if (!bottom.contains(event.target) && !materialPane.hidden) hidePaint();
    if (!lifting.contains(event.target) && !modeling.contains(event.target)) lifting.hidden = true;
  });
  for (const el of [plan, solid])
    el.addEventListener('click', () => {
      pending = '';
      minimize(false);
    });
  view.canvas.addEventListener('pointerdown', (e) => {
    hovering = null;
    if (!small && e.isPrimary) minimize(true);
    if (!materialPane.hidden) hidePaint();
    lifting.hidden = true;
  });
  view.canvas.addEventListener('pointermove', (e) => {
    if (e.buttons || e.pointerType === 'touch' || view.lift !== 0 || state.tool !== 'select') return;
    const next = tools.candidate(e);
    if (hovering?.kind !== next?.kind || hovering?.id !== next?.id) {
      hovering = next;
      position();
    }
  });
  view.canvas.addEventListener('pointerleave', () => {
    hovering = null;
    position();
  });
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!bottom.contains(e.target)) {
        pending = '';
        hidePaint();
      }
      if (!lifting.contains(e.target) && !e.target.closest('.modeling')) lifting.hidden = true;
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape') return;
      pending = '';
      if (!materialPane.hidden) {
        e.stopImmediatePropagation();
        hidePaint(true);
      } else if (!lifting.hidden) {
        e.stopImmediatePropagation();
        lifting.hidden = true;
      } else if (!small && dock.contains(e.target)) {
        e.stopImmediatePropagation();
        minimize(true);
        active.focus();
      }
    },
    true,
  );
  new ResizeObserver(() => {
    if (!materialPane.hidden) view.frameSwatches(materialPane);
  }).observe(materialPane);
  panel.addEventListener('change', refresh);

  ui.controls.push(dock, left, right, bottom);
  window.addEventListener('resize', refresh);
  minimize(false);
  return {
    refresh,
    position,
    onLift(l) {
      refresh();
      if (l === 1 && pending)
        queueMicrotask(() => {
          if (view.lift === 1) reveal();
        });
    },
  };
}

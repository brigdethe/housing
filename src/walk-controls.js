import { add, addButton } from './elements.js';
import { createWalk } from './walk.js';
import { stairFootprint } from './house.js';

const keys = ['w', 'a', 's', 'd', 'arrowup', 'arrowleft', 'arrowdown', 'arrowright'];

// A fixed-scale plan keeps the nearest opening visible even on very large sites.
function miniMap(root) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '-16 -16 32 32');
  root.append(svg);
  const path = (d) => {
    const line = document.createElementNS(svg.namespaceURI, 'path');
    line.setAttribute('d', d);
    svg.append(line);
    return line;
  };
  const stairs = path('');
  const walls = path('');
  const marker = path('M0 -2.25L1.55 1.6L0 1L-1.55 1.6Z');
  let last;
  return (house, world, p) => {
    const data = house.floors[p.floor];
    if (last !== data) {
      last = data;
      walls.setAttribute('d', world.outlines(p.floor).flat().map((ring) =>
        'M' + ring.map(({ x, z }) => x + ',' + z).join('L') + 'Z').join(''));
      stairs.setAttribute('d', house.stairs.filter((f) => f.floor === p.floor || f.floor + 1 === p.floor)
        .map((f) => 'M' + stairFootprint(f).map(({ x, z }) => x + ',' + z).join('L') + 'Z').join(''));
    }
    for (const el of [stairs, walls]) el.setAttribute('transform', 'translate(' + -p.x + ' ' + -p.z + ')');
    marker.setAttribute('transform', 'rotate(' + p.yaw * 180 / Math.PI + ')');
  };
}

export function createWalkControls(ui, view) {
  const root = add(ui.mount, 'div', 'walk', { hidden: true });
  const status = add(root, 'div', 'walk-status panel');
  const label = add(status, 'span', '');
  const close = addButton(status, 'text-button', exit, { textContent: 'Exit walk', title: 'Exit walk (Esc)' });
  const map = miniMap(root);
  const hint = add(root, 'div', 'walk-hint panel');
  const stick = add(root, 'div', 'walk-stick panel');
  const knob = add(stick, 'div', '');
  const held = new Set();
  let world, house, focus, look, pointer, last;
  let strafe = 0, forward = 0, frame = 0;

  function show(p) {
    const text = 'Floor ' + (p.floor + 1);
    if (label.textContent !== text) label.textContent = text;
    map(house, world, p);
    view.setWalk(p);
  }
  function schedule() {
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  function tick(now) {
    frame = 0;
    const dt = Math.min(100, Math.max(0, now - last)) / 1000;
    const down = (i) => Number(held.has(keys[i]) || held.has(keys[i + 4]));
    const x = strafe + down(3) - down(1), z = forward + down(0) - down(2);
    if (!x && !z) return;
    const p = view.walk;
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    const distance = 5.5 * dt / Math.max(1, Math.hypot(x, z));
    const next = world.move(p, distance * (x * c + z * s), distance * (x * s - z * c));
    if (next.x !== p.x || next.z !== p.z) show(next);
    last = now;
    frame = requestAnimationFrame(tick);
  }
  function release() {
    pointer = null;
    forward = strafe = 0;
    knob.style.transform = '';
  }
  function stop() {
    held.clear();
    look = null;
    release();
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function exit() {
    if (!world) return;
    stop();
    root.hidden = true;
    view.setWalk(null);
    world = house = null;
    if (root.contains(document.activeElement) || document.activeElement === document.body) focus.focus();
  }
  window.addEventListener('blur', stop);
  document.addEventListener('focusin', (event) => {
    if (world && !root.contains(event.target)) stop();
  });
  document.addEventListener('visibilitychange', stop);
  window.addEventListener('keydown', (e) => {
    if (!world || !root.contains(e.target) && e.target !== document.body || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key === 'Escape') {
      e.stopImmediatePropagation();
      exit();
      return;
    }
    if (!keys.includes(e.key.toLowerCase()) || e.target.closest?.('input,select,textarea,[contenteditable]')) return;
    e.preventDefault();
    held.add(e.key.toLowerCase());
    schedule();
  });
  window.addEventListener('keyup', (e) => {
    held.delete(e.key.toLowerCase());
    if (world && held.size) schedule();
  });
  function push(e) {
    const rect = stick.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2, z = e.clientY - rect.top - rect.height / 2;
    const divisor = Math.max(30, Math.hypot(x, z));
    strafe = x / divisor;
    forward = -z / divisor;
    knob.style.transform = 'translate(' + strafe * 30 + 'px,' + -forward * 30 + 'px)';
    schedule();
  }
  // Without cancelling the native pan Chrome can swallow the first tap
  // on Exit after a fast swipe, even with touch-action: none.
  root.addEventListener('touchstart', (e) => {
    if (!close.contains(e.target)) e.preventDefault();
  }, { passive: false });
  root.onpointerdown = (e) => {
    if (e.button || e.target.closest('button')) return;
    close.focus({ preventScroll: true });
    if (stick.contains(e.target)) {
      if (pointer != null) return;
      pointer = e.pointerId;
      push(e);
    } else {
      if (look) return;
      look = e;
    }
    root.setPointerCapture(e.pointerId);
  };
  root.onpointermove = (e) => {
    if (e.pointerId === pointer) push(e);
    if (e.pointerId !== look?.pointerId) return;
    const p = view.walk;
    const yaw = p.yaw + (e.clientX - look.clientX) * 0.006;
    const pitch = Math.max(-1.45, Math.min(1.45, p.pitch - (e.clientY - look.clientY) * 0.006));
    look = e;
    show({ ...p, yaw, pitch });
  };
  root.onlostpointercapture = root.onpointercancel = root.onpointerup = (e) => {
    if (e.pointerId === pointer) release();
    if (e.pointerId === look?.pointerId) look = null;
  };
  root.oncontextmenu = (e) => e.preventDefault();
  return {
    exit,
    enter(data, floor) {
      const next = createWalk(data);
      const p = next.start(floor);
      if (!p) {
        ui.messages.show('miss', 'No clear starting spot on Floor ' + (floor + 1) + '. Choose another floor or enclose a larger room.', { isBrief: true });
        return;
      }
      world = next;
      house = data;
      focus = document.activeElement;
      stick.hidden = !navigator.maxTouchPoints;
      hint.textContent = !stick.hidden ? 'Use pad to move · Drag to look' : 'WASD or arrows to move · Drag to look';
      show(p);
      root.hidden = false;
      close.focus({ preventScroll: true });
    },
  };
}

import { collisions, incomplete, newCollision, overlap, unfinishedStairs } from './geometry.js';
import { stairFootprint } from './house.js';
import { toRings } from './model/shapes.js';
import { checkSupport, newProblem, previewSupport } from './support.js';

function reason({ floor, below, unsupportedParts }) {
  if (unsupportedParts.some((item) => item.kind === 'column')) {
    return 'Place the column on a supported room slab or directly on a column below.';
  }
  if (unsupportedParts.some((item) => item.kind === 'balcony')) {
    return floor ? 'Support the entire balcony with a room, load-bearing edge or columns below.' :
      'Balconies go upstairs. Drag from a horizontal or vertical outside wall.';
  }
  return below.length
    ? `Floor ${floor + 1} extends beyond the supported area of Floor ${floor}.`
    : `Floor ${floor + 1} needs support. Close the outside walls on Floor ${floor} first.`;
}

// Keep paths in plan coordinates. Pan and zoom change only the SVG transform.
export function createSupportFeedback(view, ui, state) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'unsupported');
  svg.setAttribute('aria-hidden', 'true');
  ui.mount.append(svg);
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(path);
  let levels = [];
  let conflicts = [];
  let unfinished;
  // Stairs without a landing. They don't keep the house out of 3D.
  let stairs;
  let saidIn3D = false;
  let requested = false;
  let rejected;
  let dragging = false;

  function place() {
    if (!path.hasAttribute('d')) return;
    const origin = view.planToScreen({ x: 0, z: 0 });
    const { left, top } = view.canvas.getBoundingClientRect();
    path.setAttribute('transform', `translate(${origin.x - left} ${origin.y - top}) scale(${view.pixelsPerFoot})`);
  }

  function paint({ areas = [], unsupportedParts = [], lines = [] } = {}) {
    const shapes = [...areas, ...unsupportedParts.map(({ area }) => area)];
    const fills = shapes.flatMap((poly) => poly.map((ring) => 'M' + ring.join('L') + 'Z'));
    const strokes = lines.map(([a, b]) => `M${a.x},${a.z}L${b.x},${b.z}`);
    if (!fills.length && !strokes.length) path.removeAttribute('d');
    else {
      path.setAttribute('d', [...fills, ...strokes].join(''));
      place();
    }
  }

  const first = () => levels.find((level) => level.invalid) ?? conflicts[0] ?? unfinished;
  const isDue = (issue) => issue && (requested || (issue !== unfinished && issue !== stairs));
  const current = () => {
    const issue = first() ?? stairs;
    return issue?.floor === state.floor && isDue(issue) ? issue : levels[state.floor];
  };

  function block(problem, message = problem.message) {
    dragging = false;
    rejected = problem;
    paint(problem);
    ui.messages.show('support', message);
    return true;
  }

  function reset() {
    rejected = null;
    dragging = false;
    const here = levels[state.floor];
    const issue = first() ?? stairs;
    if (!view.lift) saidIn3D = false;
    else if (issue && issue === stairs) {
      // Once per visit, so that a closed notice stays closed. Plan then marks the place.
      paint();
      if (!saidIn3D) ui.messages.show('support', issue.message);
      saidIn3D = requested = true;
      return;
    }
    paint(current());
    if (issue?.message && isDue(issue)) ui.messages.show('support', issue.message);
    else if (issue?.invalid) ui.messages.show('support', reason(issue) + ' Restore support before using 3D.');
    else if (here?.below && !here.below.length && !view.lift) ui.messages.show('support', reason(here));
    else ui.messages.hide('support');
  }

  // A gesture may revisit a snapped position repeatedly. Results depend
  // on both the immutable proposal and the committed baseline.
  let checked = new WeakMap();
  function check(house) {
    if (!checked.has(house)) {
      checked.set(house, newProblem(levels, checkSupport(house, levels)) ?? newCollision(conflicts, collisions(house)));
    }
    return checked.get(house);
  }

  return {
    place, first, reset,
    explain() {
      requested = true;
      reset();
    },
    duplicate(stairs) {
      block(overlap(state.floor, [toRings(stairFootprint(stairs))]));
    },
    load() {
      checked = new WeakMap();
      conflicts = collisions(state.house);
      levels = checkSupport(state.house, levels);
      unfinished = incomplete(levels);
      stairs = unfinishedStairs(levels);
      requested = false;
      reset();
    },
    reject(house) {
      const problem = check(house);
      if (!problem) return false;
      if (problem.message) return block(problem);
      const message = state.floor < problem.floor
        ? `This change would leave Floor ${problem.floor + 1} unsupported. Keep the walls or columns supporting the red area.`
        : 'Edit blocked. ' + reason(problem);
      return block(problem, message);
    },
    preview(next, pressed) {
      if (!pressed) {
        if (dragging) paint(current());
        dragging = false;
        return;
      }
      if (rejected) reset();
      dragging = true;
      const here = levels[state.floor];
      const proposal = next?.proposal ?? next?.house;
      if (next?.invalid) paint(next.invalid);
      else if (proposal) paint(check(proposal) ?? here);
      else if (here?.below && (next?.walls?.length || next?.stairs)) {
        paint(previewSupport(here.below, next, state.tool === 'room'));
      } else paint(here);
    },
  };
}

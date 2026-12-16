import { checkSupport, newProblem, previewSupport } from './support.js';

function reason({ floor, below }) {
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
  let rejected;
  let dragging = false;

  function place() {
    if (!path.hasAttribute('d')) return;
    const origin = view.planToScreen({ x: 0, z: 0 });
    const { left, top } = view.canvas.getBoundingClientRect();
    path.setAttribute('transform', `translate(${origin.x - left} ${origin.y - top}) scale(${view.pixelsPerFoot})`);
  }

  function paint({ areas = [], flights = [], lines = [] } = {}) {
    const shapes = [...areas, ...flights.map(({ area }) => area)];
    const fills = shapes.flatMap((poly) => poly.map((ring) => 'M' + ring.join('L') + 'Z'));
    const strokes = lines.map(([a, b]) => `M${a.x},${a.z}L${b.x},${b.z}`);
    if (!fills.length && !strokes.length) path.removeAttribute('d');
    else {
      path.setAttribute('d', [...fills, ...strokes].join(''));
      place();
    }
  }

  const first = () => levels.find((level) => level.invalid);

  function reset() {
    rejected = null;
    dragging = false;
    const here = levels[state.floor];
    paint(here);
    const issue = here?.invalid ? here : first();
    if (issue) ui.messages.show('support', reason(issue) + ' Restore support before using 3D.');
    else if (here?.below && !here.below.length && !view.lift) ui.messages.show('support', reason(here));
    else ui.messages.hide('support');
  }

  return {
    place, first, reset,
    load() {
      levels = checkSupport(state.house, levels);
      reset();
    },
    reject(house) {
      const problem = newProblem(levels, checkSupport(house, levels));
      if (!problem) return false;
      dragging = false;
      rejected = problem;
      paint(problem);
      const message = state.floor < problem.floor
        ? `This change would leave Floor ${problem.floor + 1} unsupported. Keep the walls below it closed around the red area.`
        : 'Edit blocked. ' + reason(problem);
      ui.messages.show('support', message);
      return true;
    },
    preview(next, pressed) {
      if (!pressed) {
        if (dragging) paint(levels[state.floor]);
        dragging = false;
        return;
      }
      if (rejected) reset();
      dragging = true;
      const here = levels[state.floor];
      if (next?.house) paint(newProblem(levels, checkSupport(next.house, levels)) ?? here);
      else if (here?.below && (next?.walls?.length || next?.stairs)) {
        paint(previewSupport(here.below, next, state.tool === 'room'));
      } else paint(here);
    },
  };
}

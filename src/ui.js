const ICONS = {
  plus: '<path d="M10 4v12M4 10h12"/>',
  minus: '<path d="M4 10h12"/>',
  fit: '<path d="M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4"/>',
};
// How far each key moves the lift slider.
const KEY_STEPS = {
  ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05, PageUp: 0.25, PageDown: -0.25,
};

function add(parent, tag, className, properties = {}) {
  const element = document.createElement(tag);
  element.className = className;
  Object.assign(element, properties);
  parent.append(element);
  return element;
}

const addButton = (parent, className, onclick, properties) =>
  add(parent, 'button', className, { type: 'button', onclick, ...properties });

function addIconButton(parent, icon, label, onclick) {
  const button = addButton(parent, 'icon-button', onclick, { title: label });
  button.setAttribute('aria-label', label);
  button.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true">${ICONS[icon]}</svg>`;
}

function addGroup(parent, className, label) {
  const group = add(parent, 'div', className);
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  return group;
}

// Builds the page round the canvas. Later controls go in `toolbar`.
export function createUI(app, { onLift, onAnimate, onZoom, onFit }) {
  const toolbar = add(app, 'header', 'toolbar');
  add(toolbar, 'h1', 'app-name', { textContent: 'House builder' });
  const paper = add(app, 'main', 'paper');
  const mount = add(paper, 'div', 'canvas');

  const lifting = addGroup(paper, 'panel lift', 'Lift');
  const flat = addButton(lifting, 'text-button', () => onAnimate(0), { textContent: 'Flat' });
  const track = add(lifting, 'div', 'slider');
  const slider = add(track, 'input', '', { type: 'range', min: 0, max: 1, step: 'any', value: 0 });
  slider.setAttribute('aria-label', 'Lift into 3D');
  const solid = addButton(lifting, 'text-button', () => onAnimate(1), { textContent: '3D' });

  slider.addEventListener('input', () => onLift(Number(slider.value)));
  // Without steps, the browser's own arrow keys move too little to notice.
  slider.addEventListener('keydown', (event) => {
    const step = KEY_STEPS[event.key];
    if (!step || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const lift = Number(slider.value) + step;
    // Rounding lands exactly on both ends.
    onLift(Math.min(1, Math.max(0, Math.round(lift * 100) / 100)));
  });

  const zooming = addGroup(paper, 'panel zoom', 'Zoom');
  addIconButton(zooming, 'plus', 'Zoom in', () => onZoom(1.25));
  addIconButton(zooming, 'minus', 'Zoom out', () => onZoom(1 / 1.25));
  addIconButton(zooming, 'fit', 'Show the whole house', onFit);

  function showLift(lift) {
    slider.value = lift;
    track.style.setProperty('--lift', lift);
    slider.setAttribute('aria-valuetext', lift === 0 ? 'Flat' : lift === 1 ? '3D' : `${Math.round(lift * 100)}% lifted`);
    flat.classList.toggle('is-current', lift === 0);
    solid.classList.toggle('is-current', lift === 1);
    mount.classList.toggle('is-lifted', lift > 0);
  }
  showLift(0);

  return {
    toolbar,
    mount,
    showLift,
    // Replaces the canvas and its controls when nothing can be drawn.
    showProblem(text) {
      paper.replaceChildren();
      add(paper, 'p', 'problem', { textContent: text }).setAttribute('role', 'alert');
    },
  };
}

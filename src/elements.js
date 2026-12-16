// Small helpers that the toolbar, menus and messages are built with.

const ICONS = {
  measure: '<path d="m2 13 11-11 5 5L7 18zM5 10l2 2m1-5 3 3m0-6 2 2"/>',
  info: '<circle cx="10" cy="10" r="8"/><path d="M10 9v5m0-8v.3"/>',
  plus: '<path d="M10 4v12M4 10h12"/>',
  minus: '<path d="M4 10h12"/>',
  close: '<path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/>',
  check: '<path d="M4.5 10.5l3.7 3.7 7.3-8.2"/>',
  select: '<path d="M5 3l11 6.2-4.9 1.3L8.7 15.5z"/>',
  wall: '<path d="M4.5 14.5l11-9"/><circle cx="3.5" cy="15.3" r="1.5"/><circle cx="16.5" cy="4.7" r="1.5"/>',
  room: '<path d="M3.5 4.5h13v11h-13z"/>',
  door: '<path d="M6 17V3.5h8V17M3 17h14"/><circle cx="11.6" cy="10.4" r=".6"/>',
  window: '<path d="M4 3.5h12v13H4zM10 3.5v13M4 10h12"/>',
  stairs: '<path d="M3 16.5h3.6v-3.6h3.6V9.3h3.6V5.7h3.2"/>',
  column: '<path d="M5 3h10v2H5zM7 5v10h6V5M5 15h10v2H5z"/>',
  balcony: '<path d="M3 16h14M3 7h14M4 7v9m4-9v9m4-9v9m4-9v9M6 5V3h8v2"/>',
  bearing: '<path d="M3 7h14M6 7v9m8-9v9M4 16h12M10 2v3M8 3l2 2 2-2"/>',
  erase: '<path d="M8.2 16 3.9 11.7a1.2 1.2 0 0 1 0-1.7l6.2-6.2a1.2 1.2 0 0 1 1.7 0l4.3 4.3a1.2 1.2 0 0 1 0 1.7L9.9 16zM7 6.9l6 6M8.2 16H17"/>',
  flip: '<path d="M10 3v14M7.5 6.5v7L3 13.5zM12.5 6.5v7l4.5 0z"/>',
  rotate: '<path d="M15.8 11.5a6 6 0 1 1-1.5-5.7L16 7.5M16 3.8v3.7h-3.7"/>',
  delete: '<path d="M3.5 5.5h13M8 5.5V3.5h4v2M5.5 5.5l.7 11h7.6l.7-11M8.5 8.5v5M11.5 8.5v5"/>',
  undo: '<path d="M7 4 3.5 7.5 7 11M4 7.5h8a4 4 0 0 1 0 8H8"/>',
  redo: '<path d="M13 4l3.5 3.5L13 11M16 7.5H8a4 4 0 0 0 0 8h4"/>',
  fit: '<path d="M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4"/>',
};

export function add(parent, tag, className, properties = {}) {
  const element = document.createElement(tag);
  element.className = className;
  Object.assign(element, properties);
  parent.append(element);
  return element;
}

export const addButton = (parent, className, onclick, properties) =>
  add(parent, 'button', className, { type: 'button', onclick, ...properties });

export const drawIcon = (icon) => `<svg viewBox="0 0 20 20" aria-hidden="true">${ICONS[icon]}</svg>`;

export function addIconButton(parent, icon, label, onclick) {
  const button = addButton(parent, 'icon-button', onclick, { title: label });
  button.setAttribute('aria-label', label);
  button.innerHTML = drawIcon(icon);
  return button;
}

export function addLabelledButton(parent, className, icon, label, onclick) {
  const button = addButton(parent, className, onclick, { title: label });
  button.innerHTML = drawIcon(icon);
  add(button, 'span', 'label', { textContent: label });
  return button;
}

export function addGroup(parent, className, label) {
  const group = add(parent, 'div', className);
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  return group;
}

// Call it when a focused control is about to go or stop working. Otherwise the page would
// lose its place for anyone using the keyboard.
export function handFocus(from, to) {
  if (from.contains(document.activeElement)) to.focus();
}

let ids = 0;
export const newId = (name) => `${name}-${(ids += 1)}`;

// Says what an element means to people who can't see it, with the text of another one.
export function describe(element, note) {
  note.id ||= newId('note');
  element.setAttribute('aria-describedby', note.id);
}

// Greys out a control, or not when `isBlocked` is false. Unlike a disabled one it stays in
// reach of the keyboard, screen readers and fingers, so people can find out why.
export function setBlocked(control, isBlocked) {
  if (isBlocked) control.setAttribute('aria-disabled', 'true');
  else control.removeAttribute('aria-disabled');
}
export const isBlocked = (control) => control.getAttribute('aria-disabled') === 'true';

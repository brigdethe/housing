import { createRoofEditor } from './roof-editor.js';
import { add, addButton, addGroup, handFocus, newId } from './elements.js';

export function createInspection(paper, flat, onChange, onRoofSection, onLocate) {
  const root = add(paper, 'div', 'inspection');
  const trigger = addButton(root, 'panel text-button', () => toggle(panel.hidden), { textContent: 'View' });
  const panel = addGroup(root, 'panel view-panel', '3D view');
  panel.id = newId('view');
  panel.hidden = true;
  trigger.setAttribute('aria-controls', panel.id);
  trigger.setAttribute('aria-expanded', 'false');

  const section = addGroup(panel, 'inspection-options', 'Inspect');
  function option(text) {
    const row = add(section, 'label', '');
    const input = add(row, 'input', '', { type: 'checkbox', onchange: update });
    row.append(text);
    return input;
  }
  const cut = option('Cutaway');
  const explode = option('Explode');
  const distance = add(section, 'div', 'separation');
  const value = add(distance, 'span', '');
  const range = add(distance, 'input', '', { type: 'range', min: 1, max: 32, value: 12, oninput: update });
  range.setAttribute('aria-label', 'Floor separation');
  distance.remove();

  const edit = addButton(panel, 'text-button edit-roof', () => {
    cut.checked = false;
    display();
    onChange({ ...read(), editRoof: true });
    section.hidden = edit.hidden = true;
    editor.open();
  }, { textContent: 'Roof sections' });
  const editor = createRoofEditor(panel, onRoofSection, onLocate, () => {
    section.hidden = edit.hidden = false;
    edit.focus();
  });

  function toggle(open) {
    if (!open && edit.hidden) {
      editor.close();
      section.hidden = edit.hidden = false;
    }
    trigger.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
    if (open) cut.focus();
  }
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || panel.hidden) return;
    event.stopPropagation();
    toggle(false);
    trigger.focus();
  });
  function outside({ target }) {
    if (!panel.hidden && !root.contains(target)) toggle(false);
  }
  document.addEventListener('pointerdown', outside);
  document.addEventListener('focusin', outside);

  function read() {
    return { cutaway: cut.checked, gap: explode.checked ? Number(range.value) : 0 };
  }
  function display() {
    trigger.classList.toggle('is-current', cut.checked || explode.checked);
    if (explode.checked) {
      if (!distance.isConnected) section.append(distance);
      value.textContent = 'Gap ' + range.value + ' ft';
      range.setAttribute('aria-valuetext', range.value + ' feet');
    } else {
      handFocus(distance, cut);
      distance.remove();
    }
  }
  function update() {
    display();
    onChange(read());
  }
  return {
    load: editor.load,
    show(full) {
      if (!full) {
        handFocus(root, flat);
        toggle(false);
      }
      root.hidden = !full;
    },
    sync(count, shown, reset) {
      if (reset) cut.checked = false;
      if (reset || shown !== 'both' || count < 2) explode.checked = false;
      if (count < 2) handFocus(explode, cut);
      explode.parentElement.hidden = count < 2;
      display();
      return read();
    },
  };
}

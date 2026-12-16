import { FINISHES, PARTS } from './materials.js';
import { createRoofEditor } from './roof-editor.js';
import { add, addButton, addGroup, handFocus, newId } from './elements.js';

export function createInspection(paper, flat, onChange, onRoofSection, onLocate, onMaterial, onWalk) {
  const root = add(paper, 'div', 'inspection');
  const trigger = addButton(root, 'panel text-button', () => toggle(panel.hidden), { textContent: 'View' });
  const panel = addGroup(root, 'panel view-panel', '3D view');
  panel.id = newId('view');
  panel.hidden = true;
  trigger.setAttribute('aria-controls', panel.id);
  trigger.setAttribute('aria-expanded', 'false');

  const home = add(panel, 'div', 'view-home');
  const section = addGroup(home, 'inspection-options', 'Inspect');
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

  const sunlight = option('Sunlight');
  const sky = add(section, 'div', 'sun-options');
  function angle(label, min, max, value) {
    const row = add(sky, 'div', 'separation');
    const caption = add(row, 'span', '');
    const input = add(row, 'input', '', { type: 'range', min, max, value, oninput: update });
    input.setAttribute('aria-label', 'Sun ' + label.toLowerCase());
    return () => {
      caption.textContent = label + ' ' + input.value + '°';
      input.setAttribute('aria-valuetext', input.value + ' degrees');
      return Number(input.value);
    };
  }
  const direction = angle('Direction', 0, 360, 47);
  const elevation = angle('Elevation', 10, 85, 48);

  addButton(home, 'text-button edit-roof', () => {
    toggle(false);
    trigger.focus();
    onWalk();
  }, { textContent: 'Walk' });

  const edit = addButton(home, 'text-button edit-roof', () => {
    cut.checked = false;
    display();
    onChange({ ...read(), editRoof: true });
    home.hidden = true;
    editor.open();
  }, { textContent: 'Roof sections' });
  const editor = createRoofEditor(panel, onRoofSection, onLocate, () => {
    home.hidden = false;
    edit.focus();
  });

  const materials = addGroup(panel, 'materials', 'Building materials');
  materials.hidden = true;
  const decorate = addButton(home, 'text-button edit-roof', () => {
    home.hidden = true;
    materials.hidden = false;
    materials.querySelector('select').focus();
  }, { textContent: 'Materials' });
  const title = (s) => s[0].toUpperCase() + s.slice(1);
  const controls = PARTS.map((part) => {
    const label = title(part);
    add(materials, 'span', '', { textContent: label });
    const select = add(materials, 'select', '');
    select.setAttribute('aria-label', label + ' material');
    add(select, 'option', '', { value: '', textContent: 'Sketch' });
    for (const value of Object.keys(FINISHES)) add(select, 'option', '', { value, textContent: title(value) });
    const color = add(materials, 'input', '', { type: 'color' });
    color.setAttribute('aria-label', label + ' color');
    select.onchange = () => {
      const finish = select.value;
      onMaterial(part, finish ? { finish, color: FINISHES[finish] } : undefined);
    };
    color.onchange = () => onMaterial(part, { finish: select.value || 'plaster', color: color.value });
    return (house) => {
      const item = house.materials?.[part];
      select.value = item?.finish ?? '';
      color.value = item?.color ?? '#ffffff';
    };
  });
  addButton(materials, 'text-button', () => onMaterial(), { textContent: 'Reset materials' });
  addButton(materials, 'text-button', () => {
    materials.hidden = true;
    home.hidden = false;
    decorate.focus();
  }, { textContent: 'Back' });

  function toggle(open) {
    if (!open && home.hidden) {
      if (materials.hidden) editor.close();
      materials.hidden = true;
      home.hidden = false;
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
    const sun = sunlight.checked ? { direction: direction(), elevation: elevation() } : null;
    return { sun, cutaway: cut.checked, gap: explode.checked ? Number(range.value) : 0 };
  }
  function display() {
    trigger.classList.toggle('is-current', cut.checked || explode.checked || sunlight.checked);
    if (!sunlight.checked) sky.remove();
    else if (!sky.isConnected) section.append(sky);
    if (explode.checked) {
      if (!distance.isConnected) section.insertBefore(distance, sunlight.parentElement);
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
    load(house) {
      editor.load(house);
      controls.forEach((load) => load(house));
    },
    show(full) {
      if (!full) {
        handFocus(root, flat);
        toggle(false);
      }
      root.hidden = !full;
    },
    sync(count, shown, reset) {
      if (reset) cut.checked = sunlight.checked = false;
      if (reset || shown !== 'both' || count < 2) explode.checked = false;
      if (count < 2) handFocus(explode, cut);
      explode.parentElement.hidden = count < 2;
      display();
      return read();
    },
  };
}

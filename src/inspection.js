import { createRoofEditor } from './roof-editor.js';
import { add, addGroup, handFocus } from './elements.js';

export function createInspection(paper, flat, onChange, onRoofSection, onLocate) {
  const root = add(paper, 'div', 'inspection');
  const panel = addGroup(root, 'panel view-panel', '3D view');
  panel.hidden = true;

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
  const direction = angle('Direction', 0, 360, 34);
  const elevation = angle('Elevation', 10, 85, 38);

  let origin;
  const editor = createRoofEditor(panel, onRoofSection, onLocate, () => {
    close();
    origin?.focus();
  });
  function close() {
    if (!home.hidden && panel.hidden) return;
    if (home.hidden) editor.close();
    panel.hidden = true;
    home.hidden = false;
  }
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || panel.hidden) return;
    event.stopPropagation();
    close();
    origin?.focus();
  });
  function outside({ target }) {
    if (!panel.hidden && !root.contains(target)) close();
  }
  document.addEventListener('pointerdown', outside);
  document.addEventListener('focusin', outside);

  function read() {
    const sun = sunlight.checked ? { direction: direction(), elevation: elevation() } : null;
    return { sun, cutaway: cut.checked, gap: explode.checked ? Number(range.value) : 0 };
  }
  function display() {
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
    panel, cut, explode, sunlight, close,
    options(which, button) {
      origin = button;
      panel.dataset.which = which;
      panel.hidden = false;
      (which === 'sun' ? sunlight : explode).focus();
    },
    openRoof(button) {
      origin = button;
      cut.checked = false;
      onChange({ ...read(), editRoof: true });
      home.hidden = true;
      panel.hidden = false;
      editor.open();
    },
    load(house) { editor.load(house); },
    show(full) {
      if (!full) {
        handFocus(root, flat);
        close();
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

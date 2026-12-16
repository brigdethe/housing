import { add, addButton, addGroup } from './elements.js';
import { roofSections } from './model/roof.js';

// A small plan stays legible when the selected section is behind the controls.
function locate(map, sections, selected) {
  const points = sections.flatMap(({ polygon }) => polygon[0]);
  const [x, z] = [0, 1].map((axis) => points.map((point) => point[axis]));
  const left = Math.min(...x);
  const top = Math.min(...z);
  const width = Math.max(...x) - left;
  const height = Math.max(...z) - top;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', [left, top, width, height].join(' '));
  for (const section of sections) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', section.polygon.map((ring) => 'M' + ring.join('L') + 'Z').join(''));
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('fill', section === selected ? '#147ccc' : '#ddd');
    svg.append(path);
  }
  map.replaceChildren(svg);
}

export function createRoofEditor(panel, commit, highlight, done) {
  const root = addGroup(panel, 'roof-editor', 'Roof sections');
  root.hidden = true;
  const map = add(root, 'div', 'roof-map');
  const picker = add(root, 'select', '', { onchange: display });
  picker.setAttribute('aria-label', 'Roof section');
  const style = add(root, 'select', '', { onchange: () => commit(picker.value, style.value) });
  style.setAttribute('aria-label', 'Section style');
  for (const [value, textContent] of Object.entries({ none: 'Off', flat: 'Flat', gable: 'Gable', hip: 'Hip' })) {
    add(style, 'option', '', { value, textContent });
  }
  const back = addButton(root, 'text-button', () => { close(); done(); }, { textContent: 'Done' });
  const reason = add(root, 'small', '');
  const row = add(root, 'div', 'separation');
  const pitch = add(row, 'span', '');
  const range = add(row, 'input', '', {
    type: 'range', min: 1, max: 12, oninput: showPitch,
    onchange: () => commit(picker.value, style.value, Number(range.value)),
  });
  range.setAttribute('aria-label', 'Roof pitch');
  root.remove();
  let house, sections;
  function showPitch() {
    pitch.textContent = 'Pitch ' + range.value + '/12';
    range.setAttribute('aria-valuetext', range.value + ' in 12');
  }
  function display() {
    const selected = sections[picker.selectedIndex];
    highlight(selected);
    picker.hidden = style.hidden = map.hidden = !selected;
    row.hidden = !selected || !['gable', 'hip'].includes(selected.style);
    reason.hidden = Boolean(selected?.rect);
    if (!selected) {
      reason.textContent = 'Close the outside walls first.';
      return;
    }
    locate(map, sections, selected);
    style.value = selected.style;
    range.value = selected.pitch;
    showPitch();
    for (const option of [...style.options].slice(2)) option.disabled = !selected.rect;
    if (selected.clipped) reason.textContent = 'This section stays flat to clear a balcony.';
    else reason.textContent = selected.terrace ? 'Terraces stay flat for clearance above.' : 'Slopes need a rectangular outline.';
  }
  function refresh() {
    const key = picker.value;
    picker.replaceChildren();
    sections = roofSections(house);
    sections.forEach(({ key: value, level, terrace }, i) => {
      const textContent = 'Floor ' + (level + 1) + ' / ' + (terrace ? 'Terrace ' : 'Roof ') + (i + 1);
      add(picker, 'option', '', { value, textContent });
    });
    if (sections.some((item) => item.key === key)) picker.value = key;
    display();
  }
  function close() {
    highlight(null);
    root.remove();
    root.hidden = true;
  }
  return {
    load(next) {
      house = next;
      if (!root.hidden) refresh();
    },
    open() {
      panel.append(root);
      root.hidden = false;
      refresh();
      (sections.length ? picker : back).focus();
    },
    close,
  };
}

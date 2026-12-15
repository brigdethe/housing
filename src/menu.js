import { add, addButton, describe, drawIcon, isBlocked, newId, setBlocked } from './elements.js';

// The menu that is open, if any. There is only ever one.
let openMenu = null;
export const isMenuOpen = () => openMenu !== null;

// Adds a button that opens a menu. Each item is { name, label, note }, where the note is a
// short text under the label. With `isChoice`, one of the items is the current choice.
// `onChoose` gets the name of the item that was chosen.
export function createMenu(parent, { label, items, isChoice = false, onChoose }) {
  const root = add(parent, 'div', 'menu');
  const button = addButton(root, 'menu-button', () => (openMenu === menu ? menu.close() : open()), { textContent: label });
  const panel = add(root, 'div', 'menu-panel', { hidden: true });
  const heading = add(panel, 'p', 'menu-note', { hidden: true });
  const list = add(panel, 'div', 'menu-list', { id: newId('menu') });
  list.setAttribute('role', 'menu');
  list.setAttribute('aria-label', label);
  describe(list, heading);
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', list.id);

  let entries, all;
  function populate(options) {
    list.replaceChildren();
    entries = new Map(options.map(({ name, label: text, note = '', action = false }) => {
      const item = addButton(list, 'menu-item', () => choose(name), { tabIndex: -1 });
      item.setAttribute('role', isChoice && !action ? 'menuitemradio' : 'menuitem');
      if (isChoice && !action) item.innerHTML = drawIcon('check');
      const texts = add(item, 'span', 'menu-texts');
      const title = add(texts, 'span', 'menu-label', { textContent: text, id: newId('label') });
      item.setAttribute('aria-labelledby', title.id);
      const hint = add(texts, 'span', 'menu-hint', { textContent: note, hidden: !note });
      if (note) describe(item, hint);
      return [name, { item, hint }];
    }));
    all = [...entries.values()].map(({ item }) => item);
  }
  populate(items);
  const move = (by) => all[(all.indexOf(document.activeElement) + by + all.length) % all.length].focus();

  function open(first = all.find((item) => item.getAttribute('aria-checked') === 'true') ?? all[0]) {
    openMenu?.close();
    openMenu = menu;
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    // These come before anything else on the page, so an open menu keeps keys to itself.
    document.addEventListener('keydown', pressKey, true);
    document.addEventListener('pointerdown', pressOutside, true);
    first.focus();
  }

  function choose(name) {
    if (isBlocked(entries.get(name).item)) return;
    menu.close();
    onChoose(name);
  }

  const keys = {
    ArrowDown: () => move(1),
    // From outside the list, that is the last one too.
    ArrowUp: () => move(all.includes(document.activeElement) ? -1 : 0),
    Home: () => all[0].focus(),
    End: () => all.at(-1).focus(),
    Escape: () => menu.close(),
  };
  function pressKey(event) {
    event.stopPropagation();
    // The browser then moves on from the menu's button.
    if (event.key === 'Tab') menu.close();
    if (!keys[event.key]) return;
    event.preventDefault();
    keys[event.key]();
  }
  function pressOutside(event) {
    if (root.contains(event.target)) return;
    menu.close();
    // Other controls work at once. Anywhere else, the press only closes the menu.
    if (event.target.closest('button, input')) return;
    event.preventDefault();
    event.stopPropagation();
  }

  button.addEventListener('keydown', (event) => {
    if (openMenu === menu || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    open(event.key === 'ArrowDown' ? all[0] : all.at(-1));
  });

  const menu = {
    root,
    button,
    populate,
    close() {
      if (openMenu !== menu) return;
      openMenu = null;
      document.removeEventListener('keydown', pressKey, true);
      document.removeEventListener('pointerdown', pressOutside, true);
      button.setAttribute('aria-expanded', 'false');
      button.focus();
      panel.hidden = true;
    },
    // `note` goes above the items. `choices` says for each name whether it is the current one,
    // and the reason it can't be chosen, or null.
    show({ note, choices }) {
      heading.textContent = note;
      heading.hidden = !note;
      for (const [name, { reason, isChosen }] of Object.entries(choices)) {
        const { item, hint } = entries.get(name);
        item.setAttribute('aria-checked', isChosen);
        setBlocked(item, reason !== null);
        hint.textContent = reason ?? '';
        hint.hidden = !reason;
        if (reason) describe(item, hint);
        else item.removeAttribute('aria-describedby');
      }
    },
  };
  return menu;
}

import { add, addButton, addIconButton, handFocus, newId } from './elements.js';

// How long a brief notice stays.
const BRIEF_MS = 6000;

// Small notices over the paper, which screen readers announce when they have nothing else to
// say. Each has a `key`, and a new one replaces the last with the same key.
// `focusTarget` gives the control to focus when a notice that held the focus goes.
export function createMessages(parent, focusTarget) {
  const area = add(parent, 'div', 'notices');
  const list = add(area, 'div', 'notice-list');
  list.setAttribute('role', 'status');
  const notices = new Map();

  function hide(key) {
    const notice = notices.get(key);
    if (!notice) return;
    clearTimeout(notice.timer);
    notices.delete(key);
    handFocus(notice.element, focusTarget());
    notice.element.remove();
  }

  return {
    list,
    hide,
    // A brief notice goes away by itself.
    show(key, text, { isBrief = false } = {}) {
      hide(key);
      const element = add(list, 'div', 'notice');
      add(element, 'p', '', { textContent: text });
      addIconButton(element, 'close', 'Close message', () => hide(key));
      // A long list scrolls, and the newest notice is at its end.
      list.scrollTop = list.scrollHeight;
      notices.set(key, { element, timer: isBrief ? setTimeout(hide, BRIEF_MS, key) : 0 });
    },
  };
}

export const isAsking = () => document.querySelector('dialog[open]') !== null;

// Asks a question in a window of its own. Resolves to whether the person agreed. The browser
// keeps the focus inside it, and gives it back to where it was afterwards.
export function ask({ title, text, agree }) {
  return new Promise((resolve) => {
    const dialog = add(document.body, 'dialog', 'question');
    const heading = add(dialog, 'h2', '', { textContent: title, id: newId('title') });
    const details = add(dialog, 'p', '', { textContent: text, id: newId('details') });
    dialog.setAttribute('aria-labelledby', heading.id);
    dialog.setAttribute('aria-describedby', details.id);
    const answers = add(dialog, 'div', 'answers');
    addButton(answers, 'answer', () => dialog.close(), { textContent: 'Cancel', autofocus: true });
    addButton(answers, 'answer is-main', () => dialog.close('agree'), { textContent: agree });
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'agree');
    });
    dialog.showModal();
  });
}

import { createAutosave, serializeHouse } from './storage.js';

const MESSAGES = {
  damaged: "Your last house couldn't be loaded, so this is a new one.",
  notSaving: "This browser isn't saving your house. Use Save a copy to keep it.",
  otherTab: 'Another tab changed this house, so it changed here too. Undo goes back to what you had.',
};

// Some browsers refuse even to hand over the storage. Autosave then reports a problem.
function findStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// Saves the house in the browser after every step, and takes over what other tabs save there.
//   tryToBuild(house)       gives its 3D model, or null when it can't be drawn
//   showHouse(model)        shows the current house of `history`, with its model if there is one
//   startWith(house, model) starts afresh with a house
//   isEmpty(house)          whether there is nothing to lose
export function createSaving({ history, tools, messages, tryToBuild, showHouse, startWith, isEmpty }) {
  const autosave = createAutosave(findStorage());
  let isSaving = true;

  // Says so once when saving stops working, and takes that back when it works again.
  function save(house) {
    const worked = autosave.save(house);
    if (worked === isSaving) return;
    isSaving = worked;
    if (worked) messages.hide('saving');
    else messages.show('saving', MESSAGES.notSaving);
  }

  // A different house that another tab saved since the last look, with its model, or null.
  function findNewer() {
    const house = autosave.readNewer();
    if (!house || serializeHouse(house) === serializeHouse(history.current)) return null;
    const model = tryToBuild(house);
    return model && { house, model };
  }

  // Takes over a house from another tab as one step. It isn't saved again, so tabs never answer
  // each other's saves.
  function takeOver({ house, model }) {
    tools.cancel();
    tools.clearSelection();
    history.commit(house);
    showHouse(model);
    messages.show('otherTab', MESSAGES.otherTab);
  }

  // Looks for a newer house from another tab, and returns whether it took one over. During a
  // drag that waits until it ends.
  function takeNewer() {
    if (tools.isDragging) return false;
    const newer = findNewer();
    if (newer) takeOver(newer);
    return newer !== null;
  }

  return {
    save,
    get isSaving() { return isSaving; },
    takeNewer,

    // Saves and shows the house after a step. Saving comes first, so nothing that goes wrong on
    // the screen can lose the step. If another tab has saved a newer house meanwhile, that one
    // stays saved and is taken over on top of the step.
    keepStep() {
      const newer = findNewer();
      if (!newer) save(history.current);
      messages.hide('otherTab');
      showHouse();
      if (newer) takeOver(newer);
    },

    // Opens the saved house, and from then on follows other tabs and people leaving the page.
    // One that can't be read or drawn is left alone until the next edit replaces it.
    start(blank) {
      const saved = autosave.load();
      const model = saved.house && tryToBuild(saved.house);
      if (model) startWith(saved.house, model);
      else startWith(blank);
      const isDamaged = saved.house ? !model : saved.problem && !autosave.isBlocked;
      if (isDamaged) messages.show('damaged', MESSAGES.damaged);

      // News from other tabs can be missed while this one sleeps, so it also looks on waking up.
      window.addEventListener('storage', takeNewer);
      window.addEventListener('pageshow', takeNewer);
      document.addEventListener('visibilitychange', takeNewer);
      // Every step is saved at once. Only where that failed is there something to lose. Having
      // saved a copy changes nothing, because the page can't tell whether the download finished.
      window.addEventListener('pagehide', () => { if (!isSaving) save(history.current); });
      window.addEventListener('beforeunload', (event) => {
        if (!isSaving && !isEmpty(history.current)) event.preventDefault();
      });
    },
  };
}

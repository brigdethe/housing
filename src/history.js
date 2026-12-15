const MOST_STEPS = 200;

// Undo and redo. Houses are never changed in place, so each step is just the house itself.
export function createHistory(house) {
  let current = house;
  let past = [];
  let future = [];
  return {
    get current() {
      return current;
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    commit(next) {
      if (next === current) return;
      past = [...past, current].slice(-MOST_STEPS);
      future = [];
      current = next;
    },
    undo() {
      if (past.length === 0) return;
      future.push(current);
      current = past.pop();
    },
    redo() {
      if (future.length === 0) return;
      past.push(current);
      current = future.pop();
    },
    reset(next) {
      past = [];
      future = [];
      current = next;
    },
  };
}

import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import './style.css';
import { exampleHouse } from './example.js';
import { buildHouse } from './model/building.js';
import { addNavigation } from './navigate.js';
import { buildPlanMarks } from './plan-marks.js';
import { createUI } from './ui.js';
import { createView } from './view.js';

const state = { house: exampleHouse(), floor: 0 };

const ui = createUI(document.querySelector('#app'), {
  onLift: (lift) => view.setLift(lift),
  onAnimate: (lift) => view.animateLift(lift),
  onZoom: (factor) => view.zoomAt(factor),
  onFit: () => view.fit(),
});
const view = createView(ui.mount, { onLift: ui.showLift });

function showHouse() {
  view.setModel(buildHouse(state.house), { floor: state.floor });
  view.setMarks(buildPlanMarks(state));
}

if (view) {
  addNavigation(view);
  showHouse();
  view.fit();
} else {
  ui.showProblem('This page needs 3D graphics, and this browser has them turned off.');
}

// For the browser tests. Builds leave this out.
if (import.meta.env.DEV) {
  window.houseBuilder = {
    get house() { return state.house; },
    get view() { return view; },
    get lift() { return view.lift; },
    load(house) {
      Object.assign(state, { house, floor: 0 });
      showHouse();
      view.fit();
    },
    // Changes the house without moving the view, as an edit does.
    commit(house) {
      state.house = house;
      showHouse();
    },
    setFloor(floor) {
      state.floor = floor;
      showHouse();
    },
  };
}

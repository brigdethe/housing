import { Plan } from '../kit.js';

// A family retreat round a forest court: a lodge with its ridge across, and on either side a
// chalet with its gable and balcony to the front. Covered walks join the three.
const plan = new Plan({
  name: 'Cedar Ridge Retreat', beds: 7, baths: 6.5, roof: 'gable', pitch: 6, raised: 2.5,
  description: 'A seven-bedroom timber retreat round a forest court. Covered walks join a two-storey lodge to two gabled chalets, each with its own porch, balcony and kitchen.',
  wall: 'oak #b98350', top: 'metal #3c6b58', trim: 'plaster #f1e7d3',
});

// The lodge stands at x 0 to 50, Pine Chalet to its left and Fern Chalet to its right.
plan.floor({ height: 10, rooms: {
  Mudroom: [0, 0, 6, 10], Pantry: [0, 10, 6, 18], Kitchen: [6, 0, 20, 18], 'Dining room': [20, 0, 34, 14],
  'Great room': [0, 18, 20, 45], 'Stair hall': [20, 14, 32, 34], Passage: [32, 14, 39, 20], Powder: [39, 14, 43, 20],
  'Garden bath': [43, 14, 50, 20], 'Garden suite': [34, 0, 50, 14], Library: [32, 20, 50, 34],
  'Entrance porch': [20, 34, 32, 42], Veranda: [32, 34, 50, 42],
  'West walk': [-12, 38, 0, 44], 'East walk': [50, 35, 62, 41],
  'Pine living': [-34, 38, -12, 49], 'Pine kitchen': [-34, 22, -20, 38], 'Pine hall': [-20, 22, -12, 38], 'Pine utility': [-42, 22, -34, 34],
  'Pine side porch': [-42, 34, -34, 56], 'Pine entrance': [-34, 49, -24, 56], 'Pine front porch': [-24, 49, -12, 56],
  'Fern living': [62, 34, 82, 48], 'Fern hall': [62, 27, 82, 34], 'Fern kitchen': [62, 19, 74, 27], 'Fern bath': [74, 19, 82, 27],
  'Fern front porch': [62, 48, 72, 55], 'Fern entrance': [72, 48, 82, 55], 'Fern side porch': [82, 32, 89, 55],
} });
plan.floor({ height: 9, rooms: {
  Dressing: [0, 0, 10, 8], 'Primary bath': [0, 8, 10, 18], 'Art room': [10, 0, 20, 18], 'Primary suite': [0, 18, 20, 34],
  'Reading room': [20, 0, 32, 14], Landing: [20, 14, 32, 34], 'Upper passage': [32, 14, 38, 20],
  'Bath 3': [38, 14, 44, 20], 'Bath 4': [44, 14, 50, 20], 'Bedroom 3': [32, 20, 50, 34], 'Bedroom 4': [32, 0, 50, 14],
  'Pine suite': [-34, 38, -12, 49], 'Pine bedroom': [-34, 28, -20, 38], 'Pine bath': [-34, 22, -20, 28], 'Pine landing': [-20, 22, -12, 38],
  'Fern suite': [62, 34, 82, 48], 'Fern landing': [62, 27, 82, 34], 'Fern dressing': [70, 19, 82, 27], 'Fern upper bath': [62, 19, 70, 27],
} });
for (const flight of [[30.25, 25.25, 0], [-13.75, 29.75, 0], [70.75, 32.25, 1]]) {
  plan.stairs(0, ...flight);
  plan.id('s'); // the kit gives two flights in a row the same id
}

const hole = (width, height = 8) => ({ width, height, sill: 0 });
const links = (floor, list) => list.forEach(([one, two, at, type, size]) => plan.link(floor, one, two, at, type, size));
links(0, [
  ['Stair hall', 'Great room', 26, 'rectangle', hole(9)], ['Stair hall', 'Dining room', 25, 'rectangle', hole(6)],
  ['Stair hall', 'Passage', 17, 'rectangle', hole(4)], ['Passage', 'Garden suite', 36.5], ['Passage', 'Powder', 17],
  ['Passage', 'Library', 35.5], ['Garden suite', 'Garden bath', 46.5],
  ['Kitchen', 'Great room', 13, 'rectangle', hole(9)], ['Kitchen', 'Dining room', 7, 'rectangle', hole(7)],
  ['Kitchen', 'Mudroom', 5], ['Kitchen', 'Pantry', 14],
  ['Stair hall', 'Entrance porch', 24.5], ['Library', 'Veranda', 41],
  ['Entrance porch', 'Veranda', 38, 'rectangle', hole(6)],
  ['Great room', 'West walk', 41], ['West walk', 'Pine living', 41],
  ['Veranda', 'East walk', 38, 'rectangle', hole(4.5)], ['East walk', 'Fern living', 38],
  ['Pine living', 'Pine kitchen', -27, 'rectangle', hole(9)], ['Pine living', 'Pine hall', -17.5, 'rectangle', hole(4)],
  ['Pine kitchen', 'Pine utility', 28], ['Pine living', 'Pine entrance', -29], ['Pine living', 'Pine side porch', 43.5],
  ['Pine entrance', 'Pine side porch', 52.5, 'rectangle', hole(5.5)], ['Pine entrance', 'Pine front porch', 52.5, 'rectangle', hole(5.5)],
  ['Fern living', 'Fern hall', 79.5, 'rectangle', hole(4)], ['Fern hall', 'Fern kitchen', 68, 'rectangle', hole(6)], ['Fern hall', 'Fern bath', 78],
  ['Fern living', 'Fern entrance', 77], ['Fern living', 'Fern side porch', 41],
  ['Fern entrance', 'Fern front porch', 51.5, 'rectangle', hole(5.5)], ['Fern entrance', 'Fern side porch', 51.5, 'rectangle', hole(5.5)],
  ['Library', 'Veranda', 35.5, 'window'], ['Library', 'Veranda', 46.5, 'window'],
  ['Pine living', 'Pine front porch', -21, 'window'], ['Pine living', 'Pine front porch', -15.5, 'window'], ['Fern living', 'Fern front porch', 67, 'window'],
]);
links(1, [
  ['Landing', 'Primary suite', 26], ['Primary suite', 'Primary bath', 5], ['Primary bath', 'Dressing', 5], ['Landing', 'Art room', 16],
  ['Landing', 'Reading room', 26, 'rectangle', hole(8, 7.5)], ['Landing', 'Upper passage', 17, 'rectangle', hole(4, 7.5)],
  ['Upper passage', 'Bedroom 3', 35], ['Upper passage', 'Bedroom 4', 35], ['Bedroom 3', 'Bath 3', 41], ['Bedroom 4', 'Bath 4', 47],
  ['Pine landing', 'Pine suite', -17.5], ['Pine landing', 'Pine bedroom', 33], ['Pine landing', 'Pine bath', 25],
  ['Fern landing', 'Fern suite', 79.5], ['Fern landing', 'Fern upper bath', 66], ['Fern landing', 'Fern dressing', 76],
]);

// Porches and walks, with a framed way in at each front door.
for (const name of ['Veranda', 'West walk', 'East walk', 'Pine side porch', 'Pine front porch', 'Fern front porch', 'Fern side porch']) plan.patio(0, name, { every: 9 });
for (const name of ['Entrance porch', 'Pine entrance', 'Fern entrance']) plan.open.add(`0:${name}`);
const entry = (x, z, width, wide) => plan.opening(0, 'rectangle', x, z, { ...hole(width, 7),
  steps: { width: wide - 1, landing: 5, rail: 'posts' }, canopy: { width: wide, depth: 5, style: 'gable', posts: true } });
entry(26, 42, 8, 12);
entry(-29, 56, 6, 9);
entry(77, 55, 6, 9);
plan.opening(0, 'door', 27, 0, { steps: { width: 24, landing: 10, rail: 'posts' }, canopy: { width: 16, depth: 8, style: 'flat', posts: true } });
plan.opening(0, 'door', 3, 0, { steps: { width: 6, landing: 4, rail: 'posts' }, canopy: { width: 6, depth: 4, style: 'gable', posts: true } });

// Balconies over the great room, the veranda and the chalet porches.
plan.opening(1, 'door', 10, 34);
plan.opening(1, 'door', 24, 34);
plan.opening(1, 'door', 41, 34);
plan.opening(1, 'door', -23, 49);
plan.opening(1, 'door', 72, 48);
plan.balcony(1, 1, 34, 19, 44, 'posts');
plan.balcony(1, 21, 34, 49, 41, 'posts');
plan.balcony(1, -33, 49, -13, 55, 'posts');
plan.balcony(1, 63, 48, 81, 54, 'posts');

plan.windows(0, 'Great room', 'front', 3);
for (const z of [22, 27.5, 33]) plan.opening(0, 'window', 0, z);
for (const [x, z] of [[4, 34], [16, 34], [29, 34], [35.5, 34], [46.5, 34], [-29.5, 49], [-16.5, 49], [66.5, 48], [77.5, 48]]) plan.opening(1, 'window', x, z);
const rows = [
  [0, 'Mudroom', 'left', 1], [0, 'Kitchen', 'back', 2], [0, 'Garden suite', 'back', 2], [0, 'Garden suite', 'right', 2], [0, 'Garden bath', 'right', 1], [0, 'Library', 'right', 2],
  [0, 'Pine kitchen', 'back', 2], [0, 'Pine hall', 'back', 1], [0, 'Pine utility', 'left', 1], [0, 'Pine utility', 'back', 1],
  [0, 'Fern kitchen', 'back', 2], [0, 'Fern bath', 'back', 1], [0, 'Fern kitchen', 'left', 1], [0, 'Fern hall', 'left', 1], [0, 'Fern living', 'left', 1],
  [1, 'Dressing', 'left', 1], [1, 'Primary bath', 'left', 1], [1, 'Primary suite', 'left', 2], [1, 'Dressing', 'back', 1], [1, 'Art room', 'back', 1], [1, 'Reading room', 'back', 2],
  [1, 'Bedroom 4', 'back', 3], [1, 'Bedroom 4', 'right', 2], [1, 'Bath 4', 'right', 1], [1, 'Bedroom 3', 'right', 2],
  [1, 'Pine suite', 'left', 1], [1, 'Pine suite', 'right', 1], [1, 'Pine bedroom', 'left', 1], [1, 'Pine bath', 'left', 1], [1, 'Pine bath', 'back', 2], [1, 'Pine landing', 'right', 2], [1, 'Pine landing', 'back', 1],
  [1, 'Fern suite', 'left', 2], [1, 'Fern suite', 'right', 2], [1, 'Fern landing', 'left', 1], [1, 'Fern landing', 'right', 1], [1, 'Fern upper bath', 'left', 1], [1, 'Fern upper bath', 'back', 1], [1, 'Fern dressing', 'back', 2], [1, 'Fern dressing', 'right', 1],
];
for (const row of rows) plan.windows(...row);

plan.roofAt(-23, 35, 'gable', 9);
plan.roofAt(72, 35, 'gable', 9);

// A paved walk to the lodge, and stepping stones across the court to the chalets.
const stones = (bends, width = 3.2) => {
  const spot = (i, t) => [0, 1].map((axis) => {
    const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((n) => bends[Math.min(bends.length - 1, Math.max(0, n))][axis]);
    return (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) / 2;
  });
  const trail = bends.slice(1).flatMap((_, i) => Array.from({ length: 60 }, (__, k) => spot(i, k / 60)));
  let [start, last] = [null, null];
  for (const at of trail) {
    const gap = (q) => Math.hypot(at[0] - q[0], at[1] - q[1]);
    if (!start && (!last || gap(last) >= 0.7)) start = at;
    else if (start && gap(start) >= 2.2) {
      plan.path([start, at], width);
      [last, start] = [at, null];
    }
  }
};
plan.path([[26, 51.5], [26, 76]], 5);
stones([[22.5, 60], [12, 61], [2, 66], [-10, 71], [-22, 71], [-29, 66]]);
stones([[29.5, 64], [40, 63], [50, 66], [62, 70], [72, 69], [77, 65]]);

plan.hedge([1.5, 47.5], [18, 47.5], 6, [3, 2.2]);
plan.hedge([34, 44.5], [48, 44.5], 5, [2.2, 3]);
plan.hedge([-22, 58.5], [-13, 58.5], 4, [3, 2.2]);
plan.hedge([63, 57.5], [70, 57.5], 3, [3, 2.2]);
plan.hedge([-44.5, 24], [-44.5, 54], 7, [2.2, 3]);
for (const [x, z, size, style] of [[-52, 12, 28, 'pine'], [-30, 8, 32, 'pine'], [-9, 14, 27, 'pine'], [-14, -8, 34, 'pine'], [-56, 34, 20, 'pine'], [-54, 56, 15, 'pine'],
  [60, 5, 33, 'pine'], [80, 4, 28, 'pine'], [98, 16, 30, 'pine'], [100, 36, 22, 'pine'], [98, 56, 15, 'pine'], [54, 22, 20, 'pine'],
  [8, -22, 30, 'pine'], [44, -18, 32, 'pine'], [-6, 55, 11, 'round'], [56, 54, 11, 'round']]) plan.tree(x, z, size, style);

export default plan;

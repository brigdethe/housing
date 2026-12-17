import { Plan } from '../kit.js';

// A Mediterranean villa, the same on both sides of its court: a hipped gatehouse in front, an
// arcaded walk around the garden, and a covered patio at the end of each wing and behind the house.
const plan = new Plan({
  name: 'Villa Albarosa', beds: 4, baths: 3, roof: 'flat', raised: 1.5,
  description: 'A courtyard villa you enter through a gatehouse. Arcades run around a garden with crossing paths, the dining room opens to a covered terrace, and the wings end in private patios.',
  wall: 'plaster #e9c195', top: 'brick #b8674c', trim: 'concrete #f3ead9',
});
const MID = 38;
const both = (act) => [(x) => x, (x) => 2 * MID - x].forEach((at, i) => act(at, i === 0));
const hood = (width, depth = 2.5) => ({ canopy: { width, depth, style: 'flat', posts: false } });

plan.floor({ height: 10, rooms: {
  Kitchen: [0, 0, 18, 16], Dining: [18, 0, 34, 16], 'Great room': [34, 0, 58, 16],
  'Guest suite': [58, 0, 69, 16], 'Guest bath': [69, 0, 76, 10], 'Guest closet': [69, 10, 76, 16],
  'West gallery': [18, 16, 32, 22], Foyer: [32, 16, 44, 22], 'East gallery': [44, 16, 58, 22],
  Laundry: [0, 16, 13, 22], Ensuite: [0, 22, 13, 29], Dressing: [0, 29, 13, 34], 'West hall': [13, 16, 18, 34],
  'Primary bedroom': [0, 34, 18, 50], 'Primary patio': [0, 50, 18, 58],
  'Shared bath': [63, 16, 76, 23], 'Bedroom 3': [63, 23, 76, 36], 'East hall': [58, 16, 63, 36],
  'Bedroom 4': [58, 36, 76, 50], 'Garden patio': [58, 50, 76, 58],
  'West cloister': [18, 22, 24, 50], 'North cloister': [24, 22, 52, 28], 'East cloister': [52, 22, 58, 50],
  'Dining terrace': [24, -9, 52, 0], Gatehouse: [31, 53, 45, 62],
} });
for (const name of ['West cloister', 'North cloister', 'East cloister', 'Gatehouse']) plan.open.add(`0:${name}`);
plan.roofAt(MID, 57, 'hip', 5);

// Inside
plan.link(0, 'Kitchen', 'Dining', 8, 'arch', { width: 9, height: 8.5 });
plan.link(0, 'Dining', 'Great room', 8, 'arch', { width: 10, height: 8.5 });
plan.link(0, 'Foyer', 'Great room', 39, 'arch', { width: 8, height: 8.5 });
plan.link(0, 'West gallery', 'Dining', 26, 'arch', { width: 7, height: 8.5 });
plan.link(0, 'West gallery', 'Foyer', 19, 'arch', { width: 4, height: 8 });
plan.link(0, 'East gallery', 'Foyer', 19, 'arch', { width: 4, height: 8 });
plan.link(0, 'West gallery', 'West hall', 19, 'arch', { width: 4, height: 8 });
plan.link(0, 'East gallery', 'East hall', 19, 'arch', { width: 4, height: 8 });
plan.link(0, 'West hall', 'Laundry', 19);
plan.link(0, 'Kitchen', 'Laundry', 8);
plan.link(0, 'West hall', 'Primary bedroom', 15.5);
plan.link(0, 'Primary bedroom', 'Dressing', 6);
plan.link(0, 'Dressing', 'Ensuite', 6);
plan.link(0, 'East hall', 'Guest suite', 60.5);
plan.link(0, 'Guest suite', 'Guest bath', 5);
plan.link(0, 'Guest suite', 'Guest closet', 13);
plan.link(0, 'East hall', 'Shared bath', 20);
plan.link(0, 'East hall', 'Bedroom 3', 29);
plan.link(0, 'East hall', 'Bedroom 4', 60.5);

// The cloister walk around the court
for (const x of [27, 32.5, 38, 43.5, 49]) plan.opening(0, 'arch', x, 28, { width: 4.2, height: 8.5, ...(x === MID && { steps: { width: 7, landing: 2 } }) });
plan.link(0, 'Foyer', 'North cloister', MID);
for (const x of [34.5, 41.5]) plan.link(0, 'Foyer', 'North cloister', x, 'window');
both((at, west) => {
  const [side, hall] = west ? ['West', 'West hall'] : ['East', 'East hall'];
  for (const z of [30.5, 36, 41.5, 47]) plan.opening(0, 'arch', at(24), z, { width: 4, height: 8.5, ...(z === 41.5 && { steps: { width: 6, landing: 2 } }) });
  plan.link(0, `${side} cloister`, 'North cloister', 25, 'arch', { width: 4, height: 8.5 });
  plan.opening(0, 'arch', at(21), 50, { width: 3.5, height: 8 });
  plan.link(0, `${side} gallery`, 'North cloister', at(28), 'window');
  plan.link(0, `${side} cloister`, hall, 25);
  plan.link(0, `${side} cloister`, hall, 30.5, 'window');
  plan.link(0, `${side} cloister`, west ? 'Primary bedroom' : 'Bedroom 4', 41.5);
  plan.link(0, `${side} cloister`, west ? 'Primary bedroom' : 'Bedroom 4', 46, 'window');
  // A private patio at the end of each wing
  const [room, patio] = west ? ['Primary bedroom', 'Primary patio'] : ['Bedroom 4', 'Garden patio'];
  plan.link(0, room, patio, at(9));
  for (const x of [4, 14]) plan.link(0, room, patio, at(x), 'window');
  plan.opening(0, 'arch', at(18), 54, { width: 4.5, height: 8.5, steps: { width: 5.5, landing: 2 } });
  plan.patio(0, patio, { sides: ['front', west ? 'left' : 'right'], every: 9 });
});

// The gatehouse
plan.opening(0, 'arch', MID, 62, { width: 7, height: 8.5, steps: { width: 10, landing: 2 } });
plan.opening(0, 'arch', MID, 53, { width: 7, height: 8.5, steps: { width: 8, landing: 2 } });
for (const x of [31, 45]) plan.opening(0, 'arch', x, 57.5, { width: 4.5, height: 7.5, sill: 1 });

// The terrace behind the dining and great rooms
plan.link(0, 'Dining', 'Dining terrace', 31);
plan.link(0, 'Dining', 'Dining terrace', 27, 'window');
plan.link(0, 'Great room', 'Dining terrace', 45);
for (const x of [38, 49]) plan.link(0, 'Great room', 'Dining terrace', x, 'window');
for (const x of [24, 52]) plan.opening(0, 'arch', x, -4.5, { width: 5, height: 8.5, steps: { width: 6.5, landing: 2 } });
plan.patio(0, 'Dining terrace', { sides: ['back'], every: 9.5 });

// Windows and side doors
plan.opening(0, 'window', 20.75, 0, hood(5));
plan.opening(0, 'window', 55, 0, hood(5));
plan.windows(0, 'Kitchen', 'back', 2, hood(6));
plan.windows(0, 'Kitchen', 'left', 2, hood(6));
plan.opening(0, 'door', 0, 19, { steps: { width: 6, landing: 4, rail: 'posts' }, canopy: { width: 6, depth: 4, style: 'gable', posts: true } });
plan.windows(0, 'Ensuite', 'left', 1, hood(5));
plan.windows(0, 'Dressing', 'left', 1, hood(5));
plan.windows(0, 'Primary bedroom', 'left', 2, hood(6));
plan.windows(0, 'Guest suite', 'back', 1, hood(6));
plan.windows(0, 'Guest bath', 'back', 1, hood(5));
plan.windows(0, 'Guest bath', 'right', 1, hood(6));
plan.windows(0, 'Shared bath', 'right', 1, hood(6));
plan.opening(0, 'door', 76, 31.5, { steps: { width: 10, landing: 6, rail: 'posts' }, canopy: { width: 10, depth: 6, style: 'flat', posts: true } });
plan.opening(0, 'window', 76, 25.5, hood(5));
plan.windows(0, 'Bedroom 4', 'right', 2, hood(6));

// The court: crossing paths, with rings of hedge around the crossing
plan.path([[MID, 32.5], [MID, 48.7]], 3.5);
plan.path([[28.5, 41.5], [36.25, 41.5]], 3);
plan.path([[39.75, 41.5], [47.5, 41.5]], 3);
for (const [radius, angles, size] of [[4.6, [35, 55], 1.7], [7.6, [24, 37, 50, 63], 2]]) {
  for (const angle of angles) for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    plan.bush(MID + sx * radius * Math.cos(angle * Math.PI / 180), 41.5 + sz * radius * Math.sin(angle * Math.PI / 180), size);
  }
}
both((at) => {
  plan.tree(at(28.5), 32.2, 8, 'pine');
  plan.hedge([at(26), 55.5], [at(29.5), 55.5], 2, [2.2]);
  plan.fence([[at(18.5), 57.8], [at(30.5), 57.8]]);
  plan.tree(at(29), 64.5, 11, 'pine');
  plan.tree(at(24), 61.5, 9, 'pine');
  plan.hedge([at(1), 60.2], [at(17), 60.2], 8, [2.6, 1.8]);
  plan.hedge([at(31.5), 69], [at(31.5), 76], 4, [2.4, 1.8]);
});
plan.path([[MID, 66.5], [MID, 79]], 6);
// Sides and back
plan.hedge([-2.4, 24], [-2.4, 57], 14, [2.6, 1.8]);
plan.hedge([-2.4, 1], [-2.4, 14], 6, [2.6, 1.8]);
plan.hedge([78.4, 38], [78.4, 57], 8, [2.6, 1.8]);
plan.hedge([78.4, 1], [78.4, 22], 9, [2.6, 1.8]);
plan.hedge([27, -11.2], [49, -11.2], 9, [2.6, 1.8]);
plan.tree(-13, 2, 17);
plan.tree(10, -15, 15);
plan.tree(66, -14, 18);
plan.tree(90, 10, 15);
plan.tree(92, 46, 14);

export default plan;

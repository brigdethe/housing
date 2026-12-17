import { Plan } from '../kit.js';

// A one-storey pinwheel. Each of the four arms ends in a covered terrace, and one long wall of
// each arm slides on past it. The front door lies at the end of a colonnade beside a planted court.
const plan = new Plan({
  name: 'Four Winds Pavilion', beds: 3, baths: 3.5, roof: 'flat', raised: 1.2,
  description: 'A white one-storey pinwheel around a long gallery. A colonnade leads past a planted court to the front door, and every wing ends in a deep covered terrace behind one long sliding wall.',
  wall: 'concrete #f3f0ea', top: 'metal #a5745a', trim: 'metal #4d3a2f',
});
const band = (width, depth = 4) => ({ canopy: { width, depth, style: 'flat', posts: false } });

plan.floor({ height: 10, rooms: {
  Gallery: [34, 28, 62, 44], Living: [26, 44, 50, 70], 'Music room': [26, 70, 50, 84],
  Kitchen: [62, 22, 80, 40], Dining: [80, 22, 96, 40], Powder: [62, 12, 68, 22], Laundry: [68, 12, 80, 22], Pantry: [80, 12, 88, 22],
  'Art studio': [38, 16, 56, 28], 'North hall': [56, 6, 62, 28], Ensuite: [38, 6, 47, 16], Dressing: [47, 6, 56, 16], 'Primary suite': [38, -10, 62, 6],
  'West hall': [-8, 38, 34, 44], 'Bedroom 2': [17, 20, 34, 38], 'Bedroom 3': [-8, 20, 8, 38], 'Bath 2': [8, 20, 17, 29], 'Bath 3': [8, 29, 17, 38],
  Colonnade: [50, 44, 56, 84], 'South terrace': [26, 84, 50, 96], 'East terrace': [96, 22, 110, 40],
  'North terrace': [38, -22, 62, -10], 'West terrace': [-20, 20, -8, 44], 'Garden walk': [90, 40, 96, 64],
} });
const hole = (width, height = 8.5) => ['rectangle', { width, height, sill: 0 }];

// Inside
plan.link(0, 'Gallery', 'Living', 42, ...hole(12));
plan.link(0, 'Living', 'Music room', 38, ...hole(10));
plan.link(0, 'Gallery', 'Kitchen', 34, ...hole(8));
plan.link(0, 'Kitchen', 'Dining', 31, ...hole(11));
plan.link(0, 'Kitchen', 'Laundry', 74);
plan.link(0, 'Laundry', 'Pantry', 17);
plan.link(0, 'Gallery', 'North hall', 59, ...hole(5));
plan.link(0, 'Gallery', 'Art studio', 47, ...hole(8));
plan.link(0, 'North hall', 'Powder', 17);
plan.link(0, 'North hall', 'Primary suite', 59);
plan.link(0, 'Primary suite', 'Dressing', 51.5);
plan.link(0, 'Primary suite', 'Ensuite', 42.5);
plan.link(0, 'Gallery', 'West hall', 41, ...hole(5));
plan.link(0, 'West hall', 'Bedroom 2', 25.5);
plan.link(0, 'West hall', 'Bedroom 3', 4);
plan.link(0, 'Bedroom 2', 'Bath 2', 24.5);
plan.link(0, 'Bedroom 3', 'Bath 3', 33.5);

// Colonnade and front door
plan.opening(0, 'door', 53, 44);
plan.opening(0, 'window', 59, 44);
plan.opening(0, 'rectangle', 53, 84, { width: 5, height: 8.5, sill: 0, steps: { width: 6, landing: 4 } });
for (const z of [48, 53, 63, 68, 74, 80]) plan.opening(0, 'window', 50, z);
plan.opening(0, 'door', 50, 58);

// South arm
plan.opening(0, 'door', 38, 84);
for (const x of [29, 33.5, 42.5, 47]) plan.opening(0, 'window', x, 84);
plan.opening(0, 'door', 26, 57, { steps: { width: 18, landing: 7 }, canopy: { width: 24, depth: 7, style: 'flat', posts: true } });
for (const z of [48, 52.5, 61.5, 66]) plan.opening(0, 'window', 26, z);
for (const [z, more] of [[73, {}], [77.5, band(13, 3)], [82, {}]]) if (z !== 82) plan.opening(0, 'window', 26, z, more);
plan.opening(0, 'rectangle', 26, 90, { width: 5, height: 8.5, sill: 0, steps: { width: 6, landing: 3 } });

// East arm: a window band under one long canopy
for (const x of [64.5, 69, 73.5, 78, 82.5, 87]) {
  if (x === 78) continue;
  plan.opening(0, 'window', x, 40, x === 73.5 ? band(21) : {});
}
plan.opening(0, 'door', 93, 40);
plan.opening(0, 'door', 96, 31);
for (const z of [26, 36]) plan.opening(0, 'window', 96, z);
plan.opening(0, 'window', 92, 22);
plan.opening(0, 'door', 74, 12, { steps: { width: 8, landing: 5 }, canopy: { width: 10, depth: 5, style: 'flat', posts: true } });
plan.opening(0, 'window', 65, 12);
plan.opening(0, 'window', 84, 12);
plan.opening(0, 'window', 88, 17);
plan.opening(0, 'rectangle', 103, 22, { width: 6, height: 8.5, sill: 0, steps: { width: 7, landing: 3 } });
plan.opening(0, 'rectangle', 93, 64, { width: 5, height: 8.5, sill: 0, steps: { width: 6, landing: 3 } });
for (let z = 43; z < 63; z += 3) plan.opening(0, 'rectangle', 96, z, { width: 1.5, height: 7, sill: 1.5 });

// North arm
plan.opening(0, 'door', 50, -10);
for (const x of [41, 45.5, 54.5, 59]) plan.opening(0, 'window', x, -10);
for (const [z, more] of [[-6.5, {}], [-2, band(13, 3)], [2.5, {}]]) plan.opening(0, 'window', 62, z, more);
plan.opening(0, 'window', 62, 9);
for (const [z, more] of [[-6.5, {}], [-2, band(13, 3)], [2.5, {}], [11, band(6, 3)], [19, {}], [24, band(12, 3)]]) plan.opening(0, 'window', 38, z, more);
plan.opening(0, 'rectangle', 62, -16, { width: 6, height: 8.5, sill: 0, steps: { width: 7, landing: 3 } });

// West arm
for (const x of [-4.5, 0, 4.5, 13.5, 18, 22.5]) plan.opening(0, 'window', x, 44, x === 4.5 ? band(21) : {});
plan.opening(0, 'door', 9, 44, { steps: { width: 6, landing: 4 } });
plan.opening(0, 'door', -8, 41);
plan.opening(0, 'door', -8, 29);
for (const z of [24, 34]) plan.opening(0, 'window', -8, z);
for (const [x, more] of [[-4, {}], [0.5, band(13, 3)], [5, {}], [12.5, band(6, 3)], [20, {}]]) plan.opening(0, 'window', x, 20, more);
plan.opening(0, 'door', 27, 20, { steps: { width: 10, landing: 6 }, canopy: { width: 11, depth: 6, style: 'flat', posts: true } });
plan.opening(0, 'window', 34, 24);
plan.opening(0, 'rectangle', -14, 44, { width: 6, height: 8.5, sill: 0, steps: { width: 7, landing: 3 } });

// Terraces
plan.patio(0, 'Colonnade', { height: 0.5, rail: null, sides: ['right'], every: 8 });
plan.patio(0, 'Garden walk', { height: 0.5, rail: null, sides: ['left'], every: 8 });
plan.patio(0, 'South terrace', { height: 1.5, rail: 'glass', sides: ['front', 'right'], every: 8 });
plan.patio(0, 'East terrace', { height: 1.5, rail: 'glass', sides: ['right', 'front'], every: 9 });
plan.patio(0, 'North terrace', { height: 1.5, rail: 'glass', sides: ['back', 'left'], every: 8 });
plan.patio(0, 'West terrace', { height: 1.5, rail: 'glass', sides: ['left', 'back'], every: 8 });

plan.path([[53, 89.5], [53, 108]], 6);

export default plan;

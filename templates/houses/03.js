import { Plan } from '../kit.js';

// A narrow brick townhouse: a raised stoop beside a parlour bay with a balcony on it, hooded
// windows, and a kitchen wing at the back that shelters a covered patio.
const plan = new Plan({
  name: 'Garnet Terrace', beds: 2, baths: 1.5, roof: 'gable', pitch: 10, raised: 3,
  description: 'A narrow brick townhouse with a railed stoop, a parlour bay under the main bedroom\'s balcony, and a kitchen wing beside a covered garden patio.',
  wall: 'brick #ab5242', top: 'slate #46505e', trim: 'plaster #f4e9d3',
});

plan.floor({ height: 11, rooms: {
  'Powder room': [0, 0, 7.5, 6], 'Stair hall': [0, 6, 7.5, 33], Dining: [7.5, 0, 19, 11],
  "Butler's pantry": [7.5, 11, 19, 16], Parlour: [7.5, 16, 19, 33], 'Parlour bay': [8, 33, 17.5, 38],
  Kitchen: [0, -13, 13, 0], 'Garden patio': [13, -13, 24, 0],
} });
plan.floor({ height: 10, rooms: {
  Bath: [0, 0, 7.5, 6], Landing: [0, 6, 7.5, 23], 'Bedroom 2': [7.5, 0, 19, 11], Study: [7.5, 11, 19, 23],
  'Main bedroom': [0, 23, 19, 33],
} });
plan.stairs(0, 2, 13.75, 0);

plan.link(0, 'Stair hall', 'Parlour', 25, 'arch', { width: 6, height: 8.5 });
plan.link(0, 'Stair hall', 'Dining', 8.5, 'arch', { width: 3.5, height: 8 });
plan.link(0, 'Stair hall', 'Powder room', 5.5);
plan.link(0, 'Parlour', 'Parlour bay', 12.75, 'rectangle', { width: 8, height: 9, sill: 0 });
plan.link(0, "Butler's pantry", 'Parlour', 10);
plan.link(0, "Butler's pantry", 'Dining', 10);
plan.link(0, 'Dining', 'Kitchen', 10.25, 'arch', { width: 4, height: 8.5 });
plan.link(0, 'Dining', 'Garden patio', 16);
plan.link(0, 'Kitchen', 'Garden patio', -4);
plan.link(1, 'Landing', 'Bath', 5.5);
plan.link(1, 'Landing', 'Bedroom 2', 8.5);
plan.link(1, 'Landing', 'Study', 16);
plan.link(1, 'Landing', 'Main bedroom', 5.5);

// Front: the stoop, the bay and the balcony on it.
const hood = { width: 4.4, depth: 1.6, style: 'gable', posts: false };
const shelf = { width: 5, depth: 1.4, style: 'flat', posts: false };
plan.opening(0, 'door', 3.75, 33, { steps: { width: 6.8, landing: 5, rail: 'posts' }, canopy: { width: 7, depth: 5, style: 'gable', posts: true } });
plan.opening(0, 'window', 10.5, 38, { canopy: { ...shelf, width: 4.5 } });
plan.opening(0, 'window', 15, 38, { canopy: { ...shelf, width: 4.5 } });
plan.opening(0, 'window', 17.5, 35.5, { canopy: { ...shelf, width: 4.5 } });
plan.opening(1, 'window', 4, 33, { canopy: shelf });
plan.opening(1, 'door', 10.5, 33, { canopy: hood });
plan.opening(1, 'window', 15.7, 33, { canopy: shelf });
plan.balcony(1, 8, 33, 17.5, 38, 'posts');

// Right side, the one the street sees.
for (const floor of [0, 1]) for (const z of [28.5, 20.5, 13.5, 5.5]) plan.opening(floor, 'window', 19, z, { canopy: shelf });

// Left side.
for (const floor of [0, 1]) for (const z of [28.5, 20.5, 12.5, 3]) plan.opening(floor, 'window', 0, z, { canopy: shelf });
plan.opening(0, 'window', 0, -6.5, { canopy: shelf });

// Back: the kitchen door, the patio and the garden balcony over both.
plan.opening(0, 'window', 3.5, -13, { canopy: shelf });
plan.opening(0, 'door', 9.5, -13, { steps: { width: 6, landing: 4, rail: 'posts' }, canopy: { width: 6, depth: 4, style: 'gable', posts: true } });
plan.opening(0, 'arch', 21.5, 0, { width: 3.4, height: 8, steps: { width: 4.2, landing: 2, rail: 'posts' } });
plan.patio(0, 'Garden patio', { sides: ['right', 'back'], every: 6.5 });
plan.opening(1, 'door', 11, 0, { canopy: hood });
plan.opening(1, 'window', 16, 0, { canopy: shelf });
plan.opening(1, 'window', 3.75, 0, { canopy: shelf });
plan.balcony(1, 7.5, -8, 19, 0, 'posts');

// Garden.
plan.path([[3.75, 42], [3.75, 52]], 4);
plan.path([[21.5, 6], [21.5, 52]], 3);
plan.path([[-7, 54], [30, 54]], 4);
plan.fence([[-5, 50], [1.5, 50]]);
plan.fence([[6, 50], [19.7, 50]]);
plan.fence([[23.3, 50], [27, 50], [27, -34], [-5, -34], [-5, 50]]);
plan.hedge([7.6, 48], [18, 48], 6, [2.4]);
plan.hedge([-3, 47.5], [-3, 36], 5, [2.6, 2]);
plan.hedge([9, 40.2], [16.6, 40.2], 4, [2.6, 1.9]);
plan.hedge([24.8, 46], [24.8, 8], 9, [2.6, 2]);
plan.hedge([15, -15.2], [23, -15.2], 4, [2.8, 2.2]);
plan.path([[9.5, -21], [9.5, -27], [21, -27]], 4);
plan.hedge([-3, -31.5], [24, -31.5], 8, [3, 2.4]);
plan.tree(21, -21, 11);
plan.tree(-10, 12, 18);
plan.tree(38, -18, 20);
plan.tree(-11, -16, 22, 'pine');

export default plan;

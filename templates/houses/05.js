import { Plan } from '../kit.js';

// A concrete house of two shifted upper volumes over a long lower one, with a glass balcony,
// a corner loggia over the entrance and a covered patio around the living room.
const plan = new Plan({
  name: 'Shearwater House', beds: 3, baths: 2.5, roof: 'flat', raised: 2,
  description: 'Two concrete volumes slide past each other over a recessed entrance. A covered patio wraps the living room, and a glass gallery upstairs opens onto a long balcony.',
  wall: 'concrete #e2e1db', top: 'metal #25292c', trim: 'oak #8f5c36',
});

plan.floor({ height: 10, rooms: {
  Laundry: [0, 0, 12, 9], Store: [0, 9, 5, 16], Powder: [5, 9, 12, 16], Study: [0, 16, 12, 28],
  'Entry hall': [12, -3, 21, 21], 'Entry porch': [12, 21, 21, 28],
  Kitchen: [21, 0, 33, 13], Dining: [33, 0, 44, 13], Living: [21, 13, 44, 28],
  'Front patio': [21, 28, 44, 35], 'Side patio': [44, 17, 53, 35],
} });
plan.floor({ height: 9, rooms: {
  Landing: [12, -3, 21, 22], Loggia: [12, 22, 21, 31],
  'Primary bedroom': [0, 17, 12, 31], Ensuite: [0, 8, 7, 17], Dressing: [7, 8, 12, 17],
  'Bedroom 2': [21, 0, 32, 13], Bath: [32, 0, 37, 13], Gallery: [21, 13, 37, 17], 'Bedroom 3': [37, 0, 47, 17],
} });
plan.stairs(0, 19.2, 6.75);
plan.open.add('0:Entry porch');

// What the upper volumes reach past.
for (const [x, z] of [[6, 28], [16.5, 28], [44, 5], [44, 15]]) plan.bearing(0, x, z);

// Ground floor
plan.link(0, 'Entry hall', 'Living', 17, 'rectangle', { width: 7, height: 8, sill: 0 });
plan.link(0, 'Entry hall', 'Study', 18.5);
plan.link(0, 'Entry hall', 'Powder', 13.5);
plan.link(0, 'Entry hall', 'Laundry', 3);
plan.link(0, 'Laundry', 'Store', 2.5);
plan.link(0, 'Kitchen', 'Living', 27, 'rectangle', { width: 8, height: 8, sill: 0 });
plan.link(0, 'Dining', 'Living', 38.5, 'rectangle', { width: 8, height: 8, sill: 0 });
plan.link(0, 'Kitchen', 'Dining', 6.5, 'rectangle', { width: 8, height: 8, sill: 0 });
plan.opening(0, 'door', 16.5, 21);
plan.opening(0, 'rectangle', 16.5, 28, { width: 7.5, height: 8.5, sill: 0, steps: { width: 8, landing: 4 } });
plan.opening(0, 'door', 14.5, -3, { steps: { width: 5, landing: 4, rail: 'glass' }, canopy: { width: 6, depth: 4, style: 'flat', posts: false } });
plan.windows(0, 'Study', 'front', 2);
plan.windows(0, 'Study', 'left', 2);
plan.opening(0, 'window', 0, 12.5);
plan.windows(0, 'Laundry', 'left', 1, { canopy: { width: 6, depth: 2, style: 'flat', posts: false } });
plan.windows(0, 'Laundry', 'back', 1);
plan.windows(0, 'Kitchen', 'back', 2);
plan.opening(0, 'door', 36, 0, { steps: { width: 10, landing: 8, rail: 'glass' }, canopy: { width: 11, depth: 8, style: 'flat', posts: true } });
plan.windows(0, 'Dining', 'right', 2);
plan.opening(0, 'door', 32.5, 28);
for (const x of [24, 28.5, 36.5, 41]) plan.opening(0, 'window', x, 28);
plan.opening(0, 'door', 44, 25);
plan.opening(0, 'window', 44, 20);

plan.patio(0, 'Front patio', { height: 2, rail: 'glass', sides: ['front', 'left'], every: 8 });
plan.patio(0, 'Side patio', { height: 2, rail: 'glass', sides: ['right'], every: 9 });
plan.link(0, 'Front patio', 'Side patio', 31.5, 'rectangle', { width: 5.5, height: 8.5, sill: 0 });
plan.opening(0, 'rectangle', 48.5, 35, { width: 6, height: 8.5, sill: 0, steps: { width: 7, landing: 3 } });
for (const x of [49, 51]) plan.opening(0, 'rectangle', x, 17, { width: 1, height: 7, sill: 1.5 });

// Upper floor
plan.link(1, 'Landing', 'Gallery', 15);
plan.link(1, 'Landing', 'Primary bedroom', 19.5);
plan.link(1, 'Primary bedroom', 'Ensuite', 3.5);
plan.link(1, 'Primary bedroom', 'Dressing', 9.5);
plan.link(1, 'Gallery', 'Bedroom 2', 28.5);
plan.link(1, 'Gallery', 'Bath', 34.5);
plan.link(1, 'Gallery', 'Bedroom 3', 15);
plan.opening(1, 'door', 16.5, 22);
plan.opening(1, 'door', 12, 26.5);
plan.opening(1, 'door', 29, 17);
for (const x of [24.5, 33.5]) plan.opening(1, 'window', x, 17);
plan.opening(1, 'window', 39.5, 17);
plan.opening(1, 'door', 44, 17);
plan.opening(1, 'window', 21, 19.5);
for (const z of [3, 8.5, 14]) plan.opening(1, 'window', 47, z, z === 8.5 ? { canopy: { width: 16, depth: 2.5, style: 'flat', posts: false } } : {});
plan.windows(1, 'Bedroom 3', 'back', 1);
plan.windows(1, 'Bath', 'back', 1);
plan.windows(1, 'Bedroom 2', 'back', 2);
plan.windows(1, 'Landing', 'back', 1, { canopy: { width: 8, depth: 2, style: 'flat', posts: false } });
plan.opening(1, 'window', 12, 2.5);
plan.opening(1, 'window', 3.5, 8);
plan.windows(1, 'Primary bedroom', 'front', 2);
plan.windows(1, 'Primary bedroom', 'left', 2);
plan.windows(1, 'Ensuite', 'left', 1);
plan.balcony(1, 21, 17, 47, 24, 'glass');
plan.patio(1, 'Loggia', { height: 2, rail: 'glass', sides: ['front', 'right'], columns: false });
plan.column(1, 20, 30);

// Garden: one long path joins the entrance and the patio around a planted court.
plan.path([[16.5, 35.5], [16.5, 46], [48.5, 46], [48.5, 41.5]], 5);
plan.path([[32.5, 46], [32.5, 60]], 5);
plan.path([[14.5, -10.5], [14.5, -17], [36, -17], [36, -11.5]], 4);
plan.hedge([23.5, 37], [43, 37], 9, [2.4]);
plan.hedge([23, 41.2], [42.5, 41.2], 4, [3.8]);
plan.hedge([1.5, 30.5], [10, 30.5], 4, [2.6, 3.2]);
plan.hedge([55.5, 19], [55.5, 34], 7, [2.6]);
plan.hedge([47, 1.5], [47, 13], 4, [3, 2.2]);
plan.hedge([4, 50], [27, 50], 8, [2.6]);
plan.hedge([38, 50], [58, 50], 7, [2.6]);
plan.hedge([23, -2], [28.5, -2], 3, [2.2]);
plan.fence([[-5, 39], [13, 39]], 'bars');
plan.fence([[-5, 39], [-5, 4]], 'bars');
plan.tree(1.5, 35, 8);
plan.tree(-11, 42, 13);
plan.tree(-11, 20, 18);
plan.tree(-9, 2, 22, 'pine');
plan.tree(2, -12, 26, 'pine');
plan.tree(25, -11, 15);
plan.tree(52, -11, 27, 'pine');
plan.tree(61, -4, 20, 'pine');
plan.tree(63, 14, 14);

export default plan;

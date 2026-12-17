import { Plan } from '../kit.js';

// A desert ranch in an L: the living wing reaches forward on the right, the bedrooms lie behind
// an arcade along the garden court, and both ends open onto covered patios.
const plan = new Plan({
  name: 'Casa Ocotillo', beds: 3, baths: 2, roof: 'flat', raised: 1.5,
  description: 'A long, low desert ranch around a garden court. An arched loggia shelters the front door, and the living room and the primary bedroom each open onto a covered patio.',
  wall: 'plaster #f0e1c8', top: 'metal #a39686', trim: 'oak #95552f',
});

plan.floor({ height: 10, rooms: {
  Kitchen: [62, 0, 82, 14], Dining: [62, 14, 82, 26], Living: [62, 26, 82, 42], 'Living patio': [62, 42, 82, 52],
  Pantry: [58, 0, 62, 9], Laundry: [50, 0, 58, 9], Foyer: [50, 9, 62, 20], Loggia: [25, 20, 62, 28],
  'Bedroom 2': [40, 0, 50, 14], Bath: [35, 0, 40, 9], Linen: [35, 9, 40, 14], 'Bedroom 3': [25, 0, 35, 14],
  Gallery: [25, 14, 50, 20],
  Dressing: [20, 0, 25, 9], Ensuite: [11, 0, 20, 9], 'Primary bedroom': [11, 9, 25, 24], 'Primary patio': [0, 8, 11, 24],
} });
plan.open.add('0:Loggia');
const hood = (width, depth = 2.5) => ({ canopy: { width, depth, style: 'flat', posts: false } });

// Inside
plan.link(0, 'Kitchen', 'Dining', 72, 'arch', { width: 10, height: 8.5 });
plan.link(0, 'Dining', 'Living', 72, 'arch', { width: 12, height: 8.5 });
plan.link(0, 'Foyer', 'Dining', 17, 'arch', { width: 4.5, height: 8 });
plan.link(0, 'Foyer', 'Gallery', 17, 'arch', { width: 4, height: 8 });
plan.link(0, 'Kitchen', 'Pantry', 5);
plan.link(0, 'Foyer', 'Laundry', 54);
plan.link(0, 'Gallery', 'Bedroom 2', 44);
plan.link(0, 'Gallery', 'Linen', 37.5);
plan.link(0, 'Linen', 'Bath', 37.5);
plan.link(0, 'Gallery', 'Bedroom 3', 31);
plan.link(0, 'Gallery', 'Primary bedroom', 17);
plan.link(0, 'Primary bedroom', 'Dressing', 22.5);
plan.link(0, 'Primary bedroom', 'Ensuite', 16);

// The loggia, with the front door in line with its first arch
for (const x of [29, 35, 41, 47, 53]) {
  plan.opening(0, 'arch', x, 28, { width: 4.5, height: 8.5, ...(x === 53 && { steps: { width: 6.5, landing: 2 } }), ...(x === 29 && { steps: { width: 6, landing: 2 } }) });
}
plan.opening(0, 'arch', 25, 26, { width: 2.5, height: 8 });
plan.opening(0, 'circle', 59, 28, { width: 3, sill: 4 });
plan.link(0, 'Foyer', 'Loggia', 53);
plan.link(0, 'Foyer', 'Loggia', 58, 'window');
for (const x of [47, 41, 29]) plan.link(0, 'Gallery', 'Loggia', x, 'window');
plan.link(0, 'Gallery', 'Loggia', 35);

// The living room opens to its patio in front and to a porch on the court
plan.link(0, 'Living', 'Living patio', 72);
plan.link(0, 'Living', 'Living patio', 67, 'window');
plan.link(0, 'Living', 'Living patio', 77, 'window');
plan.opening(0, 'arch', 62, 47, { width: 5, height: 8.5, steps: { width: 7, landing: 2 } });
plan.patio(0, 'Living patio', { sides: ['front', 'right'], every: 10 });
plan.opening(0, 'door', 62, 37.5, { steps: { width: 8, landing: 5, rail: 'posts' }, canopy: { width: 8, depth: 5, style: 'flat', posts: true } });
plan.opening(0, 'window', 62, 31, hood(4.5));

// The primary patio
plan.link(0, 'Primary bedroom', 'Primary patio', 16);
plan.link(0, 'Primary bedroom', 'Primary patio', 11.5, 'window');
plan.link(0, 'Primary bedroom', 'Primary patio', 20.5, 'window');
plan.opening(0, 'arch', 5.5, 24, { width: 5, height: 8.5, steps: { width: 7, landing: 2 } });
plan.patio(0, 'Primary patio', { sides: ['left', 'back'], every: 8 });
plan.opening(0, 'window', 15.5, 24, hood(5, 3));
plan.opening(0, 'window', 20.5, 24, hood(5, 3));

// The other sides
plan.windows(0, 'Living', 'right', 2, hood(6.5));
plan.opening(0, 'door', 82, 20, { steps: { width: 11, landing: 6, rail: 'posts' }, canopy: { width: 11, depth: 6, style: 'flat', posts: true } });
plan.windows(0, 'Kitchen', 'right', 1, hood(6.5));
plan.windows(0, 'Kitchen', 'back', 2, hood(6.5));
plan.opening(0, 'door', 54, 0, { steps: { width: 8, landing: 5, rail: 'posts' }, canopy: { width: 8, depth: 5, style: 'flat', posts: true } });
plan.windows(0, 'Bedroom 2', 'back', 1, hood(7));
plan.windows(0, 'Bath', 'back', 1, hood(4.5));
plan.windows(0, 'Bedroom 3', 'back', 1, hood(7));
plan.windows(0, 'Ensuite', 'back', 1, hood(6.5));
plan.opening(0, 'window', 11, 4, hood(5.5));

// The garden court: a walk to the front door, crossed by one between the patios
plan.path([[53, 32.5], [53, 68]], 4);
plan.path([[55, 47], [57.8, 47]], 4);
plan.path([[51, 47], [3.5, 47]], 4);
plan.path([[5.5, 45], [5.5, 28.5]], 4);
plan.path([[29, 32.5], [29, 45]], 4);
plan.tree(41, 38.5, 7);
for (let i = 0; i < 10; i++) {
  const turn = (i * Math.PI) / 5;
  plan.bush(Math.round((41 + 5.2 * Math.cos(turn)) * 2) / 2, Math.round((38.5 + 4.2 * Math.sin(turn)) * 2) / 2, [2.4, 1.6][i % 2]);
}
plan.hedge([33.8, 30], [48.5, 30], 8, [2, 1.5]);
plan.hedge([10.8, 26.5], [23, 26.5], 7, [2.4, 1.6]);
plan.hedge([10, 43.5], [25, 43.5], 8, [2, 1.4]);
plan.tree(19, 37.5, 8);
plan.bush(13.5, 36, 2.6);
plan.bush(15.5, 38, 1.8);
plan.bush(22.5, 35.5, 2.2);
// Along the street
plan.fence([[50, 60], [0, 60], [0, 27]]);
plan.fence([[56, 60], [87, 60], [87, 28]]);
plan.hedge([3, 57.5], [47, 57.5], 16, [2.8, 1.8, 2.2]);
plan.hedge([64, 54.5], [81, 54.5], 8, [2.6, 1.8]);
plan.bush(49, 62.5, 2.6);
plan.bush(57, 62.5, 2.6);
// Sides and back
plan.hedge([-2.5, 10], [-2.5, 22.5], 6, [2.8, 2]);
plan.hedge([22, -2.5], [47.5, -2.5], 10, [2.4, 1.7]);
plan.hedge([64, -2.5], [81, -2.5], 7, [2.4, 1.7]);
plan.hedge([84.5, 28], [84.5, 50], 9, [2.6, 1.8]);
plan.path([[54, -7.5], [54, -14.25]], 3.5);
plan.path([[52.25, -16], [93.75, -16]], 3.5);
plan.path([[92, -14.25], [92, 25.5]], 3.5);
plan.tree(-11, -6, 17);
plan.tree(8, -13, 13);
plan.tree(34, -14, 20, 'pine');
plan.tree(44, -18, 15, 'pine');
plan.tree(100, 4, 18);
plan.tree(97, 40, 13);

export default plan;

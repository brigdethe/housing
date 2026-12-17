import { Plan } from '../kit.js';

// A one-bedroom storybook cottage. One steep roof sweeps over the rooms and over an L-shaped
// veranda, so its posts, railings and gable all share the same lines.
const plan = new Plan({
  name: 'Bramble Cottage', beds: 1, baths: 1, roof: 'gable', pitch: 11, raised: 2,
  description: 'A one-bedroom storybook cottage under one steep gable. A railed veranda wraps the front corner, the kitchen has its own back porch, and a path winds through a fenced garden.',
  wall: 'plaster #f5e8cd', top: 'slate #4a7263', trim: 'oak #98592f',
});

plan.floor({ height: 10, thickness: 0.6, rooms: {
  Bedroom: [0, 0, 13, 12], Bath: [0, 12, 9, 17], Hall: [9, 12, 13, 17],
  Kitchen: [13, 0, 26, 9], Dining: [13, 9, 26, 17], Living: [6, 17, 26, 28],
  'Side Veranda': [0, 17, 6, 28], Veranda: [0, 28, 9, 35],
  'Entry Porch': [9, 28, 17, 35], 'Reading Porch': [17, 28, 26, 35],
} });

plan.link(0, 'Living', 'Dining', 20, 'arch', { width: 8, height: 8 });
plan.link(0, 'Dining', 'Kitchen', 19.5, 'arch', { width: 8, height: 8 });
plan.link(0, 'Living', 'Hall', 11, 'arch', { width: 3, height: 7.5 });
plan.link(0, 'Hall', 'Bedroom', 11);
plan.link(0, 'Hall', 'Bath', 14.5);

// The veranda.
plan.link(0, 'Living', 'Entry Porch', 13);
plan.link(0, 'Living', 'Reading Porch', 21.5, 'window');
plan.link(0, 'Living', 'Side Veranda', 20);
plan.link(0, 'Living', 'Side Veranda', 25, 'window');
for (const side of ['Veranda', 'Reading Porch']) plan.link(0, 'Entry Porch', side, 31.5, 'arch', { width: 5.5, height: 8.5 });
plan.link(0, 'Side Veranda', 'Veranda', 3, 'arch', { width: 4.5, height: 8 });
plan.opening(0, 'arch', 13, 35, { width: 5.5, height: 9, steps: { width: 9.4, landing: 4.5, rail: 'posts' }, canopy: { width: 10, depth: 4.5, style: 'gable', posts: true } });
for (const [x, z] of [[4, 35], [22, 35], [0, 31], [26, 31], [0, 22]]) plan.low(0, x, z, 1, 'posts');
plan.open.add('0:Veranda').add('0:Entry Porch').add('0:Reading Porch').add('0:Side Veranda');
for (const [x, z] of [[0.8, 34.2], [25.2, 34.2], [0.8, 22.5]]) plan.column(0, x, z);

// Hooded windows, and the porch behind the kitchen.
const hood = { canopy: { width: 5.4, depth: 1.8, style: 'gable', posts: false } };
plan.opening(0, 'window', 0, 6, hood);
plan.opening(0, 'window', 0, 14.5, hood);
plan.opening(0, 'window', 6.5, 0, hood);
plan.opening(0, 'window', 26, 4.5, hood);
plan.opening(0, 'window', 26, 13, hood);
plan.opening(0, 'window', 26, 22.5, hood);
plan.opening(0, 'window', 23.4, 0, { canopy: { width: 5, depth: 1.8, style: 'gable', posts: false } });
plan.opening(0, 'door', 16.3, 0, { steps: { width: 9, landing: 6, rail: 'posts' }, canopy: { width: 9, depth: 6, style: 'gable', posts: true } });

// The gardens: a fenced one in front with hedges along the path, and a kitchen yard behind.
plan.path([[13, 42.8], [13, 46], [10.5, 49.5], [8, 53], [8, 61]], 4);
plan.fence([[-0.8, 16], [-12, 16], [-12, 57], [5.5, 57]]);
plan.fence([[10.5, 57], [38, 57], [38, 16], [26.8, 16]]);
plan.hedge([-2.4, 19], [-2.4, 35], 6, [3, 2.4]);
plan.hedge([0.5, 37.6], [6, 37.6], 3, [2.4, 2.8]);
plan.hedge([20, 37.6], [25.5, 37.6], 3, [2.8, 2.4]);
plan.hedge([28.6, 19], [28.6, 34], 5, [2.4, 3]);
plan.hedge([-9.6, 54.6], [3.5, 54.6], 6, [2.6, 3.4]);
plan.hedge([12.8, 54.6], [35.5, 54.6], 9, [3.4, 2.6]);
plan.hedge([9, 44.5], [5, 50], 4, [1.6, 2]);
plan.hedge([16.8, 45], [12.6, 51.5], 4, [2, 1.6]);
plan.path([[16.3, -9.4], [16.3, -18]], 4);
plan.hedge([1.5, -2.8], [9.5, -2.8], 4, [2.6, 3]);
plan.hedge([22.6, -2.6], [25.6, -2.6], 2, [2.4]);
plan.tree(0, -16, 17);
plan.tree(33, -8, 24, 'pine');
plan.tree(41, 1, 18, 'pine');
plan.tree(32.5, 46, 11);

export default plan;

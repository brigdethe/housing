import { Plan } from '../kit.js';

// A two-bedroom forest cabin. The hip roof runs out over a veranda that wraps the front and the
// right side, with a gabled way in and a lookout deck off the back corner.
const plan = new Plan({
  name: 'Fernwood Cabin', beds: 2, baths: 1, roof: 'hip', pitch: 5, raised: 2.5,
  description: 'A two-bedroom forest cabin whose green hip roof shelters a veranda on two sides, with a gabled entrance, a lookout deck and paths winding between the pines.',
  wall: 'oak #a0653a', top: 'metal #2f5444', trim: 'oak #e2c497',
});

plan.floor({ height: 11, rooms: {
  'Primary bedroom': [0, 0, 13, 12], Bath: [0, 12, 8, 19], Hall: [8, 12, 13, 19], 'Bedroom 2': [0, 19, 13, 30],
  Mudroom: [13, 0, 18, 13], 'Kitchen and dining': [18, 0, 33, 13], 'Great room': [13, 13, 33, 30],
  'West veranda': [0, 30, 18, 37], 'Entrance porch': [18, 30, 26, 37], 'Corner veranda': [26, 30, 40, 37],
  'Side veranda': [33, 11, 40, 30], 'Lookout porch': [33, 0, 40, 11],
} });

plan.link(0, 'Hall', 'Primary bedroom', 10.5);
plan.link(0, 'Hall', 'Bath', 15.5);
plan.link(0, 'Hall', 'Bedroom 2', 10.5);
plan.link(0, 'Hall', 'Great room', 16, 'arch', { width: 4, height: 7.5 });
plan.link(0, 'Great room', 'Kitchen and dining', 25.5, 'rectangle', { width: 10, height: 8, sill: 0 });
plan.link(0, 'Kitchen and dining', 'Mudroom', 9);

// Doors to the veranda, and the openings along it.
const portal = { width: 5.5, height: 8, sill: 0 };
plan.link(0, 'Great room', 'Entrance porch', 22);
plan.link(0, 'Bedroom 2', 'West veranda', 10);
plan.link(0, 'Great room', 'Side veranda', 18);
plan.link(0, 'Kitchen and dining', 'Lookout porch', 5.5);
plan.link(0, 'West veranda', 'Entrance porch', 33.5, 'rectangle', portal);
plan.link(0, 'Entrance porch', 'Corner veranda', 33.5, 'rectangle', portal);
plan.link(0, 'Corner veranda', 'Side veranda', 36.5, 'rectangle', portal);
plan.link(0, 'Side veranda', 'Lookout porch', 36.5, 'rectangle', portal);
for (const [one, two, at] of [['Bedroom 2', 'West veranda', 4], ['Great room', 'West veranda', 15.5], ['Great room', 'Corner veranda', 29.5], ['Great room', 'Side veranda', 24]]) {
  plan.link(0, one, two, at, 'window');
}

plan.patio(0, 'West veranda', { every: 9 });
plan.patio(0, 'Corner veranda', { every: 7 });
plan.patio(0, 'Side veranda', { every: 10 });
plan.open.add('0:Entrance porch');
plan.open.add('0:Lookout porch');
plan.low(0, 36, 0, 2.5, 'posts');

// The gabled way in, the lookout deck and the back door.
plan.opening(0, 'rectangle', 22, 37, { width: 6, height: 7, sill: 0,
  steps: { width: 11, landing: 6, rail: 'posts' }, canopy: { width: 12, depth: 6, style: 'gable', posts: true } });
plan.opening(0, 'rectangle', 40, 5.5, { width: 8, height: 8, sill: 0, steps: { width: 14, landing: 12, rail: 'posts' } });
plan.opening(0, 'door', 15.5, 0, { steps: { width: 8, landing: 5, rail: 'posts' }, canopy: { width: 8, depth: 5, style: 'gable', posts: true } });

const hood = { canopy: { width: 6, depth: 2, style: 'gable', posts: false } };
plan.windows(0, 'Primary bedroom', 'back', 2);
plan.windows(0, 'Primary bedroom', 'left', 1, hood);
plan.windows(0, 'Bath', 'left', 1, hood);
plan.windows(0, 'Bedroom 2', 'left', 1, hood);
plan.windows(0, 'Kitchen and dining', 'back', 2);

// A paved walk comes to the steps. From it, flat stones wind through a small clearing and
// between the pines to the lookout deck.
plan.path([[22, 47], [22, 64]], 5);
const bends = [[26, 52], [34, 53], [42, 51], [50, 45], [55, 37], [58, 28], [60, 19], [60.5, 11], [58.5, 5.5]];
const spot = (i, t) => [0, 1].map((axis) => {
  const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((n) => bends[Math.min(bends.length - 1, Math.max(0, n))][axis]);
  return (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) / 2;
});
const trail = bends.slice(1).flatMap((_, i) => Array.from({ length: 40 }, (__, k) => spot(i, k / 40)));
for (let i = 0, last = null, start = null; i < trail.length; i++) {
  const gap = (q) => Math.hypot(trail[i][0] - q[0], trail[i][1] - q[1]);
  if (!start && (!last || gap(last) >= 0.7)) start = trail[i];
  else if (start && gap(start) >= 2.2) {
    plan.path([start, trail[i]], 3.2);
    [last, start] = [trail[i], null];
  }
}
plan.path([[42, 57.5], [51, 57.5]], 8);
for (const [x, z, size] of [[54.5, 53.5, 3], [56.5, 58, 2.2], [53, 63, 3], [46.5, 64, 2.2], [40, 63, 3]]) plan.bush(x, z, size);
plan.fence([[-4, 41], [-4, 50]]);
plan.fence([[-4, 50], [18.5, 50]]);

plan.hedge([2, 39.5], [13.5, 39.5], 5, [3, 2.2]);
plan.hedge([30.5, 39.5], [39, 39.5], 4, [2.2, 3]);
plan.hedge([42.5, 16], [42.5, 35], 6, [3, 2.2]);
plan.hedge([-3.5, 3], [-3.5, 28], 5, [2.2, 3]);
plan.hedge([-1, 47.5], [14, 47.5], 6, [2.2, 1.6, 2.6]);
for (const [x, z, size] of [[-12, 4, 25], [-14, 19, 20], [-11, 34, 15], [4, -13, 24], [29, -14, 26], [47, -11, 21],
  [67, -4, 22], [69, 12, 17], [66, 27, 13], [63, 44, 16], [-13, 49, 12]]) plan.tree(x, z, size, 'pine');

export default plan;

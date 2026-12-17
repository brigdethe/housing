import { Plan } from '../kit.js';

// A mountain lodge: two gabled wings of different depth, a great room between them with a
// lookout deck on its roof, and a timber veranda along the whole front and round the corner.
const plan = new Plan({
  name: 'Elkhorn Lodge', beds: 4, baths: 4.5, roof: 'gable', pitch: 10, raised: 3,
  description: 'A four-bedroom mountain lodge. Two gabled wings flank a great room, with a lookout deck between them upstairs. A timber veranda runs along the front and round the corner behind a broad entrance stair.',
  wall: 'oak #c9955c', top: 'slate #66757f', trim: 'oak #54372a',
});

plan.floor({ height: 11, thickness: 0.6, rooms: {
  Kitchen: [0, 4, 16, 19], Dining: [0, 19, 16, 32], Pantry: [16, 4, 26, 9], Mudroom: [16, 9, 26, 14],
  'West Hall': [16, 14, 26, 32], Library: [0, 32, 26, 42],
  'Great Room': [26, 0, 50, 24], 'Entry Hall': [26, 24, 50, 32],
  'Guest Bath': [50, 2, 60, 9], Laundry: [50, 9, 60, 14], 'East Hall': [50, 14, 60, 30], Powder: [50, 30, 60, 36],
  'Guest Bedroom': [60, 2, 76, 20], 'Games Room': [60, 20, 76, 36],
  'Side Veranda': [-9, 19, 0, 42], 'West Veranda': [-9, 42, 26, 51],
  'West Porch': [26, 32, 32, 42], 'Arrival Porch': [32, 32, 44, 42], 'East Porch': [44, 32, 50, 42],
  'East Veranda': [50, 36, 76, 45],
} });
plan.floor({ height: 10, thickness: 0.6, rooms: {
  'Bedroom 2': [0, 4, 16, 18], 'Bath 2': [16, 4, 26, 14], 'West Landing': [16, 14, 26, 32],
  'Bath 3': [0, 18, 16, 24], 'Bedroom 3': [0, 24, 16, 42], 'Reading Loft': [16, 32, 26, 42],
  Study: [50, 2, 60, 14], 'Primary Bath': [60, 2, 76, 14], 'East Landing': [50, 14, 60, 30],
  'Primary Bedroom': [60, 14, 76, 36], Dressing: [50, 30, 60, 36],
} });

// Ground floor.
const wide = (width) => ({ width, height: 9 });
plan.link(0, 'Great Room', 'Entry Hall', 38, 'rectangle', wide(14));
plan.link(0, 'Great Room', 'West Hall', 19, 'rectangle', wide(7));
plan.link(0, 'Great Room', 'East Hall', 19, 'rectangle', wide(7));
plan.link(0, 'West Hall', 'Dining', 25.5, 'rectangle', wide(8));
plan.link(0, 'Kitchen', 'Dining', 8, 'rectangle', wide(9));
plan.link(0, 'Kitchen', 'Pantry', 6.5);
plan.link(0, 'Kitchen', 'Mudroom', 11.5);
plan.link(0, 'West Hall', 'Mudroom', 23.5);
plan.link(0, 'West Hall', 'Library', 21);
plan.link(0, 'East Hall', 'Guest Bedroom', 17.2);
plan.link(0, 'Guest Bedroom', 'Guest Bath', 5.5);
plan.link(0, 'East Hall', 'Laundry', 57.5);
plan.link(0, 'East Hall', 'Powder', 55);
plan.link(0, 'East Hall', 'Games Room', 25, 'rectangle', wide(7));
plan.stairs(0, 21, 22);
plan.stairs(0, 55, 22);

// The verandas.
plan.link(0, 'Entry Hall', 'Arrival Porch', 38);
plan.link(0, 'Entry Hall', 'Arrival Porch', 34.4, 'window');
plan.link(0, 'Entry Hall', 'Arrival Porch', 41.6, 'window');
plan.link(0, 'Entry Hall', 'West Porch', 29, 'window');
plan.link(0, 'Entry Hall', 'East Porch', 47, 'window');
for (const side of ['West Porch', 'East Porch']) plan.link(0, 'Arrival Porch', side, 37, 'rectangle', wide(7));
plan.link(0, 'East Porch', 'East Veranda', 39, 'rectangle', wide(4.5));
plan.link(0, 'Side Veranda', 'West Veranda', -4.5, 'rectangle', wide(7));
plan.link(0, 'Library', 'West Porch', 37);
plan.link(0, 'Library', 'West Veranda', 13);
for (const x of [3.5, 8.5, 17.5, 22.5]) plan.link(0, 'Library', 'West Veranda', x, 'window');
plan.link(0, 'Dining', 'Side Veranda', 25.5);
plan.link(0, 'Dining', 'Side Veranda', 21.7, 'window');
plan.link(0, 'Dining', 'Side Veranda', 29.3, 'window');
plan.link(0, 'Library', 'Side Veranda', 37, 'window');
plan.link(0, 'Games Room', 'East Veranda', 68);
plan.link(0, 'Games Room', 'East Veranda', 63.5, 'window');
plan.link(0, 'Games Room', 'East Veranda', 72.5, 'window');
plan.link(0, 'Powder', 'East Veranda', 55, 'window');
plan.opening(0, 'rectangle', 38, 42, { width: 10, height: 10, steps: { width: 16, landing: 7, rail: 'posts' }, canopy: { width: 18, depth: 8, style: 'gable', posts: true } });
plan.open.add('0:Arrival Porch');
plan.patio(0, 'Side Veranda', { sides: ['left', 'back'], every: 8, columns: false });
plan.patio(0, 'West Veranda', { columns: false });
plan.patio(0, 'West Porch', { columns: false });
plan.patio(0, 'East Porch', { columns: false });
plan.patio(0, 'East Veranda', { columns: false });
for (const [x, z] of [[-8, 20], [-8, 27], [-8, 34], [-8, 50], [0.5, 50], [9, 50], [17, 50], [25, 50], [27, 41], [49, 41], [51, 44], [59, 44], [67, 44], [75, 44]]) plan.column(0, x, z);

// Outside openings, sheltered by gabled hoods.
const hood = (width = 5.6) => ({ canopy: { width, depth: 2, style: 'gable', posts: false } });
plan.opening(0, 'window', 0, 7.5, hood());
plan.opening(0, 'window', 0, 14.5, hood());
plan.opening(0, 'window', 5, 4);
plan.opening(0, 'window', 11, 4);
plan.opening(0, 'door', 26, 11.5 < 0 ? 0 : 2 && 12 ? 11.5 : 0);
export default plan;

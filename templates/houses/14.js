import { Plan } from '../kit.js';

// A formal brick chateau, the same on both sides of its axis. Four towers and a central pavilion
// rise over balustraded wings. Arched loggias fill the front between them, and an arcaded
// garden front stands at the back.
const plan = new Plan({
  name: 'Château de Valombre', beds: 6, baths: 6.5, roof: 'hip', pitch: 12, raised: 4,
  description: 'A formal brick château: four steep-roofed towers and a central pavilion above balustraded wings, with arched loggias, a ceremonial staircase and a parterre garden.',
  wall: 'brick #b0604c', top: 'slate #3d4b60', trim: 'plaster #f0e4cb',
});

// Rooms are written for the right half. `west` turns one over the axis.
const west = ([x1, z1, x2, z2]) => [-x2, z1, -x1, z2];
const SIDES = [-1, 1];

plan.floor({ height: 14, rooms: {
  Vestibule: [-8, 42, 8, 60], Cloakroom: west([8, 42, 14, 60]), 'Powder room': [8, 42, 14, 60],
  'Grand stair hall': [-14, 22, 14, 42], 'Garden salon': [-14, 8, 14, 22],
  'Drawing room': west([14, 25, 38, 42]), 'Dining room': west([14, 8, 38, 25]), Library: [14, 25, 38, 42], 'Billiard room': [14, 8, 38, 25],
  'West gallery': west([38, 20, 54, 38]), 'East gallery': [38, 20, 54, 38],
  Kitchen: west([38, -2, 60, 13]), Pantry: west([49, 13, 60, 20]), 'Service lobby': west([38, 13, 49, 20]), 'Music room': west([38, 38, 60, 60]),
  'Guest suite': [38, -2, 60, 12], 'Guest lobby': [38, 12, 49, 20], 'Guest bath': [49, 12, 60, 20], Study: [38, 38, 60, 60],
  Portico: [-14, 60, 14, 68], 'West loggia': west([14, 42, 38, 52]), 'East loggia': [14, 42, 38, 52],
  'Garden loggia': [-14, -4, 14, 8], 'Dining terrace': west([14, 0, 38, 8]), 'Billiard terrace': [14, 0, 38, 8],
  'West terrace': west([54, 20, 66, 38]), 'East terrace': [54, 20, 66, 38],
} });
plan.floor({ height: 13, rooms: {
  "Salon d'honneur": [-14, 42, 14, 60], 'Upper hall': [-14, 22, 14, 42], 'Primary suite': [-14, 8, 14, 22],
  'Family room': west([14, 25, 38, 42]), 'Primary bath': west([14, 8, 26, 25]), Dressing: west([26, 8, 38, 25]),
  'Reading gallery': [14, 25, 38, 42], Playroom: [14, 8, 38, 25],
  'West landing': west([38, 20, 54, 38]), 'East landing': [38, 20, 54, 38],
  'Stair 1': west([38, -2, 45, 20]), 'Sewing room': west([45, -2, 60, 20]), 'Stair 2': west([38, 38, 45, 60]), 'Writing room': west([45, 38, 60, 60]),
  'Stair 3': [38, -2, 45, 20], Schoolroom: [45, -2, 60, 20], 'Stair 4': [38, 38, 45, 60], 'Map room': [45, 38, 60, 60],
} });
plan.floor({ height: 11, rooms: {
  'Art studio': [-14, 42, 14, 60], 'Belvedere hall': [-14, 22, 14, 42], 'Games room': [-14, 8, 14, 22],
  'Landing 1': west([38, -2, 45, 20]), 'Bedroom 2': west([45, -2, 60, 12]), 'Bath 2': west([45, 12, 60, 20]),
  'Landing 2': west([38, 38, 45, 60]), 'Bedroom 3': west([45, 46, 60, 60]), 'Bath 3': west([45, 38, 60, 46]),
  'Landing 3': [38, -2, 45, 20], 'Bedroom 4': [45, -2, 60, 12], 'Bath 4': [45, 12, 60, 20],
  'Landing 4': [38, 38, 45, 60], 'Bedroom 5': [45, 46, 60, 60], 'Bath 5': [45, 38, 60, 46],
} });

// Twin flights in the hall on both floors, and a flight in each tower.
for (const s of SIDES) {
  plan.stairs(0, s * 9, 32, 0);
  plan.stairs(1, s * 9, 32, 0);
  plan.stairs(1, s * 40, 9, 0);
  plan.stairs(1, s * 40, 49, 2);
}

// Inside, on the ground floor.
const arch = (width, height = 9) => ['arch', { width, height }];
plan.link(0, 'Vestibule', 'Grand stair hall', 0, ...arch(9, 10));
plan.link(0, 'Vestibule', 'Cloakroom', 46);
plan.link(0, 'Vestibule', 'Powder room', 46);
plan.link(0, 'Grand stair hall', 'Garden salon', 0, ...arch(9, 10));
plan.link(0, 'Grand stair hall', 'Drawing room', 33, ...arch(6));
plan.link(0, 'Grand stair hall', 'Library', 33, ...arch(6));
plan.link(0, 'Garden salon', 'Dining room', 15, ...arch(6));
plan.link(0, 'Garden salon', 'Billiard room', 15, ...arch(6));
plan.link(0, 'Drawing room', 'Dining room', -26, ...arch(7));
plan.link(0, 'Library', 'Billiard room', 26, ...arch(7));
plan.link(0, 'Drawing room', 'West gallery', 31, ...arch(6));
plan.link(0, 'Library', 'East gallery', 31, ...arch(6));
plan.link(0, 'Dining room', 'Kitchen', 10.5);
plan.link(0, 'Dining room', 'Service lobby', 16.5);
plan.link(0, 'Kitchen', 'Service lobby', -44, ...arch(5));
plan.link(0, 'Service lobby', 'Pantry', 16.5);
plan.link(0, 'Service lobby', 'West gallery', -44);
plan.link(0, 'West gallery', 'Music room', -46, ...arch(6));
plan.link(0, 'East gallery', 'Study', 46, ...arch(6));
plan.link(0, 'East gallery', 'Guest lobby', 44);
plan.link(0, 'Guest lobby', 'Guest suite', 44);
plan.link(0, 'Guest lobby', 'Guest bath', 16);

// Upstairs.
plan.link(1, 'Upper hall', "Salon d'honneur", 0, ...arch(9));
plan.link(1, 'Upper hall', 'Primary suite', 0);
plan.link(1, 'Upper hall', 'Family room', 33, ...arch(6));
plan.link(1, 'Upper hall', 'Reading gallery', 33, ...arch(6));
plan.link(1, 'Primary suite', 'Primary bath', 15);
plan.link(1, 'Primary bath', 'Dressing', 15);
plan.link(1, 'Reading gallery', 'Playroom', 26, ...arch(6));
plan.link(1, 'Family room', 'West landing', 31, ...arch(6));
plan.link(1, 'Reading gallery', 'East landing', 31, ...arch(6));
for (const [side, s, rooms] of [['West', -1, ['Stair 1', 'Sewing room', 'Stair 2', 'Writing room']], ['East', 1, ['Stair 3', 'Schoolroom', 'Stair 4', 'Map room']]]) {
  plan.link(1, `${side} landing`, rooms[0], s * 42.5, ...arch(4, 8));
  plan.link(1, rooms[0], rooms[1], 17.5);
  plan.link(1, `${side} landing`, rooms[2], s * 42.5, ...arch(4, 8));
  plan.link(1, rooms[2], rooms[3], 40.5);
}
plan.link(2, 'Belvedere hall', 'Art studio', 0, ...arch(8));
plan.link(2, 'Belvedere hall', 'Games room', 0, ...arch(8));
for (const [n, at, bath] of [[1, 0.5, 14.5], [2, 57.5, 43.5], [3, 0.5, 14.5], [4, 57.5, 43.5]]) {
  plan.link(2, `Landing ${n}`, `Bedroom ${n + 1}`, at);
  plan.link(2, `Bedroom ${n + 1}`, `Bath ${n + 1}`, (n < 3 ? -1 : 1) * 52);
  if (bath < 0) plan.link(2, `Landing ${n}`, `Bath ${n + 1}`, bath);
}

// Window hoods: flat shelves below, small gables on the main floor upstairs.
const shelf = { canopy: { width: 5.4, depth: 1.5, style: 'flat', posts: false } };
const gable = { canopy: { width: 5.4, depth: 1.6, style: 'gable', posts: false } };
const doorGable = { canopy: { width: 4.6, depth: 1.8, style: 'gable', posts: false } };
const hoods = [shelf, gable, shelf];

// The towers, with three windows in every free face.
for (const s of SIDES) for (const floor of [0, 1, 2]) {
  for (const x of [42, 49, 56]) {
    plan.opening(floor, 'window', s * x, 60, hoods[floor]);
    plan.opening(floor, 'window', s * x, -2, hoods[floor]);
  }
  for (const z of [2, 9, 16, 42, 49, 56]) plan.opening(floor, 'window', s * 60, z, hoods[floor]);
  plan.opening(floor, 'window', s * 38, 56, hoods[floor]);
  if (floor) plan.opening(floor, 'window', s * 38, 47, hoods[floor]);
  if (floor) plan.opening(floor, 'window', s * 38, 3, hoods[floor]);
  if (floor === 2) for (const z of [20, 38]) {
    plan.opening(2, 'door', s * 43.25, z, doorGable);
    plan.opening(2, 'window', s * 50, z, shelf);
  }
}

// The central pavilion.
plan.opening(0, 'door', 0, 60);
for (const x of [-11, -5, 5, 11]) plan.opening(0, 'window', x, 60);
for (const x of [-5.5, 0, 5.5]) plan.opening(1, 'door', x, 60, doorGable);
for (const x of [-11, 11]) plan.opening(1, 'window', x, 60, gable);
for (const x of [-11, -5.5, 0, 5.5, 11]) plan.opening(2, 'window', x, 60, shelf);
for (const x of [-5.5, 0, 5.5]) plan.opening(0, 'door', x, 8);
for (const x of [-11, 11]) plan.opening(0, 'window', x, 8);
plan.opening(1, 'door', 0, 8, doorGable);
for (const x of [-11, -5.5, 5.5, 11]) plan.opening(1, 'window', x, 8, gable);
for (const x of [-11, -5.5, 0, 5.5, 11]) plan.opening(2, 'window', x, 8, shelf);
for (const s of SIDES) {
  plan.opening(0, 'window', s * 14, 56, shelf);
  for (const z of [47, 56]) plan.opening(1, 'window', s * 14, z, gable);
  for (const z of [12, 18, 26, 38, 47, 56]) plan.opening(2, 'window', s * 14, z, shelf);
  plan.opening(2, 'door', s * 14, 32, doorGable);
}

// The wings, with doors to the loggias, terraces and balconies.
for (const s of SIDES) {
  for (const x of [17.5, 34.5]) for (const z of [8, 42]) {
    plan.opening(0, 'window', s * x, z);
    plan.opening(1, 'window', s * x, z, gable);
  }
  for (const x of [23, 29]) {
    plan.opening(0, 'door', s * x, 42);
    plan.opening(1, 'door', s * x, 42, doorGable);
    plan.opening(0, 'door', s * x, 8);
  }
  plan.opening(1, 'window', s * 23, 8, gable);
  plan.opening(1, 'door', s * 29, 8, doorGable);
  for (const floor of [0, 1]) {
    plan.opening(floor, 'door', s * 54, 29, floor ? doorGable : {});
    for (const z of [23.5, 34.5]) plan.opening(floor, 'window', s * 54, z, floor ? gable : {});
  }
}

// Arcades: the portico with the ceremonial stairs, two loggias and the garden loggia.
for (const name of ['Portico', 'West loggia', 'East loggia', 'Garden loggia']) plan.open.add(`0:${name}`);
for (const x of [-11, -5.5, 0, 5.5, 11]) {
  plan.opening(0, 'arch', x, 68, { width: 4, height: 10, ...(x === 0 && { steps: { width: 27, landing: 4, rail: 'posts' } }) });
  plan.opening(0, 'arch', x, -4, { width: 4, height: 10, ...(x === 0 && { steps: { width: 27, landing: 4, rail: 'posts' } }) });
}
for (const s of SIDES) {
  plan.opening(0, 'arch', s * 14, 64, { width: 4, height: 10 });
  plan.opening(0, 'arch', s * 14, -2, { width: 2.4, height: 10 });
  for (const x of [16.5, 21.25, 26, 30.75, 35.5]) {
    plan.opening(0, 'arch', s * x, 52, { width: 3.6, height: 9, ...(x === 26 && { steps: { width: 13, landing: 2, rail: 'posts' } }) });
  }
  plan.link(0, s < 0 ? 'Dining terrace' : 'Billiard terrace', 'Garden loggia', 4, ...arch(4));
  plan.opening(0, 'arch', s * 63, 38, { width: 3.6, height: 9, steps: { width: 5, landing: 2, rail: 'posts' } });
}
plan.patio(0, 'Dining terrace', { every: 8 });
plan.patio(0, 'Billiard terrace', { every: 8 });
plan.patio(0, 'West terrace', { sides: ['left', 'back'], every: 6 });
plan.patio(0, 'East terrace', { sides: ['right', 'back'], every: 6 });

// Balconies on the main floor, and balustrades round the roofs of the wings.
plan.balcony(1, -14, 60, 14, 68, 'posts');
plan.balcony(1, -14, -4, 14, 8, 'posts');
for (const s of SIDES) {
  const deck = (floor, x1, z1, x2, z2) => plan.balcony(floor, Math.min(s * x1, s * x2), z1, Math.max(s * x1, s * x2), z2, 'posts');
  deck(1, 14, 42, 38, 52);
  deck(1, 16, 0, 38, 8);
  deck(1, 54, 20, 60, 38);
  deck(2, 14, 8, 37, 42);
  deck(2, 40, 20, 54, 38);
}

// The formal garden: an axis path, four hedged parterres and clipped trees in rows.
plan.path([[0, 78], [0, 126]], 8);
plan.path([[-58, 102], [58, 102]], 5);
for (const s of SIDES) {
  plan.path([[s * 26, 61], [s * 26, 72], [s * 14, 80], [s * 4, 80]], 4);
  for (const [z1, z2] of [[84, 98], [106, 120]]) {
    const [x1, x2] = [8, 50];
    plan.hedge([s * x1, z1], [s * x2, z1], 15, [2.8]);
    plan.hedge([s * x1, z2], [s * x2, z2], 15, [2.8]);
    for (const x of [x1, x2]) plan.hedge([s * x, z1 + 2.8], [s * x, z2 - 2.8], 4, [2.8]);
    for (const x of [18, 29, 40]) plan.tree(s * x, (z1 + z2) / 2, 8);
  }
  for (const z of [2, 14, 26, 38, 50, 62]) plan.tree(s * 78, z, 16, 'pine');
  plan.hedge([s * 41, 63], [s * 58, 63], 6, [3]);
}

export default plan;

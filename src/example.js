import { createHouse } from './house.js';
import { addFloor, addOpening, addRoom, addWall } from './edits.js';
import { nearestOnLine } from './walls.js';

// Places an opening on the Floor 1 wall that passes through (x, z).
function openingAt(house, type, x, z) {
  const spots = house.floors[0].walls.map((wall) => ({ wall, ...nearestOnLine({ x, z }, wall.a, wall.b) }));
  const { wall, along } = spots.find((spot) => spot.gap === 0);
  return addOpening(house, 0, type, wall.id, along);
}

// A living room on the left and two small rooms on the right.
export function exampleHouse() {
  let house = addRoom(createHouse(), 0, { x: 0, z: 0 }, { x: 36, z: 24 });
  house = addWall(house, 0, { x: 20, z: 0 }, { x: 20, z: 24 });
  house = addWall(house, 0, { x: 20, z: 12 }, { x: 36, z: 12 });

  house = openingAt(house, 'door', 14, 24);
  house = openingAt(house, 'door', 20, 6);
  house = openingAt(house, 'door', 20, 18);

  house = openingAt(house, 'window', 6, 24);
  house = openingAt(house, 'window', 0, 12);
  house = openingAt(house, 'window', 10, 0);
  house = openingAt(house, 'window', 28, 0);
  house = openingAt(house, 'window', 36, 6);
  house = openingAt(house, 'window', 36, 18);
  house = openingAt(house, 'window', 28, 24);
  return addFloor(house);
}

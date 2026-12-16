export const PARTS = ['wall', 'roof', 'trim'];
export const FINISHES = {
  plaster: '#eadcc5', brick: '#bf7154', oak: '#c99359',
  slate: '#566675', metal: '#69918c', concrete: '#bdbbb5',
};

export function validMaterial(part, item) {
  return PARTS.includes(part) && typeof item?.finish === 'string' && Object.hasOwn(FINISHES, item.finish) &&
    typeof item.color === 'string' && /^#[0-9a-f]{6}$/i.test(item.color);
}

// Omitting a part returns it to sketch. Omitting the part name resets all.
export function setMaterial(house, part, item) {
  const materials = { ...house.materials };
  if (part === undefined) {
    if (!house.materials) return house;
  } else if (item === undefined) {
    if (!PARTS.includes(part) || !materials[part]) return house;
    delete materials[part];
  } else {
    if (!validMaterial(part, item)) return house;
    const { finish, color } = item;
    if (materials[part]?.finish === finish && materials[part].color === color) return house;
    materials[part] = { finish, color };
  }
  const next = { ...house };
  if (part && Object.keys(materials).length) next.materials = materials;
  else delete next.materials;
  return next;
}

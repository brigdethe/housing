# ADR 005 — Store outside parts with what they belong to

[Docs](../README.md) · [Design](../superpowers/specs/2026-12-16-outside-parts-design.md)

**Status** Accepted · **Recorded** 2026-12-16

## Context

People want railings, steps, porch roofs, paths and plants. Some belong to a door, a wall or a balcony and must follow it. Others stand on their own.

## Decision

Steps and porch roofs are fields of their opening, and railings a field of their wall or balcony. Paths, plants, railings on the ground, the grass and the height of the house are in `house.outside`. [outside.js](../../src/outside.js) holds the rules, [garden.js](../../src/model/garden.js) the geometry and [outside-controls.js](../../src/outside-controls.js) the controls in 3D.

## Alternatives

One list of parts that point to doors and walls would be simpler to read, but every edit that moves, splits, copies or deletes those would have to keep it right. Keeping everything as free parts would leave steps behind when a door moves.

## Consequences

Walls merge only when their railings match. Parts that can't show where they are, such as steps at a door that is now indoors, are kept and return later. The camera fits the house and its parts but not the grass.

# ADR 004 — Store cutouts as openings with their own size

[Docs](../README.md) · [Design](../superpowers/specs/2026-12-16-wall-cutouts-design.md)

**Status** Accepted · **Recorded** 2026-12-16

## Context

Doors and windows have fixed sizes that are looked up by type. Arches, circles and rectangles cut in a wall need a size each, and otherwise act like openings.

## Decision

A cutout is an opening whose `type` is its shape, with `width`, `height` and `sill`. `sizeOf` in [house.js](../../src/house.js) gives the size of any opening. [cutouts.js](../../src/cutouts.js) holds the rules, [cutout-shape.js](../../src/model/cutout-shape.js) the geometry and [cut.js](../../src/cut.js) the controls in 3D.

## Alternatives

A separate list of holes would need its own code for moving, splitting, copying and saving walls. Storing any outline would allow more shapes, but it is hard to draw and check.

## Consequences

Earlier versions of the editor refuse files with cutouts. A hole stays within one floor. Anything that reads an opening's size must use `sizeOf`.

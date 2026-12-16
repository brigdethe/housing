# ADR 003 — Save the chosen wall height, derive the one that shows

[Docs](../README.md) · [Design](../superpowers/specs/2026-12-16-wall-heights-design.md)

**Status** Accepted · **Recorded** 2026-12-16

## Context

A wall can be lower or higher than its floor's ceiling, but not when it holds up a floor or roof, or has a door. Those can be added after the height was chosen.

## Decision

Save the choice as `wall.height` and leave it out for full walls. [heights.js](../../src/heights.js) derives the height that shows from what the wall carries. Models, plan marks and controls read only the derived height.

## Alternatives

Refusing a floor, roof or door because of a low wall would interrupt drawing. Overwriting the height would lose the choice when that part is removed again.

## Consequences

Adding a floor can make a low wall full again, so a notice says so. Walk still treats low walls as barriers. Wall tops stay level.

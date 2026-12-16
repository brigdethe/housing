# ADR 001 — Keep the editable house separate from its views

[Docs](../README.md) · [Data format](../FILE_FORMAT.md)

**Status** Accepted · **Recorded** 2026-12-16

## Context

A single drawing appears as a flat plan, an assembled model, an exploded stack or a first-person view. The user can undo a wall move after exploring several of these views.

## Decision

Store the house as plain versioned data. Changes return a new house and preserve unchanged data where possible. History keeps up to 200 past snapshots. Derive the plan, Three.js objects and navigation surfaces from the design.

Persist roof styles, pitch and material assignments. Keep the current camera, visibility filters, sun angles and Walk position in the session.

## Alternatives

Serializing a scene would also capture temporary rendering choices and couple files to Three.js internals. Recording every camera move as a house edit would make Undo retrace the inspection session.

## Consequences

Users can explore a design without creating history entries. Reopening starts with a fresh view. A new feature needs an explicit choice about what belongs in the house, plus tests for history, file compatibility and derived geometry when relevant.

See [history](../../src/history.js), [storage](../../src/storage.js) and [view](../../src/view.js).

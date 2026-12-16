# ADR 002 — Check support during edits and completeness at lift

[Docs](../README.md) · [Troubleshooting](../TROUBLESHOOTING.md)

**Status** Accepted · **Recorded** 2026-12-16

## Context

An upper room could appear over empty space. Removing a lower wall could break a house several levels above it. At the same time, drawing a valid upstairs room one wall at a time requires temporary open outlines.

## Decision

Derive support from the ground up. Compare the proposed house with existing issues. Reject newly unsupported areas or collisions before committing and highlight the affected geometry. Permit intermediate sketches and repairs. Require enclosed upper slabs before lifting. A flight without a clear landing still lifts, with a notice, because placing stairs in a first room is an ordinary early step.

## Alternatives

Testing only corners would miss a room spanning a hole. Requiring every wall to form a room immediately would prevent normal drawing. Deleting dependent upper rooms automatically would discard work.

## Consequences

A refused edit preserves the last committed state, undo history and saved drawing. Older houses can open with issues that still block 3D. A change on a lower floor needs coverage on the levels above. These are geometric rules for sketching. They cannot establish load capacity or construction safety.

See [support](../../src/support.js), [geometry](../../src/geometry.js) and [feedback](../../src/support-feedback.js).

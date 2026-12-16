# House builder documentation

[Draw your first house](../README.md#draw-a-house) · [Pick up development](HANDOFF.md) · [Find a feature](FEATURES.md) · [Fix a problem](TROUBLESHOOTING.md)

## Start with the task

| I want to… | Read |
| --- | --- |
| Add another floor or explore a house | [Features and controls](FEATURES.md) |
| Recover a drawing or understand a blocked edit | [Troubleshooting](TROUBLESHOOTING.md) |
| Take over the project | [Developer handoff](HANDOFF.md) |
| Trace an edit from a gesture to a rendered frame | [Architecture](ARCHITECTURE.md) |
| Read a house file or extend the save format | [House JSON](FILE_FORMAT.md) |
| Run a focused test or check a release | [Testing](TESTING.md) |
| Set up development, contribute or host a build | [Contributing](../CONTRIBUTING.md) |
| See what changed | [Changelog](../CHANGELOG.md) |
| Evaluate future work | [Roadmap and limits](ROADMAP.md) |

## Why the editor behaves this way

- [ADR 001 — Keep the editable house separate from its views](decisions/001-house-and-views.md)
- [ADR 002 — Validate support during edits and completeness at lift](decisions/002-support-and-lift.md)

## Project history

The [original design](superpowers/specs/2026-12-14-house-builder-design.md) and [first implementation plan](superpowers/plans/2026-12-14-house-builder.md) describe the initial scope. Later work added arbitrary floor counts, changed the save format and expanded inspection. Use the current guides above when those records disagree.

The [construction and editing checklist](construction-editing.md) and [3D checklist](better-3d.md) record completed work and verification at those milestones.

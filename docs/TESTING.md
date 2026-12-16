# Testing

[Docs](README.md) · [Setup](../CONTRIBUTING.md#local-setup) · [Handoff](HANDOFF.md)

Run commands at the repository root with Node.js 22.12 or newer. The browser tests launch the installed **Google Chrome** channel through Playwright. The helpers create their own Vite server, isolated browser contexts and test houses. No running editor or personal drawing is required.

## Full check

```sh
npm test
npm run test:browser
npm run build
```

Run these sequentially. [Build tests](../tests/browser/build.test.js) rebuild `dist` and serve it at the site root and a nested path. Avoid editing source while the browser suite is running. Vite can refresh a test page during a gesture.

## Focused checks

Pick one row for the change under investigation.

| Area | Command |
| --- | --- |
| Joins, rooms and precision | `node --test tests/walls.test.js tests/spaces.test.js tests/browser/precision.test.js` |
| Support and obstacles | `node --test tests/support.test.js tests/geometry.test.js tests/browser/support.test.js` |
| Multi-select and snapping | `node --test tests/transforms.test.js tests/browser/transforms.test.js tests/browser/alignment.test.js` |
| JSON, undo and cross-tab saving | `node --test tests/storage.test.js tests/history.test.js tests/browser/save.test.js` |
| Stairs and walkthrough | `node --test tests/walk.test.js tests/browser/walk.test.js tests/browser/construction.test.js` |
| Roof sections and pitch | `node --test tests/roof-sections.test.js tests/browser/roof-sections.test.js` |
| Cutaway, separation and lighting | `node --test tests/browser/inspection.test.js tests/browser/daylight.test.js` |
| Floating controls, selection and materials | `node --test tests/browser/studio.test.js` |
| Mouse and touch journeys | `node --test tests/browser/journey.test.js` |

To check icon labels, 44 × 44 CSS pixel tap targets and overlap at nine phone and tablet sizes, run the mobile case on its own.

```sh
node --test --test-name-pattern="every mobile control is named" tests/browser/lift.test.js
```

Some older browser tests still target the former toolbar and View menu. Use the studio tests above for the current controls. The [Pages workflow](../.github/workflows/pages.yml) runs unit tests and builds the app. Run the Chrome checks locally.

## Production smoke test

Run `npm run preview` after building. Open its printed address in a disposable browser profile.

| Action | Expected result |
| --- | --- |
| Follow the [two-floor walkthrough](HANDOFF.md#first-ten-minutes). | The stairs connect two usable floors. The drawing has no unresolved red areas. |
| Try moving an upper room beyond its support. | The unsupported portion appears in red. Releasing leaves the previous house and undo history intact. |
| Switch between All floors and one floor. Combine Cutaway and Explode, then orbit. | Near walls change with the camera. Floors and their attached details separate together. |
| Enter Walk, climb and descend. Try a door, a window and an upper edge. | Doors allow passage. Windows and exposed edges stop movement. Exit returns to inspection. |
| Change a roof pitch while fitted. Repeat after a manual zoom. | The fitted view includes the new ridge. Manual framing stays under user control. |
| Enable Sunlight, move the sun, edit materials and save a copy. Reopen it. | Roof and finishes survive. The file carries no inspection settings. |
| Resize during Walk and exit. Repeat at phone width using touch. | The fitted orbit remains usable. A fast look swipe followed by an Exit tap works on the first tap. |

## When adding a regression

Use the smallest house that reproduces the issue. A model test can check geometry directly. A browser test should also check the visible outcome through [the helpers](../tests/browser/helpers.js). For pixel comparisons, hold the camera, light and viewport fixed while changing one option. For rejected edits, verify the original design, history and autosave.

Record whether touch was simulated or tested on hardware. Record the failing command, affected commit, browser, viewport and reproduction steps. Remove any private drawing data before sharing a fixture.

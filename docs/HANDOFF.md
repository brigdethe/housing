# Developer handoff

[Docs](README.md) · [Setup](../CONTRIBUTING.md) · [Code map](ARCHITECTURE.md) · [Tests](TESTING.md)

## Where things stand

The working editor is in [brigdethe/housing](https://github.com/brigdethe/housing) on `build/house-builder`. There is no separate backend to start.

The project began with a two-floor design. Today `floors` is a variable-length array. The internal value `'both'` still means **All floors**, including in a tower. The sample house already includes a blank Floor 2. A new empty house starts with Floor 1.

## First ten minutes

1. Follow [setup](../CONTRIBUTING.md#local-setup). Use a fresh browser profile or save a copy before replacing a real drawing.
2. Choose **File → Open an example**. On Floor 1, put **Stairs** near the centre of the large left room. Switch to the existing Floor 2 and choose **Copy outside walls**.
3. Lift to **3D**. Turn on **Cutaway** and **Explode**. Orbit, then enter **Walk**. Exit and confirm the separated view returns.
4. Change a roof section or material. Save a copy and reopen it. The design survives and inspection starts fresh.
5. In Plan, try removing support under the upper level. Look for a red highlight. Undo should still refer to the last accepted edit.

## Where to resume

| Report | First place to look | Fast regression check |
| --- | --- | --- |
| An upper room floats or a valid edit is refused | [Support](../src/support.js) and [feedback](../src/support-feedback.js) | [Support browser cases](../tests/browser/support.test.js) |
| A saved drawing opens differently | [Parser](../src/storage.js) and [saving](../src/saving.js) | [Storage cases](../tests/storage.test.js) |
| A roof resets or clips after an edit | [Section matching](../src/model/roof.js) and [camera](../src/view.js) | [Roof editor cases](../tests/browser/roof-sections.test.js) |
| Walk sticks on a landing or crosses a barrier | [Movement](../src/walk.js) and [stair geometry](../src/stairs.js) | [Movement cases](../tests/walk.test.js) |
| The palette, highlights or material swatches misbehave | [Floating controls](../src/studio.js) and [layout](../src/studio.css) | [Tablet and phone checks](../tests/browser/studio.test.js) |
| A phone control disappears | [Layout](../src/style.css) and [Walk controls](../src/walk-controls.js) | [Walk browser cases](../tests/browser/walk.test.js) |

## What to preserve

- Check a proposed edit before writing history or autosave. Let people repair older plans one issue at a time.
- Save design choices. Keep temporary camera settings, selection and Walk position out of house files.
- Test both an ordinary fitted view and a manually zoomed view. Exiting Walk after resize should behave like resizing outside Walk.
- Use a real door opening, a window, a rail and stacked flights when changing collision logic. A rendered gap alone does not establish a valid path.

## Last verification

The [3D milestone](better-3d.md#verification) records 330 unit tests, 197 Chrome tests before the last camera fix and 44 selected Chrome checks after it, including two new cases. These counts describe that revision. Run the [current commands](TESTING.md) to check another checkout.

Test on physical mobile hardware before release. Some older browser tests still reference the former toolbar or View menu. The current editing flows are covered in studio, journey, support and build browser tests. Furniture, appliances and per-room decorating were deliberately left out. See [roadmap and limits](ROADMAP.md).

## Next handoff template

Copy this into the next change summary. Include only evidence from the checkout being handed over.

| Item | Fill in |
| --- | --- |
| Baseline | Branch, starting commit and final commit |
| User outcome | What changed and how to try it in the editor |
| Scope | Files touched, decisions made and any explicit exclusions |
| Compatibility | Effect on previous drawings, Undo and exports |
| Verification | Commands, results, browser and whether touch was simulated |
| Remaining risk | Reproduction steps for anything still open |
| Delivery | Local changes, remote branch and any separate deployment |

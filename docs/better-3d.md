# Better 3D experience

Group 3 from the user’s improvement list. Checkpoint 544124b. Skip Group 4. Finish each task on the existing branch and check off the verified results.

## Global Constraints
Work in C:/Users/Bright/Desktop/Projects/house-builder on build/house-builder. Keep the offline editor, existing sketch look by default, one-drag Flat editing, 3D lift and isolation, multi-floor support, undo, old saves, responsive minimalist interface, keyboard and touch. No furniture, appliances, or per-room finishes. Use the existing Three.js and local assets. Keep new view controls discoverable, compact and contextual in full 3D only. Keep active view state out of history and files. Persist actual design changes through validated optional v2 fields, history, local storage and file round trips. Keep default files unchanged. Avoid wasteful re-rendering, shared material leaks and runaway allocation. Include focused unit and real Chrome coverage, update README, self-review and commit. Preserve existing tests and guarantees, adjust expectations only when intentionally adding controls. Keep the branch unmerged. After verification, push it to https://github.com/brigdethe/housing.git as brigdethe per the follow-up request. No deployment.

### Task 1: Inspection controls, cutaway and exploded floor views
- [x] Add a compact accessible **View** control at full lift with a small responsive panel for inspection. Make it easy to extend with Walk, sunlight, materials and roof sections. Avoid covering existing controls on narrow screens. Support keyboard, Escape, touch, focus return and switching back to Flat.
- [x] Offer **Cutaway**. Automatically hide obstructing near-facing walls, their attached door/window details and outlines as the camera orbits. Retain the back walls, meaningful room divisions, slabs and stairs. Hide roofs that obscure the interior. Work on angled houses and isolated floors. Preserve exact normal rendering with cutaway off. No stale outlines, floating handles or global scene mutation.
- [x] Offer **Explode** for multiple levels with adjustable separation. Show all levels at their correct relative heights plus the gap. Floors, openings, rails, stair flights and roofs follow their own levels. Combine with Cutaway. Keep orbit, zoom and fit usable. Avoid jumps, clipping and stale transforms when collapsing, isolating, changing the design or lowering to Flat. Respect reduced motion. No changes to house data.
- [x] Test actual visible results, changing camera angles, level positions, differently sized floors and a tall house, restoring the normal view, touch and keyboard. Document how to inspect and return.

### Task 2: Individually editable roof sections
- [x] Keep quick whole-house roof options. Add a 3D section editor with a clear selector identifying and visually locating independent roof surfaces, including separate upper footprints and exposed lower terraces. Allow different choices on the same level, multiple levels and a single roof. A global choice can reset overrides. Do not put a roof through higher floors or across balconies.
- [x] Set Off, Flat, Gable or Hip independently where compatible. Provide adjustable pitch on sloped sections, show useful reasons for unavailable shapes and avoid overlapping eaves. Account for true generated geometry in stair clearance and all inspection views. Preserve default geometry for unchanged houses.
- [x] Store validated overrides, preserving edits to unaffected sections and avoiding accidental reassignment when outlines change. Verify edits, undo, persistence, malformed imports, mixed geometry, exploded levels, controls on desktop and touch.

### Task 3: Sunlight, cast shadows and customizable materials
- [x] Provide a polished, opt-in **Sunlight** view with warm directional light, sky fill, real cast and received shadows on building and ground, and adjustable sun direction and elevation. Use believable contact, exposure and shading. Keep the existing monochrome sketch view as the default. No dark artifacts in Flat, lift transitions or after disabling lighting.
- [x] Let users independently customize exterior wall, roof and structural trim or slab materials with recognizable material choices and color customization. Show visible surface detail and distinct finishes in 3D. Keep them building-wide. Persist material assignments in house data with reset, undo/redo and file validation. Keep sun controls view-only.
- [x] Integrate with cutaway, roof changes, isolated and exploded levels. Test rendered pixels, sun position and shadows, geometry changes, saved designs and reset. Check small screens, context recovery and resource cleanup. Maintain a quiet idle view.

### Task 4: First-person walkthrough with collision detection
- [x] Add **Walk** at full lift. Place a perspective camera at eye height on a safe part of the current or selected level. Allow walking inside and outside, looking around by dragging, WASD and arrow keys, touch movement and look controls. Provide a clear exit including Escape. Avoid pointer lock and unwanted shortcuts. Resume the original orbit view and restore normal editing on exit.
- [x] Prevent crossing solid walls including diagonals, windows, columns, balcony rails and unsupported edges. Use a body radius and swept or small-step collision for quick moves, slide along obstacles and pass through real door openings. Make doors read as passable in Walk. Follow floor elevations, accessible stair runs up and down through openings and appropriate head clearance. No falling through open voids or jumping floors. Handle unusable starts with a useful message.
- [x] Suspend cutaway and separation while walking. Keep materials, roofs and lighting consistent. Handle resize, focus loss, switching views, undo, reload or replacement safely. Test real keyboard and touch walking, doors vs walls, stair travel, obstacles and floor edges, initial and restored views, invalid starts and cancellation.

## Completion checks
- [x] Exercise all five improvements together on desktop and simulated touch, including old files, reload, undo and returning to Flat. Verify the production build, unit tests and browser suite.
- [x] Complete the integrated review and verified fixes. Confirm the local preview serves the final bundle. Keep the branch unmerged.

## Verification

- Tested all five improvements together in Chrome on desktop and simulated touch. Opened a legacy plan, changed two roof sections and three materials, adjusted sunlight, exploded the cutaway and walked on both floors. Exiting Walk restored the rendered view with zero changed pixels. Verified undo, redo, download, reimport, reload and return to Flat.
- Checked 320 stair routes, 5,100 random moves, balcony rails, columns, angled openings and upper-floor edges. Confirmed two-way stair and door travel with a keyboard and a simulated touch pad.
- The complete Chrome run passed 197 of 197 tests at 275878d. Final review identified steep gable clipping in fitted views. After 2dfe99b, all 330 unit tests and all 44 selected Chrome tests passed, including the two new one- and two-floor regressions. Verified the production build and local bundle. The build reports a chunk-size warning.
- Closed the review findings on same-angle pixel checks, mixed-input controls, restoring fitted views after resizing and steep roofs. The working branch remains separate from main.

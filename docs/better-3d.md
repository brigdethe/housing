# Better 3D experience

Group 3 from the user’s improvement list. Checkpoint 544124b. Skip Group 4. Finish each task on the existing branch and check off the verified results.

## Global Constraints
Work in C:/Users/Bright/Desktop/Projects/house-builder on build/house-builder. Keep the offline editor, existing sketch look by default, one-drag Flat editing, 3D lift and isolation, multi-floor support, undo, old saves, responsive minimalist interface, keyboard and touch. No furniture, appliances, or per-room finishes. Use the existing Three.js and local assets. Keep new view controls discoverable, compact and contextual in full 3D only. Keep active view state out of history and files. Persist actual design changes through validated optional v2 fields, history, local storage and file round trips. Keep default files unchanged. Avoid wasteful re-rendering, shared material leaks and runaway allocation. Include focused unit and real Chrome coverage, update README, self-review and commit. Preserve existing tests and guarantees, adjust expectations only when intentionally adding controls. No push, merge or deployment.

### Task 1: Inspection controls, cutaway and exploded floor views
- [ ] Add a compact accessible **View** control at full lift with a small responsive panel for inspection. Make it easy to extend with Walk, sunlight, materials and roof sections. Avoid covering existing controls on narrow screens. Support keyboard, Escape, touch, focus return and switching back to Flat.
- [ ] Offer **Cutaway**. Automatically hide obstructing near-facing walls, their attached door/window details and outlines as the camera orbits. Retain the back walls, meaningful room divisions, slabs and stairs. Hide roofs that obscure the interior. Work on angled houses and isolated floors. Preserve exact normal rendering with cutaway off. No stale outlines, floating handles or global scene mutation.
- [ ] Offer **Explode** for multiple levels with adjustable separation. Show all levels at their correct relative heights plus the gap. Floors, openings, rails, stair flights and roofs follow their own levels. Combine with Cutaway. Keep orbit, zoom and fit usable. Avoid jumps, clipping and stale transforms when collapsing, isolating, changing the design or lowering to Flat. Respect reduced motion. No changes to house data.
- [ ] Test actual visible results, changing camera angles, level positions, differently sized floors and a tall house, restoring the normal view, touch and keyboard. Document how to inspect and return.

### Task 2: Individually editable roof sections
- [ ] Keep quick whole-house roof options. Add a 3D section editor with a clear selector identifying and visually locating independent roof surfaces, including separate upper footprints and exposed lower terraces. Allow different choices on the same level, multiple levels and a single roof. A global choice can reset overrides. Do not put a roof through higher floors or across balconies.
- [ ] Set Off, Flat, Gable or Hip independently where compatible. Provide adjustable pitch on sloped sections, show useful reasons for unavailable shapes and avoid overlapping eaves. Account for true generated geometry in stair clearance and all inspection views. Preserve default geometry for unchanged houses.
- [ ] Store validated overrides, preserving edits to unaffected sections and avoiding accidental reassignment when outlines change. Verify edits, undo, persistence, malformed imports, mixed geometry, exploded levels, controls on desktop and touch.

### Task 3: Sunlight, cast shadows and customizable materials
- [ ] Provide a polished, opt-in **Sunlight** view with warm directional light, sky fill, real cast and received shadows on building and ground, and adjustable sun direction and elevation. Use believable contact, exposure and shading. Keep the existing monochrome sketch view as the default. No dark artifacts in Flat, lift transitions or after disabling lighting.
- [ ] Let users independently customize exterior wall, roof and structural trim or slab materials with recognizable material choices and color customization. Show visible surface detail and distinct finishes in 3D. Keep them building-wide. Persist material assignments in house data with reset, undo/redo and file validation. Keep sun controls view-only.
- [ ] Integrate with cutaway, roof changes, isolated and exploded levels. Test rendered pixels, sun position and shadows, geometry changes, saved designs and reset. Check small screens, context recovery and resource cleanup. Maintain a quiet idle view.

### Task 4: First-person walkthrough with collision detection
- [ ] Add **Walk** at full lift. Place a perspective camera at eye height on a safe part of the current or selected level. Allow walking inside and outside, looking around by dragging, WASD and arrow keys, touch movement and look controls. Provide a clear exit including Escape. Avoid pointer lock and unwanted shortcuts. Resume the original orbit view and restore normal editing on exit.
- [ ] Prevent crossing solid walls including diagonals, windows, columns, balcony rails and unsupported edges. Use a body radius and swept or small-step collision for quick moves, slide along obstacles and pass through real door openings. Make doors read as passable in Walk. Follow floor elevations, accessible stair runs up and down through openings and appropriate head clearance. No falling through open voids or jumping floors. Handle unusable starts with a useful message.
- [ ] Suspend cutaway and separation while walking. Keep materials, roofs and lighting consistent. Handle resize, focus loss, switching views, undo, reload or replacement safely. Test real keyboard and touch walking, doors vs walls, stair travel, obstacles and floor edges, initial and restored views, invalid starts and cancellation.

## Completion checks
- [ ] Exercise all five improvements together on desktop and simulated touch, including old files, reload, undo and returning to Flat. Verify the production build, unit tests and browser suite.
- [ ] Complete the integrated review and verified fixes. Confirm the local preview serves the final bundle. Keep the branch unmerged.

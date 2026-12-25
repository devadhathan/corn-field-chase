---
name: corn-field-chase
description: Use when modifying or testing the Corn Field Chase browser game, including its truck, corn, drone tracking, dialogue, landing sequence and rendering performance.
---

# Corn Field Chase

Serve the repository root over HTTP. The import map uses the bundled Three.js modules. No build step is needed.

Follow the game state from menu to track, land, pad and done in `js/main.js`. The moving menu shares the chase camera and truck. Keep battery remaining distinct from signal acquisition. The landing approach in `js/pad.js` accepts drag, wheel, keyboard and touch. Check capture release and pause before testing touchdown and braking.

For field changes, inspect `cornTint`, `cornV` and the track texture in `js/world.js`. A positive fresh stamp count triggers new impacts in `js/main.js`. Test both untouched rows and a return pass through flattened plants. Check the near foliage and distant canopy together. Prefer adjusting existing shader inputs before adding a render pass. Keep the idle frame cap separate from the driving performance sample.

For dialogue edits, match clip names, trigger conditions and subtitle offsets in `js/audio.js`. Check warning interruption, conversation resume, pause, retry and menu cleanup. Keep source recordings outside the public tree.

Run JavaScript syntax checks and exercise the affected flow in a WebGL browser. Check shader compilation errors in the console. The live site is https://corn-field-chase.vercel.app/. Verify the actual deployment separately from the Git commit when publishing is requested.

# Corn Field Chase

A short driving mission inspired by the cornfield chase in *Interstellar*.

[Play in your browser](https://corn-field-chase.vercel.app/)

Chase a runaway drone through cornfields, stay within signal range and bring it down beside the lake.

## Controls

Drive with WASD or the arrow keys. Hold Shift to boost, Space to slide and press C to switch cameras. Press Escape to pause.

Once the signal reaches 100%, follow the drone to the lake and stop near the shore. Drag or scroll to steer and adjust altitude. Click or press Space to brake after touchdown.

## Run locally

From the repository root, run `python3 -m http.server 8000` and open http://localhost:8000 in a WebGL-capable browser. No build step is required.

The project includes a [Codex skill](.agents/skills/corn-field-chase/SKILL.md) for working on gameplay, graphics and audio.

## Credits

The model credits and licence links are in [index.html](index.html) under How to play. Three.js is distributed with its [licence](vendor/LICENSE). The dialogue and Hans Zimmer’s “Cornfield Chase” are from *Interstellar*. Their respective owners retain the rights to those recordings.

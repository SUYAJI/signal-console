# Pattern Computer 01

The first version of Signal Console: a control panel for generative patterns, with no sound. You pick a pattern engine, a source, a hardware style, and a color theme, then turn the knobs to change density, phase, decay, and frequency.

[Live demo](https://signal-console-seven.vercel.app/)

- **Pattern engines** : Dot Field, Node Mesh, Scanline Field, Echo Trails, and Type Distortion
- **Sources** : Grid, Noise Field, Text Sample, and Image Input
- **Hardware styles** : Apollo Avionics, Soviet Radar, and Digital Synth Terminal
- **Themes** : Phosphor, Amber, Cobalt, Crimson, and Ghost, each in light or dark

Drag a knob up or down, or focus it and use the arrow keys (Home and End jump to the ends). Echo Trails and Type Distortion also follow the pointer over the display. Image Input starts with the bundled sample image, and remote images need CORS enabled to draw on the canvas.

`src/app/App.tsx` holds the app state, `src/app/model.ts` defines the engines, sources, and parameters, and `SignalViewport` runs the canvas drawing loop.

## Running it

```sh
npm install
npm run dev
```

`npm run check` runs the type check, unit tests, and build. `npm run test:e2e` runs the browser tests.

Built with React, TypeScript, Vite, Tailwind CSS, and the Canvas 2D API.

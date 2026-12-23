# Signal Console

A synthesizer that runs in the browser, where the sound draws a moving picture and the picture feeds back into the sound. Oscillators trace a shape on screen, the shape builds up in a feedback loop, and the loop is read back to play chords and a score that follow what's in the image.

[Play it](https://suyaji.github.io/signal-console/) in desktop Chrome or Edge. The picture starts right away. Press **Start sound** once, since browsers only allow audio after a click or tap.

## Playing it

- The picture fills the screen. Drag on it to move the center of the loop, and double-click to put it back.
- The strip under the picture has the six programs and the controls you reach for while playing. Press the +more button beside a group name (Beam, Loop, Harmony and so on) to open the rest of its controls and a live view of what that part is doing. A control is on the strip or in its panel, never both.
- Knobs turn by dragging up and down, with the scroll wheel, or with the arrow keys. Hold Shift for fine steps. Double-click resets one.
- **H** holds the beam, **C** clears the loop, **M** mutes, **G** turns the groove on and off, and **R** starts and stops a recording.
- **K** turns on Keys : the scale appears on the picture as buttons to tap or click, the row A S D F G H J K plays the same notes, Z and X change octave, and a MIDI keyboard works too if the browser supports it. Esc leaves Keys.
- **Reader** shows the line where the score voice is reading the picture. It's off by default.
- **Save sound** keeps the current settings in a list under the instrument. They stay in that browser, load back with one click, and each has a link that opens the same sound anywhere.
- **Record** runs until you press it again (three minutes at most). It writes an MP4 of picture and sound where the browser can, WebM otherwise, and it keeps a take : every control you moved, with its timing. A take plays back inside the instrument with the knobs moving, and its link carries the whole performance.
- Programs (the pads on the strip, the list under the instrument, or keys 1 to 6) are starting points : Lissajous, Caustic, Raster, Murmuration, Bloom, and Signature. Every control stays live after you pick one.

## How it works

```
BEAM (oscillators or a drawn shape, through a wavefolder) ──► picture ──► LOOP (feedback image)
        │                                                                     │
        └─► heard directly                                         READER (24 bands + a 32×18 map)
                                                                              │
                                              CHORD (3 voices) ◄──────────────┴──────────► SCORE (24 sines)
                                                    └──────────► OUT (lowpass, compressor, soft clip) ◄──┘
```

- **Beam** : the oscillators are heard directly (x on the left channel, y on the right) and drawn as points, so the picture comes from the same samples you hear.
- **Engines** : four ways to turn the signal into light before it reaches the loop. Figure draws it as points, Waves sends ripples out from points along the figure, Raster scans it like a video synth, and Flow pushes about 16,000 GPU particles along the loop's brightness.
- **Loop** : each frame is the last one, shifted, warped by its own brightness, and faded, with the beam drawn on top. It runs at a fixed 60 steps a second, so it behaves the same on any display.
- **Harmony** : where the brightness sits vertically picks the chord root, and how it spreads sideways places the two upper voices. **Conson.** sets how strictly they stick to chord tones, scale tones, or semitones, and **Glide** sets how quickly they slide between notes.
- **Score** : a playhead sweeps across the image and plays the column under it as 24 tuned sines.
- **Groove** : an optional half-time dub beat at 78 to 88 BPM, with a kick tuned to the root, dub delay, and a generated room. It's scheduled on the audio clock, and while it plays the score locks to whole bars.

## The code

TypeScript, built with Vite, no runtime dependencies.

```sh
npm install
npm run dev      # local server
npm run check          # type-check
npm run lint           # ESLint
npm test               # unit tests
npm run build          # production build in dist/
npm run test:browser   # browser tests against the build, in installed Chrome
```

- `src/params.ts` : every control is declared once here (range, curve, label, default, which module it belongs to). The interface, the programs, patch links and the tests all read from it.
- `src/harmony.ts`, `src/dsp.ts`, `src/shape.ts`, `src/patch.ts`, `src/library.ts` : scale and pitch math, the wavefolder, the drawn shape, patch links, and saved sounds and takes (thinning, checking, storage, packing into a link). No browser needed, so these are what the unit tests cover.
- `src/engine/` : the instrument itself. `renderer.ts` is the picture (WebGL2), `audio.ts` is the sound (Web Audio), `groove.ts` is the accompaniment, and `instrument.ts` ties them together and is the only thing the interface talks to.
- `src/ui/` : the strip, the panels and their live views, the picture's buttons and shortcuts, the recorder, the list of what you have saved, and the page.

Every push to `main` is type-checked, linted, unit-tested, built, and run through the browser tests before it goes to GitHub Pages. Add `?debug` to the address to get the instrument as `window.__sc` in the console, with `step(n)` and `run()` for stepping the picture frame by frame.

The code is under the MIT license. Fonts are Newsreader, Hanken Grotesk and Martian Mono, all under the SIL Open Font License.

## Versions

Earlier versions are tagged in this repository :

- `pattern-computer-01` : the first Signal Console, a pattern panel without sound. It's in [`pattern-computer-01/`](pattern-computer-01/) and still live at [signal-console-seven.vercel.app](https://signal-console-seven.vercel.app/).
- `modular-0.1` : the first version of the instrument
- `hardware-0.2` : the hardware-style design
- `dev-0.3` : engines and programs
- `dev-0.4` : the groove. Still playable at [suyaji.github.io/signal-console/0.4/](https://suyaji.github.io/signal-console/0.4/), and its single file is kept in [`public/0.4/`](public/0.4/).

The current version is 0.6. Version 0.5 rebuilt the instrument as typed modules with tests, a new interface with the picture at full size, and note input. Version 0.6 adds saved sounds, recordings of any length, takes that play back, and browser tests.

Hidden or covered Chrome windows slow down animation frames, so the picture updates slowly until the window is visible again. The sound keeps going.

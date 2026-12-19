# Signal Console

A synthesizer that runs in the browser, where the sound draws a moving picture and the picture feeds back into the sound. Oscillators trace a shape on screen, the shape builds up in a feedback loop, and the loop is read back to play chords and a score that follow what's in the image.

[Play it](https://suyaji.github.io/signal-console/) in desktop Chrome or Edge. The picture starts right away. Press **Start sound** once, since browsers only allow audio after a click or tap.

Everything is in `index.html` with no runtime dependencies. You can open the file straight from disk or run it with Vite:

```sh
npm install
npm run dev
```

## Playing it

- Each module has knobs on the front. **↻ inside** flips a module around to show what it's doing, and **↻ face** flips it back.
- Drag on the picture to move the center of the loop. Double-click to put it back.
- **H** holds the beam, **C** clears the loop, **M** mutes, **G** turns the groove on and off, and **R** records 8 seconds of picture and sound.
- Programs (the strip under the display, or keys 1 to 6) are starting points: Lissajous, Caustic, Raster, Murmuration, Bloom, and Signature. Every knob stays live after you pick one.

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

The module design borrows from hardware synths: a graphite case, machined knobs with lit pointers, sliding switches, and LED buttons.

## Versions

Earlier versions are tagged in this repository:

- `pattern-computer-01` : the first Signal Console, a pattern panel without sound. It's in [`pattern-computer-01/`](pattern-computer-01/) and still live at [signal-console-seven.vercel.app](https://signal-console-seven.vercel.app/).
- `modular-0.1` : the first version of the instrument
- `hardware-0.2` : the hardware-style design
- `dev-0.3` : engines and programs
- `dev-0.4` : the groove (current)

Hidden or covered Chrome windows slow down animation frames, so the picture updates slowly until the window is visible again. The sound keeps going.

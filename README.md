# Signal Console dev 0.4

The hybrid successor : one browser instrument that joins the original Signal Console's tactile controls, Study 01's WebGL2 beam and feedback loop, and Study 02's visual-first audio. Everything lives in `index.html`. No dependencies at runtime.

**Play it : https://suyaji.github.io/signal-console/** (desktop Chrome or Edge recommended). The picture runs as soon as the page opens ; press **Start sound** once, because browsers only allow audio after a click or tap.

## Versions

- `modular-0.1` (git tag) : the modular instrument before the hardware refinement. `git checkout modular-0.1` or `git show modular-0.1:index.html > modular.html`.
- `hardware-0.2` (git tag) : the pseudo-hardware visual system.
- `dev-0.3` (git tag) : engines and programs.
- `dev-0.4` (git tag) : this version, with the ambient dub groove.
- `pattern-computer-01` (git tag, and the [`pattern-computer-01/`](pattern-computer-01/) folder) : the original Signal Console from August 2026, a visual pattern panel with no sound. It stays live, unchanged, at https://signal-console-seven.vercel.app/ ([`vercel.json`](vercel.json) builds it from its folder).

## Run it

```
npm install
npm run dev
```

Opens on `http://localhost:5174`. Or skip npm entirely and open `index.html` straight from disk ; Web Audio and recording both work from a `file://` URL in Chrome.

Chrome or Edge recommended (WebGL2 + MediaRecorder with VP9/Opus). Firefox works for the visuals and audio ; recording falls back to whatever the browser offers.

## Controls

- Click **Start sound** once (browsers need a gesture before audio).
- Front of each module : the knobs you play. **↻ inside** flips a module to its diagnostic view ; **↻ face** flips it back.
- Drag on the picture to move the loop's centre. Double-click to recentre.
- Keys : **H** hold beam, **C** clear loop, **M** mute, **R** record 8 s.
- **Rec 8 s** captures picture + sound together ; then Save picture + sound (webm) or Save sound only.

## Signal architecture

```
BEAM (oscillators or drawn shape → fold waveshaper) ──► picture (points) ──► LOOP (feedback framebuffer)
        │                                                                          │
        └─► heard directly as the Beam voice                               READER (GPU : 24-band column + 32×18 map)
                                                                                   │
                                        ┌──────────────────────────────────────────┴──────────┐
                                     CHORD (3 voices, harmony-constrained)              SCORE (24 sines, column under playhead)
                                        └──────────────────────────┬─────────────────────────┘
                                                    OUT : tone lowpass → DC block → compressor → soft clip → master
                                                          echo feedback is tied to Persist when LINKED
```

Visuals step at a fixed 60 Hz with parameter slew, so the behaviour is the same at any display refresh rate.

## Harmony

- **Root** and **Scale** define the pitch set (major, minor, dorian, pentatonic, chromatic).
- The vertical centroid of the picture picks the root degree (two octaves across the height, with hysteresis so it doesn't flutter).
- Horizontal spread places voice 2 (one to two octaves above the root) ; horizontal centroid places voice 3 (up to an octave and a fifth).
- **Conson.** is a ladder of allowed pitch sets for the upper voices : `chord` (triad tones), `scale` (any degree), `semi` (any semitone), and only below 0.08 does it loosen toward the raw, unquantized interval. Each candidate is chosen with a cost that favours the pitch nearest the previous one, so lines move by step where they can.
- **Glide** is the portamento time. Level follows picture brightness (30 ms up, 250 ms down) ; the chord lowpass opens with spread.

## Engines and programs (0.3)

The Program module chooses how the x/y signal becomes light before it enters the loop. Every engine feeds the same loop and reader, so Loop, Harmony, Voices and Out act on all of them.

- FIGURE : the signal drawn as points (the original beam).
- WAVES : ripples radiate from twelve points along the figure and interfere. Detail sets wavelength, Energy sets phase speed.
- RASTER : x is scanned along rows and y along columns, like a video synth. Detail sets how much of the signal each scan covers.
- FLOW : 16 384 GPU particles, each tied to a point of the figure by a spring and pushed along the loop's own brightness contours.

Programs (strip under the display, keys 1–6, or `#id` in the URL) are starting configurations across every module, not locked scenes :
Lissajous, Caustic, Raster, Murmuration, Bloom, Signature.

## Groove (0.4)

An optional ambient dub accompaniment, off until you switch it on (Groove module, or **G**).

- Half-time pattern at 78–88 BPM : a soft lowpassed kick on one, a muted rim on the half bar, quiet swung hats and shaker, a faint hiss and crackle.
- Dub delay on a dotted eighth with darkening repeats and slight tape wobble, plus a generated room. A delay throw on the rim every four bars, an open hat closing each eight-bar phrase.
- The kick is tuned to the Harmony root; a soft sub on alternate bars follows the chord root the image is choosing.
- Front : On/Off, Level, Tempo, Vary (how much happens around the fixed kick and rim). Inside : Swing, Dub, Space, and a view of the bar being played.
- Scheduled on the audio clock with a short lookahead, independent of frame rate. Each program sets its own tempo and Vary but never switches the groove on.
- While the groove runs, the score playhead locks to whole bars (Sweep picks 1, 2, 4 or 8 bars per pass). The playhead line itself is no longer drawn.

## Modes

- **Instrument** : synthesis, optional groove, interactive visuals.
- **Music reactive** (next pass) : `input.attach()` a supplied recording. Attaching switches the mode to reactive and turns the groove off; detaching restores it if it was on.

## Extension point for audio input (next pass)

- `input.attach(mediaElementOrStream)` analyses an external source (level, transient, spectral centroid, 8 bands) into `inputMeas` and routes it through the output chain.
- `mod.routes` adds `(source value - offset) * depth` to any parameter before slew, so a route behaves like a hand on a knob. Sources : `reader` (the loop measurements) and `audio` (the input).
- Nothing is bound to the input yet ; no UI exposes it.

## Hardware language (0.2)

- Chassis : one graphite slab, modules seated on it as discrete blocks with a recessed control well.
- Knobs : skirt, bevel, domed cap with a faint knurl, white pointer with a lit tip, value arc in the signal colour ; press travel on drag, detent catch flashes the arc.
- Switches : recessed track with a raised cap that slides to the chosen position.
- Pushbuttons : raised caps with 1 px press travel and an LED that lights when the function is on (Rec blinks).
- Readouts : values sit in small dark windows, lit in the signal colour ; labels are printed, not glowing.
- Inside faces : cooler, darker, with a dashed inner outline, so the back reads as the service side of the same block.
- The live output and the diagnostic views stay fully digital.

## Known limits

- Sound was validated by measurement (frequencies, levels, clip count, recording length) rather than by ear.
- A hidden or occluded Chrome window throttles `requestAnimationFrame` ; audio keeps running but the picture and the reader update slowly until the window is visible again.

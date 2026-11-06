# Signal Console dev 0.2

The hybrid successor : one browser instrument that joins the original Signal Console's tactile controls, Study 01's WebGL2 beam and feedback loop, and Study 02's visual-first audio. Everything lives in `index.html`. No dependencies at runtime.

## Versions

- `modular-0.1` (git tag) : the modular instrument before the hardware refinement. `git checkout modular-0.1` or `git show modular-0.1:index.html > modular.html`.
- `hardware-0.2` (git tag) : this version, with the pseudo-hardware visual system.
- The original Pattern Computer 01 lives in its own repo (`SUYAJI/signal-console`) and deployment, untouched.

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

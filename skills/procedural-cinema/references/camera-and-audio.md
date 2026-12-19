# Camera Realism, HDR Archival & Spatial Audio

## 1. Believable Camera Choreography (`gen/scene.py`)

Linear pans and perfectly damped CGI dollies immediately feel synthetic. Give the camera physical
inertia and subtle human micro-motion:

- **Speed profile (`PchipInterpolator`):** Ease in smoothly, vary angular/tracking velocity slightly
  with subtle anticipation/overshoot at beats, and settle gently before the cut.
- **Handheld / organic motion layers:**
  - Low-frequency sway/breathing (`0.2–0.5 Hz`, `~0.2°` yaw/pitch, `~1.5 cm` translation).
  - Subtle high-frequency muscular tremor (`2.7–8.6 Hz`, `1/f` amplitude decay, `~0.03°`).
  - Optional footstep rhythm (`~1.28 Hz`): vertical lift between steps + damped landing jolt
    `exp(-9*u) * sin(2*pi*7.5*u)` coupled to slight roll/pitch.
  - Physical arm/gimbal pivot offset (`+0.30 m` forward arc) when rotating in place.
- **Rolling shutter & motion blur:** `write_camera_bin()` records shutter-open (`t`) and
  shutter-close + readout (`t + shutter/ofps + readout`). Default `shutter = 0.40` (~144° shutter
  angle) and `readout = 0.0085 s` (typical modern CMOS sensor) give crisp cinematic motion cadence.

## 2. Non-Destructive 12-Bit-Log HDR Workflow (`archive.py` & `camera.py`)

- Raw `.hdr16` files at 1440p are ~22 MB/frame. Running `archive.py` in parallel with `out/render`
  packs each finished frame into a lossless 12-bit-log 16-bit PNG (`out/arc/fXXXX.png`, ~4–6 MB/frame)
  covering 26 stops of linear dynamic range (`2^-10` to `2^+16`), then deletes the `.hdr16`.
- Because `out/arc/` holds full HDR radiance, you can re-grade exposure, glare strength, lens ghosts,
  chromatic aberration, vignetting, noise, saturation, and sharpening in `gen/camera.py` and re-run
  `gen/finish.py` in **1–3 minutes** without re-rendering!
- **Glare & exposure stability:**
  - `autoexposure()` models a realistic slightly laggy camera AE loop (`tau=0.30s` darkening,
    `0.46s` brightening, `~80ms` response delay).
  - `smooth_sunvis()` applies zero-phase temporal smoothing to solar disc visibility so passing
    birds, debris, or frame-edge crossings never cause abrupt flare flashes.

## 3. Diegetic Spatial Audio (`gen/audio_lib.py`)

Skip generic stock music beds; synthesize world-accurate sound directly from scene state using
`SpatialMixer.from_camera_bin()`:

1. **Continuous directional beds (`M.cont(sig, az_rad, gain, send)`):**
   - Wind layers (mid `140–900 Hz` + airy whistle `900–3800 Hz`) modulated by slow gusts `M.slow(1.1)`.
   - Water lapping / waterfalls / machinery drones anchored to world azimuths so they pan accurately
     as the camera rotates.
2. **Timed 3D point events (`M.event(sig, t, pos_xyz, gain, send, ref, delay=True)`):**
   - Automatically computes distance `d = ||pos - cam_pos(t)||`, physical **speed-of-sound delay**
     `t + d / 343.0`, inverse-distance attenuation, distance air-absorption low-pass (`far_lowpass`),
     and head-tracked stereo panning!
   - *Creative exception:* If a dramatic climax happens within the last `0.8 s` of the film at >150 m
     distance, set `delay=False` (or shift `t` slightly early) so the audience hears the lock/impact
     before the video cuts.
3. **Built-in synth primitives:**
   - `M.synth_stone_clack(size)`: inharmonic modal stone ring + transient crack + low thud scaled by block size.
   - `M.synth_splash(size)`: mid/high filtered noise burst + downward pitch-swept cavity thump.
   - `M.synth_whoosh(dur, f)`: Doppler-shifted dual-band air rush for close flybys.
4. **Camera-mic finishing (`M.finish()`):**
   - Convolves the wet bus with a synthesized stereo valley/room impulse response.
   - Adds faint preamp noise floor, subtle wind-cut & small-capsule presence lift, smooth automatic
     level control (ALC), target loudness normalization (`-19 dB RMS`), soft `tanh` limiting, and
     fade-in/fade-out edges.
   - **Verification:** Check printed stdout: `peak <= 0.97`, balanced `L/R` RMS (within ~25% unless
     intentionally asymmetric), and realistic per-second RMS dB dynamics (no silent dead gaps or NaNs).

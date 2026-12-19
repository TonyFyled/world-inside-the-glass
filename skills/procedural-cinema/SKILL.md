---
name: procedural-cinema
description: >-
  Create photorealistic, code-generated videos from scratch where every mesh, procedural material,
  volumetric sky, physics simulation, camera optical effect, and spatial sound is generated purely
  by code (no external 3D models, stock textures, or video-generation models). Supports two engines
  derived from murmuration-of-stone: (A) an offline Apple Silicon Metal path tracer with Intel OIDN
  denoising, Numba physics/FX/audio, and 12-bit-log HDR AgX mastering; and (B) a zero-install
  real-time WebGL2 / Three.js cinema pipeline with procedural PBR textures, world-space 3D terrain,
  planar water reflections, depth SSAO + volumetric god-rays, 35mm bokeh DoF, AgX tone mapping,
  procedural WebAudio, and built-in browser WebM video+audio export. Use whenever the user asks to
  create a video by code, build a procedural 3D short film, generate a ray-traced or real-time
  browser animation in code, or design a cinematic code-generated world across any model or agent.
---

# Procedural Cinema (Code-to-Video Engine & Director's Runbook)

Build cinema-grade videos generated 100% from code—geometry, volumetric atmosphere, shaders,
physics, lens optics, and spatial sound—using a disciplined **render -> visually inspect ->
critique what looks fake -> fix -> repeat** loop.

## Choose Your Engine Mode First

| Mode | Best When | Dependencies & Output |
| :--- | :--- | :--- |
| **Mode A: Offline Metal Path Tracer** | User wants offline physically path-traced master `.mp4` on Apple Silicon with `clang++`, `uv`, `ffmpeg`, OIDN, and ≥ 2 GiB free disk space | `scripts/init_project.py` → `out/skygen`, `out/render`, Intel OIDN, `ffmpeg` → `out/final.mp4` |
| **Mode B: Real-Time WebGL2 Cinema** | User wants instant interactive browser playback, online/static hosting (e.g. Netlify), zero local installs, low disk space, or Metal CLI is unavailable in the sandbox | Static HTML/ES modules + local `three.module.min.js` → live 60 FPS browser film + built-in `MediaRecorder` `.webm` video+audio download (zero `ffmpeg` needed) |

Always check environment availability (`scripts/check_env.py` and free disk space) and user intent before scaffolding. For **Mode B**, read [webgl-realtime-pipeline.md](./references/webgl-realtime-pipeline.md) before writing code.

## Core Principles (Follow Strictly Across All Models)

1. **Never render blind.** After every milestone (sky, layout, hero close-up, motion, grade),
   render a fast PNG preview (Mode A) or capture exact timestamps `?t=<sec>&paused=1` in a live
   browser (Mode B) and **inspect the actual images directly** before writing more code.
   Explicitly list concrete visual tells ("looks plastic", "silhouette too rigid", "chalky terrain",
   "floating corner", "clipping highlight") and fix root causes in code.
2. **Use the bundled engine patterns first.** In Mode A, scaffold with `scripts/init_project.py`
   and extend `gen/scene.py`, `gen/audio.py`, `src/sky.metal`, and `src/rt.metal`. In Mode B,
   follow the 5-pass HDR WebGL2 architecture in [webgl-realtime-pipeline.md](./references/webgl-realtime-pipeline.md).
3. **Iterate on a strict resolution/detail ladder.** Lock sky, world blocking, and camera path
   before investing in fine hero props, cloth/IK polish, or final rendering.
4. **Preserve zero-text pure cinema output.** Never draw debug HUDs or text overlays onto the
   viewport unless explicitly requested; use URL parameters (`?t=`, `?paused=1`, `?closeup=1`,
   `?record=1`), silent hotkeys, and `document.title` for control/recording feedback.
5. **Respect hardware and disk budgets.** In Mode A, run `scripts/check_env.py` and
   `gen/benchmark.py` before full renders; if free disk is tight (< 2 GiB) or Metal CLI/OIDN/`ffmpeg`
   cannot be installed, switch cleanly to Mode B rather than stalling.

---

## Mode B: Real-Time WebGL2 Cinema Workflow (Summary)

Read [webgl-realtime-pipeline.md](./references/webgl-realtime-pipeline.md) for full shader recipes, WebGL2 framebuffer rules (`samples: 0` with `DepthTexture`), linear HDR albedo ranges, and `MediaRecorder` capture code.

1. **Write `SHOT_BIBLE.md` & deterministic timeline (`js/path.js`):** Define continuous camera & subject splines, elevation/surface profiles, and sun descent curves with zero cuts.
2. **Build procedural PBR textures & botanical foliage (`js/textures.js`):** Generate synchronized `albedo + bump + roughness` Canvas2D PBR triplets and alpha-cutout backlit leaf-sprig cards (never dodecahedron foliage blobs).
3. **Wire the 5-pass HDR cinema pipeline (`js/shaders.js`, `js/main.js`):**
   - Pass 0: Half-res planar water reflections (`reflCam` + `uClipY`).
   - Pass 1: Linear HDR scene + `DepthTexture` (`samples: 0`) with PMREM sky IBL and world-space 3D procedural terrain (`M_MOUNT` port with 4-tap analytical micro-bump and physical linear albedos).
   - Pass 2: Half-res depth-buffer SSAO + volumetric golden-hour god-rays + 1-pass blur.
   - Pass 3: Quarter-res separable Gaussian HDR bloom.
   - Pass 4: 35 mm Vogel bokeh DoF + subtle shutter edge speed blur + physical AgX tone mapping.
4. **Iterate visually across beats & close-ups:** Serve via `python3 -m http.server`, bump `?v=N` module query strings when updating shaders/exports, and inspect key beats (`?t=<sec>&paused=1`) and hero close-ups (`?closeup=1`) directly until geometry, anatomy/IK, grounding, lighting, and textures read photorealistically with zero console/WebGL errors.
5. **Synthesize procedural WebAudio & built-in WebM capture (`js/audio.js`, `js/main.js`):** Tap the Web Audio master bus into a `MediaStreamAudioDestinationNode` and merge it with `canvas.captureStream(60)` inside `MediaRecorder` (triggered via hotkey `V` or `?record=1`) so the user can export a synchronized `.webm` video file directly from the browser—or deploy the static folder straight to Netlify/any web host.

---

## Mode A: Offline Apple Silicon Path-Traced Workflow (7 Phases)

### Hardware & Render Scaling Profiles (Mode A)

| Machine Tier | Preview Stills | Lookdev / Crops | Motion Preview | Recommended Final Master |
| :--- | :--- | :--- | :--- | :--- |
| **Apple M1 / M2** (software BVH RT) | `640x360`, 4–8 spp, 1 slice | `960x540`, 16–24 spp, 1 slice | `640x360`, 8 spp, every 4th frame | `1280x720` or `1920x1080`, 24–32 spp, 3–5 slices, 30 or 60 fps |
| **Apple M3 / M4** (hardware RT cores) | `960x540`, 8–12 spp, 1 slice | `1280x720`, 32–48 spp, 1–3 slices | `960x540`, 12 spp, every 2nd frame | `1920x1080` or `2560x1440`, 40–64 spp, 5 slices, 60 fps |

Always tune `config/project.json` to match the user's machine and desired turnaround time.

### Phase 0: Check Environment & Scaffold Project

1. Run the environment probe to detect GPU generation, tools (`clang++`, `uv`, `ffmpeg`), and
   recommended settings:
   ```zsh
   python3 <skill_dir>/scripts/check_env.py
   ```
2. Scaffold a new project directory (never overwrite an existing project unintentionally):
   ```zsh
   python3 <skill_dir>/scripts/init_project.py <project_dir> --title "My Film" --duration 8 --width 1920 --height 1080
   ```
   Pass `--nowater` for dry landscapes, deserts, interiors, or space scenes (disables the `z=0` lake).
3. Run one-time setup (`uv` Python 3.12 venv, Intel OIDN arm64, compile `out/skygen` and `out/render`):
   ```zsh
   cd <project_dir> && ./setup.sh
   ```

### Phase 1: Write `SHOT_BIBLE.md` Before Coding

Create a concise `SHOT_BIBLE.md` inside the project root covering:
- **Concept & Mood**: 2–3 sentences describing the world, time of day, weather, and color palette.
- **Format**: duration, output FPS (`30` or `60`), simulation FPS (`30`), resolution, HFOV, water on/off.
- **Camera Choreography**: path, focal distance, motion feel (handheld arc, tracking dolly, 360° pan, aerial glide).
- **Spatial Landmarks (3–7 beats)**: exact world coordinates `(x, y, z)` (`+Z` up, `+Y` north/az=0°, `+X` east/az=90°), scale in meters, and arrival/keyframe times.
- **Hero Close-Ups**: 2–4 objects/surfaces that come close to camera and must receive high-res geometry and micro-bump detail.
- **Diegetic Sound Cue Sheet**: continuous directional beds + timed 3D sound events tied directly to scene motion.

### Phase 2: Lock Sky & Lighting

1. Edit `config/project.json` (`sun_az`, `sun_el`, `cloud_cov`, `turbidity`) and optionally customize
   cloud towers/atmosphere in `src/sky.metal`.
2. Generate a fast draft sky first (`2048`, `2` spp) before committing to `4096`/`8192`:
   ```zsh
   ./out/skygen 2048 2 data/sky.raw <sun_az> <sun_el> <cloud_cov> <turbidity>
   .venv/bin/python gen/skyview.py data/sky.raw out/sky_check.png 1.0
   ```
3. **Inspect `out/sky_check.png` visually.** Verify horizon color, sun altitude, cloud silhouettes,
   and contrast. Once locked, regenerate at `4096` (4 spp) or `8192` (6 spp) for final quality.

### Phase 3: Build Static World, Hero Geometry & Framing

Read [architecture-and-abi.md](./references/architecture-and-abi.md) and
[rendering-and-materials.md](./references/rendering-and-materials.md) as needed.

1. Build terrain, architecture, vegetation, hero props, and camera path in `gen/scene.py`
   (split into `gen/terrain.py`, `gen/actors.py`, `gen/fx.py` for complex scenes).
   - Keep particle meshes registered first via `register_particle_meshes(S)`.
   - Use LOD variants (`hi` / `mid` / `lo`) so close foreground meshes stay sharp while distant crowds stay fast.
   - Add any scene-specific procedural materials to `src/rt.metal` (starting at `M_CUSTOM = 21`) and recompile fast with `./build.sh` (~1s).
2. Build static scene + export keyframe poses, then render fast layout checks:
   ```zsh
   .venv/bin/python gen/scene.py build
   .venv/bin/python gen/scene.py frame 0
   ./out/render --frames 0 --w 960 --h 540 --spp 8 --slices 1 --out out/layout
   .venv/bin/python gen/camera.py out/layout_0.png out/layout/f0000.hdr16@0
   ```
   For 360° world sanity checks, render an equirectangular panorama:
   ```zsh
   ./out/render --frames 0 --w 1600 --h 600 --spp 6 --pano 95 --out out/layout
   .venv/bin/python gen/view.py out/pano.png 1.0 out/layout/f0000.hdr16
   ```
3. **Inspect the PNGs visually.** Fix scale, composition, horizon line, lighting direction, and
   floating/intersecting geometry before adding complex animation.

### Phase 4: Motion, Physics & Iterative Visual Critique Loop

Read [simulation-and-procedural.md](./references/simulation-and-procedural.md) and
[visual-iteration-playbook.md](./references/visual-iteration-playbook.md) before refining.

1. Implement closed-form trajectories (`eval_dyn`), deforming meshes (`eval_def` — XPBD cloth via
   `cloth_lib.py`, ribbons, animated limbs/wings), ballistic particles, stable-slot volumetric
   puffs (`PuffPool` in `fx_lib.py` — **never stride-subsample active puffs**), and FFT water
   ripples (`simulate_ripples`).
2. Export frames (`gen/allframes.py`) and render two diagnostic views:
   - **Hero close-up crops** at higher resolution/spp using `--view az,el` or hero frames + `gen/crops.py`.
   - **Motion contact sheet** spanning the entire shot:
     ```zsh
     ./out/render --frames 0:<NFR>:<step> --w 640 --h 360 --spp 8 --slices 1 --out out/motion_hdr
     .venv/bin/python gen/post.py out/motion_hdr out/motion_png 0 <NFR> <step>
     .venv/bin/python gen/sheet.py out/motion_png out/contact_sheet.png 0 <count> 1 4
     ```
3. **Inspect `out/contact_sheet.png` and close-up crops.** Run at least 2–3 critique-and-fix passes
   until silhouettes, material micro-detail, motion arcs, cloth drape, and framing read like real footage.

### Phase 5: Camera Look & Diegetic Spatial Audio

Read [camera-and-audio.md](./references/camera-and-audio.md).

1. Tune `gen/camera.py` (exposure target, glare intensity, chromatic aberration, vignette, AgX
   contrast/saturation, sharpening) directly against rendered `.hdr16` frames—no re-rendering needed.
2. Author `gen/audio.py` using `audio_lib.SpatialMixer.from_camera_bin()`:
   - Layer continuous directional beds (wind, water, room tone) that pan naturally with camera yaw.
   - Attach timed 3D sound events directly to scene coordinates with physical speed-of-sound delay
     (`delay=True`), pulling late-ending climax cues slightly forward only if needed before cut.
   - Run `.venv/bin/python gen/audio.py` and verify non-clipping peak (`< 0.98`), balanced L/R RMS,
     and sensible per-second RMS dB progression.

### Phase 6: Benchmark, Final Render & Master Video

1. Measure true GPU throughput on this machine and generate `config/ms.txt` + `config/spp.txt`:
   ```zsh
   .venv/bin/python gen/benchmark.py --budget <seconds> --min-spp 16 --max-spp 64
   ```
   Set `"deadline_sec"` in `config/project.json` if you want adaptive sample budgeting.
2. Confirm `ffmpeg` is installed (`which ffmpeg`) before finishing; if missing, `render.sh` will
   still preserve all archived 12-bit-log HDR frames in `out/arc/` so `gen/finish.py` can mux later.
3. Run the full render (runs `archive.py` concurrently and wraps `out/render` in `caffeinate -is`):
   ```zsh
   ./render.sh
   ```
4. **Final verification:** Extract 4–6 frames from the final MP4 (or inspect archived developed
   frames) and confirm zero corrupted frames, smooth exposure/glare transitions, crisp denoising,
   and synchronized audio.

---

## Reference Index (Load On Demand)

- **[webgl-realtime-pipeline.md](./references/webgl-realtime-pipeline.md)**: Mode B zero-install
  real-time WebGL2 / Three.js cinema architecture, 5-pass HDR pipeline (planar water reflections,
  world-space 3D terrain, SSAO + volumetric god-rays, Vogel bokeh DoF, AgX), WebGL2 gotchas,
  and built-in `MediaRecorder` WebM video+audio export.
- **[architecture-and-abi.md](./references/architecture-and-abi.md)**: Binary formats (`scene.bin`,
  `camera.bin`, `dyn`, `def`, `part`, `puff`, `rip`, `sky.raw`), instance flags/masks, renderer CLI.
- **[rendering-and-materials.md](./references/rendering-and-materials.md)**: All 22 built-in
  material IDs & parameter channels, custom Metal shader recipes, fog/water/sky controls.
- **[visual-iteration-playbook.md](./references/visual-iteration-playbook.md)**: Critique checklists,
  known pitfalls from `murmuration-of-stone` (mist flicker, glare jumps, spiky stones, cloth tangles)
  and their exact fixes.
- **[simulation-and-procedural.md](./references/simulation-and-procedural.md)**: Terrain erosion,
  bevelled fractured geometry, flocking/splines, SDF marching cubes, XPBD cloth, FFT ripples.
- **[camera-and-audio.md](./references/camera-and-audio.md)**: Handheld camera physics, 12-bit-log
  HDR archival, AgX/glare/AE development, spatial speed-of-sound audio synthesis.

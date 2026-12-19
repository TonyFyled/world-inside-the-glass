# Real-Time WebGL Cinema Pipeline (Mode B)

Use Mode B when the user wants **instant interactive browser playback**, **online/static web hosting** (e.g., Netlify), **zero heavy local installs** (`ffmpeg`, Python venvs, Intel OIDN), or when running in low-disk / headless environments where offline Metal CLI compilation isn't available.

Every visual principle from `murmuration-of-stone` applies identically here: **zero external 3D models, zero stock textures, zero video-generation APIs, and strict render -> inspect -> critique -> fix iteration**—compiled to a self-contained static ES-module WebGL2 app that runs at 60 FPS in any modern browser and exports `.webm` video + audio directly via `MediaRecorder`.

---

## 1. Zero-Dependency Project Layout

Keep the entire film static and self-contained (zero build step, zero CDN dependency at runtime once `three.module.min.js` is vendored locally):

```text
<project_dir>/
  index.html                  # Full-bleed <canvas>, zero on-screen UI text, module entry
  vendor/three.module.min.js  # Bundled Three.js ES module (no external network required)
  js/
    path.js                   # Deterministic spline/timeline table, speed/elevation/sun curves
    textures.js               # Procedural Canvas2D PBR triplets (albedo + bump + roughness) & leaf cutouts
    shaders.js                # Sky dome, 3D procedural terrain, planar-reflection water, SSAO/god-rays/DoF/AgX
    world.js                  # Procedural architecture, boats/props, foliage, isolated deterministic RNG streams
    actors.js                 # Sculpted hero character/creatures, 2-bone IK, cloth flutter, secondary motion
    camera.js                 # Low tracking rig, natural anticipation/inertia, optional ?closeup=N inspection
    audio.js                  # 100% procedural Web Audio API spatial soundscape + MediaStream capture tap
    main.js                   # 5-pass HDR cinema render loop, keyboard controls, built-in WebM capture
```

Serve locally during iteration with:
```zsh
python3 -m http.server 8765 --directory <project_dir>
```

---

## 2. The 5-Pass Real-Time HDR Cinema Pipeline

Port the five core physical realism pillars from `murmuration-of-stone` directly into WebGL2:

| Pass | Target | Resolution | Purpose |
| :--- | :--- | :--- | :--- |
| **Pass 0** | `rtWaterRefl` (`HalfFloatType`) | 50% | Mirrored camera (`reflCam` flipped across `y = waterY`) with horizontal clip plane (`uClipY` + `renderer.clippingPlanes`) rendering real-time reflections of skyline, boats, mountains, and sky |
| **Pass 1** | `rtScene` (`HalfFloatType`, **`samples: 0`**, `DepthTexture`) | 100% | Main linear HDR scene with sky-baked PMREM IBL (`PMREMGenerator`), texel-snapped directional shadows, procedural PBR surfaces, world-space 3D mountain shader, and planar-reflection Gerstner water |
| **Pass 2** | `rtFxA` / `rtFxB` (`HalfFloatType`) | 50% | Depth-buffer SSAO (8-direction hemisphere occlusion from `tDepth`) + volumetric golden-hour god-rays (18-step radial sky-mask march toward projected sun UV) + 1-pass separable blur |
| **Pass 3** | `rtBloomA` / `rtBloomB` (`HalfFloatType`) | 25% | HDR highlight threshold + 2-octave separable Gaussian bloom |
| **Pass 4** | Screen (`null`) | 100% | 35 mm Optical Final Pass: depth-guarded 8-tap Vogel bokeh DoF (dynamically shifting from subject lock to panoramic landscape focus) + subtle radial shutter speed blur + SSAO/god-rays/bloom composite + physical **AgX tone mapping** + subtle lens corona, vignette, and film grain |

---

## 3. Critical WebGL2 Gotchas & Hard-Won Fixes

### A. WebGL2 `DepthTexture` + MSAA Framebuffer Crash
Never combine `samples > 0` with `depthTexture` on a `THREE.WebGLRenderTarget`—WebGL2 rejects mixed-sample depth attachments with `FRAMEBUFFER_INCOMPLETE_MULTISAMPLE`.
```js
const rt = new THREE.WebGLRenderTarget(w, h, {
  type: THREE.HalfFloatType,
  samples: 0, // REQUIRED when attaching a DepthTexture!
  minFilter: THREE.LinearFilter,
  magFilter: THREE.LinearFilter,
});
rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
rt.depthTexture.format = THREE.DepthFormat;
rt.depthTexture.minFilter = THREE.NearestFilter;
rt.depthTexture.magFilter = THREE.NearestFilter;
```

### B. Linear HDR vs. sRGB Albedo Washout in Custom `ShaderMaterial`
Three.js `MeshStandardMaterial` automatically linearizes sRGB textures/colors (`pow(c, 2.2)`), whereas a custom `THREE.ShaderMaterial` writes raw linear HDR radiance straight into `rtScene` before AgX tone mapping.
- **Bug:** Putting sRGB-scale numbers (`0.55–0.75`) in a custom terrain/mountain shader makes sunlit hills look pale chalky grey/white next to `MeshStandardMaterial` buildings.
- **Fix:** Keep natural reflectance albedos in true physical linear space:
  - Deep coastal scrub / foliage: `(0.020, 0.048, 0.015)` to `(0.050, 0.076, 0.024)`
  - Wet dark coastal basalt: `(0.022, 0.024, 0.026)`
  - Terracotta / ochre rock: `(0.15, 0.095, 0.056)`
  - Sunlit limestone: `(0.23, 0.18, 0.13)`

### C. World-Space 3D Procedural Terrain (`M_MOUNT` Port)
Never rely on stretched planar UV textures for mountains or cliffs. Use a world-space fragment shader computing:
- Multi-scale 3D FBM strata + ridged crags + vertical/diagonal fracture cracks at `P = vWorldPos`.
- **4-tap clamped analytical micro-bump** (`eps` scaled smoothly with camera distance to prevent distant shimmer, gradient norm clamped like `rt.metal` so normals never invert).
- **Slope & altitude biome masks** (`Ng.y` + ledge strata + noise clumps) separating exposed stratified rock cliffs from dark green scrub/macchia and wet shoreline basalt.
- **Grounded hillside architecture:** Evaluate the exact terrain height function `evalHillY(x, z)` at all four building footprint corners (`minCornerY`), nudge cliff-edge structures uphill onto flatter terraces, and add a matching stone foundation plinth down to `minCornerY - 4.0` so no building ever floats or clips into a V-gully.

### D. Alpha-Cutout Backlit Botanical Foliage
Never use faceted `DodecahedronGeometry` / `IcosahedronGeometry` blobs for trees or vines.
- Paint 256×256 procedural **botanical leaf-sprig cards** onto an offscreen `<canvas>` (branching woody twigs + 25–45 individual pointed leaves/needles/petals with midrib highlights and golden rim variation).
- Apply `alphaTest: 0.42`, `side: THREE.DoubleSide`, subtle warm backlit emissive (`0.06–0.09`), and scatter 24–60 randomly tilted cards across sculpted trunks/boughs or draped pergolas.

### E. Static Server ES Module Caching
`python3 -m http.server` does not send `Cache-Control: no-store`. Chromium aggressively caches ES module imports across edits—causing `does not provide an export named ...` or stale shaders.
- **Fix:** Append a consistent version query (`./shaders.js?v=N`) to modified modules and `index.html`, keeping shared singleton modules (`path.js`, `textures.js`) at identical query strings across all importers.

### F. Isolated Deterministic RNG Streams
Always seed world-building subsystems with separate deterministic PRNGs (`mulberry32(seed)`): keep hero path/props/traffic on one stream and background village/foliage/boats on separate streams so adding or adjusting background dressing never shifts hero collisions or choreography.

---

## 4. Character & Procedural PBR Realism Standards

- **Procedural PBR Triplets (`textures.js`):** Generate synchronized `map` (`SRGBColorSpace`), `bumpMap` (linear), and `roughnessMap` (linear) canvases (`512×512`) for cobbles, ashlar stone, weathered plaster with exposed brick patches & salt-damp bases, wood planks, sailcloth, denim twill, woven overshirts, pebbled leather, skin micro-pores, and anisotropic hair strands.
- **Fabric & Skin Shading:** Use `MeshPhysicalMaterial` (`sheen`, `sheenRoughness`, `sheenColor`) on garments and subtle subsurface warmth on skin so golden-hour backlighting wraps naturally around shoulders, sleeves, and hair.
- **Anatomical Rigging & IK:** Sculpt non-axisymmetric torsos (sloped trapezius shoulders, spine hollow, back yoke, articulated cuffs/hands, flush pockets) and solve **analytical 2-bone foot-locked IK** for knees/ankles so feet stay planted on moving boards, stairs, or ground pivots with zero sliding.
- **Speed-Driven Secondary Motion:** Drive watertight hem flutter, hair sway, laundry ripples, hanging awning waves, and boat roll smoothly from timeline velocity and phase—never frozen rigid meshes.

---

## 5. Text-Free Visual Inspection & Zero-Install WebM Video Capture

### Deterministic Browser Frame Inspection (Zero On-Screen UI)
Support URL parameters so you (or a browser subagent) can capture exact moments at `1280×720` without rendering a single character of text on screen:
- `?t=<seconds>&paused=1` — jump directly to any beat and freeze cleanly for visual inspection.
- `?closeup=1` / `?closeup=2` — inspect hero character/props up close from rear/profile angles.
- Keep `document.body.innerText` strictly empty (`0` characters) during normal playback.

### Built-In Real-Time WebM + Procedural Audio Export (`MediaRecorder`)
Eliminate `ffmpeg` dependencies by tapping both the WebGL canvas and the Web Audio API master bus directly:
1. In `audio.js`, attach a `MediaStreamAudioDestinationNode` in parallel with `ctx.destination` (`master.connect(recDest)`) and expose `getCaptureStream()` + `resetForShot()`.
2. In `main.js`, wire a silent hotkey (e.g., **`V`**) and URL trigger (`?record=1`, optional `?recordSec=N`):
   - Combine `renderer.domElement.captureStream(60)` video tracks with `audio.getCaptureStream()` audio tracks into a single `MediaStream`.
   - Select the best supported codec (`video/webm;codecs=vp9,opus` → `vp8,opus` → `vp9` → `video/webm`) at cinema bitrate (`14 Mbps` video, `192 kbps` audio).
   - Reset `simTime = 0`, play at real-time wall-clock pace (zero slow motion, exact A/V sync), show progress **exclusively in `document.title`** (`● REC 0:12 / 1:18`), and automatically stop + trigger a `.webm` download when `simTime >= DURATION` (or when `V` is pressed again early).

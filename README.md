# The World Inside the Glass

An interactive, photorealistic Three.js & custom GLSL WebGL2 3D experience: an intricate miniature medieval mountain civilization enclosed inside a transparent optical glass sphere, resting on a handcrafted turned walnut pedestal inside a warm antique scholar's study.

Zero build step and zero external runtime CDN dependencies — Three.js `0.170.0` and required addons are vendored locally under `vendor/three/`.

## Highlights

- **Optical Glass Sphere (`R = 3.0`, 128×128):** Live off-screen HDR transmission pre-pass with screen-space refraction, subtle edge chromatic aberration, Schlick Fresnel reflections, surface micro-imperfections, and dynamic GGX specular highlights from both sunlight and the desk lamp. Fades gracefully when zooming inside the orb.
- **Miniature Medieval Civilization:** Procedural mountain heightfield (`evalTerrainY`), geological strata cutaway bowl, Highspire Cathedral & Citadel (twin spires, flying buttresses, glowing stained-glass rose window), Plaza Clock Tower (4 illuminated Roman-numeral faces with animated brass hands), Eastern Watchtower Keep (fluttering crimson banner), Cascade Watermill (rotating spoked timber wheel), Harbor Lantern Shrine, 22 varied timber-framed/stone cottages & manors, 6 smooth extruded arched stone/timber bridges, carved stone aqueduct culvert, 3 animated multi-layer waterfalls + rock-rimmed pools, central harbor lake with sculpted rowboats, and `InstancedMesh` alpha-cutout botanical foliage.
- **Custom GLSL Shaders & PBR Materials:** World-space 3D mountain terrain shader with analytical micro-bump and slope/elevation biomes, animated lake & waterfall flow shaders, `onBeforeCompile` procedural walnut/oak wood grain, inner atmospheric scattering halo, dynamic window sky dome, drifting study dust, and synchronized Canvas2D PBR triplets (`map`, `bumpMap`, `roughnessMap`) plus hand-drawn notebook sketches.
- **Antique Study Environment:** Turned walnut pedestal with brass inlays & velvet cushion, beveled walnut desk, articulated dark-brass dome desk lamp (`SpotLight` + glowing bulb), stacked leather books, open sketch notebook (`Orbis Vitreus — Plate IV`), ceramic coffee cup & saucer with soft steam, glass inkwell & feather quill, brass magnifying glass, wax-sealed parchment maps, brass compass, arched mullioned windows, velvet curtains, and 400+ instanced bookshelf volumes.
- **Interactive Camera & Lighting Controls:**
  - **Orbital mode** (`OrbitControls`, damping `0.06`, 360° orbit, touch pinch/pan/rotate, desk clamp, zoom inside the sphere) + **Free Exploration** (`PointerLockControls`, `WASD`, `Shift` sprint, `Esc` exit, collision boundaries).
  - **7 smooth-interpolated camera presets** + Raycaster landmark inspection & double-click focus.
  - **Spherical sunlight positioning** (`Azimuth 0°–360°`, `Elevation 5°–85°`), Planckian color temperature (`2000K–7500K`), intensity (`0–5`), ambient hemisphere (`0–2`), shadow softness, and independent toggles for Sunlight, Desk Lamp, and Dust.
  - **Quality profiles** (`Performance`, `Balanced (Fast)`, `Ultra (Max)`) with live FPS readout and on-demand shadow baking.
- **Built-in 1080p / 2K 60fps Feature Tour Exporter:** `FeatureTour.js` drives a deterministic 68-second tour across all controls with a crisp scaled vector HUD overlay and hardware-accelerated `MediaRecorder` / WebCodecs export.

## Running Locally

```bash
npm start
# or
python3 -m http.server 8765
```

Then open `http://localhost:8765/` in a modern WebGL2 browser.

## URL Query Parameters

- `?preset=default|front|left|right|elevated|closeup|wide`
- `?az=0..360` · `?el=5..85` · `?k=2000..7500` · `?int=0..5`
- `?lamp=0|1` · `?sun=0|1`
- `?quality=performance|balanced|ultra`
- `?ui=0` (collapse controls drawer on load)
- `?tour=1` (run the automated 68-second feature tour & video export)

## Project Structure

```text
index.html
package.json
vendor/three/                 # Vendored Three.js 0.170.0 + addons
js/
  main.js
  utils/random.js
  modules/
    SceneManager.js
    CameraController.js
    LightingController.js
    GlassSphere.js
    MiniatureWorld.js
    TerrainGenerator.js
    ArchitectureGenerator.js
    WaterSystem.js
    StudyEnvironment.js
    MaterialLibrary.js
    ShaderLibrary.js
    PostProcessing.js
    InteractionManager.js
    UIController.js
    FeatureTour.js
skills/
  procedural-cinema/          # Custom agent skill used to guide the build (Mode B WebGL2 + Mode A Metal)
  custom-light-shaders/       # Custom skill documenting GLSL lighting, glass optics, Kelvin rig & pitfalls
```

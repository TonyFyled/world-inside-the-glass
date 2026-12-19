---
name: custom-light-shaders
description: >-
  Build photorealistic, real-time Three.js / WebGL2 custom GLSL lighting and
  optical shaders driven by a centralized interactive lighting controller.
  Covers live off-screen refraction glass (Fresnel, subtle chromatic aberration,
  GGX specular glints), world-space 3D terrain lighting (clamped analytical
  micro-bump, GGX, crevice AO, warm bounce, haze), animated water/waterfalls,
  onBeforeCompile procedural wood, Mie atmosphere, dynamic Kelvin sky domes,
  lit dust particles, on-demand shadow baking, and HalfFloat-safe
  EffectComposer grading. Use whenever the user asks for custom GLSL lighting
  shaders, realistic glass/water/terrain shaders, interactive sun azimuth/elevation/Kelvin
  controls, or photorealistic WebGL2 look-development.
---

# Custom Light Shaders (Real-Time Three.js / WebGL2)

Create physically grounded, dynamically lit GLSL shaders synchronized to a single centralized `LightingController`, while avoiding common WebGL2 `HalfFloat`, `SSAOPass`, and performance traps.

## Architecture (Separate Concerns Cleanly)

1. **`LightingController`** — single source of truth for sun position (spherical `azimuthDeg` `0–360°`, `elevationDeg` `5–85°`), intensity, blackbody color temperature (`kelvin` `2000K–7500K`), hemisphere ambient, shadow softness, and independent practical toggles (e.g., desk lamp, dust). Broadcasts one uniform payload via `onChange()` to **every** custom shader simultaneously.
2. **`ShaderLibrary`** — reusable factory functions returning `THREE.ShaderMaterial` (or patching `MeshStandardMaterial` via `onBeforeCompile`) consuming that exact uniform contract:
   - `uSunDir`, `uSunColor`, `uSunIntensity`
   - `uAmbientSky`, `uAmbientGround`, `uAmbientIntensity`
   - `uLampPos`, `uLampColor`, `uLampEnabled` (optional practical light)
   - `uElevationDeg`, `uTime`
3. **`GlassSphere` / Transmissive Shell** — renders the scene *once* into an off-screen `HalfFloatType` `transmissionRT` (with `renderer.shadowMap.autoUpdate = false` so shadows don't bake twice!) before drawing the optical glass shell.
4. **`PostProcessing`** — linear HDR `EffectComposer` (`RenderPass` → glass/billboard-masked half-res `SSAOPass` → half-res `UnrealBloomPass` → `SMAAPass` → depth-reusing Vogel DoF + split-tone `CinematicFinishShader` → single `OutputPass` applying `ACESFilmicToneMapping` + `SRGBColorSpace`).

## Implementation Workflow

1. **Wire `LightingController` first** (spherical coordinates + Tanner-Helland Kelvin→RGB + `onChange` subscriber list). See [lighting-and-pitfalls.md](./references/lighting-and-pitfalls.md).
2. **Build shader factories from [shader-recipes.md](./references/shader-recipes.md):**
   - Keep custom `ShaderMaterial` albedos in **true physical linear HDR space** (never raw sRGB `0.55–0.75` floats, which look chalky next to `MeshStandardMaterial`).
   - Use **`onBeforeCompile`** for solid PBR surfaces (like wood or stone) that still need native Three.js soft shadow maps and `PMREMGenerator` reflections.
   - Use **`ShaderMaterial`** for optics (transmission glass), world-space 3D terrain, animated water/waterfalls, sky domes, Mie scattering halos, and lit dust motes.
3. **Bake shadows on demand** (`renderer.shadowMap.autoUpdate = false`; set `needsUpdate = true` only on init and inside `LightingController`'s `onChange` listener) so multi-pass transmission/post-processing never re-renders shadow maps twice per frame.
4. **Harden every shader against `HalfFloat` NaNs** (details in [lighting-and-pitfalls.md](./references/lighting-and-pitfalls.md)):
   - Clamp every `pow(base, exp)` input: `pow(max(base, 0.0), exp)` and `pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 5.0)`.
   - Guard `cross()`/`normalize()` against zero-length vectors, cap shader output (`clamp(col, 0.0, 12.0)`), and add a final NaN guard before `OutputPass`.
5. **Mask transparent objects during depth-override passes:** Hide glass shells, `Points` dust/splash droplets, `Sprite` mist/steam/smoke, and additive atmosphere halos during `SSAOPass` / depth passes so they never stamp dark occlusion rectangles.
6. **Budget procedural 3D noise:** Use 2-octave `fbm3_2` inside 4-tap finite-difference micro-bump loops (avoid 4-octave `fbm3` × 4 taps = excessive GPU hash cost per pixel).

## Verification Checklist

- **Sun rotation test:** Sweep `azimuthDeg` (`0° → 360°`) and `elevationDeg` (`5° → 85°`) and confirm shadows, terrain shading, water glints, glass specular highlights, and sky dome ALL move coherently together.
- **Kelvin & toggle test:** Test `2000K` vs `7500K`, and toggle sunlight off independently of practical lamps to confirm emissives/lamps still read warmly.
- **Close-up NaN / bloom check:** Zoom close onto specular hotspots and glass center to confirm zero black square bloom blowouts or hazy glare blobs.
- **Transparent billboard check:** Orbit behind steam, smoke, mist, and glass against bright lit surfaces to confirm zero rectangular SSAO cutouts.
- **Syntax & console check:** Run `node --check` on every ES module and confirm `0` WebGL/GLSL console errors in the browser.

## Reference Index

- **[shader-recipes.md](./references/shader-recipes.md)** — Reusable GLSL patterns for optical glass, 3D terrain GGX + micro-bump, animated lake/waterfalls, `onBeforeCompile` wood, atmosphere/sky/dust, and combined Vogel DoF + split-tone grading.
- **[lighting-and-pitfalls.md](./references/lighting-and-pitfalls.md)** — `LightingController` math (spherical coords + Tanner-Helland Kelvin→RGB), performance budgets (`Balanced` vs `Ultra`), and concrete visual bugs & fixes caught in production.

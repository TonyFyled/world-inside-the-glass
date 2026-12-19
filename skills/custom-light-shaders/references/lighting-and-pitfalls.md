# LightingController Math, Performance & Real-World Pitfalls

## 1. Centralized `LightingController`

### Spherical Sunlight Coordinates
Convert UI sliders (`azimuthDeg`: `0–360°`, `elevationDeg`: `5–85°`) into a real light position around `targetCenter` at distance `R`:

```js
const az = THREE.MathUtils.degToRad(azimuthDeg);
const el = THREE.MathUtils.degToRad(elevationDeg);
const x = R * Math.cos(el) * Math.sin(az);
const y = R * Math.sin(el);
const z = R * Math.cos(el) * Math.cos(az);
sunLight.position.set(targetCenter.x + x, targetCenter.y + y, targetCenter.z + z);
sunLight.target.position.copy(targetCenter);
sunLight.target.updateMatrixWorld();
sunDir.set(x, y, z).normalize();
```

### Blackbody Kelvin → RGB (`2000K–7500K`, Tanner-Helland)
Never pass raw Kelvin ratios as linear RGB. Convert perceptually first:

```js
export function kelvinToColor(kelvin) {
  const k = Math.min(12000, Math.max(1500, kelvin)) / 100;
  const r = k <= 66 ? 255 : 329.698727446 * Math.pow(k - 60, -0.1332047592);
  const g = k <= 66
    ? 99.4708025861 * Math.log(k) - 161.1195681661
    : 288.1221695283 * Math.pow(k - 60, -0.0755148492);
  const b = k >= 66 ? 255 : (k <= 19 ? 0 : 138.5177312231 * Math.log(k - 10) - 305.0447927307);
  return new THREE.Color(
    THREE.MathUtils.clamp(r / 255, 0, 1),
    THREE.MathUtils.clamp(g / 255, 0, 1),
    THREE.MathUtils.clamp(b / 255, 0, 1)
  );
}
```

### On-Demand Shadow Baking
With multiple `renderer.render()` calls per frame (`transmissionRT` pre-pass + `EffectComposer` `RenderPass`), leaving `shadowMap.autoUpdate = true` re-renders every shadow map **twice per frame**.

```js
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true; // initial bake

// Inside LightingController onChange subscriber:
renderer.shadowMap.needsUpdate = true;
```

`transmissionRT` consumes `needsUpdate` once on the frame the slider moves, and `RenderPass` immediately reuses the fresh shadow map at zero extra cost.

---

## 2. Production Quality Profiles

| Profile | DPR Cap | Transmission Scale | SSAO | Bloom | SMAA | DoF |
| :--- | :---: | :---: | :--- | :---: | :---: | :---: |
| `performance` | `1.0` | `0.68×` | Off | Half-res | Off | Off |
| `balanced` (default) | `1.5` | `0.72×` | Half-res, `12` samples | Half-res | On | 8-tap depth-reusing |
| `ultra` | `2.0` | `1.0×` | Full-res, `12` samples | Half-res | On | 8-tap depth-reusing |

*(Avoid dropping `transScale` below `~0.65` at DPR `1.0` when viewing miniature geometry inside a refracting sphere, or fine roofs/windows become noticeably blocky.)*

---

## 3. Hard-Won Visual Bugs & Exact Fixes

1. **Giant solid black rectangle in close-up (`UnrealBloomPass` NaN explosion):**
   - *Cause:* Floating-point precision can push `1.0 - max(dot(N, V), 0.0)` slightly below `0` (`-1e-6`). Passing a negative base into `pow(..., nonInteger)` produces `NaN`, and `UnrealBloomPass`'s mipmap Gaussian blur spreads a single `NaN` pixel into a massive sharp-edged black box.
   - *Fix:* Wrap every `pow(1.0 - dot, p)` in `clamp(..., 0.0, 1.0)` (and `max(..., 0.0)` for all other `pow` calls), clamp transmitted HDR samples to `[0.0, 12.0]`, and sanitize `col` right before `OutputPass`.
2. **Dark rectangular cutouts behind coffee steam / smoke / mist / glass:**
   - *Cause:* `SSAOPass` and `BokehPass` use `scene.overrideMaterial`, which renders transparent `Sprite`, `Points`, and glass shell meshes as **solid opaque rectangles** into the depth/normal buffer.
   - *Fix:* Wrap `ssaoPass.render` to temporarily set `.visible = false` on **every** glass shell, `Sprite` (steam/smoke/mist), `Points` (dust/splash), and additive atmosphere halo, restoring visibility immediately after.
3. **Culled outer body on `LatheGeometry` pedestals & dome lampshades:**
   - *Cause:* Three.js `LatheGeometry` computes outward normals as `(dy, -dr)`. Winding profile points top-to-bottom flips normals inward so `FrontSide` culls the outer polished wood or brass shell and leaves only interior emissive linings/floating trim rings visible.
   - *Fix:* Always wind outer lathe profiles **bottom-to-top** (outer skirt → rim → inner cavity) and verify normals mathematically.
4. **Milky white glare blob washing out hero details behind glass:**
   - *Cause:* Broad GGX secondary specular lobes (`roughness > 0.12`) plus low bloom thresholds (`~1.0`) scatter hazy glow directly across the orb center.
   - *Fix:* Tighten primary glass GGX roughness (`~0.026`), clamp peak glint, and raise `UnrealBloomPass` threshold (`~1.48`) with restrained strength (`~0.14`).
5. **Chalky grey-white custom terrain next to PBR buildings:**
   - *Cause:* Using sRGB-scale albedo numbers (`0.55–0.75`) inside raw `ShaderMaterial` output instead of linear HDR values.
   - *Fix:* Author terrain/rock albedos in true linear range (`0.02–0.16`).
6. **Jagged polygonal lake shoreline:**
   - *Cause:* Hard alpha cutoffs where a flat water mesh intersects undulating terrain triangles.
   - *Fix:* Pass per-vertex `aDepth` and multiply final alpha by `smoothstep(0.0, 0.042, vDepth)`.
7. **Slow frame rate on terrain & wood shaders:**
   - *Cause:* Calling 4-octave `fbm3` inside 4-tap finite-difference bump loops runs `32–44` 3D noises per pixel.
   - *Fix:* Drop micro-bump noise to 2-octave `fbm3_2` + 1 grit `vnoise3`, reuse noise for roughness variation, and trim wood/water FBM to 3 octaves.

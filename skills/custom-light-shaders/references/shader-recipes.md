# GLSL Shader Recipes (Three.js / WebGL2)

All recipes write **linear HDR radiance** and assume `OutputPass` runs `ACESFilmicToneMapping` + `SRGBColorSpace` **once** at the end of `EffectComposer`.

---

## 1. Shared Noise & GGX Helpers

Keep 3D noise octaves lean inside fragment shaders — especially inside finite-difference bump taps:

```glsl
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
        mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
        mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

// 2-octave fast FBM for micro-bump taps
float fbm3_2(vec3 p) {
  float s = 0.5 * vnoise3(p);
  p = p * 2.09 + vec3(17.1, 31.7, 11.3);
  s += 0.25 * vnoise3(p);
  return s * 1.333333;
}

float distributionGGX(float NdotH, float rough) {
  float a = max(rough * rough, 0.002);
  float a2 = a * a;
  float d = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
  return a2 / max(3.14159265 * d * d, 0.0001);
}
```

---

## 2. Optical Transmission Glass Shader

Capture the scene (with the glass mesh hidden) into a `HalfFloatType` `WebGLRenderTarget` (`LinearFilter`) right before rendering the sphere. Always pass **full drawing-buffer dimensions** into `uResolution` even when `transmissionRT` is scaled down (e.g., `0.72×` in Balanced mode) so `gl_FragCoord.xy / uResolution` stays aligned.

Key fragment mechanics:
- **Clamped Schlick Fresnel** (`IOR = 1.45–1.52`):
  ```glsl
  float f0 = pow((uIOR - 1.0) / (uIOR + 1.0), 2.0);
  float fresnel = f0 + (1.0 - f0) * pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0);
  ```
- **Edge-weighted refraction + subtle chromatic aberration** (keep center crystal clear so interior details stay razor sharp):
  ```glsl
  vec3 rightRaw = cross(V, vec3(0.0, 1.0, 0.0001));
  vec3 rightAxis = length(rightRaw) > 0.0001 ? normalize(rightRaw) : vec3(1.0, 0.0, 0.0);
  vec3 upAxis = normalize(cross(rightAxis, V));
  vec2 refractDir = vec2(dot(N, rightAxis), dot(N, upAxis));
  float edgeFactor = smoothstep(0.36, 0.99, 1.0 - rawNdotV);
  vec2 offset = refractDir * (0.003 + edgeFactor * 0.020) * ((uIOR - 1.0) / 0.48);
  float ca = 0.0004 + edgeFactor * 0.0038;
  vec3 transmitted = vec3(
    texture2D(tTransmission, clamp(screenUv + offset * (1.0 - ca * 14.0), 0.002, 0.998)).r,
    texture2D(tTransmission, clamp(screenUv + offset, 0.002, 0.998)).g,
    texture2D(tTransmission, clamp(screenUv + offset * (1.0 + ca * 14.0), 0.002, 0.998)).b
  );
  ```
- **Tight GGX highlights only** — avoid broad specular lobes over the center of the orb (use roughness `~0.026`, `min(specSharp, 2.0)`) and raise bloom threshold (`~1.48`) so specular glints stay razor crisp instead of forming hazy white blobs.
- **Inside-orb zoom fade:** Smoothly fade `uOpacity` down when `cameraDistanceToCenter < radius + 0.42` so users can inspect interiors unobstructed.
- **Dust optimization:** Skip `vnoise3` surface-dust lookup whenever `dustLit <= 0.01`.

---

## 3. World-Space 3D Terrain Lighting Shader

- Compute a **distance-clamped 4-tap analytical micro-bump** using fast `fbm3_2` + high-freq `vnoise3` grit:
  ```glsl
  float eps = clamp(0.012 + dist * 0.002, 0.012, 0.055);
  float h0 = rockField(P);
  vec3 grad = vec3(
    rockField(P + vec3(eps, 0, 0)) - h0,
    rockField(P + vec3(0, eps, 0)) - h0,
    rockField(P + vec3(0, 0, eps)) - h0
  ) / eps;
  float gLen = length(grad);
  if (gLen > 1.8) grad *= 1.8 / gLen;
  vec3 N = normalize(Ng - (grad - Ng * dot(grad, Ng)) * mix(0.11, 0.34, rockWeight));
  ```
- **Physical linear HDR albedo targets** (match `MeshStandardMaterial` brightness):
  - Lush grass / moss: `(0.034, 0.078, 0.030)` to `(0.108, 0.125, 0.042)`
  - Dark granite: `(0.048, 0.049, 0.052)`
  - Warm sandstone: `(0.118, 0.082, 0.054)`
  - High limestone peak: `(0.155, 0.140, 0.122)`
- **Layer lighting terms:**
  1. Wrap diffuse + soft directional valley self-shadow + wet-band GGX micro-specular (`uSunDir`, `uSunColor`, `uSunIntensity`).
  2. Hemisphere ambient (`mix(uAmbientGround, uAmbientSky, Ng.y * 0.5 + 0.5)`) multiplied by crevice AO (`vAO * microAO`).
  3. Subtle warm underside bounce light + exponential distance village glow bounce.
  4. Practical spot/point lamp pool (`1.0 / (1.0 + 0.055 * d * d)`).
  5. Gentle internal depth haze separating distant ridges from foreground architecture.

---

## 4. Animated Lake Water & Curved Waterfall Shaders

- **Lake water:**
  - Store real `aDepth = max(0.0, lakeY - evalTerrainY(x, z))` on a fine grid.
  - Perturb normals from scrolling dual-octave FBM + concentric plunge-pool sine ripples (`sin(d * 38.0 - t * 6.5) * exp(-d * 3.4)`).
  - Blend shallow jade → deep slate using `depthT`, add animated caustic mottling on shallows, sky/warm-harbor Fresnel reflection, dynamic GGX sun & lamp glints, and **alpha-feather right at shore** (`smoothstep(0.0, 0.042, vDepth)`) to eliminate jagged polygonal shorelines.
- **Waterfalls:**
  - Layer a fast opaque-ish core ribbon behind a slightly offset feathered outer mist veil (`depthWrite: false`, `side: THREE.DoubleSide`).
  - Scroll two FBM sheets downward with turbulent UV distortion, thickening white aerated foam near the top lip and bottom plunge.

---

## 5. `onBeforeCompile` Procedural Wood (Retains Real Shadows & IBL)

Use `material.onBeforeCompile` on `THREE.MeshStandardMaterial` instead of a full `ShaderMaterial` whenever surfaces need native Three.js soft shadow maps and `PMREMGenerator` reflections:
- Inject `varying vec3 vWoodLocalPos;` inside `#include <begin_vertex>`.
- In `#include <color_fragment>`, drive concentric rings with `length(vec2(wp.x, wp.z))` for turned lathe pedestals (`radial = true`), or plank-ID-offset straight X-running grain with seam darkening for desktops and paneling.
- In `#include <roughnessmap_fragment>`, modulate roughness cheaply with one `wNoise` tap (reuse noise rather than running extra `fbm` octaves).

---

## 6. Atmosphere, Window Sky Dome & Lit Dust

- **Inner Mie halo (`BackSide`, `AdditiveBlending`):** `pow(clamp(1.0 - max(dot(-N, V), 0.0), 0.0, 1.0), 3.2)` edge rim + `pow(max(dot(-V, normalize(uSunDir)), 0.0), 4.0)` forward scattering.
- **Dynamic sky dome (`BackSide`):** Shift horizon/zenith blend using `uElevationDeg`, tint horizon with `uSunColor`, add soft FBM cloud layer and crisp sun disc aligned with `uSunDir`.
- **Drifting dust (`Points`, `AdditiveBlending`):** Displace gently with `sin/cos(uTime + aPhase)` in the vertex shader, twinkle in fragment shader scaled by `uSunColor` and `uSunIntensity`, and fade near the camera (`smoothstep(1.5, 4.5, vDepth)`).

---

## 7. Combined Depth-Reusing Vogel DoF + Cinematic Finish

Eliminate `BokehPass`'s redundant full-scene depth render pass by reusing `SSAOPass`'s existing `normalRenderTarget.depthTexture` directly in the final pass:

```glsl
float linearizeDepth(float d) {
  float viewZ = (uCameraNear * uCameraFar) / ((uCameraFar - uCameraNear) * d - uCameraFar);
  return -viewZ;
}
```

- Run a lightweight **8-tap Vogel disc** blur scaled by circle-of-confusion (`abs(sceneDist - uFocusDist)`), depth-guarded so sharp foreground silhouettes don't bleed into background blur.
- Apply NaN/range sanitization (`clamp(col, 0.0, 12.0)` + `if (!(col.r >= 0.0)) col.r = 0.0;`), subtle split-tone warm-highlight / cool-shadow tint, radial vignette, and ultra-fine animated film grain (`~0.016`).
- Follow with `OutputPass` once (never double-tonemap or double-encode sRGB).

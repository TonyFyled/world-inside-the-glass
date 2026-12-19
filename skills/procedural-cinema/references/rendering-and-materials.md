# Rendering, Materials, Sky & Water Customization

## Built-In Material Table (`src/rt.metal` & `gen/lib.py`)

Every static or dynamic instance selects a material ID (`MAT[...]`), a per-instance `seed`, four
`params = (p0, p1, p2, p3)`, and optional vertex color channels `vc = (r, g, b, a)` + `uv`.

| ID | Name | `params` Meaning | Vertex Color `vc` / `uv` Meaning |
| :-: | :--- | :--- | :--- |
| `0` | `STONE` | `(old, wet, bright_tone, 0)` — limestone/marble with strata, veining, moss/lichen, 4-tap micro-bump | `vc.r` = chipped/broken face mask; `vc.g` = moss cavity boost |
| `1` | `GOLD` | Same as `STONE` (`old`, `wet`) — weathered gold leaf revealing stone underneath | `vc.r` = wear/chip mask |
| `2` | `QUARRY` | Unused (world-space) — blends cut quarry benches with fractured natural cliff + flat-ledge grass | `vc.r` = `1.0` cut bench / `0.0` natural rock; `vc.g` = vegetation bias |
| `3` | `MOUNT` | Unused (world-space) — altitude/slope biomes: dark forest, alpine grass, rock gullies, snowline | Automatic from `P.z` and `N.z` |
| `4` | `BED` | Unused — sandy/pebbled underwater lakebed | World-space noise |
| `5` | `SILK` | `(r, g, b, mode)` — translucent backlit silk with fine weave & ripple normal | `vc.b` = gold border/trim mask; `uv` = weave coords |
| `6` | `CLOTH` | `(r, g, b, translucency)` — matte woven fabric with Fresnel fuzz sheen & micro-weave | `vc.g` = interior/cavity darkening; `vc.b` = trim/belt darkening |
| `7` | `WOOD` | `(tint_r, tint_g, tint_b, plank_seams)` — anisotropic wood grain with optional horizontal plank grooves | Local `Pl` drives grain |
| `8` | `LEAF` | `(r, g, b, 0)` — backlit translucent foliage | `vc.r` = hue variation; `vc.g` = inner-canopy AO (`0` dark core, `1` sunlit tip) |
| `9` | `BIRD` | Unused — feather albedo + translucent wing tips | `vc.r` = dark wingtip; `vc.g` = translucency; `vc.b` = beak/accent orange |
| `10` | `DROP` | `(opacity, 0, 0, 0)` — fast refractive/reflective water droplet (handled in `radiance`) | — |
| `11` | `FALL` | `(height_m, width_m, speed, 0)` — animated falling waterfall sheet with stochastic alpha | `uv.x` = across width; `uv.y` = top (`0`) to bottom (`1`) |
| `12` | `PAVE` | `(old, wet, 0, 0)` — worn paving slabs with world-space moss & lichen in crevices | `vc.r` = chipped edge; `vc.g` = joint moss mask |
| `13` | `MATTE` | `(r, g, b, roughness)` — clean diffuse/rough dielectric | — |
| `14` | `BRONZE` | Unused — patinated antique bronze transitioning from metallic gold-brown to verdigris | Local `Pl` drives patina |
| `15` | `FLUFF` | Unused — warm strongly backlit floating seeds/motes/dust | — |
| `16` | `LAMP` | `(r, g, b, emission_strength)` — emissive beacon/flame/neon (e.g. `(1.0, 0.5, 0.18, 30.0)`) | — |
| `17` | `GRASS` | `(r, g, b, flower_color_id)` — grass blades with optional flowers (`vc.b > 0.5`: `0` white, `1` red, `2` yellow) | `vc.r` = dry-tip variation; `uv.y` = base-to-tip height; `vc.b` = petal mask |
| `18` | `SOIL` | Unused — mossy dark earth | World-space noise |
| `19` | `METAL` | `(f0_r, f0_g, f0_b, roughness)` — general PBR conductor (steel, chrome, brushed brass, copper) | Micro-normal bump |
| `20` | `GLASS` | `(tint_r, tint_g, tint_b, ior)` — smooth dielectric refraction & reflection (default `ior=1.50`) | Handled directly in `radiance()` |
| `21` | `CUSTOM` | `(r, g, b, roughness)` — starter hook for custom scene materials | Add cases `21+` in `src/rt.metal` |

## Adding Custom Procedural Materials

1. Add a new enum entry in `src/rt.metal` (e.g. `M_ICE=22`, `M_LAVA=23`, `M_PLASTER=24`) and add
   the matching integer to `MAT` in `gen/lib.py`.
2. Add a `case M_ICE:` block inside `shade()` in `src/rt.metal`.
   - Use `px` (pixel footprint in meters) to gate high-frequency noise octaves and 4-tap bump
     gradients (`if (full && px < 0.08)`), preventing sub-pixel aliasing and saving GPU cycles!
   - Always clamp bump gradient length (`min(1.0, 1.6 / max(length(gr), 1e-4))`) so normals never
     flip past the horizon.
   - Keep albedos physically plausible (`0.03` dark charcoal to `0.85` fresh snow — never `1.0`).
3. Recompile in ~1 second: `./build.sh`.

## Tuning Atmosphere, Fog, Sky & Water

### Sky (`src/sky.metal` & `config/project.json`)
- **Golden hour / dramatic backlit:** `sun_el = 6.0` to `12.0`, `turbidity = 1.0` to `1.4`.
- **Crisp alpine midday:** `sun_el = 32.0` to `48.0`, `turbidity = 0.7`, `cloud_cov = 0.4`.
- **Overcast / moody:** `cloud_cov = 1.2`, `turbidity = 1.6`, or edit `CB`/`CT`/`TW[]` cloud tower
  positions in `src/sky.metal`.
- **Night / alien sky:** Adjust `BR` (Rayleigh RGB) and `GROUND`, or add a procedural starfield/nebula
  term in `k_sky` when `sun.z < 0.05`.

### Volumetric Fog & Mist (`--fog`, `--fogh`, `--mist`)
- `--fog 4.5e-5` creates crisp Mediterranean aerial perspective over kilometers; raise to `2e-4`–`8e-4`
  for dense moody valleys or foggy mornings; set `0` for outer space or crisp interiors.
- `--fogh` controls exponential fog scale height in meters (default `650`). Lower to `40`–`120` for
  low-lying valley mist.
- `--mist` enables animated low-altitude lake mist (`z < 48 m`). Set `0` if unwanted.

### Water (`--nowater`, `WA`/`WS` in `src/rt.metal`, `Waves` in `src/main.mm`)
- Pass `--nowater` (or `"water": false` in `config/project.json`) for dry terrains, interiors, or space.
- To change water color, edit `WA` (absorption `1/m`) and `WS` (turbidity scattering `1/m`) in `src/rt.metal`:
  - Clear tropical turquoise: `WA = float3(0.32, 0.045, 0.040)`, `WS = float3(0.012, 0.022, 0.028)`.
  - Deep ocean navy: `WA = float3(0.45, 0.14, 0.08)`, `WS = float3(0.008, 0.015, 0.025)`.
  - Glacial milky calcite (default): `WA = float3(0.36, 0.072, 0.066)`, `WS = float3(0.030, 0.040, 0.044)`.
- To calm or roughen wind waves, edit `rms[3]` in `struct Waves` (`src/main.mm`) and run `./build.sh`.

# Architecture & Binary ABI Contract

The renderer (`out/render`) is completely decoupled from Python scene generation through compact,
mmap-friendly binary files under `data/`. Any language or Python script that writes these files can
drive the Metal path tracer.

## Coordinate Convention

- Right-handed world space, units in **meters**.
- `+Z` is up; `z = 0` is water level (when `--nowater` is not set).
- Azimuth `0°` points along `+Y` (North); `90°` points along `+X` (East).
- Helper `pol(az, dist, z)` returns `[sin(az)*dist, cos(az)*dist, z]`.
- Helper `azel(az, el)` returns a unit direction vector.

## Binary File Schemas

### 1. `data/scene.bin`, `data/verts.bin`, `data/idx.bin`

Written by `Scene.write(part0)` in `gen/lib.py`:

- **`data/scene.bin`**:
  - Header (`32 bytes`, `<8I`): `[nMesh, nStat, nDyn, nVerts, nIdx, nDefVerts, partMeshStart, 0]`
  - `nMesh` × `MeshRec` (`32 bytes`, `<8I`): `[vOff, vCount, iOff, iCount, isDeform, defOff, 0, 0]`
  - `nStat` × `StatRec` (`96 bytes`): `m[12]` (row-major 3×4 transform), `mesh`, `mat`, `seed`, `flags`, `params[4]`, `sc[4]`
  - `nDyn` × `DynRec` (`48 bytes`): `mesh`, `mat`, `seed`, `flags`, `scale[3]`, `pad`, `params[4]`
- **`data/verts.bin`**: `nVerts` × `32 bytes`:
  - `p[3]` (`float32` position), `n[3]` (`float32` normal), `c` (`uint8[4]` normalized vertex color `vc.rgba`), `uv` (`float16[2]` texture coords).
- **`data/idx.bin`**: `nIdx` × `uint32` triangle indices (local to each mesh's `vOff`).

**Important:** Register the 4 particle meshes first via `part0 = register_particle_meshes(S)` and
pass `part0` to `S.write(part0)`.

### 2. Instance Flags & Raytracing Masks

| `flags` value | Metal Instance Mask | Behavior |
| :---: | :---: | :--- |
| `0` (default) | `1` | Normal solid object: visible to camera, specular, indirect, and casts shadows |
| `1` | `2` | Primary/specular visible only, **no shadow casting** (e.g., waterfalls, translucent curtains) |
| `2` | `4` | **Shadow-caster only**, invisible to primary camera rays (e.g., first-person camera holder casting a shadow) |
| Particle type `0,2,3` | `8` | Droplets/fluff visible to primary/spec rays, no shadow casting |

To hide a dynamic instance on a given frame, set its `z < -500.0` in `dyn/fXXXX.bin`; `main.mm` sets
its TLAS mask to `0`.

### 3. `data/camera.bin`

- `NFR × 2 × 12` `float32` (`96 bytes` per output frame):
  - `[frame, 0]` = shutter-open pose `(pos3, right3, up3, fwd3)`
  - `[frame, 1]` = shutter-close + rolling-shutter readout pose `(pos3, right3, up3, fwd3)`
- `main.mm` interpolates between `k0` and `k1` per pixel row (`readout`) and per time slice (`shutter`),
  giving authentic rolling shutter and temporal motion blur.

### 4. Per-Frame Simulation Files (`sim_fps`, default 30 Hz)

`main.mm` automatically interpolates between simulation frame `fd` and `fd + 1` across every
motion-blur slice `s` of output frame `f` (`ofps`, default 60 Hz):

- **`data/dyn/fXXXX.bin`**: `nDyn × 7` `float32` = `[px, py, pz, qw, qx, qy, qz]` (position + unit quaternion).
  - *Jump guard:* if Manhattan displacement between `fd` and `fd+1` exceeds `12 m`, `main.mm` snaps instead of smearing across the world (useful for wrap-around rivers/loops).
- **`data/def/fXXXX.bin`**: `nDefVerts × 3` `float32` = concatenated deformed world-space vertex positions in exact `deform=True` mesh registration order. Normals are recomputed once per frame; BLAS is rebuilt on slice 0 and refitted on subsequent slices.
- **`data/part/fXXXX.bin`**: `<I` (`uint32` count, max `90000`) + `count × 8` `float32` `[x, y, z, vx, vy, vz, radius, type]`.
  - `type`: `0` = elongated glassy droplet (`M_DROP`), `1` = tumbling pebble (`M_STONE`, casts shadows), `2` = drifting mote (`M_FLUFF`), `3` = spare mesh.
- **`data/puff/fXXXX.bin`**: `<I` (`uint32` count, max `256`) + `count × 8` `float32` `[x, y, z, radius, density, r, g, b]`.
  - `main.mm` interpolates matching puff slots between `fd` and `fd+1` (or reads exact 60 Hz files when `--puff60` is passed). Always use `fx_lib.PuffPool` for persistent slot IDs.
- **`data/rip/meta.bin` & `data/rip/fXXXX.bin`**:
  - `meta.bin`: `<4f` `[center_x, center_y, world_size_m, amplitude]`.
  - `fXXXX.bin`: `1024 × 1024` `float16` wave heightfield.

### 5. `data/sky.raw` & `out/*/fXXXX.hdr16`

- **`data/sky.raw`**: `[W:u32, H:u32, sunDir:f32[3], sunE:f32[3], elMin:f32, elMax:f32]` (40 bytes) + `W × H × 4` `float16` linear HDR RGBA panorama.
- **`fXXXX.hdr16`**: `[W:u32, H:u32]` (8 bytes) + `W × H × 3` `float16` linear HDR RGB denoised image.

## CLI Reference

### `out/skygen`
```zsh
./out/skygen [width=2048] [spp=2] [out=data/sky.raw] [sun_az=2.0] [sun_el=10.5] [cloud_cov=1.0] [turbidity=1.0] [shader=src/sky.metal]
```

### `out/render`
Key flags:
- `--frames F` or `--frames START:END:STEP` (output frame indices)
- `--w W --h H --spp N --slices S`
- `--fps SIM_FPS --ofps OUT_FPS --fov HFOV_DEG --shutter FRAC --readout SEC`
- `--lens APERTURE_M --focus FOCUS_DIST_M` (thin-lens depth of field)
- `--fog DENSITY --fogh SCALE_HEIGHT_M --mist MIST_DENSITY`
- `--nowater` (disable `z=0` water plane, FFT wave eval, and water-bounce lighting)
- `--puff60` (read `data/puff/fXXXX.bin` indexed by output frame instead of interpolating sim frames)
- `--pano ELEV_DEG` (360° equirectangular panorama mode for layout inspection)
- `--view AZ,EL` (override camera look direction for quick inspection shots)
- `--nodn` (disable OIDN denoising for raw noise inspection)
- `--skip` (resume interrupted renders by skipping complete `.hdr16` files)
- `--sppfile FILE --msfile FILE --deadline SEC` (adaptive deadline budget controller)
- `--shader PATH` (test an alternate Metal shader without overwriting `src/rt.metal`)

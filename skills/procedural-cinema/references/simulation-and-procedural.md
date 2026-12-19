# Procedural Worldbuilding & Simulation Recipes

Every module under `gen/` uses NumPy + Numba (`@njit(cache=True, parallel=True)`) so complex worlds
with millions of triangles build in seconds rather than hours.

## 1. Eroded Mountain Terrain (`gen/terrain_lib.py`)

Create realistic ridges by combining domain-warped `ridged()` noise, azimuthal distance profiles
(`azinterp`), droplet hydraulic erosion (`erode`), thermal talus relaxation (`thermal`), and
slope-aware smoothing (`relax_slopes`):

```python
import numpy as np
from lib import fbm, ridged, grid_pts, sstep
from terrain_lib import erode, thermal, relax_slopes, hf_mesh

n, size = 1024, 12000.0
a = np.linspace(-size/2, size/2, n)
X, Y = np.meshgrid(a, a)
w1 = fbm(grid_pts(X, Y, 1/2200., 1.7), 4, 11).reshape(X.shape) * 700
w2 = fbm(grid_pts(X, Y, 1/2200., 9.1), 4, 21).reshape(X.shape) * 700
rg = ridged(grid_pts(X + w1, Y + w2, 1/3200., 3.3), 7, 31).reshape(X.shape)
H = -20 + 1400 * sstep(400, 3500, np.hypot(X, Y)) * (0.25 + rg ** 1.3)

cell = size / (n - 1)
G = (H / cell).astype(np.float64)
for k in range(3):
    erode(G, ndrop=400000, seed=k + 1)
    thermal(G, iters=3, talus=1.30)
    G[:] = relax_slopes(G, 1.15)
H = G * cell
V, F, _, N = hf_mesh(X, Y, H, zmin=-6.0)
```
Cache eroded heightfields in `data/cache/*.npz` so subsequent scene tweaks skip erosion.

## 2. Multi-LOD Procedural Architecture & Fractured Geometry (`gen/lib.py`)

- Build 4–9 prototype variations per shape family (`cube`, `brick`, `slab`, `post`, `drum`, `wedge`,
  `rough`) at 3 LODs: `hi` (`n=60..84` subdivisions for foreground `<15 m`), `mid` (`n=20..28`),
  `lo` (`n=6..8` for distant swarms or silhouettes).
- Randomize 180° orientation flips `(1,1,1), (1,-1,-1), (-1,1,-1), (-1,-1,1)` per instance so repeated
  prototypes never look identical.
- Use `lathe(profile, seg)` for vases, columns, domes, lanterns, engines, rockets; use `tube(P, r, seg)`
  (parallel-transported, twist-free) for cables, branches, arches, pipes, ribs, and hulls.

## 3. Closed-Form Choreography & Domain-Warped Flocks

Closed-form parametric functions `f(t)` are dramatically faster and easier to iterate than stateful
rigid-body simulations:

- **Smooth arrival curve:** `tau = np.maximum(t_arrive - t, 0); f = tau * tau / (tau + k)` gives
  C¹ zero-velocity arrival at `t = t_arrive` and linear cruise speed far earlier—ideal for pieces
  assembling into buildings, bridges, portals, or sculptures.
- **Ground/water skimming:** `skim(z, floor_z, w=5.0) = 0.5*(z + floor_z + sqrt((z - floor_z)**2 + w*w))`
  smoothly keeps flying objects above water or terrain without hard clipping.
- **Starling-like murmurations:** Sample points in a unit ball `q`, then apply 4 octaves of
  time-varying sinusoidal domain warping `p = p + amp * sin(p @ M.T + phase + w * t)`. Folding of the
  mapping naturally forms dense caustic sheets and ribbons like real flocks!
- **Hero trajectories:** Define 8–12 keyframes `(t, (x, y, z))` and fit `scipy.interpolate.CubicSpline`.
  Compute tangent `v = cs(t, 1)` and lateral acceleration `ac = cs(t, 2)` for physically accurate
  banking angles: `bank = np.clip(np.arctan2(ac @ side, 14.0), -0.5, 0.5)`.

## 4. Organic Sculpting via Implicit SDF + Marching Cubes

Use `cloth_lib.sdf_capsule`, `sdf_ellipsoid`, `sdf_smin` + `skimage.measure.marching_cubes` to
sculpt creatures, statues, hands, spacecraft shells, or organic arches cleanly without seams:

```python
from skimage.measure import marching_cubes
from cloth_lib import sdf_capsule, sdf_ellipsoid, sdf_smin

h = 0.015
ax = [np.arange(lo[i], hi[i] + h, h) for i in range(3)]
G = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
D = sdf_smin(sdf_ellipsoid(G, c1, r1), sdf_capsule(G, a, b, r0, r1), k=0.05)
V, F, _, _ = marching_cubes(D, 0.0, spacing=(h, h, h))
V = V + np.array(lo)
```

## 5. XPBD Cloth & Flags (`gen/cloth_lib.py`)

- Pre-simulate cloth at `sim_fps` (30 Hz), save `(nFrames, nVerts, 3)` float32 arrays to `data/sim/*.npy`,
  and evaluate via memory-mapped linear interpolation in `eval_def(A, t)`.
- **Safe parameter ranges (prevents tangling without self-collision):**
  - Heavy cloak / robe: `mass=0.32`, `wind_speed <= 5.5 m/s`, `turb <= 1.5`, `bend=2.5e-4`, `sub=18`, `pre=90`.
  - Light silk pennant / banner: `mass=0.06–0.10`, `wind_speed <= 6.5 m/s`, `damp=0.20`, `bend=3e-5`, `sub=14`, `pre=120`.
  - Square sail (pinned top + bottom corners): `mass=0.10`, `wind_speed=5.5–6.5 m/s`, `bend=4e-5`, `pre=150`.
- Always provide an SDF collision volume `(G, origin, voxel_h)` with `thick >= 0.014` when draping over
  a figure or solid body.

## 6. Volumetric Puffs, Particles & Interactive Water Wakes (`gen/fx_lib.py`)

- **Puffs (`PuffPool`):** Register timed events `(t0, life, pos, vel, r0, r_grow, density, rgb)` and
  call `pp.bake_slots()`. Persistent slot IDs guarantee zero popping across the 256-slot GPU buffer.
- **Ballistic particles (`BallisticParticles`):** Fast vectorized droplets (`ptype=0`), rubble (`ptype=1`),
  and floating dust/motes (`ptype=2`).
- **Interactive water wakes (`simulate_ripples`):** Solves 2D spectral gravity-capillary waves on a
  `1024×1024` domain (`meta.bin` + `fXXXX.bin`). Stamp splash impulses in `events` and continuous
  hull/wake dipoles via `step_fn(t, dt, stamp_vel, stamp_height)`.

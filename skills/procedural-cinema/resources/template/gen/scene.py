"""Starter procedural scene: golden-hour rocky sanctuary with orbiting stone/gilded ring over shimmering water.

Replace or extend this file (and split into terrain.py, actors.py, fx.py as complexity grows) for your custom world.
"""
import os
import pickle
import sys
import time
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from lib import (
    DATA, FPS, DUR, NF, OFPS, MAT, Scene, block, lathe, register_particle_meshes,
    mat34, rotz, basis, q_from_R, qmul, qaxis, rand_unit, rand_q, write_camera_bin,
    pol, fbm, grid_pts,
)
from terrain_lib import islet, hf_mesh
from fx_lib import BallisticParticles, PuffPool, write_particles, write_puffs


def cam(t):
    """Handheld gentle arc looking toward the floating stone sanctuary at (0, 52, 12)."""
    u = t / max(DUR, 1e-4)
    # Slow orbital dolly with subtle organic handheld micro-motion
    az = np.radians(-18.0 + 36.0 * u)
    radius = 22.0 - 3.5 * np.sin(np.pi * u)
    center = np.array([0.0, 42.0, 0.0])
    pos = center + np.array([np.sin(az) * radius, -np.cos(az) * radius, 4.2 + 0.35 * np.sin(2 * np.pi * u)])
    pos += np.array([0.02 * np.sin(1.7 * t), 0.02 * np.cos(1.3 * t), 0.015 * np.sin(2.4 * t)])

    target = np.array([0.0, 52.0, 10.5 + 1.2 * np.sin(np.pi * u)])
    fwd = target - pos; fwd /= np.linalg.norm(fwd)
    world_up = np.array([0.0, 0.0, 1.0])
    rt = np.cross(fwd, world_up); rt /= np.linalg.norm(rt)
    up = np.cross(rt, fwd)

    roll = np.radians(0.45 * np.sin(0.9 * t + 0.3))
    rt2 = rt * np.cos(roll) - up * np.sin(roll)
    up2 = rt * np.sin(roll) + up * np.cos(roll)
    yaw = float(np.degrees(np.arctan2(fwd[0], fwd[1])))
    pitch = float(np.degrees(np.arcsin(np.clip(fwd[2], -1, 1))))
    return pos, rt2, up2, fwd, yaw, pitch


def build():
    t0 = time.time()
    rng = np.random.default_rng(42)
    S = Scene()
    I34 = np.eye(4)[:3]

    # 1. Particle meshes (first 4 meshes)
    part0 = register_particle_meshes(S)

    # 2. Static geometry: rocky islet, lakebed, stone dais
    X, Y, H, C = islet(0.0, 56.0, R=18.0, Hh=7.5, seed=101, step=0.35, flat=(0.0, 56.0, 5.5, 3.2))
    Vi, Fi, Ci, Ni = hf_mesh(X, Y, H, -3.0, C)
    S.static(S.mesh('islet', Vi, Fi, Ci, N=Ni), MAT['QUARRY'], I34, seed=0.2)

    # Distant background mountain ridge
    X2, Y2, H2, C2 = islet(140.0, 420.0, R=210.0, Hh=135.0, seed=205, step=4.0)
    Vm, Fm, Cm, Nm = hf_mesh(X2, Y2, H2, -4.0, C2)
    S.static(S.mesh('ridge_east', Vm, Fm, Cm, N=Nm), MAT['MOUNT'], I34, seed=0.4)

    X3, Y3, H3, C3 = islet(-190.0, 480.0, R=240.0, Hh=165.0, seed=309, step=4.5)
    Vm2, Fm2, Cm2, Nm2 = hf_mesh(X3, Y3, H3, -4.0, C3)
    S.static(S.mesh('ridge_west', Vm2, Fm2, Cm2, N=Nm2), MAT['MOUNT'], I34, seed=0.7)

    # Shallow lakebed for realistic refraction & caustics
    a = np.arange(-80, 120, 1.5); Xb, Yb = np.meshgrid(a, a)
    Hb = -2.2 - 3.5 * np.clip(np.hypot(Xb, Yb - 52) / 70.0, 0, 1) + 0.8 * fbm(grid_pts(Xb, Yb, 1 / 18.0, 1.0), 4, 71).reshape(Xb.shape)
    Vl, Fl, _, Nl = hf_mesh(Xb, Yb, np.minimum(Hb, -0.6), -99)
    S.static(S.mesh('lakebed', Vl, Fl, N=Nl), MAT['BED'], I34, seed=0.1)

    # Carved plinth slabs
    Vp, Fp, Cp = block((2.8, 2.8, 0.7), 20, seed=501, bevel=0.04, chips=6, sawn=True)
    m_slab = S.mesh('plinth_slab', Vp, Fp, Cp)
    for lv in range(3):
        sc = (3.4 - 0.65 * lv, 3.4 - 0.65 * lv, 1.0)
        S.static(m_slab, MAT['PAVE'], mat34(np.eye(3), [0.0, 56.0, 3.1 + lv * 0.68], sc), seed=0.15 + 0.2 * lv, params=(0.75, 0.0, 0.0, 0.0), sc=sc)

    # Warm bronze brazier beacon at center of dais
    Vb, Fb = lathe([(0.0, 0.0), (0.55, 0.0), (0.68, 0.25), (0.45, 0.45), (0.72, 0.90), (0.58, 0.96), (0.0, 0.80)], seg=24)
    S.static(S.mesh('brazier', Vb, Fb), MAT['BRONZE'], mat34(np.eye(3), [0.0, 56.0, 5.1]), seed=0.3)
    Vf, Ff = lathe([(0.0, 0.0), (0.28, 0.15), (0.20, 0.55), (0.0, 0.85)], seg=14)
    S.static(S.mesh('beacon', Vf, Ff), MAT['LAMP'], mat34(np.eye(3), [0.0, 56.0, 5.95]), seed=0.5, params=(1.0, 0.52, 0.18, 28.0))

    # 3. Dynamic orbiting ring of stone & gold blocks
    stone_meshes = [S.mesh(f'block_{i}', *block((1.6, 1.0, 0.9), 24, seed=800 + i * 19, bevel=0.035, chips=8)) for i in range(4)]
    n_ring = 48
    angles = np.linspace(0, 2 * np.pi, n_ring, endpoint=False)
    radii = 9.5 + rng.uniform(-1.4, 1.4, n_ring)
    heights = 12.0 + 2.2 * np.sin(angles * 3.0) + rng.uniform(-0.8, 0.8, n_ring)
    scales = rng.uniform(0.65, 1.35, (n_ring, 3))
    meshes = np.array([stone_meshes[i % len(stone_meshes)] for i in range(n_ring)], np.uint32)
    mats = np.where((np.arange(n_ring) % 7) == 0, MAT['GOLD'], MAT['STONE']).astype(np.uint32)
    S.dyn('ring', meshes, mats, scales, rng.random(n_ring), np.tile([0.45, 0.0, 0.0, 0.0], (n_ring, 1)))

    ring_data = dict(
        angles=angles, radii=radii, heights=heights,
        ax=rand_unit(rng, n_ring), q0=rand_q(rng, n_ring), spin=rng.uniform(0.2, 0.8, n_ring),
        center=np.array([0.0, 56.0, 0.0]),
    )

    # 4. Write camera & scene binary files
    write_camera_bin(cam)
    anim = dict(G=dict(ring=ring_data), groups=S.groups, ndyn=S.ndyn, defv=S.defv)
    os.makedirs(DATA, exist_ok=True)
    with open(f'{DATA}/anim.pkl', 'wb') as f:
        pickle.dump(anim, f)
    S.write(part0)
    print(f'built starter scene in {time.time() - t0:.2f}s')


def eval_dyn(A, t):
    """Evaluate all dynamic rigid instance poses at time t -> (ndyn, 7) float32 [px,py,pz, qw,qx,qy,qz]."""
    o = np.zeros((A['ndyn'], 7), np.float32)
    o[:, 3] = 1.0
    R = A['G']['ring']
    ang = R['angles'] + 0.35 * t
    c = R['center']
    P = np.stack([
        c[0] + R['radii'] * np.cos(ang),
        c[1] + R['radii'] * np.sin(ang),
        R['heights'] + 0.75 * np.sin(1.4 * t + R['angles'] * 2.0),
    ], 1)
    q = qmul(qaxis(R['ax'], R['spin'] * t), R['q0'])
    a, n = A['groups']['ring'][0]
    o[a:a + n, :3] = P
    o[a:a + n, 3:] = q
    return o


def eval_def(A, t):
    """Evaluate all deforming mesh vertices at time t -> (defv, 3) float32."""
    return np.zeros((A['defv'], 3), np.float32)


def build_fx():
    """Return (BallisticParticles, PuffPool) for per-frame export."""
    bp = BallisticParticles()
    bp.bake()
    pp = PuffPool(max_slots=64)
    # Subtle drifting sunlit mist puffs around the islet base
    for i in range(8):
        ang = i / 8.0 * 2 * np.pi
        pos = [np.cos(ang) * 16.0, 56.0 + np.sin(ang) * 16.0, 1.5]
        pp.add(t0=-1.0, life=DUR + 2.0, pos=pos, vel=(0.4, 0.2, 0.15), r0=4.5, r_grow=0.4, density=0.018)
    pp.bake_slots()
    return bp, pp


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'build'
    if cmd == 'build':
        build()
    elif cmd == 'cam':
        write_camera_bin(cam)
    elif cmd == 'frame':
        f = int(sys.argv[2])
        A = pickle.load(open(f'{DATA}/anim.pkl', 'rb'))
        bp, pp = build_fx()
        for d in ('dyn', 'def', 'part', 'puff'): os.makedirs(f'{DATA}/{d}', exist_ok=True)
        for k in (f, f + 1):
            eval_dyn(A, k / FPS).astype(np.float32).tofile(f'{DATA}/dyn/f{k:04d}.bin')
            if A['defv']: eval_def(A, k / FPS).astype(np.float32).tofile(f'{DATA}/def/f{k:04d}.bin')
            write_particles(k, bp.eval(k / FPS))
            write_puffs(k, pp.eval(k / FPS))

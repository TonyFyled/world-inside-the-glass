"""Core scene ABI, Numba procedural noise, geometry primitives, and transform math."""
import json
import math
import os
import struct
import numpy as np
from numba import njit, prange

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
CONFIG_PATH = os.path.join(ROOT, 'config', 'project.json')

DEFAULT_CFG = {
    'title': 'Untitled Procedural Cinema',
    'duration': 6.0,
    'sim_fps': 30,
    'ofps': 60,
    'width': 1920,
    'height': 1080,
    'final_spp': 32,
    'slices': 5,
    'hfov': 78.0,
    'shutter': 0.40,
    'readout': 0.0085,
    'sky_width': 4096,
    'sky_spp': 4,
    'sun_az': 18.0,
    'sun_el': 10.0,
    'cloud_cov': 0.85,
    'turbidity': 1.0,
    'water': True,
    'fog_density': 4.5e-5,
    'mist_density': 0.0,
    'deadline_sec': 0,
    'output_mp4': 'out/video.mp4',
}


def load_config():
    cfg = dict(DEFAULT_CFG)
    if os.path.exists(CONFIG_PATH):
        with open(CONFIG_PATH, 'r') as f:
            cfg.update(json.load(f))
    return cfg


CFG = load_config()
FPS = int(CFG['sim_fps'])
OFPS = int(CFG['ofps'])
DUR = float(CFG['duration'])
NF = int(round(DUR * FPS))
NFR = int(round(DUR * OFPS))
SUN_AZ = float(CFG['sun_az'])
SUN_EL = float(CFG['sun_el'])
HFOV = float(CFG['hfov'])
SHUTTER = float(CFG['shutter'])
READOUT = float(CFG['readout'])


def azel(az, el=0.0):
    a = np.radians(az)
    e = np.radians(el)
    return np.array([np.sin(a) * np.cos(e), np.cos(a) * np.cos(e), np.sin(e)], dtype=np.float64)


SUN = azel(SUN_AZ, SUN_EL)


def pol(az, d, z=0.0):
    a = np.radians(az)
    return np.array([np.sin(a) * d, np.cos(a) * d, z], dtype=np.float64)


def read_sky_header(path=None):
    path = path or os.path.join(DATA, 'sky.raw')
    if not os.path.exists(path):
        return dict(w=0, h=0, sun=SUN, sunE=np.array([12.0, 8.0, 4.0], np.float32), elMin=-0.026, elMax=1.57)
    with open(path, 'rb') as f:
        w, h = np.frombuffer(f.read(8), np.uint32)
        hs = np.frombuffer(f.read(32), np.float32)
    return dict(w=int(w), h=int(h), sun=hs[:3].astype(np.float64), sunE=hs[3:6].astype(np.float32), elMin=float(hs[6]), elMax=float(hs[7]))


# ------------------------------------------------------------- noise
@njit(cache=True, inline='always')
def _h(ix, iy, iz, s):
    n = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + s * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 15)) * 2246822519) & 0xFFFFFFFF
    return (n ^ (n >> 16)) & 0xFFFFFFFF


@njit(cache=True, inline='always')
def _g(h, x, y, z):
    k = h & 15
    u = x if k < 8 else y
    v = y if k < 4 else (x if (k == 12 or k == 14) else z)
    return (u if (k & 1) == 0 else -u) + (v if (k & 2) == 0 else -v)


@njit(cache=True)
def _gn(x, y, z, s):
    ix = int(np.floor(x)); iy = int(np.floor(y)); iz = int(np.floor(z))
    x -= ix; y -= iy; z -= iz
    u = x * x * x * (x * (x * 6 - 15) + 10)
    v = y * y * y * (y * (y * 6 - 15) + 10)
    w = z * z * z * (z * (z * 6 - 15) + 10)
    a = _g(_h(ix, iy, iz, s), x, y, z); b = _g(_h(ix + 1, iy, iz, s), x - 1, y, z)
    c = _g(_h(ix, iy + 1, iz, s), x, y - 1, z); d = _g(_h(ix + 1, iy + 1, iz, s), x - 1, y - 1, z)
    e = _g(_h(ix, iy, iz + 1, s), x, y, z - 1); f = _g(_h(ix + 1, iy, iz + 1, s), x - 1, y, z - 1)
    g = _g(_h(ix, iy + 1, iz + 1, s), x, y - 1, z - 1); h = _g(_h(ix + 1, iy + 1, iz + 1, s), x - 1, y - 1, z - 1)
    l1 = a + u * (b - a); l2 = c + u * (d - c); l3 = e + u * (f - e); l4 = g + u * (h - g)
    return ((l1 + v * (l2 - l1)) + w * ((l3 + v * (l4 - l3)) - (l1 + v * (l2 - l1)))) * 0.95


@njit(cache=True, parallel=True)
def noise(P, s):
    n = P.shape[0]; o = np.empty(n)
    for i in prange(n):
        o[i] = _gn(P[i, 0], P[i, 1], P[i, 2], s)
    return o


@njit(cache=True, parallel=True)
def fbm(P, octv, s, gain=0.5, lac=2.03):
    n = P.shape[0]; o = np.empty(n)
    for i in prange(n):
        x = P[i, 0]; y = P[i, 1]; z = P[i, 2]; a = 0.5; r = 0.0
        for k in range(octv):
            r += a * _gn(x, y, z, s + k)
            x2 = (x * 0.8 - y * 0.6) * lac + 3.1
            y = (x * 0.6 + y * 0.8) * lac + 7.7
            x = x2; z = z * lac + 1.3; a *= gain
        o[i] = r
    return o


@njit(cache=True, parallel=True)
def ridged(P, octv, s, gain=0.5, lac=2.07):
    n = P.shape[0]; o = np.empty(n)
    for i in prange(n):
        x = P[i, 0]; y = P[i, 1]; z = P[i, 2]; a = 0.5; r = 0.0; w = 1.0
        for k in range(octv):
            v = 1 - abs(_gn(x, y, z, s + k)); v = v * v * w; w = min(1.0, max(0.0, v * 1.8)); r += a * v
            x2 = (x * 0.8 - y * 0.6) * lac + 3.1
            y = (x * 0.6 + y * 0.8) * lac + 7.7
            x = x2; z = z * lac + 1.3; a *= gain
        o[i] = r
    return o


@njit(cache=True, parallel=True)
def facet(P, s):
    """Piecewise-linear noise on a tetrahedral lattice: flat fracture facets with crisp creases."""
    n = P.shape[0]; o = np.empty(n)
    for i in prange(n):
        x = P[i, 0]; y = P[i, 1]; z = P[i, 2]
        a = x + 0.22 * math.sin(y * 1.7 + z * 0.6)
        b = y + 0.22 * math.sin(z * 1.9 + x * 0.7)
        c = z + 0.22 * math.sin(x * 1.6 + y * 0.5)
        x = a * 0.80 - b * 0.60; y = a * 0.48 + b * 0.64 - c * 0.60; z = a * 0.36 + b * 0.48 + c * 0.80
        k = (x + y + z) / 3.0; x += k; y += k; z += k
        ix = int(np.floor(x)); iy = int(np.floor(y)); iz = int(np.floor(z))
        f0 = x - ix; f1 = y - iy; f2 = z - iz
        ax = ay = az = 0
        if f0 >= f1 and f0 >= f2: ax = 1
        elif f1 >= f2: ay = 1
        else: az = 1
        bx = by = bz = 1
        if f2 <= f0 and f2 <= f1 and az == 0: bz = 0
        elif f1 <= f0 and ay == 0: by = 0
        else: bx = 0
        mx = max(f0, max(f1, f2)); mn = min(f0, min(f1, f2)); md = f0 + f1 + f2 - mx - mn
        h0 = (_h(ix, iy, iz, s) & 65535) / 65535.0 - 0.5
        h1 = (_h(ix + ax, iy + ay, iz + az, s) & 65535) / 65535.0 - 0.5
        h2 = (_h(ix + bx, iy + by, iz + bz, s) & 65535) / 65535.0 - 0.5
        h3 = (_h(ix + 1, iy + 1, iz + 1, s) & 65535) / 65535.0 - 0.5
        o[i] = (1 - mx) * h0 + (mx - md) * h1 + (md - mn) * h2 + mn * h3
    return o


def grid_pts(X, Y, f, z=0.0):
    return np.stack([X.ravel() * f, Y.ravel() * f, np.full(X.size, z)], 1)


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def sm5(t):
    t = np.clip(t, 0, 1)
    return t * t * t * (t * (t * 6 - 15) + 10)


# ------------------------------------------------------------- mesh helpers
def vnormals(V, F):
    n = np.zeros_like(V, dtype=np.float64)
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    fn = np.cross(b - a, c - a)
    for k in range(3):
        np.add.at(n, F[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def grid_faces(nu, nv, flip=False, wrap_u=False):
    uu = np.arange(nu if wrap_u else nu - 1)
    vv = np.arange(nv - 1)
    U, Vv = np.meshgrid(uu, vv)
    U = U.ravel(); Vv = Vv.ravel(); U1 = (U + 1) % nu
    a = Vv * nu + U; b = Vv * nu + U1; c = (Vv + 1) * nu + U1; d = (Vv + 1) * nu + U
    F = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    return F[:, ::-1] if flip else F


def merge(parts):
    V, F, C, U = [], [], [], []
    o = 0
    for p in parts:
        v, f = p[0], p[1]
        c = p[2] if len(p) > 2 and p[2] is not None else np.zeros((len(v), 4))
        u = p[3] if len(p) > 3 and p[3] is not None else np.zeros((len(v), 2))
        V.append(v); F.append(f + o); C.append(c); U.append(u); o += len(v)
    return np.concatenate(V), np.concatenate(F), np.concatenate(C), np.concatenate(U)


def ico(sub=1):
    p = (1 + 5 ** 0.5) / 2
    V = np.array([[-1,p,0],[1,p,0],[-1,-p,0],[1,-p,0],[0,-1,p],[0,1,p],[0,-1,-p],[0,1,-p],[p,0,-1],[p,0,1],[-p,0,-1],[-p,0,1]], float)
    V /= np.linalg.norm(V[0])
    F = np.array([[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]])
    for _ in range(sub):
        E = {}; V = list(V); G = []
        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in E:
                x = (V[a] + V[b]) / 2.0
                V.append(x / np.linalg.norm(x)); E[k] = len(V) - 1
            return E[k]
        for a, b, c in F:
            x, y, z = mid(a, b), mid(b, c), mid(c, a)
            G += [[a,x,z],[b,y,x],[c,z,y],[x,y,z]]
        V = np.array(V); F = np.array(G)
    return V, F


def ball(c, r, seg=16):
    th = np.linspace(0, np.pi, seg); ph = np.arange(seg) / seg * 2 * np.pi
    T, Pn = np.meshgrid(th, ph, indexing='ij')
    r = np.broadcast_to(r, 3)
    V = np.stack([np.sin(T) * np.cos(Pn) * r[0], np.sin(T) * np.sin(Pn) * r[1], np.cos(T) * r[2]], -1).reshape(-1, 3) + np.array(c)
    return V, grid_faces(seg, seg, wrap_u=True)


def lathe(prof, seg=24):
    """prof: list of (radius, z) tuples -> revolved closed-u mesh."""
    a = np.arange(seg) / seg * 2 * np.pi
    pr = np.array(prof, float)
    V = np.stack([np.outer(pr[:, 0], np.cos(a)), np.outer(pr[:, 0], np.sin(a)), np.repeat(pr[:, 1:2], seg, 1)], -1).reshape(-1, 3)
    return V, grid_faces(seg, len(pr), wrap_u=True)


def tube(P, r, seg=10):
    """Parallel-transported tube along polyline P with scalar or per-point radius r."""
    P = np.asarray(P, float); n = len(P); r = np.broadcast_to(r, n)
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
    A = np.zeros_like(P)
    ref = np.array([0, 0, 1.0]) if abs(T[0, 2]) < 0.9 else np.array([1.0, 0, 0])
    A[0] = np.cross(T[0], ref); A[0] /= np.linalg.norm(A[0]) + 1e-12
    for i in range(1, n):
        v = A[i - 1] - T[i] * (A[i - 1] @ T[i])
        A[i] = v / (np.linalg.norm(v) + 1e-12)
    B = np.cross(T, A); a = np.arange(seg) / seg * 2 * np.pi
    V = P[:, None] + r[:, None, None] * (A[:, None] * np.cos(a)[None, :, None] + B[:, None] * np.sin(a)[None, :, None])
    return V.reshape(-1, 3), grid_faces(seg, n, wrap_u=True)


def _axis(n, half, bev):
    k = max(2, n); inner = np.linspace(-1, 1, k); e = min(0.45, bev * 1.4 / half)
    a = np.concatenate([[-1, -1 + e * 0.35, -1 + e], inner[1:-1] * (1 - e * 1.2), [1 - e, 1 - e * 0.35, 1]])
    return np.unique(np.round(a, 6)) * half


def block(dims, n, seed, bevel=0.03, chips=7, rough=0.006, taper=0.0, cyl=False, extra=0, bite=0.15, sawn=False):
    """Bevelled, chipped, faceted stone block with spike-clamped displacement."""
    chips = chips + extra
    rough = rough * (1.8 if extra else 1.0)
    rng = np.random.default_rng(seed); h = np.array(dims, float) / 2.0; parts = []
    for ax in range(3):
        for sg in (-1, 1):
            u, v = (ax + 1) % 3, (ax + 2) % 3
            au = _axis(max(2, int(n * dims[u] / max(dims))), h[u], bevel)
            av = _axis(max(2, int(n * dims[v] / max(dims))), h[v], bevel)
            A, B = np.meshgrid(au, av); P = np.zeros((A.size, 3))
            P[:, u] = A.ravel(); P[:, v] = B.ravel(); P[:, ax] = sg * h[ax]
            parts.append((P, grid_faces(len(au), len(av), flip=sg < 0)))
    V, F, _, _ = merge(parts)
    key = np.round(V * 1e5).astype(np.int64)
    _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    V = V[idx]; F = inv.reshape(-1)[F]
    if cyl:
        x, y = V[:, 0] / h[0], V[:, 1] / h[1]; V = V.copy()
        V[:, 0] = h[0] * x * np.sqrt(np.maximum(1 - y * y / 2, 0))
        V[:, 1] = h[1] * y * np.sqrt(np.maximum(1 - x * x / 2, 0))
    else:
        r = bevel * (0.8 + 0.6 * rng.random())
        q = np.clip(V, -(h - r), h - r); d = V - q; L = np.linalg.norm(d, axis=1, keepdims=True)
        V = np.where(L > 1e-9, q + d / np.maximum(L, 1e-9) * r, V)
        V = V + V[:, [1, 2, 0]] * rng.normal(0, 0.005 if sawn else 0.024, 3) + V[:, [2, 0, 1]] * rng.normal(0, 0.004 if sawn else 0.018, 3)
    N = V / np.maximum(np.linalg.norm(V / h, axis=1, keepdims=True), 1e-9) / h / h
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    broke = np.zeros(len(V)); s = seed * 7.31; md = min(dims)
    for k in range(chips):
        e = rng.integers(0, 3); sg = rng.choice([-1, 1], 3).astype(float); nn = sg.copy()
        if rng.random() < 0.65: nn[e] *= rng.uniform(0, 0.15)
        nn = nn * rng.uniform(0.6, 1.4, 3); nn /= np.linalg.norm(nn); corner = sg * h
        if nn[e] != 0 and abs(nn[e]) < 0.2: corner[e] = 0
        dd = corner @ nn - md * rng.uniform(0.03, min(bite, 0.24))
        amp = V @ nn - dd + md * 0.05 * fbm(V * (3.2 / md) + s + k * 11.3, 3, seed % 97 + k)
        if abs(nn[e]) < 0.2:
            c = rng.uniform(-0.8, 0.8) * h[e]; w = h[e] * rng.uniform(0.12, 0.5)
            amp = amp - md * 0.25 * np.clip(np.abs(V[:, e] - c) / w - 0.6, 0, None) ** 1.5
        amp = np.minimum(amp, md * 0.28)  # prevent deep cuts from inverting opposite faces
        m = amp > 0; V = np.where(m[:, None], V - nn * amp[:, None], V)
        broke = np.maximum(broke, np.clip(amp / (md * 0.015), 0, 1))
    ax_ = np.argmax(np.abs(V) / h, axis=1)
    sg_ = (V[np.arange(len(V)), ax_] > 0).astype(int)
    fr = rng.random(6)
    fr = np.where(fr < 0.42, 0.10, np.where(fr < 0.8, 0.5 + 0.5 * rng.random(6), 0.30))
    amp_ = fr[ax_ * 2 + sg_] * (0.22 if sawn else 1.0)
    q_ = V / md
    split = (0.21 * facet(q_ * 1.25 + s, seed % 71) + 0.085 * facet(q_ * 3.1 + s, seed % 73)
             + 0.032 * facet(q_ * 8.1 + s, seed % 79) + 0.016 * fbm(q_ * 4.5 + s, 4, seed % 67) * 2)
    low = 0.026 * fbm(q_ * 0.9 + s * 1.3, 3, seed % 61) * 2
    edge = np.sort(np.abs(V) / h, axis=1)[:, 1]
    wob = 0.018 * noise(q_ * 3.1 + s, seed % 53) * np.clip((edge - 0.80) / 0.18, 0, 1)
    if sawn: low = low * 0.35
    d = md * (low + split * np.maximum(amp_, 0.75 * broke) + wob) + rough * md * broke * fbm(V * (9 / md) + s, 3, seed % 83) * 2
    d = np.clip(d, -0.22 * md, 0.22 * md)  # spike-prevention clamp
    V = V + N * d[:, None]
    if taper:
        V = V.copy(); V[:, 0] *= 1 + taper * (V[:, 2] / h[2])
    C = np.zeros((len(V), 4)); C[:, 0] = broke
    return V, F, C


# ------------------------------------------------------------- binary Scene ABI
STAT = np.dtype([('m','<f4',12),('mesh','<u4'),('mat','<u4'),('seed','<f4'),('flags','<u4'),('params','<f4',4),('sc','<f4',4)])
DYN  = np.dtype([('mesh','<u4'),('mat','<u4'),('seed','<f4'),('flags','<u4'),('scale','<f4',3),('pad','<f4'),('params','<f4',4)])
MAT  = dict(
    STONE=0, GOLD=1, QUARRY=2, MOUNT=3, BED=4, SILK=5, CLOTH=6, WOOD=7, LEAF=8,
    BIRD=9, DROP=10, FALL=11, PAVE=12, MATTE=13, BRONZE=14, FLUFF=15, LAMP=16,
    GRASS=17, SOIL=18, METAL=19, GLASS=20, CUSTOM=21,
)


class Scene:
    def __init__(s):
        s.m = []; s.names = {}; s.st = []; s.dy = []; s.ndyn = 0; s.groups = {}; s.defv = 0

    def mesh(s, name, V, F, C=None, UV=None, N=None, deform=False):
        V = np.asarray(V, np.float32); F = np.asarray(F, np.uint32); n = len(V)
        if N is None: N = vnormals(V.astype(np.float64), F.astype(np.int64))
        C = np.zeros((n, 4)) if C is None else np.asarray(C)
        UV = np.zeros((n, 2)) if UV is None else np.asarray(UV)
        if C.shape[1] == 3: C = np.concatenate([C, np.zeros((n, 1))], 1)
        r = np.zeros(n, dtype=[('p','<f4',3),('n','<f4',3),('c','u1',4),('uv','<f2',2)])
        r['p'] = V; r['n'] = N; r['c'] = (np.clip(C, 0, 1) * 255).astype(np.uint8); r['uv'] = UV
        s.m.append(dict(name=name, r=r, F=F, deform=deform, off=s.defv))
        s.names[name] = len(s.m) - 1
        if deform: s.defv += n
        return len(s.m) - 1

    def static(s, mesh, mat, M, seed=0.5, params=(0,0,0,0), sc=(1,1,1), flags=0):
        M = np.asarray(M, np.float32).reshape(-1, 12); n = len(M)
        r = np.zeros(n, dtype=STAT)
        r['m'] = M; r['mesh'] = mesh; r['mat'] = mat; r['seed'] = seed
        r['flags'] = flags; r['params'] = params; r['sc'][:, :3] = sc
        s.st.append(r)

    def dyn(s, group, mesh, mat, scale, seed=0.5, params=(0,0,0,0), flags=0):
        scale = np.asarray(scale, np.float32).reshape(-1, 3); n = len(scale)
        r = np.zeros(n, dtype=DYN)
        r['mesh'] = mesh; r['mat'] = mat; r['seed'] = seed; r['flags'] = flags
        r['scale'] = scale; r['params'] = params
        s.groups.setdefault(group, []).append((s.ndyn, n))
        s.dy.append(r); a = s.ndyn; s.ndyn += n
        return a

    def write(s, part0=0):
        os.makedirs(DATA, exist_ok=True)
        nV = sum(len(m['r']) for m in s.m); nI = sum(m['F'].size for m in s.m)
        st = np.concatenate(s.st) if s.st else np.zeros(0, STAT)
        dy = np.concatenate(s.dy) if s.dy else np.zeros(0, DYN)
        with open(f'{DATA}/verts.bin', 'wb') as fv, open(f'{DATA}/idx.bin', 'wb') as fi, open(f'{DATA}/scene.bin', 'wb') as fs:
            fs.write(struct.pack('<8I', len(s.m), len(st), len(dy), nV, nI, s.defv, part0, 0))
            vo = io = 0
            for m in s.m:
                fs.write(struct.pack('<8I', vo, len(m['r']), io, m['F'].size, int(m['deform']), m['off'], 0, 0))
                fv.write(m['r'].tobytes()); fi.write(m['F'].astype('<u4').tobytes())
                vo += len(m['r']); io += m['F'].size
            fs.write(st.tobytes()); fs.write(dy.tobytes())
        print(f'scene: meshes={len(s.m)} static={len(st)} dyn={len(dy)} verts={nV/1e6:.2f}M tris={nI/3e6:.2f}M defv={s.defv}')


def register_particle_meshes(S):
    """Register the 4 particle meshes (droplet, pebble, mote, spare) and return starting index part0."""
    V, F = ico(1)
    p0 = S.mesh('drop', V, F, N=V)
    Vb, Fb, Cb = block((1, 1, 1), 4, 77, bevel=0.06, chips=4, rough=0.02)
    S.mesh('pebble', Vb, Fb, Cb)
    S.mesh('mote', V, F, N=V)
    S.mesh('spare_part', V, F, N=V)
    return p0


# ------------------------------------------------------------- transforms & quaternions
def Rz(a): c, s = np.cos(a), np.sin(a); return np.array([[c,-s,0],[s,c,0],[0,0,1.0]])
def Rx(a): c, s = np.cos(a), np.sin(a); return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def Ry(a): c, s = np.cos(a), np.sin(a); return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def head(d): return Rz(np.arctan2(-d[0], d[1]))


def rotz(a):
    c, s = np.cos(a), np.sin(a); z = np.zeros_like(a); o = np.ones_like(a)
    return np.stack([np.stack([c,-s,z],-1), np.stack([s,c,z],-1), np.stack([z,z,o],-1)], -2)


def basis(x, z):
    x = x / np.linalg.norm(x, axis=-1, keepdims=True)
    y = np.cross(z, x); y = y / np.linalg.norm(y, axis=-1, keepdims=True)
    z = np.cross(x, y)
    return np.stack([x, y, z], -1)


def mat34(R, t, s=None):
    R = np.asarray(R, float); t = np.asarray(t, float)
    if s is not None: R = R * np.asarray(s)[..., None, :]
    return np.concatenate([R, t[..., None]], -1)


def q_from_R(R):
    R = np.asarray(R, float)
    if R.ndim == 2: R = R[None]
    n = R.shape[0]; q = np.empty((n, 4)); t = R[:,0,0] + R[:,1,1] + R[:,2,2]
    K = np.stack([t, R[:,0,0], R[:,1,1], R[:,2,2]], 1); k = K.argmax(1)
    for c in range(4):
        m = k == c
        if not m.any(): continue
        r = R[m]
        if c == 0: w = np.sqrt(np.maximum(1 + t[m], 1e-12)) / 2; q[m] = np.stack([w,(r[:,2,1]-r[:,1,2])/(4*w),(r[:,0,2]-r[:,2,0])/(4*w),(r[:,1,0]-r[:,0,1])/(4*w)], 1)
        if c == 1: x = np.sqrt(np.maximum(1 + r[:,0,0] - r[:,1,1] - r[:,2,2], 1e-12)) / 2; q[m] = np.stack([(r[:,2,1]-r[:,1,2])/(4*x),x,(r[:,0,1]+r[:,1,0])/(4*x),(r[:,0,2]+r[:,2,0])/(4*x)], 1)
        if c == 2: y = np.sqrt(np.maximum(1 + r[:,1,1] - r[:,0,0] - r[:,2,2], 1e-12)) / 2; q[m] = np.stack([(r[:,0,2]-r[:,2,0])/(4*y),(r[:,0,1]+r[:,1,0])/(4*y),y,(r[:,1,2]+r[:,2,1])/(4*y)], 1)
        if c == 3: z = np.sqrt(np.maximum(1 + r[:,2,2] - r[:,0,0] - r[:,1,1], 1e-12)) / 2; q[m] = np.stack([(r[:,1,0]-r[:,0,1])/(4*z),(r[:,0,2]+r[:,2,0])/(4*z),(r[:,1,2]+r[:,2,1])/(4*z),z], 1)
    return q / np.linalg.norm(q, axis=1, keepdims=True)


def qmul(a, b):
    w1,x1,y1,z1 = np.moveaxis(a,-1,0); w2,x2,y2,z2 = np.moveaxis(b,-1,0)
    return np.stack([w1*w2-x1*x2-y1*y2-z1*z2, w1*x2+x1*w2+y1*z2-z1*y2, w1*y2-x1*z2+y1*w2+z1*x2, w1*z2+x1*y2-y1*x2+z1*w2], -1)


def qaxis(ax, ang):
    return np.concatenate([np.cos(ang / 2)[..., None], ax * np.sin(ang / 2)[..., None]], -1)


def rand_unit(rng, n):
    v = rng.normal(size=(n, 3)); return v / np.linalg.norm(v, axis=1, keepdims=True)


def rand_q(rng, n):
    v = rng.normal(size=(n, 4)); return v / np.linalg.norm(v, axis=1, keepdims=True)


def write_camera_bin(cam_fn, dur=None, ofps=None, shutter=None, readout=None):
    """Evaluate cam_fn(t) -> (pos, right, up, fwd, ...) at shutter open & close for every output frame."""
    dur = DUR if dur is None else dur
    ofps = OFPS if ofps is None else ofps
    shutter = SHUTTER if shutter is None else shutter
    readout = READOUT if readout is None else readout
    n = int(round(dur * ofps))
    out = np.zeros((n, 2, 12), np.float32)
    for i in range(n):
        for k, tt in enumerate((i / ofps, (i + shutter) / ofps + readout)):
            res = cam_fn(tt)
            p, r, u, f = res[:4]
            out[i, k] = np.concatenate([p, r, u, f])
    os.makedirs(DATA, exist_ok=True)
    out.tofile(f'{DATA}/camera.bin')
    return out

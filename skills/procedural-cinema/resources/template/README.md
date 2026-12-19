# Procedural Cinema Project

Self-contained code-generated video pipeline: Metal ray tracer + volumetric atmospheric sky + OIDN denoising + Numba procedural geometry/physics + physical camera development + spatial audio.

## Quickstart

```zsh
./setup.sh        # One-time: Python venv, OIDN arm64, compile Metal binaries
./make_world.sh   # Generate sky panorama, scene geometry, motion frames, and sound
```

### Fast single-frame preview

```zsh
./out/render --frames 0 --w 960 --h 540 --spp 8 --slices 1 --out out/preview
.venv/bin/python gen/camera.py out/preview.png out/preview/f0000.hdr16@0
```

### Benchmark & full render

```zsh
.venv/bin/python gen/benchmark.py --budget 1800
./render.sh
```

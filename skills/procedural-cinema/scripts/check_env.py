#!/usr/bin/env python3
"""Inspect macOS hardware & toolchain readiness for procedural-cinema projects."""
import os
import platform
import shutil
import subprocess
import sys


def run(cmd):
    try:
        return subprocess.check_output(cmd, stderr=subprocess.DEVNULL, text=True).strip()
    except Exception:
        return ''


def main():
    sys_name = platform.system()
    arch = platform.machine()
    cpu = run(['sysctl', '-n', 'machdep.cpu.brand_string'])
    mac_ver = run(['sw_vers', '-productVersion'])
    mem_bytes = int(run(['sysctl', '-n', 'hw.memsize']) or 0)
    mem_gb = mem_bytes / (1024 ** 3)
    stat = shutil.disk_usage(os.getcwd())
    free_gb = stat.free / (1024 ** 3)

    tools = {name: shutil.which(name) for name in ('clang++', 'uv', 'ffmpeg', 'python3')}
    # Also check common Homebrew paths if not on PATH
    if not tools['ffmpeg']:
        for p in ('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'):
            if os.path.exists(p):
                tools['ffmpeg'] = p
                break

    gpu_info = run(['system_profiler', 'SPDisplaysDataType'])
    has_apple_gpu = any(k in gpu_info for k in ('Chipset Model: Apple', 'Metal Support:'))

    print('=== Procedural Cinema Environment Check ===')
    print(f'OS:        {sys_name} {mac_ver} ({arch})')
    print(f'Chip:      {cpu or "unknown"}')
    print(f'Metal GPU: {"detected" if has_apple_gpu else "NOT DETECTED (headless/VM without Metal passthrough?)"}')
    print(f'Memory:    {mem_gb:.1f} GB')
    print(f'Free disk: {free_gb:.1f} GB (in cwd)')
    for k, v in tools.items():
        print(f'{k:10s} {"OK -> " + v if v else "MISSING"}')

    ok = True
    if sys_name != 'Darwin' or arch != 'arm64':
        print('\n[WARN] The bundled Metal ray-tracing engine requires Apple Silicon macOS (arm64).')
        ok = False
    if not has_apple_gpu:
        print('[WARN] No Metal GPU reported by system_profiler. Binaries will compile, but rendering requires a bare-metal Apple Silicon GPU (not a VM without Metal passthrough).')
    if not tools['clang++']:
        print('[ERR]  clang++ missing. Install Xcode Command Line Tools: xcode-select --install')
        ok = False
    if not tools['uv']:
        print('[ERR]  uv missing. Install from https://docs.astral.sh/uv/')
        ok = False
    if not tools['ffmpeg']:
        print('[WARN] ffmpeg missing. Rendering & HDR archival still work, but MP4 muxing needs: brew install ffmpeg')

    # Recommend tier based on chip generation
    tier = 'M3/M4 (hardware RT)' if any(t in cpu for t in ('M3', 'M4', 'M5')) else 'M1/M2 (compute BVH RT)'
    print(f'\nDetected GPU tier: {tier}')
    if 'M3/M4' in tier:
        print('Recommended preview:  960x540 @ 8-12 spp, 1 slice')
        print('Recommended master:   1920x1080 or 2560x1440 @ 40-64 spp, 5 slices, 60 fps, sky_width=8192')
    else:
        print('Recommended preview:  640x360 @ 4-8 spp, 1 slice')
        print('Recommended master:   1280x720 or 1920x1080 @ 24-32 spp, 3-5 slices, 30 or 60 fps, sky_width=4096')
        print('Tip: Run `.venv/bin/python gen/benchmark.py --budget <seconds>` before full renders.')

    if mem_gb <= 8.5:
        print('[WARN] 8 GB unified memory: keep sky_width <= 4096, scene tris <= 4M, and master res <= 1280x720 (or 1920x1080 with modest mesh counts).')
    if free_gb < 2.0:
        print('[WARN] Very low free disk (< 2 GB): full venv + OIDN install requires ~1 GB and full renders need 2-7 GB. Free space before running ./setup.sh or full ./render.sh.')
    elif free_gb < 10.0:
        print('[WARN] Less than 10 GB free disk; keep durations modest and use archive.py cleanup.')

    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Scaffold a new procedural-cinema code-to-video project from the bundled template."""
import argparse
import json
import os
import shutil
import stat
import sys


def main():
    ap = argparse.ArgumentParser(description='Initialize a new procedural-cinema project')
    ap.add_argument('target', help='Directory path for the new project')
    ap.add_argument('--title', default='Untitled Procedural Cinema')
    ap.add_argument('--duration', type=float, default=6.0)
    ap.add_argument('--sim-fps', type=int, default=30)
    ap.add_argument('--ofps', type=int, default=60)
    ap.add_argument('--width', type=int, default=1920)
    ap.add_argument('--height', type=int, default=1080)
    ap.add_argument('--spp', type=int, default=32)
    ap.add_argument('--slices', type=int, default=5)
    ap.add_argument('--hfov', type=float, default=78.0)
    ap.add_argument('--sun-az', type=float, default=18.0)
    ap.add_argument('--sun-el', type=float, default=10.0)
    ap.add_argument('--cloud-cov', type=float, default=0.85)
    ap.add_argument('--sky-width', type=int, default=4096)
    ap.add_argument('--nowater', action='store_true', help='Disable infinite z=0 ocean/lake plane')
    ap.add_argument('--force', action='store_true', help='Overwrite existing target directory')
    args = ap.parse_args()

    skill_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    tpl = os.path.join(skill_root, 'resources', 'template')
    dst = os.path.abspath(os.path.expanduser(args.target))

    if os.path.exists(dst):
        if not args.force:
            raise SystemExit(f'Target already exists: {dst} (pass --force to overwrite)')
        shutil.rmtree(dst)

    shutil.copytree(tpl, dst)

    # Ensure shell scripts are executable
    for name in ('setup.sh', 'build.sh', 'make_world.sh', 'render.sh'):
        p = os.path.join(dst, name)
        if os.path.exists(p):
            os.chmod(p, os.stat(p).st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)

    # Update config/project.json with CLI parameters
    cfg_path = os.path.join(dst, 'config', 'project.json')
    with open(cfg_path, 'r') as f:
        cfg = json.load(f)
    cfg.update({
        'title': args.title,
        'duration': args.duration,
        'sim_fps': args.sim_fps,
        'ofps': args.ofps,
        'width': args.width,
        'height': args.height,
        'final_spp': args.spp,
        'slices': args.slices,
        'hfov': args.hfov,
        'sun_az': args.sun_az,
        'sun_el': args.sun_el,
        'cloud_cov': args.cloud_cov,
        'sky_width': args.sky_width,
        'water': not args.nowater,
    })
    with open(cfg_path, 'w') as f:
        json.dump(cfg, f, indent=2)
        f.write('\n')

    print(f'Scaffolded procedural-cinema project at: {dst}')
    print('Next steps:')
    print(f'  cd "{dst}"')
    print('  ./setup.sh        # one-time venv, OIDN download, compile Metal binaries')
    print('  ./make_world.sh   # generate sky, starter scene, motion, audio')
    print('  ./out/render --frames 0 --w 960 --h 540 --spp 8 --slices 1 --out out/preview')
    print('  .venv/bin/python gen/camera.py out/preview.png out/preview/f0000.hdr16@0')


if __name__ == '__main__':
    main()

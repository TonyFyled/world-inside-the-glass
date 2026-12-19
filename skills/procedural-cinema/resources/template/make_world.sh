#!/bin/zsh
# Build sky, geometry, motion frames, and spatial soundtrack from config/project.json
set -e
cd "${0:a:h}"
PY=.venv/bin/python
mkdir -p out data/sim data/dyn data/def data/part data/puff data/rip

eval "$($PY -c '
import json
c = json.load(open("config/project.json"))
print(f"SKY_W={c[\"sky_width\"]}")
print(f"SKY_SPP={c[\"sky_spp\"]}")
print(f"SUN_AZ={c[\"sun_az\"]}")
print(f"SUN_EL={c[\"sun_el\"]}")
print(f"CLOUD_COV={c[\"cloud_cov\"]}")
print(f"TURB={c.get(\"turbidity\", 1.0)}")
')"

./out/skygen "$SKY_W" "$SKY_SPP" data/sky.raw "$SUN_AZ" "$SUN_EL" "$CLOUD_COV" "$TURB"
$PY gen/scene.py build
$PY gen/allframes.py
$PY gen/audio.py
echo "World generation complete."

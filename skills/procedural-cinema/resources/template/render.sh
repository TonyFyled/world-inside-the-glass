#!/bin/zsh
# Full production render with concurrent 12-bit-log HDR archival and optional adaptive deadline.
set -e
cd "${0:a:h}"
PY=.venv/bin/python
mkdir -p out/final out/arc

eval "$($PY -c '
import json
c = json.load(open("config/project.json"))
nfr = int(round(c["duration"] * c["ofps"]))
print(f"W={c[\"width\"]}")
print(f"H={c[\"height\"]}")
print(f"NFR={nfr}")
print(f"FPS={c[\"sim_fps\"]}")
print(f"OFPS={c[\"ofps\"]}")
print(f"SPP={c[\"final_spp\"]}")
print(f"SLICES={c[\"slices\"]}")
print(f"HFOV={c[\"hfov\"]}")
print(f"FOG={c[\"fog_density\"]}")
print(f"MIST={c[\"mist_density\"]}")
print(f"WATER={1 if c.get(\"water\", True) else 0}")
print(f"DEADLINE={c.get(\"deadline_sec\", 0)}")
print(f"OUTMP4={c.get(\"output_mp4\", \"out/final_video.mp4\")}")
')"

$PY gen/archive.py out/final out/arc "$NFR" &
ARCHIVER=$!
trap 'kill $ARCHIVER 2>/dev/null || true' EXIT

ARGS=(--quiet --frames "0:${NFR}:1" --w "$W" --h "$H" --spp "$SPP" --slices "$SLICES" --fps "$FPS" --ofps "$OFPS" --fov "$HFOV" --fog "$FOG" --mist "$MIST" --skip --out out/final)
[[ "$WATER" == "0" ]] && ARGS+=(--nowater)
if [[ -f config/spp.txt && -f config/ms.txt && "$DEADLINE" -gt 0 ]]; then
  ARGS+=(--sppfile config/spp.txt --msfile config/ms.txt --deadline "$DEADLINE")
fi

caffeinate -is ./out/render "${ARGS[@]}"
wait $ARCHIVER
$PY gen/finish.py "$OUTMP4"

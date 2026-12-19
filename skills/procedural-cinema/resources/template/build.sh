#!/bin/zsh
set -e
cd "${0:a:h}"
mkdir -p out
if [[ "$1" != "--no-oidn" && -d vendor/oidn/lib ]]; then
  clang++ -std=c++17 -O3 -fobjc-arc -Wno-vla -Wno-deprecated \
    -Ivendor/oidn/include -Lvendor/oidn/lib -lOpenImageDenoise \
    -Wl,-rpath,@executable_path/../vendor/oidn/lib \
    -framework Metal -framework Foundation -framework Accelerate \
    src/main.mm -o out/render
else
  echo "Building out/render without OIDN (install OIDN via ./setup.sh for hardware denoising)"
  clang++ -std=c++17 -O3 -fobjc-arc -Wno-vla -Wno-deprecated -DNO_OIDN \
    -framework Metal -framework Foundation -framework Accelerate \
    src/main.mm -o out/render
fi

#!/usr/bin/env bash
set -euo pipefail

SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_DIR="${HOME}/.agents/skills/custom-light-shaders"
LINK_DIR="${HOME}/.gemini/config/skills/custom-light-shaders"

mkdir -p "$(dirname "${TARGET_DIR}")" "$(dirname "${LINK_DIR}")"
if [ -d "${TARGET_DIR}" ] && [ ! -L "${TARGET_DIR}" ]; then
  echo "Skill already exists at ${TARGET_DIR} — remove it first if reinstalling."
  exit 1
fi
cp -R "${SKILL_DIR}" "${TARGET_DIR}"
ln -sfn "${TARGET_DIR}" "${LINK_DIR}"
echo "Installed custom-light-shaders -> ${LINK_DIR}"

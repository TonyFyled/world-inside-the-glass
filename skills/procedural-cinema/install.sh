#!/bin/zsh
# Install procedural-cinema into ~/.agents/skills/procedural-cinema and symlink across standard agent locations.
# Usage: ./install.sh [--project /path/to/repo]
set -e
SRC="${0:a:h}"
NAME="procedural-cinema"
CANON="$HOME/.agents/skills/$NAME"

mkdir -p "$HOME/.agents/skills"
if [[ "$SRC" != "$CANON" ]]; then
  rm -rf "$CANON"
  cp -R "$SRC" "$CANON"
fi
chmod +x "$CANON/install.sh" "$CANON/scripts/"*.py "$CANON/resources/template/"*.sh 2>/dev/null || true

TARGETS=(
  "$HOME/.gemini/config/skills"   # Antigravity global skills
  "$HOME/.claude/skills"          # Claude Code global skills
  "$HOME/.codex/skills"           # OpenAI Codex global skills
  "$HOME/.gemini/skills"          # Gemini CLI global skills
)

if [[ "$1" == "--project" && -n "$2" ]]; then
  TARGETS+=("$2/.agents/skills")
fi

for dir in "${TARGETS[@]}"; do
  mkdir -p "$dir"
  link="$dir/$NAME"
  if [[ -L "$link" || -e "$link" ]]; then
    rm -rf "$link"
  fi
  ln -s "$CANON" "$link"
  echo "Linked $link -> $CANON"
done

echo "Installed '$NAME' canonically at $CANON."

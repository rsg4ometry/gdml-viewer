#!/usr/bin/env bash
# Assembles the GitHub Pages site into _site/ (or the directory given).
# Optional: RELEASE_JSON=path to a release.json with the release to offer.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-$root/_site}"
rm -rf "$out"
mkdir -p "$out"
cp "$root"/site/* "$out"/
cp "$root/docs/screenshot.png" "$root/public/icon.svg" "$out"/
if [ -n "${RELEASE_JSON:-}" ] && [ -s "$RELEASE_JSON" ]; then
  cp "$RELEASE_JSON" "$out/release.json"
fi
touch "$out/.nojekyll"
echo "site assembled in $out"

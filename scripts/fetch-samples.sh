#!/usr/bin/env bash
# Downloads the two synthetic CC0 CT phantoms (sources: sample-data/README.md)
# into public/samples/ so the build publishes them next to the app, and checks
# each file against a pinned SHA-256. The ZIPs are ignored by Git (*.zip).
# Used by the GitHub Pages workflow; optional locally (`npm run samples:fetch`).
set -euo pipefail

cd "$(dirname "$0")/.."
OUT=public/samples
mkdir -p "$OUT"

BASE=https://www.innerscene.com/api/library
fetch_sample() {
  local name=$1 slug=$2 sha=$3
  local target="$OUT/$name"
  if [[ -f "$target" ]] && echo "$sha  $target" | shasum -a 256 -c --status; then
    echo "ok (cached) $name"
    return
  fi
  curl -sSfL --retry 3 --max-time 120 -o "$target.part" "$BASE/$slug/download"
  if ! echo "$sha  $target.part" | shasum -a 256 -c --status; then
    rm -f "$target.part"
    echo "SHA-256 mismatch for $name: the source file changed. Review it, then update the hash." >&2
    exit 1
  fi
  mv "$target.part" "$target"
  echo "ok $name"
}

fetch_sample CTA_HEAD_PHANTOM.zip \
  head-and-neck-ct-angiogram-phantom-with-a-7-mm-aneurysm-at-t-760e55a2 \
  1e2b2c7c42b94e37ff89f02d83335af3d286c518e60c34ad16a0ba23217054e5
fetch_sample CT_CHEST_ABDOMEN_PHANTOM.zip \
  chest-and-abdomen-ct-angiogram-phantom-132-slices-2-5-mm-apa-5d78c301 \
  ac4509e52fa61c2fc5c8083ffb21b224da546cabc9189e1f6a02f91e57be685d

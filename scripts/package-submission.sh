#!/usr/bin/env bash
# Builds the submission archive: the committed source code, tests and
# documentation, without node_modules, build output, sample DICOM data,
# recorded videos or presentation notes (see .gitattributes).
# Only committed files are packed; uncommitted changes are listed and left out.
set -euo pipefail

cd "$(dirname "$0")/.."
OUT=DICOM-WebVR-3D-submission.zip

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Note: these uncommitted changes are NOT included in the archive:" >&2
  git status --short >&2
fi

rm -f "$OUT"
git archive --format=zip --prefix=DICOM-WebVR-3D/ -o "$OUT" HEAD

files=$(unzip -Z1 "$OUT" | grep -vc '/$')
size=$(du -h "$OUT" | cut -f1)
echo "Wrote $OUT ($size, $files files, commit $(git rev-parse --short HEAD))"

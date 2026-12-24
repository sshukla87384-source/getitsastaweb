#!/usr/bin/env bash
# 3D source → website ki files. Pehli baar: npm install (isi folder mein).
set -euo pipefail
cd "$(dirname "$0")"
ESBUILD="${ESBUILD:-./node_modules/.bin/esbuild}"
"$ESBUILD" hero.js --bundle --minify --format=esm --target=es2020 --legal-comments=eof --outfile=../public/assets/hero3d.js
"$ESBUILD" studio.js --bundle --minify --format=iife --outfile=dist/studio.js --log-level=warning

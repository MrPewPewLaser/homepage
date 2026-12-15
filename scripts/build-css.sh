#!/usr/bin/env bash
# Build static/css/app.css from web/app.css with the Tailwind standalone CLI and daisyUI.
#
#   scripts/build-css.sh          one minified build
#   scripts/build-css.sh --watch  rebuild on change
#
# The tools are pinned and downloaded to .tools/ on first use. The built CSS is committed, so
# this is only needed after changing markup or CSS, not to build the Go binary.
set -euo pipefail

TAILWIND_VERSION=4.3.5
DAISYUI_VERSION=5.8.3

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
tools="$root/.tools"

sha256() {
  if command -v sha256sum >/dev/null; then
    sha256sum "$1" | cut -d' ' -f1
  else
    shasum -a 256 "$1" | cut -d' ' -f1
  fi
}

# fetch NAME URL SHA256: make sure .tools/NAME exists with the pinned checksum.
fetch() {
  local file="$tools/$1" url=$2 want=$3 got
  if [[ -f $file && $(sha256 "$file") == "$want" ]]; then
    return
  fi
  echo "Downloading $url" >&2
  curl -fsSL -o "$file.tmp" "$url"
  got=$(sha256 "$file.tmp")
  if [[ $got != "$want" ]]; then
    rm -f "$file.tmp"
    echo "Checksum mismatch for $url" >&2
    echo "  expected $want" >&2
    echo "  got      $got" >&2
    exit 1
  fi
  mv "$file.tmp" "$file"
}

# Checksums are from the release's sha256sums.txt.
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)
    tailwind=tailwindcss-linux-x64
    tailwind_sha=e47695cee3f0d90623a91f3939b08bdee610eb5ad99340adff9d4145b284d6cc
    ;;
  Linux-aarch64)
    tailwind=tailwindcss-linux-arm64
    tailwind_sha=ffcd0d21dbd7c605dc12743ff0c0b47debc963c86b399674084c1c8f2c96ecad
    ;;
  Darwin-arm64)
    tailwind=tailwindcss-macos-arm64
    tailwind_sha=f3f4f5d1727e2b693b8f1c9a1492b5dd87008c86ea286bee1589cb458e6235fc
    ;;
  Darwin-x86_64)
    tailwind=tailwindcss-macos-x64
    tailwind_sha=a63702686a3ed048b3135d84a73be49ea9d47f880c9b20e54b3ef60934ad8cdf
    ;;
  *)
    echo "No pinned Tailwind build for $(uname -s)-$(uname -m); add its line from" >&2
    echo "https://github.com/tailwindlabs/tailwindcss/releases/download/v$TAILWIND_VERSION/sha256sums.txt" >&2
    exit 1
    ;;
esac

mkdir -p "$tools" "$root/static/css"
fetch "$tailwind" \
  "https://github.com/tailwindlabs/tailwindcss/releases/download/v$TAILWIND_VERSION/$tailwind" \
  "$tailwind_sha"
chmod +x "$tools/$tailwind"
fetch daisyui.mjs \
  "https://github.com/saadeghi/daisyui/releases/download/v$DAISYUI_VERSION/daisyui.mjs" \
  b1e758e7a719ca213ec51b2ebcc58678dd5b79a845b2853cb8a7426b53680762
fetch daisyui-theme.mjs \
  "https://github.com/saadeghi/daisyui/releases/download/v$DAISYUI_VERSION/daisyui-theme.mjs" \
  e3dc6a029c5e98dadb1eb108aa7559dfc6dbe35b0334677093ce044f93e3197c

cd "$root"
exec "$tools/$tailwind" --input web/app.css --output static/css/app.css --minify "$@"

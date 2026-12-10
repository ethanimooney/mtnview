#!/bin/sh
# Download & convert the 6 full-length mountain Apple Aerials locally for personal TV use.
# Modes:
#   ./scripts/download-aerials.sh            -> 6 fast-start 720p MP4 videos in app/assets/aerials/
#   ./scripts/download-aerials.sh --stills   -> 6 lightweight 1080p JPEG stills + manifest.json (ideal for Samsung .wgt flash limits)
# Pass --force with either mode to regenerate existing files.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT/app/assets/aerials"
MODE="video"
FORCE=""
for arg in "$@"; do
  case "$arg" in
    --stills) MODE="stills" ;;
    --force) FORCE="--force" ;;
  esac
done
mkdir -p "$OUT_DIR"

# Remove any legacy non-mountain Aerials
rm -f "$OUT_DIR/hawaii-coast.mp4" "$OUT_DIR/hawaii-peaks.mp4" "$OUT_DIR/sf-headlands.mp4" "$OUT_DIR/sf-bay.mp4"

extract_still() {
  src="$1"
  dst="$2"
  if command -v ffmpeg >/dev/null 2>&1; then
    ffmpeg -y -loglevel error -ss 12 -i "$src" -frames:v 1 -vf "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080" -q:v 3 "$dst"
  elif [ -x /usr/bin/swift ]; then
    /usr/bin/swift - "$src" "$dst" << 'SWIFT'
import AVFoundation
import ImageIO
import UniformTypeIdentifiers
import Foundation

let srcURL = URL(fileURLWithPath: CommandLine.arguments[1])
let dstURL = URL(fileURLWithPath: CommandLine.arguments[2])
let asset = AVURLAsset(url: srcURL)
let gen = AVAssetImageGenerator(asset: asset)
gen.appliesPreferredTrackTransform = true
gen.maximumSize = CGSize(width: 1920, height: 1080)
let t = CMTime(seconds: 12, preferredTimescale: 600)
let cg = try gen.copyCGImage(at: t, actualTime: nil)
guard let dest = CGImageDestinationCreateWithURL(dstURL as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else {
  exit(1)
}
CGImageDestinationAddImage(dest, cg, [kCGImageDestinationLossyCompressionQuality: 0.86] as CFDictionary)
guard CGImageDestinationFinalize(dest) else { exit(1) }
SWIFT
  else
    echo "Error: --stills requires ffmpeg or macOS /usr/bin/swift." >&2
    exit 1
  fi
}

if [ "$MODE" = "stills" ]; then
  make_still() {
    name="$1"
    url="$2"
    out="$OUT_DIR/${name}.jpg"
    mp4="$OUT_DIR/${name}.mp4"
    tmp="/tmp/aerial_still_${name}.mov"
    if [ -f "$out" ] && [ "$FORCE" != "--force" ]; then
      echo "Keeping existing $name.jpg ($(du -h "$out" | awk '{print $1}'))"
      return
    fi
    if [ -f "$mp4" ]; then
      echo "Extracting 1080p still from local $name.mp4..."
      extract_still "$mp4" "$out"
    else
      echo "Downloading $name to extract still..."
      curl -sL --max-time 300 -o "$tmp" "$url"
      extract_still "$tmp" "$out"
      rm -f "$tmp"
    fi
    ls -lh "$out"
  }

  make_still "yosemite-valley" "https://sylvan.apple.com/Videos/Y004_C015_SDR_2K_AVC.mov"
  make_still "yosemite-forest" "https://sylvan.apple.com/Videos/Y005_C003_SDR_2K_AVC.mov"
  make_still "yosemite-peaks" "https://sylvan.apple.com/Videos/Y003_C009_SDR_2K_AVC.mov"
  make_still "yosemite-ridge" "https://sylvan.apple.com/Videos/Y002_C013_SDR_2K_AVC.mov"
  make_still "scotland-highlands" "https://sylvan.apple.com/Videos/S006_C007_SDR_2K_AVC.mov"
  make_still "scotland-loch" "https://sylvan.apple.com/Videos/S003_C020_SDR_2K_AVC.mov"

  cat << 'JSON' > "$OUT_DIR/manifest.json"
[
  { "src": "yosemite-valley.jpg", "title": "Yosemite Valley", "sub": "California" },
  { "src": "yosemite-forest.jpg", "title": "Yosemite High Country", "sub": "California" },
  { "src": "yosemite-peaks.jpg", "title": "Sierra Peaks", "sub": "Yosemite" },
  { "src": "yosemite-ridge.jpg", "title": "El Capitan & Cliffs", "sub": "Yosemite" },
  { "src": "scotland-highlands.jpg", "title": "Scottish Highlands", "sub": "Scotland" },
  { "src": "scotland-loch.jpg", "title": "Glencoe & Peaks", "sub": "Scotland" }
]
JSON
  echo "All 6 mountain Aerial stills + manifest.json ready in $OUT_DIR!"
  echo "Bundle into Samsung .wgt with: node scripts/package-tizen.mjs --include-stills"
  exit 0
fi

if [ -x /usr/bin/avconvert ]; then
  CONVERTER="avconvert"
elif command -v ffmpeg >/dev/null 2>&1; then
  CONVERTER="ffmpeg"
else
  echo "Error: requires macOS /usr/bin/avconvert or ffmpeg in PATH." >&2
  exit 1
fi

dl_full() {
  name="$1"
  url="$2"
  tmp="/tmp/aerial_full_${name}.mov"
  out="$OUT_DIR/${name}.mp4"
  if [ -f "$out" ] && [ "$FORCE" != "--force" ]; then
    echo "Keeping existing $name.mp4 ($(du -h "$out" | awk '{print $1}'))"
    return
  fi
  echo "Downloading $name..."
  curl -sL --max-time 300 -o "$tmp" "$url"
  echo "Converting $name to fast-start MP4 ($CONVERTER)..."
  if [ "$CONVERTER" = "avconvert" ]; then
    /usr/bin/avconvert --source "$tmp" --output "$out" --preset Preset1280x720 --replace >/dev/null
  else
    ffmpeg -y -loglevel error -i "$tmp" -vf scale=1280:720 -c:v libx264 -preset fast -crf 22 -movflags +faststart -an "$out"
  fi
  rm -f "$tmp"
  ls -lh "$out"
}

dl_full "yosemite-valley" "https://sylvan.apple.com/Videos/Y004_C015_SDR_2K_AVC.mov"
dl_full "yosemite-forest" "https://sylvan.apple.com/Videos/Y005_C003_SDR_2K_AVC.mov"
dl_full "yosemite-peaks" "https://sylvan.apple.com/Videos/Y003_C009_SDR_2K_AVC.mov"
dl_full "yosemite-ridge" "https://sylvan.apple.com/Videos/Y002_C013_SDR_2K_AVC.mov"
dl_full "scotland-highlands" "https://sylvan.apple.com/Videos/S006_C007_SDR_2K_AVC.mov"
dl_full "scotland-loch" "https://sylvan.apple.com/Videos/S003_C020_SDR_2K_AVC.mov"
echo "All 6 mountain Aerial MP4s ready in $OUT_DIR!"

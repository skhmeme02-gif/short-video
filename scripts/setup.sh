#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Installing Node dependencies (three, puppeteer-core)..."
npm install

echo "==> Installing Python dependencies (edge-tts, numpy)..."
python3 -m pip install -q edge-tts numpy

if [[ "${1:-}" == "--with-reverse" ]]; then
  echo "==> Installing optional reverse-engineering deps (yt-dlp, faster-whisper)..."
  python3 -m pip install -q yt-dlp faster-whisper
fi

mkdir -p web/fonts
if [[ ! -f web/fonts/Poppins-Bold.ttf ]]; then
  curl -sL -o web/fonts/Poppins-Bold.ttf https://github.com/google/fonts/raw/main/ofl/poppins/Poppins-Bold.ttf
fi
if [[ ! -f web/fonts/Poppins-ExtraBold.ttf ]]; then
  curl -sL -o web/fonts/Poppins-ExtraBold.ttf https://github.com/google/fonts/raw/main/ofl/poppins/Poppins-ExtraBold.ttf
fi

echo "==> Running environment & schema checks..."
node src/check.mjs
echo "==> Setup complete! Try: npm run build"

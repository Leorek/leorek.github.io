#!/bin/bash
# The still pictures, one per part of the day, and the share image. Usage: tools/stills.sh [url], with `pnpm dev` running.
cd "$(dirname "$0")/.." && url=${1:-http://localhost:5173/} q='still&date=2027-03-08&hour=' # near the equinox, for the light of an average day, and without a moon
wide=() tall=()
for k in night=23 dawn=7.6 day=12.5 golden=18 sunset=19.4 dusk=20.3; do
  wide+=("${k%=*}.webp=$q${k#*=}@1600x1000")
  tall+=("${k%=*}-tall.webp=$q${k#*=}@430x932")
done
node tools/capture.mjs "$url" public/still "${wide[@]}" &
node tools/capture.mjs "$url" public/still "${tall[@]}" &
node tools/capture.mjs "$url" public "share.jpg=still&date=2026-12-29&hour=16.83@1200x630" &
wait

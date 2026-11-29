#!/bin/bash
# Double-click to run the Stretch Mat Tracker. Keep this window open while using it.
cd "$(dirname "$0")"
(sleep 1; open -a "Google Chrome" "http://localhost:8000" 2>/dev/null || open "http://localhost:8000") &
python3 -m http.server 8000

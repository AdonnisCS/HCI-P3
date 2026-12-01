#!/bin/bash
# Double-click to run the guided stretch routine (tracker view: http://localhost:8000/index.html). Keep this window open.
cd "$(dirname "$0")"
(sleep 1; open -a "Google Chrome" "http://localhost:8000/routine.html" 2>/dev/null || open "http://localhost:8000/routine.html") &
python3 -m http.server 8000

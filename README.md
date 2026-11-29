# Stretch Mat Tracker

Shows which Makey Makey pads are pressed on a drawing of the mat, tracks holds and
combinations, plays music, and listens for voice commands.

## Run it
- Mac: double-click `start-mac.command` (first time: right-click > Open). It opens Chrome at http://localhost:8000.
- Any computer: run `python3 -m http.server 8000` in this folder, then open http://localhost:8000 in Chrome or Edge.

Use localhost, not a double-clicked HTML file, so the microphone permission sticks.

## Music
Put your song in this folder named `music.mp3`, or pick a file in the Music card.

## Use it
1. Click **Enable microphone** once and allow access. Voice needs Chrome or Edge and an internet connection.
2. Say **start** (or press Enter / click Start). The music plays and tracking begins.
3. Other commands: **pause**, **resume**, **stop** (shows the summary), **reset**.
4. Keep the tracker tab focused. Makey Makey key presses only reach the active window.

## Pad keys
| Pad | Key |
|---|---|
| Brown start pad (top) | W |
| Purple squares (top left, pair) | Up arrow |
| Grey squares (top right, pair) | Down arrow |
| Red squares (bottom left, pair) | Right arrow |
| Green squares (bottom right, pair) | Left arrow |
| Blue start pad (bottom) | Space |

Paired squares share one input, so the app can't tell which of the two was touched.
To split them, edit `PADS` at the top of the script in `index.html`.

You can test without the mat by pressing these keys on a keyboard.

# Stretch Break — mandatory stretch breaks with a Makey Makey yoga mat

This folder is both a **Chrome extension** and the mat pages it uses.

- **The extension** counts how long you've been actively working (30 seconds by default, for the
  presentation). As a break gets close, your tabs start slouching: the page sags and goes grey,
  and the tab title counts down to the break. Then a full-screen guided stretch opens,
  every other tab locks behind a see-through screen (videos pause), and **the locked tabs do the
  stretch with you**: they lunge, twist, tip into triangle, flip head-down for downward dog and
  sway in tree, following the pose the person is doing on the mat, with the pose in the tab title.
  When the routine ends (capped at 2:30) everything springs back with a "refreshed" note.

## Install the extension
1. Open `chrome://extensions` in Chrome and turn on **Developer mode** (top right).
2. Click **Load unpacked** and choose this folder (the one with `manifest.json`).
3. Pin **Stretch Break** from the puzzle-piece menu so its icon (with the minutes-left badge) shows.
4. Plug in the Makey Makey.

Click the icon for the controls. At the top is the **on/off switch**. The extension starts **off**:
no timer, no breaks, and it doesn't touch any page. **Turn on** starts the countdown.
**Turn off** stops everything right away: it ends any break, closes the break window, and puts
every tab back to normal. When it's on, you also get **Start a break now**, the work interval
(30 seconds for the presentation, up to 1½ hours for real use), **Restart the countdown**, pause
for an hour, and an emergency end.

**Presentation:** leave it off while setting up. When you're ready, open a normal tab (like a
Google Doc), click the icon, and click **Turn on**. About 12 seconds in the tabs start slouching,
and at 30 seconds the break opens. Turn it off when you're done demoing.

How it behaves:
- Only active time counts. If the computer is idle for a minute it stops counting, and being away
  10+ minutes resets the timer (you already had a break).
- One minute before a break you get a notification (for intervals over 2 minutes).
- Only one break window can exist at a time. If a break is waiting and nobody has started it, no
  new break or countdown begins until that one is finished.
- During a break, closing the break window reopens it, and switching to another Chrome window
  brings it back to the front, because the mat's key presses only reach the focused window.
- Finishing the routine, or hitting the 2:30 cap, unlocks your tabs immediately. The music keeps
  playing until you click **Back to work**.

The extension files are `manifest.json`, `background.js` (timer and break control), `content.js`
(the slouching, lock screen and pose-copying on other tabs), `popup.html` / `popup.js` (toolbar
menu) and `icons/`.

## The pages

- **`routine.html` — guided routine (for the presentation).** A calm voice walks the user through a
  ~2-minute, 10-pose stretch over relaxing music, always keeping one foot on the end zone.
- **`index.html` — tracker.** Shows which pads are pressed, tracks holds and combinations
  (useful for wiring checks before the demo). Add `?break` to the routine URL to preview break mode.

## Guided routine
The mat drawing on screen is `mat.png`; the invisible pad outlines that light up on top of it are
positioned to match it (in `routine.html` and `index.html`). If you change the artwork, keep the
pads in the same places or adjust those outlines.

Calm music plays from the first second while a recorded voice talks the user through ten poses.
The mat checks hands and feet for each pose, a ring fills while they hold it, and the music swells
on a breathing screen at the end. The voice dips the music while it speaks.

**End zone rule:** the end pads are the ground for the Makey Makey, so every pose keeps at least one
foot on the end zone the user started on. Start on **either** end — the app detects which one
(bottom/SPACE or top/W), flips the mat drawing so that end is at the bottom, and swaps every color
in the instructions to match. If that foot comes off, the ring pauses and the voice reminds them to
keep their feet on the zone at the end of the mat.

Pad slots, relative to the person: **A** = their end zone, **near left/right** = the squares
closest to them, **far left/right** = the squares at the other end.

| # | Pose | Needs | From bottom (SPACE) end | From top (W) end | Hold |
|---|---|---|---|---|---|
| 1 | Find the end zone | A | bottom end zone | top end zone | 6 s |
| 2 | Crescent lunge, right | A + near right | green | pink | 8 s |
| 3 | Lunge twist, right | A + near right + near left (hand) | green + peach | pink + coral | 8 s |
| 4 | Triangle, right | A + near right + far right (hand) | green + coral | pink + peach | 8 s |
| 5 | Downward dog | A (both feet) + far left + far right | pink + coral | green + peach | 10 s |
| 6 | Crescent lunge, left | A + near left | peach | coral | 8 s |
| 7 | Lunge twist, left | A + near left + near right (hand) | peach + green | coral + pink | 8 s |
| 8 | Triangle, left | A + near left + far left (hand) | peach + pink | coral + green | 8 s |
| 9 | Tree | A only | bottom end zone | top end zone | 8 s |
| 10 | Closing breath | A only | bottom end zone | top end zone | 7 s |

A smooth run takes about two minutes. The whole break is capped at **2:30**: at 2:05, if the person
hasn't reached the last pose, the guide says "We're nearly out of time…" and skips to the closing
breath, and at 2:30 it ends no matter what. The ending says "Congratulations on completing your
stretch break. You may now get back to your computer, or continue stretching on your own."  Change these in `timing` in the routine data. To
start, the person just steps onto an end pad (or press Begin / Enter). If the pose breaks, the ring pauses (it doesn't reset). If a
pose isn't found within 40 s it moves on automatically.

Presenter controls: **Enter** start / pause · **N** skip pose · **Esc** restart. With the mic on,
say "start", "pause", "resume", "skip" or "restart". **Settings** has a quick demo length, voice
choice (with a sample button), music file, music and voice volume, and the slip filter.
**Export results** on the final screen saves per-pose timing (time to find the pose, wobbles,
end-zone foot losses) as JSON for your evaluation.

### Voice
The guide's lines are pre-recorded with Kokoro, an open-source natural-sounding voice, in the
`voice/` folder. Any line without a
recording falls back to the browser's built-in voice.

All poses and wording live in the `routine-data` block in `routine.html`; the page's code is in `routine.js`. After changing any
wording, re-record with `python3 tools/make_voice.py` (setup notes at the top of that file);
only changed lines are re-recorded. You could also replace the mp3s with your own recordings.

Before presenting: run the tracker (`index.html`, via the local server below) once to confirm every pad lights up.

## Run the pages without the extension
- Mac: double-click `start-mac.command` (first time: right-click > Open). It opens the guided routine in Chrome.
- Any computer: run `python3 -m http.server 8000` in this folder, then open http://localhost:8000/routine.html (or /index.html for the tracker) in Chrome or Edge.

Use localhost, not a double-clicked HTML file, so the microphone permission sticks.

## Music
Put your song in this folder named `music.mp3`, or pick a file in the Music card.

## Use it
1. Click **Enable microphone** once and allow access. Voice needs Chrome or Edge and an internet connection.
2. Step onto either end zone, or say **start** (or press Enter / click Start). The music plays and tracking begins.
3. Other commands: **pause**, **resume**, **stop** (shows the summary), **reset**.
4. Keep the tracker tab focused. Makey Makey key presses only reach the active window.

## Pad keys
| Pad | Key |
|---|---|
| Top end zone (silver strip) | W |
| Pink squares (top left, pair) | Up arrow |
| Coral squares (top right, pair) | Down arrow |
| Peach squares (bottom left, pair) | Right arrow |
| Green squares (bottom right, pair) | Left arrow |
| Bottom end zone (silver strip) | Space |

Each color is a pair of squares at two distances (for different heights) wired to the same
input, so touching either one counts the same. To change which key a pad uses, edit `PADS` in `routine.js` and in the script in `index.html`.

You can test without the mat by pressing these keys on a keyboard.

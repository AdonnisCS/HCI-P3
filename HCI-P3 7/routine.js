// Guided stretch routine — logic for routine.html (kept in its own file so it can run inside the Chrome extension).
const DATA = JSON.parse(document.getElementById('routine-data').textContent);
const ROUTINE = DATA.steps;
const LIMIT_MS = DATA.timing.limitSeconds * 1000;      // hard cap for the whole break
const WRAP_MS = DATA.timing.wrapUpAtSeconds * 1000;    // skip ahead to the closing pose after this
// Opened by the Chrome extension as a mandatory break (or with ?break in the URL to preview it).
const IN_EXTENSION = !!(window.chrome && chrome.runtime && chrome.runtime.id);
const BREAK_MODE = IN_EXTENSION || new URLSearchParams(location.search).has('break');
function tellExtension(msg) { if (IN_EXTENSION) { try { chrome.runtime.sendMessage(msg); } catch {} } }

// Makey Makey mapping — same as index.html.
const PADS = [
  { id: 'w',     code: 'KeyW',       color: '#c9ccd3', name: 'top end zone' },
  { id: 'up',    code: 'ArrowUp',    color: '#c56aa0', name: 'pink squares' },
  { id: 'down',  code: 'ArrowDown',  color: '#ec8877', name: 'coral squares' },
  { id: 'right', code: 'ArrowRight', color: '#f6be96', name: 'peach squares' },
  { id: 'left',  code: 'ArrowLeft',  color: '#96dcb0', name: 'green squares' },
  { id: 'space', code: 'Space',      color: '#c9ccd3', name: 'bottom end zone' },
];
const BY_CODE = Object.fromEntries(PADS.map(p => [p.code, p]));
const BY_ID = Object.fromEntries(PADS.map(p => [p.id, p]));

// Stick figures (viewBox 240 x 160, ground at y = 154). The teal arc marks the grounded foot.
const FIGS = {
  mountain: `<circle cx="120" cy="26" r="13"/><path d="M120 42 V98 M120 54 L106 96 M120 54 L134 96 M120 98 L113 152 M120 98 L127 152"/>`,
  lunge:    `<circle cx="116" cy="32" r="12"/><path d="M40 152 L108 106 L158 106 L158 152 M108 106 L114 48 M114 52 L126 6 M114 52 L104 8"/><ellipse class="groundfoot" cx="40" cy="152" rx="14" ry="6"/>`,
  twist:    `<circle cx="170" cy="72" r="11"/><path d="M40 152 L108 108 L158 108 L158 152 M108 108 L152 84 M152 84 L180 150 M152 84 L138 16"/><ellipse class="groundfoot" cx="40" cy="152" rx="14" ry="6"/>`,
  triangle: `<circle cx="196" cy="70" r="11"/><path d="M40 152 L120 100 L200 152 M120 100 L176 80 M176 80 L196 146 M176 80 L160 10"/><ellipse class="groundfoot" cx="40" cy="152" rx="14" ry="6"/>`,
  dog:      `<circle cx="78" cy="128" r="12"/><path d="M46 152 L120 64 L186 152"/><ellipse class="groundfoot" cx="186" cy="152" rx="14" ry="6"/>`,
  tree:     `<circle cx="120" cy="28" r="13"/><path d="M120 44 V100 M120 56 L104 72 L120 66 M120 56 L136 72 L120 66 M120 100 V152 M120 100 L148 120 L122 130"/><ellipse class="groundfoot" cx="120" cy="152" rx="14" ry="6"/>`,
  prayer:   `<circle cx="120" cy="26" r="13"/><path d="M120 42 V98 M120 54 L104 76 L120 70 M120 54 L136 76 L120 70 M120 98 L113 152 M120 98 L127 152"/><ellipse class="groundfoot" cx="120" cy="152" rx="20" ry="6"/>`,
};

const $ = s => document.querySelector(s);
const now = () => performance.now();
const clock = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const pick = a => a[Math.floor(Math.random() * a.length)];
const andList = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);

// ---------------------------------------------------------------------------
// Which end is the ground. Decided when the first pose is found; flips the mat
// drawing and every color name in the instructions.
// ---------------------------------------------------------------------------
let side = null;                       // 'space' | 'w' | null (not decided yet)
const fill = (text, s = side) => s ? text.replace(/\{(\w+)\}/g, (m, k) => DATA.sides[s].names[k] ?? m) : text;
function padsFor(slots, s = side) {
  // Before the ground is chosen, "A" means either end pad.
  return slots.map(k => s ? DATA.sides[s].pads[k] : (k === 'A' ? 'END' : null)).filter(Boolean);
}
function setSide(s) {
  side = s;
  const flip = s === 'w';
  $('#matBody').setAttribute('transform', flip ? 'rotate(180 480 1280)' : '');
  $('#lblNear').textContent = s ? 'your end zone' : 'bottom end zone';
  $('#lblFar').textContent = s ? 'far end' : 'top end zone';
  $('#lblRight').textContent = s ? '' : 'start at either end zone';
  renderMat();
}

// ---------------------------------------------------------------------------
// Pad input with a slip filter (a break shorter than filterMs still counts as held)
// ---------------------------------------------------------------------------
let filterMs = 200;
const raw = new Set(), held = new Set(), pendingRelease = new Map();
let slipListener = null;

function physDown(pad) {
  raw.add(pad.id);
  const pr = pendingRelease.get(pad.id);
  if (pr) { clearTimeout(pr); pendingRelease.delete(pad.id); slipListener && slipListener(pad.id); }
  else held.add(pad.id);
  renderMat();
}
function physUp(pad) {
  raw.delete(pad.id);
  if (held.has(pad.id) && !pendingRelease.has(pad.id)) {
    const done = () => { pendingRelease.delete(pad.id); held.delete(pad.id); renderMat(); };
    if (filterMs <= 0) done(); else pendingRelease.set(pad.id, setTimeout(done, filterMs));
  }
  renderMat();
}
const isHeld = id => id === 'END' ? (held.has('w') || held.has('space')) : held.has(id);

addEventListener('keydown', e => {
  const pad = BY_CODE[e.code];
  if (pad) {
    e.preventDefault();
    // A Makey Makey pad that is held keeps sending repeat key events, so a pad that was already
    // pressed before this window got focus is still picked up as soon as the window is in front.
    if (!raw.has(pad.id)) physDown(pad);
    // Stepping onto either end pad starts the routine (counts as a user gesture, so audio may play).
    if (phase === 'idle' && (pad.id === 'w' || pad.id === 'space')) startRoutine();
    return;
  }
  if (e.target.closest && e.target.closest('input, select')) return;
  if (e.code === 'Enter') { e.preventDefault(); phase === 'routine' ? togglePause() : startRoutine(); }
  else if (e.code === 'KeyN') skipStep();
  else if (e.code === 'Escape') restart();
}, true);
addEventListener('keyup', e => { const pad = BY_CODE[e.code]; if (pad) { e.preventDefault(); physUp(pad); } }, true);
addEventListener('blur', () => { for (const id of [...raw]) physUp(BY_ID[id]); });
document.addEventListener('click', e => { const b = e.target.closest('button'); if (b) b.blur(); });
document.addEventListener('change', e => { if (e.target.matches('select')) e.target.blur(); });

// ---------------------------------------------------------------------------
// Audio: music bed (plays the whole routine), voice ducking, soft chimes
// ---------------------------------------------------------------------------
let actx = null;
function ctx() { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); return actx; }
function chime(freqs = [660, 990], gain = 0.06) {
  try {
    const c = ctx(), t = c.currentTime;
    freqs.forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t + i * 0.12);
      g.gain.linearRampToValueAtTime(gain, t + i * 0.12 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 2.2);
      o.connect(g).connect(c.destination); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 2.3);
    });
  } catch {}
}

const music = new Audio();
music.loop = true; music.preload = 'auto';
let hasSong = false, fadeTimer = null, padNodes = null, musicLevel = 0; // musicLevel: 0..1 multiplier of the volume slider
music.addEventListener('canplaythrough', () => { hasSong = true; if ($('#songName').textContent.startsWith('Looking')) $('#songName').textContent = 'Using music.mp3'; });
music.addEventListener('error', () => { if (!hasSong) $('#songName').textContent = 'music.mp3 not found — a built-in ambient track will play instead.'; });
music.src = 'music.mp3';
$('#songFile').onchange = e => { const f = e.target.files[0]; if (!f) return; music.src = URL.createObjectURL(f); hasSong = true; $('#songName').textContent = 'Using ' + f.name; };
const sliderVol = () => +$('#volume').value;
$('#volume').oninput = () => applyMusicLevel();

// Levels relative to the volume slider.
const LEVEL = { bed: 0.75, ducked: 0.35, full: 1 };
let musicTarget = 0;
function applyMusicLevel() {
  if (fadeTimer) return;
  music.volume = Math.min(1, sliderVol() * musicLevel);
  if (padNodes) padNodes.master.gain.value = 0.16 * sliderVol() * musicLevel;
}
function fadeMusic(level, ms = 1200, then) {
  musicTarget = level;
  clearInterval(fadeTimer);
  const start = musicLevel, t0 = now();
  fadeTimer = setInterval(() => {
    const k = Math.min(1, (now() - t0) / ms);
    musicLevel = start + (level - start) * k;
    music.volume = Math.max(0, Math.min(1, sliderVol() * musicLevel));
    if (padNodes) padNodes.master.gain.value = 0.16 * sliderVol() * musicLevel;
    if (k >= 1) { clearInterval(fadeTimer); fadeTimer = null; then && then(); }
  }, 40);
}
function startMusic() {
  stopAmbientPad();
  musicLevel = 0;
  if (hasSong) {
    music.volume = 0;
    try { music.currentTime = 0; } catch {}
    music.play().then(() => { $('#nowPlaying').textContent = '♪ music playing'; $('#nowPlaying').className = 'on'; fadeMusic(speaking ? LEVEL.ducked : LEVEL.bed, 3000); })
      .catch(() => { startAmbientPad(); fadeMusic(LEVEL.bed, 3000); });
  } else { startAmbientPad(); fadeMusic(LEVEL.bed, 3000); }
}
function pauseMusic() { fadeMusic(0, 500, () => { music.pause(); if (actx && padNodes) actx.suspend(); }); }
function resumeMusic() { if (padNodes && actx) actx.resume(); if (hasSong && !padNodes) music.play().catch(() => {}); fadeMusic(LEVEL.bed, 1200); }
function stopMusic(ms = 2500) {
  fadeMusic(0, ms, () => { music.pause(); stopAmbientPad(); $('#nowPlaying').textContent = '♪ music off'; $('#nowPlaying').className = ''; });
}
// While the guide speaks, the music dips so the instructions are clear.
function duck(on) { if (phase === 'routine' && !paused && musicTarget > 0) fadeMusic(on ? LEVEL.ducked : LEVEL.bed, on ? 400 : 1500); }

// Gentle synthesized chord pad, used only if no music file is available.
function startAmbientPad() {
  try {
    const c = ctx();
    const master = c.createGain(); master.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
    lp.connect(master).connect(c.destination);
    const oscs = [130.81, 196.0, 246.94, 293.66, 392.0].map((f, i) => {
      const o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = f; o.detune.value = (i - 2) * 4;
      g.gain.value = 0.18; lfo.frequency.value = 0.07 + i * 0.03; lg.gain.value = 0.12;
      lfo.connect(lg).connect(g.gain); o.connect(g).connect(lp); o.start(); lfo.start();
      return [o, lfo];
    }).flat();
    padNodes = { master, oscs };
    $('#nowPlaying').textContent = '♪ ambient music'; $('#nowPlaying').className = 'on';
  } catch {}
}
function stopAmbientPad() {
  if (!padNodes) return;
  const { master, oscs } = padNodes; padNodes = null;
  try { const t = actx.currentTime; master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(0, t + 0.5); oscs.forEach(o => o.stop(t + 0.6)); } catch {}
}

// ---------------------------------------------------------------------------
// Voice: pre-recorded natural clips (voice/manifest.js), browser voice fallback
// ---------------------------------------------------------------------------
const CLIPS = window.VOICE_CLIPS || {};          // { voiceName: { text: path } }
const synth = window.speechSynthesis;
let browserVoices = [], voiceChoice = '', speakToken = 0, speaking = false, voiceEl = null;
const CLIP_LABELS = { bf_emma: 'Calm guide — British (recorded)' };
const PREFERRED_TTS = ['Ava (Premium)', 'Zoe (Premium)', 'Samantha (Enhanced)', 'Ava (Enhanced)', 'Google UK English Female', 'Microsoft Aria Online', 'Microsoft Jenny', 'Samantha'];

function buildVoiceMenu() {
  const sel = $('#voiceSel'), keep = sel.value;
  if (synth) browserVoices = synth.getVoices().filter(v => v.lang && v.lang.startsWith('en'));
  const opts = Object.keys(CLIPS).map(k => `<option value="clip:${k}">${CLIP_LABELS[k] || k}</option>`);
  browserVoices.forEach((v, i) => opts.push(`<option value="tts:${i}">Browser: ${v.name}</option>`));
  sel.innerHTML = opts.join('') || '<option value="tts:-1">Browser default voice</option>';
  let val = [...sel.options].some(o => o.value === keep) ? keep : null;
  if (!val && Object.keys(CLIPS).length) val = 'clip:' + (CLIPS.bf_emma ? 'bf_emma' : Object.keys(CLIPS)[0]);
  if (!val) for (const n of PREFERRED_TTS) { const i = browserVoices.findIndex(v => v.name.includes(n)); if (i >= 0) { val = 'tts:' + i; break; } }
  sel.value = val || sel.options[0].value;
  voiceChoice = sel.value;
  $('#voiceNote').textContent = Object.keys(CLIPS).length ? '' :
    'Pre-recorded voices not found (voice/ folder). Using the browser voice — on a Mac, downloading a "Premium" voice in System Settings › Accessibility › Spoken Content makes it far more natural.';
}
if (synth) synth.onvoiceschanged = buildVoiceMenu;
$('#voiceSel').onchange = e => { voiceChoice = e.target.value; };
$('#btnTestVoice').onclick = () => { ctx(); speak([DATA.lines.sample]); };

function clipFor(text) {
  if (!voiceChoice.startsWith('clip:')) return null;
  const set = CLIPS[voiceChoice.slice(5)];
  return set && set[text] ? 'voice/' + set[text] : null;
}
function playOne(text, token) {
  return new Promise(resolve => {
    if (token !== speakToken) return resolve();
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    setTimeout(finish, 4000 + text.split(' ').length * 700);   // safety net
    const clip = clipFor(text);
    const tts = () => {
      if (!synth) return setTimeout(finish, 500 + text.split(' ').length * 350);
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/\.\.\./g, ','));
      const i = +(voiceChoice.split(':')[1]);
      if (voiceChoice.startsWith('tts:') && browserVoices[i]) u.voice = browserVoices[i];
      u.rate = 0.84; u.pitch = 0.94; u.volume = +$('#voiceVol').value;
      u.onend = finish; u.onerror = finish;
      synth.speak(u);
    };
    if (!clip) return tts();
    const a = new Audio(clip); voiceEl = a;
    a.volume = +$('#voiceVol').value;
    a.onended = finish;
    a.onerror = () => token === speakToken ? tts() : finish();
    a.play().catch(() => token === speakToken ? tts() : finish());
  });
}
// Speak one or more lines in order. A newer speak() cancels an older one.
async function speak(lines) {
  const token = ++speakToken;
  if (voiceEl) { voiceEl.pause(); voiceEl = null; }
  synth && synth.cancel();
  speaking = true; duck(true);
  for (const line of lines) { if (token !== speakToken) return; await playOne(line, token); }
  if (token === speakToken) { speaking = false; duck(false); }
}
// Non-essential remarks: only if the guide isn't already talking.
function remark(line) { if (!speaking) speak([line]); }
function stopSpeaking() { speakToken++; speaking = false; if (voiceEl) { voiceEl.pause(); voiceEl = null; } synth && synth.cancel(); }

// ---------------------------------------------------------------------------
// Routine engine
// ---------------------------------------------------------------------------
let phase = 'idle';          // idle | routine | finished
let paused = false, stepIdx = -1, lenScale = 1;
let elapsed = 0, lastTick = now();
let step = null, results = [], wrapped = false, endedBy = null;

function stepPads(s) { return { need: padsFor(s.need), off: padsFor(s.off) }; }
function anchorPad() { return side ? DATA.sides[side].pads.A : 'END'; }

slipListener = id => { if (step && step.matched && stepPads(ROUTINE[stepIdx]).need.includes(id)) step.slips++; };

function startRoutine() {
  if (phase === 'routine') return;
  ctx();                                        // unlock audio on this user gesture
  $('#welcome').classList.remove('show');
  $('#finish').classList.remove('show');
  lenScale = +$('#lengthSel').value;
  phase = 'routine'; paused = false; elapsed = 0; lastTick = now(); results = []; wrapped = false; endedBy = null;
  tellExtension({ type: 'routineStarted' });
  setSide(held.has('space') && !held.has('w') ? 'space' : held.has('w') && !held.has('space') ? 'w' : null);
  startMusic();
  goToStep(0, null);
  renderControls();
}

function goToStep(i, lead) {
  stepIdx = i;
  const s = ROUTINE[i];
  step = { holdMs: Math.round(s.hold * lenScale) * 1000, progress: 0, matched: false, instrDone: false,
           waitMs: 0, firstMatchAt: null, slips: 0, breaks: 0, groundLost: 0, nextCueAt: 14000, lastNudge: 0, startedAt: elapsed };
  $('#kicker').textContent = `Pose ${i + 1} of ${ROUTINE.length}`;
  $('#poseName').textContent = s.name;
  $('#poseText').textContent = fill(s.text);
  $('#figure').innerHTML = `<path class="ground" d="M10 154 H230"/>` + FIGS[s.fig];
  setStatus('Listen…', ''); $('#hint').textContent = '';
  renderMat(); renderRing(); renderSteps();
  tellExtension({ type: 'pose', pose: { name: s.name, fig: s.fig, idx: i, of: ROUTINE.length, mirror: /left/i.test(s.name) } });
  const my = step;
  speak([lead, fill(s.say)].filter(Boolean)).then(() => { if (step === my) step.instrDone = true; });
}

function recordStep(status) {
  const s = ROUTINE[stepIdx];
  results.push({ pose: s.name, status, skipped: status !== 'held', groundEnd: side,
                 secondsToFindPose: step.firstMatchAt == null ? null : +(step.firstMatchAt / 1000).toFixed(1),
                 heldSeconds: +(step.progress / 1000).toFixed(1), slips: step.slips, breaks: step.breaks, groundLost: step.groundLost });
}

function completeStep(skipped) {
  recordStep(skipped ? 'skipped' : 'held');
  if (!skipped) chime([784, 1175]);
  if (stepIdx + 1 < ROUTINE.length) goToStep(stepIdx + 1, skipped ? DATA.lines.moveOn : pick(DATA.praise));
  else finishRoutine('complete');
}

// Near the time limit: skip whatever is left and go straight to the closing pose.
function wrapUp() {
  wrapped = true;
  stopSpeaking();
  if (!side) setSide('space');
  recordStep('cut for time');
  for (let i = stepIdx + 1; i < ROUTINE.length - 1; i++) results.push({ pose: ROUTINE[i].name, status: 'not reached', skipped: true });
  goToStep(ROUTINE.length - 1, DATA.lines.wrapUp);
}

function finishRoutine(how) {
  endedBy = how;
  phase = 'finished'; step = null;
  renderControls(); renderSteps(); renderMat();
  chime([523, 659, 784, 1047], 0.05);
  const done = results.filter(r => !r.skipped).length;
  const wobbles = results.reduce((a, r) => a + r.slips + r.breaks, 0);
  const tile = (v, l) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`;
  $('#finishStats').innerHTML = tile(clock(elapsed), 'total time') + tile(`${done}/${ROUTINE.length}`, 'poses held') +
    tile(wobbles === 0 ? 'Rock solid' : wobbles, wobbles === 0 ? 'steadiness' : wobbles === 1 ? 'wobble' : 'wobbles');
  $('#finishText').textContent = how === 'time'
    ? "That's time. You completed your stretch break — head back to your computer, or keep stretching on your own."
    : 'You completed your stretch break. Head back to your computer, or keep stretching on your own.';
  $('#finish').classList.add('show');
  makeFloaters();
  tellExtension({ type: 'breakDone', summary: { endedBy: how, seconds: Math.round(elapsed / 1000), posesHeld: done, poses: ROUTINE.length, wobbles, groundEnd: side, results } });
  speak([DATA.lines.finish]).then(() => { if (phase === 'finished') fadeMusic(LEVEL.full, 4000); });
}

function skipStep() {
  if (phase !== 'routine' || paused || !step) return;
  stopSpeaking();
  if (stepIdx === 0 && !side) setSide('space');           // skipped before a ground was found: assume the bottom (SPACE) end
  completeStep(true);
}

function togglePause() {
  if (phase !== 'routine') return;
  paused = !paused;
  if (paused) { stopSpeaking(); pauseMusic(); setStatus('Paused — say “resume” or press Enter', 'wait'); }
  else {
    lastTick = now(); resumeMusic();
    const my = step;
    if (!step.instrDone) speak([fill(ROUTINE[stepIdx].say)]).then(() => { if (step === my) step.instrDone = true; });
    else speak([DATA.lines.resume]);
  }
  renderControls();
}

function restart() {
  stopSpeaking(); stopMusic(600);
  phase = 'idle'; paused = false; step = null; stepIdx = -1; elapsed = 0; results = []; wrapped = false;
  setSide(null);
  $('#finish').classList.remove('show');
  $('#welcome').classList.add('show');
  $('#kicker').textContent = 'Ready';
  $('#poseName').textContent = 'Two-minute stretch';
  $('#poseText').textContent = 'Stand on the zone at either end of the mat — keep a foot there the whole time.';
  $('#figure').innerHTML = `<path class="ground" d="M10 154 H230"/>` + FIGS.mountain;
  setStatus('', ''); $('#hint').textContent = '';
  renderControls(); renderSteps(); renderMat(); renderRing();
}

function tick() {
  const t = now(), dt = Math.min(250, t - lastTick); lastTick = t;
  if (phase === 'routine' && !paused && step) {
    elapsed += dt;
    // Time cap: wrap up near two minutes, and end no matter what at the limit.
    if (elapsed >= LIMIT_MS) {
      stopSpeaking(); recordStep('cut for time');
      for (let i = results.length; i < ROUTINE.length; i++) results.push({ pose: ROUTINE[i].name, status: 'not reached', skipped: true });
      finishRoutine('time'); renderRing(); return;
    }
    if (!wrapped && elapsed >= WRAP_MS && stepIdx < ROUTINE.length - 1) { wrapUp(); return; }
    const s = ROUTINE[stepIdx];
    // First pose: whichever end they're standing on becomes the ground.
    if (!side && stepIdx === 0) {
      const w = held.has('w'), sp = held.has('space');
      if (w !== sp) setSide(w ? 'w' : 'space');
    }
    const { need, off } = stepPads(s);
    const grounded = isHeld(anchorPad());
    const ok = need.every(isHeld) && !off.some(isHeld);
    if (ok) {
      if (!step.matched) {
        if (step.firstMatchAt == null) { step.firstMatchAt = elapsed - step.startedAt; chime([660, 990], 0.035); if (step.holdMs >= 7000 && step.instrDone) remark(pick(DATA.holdCues)); }
        else if (step.progress > 0) remark(DATA.lines.backIn);
        step.matched = true;
      }
      step.progress = Math.min(step.holdMs, step.progress + dt);
      setStatus(step.progress < step.holdMs ? 'Holding — breathe slowly' : 'Lovely — listen for the next pose', 'good');
      $('#hint').textContent = '';
      // Holding can start while the guide is still talking, but the pose only ends once she's finished.
      if (step.progress >= step.holdMs && step.instrDone) completeStep(false);
    } else {
      if (step.matched) { step.matched = false; step.breaks++; if (!grounded && side) step.groundLost++; }
      if (side && !grounded) {
        setStatus('Keep your feet on the end zone you started on', 'ground');
        if (step.instrDone && t - step.lastNudge > 8000) { step.lastNudge = t; remark(DATA.lines.ground); }
      } else {
        const missing = need.filter(id => !isHeld(id)), wrong = off.filter(id => isHeld(id));
        const nm = id => id === 'END' ? 'an end zone' : BY_ID[id].name;
        let msg = step.progress > 0 ? 'Come back into the pose' : 'Find the pose';
        if (missing.length) msg += ' — ' + andList(missing.map(nm)) + ' needed';
        if (wrong.length) msg += (missing.length ? '; lift off ' : ' — lift off ') + andList(wrong.map(nm));
        setStatus(msg, 'wait');
        if (step.progress > 0 && step.instrDone && t - step.lastNudge > 8000) { step.lastNudge = t; remark(fill(s.cue)); }
      }
      if (step.progress === 0 && step.instrDone) {
        step.waitMs += dt;
        if (step.waitMs > step.nextCueAt) { step.nextCueAt += 12000; remark(side && !grounded ? DATA.lines.ground : fill(s.cue)); }
        const autoSkip = $('#autoSkip').checked;
        $('#hint').textContent = autoSkip && step.waitMs > 20000 && stepIdx < ROUTINE.length - 1 ? `Moving on in ${Math.ceil((40000 - step.waitMs) / 1000)} s — or press N to skip now` : '';
        if (autoSkip && step.waitMs > 40000 && stepIdx < ROUTINE.length - 1) { stopSpeaking(); if (stepIdx === 0 && !side) setSide('space'); completeStep(true); }
      }
    }
    renderRing();
  }
  $('#clock').textContent = clock(elapsed);
  $('#timeLeft').textContent = phase === 'routine' ? `· ${clock(Math.max(0, LIMIT_MS - elapsed))} left` : '';
}
setInterval(tick, 100);

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function setStatus(text, cls) { const el = $('#status'); el.textContent = text; el.className = cls; }

function renderRing() {
  const C = 326.7;
  if (!step) { $('#ringBar').style.strokeDashoffset = C; $('#ringNum').textContent = '–'; $('#ringSub').textContent = 'seconds'; $('#ring').classList.remove('broken'); return; }
  $('#ringBar').style.strokeDashoffset = C * (1 - step.progress / step.holdMs);
  $('#ringNum').textContent = Math.max(0, Math.ceil((step.holdMs - step.progress) / 1000));
  $('#ringSub').textContent = 'seconds to hold';
  $('#ring').classList.toggle('broken', step.progress > 0 && !step.matched);
}

function renderMat() {
  const s = phase === 'routine' && stepIdx >= 0 ? ROUTINE[stepIdx] : null;
  const { need, off } = s ? stepPads(s) : { need: [], off: [] };
  const anchor = side ? DATA.sides[side].pads.A : null;
  for (const p of PADS) {
    const el = document.querySelector(`.pad[data-pad="${p.id}"]`);
    const isEndTarget = need.includes('END') && (p.id === 'w' || p.id === 'space');
    el.classList.toggle('on', raw.has(p.id));
    el.classList.toggle('target', !!s && (need.includes(p.id) || isEndTarget));
    el.classList.toggle('avoid', !!s && off.includes(p.id));
    el.classList.toggle('anchor', p.id === anchor);
    el.classList.toggle('missing', !!s && p.id === anchor && !held.has(p.id));
  }
  const ul = $('#needs');
  if (!s) {
    ul.innerHTML = PADS.map(p => `<li><span class="sw" style="background:${p.color}"></span>${p.name}<span class="${raw.has(p.id) ? 'ok' : 'no'}">${raw.has(p.id) ? 'pressed' : '·'}</span></li>`).join('');
    return;
  }
  const row = (slot, id, mustBeOff) => {
    const name = id === 'END' ? 'either end zone' : slot === 'A' ? `${BY_ID[id].name} (yours)` : BY_ID[id].name;
    const color = id === 'END' ? '#c9ccd3' : BY_ID[id].color;
    const on = isHeld(id);
    const state = mustBeOff ? (on ? ['bad', 'lift off'] : ['ok', '✓']) : (on ? ['ok', '✓'] : [slot === 'A' && side ? 'bad' : 'no', 'needed']);
    return `<li><span class="sw" style="background:${color}"></span>${mustBeOff ? 'keep off ' : ''}${name}<span class="${state[0]}">${state[1]}</span></li>`;
  };
  ul.innerHTML = s.need.map((k, i) => row(k, need[i], false)).join('') + (side ? s.off.map((k, i) => row(k, off[i], true)).join('') : '');
}

function renderSteps() {
  $('#steps').innerHTML = ROUTINE.map((s, i) => {
    const r = results[i];
    const cls = r ? (r.skipped ? 'skipped' : 'done') : '';
    const w = !r && i === stepIdx && step ? (step.progress / step.holdMs * 100) : 0;
    return `<div class="s ${cls}" title="${s.name}"><i style="${cls ? '' : `width:${w}%`}"></i></div>`;
  }).join('');
}
setInterval(() => { if (phase === 'routine') renderSteps(); }, 200);

function renderControls() {
  $('#btnStart').disabled = phase === 'routine';
  $('#btnStart').textContent = phase === 'finished' ? 'Start again' : 'Start routine';
  $('#btnPause').disabled = phase !== 'routine';
  $('#btnPause').textContent = paused ? 'Resume' : 'Pause';
  $('#btnSkip').disabled = phase !== 'routine' || paused;
}

function makeFloaters() {
  const box = $('#finish');
  box.querySelectorAll('.float').forEach(n => n.remove());
  for (let i = 0; i < 18; i++) {
    const d = document.createElement('div'); d.className = 'float';
    const size = 8 + Math.random() * 40;
    Object.assign(d.style, { width: size + 'px', height: size + 'px', left: Math.random() * 100 + 'vw',
      animationDuration: 14 + Math.random() * 18 + 's', animationDelay: -Math.random() * 30 + 's' });
    box.appendChild(d);
  }
}
// Breathing text follows the 10 s circle animation (4 s in, 1 s hold, 5 s out).
let breathT0 = 0;
new MutationObserver(() => {
  if (!$('#finish').classList.contains('show')) return;
  const b = $('#breathTxt'); b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; breathT0 = now();
}).observe($('#finish'), { attributes: true, attributeFilter: ['class'] });
setInterval(() => {
  if (phase !== 'finished') return;
  const t = ((now() - breathT0) / 1000) % 10;
  $('#breathTxt').textContent = t < 4 ? 'breathe in' : t < 5 ? 'hold' : 'breathe out';
}, 200);

// ---------------------------------------------------------------------------
// Voice commands (Web Speech API — Chrome / Edge, needs internet)
// ---------------------------------------------------------------------------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, listening = false, lastCmd = '', lastCmdAt = 0;
const COMMANDS = { start: 'start', begin: 'start', go: 'start', pause: 'pause', wait: 'pause', resume: 'resume',
                   continue: 'resume', skip: 'skip', next: 'skip', restart: 'restart', reset: 'restart', stop: 'restart' };
function setMic(text, on) { const el = $('#micStatus'); el.textContent = text; el.className = 'mic' + (on ? ' on' : ''); }

function handleSpeech(text) {
  if (speaking) return;                       // ignore the guide's own voice
  const words = text.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 3) return;
  const cmd = words.map(w => COMMANDS[w]).find(Boolean);
  if (!cmd) return;
  const t = now();
  if (cmd === lastCmd && t - lastCmdAt < 2000) return;
  lastCmd = cmd; lastCmdAt = t;
  if (cmd === 'start' && phase !== 'routine') startRoutine();
  else if (cmd === 'pause' && phase === 'routine' && !paused) togglePause();
  else if (cmd === 'resume' && phase === 'routine' && paused) togglePause();
  else if (cmd === 'skip') skipStep();
  else if (cmd === 'restart') restart();
  setMic(`Heard “${text}”`, true);
}

function toggleMic() {
  ctx();
  if (!SR) { setMic('Voice commands need Chrome or Edge', false); return; }
  if (listening) { listening = false; rec && rec.stop(); setMic('Mic off', false); $('#btnMic').textContent = 'Enable mic'; return; }
  rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.lang = 'en-US';
  rec.onstart = () => setMic('Listening…', true);
  rec.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript.trim(); if (t) handleSpeech(t); } };
  rec.onerror = e => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { listening = false; setMic('Mic blocked — allow it in the address bar', false); $('#btnMic').textContent = 'Enable mic'; }
    else if (e.error === 'network') setMic('Speech service unreachable (needs internet)', false);
  };
  rec.onend = () => { if (listening) setTimeout(() => { try { rec.start(); } catch {} }, 250); };
  listening = true; $('#btnMic').textContent = 'Mic off'; $('#btnMic2').textContent = 'Mic on ✓';
  try { rec.start(); } catch {}
}

// ---------------------------------------------------------------------------
// Buttons and settings
// ---------------------------------------------------------------------------
$('#btnStart').onclick = startRoutine;
$('#btnBegin').onclick = startRoutine;
$('#btnAgain').onclick = startRoutine;
$('#btnPause').onclick = togglePause;
$('#btnSkip').onclick = skipStep;
$('#btnRestart').onclick = restart;
$('#btnMic').onclick = toggleMic;
$('#btnMic2').onclick = toggleMic;
$('#btnMusicStop').onclick = () => stopMusic(4000);
$('#btnBackToWork').onclick = () => { stopMusic(800); setTimeout(() => { tellExtension({ type: 'closeBreak' }); if (!IN_EXTENSION) restart(); }, 900); };
if (BREAK_MODE) {
  $('#welcomeTitle').textContent = 'Time for a stretch break';
  $('#welcomeLead').textContent = "You've been at your desk for a while. Get up, head to the mat, and let's move for two minutes.";
  $('#welcomeLead').style.display = '';
  document.querySelectorAll('#welcome .explain').forEach(p => p.style.display = 'none');
  $('#welcomeLead').innerHTML += '<br>Be sure to keep a foot on the end zone the whole time — it’s about two minutes.';
  $('#btnBackToWork').style.display = '';
  $('#btnAgain').style.display = 'none';
  document.querySelector('a[href="index.html"]').style.display = 'none';   // tracker isn't part of the break
  document.title = 'Stretch break';
}
$('#btnSettings').onclick = () => $('#settings').classList.toggle('show');
$('#btnFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
$('#filterMs').oninput = e => { filterMs = +e.target.value; $('#filterVal').textContent = filterMs; };
document.addEventListener('click', e => { if (!e.target.closest('#settings, #btnSettings')) $('#settings').classList.remove('show'); });
$('#btnExport').onclick = () => {
  const data = { exportedAt: new Date().toISOString(), totalSeconds: +(elapsed / 1000).toFixed(1), lengthSetting: lenScale, groundEnd: side, poses: results };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = `routine-results-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
  a.click();
};
if (!SR) setMic('Voice commands need Chrome or Edge', false);

buildVoiceMenu();
restart();
window.focus();

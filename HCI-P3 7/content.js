// Stretch Break — runs on every web page.
//
//  • Before a break: the page slowly slouches, sags and loses its color, the tab title
//    counts down, and a little warning appears.
//  • During a break: the page is locked behind a see-through screen and does yoga with you —
//    it lunges, twists, tips into triangle and flips head-down for downward dog, copying the
//    pose the person is doing on the mat. The tab title and icon show the pose too.
//  • After: the page springs back to normal with a "refreshed" note.
(() => {
  if (window.__stretchBreak) return;          // injected twice (manifest + install) — run once
  window.__stretchBreak = true;

  const root = document.documentElement;
  let st = {};                                 // mirror of chrome.storage.local
  let mode = 'off', host = null, shadow = null, savedTitle = null, lastDoneShown = 0, doneUntil = 0;

  // ---------- styles injected into the page (only touch <body>, never the page's own CSS) ----------
  const css = `
  html[data-sb] { overflow: hidden !important; }
  html[data-sb="stiff"] body {
    transform-origin: 0% 100% !important;
    transform: rotate(calc(var(--sb-p) * 3.5deg)) translateY(calc(var(--sb-p) * 60px)) scale(calc(1 - var(--sb-p) * .06)) !important;
    filter: grayscale(calc(var(--sb-p) * .85)) brightness(calc(1 - var(--sb-p) * .2)) !important;
    transition: transform .4s linear, filter .4s linear !important;
  }
  html[data-sb="stiff"][data-sb-creak] body { animation: sb-creak .22s steps(2) infinite !important; }
  @keyframes sb-creak { 0% { translate: 0 0; } 50% { translate: 2px -1px; } }

  html[data-sb="break"] { background: #0b1416 !important; perspective: 1400px; }
  html[data-sb="break"] body {
    transform-origin: 50% 100% !important;
    transition: transform 1.6s cubic-bezier(.3, 1.25, .5, 1), filter 1s !important;
    filter: none !important;
    animation: sb-breathe 6s ease-in-out infinite !important;
    transform: scale(.84) !important;
    box-shadow: 0 30px 80px #0009 !important;
    border-radius: 18px !important;
  }
  @keyframes sb-breathe { 0%, 100% { scale: .97; } 50% { scale: 1; } }
  @keyframes sb-sway { 0%, 100% { rotate: -2.5deg; } 50% { rotate: 2.5deg; } }
  html[data-sb-pose="mountain"] body, html[data-sb-pose="prayer"] body { transform: scale(.84) translateY(-3%) !important; }
  html[data-sb-pose="lunge"] body    { transform: scale(.8) skewX(calc(var(--sb-d) * -12deg)) scaleY(1.12) !important; }
  html[data-sb-pose="twist"] body    { transform: scale(.78) rotateY(calc(var(--sb-d) * 34deg)) !important; }
  html[data-sb-pose="triangle"] body { transform: scale(.74) rotate(calc(var(--sb-d) * -17deg)) !important; }
  html[data-sb-pose="dog"] body      { transform-origin: 50% 50% !important; transform: scale(.66) rotate(180deg) !important; }
  html[data-sb-pose="tree"] body     { transform: scale(.78) !important; animation: sb-breathe 6s ease-in-out infinite, sb-sway 3.2s ease-in-out infinite !important; }

  html[data-sb="done"] body { animation: sb-pop 1s cubic-bezier(.3, 1.6, .5, 1) !important; }
  @keyframes sb-pop { 0% { scale: .84; } 55% { scale: 1.03; } 100% { scale: 1; } }
  `;
  function ensureStyle() {
    if (document.getElementById('sb-style')) return;
    const el = document.createElement('style');
    el.id = 'sb-style'; el.textContent = css;
    (document.head || root).appendChild(el);
  }

  // ---------- little stick figures for the overlay card (same drawings as the routine) ----------
  const FIGS = {
    mountain: '<circle cx="120" cy="26" r="13"/><path d="M120 42 V98 M120 54 L106 96 M120 54 L134 96 M120 98 L113 152 M120 98 L127 152"/>',
    lunge:    '<circle cx="116" cy="32" r="12"/><path d="M40 152 L108 106 L158 106 L158 152 M108 106 L114 48 M114 52 L126 6 M114 52 L104 8"/>',
    twist:    '<circle cx="170" cy="72" r="11"/><path d="M40 152 L108 108 L158 108 L158 152 M108 108 L152 84 M152 84 L180 150 M152 84 L138 16"/>',
    triangle: '<circle cx="196" cy="70" r="11"/><path d="M40 152 L120 100 L200 152 M120 100 L176 80 M176 80 L196 146 M176 80 L160 10"/>',
    dog:      '<circle cx="78" cy="128" r="12"/><path d="M46 152 L120 64 L186 152"/>',
    tree:     '<circle cx="120" cy="28" r="13"/><path d="M120 44 V100 M120 56 L104 72 L120 66 M120 56 L136 72 L120 66 M120 100 V152 M120 100 L148 120 L122 130"/>',
    prayer:   '<circle cx="120" cy="26" r="13"/><path d="M120 42 V98 M120 54 L104 76 L120 70 M120 54 L136 76 L120 70 M120 98 L113 152 M120 98 L127 152"/>',
  };

  // ---------- overlay (lives outside <body>, so it doesn't stretch with the page) ----------
  function ensureHost() {
    if (host && root.contains(host)) return;
    host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
    shadow = host.attachShadow({ mode: 'closed' });
    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
        .veil { position: fixed; inset: 0; background: linear-gradient(180deg, #0b1416e6 0%, #0b141666 45%, #0b141633 100%);
                pointer-events: auto; display: none; }
        .card { position: fixed; left: 50%; top: 28px; transform: translateX(-50%); width: min(560px, 92vw);
                background: #12272aee; border: 1px solid #2f5a55; border-radius: 18px; padding: 18px 22px;
                color: #eef5f3; display: none; gap: 18px; align-items: center; box-shadow: 0 20px 60px #0008; pointer-events: auto; }
        .card svg { width: 110px; height: 74px; flex: none; color: #8ee6c9; }
        .card svg path { fill: none; stroke: currentColor; stroke-width: 9; stroke-linecap: round; stroke-linejoin: round; }
        .card svg circle { fill: currentColor; }
        .kick { color: #8ee6c9; font-size: 12px; letter-spacing: 1.4px; text-transform: uppercase; font-weight: 700; }
        .pose { font-size: 26px; font-weight: 700; line-height: 1.15; margin: 2px 0 4px; }
        .sub { color: #b9cfca; font-size: 14px; line-height: 1.4; }
        button { margin-top: 10px; font: 600 14px/1 inherit; padding: 9px 14px; border-radius: 9px; cursor: pointer;
                 background: #1f6a55; color: #fff; border: 1px solid #2f9a7a; }
        .toast { position: fixed; left: 50%; top: 18px; transform: translateX(-50%); padding: 12px 18px; border-radius: 12px;
                 background: #2a2316f2; color: #ffe7b8; border: 1px solid #6b5320; font-size: 15px; font-weight: 600;
                 box-shadow: 0 12px 40px #0007; display: none; white-space: nowrap; }
        .toast.good { background: #12352ef2; color: #c9fff0; border-color: #2f9a7a; }
      </style>
      <div class="veil" id="veil"></div>
      <div class="card" id="card">
        <svg id="fig" viewBox="0 0 240 160"></svg>
        <div>
          <div class="kick" id="kick">Stretch break</div>
          <div class="pose" id="pose">Head to the mat</div>
          <div class="sub" id="sub">This tab is stretching with you.</div>
          <button id="go">Go to my break</button>
        </div>
      </div>
      <div class="toast" id="toast"></div>`;
    shadow.getElementById('go').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'focusBreak' }));
    root.appendChild(host);
  }
  const $ = id => shadow.getElementById(id);

  // ---------- tab title + icon ----------
  function setTab(emoji, title) {
    if (savedTitle === null) savedTitle = document.title;
    const t = `${emoji} ${title}`;
    if (document.title !== t) document.title = t;
    let link = document.getElementById('sb-favicon');
    const href = `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">${emoji}</text></svg>`;
    if (!link) { link = document.createElement('link'); link.id = 'sb-favicon'; link.rel = 'icon'; (document.head || root).appendChild(link); }
    if (link.getAttribute('href') !== href) link.setAttribute('href', href);
  }
  function restoreTab() {
    if (savedTitle !== null) { document.title = savedTitle; savedTitle = null; }
    const link = document.getElementById('sb-favicon');
    if (link) link.remove();
  }

  function pauseMedia() { document.querySelectorAll('video, audio').forEach(m => { try { if (!m.paused) m.pause(); } catch {} }); }
  addEventListener('keydown', e => { if (mode === 'break' && !cleanupIfOrphaned()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  addEventListener('wheel', e => { if (mode === 'break' && !cleanupIfOrphaned()) e.preventDefault(); }, { capture: true, passive: false });

  // If the extension is removed, disabled or reloaded, undo every change on this page.
  let loop = null;
  function cleanupIfOrphaned() {
    let alive = false;
    try { alive = !!(chrome.runtime && chrome.runtime.id); } catch {}
    if (alive) return false;
    clearInterval(loop);
    delete root.dataset.sb; delete root.dataset.sbPose; delete root.dataset.sbCreak;
    root.style.removeProperty('--sb-p'); root.style.removeProperty('--sb-d');
    if (host) host.remove(); host = null;
    const style = document.getElementById('sb-style'); if (style) style.remove();
    restoreTab();
    mode = 'gone';
    return true;
  }

  // ---------- main loop ----------
  function render() {
    if (mode === 'gone' || cleanupIfOrphaned()) return;
    const now = Date.now();
    let next = 'off', p = 0;
    if (st.enabled === false && !st.breakActive) next = now < doneUntil ? 'done' : 'off';
    else if (st.breakActive) next = 'break';
    else if (now < doneUntil) next = 'done';
    else if (st.breakDueAt && st.stiffMs && now >= st.breakDueAt - st.stiffMs) {
      next = 'stiff';
      p = Math.min(1, (now - (st.breakDueAt - st.stiffMs)) / st.stiffMs);
    }

    if (next === 'off') {
      if (mode !== 'off') { delete root.dataset.sb; delete root.dataset.sbPose; delete root.dataset.sbCreak; if (host) host.remove(); host = null; restoreTab(); }
      mode = 'off';
      return;
    }
    ensureStyle(); ensureHost();
    root.dataset.sb = next;
    mode = next;
    const veil = $('veil'), card = $('card'), toast = $('toast');

    if (next === 'stiff') {
      root.style.setProperty('--sb-p', p.toFixed(3));
      if (p > 0.75) root.dataset.sbCreak = ''; else delete root.dataset.sbCreak;
      const secs = Math.max(0, Math.ceil((st.breakDueAt - now) / 1000));
      setTab('⏳', `stretch break in ${secs}s`);
      veil.style.display = 'none'; card.style.display = 'none';
      toast.className = 'toast'; toast.style.display = 'block';
      toast.textContent = p < 0.5 ? `⏳ You've been sitting a while… time to get up soon` : `⏳ Stretch break in ${secs}s — save what you're doing`;
      host.style.pointerEvents = 'none';
      delete root.dataset.sbPose;
    }

    if (next === 'break') {
      delete root.dataset.sbCreak;
      const pose = st.pose;
      if (pose) { root.dataset.sbPose = pose.fig; root.style.setProperty('--sb-d', pose.mirror ? '-1' : '1'); }
      else delete root.dataset.sbPose;
      veil.style.display = 'block'; card.style.display = 'flex'; toast.style.display = 'none';
      host.style.pointerEvents = 'auto';
      $('fig').innerHTML = FIGS[pose ? pose.fig : 'mountain'];
      $('fig').style.transform = pose && pose.mirror ? 'scaleX(-1)' : '';
      if (pose) {
        $('kick').textContent = `Pose ${pose.idx + 1} of ${pose.of} · stretching with you`;
        $('pose').textContent = pose.name;
        $('sub').textContent = 'This tab is copying your stretch. It unlocks when your break is done.';
        setTab('🧘', pose.name);
      } else {
        $('kick').textContent = 'Stretch break';
        $('pose').textContent = 'Time to stretch!';
        $('sub').textContent = 'Head to the mat and step onto an end zone. This tab will stretch along with you.';
        setTab('🧘', 'Stretch break — head to the mat');
      }
      pauseMedia();
    }

    if (next === 'done') {
      delete root.dataset.sbPose; delete root.dataset.sbCreak;
      veil.style.display = 'none'; card.style.display = 'none';
      toast.className = 'toast good'; toast.style.display = 'block';
      toast.textContent = '✨ Stretched and refreshed — welcome back';
      host.style.pointerEvents = 'none';
      setTab('✨', 'refreshed');
    }
  }

  function onState(newSt) {
    const wasBreak = !!st.breakActive;
    st = newSt;
    // A break just ended: play the "spring back" for a few seconds.
    if (wasBreak && !st.breakActive && st.lastBreak && st.lastBreak.at !== lastDoneShown) {
      lastDoneShown = st.lastBreak.at;
      doneUntil = Date.now() + 4000;
    }
    render();
  }
  chrome.storage.local.get(null, s => { st = s || {}; if (st.lastBreak) lastDoneShown = st.lastBreak.at; render(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const copy = { ...st };
    for (const [k, v] of Object.entries(changes)) copy[k] = v.newValue;
    onState(copy);
  });
  loop = setInterval(render, 250);
})();

// Stretch Break — background service worker.
//
// Counts active working time (time the computer isn't idle). When it reaches the
// chosen interval, it opens the guided routine (routine.html) in a full-screen
// window and covers every other tab with a "go stretch" screen until the routine
// finishes. All state lives in chrome.storage.local because service workers sleep.

const TICK_MINUTES = 0.5;        // how often to count active time
const IDLE_SECONDS = 60;         // no keyboard/mouse for this long = not working
const AWAY_RESET_MINUTES = 10;   // away from the computer this long = counts as a break
const WARN_SECONDS = 60;         // heads-up notification before a break

const DEFAULTS = {
  enabled: false,                // master switch (popup). Off = no timer, no breaks, every tab back to normal.
  intervalMin: 0.5,              // minutes of active work between breaks (0.5 = 30 s demo; change in the popup)
  workedSec: 0,
  lastTickAt: 0,
  warned: false,
  pausedUntil: 0,
  awaySince: 0,
  breakActive: false,
  breakWindowId: null,
  breakTabId: null,
  breakStartedAt: 0,
  breaksToday: { date: '', count: 0 },
  breakDueAt: 0,                 // projected time of the next break (content.js uses it for the "getting stiff" effect)
  stiffMs: 0,                    // how long before a break the tabs start slouching
  pose: null,                    // the pose the person is doing right now (tabs copy it)
  lastBreak: null,
  history: [],
};

const get = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get(null)) });
const set = obj => chrome.storage.local.set(obj);
const today = () => new Date().toLocaleDateString();

async function ensureAlarm() {
  const a = await chrome.alarms.get('tick');
  if (!a) chrome.alarms.create('tick', { periodInMinutes: TICK_MINUTES });
}
chrome.runtime.onInstalled.addListener(async () => {
  const s = await chrome.storage.local.get(null);
  await set({ ...DEFAULTS, ...s, breakActive: false, pose: null, lastTickAt: Date.now() });
  await closeBreakWindow();   // a break window left over from before an update/reload
  chrome.idle.setDetectionInterval(IDLE_SECONDS);
  await ensureAlarm();
  await schedule();
  updateBadge();
  // Tabs that were already open don't get the content script until reloaded — add it now.
  for (const tab of await chrome.tabs.query({})) {
    if (!/^https?:|^file:/.test(tab.url || '')) continue;
    chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }).catch(() => {});
  }
});
chrome.runtime.onStartup.addListener(async () => {
  chrome.idle.setDetectionInterval(IDLE_SECONDS);
  await set({ lastTickAt: Date.now() });
  await ensureAlarm();
  await schedule();
  updateBadge();
});

// Away from the computer for a while (idle or locked) resets the work timer.
chrome.idle.onStateChanged.addListener(async state => {
  const s = await get();
  if (state === 'active') {
    if (s.awaySince && Date.now() - s.awaySince >= AWAY_RESET_MINUTES * 60000 && !s.breakActive) {
      await set({ workedSec: 0, warned: false });
    }
    await set({ awaySince: 0, lastTickAt: Date.now() });
    await schedule();
  } else if (!s.awaySince) {
    await set({ awaySince: Date.now(), breakDueAt: 0 });   // not working: tabs stop slouching
  }
  updateBadge();
});

chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name === 'tick' || alarm.name === 'due') await tick();
});

async function tick() {
  const s = await get();
  const nowMs = Date.now();
  const delta = Math.min(90, Math.max(0, (nowMs - (s.lastTickAt || nowMs)) / 1000));
  const patch = { lastTickAt: nowMs };

  if (s.breakActive) {
    // Mandatory: if the break window was closed, bring it back (never a second copy).
    if (!(await findBreakTabs()).length) await openBreakWindow();
    await set(patch);
    return updateBadge();
  }
  if (!s.enabled || s.pausedUntil > nowMs) { await set({ ...patch, breakDueAt: 0 }); return updateBadge(); }

  const idle = await chrome.idle.queryState(IDLE_SECONDS);
  if (idle === 'active') patch.workedSec = s.workedSec + delta;
  const worked = patch.workedSec ?? s.workedSec;
  const left = s.intervalMin * 60 - worked;

  if (left <= WARN_SECONDS && left > 0 && !s.warned && s.intervalMin > 2) {
    patch.warned = true;
    notify('warn', 'Stretch break in 1 minute', 'Wrap up what you’re doing — a two-minute stretch is coming up.');
  }
  await set(patch);
  if (left <= 0.5) await startBreak('timer');
  else await schedule();
  updateBadge();
}

// Work out when the next break is due and make sure something wakes us then.
// (Alarms can't fire sooner than 30 s, so short waits use a timer instead.)
let dueTimer = null;
async function schedule() {
  const s = await get();
  clearTimeout(dueTimer);
  chrome.alarms.clear('due');
  if (!s.enabled || s.breakActive || s.pausedUntil > Date.now()) { await set({ breakDueAt: 0 }); return; }
  const leftMs = Math.max(0, (s.intervalMin * 60 - s.workedSec) * 1000);
  const total = s.intervalMin * 60000;
  await set({ breakDueAt: Date.now() + leftMs, stiffMs: Math.min(20000, total * 0.6) });
  if (leftMs < 29000) dueTimer = setTimeout(tick, leftMs + 150);
  else chrome.alarms.create('due', { when: Date.now() + leftMs });
}

async function tabExists(tabId) {
  if (tabId == null) return false;
  try { await chrome.tabs.get(tabId); return true; } catch { return false; }
}

// Every tab currently showing the break page (there should only ever be one).
const BREAK_URL = chrome.runtime.getURL('routine.html');
async function findBreakTabs() {
  try {
    const ctxs = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [BREAK_URL] });
    return ctxs.filter(c => c.tabId >= 0).map(c => ({ tabId: c.tabId, windowId: c.windowId }));
  } catch {
    const s = await get();
    return (await tabExists(s.breakTabId)) ? [{ tabId: s.breakTabId, windowId: s.breakWindowId }] : [];
  }
}

// Open the break window — or, if one is already open, reuse it and close any extras.
// The lock stops two callers (timer, focus change, closed tab) from each opening one at once.
let opening = null;
function openBreakWindow() {
  if (!opening) opening = (async () => {
    try {
      const existing = await findBreakTabs();
      if (existing.length) {
        const [keep, ...extra] = existing;
        for (const t of extra) { try { await chrome.tabs.remove(t.tabId); } catch {} }
        await set({ breakWindowId: keep.windowId, breakTabId: keep.tabId });
        try { await chrome.windows.update(keep.windowId, { focused: true }); await chrome.tabs.update(keep.tabId, { active: true }); } catch {}
        return;
      }
      const win = await chrome.windows.create({ url: BREAK_URL, type: 'popup', state: 'fullscreen', focused: true });
      await set({ breakWindowId: win.id, breakTabId: win.tabs?.[0]?.id ?? null });
    } finally {
      setTimeout(() => { opening = null; }, 800);   // let the new tab register before anyone checks again
    }
  })();
  return opening;
}

async function startBreak(reason) {
  const s = await get();
  if (s.breakActive) {
    // A break is already waiting (maybe nobody has stepped on the mat yet): don't start another.
    return openBreakWindow();
  } else {
    clearTimeout(dueTimer);
    await set({ breakActive: true, breakStartedAt: Date.now(), breakReason: reason, breakDueAt: 0, pose: null });
  }
  await openBreakWindow();
  updateBadge();
}

async function focusBreak() {
  const s = await get();
  if (!s.breakActive) return;
  await openBreakWindow();   // focuses the existing break window, or reopens it if it was closed
}

async function endBreak(summary) {
  const s = await get();
  if (!s.breakActive) return;
  const counts = s.breaksToday.date === today() ? s.breaksToday : { date: today(), count: 0 };
  const record = { at: Date.now(), waitedSec: Math.round((Date.now() - s.breakStartedAt) / 1000), ...summary };
  await set({
    breakActive: false, workedSec: 0, warned: false, lastTickAt: Date.now(),
    breaksToday: { date: counts.date, count: counts.count + (summary.endedBy === 'emergency' ? 0 : 1) },
    lastBreak: record, pose: null,
    history: [record, ...s.history].slice(0, 30),
  });
  await schedule();
  updateBadge();
}

async function closeBreakWindow() {
  for (const t of await findBreakTabs()) { try { await chrome.tabs.remove(t.tabId); } catch {} }
  await set({ breakWindowId: null, breakTabId: null });
}

// Closing the break before it's done just reopens it.
chrome.tabs.onRemoved.addListener(async tabId => {
  const s = await get();
  if (s.breakActive && tabId === s.breakTabId) {
    notify('reopen', 'Your stretch break isn’t finished', 'Two minutes on the mat, then you’re free.');
    setTimeout(async () => { if ((await get()).breakActive) openBreakWindow(); }, 400);
  }
});

// Keep the break window in front (the mat's key presses only reach the focused window).
chrome.windows.onFocusChanged.addListener(async winId => {
  if (winId === chrome.windows.WINDOW_ID_NONE) return;
  const s = await get();
  if (s.breakActive && s.breakWindowId != null && winId !== s.breakWindowId) focusBreak();
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    switch (msg.type) {
      case 'status': {
        const s = await get();
        reply({ ...s, now: Date.now(), breaksTodayCount: s.breaksToday.date === today() ? s.breaksToday.count : 0 });
        return;
      }
      case 'startNow': await startBreak('manual'); break;
      case 'focusBreak': await focusBreak(); break;
      case 'routineStarted': break;
      case 'pose': await set({ pose: msg.pose || null }); break;
      case 'breakDone': await endBreak(msg.summary || {}); break;   // other tabs unlock right away
      case 'closeBreak': await endBreak({ endedBy: 'closed early' }); await closeBreakWindow(); break;
      case 'emergencyEnd': await endBreak({ endedBy: 'emergency' }); await closeBreakWindow(); break;
      case 'pause': await set({ pausedUntil: Date.now() + msg.minutes * 60000 }); await schedule(); break;
      case 'resume': await set({ pausedUntil: 0, lastTickAt: Date.now() }); await schedule(); break;
      case 'setInterval': await set({ intervalMin: msg.minutes, warned: false }); await schedule(); break;
      case 'setEnabled':
        if (msg.enabled) {
          await set({ enabled: true, pausedUntil: 0, workedSec: 0, warned: false, lastTickAt: Date.now() });
        } else {
          const s = await get();
          if (s.breakActive) { await endBreak({ endedBy: 'turned off' }); await closeBreakWindow(); }
          clearTimeout(dueTimer); chrome.alarms.clear('due');
          await set({ enabled: false, breakActive: false, breakDueAt: 0, pose: null, workedSec: 0, warned: false });
        }
        await schedule();
        break;
      case 'resetTimer': await set({ workedSec: 0, warned: false, lastTickAt: Date.now() }); await schedule(); break;
    }
    updateBadge();
    reply({ ok: true });
  })();
  return true;  // async reply
});

function notify(id, title, message) {
  chrome.notifications.create(id + Date.now(), { type: 'basic', iconUrl: 'icons/icon128.png', title, message, priority: 2 });
}

async function updateBadge() {
  const s = await get();
  let text = '', color = '#2f9a7a';
  if (s.breakActive) { text = 'GO'; color = '#d9534f'; }
  else if (!s.enabled) { text = 'OFF'; color = '#7a8a88'; }
  else if (s.pausedUntil > Date.now()) { text = 'II'; color = '#7a8a88'; }
  else {
    const left = Math.max(0, s.intervalMin * 60 - s.workedSec);
    text = left >= 60 ? Math.ceil(left / 60) + 'm' : Math.ceil(left) + 's';
  }
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color });
}

const $ = s => document.querySelector(s);
const send = msg => chrome.runtime.sendMessage(msg);
const mmss = sec => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
const show = (id, on) => $(id).classList.toggle('hide', !on);

async function render() {
  const s = await send({ type: 'status' });
  const total = s.intervalMin * 60, left = Math.max(0, total - s.workedSec);
  const paused = s.pausedUntil > s.now;
  $('#power').textContent = s.enabled ? 'Turn off (reset everything)' : 'Turn on (starts the countdown)';
  $('#power').className = s.enabled ? 'danger' : 'primary';
  show('#offNote', !s.enabled);
  show('#onPanel', s.enabled || s.breakActive);
  if (s.breakActive) {
    $('#status').textContent = 'Break in progress';
    $('#sub').textContent = 'Finish the routine on the mat to unlock your tabs.';
    $('#bar').style.width = '100%';
  } else if (paused) {
    $('#status').textContent = 'Breaks paused';
    $('#sub').textContent = 'Until ' + new Date(s.pausedUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    $('#bar').style.width = '0';
  } else {
    $('#status').textContent = 'Next break in ' + mmss(left);
    $('#sub').textContent = 'Counts only time you’re actively using the computer. Stepping away for 10+ minutes resets it.';
    $('#bar').style.width = Math.min(100, (s.workedSec / total) * 100) + '%';
  }
  show('#startNow', !s.breakActive);
  show('#focus', s.breakActive);
  show('#emergency', s.breakActive);
  show('#pause', !s.breakActive && !paused);
  show('#resume', !s.breakActive && paused);
  if (document.activeElement !== $('#interval')) $('#interval').value = String(s.intervalMin);

  const lb = s.lastBreak;
  $('#stats').textContent = `Breaks today: ${s.breaksTodayCount}` +
    (lb && lb.poses ? ` · Last: ${lb.posesHeld}/${lb.poses} poses in ${mmss(lb.seconds)}${lb.endedBy === 'time' ? ' (time cap)' : ''}` : '');
}

$('#power').onclick = async () => { const s = await send({ type: 'status' }); await send({ type: 'setEnabled', enabled: !s.enabled }); render(); };
$('#startNow').onclick = async () => { await send({ type: 'startNow' }); window.close(); };
$('#focus').onclick = async () => { await send({ type: 'focusBreak' }); window.close(); };
$('#pause').onclick = async () => { await send({ type: 'pause', minutes: 60 }); render(); };
$('#resume').onclick = async () => { await send({ type: 'resume' }); render(); };
$('#emergency').onclick = async () => { if (confirm('End this break without stretching?')) { await send({ type: 'emergencyEnd' }); render(); } };
$('#interval').onchange = async e => { await send({ type: 'setInterval', minutes: +e.target.value }); render(); };
$('#reset').onclick = async () => { await send({ type: 'resetTimer' }); render(); };

render();
setInterval(render, 1000);

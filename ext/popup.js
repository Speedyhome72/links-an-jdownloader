import { $, ask, say, size, busy } from './ui.js';
let paused = false, ids = [], timer;
const STATE = { RUNNING: 'Lädt', PAUSE: 'Pausiert', IDLE: 'Bereit', STOPPED_STATE: 'Gestoppt', STOPPING: 'Stoppt …' };

async function captchas() {
  const l = await ask('captchas').catch(() => []);
  $('captchas').hidden = !l.length;
  $('capliste').replaceChildren(...l.map(j => { const li = document.createElement('li'), b = document.createElement('button');
    li.className = 'reihe'; b.className = 'rechts'; b.textContent = 'Lösen'; b.onclick = () => busy(b, () => ask('captchaOpen', { id: j.id })); li.append(j.hoster, b); return li; }));
}
async function refresh() {
  clearTimeout(timer);
  try {
    const s = await ask('status');
    paused = s.state === 'PAUSE'; $('pause').textContent = paused ? 'Fortsetzen' : 'Pause';
    say(STATE[s.state] || s.state); $('tempo').textContent = s.speed ? `${size(s.speed)}/s` : '';
    $('steuerung').hidden = false;
    $('liste').replaceChildren(...s.downloads.map(p => {
      const li = document.createElement('li'), n = document.createElement('div'), i = document.createElement('div');
      n.className = 'name'; n.textContent = n.title = p.name; i.className = 'leise';
      i.textContent = p.finished ? `Fertig, ${size(p.bytesTotal)}` : `${size(p.bytesLoaded)} von ${size(p.bytesTotal)}${p.speed ? `, ${size(p.speed)}/s` : ''}`;
      li.append(n, i);
      if (!p.finished && p.bytesTotal > 0) { const b = document.createElement('progress'); b.max = p.bytesTotal; b.value = p.bytesLoaded || 0; li.append(b); }
      return li;
    }));
    if (!s.downloads.length) { const li = document.createElement('li'); li.className = 'leise'; li.textContent = 'Keine Downloads in der Liste'; $('liste').append(li); }
    ids = s.grabber.map(p => p.uuid); $('sammler').hidden = !ids.length;
    $('sammlertext').textContent = `${ids.length} ${ids.length === 1 ? 'Paket' : 'Pakete'} warten`;
    timer = setTimeout(refresh, 3000);
  } catch (e) { say(e.message, true); if (!['NOT_CONFIGURED', 'NO_DEVICE'].includes(e.type)) timer = setTimeout(refresh, 10000); }
}
const act = (id, type, data) => $(id).onclick = e => busy(e.target, async () => { await ask(type, data?.()); await refresh(); });
act('start', 'start'); act('stop', 'stop'); act('pause', 'pause', () => ({ on: !paused })); act('alle', 'grab', () => ({ ids }));
$('einstellungen').onclick = () => chrome.runtime.openOptionsPage();
$('neu').onsubmit = e => { e.preventDefault(); busy(e.submitter, async () => {
  const n = await ask('add', { text: $('text').value, autostart: $('autostart').checked });
  $('text').value = ''; await refresh(); say(`${n} ${n === 1 ? 'Link' : 'Links'} gesendet`); }); };
const c = await chrome.storage.local.get(['device', 'autostart']);
$('geraet').textContent = c.device?.name || 'JDownloader'; $('autostart').checked = !!c.autostart;
refresh(); captchas();

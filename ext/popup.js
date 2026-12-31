import { $, ask, say, size, busy } from './ui.js';
let paused = false, ids = [], timer;
const STATE = { RUNNING: 'Lädt', PAUSE: 'Pausiert', IDLE: 'Bereit', STOPPED_STATE: 'Gestoppt', STOPPING: 'Stoppt …' };

async function captchas() {
  const l = await ask('captchas').catch(() => []);
  $('captchas').hidden = !l.length;
  $('capliste').replaceChildren(...l.map(j => { const li = document.createElement('li'), b = document.createElement('button');
    li.className = 'reihe'; b.className = 'rechts'; b.textContent = 'Lösen'; b.onclick = () => busy(b, () => ask('captchaOpen', { id: j.id })); li.append(j.hoster, b); return li; }));
}
// Fußzeile wie Restzeit, Tempo, geladen und gesamt
function totals(s) {
  const sum = k => s.downloads.reduce((n, p) => n + Math.max(0, p[k] || 0), 0), all = sum('bytesTotal'), got = sum('bytesLoaded');
  const min = s.speed > 0 && all > got ? Math.ceil((all - got) / s.speed / 60) : 0;
  $('rest').textContent = !min ? '–' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
  $('tempo').textContent = `${size(s.speed)}/s`; $('geladen').textContent = size(got); $('gesamt').textContent = size(all);
}
async function refresh() {
  clearTimeout(timer);
  try {
    const s = await ask('status');
    paused = s.state === 'PAUSE'; $('pause').title = paused ? 'Fortsetzen' : 'Pause'; $('pause').setAttribute('aria-label', $('pause').title);
    $('pause').classList.toggle('an', paused); $('start').classList.toggle('an', s.state === 'RUNNING');
    say(STATE[s.state] || s.state); totals(s);
    for (const id of ['steuerung', 'knoepfe', 'werte', 'raus']) $(id).hidden = false;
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
const act = (id, type, data) => $(id).onclick = e => busy(e.currentTarget, async () => { await ask(type, data?.()); await refresh(); });
act('start', 'start'); act('stop', 'stop'); act('pause', 'pause', () => ({ on: !paused })); act('alle', 'grab', () => ({ ids }));
$('anmelden').onclick = $('einstellungen').onclick = () => chrome.runtime.openOptionsPage();
$('raus').onclick = () => { $('frage').hidden = !$('frage').hidden; };
$('rausnein').onclick = () => { $('frage').hidden = true; };
$('rausja').onclick = e => busy(e.currentTarget, async () => { clearTimeout(timer); await ask('logout'); location.reload(); });
$('neu').onsubmit = e => { e.preventDefault(); busy(e.submitter, async () => {
  const n = await ask('add', { text: $('text').value, autostart: $('autostart').checked });
  $('text').value = ''; await refresh(); say(`${n} ${n === 1 ? 'Link' : 'Links'} gesendet`); }); };
const c = await chrome.storage.local.get(['account', 'device', 'autostart']);
$('geraet').textContent = c.device?.name || 'JDownloader'; $('autostart').checked = !!c.autostart; $('raus').hidden = $('senden').hidden = !c.account; $('anmelden').hidden = !!c.account;
refresh(); captchas();

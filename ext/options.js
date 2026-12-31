import { $, ask, say, size, busy } from './ui.js';
const store = chrome.storage.local;

async function sites() {
  const { cnlSites = [] } = await store.get('cnlSites');
  $('seiten').replaceChildren(...(cnlSites.length ? cnlSites : [null]).map(s => {
    const li = document.createElement('li'); li.className = 'reihe';
    if (!s) { li.classList.add('leise'); li.textContent = 'Noch keine Seite freigegeben'; return li; }
    const b = document.createElement('button'); b.textContent = 'Entfernen'; b.className = 'rechts';
    b.onclick = async () => { await store.set({ cnlSites: cnlSites.filter(x => x !== s) }); sites(); };
    li.append(s, b); return li;
  }));
}
async function show(list) {
  const { account, device, autostart, cnlOff, capOff, capAsk } = await store.get(['account', 'device', 'autostart', 'cnlOff', 'capOff', 'capAsk']);
  $('anmelden').hidden = !!account; $('angemeldet').hidden = !account;
  if (!account) return;
  $('konto').textContent = account.email; $('autostart').checked = !!autostart; $('cnl').checked = !cnlOff; $('cap').checked = !capOff; $('capmehr').hidden = !!capOff; $('capauto').checked = !capAsk; sites(); dlShow(); dlLog();
  try { list ||= await ask('devices'); } catch (e) { return say(e.message, true); }
  if (!list.length) return say('In diesem Konto ist kein JDownloader online.', true);
  $('geraet').replaceChildren(...list.map(d => new Option(d.name, d.id, false, d.id === device?.id)));
  if (!list.some(d => d.id === device?.id)) await pick();
}
async function pick() { const o = $('geraet').selectedOptions[0]; await store.set({ device: { id: o.value, name: o.text } }); say(`Links gehen an ${o.text}.`); }
$('geraet').onchange = pick;
$('autostart').onchange = e => store.set({ autostart: e.target.checked });
$('cnl').onchange = e => store.set({ cnlOff: !e.target.checked });
$('cap').onchange = e => { $('capmehr').hidden = !e.target.checked; store.set({ capOff: !e.target.checked }); };
$('capauto').onchange = e => store.set({ capAsk: !e.target.checked });
const DL = { on: true, minMb: 50, autostart: true, skip: [] };
async function dlShow() {
  const d = { ...DL, ...(await store.get('dl')).dl };
  $('dl').checked = d.on; $('dlmehr').hidden = !d.on; $('dlmin').value = d.minMb; $('dlstart').checked = d.autostart; $('dlaus').value = d.skip.join('\n');
}
async function dlLog() {
  const { dlLog = [] } = await chrome.storage.session.get('dlLog');
  $('dllog').replaceChildren(...(dlLog.length ? dlLog : [null]).map(d => {
    const li = document.createElement('li');
    if (!d) { li.className = 'leise'; li.textContent = 'Noch keine Downloads seit dem Start von Chrome'; return li; }
    const n = document.createElement('div'), i = document.createElement('div');
    n.className = 'name'; n.textContent = n.title = d.name; i.className = 'leise';
    i.textContent = `${new Date(d.time).toLocaleTimeString('de-DE', { timeStyle: 'short' })}${d.size > 0 ? `, ${size(d.size)}` : ''}: ${d.reason ? `in Chrome geladen – ${d.reason}` : 'an JDownloader übergeben'}`;
    li.append(n, i); return li;
  }));
}
chrome.storage.session.onChanged.addListener(c => { if (c.dlLog) dlLog(); });
async function dlSave() {
  const skip = [...new Set($('dlaus').value.split(/[\s,;]+/).map(x => x.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/:].*$/, '').replace(/^(\*\.|www\.)/, '')).filter(Boolean))];
  const min = parseFloat($('dlmin').value);
  await store.set({ dl: { on: $('dl').checked, minMb: min >= 0 ? min : DL.minMb, autostart: $('dlstart').checked, skip } });
  // nur aufräumen, was gerade nicht bearbeitet wird
  $('dlmehr').hidden = !$('dl').checked;
  if (document.activeElement !== $('dlaus')) $('dlaus').value = skip.join('\n');
  say('Gespeichert.');
}
for (const id of ['dl', 'dlmin', 'dlstart', 'dlaus']) $(id).onchange = dlSave;
$('abmelden').onclick = e => busy(e.target, async () => { await ask('logout'); say('Abgemeldet.'); await show(); });
$('anmelden').onsubmit = e => { e.preventDefault(); busy(e.submitter, async () => {
  say('Melde an …'); const list = await ask('login', { email: $('email').value, password: $('passwort').value });
  $('passwort').value = ''; await show(list); }); };
show();

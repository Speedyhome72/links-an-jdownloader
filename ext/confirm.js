import { $, ask, say, busy } from './ui.js';
const id = new URLSearchParams(location.search).get('id');
$('nein').onclick = () => window.close();
$('ja').onclick = e => busy(e.target, async () => {
  await ask('cnlSend', { id, autostart: $('autostart').checked, always: $('immer').checked }); window.close(); });
const [item, c] = await Promise.all([ask('cnlGet', { id }), chrome.storage.local.get(['device', 'autostart'])]);
if (!item) { say('Diese Anfrage ist abgelaufen.', true); $('ja').disabled = true; }
else {
  $('seite').textContent = item.site; $('geraet').textContent = c.device?.name || 'JDownloader';
  $('anzahl').textContent = `${item.links.length} ${item.links.length === 1 ? 'Link' : 'Links'}`;
  $('links').textContent = item.links.join('\n'); $('autostart').checked = !!c.autostart;
  if (!c.device) say('Noch nicht angemeldet. Bitte zuerst die Einstellungen der Erweiterung öffnen.', true);
}

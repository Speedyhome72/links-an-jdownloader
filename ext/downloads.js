// Chrome-Downloads an JDownloader übergeben. Chrome wartet mit dem Speichern, bis suggest() kommt:
// klappt die Übergabe nicht, läuft der Download einfach in Chrome weiter.
import { addLinks, googleAccount } from './myjd.js';
const DEFAULTS = { on: true, minMb: 50, autostart: true, skip: [] };
const host = u => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
const web = u => /^https?:/i.test(u || '');

// Google Drive: aus der kurzlebigen Download-Adresse wieder den Datei-Link machen
function drive(item) {
  for (const raw of [item.url, item.finalUrl]) {
    let u; try { u = new URL(raw); } catch { continue; }
    if (!/^(drive|docs|drive\.usercontent)\.google\.com$/.test(u.hostname)) continue;
    const id = u.searchParams.get('id') || u.pathname.match(/\/file\/(?:u\/\d+\/)?d\/([\w-]+)/)?.[1];
    if (!id || !/^[\w-]{10,}$/.test(id)) continue;
    const key = u.searchParams.get('resourcekey'), rk = key ? `resourcekey=${encodeURIComponent(key)}` : '';
    return { link: `https://drive.google.com/file/d/${id}/view${rk && '?' + rk}`,
      probe: `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t${rk && '&' + rk}` };
  }
  return null;
}

// Ist dieselbe Datei ohne Cookies abrufbar? Nur die Kopfzeilen werden gelesen.
async function reachable(url, item, size) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(url, { credentials: 'omit', cache: 'no-store', headers: { Range: 'bytes=0-0' }, signal: stop.signal });
    if (!r.ok) return false;
    const html = x => /^(text\/html|application\/xhtml)/i.test(x || '');
    if (html(r.headers.get('content-type')) && !html(item.mime)) return false;
    const total = r.status === 206 ? r.headers.get('content-range')?.split('/')[1]
      : r.headers.get('content-encoding') ? null : r.headers.get('content-length');
    return !(Number(total) > 0) || Number(total) === size;
  } catch { return false; } finally { clearTimeout(t); stop.abort(); }
}

async function handOver(item) {
  const { account, device, dl } = await chrome.storage.local.get(['account', 'device', 'dl']);
  const o = { ...DEFAULTS, ...dl };
  if (!o.on) return 'Übergabe ist abgeschaltet';
  if (!account || !device) return 'Nicht bei MyJDownloader angemeldet';
  if (item.byExtensionId) return 'Von einer anderen Erweiterung gestartet';
  if (item.incognito) return 'Inkognito-Fenster';
  if (!web(item.url)) return 'Von der Webseite selbst erzeugte Datei, kein Link vorhanden';
  const size = item.totalBytes > 0 ? item.totalBytes : item.fileSize;
  if (!(size > 0)) return 'Größe unbekannt';
  if (size < o.minMb * 1e6) return `Kleiner als ${o.minMb} MB`;
  const hosts = [item.url, item.finalUrl, item.referrer].map(host).filter(Boolean);
  if (o.skip.some(s => hosts.some(h => h === s || h.endsWith('.' + s)))) return 'Seite ist ausgenommen';

  const name = item.filename.split(/[\\/]/).pop();
  const g = drive(item);
  let link = null;
  if (g) {
    // Private Dateien kann JDownloader nur mit einem gültigen eigenen Google-Konto laden
    const acc = await reachable(g.probe, item, size) ? 'ok' : await googleAccount();
    if (acc === 'fehler') return 'Private Drive-Datei, und das Google-Konto im JDownloader ist ungültig (Cookies abgelaufen)';
    if (acc !== 'ok') return 'Private Drive-Datei, und im JDownloader ist kein Google-Konto eingerichtet';
    link = g.link;
  }
  else for (const u of new Set([item.url, item.finalUrl].filter(web))) if (await reachable(u, item, size)) {
    // Ohne passende Dateiendung in der Adresse JDownloader sagen, dass es eine Datei ist
    const ext = name.match(/\.[a-z0-9]{1,5}$/i)?.[0].toLowerCase();
    link = ext && new URL(u).pathname.toLowerCase().endsWith(ext) ? u : `directhttp://${u}`;
    break;
  }
  if (!link) return 'Ohne Anmeldung im Browser nicht abrufbar';
  await addLinks([link], { autostart: o.autostart, source: web(item.referrer) ? item.referrer : null });
  await chrome.downloads.cancel(item.id);
  await chrome.downloads.erase({ id: item.id });
  chrome.notifications.create({ type: 'basic', iconUrl: 'icons/128.png', title: 'Download an JDownloader übergeben', message: `${name} an ${device.name}` });
  return null;
}
// Die letzten Entscheidungen merken, die Einstellungsseite zeigt sie an
let logQueue = Promise.resolve();
function log(item, reason) {
  const size = item.totalBytes > 0 ? item.totalBytes : item.fileSize;
  logQueue = logQueue.then(async () => {
    const { dlLog = [] } = await chrome.storage.session.get('dlLog');
    dlLog.unshift({ name: item.filename.split(/[\\/]/).pop(), size, reason, time: Date.now() });
    await chrome.storage.session.set({ dlLog: dlLog.slice(0, 10) });
  }).catch(() => {});
}
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  handOver(item).catch(e => e.message).then(reason => log(item, reason)).finally(() => { try { suggest(); } catch { /* schon abgebrochen */ } });
  return true;
});

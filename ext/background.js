import './downloads.js';
import { captchaActions, fromPage } from './captcha.js';
import { call, addLinks, decryptCnl, splitLinks, login, logout, devices } from './myjd.js';

// Inhaltsskripte sollen die gespeicherten Schlüssel nicht lesen können
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

const MENU = { link: 'Link an JDownloader senden', selection: 'Auswahl an JDownloader senden',
  media: 'Bild/Video an JDownloader senden', page: 'Seite an JDownloader senden' };
chrome.runtime.onInstalled.addListener(({ reason }) => {
  chrome.contextMenus.removeAll(() => {
    for (const [id, title] of Object.entries(MENU))
      chrome.contextMenus.create({ id, title, contexts: id === 'media' ? ['image', 'video', 'audio'] : [id] });
  });
  if (reason === 'install') chrome.runtime.openOptionsPage();
});

function notify(title, message) {
  chrome.notifications.create({ type: 'basic', iconUrl: 'icons/128.png', title, message });
}
async function send(links, opt = {}) {
  const { device, autostart = false } = await chrome.storage.local.get(['device', 'autostart']);
  await addLinks(links, { autostart, ...opt });
  notify('An JDownloader gesendet', `${links.length} ${links.length === 1 ? 'Link' : 'Links'} an ${device.name}`);
}

function selectedLinks() {
  const s = getSelection(), out = [];
  for (let i = 0; i < s.rangeCount; i++)
    for (const a of s.getRangeAt(i).cloneContents().querySelectorAll('a[href]')) out.push(a.href);
  const n = s.anchorNode, p = n && (n.nodeType === 1 ? n : n.parentElement)?.closest('a[href]');
  if (p) out.push(p.href);
  return { links: out, text: s.toString() };
}
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    let links;
    if (info.menuItemId === 'link') links = [info.linkUrl];
    else if (info.menuItemId === 'media') links = [info.srcUrl];
    else if (info.menuItemId === 'page') links = [info.pageUrl];
    else {
      let text = info.selectionText || '';
      try {
        const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [info.frameId || 0] }, func: selectedLinks });
        text = r.result.links.join('\n') + '\n' + r.result.text;
      } catch { /* geschützte Seite: nur der Text */ }
      links = splitLinks(text);
    }
    links = links.filter(x => x && !/^(data|blob|javascript|chrome)/.test(x));
    if (!links.length) return notify('Nichts gesendet', 'Keine passenden Links gefunden.');
    await send(links, { source: info.pageUrl });
  } catch (e) { notify('Fehler', e.message); }
});

// ---------- Click'n'Load ----------
// Der Schlüssel "jk" ist JavaScript der Webseite. Einfache Fälle werden gelesen,
// der Rest läuft in einer abgeschotteten Sandbox ohne Netz- und Erweiterungszugriff.
let sandboxQueue = Promise.resolve();
function cnlKey(jk) {
  const m = jk.match(/return\s*\(?\s*(['"])([0-9a-f]{32})\1\s*\)?\s*;?\s*\}?\s*;?\s*$/i) || jk.match(/^\s*()()([0-9a-f]{32})\s*$/i);
  if (m) return Promise.resolve(m[3] || m[2]);
  const run = async () => {
    await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['IFRAME_SCRIPTING'],
      justification: 'Click’n’Load-Schlüssel in einer Sandbox berechnen' });
    try {
      return await Promise.race([
        chrome.runtime.sendMessage({ to: 'offscreen', jk }),
        new Promise((_, no) => setTimeout(() => no(new Error('Zeitüberschreitung')), 4000))]);
    } finally { await chrome.offscreen.closeDocument().catch(() => {}); }
  };
  const p = sandboxQueue.then(run);
  sandboxQueue = p.catch(() => {});
  return p.then(k => { if (!/^[0-9a-f]{32}$/i.test(k || '')) throw new Error('Click’n’Load-Schlüssel nicht lesbar.'); return k; });
}

let pendingLock = Promise.resolve();
function pending(fn) {                       // Zugriffe nacheinander, damit nichts verloren geht
  const p = pendingLock.then(async () => {
    const { cnl = {} } = await chrome.storage.session.get('cnl');
    const r = await fn(cnl);
    await chrome.storage.session.set({ cnl });
    return r;
  });
  pendingLock = p.catch(() => {});
  return p;
}

async function onCnl(msg, sender) {
  const { cnlOff } = await chrome.storage.local.get('cnlOff');
  if (cnlOff) return;
  const f = msg.fields || {};
  let links;
  if (msg.path === '/flash/addcrypted2') links = splitLinks(await decryptCnl(String(f.crypted || ''), await cnlKey(String(f.jk || ''))));
  else if (msg.path === '/flash/add') links = splitLinks(String(f.urls || ''));
  else throw new Error('Das alte Click’n’Load-Format (DLC) wird nicht unterstützt.');
  if (!links.length) throw new Error('Click’n’Load enthielt keine Links.');
  const site = new URL(sender.tab?.url || sender.url).hostname;
  const item = { site, links, packageName: String(f.package || '').slice(0, 200) || null,
    passwords: String(f.passwords || '').slice(0, 500) || null, source: sender.tab?.url || null };
  const { cnlSites = [] } = await chrome.storage.local.get('cnlSites');
  if (cnlSites.includes(site)) return send(links, item);
  const id = crypto.randomUUID();
  const ok = await pending(c => Object.keys(c).length < 5 && (c[id] = item, true));
  if (ok) await chrome.windows.create({ url: `confirm.html?id=${id}`, type: 'popup', width: 480, height: 460 });
}
chrome.windows.onRemoved.addListener(async () => {      // geschlossene Fenster aufräumen
  const open = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
  const ids = open.map(c => new URL(c.documentUrl).searchParams.get('id'));
  await pending(c => { for (const id of Object.keys(c)) if (!ids.includes(id) && c[id].shown) delete c[id]; });
});

// ---------- Nachrichten ----------
const ACTIONS = {
  ...captchaActions,
  login: m => login(m.email, m.password),
  logout, devices,
  add: m => { const l = splitLinks(m.text); if (!l.length) throw new Error('Keine Links gefunden.');
    return send(l, { packageName: m.packageName || null, autostart: !!m.autostart }).then(() => l.length); },
  status: async () => {
    const q = { bytesLoaded: true, bytesTotal: true, enabled: true, finished: true, running: true, speed: true, eta: true, status: true, childCount: true, maxResults: 100, startAt: 0 };
    const [state, speed, downloads, grabber] = await Promise.all([
      call('/downloadcontroller/getCurrentState'), call('/downloadcontroller/getSpeedInBps'),
      call('/downloadsV2/queryPackages', q),
      call('/linkgrabberv2/queryPackages', { bytesTotal: true, childCount: true, maxResults: 100, startAt: 0 })]);
    return { state, speed, downloads: downloads || [], grabber: grabber || [] };
  },
  start: () => call('/downloadcontroller/start'),
  stop: () => call('/downloadcontroller/stop'),
  pause: m => call('/downloadcontroller/pause', !!m.on),
  grab: async m => { await call('/linkgrabberv2/moveToDownloadlist', [], m.ids); return call('/downloadcontroller/start'); },
  cnlGet: m => pending(c => { if (c[m.id]) c[m.id].shown = true; return c[m.id] || null; }),
  cnlSend: async m => {
    const item = await pending(c => c[m.id]);
    if (!item) throw new Error('Diese Anfrage ist abgelaufen.');
    await send(item.links, { ...item, autostart: !!m.autostart });
    if (m.always) {
      const { cnlSites = [] } = await chrome.storage.local.get('cnlSites');
      await chrome.storage.local.set({ cnlSites: [...new Set([...cnlSites, item.site])] });
    }
    await pending(c => { delete c[m.id]; });
  }
};
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.to === 'offscreen') return;
  if (m.type === 'cnl') { onCnl(m, sender).catch(e => notify('Click’n’Load', e.message)); return; }
  if (m.type === 'captchaToken' || m.type === 'captchaSkip') { fromPage(m, sender).then(() => reply({}), e => reply({ error: e.message })); return true; }
  // Alles andere nur von den eigenen Seiten der Erweiterung
  if (!sender.url?.startsWith(chrome.runtime.getURL('')) || !Object.hasOwn(ACTIONS, m.type)) return;
  Promise.resolve().then(() => ACTIONS[m.type](m)).then(data => reply({ data }), e => reply({ error: e.message, type: e.type }));
  return true;
});

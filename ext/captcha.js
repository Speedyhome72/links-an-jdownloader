// Captchas, auf die JDownloader wartet, in Chrome lösen lassen. Gelöst wird immer vom Menschen.
// Bild-Captchas zeigt captcha.html. hCaptcha und reCAPTCHA gelten nur auf der Domain des Hosters: dafür wird
// dort eine leere Seite geöffnet, auf der nur das Captcha läuft.
import { call } from './myjd.js';
const S = chrome.storage.session, RULE = 100;
const KIND = { HCaptchaChallenge: 'h', RecaptchaV2Challenge: 're', AccountLoginOAuthChallenge: 'oauth',
  ClickCaptchaChallenge: 'klick', MultiClickCaptchaChallenge: 'klicks' };
const kind = j => KIND[j.challengeType || j.type] || 'text';
const SRC = 'https://hcaptcha.com https://*.hcaptcha.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://recaptcha.google.com/recaptcha/';
// Ersetzt die Regeln der Hosterseite: deren eigene Skripte, Bilder und Rahmen laufen hier nicht
const CSP = `default-src 'none'; script-src ${SRC}; frame-src ${SRC}; connect-src ${SRC}; img-src ${SRC} data:; style-src 'unsafe-inline' ${SRC}; font-src ${SRC}; worker-src blob:; base-uri 'none'; form-action 'none'`;

let queue = Promise.resolve();
const lock = fn => { const p = queue.then(fn); queue = p.catch(() => {}); return p; };
const list = async () => (await call('/captcha/list') || []).filter(j => kind(j) !== 'oauth');
const seen = async id => { const { capSeen = [] } = await S.get('capSeen'); if (id && !capSeen.includes(id)) await S.set({ capSeen: [id, ...capSeen].slice(0, 100) }); return capSeen; };
const badge = n => { chrome.action.setBadgeBackgroundColor({ color: '#b3261e' }); return chrome.action.setBadgeText({ text: n ? String(n) : '' }); };

async function close(cap) {
  await S.remove('cap');
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [RULE] });
  if (cap?.win) await chrome.windows.remove(cap.win).catch(() => {});
}
async function open(job) {
  const { cap: old } = await S.get('cap');
  if (old?.id === job.id && old.win && await chrome.windows.update(old.win, { focused: true }).catch(() => null)) return;
  if (old) await close(old);
  await seen(job.id);
  const cap = { id: job.id, hoster: job.hoster, explain: job.explain || '', kind: kind(job) };
  if (cap.kind !== 'h' && cap.kind !== 're') {
    await S.set({ cap });
    cap.win = (await chrome.windows.create({ url: `captcha.html?id=${job.id}`, type: 'popup', width: 480, height: 460 })).id;
    return S.set({ cap });
  }
  const info = await call('/captcha/get', job.id, 'rawtoken');
  const host = new URL(info.contextUrl).host;
  if (!info.siteKey || !host) throw new Error('JDownloader hat unvollständige Captcha-Daten geliefert.');
  let v3 = null; try { v3 = info.v3Action ? JSON.parse(info.v3Action) : null; } catch { /* ohne Aktion */ }
  cap.info = { kind: cap.kind, key: info.siteKey, invisible: info.type === 'INVISIBLE', enterprise: !!info.enterprise, v3, s: info.stoken || null, hoster: job.hoster };
  const win = await chrome.windows.create({ url: 'about:blank', type: 'popup', width: 460, height: 680 });
  Object.assign(cap, { win: win.id, tab: win.tabs[0].id });
  await S.set({ cap });
  const drop = ['content-security-policy-report-only', 'content-disposition', 'cross-origin-embedder-policy', 'cross-origin-opener-policy', 'permissions-policy', 'referrer-policy', 'refresh'];
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [RULE], addRules: [{ id: RULE, priority: 10,
    condition: { tabIds: [cap.tab], resourceTypes: ['main_frame'] },
    action: { type: 'modifyHeaders', responseHeaders: [
      { header: 'content-security-policy', operation: 'set', value: CSP }, { header: 'content-type', operation: 'set', value: 'text/html; charset=utf-8' },
      ...drop.map(header => ({ header, operation: 'remove' }))] } }] });
  await chrome.tabs.update(cap.tab, { url: `${/^http:/i.test(info.siteUrl || '') ? 'http' : 'https'}://${host}/robots.txt` });
}

// Läuft auf der Hosterseite, abgeschottet: Seite leeren, Ergebnis weitergeben
function prepare(c) {
  if (document.getElementById('jd-captcha')) return false;
  const el = (t, text, css) => { const e = document.createElement(t); e.textContent = text; e.style.cssText = css; return e; };
  const b = document.createElement('body'); b.style.cssText = 'margin:0;font:14px/1.5 Arial,Helvetica,sans-serif;background:#dbf5fb;color:#18383f';
  const box = document.createElement('div'); box.id = 'jd-captcha'; box.style.minHeight = '90px';
  const msg = el('p', 'Lädt …', 'color:#4d666c'); msg.id = 'jd-text';
  const skip = el('button', 'Überspringen', 'font:inherit;padding:5px 12px;border:1px solid #9a9a9a;border-radius:3px;background:linear-gradient(#fdfdfd,#e3e3e3);color:#18383f;cursor:pointer');
  skip.onclick = e => { if (e.isTrusted) chrome.runtime.sendMessage({ type: 'captchaSkip' }); };
  const main = el('div', '', 'padding:16px 12px'), bar = el('div', '', 'padding:6px 12px;background:#18383f;color:#cfeaf0;font-size:16px;font-weight:bold;font-style:italic');
  bar.append(el('span', 'Links an', 'color:#f3b91c'), ' JDownloader'); b.append(bar, main);
  main.append(el('h1', `Captcha für ${c.hoster}`, 'font-size:18px;margin:0 0 4px'), el('p', 'Löse das Captcha, dann lädt JDownloader weiter.', 'margin:0 0 16px'), box, msg, skip);
  document.documentElement.replaceChildren(document.createElement('head'), b);
  document.title = 'Captcha für JDownloader';
  document.addEventListener('jd-captcha', e => {
    const [state, token] = String(e.detail).split('|');
    msg.textContent = { bereit: '', ok: 'Sende an JDownloader …', neu: 'Abgelaufen, bitte noch einmal lösen.' }[state] ?? 'Das Captcha konnte nicht geladen werden. Ein Werbeblocker kann die Ursache sein.';
    if (state === 'ok') chrome.runtime.sendMessage({ type: 'captchaToken', token }, r => { if (r?.error) msg.textContent = r.error; });
  });
  return true;
}
// Läuft auf derselben Seite im Seitenkontext: das Original-Captcha laden
function widget(c) {
  const tell = d => document.dispatchEvent(new CustomEvent('jd-captcha', { detail: d }));
  const done = t => tell('ok|' + t), api = () => c.kind === 'h' ? window.hcaptcha : c.enterprise ? window.grecaptcha.enterprise : window.grecaptcha;
  const v3 = c.kind === 're' && c.v3;
  const start = () => { try {
    if (v3) return api().ready(() => api().execute(c.key, c.v3).then(done, () => tell('fehler')));
    const id = api().render('jd-captcha', { sitekey: c.key, callback: done, 'expired-callback': () => tell('neu'), 'error-callback': () => tell('fehler'),
      ...(c.invisible ? { size: 'invisible' } : {}), ...(c.s ? { stoken: c.s } : {}) });
    tell('bereit'); if (c.invisible) api().execute(id);
  } catch { tell('fehler'); } };
  window.jdCaptchaStart = start;
  const s = document.createElement('script');
  s.src = c.kind === 'h' ? 'https://js.hcaptcha.com/1/api.js?render=explicit&onload=jdCaptchaStart&hl=de'
    : `https://www.google.com/recaptcha/${c.enterprise ? 'enterprise' : 'api'}.js?render=${v3 ? encodeURIComponent(c.key) : 'explicit'}&onload=jdCaptchaStart&hl=de`;
  s.onerror = () => tell('fehler'); document.head.append(s);
}
chrome.tabs.onUpdated.addListener(async (tabId, change) => {
  if (change.status !== 'complete') return;
  const { cap } = await S.get('cap');
  if (cap?.tab !== tabId) return;
  const target = { tabId };
  try {
    const [r] = await chrome.scripting.executeScript({ target, func: prepare, args: [cap.info] });
    if (r.result) await chrome.scripting.executeScript({ target, world: 'MAIN', func: widget, args: [cap.info] });
  } catch {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (t && t.url !== 'about:blank') failed(new Error(`Die Seite von ${cap.hoster} ist nicht erreichbar. Bitte das Captcha direkt im JDownloader lösen.`));
  }
});
const failed = e => chrome.notifications.create({ type: 'basic', iconUrl: 'icons/128.png', title: 'Captcha', message: e.message });

async function check(manual) {
  const { account, device, capOff, capAsk } = await chrome.storage.local.get(['account', 'device', 'capOff', 'capAsk']);
  const { cap, capNext = 0 } = await S.get(['cap', 'capNext']);
  if (!account || !device || capOff) { if (cap) await close(cap); await badge(0); return []; }
  if (!manual && Date.now() < capNext) return [];
  let jobs;
  try { jobs = await list(); } catch (e) { await S.set({ capNext: Date.now() + 300000 }); await badge(0); throw e; }   // offline: 5 Minuten Ruhe
  await S.set({ capNext: 0 }); await badge(jobs.length);
  let open_ = cap;
  if (cap && !jobs.some(j => j.id === cap.id)) { await close(cap); open_ = null; }            // woanders gelöst oder abgelaufen
  else if (cap) await call('/captcha/keepAlive', cap.id).catch(() => {});
  const old = await seen(), fresh = jobs.filter(j => !old.includes(j.id));
  if (capAsk) for (const j of fresh) {
    await seen(j.id);
    chrome.notifications.create(`cap-${j.id}`, { type: 'basic', iconUrl: 'icons/128.png', title: 'JDownloader braucht ein Captcha', message: `${j.hoster}: zum Lösen hier klicken`, requireInteraction: true });
  } else if (fresh.length && !open_) await open(fresh[0]).catch(failed);
  return jobs;
}
const answer = (id, fn) => lock(async () => {
  const { cap } = await S.get('cap');
  if (!cap || cap.id !== id) throw new Error('Dieses Captcha ist abgelaufen.');
  try { await fn(cap); } catch (e) { throw e.type === 'NOT_AVAILABLE' ? new Error('Dieses Captcha ist abgelaufen.') : e; }
  await close(cap);
}).then(() => { lock(() => check(true)).catch(() => {}); });
const solve = (id, result, ...format) => answer(id, () => call('/captcha/solve', id, result, ...format));
const skip = id => answer(id, () => call('/captcha/skip', id, 'SINGLE'));

export const captchaActions = {
  captchas: () => lock(() => check(true)).then(l => l.map(j => ({ id: j.id, hoster: j.hoster }))),
  captchaOpen: m => lock(async () => { const j = (await list()).find(x => x.id === m.id); if (!j) throw new Error('Dieses Captcha ist abgelaufen.'); await open(j); }),
  captchaGet: async m => { const { cap } = await S.get('cap'); if (cap?.id !== m.id) throw new Error('Dieses Captcha ist abgelaufen.');
    const img = await call('/captcha/get', m.id);
    if (!/^(data:)?image\/(png|jpe?g|gif);base64,/i.test(img)) throw new Error('Diese Captcha-Art geht nur direkt im JDownloader.');
    return { hoster: cap.hoster, explain: cap.explain, kind: cap.kind, image: img.startsWith('data:') ? img : `data:${img}` }; },
  captchaSolve: m => solve(m.id, m.result),
  captchaDrop: m => skip(m.id)
};
// Nachrichten der Captcha-Seite: nur aus dem Tab, den die Erweiterung selbst geöffnet hat
export async function fromPage(m, sender) {
  const { cap } = await S.get('cap');
  if (!cap?.tab || sender.tab?.id !== cap.tab || sender.frameId !== 0) throw new Error('Dieses Captcha ist abgelaufen.');
  if (m.type === 'captchaSkip') return skip(cap.id);
  if (!/^[\w.-]{20,20000}$/.test(m.token || '')) throw new Error('Ungültige Captcha-Antwort.');
  return solve(cap.id, m.token, 'rawtoken');
}
chrome.windows.onRemoved.addListener(async win => { const { cap } = await S.get('cap'); if (cap?.win === win) await close(null); });
chrome.notifications.onClicked.addListener(n => { const id = Number(n.match(/^cap-(\d+)$/)?.[1]); if (id) { chrome.notifications.clear(n); captchaActions.captchaOpen({ id }).catch(failed); } });
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'captcha') lock(() => check()).catch(() => {}); });
chrome.alarms.get('captcha').then(a => a || chrome.alarms.create('captcha', { periodInMinutes: 0.5 }));

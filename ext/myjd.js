// MyJDownloader-Protokoll (https://my.jdownloader.org/developers/)
const API = 'https://api.jdownloader.org';
const APPKEY = 'links_an_jdownloader';
const enc = new TextEncoder(), dec = new TextDecoder();

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const unhex = s => Uint8Array.from(s.match(/../g) || [], x => parseInt(x, 16));
const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
const cat = (a, b) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
const sha = async b => hex(await crypto.subtle.digest('SHA-256', b));

async function sign(secret, text) {
  const k = await crypto.subtle.importKey('raw', unhex(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(text)));
}
// Erste Hälfte des Geheimnisses = IV, zweite Hälfte = Schlüssel
async function aes(secret, use) {
  const raw = unhex(secret);
  return [{ name: 'AES-CBC', iv: raw.slice(0, 16) },
    await crypto.subtle.importKey('raw', raw.slice(16), 'AES-CBC', false, [use])];
}
async function encrypt(secret, text) {
  const [alg, k] = await aes(secret, 'encrypt');
  return b64(await crypto.subtle.encrypt(alg, k, enc.encode(text)));
}
async function decrypt(secret, text) {
  const [alg, k] = await aes(secret, 'decrypt');
  return dec.decode(await crypto.subtle.decrypt(alg, k, unb64(text)));
}

let lastRid = 0;
const nextRid = () => (lastRid = Math.max(Date.now(), lastRid + 1));

export class JdError extends Error {
  constructor(type) { super(TEXT[type] || `MyJDownloader meldet: ${type}`); this.type = type; }
}
const TEXT = {
  NOT_CONFIGURED: 'Noch nicht angemeldet. Bitte die Einstellungen öffnen.',
  NO_DEVICE: 'Kein JDownloader ausgewählt. Bitte die Einstellungen öffnen.',
  AUTH_FAILED: 'Anmeldung fehlgeschlagen: E-Mail oder Passwort stimmt nicht.',
  EMAIL_INVALID: 'Diese E-Mail-Adresse kennt MyJDownloader nicht.',
  ERROR_EMAIL_NOT_CONFIRMED: 'Die E-Mail-Adresse ist bei MyJDownloader noch nicht bestätigt.',
  OFFLINE: 'Der JDownloader ist offline.',
  TOO_MANY_REQUESTS: 'Zu viele Anfragen, bitte kurz warten.',
  MAINTENANCE: 'MyJDownloader wird gerade gewartet.',
  NETWORK: 'MyJDownloader ist nicht erreichbar.'
};

async function request(url, init, secret) {
  let r, body;
  try {
    r = await fetch(url, { ...init, cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(20000) });
    body = await r.text();
  } catch { throw new JdError('NETWORK'); }
  let data;
  try { data = JSON.parse(body); } catch {
    try { data = JSON.parse(await decrypt(secret, body)); } catch { throw new JdError(r.ok ? 'BAD_RESPONSE' : `HTTP ${r.status}`); }
  }
  if (!r.ok) throw new JdError(data.type || `HTTP ${r.status}`);
  return data;
}

async function serverCall(path, params, secret) {
  const rid = nextRid();
  const q = path + '?' + Object.entries({ ...params, rid }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const data = await request(`${API}${q}&signature=${await sign(secret, q)}`, {}, secret);
  if (data.rid !== rid) throw new JdError('BAD_RESPONSE');
  return data;
}

async function connect(acc) {
  const r = await serverCall('/my/connect', { email: acc.email, appkey: APPKEY }, acc.loginSecret);
  const t = unhex(r.sessiontoken);
  const s = { token: r.sessiontoken,
    server: await sha(cat(unhex(acc.loginSecret), t)),
    device: await sha(cat(unhex(acc.deviceSecret), t)) };
  await chrome.storage.session.set({ session: s });
  return s;
}

let connecting = null;
async function withSession(fn) {
  const { account } = await chrome.storage.local.get('account');
  if (!account) throw new JdError('NOT_CONFIGURED');
  const fresh = () => (connecting ||= connect(account).finally(() => { connecting = null; }));
  const { session } = await chrome.storage.session.get('session');
  try { return await fn(session || await fresh()); } catch (e) {
    if (!session || !['TOKEN_INVALID', 'AUTH_FAILED', 'SESSION'].includes(e.type)) throw e;
    // Hat ein gleichzeitiger Aufruf schon neu angemeldet, dessen Sitzung nehmen
    const { session: now } = await chrome.storage.session.get('session');
    return fn(now && now.token !== session.token ? now : await fresh());
  }
}

export async function login(email, password) {
  email = email.trim().toLowerCase();
  const account = { email,
    loginSecret: await sha(enc.encode(email + password + 'server')),
    deviceSecret: await sha(enc.encode(email + password + 'device')) };
  await connect(account);                       // erst speichern, wenn die Anmeldung klappt
  await chrome.storage.local.set({ account });
  return devices();
}
export async function logout() {
  await chrome.storage.local.remove(['account', 'device']);
  await chrome.storage.session.clear();
}
export const devices = () => withSession(async s =>
  (await serverCall('/my/listdevices', { sessiontoken: s.token }, s.server)).list || []);

export async function call(path, ...params) {
  const { device } = await chrome.storage.local.get('device');
  return withSession(async s => {
    if (!device) throw new JdError('NO_DEVICE');
    const rid = nextRid();
    const body = await encrypt(s.device, JSON.stringify({
      apiVer: 1, url: path, rid, params: params.map(p => JSON.stringify(p)) }));
    const r = await request(`${API}/t_${s.token}_${device.id}${path}`,
      { method: 'POST', headers: { 'Content-Type': 'application/aesjson-jd; charset=utf-8' }, body }, s.device);
    if (r.rid !== rid) throw new JdError('BAD_RESPONSE');
    return r.data;
  });
}

export const addLinks = (links, { packageName = null, passwords = null, source = null, autostart = false } = {}) =>
  call('/linkgrabberv2/addLinks', { links: links.join('\n'), autostart, packageName, sourceUrl: source,
    extractPassword: passwords, downloadPassword: null, destinationFolder: null, priority: 'DEFAULT',
    overwritePackagizerRules: false });

// Google-Konto im JDownloader: 'ok', 'fehler' (z. B. Cookies abgelaufen) oder 'keins'
export async function googleAccount() {
  const list = await call('/accountsV2/listAccounts', { userName: false, enabled: true, valid: true, error: true, startAt: 0, maxResults: -1 });
  const g = (list || []).filter(a => a.hostname === 'drive.google.com' && a.enabled);
  return g.some(a => a.valid && !a.errorType) ? 'ok' : g.length ? 'fehler' : 'keins';
}

// Click'n'Load 2: AES-128-CBC, Schlüssel = IV, Auffüllung mit Nullbytes
export async function decryptCnl(crypted, keyHex) {
  const raw = unhex(keyHex), data = unb64(crypted.replace(/ /g, '+'));
  if (raw.length !== 16 || !data.length || data.length % 16) throw new Error('Click’n’Load-Daten sind ungültig.');
  const k = await crypto.subtle.importKey('raw', raw, 'AES-CBC', false, ['encrypt', 'decrypt']);
  // WebCrypto verlangt PKCS7: passenden Auffüllblock anhängen, dann bleiben die Daten unverändert
  const pad = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: data.slice(-16) }, k, new Uint8Array(0)));
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: raw }, k, cat(data, pad)));
}
export const splitLinks = t => [...new Set(t.replace(/[\0-\x08\x0e-\x1f]/g, '').split(/\s+/)
  .filter(x => /^(https?|ftp|magnet|dlc|ccf|rsdf|usenet|nzb)[a-z]*:/i.test(x)))];

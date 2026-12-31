export const $ = id => document.getElementById(id);
export async function ask(type, data = {}) {
  const r = await chrome.runtime.sendMessage({ ...data, type });
  if (!r || r.error) throw Object.assign(new Error(r?.error || 'Keine Antwort der Erweiterung.'), { type: r?.type });
  return r.data;
}
export function say(text, bad = false) { $('meldung').textContent = text; $('meldung').className = bad ? 'fehler' : 'leise'; }
export const size = b => { let i = 0; b = b || 0; while (b >= 1000 && i < 4) { b /= 1000; i++; } return `${b.toLocaleString('de-DE', { maximumFractionDigits: i > 1 ? 1 : 0 })} ${['B', 'kB', 'MB', 'GB', 'TB'][i]}`; };
export async function busy(btn, fn) { btn.disabled = true; try { await fn(); } catch (e) { say(e.message, true); } finally { btn.disabled = false; } }

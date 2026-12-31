// Reicht Click'n'Load-Aufrufe der Seite an die Erweiterung weiter (diese fragt nach)
addEventListener('message', e => {
  const d = e.data;
  if (e.source !== window || !d || d.__jdCnl !== 1 || typeof d.path !== 'string') return;
  const fields = {};
  for (const k of ['crypted', 'jk', 'passwords', 'package', 'urls'])
    if (typeof d.fields?.[k] === 'string' && d.fields[k].length < 2e6) fields[k] = d.fields[k];
  try { chrome.runtime.sendMessage({ type: 'cnl', path: d.path, fields }).catch(() => {}); } catch { /* Erweiterung neu geladen */ }
});

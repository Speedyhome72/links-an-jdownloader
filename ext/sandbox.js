addEventListener('message', e => {
  let r = '';
  try { r = new Function(`${e.data}\n;return typeof f === 'function' ? f() : '';`)(); } catch { /* ungültig */ }
  e.source.postMessage(String(r), '*');
});

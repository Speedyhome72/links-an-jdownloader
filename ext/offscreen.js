const frame = document.querySelector('iframe');
const ready = new Promise(r => frame.addEventListener('load', r, { once: true }));
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.to !== 'offscreen' || sender.id !== chrome.runtime.id) return;
  ready.then(() => {
    addEventListener('message', e => { if (e.source === frame.contentWindow) reply(String(e.data)); }, { once: true });
    frame.contentWindow.postMessage(m.jk, '*');
  });
  return true;
});

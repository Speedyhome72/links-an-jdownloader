// Läuft in der Seite selbst: beantwortet Anfragen an den lokalen Click'n'Load-Dienst
(() => {
  const target = u => {
    try {
      const x = new URL(u, document.baseURI);
      return x.port === '9666' && /^(127\.0\.0\.1|localhost)$/.test(x.hostname) ? x : null;
    } catch { return null; }
  };
  const fieldsOf = (url, body) => {
    const o = Object.fromEntries(url.searchParams);
    try {
      if (typeof body === 'string') body = new URLSearchParams(body);
      if (body instanceof URLSearchParams || body instanceof FormData)
        for (const [k, v] of body) if (typeof v === 'string') o[k] = v;
    } catch { /* unlesbar */ }
    return o;
  };
  const handle = (url, body) => {
    const path = url.pathname.replace(/\/+$/, '');
    if (/^\/flash\/add/.test(path)) { window.postMessage({ __jdCnl: 1, path, fields: fieldsOf(url, body) }, '*'); return 'success\r\n'; }
    if (path === '/jdcheck.js') return "jdownloader=true; var version='10023';";
    return 'JDownloader\r\n';
  };

  if (!('jdownloader' in window)) window.jdownloader = true;

  const submit = HTMLFormElement.prototype.submit;
  const action = (form, by) => target(by?.getAttribute?.('formaction') || form.getAttribute('action') || '');
  HTMLFormElement.prototype.submit = function () {
    const u = action(this);
    return u ? void handle(u, new FormData(this)) : submit.call(this);
  };
  addEventListener('submit', e => {
    const u = e.target instanceof HTMLFormElement && action(e.target, e.submitter);
    if (u) { e.preventDefault(); handle(u, new FormData(e.target)); }
  }, true);

  const fetch0 = window.fetch;
  window.fetch = async function (input, init) {
    const u = target(input instanceof Request ? input.url : input);
    if (!u) return fetch0.apply(this, arguments);
    const body = init?.body ?? (input instanceof Request && input.method !== 'GET' ? await input.clone().text() : undefined);
    return new Response(handle(u, body), { headers: { 'Content-Type': 'text/plain' } });
  };

  const X = XMLHttpRequest.prototype, open = X.open, send = X.send, urls = new WeakMap();
  X.open = function (m, u) {
    const t = target(u);
    if (t) urls.set(this, t); else urls.delete(this);
    return open.apply(this, arguments);
  };
  X.send = function (body) {
    const u = urls.get(this);
    if (!u) return send.apply(this, arguments);
    const text = handle(u, body);
    setTimeout(() => {
      for (const [k, v] of Object.entries({ readyState: 4, status: 200, statusText: 'OK', responseText: text, response: text, responseURL: u.href }))
        Object.defineProperty(this, k, { configurable: true, value: v });
      for (const ev of ['readystatechange', 'load', 'loadend']) this.dispatchEvent(new ProgressEvent(ev));
    }, 0);
  };
})();

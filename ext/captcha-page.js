import { $, ask, say, busy } from './ui.js';
const id = Number(new URLSearchParams(location.search).get('id'));
let c, points = [];
const marks = () => { $('feld').querySelectorAll('.punkt').forEach(p => p.remove());
  for (const p of points) { const m = document.createElement('span'); m.className = 'punkt'; m.style.left = `${p.x / $('bild').naturalWidth * 100}%`; m.style.top = `${p.y / $('bild').naturalHeight * 100}%`; $('feld').append(m); } };
$('weg').onclick = e => busy(e.target, () => ask('captchaDrop', { id }));
$('zurueck').onclick = () => { points = []; marks(); };
$('bild').onclick = e => { if (!c?.kind.startsWith('klick')) return; const b = $('bild'), r = b.getBoundingClientRect();
  const p = { x: Math.round((e.clientX - r.left) / r.width * b.naturalWidth), y: Math.round((e.clientY - r.top) / r.height * b.naturalHeight) };
  points = c.kind === 'klick' ? [p] : [...points, p]; marks(); };
$('form').onsubmit = e => { e.preventDefault(); busy($('senden'), async () => {
  let result = $('antwort').value.trim();
  if (c.kind === 'klick') result = points.length ? JSON.stringify(points[0]) : '';
  if (c.kind === 'klicks') result = points.length ? JSON.stringify({ x: points.map(p => p.x), y: points.map(p => p.y) }) : '';
  if (!result) throw new Error(c.kind === 'text' ? 'Bitte die Antwort eingeben.' : 'Bitte ins Bild klicken.');
  await ask('captchaSolve', { id, result }); }); };
try {
  c = await ask('captchaGet', { id }); const klick = c.kind !== 'text';
  $('hoster').textContent = c.hoster; $('bild').src = c.image; $('textfeld').hidden = klick; $('zurueck').hidden = c.kind !== 'klicks';
  $('hinweis').textContent = c.explain || (klick ? 'Klicke auf die gesuchte Stelle im Bild.' : 'Gib ein, was im Bild steht.');
  if (klick) $('bild').classList.add('klick'); else $('antwort').focus();
  say('');
} catch (e) { say(e.message, true); $('senden').disabled = true; }

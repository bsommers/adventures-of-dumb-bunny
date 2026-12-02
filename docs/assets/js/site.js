// Landing page behaviour: counters, explorer (search + category pills), copy buttons, lightbox. Reads assets/data/catalog.json.
import './md-viewer-boot.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) n.append(k);
  return n;
};
const IMG = { 'Dumb Bunny': 'dumb-bunny', 'Parkway Raccoon': 'parkway-raccoon', 'Fencing Ferret': 'fencing-ferret', 'The Fox': 'fox', 'Perring Parkway Pete': 'perring-parkway-pete' };

// copy buttons
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  const text = $(b.dataset.copy)?.textContent ?? '';
  try { await navigator.clipboard.writeText(text); } catch {
    const t = el('textarea', { value: text }); document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
  }
  const old = b.textContent; b.textContent = 'Copied!'; setTimeout(() => (b.textContent = old), 1400);
});

// lightbox
const lb = $('#lightbox');
document.addEventListener('click', (e) => {
  const f = e.target.closest('figure button');
  if (f) {
    const img = $('img', f);
    $('img', lb).src = img.dataset.full || img.src; $('img', lb).alt = img.alt;
    $('p', lb).textContent = $('figcaption', f.closest('figure')).textContent;
    lb.showModal();
  } else if (e.target === lb || e.target.closest('#lightbox .close')) lb.close();
});

// catalog-driven parts
const cat = await (await fetch('assets/data/catalog.json')).json();
for (const [k, v] of Object.entries(cat.counts)) document.querySelectorAll(`[data-count="${k}"]`).forEach((n) => (n.textContent = v));

const entries = [
  ...cat.characters.map((c) => ({ cat: 'Characters', title: c.name, text: c.description, img: `assets/gallery/${IMG[c.name]}.png` })),
  ...cat.chapters.map((c) => ({ cat: 'Chapters', title: `${c.n}. ${c.title}`, text: `${c.zone} - ${c.objectiveLabel}${c.count ? ' (' + c.count + ')' : ''}. ${c.hint}`, href: c.url, link: 'Play this chapter' })),
  ...cat.controls.map((c) => ({ cat: 'Controls', title: c.action, text: `Keyboard: ${c.keyboard}   Touch: ${c.touch}` })),
  ...cat.tools.map((t) => ({ cat: 'Tools', title: t.path, text: t.what })),
];
const cats = ['All', 'Characters', 'Chapters', 'Controls', 'Tools'];
let active = 'All';
const list = $('#ex-list'), q = $('#ex-q'), pills = $('#ex-pills');
function render() {
  const term = q.value.trim().toLowerCase();
  const hits = entries.filter((e) => (active === 'All' || e.cat === active) && (!term || `${e.title} ${e.text} ${e.cat}`.toLowerCase().includes(term)));
  list.replaceChildren(...(hits.length ? hits.map((e) => el('article', { className: 'card' },
    ...(e.img ? [el('img', { src: e.img, alt: '', loading: 'lazy', width: 96, height: 96, style: 'float:right;width:84px;height:84px;object-fit:contain' })] : []),
    el('span', { className: 'tag', textContent: e.cat }), el('h3', { textContent: e.title }), el('p', { textContent: e.text }),
    ...(e.href ? [el('a', { className: 'btn sm', href: e.href, textContent: e.link })] : []))) : [el('p', { className: 'empty', textContent: 'No matches.' })]));
  $('#ex-n').textContent = `${hits.length} of ${entries.length}`;
}
for (const c of cats) pills.append(el('button', { className: 'pill', type: 'button', textContent: c, onclick: () => { active = c; for (const p of pills.children) p.setAttribute('aria-pressed', String(p.textContent === c)); render(); } }));
pills.firstChild.setAttribute('aria-pressed', 'true');
for (const p of [...pills.children].slice(1)) p.setAttribute('aria-pressed', 'false');
q.addEventListener('input', render);
render();

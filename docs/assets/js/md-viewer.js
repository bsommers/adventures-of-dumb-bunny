// In-page Markdown viewer: fetch md/<path>, parse GFM (vendored marked), sanitize (vendored DOMPurify), deep-link via ?doc= / #doc=.
import { marked } from '../vendor/marked/marked.esm.js';
import DOMPurify from '../vendor/dompurify/purify.es.mjs';

const REPO = 'bsommers/adventures-of-dumb-bunny';
const RAW = `https://raw.githubusercontent.com/${REPO}/main/`;
const BLOB = `https://github.com/${REPO}/blob/main/`;
const MD_ROOT = 'md/';

const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
/** Resolve a repo-relative link against the folder of the current doc. Returns null if it escapes the repo. */
export function resolveRepoPath(base, rel) {
  const parts = (dirOf(base) + rel).split('/');
  const out = [];
  for (const s of parts) {
    if (s === '' || s === '.') continue;
    if (s === '..') { if (!out.length) return null; out.pop(); } else out.push(s);
  }
  return out.join('/');
}
const isExternal = (u) => /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(u);
export function viewerHref(path, anchor = '') { return `?doc=${encodeURIComponent(path)}${anchor}`; }

export function currentDoc() {
  const q = new URLSearchParams(location.search).get('doc');
  if (q) return q;
  const m = location.hash.match(/^#doc=(.+)$/);
  return m ? decodeURIComponent(m[1]) : null;
}
const safeDocPath = (p) => /^[\w./-]+\.md$/.test(p) && !p.includes('..');

function rewrite(root, docPath) {
  for (const a of root.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (!href || href.startsWith('#')) continue;
    if (isExternal(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; continue; }
    const [pathPart, hash = ''] = href.split('#');
    const target = resolveRepoPath(docPath, pathPart);
    if (target === null) continue;
    if (target.endsWith('.md')) a.setAttribute('href', viewerHref(target, hash ? '#' + hash : ''));
    else { a.setAttribute('href', BLOB + target.replace(/\/$/, '')); a.target = '_blank'; a.rel = 'noopener noreferrer'; }
  }
  for (const img of root.querySelectorAll('img[src]')) {
    const src = img.getAttribute('src');
    if (isExternal(src)) continue;
    const target = resolveRepoPath(docPath, src);
    if (target !== null) img.setAttribute('src', MD_ROOT + target);
    img.loading = 'lazy';
  }
}

export function initViewer({ panel, body, title, raw, download, github, close }) {
  async function open(path, { push = true, anchor = '' } = {}) {
    if (!safeDocPath(path)) { body.textContent = 'Unknown document.'; panel.hidden = false; return; }
    panel.hidden = false;
    title.textContent = path;
    raw.href = RAW + path; github.href = BLOB + path;
    download.href = MD_ROOT + path; download.setAttribute('download', path.split('/').pop());
    body.setAttribute('aria-busy', 'true');
    body.textContent = 'Loading...';
    try {
      const res = await fetch(MD_ROOT + path);
      if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
      const html = DOMPurify.sanitize(marked.parse(await res.text(), { gfm: true }));
      const tpl = document.createElement('template');
      tpl.innerHTML = html;
      rewrite(tpl.content, path);
      body.replaceChildren(tpl.content);
    } catch (e) {
      body.textContent = `Could not load ${path}: ${e.message}`;
    }
    body.removeAttribute('aria-busy');
    if (push) history.pushState({ doc: path }, '', viewerHref(path, anchor));
    if (anchor) document.getElementById(decodeURIComponent(anchor.slice(1)))?.scrollIntoView();
    else panel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
  function closeViewer() { panel.hidden = true; history.pushState({}, '', location.pathname + '#docs'); }
  close?.addEventListener('click', closeViewer);
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="?doc="], [data-md]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    const path = a.dataset.md || new URLSearchParams(a.getAttribute('href')).get('doc');
    if (!path) return;
    e.preventDefault();
    const h = a.getAttribute('href') || '';
    open(path, { anchor: h.includes('#') ? h.slice(h.indexOf('#')) : '' });
  });
  addEventListener('popstate', () => { const d = currentDoc(); if (d) open(d, { push: false }); else panel.hidden = true; });
  const d = currentDoc();
  if (d) open(d, { push: false });
  return { open };
}

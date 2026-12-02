// The Web hub (desktop + phone). Talks only to The Web API. All content is set as text, never HTML.
'use strict';
// Host: 'web' (browser / phone) or 'figma' (inside the Figma plugin, which can't use browser storage, page links or Google's picker).
const IN_FIGMA = window.RD_HOST === 'figma';
const FIG = window.RD_FIGMA || null;   // Figma add-ons (find, apply, deploy), only present in the plugin
function memStore(seed) { const m = Object.assign({}, seed || {}); return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); if (FIG) FIG.persist(k, String(v)); }, removeItem: (k) => { delete m[k]; if (FIG) FIG.persist(k, null); } }; }
const LS = IN_FIGMA ? memStore(window.RD_SEED) : localStorage;
const SS = IN_FIGMA ? memStore() : sessionStorage;
let vhash = IN_FIGMA ? (window.RD_START_HASH || '') : null;
function getHash() { return IN_FIGMA ? vhash : location.hash; }
function setHash(h) { h = h ? (h[0] === '#' ? h : '#' + h) : ''; if (IN_FIGMA) { vhash = h; S.filter = 'all'; S.q = ''; route(); } else location.hash = h; }
function openUrl(u) { if (IN_FIGMA) FIG.openUrl(u); else window.open(u, '_blank', 'noopener'); }
if (IN_FIGMA) document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
  const h = a.getAttribute('href');
  if (h.startsWith('#')) { e.preventDefault(); setHash(h); }
  else if (/^https?:/.test(h)) { e.preventDefault(); openUrl(a.href); }
}, true);
const CFG = window.RD_CONFIG;
const API = CFG.API_BASE;
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const app = document.getElementById('app');
let session = LS.getItem('rd_session');
// Theme: remembered per device; first visit follows the system setting.
function applyTheme(t) { document.documentElement.dataset.theme = t; const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === 'dark' ? '#0e0e10' : '#f4f4f5'; }
applyTheme(LS.getItem('rd_theme') || ((IN_FIGMA ? document.documentElement.classList.contains('figma-dark') : matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'));
const S = { me: null, people: [], projects: [], todos: [], filter: 'all', q: '', timer: null, openTodo: null, error: null };

// ---------- icons (inline SVG, stroke) ----------
const ICONS = {
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  flag: 'M4 21V4m0 0h11l-2 4 2 4H4', inbox: 'M3 13h5l1 3h6l1-3h5M5 5h14l2 8v6H3v-6z', folder: 'M3 7h6l2 2h10v10H3z',
  plus: 'M12 5v14M5 12h14', archive: 'M3 4h18v4H3zM5 8v12h14V8M10 12h4', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm9 3-4-4', chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  cal: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4', x: 'M6 6l12 12M18 6 6 18', check: 'M5 12l5 5 9-10', link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  people: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 19v-1a4 4 0 0 0-3-3.9M16 3.1A4 4 0 0 1 16 11',
  plug: 'M9 2v6M15 2v6M7 8h10v4a5 5 0 0 1-10 0zM12 17v5', menu: 'M4 6h16M4 12h16M4 18h16', back: 'M15 18l-6-6 6-6', out: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3',
  doc: 'M6 2h9l5 5v15H6zM14 2v6h6M9 13h7M9 17h7', mail: 'M3 5h18v14H3zM3 6l9 7 9-7', pen: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', alert: 'M12 9v4M12 17h.01M10.3 3.9 2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  card: 'M2 6h20v12H2zM2 10h20M6 15h4', at: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM16 12v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-3.5 7.1',
  refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5', trash: 'M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3',
};
function icon(name, cls) { const ns = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i' + (cls ? ' ' + cls : '')); const p = document.createElementNS(ns, 'path'); p.setAttribute('d', ICONS[name] || ''); s.appendChild(p); return s; }
const BRAND = {
  gdoc: { name: 'Google Docs', desc: 'Copy changes and comments in your copy docs', color: '#1a73e8', icon: 'doc', live: true },
  gmail: { name: 'Gmail', desc: 'Emails mentioning this project, from everyone who connected Gmail', color: '#d93025', icon: 'mail', live: true },
  asana: { name: 'Asana', desc: 'Two-way: tasks appear in Asana, done in one is done in both', color: '#f06a6a', icon: 'check', live: true },
  slack: { name: 'Slack', desc: 'New messages in the channels and DMs you pick', color: '#4a154b', icon: 'chat', live: true },
  imessage: { name: 'Texts (iMessage)', desc: 'New texts in the conversations you pick, via your Mac', color: '#34c759', icon: 'chat', live: true },
  figma: { name: 'Figma comments', desc: 'Comments left on the deck, with every reply', color: '#a259ff', icon: 'pen', live: true },
  fireflies: { name: 'Fireflies', desc: 'Action items from call transcripts', color: '#e0315d', icon: 'chat', live: false, why: 'Needs a Fireflies API key. Planned.' },
};
function logo(kind) { const b = BRAND[kind]; const d = el('div', 'logo'); d.style.background = b.color + '14'; d.style.color = b.color; d.appendChild(icon(b.icon)); return d; }

// ---------- helpers ----------
const COLORS = ['#e8590c', '#2f5bd3', '#18794e', '#6e56cf', '#c2255c', '#0b7285', '#5c940d', '#b25e09'];
function initials(n) { const p = String(n || '?').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean); return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase(); }
function avatar(name, big) { const a = el('div', 'av' + (big ? ' big' : ''), name ? initials(name) : '+'); if (!name) a.classList.add('none'); let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0; a.style.background = COLORS[h % COLORS.length]; a.title = name || 'Unassigned'; return a; }
function ago(iso) { if (!iso) return 'never'; const s = Math.round((Date.now() - new Date(iso)) / 1000); if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago'; return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
function dueLabel(d) { if (!d) return null; const t = new Date(); t.setHours(0, 0, 0, 0); const due = new Date(d + 'T00:00:00'); const diff = Math.round((due - t) / 864e5); return { text: diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), late: diff < 0 }; }
const firstName = (n) => String(n || '').split(/[\s@]/)[0];
function toast(t) { const d = el('div', 'toast', t); document.body.appendChild(d); setTimeout(() => d.remove(), 2600); }
function healthy(s) { return s.enabled && !s.last_error && s.last_success_at && (Date.now() - new Date(s.last_success_at)) < 10 * 60e3; }

async function api(path, opts = {}) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 60000);
  try {
    const r = await fetch(API + path, { ...opts, signal: ctl.signal, headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: 'Bearer ' + session } : {}) } });
    const body = await r.json().catch(() => ({}));
    if (r.status === 401) { LS.removeItem('rd_session'); session = null; route(); throw new Error(body.message || 'Please sign in again.'); }
    if (!r.ok) throw new Error(body.message || ('Error ' + r.status));
    return body;
  } catch (e) { if (e.name === 'AbortError') throw new Error('The server took too long to answer. Try again.'); throw e; }
  finally { clearTimeout(t); }
}
const post = (p, b) => api(p, { method: 'POST', body: JSON.stringify(b || {}) });
const patch = (p, b) => api(p, { method: 'PATCH', body: JSON.stringify(b || {}) });

// ---------- boot: session / errors / pairing from the URL ----------
(function readHash() {
  if (IN_FIGMA) return;
  const h = new URLSearchParams(getHash().slice(1));
  let dirty = false;
  if (h.get('session')) { session = h.get('session'); LS.setItem('rd_session', session); dirty = true; }
  if (h.get('error')) { S.error = h.get('error'); dirty = true; }
  if (h.get('pair')) { SS.setItem('rd_pair', h.get('pair')); dirty = true; }
  if (dirty) history.replaceState(null, '', location.pathname + (SS.getItem('rd_after') || ''));
  SS.removeItem('rd_after');
})();
function signIn(extra) { if (IN_FIGMA) { openUrl(CFG.HUB_URL || API); toast('Finish this in your browser, then come back.'); return; } SS.setItem('rd_after', location.hash || ''); location.href = `${API}/auth/start?return=${encodeURIComponent(location.origin + location.pathname)}${extra || ''}`; }

// ---------- routing ----------
function currentRoute() { const h = new URLSearchParams(getHash().slice(1)); if (h.get('p')) return { v: 'project', id: h.get('p'), task: h.get('t') }; if (getHash() === '#billing') return { v: 'billing' }; if (getHash() === '#people') return { v: 'people' }; if (getHash() === '#mine') return { v: 'mine' }; if (getHash() === '#setup') return { v: 'setup' }; if (getHash() === '#studio') return { v: 'studio' }; return { v: 'home' }; }
// Each navigation gets a number. Refresh timers and slow loads from an earlier page check it and stop,
// so an old page can never draw over the one you're on (this caused tasks to vanish and reappear).
let ROUTE_GEN = 0;
const stale = (g) => g !== ROUTE_GEN;
function poll(fn, ms) {
  const g = ROUTE_GEN;
  const id = setInterval(() => { if (stale(g)) { clearInterval(id); return; } if (document.hidden || S.modalOpen) return; fn(g); }, ms);
  S.timer = id;
}
// What a page shows, minus timestamps that change on every background check.
const projectsSig = (ps) => JSON.stringify((ps || []).map((p) => [p.id, p.name, p.status, p.open, p.done, p.needs_look, (p.sources || []).map((s) => [s.id, s.kind, s.display_name, s.enabled, healthy(s), s.last_error])]));
async function route() {
  clearInterval(S.timer);
  ROUTE_GEN++;
  S.redraw = null; S.redrawBoard = null;
  if (!session) return renderSignIn();
  if (!S.me) { try { [S.me, S.people, S.projects] = await Promise.all([api('/me'), api('/people'), api('/projects')]); } catch (e) { if (!session) return; app.textContent = ''; app.appendChild(el('p', 'err', e.message)); return; } }
  const pair = SS.getItem('rd_pair');
  if (pair) return renderPair(pair);
  const r = currentRoute();
  shell(r);
  if (r.v === 'project') await viewProject(r.id);
  else if (r.v === 'people') viewPeople();
  else if (r.v === 'mine') await viewMine();
  else if (r.v === 'setup') viewSetup();
  else if (r.v === 'studio') viewStudio();
  else if (r.v === 'billing') await viewBilling();
  else await viewHome();
}
if (!IN_FIGMA) window.addEventListener('hashchange', () => { S.filter = 'all'; S.q = ''; route(); });

function renderSignIn() {
  if (IN_FIGMA) return FIG.renderConnect(app, (tok) => { session = tok; LS.setItem('rd_session', tok); S.me = null; route(); });
  app.textContent = '';
  const w = el('div', 'signin'); const b = el('div', 'box');
  b.append(el('h1', null, 'The Web'), el('p', null, 'Every copy change, comment and email on a project, plus the tasks you hand out, as one list. In Figma, on your desktop and on your phone.'));
  if (S.error) b.appendChild(el('p', 'err', S.error));
  const go = el('button', 'btn dark', 'Sign in with Google'); go.onclick = () => signIn(); b.appendChild(go);
  b.appendChild(el('p', 'muted', 'Use your SixTwentySix Google account. The Web can only read the docs you add to it.'));
  w.appendChild(b); app.appendChild(w);
}

function renderPair(code) {
  app.textContent = '';
  const w = el('div', 'signin'); const b = el('div', 'box');
  b.append(el('h1', null, 'Connect Figma'), el('p', null, `The Web plugin is asking to sign in as you. Code: ${code}`), el('p', 'muted', 'Only approve this if you just opened the plugin and it shows the same code.'));
  const msg = el('p', 'err'); const row = el('div', 'actions');
  const ok = el('button', 'btn dark', 'Approve'); const no = el('button', 'btn', 'Cancel');
  ok.onclick = async () => { ok.disabled = true; try { await post('/pair/approve', { code }); SS.removeItem('rd_pair'); b.textContent = ''; b.append(el('h1', null, 'Figma is connected'), el('p', null, 'Go back to Figma. Your to-do list opens there in a few seconds.')); const g = el('button', 'btn', 'Open my tasks'); g.onclick = () => route(); b.appendChild(g); } catch (e) { msg.textContent = e.message; ok.disabled = false; } };
  no.onclick = () => { SS.removeItem('rd_pair'); route(); };
  row.append(ok, no); b.append(row, msg); w.appendChild(b); app.appendChild(w);
}

// ---------- shell (sidebar) ----------
let MAIN;
function shell(r) {
  app.textContent = '';
  const sh = el('div', 'shell'); const side = el('nav', 'side'); MAIN = el('main', 'main');
  const me = el('div', 'me'); me.appendChild(avatar(S.me.name || S.me.email, true));
  const who = el('div', 'who'); who.append(el('b', null, S.me.name || S.me.email), el('span', null, S.me.email)); me.appendChild(who); side.appendChild(me);
  const nav = (label, ic, href, on, n, hot) => { const a = el('a', 'nav' + (on ? ' on' : '')); a.href = href; a.append(icon(ic), el('span', null, label)); if (n) a.appendChild(el('span', 'n' + (hot ? ' hot' : ''), String(n))); a.onclick = () => sh.classList.remove('open'); side.appendChild(a); };
  side.appendChild(el('div', 'navlabel', 'Main'));
  nav('Home', 'folder', '#', r.v === 'home');
  nav('My tasks', 'inbox', '#mine', r.v === 'mine', S.me.unread || null, !!S.me.unread);
  nav('People', 'people', '#people', r.v === 'people');
  nav('Studio connections', 'plug', '#studio', r.v === 'studio');
  nav('Get set up', 'refresh', '#setup', r.v === 'setup');
  if (S.me.is_admin) nav('Billing', 'card', '#billing', r.v === 'billing');
  side.appendChild(el('div', 'navlabel', 'Projects'));
  for (const p of S.projects) nav(p.name, 'folder', '#p=' + p.id, r.v === 'project' && r.id === p.id, p.needs_look || p.open || null, !!p.needs_look);
  const np = el('a', 'nav'); np.href = 'javascript:void 0'; np.append(icon('plus'), el('span', null, 'New project')); np.onclick = newProjectModal; side.appendChild(np);
  side.appendChild(el('div', 'grow'));
  const th = el('div', 'theme'); th.append(icon('moon'), el('span', null, 'Dark mode'));
  const tg = el('button', 'toggle' + (document.documentElement.dataset.theme === 'dark' ? ' on' : '')); tg.title = 'Dark mode';
  tg.onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; LS.setItem('rd_theme', t); applyTheme(t); tg.classList.toggle('on', t === 'dark'); };
  th.appendChild(tg); side.appendChild(th);
  const so = el('a', 'nav'); so.href = 'javascript:void 0'; so.append(icon('out'), el('span', null, 'Sign out')); so.onclick = async () => { try { await post('/signout'); } catch (e) {} LS.removeItem('rd_session'); session = null; S.me = null; route(); }; side.appendChild(so);
  side.appendChild(el('div', 'env', `The Web · ${CFG.ENV_LABEL || ''}`));
  sh.append(side, MAIN); app.appendChild(sh);
  sh.addEventListener('click', (e) => { if (sh.classList.contains('open') && !side.contains(e.target) && !e.target.closest('.menu')) sh.classList.remove('open'); });
  S.shell = sh;
}
function menuBtn() { const b = el('button', 'btn ghost menu'); b.appendChild(icon('menu')); b.onclick = (e) => { e.stopPropagation(); S.shell.classList.add('open'); }; return b; }

// ---------- task filters ----------
const FILTERS = [
  ['all', 'All', () => true],
  ['fyi', 'FYI', (t) => t.lane === 'fyi'],
  ['copy', 'Copy changes', (t) => t.kind.startsWith('copy_')],
  ['comment', 'Comments', (t) => t.kind === 'comment'],
  ['email', 'Emails', (t) => t.kind === 'email'],
  ['message', 'Messages', (t) => t.kind === 'message'],
  ['manual', 'Tasks', (t) => t.kind === 'manual'],
  ['mine', 'Assigned to me', (t) => t.assignee_id === S.me.id],
];
function matches(t) {
  const f = FILTERS.find((x) => x[0] === S.filter) || FILTERS[0];
  if (S.filter !== 'fyi' && t.lane === 'fyi') return false;
  if (!f[2](t)) return false;
  if (!S.q) return true;
  const hay = [t.title, t.description, t.message && t.message.text, t.message && t.message.from, t.before_text, t.after_text, t.section, t.tab_title, t.location_note, t.doc_name, t.assignee_name, t.comment && t.comment.content, t.email && t.email.snippet].join(' ').toLowerCase();
  return hay.includes(S.q.toLowerCase());
}

// ---------- Home: every project as a folder ----------
async function viewHome() {
  const draw = (mine) => {
    MAIN.textContent = '';
    const cr = el('div', 'crumbs'); cr.append(menuBtn(), icon('folder'), el('b', null, 'Projects')); MAIN.appendChild(cr);
    const head = el('div', 'head'); head.appendChild(el('h1', null, 'Projects')); head.appendChild(el('div', 'sp'));
    const s = el('div', 'search'); s.appendChild(icon('search')); const si = el('input'); si.placeholder = 'Search projects'; si.value = S.q; s.appendChild(si); head.appendChild(s);
    const nb = el('button', 'btn dark'); nb.append(icon('plus'), el('span', null, 'New project')); nb.onclick = newProjectModal; head.appendChild(nb);
    MAIN.appendChild(head);
    if (S.me.google !== 'ok') MAIN.appendChild(el('div', 'banner', 'Your Google access needs renewing, so docs may have stopped updating. Sign out and sign in again.'));
    const wrap = el('div', 'homegrid'); const grid = el('div', 'folders'); wrap.appendChild(grid);
    const drawGrid = () => {
      grid.textContent = '';
      for (const p of S.projects.filter((x) => x.name.toLowerCase().includes(si.value.toLowerCase()))) {
        const a = el('a', 'folder' + (p.needs_look ? ' hot' : '')); a.href = '#p=' + p.id;
        a.append(el('div', 'tab'), el('div', 'back'));
        const latest = (p.sources || []).map((x) => x.display_name).filter(Boolean);
        const p2 = el('div', 'paper p2'); const p1 = el('div', 'paper', latest.slice(0, 3).join('\n') || 'No connections yet'); p1.style.whiteSpace = 'pre-line';
        a.append(p2, p1);
        const fr = el('div', 'front'); fr.append(el('div', 'nm', p.name), el('div', 'ct', `${p.open} open · ${p.done} done${p.needs_look ? ` · ${p.needs_look} need a look` : ''}`));
        a.appendChild(fr);
        const ft = el('div', 'ft');
        const kinds = [...new Set((p.sources || []).map((x) => x.kind || 'gdoc'))];
        for (const k of kinds) { const b = BRAND[k]; if (!b) continue; const lg = el('span', 'lg'); lg.style.background = b.color + '22'; lg.style.color = b.color; lg.appendChild(icon(b.icon)); lg.title = b.name; ft.appendChild(lg); }
        if (!kinds.length) ft.appendChild(el('span', null, 'Nothing connected'));
        ft.appendChild(el('span', 'sp'));
        const last = (p.sources || []).map((x) => x.last_change_at).filter(Boolean).sort().pop();
        ft.appendChild(el('span', null, last ? `Updated ${ago(last)}` : `Created ${ago(p.created_at)}`));
        a.appendChild(ft);
        grid.appendChild(a);
      }
      const nw = el('a', 'folder new'); nw.href = 'javascript:void 0'; nw.appendChild(el('div', 'back')); const inner = el('div', 'inner'); inner.append(icon('plus'), el('span', null, ' New project')); nw.appendChild(inner); nw.onclick = newProjectModal; grid.appendChild(nw);
    };
    si.oninput = () => { S.q = si.value; drawGrid(); };
    drawGrid();
    // Right panel: what's on your plate across projects.
    const info = el('aside', 'info'); info.append(el('h2', null, 'Your plate'), el('p', 'hint', 'Assigned to you, across every project.'));
    const open = mine.filter((t) => t.status === 'open');
    const stat = (label, n, hot) => { const r = el('div', 'prov'); const row = el('div', 'row'); row.append(el('div', 'nm', label)); const v = el('span', 'soon', String(n)); v.style.fontSize = '20px'; v.style.color = hot && n ? 'var(--red)' : 'var(--text)'; row.appendChild(v); r.appendChild(row); info.appendChild(r); };
    stat('Open tasks', open.length); stat('Need a look', mine.filter((t) => t.needs_look).length, true);
    const today = new Date().toISOString().slice(0, 10);
    stat('Overdue', open.filter((t) => t.due_on && t.due_on < today).length, true); stat('Due today', open.filter((t) => t.due_on === today).length);
    const go = el('a', 'btn'); go.href = '#mine'; go.textContent = 'Open my tasks'; go.style.marginTop = '12px'; info.appendChild(go);
    wrap.appendChild(info);
    MAIN.appendChild(wrap);
    const arch = el('div'); arch.style.marginTop = '34px'; MAIN.appendChild(arch);
    api('/projects?status=archived').then((ap) => {
      if (!ap.length) return;
      const det = el('details'); const sm = el('summary', 'muted', `Archived projects (${ap.length})`); sm.style.cursor = 'pointer'; det.appendChild(sm);
      const list = el('div'); list.style.marginTop = '10px';
      for (const p of ap) {
        const r = el('div', 'src'); r.style.cssText = 'align-items:center;padding:10px 0;border-bottom:1px solid var(--line2)';
        r.append(el('span', 'nm2', p.name), el('span', 'st', `${p.done} done · ${p.open} open`));
        const rb = el('button', 'btn small', 'Restore'); rb.style.marginLeft = 'auto';
        rb.onclick = async () => { rb.disabled = true; try { await patch(`/projects/${p.id}`, { status: 'active' }); for (const s of p.sources) await patch(`/sources/${s.id}`, { enabled: true }); S.me = null; toast(`Restored ${p.name}`); route(); } catch (e) { toast(e.message); rb.disabled = false; } };
        r.appendChild(rb); list.appendChild(r);
      }
      det.appendChild(list); arch.appendChild(det);
    }).catch(() => {});
  };
  let mine = [];
  const g0 = ROUTE_GEN;
  try { [S.projects, mine] = await Promise.all([api('/projects'), api('/my/todos')]); } catch (e) { if (!stale(g0)) MAIN.appendChild(el('p', 'err', e.message)); return; }
  if (stale(g0)) return;
  draw(mine);
  poll(async (g) => { try { const [ps, m] = await Promise.all([api('/projects'), api('/my/todos')]); if (stale(g)) return; if (projectsSig(ps) !== projectsSig(S.projects) || JSON.stringify(m) !== JSON.stringify(mine)) { S.projects = ps; mine = m; draw(mine); } } catch (e) {} }, 30000);
}

// ---------- Studio connections: connect Asana / Slack once for everyone ----------
function viewStudio() {
  MAIN.textContent = '';
  const head = el('div', 'head'); head.append(menuBtn(), el('h1', null, 'Studio connections')); MAIN.appendChild(head);
  MAIN.appendChild(el('p', 'muted', 'Connected once here, a service works for everyone at the studio. Every project uses it automatically, unless someone has connected their own account. Changes in Asana and Slack show up as the account connected here, so a shared studio account is best.'));
  if (!S.me.is_admin) MAIN.appendChild(el('div', 'banner', 'Only admins can change these. Ask Joel or Sydney.'));
  const grid = el('div', 'setupgrid'); MAIN.appendChild(grid);
  const card = (provider, title, desc, help, link) => {
    const c = el('div', 'info setup'); const row = el('div', 'row'); row.style.cssText = 'display:flex;gap:10px;align-items:center';
    row.append(logo(provider), el('h2', null, title)); c.append(row, el('p', 'hint', desc));
    const st = S.me.studio && S.me.studio[provider];
    c.appendChild(el('div', st ? 'health-ok' : 'muted', st ? `Connected as ${st.name || 'studio account'} · by ${st.by || 'an admin'} · ${ago(st.at)}` : 'Not connected for the studio yet.'));
    if (S.me.is_admin) {
      const tk = el('input'); tk.type = 'password'; tk.placeholder = help; tk.style.cssText = 'width:100%;border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin-top:12px';
      const msg = el('div', 'err'); const acts = el('div', 'actions'); acts.style.marginTop = '8px';
      const save = el('button', 'btn dark', st ? 'Replace' : 'Connect for the studio');
      save.onclick = async () => { save.disabled = true; try { const r = await post(`/studio/${provider}`, { token: tk.value }); S.me = await api('/me'); toast(`${title} connected for the studio as ${r.name}`); viewStudio(); } catch (e) { msg.textContent = e.message; save.disabled = false; } };
      acts.appendChild(save);
      if (st) { const rm = el('button', 'btn', 'Disconnect'); rm.onclick = async () => { if (!confirm(`Disconnect the studio ${title} connection? Projects using it will stop syncing ${title} until someone reconnects.`)) return; await api(`/studio/${provider}`, { method: 'DELETE' }); S.me = await api('/me'); viewStudio(); }; acts.appendChild(rm); }
      if (link) { const a = el('a', 'linkish', link[0]); a.href = link[1]; a.target = '_blank'; a.rel = 'noopener'; a.style.marginLeft = 'auto'; acts.appendChild(a); }
      c.append(tk, acts, msg);
    }
    return c;
  };
  grid.appendChild(card('asana', 'Asana', 'Two-way task sync with the [PROD] Design Portfolio jobs, for every project.', 'Paste an Asana personal access token', ['Get a token ↗', 'https://app.asana.com/0/my-apps']));
  const sl = card('slack', 'Slack', 'Reads the project channels for every project.', 'Paste the User OAuth Token (starts with xoxp-)', null);
  // A bare Slack token won't work: Slack only gives a token that can read channels to an app you install. This makes the app in one click.
  const how = el('ol', 'steps'); how.style.marginTop = '10px';
  const mk = el('a', 'linkish', 'Create the Slack app'); mk.href = 'https://api.slack.com/apps?new_app=1&manifest_json=' + encodeURIComponent(SLACK_MANIFEST); mk.target = '_blank'; mk.rel = 'noopener';
  const s1 = el('li'); s1.append(mk, document.createTextNode(' (opens Slack with everything filled in). Pick the SixTwentySix workspace, then Next, then Create.'));
  how.append(s1, el('li', null, 'On the app page, click Install to Workspace, then Allow.'), el('li', null, 'Go to OAuth & Permissions and copy the User OAuth Token (it starts with xoxp-). Paste it above.'));
  sl.insertBefore(how, sl.querySelector('input') || null);
  sl.appendChild(el('p', 'hint', 'A token made any other way (a bot token, or one from a different app) can’t read channel history, which is why it didn’t work.'));
  grid.appendChild(sl);
  const fg = card('figma', 'Figma', 'Reads comments and replies on the decks you add to each project. Make the token from an account that can open the studio’s files.', 'Paste a Figma personal access token (starts with figd_)', ['Make a token ↗', 'https://www.figma.com/settings']);
  const fhow = el('ol', 'steps'); fhow.style.marginTop = '10px';
  for (const t of ['In Figma, open Settings, then the Security tab.', 'Under Personal access tokens, click Generate new token. Name it The Web, set expiry to the longest option.', 'Scopes: File content (read only), Comments (read), Current user (read). Nothing else.', 'Generate, copy the token (starts with figd_) and paste it above.']) fhow.appendChild(el('li', null, t));
  fg.insertBefore(fhow, fg.querySelector('input') || null);
  grid.appendChild(fg);
  // Gmail is personal (your own inbox), so each person connects their own here once.
  const gm = el('div', 'info setup'); const grow = el('div', 'row'); grow.style.cssText = 'display:flex;gap:10px;align-items:center';
  grow.append(logo('gmail'), el('h2', null, 'Your Gmail')); gm.append(grow, el('p', 'hint', 'Your own inbox. Connect once: every project, including new ones, watches your inbox for emails that mention the project name. Each person connects their own.'));
  gm.appendChild(el('div', S.me.gmail ? 'health-ok' : 'muted', S.me.gmail ? `Connected · ${S.me.email}` : 'Not connected yet.'));
  const gb = el('button', S.me.gmail ? 'btn' : 'btn dark', S.me.gmail ? 'Reconnect Gmail' : 'Connect my Gmail'); gb.style.marginTop = '12px'; gb.onclick = () => signIn('&gmail=1');
  gm.appendChild(gb); grid.appendChild(gm);
  const note = el('p', 'muted', 'Texts stay personal too (your own phone, through the Mac helper in Get set up). Google Docs run through whoever adds the doc.'); note.style.marginTop = '18px'; MAIN.appendChild(note);
  const rb = el('div', 'info setup'); rb.style.marginTop = '20px'; rb.style.maxWidth = '900px';
  rb.append(el('h2', null, 'Triage rules'), el('p', 'hint', 'How the AI sorts every new message, email and comment: what counts as a task, who it’s for, and how urgent. Write it like you’d brief a new producer.'));
  const status = el('div', 'muted', 'Loading…'); const ta = el('textarea'); ta.style.cssText = 'width:100%;min-height:180px;border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-top:10px;font:inherit';
  ta.disabled = !S.me.is_admin; rb.append(status, ta);
  if (S.me.is_admin) { const sv = el('button', 'btn dark', 'Save rules'); sv.style.marginTop = '8px'; sv.onclick = async () => { sv.disabled = true; try { await api('/settings/triage', { method: 'PUT', body: JSON.stringify({ rules: ta.value }) }); toast('Rules saved. New items use them from now on.'); } catch (e) { toast(e.message); } sv.disabled = false; }; rb.appendChild(sv); }
  MAIN.appendChild(rb);
  api('/settings/triage').then((r) => { ta.value = r.rules; status.textContent = r.ai_on ? 'AI sorting is on.' : 'AI sorting is off until an Anthropic API key is added. Until then, everything becomes a plain task.'; status.className = r.ai_on ? 'health-ok' : 'err'; }).catch((e) => { status.textContent = e.message; });
}

// ---------- Get set up: phone app + Figma plugin ----------
function viewSetup() {
  MAIN.textContent = '';
  const head = el('div', 'head'); head.append(menuBtn(), el('h1', null, 'Get set up')); MAIN.appendChild(head);
  const grid = el('div', 'setupgrid'); MAIN.appendChild(grid);

  const phone = el('div', 'info setup');
  phone.append(el('h2', null, 'On your phone'), el('p', 'hint', 'Point your iPhone camera at this code and tap the link.'));
  const qr = el('div', 'qr');
  try { qr.innerHTML = window.qrSvg(IN_FIGMA ? CFG.HUB_URL : location.origin + location.pathname); } catch (e) { qr.textContent = 'Could not draw the code.'; }   // drawn locally from our own address
  phone.appendChild(qr);
  const ol = el('ol', 'steps');
  for (const t of ['It opens in Safari. Sign in with your SixTwentySix Google account.', 'Tap Share (the square with the arrow at the bottom).', 'Tap Add to Home Screen, then Add. Done: it opens like an app.']) ol.appendChild(el('li', null, t));
  phone.appendChild(ol);
  grid.appendChild(phone);

  const fig = el('div', 'info setup');
  fig.append(el('h2', null, 'In Figma'), el('p', 'hint', 'Your to-do list inside Figma, with Find in Figma and one-click copy changes.'));
  const dl = el('a', 'btn dark big'); dl.href = 'revision-desk-figma-plugin.zip'; dl.download = 'revision-desk-figma-plugin.zip'; dl.append(icon('pen'), el('span', null, 'Download the Figma plugin')); fig.appendChild(dl);
  const ol2 = el('ol', 'steps');
  for (const t of ['Double-click the download in your Downloads folder. It becomes a folder called "The Web plugin".', 'Open the Figma desktop app and any file. In the top menu: Plugins → Development → Import plugin from manifest…', 'Open the "The Web plugin" folder in Downloads and pick manifest.json.', 'Run it: Plugins → Development → The Web. Click Connect, then Approve on the page that opens.']) ol2.appendChild(el('li', null, t));
  fig.appendChild(ol2);
  fig.appendChild(el('p', 'hint', 'You only do this once per computer.'));
  grid.appendChild(fig);
}

// ---------- My tasks ----------
async function viewMine() {
  const draw = () => {
    MAIN.textContent = '';
    const head = el('div', 'head'); head.append(menuBtn(), el('h1', null, 'My tasks'), el('div', 'sp'));
    const nb = el('button', 'btn dark'); nb.append(icon('plus'), el('span', null, 'New task')); nb.onclick = () => taskModal(null); head.appendChild(nb);
    MAIN.appendChild(head);
    MAIN.appendChild(el('p', 'muted', 'Everything assigned to you, across every project. Assign doc changes and comments to yourself from a project, or add your own tasks.'));
    if (S.me.google !== 'ok') MAIN.appendChild(el('div', 'banner', 'Your Google access needs renewing, so docs you added may have stopped updating. Sign out and sign in again.'));
    mentionsBox(MAIN);
    board(MAIN, S.todos.filter((t) => t.lane !== 'fyi'), { showProject: true });
  };
  const g0 = ROUTE_GEN;
  try { S.todos = await api('/my/todos'); } catch (e) { if (!stale(g0)) MAIN.appendChild(el('p', 'err', e.message)); return; }
  if (stale(g0)) return;
  draw(); S.redrawBoard = draw;
  poll(async (g) => { try { const t = await api('/my/todos'); if (stale(g)) return; if (JSON.stringify(t) !== JSON.stringify(S.todos)) { S.todos = t; draw(); } } catch (e) {} }, 15000);
}

// Notes where someone @mentioned you. Unread ones are highlighted; opening this page marks them read.
function mentionsBox(into) {
  const box = el('div', 'info'); box.style.cssText = 'margin:0 0 18px;max-width:900px';
  into.appendChild(box);
  api('/notifications').then((ns) => {
    if (!ns.length) { box.remove(); return; }
    box.appendChild(el('h2', null, 'Mentions'));
    for (const n of ns.slice(0, 8)) {
      const r = el('div', 'src'); r.style.cssText = 'padding:8px 0;border-top:1px solid var(--line2);cursor:pointer;align-items:flex-start';
      const who = (n.actor && (n.actor.name || n.actor.email)) || 'Someone';
      const txt = el('div'); txt.append(el('div', 'nm2', `${who} mentioned you on “${(n.todos && n.todos.title) || 'a task'}”${n.projects ? ' · ' + n.projects.name : ''}`), el('div', 'st', `${n.body || ''} · ${ago(n.at)}`));
      if (!n.read_at) r.appendChild(pill('k-alert', null, 'New'));
      r.appendChild(txt);
      r.onclick = () => setHash(`#p=${n.project_id}&t=${n.todo_id}`);
      box.appendChild(r);
    }
    if (ns.some((n) => !n.read_at)) post('/notifications/read', {}).then(() => { S.me.unread = 0; }).catch(() => {});
  }).catch(() => box.remove());
}

// ---------- Billing ----------
async function viewBilling() {
  const g0 = ROUTE_GEN;
  MAIN.textContent = '';
  const head = el('div', 'head'); head.append(menuBtn(), el('h1', null, 'Billing'), el('div', 'sp')); MAIN.appendChild(head);
  let b; try { b = await api('/billing'); } catch (e) { MAIN.appendChild(el('p', 'err', e.message)); return; }
  if (stale(g0)) return;
  const $ = (n) => '$' + (n < 1 && n > 0 ? n.toFixed(4) : n.toFixed(2));
  const monthName = (k) => new Date(k + '-15T12:00:00Z').toLocaleString('en-US', { month: 'long', year: 'numeric' });
  MAIN.appendChild(el('p', 'muted', 'What The Web costs, month by month (Pacific time). AI is counted from every call’s real token usage at Anthropic’s published prices. Subscriptions are the fixed monthly plans you enter below.'));
  if (!b.ai_on) MAIN.appendChild(el('div', 'banner', 'AI sorting is off (no Anthropic API key yet), so it isn’t costing anything.'));
  const cur = b.months[0];
  const tiles = el('div', 'setupgrid');
  const tile = (label, val, sub) => { const t = el('div', 'info setup'); t.append(el('div', 'muted', label), el('h1', null, val)); if (sub) t.appendChild(el('div', 'hint', sub)); return t; };
  tiles.append(tile(`This month · ${monthName(cur.month)}`, $(cur.total), `AI ${$(cur.ai_total)} · subscriptions ${$(cur.fixed_total)}`));
  const calls = Object.values(cur.ai_by_model).reduce((a, m) => a + m.calls, 0);
  tiles.append(tile('AI calls this month', String(calls), calls ? `${$(cur.ai_total / calls)} per call on average` : 'None yet'));
  MAIN.appendChild(tiles);
  const tbl = el('div', 'info'); tbl.style.cssText = 'margin-top:18px;max-width:900px'; tbl.appendChild(el('h2', null, 'Month by month'));
  for (const mo of b.months) {
    const row = el('div', 'src'); row.style.cssText = 'padding:10px 0;border-top:1px solid var(--line2);align-items:flex-start';
    const lines = [];
    for (const [model, m] of Object.entries(mo.ai_by_model)) lines.push(`${model.replace('claude-', '').replace(/-/g, ' ')}: ${m.calls} call${m.calls === 1 ? '' : 's'}, ${$(m.cost)}`);
    for (const f of mo.fixed) lines.push(`${f.name}: ${$(f.monthly_usd)}`);
    const txt = el('div'); txt.style.flex = '1'; txt.append(el('div', 'nm2', monthName(mo.month)), el('div', 'st', lines.join(' · ') || 'Nothing billed'));
    const tot = el('b', null, $(mo.total)); row.append(txt, tot); tbl.appendChild(row);
  }
  MAIN.appendChild(tbl);
  // Subscriptions
  const sub = el('div', 'info'); sub.style.cssText = 'margin-top:18px;max-width:900px';
  sub.append(el('h2', null, 'Subscriptions'), el('p', 'hint', 'Fixed monthly plans, like the Supabase plan. Add each once; it counts every month from its start date until you stop it.'));
  for (const it of b.items) {
    const r = el('div', 'src'); r.style.cssText = 'padding:8px 0;border-top:1px solid var(--line2);align-items:center';
    const txt = el('div'); txt.style.flex = '1'; txt.append(el('div', 'nm2', `${it.name} · ${$(Number(it.monthly_usd))}/month`), el('div', 'st', `Since ${it.starts_on}${it.ends_on ? ' · stopped ' + it.ends_on : ''}${it.note ? ' · ' + it.note : ''}`));
    r.appendChild(txt);
    if (!it.ends_on) { const st = el('button', 'btn small', 'Stop'); st.onclick = async () => { if (!confirm(`Stop counting ${it.name}? Past months keep it.`)) return; await api(`/billing/items/${it.id}`, { method: 'DELETE' }); viewBilling(); }; r.appendChild(st); }
    sub.appendChild(r);
  }
  const f = el('div', 'actions'); f.style.cssText = 'margin-top:10px;gap:8px;flex-wrap:wrap';
  const inp = (ph, w, type) => { const i = el('input'); i.placeholder = ph; if (type) i.type = type; i.style.cssText = `width:${w};border:1px solid var(--line);border-radius:10px;padding:8px 10px`; return i; };
  const nm = inp('Name, e.g. Supabase Pro', '220px'), amt = inp('Per month, e.g. 25', '150px', 'number'), since = inp('', '160px', 'date');
  amt.step = '0.01'; since.value = new Date().toISOString().slice(0, 10); since.title = 'Started on';
  const ad = el('button', 'btn dark', 'Add'); const msg = el('div', 'err');
  ad.onclick = async () => { ad.disabled = true; try { await post('/billing/items', { name: nm.value, monthly_usd: Number(amt.value), starts_on: since.value }); viewBilling(); } catch (e) { msg.textContent = e.message; ad.disabled = false; } };
  f.append(nm, amt, since, ad); sub.append(f, msg); MAIN.appendChild(sub);
}

// ---------- Project ----------
async function viewProject(pid) {
  const load = async () => { const [projects, todos] = await Promise.all([api('/projects'), api(`/projects/${pid}/todos`)]); S.projects = projects; S.todos = todos; S.project = projects.find((p) => p.id === pid); };
  const g0 = ROUTE_GEN;
  try { await load(); } catch (e) { if (!stale(g0)) MAIN.appendChild(el('p', 'err', e.message)); return; }
  if (stale(g0)) return;
  if (!S.project) { MAIN.appendChild(el('p', 'err', 'This project no longer exists.')); return; }
  let redrawBoard = null;
  const draw = () => {
    const p = S.project;
    MAIN.textContent = '';
    const cr = el('div', 'crumbs'); const hm = el('a', null, 'Projects'); hm.href = '#'; cr.append(menuBtn(), icon('folder'), hm, el('span', null, '/'), el('b', null, p.name)); MAIN.appendChild(cr);
    const head = el('div', 'head'); head.appendChild(el('h1', null, p.name)); head.appendChild(el('div', 'sp'));
    const s = el('div', 'search'); s.appendChild(icon('search')); const si = el('input'); si.placeholder = 'Search tasks'; si.value = S.q; si.oninput = () => { S.q = si.value; drawBoard(); }; s.appendChild(si); head.appendChild(s);
    const nb = el('button', 'btn dark'); nb.append(icon('plus'), el('span', null, 'New task')); nb.onclick = () => taskModal(p.id); head.appendChild(nb);
    const ar = el('button', 'btn'); ar.append(icon('archive'), el('span', null, 'Archive')); ar.title = 'Archive this project';
    ar.onclick = async () => { if (!confirm(`Archive "${p.name}"? It stops checking its connections and moves to Archived on Home. You can restore it any time.`)) return; try { for (const s of p.sources.filter((x) => x.enabled)) await patch(`/sources/${s.id}`, { enabled: false }); await patch(`/projects/${p.id}`, { status: 'archived' }); S.me = null; toast(`Archived ${p.name}`); setHash(''); } catch (e) { toast(e.message); } };
    head.appendChild(ar);
    if (FIG) FIG.projectHeader(head, p, () => S.todos);
    MAIN.appendChild(head);
    const bad = p.sources.filter((x) => x.enabled && !healthy(x));
    if (bad.length) MAIN.appendChild(el('div', 'banner', `${bad.length} connection${bad.length > 1 ? 's are' : ' is'} not updating: ${bad[0].last_error || 'no successful check in the last 10 minutes'}`));
    const chips = el('div', 'chips'); MAIN.appendChild(chips);
    const ws = el('div', 'workspace'); const left = el('div'); ws.append(left, infoPanel(p, load, draw)); MAIN.appendChild(ws);
    redrawBoard = drawBoard; S.redrawBoard = drawBoard;
    function drawBoard() {
      chips.textContent = '';
      for (const [k, label, f] of FILTERS) { const c = el('button', 'chip' + (S.filter === k ? ' on' : ''), label); c.appendChild(el('span', 'c', String(S.todos.filter((t) => (k === 'fyi' || t.lane !== 'fyi') && f(t)).length))); c.onclick = () => { S.filter = k; drawBoard(); }; chips.appendChild(c); }
      left.textContent = '';
      board(left, S.todos.filter(matches), { projectId: p.id });
    }
    drawBoard();
  };
  draw();
  const want = currentRoute().task;
  if (want) { const t = S.todos.find((x) => x.id === want); if (t) drawer(t); }
  // Background refresh: only the cards are redrawn when tasks change (the page, scroll and panel stay put);
  // the whole page redraws only when a connection is added, removed, paused or breaks.
  poll(async (g) => {
    const tBefore = JSON.stringify(S.todos), pBefore = projectsSig([S.project]);
    try {
      const [projects, todos] = await Promise.all([api('/projects'), api(`/projects/${pid}/todos`)]);
      if (stale(g)) return;
      const project = projects.find((x) => x.id === pid); if (!project) return;
      S.projects = projects; S.todos = todos; S.project = project;
      if (projectsSig([project]) !== pBefore) draw();
      else if (JSON.stringify(todos) !== tBefore && redrawBoard) redrawBoard();
    } catch (e) {}
  }, 15000);
  S.redraw = async () => { await load(); draw(); };
}

function board(into, todos, opts) {
  let c0Hint = false;
  const b = el('div', 'board');
  const fyiView = todos.length && todos.every((t) => t.lane === 'fyi');
  const live = todos.filter((t) => t.lane !== 'fyi');
  const cols = fyiView ? [['FYI', todos]] : [
    ['To sort', live.filter((t) => t.lane === 'sort' && t.status === 'open')],
    ['To-do', live.filter((t) => t.lane !== 'sort' && t.status === 'open' && !t.needs_look)],
    ['Needs a look', live.filter((t) => t.needs_look)],
    ['Done', live.filter((t) => t.status === 'done' && !t.needs_look)],
  ];
  for (const [name, list] of cols) {
    if ((name === 'Needs a look' || name === 'To sort') && !list.length) continue;
    if (name === 'To sort') c0Hint = true;
    const c = el('div', 'col' + (name === 'To sort' ? ' sortcol' : ''));
    const h = el('h3'); h.append(el('span', null, name), el('span', 'count', String(list.length))); c.appendChild(h);
    if (name === 'To sort') c.appendChild(el('div', 'empty', 'The AI wasn’t sure about these. Accept to make them tasks, or move them to FYI.'));
    if (name === 'FYI') c.appendChild(el('div', 'empty', 'Useful to know, no action needed. Production chatter and updates land here.'));
    const sorted = list.slice().sort((a, b) => (prio(b) - prio(a)) || (new Date(b.detected_at) - new Date(a.detected_at)));
    const shown = name === 'Done' ? sorted.slice(0, 30) : sorted;
    if (!shown.length) c.appendChild(el('div', 'empty', name === 'To-do' ? 'Nothing to do. New copy changes, comments and emails land here within 2 minutes.' : 'Nothing here yet.'));
    for (const t of shown) c.appendChild(card(t, opts));
    if (name === 'Done' && sorted.length > 30) c.appendChild(el('div', 'empty', `+ ${sorted.length - 30} older`));
    if (name === 'To-do') { const a = el('button', 'add'); a.append(icon('plus'), el('span', null, 'Add task')); a.onclick = () => taskModal(opts.projectId || null); c.appendChild(a); }
    b.appendChild(c);
  }
  into.appendChild(b);
}
const prio = (t) => ({ high: 3, medium: 2, low: 1 }[t.priority] || 0);

function kindPill(t) {
  if (t.kind.startsWith('copy_')) return ['k-copy', 'doc', { copy_changed: 'Copy change', copy_added: 'Copy added', copy_removed: 'Copy removed' }[t.kind]];
  if (t.kind === 'comment') return ['k-comment', 'chat', 'Comment'];
  if (t.kind === 'email') return ['k-email', 'mail', 'Email'];
  if (t.kind === 'message') return ['k-message', 'chat', t.message && t.message.via === 'imessage' ? 'Text' : 'Slack'];
  return ['k-manual', 'check', 'Task'];
}
function pill(cls, ic, text) { const p = el('span', 'pill ' + cls); if (ic) p.appendChild(icon(ic)); p.appendChild(el('span', null, text)); return p; }

function card(t, opts) {
  const c = el('div', 'card' + (t.status === 'done' ? ' done' : '') + (t.needs_look ? ' look' : ''));
  const pills = el('div', 'pills');
  if (t.needs_look) pills.appendChild(pill('k-alert', 'alert', 'New activity'));
  if (t.priority) pills.appendChild(pill('p-' + t.priority, 'flag', t.priority[0].toUpperCase() + t.priority.slice(1)));
  const [kc, ki, kt] = kindPill(t); pills.appendChild(pill(kc, ki, kt));
  // Red badge right next to the kind: "New reply", "Resolved in doc", "Asked again by …", etc. Clears when someone clicks Got it.
  if (!t.needs_look && t.alert && !/^Already done/.test(t.alert)) pills.appendChild(pill('k-alert', 'alert', t.alert));
  if (t.related_todo_id && t.alert && /Already done/.test(t.alert)) pills.appendChild(pill('k-email', 'check', 'Already done'));
  if (t.merged && t.merged.length) pills.appendChild(pill('', 'chat', `+${t.merged.length} asked again`));
  const tag = opts.showProject ? t.project_name : (t.section || t.tab_title);
  if (tag) pills.appendChild(pill('', null, tag));
  c.appendChild(pills);
  let title = t.title, sub = null;
  if (t.kind.startsWith('copy_')) { title = t.section ? t.section.split(' › ').pop() : (t.tab_title || 'Copy'); sub = [t.doc_name, t.tab_title].filter(Boolean).join(' › '); }
  else if (t.kind === 'comment' && t.comment) { title = t.comment.deleted ? '[comment deleted]' : t.comment.content; sub = `${t.comment.author || 'Someone'} · ${t.location_note || ''}`; }
  else if (t.kind === 'email' && t.email) { sub = `${(t.email.from || '').replace(/<.*>/, '').trim()} · ${t.email.snippet || ''}`; }
  else if (t.kind === 'message' && t.message) { sub = `${t.message.from || 'Someone'} · ${t.message.channel || ''}: “${t.message.text.slice(0, 120)}”`; }
  else if (t.description) sub = t.description;
  // Tick circle: mark done (or undo) straight from the card, without opening it.
  const tr = el('div', 'ttlrow');
  const tick = el('button', 'tick' + (t.status === 'done' ? ' on' : '')); tick.appendChild(icon('check'));
  tick.title = t.status === 'done' ? 'Mark as not done' : 'Mark done';
  tick.onclick = async (e) => {
    e.stopPropagation(); if (tick.disabled) return; tick.disabled = true;
    const done = t.status !== 'done';
    tick.classList.toggle('on', done); c.classList.toggle('done', done);   // instant feedback
    try {
      await patch(`/todos/${t.id}`, { action: done ? 'done' : 'reopen' });
      t.status = done ? 'done' : 'open'; if (!done) t.needs_look = false;
      toast(done ? 'Done' : 'Moved back to To-do');
      setTimeout(() => { if (S.redrawBoard) S.redrawBoard(); else route(); }, 250);   // let the tick show, then move the card to its column
    } catch (err) { tick.classList.toggle('on', !done); c.classList.toggle('done', !done); toast(err.message); tick.disabled = false; }
  };
  tr.append(tick, el('div', 'ttl', title)); c.appendChild(tr);
  if (sub) { const s = el('div', 'sub'); s.append(el('span', null, '↳'), el('span', 'txt', sub)); c.appendChild(s); }
  if (t.kind === 'copy_changed') c.appendChild(wordDiff(t.before_text || '', t.after_text || '', 'diff'));
  else if (t.kind === 'copy_added') { const d = el('div', 'diff'); d.appendChild(el('ins', null, t.after_text)); c.appendChild(d); }
  else if (t.kind === 'copy_removed') { const d = el('div', 'diff'); d.appendChild(el('del', null, t.before_text)); c.appendChild(d); }
  const f = el('div', 'foot');
  const avs = el('div', 'avs'); avs.appendChild(avatar(t.assignee_name)); f.appendChild(avs);
  f.appendChild(el('span', 'meta', t.assignee_name ? firstName(t.assignee_name) : 'Unassigned'));
  f.appendChild(el('span', 'sp'));
  const replies = (t.comment && t.comment.replies ? t.comment.replies.filter((r) => !r.deleted).length : 0) + (t.notes_count || 0);
  if (replies) { const m = el('span', 'meta'); m.append(icon('chat'), el('span', null, String(replies))); f.appendChild(m); }
  if (t.asana_gid) { const m = el('span', 'meta', 'Asana'); m.title = 'Synced with Asana'; m.style.color = '#f06a6a'; f.appendChild(m); }
  const due = dueLabel(t.due_on);
  if (due) { const m = el('span', 'meta due' + (due.late && t.status !== 'done' ? ' late' : '')); m.append(icon('cal'), el('span', null, due.text)); f.appendChild(m); }
  else f.appendChild(el('span', 'meta', ago(t.detected_at)));
  c.appendChild(f);
  c.onclick = () => drawer(t);
  return c;
}

function lcs(a, b) {
  const n = a.length, m = b.length, dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { out.push(['=', a[i]]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push(['-', a[i++]]); else out.push(['+', b[j++]]); }
  while (i < n) out.push(['-', a[i++]]); while (j < m) out.push(['+', b[j++]]);
  return out;
}
function wordDiff(before, after, cls) { const w = el('div', cls || ''); for (const [op, t] of lcs(before.split(/(\s+)/), after.split(/(\s+)/))) w.appendChild(op === '=' ? document.createTextNode(t) : el(op === '-' ? 'del' : 'ins', null, t)); return w; }

// ---------- info panel: connections with toggles ----------
function infoPanel(p, load, draw) {
  const box = el('aside', 'info');
  box.append(el('h2', null, 'Connections'), el('p', 'hint', 'Connected once, used everywhere: your own accounts, or the studio’s (Studio connections in the sidebar). New projects hook up automatically; switch off anything you don’t want. Checked every 2 minutes.'));
  const fm = el('button', 'btn small'); fm.append(icon('refresh'), el('span', null, 'Find everything for this project')); fm.style.marginBottom = '6px';
  fm.onclick = async () => { fm.disabled = true; try { const r = await post(`/projects/${p.id}/autoconnect`); toast(r.connected.length ? 'Connected: ' + r.connected.map((x) => x.name || x.asana).join(', ') : 'Nothing new matched this project name.'); await load(); draw(); } catch (e) { toast(e.message); fm.disabled = false; } };
  box.appendChild(fm);
  for (const kind of Object.keys(BRAND)) {
    const b = BRAND[kind]; const srcs = p.sources.filter((s) => (s.kind || 'gdoc') === kind);
    const pr = el('div', 'prov'); const row = el('div', 'row');
    const txt = el('div'); txt.append(el('div', 'nm', b.name), el('div', 'ds', b.desc));
    row.append(logo(kind), txt);
    if (!b.live) row.appendChild(el('span', 'soon', 'Coming soon'));
    else {
      const on = srcs.some((s) => s.enabled);
      const tg = el('button', 'toggle' + (on ? ' on' : '')); tg.title = on ? 'Pause all' : (srcs.length ? 'Resume all' : 'Add one');
      tg.onclick = async () => {
        if (!srcs.length) return addSourceModal(p, kind);
        tg.disabled = true;
        try { for (const s of srcs) await patch(`/sources/${s.id}`, { enabled: !on }); await load(); draw(); toast(on ? `${b.name} paused for this project` : `${b.name} resumed`); } catch (e) { toast(e.message); tg.disabled = false; }
      };
      row.appendChild(tg);
    }
    pr.appendChild(row);
    if (b.live) {
      const list = el('div', 'srcs');
      for (const s of srcs) {
        const r = el('div', 'src'); const ok = healthy(s);
        r.appendChild(el('span', 'dot' + (!s.enabled ? ' off' : ok ? '' : ' bad')));
        const t = el('div'); const a = el('a', 'nm2', s.kind === 'gmail' ? s.query : ['asana', 'slack', 'imessage'].includes(s.kind) ? s.display_name.replace(/^(Asana|Slack|iMessage): /, '') : (s.display_name || 'Google Doc')); a.href = s.url || '#'; a.target = '_blank'; a.rel = 'noopener'; t.appendChild(a);
        t.appendChild(el('div', 'st' + (s.enabled && !ok ? ' bad' : ''), !s.enabled ? 'Paused' : s.kind === 'imessage' && !s.last_success_at ? 'Waiting for your Mac helper' : s.kind === 'imessage' && !ok ? `Mac asleep or helper stopped · last seen ${ago(s.last_success_at)}` : s.last_error ? `Not updating: ${s.last_error}` : !ok ? `No good check since ${ago(s.last_success_at)}` : `Checked ${ago(s.last_success_at)}`));
        r.appendChild(t);
        const acts = el('div', 'acts');
        const ck = el('button', 'btn small ghost'); ck.appendChild(icon('refresh')); ck.title = 'Check now';
        ck.onclick = async () => { ck.disabled = true; try { const res = await post(`/sources/${s.id}/sync`); toast(res.outcome === 'error' ? 'Check failed: ' + res.error : 'Checked'); await load(); draw(); } catch (e) { toast(e.message); ck.disabled = false; } };
        const rm = el('button', 'btn small ghost'); rm.appendChild(icon('trash')); rm.title = 'Remove';
        rm.onclick = async () => { if (!confirm(`Stop watching "${s.display_name}"? Its existing tasks are removed from this project too.`)) return; try { await api(`/sources/${s.id}`, { method: 'DELETE' }); await load(); draw(); } catch (e) { toast(e.message); } };
        acts.append(ck, rm); r.appendChild(acts); list.appendChild(r);
      }
      if (!(kind === 'asana' && srcs.length)) { const add = el('button', 'linkish', srcs.length ? `+ Add another` : `+ ${{ gdoc: 'Add a doc', gmail: 'Add a search', asana: 'Link an Asana project', slack: 'Add a conversation', imessage: 'Add a conversation', figma: 'Add a Figma file' }[kind]}`); add.onclick = () => addSourceModal(p, kind); list.appendChild(add); }
      pr.appendChild(list);
    } else pr.appendChild(el('div', 'ds', b.why)).style.margin = '6px 0 0 44px';
    box.appendChild(pr);
  }
  return box;
}

// ---------- modals ----------
function modal(title, body, footer) {
  S.modalOpen = true;
  const sc = el('div', 'scrim'); const m = el('div', 'modal');
  const h = el('div', 'mh'); h.appendChild(el('span', null, title)); const x = el('button', 'btn ghost x'); x.appendChild(icon('x')); h.appendChild(x);
  const b = el('div', 'mb'); b.appendChild(body);
  m.append(h, b); if (footer) { const f = el('div', 'mf'); for (const n of footer) f.appendChild(n); m.appendChild(f); }
  sc.appendChild(m); document.body.appendChild(sc);
  const close = () => { sc.remove(); S.modalOpen = false; };
  x.onclick = close; sc.onclick = (e) => { if (e.target === sc) close(); };
  return close;
}
function field(label, input) { const f = el('div', 'field'); f.append(el('label', null, label), input); return f; }
function peopleSelect(value) {
  const s = el('select'); s.appendChild(new Option('Unassigned', ''));
  for (const p of S.people) s.appendChild(new Option(p.id === S.me.id ? `${p.name || p.email} (me)` : (p.name || p.email), p.id));
  s.appendChild(new Option('+ Add someone…', '__add'));
  s.value = value || '';
  s.onchange = async () => {
    if (s.value !== '__add') return;
    const email = prompt('Their SixTwentySix email address:');
    if (!email) { s.value = ''; return; }
    try { const u = await post('/people', { email }); S.people = await api('/people'); s.insertBefore(new Option(u.name || u.email, u.id), s.lastChild); s.value = u.id; }
    catch (e) { alert(e.message); s.value = ''; }
  };
  return s;
}
function prioSelect(v) { const s = el('select'); for (const [k, l] of [['', 'No priority'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']]) s.appendChild(new Option(l, k)); s.value = v || ''; return s; }

function taskModal(projectId) {
  const body = el('div');
  const title = el('input'); title.placeholder = 'What needs doing?';
  const desc = el('textarea'); desc.placeholder = 'Details (optional)';
  const proj = el('select'); for (const p of S.projects) proj.appendChild(new Option(p.name, p.id)); if (projectId) proj.value = projectId;
  const who = peopleSelect(S.me.id); const pr = prioSelect(''); const due = el('input'); due.type = 'date';
  const g1 = el('div', 'grid2'); g1.append(field('Project', proj), field('Assign to', who));
  const g2 = el('div', 'grid2'); g2.append(field('Priority', pr), field('Due', due));
  const err = el('div', 'err');
  body.append(field('Task', title), field('Details', desc), g1, g2, err);
  const cancel = el('button', 'btn', 'Cancel'); const save = el('button', 'btn dark', 'Add task');
  const close = modal('New task', body, [cancel, save]);
  cancel.onclick = close;
  if (!S.projects.length) { err.textContent = 'Make a project first (sidebar → New project).'; save.disabled = true; }
  setTimeout(() => title.focus(), 50);
  save.onclick = async () => {
    save.disabled = true; err.textContent = '';
    try { await post('/todos', { project_id: proj.value, title: title.value, description: desc.value, assignee_id: who.value === '__add' ? '' : who.value, priority: pr.value, due_on: due.value }); close(); toast('Task added'); route(); }
    catch (e) { err.textContent = e.message; save.disabled = false; }
  };
}

function newProjectModal() {
  const body = el('div'); const name = el('input'); name.placeholder = 'e.g. Crunch, Nike Air Max'; const err = el('div', 'err');
  body.append(field('Project name', name), el('p', 'muted', 'Next you can plug in its copy doc, an email search, and add tasks.'), err);
  const save = el('button', 'btn dark', 'Create project'); const close = modal('New project', body, [save]);
  setTimeout(() => name.focus(), 50); name.onkeydown = (e) => { if (e.key === 'Enter') save.click(); };
  save.onclick = async () => { save.disabled = true; try { const p = await post('/projects', { name: name.value }); close(); S.me = null; const ac = p.auto_connected || []; if (ac.length) toast('Hooked up automatically: ' + ac.map((x) => x.kind === 'asana' ? 'Asana ' + x.asana : x.name).join(', ')); setHash('p=' + p.id); route(); } catch (e) { err.textContent = e.message; save.disabled = false; } };
}

function addSourceModal(p, kind) {
  if (kind === 'gdoc') return addDocModal(p);
  if (kind === 'gmail') return addGmailModal(p);
  if (kind === 'asana') return addAsanaModal(p);
  if (kind === 'slack') return addSlackModal(p);
  if (kind === 'imessage') return addTextModal(p);
  if (kind === 'figma') return addFigmaModal(p);
}
const SLACK_MANIFEST = JSON.stringify({ display_information: { name: 'The Web', description: 'Turns messages in the conversations you pick into tasks in The Web.' }, oauth_config: { scopes: { user: ['channels:history', 'channels:read', 'groups:history', 'groups:read', 'im:history', 'im:read', 'mpim:history', 'mpim:read', 'users:read'] } }, settings: { org_deploy_enabled: false, socket_mode_enabled: false, token_rotation_enabled: false } }, null, 2);
function copyBtn(text, label) { const b = el('button', 'btn small', label || 'Copy'); b.onclick = async () => { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; setTimeout(() => (b.textContent = label || 'Copy'), 1500); }; return b; }
function pickList(items, render) {
  const wrap = el('div'); const q = el('input'); q.placeholder = 'Search'; q.style.cssText = 'width:100%;border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin-bottom:8px';
  const list = el('div'); list.style.cssText = 'max-height:300px;overflow-y:auto;border:1px solid var(--line);border-radius:12px'; let chosen = null;
  const draw = () => { list.textContent = ''; for (const it of items.filter((i) => i.name.toLowerCase().includes(q.value.toLowerCase())).slice(0, 200)) { const r = el('div', 'src'); r.style.cssText = 'padding:9px 12px;cursor:pointer;align-items:center;border-bottom:1px solid var(--line2)'; render(r, it); if (chosen === it) r.style.background = 'var(--soft)'; r.onclick = () => { chosen = it; draw(); }; list.appendChild(r); } if (!list.childNodes.length) list.appendChild(el('div', 'empty', 'Nothing matches.')); };
  q.oninput = draw; draw(); wrap.append(q, list); wrap.chosen = () => chosen; return wrap;
}
async function addSlackModal(p) {
  const body = el('div');
  if (!S.me.slack) {
    const steps = el('ol', 'muted'); steps.style.cssText = 'padding-left:18px;line-height:1.6';
    const li = (t) => { const l = el('li', null, t); steps.appendChild(l); return l; };
    const l1 = li('Open api.slack.com/apps → Create New App → From a manifest → pick the SixTwentySix workspace.'); const o = el('a', 'linkish', ' Open ↗'); o.href = 'https://api.slack.com/apps?new_app=1'; o.target = '_blank'; o.rel = 'noopener'; l1.appendChild(o);
    const l2 = li('Paste this setup file (JSON tab), then Next → Create. '); l2.appendChild(copyBtn(SLACK_MANIFEST, 'Copy setup file'));
    li('Click Install to Workspace → Allow. (If Slack says it needs approval, a 626 Slack admin has to approve it once.)');
    li('Under OAuth & Permissions, copy the "User OAuth Token" (starts with xoxp-) and paste it here.');
    const tk = el('input'); tk.type = 'password'; tk.placeholder = 'xoxp-…'; const msg = el('div', 'err');
    body.append(steps, field('User OAuth Token', tk), el('p', 'muted', 'The Web only reads the conversations you add here, and never posts anything.'), msg);
    const go = el('button', 'btn dark', 'Connect Slack'); const close = modal('Connect Slack', body, [go]);
    go.onclick = async () => { go.disabled = true; try { const r = await post('/slack/connect', { token: tk.value }); S.me = await api('/me'); close(); toast(`Slack connected: ${r.team}`); addSlackModal(p); } catch (e) { msg.textContent = e.message; go.disabled = false; } };
    return;
  }
  const holder = el('div', 'muted', 'Loading your channels and DMs…'); const mode = el('select'); mode.append(new Option('Every new message from others', 'all'), new Option('Only messages that @mention me', 'mentions')); const msg = el('div', 'err');
  body.append(holder, field('What becomes a task', mode), msg);
  const go = el('button', 'btn dark', 'Watch this conversation'); go.disabled = true; const close = modal('Add a Slack conversation', body, [go]);
  try {
    const items = await api('/slack/conversations');
    const pl = pickList(items, (r, it) => { r.append(el('span', 'nm2', it.name), el('span', 'st', it.type === 'dm' ? 'DM' : it.type === 'group' ? 'Group DM' : 'Channel')); r.lastChild.style.marginLeft = 'auto'; });
    holder.replaceWith(pl); go.disabled = false;
    go.onclick = async () => { const it = pl.chosen(); if (!it) { msg.textContent = 'Pick a conversation first.'; return; } go.disabled = true; try { const r = await post(`/projects/${p.id}/sources`, { kind: 'slack', channel: it.id, name: it.name, mode: mode.value }); close(); toast(r.first_sync && r.first_sync.outcome === 'error' ? 'Added, but the first check failed: ' + r.first_sync.error : `Watching ${it.name}. New messages from now on become tasks.`); S.redraw && S.redraw(); } catch (e) { msg.textContent = e.message; go.disabled = false; } };
  } catch (e) { holder.textContent = ''; msg.textContent = e.message; }
}
async function addTextModal(p) {
  const body = el('div');
  if (!S.me.mac_seen_at) {
    body.append(el('p', null, 'Texts live on your Mac, so a small helper on the Mac sends new texts from the conversations you pick. It works whenever the Mac is awake; anything that arrives while it sleeps comes in when it wakes. Only the conversations you choose ever leave the Mac.'));
    const out = el('div'); const mk = el('button', 'btn dark', 'Create a key for this Mac'); body.append(mk, out);
    mk.onclick = async () => {
      mk.disabled = true;
      try {
        const { token } = await post('/devices/token');
        const cmd = `python3 ~/Code/revision-desk/mac-helper/rd_imessage.py setup ${token} && python3 ~/Code/revision-desk/mac-helper/rd_imessage.py install`;
        out.textContent = '';
        const steps = el('ol', 'muted'); steps.style.cssText = 'padding-left:18px;line-height:1.6';
        const l1 = el('li', null, 'Paste this into Terminal and press Return: '); l1.appendChild(copyBtn(cmd, 'Copy command')); steps.appendChild(l1);
        steps.appendChild(el('li', null, 'It prints a path ending in python3… Open System Settings → Privacy & Security → Full Disk Access → + → press Cmd+Shift+G, paste that path, Open, and switch it on. Apple requires this before anything can read Messages.'));
        steps.appendChild(el('li', null, 'Come back here in about 2 minutes and click Add a conversation again. Your recent conversations will be listed.'));
        out.appendChild(steps); out.appendChild(el('p', 'muted', 'Keep that key private: it can only send texts into The Web, nothing else.'));
      } catch (e) { out.textContent = e.message; mk.disabled = false; }
    };
    modal('Connect texts from your Mac', body, []);
    return;
  }
  const holder = el('div', 'muted', 'Loading your recent conversations…'); const msg = el('div', 'err');
  body.append(el('p', 'muted', `Your Mac helper last checked in ${ago(S.me.mac_seen_at)}. Texts you send yourself never become tasks.`), holder, msg);
  const go = el('button', 'btn dark', 'Watch this conversation'); go.disabled = true; const close = modal('Add a text conversation', body, [go]);
  try {
    const items = (await api('/imessage/chats')).map((c) => ({ ...c, name: c.name || c.chat }));
    const pl = pickList(items, (r, it) => { r.append(el('span', 'nm2', it.name), el('span', 'st', ago(it.last_at))); r.lastChild.style.marginLeft = 'auto'; });
    holder.replaceWith(pl); go.disabled = false;
    go.onclick = async () => { const it = pl.chosen(); if (!it) { msg.textContent = 'Pick a conversation first.'; return; } go.disabled = true; try { await post(`/projects/${p.id}/sources`, { kind: 'imessage', chat: it.chat, name: it.name }); close(); toast(`Watching texts with ${it.name}. New ones arrive within 2 minutes while your Mac is awake.`); S.redraw && S.redraw(); } catch (e) { msg.textContent = e.message; go.disabled = false; } };
  } catch (e) { holder.textContent = ''; msg.textContent = e.message; }
}
async function addAsanaModal(p) {
  const body = el('div');
  if (!S.me.asana) {
    const tk = el('input'); tk.type = 'password'; tk.placeholder = 'Paste your Asana personal access token'; const msg = el('div', 'err');
    const steps = el('ol', 'muted'); steps.style.paddingLeft = '18px';
    for (const t of ['Open app.asana.com/0/my-apps (Asana → your photo → My settings → Apps → Manage developer apps).', 'Click "Create new token", name it The Web, agree, then Copy.', 'Paste it below. It’s stored encrypted and only used to sync tasks with the Asana project you pick.']) steps.appendChild(el('li', null, t));
    const open = el('a', 'linkish', 'Open Asana developer apps ↗'); open.href = 'https://app.asana.com/0/my-apps'; open.target = '_blank'; open.rel = 'noopener';
    body.append(steps, open, el('div', null), field('Token', tk), msg);
    const go = el('button', 'btn dark', 'Connect Asana'); const close = modal('Connect Asana', body, [go]);
    go.onclick = async () => { go.disabled = true; try { const r = await post('/asana/connect', { token: tk.value }); S.me = await api('/me'); close(); const al = r.auto_linked || []; toast(`Asana connected as ${r.name}${al.length ? ` · linked ${al.map((x) => x.project + ' → ' + x.asana).join(', ')}` : ''}`); if (al.some((x) => x.project === p.name)) { S.redraw && S.redraw(); } else addAsanaModal(p); } catch (e) { msg.textContent = e.message; go.disabled = false; } };
    return;
  }
  const top = el('div', 'block'); top.appendChild(el('div', 'muted', 'Looking for this job in the Design Portfolio…')); body.appendChild(top);
  (async () => {
    try {
      const sg = await api(`/projects/${p.id}/asana/suggest`); top.textContent = '';
      const pf = sg.portfolio ? sg.portfolio.name : 'Design Portfolio';
      if (sg.match) {
        top.append(el('h4', null, pf), el('div', null, `Found "${sg.match.name}"`));
        const b = el('button', 'btn dark', `Link to ${sg.match.name}`); b.style.marginTop = '8px';
        b.onclick = async () => { b.disabled = true; try { await post(`/projects/${p.id}/sources`, { kind: 'asana', asana_project: sg.match.gid, asana_name: sg.match.name }); S.modalOpen = false; document.querySelector('.scrim').remove(); toast(`Linked to ${sg.match.name}`); S.redraw && S.redraw(); } catch (e) { msg.textContent = e.message; b.disabled = false; } };
        top.appendChild(b);
      } else if (sg.portfolio) {
        top.append(el('h4', null, pf), el('div', 'muted', `No job called "${sg.project}" in ${pf} yet.`));
        const nm = el('input'); nm.value = sg.project; nm.style.cssText = 'width:100%;border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin-top:8px';
        const b = el('button', 'btn dark', `Create it in ${pf}`); b.style.marginTop = '8px';
        b.onclick = async () => { b.disabled = true; try { await post(`/projects/${p.id}/asana/create`, { name: nm.value }); S.modalOpen = false; document.querySelector('.scrim').remove(); toast(`Created "${nm.value}" in ${pf} and linked it`); S.redraw && S.redraw(); } catch (e) { msg.textContent = e.message; b.disabled = false; } };
        top.append(nm, b);
      } else top.appendChild(el('div', 'muted', 'No Design Portfolio found in your Asana. Pick any project below.'));
    } catch (e) { top.textContent = ''; top.appendChild(el('div', 'err', e.message)); }
  })();
  body.appendChild(el('h4', 'muted', 'Or pick any Asana project'));
  const holder = el('div', 'muted', 'Loading your Asana projects (this can take a few seconds)…'); const msg = el('div', 'err');
  body.append(holder, el('p', 'muted', 'Search for the project. Projects inside your portfolios show the portfolio name first. Every task in this The Web project is created there with a link back; new tasks made in that Asana project come in here; done in either place is done in both. Tasks already in Asana stay put.'), msg);
  const go = el('button', 'btn dark', 'Link project'); go.disabled = true; const close = modal('Link an Asana project', body, [go]);
  try {
    const ps = (await api('/asana/projects')).map((a) => ({ ...a, name: a.portfolio ? `${a.portfolio} › ${a.name}` : a.name }));
    const pl = pickList(ps, (r, it) => { r.append(el('span', 'nm2', it.name), el('span', 'st', it.workspace)); r.lastChild.style.marginLeft = 'auto'; });
    holder.replaceWith(pl); go.disabled = !ps.length;
    if (!ps.length) msg.textContent = 'Asana returned no projects for your account.';
    go.onclick = async () => { const it = pl.chosen(); if (!it) { msg.textContent = 'Pick a project first.'; return; } go.disabled = true; try { const name = it.name.split(' › ').pop(); const r = await post(`/projects/${p.id}/sources`, { kind: 'asana', asana_project: it.gid, asana_name: name }); close(); toast(r.first_sync && r.first_sync.outcome === 'error' ? 'Linked, but the first sync failed: ' + r.first_sync.error : `Linked to Asana: ${name}`); S.redraw && S.redraw(); } catch (e) { msg.textContent = e.message; go.disabled = false; } };
  } catch (e) { holder.textContent = ''; msg.textContent = e.message; }
}
function addFigmaModal(p) {
  const body = el('div'); const link = el('input'); link.placeholder = 'https://www.figma.com/design/…'; const msg = el('div', 'muted');
  if (!(S.me.studio && S.me.studio.figma)) body.appendChild(el('div', 'banner', 'Figma isn’t connected for the studio yet. An admin connects it once in Studio connections.'));
  body.append(field('Figma file link', link), el('p', 'muted', 'Copy the link from the deck (Share, then Copy link). Open comments become tasks now; new comments and replies show up within about 2 minutes.'), msg);
  const go = el('button', 'btn dark', 'Watch comments'); const close = modal('Add a Figma file', body, [go]);
  setTimeout(() => link.focus(), 50);
  go.onclick = async () => {
    go.disabled = true; msg.className = 'muted'; msg.textContent = 'Reading the file…';
    try { const r = await post(`/projects/${p.id}/sources`, { kind: 'figma', figma: link.value }); close(); toast(r.first_sync && r.first_sync.outcome === 'error' ? 'Added, but the first check failed: ' + r.first_sync.error : `Watching comments on "${r.source.display_name}"`); S.redraw && S.redraw(); }
    catch (e) { msg.className = 'err'; msg.textContent = e.message; go.disabled = false; }
  };
}
function addDocModal(p) {
  if (IN_FIGMA) { openUrl((CFG.HUB_URL || '') + '#p=' + p.id); toast('Adding a doc uses Google’s picker, so it opens in your browser.'); return; }
  const body = el('div'); const link = el('input'); link.placeholder = 'https://docs.google.com/document/d/…'; const msg = el('div', 'muted');
  body.append(field('Google Doc link', link), el('p', 'muted', 'Google will show the doc in its own picker. Click it, then Select. That grants The Web access to that one doc only. Existing text won’t become tasks; open comments will.'), msg);
  const go = el('button', 'btn dark', 'Add doc'); const close = modal('Add a Google Doc', body, [go]);
  setTimeout(() => link.focus(), 50);
  go.onclick = async () => {
    const m = String(link.value).match(/\/d\/([a-zA-Z0-9_-]{20,})/);
    if (!m) { msg.className = 'err'; msg.textContent = 'That doesn’t look like a Google Doc link.'; return; }
    go.disabled = true; msg.className = 'muted'; msg.textContent = 'Opening Google…';
    try {
      const { access_token } = await api('/google/token');
      await new Promise((res) => gapi.load('picker', res));
      const view = new google.picker.DocsView(google.picker.ViewId.DOCUMENTS).setIncludeFolders(true).setMode(google.picker.DocsViewMode.LIST).setEnableDrives(true).setFileIds(m[1]);
      const picked = await new Promise((resolve) => new google.picker.PickerBuilder().enableFeature(google.picker.Feature.SUPPORT_DRIVES).addView(view)
        .setOAuthToken(access_token).setDeveloperKey(CFG.GOOGLE_API_KEY).setAppId(CFG.GOOGLE_APP_ID).setOrigin(location.origin).setTitle('Click the doc, then Select')
        .setCallback((d) => { if (d.action === google.picker.Action.PICKED) resolve(d.docs[0]); else if (d.action === google.picker.Action.CANCEL) resolve(null); }).build().setVisible(true));
      if (!picked) { msg.textContent = 'Cancelled.'; go.disabled = false; return; }
      msg.textContent = `Reading "${picked.name}"…`;
      const r = await post(`/projects/${p.id}/sources`, { doc: picked.id });
      close(); toast(r.first_sync && r.first_sync.outcome === 'error' ? 'Added, but the first check failed: ' + r.first_sync.error : `Watching "${picked.name}"`); S.redraw && S.redraw();
    } catch (e) { msg.className = 'err'; msg.textContent = e.message; go.disabled = false; }
  };
}
function addGmailModal(p) {
  const body = el('div');
  if (!S.me.gmail) {
    body.append(el('p', null, 'Gmail isn’t connected yet. Google will ask you to allow The Web to read your email. It only turns emails that match the searches you add here into tasks; it never sends, deletes or changes anything.'), el('p', 'muted', 'Tick the Gmail box on Google’s screen.'));
    const go = el('button', 'btn dark', 'Connect Gmail'); go.onclick = () => signIn('&gmail=1');
    modal('Connect Gmail', body, [go]); return;
  }
  const q = el('input'); q.placeholder = 'e.g. label:crunch  or  from:client@brand.com'; q.value = `subject:"${p.name}"`; const msg = el('div', 'err');
  body.append(field('Gmail search', q), el('p', 'muted', 'Works exactly like the Gmail search box. Emails that already match are remembered; only new ones become tasks.'), msg);
  const go = el('button', 'btn dark', 'Watch this search'); const close = modal('Add a Gmail search', body, [go]);
  setTimeout(() => q.focus(), 50);
  go.onclick = async () => { go.disabled = true; try { const r = await post(`/projects/${p.id}/sources`, { kind: 'gmail', query: q.value }); close(); toast(r.first_sync && r.first_sync.outcome === 'error' ? 'Added, but the first check failed: ' + r.first_sync.error : 'Watching Gmail'); S.redraw && S.redraw(); } catch (e) { msg.textContent = e.message; go.disabled = false; } };
}

// ---------- task drawer ----------
async function drawer(t) {
  S.modalOpen = true;
  const sc = el('div', 'scrim'); sc.style.background = 'var(--scrim)';
  const d = el('div', 'drawer'); const h = el('div', 'dh'); const body = el('div', 'db');
  const x = el('button', 'btn ghost'); x.appendChild(icon('x'));
  const [kc, ki, kt] = kindPill(t); h.append(pill(kc, ki, kt), el('span', 'muted', t.project_name || ''), el('span', null)); h.lastChild.style.flex = '1'; h.appendChild(x);
  d.append(h, body); document.body.append(sc, d);
  const close = () => { sc.remove(); d.remove(); S.modalOpen = false; };
  x.onclick = close; sc.onclick = close;
  document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });
  const refresh = async (msg) => { if (msg) toast(msg); close(); await route(); };

  const title = t.kind === 'comment' && t.comment ? 'Comment from ' + (t.comment.author || 'someone') : t.kind.startsWith('copy_') ? kt : t.title;
  body.appendChild(el('h2', null, title));
  const where = [t.doc_name, t.kind === 'comment' || t.kind === 'email' ? t.location_note : [t.tab_title, t.section || 'top of tab'].filter(Boolean).join(' › ')].filter(Boolean).join(' › ');
  body.appendChild(el('div', 'where', `${where} · found ${ago(t.detected_at)}${t.edited_by_likely ? ` · edited by ${t.edited_by_likely} (likely)` : ''}${t.created_by_name && t.origin === 'manual' ? ` · added by ${t.created_by_name}` : ''}${t.asana_gid ? ' · synced with Asana' : ''}`));
  if (t.needs_look) { const bn = el('div', 'banner', `${t.alert || 'New activity'} — this was already done. Check the thread below.`); body.appendChild(bn); }
  else if (t.alert) {
    const bn = el('div', 'banner', t.alert + ' ');
    const ok = el('button', 'linkish', 'Got it, clear this'); ok.onclick = async () => { ok.disabled = true; try { await patch(`/todos/${t.id}`, { action: 'dismiss_alert' }); t.alert = null; bn.remove(); if (S.redraw) S.redraw(); } catch (e) { toast(e.message); ok.disabled = false; } };
    bn.appendChild(ok); body.appendChild(bn);
  }

  const props = el('div', 'props');
  const who = peopleSelect(t.assignee_id); const pr = prioSelect(t.priority); const due = el('input'); due.type = 'date'; due.value = t.due_on || '';
  const save = async (b, label) => { try { await patch(`/todos/${t.id}`, { action: 'edit', ...b }); toast(label); Object.assign(t, b); } catch (e) { toast(e.message); } };
  who.addEventListener('change', () => { if (who.value !== '__add') save({ assignee_id: who.value || null }, who.value ? 'Assigned' : 'Unassigned'); });
  pr.onchange = () => save({ priority: pr.value || null }, 'Priority saved');
  due.onchange = () => save({ due_on: due.value || null }, 'Due date saved');
  props.append(el('div', 'k', 'Assigned to'), who, el('div', 'k', 'Priority'), pr, el('div', 'k', 'Due'), due, el('div', 'k', 'Status'), el('div', null, t.status === 'done' ? `Done${t.done_by_name ? ' by ' + t.done_by_name : ''} ${ago(t.done_at)}` : 'Open'));
  body.appendChild(props);

  if (t.kind.startsWith('copy_')) {
    const blk = el('div', 'block'); blk.appendChild(el('h4', null, 'What changed in the doc'));
    if (t.kind === 'copy_changed') blk.appendChild(wordDiff(t.before_text || '', t.after_text || ''));
    else blk.appendChild(el(t.kind === 'copy_added' ? 'ins' : 'del', null, t.kind === 'copy_added' ? t.after_text : t.before_text));
    if (t.kind === 'copy_changed') { const n = el('p', 'muted', 'New copy, ready to paste:'); n.style.margin = '12px 0 4px'; blk.append(n, el('div', null, t.after_text)); }
    body.appendChild(blk);
  } else if (t.kind === 'comment' && t.comment) {
    const c = t.comment; const blk = el('div', 'block'); blk.appendChild(el('h4', null, 'Thread in the doc'));
    if (c.quoted) blk.appendChild(el('div', 'quote', c.quoted));
    const msg = (author, text, when, tag) => { const m = el('div', 'msg'); m.appendChild(avatar(author)); const mt = el('div', 'mt'); mt.append(el('b', null, author || 'Someone'), el('span', 't', `${ago(when)}${tag ? ' · ' + tag : ''}`), el('div', null, text)); m.appendChild(mt); blk.appendChild(m); };
    msg(c.author, c.deleted ? '[comment deleted]' : c.content, c.created, c.resolved ? 'resolved in doc' : '');
    for (const r of c.replies || []) msg(r.author, r.deleted ? '[reply deleted]' : (r.content || (r.action === 'resolve' ? 'Marked as resolved' : r.action === 'reopen' ? 'Reopened' : '')), r.created, r.edited && !r.deleted ? 'edited' : '');
    body.appendChild(blk);
  } else if (t.kind === 'message' && t.message) {
    const blk = el('div', 'block'); blk.appendChild(el('h4', null, t.message.via === 'imessage' ? 'Text message' : 'Slack message'));
    const m = el('div', 'msg'); m.appendChild(avatar(t.message.from)); const mt = el('div', 'mt'); mt.append(el('b', null, t.message.from || 'Someone'), el('span', 't', `${ago(t.message.at)} · ${t.message.channel || ''}`), el('div', null, t.message.text || '')); m.appendChild(mt); blk.appendChild(m);
    body.appendChild(blk);
  } else if (t.kind === 'email' && t.email) {
    const blk = el('div', 'block'); blk.appendChild(el('h4', null, 'Email'));
    blk.append(el('div', null, t.email.from || ''), el('div', 'muted', t.email.date || ''), el('p', null, t.email.snippet || ''));
    body.appendChild(blk);
  } else if (t.description) { const blk = el('div', 'block'); blk.append(el('h4', null, 'Details'), el('div', null, t.description)); body.appendChild(blk); }

  if (t.ai) {
    const w = el('div', 'block'); w.appendChild(el('h4', null, 'Why it’s here · AI read'));
    w.appendChild(el('div', null, t.ai.reason || ''));
    w.appendChild(el('div', 'muted', `Confidence ${Math.round((t.ai.confidence || 0) * 100)}% · this is the AI’s interpretation; the original is shown above`));
    body.appendChild(w);
  }
  if (t.merged && t.merged.length) {
    const mb = el('div', 'block'); mb.appendChild(el('h4', null, 'Also asked'));
    for (const x of t.merged) { const r = el('div', 'note'); r.append(el('b', null, `${x.from || 'Someone'} (${x.via})`), el('span', 'muted', ` · ${ago(x.at)}`), el('div', null, x.text)); if (x.link) { const a = el('a', 'linkish', 'Open'); a.href = x.link; a.target = '_blank'; a.rel = 'noopener'; r.appendChild(a); } mb.appendChild(r); }
    body.appendChild(mb);
  }
  if (t.related_todo_id) {
    const rel = S.todos.find((x) => x.id === t.related_todo_id);
    if (rel) { const rb = el('div', 'block'); rb.appendChild(el('h4', null, /Already done/.test(t.alert || '') ? 'Already done in' : 'Related task')); const a = el('button', 'linkish', rel.title + (rel.status === 'done' ? ` · done ${ago(rel.done_at)}` : '')); a.onclick = () => { close(); drawer(rel); }; rb.appendChild(a); body.appendChild(rb); }
  }

  const acts = el('div', 'actions');
  if (t.lane === 'sort' || t.lane === 'fyi') { const ac = el('button', 'btn dark'); ac.append(icon('check'), el('span', null, 'Make it a task')); ac.onclick = async () => { await patch(`/todos/${t.id}`, { action: 'accept' }); refresh('Now a task'); }; acts.appendChild(ac); }
  if (t.lane !== 'fyi') { const fy = el('button', 'btn', 'Move to FYI'); fy.onclick = async () => { await patch(`/todos/${t.id}`, { action: 'to_fyi' }); refresh('Moved to FYI'); }; acts.appendChild(fy); }
  if (t.asana_gid) { const a = el('a', 'btn'); a.href = `https://app.asana.com/0/0/${t.asana_gid}`; a.target = '_blank'; a.rel = 'noopener'; a.append(icon('check'), el('span', null, 'Open in Asana')); acts.appendChild(a); }
  if (t.link && t.location_note !== 'Added in Asana') { const a = el('a', 'btn'); a.href = t.link; a.target = '_blank'; a.rel = 'noopener'; a.append(icon('link'), el('span', null, t.kind === 'comment' && /figma\.com/.test(t.link) ? 'Open in Figma' : t.kind === 'comment' ? 'Open comment in Doc' : t.kind === 'email' ? 'Open in Gmail' : t.kind === 'message' ? 'Open in Slack' : 'Open in Doc')); acts.appendChild(a); }
  if (t.needs_look) { const s = el('button', 'btn dark', 'Seen it, still done'); s.onclick = async () => { await patch(`/todos/${t.id}`, { action: 'acknowledge' }); refresh('Cleared'); }; const r = el('button', 'btn', 'Reopen'); r.onclick = async () => { await patch(`/todos/${t.id}`, { action: 'reopen' }); refresh('Reopened'); }; acts.append(s, r); }
  else if (t.status === 'open') { const dn = el('button', 'btn dark'); dn.append(icon('check'), el('span', null, 'Mark done')); dn.onclick = async () => { await patch(`/todos/${t.id}`, { action: 'done' }); refresh('Done'); }; acts.appendChild(dn); }
  else { const r = el('button', 'btn', 'Reopen'); r.onclick = async () => { await patch(`/todos/${t.id}`, { action: 'reopen' }); refresh('Reopened'); }; acts.appendChild(r); }
  if (t.origin === 'manual') { const del = el('button', 'btn ghost'); del.append(icon('trash'), el('span', null, 'Delete')); del.onclick = async () => { if (!confirm('Delete this task?')) return; await patch(`/todos/${t.id}`, { action: 'delete' }); refresh('Deleted'); }; acts.appendChild(del); }
  body.appendChild(acts);
  if (FIG) FIG.drawerTools(body, t);

  const nb = el('div', 'block'); nb.style.marginTop = '18px'; nb.appendChild(el('h4', null, 'Team notes'));
  const list = el('div'); nb.appendChild(list);
  const ta = el('textarea'); ta.placeholder = 'Add a note for the team (stays in The Web, not the doc)'; ta.style.cssText = 'width:100%;border:1px solid var(--line);border-radius:10px;padding:8px 10px;min-height:60px;margin-top:8px';
  ta.placeholder = 'Add a note for the team. Type @ and a name, or tap a name below, to notify them.';
  const tagRow = el('div', 'chips'); tagRow.style.cssText = 'margin:6px 0 0;gap:6px;flex-wrap:wrap';
  for (const u of (S.people || []).filter((x) => x.id !== S.me.id)) {
    const first = (u.name || u.email).split(/[ @]/)[0];
    const c = el('button', 'chip'); c.append(icon('at'), el('span', null, first)); c.title = `Mention ${u.name || u.email}`;
    c.onclick = () => { const v = ta.value; ta.value = v + (v && !/\s$/.test(v) ? ' ' : '') + '@' + first + ' '; ta.focus(); };
    tagRow.appendChild(c);
  }
  const add = el('button', 'btn small', 'Add note'); add.style.marginTop = '6px';
  add.onclick = async () => { if (!ta.value.trim()) return; add.disabled = true; try { const r = await post(`/todos/${t.id}/notes`, { body: ta.value }); ta.value = ''; await loadNotes(); if (r.mentioned && r.mentioned.length) toast('Notified ' + r.mentioned.join(', ')); } catch (e) { toast(e.message); } add.disabled = false; };
  nb.append(ta, tagRow, add); body.appendChild(nb);
  async function loadNotes() { try { const ns = await api(`/todos/${t.id}/notes`); list.textContent = ''; if (!ns.length) list.appendChild(el('div', 'muted', 'No notes yet.')); for (const n of ns) { const r = el('div', 'note'); r.append(el('b', null, (n.users && (n.users.name || n.users.email)) || 'Someone'), el('span', 'muted', ` · ${ago(n.at)}`), el('div', null, n.body)); list.appendChild(r); } } catch (e) { list.textContent = e.message; } }
  loadNotes();
}

// ---------- People ----------
function viewPeople() {
  MAIN.textContent = '';
  const head = el('div', 'head'); head.append(menuBtn(), el('h1', null, 'People')); MAIN.appendChild(head);
  MAIN.appendChild(el('p', 'muted', 'Anyone here can be assigned tasks. Add teammates by their SixTwentySix email; they see their tasks under My tasks once they sign in.'));
  const box = el('div', 'info'); box.style.position = 'static'; box.style.maxWidth = '640px';
  for (const p of S.people) {
    const r = el('div', 'src'); r.style.alignItems = 'center'; r.appendChild(avatar(p.name || p.email));
    const t = el('div'); t.append(el('div', 'nm2', (p.name || p.email) + (p.is_admin ? ' · admin' : '')), el('div', 'st', p.last_seen_at ? `${p.email} · last seen ${ago(p.last_seen_at)}` : `${p.email} · hasn’t signed in yet`)); r.appendChild(t);
    if (S.me.is_admin && p.id !== S.me.id) { const b = el('button', 'btn small', p.is_admin ? 'Remove admin' : 'Make admin'); b.style.marginLeft = 'auto'; b.onclick = async () => { await post('/admins', { user_id: p.id, admin: !p.is_admin }); S.people = await api('/people'); viewPeople(); }; r.appendChild(b); }
    box.appendChild(r);
  }
  const row = el('div', 'actions'); row.style.marginTop = '12px'; const inp = el('input'); inp.placeholder = 'name@sixtwentysix.co'; inp.style.cssText = 'flex:1;border:1px solid var(--line);border-radius:10px;padding:8px 10px';
  const b = el('button', 'btn dark', 'Add person'); const err = el('div', 'err');
  b.onclick = async () => { b.disabled = true; try { await post('/people', { email: inp.value }); S.people = await api('/people'); viewPeople(); toast('Added'); } catch (e) { err.textContent = e.message; b.disabled = false; } };
  row.append(inp, b); box.append(row, err); MAIN.appendChild(box);
}

route();
if (!IN_FIGMA && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

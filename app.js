/* SMS Boomber Admin Console
   Direct Firebase RTDB REST client. No build step, no dependencies. */

const DB = 'https://allahvorosha-66a59-default-rtdb.firebaseio.com';
const KNOWN_ADMIN = 'vuqos8Sz0Pfy5CSmAlUidh4XuoR2';
const PAGE_SIZE_USERS = 25;
const PAGE_SIZE_DEVICES = 30;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const seg = (s) => encodeURIComponent(String(s));

/* ---------- API ---------- */
async function fetchUrl(url, opts = {}) {
  const res = await fetch(url, opts);
  const txt = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}${txt ? ': ' + txt.slice(0, 120) : ''}`);
  if (!txt) return null;
  try { return JSON.parse(txt); } catch { return txt; }
}
const req = (path, opts) => fetchUrl(`${DB}/${path}.json`, opts);
const get = (p) => req(p);
const getShallow = (p) => fetchUrl(`${DB}/${p ? p + '/' : ''}.json?shallow=true`);
const put = (p, d) => req(p, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
const patch = (p, d) => req(p, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
const del = (p) => req(p, { method: 'DELETE' });

/* ---------- helpers ---------- */
function fmtDate(ms) {
  if (!ms) return '—';
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return String(ms);
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function fmtDateOnly(ms) {
  if (!ms) return '—';
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return String(ms);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
function toLocalInput(ms) {
  if (!ms) return '';
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function getByPath(obj, path) {
  return String(path).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
function setByPath(obj, path, val) {
  const parts = String(path).split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (o[k] == null || typeof o[k] !== 'object') o[k] = {};
    o = o[k];
  }
  o[parts[parts.length - 1]] = val;
}
function statusBadge(s) {
  const v = String(s || '').toUpperCase();
  let cls = '';
  if (['APPROVED', 'COMPLETED', 'ACTIVE', 'SENT', 'TRUE'].includes(v)) cls = 'ok';
  else if (['PENDING', 'IN_PROGRESS', 'SENDING', 'PROCESSING', 'PARTIAL'].includes(v)) cls = 'warn';
  else if (['REJECTED', 'FAILED', 'CANCELLED', 'DELETED', 'FALSE', 'BANNED'].includes(v)) cls = 'bad';
  else cls = 'info';
  return `<span class="badge ${cls}">${esc(v || '—')}</span>`;
}
function toast(msg, type = 'ok') {
  const t = document.createElement('div');
  t.className = 'toast' + (type === 'bad' ? ' bad' : type === 'info' ? ' info' : '');
  t.textContent = msg;
  $('#toastRoot').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, 2800);
}

/* ---------- modal ---------- */
function closeModal() { const m = $('.modal-wrap'); if (m) m.remove(); }
function openModal({ title, body, footer = '', wide = false }) {
  closeModal();
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}">
    <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Close">✕</button></div>
    <div class="modal-body">${body}</div>
    ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
  </div>`;
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) closeModal();
  });
  $('#modalRoot').appendChild(wrap);
  return wrap;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

function openJsonModal(title, data, { onSave, onDelete, note = '', path = '', after } = {}) {
  const json = JSON.stringify(data, null, 2);
  if (json.length > 400000) {
    const body = `${note ? `<div class="note">${esc(note)}</div>` : ''}<div class="path">${esc(path)}</div><div class="note">This record is too large to edit in the browser (${(json.length / 1024).toFixed(0)} KB). Delete it or use the dedicated page if available.</div>`;
    openModal({ title, body, footer: `${onDelete ? '<button id="jsonDel" class="btn danger">Delete</button><span class="spacer"></span>' : ''}<button class="btn ghost" data-close>Close</button>`, wide: true });
  } else {
    const body = `${note ? `<div class="note">${esc(note)}</div>` : ''}${path ? `<div class="path">${esc(path)}</div>` : ''}<textarea id="jsonArea" class="code-area" spellcheck="false">${esc(json)}</textarea>`;
    const footer = `${onDelete ? '<button id="jsonDel" class="btn danger">Delete</button><span class="spacer"></span>' : ''}<button class="btn ghost" data-close>Cancel</button><button id="jsonSave" class="btn primary">Save</button>`;
    openModal({ title, body, footer, wide: true });
    $('#jsonSave').addEventListener('click', async () => {
      let parsed;
      try { parsed = JSON.parse($('#jsonArea').value); } catch (err) { toast('Invalid JSON: ' + err.message, 'bad'); return; }
      try { await onSave(parsed); toast('Saved'); closeModal(); if (after) after(); } catch (err) { toast('Save failed: ' + err.message, 'bad'); }
    });
  }
  if (onDelete) {
    $('#jsonDel').addEventListener('click', async () => {
      if (!confirm('Delete this item permanently?')) return;
      try { await onDelete(); toast('Deleted'); closeModal(); if (after) after(); } catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
    });
  }
}

/* ---------- state ---------- */
const S = {
  uid: null,
  page: 'dashboard',
  cache: {},
  userSearch: '', userPage: 1,
  deviceSearch: '', devicePage: 1,
  depositStatus: 'ALL', depositSearch: '',
  txSearch: '', txType: 'ALL',
  dbNode: 'portal_settings', dbFilter: '',
  announceFilter: '',
  planSeg: 'all', planSearch: '', planKey: 'all',
  settingsTab: 'general',
};

/* ---------- nav ---------- */
const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-5.5 6.5-5.5s6.5 1.9 6.5 5.5"/><path d="M16.5 11a3 3 0 1 0-.6-5.94"/><path d="M18 14.6c2.1.5 3.5 1.9 3.5 4.4"/>',
  inbox: '<path d="M3 13l2.5-8h13L21 13v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M3 13h5l1.5 3h5L16 13h5"/>',
  arrows: '<path d="M7 4v16"/><path d="M3.5 7.5L7 4l3.5 3.5"/><path d="M17 20V4"/><path d="M13.5 16.5L17 20l3.5-3.5"/>',
  device: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
  megaphone: '<path d="M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1z"/><path d="M15 8.5a5 5 0 0 1 0 7"/><path d="M18 6a8.5 8.5 0 0 1 0 12"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="M5.8 5.8l12.4 12.4"/>',
  sliders: '<path d="M4 6h10"/><path d="M18 6h2"/><circle cx="16" cy="6" r="2"/><path d="M4 12h2"/><path d="M10 12h10"/><circle cx="8" cy="12" r="2"/><path d="M4 18h8"/><path d="M16 18h4"/><circle cx="14" cy="18" r="2"/>',
  box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3.3 8.2L12 13l8.7-4.8"/><path d="M12 13v8.5"/>',
  db: '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/><path d="M4 11.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/><path d="M6.5 15h4"/>',
  tag: '<path d="M20.5 13.5l-7 7a2 2 0 0 1-2.8 0L3 12.8V3h9.8l7.7 7.7a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
};
function icon(name) {
  return `<svg viewBox="0 0 24 24">${ICONS[name] || ''}</svg>`;
}
const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid', sub: 'live overview' },
  { id: 'users', label: 'Users', icon: 'users', sub: 'balances, profiles, sessions' },
  { id: 'plans', label: 'Plans & Subscribers', icon: 'card', sub: 'who bought which plan, SMS left, expiry' },
  { id: 'deposits', label: 'Deposits', icon: 'inbox', sub: 'approve, reject, credit' },
  { id: 'transactions', label: 'Transactions', icon: 'arrows', sub: 'wallet history' },
  { id: 'devices', label: 'Devices', icon: 'device', sub: 'registered devices' },
  { sep: true },
  { id: 'announcements', label: 'Announcements', icon: 'megaphone', sub: 'push notices' },
  { id: 'blacklist', label: 'Blacklist', icon: 'ban', sub: 'blocked numbers' },
  { id: 'settings', label: 'Portal Settings', icon: 'sliders', sub: 'app config & flags' },
  { id: 'packages', label: 'Packages', icon: 'tag', sub: 'plan prices, qty, duration' },
  { id: 'releases', label: 'App Releases', icon: 'box', sub: 'APK releases in RTDB' },
  { sep: true },
  { id: 'database', label: 'Database', icon: 'db', sub: 'raw node browser' },
];
const PAGE_META = Object.fromEntries(NAV.filter(n => n.id).map(n => [n.id, n]));

function buildNav() {
  $('#nav').innerHTML = NAV.map((n) => n.sep
    ? '<div class="nav-sep"></div>'
    : `<button class="nav-item ${S.page === n.id ? 'active' : ''}" data-page="${n.id}">${icon(n.icon)}<span>${esc(n.label)}</span></button>`
  ).join('');
  $$('#nav .nav-item').forEach((b) => b.addEventListener('click', () => {
    closeSidebar();
    go(b.dataset.page);
  }));
}
function closeSidebar() { $('#sidebar').classList.remove('open'); $('#backdrop').classList.remove('show'); }
function openSidebar() { $('#sidebar').classList.add('open'); $('#backdrop').classList.add('show'); }

/* ---------- routing ---------- */
const RENDERERS = {
  dashboard: renderDashboard,
  users: renderUsers,
  plans: renderPlans,
  deposits: renderDeposits,
  transactions: renderTransactions,
  devices: renderDevices,
  announcements: renderAnnouncements,
  blacklist: renderBlacklist,
  settings: renderSettings,
  packages: renderPackages,
  releases: renderReleases,
  database: renderDatabase,
};
function go(page) {
  S.page = page;
  const meta = PAGE_META[page] || PAGE_META.dashboard;
  $('#pageTitle').textContent = meta.label;
  $('#pageSub').textContent = meta.sub || '';
  buildNav();
  window.scrollTo(0, 0);
  (RENDERERS[page] || renderDashboard)();
}
function refreshCurrent() {
  S.cache = {};
  go(S.page);
}

/* =====================================================================
   DASHBOARD
   ===================================================================== */
async function renderDashboard() {
  const view = $('#view');
  view.innerHTML = `
    <div class="dash-grid" id="dashCards">
      ${['Users', 'Devices', 'Deposits', 'Call Requests'].map(l => `<div class="metric"><div class="lbl2">${l}</div><div class="num">—</div><div class="sub">loading…</div></div>`).join('')}
    </div>
    <div class="two-col">
      <div class="panel"><div class="panel-head"><h3>ALL NODES</h3><span class="muted small" id="nodeTotal"></span></div><div id="nodeCounts" class="node-counts"><div class="nc"><span>loading…</span><span></span></div></div></div>
      <div class="panel"><div class="panel-head"><h3>SYSTEM</h3><button class="btn ghost small" id="dashSettings">Edit settings</button></div><div id="sysInfo" class="sys-info"><span class="loading">Loading…</span></div></div>
    </div>
    <div class="panel" style="margin-top:14px">
      <div class="panel-head"><h3>QUICK CONTROLS</h3><button class="btn ghost small" id="dashControls">All settings</button></div>
      <div id="quickControls" class="quick-grid"><span class="loading">Loading…</span></div>
    </div>`;

  let root = {};
  try { root = await getShallow('') || {}; } catch (err) { toast('Failed to reach database: ' + err.message, 'bad'); }
  const nodes = Object.keys(root).filter(k => !k.startsWith('__'));
  const entries = await Promise.all(nodes.map(async (n) => {
    try { const d = await getShallow(n); return [n, d && typeof d === 'object' ? Object.keys(d).length : (d ? 1 : 0)]; }
    catch { return [n, -1]; }
  }));
  const counts = Object.fromEntries(entries);
  const val = (n) => counts[n] == null ? '—' : counts[n] < 0 ? '—' : counts[n].toLocaleString();

  const cards = [
    { label: 'Users', n: 'users', sub: 'registered accounts', page: 'users' },
    { label: 'Devices', n: 'devices', sub: 'device records', page: 'devices' },
    { label: 'Deposit Requests', n: 'deposit_requests', sub: 'payment submissions', page: 'deposits' },
    { label: 'Call Requests', n: 'call_requests', sub: 'call campaigns', page: 'database' },
  ];
  $('#dashCards').innerHTML = cards.map(c => `
    <div class="metric" data-goto="${c.page}" ${c.page === 'database' ? `data-node="call_requests"` : ''}>
      <div class="lbl2">${esc(c.label)}</div>
      <div class="num">${esc(val(c.n))}</div>
      <div class="sub">${esc(c.sub)}</div>
    </div>`).join('');
  $$('#dashCards .metric').forEach(el => el.addEventListener('click', () => {
    if (el.dataset.node) S.dbNode = el.dataset.node;
    go(el.dataset.goto);
  }));

  $('#nodeCounts').innerHTML = entries.map(([n, c]) => `
    <div class="nc" data-node="${esc(n)}"><span>${esc(n)}</span><span>${c < 0 ? '—' : c.toLocaleString()}</span></div>`).join('');
  $('#nodeTotal').textContent = `${nodes.length} nodes`;
  $$('#nodeCounts .nc').forEach(el => el.addEventListener('click', () => {
    S.dbNode = el.dataset.node;
    go('database');
  }));

  $('#dashSettings').addEventListener('click', () => go('settings'));
  $('#dashControls').addEventListener('click', () => go('settings'));
  loadQuickControls();

  try {
    const ps = await get('portal_settings') || {};
    const up = ps.app_update || {};
    const br = ps.branding || {};
    const rows = [
      ['App title', br.app_title || '—'],
      ['Version', up.version || '—'],
      ['Version code', up.version_code ?? '—'],
      ['Update enabled', up.enabled ? 'yes' : 'no'],
      ['Force lock', up.force_lock ? 'yes' : 'no'],
      ['Package', up.package_name || '—'],
      ['Release', up.release_id || '—'],
      ['Updated', fmtDate(up.updated_at)],
    ];
    $('#sysInfo').innerHTML = rows.map(([k, v]) => `<div class="sys-row"><span class="k">${esc(k)}</span><span>${esc(String(v))}</span></div>`).join('');
  } catch (err) {
    $('#sysInfo').innerHTML = `<span class="muted">Failed to load portal settings</span>`;
  }
}

/* =====================================================================
   PLANS / SUBSCRIBERS
   ===================================================================== */
async function loadPackages(force = false) {
  if (S.cache.packages && !force) return S.cache.packages;
  const [pk, cpk] = await Promise.all([get('packages').catch(() => null), get('call_packages').catch(() => null)]);
  S.cache.packages = { packages: pk || {}, callPackages: cpk || {} };
  return S.cache.packages;
}
function planSummary(u) {
  const now = Date.now();
  u = u || {};
  const ap = u.activePackage || null;
  const cp = u.activeCallPackage || null;
  const bp = u.activeBulkSmsPackage || null;
  const back = u.pausedPaidBackup || null;
  const bap = back && back.activePackage ? back.activePackage : null;
  const bcp = back && back.activeCallPackage ? back.activeCallPackage : null;
  const main = ap || bap || null;
  const isPaused = !!(main && main.paused);
  let expiry = null;
  if (main) {
    if (main.paused) expiry = now + Number(main.pausedRemainingMs || 0);
    else if (main.expiresAt) expiry = Number(main.expiresAt);
  }
  if (!expiry && cp && cp.expiresAt) expiry = Number(cp.expiresAt);
  if (!expiry && bcp && bcp.expiresAt) expiry = Number(bcp.expiresAt);
  const expMs = expiry ? expiry - now : null;
  const expired = !isPaused && expMs != null && expMs < 0;
  const paidPlans = [ap, cp, bap, bcp].filter(Boolean).filter((p) => !p.isFreeTrial);
  const trialPlans = [ap, cp, bap, bcp].filter(Boolean).filter((p) => p.isFreeTrial);
  const bulkPaid = bp ? !bp.isFreeTrial : false;
  let segment = 'free';
  if (paidPlans.length || bulkPaid) segment = 'paid';
  else if (trialPlans.length || (Number(u.freeClaimCount) || 0) > 0) segment = 'trial';
  const mainPlan = main || cp || null;
  const keys = [ap, cp, bp, bap, bcp].filter(Boolean).map((p) => p.key).filter(Boolean);
  return {
    segment, expired, isPaused,
    pausedMs: main && main.paused ? Number(main.pausedRemainingMs || 0) : null,
    mainKey: mainPlan ? (mainPlan.key || '') : (bp ? (bp.key || '') : ''),
    mainName: mainPlan ? (mainPlan.name || mainPlan.key || '—') : (bp ? (bp.name || bp.key || '—') : '—'),
    expiry, expMs,
    sms: ap ? (ap.unlimited ? '∞' : (ap.remaining ?? '—')) : (bp ? `${bp.unlimited ? '∞' : (bp.remaining ?? '—')} bulk` : '—'),
    calls: cp ? (cp.unlimited ? '∞' : (cp.remaining ?? '—')) : '—',
    bulk: bp ? (bp.unlimited ? '∞' : (bp.remaining ?? '—')) : '—',
    keys: [...new Set(keys)],
  };
}
function daysLeftText(expMs) {
  if (expMs == null) return '—';
  if (expMs < 0) return 'Expired';
  const days = Math.floor(expMs / 86400000);
  const hrs = Math.floor((expMs % 86400000) / 3600000);
  if (days >= 1) return `${days}d ${hrs}h`;
  if (hrs >= 1) return `${hrs}h ${Math.floor((expMs % 3600000) / 60000)}m`;
  return `${Math.max(1, Math.floor(expMs / 60000))}m`;
}
function segmentBadge(seg) {
  if (seg === 'paid') return '<span class="badge ok">PAID</span>';
  if (seg === 'trial') return '<span class="badge info">FREE TRIAL</span>';
  return '<span class="badge">FREE</span>';
}
function planRows() {
  return Object.entries(S.cache.users || {}).map(([uid, u]) => ({ uid, user: u || {}, sum: planSummary(u || {}) }))
    .sort((a, b) => (b.user.createdAt || 0) - (a.user.createdAt || 0));
}
function planMatches(r, q, keyFilter) {
  if (keyFilter && keyFilter !== 'all') {
    if (keyFilter === 'none') { if (r.sum.keys.length || r.sum.segment !== 'free') return false; }
    else if (!r.sum.keys.includes(keyFilter)) return false;
  }
  if (!q) return true;
  const u = r.user;
  return [r.uid, u.name, u.email, u.phone, u.username, r.sum.mainName, r.sum.mainKey, ...r.sum.keys]
    .some((v) => String(v || '').toLowerCase().includes(q));
}
async function renderPlans() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head">
      <h3>Plans &amp; subscribers</h3>
      <div class="actions"><button class="btn ghost small" id="planReload">Reload</button></div>
    </div>
    <div id="planTabs" class="tabs"></div>
    <div class="toolbar">
      <input id="planSearch" class="inp" placeholder="Search user, email, phone or plan" value="${esc(S.planSearch)}">
      <select id="planKey" class="inp"><option value="all">All plans</option></select>
      <span id="planCount" class="muted small"></span>
    </div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>User</th><th>Segment</th><th>Plan</th><th>Expires</th><th>Time left</th><th>SMS left</th><th>Calls left</th><th>Bulk SMS</th></tr></thead>
      <tbody id="planBody"><tr><td colspan="8"><span class="loading">Loading users…</span></td></tr></tbody>
    </table></div></div>`;

  const fillPlanSelect = () => {
    const keys = new Map();
    for (const r of planRows()) {
      const u = r.user;
      for (const p of [u.activePackage, u.activeCallPackage, u.activeBulkSmsPackage, u.pausedPaidBackup && u.pausedPaidBackup.activePackage, u.pausedPaidBackup && u.pausedPaidBackup.activeCallPackage]) {
        if (p && p.key) keys.set(p.key, p.name || p.key);
      }
    }
    const sel = $('#planKey');
    const current = S.planKey;
    sel.innerHTML = `<option value="all">All plans</option><option value="none">No plan (free)</option>` +
      [...keys.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => `<option value="${esc(k)}">${esc(n)} (${esc(k)})</option>`).join('');
    if ([...keys.keys()].includes(current) || current === 'all' || current === 'none') sel.value = current;
    else { S.planKey = 'all'; sel.value = 'all'; }
  };
  const drawTabs = () => {
    const rows = planRows();
    const counts = {
      all: rows.length,
      paid: rows.filter((r) => r.sum.segment === 'paid').length,
      trial: rows.filter((r) => r.sum.segment === 'trial').length,
      free: rows.filter((r) => r.sum.segment === 'free').length,
      expired: rows.filter((r) => r.sum.expired).length,
    };
    const defs = [['all', 'All'], ['paid', 'Paid'], ['trial', 'Free Trial'], ['free', 'Free'], ['expired', 'Expired']];
    $('#planTabs').innerHTML = defs.map(([id, label]) => `<button class="tab ${S.planSeg === id ? 'active' : ''}" data-seg="${id}">${label}<span class="n">${counts[id]}</span></button>`).join('');
    $$('#planTabs .tab').forEach((b) => b.addEventListener('click', () => { S.planSeg = b.dataset.seg; drawTabs(); drawPlanTable(); }));
  };
  try {
    await loadUsers();
    fillPlanSelect();
    drawTabs();
    drawPlanTable();
  } catch (err) {
    $('#planBody').innerHTML = `<tr><td colspan="8" class="empty">Failed to load: ${esc(err.message)}</td></tr>`;
  }
  $('#planReload').addEventListener('click', async () => {
    try { await loadUsers(true); fillPlanSelect(); drawTabs(); drawPlanTable(); toast('Subscribers reloaded'); }
    catch (err) { toast('Reload failed: ' + err.message, 'bad'); }
  });
  $('#planSearch').addEventListener('input', (e) => { S.planSearch = e.target.value; drawPlanTable(); });
  $('#planKey').addEventListener('change', (e) => { S.planKey = e.target.value; drawPlanTable(); });
  $('#planBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-uid]');
    if (tr) openPlanModal(tr.dataset.uid);
  });
}
function drawPlanTable() {
  const tbody = $('#planBody');
  if (!tbody || !S.cache.users) return;
  const q = S.planSearch.trim().toLowerCase();
  let rows = planRows().filter((r) => planMatches(r, q, S.planKey));
  if (S.planSeg !== 'all') {
    if (S.planSeg === 'expired') rows = rows.filter((r) => r.sum.expired);
    else rows = rows.filter((r) => r.sum.segment === S.planSeg);
  }
  $('#planCount').textContent = `${rows.length} users`;
  const limit = 250;
  const shown = rows.slice(0, limit);
  if (!shown.length) { tbody.innerHTML = `<tr><td colspan="8" class="empty">No subscribers match.</td></tr>`; return; }
  tbody.innerHTML = shown.map((r) => {
    const u = r.user, s = r.sum;
    return `<tr data-uid="${esc(r.uid)}">
      <td><strong>${esc(u.name || '—')}</strong><div class="muted small">${esc(u.email || u.phone || '')}</div></td>
      <td>${segmentBadge(s.segment)}${s.expired ? ' <span class="badge bad">EXPIRED</span>' : ''}</td>
      <td><span class="ell">${esc(s.mainName || '—')}</span>${s.mainKey ? `<div class="muted small"><code>${esc(s.mainKey)}</code>${s.isPaused ? ' · paused' : ''}</div>` : ''}</td>
      <td>${esc(fmtDate(s.expiry))}</td>
      <td>${s.isPaused ? `<span class="badge warn">PAUSED</span> ${esc(daysLeftText(s.expMs))}` : esc(daysLeftText(s.expMs))}</td>
      <td><strong>${esc(String(s.sms))}</strong></td>
      <td>${esc(String(s.calls))}</td>
      <td>${esc(String(s.bulk))}</td>
    </tr>`;
  }).join('') + (rows.length > limit ? `<tr><td colspan="8" class="empty">Showing first ${limit} of ${rows.length}. Use search or filters to narrow down.</td></tr>` : '');
}
async function openPlanModal(uid) {
  let u, pkData;
  try {
    [u, pkData] = await Promise.all([get(`users/${seg(uid)}`), loadPackages()]);
  } catch (err) { toast('Failed to load user: ' + err.message, 'bad'); return; }
  if (!u) { toast('User not found', 'bad'); return; }
  const ap = u.activePackage || null, cp = u.activeCallPackage || null, bp = u.activeBulkSmsPackage || null;
  const back = u.pausedPaidBackup || null;
  const sum = planSummary(u);
  const pk = pkData.packages || {}, cpk = pkData.callPackages || {};
  const body = `
    <div class="meta-grid">
      <div><span>User</span><strong>${esc(u.name || '—')}</strong><code>${esc(u.email || '')}</code></div>
      <div><span>UID</span><code>${esc(uid)}</code></div>
      <div><span>Segment</span>${segmentBadge(sum.segment)}${sum.expired ? ' <span class="badge bad">EXPIRED</span>' : ''}</div>
      <div><span>Time left</span>${esc(daysLeftText(sum.expMs))}</div>
    </div>

    <div class="sec-title">SMS plan · activePackage</div>
    <div class="form-grid">
      <label class="field full">Quick set from /packages
        <select id="pf_preset" class="inp">
          <option value="">— manual / keep current —</option>
          ${Object.entries(pk).map(([k, p]) => `<option value="${esc(k)}">${esc(p.name || k)} · ${p.unlimited ? '∞' : (p.qty ?? 0)} SMS · ${esc(String(p.durationHours || 0))}h · ৳${esc(String(p.price ?? 0))}</option>`).join('')}
        </select>
      </label>
      <label class="field">Package key<input id="pf_key" class="inp" value="${esc(ap ? ap.key || '' : '')}" placeholder="pkg_1"></label>
      <label class="field">Plan name<input id="pf_name" class="inp" value="${esc(ap ? ap.name || '' : '')}"></label>
      <label class="field">SMS remaining<input id="pf_remaining" class="inp" type="number" step="1" value="${esc(ap ? (ap.unlimited ? 999999 : (ap.remaining ?? 0)) : '')}"></label>
      <label class="field">Expires at<input id="pf_expires" class="inp" type="datetime-local" value="${esc(ap ? toLocalInput(ap.paused ? Date.now() + Number(ap.pausedRemainingMs || 0) : ap.expiresAt) : '')}"></label>
      <label class="check-row"><input type="checkbox" id="pf_unlimited" ${ap && ap.unlimited ? 'checked' : ''}> Unlimited SMS</label>
      <label class="check-row"><input type="checkbox" id="pf_free" ${ap && ap.isFreeTrial ? 'checked' : ''}> Free trial</label>
      <label class="check-row full"><input type="checkbox" id="pf_remove" ${!ap ? 'checked' : ''}> Remove activePackage</label>
    </div>

    <div class="sec-title">Call plan · activeCallPackage</div>
    <div class="form-grid">
      <label class="field full">Quick set from /call_packages
        <select id="cf_preset" class="inp">
          <option value="">— manual / keep current —</option>
          ${Object.entries(cpk).map(([k, p]) => `<option value="${esc(k)}">${esc(p.name || k)} · ${p.unlimited ? '∞' : (p.qty ?? 0)} calls · ${esc(String(p.durationHours || 0))}h · ৳${esc(String(p.price ?? 0))}</option>`).join('')}
        </select>
      </label>
      <label class="field">Package key<input id="cf_key" class="inp" value="${esc(cp ? cp.key || '' : '')}" placeholder="call_pkg_1"></label>
      <label class="field">Plan name<input id="cf_name" class="inp" value="${esc(cp ? cp.name || '' : '')}"></label>
      <label class="field">Calls remaining<input id="cf_remaining" class="inp" type="number" step="1" value="${esc(cp ? (cp.unlimited ? 999999 : (cp.remaining ?? 0)) : '')}"></label>
      <label class="field">Expires at<input id="cf_expires" class="inp" type="datetime-local" value="${esc(cp ? toLocalInput(cp.paused ? Date.now() + Number(cp.pausedRemainingMs || 0) : cp.expiresAt) : '')}"></label>
      <label class="check-row"><input type="checkbox" id="cf_unlimited" ${cp && cp.unlimited ? 'checked' : ''}> Unlimited calls</label>
      <label class="check-row"><input type="checkbox" id="cf_free" ${cp && cp.isFreeTrial ? 'checked' : ''}> Free trial</label>
      <label class="check-row full"><input type="checkbox" id="cf_remove" ${!cp ? 'checked' : ''}> Remove activeCallPackage</label>
    </div>

    <div class="sec-title">Bulk SMS · activeBulkSmsPackage</div>
    <div class="form-grid">
      <label class="field">Package key<input id="bf_key" class="inp" value="${esc(bp ? bp.key || '' : '')}" placeholder="bulk_1"></label>
      <label class="field">Plan name<input id="bf_name" class="inp" value="${esc(bp ? bp.name || '' : '')}"></label>
      <label class="field">Bulk SMS remaining<input id="bf_remaining" class="inp" type="number" step="1" value="${esc(bp ? (bp.unlimited ? 999999 : (bp.remaining ?? 0)) : '')}"></label>
      <label class="check-row" style="align-self:end"><input type="checkbox" id="bf_unlimited" ${bp && bp.unlimited ? 'checked' : ''}> Unlimited bulk SMS</label>
      <label class="check-row full"><input type="checkbox" id="bf_remove" ${!bp ? 'checked' : ''}> Remove activeBulkSmsPackage</label>
    </div>

    ${back ? `<div class="sec-title">Paused backup · pausedPaidBackup</div>
      <div class="note">Paused plan: ${esc((back.activePackage && back.activePackage.name) || (back.activeCallPackage && back.activeCallPackage.name) || 'plan')} · ${esc(daysLeftText(sum.pausedMs))} left</div>
      <label class="check-row"><input type="checkbox" id="pb_remove"> Remove paused backup</label>` : ''}
  `;
  const footer = `<button class="btn" id="pmProfile">Full profile</button><span class="spacer"></span><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="pmSave">Save plan</button>`;
  openModal({ title: 'Plan · ' + (u.name || u.email || uid), body, footer, wide: true });

  const markPreset = (selId) => { const el = $('#' + selId); if (el) el.dataset.used = '1'; };
  $('#pf_preset').addEventListener('change', (e) => {
    const p = pk[e.target.value]; if (!p) return;
    const isBulk = String(p.category || '').toLowerCase().includes('bulk');
    if (isBulk) {
      $('#bf_remove').checked = false;
      $('#bf_key').value = e.target.value;
      $('#bf_name').value = p.name || e.target.value;
      $('#bf_unlimited').checked = !!p.unlimited;
      $('#bf_remaining').value = p.unlimited ? 999999 : Number(p.qty ?? p.bulkSmsQty ?? 0);
      e.target.value = '';
    } else {
      $('#pf_remove').checked = false;
      $('#pf_key').value = e.target.value;
      $('#pf_name').value = p.name || e.target.value;
      $('#pf_unlimited').checked = !!p.unlimited;
      $('#pf_remaining').value = p.unlimited ? 999999 : Number(p.qty ?? 0);
      $('#pf_free').checked = Number(p.price ?? 0) === 0 || e.target.value === 'free_trial_pack';
      $('#pf_expires').value = p.durationHours ? toLocalInput(Date.now() + Number(p.durationHours) * 3600000) : '';
      markPreset('pf_preset');
    }
  });
  $('#cf_preset').addEventListener('change', (e) => {
    const p = cpk[e.target.value]; if (!p) return;
    $('#cf_remove').checked = false;
    $('#cf_key').value = e.target.value;
    $('#cf_name').value = p.name || e.target.value;
    $('#cf_unlimited').checked = !!p.unlimited;
    $('#cf_remaining').value = p.unlimited ? 999999 : Number(p.qty ?? 0);
    $('#cf_free').checked = Number(p.price ?? 0) === 0;
    $('#cf_expires').value = p.durationHours ? toLocalInput(Date.now() + Number(p.durationHours) * 3600000) : '';
    markPreset('cf_preset');
  });

  $('#pmProfile').addEventListener('click', () => { closeModal(); openUserModal(uid); });
  $('#pmSave').addEventListener('click', async () => {
    const upd = {};
    const ts = (v) => v ? new Date(v).getTime() : 0;

    // SMS plan
    if ($('#pf_remove').checked) upd.activePackage = null;
    else {
      const key = $('#pf_key').value.trim(), name = $('#pf_name').value.trim();
      const expVal = $('#pf_expires').value;
      const filled = key || name || expVal || $('#pf_remaining').value !== '' || $('#pf_unlimited').checked || $('#pf_free').checked;
      if (filled) {
        const usedPreset = $('#pf_preset').value !== '';
        const obj = usedPreset ? {} : { ...(ap || {}) };
        obj.key = key;
        obj.name = name || key;
        obj.unlimited = $('#pf_unlimited').checked;
        obj.remaining = obj.unlimited ? 999999 : Number($('#pf_remaining').value || 0);
        if (!Number.isFinite(obj.remaining)) { toast('SMS remaining must be a number', 'bad'); return; }
        obj.expiresAt = ts(expVal);
        if ($('#pf_free').checked) obj.isFreeTrial = true; else delete obj.isFreeTrial;
        if (usedPreset) { delete obj.paused; delete obj.pausedAt; delete obj.pausedRemainingMs; }
        upd.activePackage = obj;
      }
    }

    // Call plan
    if ($('#cf_remove').checked) upd.activeCallPackage = null;
    else {
      const key = $('#cf_key').value.trim(), name = $('#cf_name').value.trim();
      const expVal = $('#cf_expires').value;
      const filled = key || name || expVal || $('#cf_remaining').value !== '' || $('#cf_unlimited').checked || $('#cf_free').checked;
      if (filled) {
        const usedPreset = $('#cf_preset').value !== '';
        const obj = usedPreset ? {} : { ...(cp || {}) };
        obj.key = key;
        obj.name = name || key;
        obj.unlimited = $('#cf_unlimited').checked;
        obj.remaining = obj.unlimited ? 999999 : Number($('#cf_remaining').value || 0);
        if (!Number.isFinite(obj.remaining)) { toast('Calls remaining must be a number', 'bad'); return; }
        obj.expiresAt = ts(expVal);
        if (usedPreset) {
          const preset = cpk[$('#cf_preset').value];
          if (preset && preset.callsPerRequest != null) obj.callsPerRequest = preset.callsPerRequest;
          delete obj.paused; delete obj.pausedAt; delete obj.pausedRemainingMs;
        }
        if ($('#cf_free').checked) obj.isFreeTrial = true; else delete obj.isFreeTrial;
        upd.activeCallPackage = obj;
      }
    }

    // Bulk SMS
    if ($('#bf_remove').checked) upd.activeBulkSmsPackage = null;
    else {
      const key = $('#bf_key').value.trim(), name = $('#bf_name').value.trim();
      const filled = key || name || $('#bf_remaining').value !== '' || $('#bf_unlimited').checked;
      if (filled) {
        const obj = { ...(bp || {}) };
        obj.key = key;
        obj.name = name || key;
        obj.unlimited = $('#bf_unlimited').checked;
        obj.remaining = obj.unlimited ? 999999 : Number($('#bf_remaining').value || 0);
        if (!Number.isFinite(obj.remaining)) { toast('Bulk SMS remaining must be a number', 'bad'); return; }
        upd.activeBulkSmsPackage = obj;
      }
    }

    const pbRemove = $('#pb_remove');
    if (pbRemove && pbRemove.checked) upd.pausedPaidBackup = null;

    try {
      await patch(`users/${seg(uid)}`, upd);
      const fresh = await get(`users/${seg(uid)}`);
      if (S.cache.users && fresh) S.cache.users[uid] = fresh;
      toast('Plan updated');
      closeModal();
      if (S.page === 'plans') go('plans');
      if (S.page === 'users') drawUsersTable();
    } catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
}

/* =====================================================================
   PACKAGES
   ===================================================================== */
async function renderPackages() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head">
      <h3>Packages &amp; prices</h3>
      <div class="actions">
        <button class="btn ghost small" id="pkgReload">Reload</button>
        <button class="btn primary small" id="pkgSave">Save both</button>
      </div>
    </div>
    <div class="note">এখানে /packages আর /call_packages এডিট করলে অ্যাপের প্ল্যান লিস্ট, দাম, SMS কোটো আর মেয়াদ বদলে যাবে।</div>
    <div class="panel panel-pad" style="margin-bottom:14px">
      <div class="path">packages · SMS / combo / bulk plans</div>
      <textarea id="pkgArea" class="code-area" spellcheck="false">Loading…</textarea>
    </div>
    <div class="panel panel-pad">
      <div class="path">call_packages · call plans</div>
      <textarea id="cpkgArea" class="code-area" spellcheck="false">Loading…</textarea>
    </div>`;
  const load = async () => {
    try {
      const [pk, cpk] = await Promise.all([get('packages'), get('call_packages')]);
      $('#pkgArea').value = JSON.stringify(pk || {}, null, 2);
      $('#cpkgArea').value = JSON.stringify(cpk || {}, null, 2);
    } catch (err) { toast('Load failed: ' + err.message, 'bad'); }
  };
  $('#pkgReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  $('#pkgSave').addEventListener('click', async () => {
    let pk, cpk;
    try { pk = JSON.parse($('#pkgArea').value); cpk = JSON.parse($('#cpkgArea').value); }
    catch (err) { toast('Invalid JSON: ' + err.message, 'bad'); return; }
    if (!confirm('Save /packages and /call_packages?')) return;
    try {
      await Promise.all([put('packages', pk), put('call_packages', cpk)]);
      S.cache.packages = null;
      toast('Packages saved');
    } catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
  await load();
}

/* quick controls on dashboard */
async function loadQuickControls() {
  const host = $('#quickControls');
  if (!host) return;
  let ps;
  try { ps = (await get('portal_settings')) || {}; }
  catch (err) { host.innerHTML = `<span class="muted">Failed to load controls</span>`; return; }
  const QUICK = [
    ['maintenance', 'Maintenance mode'],
    ['free_trial.enabled', 'Free trial'],
    ['plan_pause.sms_paused', 'SMS service paused'],
    ['plan_pause.call_paused', 'Call service paused'],
    ['payment.auto_approve_enabled', 'Auto-approve deposits'],
    ['chat.allow_user_dm', 'User DM enabled'],
  ];
  host.innerHTML = QUICK.map(([p, l]) => `<label class="switch"><span>${esc(l)}</span><input type="checkbox" data-qp="${p}" ${getByPath(ps, p) ? 'checked' : ''}></label>`).join('');
  $$('#quickControls input[data-qp]').forEach((el) => {
    el.addEventListener('change', async () => {
      const path = el.dataset.qp;
      const top = path.split('.')[0];
      const payload = {};
      if (path.includes('.')) {
        payload[top] = JSON.parse(JSON.stringify(ps[top] || {}));
        setByPath(payload, path, el.checked);
      } else {
        payload[top] = el.checked;
      }
      try {
        await patch('portal_settings', payload);
        Object.assign(ps, payload);
        S.cache.portal = null;
        toast(`${el.closest('.switch').querySelector('span').textContent} ${el.checked ? 'ON' : 'OFF'}`);
      } catch (err) {
        el.checked = !el.checked;
        toast('Update failed: ' + err.message, 'bad');
      }
    });
  });
}

/* =====================================================================
   USERS
   ===================================================================== */
async function loadUsers(force = false) {
  if (S.cache.users && !force) return S.cache.users;
  S.cache.users = (await get('users')) || {};
  return S.cache.users;
}
function filteredUsers() {
  const arr = Object.entries(S.cache.users || {}).map(([uid, u]) => ({ uid, ...(u || {}) }));
  arr.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const q = S.userSearch.trim().toLowerCase();
  if (!q) return arr;
  return arr.filter(u => [u.uid, u.name, u.email, u.canonicalEmail, u.phone, u.username, u.referCode, u.statusTag]
    .some(v => String(v || '').toLowerCase().includes(q)));
}
async function renderUsers() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head">
      <h3>${Object.keys(S.cache.users || {}).length ? Object.keys(S.cache.users).length + ' users' : 'Users'}</h3>
      <div class="actions"><button class="btn ghost small" id="userReload">Reload</button></div>
    </div>
    <div class="toolbar">
      <input id="userSearch" class="inp" placeholder="Search name, email, phone, username or UID" value="${esc(S.userSearch)}">
      <span id="userCount" class="muted small"></span>
    </div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Balance</th><th>Status</th><th>Plan</th><th>SMS left</th><th>UID</th><th>Joined</th></tr></thead>
      <tbody id="usersBody"><tr><td colspan="9"><span class="loading">Loading users…</span></td></tr></tbody>
    </table></div></div>
    <div id="userPager" class="pager"></div>`;

  $('#userReload').addEventListener('click', async () => { await loadUsers(true); drawUsersTable(); toast('Users reloaded'); });
  $('#userSearch').addEventListener('input', (e) => { S.userSearch = e.target.value; S.userPage = 1; drawUsersTable(); });
  try {
    await loadUsers();
    drawUsersTable();
  } catch (err) {
    $('#usersBody').innerHTML = `<tr><td colspan="9" class="empty">Failed to load users: ${esc(err.message)}</td></tr>`;
  }
  $('#userPager').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-p]');
    if (!b) return;
    S.userPage += Number(b.dataset.p);
    drawUsersTable();
  });
  $('#usersBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-uid]');
    if (tr) openUserModal(tr.dataset.uid);
  });
}
function drawUsersTable() {
  const tbody = $('#usersBody');
  if (!tbody) return;
  const list = filteredUsers();
  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE_USERS));
  if (S.userPage > pages) S.userPage = pages;
  if (S.userPage < 1) S.userPage = 1;
  const start = (S.userPage - 1) * PAGE_SIZE_USERS;
  const rows = list.slice(start, start + PAGE_SIZE_USERS);
  $('#userCount').textContent = `${total} found`;
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty">No users match.</td></tr>`;
  } else {
    tbody.innerHTML = rows.map(u => {
      const s = planSummary(u);
      return `
      <tr data-uid="${esc(u.uid)}">
        <td><strong>${esc(u.name || '—')}</strong></td>
        <td class="ell">${esc(u.email || '—')}</td>
        <td>${esc(u.phone || '—')}</td>
        <td>${Number(u.balance || 0).toLocaleString()}</td>
        <td>${statusBadge(u.statusTag || 'ACTIVE')}</td>
        <td>${segmentBadge(s.segment)}<div class="muted small ell">${esc(s.mainName || '—')}</div></td>
        <td>${esc(String(s.sms))}</td>
        <td><code>${esc(String(u.uid).slice(0, 10))}…</code></td>
        <td>${esc(fmtDateOnly(u.createdAt))}</td>
      </tr>`;
    }).join('');
  }
  $('#userPager').innerHTML = total > PAGE_SIZE_USERS
    ? `<button class="btn ghost small" data-p="-1" ${S.userPage <= 1 ? 'disabled' : ''}>Prev</button><span>Page ${S.userPage} / ${pages}</span><button class="btn ghost small" data-p="1" ${S.userPage >= pages ? 'disabled' : ''}>Next</button>`
    : '';
}
async function openUserModal(uid) {
  let u;
  try { u = await get(`users/${seg(uid)}`); } catch (err) { toast('Failed to load user: ' + err.message, 'bad'); return; }
  if (!u) { toast('User not found', 'bad'); return; }
  const devCount = u.loggedInDevices ? Object.keys(u.loggedInDevices).length : 0;
  const ps = planSummary(u);
  const body = `
    <div class="meta-grid">
      <div><span>UID</span><code>${esc(uid)}</code></div>
      <div><span>Joined</span>${esc(fmtDate(u.createdAt))}</div>
      <div><span>Logged-in devices</span>${devCount}</div>
      <div><span>Refer code</span><code>${esc(u.referCode || '—')}</code></div>
      <div><span>Referred by</span><code>${esc(u.referredByCode || '—')}</code></div>
      <div><span>Session</span>${esc(u.activeSession ? `${u.activeSession.model || 'device'} · ${fmtDate(u.activeSession.loginAt)}` : '—')}</div>
      <div><span>Segment</span>${segmentBadge(ps.segment)}${ps.expired ? ' <span class="badge bad">EXPIRED</span>' : ''}</div>
      <div><span>Plan</span>${esc(ps.mainName || '—')}</div>
      <div><span>SMS left</span><strong>${esc(String(ps.sms))}</strong></div>
      <div><span>Time left</span>${esc(ps.isPaused ? 'PAUSED · ' : '')}${esc(daysLeftText(ps.expMs))}</div>
    </div>
    <div class="form-grid">
      <label class="field">Name<input id="uf_name" class="inp" value="${esc(u.name || '')}"></label>
      <label class="field">Username<input id="uf_username" class="inp" value="${esc(u.username || '')}"></label>
      <label class="field">Email<input id="uf_email" class="inp" value="${esc(u.email || '')}"></label>
      <label class="field">Phone<input id="uf_phone" class="inp" value="${esc(u.phone || '')}"></label>
      <label class="field">Balance<input id="uf_balance" class="inp" type="number" step="any" value="${esc(u.balance ?? 0)}"></label>
      <label class="field">Referral balance<input id="uf_referralBalance" class="inp" type="number" step="any" value="${esc(u.referralBalance ?? 0)}"></label>
      <label class="field">Status tag<input id="uf_statusTag" class="inp" value="${esc(u.statusTag || '')}"></label>
      <label class="field">Refer code<input id="uf_referCode" class="inp" value="${esc(u.referCode || '')}"></label>
      <label class="field">Expires at<input id="uf_expiresAt" class="inp" type="datetime-local" value="${esc(toLocalInput(u.expiresAt))}"></label>
      <label class="field">Bio<input id="uf_bio" class="inp" value="${esc(u.bio || '')}"></label>
    </div>`;
  const footer = `<button id="ufDelete" class="btn danger">Delete user</button><button id="ufPlan" class="btn">Edit plan</button><span class="spacer"></span><button class="btn ghost" data-close>Cancel</button><button id="ufSave" class="btn primary">Save changes</button>`;
  openModal({ title: u.name || u.email || 'User', body, footer, wide: true });

  $('#ufPlan').addEventListener('click', () => { closeModal(); openPlanModal(uid); });

  $('#ufSave').addEventListener('click', async () => {
    const data = {
      name: $('#uf_name').value.trim(),
      username: $('#uf_username').value.trim(),
      email: $('#uf_email').value.trim(),
      phone: $('#uf_phone').value.trim(),
      balance: Number($('#uf_balance').value || 0),
      referralBalance: Number($('#uf_referralBalance').value || 0),
      statusTag: $('#uf_statusTag').value.trim(),
      referCode: $('#uf_referCode').value.trim(),
      bio: $('#uf_bio').value.trim(),
      expiresAt: $('#uf_expiresAt').value ? new Date($('#uf_expiresAt').value).getTime() : 0,
    };
    if (!Number.isFinite(data.balance) || !Number.isFinite(data.referralBalance)) { toast('Balance must be a number', 'bad'); return; }
    try {
      await patch(`users/${seg(uid)}`, data);
      if (S.cache.users && S.cache.users[uid]) Object.assign(S.cache.users[uid], data);
      toast('User updated');
      closeModal();
      drawUsersTable();
    } catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
  $('#ufDelete').addEventListener('click', async () => {
    if (!confirm(`Delete user ${u.name || u.email || uid}? This removes /users/${uid} permanently.`)) return;
    try {
      await del(`users/${seg(uid)}`);
      if (S.cache.users) delete S.cache.users[uid];
      toast('User deleted');
      closeModal();
      drawUsersTable();
    } catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
  });
}

/* =====================================================================
   DEPOSITS
   ===================================================================== */
async function loadDeposits(force = false) {
  if (S.cache.deposits && !force) return S.cache.deposits;
  S.cache.deposits = (await get('deposit_requests')) || {};
  return S.cache.deposits;
}
async function renderDeposits() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head">
      <h3>Deposit requests</h3>
      <div class="actions"><button class="btn ghost small" id="depReload">Reload</button></div>
    </div>
    <div class="toolbar">
      <input id="depSearch" class="inp" placeholder="Search user, trxId, sender, request ID" value="${esc(S.depositSearch)}">
      <select id="depStatus" class="inp">
        ${['ALL', 'PENDING', 'APPROVED', 'REJECTED', 'FAILED'].map(s => `<option value="${s}" ${S.depositStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
      </select>
      <span id="depCount" class="muted small"></span>
    </div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Request ID</th><th>User</th><th>Amount</th><th>Method</th><th>Trx ID</th><th>Sender</th><th>Status</th><th>Created</th></tr></thead>
      <tbody id="depBody"><tr><td colspan="8"><span class="loading">Loading deposits…</span></td></tr></tbody>
    </table></div></div>`;
  $('#depReload').addEventListener('click', async () => { await loadDeposits(true); drawDepositsTable(); toast('Deposits reloaded'); });
  $('#depSearch').addEventListener('input', (e) => { S.depositSearch = e.target.value; drawDepositsTable(); });
  $('#depStatus').addEventListener('change', (e) => { S.depositStatus = e.target.value; drawDepositsTable(); });
  try { await loadDeposits(); drawDepositsTable(); }
  catch (err) { $('#depBody').innerHTML = `<tr><td colspan="8" class="empty">Failed to load: ${esc(err.message)}</td></tr>`; }
  $('#depBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (tr) openDepositModal(tr.dataset.key);
  });
}
function drawDepositsTable() {
  const tbody = $('#depBody');
  if (!tbody || !S.cache.deposits) return;
  const q = S.depositSearch.trim().toLowerCase();
  const rows = Object.entries(S.cache.deposits).map(([key, d]) => ({ key, ...(d || {}) }))
    .filter(d => {
      if (S.depositStatus !== 'ALL' && String(d.status || '').toUpperCase() !== S.depositStatus) return false;
      if (!q) return true;
      return [d.key, d.requestId, d.userName, d.userEmail, d.userId, d.trxId, d.senderPhone, d.method]
        .some(v => String(v || '').toLowerCase().includes(q));
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  $('#depCount').textContent = `${rows.length} shown`;
  if (!rows.length) { tbody.innerHTML = `<tr><td colspan="8" class="empty">No deposit requests match.</td></tr>`; return; }
  tbody.innerHTML = rows.map(d => `
    <tr data-key="${esc(d.key)}">
      <td><code>${esc(d.requestId || d.key)}</code></td>
      <td><strong>${esc(d.userName || '—')}</strong><div class="muted small">${esc(d.userEmail || '')}</div></td>
      <td>${Number(d.amount || 0).toLocaleString()}</td>
      <td>${esc(d.method || '—')}</td>
      <td><code>${esc(d.trxId || '—')}</code></td>
      <td>${esc(d.senderPhone || '—')}</td>
      <td>${statusBadge(d.status)}</td>
      <td>${esc(fmtDate(d.createdAt))}</td>
    </tr>`).join('');
}
async function openDepositModal(key) {
  const d = S.cache.deposits ? S.cache.deposits[key] : null;
  if (!d) { toast('Deposit not found', 'bad'); return; }
  const body = `
    <div class="meta-grid">
      <div><span>Request ID</span><code>${esc(d.requestId || key)}</code></div>
      <div><span>Created</span>${esc(fmtDate(d.createdAt))}</div>
      <div><span>User ID</span><code>${esc(d.userId || '—')}</code></div>
      <div><span>Auto approved</span>${d.autoApproved ? 'yes' : 'no'}</div>
      <div><span>Approved by</span>${esc(d.approvedBy || '—')}</div>
      <div><span>Approved at</span>${esc(fmtDate(d.approvedAt))}</div>
    </div>
    <div class="form-grid">
      <label class="field">Status
        <select id="df_status" class="inp">
          ${['PENDING', 'APPROVED', 'REJECTED', 'FAILED'].map(s => `<option value="${s}" ${String(d.status || '').toUpperCase() === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </label>
      <label class="field">Amount<input id="df_amount" class="inp" type="number" step="any" value="${esc(d.amount ?? 0)}"></label>
      <label class="field">Transaction ID<input id="df_trxId" class="inp" value="${esc(d.trxId || '')}"></label>
      <label class="field">Sender phone<input id="df_senderPhone" class="inp" value="${esc(d.senderPhone || '')}"></label>
      <label class="field">Method<input id="df_method" class="inp" value="${esc(d.method || '')}"></label>
      <label class="field">Receiver number<input id="df_receiverNumber" class="inp" value="${esc(d.receiverNumber || '')}"></label>
      <label class="field">User name<input id="df_userName" class="inp" value="${esc(d.userName || '')}"></label>
      <label class="field">Package<input id="df_packageName" class="inp" value="${esc(d.packageName || '')}"></label>
    </div>`;
  const footer = `
    <button id="dfDelete" class="btn danger">Delete</button>
    <button id="dfReject" class="btn">Reject</button>
    <span class="spacer"></span>
    <button id="dfSave" class="btn ghost">Save</button>
    <button id="dfApprove" class="btn ok">Approve</button>
    <button id="dfCredit" class="btn primary">Approve + Credit</button>`;
  openModal({ title: 'Deposit request', body, footer, wide: true });

  const formData = () => ({
    status: $('#df_status').value,
    amount: Number($('#df_amount').value || 0),
    trxId: $('#df_trxId').value.trim(),
    senderPhone: $('#df_senderPhone').value.trim(),
    method: $('#df_method').value.trim(),
    receiverNumber: $('#df_receiverNumber').value.trim(),
    userName: $('#df_userName').value.trim(),
    packageName: $('#df_packageName').value.trim(),
  });
  const finish = async (msg) => {
    toast(msg);
    closeModal();
    await loadDeposits(true);
    drawDepositsTable();
  };
  $('#dfSave').addEventListener('click', async () => {
    try { await patch(`deposit_requests/${seg(key)}`, formData()); await finish('Deposit updated'); }
    catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
  $('#dfApprove').addEventListener('click', async () => {
    try {
      await patch(`deposit_requests/${seg(key)}`, { status: 'APPROVED', approvedBy: S.uid, approvedAt: Date.now() });
      await finish('Deposit approved');
    } catch (err) { toast('Approve failed: ' + err.message, 'bad'); }
  });
  $('#dfReject').addEventListener('click', async () => {
    try {
      await patch(`deposit_requests/${seg(key)}`, { status: 'REJECTED', rejectedBy: S.uid, rejectedAt: Date.now() });
      await finish('Deposit rejected');
    } catch (err) { toast('Reject failed: ' + err.message, 'bad'); }
  });
  $('#dfCredit').addEventListener('click', async () => {
    const amount = Number($('#df_amount').value || d.amount || 0);
    if (!d.userId) { toast('Missing userId on this deposit', 'bad'); return; }
    if (!confirm(`Approve and credit ${amount} to ${d.userName || d.userId}?\n\nThis updates the deposit, the user's balance, and adds a wallet transaction.`)) return;
    try {
      const u = await get(`users/${seg(d.userId)}`);
      if (!u) throw new Error('User not found in /users');
      const bal = Number(u.balance || 0);
      const now = Date.now();
      const fd = formData();
      await patch(`deposit_requests/${seg(key)}`, { ...fd, status: 'APPROVED', approvedBy: S.uid, approvedAt: now });
      await patch(`users/${seg(d.userId)}`, { balance: bal + amount });
      await put(`transactions/${seg(d.userId)}/${seg(key)}`, {
        amount,
        dateStr: new Date(now).toLocaleDateString('en-GB'),
        id: key,
        status: 'COMPLETED',
        timestamp: now,
        type: `Deposit (${fd.method || 'Manual'}) #${fd.trxId || key}`,
      });
      if (S.cache.users && S.cache.users[d.userId]) S.cache.users[d.userId].balance = bal + amount;
      await finish(`Approved · ${amount} credited to ${u.name || d.userName || 'user'}`);
    } catch (err) { toast('Credit failed: ' + err.message, 'bad'); }
  });
  $('#dfDelete').addEventListener('click', async () => {
    if (!confirm(`Delete deposit request ${key}?`)) return;
    try { await del(`deposit_requests/${seg(key)}`); await finish('Deposit deleted'); }
    catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
  });
}

/* =====================================================================
   TRANSACTIONS
   ===================================================================== */
async function loadTransactions(force = false) {
  if (S.cache.transactions && !force) return S.cache.transactions;
  S.cache.transactions = (await get('transactions')) || {};
  return S.cache.transactions;
}
function txCategory(type) {
  const t = String(type || '').toLowerCase();
  if (t.includes('deposit')) return 'Deposit';
  if (t.includes('withdraw') || t.includes('refwd') || t.includes('wd')) return 'Withdraw';
  if (t.includes('call')) return 'Call';
  if (t.includes('refer')) return 'Referral';
  if (t.includes('sms') || t.includes('bulk')) return 'SMS';
  return 'Other';
}
async function renderTransactions() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head">
      <h3>Transactions</h3>
      <div class="actions"><button class="btn ghost small" id="txReload">Reload</button></div>
    </div>
    <div class="toolbar">
      <input id="txSearch" class="inp" placeholder="Search user, type, status, ID" value="${esc(S.txSearch)}">
      <select id="txType" class="inp">
        ${['ALL', 'Deposit', 'Withdraw', 'Call', 'Referral', 'SMS', 'Other'].map(s => `<option value="${s}" ${S.txType === s ? 'selected' : ''}>${s}</option>`).join('')}
      </select>
      <span id="txCount" class="muted small"></span>
    </div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Date</th><th>User</th><th>Type</th><th>Amount</th><th>Status</th><th>ID</th></tr></thead>
      <tbody id="txBody"><tr><td colspan="6"><span class="loading">Loading transactions…</span></td></tr></tbody>
    </table></div></div>`;
  $('#txReload').addEventListener('click', async () => { await Promise.all([loadTransactions(true), loadUsers()]); drawTxTable(); toast('Transactions reloaded'); });
  $('#txSearch').addEventListener('input', (e) => { S.txSearch = e.target.value; drawTxTable(); });
  $('#txType').addEventListener('change', (e) => { S.txType = e.target.value; drawTxTable(); });
  try {
    await Promise.all([loadTransactions(), loadUsers().catch(() => ({}))]);
    drawTxTable();
  } catch (err) { $('#txBody').innerHTML = `<tr><td colspan="6" class="empty">Failed to load: ${esc(err.message)}</td></tr>`; }
  $('#txBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-tx]');
    if (tr) openTxModal(tr.dataset.uid, tr.dataset.tx);
  });
}
function flatTx() {
  const rows = [];
  for (const [uid, map] of Object.entries(S.cache.transactions || {})) {
    if (!map || typeof map !== 'object') continue;
    for (const [k, tx] of Object.entries(map)) {
      if (!tx || typeof tx !== 'object') continue;
      rows.push({ uid, key: k, ...tx });
    }
  }
  rows.sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
  return rows;
}
function drawTxTable() {
  const tbody = $('#txBody');
  if (!tbody || !S.cache.transactions) return;
  const q = S.txSearch.trim().toLowerCase();
  const users = S.cache.users || {};
  const all = flatTx();
  const rows = all.filter(r => {
    if (S.txType !== 'ALL' && txCategory(r.type) !== S.txType) return false;
    if (!q) return true;
    const u = users[r.uid] || {};
    return [r.uid, r.key, r.id, r.type, r.status, r.dateStr, u.name, u.email]
      .some(v => String(v || '').toLowerCase().includes(q));
  });
  $('#txCount').textContent = `${rows.length} of ${all.length}`;
  const limit = 250;
  const shown = rows.slice(0, limit);
  if (!shown.length) { tbody.innerHTML = `<tr><td colspan="6" class="empty">No transactions match.</td></tr>`; return; }
  tbody.innerHTML = shown.map(tx => {
    const u = users[tx.uid] || {};
    return `<tr data-uid="${esc(tx.uid)}" data-tx="${esc(tx.key)}">
      <td>${esc(fmtDate(tx.timestamp))}</td>
      <td><strong>${esc(u.name || tx.uid.slice(0, 10))}</strong><div class="muted small">${esc(u.email || '')}</div></td>
      <td class="ell">${esc(tx.type || '—')}</td>
      <td>${esc(String(tx.amount ?? '—'))}</td>
      <td>${statusBadge(tx.status)}</td>
      <td><code>${esc(tx.id || tx.key)}</code></td>
    </tr>`;
  }).join('') + (rows.length > limit ? `<tr><td colspan="6" class="empty">Showing first ${limit} of ${rows.length}. Narrow the search to see more.</td></tr>` : '');
}
async function openTxModal(uid, key) {
  const map = S.cache.transactions[uid] || {};
  const tx = map[key];
  if (!tx) return;
  const path = `transactions/${uid}/${key}`;
  openJsonModal('Transaction · ' + key, tx, {
    path,
    onSave: async (data) => { await put(path, data); S.cache.transactions[uid][key] = data; },
    onDelete: async () => { await del(path); delete S.cache.transactions[uid][key]; },
    after: drawTxTable,
  });
}

/* =====================================================================
   DEVICES
   ===================================================================== */
async function loadDevices(force = false) {
  if (S.cache.devices && !force) return S.cache.devices;
  S.cache.devices = (await get('devices')) || {};
  return S.cache.devices;
}
async function renderDevices() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head">
      <h3>Devices</h3>
      <div class="actions"><button class="btn ghost small" id="devReload">Reload</button></div>
    </div>
    <div class="toolbar">
      <input id="devSearch" class="inp" placeholder="Search device ID, brand, model, version" value="${esc(S.deviceSearch)}">
      <span id="devCount" class="muted small"></span>
    </div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Device ID</th><th>Brand / Model</th><th>Android</th><th>App</th><th>Kicked</th><th>Last active</th><th>First seen</th></tr></thead>
      <tbody id="devBody"><tr><td colspan="7"><span class="loading">Loading devices…</span></td></tr></tbody>
    </table></div></div>
    <div id="devPager" class="pager"></div>`;
  $('#devReload').addEventListener('click', async () => { await loadDevices(true); drawDevicesTable(); toast('Devices reloaded'); });
  $('#devSearch').addEventListener('input', (e) => { S.deviceSearch = e.target.value; S.devicePage = 1; drawDevicesTable(); });
  try { await loadDevices(); drawDevicesTable(); }
  catch (err) { $('#devBody').innerHTML = `<tr><td colspan="7" class="empty">Failed to load: ${esc(err.message)}</td></tr>`; }
  $('#devPager').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-p]');
    if (!b) return;
    S.devicePage += Number(b.dataset.p);
    drawDevicesTable();
  });
  $('#devBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (tr) openDeviceModal(tr.dataset.key);
  });
}
function filteredDevices() {
  const arr = Object.entries(S.cache.devices || {}).map(([key, d]) => ({ key, ...(d || {}) }));
  arr.sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0));
  const q = S.deviceSearch.trim().toLowerCase();
  if (!q) return arr;
  return arr.filter(d => [d.key, d.deviceId, d.brand, d.model, d.androidVersion, d.appVersion, d.drmId]
    .some(v => String(v || '').toLowerCase().includes(q)));
}
function drawDevicesTable() {
  const tbody = $('#devBody');
  if (!tbody) return;
  const all = filteredDevices();
  const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE_DEVICES));
  if (S.devicePage > pages) S.devicePage = pages;
  if (S.devicePage < 1) S.devicePage = 1;
  const start = (S.devicePage - 1) * PAGE_SIZE_DEVICES;
  const rows = all.slice(start, start + PAGE_SIZE_DEVICES);
  $('#devCount').textContent = `${all.length} found`;
  if (!rows.length) { tbody.innerHTML = `<tr><td colspan="7" class="empty">No devices match.</td></tr>`; }
  else {
    tbody.innerHTML = rows.map(d => `
      <tr data-key="${esc(d.key)}">
        <td><code>${esc(d.deviceId || d.key)}</code></td>
        <td>${esc([d.brand, d.model].filter(Boolean).join(' ') || '—')}</td>
        <td>${esc(d.androidVersion || '—')}</td>
        <td>${esc(d.appVersion || '—')}</td>
        <td>${d.kicked ? '<span class="badge bad">YES</span>' : '<span class="badge ok">NO</span>'}</td>
        <td>${esc(fmtDate(d.lastActiveAt))}</td>
        <td>${esc(fmtDate(d.firstInstalledAt))}</td>
      </tr>`).join('');
  }
  $('#devPager').innerHTML = all.length > PAGE_SIZE_DEVICES
    ? `<button class="btn ghost small" data-p="-1" ${S.devicePage <= 1 ? 'disabled' : ''}>Prev</button><span>Page ${S.devicePage} / ${pages}</span><button class="btn ghost small" data-p="1" ${S.devicePage >= pages ? 'disabled' : ''}>Next</button>`
    : '';
}
async function openDeviceModal(key) {
  const d = S.cache.devices ? S.cache.devices[key] : null;
  if (!d) return;
  const path = `devices/${key}`;
  openJsonModal('Device · ' + key, d, {
    path,
    onSave: async (data) => { await put(path, data); S.cache.devices[key] = data; },
    onDelete: async () => { await del(path); delete S.cache.devices[key]; },
    after: drawDevicesTable,
  });
}

/* =====================================================================
   ANNOUNCEMENTS
   ===================================================================== */
async function renderAnnouncements() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head">
      <h3>Announcements</h3>
      <div class="actions">
        <button class="btn ghost small" id="annReload">Reload</button>
        <button class="btn primary small" id="annNew">+ New announcement</button>
      </div>
    </div>
    <div class="toolbar"><input id="annFilter" class="inp" placeholder="Filter by key" value="${esc(S.announceFilter)}"><span id="annCount" class="muted small"></span></div>
    <div class="panel"><div id="annList" class="key-list"><span class="loading">Loading…</span></div></div>`;
  let keys = [];
  const load = async () => {
    try {
      const sh = await getShallow('announcements') || {};
      keys = Object.keys(sh).sort().reverse();
      drawAnnList();
    } catch (err) { $('#annList').innerHTML = `<div class="empty">Failed to load: ${esc(err.message)}</div>`; }
  };
  const drawAnnList = () => {
    const q = S.announceFilter.trim().toLowerCase();
    const shown = q ? keys.filter(k => k.toLowerCase().includes(q)) : keys;
    $('#annCount').textContent = `${shown.length} announcements`;
    if (!shown.length) { $('#annList').innerHTML = `<div class="empty">No announcements.</div>`; return; }
    $('#annList').innerHTML = shown.slice(0, 300).map(k => `<button class="key-row" data-key="${esc(k)}"><span>${esc(k)}</span><span class="arrow">open →</span></button>`).join('');
  };
  $('#annReload').addEventListener('click', load);
  $('#annFilter').addEventListener('input', (e) => { S.announceFilter = e.target.value; drawAnnList(); });
  $('#annNew').addEventListener('click', () => openAnnouncementModal(null, load));
  $('#annList').addEventListener('click', (e) => {
    const b = e.target.closest('.key-row');
    if (b) openAnnouncementModal(b.dataset.key, load);
  });
  await load();
}
async function openAnnouncementModal(key, after) {
  let a = { title: '', message: '', type: 'PUSH' };
  let imageData = '';
  if (key) {
    try { a = (await get(`announcements/${seg(key)}`)) || a; }
    catch (err) { toast('Failed to load: ' + err.message, 'bad'); return; }
    imageData = a.imageData || '';
  }
  const isNew = !key;
  const body = `
    <div class="path">${esc(isNew ? 'announcements / new' : `announcements/${key}`)}</div>
    <div class="form-grid">
      <label class="field full">Title<input id="an_title" class="inp" value="${esc(a.title || '')}"></label>
      <label class="field full">Message<textarea id="an_message" class="inp" rows="3">${esc(a.message || '')}</textarea></label>
      <label class="field">Type
        <select id="an_type" class="inp">
          ${['PUSH', 'ALERT', 'INFO', 'WARNING'].map(t => `<option value="${t}" ${String(a.type || 'PUSH').toUpperCase() === t ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
      </label>
      <label class="field">Image (optional)
        <input id="an_file" class="inp" type="file" accept="image/*">
      </label>
    </div>
    <div id="an_imgWrap" style="margin-top:10px">
      ${imageData ? `<div class="muted small">Current image: ${(imageData.length / 1024).toFixed(0)} KB</div><img class="preview-img" src="${esc(imageData)}" alt="announcement image">` : ''}
      ${imageData ? `<label class="check-row" style="margin-top:8px"><input type="checkbox" id="an_removeImg"> Remove current image</label>` : ''}
    </div>`;
  const footer = `${key ? '<button id="anDelete" class="btn danger">Delete</button><span class="spacer"></span>' : '<span class="spacer"></span>'}<button class="btn ghost" data-close>Cancel</button><button id="anSave" class="btn primary">${isNew ? 'Publish' : 'Save'}</button>`;
  openModal({ title: isNew ? 'New announcement' : 'Announcement', body, footer, wide: true });

  let newImage = null; // dataURL from upload
  let removeImage = false;
  $('#an_file').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (f.size > 1.5 * 1024 * 1024) { toast('Image is larger than 1.5 MB — pick a smaller one', 'bad'); e.target.value = ''; return; }
    const rd = new FileReader();
    rd.onload = () => {
      newImage = String(rd.result || '');
      removeImage = false;
      $('#an_imgWrap').innerHTML = `<div class="muted small">New image selected: ${(newImage.length / 1024).toFixed(0)} KB</div><img class="preview-img" src="${esc(newImage)}" alt="preview">`;
    };
    rd.readAsDataURL(f);
  });
  const removeBox = $('#an_removeImg');
  if (removeBox) removeBox.addEventListener('change', (e) => { removeImage = e.target.checked; });

  $('#anSave').addEventListener('click', async () => {
    const title = $('#an_title').value.trim();
    const message = $('#an_message').value.trim();
    if (!title && !message) { toast('Title or message required', 'bad'); return; }
    const now = Date.now();
    const id = key || ('NOTIF_' + now.toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase());
    const out = { ...(a || {}) };
    out.id = out.id || id;
    out.title = title;
    out.message = message;
    out.type = $('#an_type').value;
    if (isNew) { out.timestamp = now; out.dateStr = new Date(now).toLocaleDateString('en-GB'); }
    if (newImage) out.imageData = newImage;
    if (removeImage) delete out.imageData;
    if (!out.timestamp) out.timestamp = now;
    try {
      await put(`announcements/${seg(id)}`, out);
      toast(isNew ? 'Announcement published' : 'Announcement saved');
      closeModal();
      if (after) after();
    } catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
  if (key) {
    $('#anDelete').addEventListener('click', async () => {
      if (!confirm(`Delete announcement ${key}?`)) return;
      try { await del(`announcements/${seg(key)}`); toast('Announcement deleted'); closeModal(); if (after) after(); }
      catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
    });
  }
}

/* =====================================================================
   BLACKLIST
   ===================================================================== */
async function renderBlacklist() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head">
      <h3>Blacklisted numbers</h3>
      <div class="actions"><button class="btn ghost small" id="blReload">Reload</button></div>
    </div>
    <div class="panel panel-pad" style="margin-bottom:14px">
      <div class="toolbar" style="margin-bottom:0">
        <input id="blPhone" class="inp" placeholder="Phone number (e.g. 01712345678)">
        <input id="blNote" class="inp" placeholder="Note (optional)">
        <button id="blAdd" class="btn primary">Add to blacklist</button>
      </div>
    </div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Phone</th><th>Note</th><th>Date</th><th>Added</th><th></th></tr></thead>
      <tbody id="blBody"><tr><td colspan="5"><span class="loading">Loading…</span></td></tr></tbody>
    </table></div></div>`;
  let data = {};
  const load = async () => {
    try { data = (await get('blacklisted_numbers')) || {}; draw(); }
    catch (err) { $('#blBody').innerHTML = `<tr><td colspan="5" class="empty">Failed to load: ${esc(err.message)}</td></tr>`; }
  };
  const draw = () => {
    const rows = Object.entries(data).map(([phone, d]) => ({ phone, ...(d || {}) })).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    if (!rows.length) { $('#blBody').innerHTML = `<tr><td colspan="5" class="empty">Blacklist is empty.</td></tr>`; return; }
    $('#blBody').innerHTML = rows.map(r => `
      <tr>
        <td><code>${esc(r.phone || r.key)}</code></td>
        <td>${esc(r.note || '—')}</td>
        <td>${esc(r.dateStr || '—')}</td>
        <td>${esc(fmtDate(r.timestamp))}</td>
        <td><button class="btn danger small" data-del="${esc(r.phone)}">Remove</button></td>
      </tr>`).join('');
    $$('#blBody [data-del]').forEach(b => b.addEventListener('click', async () => {
      const phone = b.dataset.del;
      if (!confirm(`Remove ${phone} from blacklist?`)) return;
      try { await del(`blacklisted_numbers/${seg(phone)}`); delete data[phone]; toast('Removed'); draw(); }
      catch (err) { toast('Failed: ' + err.message, 'bad'); }
    }));
  };
  $('#blReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  $('#blAdd').addEventListener('click', async () => {
    const phone = $('#blPhone').value.trim();
    const note = $('#blNote').value.trim() || 'Banned by admin';
    if (!phone) { toast('Phone number required', 'bad'); return; }
    try {
      const item = { phone, note, dateStr: new Date().toLocaleDateString('en-GB'), timestamp: Date.now() };
      await put(`blacklisted_numbers/${seg(phone)}`, item);
      data[phone] = item;
      $('#blPhone').value = ''; $('#blNote').value = '';
      toast('Added to blacklist');
      draw();
    } catch (err) { toast('Add failed: ' + err.message, 'bad'); }
  });
  await load();
}

/* =====================================================================
   PORTAL SETTINGS — grouped control center
   ===================================================================== */
const SETTINGS_SCHEMA = [
  {
    id: 'general', label: 'General', fields: [
      { p: 'app_language', l: 'App language', t: 'select', opts: ['bn', 'en'] },
      { p: 'branding.app_title', l: 'App title' },
      { p: 'branding.app_tagline', l: 'App tagline' },
      { p: 'branding.footer_credit', l: 'Footer credit' },
      { p: 'branding.admin_name', l: 'Admin name' },
      { p: 'maintenance', l: 'Maintenance mode', t: 'bool' },
      { p: 'controls.maintenance_message', l: 'Maintenance message', full: true },
      { p: 'controls.app_notice', l: 'App notice (home banner)', full: true },
      { p: 'app_update.enabled', l: 'App update enabled', t: 'bool' },
      { p: 'app_update.force_lock', l: 'Force lock (force update)', t: 'bool' },
      { p: 'app_update.auto_download', l: 'Auto download update', t: 'bool' },
      { p: 'app_update.version', l: 'Latest version name' },
      { p: 'app_update.version_code', l: 'Latest version code', t: 'num', step: '1' },
      { p: 'app_update.apk_version_code', l: 'APK version code', t: 'num', step: '1' },
      { p: 'app_update.package_name', l: 'Package name' },
      { p: 'app_update.release_id', l: 'Release ID' },
      { p: 'app_update.download_url', l: 'Download URL', full: true },
      { p: 'device_stats.total_downloaded', l: 'Total downloaded (counter)', t: 'num', step: '1' },
      { p: 'app_update.changelog', l: 'Changelog', t: 'area', full: true, rows: 3 },
    ]
  },
  {
    id: 'toggles', label: 'Toggles & Buttons', fields: [
      { p: 'controls.tab_packages', l: 'Show Packages tab', t: 'bool' },
      { p: 'controls.tab_wallet', l: 'Show Wallet tab', t: 'bool' },
      { p: 'controls.tab_call', l: 'Show Call tab', t: 'bool' },
      { p: 'controls.tab_bulk_sms', l: 'Show Bulk SMS tab', t: 'bool' },
      { p: 'controls.tab_chat', l: 'Show Chat tab', t: 'bool' },
      { p: 'controls.tab_history', l: 'Show History tab', t: 'bool' },
      { p: 'controls.tab_refer', l: 'Show Refer tab', t: 'bool' },
      { p: 'controls.tab_leaderboard', l: 'Show Leaderboard tab', t: 'bool' },
      { p: 'controls.tab_notifications', l: 'Show Notifications tab', t: 'bool' },
      { p: 'controls.buy_package_btn', l: 'Buy package button', t: 'bool' },
      { p: 'controls.deposit_btn', l: 'Deposit button', t: 'bool' },
      { p: 'controls.send_sms_btn', l: 'Send SMS button', t: 'bool' },
      { p: 'controls.send_call_btn', l: 'Send Call button', t: 'bool' },
      { p: 'controls.send_bulk_sms_btn', l: 'Send Bulk SMS button', t: 'bool' },
      { p: 'controls.paste_btn', l: 'Paste button', t: 'bool' },
      { p: 'controls.single_device_lock', l: 'Single device lock', t: 'bool' },
      { p: 'controls.screenshot_block', l: 'Block screenshots', t: 'bool' },
      { p: 'controls.balance_transfer_enabled', l: 'Balance transfer enabled', t: 'bool' },
      { p: 'controls.order_cooldown_sec', l: 'Order cooldown (sec)', t: 'num', step: '1' },
      { p: 'controls.transfer_fee_pct', l: 'Transfer fee (%)', t: 'num' },
      { p: 'controls.transfer_min_amount', l: 'Min transfer amount', t: 'num' },
      { p: 'controls.order_confirm_btn_text', l: 'Order confirm button text' },
      { p: 'controls.order_confirm_btn_color', l: 'Order confirm button color', t: 'color' },
    ]
  },
  {
    id: 'services', label: 'Services', fields: [
      { p: 'bulk_sms_service.enabled', l: 'Bulk SMS service enabled', t: 'bool' },
      { p: 'bulk_sms_service.allow_buy', l: 'Bulk SMS allow buy', t: 'bool' },
      { p: 'bulk_sms_service.require_package', l: 'Bulk SMS require package', t: 'bool' },
      { p: 'bulk_sms_service.auto_send_enabled', l: 'Bulk SMS auto send', t: 'bool' },
      { p: 'bulk_sms_service.allow_auto_sim_fallback', l: 'Bulk SMS auto SIM fallback', t: 'bool' },
      { p: 'bulk_sms_service.price_per_sms', l: 'Bulk SMS price per SMS', t: 'num', step: '0.01' },
      { p: 'bulk_sms_service.max_recipients_per_req', l: 'Max recipients / request', t: 'num', step: '1' },
      { p: 'bulk_sms_service.max_chars', l: 'Max characters', t: 'num', step: '1' },
      { p: 'bulk_sms_service.cooldown_sec', l: 'Bulk SMS cooldown (sec)', t: 'num', step: '1' },
      { p: 'bulk_sms_service.gap_between_sms_sec', l: 'Gap between SMS (sec)', t: 'num' },
      { p: 'bulk_sms_service.nav_label', l: 'Bulk nav label' },
      { p: 'bulk_sms_service.message_label', l: 'Message field label' },
      { p: 'bulk_sms_service.submit_btn_text', l: 'Bulk submit button text' },
      { p: 'bulk_sms_service.submit_btn_color', l: 'Bulk submit button color', t: 'color' },
      { p: 'bulk_sms_service.notice_text', l: 'Bulk notice text', full: true },
      { p: 'bulk_sms_service.packages_title', l: 'Bulk packages title' },
      { p: 'bulk_sms_service.packages_subtitle', l: 'Bulk packages subtitle' },
      { p: 'bulk_sms_service.section_title', l: 'Bulk section title' },
      { p: 'bulk_sms_service.section_subtitle', l: 'Bulk section subtitle' },
      { p: 'call_service.enabled', l: 'Call service enabled', t: 'bool' },
      { p: 'call_service.allow_buy', l: 'Call allow buy', t: 'bool' },
      { p: 'call_service.require_package', l: 'Call require package', t: 'bool' },
      { p: 'call_service.auto_reject_callbacks', l: 'Auto reject callbacks', t: 'bool' },
      { p: 'call_service.defer_during_media', l: 'Defer during media', t: 'bool' },
      { p: 'call_service.silence_call_running_sound', l: 'Silence call running sound', t: 'bool' },
      { p: 'call_service.silence_incoming_rings', l: 'Silence incoming rings', t: 'bool' },
      { p: 'call_service.silence_incoming_rings_v3', l: 'Silence incoming rings v3', t: 'bool' },
      { p: 'call_service.silent_admin_notifications', l: 'Silent admin notifications', t: 'bool' },
      { p: 'call_service.max_calls_per_request', l: 'Max calls / request', t: 'num', step: '1' },
      { p: 'call_service.cooldown_sec', l: 'Call cooldown (sec)', t: 'num', step: '1' },
      { p: 'call_service.gap_between_calls_sec', l: 'Gap between calls (sec)', t: 'num' },
      { p: 'call_service.ring_duration_sec', l: 'Ring duration (sec)', t: 'num' },
      { p: 'call_service.nav_label', l: 'Call nav label' },
      { p: 'call_service.input_label', l: 'Call input label' },
      { p: 'call_service.notice_text', l: 'Call notice text' },
      { p: 'call_service.packages_title', l: 'Call packages title' },
      { p: 'call_service.packages_subtitle', l: 'Call packages subtitle' },
      { p: 'call_service.section_title', l: 'Call section title' },
      { p: 'call_service.section_subtitle', l: 'Call section subtitle' },
      { p: 'call_service.submit_btn_text', l: 'Call submit button text' },
      { p: 'call_service.submit_btn_color', l: 'Call submit button color', t: 'color' },
      { p: 'night_mode.enabled', l: 'Night mode enabled', t: 'bool' },
      { p: 'night_mode.require_plan', l: 'Night mode require plan', t: 'bool' },
      { p: 'night_mode.billing_mode', l: 'Night mode billing', t: 'select', opts: ['free', 'paid'] },
      { p: 'night_mode.price_per_cycle', l: 'Night price per cycle', t: 'num' },
      { p: 'night_mode.interval_sec', l: 'Night interval (sec)', t: 'num', step: '1' },
      { p: 'night_mode.title', l: 'Night mode title' },
      { p: 'night_mode.subtitle', l: 'Night mode subtitle' },
    ]
  },
  {
    id: 'payments', label: 'Payments', fields: [
      { p: 'payment.auto_approve_enabled', l: 'Auto approve deposits', t: 'bool' },
      { p: 'payment.auto_approve_strict_sender', l: 'Strict sender match for auto approve', t: 'bool' },
      { p: 'payment.bkash_enabled', l: 'bKash enabled', t: 'bool' },
      { p: 'payment.nagad_enabled', l: 'Nagad enabled', t: 'bool' },
      { p: 'payment.rocket_enabled', l: 'Rocket enabled', t: 'bool' },
      { p: 'payment.bkash_number', l: 'bKash number' },
      { p: 'payment.bkash_type', l: 'bKash account type' },
      { p: 'payment.nagad_number', l: 'Nagad number' },
      { p: 'payment.nagad_type', l: 'Nagad account type' },
      { p: 'payment.rocket_number', l: 'Rocket number' },
      { p: 'payment.rocket_type', l: 'Rocket account type' },
      { p: 'payment.min_deposit', l: 'Minimum deposit', t: 'num', step: '1' },
      { p: 'payment.instructions', l: 'Payment instructions', t: 'area', full: true, rows: 3 },
    ]
  },
  {
    id: 'plans', label: 'Plans & Referral', fields: [
      { p: 'free_trial.enabled', l: 'Free trial enabled', t: 'bool' },
      { p: 'free_trial.gate_paid_until_free_done', l: 'Gate paid until free trial done', t: 'bool' },
      { p: 'free_trial.override_pkg_limit', l: 'Override package limit in trial', t: 'bool' },
      { p: 'free_trial.auto_resume_paid_after_trial', l: 'Auto resume paid after trial', t: 'bool' },
      { p: 'free_trial.max_claims', l: 'Max free trial claims', t: 'num', step: '1' },
      { p: 'free_trial.trial_round', l: 'Trial round', t: 'num', step: '1' },
      { p: 'free_trial.notice_text', l: 'Free trial notice', full: true },
      { p: 'plan_pause.active', l: 'Pause all plans (master)', t: 'bool' },
      { p: 'plan_pause.sms_paused', l: 'Pause SMS plans', t: 'bool' },
      { p: 'plan_pause.call_paused', l: 'Pause call plans', t: 'bool' },
      { p: 'plan_pause.bulk_paused', l: 'Pause bulk SMS plans', t: 'bool' },
      { p: 'plan_pause.pause_include_free', l: 'Pause includes free users', t: 'bool' },
      { p: 'plan_pause.reason', l: 'Pause reason', full: true },
      { p: 'referral.enabled', l: 'Referral enabled', t: 'bool' },
      { p: 'referral.require_refer_code', l: 'Require refer code at signup', t: 'bool' },
      { p: 'referral.referrer_bonus', l: 'Referrer bonus', t: 'num' },
      { p: 'referral.referee_bonus', l: 'Referee bonus', t: 'num' },
      { p: 'referral.deposit_commission_pct', l: 'Deposit commission (%)', t: 'num' },
      { p: 'referral.min_withdraw_amount', l: 'Min referral withdraw', t: 'num' },
      { p: 'referral.trigger_on', l: 'Referral trigger', t: 'select', opts: ['FIRST_DEPOSIT', 'FIRST_ORDER', 'SIGNUP'] },
      { p: 'registration_limits.allow_multiple_per_device', l: 'Allow multiple accounts per device', t: 'bool' },
    ]
  },
  {
    id: 'appearance', label: 'Appearance & Popup', fields: [
      { p: 'theme.preset', l: 'Theme preset', t: 'select', opts: ['violet', 'indigo', 'blue', 'emerald', 'teal', 'rose', 'red', 'orange', 'amber'] },
      { p: 'theme.primary', l: 'Primary color', t: 'color' },
      { p: 'theme.primary_hover', l: 'Primary hover color', t: 'color' },
      { p: 'theme.secondary', l: 'Secondary color', t: 'color' },
      { p: 'ui_labels.tab_call', l: 'Call tab label' },
      { p: 'ui_labels.qa_call', l: 'Call quick action label' },
      { p: 'ui_labels.btn_call_submit', l: 'Call submit label' },
      { p: 'ui_labels.btn_deposit', l: 'Deposit button label' },
      { p: 'ui_labels.night_mode_title', l: 'Night mode label' },
      { p: 'notifications_config.announcements', l: 'Announcement notifications', t: 'bool' },
      { p: 'notifications_config.calls', l: 'Call notifications', t: 'bool' },
      { p: 'notifications_config.chat', l: 'Chat notifications', t: 'bool' },
      { p: 'notifications_config.deposits', l: 'Deposit notifications', t: 'bool' },
      { p: 'notifications_config.dm', l: 'DM notifications', t: 'bool' },
      { p: 'notifications_config.orders', l: 'Order notifications', t: 'bool' },
      { p: 'user_popup.enabled', l: 'User popup enabled', t: 'bool' },
      { p: 'user_popup.title', l: 'Popup title' },
      { p: 'user_popup.badge', l: 'Popup badge' },
      { p: 'user_popup.message', l: 'Popup message', t: 'area', full: true, rows: 2 },
      { p: 'user_popup.telegram_label', l: 'Telegram button label' },
      { p: 'user_popup.telegram_url', l: 'Telegram URL' },
      { p: 'user_popup.facebook_label', l: 'Facebook button label' },
      { p: 'user_popup.facebook_url', l: 'Facebook URL' },
      { p: 'user_popup.dismiss_label', l: 'Popup dismiss label' },
      { p: 'user_popup.theme', l: 'Popup theme' },
      { p: 'user_popup.frequency', l: 'Popup frequency', t: 'select', opts: ['always', 'once', 'daily', 'session'] },
      { p: 'whatsapp.enabled', l: 'WhatsApp button enabled', t: 'bool' },
      { p: 'whatsapp.number', l: 'WhatsApp number' },
      { p: 'whatsapp.phone', l: 'WhatsApp phone' },
      { p: 'whatsapp.label', l: 'WhatsApp label' },
      { p: 'whatsapp.message', l: 'WhatsApp prefilled message', t: 'area', full: true, rows: 2 },
      { p: 'chat.allow_user_dm', l: 'Allow user DM', t: 'bool' },
      { p: 'chat.allow_user_files', l: 'Allow user files', t: 'bool' },
      { p: 'chat.allow_user_photos', l: 'Allow user photos', t: 'bool' },
      { p: 'chat.allow_user_video', l: 'Allow user video', t: 'bool' },
      { p: 'chat.allow_user_voice', l: 'Allow user voice', t: 'bool' },
      { p: 'chat.only_admin_can_send', l: 'Only admin can send', t: 'bool' },
    ]
  },
  { id: 'advanced', label: 'Raw JSON' },
];

function renderSettingField(f, ps) {
  const v = getByPath(ps, f.p);
  const full = f.full ? 'full' : '';
  if (f.t === 'bool') {
    return `<label class="switch"><span>${esc(f.l)}</span><input type="checkbox" data-path="${f.p}" data-initial="${v ? 1 : 0}" ${v ? 'checked' : ''}></label>`;
  }
  if (f.t === 'color') {
    const val = /^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? v : '#ff6b3d';
    return `<label class="field">${esc(f.l)}<div class="color-wrap"><input type="color" data-path="${f.p}" data-type="color" data-initial="${esc(v ?? '')}" value="${esc(val)}"><code>${esc(v ?? '')}</code></div></label>`;
  }
  if (f.t === 'select') {
    const cur = v == null ? '' : String(v);
    const opts = f.opts.includes(cur) ? f.opts : (cur ? [cur, ...f.opts] : f.opts);
    return `<label class="field">${esc(f.l)}<select class="inp" data-path="${f.p}" data-initial="${esc(cur)}">${opts.map(o => `<option value="${esc(o)}" ${cur === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
  }
  if (f.t === 'area') {
    return `<label class="field ${full}">${esc(f.l)}<textarea class="inp" rows="${f.rows || 3}" data-path="${f.p}" data-initial="${esc(v ?? '')}">${esc(v ?? '')}</textarea></label>`;
  }
  if (f.t === 'num') {
    return `<label class="field">${esc(f.l)}<input type="number" step="${f.step || 'any'}" class="inp" data-path="${f.p}" data-type="num" data-initial="${esc(v ?? '')}" value="${esc(v ?? '')}"></label>`;
  }
  return `<label class="field ${full}">${esc(f.l)}<input class="inp" data-path="${f.p}" data-initial="${esc(v ?? '')}" value="${esc(v ?? '')}"></label>`;
}

async function saveSettingsForm(ps, rootEl) {
  const changed = [];
  $$('[data-path]', rootEl).forEach((el) => {
    const path = el.dataset.path;
    if (el.type === 'checkbox') {
      const now = el.checked ? '1' : '0';
      if (now !== el.dataset.initial) changed.push([path, el.checked, el]);
    } else if (el.dataset.type === 'num') {
      if (el.value !== el.dataset.initial) {
        const n = el.value === '' ? 0 : Number(el.value);
        if (!Number.isFinite(n)) throw new Error('Invalid number for ' + path);
        changed.push([path, n, el]);
      }
    } else if (el.value !== el.dataset.initial) {
      changed.push([path, el.value, el]);
    }
  });
  if (!changed.length) { toast('No changes to save', 'info'); return false; }
  const payload = {};
  for (const [path, val] of changed) {
    const top = path.split('.')[0];
    if (!(top in payload)) {
      const cur = ps[top];
      payload[top] = cur && typeof cur === 'object' ? JSON.parse(JSON.stringify(cur)) : cur;
    }
    if (path.includes('.')) setByPath(payload, path, val);
    else payload[top] = val;
  }
  await patch('portal_settings', payload);
  Object.assign(ps, payload);
  S.cache.portal = null;
  for (const [path, val, el] of changed) {
    if (el.type === 'checkbox') el.dataset.initial = val ? '1' : '0';
    else el.dataset.initial = String(val);
    if (el.dataset.type === 'color') {
      const wrap = el.closest('.color-wrap');
      if (wrap) { const code = wrap.querySelector('code'); if (code) code.textContent = val; }
    }
  }
  toast('Settings saved');
  return true;
}

async function renderSettings() {
  const view = $('#view');
  view.innerHTML = `<div class="panel panel-pad"><span class="loading">Loading portal settings…</span></div>`;
  let ps;
  try { ps = (await get('portal_settings')) || {}; }
  catch (err) { view.innerHTML = `<div class="panel panel-pad"><div class="note">Failed to load settings: ${esc(err.message)}</div></div>`; return; }

  const draw = () => {
    const tab = SETTINGS_SCHEMA.find((t) => t.id === S.settingsTab) || SETTINGS_SCHEMA[0];
    let content = '';
    if (tab.id === 'advanced') {
      const json = JSON.stringify(ps, null, 2);
      content = `<div class="path">portal_settings · full JSON (replaces whole node on save)</div><textarea id="psArea" class="code-area tall" spellcheck="false">${esc(json)}</textarea>`;
    } else {
      content = `<div class="form-grid">${tab.fields.map((f) => renderSettingField(f, ps)).join('')}</div>`;
    }
    view.innerHTML = `
      <div class="page-head">
        <h3>Admin control center</h3>
        <div class="actions"><button class="btn ghost small" id="psReload">Reload</button></div>
      </div>
      <div class="tabs" id="setTabs">${SETTINGS_SCHEMA.map((t) => `<button class="tab ${t.id === S.settingsTab ? 'active' : ''}" data-set="${t.id}">${esc(t.label)}</button>`).join('')}</div>
      <div class="panel"><div class="settings-panel">
        ${tab.id !== 'advanced' ? `<div class="sec-title">${esc(tab.label)}</div>` : ''}
        ${content}
        <div class="settings-foot">
          <span class="muted small">${tab.id === 'advanced' ? 'Full replace — use carefully.' : 'Only changed fields are patched to /portal_settings.'}</span>
          <div>${tab.id === 'advanced' ? '<button class="btn primary" id="psSaveRaw">Save whole node</button>' : '<button class="btn primary" id="psSaveTab">Save changes</button>'}</div>
        </div>
      </div></div>`;
    $$('#setTabs .tab').forEach((b) => b.addEventListener('click', () => { S.settingsTab = b.dataset.set; draw(); }));
    $('#psReload').addEventListener('click', async () => {
      try { ps = (await get('portal_settings')) || {}; draw(); toast('Reloaded'); }
      catch (err) { toast('Reload failed: ' + err.message, 'bad'); }
    });
    $$('input[type=color][data-path]', view).forEach((inp) => inp.addEventListener('input', () => {
      const wrap = inp.closest('.color-wrap');
      if (wrap) { const code = wrap.querySelector('code'); if (code) code.textContent = inp.value; }
    }));
    if (tab.id === 'advanced') {
      $('#psSaveRaw').addEventListener('click', async () => {
        let parsed;
        try { parsed = JSON.parse($('#psArea').value); } catch (err) { toast('Invalid JSON: ' + err.message, 'bad'); return; }
        if (!confirm('Replace the entire portal_settings node?')) return;
        try { await put('portal_settings', parsed); ps = parsed; S.cache.portal = null; toast('portal_settings saved'); }
        catch (err) { toast('Save failed: ' + err.message, 'bad'); }
      });
    } else {
      $('#psSaveTab').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try { const ok = await saveSettingsForm(ps, $('.settings-panel')); if (ok) draw(); }
        catch (err) { toast('Save failed: ' + err.message, 'bad'); }
        finally { btn.disabled = false; }
      });
    }
  };
  draw();
}

/* =====================================================================
   APP RELEASES
   ===================================================================== */
async function renderReleases() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head">
      <h3>App releases</h3>
      <div class="actions"><button class="btn ghost small" id="relReload">Reload</button></div>
    </div>
    <div class="panel"><div id="relList" class="key-list"><span class="loading">Loading…</span></div></div>`;
  let keys = [];
  const load = async () => {
    try {
      const sh = await getShallow('app_releases') || {};
      keys = Object.keys(sh).sort().reverse();
      draw();
    } catch (err) { $('#relList').innerHTML = `<div class="empty">Failed to load: ${esc(err.message)}</div>`; }
  };
  const draw = () => {
    if (!keys.length) { $('#relList').innerHTML = `<div class="empty">No releases.</div>`; return; }
    $('#relList').innerHTML = keys.map(k => `<button class="key-row" data-key="${esc(k)}"><span>${esc(k)}</span><span class="arrow">open →</span></button>`).join('');
  };
  $('#relReload').addEventListener('click', load);
  $('#relList').addEventListener('click', (e) => {
    const b = e.target.closest('.key-row');
    if (b) openReleaseModal(b.dataset.key, load);
  });
  await load();
}
async function openReleaseModal(key, after) {
  let meta = {}, chunkCount = 0, loadErr = '';
  try {
    const [m, sh] = await Promise.all([
      get(`app_releases/${seg(key)}/meta`),
      getShallow(`app_releases/${seg(key)}/chunks`),
    ]);
    meta = m || {};
    chunkCount = sh && typeof sh === 'object' ? Object.keys(sh).length : 0;
  } catch (err) { loadErr = err.message; }
  const body = `
    <div class="path">app_releases/${esc(key)}</div>
    ${loadErr ? `<div class="note">Could not load meta: ${esc(loadErr)}</div>` : ''}
    <div class="meta-grid">
      <div><span>Release ID</span><code>${esc(key)}</code></div>
      <div><span>Chunks</span>${chunkCount}</div>
    </div>
    <div class="path">meta (editable JSON)</div>
    <textarea id="relMeta" class="code-area" spellcheck="false">${esc(JSON.stringify(meta, null, 2))}</textarea>
    <div class="muted small" style="margin-top:8px">APK chunks are not downloaded into the browser here. Deleting removes the release and all its chunks.</div>`;
  const footer = `<button id="relDel" class="btn danger">Delete release</button><span class="spacer"></span><button class="btn ghost" data-close>Cancel</button><button id="relSave" class="btn primary">Save meta</button>`;
  openModal({ title: 'Release · ' + key, body, footer, wide: true });
  $('#relSave').addEventListener('click', async () => {
    let parsed;
    try { parsed = JSON.parse($('#relMeta').value); } catch (err) { toast('Invalid JSON: ' + err.message, 'bad'); return; }
    try { await put(`app_releases/${seg(key)}/meta`, parsed); toast('Release meta saved'); closeModal(); if (after) after(); }
    catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
  $('#relDel').addEventListener('click', async () => {
    if (!confirm(`Delete release ${key} and all its chunks?`)) return;
    try { await del(`app_releases/${seg(key)}`); toast('Release deleted'); closeModal(); if (after) after(); }
    catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
  });
}

/* =====================================================================
   RAW DATABASE BROWSER
   ===================================================================== */
async function renderDatabase() {
  const view = $('#view');
  view.innerHTML = `<div class="panel panel-pad"><span class="loading">Loading database…</span></div>`;
  let nodes = [];
  try {
    const root = await getShallow('') || {};
    nodes = Object.keys(root).sort();
  } catch (err) { view.innerHTML = `<div class="panel panel-pad"><div class="note">Failed to reach database: ${esc(err.message)}</div></div>`; return; }
  if (!nodes.includes(S.dbNode)) S.dbNode = nodes.includes('portal_settings') ? 'portal_settings' : nodes[0] || '';

  view.innerHTML = `
    <div class="page-head">
      <h3>Database browser</h3>
      <div class="actions"><button class="btn ghost small" id="dbReload">Reload</button></div>
    </div>
    <div class="toolbar">
      <select id="dbNode" class="inp">
        ${nodes.map(n => `<option value="${esc(n)}" ${n === S.dbNode ? 'selected' : ''}>${esc(n)}</option>`).join('')}
      </select>
      <input id="dbFilter" class="inp" placeholder="Filter keys…" value="${esc(S.dbFilter)}">
      <input id="dbNewKey" class="inp" placeholder="new key name" style="max-width:200px">
      <button id="dbAdd" class="btn primary">+ Add item</button>
    </div>
    <div class="panel"><div class="panel-head"><h3 id="dbNodeLabel">${esc(S.dbNode)}</h3><span id="dbCount" class="muted small"></span></div>
      <div id="dbList" class="key-list"><span class="loading">Loading keys…</span></div>
    </div>`;

  let keys = [];
  const loadKeys = async () => {
    $('#dbList').innerHTML = `<span class="loading">Loading keys…</span>`;
    try {
      const sh = await getShallow(S.dbNode) || {};
      keys = Object.keys(sh).sort();
      drawKeys();
    } catch (err) { $('#dbList').innerHTML = `<div class="empty">Failed to load: ${esc(err.message)}</div>`; }
  };
  const drawKeys = () => {
    const q = S.dbFilter.trim().toLowerCase();
    const shown = q ? keys.filter(k => k.toLowerCase().includes(q)) : keys;
    $('#dbCount').textContent = `${shown.length} / ${keys.length} keys`;
    if (!shown.length) { $('#dbList').innerHTML = `<div class="empty">No keys here.</div>`; return; }
    const limit = 300;
    $('#dbList').innerHTML = shown.slice(0, limit).map(k => `<button class="key-row" data-key="${esc(k)}"><span>${esc(k)}</span><span class="arrow">open →</span></button>`).join('')
      + (shown.length > limit ? `<div class="empty">Showing first ${limit} of ${shown.length}. Filter by key to narrow down.</div>` : '');
    $$('#dbList .key-row').forEach(b => b.addEventListener('click', () => openDbItem(b.dataset.key, loadKeys)));
  };

  $('#dbNode').addEventListener('change', (e) => { S.dbNode = e.target.value; S.dbFilter = ''; $('#dbFilter').value = ''; $('#dbNodeLabel').textContent = S.dbNode; loadKeys(); });
  $('#dbFilter').addEventListener('input', (e) => { S.dbFilter = e.target.value; drawKeys(); });
  $('#dbReload').addEventListener('click', async () => {
    try { const root = await getShallow('') || {}; nodes = Object.keys(root).sort(); } catch {}
    loadKeys();
  });
  $('#dbAdd').addEventListener('click', async () => {
    const key = $('#dbNewKey').value.trim();
    if (!key) { toast('Enter a key name first', 'bad'); return; }
    if (/[.#$\[\]\/]/.test(key)) { toast('Key cannot contain . # $ [ ] /', 'bad'); return; }
    openDbNewItem(key, async () => { $('#dbNewKey').value = ''; await loadKeys(); });
  });
  await loadKeys();
}
function openDbNewItem(key, after) {
  const path = `${S.dbNode}/${key}`;
  const body = `<div class="path">${esc(path)} · new item</div><textarea id="jsonArea" class="code-area" spellcheck="false">{
  "createdAt": ${Date.now()},
  "createdBy": "${esc(S.uid)}"
}</textarea>`;
  const footer = `<span class="spacer"></span><button class="btn ghost" data-close>Cancel</button><button id="dbCreate" class="btn primary">Create</button>`;
  openModal({ title: 'New item · ' + key, body, footer, wide: true });
  $('#dbCreate').addEventListener('click', async () => {
    let parsed;
    try { parsed = JSON.parse($('#jsonArea').value); } catch (err) { toast('Invalid JSON: ' + err.message, 'bad'); return; }
    try { await put(path, parsed); toast('Item created'); closeModal(); if (after) await after(); }
    catch (err) { toast('Create failed: ' + err.message, 'bad'); }
  });
}
async function openDbItem(key, after) {
  const path = `${S.dbNode}/${key}`;
  let data;
  try { data = await get(path); } catch (err) { toast('Load failed: ' + err.message, 'bad'); return; }
  openJsonModal(`${S.dbNode} / ${key}`, data, {
    path,
    onSave: async (d) => { await put(path, d); },
    onDelete: async () => { await del(path); },
    after,
  });
}

/* =====================================================================
   BOOT
   ===================================================================== */
async function tryLogin(uid, silent = false) {
  uid = String(uid || '').trim();
  const errEl = $('#loginErr');
  if (!uid) { if (!silent) errEl.textContent = 'Enter an admin UID.'; return false; }
  if (!silent) { errEl.textContent = ''; $('#loginBtn').disabled = true; $('#loginBtn').textContent = 'Checking…'; }
  try {
    const ok = await get(`admins/${seg(uid)}`);
    if (!ok) { if (!silent) errEl.textContent = 'This UID is not listed in /admins.'; return false; }
    S.uid = uid;
    localStorage.setItem('sbadmin_uid', uid);
    $('#loginScreen').classList.add('hidden');
    $('#app').classList.remove('hidden');
    $('#sideUid').textContent = uid;
    $('#sideUid').title = uid;
    buildNav();
    go('dashboard');
    return true;
  } catch (err) {
    if (!silent) errEl.textContent = 'Connection failed: ' + err.message;
    else toast('Auto sign-in failed: ' + err.message, 'bad');
    return false;
  } finally {
    if (!silent) { $('#loginBtn').disabled = false; $('#loginBtn').textContent = 'Sign in'; }
  }
}
function logout() {
  localStorage.removeItem('sbadmin_uid');
  S.uid = null;
  S.cache = {};
  $('#app').classList.add('hidden');
  $('#loginScreen').classList.remove('hidden');
  $('#loginUid').value = KNOWN_ADMIN;
  $('#loginErr').textContent = '';
  closeModal();
}

function boot() {
  const saved = localStorage.getItem('sbadmin_uid');
  $('#loginUid').value = saved || KNOWN_ADMIN;
  $('#loginBtn').addEventListener('click', () => tryLogin($('#loginUid').value));
  $('#loginUid').addEventListener('keydown', (e) => { if (e.key === 'Enter') tryLogin($('#loginUid').value); });
  $('#logoutBtn').addEventListener('click', logout);
  $('#menuBtn').addEventListener('click', openSidebar);
  $('#backdrop').addEventListener('click', closeSidebar);
  $('#refreshBtn').addEventListener('click', refreshCurrent);
  if (saved) tryLogin(saved, true);
}
boot();

/* SMS Boomber Admin Console
   Direct Firebase RTDB REST client. No build step, no dependencies. */

const DB = 'https://allahvorosha-66a59-default-rtdb.firebaseio.com';
const FIREBASE_API_KEY = 'AIzaSyB6X4xDt8og6McV_FLtfVewUMGqyS6YH0s';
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

/* ---------- Auth (Firebase Identity Toolkit) ---------- */
const AUTH_KEY = 'sbadmin_auth';
const AUTH = { idToken: '', refreshToken: '', uid: null, email: '', expiresAt: 0, refreshPromise: null };
function saveAuth() {
  try { localStorage.setItem(AUTH_KEY, JSON.stringify({ idToken: AUTH.idToken, refreshToken: AUTH.refreshToken, uid: AUTH.uid, email: AUTH.email, expiresAt: AUTH.expiresAt })); } catch (_) {}
}
function loadAuth() {
  try {
    const d = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
    if (d && d.refreshToken) { AUTH.idToken = d.idToken || ''; AUTH.refreshToken = d.refreshToken; AUTH.uid = d.uid || null; AUTH.email = d.email || ''; AUTH.expiresAt = Number(d.expiresAt || 0); }
  } catch (_) {}
}
function clearAuth() {
  AUTH.idToken = ''; AUTH.refreshToken = ''; AUTH.uid = null; AUTH.email = ''; AUTH.expiresAt = 0;
  try { localStorage.removeItem(AUTH_KEY); localStorage.removeItem('sbadmin_uid'); } catch (_) {}
}
async function refreshIdToken() {
  if (AUTH.refreshPromise) return AUTH.refreshPromise;
  AUTH.refreshPromise = (async () => {
    try {
      const res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE_API_KEY}`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(AUTH.refreshToken)}`,
      });
      const d = await res.json().catch(() => null);
      if (!res.ok || !d || !d.id_token) {
        const code = String((d && (d.error && (d.error.message || d.error)) && (d.error.message || d.error)) || (d && d.error) || '').toUpperCase();
        if (res.status === 400 || res.status === 401 || /INVALID_REFRESH_TOKEN|TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND/.test(code)) {
          AUTH.idToken = ''; AUTH.refreshToken = ''; AUTH.expiresAt = 0;
        }
        return '';
      }
      AUTH.idToken = d.id_token;
      AUTH.refreshToken = d.refresh_token || AUTH.refreshToken;
      AUTH.uid = AUTH.uid || d.user_id || null;
      AUTH.expiresAt = Date.now() + Math.max(60, Number(d.expires_in || 3600)) * 1000;
      saveAuth();
      return AUTH.idToken;
    } catch (_) { return AUTH.idToken || ''; } finally { AUTH.refreshPromise = null; }
  })();
  return AUTH.refreshPromise;
}
async function validToken() {
  if (!AUTH.idToken && !AUTH.refreshToken) return '';
  if (AUTH.idToken && Date.now() < AUTH.expiresAt - 60000) return AUTH.idToken;
  return await refreshIdToken();
}
async function authSignIn(email, password) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: String(email || '').trim().toLowerCase(), password: String(password || ''), returnSecureToken: true }),
  });
  const d = await res.json().catch(() => null);
  if (!res.ok || !d || !d.idToken) {
    const code = (d && d.error && d.error.message) || '';
    const map = {
      INVALID_LOGIN_CREDENTIALS: 'Wrong email or password.', INVALID_PASSWORD: 'Wrong email or password.',
      EMAIL_NOT_FOUND: 'No account found for this email.', INVALID_EMAIL: 'Enter a valid email address.',
      USER_DISABLED: 'This account is disabled.', TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many attempts. Try again later.',
      MISSING_PASSWORD: 'Enter your password.',
    };
    throw new Error(map[code] || code || 'Sign-in failed.');
  }
  AUTH.idToken = String(d.idToken || '');
  AUTH.refreshToken = String(d.refreshToken || '');
  AUTH.uid = String(d.localId || '');
  AUTH.email = String(d.email || email || '').toLowerCase();
  AUTH.expiresAt = Date.now() + Math.max(60, Number(d.expiresIn || 3600)) * 1000;
  saveAuth();
  return AUTH;
}
async function authSendReset(email) {
  email = String(email || '').trim().toLowerCase();
  if (!email) throw new Error('Enter your admin email first.');
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${FIREBASE_API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestType: 'PASSWORD_RESET', email }),
  });
  const d = await res.json().catch(() => null);
  if (!res.ok || !d) {
    const code = (d && d.error && d.error.message) || '';
    const map = { EMAIL_NOT_FOUND: 'No account found for this email.', INVALID_EMAIL: 'Enter a valid email address.', TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many attempts. Try again later.' };
    throw new Error(map[code] || code || 'Could not send reset email.');
  }
  return true;
}
async function isAdminAccount(uid) {
  if (!uid) return false;
  if (uid === KNOWN_ADMIN) return true;
  try { return !!(await get(`admins/${seg(uid)}`)); } catch (_) { return false; }
}

async function dbUrl(pathWithQuery) {
  const tok = await validToken();
  const sep = pathWithQuery.includes('?') ? '&' : '?';
  return `${DB}/${pathWithQuery}${tok ? `${sep}auth=${encodeURIComponent(tok)}` : ''}`;
}
const req = async (path, opts) => fetchUrl(await dbUrl(`${path}.json`), opts);
const get = (p) => req(p);
const getShallow = async (p) => fetchUrl(await dbUrl(`${p ? p + '/' : ''}.json?shallow=true`));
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
  wdStatus: 'ALL', wdSearch: '',
  srSearch: '', srStatus: 'ALL',
  crTab: 'ALL', crStatus: 'ALL', crSearch: '',
  chatTab: 'messages', chatSearch: '',
  postTab: 'latest', postSearch: '',
  refTab: 'promo', refSearch: '',
  auditSearch: '',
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
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 10v4"/><path d="M18 10v4"/>',
  bolt: '<path d="M13 2.5L4.5 13.5H11l-1 8 8.5-11H12l1-8z"/>',
  phone: '<path d="M5 3.5h3.5L10 8l-2.2 1.6a12 12 0 0 0 6.6 6.6L16 14l4.5 1.5V19a2 2 0 0 1-2 2A15.5 15.5 0 0 1 3 5.5a2 2 0 0 1 2-2z"/>',
  shield: '<path d="M12 2.5l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10v-6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  chat: '<path d="M4 5h16a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 17H10l-5 3.5V17H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 5z"/>',
  flag: '<path d="M5 21V4"/><path d="M5 5h11l-2 4 2 4H5"/>',
  admin: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.8 3-5.5 7-5.5s7 1.7 7 5.5"/><path d="M18.5 4l1 2 2 .3-1.5 1.4.4 2-1.9-1-1.9 1 .4-2L15.5 6.3l2-.3 1-2z"/>',
  list: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  swap: '<path d="M4 8h14"/><path d="M14.5 4.5L18 8l-3.5 3.5"/><path d="M20 16H6"/><path d="M9.5 12.5L6 16l3.5 3.5"/>',
};
function icon(name) {
  return `<svg viewBox="0 0 24 24">${ICONS[name] || ''}</svg>`;
}
const NAV = [
  { head: 'Overview' },
  { id: 'dashboard', label: 'Dashboard', icon: 'grid', sub: 'live overview' },
  { id: 'users', label: 'Users', icon: 'users', sub: 'balances, profiles, sessions' },
  { id: 'plans', label: 'Plans & Subscribers', icon: 'card', sub: 'who bought which plan, SMS left, expiry' },
  { head: 'Finance' },
  { id: 'deposits', label: 'Deposits', icon: 'inbox', sub: 'approve, reject, credit' },
  { id: 'withdrawals', label: 'Referral Withdrawals', icon: 'cash', sub: 'approve or reject payout requests' },
  { id: 'transactions', label: 'Transactions', icon: 'arrows', sub: 'wallet history' },
  { id: 'transfers', label: 'Balance Transfers', icon: 'swap', sub: 'user-to-user transfer records' },
  { id: 'paymentsms', label: 'Payment SMS', icon: 'shield', sub: 'verified payment SMS used by auto-approve' },
  { head: 'Orders' },
  { id: 'requests', label: 'SMS Requests', icon: 'bolt', sub: 'service requests & bot replies' },
  { id: 'callreq', label: 'Call & Bulk SMS', icon: 'phone', sub: 'call campaigns & custom bulk SMS jobs' },
  { head: 'Content' },
  { id: 'announcements', label: 'Announcements', icon: 'megaphone', sub: 'push notices' },
  { id: 'posts', label: 'Community Posts', icon: 'flag', sub: 'live feed moderation' },
  { id: 'chatmod', label: 'Chat Moderation', icon: 'chat', sub: 'community chat, mute & DM block' },
  { id: 'referrals', label: 'Promo & Referrals', icon: 'tag', sub: 'promo codes, user codes, refer log' },
  { id: 'blacklist', label: 'Blacklist', icon: 'ban', sub: 'blocked numbers' },
  { head: 'Config' },
  { id: 'settings', label: 'Admin Control Center', icon: 'sliders', sub: 'every app setting & toggle' },
  { id: 'packages', label: 'Packages', icon: 'card', sub: 'plan prices, qty, duration' },
  { id: 'releases', label: 'App Releases', icon: 'box', sub: 'APK releases in RTDB' },
  { head: 'System' },
  { id: 'admins', label: 'Admins', icon: 'admin', sub: 'add or remove admin UIDs' },
  { id: 'devices', label: 'Devices', icon: 'device', sub: 'registered devices' },
  { id: 'calldevices', label: 'Call Devices', icon: 'phone', sub: 'admin devices serving calls' },
  { id: 'audit', label: 'Audit Logs', icon: 'list', sub: 'admin activity history' },
  { id: 'deleted', label: 'Deleted Accounts', icon: 'trash', sub: 'deleted account tombstones' },
  { id: 'database', label: 'Database', icon: 'db', sub: 'raw node browser' },
];
const PAGE_META = Object.fromEntries(NAV.filter(n => n.id).map(n => [n.id, n]));

function buildNav() {
  $('#nav').innerHTML = NAV.map((n) => n.head
    ? `<div class="nav-head">${esc(n.head)}</div>`
    : n.sep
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
  withdrawals: renderWithdrawals,
  transactions: renderTransactions,
  transfers: renderTransfers,
  paymentsms: renderPaymentSms,
  requests: renderServiceRequests,
  callreq: renderCallRequests,
  devices: renderDevices,
  announcements: renderAnnouncements,
  posts: renderCommunityPosts,
  chatmod: renderChatModeration,
  referrals: renderPromoReferrals,
  blacklist: renderBlacklist,
  settings: renderSettings,
  packages: renderPackages,
  releases: renderReleases,
  admins: renderAdmins,
  calldevices: renderCallDevices,
  audit: renderAuditLogs,
  deleted: renderDeletedAccounts,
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
    { label: 'Referral Withdrawals', n: 'referral_withdrawals', sub: 'payout requests', page: 'withdrawals' },
    { label: 'SMS Requests', n: 'service_requests', sub: 'dispatch orders', page: 'requests' },
    { label: 'Call & Bulk SMS', n: 'call_requests', sub: 'call & bulk jobs', page: 'callreq' },
    { label: 'Community Posts', n: 'community_posts', sub: 'live feed', page: 'posts' },
    { label: 'Admins', n: 'admins', sub: 'admin UIDs', page: 'admins' },
  ];
  $('#dashCards').innerHTML = cards.map(c => `
    <div class="metric" data-goto="${c.page}">
      <div class="lbl2">${esc(c.label)}</div>
      <div class="num">${esc(val(c.n))}</div>
      <div class="sub">${esc(c.sub)}</div>
    </div>`).join('');
  $$('#dashCards .metric').forEach(el => el.addEventListener('click', () => {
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
const PKG_CATS = [['sms', 'SMS plan'], ['call', 'Call plan'], ['combo', 'Combo (SMS + Call + Bulk)'], ['bulk_sms', 'Bulk SMS plan']];
function pkgTab() { return S.pkgTab || 'packages'; }
async function renderPackages() {
  const view = $('#view');
  view.innerHTML = `<div class="panel panel-pad"><span class="loading">Loading packages…</span></div>`;
  let store = { packages: {}, call_packages: {} };
  const load = async () => {
    try {
      const [pk, cpk] = await Promise.all([get('packages'), get('call_packages')]);
      store = { packages: pk || {}, call_packages: cpk || {} };
      S.cache.packages = null;
      draw();
    } catch (err) { view.innerHTML = `<div class="panel panel-pad"><div class="note">Failed to load packages: ${esc(err.message)}</div></div>`; }
  };
  const draw = () => {
    const tab = pkgTab();
    view.innerHTML = `
      <div class="page-head">
        <h3>Packages &amp; prices</h3>
        <div class="actions">
          <button class="btn ghost small" id="pkgReload">Reload</button>
          ${tab !== 'raw' ? '<button class="btn primary small" id="pkgNew">+ Add package</button>' : '<button class="btn primary small" id="pkgSaveRaw">Save both nodes</button>'}
        </div>
      </div>
      <div class="tabs" id="pkgTabs">
        <button class="tab ${tab === 'packages' ? 'active' : ''}" data-tab="packages">SMS / Combo / Bulk <span class="n">${Object.keys(store.packages).length}</span></button>
        <button class="tab ${tab === 'call_packages' ? 'active' : ''}" data-tab="call_packages">Call plans <span class="n">${Object.keys(store.call_packages).length}</span></button>
        <button class="tab ${tab === 'raw' ? 'active' : ''}" data-tab="raw">Raw JSON</button>
      </div>
      <div id="pkgContent"></div>`;
    $$('#pkgTabs .tab').forEach(b => b.addEventListener('click', () => { S.pkgTab = b.dataset.tab; draw(); }));
    $('#pkgReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
    const content = $('#pkgContent');
    if (tab === 'raw') {
      content.innerHTML = `
        <div class="note">উপরের কার্ড এডিটর ব্যবহার করলে এই raw JSON দেখতে হবে না। তবে bulk change দরকার হলে এখান থেকে পুরো node save করতে পারেন।</div>
        <div class="panel panel-pad" style="margin-bottom:14px"><div class="path">packages · SMS / combo / bulk plans</div><textarea id="pkgArea" class="code-area" spellcheck="false">${esc(JSON.stringify(store.packages, null, 2))}</textarea></div>
        <div class="panel panel-pad"><div class="path">call_packages · call plans</div><textarea id="cpkgArea" class="code-area" spellcheck="false">${esc(JSON.stringify(store.call_packages, null, 2))}</textarea></div>`;
      $('#pkgSaveRaw').addEventListener('click', async () => {
        let pk, cpk;
        try { pk = JSON.parse($('#pkgArea').value); cpk = JSON.parse($('#cpkgArea').value); }
        catch (err) { toast('Invalid JSON: ' + err.message, 'bad'); return; }
        if (!confirm('Replace /packages and /call_packages? Existing plans with same keys will be overwritten.')) return;
        try { await Promise.all([put('packages', pk), put('call_packages', cpk)]); toast('Packages saved'); await load(); }
        catch (err) { toast('Save failed: ' + err.message, 'bad'); }
      });
    } else {
      const map = store[tab] || {};
      const entries = Object.entries(map);
      content.innerHTML = `<div class="panel"><div class="pkg-grid">${entries.length ? entries.map(([key, p]) => {
        p = p || {};
        const isCall = tab === 'call_packages';
        const bits = [];
        if (p.price !== undefined) bits.push(`৳${esc(String(p.price))}`);
        if (isCall || p.qty !== undefined) bits.push(p.unlimited ? '∞ quantity' : `${esc(String(p.qty ?? 0))} qty`);
        if (p.callsPerRequest !== undefined) bits.push(`${esc(String(p.callsPerRequest))} calls/request`);
        if (p.callUnlimited || p.callQty !== undefined) bits.push(p.callUnlimited ? 'unlimited calls' : `${esc(String(p.callQty ?? 0))} calls`);
        if (p.bulkSmsUnlimited || p.bulkSmsQty !== undefined) bits.push(p.bulkSmsUnlimited ? 'unlimited bulk SMS' : `${esc(String(p.bulkSmsQty ?? 0))} bulk SMS`);
        if (p.durationHours !== undefined) bits.push(`${esc(String(p.durationHours))}h`);
        if (p.maxClaims !== undefined || p.limit !== undefined) bits.push(`max claims ${esc(String(p.maxClaims ?? p.limit))}`);
        return `<div class="pkg-card" data-key="${esc(key)}">
          <div class="top"><span class="nm">${esc(p.name || key)}</span><span class="pkg-price">${esc(p.price !== undefined ? '৳' + p.price : '')}</span></div>
          <div class="muted small"><code>${esc(key)}</code>${p.category ? ` · ${esc(p.category)}` : ''}${p.featured ? ' · featured' : ''}${p.badge ? ` · ${esc(p.badge)}` : ''}</div>
          <div class="meta">${bits.join(' · ') || 'No plan quantities set'}</div>
          ${p.description ? `<div class="muted small">${esc(shortText(p.description, 90))}</div>` : ''}
          <div class="foot"><button class="btn small" data-edit="${esc(key)}">Edit</button><button class="btn danger small" data-del="${esc(key)}">Delete</button></div>
        </div>`;
      }).join('') : '<div class="empty">No packages in this node yet.</div>'}</div></div>`;
      $('#pkgNew').addEventListener('click', () => openPackageModal(tab, null, load));
      $$('[data-edit]', content).forEach(b => b.addEventListener('click', () => openPackageModal(tab, b.dataset.edit, load)));
      $$('[data-del]', content).forEach(b => b.addEventListener('click', async () => {
        const key = b.dataset.del;
        if (!confirm(`Delete package ${key} from /${tab}? Users with this active plan keep their plan data, but it will disappear from store.`)) return;
        try { await del(`${tab}/${seg(key)}`); toast('Package deleted'); await load(); }
        catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
      }));
    }
  };
  await load();
}
function openPackageModal(node, key, after) {
  (key ? get(`${node}/${seg(key)}`).catch(() => null) : Promise.resolve(null)).then((p) => {
    const isNew = !key;
    const d = (p && typeof p === 'object') ? { ...p } : { name: '', category: node === 'call_packages' ? 'call' : 'sms', price: 0, qty: 0, unlimited: false, durationHours: 24, featured: false };
    const cats = PKG_CATS.map(([v]) => v);
    const curCat = String(d.category || (node === 'call_packages' ? 'call' : 'sms')).toLowerCase();
    const catOpts = cats.includes(curCat) ? PKG_CATS : [...PKG_CATS, [curCat, curCat]];
    const body = `
      <div class="path">${esc(node)}/${esc(key || '<new key>')}</div>
      <div class="form-grid">
        <label class="field">Package key<input id="pkf_key" class="inp" value="${esc(key || '')}" placeholder="pkg_6" ${key ? 'readonly' : ''}></label>
        <label class="field">Name<input id="pkf_name" class="inp" value="${esc(d.name || '')}"></label>
        <label class="field">Category<select id="pkf_category" class="inp">${catOpts.map(([v, l]) => `<option value="${v}" ${curCat === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label class="field">Price (৳)<input id="pkf_price" class="inp" type="number" step="any" value="${esc(d.price ?? 0)}"></label>
        <label class="field">Quantity (SMS / calls)<input id="pkf_qty" class="inp" type="number" step="1" value="${esc(d.qty ?? 0)}"></label>
        <label class="field">Duration (hours)<input id="pkf_durationHours" class="inp" type="number" step="any" value="${esc(d.durationHours ?? 0)}"></label>
        <label class="field">Badge<input id="pkf_badge" class="inp" value="${esc(d.badge || '')}" placeholder="POPULAR"></label>
        <label class="field">Button text<input id="pkf_btnText" class="inp" value="${esc(d.btnText || '')}" placeholder="Buy Now"></label>
        <label class="field">Calls per request<input id="pkf_callsPerRequest" class="inp" type="number" step="1" value="${esc(d.callsPerRequest ?? '')}"></label>
        <label class="field">Call quantity<input id="pkf_callQty" class="inp" type="number" step="1" value="${esc(d.callQty ?? '')}"></label>
        <label class="field">Bulk SMS quantity<input id="pkf_bulkSmsQty" class="inp" type="number" step="1" value="${esc(d.bulkSmsQty ?? '')}"></label>
        <label class="field">Max claims (trial)<input id="pkf_maxClaims" class="inp" type="number" step="1" value="${esc(d.maxClaims ?? d.limit ?? '')}"></label>
        <label class="field">Accent color<input id="pkf_accentColor" class="inp" value="${esc(d.accentColor || '')}" placeholder="#F97316"></label>
        <label class="field full">Description<textarea id="pkf_description" class="inp" rows="2">${esc(d.description || '')}</textarea></label>
        <label class="check-row"><input type="checkbox" id="pkf_unlimited" ${d.unlimited ? 'checked' : ''}> Unlimited quantity</label>
        <label class="check-row"><input type="checkbox" id="pkf_callUnlimited" ${d.callUnlimited ? 'checked' : ''}> Unlimited calls</label>
        <label class="check-row"><input type="checkbox" id="pkf_bulkSmsUnlimited" ${d.bulkSmsUnlimited ? 'checked' : ''}> Unlimited bulk SMS</label>
        <label class="check-row"><input type="checkbox" id="pkf_featured" ${d.featured ? 'checked' : ''}> Featured</label>
      </div>`;
    const footer = `<span class="spacer"></span><button class="btn ghost" data-close>Cancel</button><button id="pkfSave" class="btn primary">Save package</button>`;
    openModal({ title: isNew ? 'New package · ' + node : 'Edit package · ' + key, body, footer, wide: true });
    $('#pkfSave').addEventListener('click', async () => {
      const k = key || $('#pkf_key').value.trim();
      if (!k) { toast('Package key required', 'bad'); return; }
      if (/[.#$\[\]\/]/.test(k)) { toast('Key cannot contain . # $ [ ] /', 'bad'); return; }
      const numOrUndef = (id) => { const v = $('#' + id).value; return v === '' ? undefined : Number(v); };
      const out = { ...d };
      out.name = $('#pkf_name').value.trim() || k;
      out.category = $('#pkf_category').value;
      out.price = Number($('#pkf_price').value || 0);
      out.qty = Number($('#pkf_qty').value || 0);
      out.durationHours = Number($('#pkf_durationHours').value || 0);
      out.featured = $('#pkf_featured').checked;
      out.unlimited = $('#pkf_unlimited').checked;
      out.callUnlimited = $('#pkf_callUnlimited').checked;
      out.bulkSmsUnlimited = $('#pkf_bulkSmsUnlimited').checked;
      const strFields = [['badge', 'badge'], ['btnText', 'btnText'], ['description', 'description'], ['accentColor', 'accentColor']];
      for (const [id, f] of strFields) {
        const v = $('#pkf_' + id).value.trim();
        if (v) out[f] = v; else delete out[f];
      }
      const numFields = [['callsPerRequest', 'callsPerRequest'], ['callQty', 'callQty'], ['bulkSmsQty', 'bulkSmsQty']];
      for (const [id, f] of numFields) {
        const v = numOrUndef('pkf_' + id);
        if (v === undefined || Number.isNaN(v)) delete out[f]; else out[f] = v;
      }
      const mc = numOrUndef('pkf_maxClaims');
      if (mc === undefined || Number.isNaN(mc)) { delete out.maxClaims; } else { out.maxClaims = mc; if (out.limit !== undefined) out.limit = mc; }
      try {
        await put(`${node}/${seg(k)}`, out);
        S.cache.packages = null;
        toast(isNew ? 'Package created' : 'Package saved'); closeModal(); if (after) await after();
      } catch (err) { toast('Save failed: ' + err.message, 'bad'); }
    });
  }).catch(() => toast('Failed to load package', 'bad'));
}

/* quick controls on dashboard */
async function loadQuickControls() {
  const host = $('#quickControls');
  if (!host) return;
  let ps;
  try { ps = (await get('portal_settings')) || {}; }
  catch (err) { host.innerHTML = `<span class="muted">Failed to load controls</span>`; return; }
  const QUICK = [
    ['service_active', 'SMS service active (master)', true],
    ['maintenance', 'Maintenance mode', false],
    ['allow_registration', 'Registration open', true],
    ['free_trial.enabled', 'Free trial', true],
    ['plan_pause.active', 'Pause all plans', false],
    ['plan_pause.sms_paused', 'SMS plans paused', false],
    ['plan_pause.call_paused', 'Call plans paused', false],
    ['controls.tab_call', 'Call tab visible', true],
    ['controls.tab_bulk_sms', 'Bulk SMS tab visible', true],
    ['payment.auto_approve_enabled', 'Auto-approve deposits', false],
    ['referral.enabled', 'Referral enabled', true],
    ['app_update.force_lock', 'Force update lock', false],
    ['chat.allow_user_dm', 'User DM enabled', true],
    ['whatsapp.enabled', 'WhatsApp button', true],
  ];
  host.innerHTML = QUICK.map(([p, l, def]) => {
    const v = getByPath(ps, p);
    const on = v === undefined ? !!def : !!v;
    return `<label class="switch"><span>${esc(l)}</span><input type="checkbox" data-qp="${p}" ${on ? 'checked' : ''}></label>`;
  }).join('');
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
      { p: 'service_active', l: 'SMS service active (master switch)', t: 'bool', def: true },
      { p: 'allow_registration', l: 'Allow new registration', t: 'bool', def: true },
      { p: 'free_plan_limit', l: 'Free plan claim limit', t: 'num', step: '1' },
      { p: 'controls.maintenance_message', l: 'Maintenance message', full: true },
      { p: 'controls.app_notice', l: 'App notice (home banner)', full: true },
      { p: 'render_backend_url', l: 'Custom render backend URL (optional)', full: true },
      { p: 'app_update.enabled', l: 'App update enabled', t: 'bool' },
      { p: 'app_update.force_lock', l: 'Force lock (force update)', t: 'bool' },
      { p: 'app_update.auto_download', l: 'Auto download update', t: 'bool' },
      { p: 'app_update.version', l: 'Latest version name' },
      { p: 'app_update.version_code', l: 'Latest version code', t: 'num', step: '1' },
      { p: 'app_update.apk_version_code', l: 'APK version code', t: 'num', step: '1' },
      { p: 'app_update.package_name', l: 'Package name' },
      { p: 'app_update.release_id', l: 'Release ID' },
      { p: 'app_update.source_type', l: 'Update source type' },
      { p: 'app_update.size_mb', l: 'APK size (MB)' },
      { p: 'app_update.chunk_count', l: 'APK chunk count', t: 'num', step: '1' },
      { p: 'app_update.download_url', l: 'Download URL', full: true },
      { p: 'app_update.apk_sha256', l: 'APK SHA-256', full: true },
      { p: 'device_stats.total_downloaded', l: 'Total downloaded (counter)', t: 'num', step: '1' },
      { p: 'app_update.changelog', l: 'Changelog', t: 'area', full: true, rows: 3 },
    ]
  },
  {
    id: 'toggles', label: 'Toggles & Buttons', fields: [
      { p: 'controls.tab_packages', l: 'Show Packages tab', t: 'bool', def: true },
      { p: 'controls.tab_wallet', l: 'Show Wallet tab', t: 'bool', def: true },
      { p: 'controls.tab_call', l: 'Show Call tab', t: 'bool', def: true },
      { p: 'controls.tab_bulk_sms', l: 'Show Bulk SMS tab', t: 'bool', def: true },
      { p: 'controls.tab_chat', l: 'Show Chat tab', t: 'bool', def: true },
      { p: 'controls.tab_history', l: 'Show History tab', t: 'bool', def: true },
      { p: 'controls.tab_refer', l: 'Show Refer tab', t: 'bool', def: true },
      { p: 'controls.tab_leaderboard', l: 'Show Leaderboard tab', t: 'bool', def: true },
      { p: 'controls.tab_notifications', l: 'Show Notifications tab', t: 'bool', def: true },
      { p: 'controls.register_btn', l: 'Register button', t: 'bool', def: true },
      { p: 'controls.buy_package_btn', l: 'Buy package button', t: 'bool', def: true },
      { p: 'controls.deposit_btn', l: 'Deposit button', t: 'bool', def: true },
      { p: 'controls.send_sms_btn', l: 'Send SMS button', t: 'bool', def: true },
      { p: 'controls.send_call_btn', l: 'Send Call button', t: 'bool', def: true },
      { p: 'controls.send_bulk_sms_btn', l: 'Send Bulk SMS button', t: 'bool', def: true },
      { p: 'controls.paste_btn', l: 'Paste button', t: 'bool', def: true },
      { p: 'controls.single_device_lock', l: 'Single device lock', t: 'bool', def: true },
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
      { p: 'bulk_sms_service.enabled', l: 'Bulk SMS service enabled', t: 'bool', def: true },
      { p: 'bulk_sms_service.allow_buy', l: 'Bulk SMS allow buy', t: 'bool' },
      { p: 'bulk_sms_service.require_package', l: 'Bulk SMS require package', t: 'bool' },
      { p: 'bulk_sms_service.auto_send_enabled', l: 'Bulk SMS auto send', t: 'bool', def: true },
      { p: 'bulk_sms_service.allow_auto_sim_fallback', l: 'Bulk SMS auto SIM fallback', t: 'bool', def: true },
      { p: 'bulk_sms_service.price_per_sms', l: 'Bulk SMS price per SMS', t: 'num', step: '0.01' },
      { p: 'bulk_sms_service.max_recipients_per_req', l: 'Max recipients / request', t: 'num', step: '1' },
      { p: 'bulk_sms_service.max_chars', l: 'Max characters', t: 'num', step: '1' },
      { p: 'bulk_sms_service.cooldown_sec', l: 'Bulk SMS cooldown (sec)', t: 'num', step: '1' },
      { p: 'bulk_sms_service.gap_between_sms_sec', l: 'Gap between SMS (sec)', t: 'num' },
      { p: 'bulk_sms_service.nav_label', l: 'Bulk nav label' },
      { p: 'bulk_sms_service.qa_label', l: 'Bulk quick action label' },
      { p: 'bulk_sms_service.message_label', l: 'Message field label' },
      { p: 'bulk_sms_service.recipients_label', l: 'Recipients field label' },
      { p: 'bulk_sms_service.submit_btn_text', l: 'Bulk submit button text' },
      { p: 'bulk_sms_service.submit_btn_color', l: 'Bulk submit button color', t: 'color' },
      { p: 'bulk_sms_service.notice_text', l: 'Bulk notice text', full: true },
      { p: 'bulk_sms_service.packages_title', l: 'Bulk packages title' },
      { p: 'bulk_sms_service.packages_subtitle', l: 'Bulk packages subtitle' },
      { p: 'bulk_sms_service.section_title', l: 'Bulk section title' },
      { p: 'bulk_sms_service.section_subtitle', l: 'Bulk section subtitle' },
      { p: 'bulk_sms_service.sender_numbers', l: 'Bulk SMS SIM lines', t: 'list', mode: 'object', keyPrefix: 'bsnd_', cols: [
        { k: 'label', l: 'Label' }, { k: 'number', l: 'Number' }, { k: 'phone', l: 'Phone' },
        { k: 'enabled', l: 'Enabled', t: 'bool', def: true },
      ] },
      { p: 'call_service.enabled', l: 'Call service enabled', t: 'bool', def: true },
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
      { p: 'call_service.sender_numbers', l: 'Call SIM lines', t: 'list', mode: 'object', keyPrefix: 'snd_', cols: [
        { k: 'label', l: 'Label' }, { k: 'number', l: 'Number' }, { k: 'phone', l: 'Phone' },
        { k: 'enabled', l: 'Enabled', t: 'bool', def: true }, { k: 'hasBalance', l: 'Has balance', t: 'bool', def: true },
      ] },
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
      { p: 'payment.bkash_enabled', l: 'bKash enabled', t: 'bool', def: true },
      { p: 'payment.nagad_enabled', l: 'Nagad enabled', t: 'bool', def: true },
      { p: 'payment.rocket_enabled', l: 'Rocket enabled', t: 'bool', def: true },
      { p: 'payment.bkash_number', l: 'bKash number' },
      { p: 'payment.bkash_type', l: 'bKash account type' },
      { p: 'payment.nagad_number', l: 'Nagad number' },
      { p: 'payment.nagad_type', l: 'Nagad account type' },
      { p: 'payment.rocket_number', l: 'Rocket number' },
      { p: 'payment.rocket_type', l: 'Rocket account type' },
      { p: 'payment.min_deposit', l: 'Minimum deposit', t: 'num', step: '1' },
      { p: 'payment.instructions', l: 'Payment instructions', t: 'area', full: true, rows: 3 },
      { p: 'payment.extra_gateways', l: 'Extra payment gateways (shown in app)', t: 'list', mode: 'array', cols: [
        { k: 'name', l: 'Name' }, { k: 'number', l: 'Number' }, { k: 'type', l: 'Account type' },
        { k: 'enabled', l: 'Enabled', t: 'bool', def: true },
      ] },
    ]
  },
  {
    id: 'plans', label: 'Plans & Referral', fields: [
      { p: 'free_trial.enabled', l: 'Free trial enabled', t: 'bool', def: true },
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
      { p: 'referral.enabled', l: 'Referral enabled', t: 'bool', def: true },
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
      { p: 'notifications_config.announcements', l: 'Announcement notifications', t: 'bool', def: true },
      { p: 'notifications_config.calls', l: 'Call notifications', t: 'bool', def: true },
      { p: 'notifications_config.chat', l: 'Chat notifications', t: 'bool', def: true },
      { p: 'notifications_config.deposits', l: 'Deposit notifications', t: 'bool', def: true },
      { p: 'notifications_config.dm', l: 'DM notifications', t: 'bool', def: true },
      { p: 'notifications_config.orders', l: 'Order notifications', t: 'bool', def: true },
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
      { p: 'user_popup.telegram_channels', l: 'Popup Telegram channels', t: 'list', mode: 'array', cols: [
        { k: 'name', l: 'Channel name' }, { k: 'url', l: 'URL' }, { k: 'note', l: 'Note' },
      ] },
      { p: 'whatsapp.enabled', l: 'WhatsApp button enabled', t: 'bool', def: true },
      { p: 'whatsapp.number', l: 'WhatsApp number' },
      { p: 'whatsapp.phone', l: 'WhatsApp phone' },
      { p: 'whatsapp.label', l: 'WhatsApp label' },
      { p: 'whatsapp.message', l: 'WhatsApp prefilled message', t: 'area', full: true, rows: 2 },
      { p: 'chat.allow_user_dm', l: 'Allow user DM', t: 'bool', def: true },
      { p: 'chat.allow_user_files', l: 'Allow user files', t: 'bool' },
      { p: 'chat.allow_user_photos', l: 'Allow user photos', t: 'bool', def: true },
      { p: 'chat.allow_user_video', l: 'Allow user video', t: 'bool', def: true },
      { p: 'chat.allow_user_voice', l: 'Allow user voice', t: 'bool', def: true },
      { p: 'chat.only_admin_can_send', l: 'Only admin can send', t: 'bool' },
    ]
  },
  { id: 'advanced', label: 'Raw JSON' },
];

function listRowHtml(cols, r, isObj) {
  return `<div class="list-row" data-list-row${isObj ? ` data-key="${esc(r.__key || '')}"` : ''}>` + cols.map((c) => {
    if (c.t === 'bool') {
      const on = r[c.k] === undefined ? !!c.def : !!r[c.k];
      return `<label class="chk"><input type="checkbox" data-f="${c.k}" ${on ? 'checked' : ''}>${esc(c.l)}</label>`;
    }
    const val = r[c.k] === undefined ? (c.def ?? '') : r[c.k];
    return `<input class="inp" data-f="${c.k}" data-ft="${c.t || 'text'}" placeholder="${esc(c.l)}" value="${esc(val)}">`;
  }).join('') + `<button class="btn danger xs" data-list-del>Remove</button></div>`;
}
function listEditorInitial(f, v) {
  const isObj = f.mode === 'object';
  if (isObj) return Object.entries(v && typeof v === 'object' ? v : {}).map(([__key, item]) => ({ __key, ...(item && typeof item === 'object' ? item : {}) }));
  return Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? { ...x } : {})) : [];
}
function renderSettingField(f, ps) {
  const v = getByPath(ps, f.p);
  const full = f.full ? 'full' : '';
  if (f.t === 'bool') {
    const b = v === undefined ? (f.def !== undefined ? !!f.def : false) : !!v;
    return `<label class="switch"><span>${esc(f.l)}</span><input type="checkbox" data-path="${f.p}" data-initial="${b ? 1 : 0}" ${b ? 'checked' : ''}></label>`;
  }
  if (f.t === 'list') {
    const isObj = f.mode === 'object';
    const rows = listEditorInitial(f, v);
    const colsAttr = esc(JSON.stringify(f.cols));
    return `<div class="list-editor" data-list="${f.p}" data-mode="${isObj ? 'object' : 'array'}" data-prefix="${esc(f.keyPrefix || '')}" data-cols="${colsAttr}" data-initial="${esc(JSON.stringify(rows))}">
      <div class="list-head"><span>${esc(f.l)}</span><button class="btn ghost small" data-list-add type="button">+ Add row</button></div>
      <div data-list-rows>${rows.length ? rows.map((r) => listRowHtml(f.cols, r, isObj)).join('') : '<div class="list-empty">No rows yet.</div>'}</div>
    </div>`;
  }
  if (f.t === 'color') {
    const raw = v == null ? '' : String(v);
    const shown = /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : '#ff6b3d';
    return `<label class="field">${esc(f.l)}<div class="color-wrap"><input type="color" data-path="${f.p}" data-type="color" data-initial="${esc(raw || shown)}" value="${esc(shown)}"><code>${esc(raw)}</code></div></label>`;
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
function bindListEditors(rootEl) {
  rootEl.addEventListener('click', (e) => {
    const add = e.target.closest('[data-list-add]');
    if (add) {
      e.preventDefault();
      const box = add.closest('[data-list]');
      const isObj = box.dataset.mode === 'object';
      const cols = JSON.parse(box.dataset.cols);
      const rowsEl = box.querySelector('[data-list-rows]');
      const empty = rowsEl.querySelector('.list-empty');
      if (empty) empty.remove();
      rowsEl.insertAdjacentHTML('beforeend', listRowHtml(cols, {}, isObj));
      return;
    }
    const delBtn = e.target.closest('[data-list-del]');
    if (delBtn) {
      e.preventDefault();
      const row = delBtn.closest('[data-list-row]');
      const rowsEl = row.parentElement;
      row.remove();
      if (!rowsEl.querySelector('[data-list-row]')) rowsEl.innerHTML = '<div class="list-empty">No rows yet.</div>';
    }
  });
}
function collectListEditors(rootEl) {
  const out = [];
  for (const box of $$('[data-list]', rootEl)) {
    const cols = JSON.parse(box.dataset.cols);
    const isObj = box.dataset.mode === 'object';
    const rows = $$('[data-list-row]', box).map((row) => {
      const o = {};
      if (isObj) o.__key = row.dataset.key || '';
      for (const c of cols) {
        const el = row.querySelector(`[data-f="${c.k}"]`);
        if (!el) continue;
        if (c.t === 'bool') o[c.k] = !!el.checked;
        else if (c.t === 'num') o[c.k] = el.value === '' ? 0 : Number(el.value);
        else o[c.k] = el.value;
      }
      return o;
    });
    if (JSON.stringify(rows) !== box.dataset.initial) out.push({ box, rows, isObj, path: box.dataset.list, prefix: box.dataset.prefix || 'row_' });
  }
  return out;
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
  const listChanges = collectListEditors(rootEl);
  if (!changed.length && !listChanges.length) { toast('No changes to save', 'info'); return false; }
  const payload = {};
  const putPath = (path, val) => {
    const top = path.split('.')[0];
    if (!(top in payload)) {
      const cur = ps[top];
      payload[top] = cur && typeof cur === 'object' ? JSON.parse(JSON.stringify(cur)) : cur;
    }
    if (path.includes('.')) setByPath(payload, path, val);
    else payload[top] = val;
  };
  for (const [path, val] of changed) putPath(path, val);
  for (const lc of listChanges) {
    if (lc.isObj) {
      const obj = {};
      const used = new Set();
      for (const r of lc.rows) {
        const { __key, ...rest } = r;
        let key = __key || '';
        if (!key) {
          const num = String(rest.number || rest.phone || '').replace(/[^0-9]/g, '');
          key = `${lc.prefix}${num || 'line'}_${Math.random().toString(36).slice(2, 6)}`;
        }
        while (used.has(key)) key += 'x';
        used.add(key);
        r.__key = key;
        obj[key] = { createdAt: rest.createdAt || Date.now(), ...rest, id: key, key };
      }
      putPath(lc.path, obj);
    } else {
      putPath(lc.path, lc.rows.map((r) => ({ ...r })));
    }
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
  for (const lc of listChanges) {
    if (lc.isObj) {
      const rowsWithKeys = lc.rows.map((r) => (r.__key ? r : { ...r, __key: `${lc.prefix}${String(r.number || 'line').replace(/[^0-9]/g, '') || 'line'}_${Math.random().toString(36).slice(2, 6)}` }));
      lc.box.dataset.initial = JSON.stringify(rowsWithKeys);
    } else {
      lc.box.dataset.initial = JSON.stringify(lc.rows);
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
      inp.dataset.initial = inp.value;
    }));
    bindListEditors($('.settings-panel'));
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
   EXTRA MANAGEMENT PAGES
   ===================================================================== */
async function getQuery(q) { return fetchUrl(await dbUrl(q)); }
function shortText(s, n = 70) { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; }
function userNameOf(uid) { const u = S.cache.users && S.cache.users[uid]; return u ? (u.name || u.email || uid) : uid; }
function emptyRow(cols, text) { return `<tr><td colspan="${cols}" class="empty">${esc(text)}</td></tr>`; }

/* ---------- Referral withdrawals ---------- */
async function renderWithdrawals() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head"><h3>Referral withdrawals</h3><div class="actions"><button class="btn ghost small" id="wdReload">Reload</button></div></div>
    <div class="note">অ্যাপ থেকে আসা referral withdraw request এখানে approve/reject করুন। Approve করার আগে টাকা ম্যানুয়ালি পাঠিয়ে নিন।</div>
    <div class="toolbar">
      <input id="wdSearch" class="inp" placeholder="Search user, account, request ID" value="${esc(S.wdSearch)}">
      <select id="wdStatus" class="inp">${['ALL', 'PENDING', 'APPROVED', 'REJECTED'].map(s => `<option value="${s}" ${S.wdStatus === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <span id="wdCount" class="muted small"></span>
    </div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Request ID</th><th>User</th><th>Amount</th><th>Method</th><th>Account</th><th>Status</th><th>Requested</th><th>Processed</th></tr></thead>
      <tbody id="wdBody"><tr><td colspan="8"><span class="loading">Loading withdrawals…</span></td></tr></tbody>
    </table></div></div>`;
  let data = {};
  const load = async () => {
    try { data = (await get('referral_withdrawals')) || {}; draw(); }
    catch (err) { $('#wdBody').innerHTML = emptyRow(8, 'Failed to load: ' + err.message); }
  };
  const draw = () => {
    const q = S.wdSearch.trim().toLowerCase();
    const rows = Object.entries(data).map(([key, d]) => ({ key, ...(d || {}) }))
      .filter(d => {
        if (S.wdStatus !== 'ALL' && String(d.status || '').toUpperCase() !== S.wdStatus) return false;
        if (!q) return true;
        return [d.key, d.requestId, d.userName, d.userEmail, d.userId, d.accountNumber, d.method].some(v => String(v || '').toLowerCase().includes(q));
      })
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    $('#wdCount').textContent = `${rows.length} requests`;
    if (!rows.length) { $('#wdBody').innerHTML = emptyRow(8, 'No withdrawal requests match.'); return; }
    $('#wdBody').innerHTML = rows.map(d => `
      <tr data-key="${esc(d.key)}">
        <td><code>${esc(d.requestId || d.key)}</code></td>
        <td><strong>${esc(d.userName || '—')}</strong><div class="muted small">${esc(d.userEmail || '')}</div></td>
        <td><strong>${Number(d.amount || 0).toLocaleString()}</strong></td>
        <td>${esc(d.method || '—')}</td>
        <td><code>${esc(d.accountNumber || '—')}</code></td>
        <td>${statusBadge(d.status)}</td>
        <td>${esc(fmtDate(d.createdAt))}</td>
        <td>${esc(fmtDate(d.processedAt))}</td>
      </tr>`).join('');
  };
  $('#wdReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  $('#wdSearch').addEventListener('input', (e) => { S.wdSearch = e.target.value; draw(); });
  $('#wdStatus').addEventListener('change', (e) => { S.wdStatus = e.target.value; draw(); });
  $('#wdBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (tr) openWithdrawalModal(tr.dataset.key, data[tr.dataset.key], load);
  });
  await load();
}
function openWithdrawalModal(key, d, after) {
  if (!d) return;
  const body = `
    <div class="meta-grid">
      <div><span>Request ID</span><code>${esc(d.requestId || key)}</code></div>
      <div><span>Requested</span>${esc(fmtDate(d.createdAt))}</div>
      <div><span>User ID</span><code>${esc(d.userId || '—')}</code></div>
      <div><span>User email</span><code>${esc(d.userEmail || '—')}</code></div>
      <div><span>Processed by</span>${esc(d.processedBy || '—')}</div>
      <div><span>Processed at</span>${esc(fmtDate(d.processedAt))}</div>
    </div>
    <div class="form-grid">
      <label class="field">Status<select id="wf_status" class="inp">${['PENDING', 'APPROVED', 'REJECTED'].map(s => `<option value="${s}" ${String(d.status || '').toUpperCase() === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label class="field">Amount<input id="wf_amount" class="inp" type="number" step="any" value="${esc(d.amount ?? 0)}"></label>
      <label class="field">Method<input id="wf_method" class="inp" value="${esc(d.method || '')}"></label>
      <label class="field">Account number<input id="wf_accountNumber" class="inp" value="${esc(d.accountNumber || '')}"></label>
      <label class="field">User name<input id="wf_userName" class="inp" value="${esc(d.userName || '')}"></label>
      <label class="field">User ID<input id="wf_userId" class="inp" value="${esc(d.userId || '')}"></label>
    </div>`;
  const footer = `<button id="wfDelete" class="btn danger">Delete</button><button id="wfReject" class="btn">Reject</button><span class="spacer"></span><button id="wfSave" class="btn ghost">Save</button><button id="wfApprove" class="btn ok">Approve</button>`;
  openModal({ title: 'Withdrawal · ' + (d.userName || key), body, footer, wide: true });
  const fields = () => ({
    status: $('#wf_status').value,
    amount: Number($('#wf_amount').value || 0),
    method: $('#wf_method').value.trim(),
    accountNumber: $('#wf_accountNumber').value.trim(),
    userName: $('#wf_userName').value.trim(),
    userId: $('#wf_userId').value.trim(),
  });
  const finish = async (msg) => { toast(msg); closeModal(); if (after) await after(); };
  $('#wfSave').addEventListener('click', async () => {
    try { await patch(`referral_withdrawals/${seg(key)}`, fields()); await finish('Withdrawal updated'); }
    catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
  $('#wfApprove').addEventListener('click', async () => {
    if (!confirm(`Approve withdrawal of ${d.amount} for ${d.userName || key}?\n\nMake sure the money has already been sent.`)) return;
    try {
      await patch(`referral_withdrawals/${seg(key)}`, { ...fields(), status: 'APPROVED', processedAt: Date.now(), processedBy: 'ADMIN' });
      await finish('Withdrawal approved');
    } catch (err) { toast('Approve failed: ' + err.message, 'bad'); }
  });
  $('#wfReject').addEventListener('click', async () => {
    if (!confirm(`Reject withdrawal ${key}?`)) return;
    try {
      await patch(`referral_withdrawals/${seg(key)}`, { ...fields(), status: 'REJECTED', processedAt: Date.now(), processedBy: 'ADMIN' });
      await finish('Withdrawal rejected');
    } catch (err) { toast('Reject failed: ' + err.message, 'bad'); }
  });
  $('#wfDelete').addEventListener('click', async () => {
    if (!confirm(`Delete withdrawal ${key}?`)) return;
    try { await del(`referral_withdrawals/${seg(key)}`); await finish('Withdrawal deleted'); }
    catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
  });
}

/* ---------- SMS service requests ---------- */
async function renderServiceRequests() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head"><h3>SMS service requests</h3><div class="actions"><button class="btn ghost small" id="srReload">Reload</button></div></div>
    <div class="toolbar">
      <input id="srSearch" class="inp" placeholder="Search user, phone, request ID, reply" value="${esc(S.srSearch)}">
      <select id="srStatus" class="inp">${['ALL', 'PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED', 'PARTIAL'].map(s => `<option value="${s}" ${S.srStatus === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <span id="srCount" class="muted small"></span>
    </div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Request ID</th><th>User</th><th>Phone</th><th>Package</th><th>Status</th><th>Bot reply</th><th>Created</th></tr></thead>
      <tbody id="srBody"><tr><td colspan="7"><span class="loading">Loading requests…</span></td></tr></tbody>
    </table></div></div>`;
  let data = {};
  const load = async () => {
    try {
      [data] = await Promise.all([get('service_requests').catch(() => ({})), loadUsers().catch(() => ({}))]);
      data = data || {};
      draw();
    } catch (err) { $('#srBody').innerHTML = emptyRow(7, 'Failed to load: ' + err.message); }
  };
  const draw = () => {
    const q = S.srSearch.trim().toLowerCase();
    const rows = Object.entries(data).map(([key, d]) => ({ key, ...(d || {}) }))
      .filter(d => {
        if (S.srStatus !== 'ALL' && String(d.status || '').toUpperCase() !== S.srStatus) return false;
        if (!q) return true;
        return [d.key, d.requestId, d.userId, userNameOf(d.userId), d.phone, d.package, d.bot_reply, d.status].some(v => String(v || '').toLowerCase().includes(q));
      })
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    $('#srCount').textContent = `${rows.length} of ${Object.keys(data).length}`;
    if (!rows.length) { $('#srBody').innerHTML = emptyRow(7, 'No service requests match.'); return; }
    $('#srBody').innerHTML = rows.slice(0, 300).map(d => `
      <tr data-key="${esc(d.key)}">
        <td><code>${esc(d.requestId || d.key)}</code></td>
        <td><strong>${esc(userNameOf(d.userId))}</strong></td>
        <td><code>${esc(d.phone || '—')}</code></td>
        <td class="ell">${esc(d.package || '—')}</td>
        <td>${statusBadge(d.status)}</td>
        <td class="ell">${esc(shortText(d.bot_reply, 44))}</td>
        <td>${esc(fmtDate(d.createdAt))}</td>
      </tr>`).join('');
  };
  $('#srReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  $('#srSearch').addEventListener('input', (e) => { S.srSearch = e.target.value; draw(); });
  $('#srStatus').addEventListener('change', (e) => { S.srStatus = e.target.value; draw(); });
  $('#srBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (tr) openServiceRequestModal(tr.dataset.key, data[tr.dataset.key], load);
  });
  await load();
}
function openServiceRequestModal(key, d, after) {
  if (!d) return;
  const body = `
    <div class="meta-grid">
      <div><span>Request ID</span><code>${esc(d.requestId || key)}</code></div>
      <div><span>Created</span>${esc(fmtDate(d.createdAt))}</div>
      <div><span>User</span>${esc(userNameOf(d.userId))}</div>
      <div><span>User ID</span><code>${esc(d.userId || '—')}</code></div>
      <div><span>Updated</span>${esc(fmtDate(d.updatedAt))}</div>
      <div><span>Time</span>${esc(d.timeStr || '—')}</div>
    </div>
    <div class="form-grid">
      <label class="field">Status<select id="srf_status" class="inp">${['PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED', 'PARTIAL', 'CANCELLED'].map(s => `<option value="${s}" ${String(d.status || '').toUpperCase() === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label class="field">Phone<input id="srf_phone" class="inp" value="${esc(d.phone || '')}"></label>
      <label class="field full">Package<input id="srf_package" class="inp" value="${esc(d.package || '')}"></label>
      <label class="field full">Bot reply<textarea id="srf_bot_reply" class="inp" rows="5">${esc(d.bot_reply || '')}</textarea></label>
    </div>`;
  const footer = `<button id="srfDelete" class="btn danger">Delete</button><span class="spacer"></span><button class="btn ghost" data-close>Cancel</button><button id="srfSave" class="btn primary">Save</button>`;
  openModal({ title: 'Service request · ' + (d.requestId || key), body, footer, wide: true });
  $('#srfSave').addEventListener('click', async () => {
    const data = {
      status: $('#srf_status').value,
      phone: $('#srf_phone').value.trim(),
      package: $('#srf_package').value.trim(),
      bot_reply: $('#srf_bot_reply').value,
      updatedAt: Date.now(),
    };
    try { await patch(`service_requests/${seg(key)}`, data); toast('Request updated'); closeModal(); if (after) await after(); }
    catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
  $('#srfDelete').addEventListener('click', async () => {
    if (!confirm(`Delete service request ${key}?`)) return;
    try { await del(`service_requests/${seg(key)}`); toast('Request deleted'); closeModal(); if (after) await after(); }
    catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
  });
}

/* ---------- Call & bulk SMS requests ---------- */
async function renderCallRequests() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head"><h3>Call &amp; bulk SMS requests</h3><div class="actions"><button class="btn ghost small" id="crReload">Reload</button></div></div>
    <div class="tabs" id="crTabs"></div>
    <div class="toolbar">
      <input id="crSearch" class="inp" placeholder="Search request ID, user, phone, package" value="${esc(S.crSearch)}">
      <select id="crStatus" class="inp">${['ALL', 'PENDING', 'IN_PROGRESS', 'COMPLETED', 'PARTIAL', 'FAILED'].map(s => `<option value="${s}" ${S.crStatus === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <span id="crCount" class="muted small"></span>
    </div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Request ID</th><th>Type</th><th>User</th><th>Target / Recipients</th><th>Package</th><th>Status</th><th>Progress</th><th>Created</th></tr></thead>
      <tbody id="crBody"><tr><td colspan="8"><span class="loading">Loading requests…</span></td></tr></tbody>
    </table></div></div>
    <div class="note" style="margin-top:12px">Latest 60 call jobs + latest 60 bulk SMS jobs are shown here. পুরো লিস্ট দেখতে Database ব্রাউজার ব্যবহার করুন।</div>`;
  const counts = { ALL: 0, CALL: 0, BULK_SMS: 0 };
  let rows = [];
  const drawTabs = () => {
    const defs = [['ALL', 'All'], ['CALL', 'Call'], ['BULK_SMS', 'Bulk SMS']];
    $('#crTabs').innerHTML = defs.map(([id, label]) => `<button class="tab ${S.crTab === id ? 'active' : ''}" data-tab="${id}">${label}<span class="n">${counts[id]}</span></button>`).join('');
    $$('#crTabs .tab').forEach(b => b.addEventListener('click', async () => { S.crTab = b.dataset.tab; await load(); }));
  };
  const draw = () => {
    const q = S.crSearch.trim().toLowerCase();
    const list = rows.filter(d => {
      const st = String(d.status || '').toUpperCase();
      if (S.crStatus !== 'ALL' && st !== S.crStatus) return false;
      if (!q) return true;
      return [d.key, d.requestId, d.userId, d.userName, d.targetPhone, d.phone, d.package, d.message, d.senderNumber].some(v => String(v || '').toLowerCase().includes(q));
    });
    $('#crCount').textContent = `${list.length} shown`;
    if (!list.length) { $('#crBody').innerHTML = emptyRow(8, 'No requests match.'); return; }
    $('#crBody').innerHTML = list.slice(0, 150).map(d => {
      const isBulk = d.key.startsWith('BULK_');
      const target = isBulk ? shortText(d.message || d.targetPhone || '—', 42) : (d.targetPhone || '—');
      const progress = isBulk
        ? `${d.sentSms ?? 0}/${d.totalSms ?? d.recipientsCount ?? '—'} SMS`
        : `${d.completedCalls ?? 0}/${d.requestedCount ?? d.totalTargetCalls ?? '—'} calls`;
      return `<tr data-key="${esc(d.key)}">
        <td><code>${esc(d.requestId || d.key)}</code></td>
        <td>${isBulk ? '<span class="badge info">BULK SMS</span>' : '<span class="badge warn">CALL</span>'}</td>
        <td><strong>${esc(d.userName || userNameOf(d.userId) || '—')}</strong></td>
        <td class="ell">${esc(target)}${isBulk && d.recipientsCount ? `<div class="muted small">${esc(String(d.recipientsCount))} recipients</div>` : ''}</td>
        <td class="ell">${esc(d.package || '—')}</td>
        <td>${statusBadge(d.status)}</td>
        <td>${esc(progress)}</td>
        <td>${esc(fmtDate(d.createdAt))}</td>
      </tr>`;
    }).join('');
  };
  const load = async () => {
    $('#crBody').innerHTML = `<tr><td colspan="8"><span class="loading">Loading requests…</span></td></tr>`;
    try {
      const sh = (await getShallow('call_requests')) || {};
      const keys = Object.keys(sh);
      counts.CALL = keys.filter(k => k.startsWith('CALL_')).length;
      counts.BULK_SMS = keys.filter(k => k.startsWith('BULK_')).length;
      counts.ALL = keys.length;
      const parts = [];
      if (S.crTab === 'CALL' || S.crTab === 'ALL') {
        const d = await getQuery('call_requests.json?orderBy=%22%24key%22&limitToLast=60') || {};
        parts.push(...Object.entries(d).filter(([k]) => k.startsWith('CALL_')).map(([key, v]) => ({ key, ...(v || {}) })));
      }
      if (S.crTab === 'BULK_SMS' || S.crTab === 'ALL') {
        const d = await getQuery('call_requests.json?orderBy=%22%24key%22&startAt=%22BULK_%22&endAt=%22BULK_%EF%BF%BF%22&limitToLast=60') || {};
        parts.push(...Object.entries(d).filter(([k]) => k.startsWith('BULK_')).map(([key, v]) => ({ key, ...(v || {}) })));
      }
      rows = parts.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      drawTabs();
      draw();
    } catch (err) { $('#crBody').innerHTML = emptyRow(8, 'Failed to load: ' + err.message); }
  };
  $('#crReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  $('#crSearch').addEventListener('input', (e) => { S.crSearch = e.target.value; draw(); });
  $('#crStatus').addEventListener('change', (e) => { S.crStatus = e.target.value; draw(); });
  $('#crBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (tr) openCallRequestModal(tr.dataset.key, load);
  });
  await load();
}
async function openCallRequestModal(key, after) {
  let d;
  try { d = await get(`call_requests/${seg(key)}`); } catch (err) { toast('Load failed: ' + err.message, 'bad'); return; }
  if (!d) { toast('Request not found', 'bad'); return; }
  const isBulk = key.startsWith('BULK_');
  const dispatches = d.dispatches && typeof d.dispatches === 'object' ? Object.entries(d.dispatches) : [];
  const body = `
    <div class="meta-grid">
      <div><span>Request ID</span><code>${esc(d.requestId || key)}</code></div>
      <div><span>Type</span>${isBulk ? 'Bulk SMS' : 'Call'}</div>
      <div><span>User</span>${esc(d.userName || userNameOf(d.userId) || '—')}</div>
      <div><span>User ID</span><code>${esc(d.userId || '—')}</code></div>
      <div><span>Package</span>${esc(d.package || '—')}</div>
      <div><span>Created</span>${esc(fmtDate(d.createdAt))}</div>
      <div><span>Status</span>${statusBadge(d.status)}</div>
      <div><span>Updated</span>${esc(fmtDate(d.updatedAt))}</div>
      <div><span>Target / sender</span>${esc(isBulk ? (d.targetPhone || '—') : (d.targetPhone || '—'))}${d.senderNumber ? ` · from ${esc(d.senderNumber)}` : ''}</div>
      <div><span>${isBulk ? 'SMS sent' : 'Calls done'}</span>${esc(isBulk ? `${d.sentSms ?? 0} / ${d.totalSms ?? '—'}` : `${d.completedCalls ?? 0} / ${d.requestedCount ?? d.totalTargetCalls ?? '—'}`)}</div>
    </div>
    ${d.message ? `<div class="sec-title">Message</div><div class="msg-box" style="margin-bottom:14px">${esc(d.message)}</div>` : ''}
    <div class="sec-title">Dispatches (${dispatches.length})</div>
    <div class="table-wrap" style="border:1px solid var(--line);border-radius:10px"><table class="tbl">
      <thead><tr><th>Line</th><th>Recipient</th><th>Sender</th><th>Status</th><th>Note</th></tr></thead>
      <tbody>${dispatches.length ? dispatches.slice(0, 60).map(([k, x]) => `<tr>
        <td><code>${esc(k)}</code></td>
        <td><code>${esc(x.phone || x.recipient || '—')}</code></td>
        <td><code>${esc(x.senderNumber || '—')}</code></td>
        <td>${statusBadge(x.status)}</td>
        <td class="ell">${esc(shortText(x.note || x.error || '', 40) || '—')}</td>
      </tr>`).join('') : emptyRow(5, 'No dispatch lines.')}</tbody>
    </table></div>`;
  const footer = `<button id="crfDelete" class="btn danger">Delete</button><button id="crfRaw" class="btn">Raw JSON</button><span class="spacer"></span><button class="btn ghost" data-close>Close</button>`;
  openModal({ title: (isBulk ? 'Bulk SMS · ' : 'Call · ') + (d.requestId || key), body, footer, wide: true });
  $('#crfDelete').addEventListener('click', async () => {
    if (!confirm(`Delete request ${key}?`)) return;
    try { await del(`call_requests/${seg(key)}`); toast('Request deleted'); closeModal(); if (after) await after(); }
    catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
  });
  $('#crfRaw').addEventListener('click', () => {
    openJsonModal('Request · ' + key, d, {
      path: `call_requests/${key}`,
      onSave: async (data) => { await put(`call_requests/${seg(key)}`, data); if (after) await after(); },
      onDelete: async () => { await del(`call_requests/${seg(key)}`); if (after) await after(); },
    });
  });
}

/* ---------- Balance transfers ---------- */
async function renderTransfers() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head"><h3>Balance transfers</h3><div class="actions"><button class="btn ghost small" id="trReload">Reload</button></div></div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Transfer ID</th><th>From</th><th>To</th><th>Amount</th><th>Fee</th><th>Total debit</th><th>Status</th><th>Date</th></tr></thead>
      <tbody id="trBody"><tr><td colspan="8"><span class="loading">Loading transfers…</span></td></tr></tbody>
    </table></div></div>`;
  let data = {};
  let users = {};
  const load = async () => {
    try { [data, users] = await Promise.all([get('balance_transfers').catch(() => ({})), loadUsers().catch(() => ({}))]); data = data || {}; draw(); }
    catch (err) { $('#trBody').innerHTML = emptyRow(8, 'Failed to load: ' + err.message); }
  };
  const draw = () => {
    const rows = Object.entries(data).map(([key, d]) => ({ key, ...(d || {}) })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (!rows.length) { $('#trBody').innerHTML = emptyRow(8, 'No balance transfers yet.'); return; }
    $('#trBody').innerHTML = rows.map(d => `
      <tr data-key="${esc(d.key)}">
        <td><code>${esc(d.transferId || d.key)}</code></td>
        <td><strong>${esc(d.fromName || userNameOf(d.fromUid))}</strong><div class="muted small">${esc(d.fromEmail || '')}</div></td>
        <td><strong>${esc(d.toName || userNameOf(d.toUid))}</strong><div class="muted small">${esc(d.toEmail || '')}</div></td>
        <td>${esc(String(d.amount ?? 0))}</td>
        <td>${esc(String(d.fee ?? 0))}</td>
        <td>${esc(String(d.totalDebit ?? d.amount ?? 0))}</td>
        <td>${statusBadge(d.status)}</td>
        <td>${esc(fmtDate(d.createdAt))}</td>
      </tr>`).join('');
  };
  $('#trReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  $('#trBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (!tr) return;
    const key = tr.dataset.key;
    openJsonModal('Balance transfer · ' + key, data[key], {
      path: `balance_transfers/${key}`,
      onSave: async (d) => { await put(`balance_transfers/${seg(key)}`, d); data[key] = d; draw(); },
      onDelete: async () => { await del(`balance_transfers/${seg(key)}`); delete data[key]; draw(); },
    });
  });
  await load();
}

/* ---------- Verified payment SMS ---------- */
async function renderPaymentSms() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head"><h3>Verified payment SMS</h3><div class="actions"><button class="btn ghost small" id="pmReload">Reload</button><button class="btn primary small" id="pmNew">+ Add payment SMS</button></div></div>
    <div class="note">Auto-approve deposits এই SMS গুলো মেলায়। এখানে নতুন entry add করলে pending deposit অটো-approve হতে পারে।</div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Trx ID</th><th>Sender</th><th>Amount</th><th>Method</th><th>Matched</th><th>Received</th></tr></thead>
      <tbody id="pmBody"><tr><td colspan="6"><span class="loading">Loading…</span></td></tr></tbody>
    </table></div></div>`;
  let data = {};
  const draw = () => {
    const rows = Object.entries(data).map(([key, d]) => ({ key, ...(d || {}) })).sort((a, b) => (b.receivedAt || 0) - (a.receivedAt || 0));
    if (!rows.length) { $('#pmBody').innerHTML = emptyRow(6, 'No verified payment SMS yet.'); return; }
    $('#pmBody').innerHTML = rows.map(d => `
      <tr data-key="${esc(d.key)}">
        <td><code>${esc(d.trxId || d.key)}</code></td>
        <td><code>${esc(d.senderPhone || '—')}</code></td>
        <td><strong>${Number(d.amount || 0).toLocaleString()}</strong></td>
        <td>${esc(d.method || '—')}</td>
        <td>${d.matched ? '<span class="badge ok">MATCHED</span>' : '<span class="badge warn">UNMATCHED</span>'}</td>
        <td>${esc(fmtDate(d.receivedAt))}</td>
      </tr>`).join('');
  };
  const load = async () => {
    try { data = (await get('verified_payment_sms')) || {}; draw(); }
    catch (err) { $('#pmBody').innerHTML = emptyRow(6, 'Failed to load: ' + err.message); }
  };
  $('#pmReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  $('#pmNew').addEventListener('click', () => openPaymentSmsModal(null, load));
  $('#pmBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (tr) { const k = tr.dataset.key; openPaymentSmsModal(k, load, data[k]); }
  });
  await load();
}
function openPaymentSmsModal(key, after, existing) {
  const d = existing || { trxId: '', senderPhone: '', amount: 0, method: 'bKash', matched: false, receivedAt: Date.now() };
  const body = `
    <div class="path">${esc(key ? `verified_payment_sms/${key}` : 'verified_payment_sms / new item')}</div>
    <div class="form-grid">
      <label class="field">Trx ID<input id="pmf_trxId" class="inp" value="${esc(d.trxId || key || '')}" ${key ? 'readonly' : ''}></label>
      <label class="field">Amount<input id="pmf_amount" class="inp" type="number" step="any" value="${esc(d.amount ?? 0)}"></label>
      <label class="field">Sender phone<input id="pmf_senderPhone" class="inp" value="${esc(d.senderPhone || '')}"></label>
      <label class="field">Method<select id="pmf_method" class="inp">${['bKash', 'Nagad', 'Rocket'].map(m => `<option value="${m}" ${String(d.method || 'bKash') === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      <label class="field">Received at<input id="pmf_receivedAt" class="inp" type="datetime-local" value="${esc(toLocalInput(d.receivedAt || Date.now()))}"></label>
      <label class="check-row" style="align-self:end"><input type="checkbox" id="pmf_matched" ${d.matched ? 'checked' : ''}> Matched</label>
    </div>`;
  const footer = `${key ? '<button id="pmfDelete" class="btn danger">Delete</button><span class="spacer"></span>' : '<span class="spacer"></span>'}<button class="btn ghost" data-close>Cancel</button><button id="pmfSave" class="btn primary">Save</button>`;
  openModal({ title: key ? 'Payment SMS · ' + key : 'New payment SMS', body, footer, wide: true });
  $('#pmfSave').addEventListener('click', async () => {
    const trx = ($('#pmf_trxId').value || '').trim();
    if (!trx) { toast('Trx ID required', 'bad'); return; }
    if (/[.#$\[\]\/]/.test(trx)) { toast('Trx ID cannot contain . # $ [ ] /', 'bad'); return; }
    const out = {
      trxId: trx,
      amount: Number($('#pmf_amount').value || 0),
      senderPhone: $('#pmf_senderPhone').value.trim(),
      method: $('#pmf_method').value,
      matched: $('#pmf_matched').checked,
      receivedAt: $('#pmf_receivedAt').value ? new Date($('#pmf_receivedAt').value).getTime() : Date.now(),
    };
    try {
      await put(`verified_payment_sms/${seg(trx)}`, out);
      if (key && key !== trx) await del(`verified_payment_sms/${seg(key)}`);
      toast('Payment SMS saved'); closeModal(); if (after) await after();
    } catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
  if (key) {
    $('#pmfDelete').addEventListener('click', async () => {
      if (!confirm(`Delete payment SMS ${key}?`)) return;
      try { await del(`verified_payment_sms/${seg(key)}`); toast('Deleted'); closeModal(); if (after) await after(); }
      catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
    });
  }
}

/* ---------- Community posts ---------- */
async function renderCommunityPosts() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head"><h3>Community posts</h3><div class="actions"><button class="btn ghost small" id="poReload">Reload</button><button class="btn primary small" id="poNew">+ New text post</button></div></div>
    <div class="tabs" id="poTabs"></div>
    <div class="toolbar"><input id="poSearch" class="inp" placeholder="Search key, user or text" value="${esc(S.postSearch)}"><span id="poCount" class="muted small"></span></div>
    <div id="poWrap"><div class="panel"><div class="table-wrap"><table class="tbl">
      <thead id="poHead"></thead><tbody id="poBody"><tr><td colspan="5"><span class="loading">Loading posts…</span></td></tr></tbody>
    </table></div></div></div>`;
  let keys = [];
  let latest = [];
  let liveKeys = [];
  const drawTabs = () => {
    const defs = [['latest', 'Latest 60'], ['live', 'Live feed'], ['all', 'All keys']];
    $('#poTabs').innerHTML = defs.map(([id, label]) => `<button class="tab ${S.postTab === id ? 'active' : ''}" data-tab="${id}">${label}</button>`).join('');
    $$('#poTabs .tab').forEach(b => b.addEventListener('click', () => { S.postTab = b.dataset.tab; draw(); }));
  };
  const draw = () => {
    const q = S.postSearch.trim().toLowerCase();
    if (S.postTab === 'latest') {
      const rows = latest.filter(p => !q || [p.key, p.text, p.message, p.userName, p.senderName, p.type, p.maskedPhone].some(v => String(v || '').toLowerCase().includes(q)));
      $('#poHead').innerHTML = '<tr><th>Key</th><th>Type</th><th>User</th><th>Text</th><th>Time</th></tr>';
      $('#poCount').textContent = `${rows.length} posts`;
      if (!rows.length) { $('#poBody').innerHTML = emptyRow(5, 'No posts match.'); return; }
      $('#poBody').innerHTML = rows.map(p => `<tr data-key="${esc(p.key)}">
        <td><code>${esc(shortText(p.key, 22))}</code></td>
        <td>${p.reqType ? `<span class="badge warn">LIVE ${esc(p.reqType)}</span>` : `<span class="badge">${esc(p.type || 'text')}</span>`}</td>
        <td>${esc(p.userName || p.senderName || '—')}</td>
        <td class="post-text">${esc(shortText(p.text || p.message || p.maskedPhone || '', 90))}</td>
        <td>${esc(fmtDate(p.timestamp || p.createdAt))}</td>
      </tr>`).join('');
    } else {
      $('#poHead').innerHTML = '<tr><th>Key</th><th>Type</th></tr>';
      const src = S.postTab === 'live' ? liveKeys : keys;
      const shown = q ? src.filter(k => k.toLowerCase().includes(q)) : src;
      $('#poCount').textContent = `${shown.length} keys`;
      if (!shown.length) { $('#poBody').innerHTML = emptyRow(2, 'No post keys match.'); return; }
      const list = S.postTab === 'live' ? shown.slice().reverse() : shown.slice().reverse();
      $('#poBody').innerHTML = list.slice(0, 250).map(k => `<tr data-key="${esc(k)}"><td><code>${esc(k)}</code></td><td>${k.startsWith('LIVE_') ? '<span class="badge warn">LIVE</span>' : '<span class="badge">POST</span>'}</td></tr>`).join('')
        + (shown.length > 250 ? `<tr><td colspan="2" class="empty">Showing first 250 of ${shown.length}. Use search to narrow down.</td></tr>` : '');
    }
  };
  const load = async () => {
    try {
      const [sh, latestData] = await Promise.all([
        getShallow('community_posts').catch(() => ({})),
        getQuery('community_posts.json?orderBy=%22%24key%22&limitToLast=60').catch(() => ({})),
      ]);
      keys = Object.keys(sh || {}).sort();
      liveKeys = keys.filter(k => k.startsWith('LIVE_'));
      latest = Object.entries(latestData || {}).map(([key, v]) => ({ key, ...(v || {}) })).sort((a, b) => (Number(b.timestamp || b.createdAt) || 0) - (Number(a.timestamp || a.createdAt) || 0));
      drawTabs();
      draw();
    } catch (err) { $('#poBody').innerHTML = emptyRow(5, 'Failed to load: ' + err.message); }
  };
  $('#poReload').addEventListener('click', async () => { await load(); toast('Posts reloaded'); });
  $('#poSearch').addEventListener('input', (e) => { S.postSearch = e.target.value; draw(); });
  $('#poNew').addEventListener('click', () => openPostModal(null, load));
  $('#poBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (tr) openPostModal(tr.dataset.key, load);
  });
  await load();
}
async function openPostModal(key, after) {
  let p = null;
  if (key) {
    try { p = await get(`community_posts/${seg(key)}`); } catch (err) { toast('Load failed: ' + err.message, 'bad'); return; }
    if (!p) { toast('Post not found', 'bad'); return; }
    if (typeof p !== 'object') { toast('Post is not an object: ' + String(p), 'bad'); return; }
  }
  const isNew = !key;
  const text = p ? (p.text ?? p.message ?? '') : '';
  const media = p && p.mediaData ? String(p.mediaData) : '';
  const metaRows = p ? Object.entries(p).filter(([k]) => !['text', 'message', 'mediaData'].includes(k) && typeof p[k] !== 'object').slice(0, 12) : [];
  const body = `
    <div class="path">${esc(isNew ? 'community_posts / new post' : `community_posts/${key}`)}</div>
    ${p ? `<div class="meta-grid">${metaRows.map(([k, v]) => `<div><span>${esc(k)}</span>${esc(String(v ?? '—'))}</div>`).join('')}</div>` : ''}
    ${media ? `<div class="note">Media attached: ${(media.length / 1024).toFixed(0)} KB</div>${/^data:image\//.test(media) && media.length < 250000 ? `<img class="preview-img" src="${esc(media)}" alt="post media">` : ''}` : ''}
    <div class="form-grid">
      ${isNew ? '<label class="field">User name<input id="pof_userName" class="inp" value="Admin"></label>' : ''}
      <label class="field full">Text / message<textarea id="pof_text" class="inp" rows="4">${esc(text)}</textarea></label>
    </div>`;
  const footer = `${key ? '<button id="pofDelete" class="btn danger">Delete</button>' : ''}<span class="spacer"></span><button class="btn ghost" data-close>Cancel</button><button id="pofSave" class="btn primary">${isNew ? 'Publish' : 'Save'}</button>`;
  openModal({ title: isNew ? 'New text post' : 'Community post', body, footer, wide: true });
  $('#pofSave').addEventListener('click', async () => {
    const val = $('#pof_text').value;
    try {
      if (isNew) {
        const now = Date.now();
        const id = '-P' + now.toString(36) + Math.random().toString(36).slice(2, 8);
        const out = {
          id, text: val, message: val, type: 'text', timestamp: now,
          userName: $('#pof_userName').value.trim() || 'Admin',
        };
        await put(`community_posts/${seg(id)}`, out);
      } else {
        await patch(`community_posts/${seg(key)}`, { text: val, ...(p && p.message !== undefined ? { message: val } : {}) });
      }
      toast(isNew ? 'Post published' : 'Post saved'); closeModal(); if (after) await after();
    } catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
  if (key) {
    $('#pofDelete').addEventListener('click', async () => {
      if (!confirm(`Delete post ${key}?`)) return;
      try { await del(`community_posts/${seg(key)}`); toast('Post deleted'); closeModal(); if (after) await after(); }
      catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
    });
  }
}

/* ---------- Chat moderation ---------- */
async function renderChatModeration() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head"><h3>Chat moderation</h3><div class="actions"><button class="btn ghost small" id="chReload">Reload</button></div></div>
    <div class="tabs" id="chTabs"></div>
    <div id="chPane"><div class="panel"><span class="loading">Loading…</span></div></div>`;
  let msgs = [];
  let muted = {};
  let blocked = {};
  let latest = [];
  const drawTabs = () => {
    const defs = [['messages', 'Community chat'], ['muted', 'Muted users'], ['blocked', 'Blocked DMs']];
    $('#chTabs').innerHTML = defs.map(([id, label]) => `<button class="tab ${S.chatTab === id ? 'active' : ''}" data-tab="${id}">${label}</button>`).join('');
    $$('#chTabs .tab').forEach(b => b.addEventListener('click', async () => { S.chatTab = b.dataset.tab; await load(); }));
  };
  const load = async () => {
    const pane = $('#chPane');
    pane.innerHTML = `<div class="panel panel-pad"><span class="loading">Loading…</span></div>`;
    try {
      if (S.chatTab === 'messages') {
        const [sh, latestData] = await Promise.all([
          getShallow('chat_messages').catch(() => ({})),
          getQuery('chat_messages.json?orderBy=%22%24key%22&limitToLast=40').catch(() => ({})),
          loadUsers().catch(() => ({})),
        ]);
        msgs = Object.keys(sh || {}).sort();
        latest = Object.entries(latestData || {}).map(([key, v]) => ({ key, ...(v || {}) })).sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
      } else if (S.chatTab === 'muted') {
        muted = (await get('chat_muted')) || {};
        await loadUsers().catch(() => ({}));
      } else {
        blocked = (await get('dm_blocked')) || {};
        await loadUsers().catch(() => ({}));
      }
      draw();
    } catch (err) { pane.innerHTML = `<div class="panel panel-pad"><div class="note">Failed to load: ${esc(err.message)}</div></div>`; }
  };
  const draw = () => {
    const pane = $('#chPane');
    const q = S.chatSearch.trim().toLowerCase();
    if (S.chatTab === 'messages') {
      const rows = latest.filter(m => !q || [m.key, m.senderName, m.senderUid, m.text, m.type].some(v => String(v || '').toLowerCase().includes(q)));
      pane.innerHTML = `
        <div class="panel panel-pad" style="margin-bottom:14px">
          <div class="sec-title" style="margin-top:0">Send message as admin</div>
          <div class="toolbar" style="margin-bottom:0">
            <input id="chSendText" class="inp" placeholder="Message to community chat…" style="max-width:none;flex:1">
            <button id="chSend" class="btn primary">Send</button>
          </div>
        </div>
        <div class="toolbar"><input id="chMsgSearch" class="inp" placeholder="Filter loaded messages" value="${esc(S.chatSearch)}"><span id="chMsgCount" class="muted small">${rows.length} of latest 40 · ${msgs.length} total</span></div>
        <div class="panel"><div class="table-wrap"><table class="tbl">
          <thead><tr><th>Time</th><th>Sender</th><th>Type</th><th>Message</th><th>Key</th></tr></thead>
          <tbody>${rows.length ? rows.map(m => `<tr data-key="${esc(m.key)}">
            <td>${esc(fmtDate(m.timestamp))}</td>
            <td><strong>${esc(m.senderName || '—')}</strong>${m.isAdmin ? ' <span class="badge info">ADMIN</span>' : ''}<div class="muted small"><code>${esc(shortText(m.senderUid || '', 14))}</code></div></td>
            <td>${esc(m.type || 'text')}${m.mediaData ? ` <span class="muted small">${(String(m.mediaData).length / 1024).toFixed(0)}KB</span>` : ''}</td>
            <td class="post-text">${esc(shortText(m.text || m.fileName || (m.mediaData ? '[media]' : ''), 90))}</td>
            <td><code>${esc(shortText(m.key, 20))}</code></td>
          </tr>`).join('') : emptyRow(5, 'No messages match.')}</tbody>
        </table></div></div>`;
      $('#chSend').addEventListener('click', async () => {
        const text = $('#chSendText').value.trim();
        if (!text) { toast('Type a message first', 'bad'); return; }
        const msgId = 'MSG_' + Date.now().toString(36).toUpperCase() + '_' + Math.random().toString(36).slice(2, 6).toUpperCase();
        const obj = { id: msgId, senderUid: S.uid, senderName: 'Admin', isAdmin: true, type: 'text', text, mediaData: '', timestamp: Date.now(), fileName: '', fileSize: '0', mimeType: '' };
        try { await put(`chat_messages/${seg(msgId)}`, obj); toast('Admin message sent'); await load(); }
        catch (err) { toast('Send failed: ' + err.message, 'bad'); }
      });
      $('#chMsgSearch').addEventListener('input', (e) => { S.chatSearch = e.target.value; draw(); });
      const tbody = pane.querySelector('tbody');
      if (tbody) tbody.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-key]'); if (tr) openChatMsgModal(tr.dataset.key, load); });
    } else {
      const isMuted = S.chatTab === 'muted';
      const data = isMuted ? muted : blocked;
      const ids = Object.keys(data || {}).sort();
      const shown = q ? ids.filter(id => id.toLowerCase().includes(q) || String(userNameOf(id)).toLowerCase().includes(q)) : ids;
      pane.innerHTML = `
        <div class="panel panel-pad" style="margin-bottom:14px">
          <div class="sec-title" style="margin-top:0">${isMuted ? 'Mute a user in community chat' : 'Block DMs from a user'}</div>
          <div class="toolbar" style="margin-bottom:0">
            <input id="chAddUid" class="inp" placeholder="User UID" style="max-width:none;flex:1">
            <button id="chAddBtn" class="btn primary">${isMuted ? 'Mute user' : 'Block DMs'}</button>
          </div>
        </div>
        <div class="toolbar"><input id="chUserSearch" class="inp" placeholder="Search UID or name" value="${esc(S.chatSearch)}"><span class="muted small">${shown.length} users</span></div>
        <div class="panel"><div class="table-wrap"><table class="tbl">
          <thead><tr><th>UID</th><th>User</th><th>Email</th><th></th></tr></thead>
          <tbody>${shown.length ? shown.map(id => {
            const u = (S.cache.users || {})[id] || {};
            return `<tr><td><code>${esc(id)}</code></td><td><strong>${esc(u.name || '—')}</strong></td><td>${esc(u.email || '—')}</td><td><button class="btn ok small" data-unset="${esc(id)}">${isMuted ? 'Unmute' : 'Unblock'}</button></td></tr>`;
          }).join('') : emptyRow(4, isMuted ? 'No muted users.' : 'No blocked DM users.')}</tbody>
        </table></div></div>`;
      $('#chUserSearch').addEventListener('input', (e) => { S.chatSearch = e.target.value; draw(); });
      const path = isMuted ? 'chat_muted' : 'dm_blocked';
      $('#chAddBtn').addEventListener('click', async () => {
        const uid = $('#chAddUid').value.trim();
        if (!uid) { toast('UID required', 'bad'); return; }
        try { await put(`${path}/${seg(uid)}`, true); toast(isMuted ? 'User muted' : 'DMs blocked'); await load(); }
        catch (err) { toast('Failed: ' + err.message, 'bad'); }
      });
      pane.querySelector('tbody').addEventListener('click', async (e) => {
        const b = e.target.closest('[data-unset]');
        if (!b) return;
        const uid = b.dataset.unset;
        try { await del(`${path}/${seg(uid)}`); toast(isMuted ? 'User unmuted' : 'DMs unblocked'); await load(); }
        catch (err) { toast('Failed: ' + err.message, 'bad'); }
      });
    }
  };
  $('#chReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  drawTabs();
  await load();
}
async function openChatMsgModal(key, after) {
  let m;
  try { m = await get(`chat_messages/${seg(key)}`); } catch (err) { toast('Load failed: ' + err.message, 'bad'); return; }
  if (!m) { toast('Message not found', 'bad'); return; }
  const media = m.mediaData ? String(m.mediaData) : '';
  const body = `
    <div class="meta-grid">
      <div><span>Sender</span>${esc(m.senderName || '—')}</div>
      <div><span>Sender UID</span><code>${esc(m.senderUid || '—')}</code></div>
      <div><span>Time</span>${esc(fmtDate(m.timestamp))}</div>
      <div><span>Type</span>${esc(m.type || 'text')}${m.isAdmin ? ' · admin' : ''}</div>
    </div>
    ${media ? `<div class="note">Media attached: ${(media.length / 1024).toFixed(0)} KB${m.fileName ? ' · ' + esc(m.fileName) : ''}</div>
      ${/^data:image\//.test(media) && media.length < 250000 ? `<img class="preview-img" src="${esc(media)}" alt="chat media">` : ''}
      ${/^data:audio\//.test(media) && media.length < 600000 ? `<audio controls src="${esc(media)}" style="width:100%;margin-bottom:10px"></audio>` : ''}` : ''}
    <div class="form-grid">
      <label class="field full">Text<textarea id="cmf_text" class="inp" rows="3">${esc(m.text || '')}</textarea></label>
    </div>`;
  const footer = `<button id="cmfDelete" class="btn danger">Delete</button>
    ${m.senderUid && !m.isAdmin ? '<button id="cmfMute" class="btn">Mute sender</button><button id="cmfBlock" class="btn">Block DM</button>' : ''}
    <span class="spacer"></span><button class="btn ghost" data-close>Cancel</button><button id="cmfSave" class="btn primary">Save text</button>`;
  openModal({ title: 'Chat message', body, footer, wide: true });
  $('#cmfSave').addEventListener('click', async () => {
    try { await patch(`chat_messages/${seg(key)}`, { text: $('#cmf_text').value }); toast('Message updated'); closeModal(); if (after) await after(); }
    catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
  $('#cmfDelete').addEventListener('click', async () => {
    if (!confirm('Delete this chat message permanently?')) return;
    try { await del(`chat_messages/${seg(key)}`); toast('Message deleted'); closeModal(); if (after) await after(); }
    catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
  });
  if (m.senderUid && !m.isAdmin) {
    $('#cmfMute').addEventListener('click', async () => {
      try { await put(`chat_muted/${seg(m.senderUid)}`, true); toast('Sender muted'); closeModal(); }
      catch (err) { toast('Failed: ' + err.message, 'bad'); }
    });
    $('#cmfBlock').addEventListener('click', async () => {
      try { await put(`dm_blocked/${seg(m.senderUid)}`, true); toast('Sender DMs blocked'); closeModal(); }
      catch (err) { toast('Failed: ' + err.message, 'bad'); }
    });
  }
}

/* ---------- Promo & referral codes ---------- */
async function renderPromoReferrals() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head"><h3>Promo &amp; referral codes</h3><div class="actions"><button class="btn ghost small" id="rfReload">Reload</button><button class="btn primary small" id="rfNew">+ New promo code</button></div></div>
    <div class="tabs" id="rfTabs"></div>
    <div class="toolbar"><input id="rfSearch" class="inp" placeholder="Search code, user, referrer" value="${esc(S.refSearch)}"><span id="rfCount" class="muted small"></span></div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead id="rfHead"></thead><tbody id="rfBody"><tr><td colspan="7"><span class="loading">Loading…</span></td></tr></tbody>
    </table></div></div>`;
  let codes = {};
  let referrals = {};
  const drawTabs = () => {
    const defs = [['promo', 'Promo codes'], ['codes', 'All refer codes'], ['log', 'Referral log']];
    $('#rfTabs').innerHTML = defs.map(([id, label]) => `<button class="tab ${S.refTab === id ? 'active' : ''}" data-tab="${id}">${label}</button>`).join('');
    $$('#rfTabs .tab').forEach(b => b.addEventListener('click', () => { S.refTab = b.dataset.tab; draw(); }));
  };
  const draw = () => {
    const q = S.refSearch.trim().toLowerCase();
    if (S.refTab === 'log') {
      $('#rfHead').innerHTML = '<tr><th>New user</th><th>Referrer</th><th>Code</th><th>Referrer bonus</th><th>Referee bonus</th><th>Status</th><th>Date</th></tr>';
      const rows = Object.entries(referrals).map(([key, d]) => ({ key, ...(d || {}) }))
        .filter(d => !q || [d.key, d.newUserName, d.newUserEmail, d.referrerUid, userNameOf(d.referrerUid), d.code, d.status].some(v => String(v || '').toLowerCase().includes(q)))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      $('#rfCount').textContent = `${rows.length} referrals`;
      $('#rfBody').innerHTML = rows.length ? rows.slice(0, 250).map(d => `<tr data-key="${esc(d.key)}" data-kind="log">
        <td><strong>${esc(d.newUserName || '—')}</strong><div class="muted small">${esc(d.newUserEmail || '')}</div></td>
        <td>${esc(userNameOf(d.referrerUid))}<div class="muted small"><code>${esc(shortText(d.referrerUid || '', 14))}</code></div></td>
        <td><code>${esc(d.code || '—')}</code></td>
        <td>${esc(String(d.referrerBonus ?? 0))}</td>
        <td>${esc(String(d.refereeBonus ?? 0))}</td>
        <td>${d.status === 'PAID' ? '<span class="badge ok">PAID</span>' : statusBadge(d.status)}</td>
        <td>${esc(fmtDate(d.createdAt))}</td>
      </tr>`).join('') : emptyRow(7, 'No referrals match.');
      return;
    }
    const all = Object.entries(codes).map(([key, d]) => ({ key, ...(d || {}) }));
    const rows = (S.refTab === 'promo' ? all.filter(d => d.type === 'ADMIN' || d.ownerUid === 'ADMIN') : all)
      .filter(d => !q || [d.key, d.code, d.ownerName, d.ownerUid, d.type].some(v => String(v || '').toLowerCase().includes(q)))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    $('#rfHead').innerHTML = '<tr><th>Code</th><th>Type</th><th>Owner</th><th>Bonus</th><th>Max uses</th><th>Used</th><th>Active</th></tr>';
    $('#rfCount').textContent = `${rows.length} codes`;
    $('#rfBody').innerHTML = rows.length ? rows.slice(0, 300).map(d => `<tr data-key="${esc(d.key)}" data-kind="code">
      <td><code>${esc(d.code || d.key)}</code></td>
      <td>${d.type === 'ADMIN' ? '<span class="badge info">PROMO</span>' : '<span class="badge">USER</span>'}</td>
      <td>${esc(d.ownerName || '—')}<div class="muted small">${esc(shortText(d.ownerUid || '', 16))}</div></td>
      <td>${esc(String(d.bonusAmount ?? '—'))}</td>
      <td>${esc(String(d.maxUses ?? '—'))}</td>
      <td>${esc(String(d.usedCount ?? 0))}</td>
      <td>${d.active === false ? '<span class="badge bad">OFF</span>' : '<span class="badge ok">ON</span>'}</td>
    </tr>`).join('') : emptyRow(7, 'No codes match.');
  };
  const load = async () => {
    try {
      [codes, referrals] = await Promise.all([get('refer_codes').catch(() => ({})), get('referrals').catch(() => ({})), loadUsers().catch(() => ({}))]);
      codes = codes || {}; referrals = referrals || {};
      drawTabs(); draw();
    } catch (err) { $('#rfBody').innerHTML = emptyRow(7, 'Failed to load: ' + err.message); }
  };
  $('#rfReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  $('#rfSearch').addEventListener('input', (e) => { S.refSearch = e.target.value; draw(); });
  $('#rfNew').addEventListener('click', () => openCodeModal(null, load));
  $('#rfBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (!tr) return;
    const key = tr.dataset.key;
    if (tr.dataset.kind === 'log') {
      openJsonModal('Referral · ' + key, referrals[key], {
        path: `referrals/${key}`,
        onSave: async (d) => { await put(`referrals/${seg(key)}`, d); referrals[key] = d; draw(); },
        onDelete: async () => { await del(`referrals/${seg(key)}`); delete referrals[key]; draw(); },
      });
    } else openCodeModal(key, load, codes[key]);
  });
  await load();
}
function openCodeModal(key, after, existing) {
  const d = existing || { code: '', type: 'ADMIN', ownerName: 'Admin Promo', ownerUid: 'ADMIN', bonusAmount: 10, maxUses: 1, usedCount: 0, active: true };
  const body = `
    <div class="path">${esc(key ? `refer_codes/${key}` : 'refer_codes / new promo code')}</div>
    <div class="form-grid">
      <label class="field">Code (letters & numbers)<input id="rcf_code" class="inp" value="${esc(d.code || key || '')}" ${key && d.type !== 'ADMIN' ? '' : ''}></label>
      <label class="field">Type<select id="rcf_type" class="inp">${['ADMIN', 'USER'].map(t => `<option value="${t}" ${String(d.type || 'ADMIN') === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="field">Owner name<input id="rcf_ownerName" class="inp" value="${esc(d.ownerName || '')}"></label>
      <label class="field">Owner UID<input id="rcf_ownerUid" class="inp" value="${esc(d.ownerUid || (d.type === 'ADMIN' ? 'ADMIN' : ''))}"></label>
      <label class="field">Bonus amount<input id="rcf_bonusAmount" class="inp" type="number" step="any" value="${esc(d.bonusAmount ?? 0)}"></label>
      <label class="field">Max uses (0 = unlimited)<input id="rcf_maxUses" class="inp" type="number" step="1" value="${esc(d.maxUses ?? 0)}"></label>
      <label class="field">Used count<input id="rcf_usedCount" class="inp" type="number" step="1" value="${esc(d.usedCount ?? 0)}"></label>
      <label class="check-row" style="align-self:end"><input type="checkbox" id="rcf_active" ${d.active === false ? '' : 'checked'}> Active</label>
    </div>
    <div class="note" style="margin-top:12px">Promo code (ADMIN type) অ্যাপের Promo Redeem বক্সে ব্যবহার করা যায় এবং bonusAmount সরাসরি user balance-এ যোগ হয়।</div>`;
  const footer = `${key ? '<button id="rcfDelete" class="btn danger">Delete</button>' : ''}<span class="spacer"></span><button class="btn ghost" data-close>Cancel</button><button id="rcfSave" class="btn primary">Save</button>`;
  openModal({ title: key ? 'Code · ' + key : 'New promo code', body, footer, wide: true });
  $('#rcfSave').addEventListener('click', async () => {
    const newKey = ($('#rcf_code').value || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!newKey) { toast('Enter a valid code (A-Z, 0-9)', 'bad'); return; }
    const type = $('#rcf_type').value;
    const ownerUid = $('#rcf_ownerUid').value.trim() || (type === 'ADMIN' ? 'ADMIN' : '');
    if (!ownerUid) { toast('Owner UID required for user code', 'bad'); return; }
    const out = {
      code: newKey, type, ownerName: $('#rcf_ownerName').value.trim() || (type === 'ADMIN' ? 'Admin Promo' : 'User'),
      ownerUid, bonusAmount: Number($('#rcf_bonusAmount').value || 0), maxUses: Number($('#rcf_maxUses').value || 0),
      usedCount: Number($('#rcf_usedCount').value || 0), active: $('#rcf_active').checked,
      createdAt: existing && existing.createdAt ? existing.createdAt : Date.now(),
    };
    try {
      await put(`refer_codes/${seg(newKey)}`, out);
      if (key && key !== newKey) {
        if (confirm(`Code changed from ${key} to ${newKey}. Delete the old code ${key}?`)) {
          await del(`refer_codes/${seg(key)}`);
        }
      }
      toast('Code saved'); closeModal(); if (after) await after();
    } catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
  if (key) {
    $('#rcfDelete').addEventListener('click', async () => {
      if (!confirm(`Delete code ${key}? Users will no longer be able to redeem or sign up with it.`)) return;
      try { await del(`refer_codes/${seg(key)}`); toast('Code deleted'); closeModal(); if (after) await after(); }
      catch (err) { toast('Delete failed: ' + err.message, 'bad'); }
    });
  }
}

/* ---------- Admins ---------- */
async function renderAdmins() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head"><h3>Admins</h3><div class="actions"><button class="btn ghost small" id="adReload">Reload</button></div></div>
    <div class="panel panel-pad" style="margin-bottom:14px">
      <div class="sec-title" style="margin-top:0">Add admin UID</div>
      <div class="toolbar" style="margin-bottom:0">
        <input id="adNewUid" class="inp" placeholder="Firebase user UID" style="max-width:none;flex:1">
        <button id="adAdd" class="btn primary">Add admin</button>
      </div>
    </div>
    <div class="panel" style="margin-bottom:14px"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Admin UID</th><th>Value</th><th></th></tr></thead>
      <tbody id="adBody"><tr><td colspan="3"><span class="loading">Loading…</span></td></tr></tbody>
    </table></div></div>
    <div class="panel panel-pad">
      <div class="sec-title" style="margin-top:0">Branding admin identity</div>
      <div class="form-grid">
        <label class="field">Admin name<input id="adBrandName" class="inp" placeholder="Admin"></label>
        <label class="field">Primary admin UID<input id="adBrandUid" class="inp" placeholder="admin uid"></label>
      </div>
      <div class="settings-foot"><span class="muted small">portal_settings.branding এ সেভ হবে।</span><button class="btn primary" id="adBrandSave">Save branding</button></div>
    </div>`;
  let data = {};
  let branding = {};
  const draw = () => {
    const ids = Object.keys(data || {});
    if (!ids.length) { $('#adBody').innerHTML = emptyRow(3, 'No admins in /admins.'); return; }
    $('#adBody').innerHTML = ids.map(uid => `<tr>
      <td><code>${esc(uid)}</code>${uid === S.uid ? ' <span class="badge info">YOU</span>' : ''}</td>
      <td>${typeof data[uid] === 'object' ? '<span class="badge ok">OBJECT</span>' : esc(String(data[uid]))}</td>
      <td>${uid === S.uid ? '<span class="muted small">current session</span>' : `<button class="btn danger small" data-remove="${esc(uid)}">Remove</button>`}</td>
    </tr>`).join('');
    $$('#adBody [data-remove]').forEach(b => b.addEventListener('click', async () => {
      const uid = b.dataset.remove;
      if (!confirm(`Remove admin ${uid}? They will not be able to sign in to this panel.`)) return;
      try { await del(`admins/${seg(uid)}`); delete data[uid]; toast('Admin removed'); draw(); }
      catch (err) { toast('Remove failed: ' + err.message, 'bad'); }
    }));
  };
  const load = async () => {
    try {
      const [adm, ps] = await Promise.all([get('admins'), get('portal_settings/branding').catch(() => ({}))]);
      data = adm || {}; branding = ps || {};
      $('#adBrandName').value = branding.admin_name || '';
      $('#adBrandUid').value = branding.admin_uid || '';
      draw();
    } catch (err) { $('#adBody').innerHTML = emptyRow(3, 'Failed to load: ' + err.message); }
  };
  $('#adReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  $('#adAdd').addEventListener('click', async () => {
    const uid = $('#adNewUid').value.trim();
    if (!uid) { toast('UID required', 'bad'); return; }
    if (/[.#$\[\]\/]/.test(uid)) { toast('Invalid UID', 'bad'); return; }
    if (!confirm(`Add ${uid} as admin?`)) return;
    try { await put(`admins/${seg(uid)}`, true); data[uid] = true; $('#adNewUid').value = ''; toast('Admin added'); draw(); }
    catch (err) { toast('Add failed: ' + err.message, 'bad'); }
  });
  $('#adBrandSave').addEventListener('click', async () => {
    const out = { ...branding, admin_name: $('#adBrandName').value.trim(), admin_uid: $('#adBrandUid').value.trim() };
    try { await patch('portal_settings/branding', out); branding = out; toast('Branding saved'); }
    catch (err) { toast('Save failed: ' + err.message, 'bad'); }
  });
  await load();
}

/* ---------- Call devices ---------- */
async function renderCallDevices() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head"><h3>Admin call devices</h3><div class="actions"><button class="btn ghost small" id="cdReload">Reload</button></div></div>
    <div class="note">এই ডিভাইসগুলো admin call / bulk SMS gateway হিসেবে কাজ করে। Online ও permission স্টেটাস এখানে দেখুন।</div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Device</th><th>Model</th><th>Admin UID</th><th>Online</th><th>Permissions</th><th>Last seen</th></tr></thead>
      <tbody id="cdBody"><tr><td colspan="6"><span class="loading">Loading…</span></td></tr></tbody>
    </table></div></div>`;
  let data = {};
  const draw = () => {
    const rows = Object.entries(data).map(([key, d]) => ({ key, ...(d || {}) })).sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0));
    if (!rows.length) { $('#cdBody').innerHTML = emptyRow(6, 'No admin call devices registered.'); return; }
    $('#cdBody').innerHTML = rows.map(d => {
      const online = d.online && (Date.now() - Number(d.lastSeenAt || 0) < 10 * 60 * 1000);
      const flags = [
        d.hasCallPermissions ? 'call ok' : 'call missing',
        d.hasSendSmsPermission ? 'sms ok' : 'sms missing',
        d.isDefaultDialer ? 'dialer' : '',
        d.silenceCallSound ? 'silent' : '',
        d.deferDuringMedia ? 'defer' : '',
      ].filter(Boolean).join(' · ');
      return `<tr data-key="${esc(d.key)}">
        <td><code>${esc(d.deviceId || d.key)}</code></td>
        <td>${esc(d.model || '—')}</td>
        <td><code>${esc(shortText(d.adminUid || '', 14))}</code></td>
        <td><span class="online-dot ${online ? 'on' : ''}"></span>${online ? 'ONLINE' : 'offline'}</td>
        <td class="muted small">${esc(flags || '—')}</td>
        <td>${esc(fmtDate(d.lastSeenAt))}</td>
      </tr>`;
    }).join('');
  };
  const load = async () => {
    try { data = (await get('admin_call_devices')) || {}; draw(); }
    catch (err) { $('#cdBody').innerHTML = emptyRow(6, 'Failed to load: ' + err.message); }
  };
  $('#cdReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  $('#cdBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (!tr) return;
    const key = tr.dataset.key;
    openJsonModal('Call device · ' + key, data[key], {
      path: `admin_call_devices/${key}`,
      onSave: async (d) => { await put(`admin_call_devices/${seg(key)}`, d); data[key] = d; draw(); },
      onDelete: async () => { await del(`admin_call_devices/${seg(key)}`); delete data[key]; draw(); },
    });
  });
  await load();
}

/* ---------- Audit logs ---------- */
async function renderAuditLogs() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head"><h3>Admin audit logs</h3><div class="actions"><button class="btn ghost small" id="auReload">Reload</button><button class="btn danger small" id="auClear">Clear all</button></div></div>
    <div class="toolbar"><input id="auSearch" class="inp" placeholder="Search action, admin, details" value="${esc(S.auditSearch)}"><span id="auCount" class="muted small"></span></div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Time</th><th>Action</th><th>Admin</th><th>Details</th><th>Key</th></tr></thead>
      <tbody id="auBody"><tr><td colspan="5"><span class="loading">Loading…</span></td></tr></tbody>
    </table></div></div>`;
  let data = {};
  const draw = () => {
    const q = S.auditSearch.trim().toLowerCase();
    const rows = Object.entries(data).map(([key, d]) => ({ key, ...(d || {}) }))
      .filter(d => !q || [d.key, d.action, d.admin, d.details, d.timeStr].some(v => String(v || '').toLowerCase().includes(q)))
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    $('#auCount').textContent = `${rows.length} of ${Object.keys(data).length} logs`;
    if (!rows.length) { $('#auBody').innerHTML = emptyRow(5, 'No audit logs match.'); return; }
    $('#auBody').innerHTML = rows.slice(0, 250).map(d => `<tr data-key="${esc(d.key)}">
      <td>${esc(fmtDate(d.timestamp))}</td>
      <td><strong>${esc(d.action || '—')}</strong></td>
      <td>${esc(d.admin || '—')}</td>
      <td class="ell">${esc(shortText(d.details, 60))}</td>
      <td><code>${esc(shortText(d.key, 18))}</code></td>
    </tr>`).join('') + (rows.length > 250 ? `<tr><td colspan="5" class="empty">Showing first 250 of ${rows.length}. Use search to narrow down.</td></tr>` : '');
  };
  const load = async () => {
    try { data = (await get('admin_audit_logs')) || {}; draw(); }
    catch (err) { $('#auBody').innerHTML = emptyRow(5, 'Failed to load: ' + err.message); }
  };
  $('#auReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  $('#auSearch').addEventListener('input', (e) => { S.auditSearch = e.target.value; draw(); });
  $('#auClear').addEventListener('click', async () => {
    if (!confirm('Delete ALL admin audit logs permanently?')) return;
    try { await del('admin_audit_logs'); data = {}; toast('Audit logs cleared'); draw(); }
    catch (err) { toast('Clear failed: ' + err.message, 'bad'); }
  });
  $('#auBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (!tr) return;
    const key = tr.dataset.key;
    openJsonModal('Audit log · ' + key, data[key], {
      path: `admin_audit_logs/${key}`,
      onSave: async (d) => { await put(`admin_audit_logs/${seg(key)}`, d); data[key] = d; draw(); },
      onDelete: async () => { await del(`admin_audit_logs/${seg(key)}`); delete data[key]; draw(); },
    });
  });
  await load();
}

/* ---------- Deleted accounts ---------- */
async function renderDeletedAccounts() {
  const view = $('#view');
  view.innerHTML = `
    <div class="page-head"><h3>Deleted accounts</h3><div class="actions"><button class="btn ghost small" id="dlReload">Reload</button></div></div>
    <div class="note">Tombstone থাকলে ওই UID লগইন করলে অ্যাকাউন্ট পার্মানেন্টলি ডিলিট হয়ে যায়। Tombstone সরালে ওই UID আর ডিলিট হবে না।</div>
    <div class="panel panel-pad" style="margin-bottom:14px">
      <div class="toolbar" style="margin-bottom:0">
        <input id="dlUid" class="inp" placeholder="Firebase user UID" style="max-width:none;flex:1">
        <button id="dlAdd" class="btn primary">Add tombstone</button>
      </div>
    </div>
    <div class="panel"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>UID</th><th>Value</th><th></th></tr></thead>
      <tbody id="dlBody"><tr><td colspan="3"><span class="loading">Loading…</span></td></tr></tbody>
    </table></div></div>`;
  let data = {};
  const draw = () => {
    const ids = Object.keys(data || {}).sort();
    if (!ids.length) { $('#dlBody').innerHTML = emptyRow(3, 'No deleted account tombstones.'); return; }
    $('#dlBody').innerHTML = ids.map(uid => `<tr>
      <td><code>${esc(uid)}</code></td>
      <td>${typeof data[uid] === 'object' ? `<code>${esc(JSON.stringify(data[uid]).slice(0, 80))}</code>` : esc(String(data[uid]))}</td>
      <td><button class="btn danger small" data-remove="${esc(uid)}">Remove tombstone</button></td>
    </tr>`).join('');
    $$('#dlBody [data-remove]').forEach(b => b.addEventListener('click', async () => {
      const uid = b.dataset.remove;
      if (!confirm(`Remove tombstone for ${uid}?`)) return;
      try { await del(`deleted_accounts/${seg(uid)}`); delete data[uid]; toast('Tombstone removed'); draw(); }
      catch (err) { toast('Remove failed: ' + err.message, 'bad'); }
    }));
  };
  const load = async () => {
    try { data = (await get('deleted_accounts')) || {}; draw(); }
    catch (err) { $('#dlBody').innerHTML = emptyRow(3, 'Failed to load: ' + err.message); }
  };
  $('#dlReload').addEventListener('click', async () => { await load(); toast('Reloaded'); });
  $('#dlAdd').addEventListener('click', async () => {
    const uid = $('#dlUid').value.trim();
    if (!uid) { toast('UID required', 'bad'); return; }
    if (/[.#$\[\]\/]/.test(uid)) { toast('Invalid UID', 'bad'); return; }
    if (!confirm(`Add deletion tombstone for ${uid}? That user will be deleted on next login.`)) return;
    try { await put(`deleted_accounts/${seg(uid)}`, true); data[uid] = true; $('#dlUid').value = ''; toast('Tombstone added'); draw(); }
    catch (err) { toast('Add failed: ' + err.message, 'bad'); }
  });
  await load();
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
async function enterApp(uid) {
  S.uid = uid;
  try { localStorage.setItem('sbadmin_uid', uid); } catch (_) {}
  $('#loginScreen').classList.add('hidden');
  $('#app').classList.remove('hidden');
  $('#sideUid').textContent = uid;
  $('#sideUid').title = uid;
  buildNav();
  go('dashboard');
}
async function tryLogin(email, password, silent = false) {
  email = String(email || '').trim();
  password = String(password || '');
  const errEl = $('#loginErr');
  if (!silent) {
    errEl.textContent = '';
    if (!email) { errEl.textContent = 'Enter your admin email.'; return false; }
    if (!password) { errEl.textContent = 'Enter your password.'; return false; }
    $('#loginBtn').disabled = true; $('#loginBtn').textContent = 'Signing in…';
  }
  try {
    if (!silent) await authSignIn(email, password);
    else {
      const tok = await validToken();
      if (!tok) throw new Error('Session expired. Sign in again.');
    }
    const uid = AUTH.uid;
    if (!(await isAdminAccount(uid))) throw new Error('This account is not an admin.');
    try { localStorage.setItem('sbadmin_email', email || AUTH.email || ''); } catch (_) {}
    await enterApp(uid);
    return true;
  } catch (err) {
    if (!silent) errEl.textContent = err.message || 'Sign-in failed.';
    else { clearAuth(); $('#loginErr').textContent = 'Session expired. Sign in again.'; }
    return false;
  } finally {
    if (!silent) { $('#loginBtn').disabled = false; $('#loginBtn').textContent = 'Sign in'; }
  }
}
async function tryAutoLogin() {
  const savedAuth = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
  const savedEmail = localStorage.getItem('sbadmin_email') || 'admin@app.com';
  $('#loginEmail').value = savedEmail;
  if (!savedAuth || !savedAuth.refreshToken) return;
  $('#loginBtn').disabled = true; $('#loginBtn').textContent = 'Restoring session…';
  const ok = await tryLogin(savedEmail, '', true);
  $('#loginBtn').disabled = false; $('#loginBtn').textContent = 'Sign in';
  if (!ok) clearAuth();
}
function logout() {
  clearAuth();
  S.uid = null;
  S.cache = {};
  $('#app').classList.add('hidden');
  $('#loginScreen').classList.remove('hidden');
  $('#loginPass').value = '';
  $('#loginErr').textContent = '';
  closeModal();
}

function boot() {
  loadAuth();
  tryAutoLogin();
  $('#loginBtn').addEventListener('click', () => tryLogin($('#loginEmail').value, $('#loginPass').value));
  $('#loginPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') tryLogin($('#loginEmail').value, $('#loginPass').value); });
  $('#loginEmail').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#loginPass').focus(); });
  const forgot = $('#forgotBtn');
  if (forgot) forgot.addEventListener('click', async () => {
    const errEl = $('#loginErr');
    const email = $('#loginEmail').value;
    errEl.style.color = 'var(--muted)';
    errEl.textContent = 'Sending reset email…';
    try { await authSendReset(email); errEl.textContent = 'Password reset link sent to ' + email.trim().toLowerCase() + '. Check inbox/spam.'; }
    catch (err) { errEl.style.color = 'var(--red)'; errEl.textContent = err.message || 'Could not send reset email.'; }
  });
  $('#logoutBtn').addEventListener('click', logout);
  $('#menuBtn').addEventListener('click', openSidebar);
  $('#backdrop').addEventListener('click', closeSidebar);
  $('#refreshBtn').addEventListener('click', refreshCurrent);
}
boot();

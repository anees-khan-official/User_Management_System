/* ── Helpers & XSS Prevention ── */
function esc(str) {
  if (str === null || str === undefined) return '';
  const div = document.createElement('div');
  div.textContent = String(str);
  return div.innerHTML;
}

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const PAGE_TITLES = {
  'dashboard': 'Dashboard',
  'users': 'Users',
  'add-user': 'Add User',
  'app-info': 'Application Info'
};

/* ── Theme (Light / Dark Mode) ── */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const icon = theme === 'dark' ? '☀' : '☽';
  const btn = $('#themeToggle');
  const loginBtn = $('#loginThemeToggle');
  const userBtn = $('#userThemeToggle');
  if (btn) btn.textContent = icon;
  if (loginBtn) loginBtn.textContent = icon;
  if (userBtn) userBtn.textContent = icon;
  localStorage.setItem('ums_theme', theme);
}

applyTheme(localStorage.getItem('ums_theme') || 'light');

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

$('#themeToggle').addEventListener('click', toggleTheme);
if ($('#loginThemeToggle')) {
  $('#loginThemeToggle').addEventListener('click', toggleTheme);
}
if ($('#adminLoginThemeToggle')) {
  $('#adminLoginThemeToggle').addEventListener('click', toggleTheme);
}
if ($('#userThemeToggle')) {
  $('#userThemeToggle').addEventListener('click', toggleTheme);
}

/* ── API Client ── */
const API_BASE = ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && window.location.port === '3000')
  ? 'http://localhost:8081'
  : (window.location.port === '8060' ? '/app' : '');
let USERS_PATH = null;

/* ── Auth state: access token lives ONLY in memory (never localStorage) ── */
let accessToken = null;
let currentAccount = null;   // { name, email, role }
let refreshPromise = null;   // shared, so parallel 401s trigger only one refresh

async function rawFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (accessToken) headers['Authorization'] = 'Bearer ' + accessToken;
  const res = await fetch(API_BASE + path, { ...options, headers, credentials: 'include' });
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const body = isJson ? await res.json() : null;
  return { ok: res.ok, status: res.status, body };
}

/* Uses the HttpOnly refresh cookie to get a new access token. */
function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(API_BASE + '/api/auth/refresh', { method: 'POST', credentials: 'include' });
        if (!res.ok) return false;
        const body = await res.json();
        accessToken = body.accessToken;
        currentAccount = body.account;
        return true;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function api(path, options) {
  let r = await rawFetch(path, options);
  const isAuthCall = path.startsWith('/api/auth/');
  if (r.status === 401 && !isAuthCall && accessToken) {
    // Access token expired → refresh once, then retry the original request
    if (await refreshAccessToken()) {
      r = await rawFetch(path, options);
    } else {
      sessionExpired();
    }
  }
  return r;
}

async function resolveUsersPath() {
  if (USERS_PATH) return USERS_PATH;
  try {
    const r = await api('/');
    if (r.ok && Array.isArray(r.body)) {
      USERS_PATH = '/';
      return USERS_PATH;
    }
  } catch {
    // fallback below
  }
  USERS_PATH = '/api/users';
  return USERS_PATH;
}

async function usersApi(subPath = '', options) {
  const base = await resolveUsersPath();
  const fullPath = base === '/' ? (subPath || '/') : base + subPath;
  return api(fullPath, options);
}

/* ── Toast Notifications ── */
function toast(message, isError = false) {
  const container = $('#toastContainer');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = (isError ? '✕ ' : '✓ ') + message;
  container.appendChild(el);

  setTimeout(() => {
    el.classList.add('out');
    el.addEventListener('animationend', () => el.remove());
  }, 3200);
}

/* ── Navigation & Mobile Sidebar ── */
const sidebar = $('#sidebar');
const backdrop = $('#sidebarBackdrop');

function closeSidebar() {
  sidebar.classList.remove('open');
  backdrop.classList.remove('open');
}

$('#menuToggle').addEventListener('click', () => {
  sidebar.classList.toggle('open');
  backdrop.classList.toggle('open');
});
backdrop.addEventListener('click', closeSidebar);

function showPage(pageName) {
  $$('.nav-item, .bottom-nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.page === pageName);
  });
  $$('.page').forEach(section => {
    section.classList.toggle('active', section.id === 'page-' + pageName);
  });
  $('#topbarTitle').textContent = PAGE_TITLES[pageName] || 'Dashboard';
  closeSidebar();

  if (pageName === 'dashboard') refreshDashboard();
  if (pageName === 'users') loadUsers();
  if (pageName === 'add-user') $('#inputName').focus();
  if (pageName === 'app-info') loadAppInfo();
}

$$('.nav-item, .bottom-nav-item').forEach(btn => {
  btn.addEventListener('click', () => showPage(btn.dataset.page));
});

$('#topbarAddBtn').addEventListener('click', () => showPage('add-user'));
$('#quickAddUserBtn').addEventListener('click', () => showPage('add-user'));
$('#usersPageAddBtn').addEventListener('click', () => showPage('add-user'));
$('#viewAllUsersBtn').addEventListener('click', () => showPage('users'));

/* ── Health Status Sync ── */
function updateHealthIndicators(isUp, dbStatus) {
  const pill = $('#topbarHealthPill');
  const side = $('#sidebarStatus');

  if (isUp) {
    pill.textContent = '✓ API UP';
    side.innerHTML = '<span class="status-symbol">✓</span><span>System Online</span>';
  } else {
    pill.textContent = '✕ API DOWN';
    side.innerHTML = '<span class="status-symbol">✕</span><span>System Offline</span>';
  }

  const dbHint = $('#statDbHint');
  if (dbHint) {
    dbHint.textContent = dbStatus === 'UP' ? 'Database: Connected' : 'Database: Disconnected';
  }
}

/* ── A. Dashboard ── */
let dashTimer = null;

async function refreshDashboard() {
  const statUsers = $('#statUsers');
  const statStatus = $('#statStatus');
  const statVersion = $('#statVersion');
  const statEnv = $('#statEnv');
  const statUpdated = $('#statUpdated');

  let healthUp = false;
  let dbStatus = 'DOWN';

  try {
    const h = await api('/health');
    healthUp = h.ok && h.body?.status === 'UP';
    dbStatus = h.body?.database || (healthUp ? 'UP' : 'DOWN');
    statStatus.textContent = healthUp ? '✓ UP' : '✕ DOWN';
  } catch {
    statStatus.textContent = '✕ DOWN';
  }
  updateHealthIndicators(healthUp, dbStatus);

  try {
    const info = await api('/api/info');
    if (info.ok && info.body) {
      statVersion.textContent = info.body.version || '—';
      statEnv.textContent = info.body.environment || '—';
    } else {
      statVersion.textContent = '—';
      statEnv.textContent = '—';
    }
  } catch {
    statVersion.textContent = '—';
    statEnv.textContent = '—';
  }

  await loadDashboardUsers(statUsers);
  statUpdated.textContent = 'Updated ' + new Date().toLocaleTimeString();

  clearInterval(dashTimer);
  dashTimer = setInterval(refreshDashboard, 10000);
}

async function loadDashboardUsers(statUsersEl) {
  const loading = $('#dashUsersLoading');
  const empty = $('#dashUsersEmpty');
  const wrap = $('#dashUsersTableWrap');
  const tbody = $('#dashUsersBody');

  try {
    const r = await usersApi();
    loading.classList.add('hidden');

    if (!r.ok || !Array.isArray(r.body)) {
      statUsersEl.textContent = '—';
      wrap.classList.add('hidden');
      empty.textContent = '✕ Unable to load users from API.';
      empty.classList.remove('hidden');
      return;
    }

    const users = r.body;
    statUsersEl.textContent = String(users.length);

    if (users.length === 0) {
      wrap.classList.add('hidden');
      empty.textContent = 'No users registered yet. Click "+ Quick Add User" to create one.';
      empty.classList.remove('hidden');
      return;
    }

    empty.classList.add('hidden');
    const recent = [...users].slice(-5).reverse();
    tbody.innerHTML = recent.map(u => `
      <tr>
        <td>#${esc(u.id)}</td>
        <td>${esc(u.name)}</td>
        <td>${esc(u.email)}</td>
        <td>${esc(u.age)}</td>
        <td>
          <div class="row-actions">
            <button class="btn btn-secondary btn-sm" onclick="viewUser(${Number(u.id)})">View</button>
            <button class="btn btn-secondary btn-sm" onclick="openEditUser(${Number(u.id)})">Edit</button>
          </div>
        </td>
      </tr>
    `).join('');
    wrap.classList.remove('hidden');
  } catch {
    loading.classList.add('hidden');
    statUsersEl.textContent = '—';
    wrap.classList.add('hidden');
    empty.textContent = '✕ Backend API is unreachable.';
    empty.classList.remove('hidden');
  }
}

$('#refreshDashBtn').addEventListener('click', refreshDashboard);

/* ── B. Users Management ── */
let cachedUsers = [];

async function loadUsers() {
  const loading = $('#usersLoading');
  const empty = $('#usersEmpty');
  const wrap = $('#usersTableWrap');

  wrap.classList.add('hidden');
  empty.classList.add('hidden');
  loading.classList.remove('hidden');

  try {
    const r = await usersApi();
    loading.classList.add('hidden');

    if (!r.ok || !Array.isArray(r.body)) {
      empty.textContent = '✕ Failed to load users.';
      empty.classList.remove('hidden');
      return;
    }

    cachedUsers = r.body;
    applySearchFilter();
  } catch {
    loading.classList.add('hidden');
    empty.textContent = '✕ Backend API is unreachable.';
    empty.classList.remove('hidden');
  }
}

function applySearchFilter() {
  const query = $('#searchInput').value.trim().toLowerCase();
  const filtered = !query
    ? cachedUsers
    : cachedUsers.filter(u =>
      u.name.toLowerCase().includes(query) ||
      u.email.toLowerCase().includes(query)
    );
  renderUsersTable(filtered);
}

function renderUsersTable(list) {
  const empty = $('#usersEmpty');
  const wrap = $('#usersTableWrap');
  const tbody = $('#usersBody');

  if (list.length === 0) {
    wrap.classList.add('hidden');
    empty.textContent = cachedUsers.length === 0 ? 'No users yet.' : 'No matching users found.';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  tbody.innerHTML = list.map(u => `
    <tr>
      <td>#${esc(u.id)}</td>
      <td>${esc(u.name)}</td>
      <td>${esc(u.email)}</td>
      <td>${esc(u.age)}</td>
      <td>
        <div class="row-actions">
          <button class="btn btn-secondary btn-sm" onclick="viewUser(${Number(u.id)})">View</button>
          <button class="btn btn-secondary btn-sm" onclick="openEditUser(${Number(u.id)})">Edit</button>
          <button class="btn btn-secondary btn-sm" onclick="promptDeleteUser(${Number(u.id)}, '${esc(u.name).replace(/'/g, '&#39;')}')">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
  wrap.classList.remove('hidden');
}

$('#searchInput').addEventListener('input', applySearchFilter);
$('#refreshUsersBtn').addEventListener('click', loadUsers);

$('#findIdBtn').addEventListener('click', () => {
  const id = $('#findIdInput').value.trim();
  if (!id) {
    toast('Enter a user ID to lookup', true);
    return;
  }
  viewUser(id);
});

$('#findIdInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('#findIdBtn').click();
});

/* ── Shared User Validation ── */
function validateUserInput(name, email, ageRaw) {
  const age = Number(ageRaw);
  const errors = {};
  if (!name) errors.name = '✕ Full name is required';
  else if (name.length > 100) errors.name = '✕ Name must not exceed 100 characters';

  if (!email) errors.email = '✕ Email address is required';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = '✕ Enter a valid email address';

  if (!ageRaw || isNaN(age) || !Number.isInteger(age) || age < 1 || age > 150) {
    errors.age = '✕ Age must be a whole number between 1 and 150';
  }
  return { valid: Object.keys(errors).length === 0, errors, age };
}

/* ── C. Add User Form ── */
function clearFormErrors() {
  $('#errName').textContent = '';
  $('#errEmail').textContent = '';
  $('#errAge').textContent = '';
  $('#formApiError').textContent = '';
  $('#formApiError').classList.add('hidden');
}

function resetUserForm() {
  $('#addUserForm').reset();
  clearFormErrors();
  $('#submitUserBtn').disabled = false;
  $('#submitUserBtn').textContent = 'Save User';
}

$('#resetUserBtn').addEventListener('click', resetUserForm);

$('#addUserForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  clearFormErrors();

  const name = $('#inputName').value.trim();
  const email = $('#inputEmail').value.trim();
  const ageRaw = $('#inputAge').value.trim();
  const password = $('#inputPassword') ? $('#inputPassword').value : '';
  const { valid, errors, age } = validateUserInput(name, email, ageRaw);

  if ($('#errPassword')) $('#errPassword').textContent = '';

  if (!valid) {
    if (errors.name) $('#errName').textContent = errors.name;
    if (errors.email) $('#errEmail').textContent = errors.email;
    if (errors.age) $('#errAge').textContent = errors.age;
    return;
  }
  if (!password || password.length < 6) {
    if ($('#errPassword')) $('#errPassword').textContent = '✕ Password must be at least 6 characters';
    return;
  }

  const btn = $('#submitUserBtn');
  btn.disabled = true;
  btn.textContent = 'Saving…';

  try {
    const r = await usersApi('', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, age })
    });

    if (r.ok) {
      // Also register login credentials for this user without altering Admin session
      try {
        await fetch(API_BASE + '/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email: email.toLowerCase(), password })
        });
      } catch {}
      toast('User created successfully');
      resetUserForm();
      showPage('users');
    } else if (r.status === 409) {
      $('#errEmail').textContent = '✕ ' + (r.body?.message || 'Email already exists');
      toast('Duplicate email address', true);
    } else if (r.status === 400) {
      const msg = r.body?.message || 'Validation failed';
      $('#formApiError').textContent = '✕ ' + msg;
      $('#formApiError').classList.remove('hidden');
      toast('Validation error', true);
    } else {
      $('#formApiError').textContent = '✕ ' + (r.body?.message || 'Unexpected error');
      $('#formApiError').classList.remove('hidden');
      toast('Failed to create user', true);
    }
  } catch {
    $('#formApiError').textContent = '✕ Backend API is unreachable';
    $('#formApiError').classList.remove('hidden');
    toast('API is unreachable', true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save User';
  }
});

/* ── D. View User Details Modal ── */
function closeUserModal() {
  $('#userModal').classList.add('hidden');
}

$('#closeUserModal').addEventListener('click', closeUserModal);
$('#closeUserModalBtn').addEventListener('click', closeUserModal);
$('#userModal').addEventListener('click', (e) => {
  if (e.target === $('#userModal')) closeUserModal();
});

window.viewUser = async function (id) {
  const modal = $('#userModal');
  const body = $('#userModalBody');
  modal.classList.remove('hidden');
  body.innerHTML = '<div class="loading-box">Fetching user details…</div>';

  try {
    const r = await usersApi('/' + encodeURIComponent(id));
    if (r.ok && r.body) {
      const u = r.body;
      body.innerHTML = `
        <div class="detail-list">
          <div class="detail-item">
            <span class="detail-label">User ID</span>
            <span class="detail-val">#${esc(u.id)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Full Name</span>
            <span class="detail-val">${esc(u.name)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Email Address</span>
            <span class="detail-val">${esc(u.email)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Age</span>
            <span class="detail-val">${esc(u.age)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Registered</span>
            <span class="detail-val">${esc(formatDate(u.createdAt))}</span>
          </div>
        </div>
      `;
    } else if (r.status === 404) {
      body.innerHTML = '<div class="empty-box">✕ User not found with ID ' + esc(id) + '.</div>';
    } else {
      body.innerHTML = '<div class="empty-box">✕ ' + esc(r.body?.message || 'Unable to load user') + '</div>';
    }
  } catch {
    body.innerHTML = '<div class="empty-box">✕ Backend API is unreachable.</div>';
  }
};

/* ── Edit User Modal ── */
let editingUserId = null;

function clearEditErrors() {
  $('#errEditName').textContent = '';
  $('#errEditEmail').textContent = '';
  $('#errEditAge').textContent = '';
  $('#editApiError').textContent = '';
  $('#editApiError').classList.add('hidden');
}

function closeEditModal() {
  editingUserId = null;
  $('#editModal').classList.add('hidden');
  clearEditErrors();
}

$('#closeEditModal').addEventListener('click', closeEditModal);
$('#cancelEditBtn').addEventListener('click', closeEditModal);
$('#editModal').addEventListener('click', (e) => {
  if (e.target === $('#editModal')) closeEditModal();
});

window.openEditUser = async function (id) {
  editingUserId = id;
  clearEditErrors();
  $('#editUserForm').reset();
  $('#saveEditBtn').disabled = true;
  $('#saveEditBtn').textContent = 'Loading…';
  $('#editModal').classList.remove('hidden');

  try {
    const r = await usersApi('/' + encodeURIComponent(id));
    if (r.ok && r.body) {
      $('#editName').value = r.body.name || '';
      $('#editEmail').value = r.body.email || '';
      $('#editAge').value = r.body.age ?? '';
      $('#saveEditBtn').disabled = false;
      $('#saveEditBtn').textContent = 'Save Changes';
      $('#editName').focus();
    } else {
      $('#editApiError').textContent = '✕ ' + (r.body?.message || 'Unable to load user');
      $('#editApiError').classList.remove('hidden');
      $('#saveEditBtn').textContent = 'Save Changes';
    }
  } catch {
    $('#editApiError').textContent = '✕ Backend API is unreachable';
    $('#editApiError').classList.remove('hidden');
    $('#saveEditBtn').textContent = 'Save Changes';
  }
};

$('#editUserForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!editingUserId) return;
  clearEditErrors();

  const name = $('#editName').value.trim();
  const email = $('#editEmail').value.trim();
  const ageRaw = $('#editAge').value.trim();
  const { valid, errors, age } = validateUserInput(name, email, ageRaw);

  if (!valid) {
    if (errors.name) $('#errEditName').textContent = errors.name;
    if (errors.email) $('#errEditEmail').textContent = errors.email;
    if (errors.age) $('#errEditAge').textContent = errors.age;
    return;
  }

  const btn = $('#saveEditBtn');
  btn.disabled = true;
  btn.textContent = 'Saving…';

  try {
    const r = await usersApi('/' + encodeURIComponent(editingUserId), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, age })
    });

    if (r.ok) {
      toast('User updated successfully');
      closeEditModal();
      if ($('#page-dashboard').classList.contains('active')) refreshDashboard();
      if ($('#page-users').classList.contains('active')) loadUsers();
    } else if (r.status === 409) {
      $('#errEditEmail').textContent = '✕ ' + (r.body?.message || 'Email already exists');
      toast('Duplicate email address', true);
    } else if (r.status === 400 || r.status === 404) {
      $('#editApiError').textContent = '✕ ' + (r.body?.message || 'Update failed');
      $('#editApiError').classList.remove('hidden');
      toast(r.body?.message || 'Update failed', true);
    } else {
      $('#editApiError').textContent = '✕ ' + (r.body?.message || 'Unexpected error');
      $('#editApiError').classList.remove('hidden');
      toast('Failed to update user', true);
    }
  } catch {
    $('#editApiError').textContent = '✕ Backend API is unreachable';
    $('#editApiError').classList.remove('hidden');
    toast('API is unreachable', true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Changes';
  }
});

/* ── Delete Confirmation Dialog ── */
let pendingDeleteId = null;

function closeConfirmModal() {
  pendingDeleteId = null;
  $('#confirmModal').classList.add('hidden');
}

$('#closeConfirmModal').addEventListener('click', closeConfirmModal);
$('#cancelDeleteBtn').addEventListener('click', closeConfirmModal);
$('#confirmModal').addEventListener('click', (e) => {
  if (e.target === $('#confirmModal')) closeConfirmModal();
});

window.promptDeleteUser = function (id, name) {
  pendingDeleteId = id;
  $('#confirmText').textContent = `Are you sure you want to permanently delete "${name}" (ID #${id})?`;
  $('#confirmModal').classList.remove('hidden');
};

$('#confirmDeleteBtn').addEventListener('click', async () => {
  if (!pendingDeleteId) return;
  const id = pendingDeleteId;
  const btn = $('#confirmDeleteBtn');
  btn.disabled = true;
  btn.textContent = 'Deleting…';

  try {
    const r = await usersApi('/' + encodeURIComponent(id), { method: 'DELETE' });
    if (r.ok) {
      toast('User deleted');
      closeConfirmModal();
      loadUsers();
    } else {
      toast(r.body?.message || 'Failed to delete user', true);
    }
  } catch {
    toast('API is unreachable', true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Delete User';
  }
});

/* ── E. Application Information ── */
async function loadAppInfo() {
  let backendUp = false;
  let dbStatus = 'DOWN';

  try {
    const h = await api('/health');
    backendUp = h.ok && h.body?.status === 'UP';
    dbStatus = h.body?.database || (backendUp ? 'UP' : 'DOWN');
  } catch {
    backendUp = false;
    dbStatus = 'DOWN';
  }

  updateHealthIndicators(backendUp, dbStatus);
  $('#infoBackendStatus').textContent = backendUp ? '✓ UP (Running)' : '✕ DOWN';
  $('#infoDbStatus').textContent = dbStatus === 'UP' ? '✓ Connected (UP)' : '✕ Disconnected (DOWN)';

  try {
    const info = await api('/api/info');
    if (info.ok && info.body) {
      $('#infoAppName').textContent = info.body.name || 'User Management System';
      $('#infoVersion').textContent = info.body.version || '—';
      $('#infoEnv').textContent = info.body.environment || '—';
      $('#infoJava').textContent = info.body.javaVersion || '—';
      $('#infoTime').textContent = info.body.time || '—';
    }
  } catch {
    $('#infoAppName').textContent = 'User Management System';
    $('#infoVersion').textContent = '—';
    $('#infoEnv').textContent = '—';
    $('#infoJava').textContent = '—';
    $('#infoTime').textContent = '—';
  }
}

$('#refreshInfoBtn').addEventListener('click', loadAppInfo);

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

/* ── Auth Gate (single login for Admin & User, backed by JWT API) ── */

// Remove data left by the old localStorage-based login (it held plain-text passwords)
['ums_admin_auth', 'ums_auth_role', 'ums_user_accounts', 'ums_current_user']
  .forEach(k => localStorage.removeItem(k));

function switchAuthTab(tabName) {
  $$('.auth-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.authTab === tabName);
  });
  $('#userLoginForm').classList.toggle('hidden', tabName !== 'user-login');
  $('#userSignupForm').classList.toggle('hidden', tabName !== 'user-signup');
  const subtitles = {
    'user-login': 'Sign in to your account',
    'user-signup': 'Create a new user account'
  };
  $('#authSubtitle').textContent = subtitles[tabName] || 'Sign in';

  ['#userLoginError', '#userSignupError'].forEach(sel => {
    const el = $(sel);
    if (el) {
      el.textContent = '';
      el.classList.add('hidden');
    }
  });
}

$$('.auth-tab').forEach(btn => {
  btn.addEventListener('click', () => switchAuthTab(btn.dataset.authTab));
});

function enterAdminApp() {
  $('#loginScreen').classList.add('hidden');
  $('#userPanel').classList.add('hidden');
  $('#appShell').classList.remove('hidden');
  showPage('dashboard');
}

function enterUserPanel(userObj) {
  $('#loginScreen').classList.add('hidden');
  $('#appShell').classList.add('hidden');
  $('#userPanel').classList.remove('hidden');
  clearInterval(dashTimer);

  if (userObj) {
    $('#upName').value = userObj.name || '';
    $('#upEmail').value = userObj.email || '';
  }
  $('#upAge').value = '';
  $('#errUpName').textContent = '';
  $('#errUpEmail').textContent = '';
  $('#errUpAge').textContent = '';
  $('#upApiError').classList.add('hidden');
  $('#upApiSuccess').classList.add('hidden');
  resetUserPanelFormMode();
  renderUserSavedCard(null);
  loadCurrentUserSavedRecord();
}

/* Open the right screen for the signed-in account's role */
function enterByRole() {
  if (currentAccount?.role === 'ADMIN') {
    enterAdminApp();
  } else {
    enterUserPanel(currentAccount);
  }
}

function showLoginScreen() {
  accessToken = null;
  currentAccount = null;
  clearInterval(dashTimer);
  $('#appShell').classList.add('hidden');
  $('#userPanel').classList.add('hidden');
  $('#loginScreen').classList.remove('hidden');
  $('#userLoginForm').reset();
  showCaptcha();
  $('#userSignupForm').reset();
  if (typeof showUserPage === 'function') showUserPage('details');
  switchAuthTab('user-login');
}

/* Refresh token expired / revoked → back to login */
function sessionExpired() {
  if (!accessToken && !currentAccount) return;
  showLoginScreen();
  toast('Session expired, please log in again', true);
}

async function logoutAll() {
  try {
    // Revokes the refresh token on the server and clears the cookie
    await fetch(API_BASE + '/api/auth/logout', { method: 'POST', credentials: 'include' });
  } catch {
    // even if the server is unreachable, clear the local session
  }
  showLoginScreen();
  toast('Logged out');
}

function showAuthError(el, msg) {
  el.textContent = '✕ ' + msg;
  el.classList.remove('hidden');
}

async function submitAuth(path, payload, errEl, btn, busyText) {
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = busyText;
  try {
    const res = await fetch(API_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload)
    });
    const isJson = res.headers.get('content-type')?.includes('application/json');
    const body = isJson ? await res.json() : null;
    if (!res.ok) {
      return { ok: false, status: res.status, message: body?.message, body };
    }
    accessToken = body.accessToken;
    currentAccount = body.account;
    return { ok: true };
  } catch {
    showAuthError(errEl, 'Server is unreachable. Please try again.');
    return { ok: false, status: 0, handled: true };
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

/* Create Account (always a USER account) */
$('#userSignupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#userSignupError');
  errEl.classList.add('hidden');

  const name = $('#signupName').value.trim();
  const email = $('#signupEmail').value.trim().toLowerCase();
  const password = $('#signupPassword').value;

  if (!name) return showAuthError(errEl, 'Full name is required.');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showAuthError(errEl, 'Enter a valid email address.');
  if (!password || password.length < 6) return showAuthError(errEl, 'Password must be at least 6 characters.');

  const btn = $('#userSignupForm button[type="submit"]');
  const r = await submitAuth('/api/auth/signup', { name, email, password }, errEl, btn, 'Creating…');
  if (r.ok) {
    accessToken = null;
    currentAccount = null;
    $('#userSignupForm').reset();
    switchAuthTab('user-login');
    $('#userLoginEmail').value = email;
    $('#userLoginPassword').value = '';
    showCaptcha();
    const loginErr = $('#userLoginError');
    loginErr.textContent = '✓ User account created successfully. Please sign in.';
    loginErr.classList.remove('hidden');
    toast('User account created successfully');
  } else if (!r.handled) {
    showAuthError(errEl, r.status === 409
      ? 'An account with this email already exists.'
      : (r.message || 'Could not create account.'));
  }
});

/* ── Login protection UI: CAPTCHA + temporary lockout countdown ── */
let captchaId = null;
let lockTimer = null;

async function loadCaptcha() {
  $('#captchaAnswer').value = '';
  captchaId = null;
  try {
    const res = await fetch(API_BASE + '/api/auth/captcha', { credentials: 'include', cache: 'no-store' });
    if (!res.ok) throw new Error();
    const body = await res.json();
    captchaId = body.captchaId;
    $('#captchaImage').src = body.image;
  } catch {
    $('#captchaImage').removeAttribute('src');
    $('#captchaImage').alt = 'Could not load CAPTCHA, press ↻';
  }
}

function showCaptcha() {
  $('#captchaBox').classList.remove('hidden');
  loadCaptcha();
}

function hideCaptcha() {
  $('#captchaBox').classList.add('hidden');
  $('#captchaAnswer').value = '';
  captchaId = null;
}

function startLockCountdown(seconds, errEl, btn) {
  clearInterval(lockTimer);
  let left = seconds;
  const label = 'Sign In';
  const tick = () => {
    if (left <= 0) {
      clearInterval(lockTimer);
      btn.disabled = false;
      btn.textContent = label;
      errEl.classList.add('hidden');
      return;
    }
    btn.disabled = true;
    btn.textContent = `Locked (${left}s)`;
    showAuthError(errEl, `Too many failed attempts. Try again in ${left} seconds.`);
    left--;
  };
  tick();
  lockTimer = setInterval(tick, 1000);
}

$('#captchaRefreshBtn').addEventListener('click', loadCaptcha);

/* Login (Admin & User) */
$('#userLoginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#userLoginError');
  errEl.classList.add('hidden');

  const email = $('#userLoginEmail').value.trim().toLowerCase();
  const password = $('#userLoginPassword').value;
  if (!email || !password) return showAuthError(errEl, 'Enter your email and password.');

  const payload = { email, password };
  const captchaVisible = !$('#captchaBox').classList.contains('hidden');
  if (captchaVisible) {
    const answer = $('#captchaAnswer').value.trim();
    if (!answer) return showAuthError(errEl, 'Enter the characters shown in the image.');
    payload.captchaId = captchaId;
    payload.captchaAnswer = answer;
  }

  const btn = $('#userLoginForm button[type="submit"]');
  const r = await submitAuth('/api/auth/login', payload, errEl, btn, 'Signing in…');
  if (r.ok) {
    enterByRole();
    toast(currentAccount.role === 'ADMIN' ? 'Signed in as Admin' : 'Signed in');
    return;
  }
  if (r.handled) return;

  // Always refresh CAPTCHA on failed login so 1st-attempt captcha stays ready
  showCaptcha();

  if (r.status === 429) {
    startLockCountdown(r.body?.retryAfterSeconds || 60, errEl, btn);
  } else {
    showAuthError(errEl, r.message || 'Login failed.');
  }
  $('#userLoginPassword').value = '';
  $('#userLoginPassword').focus();
});

/* Restricted User Panel Save & Edit (Name, Email, Age -> POST/PUT /api/users) */
let userSavedRecord = null;
let userEditingId = null;

function renderUserSavedCard(record) {
  const card = $('#userSavedCard');
  const details = $('#userSavedDetails');
  if (!card || !details) return;
  if (!record) {
    card.classList.add('hidden');
    details.innerHTML = '';
    return;
  }
  userSavedRecord = record;
  details.innerHTML = `
    <div class="detail-item"><span class="detail-label">ID</span><span class="detail-val">#${esc(record.id)}</span></div>
    <div class="detail-item"><span class="detail-label">Full Name</span><span class="detail-val">${esc(record.name)}</span></div>
    <div class="detail-item"><span class="detail-label">Email</span><span class="detail-val">${esc(record.email)}</span></div>
    <div class="detail-item"><span class="detail-label">Age</span><span class="detail-val">${esc(record.age)}</span></div>
  `;
  card.classList.remove('hidden');
}

async function loadCurrentUserSavedRecord() {
  if (!currentAccount?.email) return;
  try {
    const r = await usersApi();
    if (r.ok && Array.isArray(r.body)) {
      const match = r.body.find(u => (u.email || '').toLowerCase() === currentAccount.email.toLowerCase());
      renderUserSavedCard(match || null);
    }
  } catch {}
}

function resetUserPanelFormMode() {
  userEditingId = null;
  $('#upSaveBtn').textContent = 'Save';
  if ($('#upCancelEditBtn')) $('#upCancelEditBtn').classList.add('hidden');
}

function openUserEditMode() {
  if (!userSavedRecord) return;
  userEditingId = userSavedRecord.id;
  $('#upName').value = userSavedRecord.name || '';
  $('#upEmail').value = userSavedRecord.email || '';
  $('#upAge').value = userSavedRecord.age ?? '';
  if ($('#upPassword')) $('#upPassword').value = '';
  $('#upSaveBtn').textContent = 'Update';
  if ($('#upCancelEditBtn')) $('#upCancelEditBtn').classList.remove('hidden');
  $('#upApiError').classList.add('hidden');
  $('#upApiSuccess').classList.add('hidden');
  $('#upName').focus();
}

if ($('#upEditBtn')) {
  $('#upEditBtn').addEventListener('click', openUserEditMode);
}

if ($('#upCancelEditBtn')) {
  $('#upCancelEditBtn').addEventListener('click', () => {
    resetUserPanelFormMode();
    $('#upName').value = currentAccount?.name || '';
    $('#upEmail').value = currentAccount?.email || '';
    $('#upAge').value = '';
  });
}

$('#userPanelForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#errUpName').textContent = '';
  $('#errUpEmail').textContent = '';
  $('#errUpAge').textContent = '';
  $('#upApiError').classList.add('hidden');
  $('#upApiSuccess').classList.add('hidden');

  const name = $('#upName').value.trim();
  const email = $('#upEmail').value.trim();
  const ageRaw = $('#upAge').value.trim();
  const { valid, errors, age } = validateUserInput(name, email, ageRaw);

  if (!valid) {
    if (errors.name) $('#errUpName').textContent = errors.name;
    if (errors.email) $('#errUpEmail').textContent = errors.email;
    if (errors.age) $('#errUpAge').textContent = errors.age;
    return;
  }

  const isUpdate = Boolean(userEditingId);
  const btn = $('#upSaveBtn');
  btn.disabled = true;
  btn.textContent = isUpdate ? 'Updating…' : 'Saving…';

  try {
    let r = await usersApi(isUpdate ? '/' + encodeURIComponent(userEditingId) : '', {
      method: isUpdate ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, age })
    });

    // If user already has a record in DB (409 on POST), automatically update their existing record
    if (!isUpdate && r.status === 409) {
      const listRes = await usersApi();
      if (listRes.ok && Array.isArray(listRes.body)) {
        const ownEmail = (currentAccount?.email || email).toLowerCase();
        const existing = listRes.body.find(u =>
          (u.email || '').toLowerCase() === ownEmail ||
          (u.email || '').toLowerCase() === email.toLowerCase()
        );
        if (existing) {
          r = await usersApi('/' + encodeURIComponent(existing.id), {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, age })
          });
        }
      }
    }

    if (r.ok) {
      renderUserSavedCard(r.body);
      resetUserPanelFormMode();
      $('#upApiSuccess').textContent = (isUpdate || r.body?.id)
        ? '✓ Your details have been saved and updated.'
        : '✓ Your details have been saved successfully.';
      $('#upApiSuccess').classList.remove('hidden');
      $('#upAge').value = '';
      toast('Details saved & updated');
    } else if (r.status === 409) {
      $('#errUpEmail').textContent = '✕ ' + (r.body?.message || 'Email already exists');
      toast('Email already exists', true);
    } else {
      $('#upApiError').textContent = '✕ ' + (r.body?.message || 'Failed to save details');
      $('#upApiError').classList.remove('hidden');
      toast('Failed to save', true);
    }
  } catch {
    $('#upApiError').textContent = '✕ Backend API is unreachable';
    $('#upApiError').classList.remove('hidden');
    toast('API is unreachable', true);
  } finally {
    btn.disabled = false;
    btn.textContent = userEditingId ? 'Update' : 'Save';
  }
});

if ($('#logoutBtn')) $('#logoutBtn').addEventListener('click', logoutAll);
if ($('#mobileLogoutBtn')) $('#mobileLogoutBtn').addEventListener('click', logoutAll);
if ($('#userLogoutBtn')) $('#userLogoutBtn').addEventListener('click', logoutAll);

/* ── User Panel Pages (Details / Profile / Help) ── */
function showUserPage(name) {
  $$('.user-nav-item[data-upage]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.upage === name);
  });
  $$('.user-page').forEach(sec => {
    sec.classList.toggle('active', sec.id === 'upage-' + name);
  });
  if (name === 'profile') {
    const u = currentAccount;
    const name_ = (u && u.name) || 'User';
    $('#upProfileName').textContent = name_;
    $('#upProfileEmail').textContent = (u && u.email) || '—';
    $('#upAvatar').textContent = name_.charAt(0).toUpperCase();
  }
  window.scrollTo(0, 0);
}

$$('.user-nav-item[data-upage]').forEach(btn => {
  btn.addEventListener('click', () => showUserPage(btn.dataset.upage));
});
$$('[data-user-goto]').forEach(btn => {
  btn.addEventListener('click', async () => {
    showUserPage(btn.dataset.userGoto);
    if (btn.dataset.userGoto === 'details') {
      await loadCurrentUserSavedRecord();
      openUserEditMode();
    }
  });
});
if ($('#userNavLogoutBtn')) $('#userNavLogoutBtn').addEventListener('click', logoutAll);

/* ── Init: a page reload loses the in-memory token, so try the refresh cookie ── */
(async () => {
  if (await refreshAccessToken()) {
    enterByRole();
  } else {
    $('#loginScreen').classList.remove('hidden');
    $('#appShell').classList.add('hidden');
    $('#userPanel').classList.add('hidden');
    switchAuthTab('user-login');
    showCaptcha();
  }
})();

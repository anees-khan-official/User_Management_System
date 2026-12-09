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

async function api(path, options) {
  const res = await fetch(API_BASE + path, options);
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const body = isJson ? await res.json() : null;
  return { ok: res.ok, status: res.status, body };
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
  const { valid, errors, age } = validateUserInput(name, email, ageRaw);

  if (!valid) {
    if (errors.name) $('#errName').textContent = errors.name;
    if (errors.email) $('#errEmail').textContent = errors.email;
    if (errors.age) $('#errAge').textContent = errors.age;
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

/* ── Auth Gate (User Login, User Signup, Admin Login) ── */
const ADMIN_EMAIL = 'aneesgul729@gmail.com';
const ADMIN_PASS = 'Aneeskhan12345';
const AUTH_KEY = 'ums_admin_auth';
const AUTH_ROLE_KEY = 'ums_auth_role';
const USER_ACCOUNTS_KEY = 'ums_user_accounts';
const CURRENT_USER_KEY = 'ums_current_user';

function getUserAccounts() {
  try {
    return JSON.parse(localStorage.getItem(USER_ACCOUNTS_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveUserAccounts(accounts) {
  localStorage.setItem(USER_ACCOUNTS_KEY, JSON.stringify(accounts));
}

function switchAuthTab(tabName) {
  $$('.auth-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.authTab === tabName);
  });
  $('#userLoginForm').classList.toggle('hidden', tabName !== 'user-login');
  $('#userSignupForm').classList.toggle('hidden', tabName !== 'user-signup');
  const subtitles = {
    'user-login': 'Sign in to your user account',
    'user-signup': 'Create a new user account'
  };
  $('#authSubtitle').textContent = subtitles[tabName] || 'Sign in';

  ['#userLoginError', '#userSignupError', '#loginError'].forEach(sel => {
    const el = $(sel);
    if (el) {
      el.textContent = '';
      el.classList.add('hidden');
    }
  });
}

/* ── Separate Admin Login Screen ── */
function showAdminLoginScreen() {
  $('#loginScreen').classList.add('hidden');
  $('#adminLoginScreen').classList.remove('hidden');
  const email = $('#loginEmail');
  if (email) email.value = '';
  const pass = $('#loginPassword');
  if (pass) { pass.value = ''; pass.focus(); }
}

function showUserLoginScreen() {
  $('#adminLoginScreen').classList.add('hidden');
  $('#loginScreen').classList.remove('hidden');
  switchAuthTab('user-login');
}

if ($('#goAdminLoginBtn')) {
  $('#goAdminLoginBtn').addEventListener('click', showAdminLoginScreen);
}
if ($('#adminLoginBackBtn')) {
  $('#adminLoginBackBtn').addEventListener('click', showUserLoginScreen);
}

$$('.auth-tab').forEach(btn => {
  btn.addEventListener('click', () => switchAuthTab(btn.dataset.authTab));
});

function enterAdminApp() {
  $('#loginScreen').classList.add('hidden');
  $('#adminLoginScreen').classList.add('hidden');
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
}

function logoutAll() {
  localStorage.removeItem(AUTH_KEY);
  localStorage.removeItem(AUTH_ROLE_KEY);
  localStorage.removeItem(CURRENT_USER_KEY);
  clearInterval(dashTimer);
  $('#appShell').classList.add('hidden');
  $('#userPanel').classList.add('hidden');
  $('#adminLoginScreen').classList.add('hidden');
  $('#loginScreen').classList.remove('hidden');
  $('#loginForm').reset();
  $('#userLoginForm').reset();
  $('#userSignupForm').reset();
  switchAuthTab('user-login');
  toast('Logged out');
}

/* User Signup */
$('#userSignupForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const errEl = $('#userSignupError');
  errEl.classList.add('hidden');

  const name = $('#signupName').value.trim();
  const email = $('#signupEmail').value.trim().toLowerCase();
  const password = $('#signupPassword').value;

  if (!name) {
    errEl.textContent = '✕ Full name is required.';
    errEl.classList.remove('hidden');
    return;
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errEl.textContent = '✕ Enter a valid email address.';
    errEl.classList.remove('hidden');
    return;
  }
  if (!password || password.length < 6) {
    errEl.textContent = '✕ Password must be at least 6 characters.';
    errEl.classList.remove('hidden');
    return;
  }
  if (email === ADMIN_EMAIL) {
    errEl.textContent = '✕ This email is reserved for Admin.';
    errEl.classList.remove('hidden');
    return;
  }

  const accounts = getUserAccounts();
  if (accounts.some(a => a.email === email)) {
    errEl.textContent = '✕ An account with this email already exists.';
    errEl.classList.remove('hidden');
    return;
  }

  const newUser = { name, email, password };
  accounts.push(newUser);
  saveUserAccounts(accounts);
  localStorage.setItem(AUTH_ROLE_KEY, 'user');
  localStorage.setItem(CURRENT_USER_KEY, JSON.stringify({ name, email }));
  enterUserPanel({ name, email });
  toast('Account created & signed in');
});

/* User Login */
$('#userLoginForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const errEl = $('#userLoginError');
  errEl.classList.add('hidden');

  const email = $('#userLoginEmail').value.trim().toLowerCase();
  const password = $('#userLoginPassword').value;
  const accounts = getUserAccounts();
  const found = accounts.find(a => a.email === email && a.password === password);

  if (!found) {
    errEl.textContent = '✕ Invalid user email or password.';
    errEl.classList.remove('hidden');
    $('#userLoginPassword').value = '';
    $('#userLoginPassword').focus();
    return;
  }

  localStorage.setItem(AUTH_ROLE_KEY, 'user');
  localStorage.setItem(CURRENT_USER_KEY, JSON.stringify({ name: found.name, email: found.email }));
  enterUserPanel({ name: found.name, email: found.email });
  toast('Signed in');
});

/* Admin Login */
$('#loginForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const email = $('#loginEmail').value.trim().toLowerCase();
  const password = $('#loginPassword').value;
  const errEl = $('#loginError');

  if (email === ADMIN_EMAIL && password === ADMIN_PASS) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
    localStorage.setItem(AUTH_KEY, 'true');
    localStorage.setItem(AUTH_ROLE_KEY, 'admin');
    enterAdminApp();
    toast('Signed in as Admin');
  } else {
    errEl.textContent = '✕ Invalid admin email or password.';
    errEl.classList.remove('hidden');
    $('#loginPassword').value = '';
    $('#loginPassword').focus();
  }
});

/* Restricted User Panel Save (Name, Email, Age -> POST /api/users) */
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

  const btn = $('#upSaveBtn');
  btn.disabled = true;
  btn.textContent = 'Saving…';

  try {
    const r = await usersApi('', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, age })
    });

    if (r.ok) {
      $('#upApiSuccess').textContent = '✓ Your details have been saved successfully.';
      $('#upApiSuccess').classList.remove('hidden');
      $('#upAge').value = '';
      toast('Details saved successfully');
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
    btn.textContent = 'Save';
  }
});

if ($('#logoutBtn')) $('#logoutBtn').addEventListener('click', logoutAll);
if ($('#mobileLogoutBtn')) $('#mobileLogoutBtn').addEventListener('click', logoutAll);
if ($('#userLogoutBtn')) $('#userLogoutBtn').addEventListener('click', logoutAll);

/* ── Init ── */
const savedRole = localStorage.getItem(AUTH_ROLE_KEY);
if (savedRole === 'admin' && localStorage.getItem(AUTH_KEY) === 'true') {
  enterAdminApp();
} else if (savedRole === 'user') {
  let u = null;
  try { u = JSON.parse(localStorage.getItem(CURRENT_USER_KEY) || 'null'); } catch {}
  enterUserPanel(u);
} else {
  $('#loginScreen').classList.remove('hidden');
  $('#adminLoginScreen').classList.add('hidden');
  $('#appShell').classList.add('hidden');
  $('#userPanel').classList.add('hidden');
  switchAuthTab('user-login');
}

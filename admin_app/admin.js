const API_BASE = window.location.protocol.startsWith('http') ? window.location.origin : 'http://localhost:8000';
let adminBearerToken = sessionStorage.getItem('admin_bearer_token') || '';
const _rawFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const urlStr = typeof input === 'string' ? input : (input && input.url ? input.url : '');
  const isAdminApi = urlStr.includes('/api/admin/');
  const isLoginEndpoint = urlStr.includes('/api/admin/login');
  const opts = { ...init };
  if (isAdminApi) {
    opts.credentials = opts.credentials || 'same-origin';
    const headers = new Headers(opts.headers || (typeof input !== 'string' && input.headers ? input.headers : undefined));
    if (adminBearerToken && !isLoginEndpoint && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${adminBearerToken}`);
    }
    opts.headers = headers;
  }
  const res = await _rawFetch(input, opts);
  if (isAdminApi && !isLoginEndpoint && res.status === 401 && typeof showAdminLockOverlay === 'function') {
    showAdminLockOverlay('Session expired or unauthorized. Please sign in.');
  }
  return res;
};
let adminDataInitialized = false;
let currentDay = 1;
let totalAdminDays = 1;
let activeCultureCategory = 'All';
let activeRegFilter = 'all';
let adminActivitiesCache = [];
let adminCultureCache = [];
let adminLocationsCache = [];

// ---- Leaflet map state ----
let adminLeafletMap = null;
let adminLocationMarkers = [];
let adminPreviewMarker = null;
let adminLocMapDay = 'All';
let adminLocWithDays = [];

// ---- Activity modal map picker state ----
let activityPickerMap = null;
let actPickerPinMarker = null;
let actPickerSavedMarkers = [];

// ---- Admin Route Builder state ----
let adminRoutesCache = [];
let activeRouteStops = []; // array of location_ids in order
let adminRoutePolyline = null;
let adminRouteMarkers = [];

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ================= LANGUAGE (EN / VI) & THEME (LIGHT / DARK) =================

let adminLang = localStorage.getItem('cultural_lang') === 'vi' ? 'vi' : 'en';
let adminTheme = localStorage.getItem('cultural_theme') === 'dark' ? 'dark' : 'light';

const I18N_ADMIN = {
  en: {
    admin_console_badge: 'Coordinator Console',
    admin_preview_btn: 'Preview as student',
    tab_dashboard: 'Dashboard',
    tab_itinerary: 'Itinerary',
    tab_culture: 'Culture',
    tab_locations: 'Map Locations',
    tab_registrations: 'QR & Users',
    tab_approvals: 'Broadcast & Approvals',
    title_dashboard: 'Dashboard Overview',
    title_itinerary: 'Itinerary',
    title_culture: 'Culture Manager',
    title_locations: 'Map Locations',
    title_registrations: 'QR & Registered Users',
    title_approvals: 'Broadcast & Approvals',
    dash_title: 'Program Administration Overview',
    dash_sub: 'Real-time PostgreSQL status for SorSU × CTU Can Tho Exchange Program.',
    stat_acts: 'Itinerary Activities',
    stat_arts: 'Cultural Articles',
    stat_arts_desc: 'Approved cultural entries',
    stat_locs: 'Map Locations',
    stat_locs_desc: 'Plotted landmarks',
    stat_revs: 'Pending Reviews',
    stat_revs_desc: 'Faculty requests',
    dash_reg_title: 'Registered Accounts & QR Sign-Up',
    dash_broadcast_title: 'Active Broadcast Notice',
    btn_edit: 'Edit',
    dash_quick_title: 'Quick Data Entry',
    q_add_act: '+ Add Activity',
    q_add_art: '+ Add Cultural Article',
    q_add_loc: '+ Add Map Location',
    q_show_qr: 'Show Login QR Code',
    btn_add_day: '+ Add Day',
    btn_add_act_day: 'Add activity for this day',
    btn_discard: 'Discard drafts',
    btn_publish_drafts: 'Publish drafts',
    cult_title: 'Cultural Articles',
    cult_sub: 'Manage cultural articles, citation stubs & vocabulary.',
    btn_add_art: 'Add Article',
    chip_all: 'All',
    cat_markets: 'Markets',
    cat_heritage: 'Heritage',
    cat_music: 'Music',
    cat_food: 'Food',
    cat_words: 'Words',
    loc_sub: 'Click anywhere on the map to add a location & assign an activity, or switch days below.',
    btn_add_loc: 'Add Location',
    loc_tip: 'Tip: Click anywhere on the map to drop a pinpoint, or click any existing pin to add it to a Day Route.',
    route_builder_title: 'Day Route Builder',
    route_builder_sub: 'Pick a day, add your map pinpoints in order, preview the path on the map, and publish to students.',
    route_day_lbl: 'Route Day',
    route_title_lbl: 'Route Title',
    route_add_lbl: 'Add Pinpoint Stop to Route',
    btn_add_stop: '+ Add Stop',
    btn_clear_stops: 'Clear Stops',
    btn_save_draft: 'Save Draft',
    btn_publish_route: 'Publish Route to Students',
    qr_title: 'Participant Sign-Up QR Code',
    qr_sub: 'Students and professors scan this QR code to register with their Name, ID, Email, Age, and Password. After signing in, they receive their personal Invitation Code.',
    qr_base_lbl: 'Server Base URL (for phone scanning)',
    qr_update: 'Update QR',
    qr_dl: 'Download PNG',
    qr_copy: 'Copy Link',
    reg_list_title: 'Registered Participants',
    reg_list_sub: 'View everyone who registered via the QR sign-up form and their invitation codes.',
    reg_all: 'All Registered',
    reg_students: 'Students',
    reg_profs: 'Professors',
    reg_pending: 'Pending',
    bc_title: 'Coordinator Daily Broadcast Notice',
    bc_sub: 'Pushed live to student Home and Plan screens (leave empty to show Coming Soon).',
    bc_msg_lbl: 'Broadcast Message',
    bc_time_lbl: 'Time Label',
    bc_day_lbl: 'Active Program Day',
    bc_update: 'Update Broadcast Notice',
    bc_clear: 'Clear Notice',
    rev_title: 'Faculty Change Requests',
    rev_sub: 'Requests submitted by visiting professors requiring coordinator action.',
    auth_title: 'Coordinator Sign In',
    auth_sub: 'Protected administrator console. Enter your coordinator code/email and password.',
    auth_user_lbl: 'Coordinator Code or Email',
    auth_pwd_lbl: 'Administrator Password',
    auth_btn: 'Unlock Admin Console'
  },
  vi: {
    admin_console_badge: 'Bảng điều phối viên',
    admin_preview_btn: 'Xem như sinh viên',
    tab_dashboard: 'Tổng quan',
    tab_itinerary: 'Lịch trình',
    tab_culture: 'Văn hóa',
    tab_locations: 'Bản đồ',
    tab_registrations: 'QR & Người dùng',
    tab_approvals: 'Thông báo & Duyệt',
    title_dashboard: 'Tổng quan hệ thống',
    title_itinerary: 'Quản lý lịch trình',
    title_culture: 'Quản lý văn hóa',
    title_locations: 'Địa điểm bản đồ',
    title_registrations: 'Mã QR & Người đăng ký',
    title_approvals: 'Thông báo & Phê duyệt',
    dash_title: 'Tổng quan quản trị chương trình',
    dash_sub: 'Trạng thái PostgreSQL thời gian thực cho Chương trình Giao lưu SorSU × CTU Cần Thơ.',
    stat_acts: 'Hoạt động lịch trình',
    stat_arts: 'Bài viết văn hóa',
    stat_arts_desc: 'Bài viết đã phê duyệt',
    stat_locs: 'Địa điểm bản đồ',
    stat_locs_desc: 'Điểm đã ghim',
    stat_revs: 'Yêu cầu chờ duyệt',
    stat_revs_desc: 'Đề xuất từ giảng viên',
    dash_reg_title: 'Tài khoản đã đăng ký & QR',
    dash_broadcast_title: 'Thông báo đang phát',
    btn_edit: 'Sửa',
    dash_quick_title: 'Thao tác nhanh',
    q_add_act: '+ Thêm hoạt động',
    q_add_art: '+ Thêm bài văn hóa',
    q_add_loc: '+ Thêm địa điểm',
    q_show_qr: 'Xem mã QR đăng ký',
    btn_add_day: '+ Thêm ngày',
    btn_add_act_day: 'Thêm hoạt động cho ngày này',
    btn_discard: 'Hủy bản nháp',
    btn_publish_drafts: 'Xuất bản bản nháp',
    cult_title: 'Bài viết văn hóa',
    cult_sub: 'Quản lý bài viết văn hóa, nguồn trích dẫn & từ vựng.',
    btn_add_art: 'Thêm bài viết',
    chip_all: 'Tất cả',
    cat_markets: 'Chợ nổi',
    cat_heritage: 'Di sản',
    cat_music: 'Âm nhạc',
    cat_food: 'Ẩm thực',
    cat_words: 'Từ vựng',
    loc_sub: 'Nhấp vào bản đồ để thêm địa điểm & gán hoạt động, hoặc chuyển ngày bên dưới.',
    btn_add_loc: 'Thêm địa điểm',
    loc_tip: 'Mẹo: Nhấp vào bản đồ để ghim điểm mới, hoặc chọn ghim có sẵn để thêm vào Lộ trình ngày.',
    route_builder_title: 'Tạo lộ trình theo ngày',
    route_builder_sub: 'Chọn ngày, sắp xếp các điểm đã ghim theo thứ tự, xem trước và xuất bản cho sinh viên.',
    route_day_lbl: 'Ngày lộ trình',
    route_title_lbl: 'Tên lộ trình',
    route_add_lbl: 'Thêm điểm dừng vào lộ trình',
    btn_add_stop: '+ Thêm điểm',
    btn_clear_stops: 'Xóa điểm',
    btn_save_draft: 'Lưu nháp',
    btn_publish_route: 'Xuất bản lộ trình',
    qr_title: 'Mã QR Đăng ký Tham gia',
    qr_sub: 'Sinh viên và giảng viên quét mã QR để đăng ký Tên, Mã số, Email, Tuổi và Mật khẩu. Sau khi đăng nhập sẽ nhận được Mã mời cá nhân.',
    qr_base_lbl: 'URL máy chủ (để điện thoại quét)',
    qr_update: 'Cập nhật QR',
    qr_dl: 'Tải PNG',
    qr_copy: 'Sao chép liên kết',
    reg_list_title: 'Danh sách người đã đăng ký',
    reg_list_sub: 'Xem tất cả người dùng đã đăng ký qua biểu mẫu QR và mã mời của họ.',
    reg_all: 'Tất cả',
    reg_students: 'Sinh viên',
    reg_profs: 'Giảng viên',
    reg_pending: 'Chờ duyệt',
    bc_title: 'Thông báo hằng ngày của điều phối viên',
    bc_sub: 'Hiển thị trực tiếp trên màn hình Trang chủ và Lịch trình của sinh viên.',
    bc_msg_lbl: 'Nội dung thông báo',
    bc_time_lbl: 'Nhãn thời gian',
    bc_day_lbl: 'Ngày chương trình hiện tại',
    bc_update: 'Cập nhật thông báo',
    bc_clear: 'Xóa thông báo',
    rev_title: 'Đề xuất thay đổi từ giảng viên',
    rev_sub: 'Các yêu cầu từ giảng viên cần điều phối viên xử lý.',
    auth_title: 'Đăng nhập Điều phối viên',
    auth_sub: 'Bảng điều khiển bảo mật. Nhập mã điều phối viên hoặc email và mật khẩu.',
    auth_user_lbl: 'Mã điều phối viên hoặc Email',
    auth_pwd_lbl: 'Mật khẩu quản trị',
    auth_btn: 'Mở bảng điều khiển'
  }
};

function applyAdminTheme(theme) {
  adminTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', adminTheme);
  localStorage.setItem('cultural_theme', adminTheme);
  document.querySelectorAll('.js-admin-theme-icon').forEach(el => {
    el.textContent = adminTheme === 'dark' ? '☀️' : '🌙';
  });
}

function toggleAdminTheme() {
  applyAdminTheme(adminTheme === 'dark' ? 'light' : 'dark');
}

function applyAdminLanguage(lang) {
  adminLang = lang === 'vi' ? 'vi' : 'en';
  document.documentElement.lang = adminLang;
  localStorage.setItem('cultural_lang', adminLang);

  const dict = I18N_ADMIN[adminLang] || I18N_ADMIN.en;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (dict[key]) el.textContent = dict[key];
  });
  document.querySelectorAll('.js-admin-lang-label').forEach(el => {
    el.textContent = adminLang === 'vi' ? 'EN' : 'VI';
  });
  const activeTab = document.querySelector('.nav-tab.active');
  if (activeTab && activeTab.dataset.tab) {
    const titleKey = `title_${activeTab.dataset.tab}`;
    if (dict[titleKey]) document.getElementById('pageMainTitle').textContent = dict[titleKey];
  }
}

function toggleAdminLanguage() {
  applyAdminLanguage(adminLang === 'en' ? 'vi' : 'en');
}

applyAdminTheme(adminTheme);

function showAdminLockOverlay(errMsg) {
  const overlay = document.getElementById('adminAuthOverlay');
  const main = document.getElementById('adminMainWrapper');
  if (main) main.style.display = 'none';
  if (overlay) overlay.style.display = 'block';
  const errEl = document.getElementById('adminLoginError');
  if (errEl) {
    if (errMsg) {
      errEl.textContent = errMsg;
      errEl.style.display = 'block';
    } else {
      errEl.style.display = 'none';
    }
  }
}

function showAdminWorkspace() {
  const overlay = document.getElementById('adminAuthOverlay');
  const main = document.getElementById('adminMainWrapper');
  if (overlay) overlay.style.display = 'none';
  if (main) main.style.display = 'block';
  const errEl = document.getElementById('adminLoginError');
  if (errEl) errEl.style.display = 'none';
}

async function initAdminAppData() {
  if (!adminDataInitialized) {
    initTabs();
    adminDataInitialized = true;
  }
  try {
    const r = await fetch(`${API_BASE}/api/admin/planner?day=1`);
    if (r.status === 401) return;
    const d = await r.json();
    if (d.total_days) totalAdminDays = d.total_days;
  } catch (_) {}
  renderDaySwitcher(totalAdminDays);
  await Promise.all([
    loadDashboard(),
    loadBroadcastNotice(),
    loadLocationsOptions()
  ]);
  loadPlanner(currentDay);
}

async function checkAdminSession() {
  try {
    const res = await fetch(`${API_BASE}/api/admin/session`);
    if (!res.ok) {
      adminBearerToken = '';
      sessionStorage.removeItem('admin_bearer_token');
      showAdminLockOverlay('');
      return;
    }
    showAdminWorkspace();
    await initAdminAppData();
  } catch (_) {
    showAdminLockOverlay('Unable to reach server.');
  }
}

async function submitAdminLogin(e) {
  e.preventDefault();
  const username = (document.getElementById('adminUsernameInput').value || '').trim();
  const password = document.getElementById('adminPasswordInput').value || '';
  const btn = document.getElementById('adminLoginBtn');
  const errEl = document.getElementById('adminLoginError');
  if (errEl) errEl.style.display = 'none';
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = data.detail || 'Invalid coordinator credentials.';
        errEl.style.display = 'block';
      }
      return;
    }
    adminBearerToken = data.token || '';
    if (adminBearerToken) sessionStorage.setItem('admin_bearer_token', adminBearerToken);
    document.getElementById('adminPasswordInput').value = '';
    showAdminWorkspace();
    await initAdminAppData();
  } catch (err) {
    if (errEl) {
      errEl.textContent = 'Connection error: ' + err.message;
      errEl.style.display = 'block';
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function adminLogout() {
  try {
    await fetch(`${API_BASE}/api/admin/logout`, { method: 'POST' });
  } catch (_) {}
  adminBearerToken = '';
  sessionStorage.removeItem('admin_bearer_token');
  showAdminLockOverlay('');
}

function openChangePasswordModal() {
  document.getElementById('currAdminPwdInput').value = '';
  document.getElementById('newAdminPwdInput').value = '';
  const msg = document.getElementById('changePwdMsg');
  if (msg) msg.style.display = 'none';
  document.getElementById('changePasswordModal').classList.add('open');
}

function closeChangePasswordModal() {
  document.getElementById('changePasswordModal').classList.remove('open');
}

async function submitChangePassword(e) {
  e.preventDefault();
  const current_password = document.getElementById('currAdminPwdInput').value || '';
  const new_password = document.getElementById('newAdminPwdInput').value || '';
  const msgEl = document.getElementById('changePwdMsg');
  try {
    const res = await fetch(`${API_BASE}/api/admin/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password, new_password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (msgEl) {
        msgEl.style.color = '#B91C1C';
        msgEl.textContent = data.detail || 'Failed to update password.';
        msgEl.style.display = 'block';
      }
      return;
    }
    if (data.token) {
      adminBearerToken = data.token;
      sessionStorage.setItem('admin_bearer_token', adminBearerToken);
    }
    alert(data.message || 'Administrator password updated.');
    closeChangePasswordModal();
  } catch (err) {
    if (msgEl) {
      msgEl.style.color = '#B91C1C';
      msgEl.textContent = 'Connection error: ' + err.message;
      msgEl.style.display = 'block';
    }
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  applyAdminTheme(adminTheme);
  applyAdminLanguage(adminLang);
  await checkAdminSession();
  runAdminAnime({
    targets: '#statsGrid .stat-card',
    translateY: [14, 0],
    opacity: [0, 1],
    delay: typeof window.anime === 'function' ? window.anime.stagger(55) : 0,
    duration: 380,
    easing: 'easeOutCubic'
  });
});

function runAdminAnime(opts) {
  if (typeof window.anime === 'function') {
    window.anime(opts);
  }
}

function initTabs() {
  const tabs = document.querySelectorAll('.nav-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      const tabKey = tab.dataset.tab;
      document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
      const targetPane = document.getElementById(`tab-${tabKey}`);
      if (targetPane) {
        targetPane.classList.add('active');
        runAdminAnime({
          targets: targetPane,
          opacity: [0.3, 1],
          translateY: [8, 0],
          duration: 260,
          easing: 'easeOutCubic'
        });
      }

      const dict = I18N_ADMIN[adminLang] || I18N_ADMIN.en;
      document.getElementById('pageMainTitle').textContent = dict[`title_${tabKey}`] || dict.title_dashboard;

      if (tabKey === 'dashboard') { loadDashboard(); loadBroadcastNotice(); }
      if (tabKey === 'itinerary') loadPlanner(currentDay);
      if (tabKey === 'culture') loadCultureList(activeCultureCategory);
      if (tabKey === 'locations') { loadLocationsList(); initAdminLeafletMap(); }
      if (tabKey === 'registrations') { loadQrInfo(); loadRegistrations(activeRegFilter); }
      if (tabKey === 'approvals') { loadApprovals(); loadBroadcastNotice(); }
    });
  });
}

function switchTab(tabName) {
  const tabBtn = document.querySelector(`.nav-tab[data-tab="${tabName}"]`);
  if (tabBtn) tabBtn.click();
}

function renderDaySwitcher(totalDays) {
  totalAdminDays = totalDays || totalAdminDays || 1;
  const container = document.getElementById('daySwitcher');
  if (!container) return;
  container.innerHTML = '';
  for (let i = 1; i <= totalAdminDays; i++) {
    const btn = document.createElement('button');
    btn.className = `day-btn ${i === currentDay ? 'active' : ''}`;
    btn.textContent = `Day ${i}`;
    btn.onclick = () => loadPlanner(i);
    container.appendChild(btn);
  }
  renderRouteDayDropdown();
}

async function addProgramDay() {
  const newTotal = totalAdminDays + 1;
  try {
    await fetch(`${API_BASE}/api/admin/planner/days`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ total_days: newTotal })
    });
    renderDaySwitcher(newTotal);
    renderLocationDayChips(newTotal);
  } catch (err) {
    alert('Failed to add program day: ' + err.message);
  }
}

async function loadLocationsOptions() {
  try {
    const res = await fetch(`${API_BASE}/api/locations`);
    if (!res.ok) return;
    adminLocationsCache = await res.json();

    const selectors = ['actLocationId', 'artLocationId', 'routeStopPicker'];
    selectors.forEach(selId => {
      const sel = document.getElementById(selId);
      if (!sel) return;
      const prevVal = sel.value;
      sel.innerHTML = selId === 'routeStopPicker'
        ? '<option value="">-- Select a pinpoint --</option>'
        : '<option value="">-- None --</option>';
      adminLocationsCache.forEach(loc => {
        const opt = document.createElement('option');
        opt.value = loc.location_id;
        opt.textContent = `${loc.name} (${loc.location_id})`;
        sel.appendChild(opt);
      });
      if (prevVal) sel.value = prevVal;
    });
  } catch (_) {}
}

// ================= PLANNER TAB =================

async function loadPlanner(day = currentDay) {
  currentDay = day;
  document.getElementById('adminDayTitle').textContent = `Day ${day}`;
  document.querySelectorAll('.day-btn').forEach((btn, idx) => {
    btn.classList.toggle('active', (idx + 1) === day);
  });

  try {
    const res = await fetch(`${API_BASE}/api/admin/planner?day=${day}`);
    const data = await res.json();
    adminActivitiesCache = data.activities || [];
    // Update total days from API
    if (data.total_days && data.total_days > totalAdminDays) {
      renderDaySwitcher(data.total_days);
      renderLocationDayChips(data.total_days);
    } else {
      renderDaySwitcher(totalAdminDays);
    }
    renderActivities(adminActivitiesCache);
    document.getElementById('activityCountLabel').textContent =
      `${adminActivitiesCache.length} ${adminActivitiesCache.length === 1 ? 'activity' : 'activities'}`;

    const pendingCount = data.pending_reviews ? data.pending_reviews.length : 0;
    document.getElementById('navApprovalCount').textContent = String(pendingCount);
    if (pendingCount > 0) {
      document.getElementById('approvalAlert').style.display = 'flex';
      document.getElementById('alertMessageText').textContent =
        `${pendingCount} pending change request${pendingCount !== 1 ? 's' : ''} from faculty awaiting review.`;
    } else {
      document.getElementById('approvalAlert').style.display = 'none';
    }
  } catch (err) {
    console.error('Failed to load planner data:', err);
  }
}

function renderActivities(activities) {
  const listEl = document.getElementById('activityList');
  listEl.innerHTML = '';

  if (!activities || activities.length === 0) {
    listEl.innerHTML = `
      <div class="coming-soon-card">
        <div class="cs-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
        </div>
        <div class="cs-title-en">Coming soon</div>
        <div class="cs-title-vi">Sắp ra mắt</div>
        <div class="cs-desc-en">No activities are scheduled yet for Day ${currentDay}.</div>
        <div class="cs-desc-vi">Chưa có hoạt động nào được lên lịch cho Ngày ${currentDay}.</div>
        <button class="btn btn-primary-sm" onclick="openAddModal()">+ Add Activity for Day ${currentDay}</button>
      </div>
    `;
    return;
  }

  activities.forEach((act, idx) => {
    const isHighlight = idx === 0;
    const isStaff = act.target_audience === 'Staff only';
    const isDraft = act.status === 'draft';

    const item = document.createElement('div');
    item.className = 'activity-item';
    item.innerHTML = `
      <div class="time-badge ${isHighlight ? 'highlight' : ''}">${escapeHtml(act.start_time)}</div>
      <div class="activity-detail">
        <div class="activity-name">${escapeHtml(act.title)}</div>
        <div style="font-size: 12px; color: var(--color-muted); margin-bottom: 4px;">
          ${escapeHtml(act.venue_name)}${act.end_time ? ` · ends ${escapeHtml(act.end_time)}` : ''}
        </div>
        <span class="audience-pill ${isStaff ? 'staff' : ''}">${escapeHtml(act.target_audience)}</span>
        ${isDraft
          ? '<span class="badge badge-draft" style="margin-left: 4px; padding: 2px 7px; font-size: 10px;">Draft</span>'
          : '<span class="badge badge-subtle" style="margin-left: 4px; padding: 2px 7px; font-size: 10px; background:#E2F0E5; color:#2D4A36;">Published</span>'}
      </div>
      ${isDraft ? `
        <button class="btn-primary-sm" style="padding:5px 10px; font-size:11px;" onclick="quickPublishActivity('${escapeHtml(act.activity_id)}')">Publish</button>
      ` : ''}
      <button class="btn-icon" title="Display / Print QR Code" onclick="openPrintActivityQrModal('${escapeHtml(act.activity_id)}')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect><path d="M14 14h3v3h-3zM20 14v3h-3M14 20h6v-3"></path></svg>
      </button>
      <button class="btn-icon" title="Edit" onclick="openEditActivityModalById('${escapeHtml(act.activity_id)}')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
      </button>
      <button class="btn-icon danger" title="Delete" onclick="deleteActivity('${escapeHtml(act.activity_id)}')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
      </button>
    `;
    listEl.appendChild(item);
  });
  runAdminAnime({
    targets: '#activityList .activity-item',
    translateY: [10, 0],
    opacity: [0, 1],
    delay: typeof window.anime === 'function' ? window.anime.stagger(40) : 0,
    duration: 320,
    easing: 'easeOutCubic'
  });
}

async function quickPublishActivity(activityId) {
  try {
    await fetch(`${API_BASE}/api/admin/planner/activity/${encodeURIComponent(activityId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'published' })
    });
    loadPlanner(currentDay);
    loadDashboard();
  } catch (err) {
    alert('Failed to publish activity: ' + err.message);
  }
}

async function openAddModal() {
  await loadLocationsOptions();
  document.getElementById('activityModalTitle').textContent = `Add Activity to Day ${currentDay}`;
  document.getElementById('editActivityId').value = '';
  document.getElementById('actDay').value = currentDay;
  document.getElementById('actStartTime').value = '08:00';
  document.getElementById('actEndTime').value = '10:00';
  document.getElementById('actTitle').value = '';
  document.getElementById('actVenue').value = '';
  document.getElementById('actAudience').value = 'Everyone';
  document.getElementById('actStatus').value = 'published';
  document.getElementById('actLocationId').value = '';
  document.getElementById('actDescription').value = '';
  clearActivityMapPin();
  document.getElementById('activityModal').classList.add('open');
  initActivityPickerMap('');
}

async function openEditActivityModalById(activityId) {
  await loadLocationsOptions();
  const act = adminActivitiesCache.find(a => a.activity_id === activityId);
  if (!act) return;

  document.getElementById('activityModalTitle').textContent = 'Edit Itinerary Activity';
  document.getElementById('editActivityId').value = act.activity_id;
  document.getElementById('actDay').value = act.day_number;
  document.getElementById('actStartTime').value = act.start_time;
  document.getElementById('actEndTime').value = act.end_time || '';
  document.getElementById('actTitle').value = act.title;
  document.getElementById('actVenue').value = act.venue_name;
  document.getElementById('actAudience').value = act.target_audience || 'Everyone';
  document.getElementById('actStatus').value = act.status || 'published';
  document.getElementById('actLocationId').value = act.location_id || '';
  document.getElementById('actDescription').value = act.description || '';
  clearActivityMapPin();
  document.getElementById('activityModal').classList.add('open');
  initActivityPickerMap(act.location_id || '');
}

function clearActivityMapPin() {
  const latEl = document.getElementById('actPinLat');
  const lngEl = document.getElementById('actPinLng');
  const lblEl = document.getElementById('actMapStatusLabel');
  const btnEl = document.getElementById('clearActPinBtn');
  if (latEl) latEl.value = '';
  if (lngEl) lngEl.value = '';
  if (btnEl) btnEl.style.display = 'none';
  if (lblEl) lblEl.textContent = 'Click anywhere on the map to drop a pinpoint for this day & activity.';
  if (activityPickerMap && actPickerPinMarker) {
    activityPickerMap.removeLayer(actPickerPinMarker);
    actPickerPinMarker = null;
  }
}

function onActLocationSelectChange() {
  const sel = document.getElementById('actLocationId');
  const locId = sel ? sel.value : '';
  if (locId) {
    clearActivityMapPin();
    const loc = adminLocationsCache.find(l => l.location_id === locId);
    if (loc) {
      const venueInput = document.getElementById('actVenue');
      if (venueInput && !venueInput.value.trim()) venueInput.value = loc.name;
      if (activityPickerMap && loc.latitude != null && loc.longitude != null) {
        activityPickerMap.setView([loc.latitude, loc.longitude], 14);
      }
      const lblEl = document.getElementById('actMapStatusLabel');
      if (lblEl) lblEl.textContent = `Selected map location: ${loc.name}`;
    }
  }
}

function initActivityPickerMap(selectedLocId) {
  if (!window.L) return;
  const mapDiv = document.getElementById('activityPickerMap');
  if (!mapDiv) return;

  if (!activityPickerMap) {
    activityPickerMap = L.map('activityPickerMap').setView([10.0338, 105.7876], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
      maxZoom: 19
    }).addTo(activityPickerMap);

    activityPickerMap.on('click', function (e) {
      const lat = e.latlng.lat;
      const lng = e.latlng.lng;
      document.getElementById('actPinLat').value = lat.toFixed(6);
      document.getElementById('actPinLng').value = lng.toFixed(6);
      document.getElementById('actLocationId').value = '';
      if (actPickerPinMarker) activityPickerMap.removeLayer(actPickerPinMarker);
      actPickerPinMarker = L.marker([lat, lng]).addTo(activityPickerMap)
        .bindPopup('New pinpoint for this activity').openPopup();
      const lblEl = document.getElementById('actMapStatusLabel');
      const btnEl = document.getElementById('clearActPinBtn');
      if (lblEl) lblEl.textContent = `New pinpoint dropped (${lat.toFixed(4)}, ${lng.toFixed(4)}) — will publish when saved.`;
      if (btnEl) btnEl.style.display = 'inline-block';
    });
  }

  // Refresh saved pins on the mini picker map
  actPickerSavedMarkers.forEach(m => activityPickerMap.removeLayer(m));
  actPickerSavedMarkers = [];
  adminLocationsCache.forEach(loc => {
    if (loc.latitude == null || loc.longitude == null) return;
    const m = L.circleMarker([loc.latitude, loc.longitude], {
      radius: 7,
      color: '#465D27',
      fillColor: '#6A8A3F',
      fillOpacity: 0.9,
      weight: 2
    }).addTo(activityPickerMap).bindTooltip(loc.name);
    m.on('click', function () {
      document.getElementById('actLocationId').value = loc.location_id;
      const venueInput = document.getElementById('actVenue');
      if (venueInput) venueInput.value = loc.name;
      onActLocationSelectChange();
    });
    actPickerSavedMarkers.push(m);
  });

  if (selectedLocId) {
    onActLocationSelectChange();
  }
  setTimeout(() => activityPickerMap.invalidateSize(), 180);
}

function closeActivityModal() {
  document.getElementById('activityModal').classList.remove('open');
}

async function submitActivityForm(e) {
  e.preventDefault();
  const editId = document.getElementById('editActivityId').value;
  const day = parseInt(document.getElementById('actDay').value, 10) || currentDay;
  const dateDay = 17 + day;

  let chosenLocationId = document.getElementById('actLocationId').value || null;
  const pinLat = (document.getElementById('actPinLat') || {}).value?.trim();
  const pinLng = (document.getElementById('actPinLng') || {}).value?.trim();
  const venueName = document.getElementById('actVenue').value.trim();

  try {
    // If user dropped a new pinpoint on the mini map, create & publish the Map Location first
    if (!chosenLocationId && pinLat && pinLng) {
      const newLocId = `LOC-POI-${Date.now().toString().slice(-5)}`;
      const locRes = await fetch(`${API_BASE}/api/admin/locations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          location_id: newLocId,
          name: venueName || document.getElementById('actTitle').value.trim(),
          address: 'Can Tho, Vietnam',
          latitude: parseFloat(pinLat),
          longitude: parseFloat(pinLng),
          map_reference: (venueName || '').slice(0, 32) || null,
          description: document.getElementById('actDescription').value.trim() || null
        })
      });
      if (!locRes.ok) {
        const errLoc = await locRes.json().catch(() => ({}));
        throw new Error(errLoc.detail || 'Could not save dropped map pinpoint');
      }
      const createdLoc = await locRes.json();
      chosenLocationId = createdLoc.location_id || newLocId;
    }

    const payload = {
      day_number: day,
      date: `2026-11-${String(dateDay).padStart(2, '0')}`,
      start_time: document.getElementById('actStartTime').value.trim(),
      end_time: document.getElementById('actEndTime').value.trim() || null,
      title: document.getElementById('actTitle').value.trim(),
      venue_name: venueName,
      target_audience: document.getElementById('actAudience').value,
      status: document.getElementById('actStatus').value,
      location_id: chosenLocationId,
      description: document.getElementById('actDescription').value.trim() || null
    };

    const url = editId
      ? `${API_BASE}/api/admin/planner/activity/${encodeURIComponent(editId)}`
      : `${API_BASE}/api/admin/planner/activity`;
    const res = await fetch(url, {
      method: editId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || 'Server rejected request');
    }
    closeActivityModal();
    await loadLocationsOptions();
    await loadPlanner(day);
    await loadLocationsList();
    await loadDashboard();
  } catch (err) {
    alert('Failed to save activity: ' + err.message);
  }
}

async function deleteActivity(activityId) {
  if (!confirm(`Are you sure you want to delete activity ${activityId}?`)) return;
  try {
    await fetch(`${API_BASE}/api/admin/planner/activity/${encodeURIComponent(activityId)}`, { method: 'DELETE' });
    await loadPlanner(currentDay);
    await loadDashboard();
  } catch (err) {
    alert('Failed to delete activity: ' + err.message);
  }
}

async function publishDraft() {
  if (!confirm('Publish all itinerary drafts to all student devices?')) return;
  try {
    const res = await fetch(`${API_BASE}/api/admin/planner/publish`, { method: 'POST' });
    const data = await res.json();
    alert(data.message);
    await loadPlanner(currentDay);
    await loadDashboard();
  } catch (err) {
    alert('Error publishing drafts: ' + err.message);
  }
}

async function discardDraft() {
  if (!confirm('Delete all unpublished draft activities and revert to the published schedule?')) return;
  try {
    const res = await fetch(`${API_BASE}/api/admin/planner/discard`, { method: 'DELETE' });
    const data = await res.json();
    alert(data.message);
    await loadPlanner(currentDay);
    await loadDashboard();
  } catch (err) {
    alert('Failed to discard drafts: ' + err.message);
  }
}

// ================= CULTURE MANAGER TAB =================

async function loadCultureList(category = 'All') {
  activeCultureCategory = category;
  document.querySelectorAll('#cultureFilterChips .chip').forEach(c => {
    const oc = c.getAttribute('onclick') || '';
    c.classList.toggle('active', oc.includes(`'${category}'`));
  });

  try {
    const url = (category === 'All')
      ? `${API_BASE}/api/admin/culture`
      : `${API_BASE}/api/admin/culture?category=${encodeURIComponent(category)}`;
    const res = await fetch(url);
    const articles = res.ok ? await res.json() : [];
    adminCultureCache = articles;
    renderCultureCards(articles);
  } catch (err) {
    console.error('Failed to load culture articles:', err);
  }
}

function filterAdminCulture(cat) {
  loadCultureList(cat);
}

function renderCultureCards(articles) {
  const container = document.getElementById('adminCultureList');
  container.innerHTML = '';

  if (!articles || articles.length === 0) {
    container.innerHTML = `
      <div class="coming-soon-card">
        <div class="cs-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>
        </div>
        <div class="cs-title-en">Coming soon</div>
        <div class="cs-title-vi">Sắp ra mắt</div>
        <div class="cs-desc-en">No articles in category "${escapeHtml(activeCultureCategory)}".</div>
        <div class="cs-desc-vi">Chưa có bài viết văn hóa nào trong danh mục này.</div>
        <button class="btn btn-primary-sm" onclick="openAddArticleModal()">+ Add Cultural Article</button>
      </div>
    `;
    return;
  }

  articles.forEach(art => {
    const card = document.createElement('div');
    card.className = 'admin-card';
    card.innerHTML = `
      <div class="admin-card-header">
        <div>
          <h4 class="admin-card-title">${escapeHtml(art.title)}</h4>
          <div style="font-size: 12px; color: var(--color-muted);">
            ${escapeHtml(art.source_title)} (${escapeHtml(art.source_author)}, ${escapeHtml(art.source_date)})
          </div>
        </div>
        <div class="admin-card-actions">
          <button class="btn-icon" title="Display / Print QR Code" onclick="openPrintArticleQrModal('${escapeHtml(art.content_id)}')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect><path d="M14 14h3v3h-3zM20 14v3h-3M14 20h6v-3"></path></svg>
          </button>
          <button class="btn-icon" title="Edit" onclick="openEditArticleModalById('${escapeHtml(art.content_id)}')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
          </button>
          <button class="btn-icon danger" title="Delete" onclick="deleteArticle('${escapeHtml(art.content_id)}')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
          </button>
        </div>
      </div>
      <div class="admin-card-body">${escapeHtml(art.summary)}</div>
      <div class="admin-card-meta">
        <span class="tag-cat">${escapeHtml(art.category)}</span>
        <span class="tag-stub">${escapeHtml(art.source_label)}</span>
        <span class="tag-stub">${escapeHtml(art.status)}</span>
        ${art.vietnamese_word ? `<span style="font-size: 12px; font-weight: 700; color: var(--color-clay);">Word: ${escapeHtml(art.vietnamese_word)} (${escapeHtml(art.word_translation || '')})</span>` : ''}
      </div>
    `;
    container.appendChild(card);
  });
}

async function openAddArticleModal() {
  await loadLocationsOptions();
  document.getElementById('cultureModalTitle').textContent = 'Add Cultural Article';
  document.getElementById('editCultureId').value = '';
  document.getElementById('artTitle').value = '';
  document.getElementById('artCategory').value = 'Markets';
  document.getElementById('artSummary').value = '';
  document.getElementById('artContent').value = '';
  document.getElementById('artFact1').value = '';
  document.getElementById('artFact2').value = '';
  document.getElementById('artVietWord').value = '';
  document.getElementById('artTranslation').value = '';
  document.getElementById('artSourceTitle').value = '';
  document.getElementById('artSourceLabel').value = '';
  document.getElementById('artSourceAuthor').value = '';
  document.getElementById('artSourceDate').value = '';
  document.getElementById('artStatus').value = 'published';
  document.getElementById('artLocationId').value = '';
  document.getElementById('cultureModal').classList.add('open');
}

async function openEditArticleModalById(contentId) {
  await loadLocationsOptions();
  const art = adminCultureCache.find(a => a.content_id === contentId);
  if (!art) return;

  document.getElementById('cultureModalTitle').textContent = 'Edit Cultural Article';
  document.getElementById('editCultureId').value = art.content_id;
  document.getElementById('artTitle').value = art.title;
  document.getElementById('artCategory').value = art.category;
  document.getElementById('artSummary').value = art.summary;
  document.getElementById('artContent').value = art.content;
  document.getElementById('artFact1').value = art.fact_1 || '';
  document.getElementById('artFact2').value = art.fact_2 || '';
  document.getElementById('artVietWord').value = art.vietnamese_word || '';
  document.getElementById('artTranslation').value = art.word_translation || '';
  document.getElementById('artSourceTitle').value = art.source_title;
  document.getElementById('artSourceLabel').value = art.source_label;
  document.getElementById('artSourceAuthor').value = art.source_author;
  document.getElementById('artSourceDate').value = art.source_date;
  document.getElementById('artStatus').value = art.status || 'published';
  document.getElementById('artLocationId').value = art.location_id || '';
  document.getElementById('cultureModal').classList.add('open');
}

function closeCultureModal() {
  document.getElementById('cultureModal').classList.remove('open');
}

async function submitCultureForm(e) {
  e.preventDefault();
  const editId = document.getElementById('editCultureId').value;

  const payload = {
    title: document.getElementById('artTitle').value.trim(),
    category: document.getElementById('artCategory').value,
    summary: document.getElementById('artSummary').value.trim(),
    content: document.getElementById('artContent').value.trim(),
    fact_1: document.getElementById('artFact1').value.trim() || null,
    fact_2: document.getElementById('artFact2').value.trim() || null,
    vietnamese_word: document.getElementById('artVietWord').value.trim() || null,
    word_translation: document.getElementById('artTranslation').value.trim() || null,
    source_title: document.getElementById('artSourceTitle').value.trim(),
    source_author: document.getElementById('artSourceAuthor').value.trim(),
    source_date: document.getElementById('artSourceDate').value.trim(),
    source_label: document.getElementById('artSourceLabel').value.trim(),
    location_id: document.getElementById('artLocationId').value || null,
    status: document.getElementById('artStatus').value
  };

  try {
    const url = editId
      ? `${API_BASE}/api/admin/culture/${encodeURIComponent(editId)}`
      : `${API_BASE}/api/admin/culture`;
    const res = await fetch(url, {
      method: editId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || 'Server error');
    }
    closeCultureModal();
    await loadCultureList(activeCultureCategory);
    await loadDashboard();
  } catch (err) {
    alert('Failed to save article: ' + err.message);
  }
}

async function deleteArticle(contentId) {
  if (!confirm(`Delete cultural article ${contentId}?`)) return;
  try {
    await fetch(`${API_BASE}/api/admin/culture/${encodeURIComponent(contentId)}`, { method: 'DELETE' });
    await loadCultureList(activeCultureCategory);
    await loadDashboard();
  } catch (err) {
    alert('Failed to delete article: ' + err.message);
  }
}

// ================= LOCATIONS TAB =================

async function loadLocationsList() {
  try {
    const res = await fetch(`${API_BASE}/api/admin/locations-with-days`);
    const locs = res.ok ? await res.json() : [];
    adminLocWithDays = locs;
    adminLocationsCache = locs;
    renderLocations(locs);
    renderAdminMapPins(locs);
    renderLocationDayChips(totalAdminDays);
    await loadLocationsOptions();
    await loadAdminRoutes();
  } catch (err) {
    console.error('Failed to load locations:', err);
  }
}

function _filterLocsForDay(locs) {
  if (!locs) return [];
  if (adminLocMapDay === 'All') return locs;
  const targetDay = Number(adminLocMapDay);
  return locs.filter(l => Array.isArray(l.days) && l.days.includes(targetDay));
}

function renderLocations(locs) {
  const container = document.getElementById('adminLocationsList');
  if (!container) return;
  container.innerHTML = '';

  const visibleLocs = _filterLocsForDay(locs);
  if (visibleLocs.length === 0) {
    container.innerHTML = `
      <div class="coming-soon-card">
        <div class="cs-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"></polygon></svg>
        </div>
        <div class="cs-title-en">No pinpoints for ${adminLocMapDay === 'All' ? 'Can Tho yet' : `Day ${adminLocMapDay}`}</div>
        <div class="cs-title-vi">Chưa có địa điểm nào</div>
        <div class="cs-desc-en">Click anywhere on the map above to drop a pinpoint and assign an activity for ${adminLocMapDay === 'All' ? 'any day' : `Day ${adminLocMapDay}`}.</div>
        <div class="cs-desc-vi">Nhấp vào bất kỳ vị trí nào trên bản đồ để ghim địa điểm và gán hoạt động.</div>
        <button class="btn btn-primary-sm" onclick="openAddLocationModal()">+ Add Location</button>
      </div>
    `;
    return;
  }

  visibleLocs.forEach(loc => {
    const card = document.createElement('div');
    card.className = 'admin-card';
    const actBadges = Array.isArray(loc.assigned_activities) && loc.assigned_activities.length
      ? loc.assigned_activities.map(a =>
          `<span class="tag-cat" style="background:#E2F0E5; color:#2D4A36;">Day ${a.day_number}: ${escapeHtml(a.title)} (${escapeHtml(a.start_time)})</span>`
        ).join('')
      : `<span class="tag-stub">No day/activity assigned</span>`;
    card.innerHTML = `
      <div class="admin-card-header">
        <div style="display:flex; gap:10px; align-items:center;">
          ${loc.image_url ? `<img src="${escapeHtml(loc.image_url)}" alt="${escapeHtml(loc.name)}" class="loc-img-thumb">` : ''}
          <div>
            <h4 class="admin-card-title">${escapeHtml(loc.name)}</h4>
            <div style="font-size: 12px; color: var(--color-muted);">${escapeHtml(loc.address || '')} · ID: ${escapeHtml(loc.location_id)}</div>
          </div>
        </div>
        <div class="admin-card-actions">
          <button class="route-mini-btn" title="Print Location QR" onclick="openPrintLocationQrModal('${escapeHtml(loc.location_id)}')">Print QR</button>
          <button class="route-mini-btn" title="Add to Day Route" onclick="addStopToRoute('${escapeHtml(loc.location_id)}')">+ Route</button>
          <button class="btn-icon" title="Edit / Assign Day" onclick="openEditLocationModalById('${escapeHtml(loc.location_id)}')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
          </button>
          <button class="btn-icon danger" title="Delete" onclick="deleteLocation('${escapeHtml(loc.location_id)}')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
          </button>
        </div>
      </div>
      <div class="admin-card-body">${escapeHtml(loc.description || '')}</div>
      <div class="admin-card-meta">
        ${actBadges}
        ${loc.latitude !== null ? `<span class="tag-cat">Lat: ${loc.latitude}</span>` : ''}
        ${loc.longitude !== null ? `<span class="tag-cat">Lng: ${loc.longitude}</span>` : ''}
        ${loc.map_reference ? `<span class="tag-stub">${escapeHtml(loc.map_reference)}</span>` : ''}
      </div>
    `;
    container.appendChild(card);
  });
}

function populateLocationDayDropdown(selectedDay) {
  const sel = document.getElementById('locAssignDay');
  if (!sel) return;
  const maxDays = Math.max(totalAdminDays || 1, Number(selectedDay) || 1);
  sel.innerHTML = '';
  for (let i = 1; i <= maxDays; i++) {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = `Day ${i}`;
    sel.appendChild(opt);
  }
  sel.value = String(selectedDay || 1);
}

async function onLocationAssignDayChange() {
  const daySel = document.getElementById('locAssignDay');
  const actSel = document.getElementById('locExistingActivityId');
  if (!daySel || !actSel) return;
  const day = parseInt(daySel.value, 10) || 1;
  actSel.innerHTML = '<option value="">-- Create new activity below (or pin only) --</option>';
  try {
    const res = await fetch(`${API_BASE}/api/admin/planner?day=${day}`);
    if (res.ok) {
      const data = await res.json();
      const acts = data.activities || [];
      acts.forEach(a => {
        const opt = document.createElement('option');
        opt.value = a.activity_id;
        opt.textContent = `${a.start_time} · ${a.title}`;
        actSel.appendChild(opt);
      });
    }
  } catch (_) {}
  onLocationExistingActivityChange();
}

function onLocationExistingActivityChange() {
  const actSel = document.getElementById('locExistingActivityId');
  const newFields = document.getElementById('locNewActivityFields');
  if (!actSel || !newFields) return;
  newFields.style.display = actSel.value ? 'none' : 'block';
}

async function openAddLocationModal(prefillLat, prefillLng) {
  document.getElementById('locationModalTitle').textContent = 'Add & Publish Map Pinpoint';
  document.getElementById('editLocationMode').value = '';
  const idInput = document.getElementById('locId');
  idInput.value = `LOC-POI-${Date.now().toString().slice(-4)}`;
  idInput.readOnly = false;
  document.getElementById('locName').value = '';
  document.getElementById('locAddress').value = '';
  document.getElementById('locLat').value = prefillLat !== undefined ? prefillLat.toFixed(6) : '';
  document.getElementById('locLng').value = prefillLng !== undefined ? prefillLng.toFixed(6) : '';
  document.getElementById('locRef').value = '';
  document.getElementById('locDesc').value = '';
  const imgInput = document.getElementById('locImageUrl');
  if (imgInput) imgInput.value = '';
  const fileEl = document.getElementById('locImageFileInput');
  if (fileEl) fileEl.value = '';
  updateLocImagePreview();

  const defaultDay = adminLocMapDay !== 'All' ? Number(adminLocMapDay) : currentDay;
  populateLocationDayDropdown(defaultDay);
  const at = document.getElementById('locAssignTitle'); if (at) at.value = '';
  const as = document.getElementById('locAssignStart'); if (as) as.value = '08:00';
  const ae = document.getElementById('locAssignEnd'); if (ae) ae.value = '10:00';
  const aa = document.getElementById('locAssignAudience'); if (aa) aa.value = 'Everyone';

  await onLocationAssignDayChange();
  document.getElementById('locationModal').classList.add('open');
}

async function openEditLocationModalById(locId) {
  const loc = adminLocationsCache.find(l => l.location_id === locId);
  if (!loc) return;
  document.getElementById('locationModalTitle').textContent = 'Edit Map Pinpoint & Assign Activity';
  document.getElementById('editLocationMode').value = loc.location_id;
  const idInput = document.getElementById('locId');
  idInput.value = loc.location_id;
  idInput.readOnly = true;
  document.getElementById('locName').value = loc.name || '';
  document.getElementById('locAddress').value = loc.address || '';
  document.getElementById('locLat').value = loc.latitude ?? '';
  document.getElementById('locLng').value = loc.longitude ?? '';
  document.getElementById('locRef').value = loc.map_reference || '';
  document.getElementById('locDesc').value = loc.description || '';
  const imgInput = document.getElementById('locImageUrl');
  if (imgInput) imgInput.value = loc.image_url || '';
  const fileEl = document.getElementById('locImageFileInput');
  if (fileEl) fileEl.value = '';
  updateLocImagePreview();

  const firstAssignedDay = (Array.isArray(loc.days) && loc.days.length)
    ? loc.days[0]
    : (adminLocMapDay !== 'All' ? Number(adminLocMapDay) : currentDay);
  populateLocationDayDropdown(firstAssignedDay);
  const at = document.getElementById('locAssignTitle'); if (at) at.value = '';
  await onLocationAssignDayChange();
  if (Array.isArray(loc.assigned_activities) && loc.assigned_activities.length) {
    const match = loc.assigned_activities.find(a => a.day_number === firstAssignedDay);
    const actSel = document.getElementById('locExistingActivityId');
    if (actSel && match) {
      actSel.value = match.activity_id;
      onLocationExistingActivityChange();
    }
  }
  document.getElementById('locationModal').classList.add('open');
}

function closeLocationModal() {
  if (adminLeafletMap && adminPreviewMarker) {
    adminLeafletMap.removeLayer(adminPreviewMarker);
    adminPreviewMarker = null;
  }
  document.getElementById('locationModal').classList.remove('open');
}

async function submitLocationForm(e) {
  e.preventDefault();
  const editLocId = document.getElementById('editLocationMode').value;
  const latRaw = document.getElementById('locLat').value.trim();
  const lngRaw = document.getElementById('locLng').value.trim();

  const payload = {
    location_id: document.getElementById('locId').value.trim(),
    name: document.getElementById('locName').value.trim(),
    address: document.getElementById('locAddress').value.trim() || null,
    latitude: latRaw ? parseFloat(latRaw) : null,
    longitude: lngRaw ? parseFloat(lngRaw) : null,
    map_reference: document.getElementById('locRef').value.trim() || null,
    description: document.getElementById('locDesc').value.trim() || null,
    image_url: (document.getElementById('locImageUrl') || {}).value?.trim() || null
  };

  try {
    const url = editLocId
      ? `${API_BASE}/api/admin/locations/${encodeURIComponent(editLocId)}`
      : `${API_BASE}/api/admin/locations`;
    const res = await fetch(url, {
      method: editLocId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert('Error saving location: ' + (err.detail || 'Failed'));
      return;
    }

    const savedLoc = await res.json().catch(() => ({}));
    const locId = payload.location_id || savedLoc.location_id || editLocId;
    const assignDay = parseInt((document.getElementById('locAssignDay') || {}).value, 10) || 1;
    const existingActId = (document.getElementById('locExistingActivityId') || {}).value || '';
    const assignTitle = (document.getElementById('locAssignTitle') || {}).value?.trim();
    const assignStart = (document.getElementById('locAssignStart') || {}).value?.trim();
    const assignEnd = (document.getElementById('locAssignEnd') || {}).value?.trim();
    const assignAudience = (document.getElementById('locAssignAudience') || {}).value || 'Everyone';

    let linkedToDay = false;
    if (existingActId) {
      const linkRes = await fetch(`${API_BASE}/api/admin/planner/activity/${encodeURIComponent(existingActId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          day_number: assignDay,
          location_id: locId,
          venue_name: payload.name,
          status: 'published'
        })
      });
      if (!linkRes.ok) {
        const linkErr = await linkRes.json().catch(() => ({}));
        alert('Pinpoint saved, but failed to link existing activity: ' + (linkErr.detail || 'Server error'));
      } else {
        linkedToDay = true;
      }
    } else if (assignTitle) {
      const dateDay = 17 + assignDay;
      const actRes = await fetch(`${API_BASE}/api/admin/planner/activity`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          day_number: assignDay,
          date: `2026-11-${String(dateDay).padStart(2, '0')}`,
          start_time: assignStart || '08:00',
          end_time: assignEnd || null,
          title: assignTitle,
          venue_name: payload.name,
          target_audience: assignAudience,
          status: 'published',
          location_id: locId,
          description: null
        })
      });
      if (!actRes.ok) {
        const actErr = await actRes.json().catch(() => ({}));
        alert('Pinpoint saved, but failed to create activity: ' + (actErr.detail || 'Server error'));
      } else {
        linkedToDay = true;
      }
    }

    // Ensure the newly published pinpoint is visible on the map filter
    if (!linkedToDay && adminLocMapDay !== 'All') {
      adminLocMapDay = 'All';
    } else if (linkedToDay && adminLocMapDay !== 'All') {
      adminLocMapDay = assignDay;
    }

    closeLocationModal();
    await loadLocationsOptions();
    await loadLocationsList();
    await loadPlanner(currentDay);
    await loadDashboard();
  } catch (err) {
    alert('Failed: ' + err.message);
  }
}

async function deleteLocation(locId) {
  if (!confirm(`Delete map location ${locId}?`)) return;
  try {
    await fetch(`${API_BASE}/api/admin/locations/${encodeURIComponent(locId)}`, { method: 'DELETE' });
    await loadLocationsOptions();
    await loadLocationsList();
    await loadDashboard();
  } catch (err) {
    alert('Failed to delete location: ' + err.message);
  }
}

function updateLocImagePreview() {
  const url = (document.getElementById('locImageUrl') || {}).value?.trim() || '';
  const img = document.getElementById('locImagePreview');
  if (!img) return;
  if (url) {
    img.src = url;
    img.style.display = 'block';
  } else {
    img.style.display = 'none';
    img.src = '';
  }
}

async function uploadLocationPhoto(inputEl) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/upload-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, data_url: reader.result })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || 'Upload failed');
      const urlInput = document.getElementById('locImageUrl');
      if (urlInput) urlInput.value = data.image_url;
      updateLocImagePreview();
    } catch (err) {
      alert('Failed to upload image: ' + err.message);
    }
  };
  reader.readAsDataURL(file);
}

let activePrintQrEndpoint = '';
let activePrintQrFilename = 'qr-poster.png';
let activePrintBaseUrl = '';

async function resolveAdminPublicBaseUrl() {
  const qrInput = document.getElementById('qrBaseUrlInput');
  let baseUrl = qrInput ? qrInput.value.trim().replace(/\/+$/, '') : '';
  if (!baseUrl) {
    try {
      const infoRes = await fetch(`${API_BASE}/api/qr/info`);
      if (infoRes.ok) {
        const info = await infoRes.json();
        baseUrl = (info.base_url || '').replace(/\/+$/, '');
      }
    } catch (_) {}
  }
  return baseUrl || API_BASE;
}

async function openPrintQrPoster({ badge, title, subtitle, imageUrl, qrPath, scanQuery, downloadName, scanHint }) {
  activePrintBaseUrl = await resolveAdminPublicBaseUrl();
  activePrintQrEndpoint = qrPath;
  activePrintQrFilename = downloadName || 'qr-poster.png';

  const badgeEl = document.getElementById('posterKindBadge');
  if (badgeEl) badgeEl.textContent = badge || 'SorSU × CTU Cultural Exchange · Can Tho';
  document.getElementById('posterPlaceName').textContent = title || '—';
  document.getElementById('posterPlaceAddress').textContent = subtitle || 'Can Tho, Vietnam';

  const photoEl = document.getElementById('posterPlacePhoto');
  if (imageUrl) {
    photoEl.src = imageUrl;
    photoEl.style.display = 'block';
  } else {
    photoEl.style.display = 'none';
  }

  const hintEl = document.getElementById('posterScanHint');
  if (hintEl) hintEl.textContent = scanHint || 'Scan with the Cultural Assistant App to view details';

  const param = activePrintBaseUrl ? `?base_url=${encodeURIComponent(activePrintBaseUrl)}` : '';
  const qrSrc = `${API_BASE}${qrPath}${param}${param ? '&' : '?'}t=${Date.now()}`;
  document.getElementById('posterQrImg').src = qrSrc;
  document.getElementById('posterQrCodeText').textContent = `${activePrintBaseUrl}/app/?${scanQuery}`;

  document.getElementById('printLocationQrModal').classList.add('open');
}

async function openPrintLocationQrModal(locId) {
  const loc = adminLocationsCache.find(l => l.location_id === locId);
  if (!loc) return;
  await openPrintQrPoster({
    badge: 'Landmark Location · SorSU × CTU Exchange',
    title: loc.name || loc.location_id,
    subtitle: loc.address || 'Can Tho, Vietnam',
    imageUrl: loc.image_url || '',
    qrPath: `/api/qr/location/${encodeURIComponent(loc.location_id)}`,
    scanQuery: `scan_loc=${loc.location_id}`,
    downloadName: `location-qr-${loc.location_id}.png`,
    scanHint: 'Scan with the Cultural Assistant App to view location photo & details'
  });
}

async function openPrintActivityQrModal(activityId) {
  const act = adminActivitiesCache.find(a => a.activity_id === activityId);
  if (!act) return;
  const linkedLoc = act.location_id
    ? adminLocationsCache.find(l => l.location_id === act.location_id)
    : null;
  const timeInfo = `Day ${act.day_number} · ${act.start_time || ''}${act.end_time ? ' - ' + act.end_time : ''}`;
  await openPrintQrPoster({
    badge: `Itinerary Activity · ${timeInfo}`,
    title: act.title || act.activity_id,
    subtitle: `${act.venue_name || 'Can Tho'}${act.target_audience ? ' · ' + act.target_audience : ''}`,
    imageUrl: (linkedLoc && linkedLoc.image_url) || '',
    qrPath: `/api/qr/itinerary/${encodeURIComponent(act.activity_id)}`,
    scanQuery: `scan_act=${act.activity_id}`,
    downloadName: `itinerary-qr-${act.activity_id}.png`,
    scanHint: 'Scan with the Cultural Assistant App to view activity schedule & venue'
  });
}

async function openPrintArticleQrModal(contentId) {
  const art = adminCultureCache.find(a => a.content_id === contentId);
  if (!art) return;
  const linkedLoc = art.location_id
    ? adminLocationsCache.find(l => l.location_id === art.location_id)
    : null;
  await openPrintQrPoster({
    badge: `Cultural Article · ${art.category || 'Heritage'}`,
    title: art.title || art.content_id,
    subtitle: art.source_title ? `${art.source_title}${art.vietnamese_word ? ' · Word: ' + art.vietnamese_word : ''}` : 'Can Tho Cultural Library',
    imageUrl: (linkedLoc && linkedLoc.image_url) || '',
    qrPath: `/api/qr/culture/${encodeURIComponent(art.content_id)}`,
    scanQuery: `scan_art=${art.content_id}`,
    downloadName: `culture-qr-${art.content_id}.png`,
    scanHint: 'Scan with the Cultural Assistant App to read cultural story & vocabulary'
  });
}

function closePrintLocationQrModal() {
  document.getElementById('printLocationQrModal').classList.remove('open');
}

function downloadLocationQrPng() {
  if (!activePrintQrEndpoint) return;
  const param = activePrintBaseUrl ? `?base_url=${encodeURIComponent(activePrintBaseUrl)}` : '';
  const a = document.createElement('a');
  a.href = `${API_BASE}${activePrintQrEndpoint}${param}`;
  a.download = activePrintQrFilename || 'qr-poster.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ================= ADMIN LEAFLET MAP =================

function initAdminLeafletMap() {
  if (!window.L) return; // Leaflet not loaded
  const mapDiv = document.getElementById('adminLeafletMap');
  if (!mapDiv) return;

  // If already initialized, just invalidate size
  if (adminLeafletMap) {
    setTimeout(() => adminLeafletMap.invalidateSize(), 150);
    renderAdminMapPins(adminLocWithDays);
    return;
  }

  adminLeafletMap = L.map('adminLeafletMap').setView([10.0338, 105.7876], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19
  }).addTo(adminLeafletMap);

  // Click on map → drop preview marker & open Add Location modal with pre-filled coordinates
  adminLeafletMap.on('click', function (e) {
    if (adminPreviewMarker) {
      adminLeafletMap.removeLayer(adminPreviewMarker);
    }
    adminPreviewMarker = L.marker([e.latlng.lat, e.latlng.lng], { opacity: 0.75 }).addTo(adminLeafletMap);
    openAddLocationModal(e.latlng.lat, e.latlng.lng);
  });

  setTimeout(() => adminLeafletMap.invalidateSize(), 200);
  renderAdminMapPins(adminLocWithDays);
}

function renderAdminMapPins(locs) {
  if (!adminLeafletMap || !window.L) return;
  // Clear old markers
  adminLocationMarkers.forEach(m => adminLeafletMap.removeLayer(m));
  adminLocationMarkers = [];

  const filtered = _filterLocsForDay(locs);

  let plottedCount = 0;
  filtered.forEach(loc => {
    if (loc.latitude == null || loc.longitude == null) return;
    plottedCount++;
    const actsText = Array.isArray(loc.assigned_activities) && loc.assigned_activities.length
      ? loc.assigned_activities.map(a => `Day ${a.day_number}: ${escapeHtml(a.title)} (${escapeHtml(a.start_time)})`).join('<br>')
      : 'No day/activity assigned';
    const marker = L.marker([loc.latitude, loc.longitude])
      .addTo(adminLeafletMap)
      .bindPopup(`<strong>${escapeHtml(loc.name)}</strong><br>${escapeHtml(loc.address || '')}<br><div style="margin-top:4px;font-size:11.5px;color:#465D27;">${actsText}</div>
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:6px;">
          <button onclick="openEditLocationModalById('${escapeHtml(loc.location_id)}')" style="padding:4px 8px; font-size:11.5px; cursor:pointer;">Assign Day / Edit</button>
          <button onclick="addStopToRoute('${escapeHtml(loc.location_id)}')" style="padding:4px 8px; font-size:11.5px; background:#00B14F; color:#fff; border:none; border-radius:6px; cursor:pointer; font-weight:700;">+ Add to Route</button>
          <button onclick="openPrintLocationQrModal('${escapeHtml(loc.location_id)}')" style="padding:4px 8px; font-size:11.5px; background:#1F261C; color:#fff; border:none; border-radius:6px; cursor:pointer; font-weight:700;">Print QR</button>
        </div>`);
    adminLocationMarkers.push(marker);
  });

  const countEl = document.getElementById('adminMapCountLabel');
  if (countEl) {
    countEl.textContent = `${plottedCount} ${plottedCount === 1 ? 'pin' : 'pins'} published`;
  }
  renderAdminRoutePreview();
}

function filterLocationsByDay(day) {
  adminLocMapDay = day;
  // Update chip active state
  document.querySelectorAll('#locationDayChips .chip').forEach(c => {
    c.classList.toggle('active', c.dataset.day === String(day));
  });
  renderLocations(adminLocWithDays);
  renderAdminMapPins(adminLocWithDays);
}

function renderLocationDayChips(totalDays) {
  const container = document.getElementById('locationDayChips');
  if (!container) return;
  const days = Math.max(totalDays || 1, totalAdminDays || 1);
  container.innerHTML = '';

  const allChip = document.createElement('button');
  allChip.className = `chip ${adminLocMapDay === 'All' ? 'active' : ''}`;
  allChip.dataset.day = 'All';
  allChip.textContent = 'All Days';
  allChip.onclick = () => filterLocationsByDay('All');
  container.appendChild(allChip);

  for (let i = 1; i <= days; i++) {
    const chip = document.createElement('button');
    chip.className = `chip ${adminLocMapDay === i ? 'active' : ''}`;
    chip.dataset.day = String(i);
    chip.textContent = `Day ${i}`;
    chip.onclick = () => filterLocationsByDay(i);
    container.appendChild(chip);
  }
}

// ================= ADMIN DAY ROUTE BUILDER =================

function renderRouteDayDropdown() {
  const sel = document.getElementById('routeDaySelect');
  if (!sel) return;
  const prev = sel.value || '1';
  const days = Math.max(totalAdminDays || 1, Number(prev) || 1);
  sel.innerHTML = '';
  for (let i = 1; i <= days; i++) {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = `Day ${i}`;
    sel.appendChild(opt);
  }
  sel.value = prev;
}

async function loadAdminRoutes() {
  renderRouteDayDropdown();
  try {
    const res = await fetch(`${API_BASE}/api/admin/routes`);
    adminRoutesCache = res.ok ? await res.json() : [];
    syncRouteBuilderToSelectedDay();
    renderAdminSavedRoutesList();
  } catch (err) {
    console.error('Failed to load routes:', err);
  }
}

function onRouteDaySelectChange() {
  syncRouteBuilderToSelectedDay();
}

function syncRouteBuilderToSelectedDay() {
  const day = parseInt((document.getElementById('routeDaySelect') || {}).value, 10) || 1;
  const existing = adminRoutesCache.find(r => r.day_number === day);
  const titleEl = document.getElementById('routeTitleInput');
  const badgeEl = document.getElementById('routeStatusBadge');

  if (existing) {
    activeRouteStops = (existing.stops || []).map(s => s.location_id);
    if (titleEl) titleEl.value = existing.title || `Day ${day} Route`;
    if (badgeEl) {
      badgeEl.textContent = existing.status === 'published' ? 'Published' : 'Draft';
      badgeEl.style.background = existing.status === 'published' ? '#E2F0E5' : '#FFF4DC';
      badgeEl.style.color = existing.status === 'published' ? '#2D4A36' : '#8A5A00';
    }
  } else {
    activeRouteStops = [];
    if (titleEl) titleEl.value = `Day ${day} Route`;
    if (badgeEl) {
      badgeEl.textContent = 'Not Saved';
      badgeEl.style.background = '';
      badgeEl.style.color = '';
    }
  }
  renderRouteStopsList();
  renderAdminRoutePreview();
}

function addSelectedStopToRoute() {
  const picker = document.getElementById('routeStopPicker');
  if (!picker || !picker.value) {
    alert('Please select a pinpoint first.');
    return;
  }
  addStopToRoute(picker.value);
}

function addStopToRoute(locationId) {
  if (!locationId) return;
  if (activeRouteStops.includes(locationId)) {
    alert('That pinpoint is already in this day route.');
    return;
  }
  activeRouteStops.push(locationId);
  if (adminLeafletMap) adminLeafletMap.closePopup();
  renderRouteStopsList();
  renderAdminRoutePreview();
}

function moveRouteStop(index, delta) {
  const next = index + delta;
  if (next < 0 || next >= activeRouteStops.length) return;
  const tmp = activeRouteStops[index];
  activeRouteStops[index] = activeRouteStops[next];
  activeRouteStops[next] = tmp;
  renderRouteStopsList();
  renderAdminRoutePreview();
}

function removeRouteStop(index) {
  activeRouteStops.splice(index, 1);
  renderRouteStopsList();
  renderAdminRoutePreview();
}

function clearCurrentRouteDraft() {
  activeRouteStops = [];
  renderRouteStopsList();
  renderAdminRoutePreview();
}

function renderRouteStopsList() {
  const container = document.getElementById('routeStopsList');
  if (!container) return;
  if (!activeRouteStops.length) {
    container.innerHTML = `<div style="font-size:12.5px; color:var(--color-muted); padding:10px 12px; background:var(--color-bg); border-radius:12px;">No stops added yet. Click "+ Add to Route" on any map pinpoint or select one above (minimum 2 stops).</div>`;
    return;
  }

  container.innerHTML = activeRouteStops.map((locId, idx) => {
    const loc = adminLocationsCache.find(l => l.location_id === locId);
    const name = loc ? loc.name : locId;
    const sub = loc ? (loc.address || `${loc.latitude}, ${loc.longitude}`) : '';
    return `
      <div class="route-stop-row">
        <div class="route-stop-num">${idx + 1}</div>
        <div class="route-stop-meta">
          <div class="route-stop-name">${escapeHtml(name)}</div>
          <div class="route-stop-sub">${escapeHtml(sub)}</div>
        </div>
        <div class="route-stop-btns">
          <button type="button" class="route-mini-btn" onclick="moveRouteStop(${idx}, -1)" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="route-mini-btn" onclick="moveRouteStop(${idx}, 1)" ${idx === activeRouteStops.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="route-mini-btn danger" onclick="removeRouteStop(${idx})">✕</button>
        </div>
      </div>
    `;
  }).join('');
}

async function _fetchStreetRouteCoords(waypoints) {
  if (waypoints.length < 2) return waypoints;
  try {
    const coordsStr = waypoints.map(c => `${c[1]},${c[0]}`).join(';');
    const url = `https://router.project-osrm.org/route/v1/driving/${coordsStr}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (!res.ok) return waypoints;
    const data = await res.json();
    if (data.routes && data.routes[0] && data.routes[0].geometry && Array.isArray(data.routes[0].geometry.coordinates)) {
      return data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    }
  } catch (_) {}
  return waypoints;
}

async function renderAdminRoutePreview() {
  if (!adminLeafletMap || !window.L) return;
  if (adminRoutePolyline) {
    adminLeafletMap.removeLayer(adminRoutePolyline);
    adminRoutePolyline = null;
  }
  adminRouteMarkers.forEach(m => adminLeafletMap.removeLayer(m));
  adminRouteMarkers = [];

  const waypoints = [];
  activeRouteStops.forEach((locId, idx) => {
    const loc = adminLocationsCache.find(l => l.location_id === locId);
    if (!loc || loc.latitude == null || loc.longitude == null) return;
    waypoints.push([loc.latitude, loc.longitude]);

    const badgeIcon = L.divIcon({
      className: 'admin-route-stop-badge',
      html: `<div style="width:24px;height:24px;border-radius:50%;background:#00B14F;color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.28);">${idx + 1}</div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    });
    const m = L.marker([loc.latitude, loc.longitude], { icon: badgeIcon, interactive: false }).addTo(adminLeafletMap);
    adminRouteMarkers.push(m);
  });

  if (waypoints.length >= 2) {
    adminRoutePolyline = L.polyline(waypoints, { color: '#00B14F', weight: 5, opacity: 0.88 }).addTo(adminLeafletMap);
    const streetCoords = await _fetchStreetRouteCoords(waypoints);
    if (adminLeafletMap && adminRoutePolyline && streetCoords.length > 1) {
      adminRoutePolyline.setLatLngs(streetCoords);
    }
  }
}

async function saveAdminRoute(statusVal = 'published') {
  const day = parseInt((document.getElementById('routeDaySelect') || {}).value, 10) || 1;
  const title = (document.getElementById('routeTitleInput') || {}).value?.trim() || `Day ${day} Route`;
  if (activeRouteStops.length < 2) {
    alert('Please add at least 2 pinpoints to the route before saving.');
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/api/admin/routes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        day_number: day,
        title,
        stops: activeRouteStops.map(id => ({ location_id: id })),
        status: statusVal
      })
    });
    const data = await res.json();
    if (!res.ok) {
      alert('Failed to save route: ' + (data.detail || 'Server error'));
      return;
    }
    await loadAdminRoutes();
    alert(statusVal === 'published'
      ? `Day ${day} Route published! Students can now follow it on their map.`
      : `Day ${day} Route saved as draft.`);
  } catch (err) {
    alert('Failed to save route: ' + err.message);
  }
}

function renderAdminSavedRoutesList() {
  const container = document.getElementById('adminRoutesList');
  if (!container) return;
  if (!adminRoutesCache || adminRoutesCache.length === 0) {
    container.innerHTML = '';
    return;
  }
  container.innerHTML = `
    <div style="font-size:12px; font-weight:800; color:var(--color-muted); margin-bottom:6px; text-transform:uppercase; letter-spacing:0.4px;">Saved Day Routes</div>
    ${adminRoutesCache.map(r => {
      const stopNames = (r.stops || []).map(s => `${s.order}. ${escapeHtml(s.name)}`).join(' → ');
      const isPub = r.status === 'published';
      return `
        <div class="route-stop-row" style="margin-bottom:6px;">
          <div class="route-stop-num" style="background:${isPub ? '#00B14F' : '#8A5A00'};">D${r.day_number}</div>
          <div class="route-stop-meta">
            <div class="route-stop-name">${escapeHtml(r.title)} <span class="tag-stub" style="margin-left:4px;">${isPub ? 'Published' : 'Draft'}</span></div>
            <div class="route-stop-sub">${stopNames || 'No valid stops'}</div>
          </div>
          <div class="route-stop-btns">
            <button type="button" class="route-mini-btn" onclick="editAdminRouteDay(${r.day_number})">Load</button>
            ${!isPub ? `<button type="button" class="route-mini-btn" style="background:#00B14F;color:#fff;border-color:#00B14F;" onclick="publishSavedRoute(${r.id})">Publish</button>` : ''}
            <button type="button" class="route-mini-btn danger" onclick="deleteSavedRoute(${r.id})">Delete</button>
          </div>
        </div>
      `;
    }).join('')}
  `;
}

function editAdminRouteDay(dayNum) {
  const sel = document.getElementById('routeDaySelect');
  if (sel) sel.value = String(dayNum);
  syncRouteBuilderToSelectedDay();
}

async function publishSavedRoute(routeId) {
  await fetch(`${API_BASE}/api/admin/routes/${routeId}/publish`, { method: 'POST' });
  await loadAdminRoutes();
}

async function deleteSavedRoute(routeId) {
  if (!confirm('Delete this route?')) return;
  await fetch(`${API_BASE}/api/admin/routes/${routeId}`, { method: 'DELETE' });
  await loadAdminRoutes();
}

// ================= BROADCAST & APPROVALS TAB =================

async function loadBroadcastNotice() {
  try {
    const res = await fetch(`${API_BASE}/api/broadcast`);
    const data = await res.json();
    const msg = (data.message || '').trim();
    const timeLabel = (data.time_label || '').trim();
    const dayNum = data.day_number || 1;

    document.getElementById('broadcastMsgInput').value = msg;
    document.getElementById('broadcastTimeInput').value = timeLabel;
    document.getElementById('broadcastDayInput').value = dayNum;

    if (msg) {
      document.getElementById('activeBroadcastText').textContent = `"${msg}"`;
      document.getElementById('activeBroadcastMeta').textContent =
        `${timeLabel ? `Time: ${timeLabel} · ` : ''}Active Day ${dayNum} · Live on student devices`;
    } else {
      document.getElementById('activeBroadcastText').textContent = 'No active broadcast · Chưa có thông báo';
      document.getElementById('activeBroadcastMeta').textContent = `Active Day ${dayNum} · Students see "Coming soon"`;
    }
  } catch (err) {
    console.error('Failed to load broadcast notice:', err);
  }
}

async function saveBroadcastNotice() {
  const msg = document.getElementById('broadcastMsgInput').value.trim();
  const time = document.getElementById('broadcastTimeInput').value.trim();
  const day = parseInt(document.getElementById('broadcastDayInput').value, 10) || 1;

  try {
    await fetch(`${API_BASE}/api/admin/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: msg, time_label: time, day_number: day })
    });
    alert('Broadcast notice updated live!');
    await loadBroadcastNotice();
    await loadDashboard();
  } catch (err) {
    alert('Failed to update broadcast notice: ' + err.message);
  }
}

async function clearBroadcastNotice() {
  try {
    const day = parseInt(document.getElementById('broadcastDayInput').value, 10) || 1;
    await fetch(`${API_BASE}/api/admin/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '', time_label: '', day_number: day })
    });
    await loadBroadcastNotice();
    await loadDashboard();
  } catch (err) {
    alert('Failed to clear broadcast notice: ' + err.message);
  }
}

async function loadApprovals() {
  try {
    const res = await fetch(`${API_BASE}/api/admin/approvals?status=pending`);
    const pending = res.ok ? await res.json() : [];
    const listEl = document.getElementById('approvalsList');
    listEl.innerHTML = '';

    document.getElementById('navApprovalCount').textContent = String(pending.length);

    if (!pending || pending.length === 0) {
      listEl.innerHTML = `
        <div class="coming-soon-card">
          <div class="cs-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>
          </div>
          <div class="cs-title-en">Coming soon · No pending requests</div>
          <div class="cs-title-vi">Chưa có yêu cầu chờ duyệt</div>
          <div class="cs-desc-en">No faculty change proposals are awaiting review.</div>
          <div class="cs-desc-vi">Hiện tại không có đề xuất nào từ giảng viên cần phê duyệt.</div>
        </div>
      `;
      return;
    }

    pending.forEach(app => {
      const card = document.createElement('div');
      card.className = 'admin-card';
      card.innerHTML = `
        <div class="admin-card-header">
          <span style="font-weight: 700; color: var(--color-clay); font-size: 13.5px;">${escapeHtml(app.proposed_by)} · Day ${app.day_number}</span>
          <span class="tag-cat">${escapeHtml(app.proposed_time)}</span>
        </div>
        <h4 class="admin-card-title">${escapeHtml(app.title)}</h4>
        <div class="admin-card-body">${escapeHtml(app.change_description)}</div>
        <div style="display: flex; gap: 8px; margin-top: 10px;">
          <button class="btn btn-primary-sm" onclick="handleApprovalAction(${app.id}, 'approve')">Approve Change</button>
          <button class="btn-icon danger" style="border: 1px solid var(--color-clay); border-radius: 12px; padding: 6px 12px;" onclick="handleApprovalAction(${app.id}, 'reject')">Reject</button>
        </div>
      `;
      listEl.appendChild(card);
    });
  } catch (err) {
    console.error('Failed to load approvals:', err);
  }
}

async function handleApprovalAction(approvalId, action) {
  try {
    const res = await fetch(`${API_BASE}/api/admin/approvals/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approval_id: approvalId, action })
    });
    const result = await res.json();
    if (result.status === 'success') {
      alert(`Request has been ${action}d.`);
      await loadApprovals();
      await loadPlanner(currentDay);
      await loadDashboard();
    }
  } catch (err) {
    alert('Failed to update approval action: ' + err.message);
  }
}

// ================= DASHBOARD TAB =================

async function loadDashboard() {
  try {
    const res = await fetch(`${API_BASE}/api/admin/dashboard`);
    const data = await res.json();
    document.getElementById('statTotalActivities').textContent = data.metrics.total_activities;
    document.getElementById('statDayActivities').textContent = `${data.metrics.published_activities} published · ${data.metrics.draft_activities} drafts`;
    document.getElementById('statPendingApprovals').textContent = data.metrics.pending_approvals;
    document.getElementById('statParticipants').textContent = data.metrics.registered_participants;
    document.getElementById('statArticles').textContent = data.metrics.approved_articles;
    document.getElementById('statLocations').textContent = data.metrics.total_locations ?? 0;
    document.getElementById('draftVersionBadge').textContent = data.current_version;

    const totalRegCount = data.metrics.total_registrations ?? data.metrics.pending_registrations ?? 0;
    const navRegEl = document.getElementById('navRegCount');
    if (navRegEl) navRegEl.textContent = String(totalRegCount);
    const pendingRegText = document.getElementById('statPendingRegText');
    if (pendingRegText) {
      pendingRegText.textContent = `${totalRegCount} registered via QR · ${data.metrics.registered_participants} total accounts`;
    }

    const pubBtn = document.getElementById('publishBtn');
    const discardBtn = document.getElementById('discardBtn');
    if (pubBtn) {
      if (data.metrics.draft_activities > 0) {
        pubBtn.textContent = `Publish ${data.next_version} (${data.metrics.draft_activities} draft${data.metrics.draft_activities !== 1 ? 's' : ''})`;
        pubBtn.disabled = false;
        pubBtn.style.opacity = '1';
      } else {
        pubBtn.textContent = `All Published (${data.published_version})`;
        pubBtn.disabled = true;
        pubBtn.style.opacity = '0.6';
      }
    }
    if (discardBtn) {
      discardBtn.disabled = data.metrics.draft_activities === 0;
      discardBtn.style.opacity = data.metrics.draft_activities === 0 ? '0.5' : '1';
    }

    document.getElementById('navApprovalCount').textContent = String(data.metrics.pending_approvals);
  } catch (err) {
    console.error('Failed to load admin dashboard:', err);
  }
}

// ================= QR CODE & USER REGISTRATIONS =================

async function loadQrInfo() {
  try {
    const res = await fetch(`${API_BASE}/api/qr/info`);
    if (!res.ok) return;
    const data = await res.json();
    const input = document.getElementById('qrBaseUrlInput');
    if (input && !input.value.trim()) {
      input.value = data.base_url;
    }
    refreshQrCode();
  } catch (err) {
    console.error('Failed to load QR info:', err);
  }
}

function refreshQrCode() {
  const input = document.getElementById('qrBaseUrlInput');
  const base = input ? input.value.trim().replace(/\/+$/, '') : '';
  const param = base ? `?base_url=${encodeURIComponent(base)}` : '';
  const img = document.getElementById('registrationQrImg');
  const link = document.getElementById('registrationQrLink');
  if (img) img.src = `${API_BASE}/api/qr/registration${param}&t=${Date.now()}`.replace('&t=', param ? '&t=' : '?t=');
  const targetUrl = base ? `${base}/app/register.html` : `${API_BASE}/app/register.html`;
  if (link) {
    link.href = targetUrl;
    link.textContent = targetUrl;
  }
}

function downloadQrCode() {
  const input = document.getElementById('qrBaseUrlInput');
  const base = input ? input.value.trim().replace(/\/+$/, '') : '';
  const param = base ? `?base_url=${encodeURIComponent(base)}` : '';
  const a = document.createElement('a');
  a.href = `${API_BASE}/api/qr/registration${param}`;
  a.download = 'can-tho-registration-qr.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function copyQrLink() {
  const link = document.getElementById('registrationQrLink');
  if (link && link.textContent) {
    navigator.clipboard.writeText(link.textContent);
    alert('Copied registration link: ' + link.textContent);
  }
}

function filterAdminRegistrations(statusFilter, btn) {
  activeRegFilter = statusFilter;
  document.querySelectorAll('#regFilterChips .chip').forEach(c => c.classList.remove('active'));
  if (btn) btn.classList.add('active');
  loadRegistrations(statusFilter);
}

async function loadRegistrations(statusFilter = activeRegFilter) {
  activeRegFilter = statusFilter;
  try {
    const res = await fetch(`${API_BASE}/api/admin/registrations?status_filter=${encodeURIComponent(statusFilter)}`);
    const regs = res.ok ? await res.json() : [];
    renderRegistrations(regs);
  } catch (err) {
    console.error('Failed to load registrations:', err);
  }
}

function renderRegistrations(regs) {
  const listEl = document.getElementById('registrationsList');
  if (!listEl) return;
  listEl.innerHTML = '';

  if (!regs || regs.length === 0) {
    listEl.innerHTML = `
      <div class="coming-soon-card">
        <div class="cs-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle></svg>
        </div>
        <div class="cs-title-en">No registered participants yet</div>
        <div class="cs-title-vi">Chưa có người dùng nào đăng ký</div>
        <div class="cs-desc-en">Students and professors who register using the QR code will appear here with their invitation code.</div>
        <div class="cs-desc-vi">Sinh viên và giảng viên đăng ký qua mã QR sẽ hiển thị tại đây cùng mã mời.</div>
      </div>
    `;
    return;
  }

  regs.forEach(reg => {
    const card = document.createElement('div');
    card.className = 'admin-card';
    const roleLabel = reg.role === 'professor' ? 'PROFESSOR' : 'STUDENT';
    const isPending = reg.status === 'pending';
    const regDate = reg.created_at ? new Date(reg.created_at).toLocaleString() : '';
    card.innerHTML = `
      <div class="admin-card-header">
        <div>
          <h4 class="admin-card-title">${escapeHtml(reg.full_name)}</h4>
          <div style="font-size:12px; color:var(--color-muted); margin-top:2px;">
            ID: <strong>${escapeHtml(reg.school_id)}</strong> · Age: ${escapeHtml(reg.age)} · ${escapeHtml(reg.email)}
          </div>
        </div>
        <span class="tag-cat">${roleLabel}</span>
      </div>
      <div class="admin-card-meta" style="margin-top:8px;">
        ${reg.generated_invite_code
          ? `<span class="tag-cat" style="background:#E2F0E5; color:#2D4A36;">Invite Code: ${escapeHtml(reg.generated_invite_code)}</span>`
          : ''}
        <span class="tag-stub">Status: ${escapeHtml(reg.status === 'approved' ? 'REGISTERED' : reg.status.toUpperCase())}</span>
        ${regDate ? `<span style="font-size:11.5px; color:var(--color-muted);">Registered: ${escapeHtml(regDate)}</span>` : ''}
      </div>
      <div style="display:flex; gap:8px; margin-top:12px; flex-wrap:wrap;">
        ${isPending ? `
          <button class="btn btn-primary-sm" onclick="confirmRegistration(${reg.id})">Confirm &amp; Issue Code</button>
          <button class="btn-icon danger" style="border:1px solid var(--color-clay); border-radius:12px; padding:6px 12px;" onclick="rejectRegistration(${reg.id})">Decline</button>
        ` : ''}
        <button class="btn-icon danger" style="border:1px solid rgba(185,28,28,0.35); border-radius:12px; padding:6px 12px; font-size:12px;" onclick="deleteRegistration(${reg.id}, '${escapeHtml(reg.full_name)}')">Revoke / Remove</button>
      </div>
    `;
    listEl.appendChild(card);
  });
}

async function confirmRegistration(regId) {
  try {
    const res = await fetch(`${API_BASE}/api/admin/registrations/${regId}/confirm`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      alert('Failed to confirm registration: ' + (data.detail || 'Server error'));
      return;
    }
    alert(`Confirmed! Invitation Code: ${data.invite_code}`);
    await Promise.all([loadRegistrations(activeRegFilter), loadDashboard()]);
  } catch (err) {
    alert('Failed to confirm: ' + err.message);
  }
}

async function rejectRegistration(regId) {
  if (!confirm('Decline this registration request?')) return;
  try {
    await fetch(`${API_BASE}/api/admin/registrations/${regId}/reject`, { method: 'POST' });
    await Promise.all([loadRegistrations(activeRegFilter), loadDashboard()]);
  } catch (err) {
    alert('Failed to decline: ' + err.message);
  }
}

async function deleteRegistration(regId, fullName) {
  if (!confirm(`Revoke access and remove ${fullName || 'this participant'}? Their invitation code will stop working immediately.`)) return;
  try {
    const res = await fetch(`${API_BASE}/api/admin/registrations/${regId}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert('Failed to revoke participant: ' + (data.detail || 'Server error'));
      return;
    }
    await Promise.all([loadRegistrations(activeRegFilter), loadDashboard()]);
  } catch (err) {
    alert('Failed to revoke participant: ' + err.message);
  }
}

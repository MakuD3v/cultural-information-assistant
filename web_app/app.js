// ── Can Tho photo pool for culture cards ──
const CANTHO_PHOTOS = [
  'assets/images/cantho-boat-market.jpg',
  'assets/images/cantho-street-vendor.jpg',
  'assets/images/cantho-market-stall.jpg',
  'assets/images/cantho-floating-market.jpg',
  'assets/images/cantho-heritage-street.jpg',
  'assets/images/cantho-local-market.jpg',
];

function pickPhoto(index) {
  return CANTHO_PHOTOS[index % CANTHO_PHOTOS.length];
}

function setHomeHeroPhoto(src) {
  const img = document.getElementById('homeHeroPhoto');
  if (img) {
    runAnime({ targets: img, opacity: [0.3, 1], duration: 350, easing: 'easeOutCubic' });
    img.src = src;
  }
}

const API_BASE = window.location.protocol.startsWith('http') ? window.location.origin : 'http://localhost:8000';

let currentUser = null;
let currentTab = 0; // 0: Home, 1: Plan, 2: Ask, 3: Map, 4: Culture, 5: More
let isOffline = false;
let showSteps = true;
let programDay = 1;
let activePlanDay = 1;
let totalProgramDays = 1;
let selectedCultureCategory = 'All';
let broadcastData = null;
let offlineMeta = null;
let cachedPublishedActivities = [];
let cachedArticles = [];

let mapLocations = [];
let filteredMapLocations = [];
let activeMapFilter = 'Today';
let selectedMapIndex = 0;
let leafletMap = null;
let leafletMarkers = [];
let leafletRouteLine = null;
let mapInitialized = false;

// ================= LANGUAGE (EN / VI) & THEME (LIGHT / DARK) =================

let appLang = localStorage.getItem('cultural_lang') === 'vi' ? 'vi' : 'en';
let appTheme = localStorage.getItem('cultural_theme') === 'dark' ? 'dark' : 'light';

const I18N_APP = {
  en: {
    login_greeting: 'Xin chào, welcome',
    login_heading: 'Your Can Tho\nprogram, in one place',
    login_sub: 'Your schedule, interactive map, and verified cultural notes.',
    login_field_label: 'Invite code or Email / ID',
    login_code_ph: 'e.g. SORSU-CTU-01 or your email',
    login_pwd_label: 'Password',
    login_pwd_ph: 'Enter your password',
    login_hint: 'Already have an invite code? Enter it above — or sign in with your registered email/ID & password.',
    login_continue: 'Continue',
    login_email_link: 'Sign in with Email / ID & Password',
    login_reg_link: 'New student / professor? Register here (or scan QR)',
    login_privacy: 'We keep your name, email and role. Questions you type are saved anonymously.',
    home_hello: 'Hello,',
    home_search: 'Ask the guide — schedule, places, words…',
    home_explore: 'Explore program',
    nav_home: 'Home',
    nav_plan: 'Plan',
    nav_map: 'Map',
    nav_culture: 'Culture',
    nav_more: 'More',
    tile_plan_sub: 'Daily itinerary',
    tile_map_sub: 'Can Tho landmarks',
    tile_culture_sub: 'Approved articles',
    tile_scan_name: 'Scan',
    tile_scan_sub: 'Scan place QR',
    scan_modal_title: 'QR Place Scanner',
    scan_modal_sub: 'Point camera at a Can Tho location QR code',
    scan_switch_cam: 'Switch Camera',
    scan_retry_cam: 'Restart Camera',
    scan_manual_lbl: 'No camera? Enter Location ID manually',
    scan_lookup_btn: 'Open',
    ask_title: 'Ask the guide',
    ask_sub: 'Ask about your schedule, approved Can Tho articles, this app, or simple questions about Vietnam & the Philippines.',
    offline_banner: 'Offline mode. Searching the saved schedule.',
    chip_today: 'Today',
    chip_phrases: 'VN & PH phrases',
    chip_help: 'App help',
    ask_ph: 'Ask about the schedule or Can Tho...',
    map_chip_route: 'Route',
    map_chip_today: 'Today',
    map_chip_all: 'All days',
    map_chip_culture: 'Culture sites',
    map_schematic: 'Can Tho Interactive Map',
    map_details: 'Details',
    map_ask: 'Ask about this',
    map_enable_gps: 'Enable GPS',
    culture_sub: 'Places and traditions from approved articles.',
    culture_browse: 'Browse by',
    cat_markets: 'Markets',
    cat_heritage: 'Heritage',
    cat_music: 'Music',
    cat_food: 'Food',
    cat_words: 'Words',
    culture_articles_title: 'Articles & Places',
    word_to_learn: 'Word to learn',
    more_invite_label: 'Your Invitation Code',
    more_copy: 'Copy',
    more_knows: 'What the guide knows',
    more_itinerary_title: 'Program itinerary',
    set_lang_title: 'Language',
    set_lang_sub: 'English or Tiếng Việt',
    set_dark_title: 'Dark mode',
    set_dark_sub: 'Switch light & dark theme',
    set_steps_title: 'Show how I answered',
    set_steps_sub: 'Steps under every answer',
    set_offline_title: 'Keep schedule offline',
    more_report: 'Ask coordinator / Report issue',
    more_privacy_title: 'Privacy',
    more_privacy_desc: 'We keep your name, email and role. Questions you type are saved without your name.',
    more_signout: 'Sign out',
    popup_invite_title: 'Your Invitation Code',
    popup_invite_sub: 'Save this code! You can use it anytime to sign in directly.',
    popup_copy: 'Copy Code',
    popup_continue: 'Continue to App'
  },
  vi: {
    login_greeting: 'Xin chào, chào mừng bạn',
    login_heading: 'Chương trình Cần Thơ\ntrong một ứng dụng',
    login_sub: 'Lịch trình, bản đồ tương tác và thông tin văn hóa đã xác thực.',
    login_field_label: 'Mã mời hoặc Email / Mã số',
    login_code_ph: 'VD: SORSU-CTU-01 hoặc email của bạn',
    login_pwd_label: 'Mật khẩu',
    login_pwd_ph: 'Nhập mật khẩu của bạn',
    login_hint: 'Đã có mã mời? Nhập ở trên — hoặc đăng nhập bằng email/mã số & mật khẩu.',
    login_continue: 'Tiếp tục',
    login_email_link: 'Đăng nhập bằng Email / Mã số & Mật khẩu',
    login_reg_link: 'Sinh viên / giảng viên mới? Đăng ký tại đây (hoặc quét QR)',
    login_privacy: 'Chúng tôi lưu tên, email và vai trò của bạn. Câu hỏi được lưu ẩn danh.',
    home_hello: 'Xin chào,',
    home_search: 'Hỏi hướng dẫn viên — lịch trình, địa điểm, từ vựng…',
    home_explore: 'Khám phá chương trình',
    nav_home: 'Trang chủ',
    nav_plan: 'Lịch trình',
    nav_map: 'Bản đồ',
    nav_culture: 'Văn hóa',
    nav_more: 'Thêm',
    tile_plan_sub: 'Hoạt động hằng ngày',
    tile_map_sub: 'Địa điểm Cần Thơ',
    tile_culture_sub: 'Bài viết đã duyệt',
    tile_scan_name: 'Quét QR',
    tile_scan_sub: 'Quét mã địa điểm',
    scan_modal_title: 'Máy quét QR Địa điểm',
    scan_modal_sub: 'Hướng camera vào mã QR tại địa điểm Cần Thơ',
    scan_switch_cam: 'Đổi Camera',
    scan_retry_cam: 'Mở lại Camera',
    scan_manual_lbl: 'Không có camera? Nhập mã địa điểm',
    scan_lookup_btn: 'Mở',
    ask_title: 'Hỏi hướng dẫn viên',
    ask_sub: 'Hỏi về lịch trình, văn hóa Cần Thơ, cách dùng ứng dụng hoặc kiến thức Việt Nam & Philippines.',
    offline_banner: 'Chế độ ngoại tuyến. Đang tìm trong lịch trình đã lưu.',
    chip_today: 'Hôm nay',
    chip_phrases: 'Câu giao tiếp VN & PH',
    chip_help: 'Trợ giúp',
    ask_ph: 'Hỏi về lịch trình hoặc Cần Thơ...',
    map_chip_route: 'Lộ trình',
    map_chip_today: 'Hôm nay',
    map_chip_all: 'Tất cả ngày',
    map_chip_culture: 'Điểm văn hóa',
    map_schematic: 'Bản đồ tương tác Cần Thơ',
    map_details: 'Chi tiết',
    map_ask: 'Hỏi về nơi này',
    map_enable_gps: 'Bật GPS',
    culture_sub: 'Địa danh và truyền thống từ bài viết đã duyệt.',
    culture_browse: 'Danh mục',
    cat_markets: 'Chợ nổi',
    cat_heritage: 'Di sản',
    cat_music: 'Âm nhạc',
    cat_food: 'Ẩm thực',
    cat_words: 'Từ vựng',
    culture_articles_title: 'Bài viết & Địa điểm',
    word_to_learn: 'Từ vựng hôm nay',
    more_invite_label: 'Mã mời của bạn',
    more_copy: 'Sao chép',
    more_knows: 'Dữ liệu hướng dẫn viên',
    more_itinerary_title: 'Lịch trình chương trình',
    set_lang_title: 'Ngôn ngữ',
    set_lang_sub: 'English hoặc Tiếng Việt',
    set_dark_title: 'Chế độ tối',
    set_dark_sub: 'Chuyển giao diện sáng & tối',
    set_steps_title: 'Hiển thị cách trả lời',
    set_steps_sub: 'Các bước dưới mỗi câu trả lời',
    set_offline_title: 'Lưu lịch trình ngoại tuyến',
    more_report: 'Hỏi điều phối viên / Báo lỗi',
    more_privacy_title: 'Quyền riêng tư',
    more_privacy_desc: 'Chúng tôi lưu tên, email và vai trò. Câu hỏi bạn nhập không gắn tên của bạn.',
    more_signout: 'Đăng xuất',
    popup_invite_title: 'Mã mời của bạn',
    popup_invite_sub: 'Hãy lưu mã này! Bạn có thể dùng để đăng nhập trực tiếp lần sau.',
    popup_copy: 'Sao chép mã',
    popup_continue: 'Vào ứng dụng'
  }
};

function applyAppTheme(theme) {
  appTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', appTheme);
  localStorage.setItem('cultural_theme', appTheme);
  document.querySelectorAll('.js-theme-icon').forEach(el => {
    el.textContent = appTheme === 'dark' ? '☀️' : '🌙';
  });
  const toggleEl = document.getElementById('toggleDarkMode');
  if (toggleEl) toggleEl.checked = appTheme === 'dark';
}

function setAppTheme(theme) {
  applyAppTheme(theme);
}

function toggleAppTheme() {
  applyAppTheme(appTheme === 'dark' ? 'light' : 'dark');
}

function applyAppLanguage(lang) {
  appLang = lang === 'vi' ? 'vi' : 'en';
  document.documentElement.lang = appLang;
  localStorage.setItem('cultural_lang', appLang);

  const dict = I18N_APP[appLang] || I18N_APP.en;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (dict[key]) {
      if (dict[key].includes('\n')) {
        el.innerHTML = escapeHtml(dict[key]).replace(/\n/g, '<br>');
      } else {
        el.textContent = dict[key];
      }
    }
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (dict[key]) el.placeholder = dict[key];
  });
  document.querySelectorAll('.js-lang-label').forEach(el => {
    el.textContent = appLang === 'vi' ? 'EN' : 'VI';
  });
  document.querySelectorAll('.js-lang-opt-en').forEach(el => el.classList.toggle('active', appLang === 'en'));
  document.querySelectorAll('.js-lang-opt-vi').forEach(el => el.classList.toggle('active', appLang === 'vi'));

  const routeChip = document.getElementById('mapRouteChip');
  if (routeChip && publishedRoutes.length > 0) {
    routeChip.textContent = `${dict.map_chip_route} (${publishedRoutes.length})`;
  }
}

function setAppLanguage(lang) {
  applyAppLanguage(lang);
}

function toggleAppLanguage() {
  applyAppLanguage(appLang === 'en' ? 'vi' : 'en');
}

applyAppTheme(appTheme);

let pendingScanLocId = '';

document.addEventListener('DOMContentLoaded', () => {
  applyAppTheme(appTheme);
  applyAppLanguage(appLang);
  setupEventListeners();
  const params = new URLSearchParams(window.location.search);
  const prefillCode = params.get('code');
  const prefillEmail = params.get('login_email');
  const scanLocParam = params.get('scan_loc');
  const scanActParam = params.get('scan_act');
  const scanArtParam = params.get('scan_art');
  if (scanActParam) {
    pendingScanLocId = `?scan_act=${encodeURIComponent(scanActParam.trim())}`;
  } else if (scanArtParam) {
    pendingScanLocId = `?scan_art=${encodeURIComponent(scanArtParam.trim())}`;
  } else if (scanLocParam) {
    pendingScanLocId = `?scan_loc=${encodeURIComponent(scanLocParam.trim())}`;
  }
  if (prefillCode) {
    const codeInput = document.getElementById('inviteCodeInput');
    if (codeInput) codeInput.value = prefillCode.trim();
  } else if (prefillEmail) {
    enablePasswordLoginMode(prefillEmail.trim());
  }
  loadAllData();
  animateLoginEntrance();

  // Auto-refresh from PostgreSQL when returning from Admin or switching back to tab
  window.addEventListener('focus', refreshActiveTabFromDb);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshActiveTabFromDb();
  });
});

function refreshActiveTabFromDb() {
  if (!currentUser) return;
  loadBroadcastNotice();
  if (currentTab === 0) loadHomeDashboard();
  else if (currentTab === 1) loadPlanDays(activePlanDay);
  else if (currentTab === 3) loadMapLocations();
  else if (currentTab === 4) loadCultureModule(selectedCultureCategory);
  else if (currentTab === 5) loadMoreTabCounts();
}

// ================= ANIME.JS ANIMATION HELPERS =================

function runAnime(opts) {
  if (typeof window.anime === 'function') {
    window.anime(opts);
  }
}

function animateLoginEntrance() {
  runAnime({
    targets: '#view-login .login-sheet > *',
    translateY: [18, 0],
    opacity: [0, 1],
    delay: typeof window.anime === 'function' ? window.anime.stagger(55) : 0,
    duration: 480,
    easing: 'easeOutCubic'
  });
}

function animateHomeTiles() {
  runAnime({
    targets: '#tab-home .home-tile-lg',
    translateY: [16, 0],
    scale: [0.96, 1],
    opacity: [0, 1],
    delay: typeof window.anime === 'function' ? window.anime.stagger(55, { start: 60 }) : 0,
    duration: 420,
    easing: 'easeOutCubic'
  });
  runAnime({
    targets: '#tab-home .home-bottom-strip',
    translateY: [12, 0],
    opacity: [0, 1],
    duration: 420,
    delay: 220,
    easing: 'easeOutCubic'
  });
}

function animateStagger(selector) {
  runAnime({
    targets: selector,
    translateY: [14, 0],
    opacity: [0, 1],
    delay: typeof window.anime === 'function' ? window.anime.stagger(45) : 0,
    duration: 360,
    easing: 'easeOutCubic'
  });
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function setupEventListeners() {
  document.getElementById('loginContinueBtn').addEventListener('click', handleLogin);
  document.getElementById('inviteCodeInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleLogin();
  });

  document.getElementById('staffLoginLink').addEventListener('click', (e) => {
    e.preventDefault();
    enablePasswordLoginMode('');
  });

  const codeInputEl = document.getElementById('inviteCodeInput');
  if (codeInputEl) {
    codeInputEl.addEventListener('input', () => {
      if (codeInputEl.value.includes('@')) {
        const pwdWrap = document.getElementById('loginPasswordWrap');
        if (pwdWrap && pwdWrap.style.display === 'none') {
          pwdWrap.style.display = 'block';
        }
      }
    });
  }

  const pwdInputEl = document.getElementById('loginPasswordInput');
  if (pwdInputEl) {
    pwdInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleLogin();
    });
  }

  document.getElementById('guideInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleSendGuide();
  });

  const toggleStepsEl = document.getElementById('toggleSteps');
  if (toggleStepsEl) {
    toggleStepsEl.addEventListener('change', (e) => {
      showSteps = e.target.checked;
    });
  }

  const toggleOfflineEl = document.getElementById('toggleOffline');
  if (toggleOfflineEl) {
    toggleOfflineEl.addEventListener('change', (e) => {
      if (e.target.checked) {
        syncOfflineMeta();
      }
    });
  }
}

async function loadAllData() {
  await loadBroadcastNotice();
  await Promise.all([
    syncOfflineMeta(),
    loadHomeDashboard(),
    loadPlanDays(activePlanDay),
    loadCultureModule(selectedCultureCategory),
    loadMapLocations(),
    loadMoreTabCounts()
  ]);
  seedInitialChat();
}

// ================= BILINGUAL COMING SOON HELPER =================

function getComingSoonHtml(enMsg = 'Nothing to display yet.', viMsg = 'Chưa có nội dung để hiển thị.') {
  return `
    <div class="coming-soon-card">
      <div class="cs-icon">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"></circle>
          <polyline points="12 6 12 12 16 14"></polyline>
        </svg>
      </div>
      <div class="cs-title-en">Coming soon</div>
      <div class="cs-title-vi">Sắp ra mắt</div>
      <div class="cs-desc-en">${escapeHtml(enMsg)}</div>
      <div class="cs-desc-vi">${escapeHtml(viMsg)}</div>
    </div>
  `;
}

// ================= AUTHENTICATION =================

function enablePasswordLoginMode(prefillValue = '') {
  const label = document.getElementById('loginFieldLabel');
  const input = document.getElementById('inviteCodeInput');
  const pwdWrap = document.getElementById('loginPasswordWrap');
  const pwdInput = document.getElementById('loginPasswordInput');
  if (label) label.textContent = 'Email or Student / Professor ID';
  if (pwdWrap) pwdWrap.style.display = 'block';
  if (input) {
    input.placeholder = 'Enter your email or Student/Professor ID';
    if (prefillValue) {
      input.value = prefillValue;
      if (pwdInput) pwdInput.focus();
    } else {
      input.focus();
    }
  }
}

async function handleLogin() {
  const input = document.getElementById('inviteCodeInput');
  const errorEl = document.getElementById('loginError');
  const code = input ? input.value.trim() : '';

  if (!code) {
    if (errorEl) {
      errorEl.textContent = 'Please enter your invite code, email, or Student/Professor ID.';
      errorEl.style.display = 'block';
    }
    return;
  }

  if (errorEl) errorEl.style.display = 'none';

  const pwdInput = document.getElementById('loginPasswordInput');
  const password = pwdInput ? pwdInput.value : '';

  try {
    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invite_code: code, password: password || null })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      if (res.status === 401 && errData.detail && errData.detail.toLowerCase().includes('password')) {
        const pwdWrap = document.getElementById('loginPasswordWrap');
        if (pwdWrap) pwdWrap.style.display = 'block';
        if (pwdInput) pwdInput.focus();
      }
      if (errorEl) {
        errorEl.textContent = errData.detail || 'Invalid invite code or email. Please check your details.';
        errorEl.style.display = 'block';
      }
      return;
    }

    currentUser = await res.json();
    updateUserLabels();

    document.getElementById('view-login').classList.remove('active');
    document.getElementById('view-main').classList.add('active');
    await loadAllData();
    switchNav(0);

    // Show the user their Invitation Code right after signing in (especially when logging in via Email/ID + Password)
    const loggedInWithCode = code.toUpperCase() === (currentUser.invite_code || '').toUpperCase();
    if (!loggedInWithCode && currentUser.invite_code) {
      showInviteCodeModal(currentUser.invite_code);
    }

    if (pendingScanLocId) {
      const targetLoc = pendingScanLocId;
      pendingScanLocId = '';
      openQrScannerModal(targetLoc);
    }
  } catch (err) {
    if (errorEl) {
      errorEl.textContent = 'Unable to connect to the server. Make sure the backend is running.';
      errorEl.style.display = 'block';
    }
  }
}

function showInviteCodeModal(inviteCode) {
  const modal = document.getElementById('modal-invite-code');
  const textEl = document.getElementById('popupInviteCodeText');
  if (textEl) textEl.textContent = inviteCode;
  if (modal) modal.style.display = 'flex';
}

function closeInviteCodeModal() {
  const modal = document.getElementById('modal-invite-code');
  if (modal) modal.style.display = 'none';
}

function copyMyInviteCode(btnEl) {
  const code = currentUser && currentUser.invite_code ? currentUser.invite_code : '';
  if (!code) return;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(code).catch(() => {});
  }
  if (btnEl) {
    const prev = btnEl.textContent;
    btnEl.textContent = 'Copied!';
    setTimeout(() => { btnEl.textContent = prev; }, 1600);
  } else {
    alert(`Copied invitation code: ${code}`);
  }
}

function updateUserLabels() {
  if (!currentUser) return;
  const firstName = (currentUser.full_name || '').split(' ')[0] || 'Guest';
  const initials = currentUser.avatar_initials || firstName.substring(0, 2).toUpperCase();
  const cohortLabel = `Day ${activePlanDay} · ${currentUser.cohort || ''}`;

  document.getElementById('homeUserName').textContent = firstName;
  document.getElementById('homeUserCohort').textContent = cohortLabel;
  document.getElementById('homeUserAvatar').textContent = initials;
  document.getElementById('moreUserName').textContent = currentUser.full_name || '';
  document.getElementById('moreUserAvatar').textContent = initials;
  document.getElementById('moreUserRole').textContent = (currentUser.role || '').toUpperCase();
  document.getElementById('moreUserCohort').textContent = currentUser.cohort || '';
  const moreInviteEl = document.getElementById('moreUserInviteCode');
  if (moreInviteEl) moreInviteEl.textContent = currentUser.invite_code || '—';
  document.getElementById('planCohortSubtitle').textContent = cohortLabel;
}

function handleSignOut() {
  currentUser = null;
  const errorEl = document.getElementById('loginError');
  if (errorEl) errorEl.style.display = 'none';
  document.getElementById('view-main').classList.remove('active');
  document.getElementById('view-login').classList.add('active');
}

// ================= PRIMARY NAVIGATION =================

function switchNav(tabIndex) {
  currentTab = tabIndex;

  // Bottom nav items order: Home(0), Plan(1), Map(2 in navBtns = tab 3), Culture(3 in navBtns = tab 4), More(4 in navBtns = tab 5)
  const navBtns = document.querySelectorAll('.mobile-nav-bar .nav-item');
  navBtns.forEach((btn, idx) => {
    let isActive = false;
    if (tabIndex === 0 && idx === 0) isActive = true;
    if (tabIndex === 1 && idx === 1) isActive = true;
    if (tabIndex === 3 && idx === 2) isActive = true;
    if (tabIndex === 4 && idx === 3) isActive = true;
    if (tabIndex === 5 && idx === 4) isActive = true;
    btn.classList.toggle('active', isActive);
  });

  const tabContents = document.querySelectorAll('.tab-content');
  tabContents.forEach(tc => tc.classList.remove('active'));

  const tabIds = ['tab-home', 'tab-plan', 'tab-ask', 'tab-map', 'tab-culture', 'tab-more'];
  const target = document.getElementById(tabIds[tabIndex]);
  if (target) {
    target.classList.add('active');
    runAnime({
      targets: target,
      opacity: [0.4, 1],
      translateY: [10, 0],
      duration: 280,
      easing: 'easeOutCubic'
    });
  }

  if (tabIndex === 0) {
    loadHomeDashboard();
    animateHomeTiles();
  }
  if (tabIndex === 1) loadPlanDays(activePlanDay);
  if (tabIndex === 3) {
    initLeafletMap();
    loadMapLocations();
    setTimeout(() => {
      if (leafletMap) {
        leafletMap.invalidateSize();
        renderMapPins(true);
      }
    }, 150);
  }
  if (tabIndex === 4) loadCultureModule(selectedCultureCategory);
  if (tabIndex === 5) loadMoreTabCounts();
}

// ================= CAMERA QR SCANNER (SCAN LOCATION QR) =================

let qrMediaStream = null;
let qrScanRafId = null;
let qrBarcodeDetector = null;
let qrResolvingNow = false;
let qrPreferredFacing = 'environment';

function switchQrCamera() {
  qrPreferredFacing = qrPreferredFacing === 'environment' ? 'user' : 'environment';
  _startCameraScanner();
}

function _stopQrCamera() {
  if (qrScanRafId) {
    cancelAnimationFrame(qrScanRafId);
    qrScanRafId = null;
  }
  if (qrMediaStream) {
    qrMediaStream.getTracks().forEach(t => t.stop());
    qrMediaStream = null;
  }
  const vid = document.getElementById('qrScannerVideo');
  if (vid) vid.srcObject = null;
}

function openQrScannerModal(directResolveCode = '') {
  const modal = document.getElementById('modal-qr-scanner');
  if (!modal) return;
  modal.classList.add('open');

  const errEl = document.getElementById('scanErrorMsg');
  if (errEl) errEl.style.display = 'none';
  const manEl = document.getElementById('manualQrInput');
  if (manEl) manEl.value = '';

  if (directResolveCode) {
    resolveScannedQrValue(directResolveCode);
    return;
  }

  document.getElementById('scanCameraSection').style.display = 'block';
  document.getElementById('scanResultSection').style.display = 'none';
  _startCameraScanner();
}

function closeQrScannerModal() {
  _stopQrCamera();
  const modal = document.getElementById('modal-qr-scanner');
  if (modal) modal.classList.remove('open');
}

function restartQrScanner() {
  document.getElementById('scanResultSection').style.display = 'none';
  document.getElementById('scanCameraSection').style.display = 'block';
  const errEl = document.getElementById('scanErrorMsg');
  if (errEl) errEl.style.display = 'none';
  _startCameraScanner();
}

async function _startCameraScanner() {
  _stopQrCamera();
  const statusEl = document.getElementById('qrCamStatus');
  const videoEl = document.getElementById('qrScannerVideo');
  const httpsHint = document.getElementById('qrHttpsHint');
  const httpsLink = document.getElementById('qrHttpsLink');
  if (!videoEl) return;

  videoEl.setAttribute('playsinline', 'true');
  videoEl.setAttribute('autoplay', 'true');
  videoEl.muted = true;

  if (httpsHint) httpsHint.style.display = 'none';

  // Mobile browsers disable getUserMedia on plain HTTP LAN IPs (only localhost or HTTPS work)
  const isLocalHost = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!window.isSecureContext && !isLocalHost) {
    if (statusEl) {
      statusEl.textContent = appLang === 'vi'
        ? 'Cần mở HTTPS (cổng 8443) để trình duyệt cho phép bật camera trong ứng dụng.'
        : 'Browsers require HTTPS to open the live camera on LAN IP — tap below.';
    }
    if (httpsHint && httpsLink) {
      httpsLink.href = `https://${location.hostname}:8443${location.pathname}${location.search}`;
      httpsHint.style.display = 'block';
    }
    return;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (statusEl) {
      statusEl.textContent = appLang === 'vi'
        ? 'Trình duyệt không hỗ trợ API camera trực tiếp.'
        : 'Camera API is not supported in this browser.';
    }
    return;
  }

  try {
    if (statusEl) statusEl.textContent = appLang === 'vi' ? 'Đang mở camera...' : 'Opening device camera...';
    try {
      qrMediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: qrPreferredFacing } },
        audio: false
      });
    } catch (_) {
      // Fallback for laptops / single-camera devices where facingMode constraint fails
      qrMediaStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }

    videoEl.srcObject = qrMediaStream;
    await videoEl.play();
    if (statusEl) {
      statusEl.textContent = appLang === 'vi'
        ? 'Camera đang mở · Đưa mã QR địa điểm vào khung xanh'
        : 'Camera live · Point at the location QR code';
    }
    if ('BarcodeDetector' in window && !qrBarcodeDetector) {
      try {
        qrBarcodeDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
      } catch (_) {}
    }
    qrResolvingNow = false;
    qrScanRafId = requestAnimationFrame(_decodeCameraFrame);
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = appLang === 'vi'
        ? `Không mở được camera (${err.name || 'Quyền bị từ chối'}). Hãy cho phép camera và bấm Mở lại Camera.`
        : `Could not open camera (${err.name || 'Permission needed'}). Allow camera access and tap Restart Camera.`;
    }
  }
}

async function _decodeCameraFrame() {
  const videoEl = document.getElementById('qrScannerVideo');
  const canvasEl = document.getElementById('qrScannerCanvas');
  if (!qrMediaStream || !videoEl || !canvasEl) return;

  if (videoEl.readyState >= 2 && videoEl.videoWidth > 0 && !qrResolvingNow) {
    if (qrBarcodeDetector) {
      try {
        const codes = await qrBarcodeDetector.detect(videoEl);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          qrResolvingNow = true;
          await resolveScannedQrValue(codes[0].rawValue);
          return;
        }
      } catch (_) {}
    }

    if (typeof window.jsQR === 'function') {
      const w = Math.min(videoEl.videoWidth, 640);
      const h = Math.round((videoEl.videoHeight / videoEl.videoWidth) * w);
      canvasEl.width = w;
      canvasEl.height = h;
      const ctx = canvasEl.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(videoEl, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const code = window.jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
      if (code && code.data) {
        qrResolvingNow = true;
        await resolveScannedQrValue(code.data);
        return;
      }
    }
  }

  qrScanRafId = requestAnimationFrame(_decodeCameraFrame);
}

function submitManualQrLookup() {
  const val = (document.getElementById('manualQrInput') || {}).value?.trim();
  if (!val) return;
  resolveScannedQrValue(val);
}

async function resolveScannedQrValue(rawQrText) {
  const errEl = document.getElementById('scanErrorMsg');
  if (errEl) errEl.style.display = 'none';
  try {
    const res = await fetch(`${API_BASE}/api/qr/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qr_id: rawQrText })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      qrResolvingNow = false;
      if (errEl) {
        errEl.textContent = data.detail || 'QR code not recognized.';
        errEl.style.display = 'block';
      }
      if (qrMediaStream && !qrScanRafId) {
        qrScanRafId = requestAnimationFrame(_decodeCameraFrame);
      }
      return;
    }

    _stopQrCamera();
    renderScannedPlaceResult(data);
  } catch (err) {
    qrResolvingNow = false;
    if (errEl) {
      errEl.textContent = 'Unable to reach server to look up this QR code.';
      errEl.style.display = 'block';
    }
  }
}

function renderScannedPlaceResult(data) {
  document.getElementById('scanCameraSection').style.display = 'none';
  const resEl = document.getElementById('scanResultSection');
  resEl.style.display = 'block';

  const scanType = data.scan_type || 'location';
  const loc = data.location;
  const art = data.article;
  const act = data.activity;
  const acts = Array.isArray(data.activities) ? data.activities : [];

  if (scanType === 'activity' && act) {
    const actPhoto = (loc && loc.image_url) || pickPhoto(1);
    const timeRange = `Day ${act.day_number} · ${escapeHtml(act.start_time)}${act.end_time ? ` – ${escapeHtml(act.end_time)}` : ''}`;
    resEl.innerHTML = `
      <img src="${escapeHtml(actPhoto)}" alt="${escapeHtml(act.title)}" class="scan-result-photo">
      <div class="scan-info-card">
        <div class="ticket-stub mb-3">
          <span class="stub-code">${appLang === 'vi' ? 'LỊCH TRÌNH' : 'ITINERARY'}</span>
          <span class="stub-name">${escapeHtml(timeRange)}</span>
        </div>
        <h3 style="font-size:21px; font-weight:800; color:var(--color-ink); margin-bottom:4px;">${escapeHtml(act.title)}</h3>
        <div style="font-size:13px; color:var(--color-muted); margin-bottom:8px;">
          ${escapeHtml(act.venue_name || (loc && loc.name) || 'Can Tho')}${act.target_audience ? ` · ${escapeHtml(act.target_audience)}` : ''}
        </div>
        ${act.description ? `<p style="font-size:14px; line-height:1.55; color:var(--color-ink); margin-bottom:10px;">${escapeHtml(act.description)}</p>` : ''}
        ${loc ? `
          <div style="padding:10px 12px; border-radius:12px; background:var(--color-paper); font-size:12.5px;">
            <strong>${escapeHtml(loc.name)}</strong>${loc.address ? ` — ${escapeHtml(loc.address)}` : ''}
          </div>
        ` : ''}
        <div style="display:flex; gap:8px; margin-top:16px; flex-wrap:wrap;">
          <button type="button" class="btn btn-outline flex-1" onclick="restartQrScanner()">
            ${appLang === 'vi' ? 'Quét mã khác' : 'Scan Another'}
          </button>
          <button type="button" class="btn btn-olive flex-1" onclick="closeQrScannerModal(); switchNav(1);">
            ${appLang === 'vi' ? 'Xem lịch trình' : 'View Itinerary'}
          </button>
        </div>
      </div>
    `;
    return;
  }

  if (scanType === 'article' && art) {
    const artPhoto = (loc && loc.image_url) || pickPhoto(2);
    const facts = [art.fact_1, art.fact_2].filter(Boolean);
    resEl.innerHTML = `
      <img src="${escapeHtml(artPhoto)}" alt="${escapeHtml(art.title)}" class="scan-result-photo">
      <div class="scan-info-card">
        <div class="ticket-stub mb-3">
          <span class="stub-code">${escapeHtml((art.category || 'CULTURE').toUpperCase())}</span>
          <span class="stub-name">${escapeHtml(art.source_title || 'Cultural Library')}</span>
        </div>
        <h3 style="font-size:21px; font-weight:800; color:var(--color-ink); margin-bottom:6px;">${escapeHtml(art.title)}</h3>
        <p style="font-size:13.5px; font-weight:700; color:var(--color-olive-dark); margin-bottom:8px;">${escapeHtml(art.summary)}</p>
        <p style="font-size:13.5px; line-height:1.55; color:var(--color-ink);">${escapeHtml(art.content)}</p>
        ${facts.length ? `
          <div style="margin-top:12px; padding:10px 12px; border-radius:12px; background:var(--color-paper);">
            <div style="font-size:11.5px; font-weight:800; color:var(--color-olive-dark); margin-bottom:4px;">${appLang === 'vi' ? 'Điểm nổi bật' : 'Cultural Facts'}</div>
            ${facts.map(f => `<div style="font-size:12.5px; margin-top:3px;">• ${escapeHtml(f)}</div>`).join('')}
          </div>
        ` : ''}
        ${art.vietnamese_word ? `
          <div style="margin-top:12px; padding:10px 12px; border-radius:12px; background:var(--color-sage-tint);">
            <div style="font-size:11px; font-weight:800; color:var(--color-olive-dark);">${appLang === 'vi' ? 'TỪ VỰNG ĐỊA PHƯƠNG' : 'LOCAL VOCABULARY'}</div>
            <div style="font-size:15px; font-weight:800; margin-top:2px;">${escapeHtml(art.vietnamese_word)}${art.word_translation ? ` — ${escapeHtml(art.word_translation)}` : ''}</div>
          </div>
        ` : ''}
        <div style="display:flex; gap:8px; margin-top:16px; flex-wrap:wrap;">
          <button type="button" class="btn btn-outline flex-1" onclick="restartQrScanner()">
            ${appLang === 'vi' ? 'Quét mã khác' : 'Scan Another'}
          </button>
          <button type="button" class="btn btn-olive flex-1" onclick="closeQrScannerModal(); switchNav(4);">
            ${appLang === 'vi' ? 'Mở mục Văn hóa' : 'Open Culture'}
          </button>
        </div>
      </div>
    `;
    return;
  }

  const title = (loc && loc.name) || data.landmark_name || (art && art.title) || 'Can Tho Landmark';
  const addr = (loc && loc.address) || 'Can Tho, Vietnam';
  const desc = (loc && loc.description) || (art && art.summary) || 'Verified Can Tho exchange destination.';
  const photoSrc = (loc && loc.image_url) || pickPhoto(0);

  const actsHtml = acts.length ? `
    <div style="margin-top:12px;">
      <div style="font-size:12px; font-weight:800; color:var(--color-olive-dark); margin-bottom:6px;">
        ${appLang === 'vi' ? 'Hoạt động tại địa điểm này' : 'Scheduled Activities Here'}
      </div>
      ${acts.map(a => `
        <div style="padding:8px 10px; border-radius:12px; background:var(--color-paper); margin-bottom:6px; font-size:12.5px;">
          <strong>Day ${a.day_number} · ${escapeHtml(a.start_time)}</strong> — ${escapeHtml(a.title)}
        </div>
      `).join('')}
    </div>
  ` : '';

  const artHtml = art ? `
    <div style="margin-top:12px; padding:12px; border-radius:14px; background:var(--color-sage-tint);">
      <div style="font-size:11.5px; font-weight:800; color:var(--color-olive-dark);">
        ${appLang === 'vi' ? 'Thông tin văn hóa' : 'Cultural Highlight'}
      </div>
      <div style="font-size:14px; font-weight:800; margin:3px 0;">${escapeHtml(art.title)}</div>
      <div style="font-size:12.5px; line-height:1.45; color:var(--color-ink);">${escapeHtml(art.content || art.summary)}</div>
    </div>
  ` : '';

  resEl.innerHTML = `
    <img src="${escapeHtml(photoSrc)}" alt="${escapeHtml(title)}" class="scan-result-photo">
    <div class="scan-info-card">
      <div class="ticket-stub mb-3">
        <span class="stub-code">QR</span>
        <span class="stub-name">${escapeHtml(data.qr_id || 'CAN THO')}</span>
      </div>
      <h3 style="font-size:22px; font-weight:800; color:var(--color-ink); margin-bottom:4px;">${escapeHtml(title)}</h3>
      <div style="font-size:13px; color:var(--color-muted); margin-bottom:10px;">${escapeHtml(addr)}</div>
      <p style="font-size:14px; line-height:1.55; color:var(--color-ink);">${escapeHtml(desc)}</p>
      ${loc && loc.latitude != null && loc.longitude != null ? `
        <div style="font-size:12px; color:var(--color-delta-blue); font-weight:700; margin-top:8px;">
          Coordinates: ${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}
        </div>
      ` : ''}
      ${actsHtml}
      ${artHtml}
      <div style="display:flex; gap:8px; margin-top:16px; flex-wrap:wrap;">
        <button type="button" class="btn btn-outline flex-1" onclick="restartQrScanner()">
          ${appLang === 'vi' ? 'Quét mã khác' : 'Scan Another'}
        </button>
        <button type="button" class="btn btn-olive flex-1" onclick="closeQrScannerModal(); switchNav(3);">
          ${appLang === 'vi' ? 'Xem bản đồ' : 'View on Map'}
        </button>
      </div>
    </div>
  `;
}

// ================= BROADCAST & OFFLINE META =================

async function syncOfflineMeta() {
  try {
    const res = await fetch(`${API_BASE}/api/itinerary/sync-offline`);
    if (!res.ok) return;
    offlineMeta = await res.json();
    cachedPublishedActivities = offlineMeta.activities || [];

    const updatedText = offlineMeta.last_updated
      ? `Last saved ${offlineMeta.last_updated}`
      : 'Coming soon · Sắp ra mắt';

    const offlineBannerText = document.getElementById('offlineBannerText');
    if (offlineBannerText) {
      offlineBannerText.textContent = offlineMeta.total_activities > 0
        ? `You're offline. Searching saved schedule (${offlineMeta.last_updated || 'synced'}).`
        : "You're offline. No saved schedule yet (Sắp ra mắt).";
    }

    const planFooter = document.getElementById('planSyncFooter');
    if (planFooter) {
      if (offlineMeta.total_activities > 0) {
        planFooter.textContent = `Updated by coordinator (${offlineMeta.last_updated || `v${offlineMeta.version}`}). Works offline.`;
        planFooter.style.display = 'block';
      } else {
        planFooter.style.display = 'none';
      }
    }

    const itLabel = document.getElementById('itineraryStatusLabel');
    if (itLabel) {
      itLabel.textContent = offlineMeta.total_activities > 0
        ? `${offlineMeta.total_activities} activities · v${offlineMeta.version}${offlineMeta.last_updated ? ` (${offlineMeta.last_updated})` : ''}`
        : 'Coming soon · Sắp ra mắt';
    }

    const offlineSub = document.getElementById('offlineSettingSub');
    if (offlineSub) {
      offlineSub.textContent = updatedText;
    }
  } catch (_) {}
}

async function loadBroadcastNotice() {
  const homeBanner = document.getElementById('homeBroadcastBanner');
  const homeBannerText = document.getElementById('homeBroadcastText');
  const homeComingSoon = document.getElementById('homeComingSoon');
  const planAlert = document.getElementById('planCoordinatorAlert');
  const planAlertEl = document.getElementById('planAlertText');

  try {
    const res = await fetch(`${API_BASE}/api/broadcast`);
    if (!res.ok) throw new Error('Broadcast fetch failed');
    const data = await res.json();
    broadcastData = data;

    if (data.day_number) {
      programDay = data.day_number;
      activePlanDay = data.day_number;
      updateUserLabels();
    }
    if (data.total_days) {
      totalProgramDays = Math.max(1, data.total_days);
    }

    const msg = (data.message || '').trim();
    if (msg) {
      const timePart = (data.time_label || '').trim();
      const prefix = timePart ? `Coordinator update, ${escapeHtml(timePart)}.` : 'Coordinator update:';
      const msgHtml = `<strong>${prefix}</strong> ${escapeHtml(msg)}`;

      if (planAlertEl && planAlert) {
        planAlertEl.innerHTML = msgHtml;
        planAlert.style.display = 'flex';
      }
      if (homeBanner && homeBannerText && homeComingSoon) {
        homeBannerText.innerHTML = msgHtml;
        homeBanner.style.display = 'flex';
        homeComingSoon.style.display = 'none';
      }
    } else {
      if (planAlert) planAlert.style.display = 'none';
      if (homeBanner) homeBanner.style.display = 'none';
      if (homeComingSoon) homeComingSoon.style.display = 'block';
    }
  } catch (err) {
    console.error('Failed to load broadcast notice:', err);
    if (planAlert) planAlert.style.display = 'none';
    if (homeBanner) homeBanner.style.display = 'none';
    if (homeComingSoon) homeComingSoon.style.display = 'block';
  }
}

// ================= DASHBOARD (MAIN) =================

async function loadHomeDashboard() {
  // Home dashboard stays strictly non-scrollable (greeting + search + 2x2 tiles + bottom strip)
  await loadBroadcastNotice();
}

// ================= PLANNER TAB =================

async function loadPlanDays(day = activePlanDay) {
  activePlanDay = day;
  const maxDay = Math.max(totalProgramDays || 1, day || 1);

  const pillsContainer = document.getElementById('planDayPills');
  if (pillsContainer) {
    pillsContainer.innerHTML = '';
    for (let i = 1; i <= maxDay; i++) {
      const pill = document.createElement('div');
      pill.className = `day-pill ${i === day ? 'active' : ''}`;
      pill.onclick = () => loadPlanDays(i);
      pill.innerHTML = `<span class="dp-sub">Day</span><span class="dp-num">${i}</span>`;
      pillsContainer.appendChild(pill);
    }
  }

  document.getElementById('planDayHeading').textContent = `Day ${day}`;

  try {
    const res = await fetch(`${API_BASE}/api/itinerary?day=${day}`);
    const activities = res.ok ? await res.json() : [];
    renderPlanList(activities);
  } catch (err) {
    console.error('Failed to load plan activities:', err);
    renderPlanList([]);
  }
}

function renderPlanList(activities) {
  const container = document.getElementById('planActivitiesList');
  container.innerHTML = '';
  const count = activities ? activities.length : 0;
  document.getElementById('planCountHeading').textContent = `${count} ${count === 1 ? 'activity' : 'activities'}`;

  if (!activities || activities.length === 0) {
    container.innerHTML = getComingSoonHtml(
      `No activities scheduled yet for Day ${activePlanDay}.`,
      `Chưa có hoạt động nào được lên lịch cho Ngày ${activePlanDay}.`
    );
    return;
  }

  activities.forEach((act, idx) => {
    const isHighlight = idx === 0;
    const item = document.createElement('div');
    item.className = 'plan-item';
    item.innerHTML = `
      <div class="plan-time-badge ${isHighlight ? 'clay' : ''}">${escapeHtml(act.start_time)}</div>
      <div class="flex-1">
        <div class="card-title">${escapeHtml(act.title)}</div>
        <div class="card-sub">${escapeHtml(act.venue_name)} · ${escapeHtml(act.target_audience)}</div>
      </div>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7A7067" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg>
    `;
    item.onclick = () => {
      switchNav(2);
      submitGuideQuery(`What time is ${act.title}?`);
    };
    container.appendChild(item);
  });
  animateStagger('#planActivitiesList .plan-item');
}

// ================= CULTURE TAB =================

function selectCultureCategory(cat) {
  const newCat = (selectedCultureCategory === cat) ? 'All' : cat;
  selectedCultureCategory = newCat;
  document.querySelectorAll('#cultureCategoriesRow .cat-circle-wrap').forEach(wrap => {
    const label = wrap.querySelector('span')?.textContent?.trim();
    const circle = wrap.querySelector('.cat-circle');
    if (circle) {
      circle.style.outline = (label === newCat) ? '3px solid var(--color-ink)' : 'none';
      circle.style.outlineOffset = '2px';
    }
  });
  loadCultureModule(newCat);
}

async function loadCultureModule(category = 'All') {
  selectedCultureCategory = category;
  document.getElementById('placesSectionTitle').textContent = (category === 'All') ? 'Articles & Places' : `${category}`;

  try {
    const url = (category === 'All')
      ? `${API_BASE}/api/culture/articles`
      : `${API_BASE}/api/culture/articles?category=${encodeURIComponent(category)}`;
    const res = await fetch(url);
    const articles = res.ok ? await res.json() : [];
    if (category === 'All') cachedArticles = articles;
    renderPlacesGrid(articles);

    const wordArt = articles.find(a => a.vietnamese_word && a.vietnamese_word.trim() !== '');
    const wordCard = document.getElementById('wordToLearnCard');
    if (wordArt) {
      wordCard.style.display = 'flex';
      document.getElementById('wordVietText').textContent = wordArt.vietnamese_word;
      document.getElementById('wordTransText').textContent = wordArt.word_translation || '';
    } else {
      wordCard.style.display = 'none';
    }
  } catch (err) {
    console.error('Failed to load culture module:', err);
    renderPlacesGrid([]);
    document.getElementById('wordToLearnCard').style.display = 'none';
  }
}

function renderPlacesGrid(articles) {
  const grid = document.getElementById('placesGrid');
  grid.innerHTML = '';
  const count = articles ? articles.length : 0;
  document.getElementById('cultureCount').textContent = `${count} ${count === 1 ? 'article' : 'articles'}`;

  if (!articles || articles.length === 0) {
    grid.innerHTML = `
      <div style="grid-column: 1 / -1;">
        ${getComingSoonHtml(
          selectedCultureCategory === 'All'
            ? 'No cultural articles have been published yet.'
            : `No articles available in "${selectedCultureCategory}".`,
          'Chưa có bài viết văn hóa nào được công bố.'
        )}
      </div>
    `;
    return;
  }

  articles.forEach((art, idx) => {
    const card = document.createElement('div');
    card.className = 'place-card';
    const photo = art.photo_url || pickPhoto(idx);
    card.innerHTML = `
      <div class="place-art">
        <img src="${escapeHtml(photo)}" alt="${escapeHtml(art.title)}" class="place-photo"
             onerror="this.onerror=null;this.style.display='none';this.parentNode.style.background='linear-gradient(155deg,#FBE9D4 0%,#EBF1E0 100%)'">
      </div>
      <div class="place-body">
        <div class="place-title">${escapeHtml(art.title)}</div>
        <div class="place-tag">${escapeHtml(art.category)}</div>
      </div>
    `;
    card.onclick = () => openCultureDetail(art.content_id, photo);
    grid.appendChild(card);
  });
  animateStagger('#placesGrid .place-card');
}

function copyLearnedWord() {
  const word = document.getElementById('wordVietText').textContent;
  navigator.clipboard.writeText(word);
}

async function openCultureDetail(contentId, photo) {
  try {
    const res = await fetch(`${API_BASE}/api/culture/articles/${encodeURIComponent(contentId)}`);
    if (!res.ok) return;
    const art = await res.json();
    const heroPhoto = photo || art.photo_url || pickPhoto(0);
    const heroEl = document.getElementById('detailHeroPhoto');
    if (heroEl) heroEl.src = heroPhoto;
    renderCultureDetail(art);
    document.getElementById('modal-culture-detail').classList.add('open');
  } catch (err) {
    console.error('Failed to load article detail:', err);
  }
}

function closeCultureDetail() {
  document.getElementById('modal-culture-detail').classList.remove('open');
}

function renderCultureDetail(art) {
  const matchedPlanAct = cachedPublishedActivities.find(
    a => (art.location_id && a.location_id === art.location_id) ||
         (a.title && art.title && a.title.toLowerCase().includes(art.title.toLowerCase()))
  );

  const container = document.getElementById('detailSheetContent');
  container.innerHTML = `
    <h2 class="landmark-heading" style="font-size: 26px;">${escapeHtml(art.title)}</h2>
    <div style="font-size: 13.5px; color: var(--color-muted); margin: 4px 0 12px 0;">
      ${escapeHtml(art.category)} · ${escapeHtml(art.source_author)} (${escapeHtml(art.source_date)})
    </div>
    ${matchedPlanAct ? `
      <div style="display: inline-flex; align-items: center; gap: 6px; background-color: var(--color-river-green); color: white; padding: 6px 12px; border-radius: 16px; font-size: 12px; font-weight: 700;">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect></svg>
        <span>On your plan · Day ${matchedPlanAct.day_number}, ${escapeHtml(matchedPlanAct.start_time)}</span>
      </div>
    ` : ''}

    <div style="margin: 18px 0 12px 0; font-size: 14.5px; line-height: 1.5; color: var(--color-ink);">${escapeHtml(art.summary)}</div>
    <div style="font-size: 13.5px; color: var(--color-muted); line-height: 1.5; margin-bottom: 16px;">${escapeHtml(art.content)}</div>

    ${art.fact_1 ? `
    <div style="background-color: var(--color-straw); border-radius: 16px; padding: 14px; margin-bottom: 10px;">
      <div style="font-size: 12px; font-weight: 700; color: var(--color-muted);">Fact 1</div>
      <div style="font-size: 13.5px; color: var(--color-ink); margin-top: 4px;">${escapeHtml(art.fact_1)}</div>
    </div>` : ''}

    ${art.fact_2 ? `
    <div style="background-color: #D4E7F2; border-radius: 16px; padding: 14px; margin-bottom: 16px;">
      <div style="font-size: 12px; font-weight: 700; color: var(--color-muted);">Fact 2</div>
      <div style="font-size: 13.5px; color: var(--color-ink); margin-top: 4px;">${escapeHtml(art.fact_2)}</div>
    </div>` : ''}

    ${art.vietnamese_word ? `
    <div class="word-card" style="margin-bottom: 16px;">
      <div>
        <div class="word-viet">${escapeHtml(art.vietnamese_word)}</div>
        <div class="word-trans">${escapeHtml(art.word_translation || '')}</div>
      </div>
      <button class="icon-circle-btn bg-white" onclick="navigator.clipboard.writeText('${escapeHtml(art.vietnamese_word)}')">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#2A2119" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect></svg>
      </button>
    </div>` : ''}

    <div class="ticket-stub mb-3">
      <span class="stub-code">${escapeHtml(art.source_date || 'SRC')}</span>
      <span class="stub-name">${escapeHtml(art.source_label)} — ${escapeHtml(art.source_title)}</span>
    </div>

    <div style="display: flex; gap: 10px; margin-top: 20px;">
      <button class="btn btn-clay flex-1" onclick="closeCultureDetail(); switchNav(2); submitGuideQuery('Tell me about ' + ${JSON.stringify(art.title)});">Ask the guide about this</button>
      <button class="icon-circle-btn" style="background-color: var(--color-card); border: 1.5px solid var(--color-divider); width: 50px; height: 50px;" onclick="closeCultureDetail(); switchNav(3);" title="View on Map">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2A2119" stroke-width="2"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"></polygon></svg>
      </button>
    </div>
  `;
}

// ================= MAP TAB (DYNAMIC FROM POSTGRESQL) =================

let todayLocationIds = new Set();
let cultureLocationIds = new Set();
let publishedRoutes = [];
let activeRouteDay = null;
let routeProgressMap = {}; // routeKey -> Set of completed location_ids
let studentGpsWatchId = null;
let studentGpsPos = null;
let studentGpsMarker = null;
let grabCompletedLine = null;
let grabRemainingLine = null;
let autoSwitchedToRouteOnce = false;

function _routeStorageKey(route) {
  return `grab_route_done_${route.id}_${route.updated_at || 'v1'}`;
}

function _getCompletedSet(route) {
  if (!route) return new Set();
  const key = _routeStorageKey(route);
  if (!routeProgressMap[key]) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '[]');
      routeProgressMap[key] = new Set(Array.isArray(saved) ? saved : []);
    } catch (_) {
      routeProgressMap[key] = new Set();
    }
  }
  return routeProgressMap[key];
}

function _saveCompletedSet(route, setObj) {
  const key = _routeStorageKey(route);
  routeProgressMap[key] = setObj;
  try {
    localStorage.setItem(key, JSON.stringify([...setObj]));
  } catch (_) {}
}

function _haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function loadMapLocations() {
  try {
    const [locRes, itRes, artRes, routeRes] = await Promise.all([
      fetch(`${API_BASE}/api/locations`),
      fetch(`${API_BASE}/api/itinerary?day=${programDay}`),
      fetch(`${API_BASE}/api/culture/articles`),
      fetch(`${API_BASE}/api/routes`)
    ]);

    mapLocations = locRes.ok ? await locRes.json() : [];
    const todayActs = itRes.ok ? await itRes.json() : [];
    const arts = artRes.ok ? await artRes.json() : [];
    publishedRoutes = routeRes.ok ? await routeRes.json() : [];

    todayLocationIds = new Set(todayActs.map(a => a.location_id).filter(Boolean));
    cultureLocationIds = new Set(arts.map(a => a.location_id).filter(Boolean));

    const routeChip = document.getElementById('mapRouteChip');
    const routeBaseLabel = (I18N_APP[appLang] && I18N_APP[appLang].map_chip_route) || 'Route';
    if (routeChip) {
      routeChip.textContent = publishedRoutes.length > 0 ? `${routeBaseLabel} (${publishedRoutes.length})` : routeBaseLabel;
    }

    if (publishedRoutes.length > 0) {
      if (activeRouteDay === null || !publishedRoutes.some(r => r.day_number === activeRouteDay)) {
        const matchToday = publishedRoutes.find(r => r.day_number === programDay);
        activeRouteDay = matchToday ? matchToday.day_number : publishedRoutes[0].day_number;
      }
      if (!autoSwitchedToRouteOnce) {
        autoSwitchedToRouteOnce = true;
        activeMapFilter = 'Route';
      }
    }

    syncMapTopChipUI();
    applyMapFilter();
  } catch (err) {
    console.error('Failed to load locations:', err);
    mapLocations = [];
    publishedRoutes = [];
    applyMapFilter();
  }
}

function syncMapTopChipUI() {
  document.querySelectorAll('.map-top-chips .chip').forEach(c => {
    const oc = c.getAttribute('onclick') || '';
    c.classList.toggle('active', oc.includes(`'${activeMapFilter}'`));
  });
}

function filterMapPoints(filterType) {
  activeMapFilter = filterType;
  syncMapTopChipUI();
  selectedMapIndex = 0;
  applyMapFilter();
}

function selectStudentRouteDay(dayNum) {
  activeRouteDay = dayNum;
  applyMapFilter();
}

function applyMapFilter() {
  const navBanner = document.getElementById('grabNavBanner');
  const schematicLabel = document.getElementById('mapSchematicLabel');

  if (activeMapFilter === 'Route') {
    if (schematicLabel) schematicLabel.style.display = 'none';
    renderGrabRouteUI();
    setTimeout(() => renderGrabRouteOnMap(true), 30);
    return;
  }

  if (navBanner) navBanner.style.display = 'none';
  if (schematicLabel) schematicLabel.style.display = 'block';

  if (activeMapFilter === 'Today') {
    filteredMapLocations = mapLocations.filter(loc => todayLocationIds.has(loc.location_id));
  } else if (activeMapFilter === 'Culture') {
    filteredMapLocations = mapLocations.filter(loc => cultureLocationIds.has(loc.location_id));
  } else {
    filteredMapLocations = [...mapLocations];
  }

  if (selectedMapIndex >= filteredMapLocations.length) {
    selectedMapIndex = 0;
  }

  renderMapBottomCard();
  setTimeout(renderMapPins, 30);
}

function _getActiveRoute() {
  if (!publishedRoutes.length) return null;
  return publishedRoutes.find(r => r.day_number === activeRouteDay) || publishedRoutes[0];
}

function renderGrabRouteUI() {
  const bottomCard = document.getElementById('mapBottomCard');
  const comingSoonCard = document.getElementById('mapComingSoonCard');
  const normalPanel = document.getElementById('normalMapPanel');
  const grabPanel = document.getElementById('grabRoutePanel');
  const navBanner = document.getElementById('grabNavBanner');
  const dayBar = document.getElementById('grabRouteDayBar');
  const stopsListEl = document.getElementById('grabRouteStopsList');
  const footerEl = document.getElementById('grabPanelFooter');

  const route = _getActiveRoute();
  if (!route || !route.stops || route.stops.length === 0) {
    if (navBanner) navBanner.style.display = 'none';
    if (bottomCard) bottomCard.style.display = 'none';
    if (comingSoonCard) {
      comingSoonCard.style.display = 'block';
      comingSoonCard.innerHTML = getComingSoonHtml(
        'No route published yet. Your coordinator will publish the day route soon.',
        'Chưa có lộ trình nào được xuất bản.'
      );
    }
    return;
  }

  if (comingSoonCard) comingSoonCard.style.display = 'none';
  if (bottomCard) bottomCard.style.display = 'block';
  if (normalPanel) normalPanel.style.display = 'none';
  if (grabPanel) grabPanel.style.display = 'block';
  if (navBanner) navBanner.style.display = 'block';

  if (dayBar) {
    dayBar.innerHTML = publishedRoutes.map(r => `
      <button type="button" class="grab-day-pill ${r.day_number === route.day_number ? 'active' : ''}" onclick="selectStudentRouteDay(${r.day_number})">
        Day ${r.day_number} Route
      </button>
    `).join('');
  }

  const doneSet = _getCompletedSet(route);
  const stops = route.stops;
  const nextIdx = stops.findIndex(s => !doneSet.has(s.location_id));
  const doneCount = stops.filter(s => doneSet.has(s.location_id)).length;
  const allDone = nextIdx === -1;

  document.getElementById('grabNavKicker').textContent = `DAY ${route.day_number} ROUTE · ${doneCount}/${stops.length} DONE`;
  if (allDone) {
    document.getElementById('grabNavNextTitle').textContent = 'Route complete! All destinations visited';
    document.getElementById('grabDistPill').textContent = 'Completed ✓';
  } else {
    const nextStop = stops[nextIdx];
    document.getElementById('grabNavNextTitle').textContent = `Next (${nextIdx + 1}/${stops.length}): ${nextStop.name}`;
    if (studentGpsPos) {
      const meters = Math.round(_haversineMeters(studentGpsPos.lat, studentGpsPos.lng, nextStop.latitude, nextStop.longitude));
      document.getElementById('grabDistPill').textContent = meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m away`;
    } else {
      document.getElementById('grabDistPill').textContent = studentGpsWatchId ? 'Locating...' : 'GPS Ready';
    }
  }

  document.getElementById('grabPanelTitle').textContent = route.title || `Day ${route.day_number} Route`;
  document.getElementById('grabPanelSub').textContent = `${doneCount} of ${stops.length} destinations reached`;

  if (stopsListEl) {
    stopsListEl.innerHTML = stops.map((s, idx) => {
      const isDone = doneSet.has(s.location_id);
      const isCurrent = !isDone && idx === nextIdx;
      const rowCls = isDone ? 'done' : (isCurrent ? 'current' : '');
      const noteText = [s.start_time, s.note || s.address].filter(Boolean).join(' · ');
      return `
        <div class="grab-stop-row ${rowCls}" onclick="focusRouteStop(${idx})">
          <div class="grab-stop-dot">${isDone ? '✓' : idx + 1}</div>
          <div class="flex-1" style="min-width:0;">
            <div class="grab-stop-title">${escapeHtml(s.name)}</div>
            <div class="grab-stop-sub">${escapeHtml(noteText || 'Can Tho')}</div>
          </div>
          ${isDone
            ? '<span class="grab-done-badge">Reached</span>'
            : (isCurrent
              ? `<button type="button" class="grab-arrive-btn" onclick="event.stopPropagation(); markRouteStopReached('${escapeHtml(s.location_id)}')">Arrived · Next</button>`
              : `<span style="font-size:11px;color:var(--color-muted);font-weight:700;">Stop ${idx + 1}</span>`)}
        </div>
      `;
    }).join('');
  }

  if (footerEl) {
    if (allDone) {
      footerEl.innerHTML = `
        <div class="grab-complete-box">
          <span>All ${stops.length} stops completed!</span>
          <button type="button" class="grab-arrive-btn" onclick="resetCurrentRouteProgress()">Restart Route</button>
        </div>
      `;
    } else if (doneCount > 0) {
      footerEl.innerHTML = `
        <div style="display:flex; justify-content:flex-end;">
          <button type="button" style="background:none;border:none;font-size:11.5px;font-weight:700;color:var(--color-muted);cursor:pointer;" onclick="resetCurrentRouteProgress()">Reset progress</button>
        </div>
      `;
    } else {
      footerEl.innerHTML = '';
    }
  }
}

function focusRouteStop(idx) {
  const route = _getActiveRoute();
  if (!route || !route.stops[idx] || !leafletMap) return;
  const s = route.stops[idx];
  leafletMap.panTo([s.latitude, s.longitude], { animate: true });
}

function markRouteStopReached(locationId, isAuto = false) {
  const route = _getActiveRoute();
  if (!route) return;
  const doneSet = _getCompletedSet(route);
  if (doneSet.has(locationId)) return;
  doneSet.add(locationId);
  _saveCompletedSet(route, doneSet);

  const reachedStop = route.stops.find(s => s.location_id === locationId);
  renderGrabRouteUI();
  renderGrabRouteOnMap(false);

  const nextStop = route.stops.find(s => !doneSet.has(s.location_id));
  if (isAuto && reachedStop) {
    const pill = document.getElementById('grabDistPill');
    if (pill) {
      pill.textContent = nextStop ? `Reached! Next: ${nextStop.name}` : 'All stops complete!';
    }
  }
  if (nextStop && leafletMap) {
    leafletMap.panTo([nextStop.latitude, nextStop.longitude], { animate: true });
  }
}

function resetCurrentRouteProgress() {
  const route = _getActiveRoute();
  if (!route) return;
  _saveCompletedSet(route, new Set());
  renderGrabRouteUI();
  renderGrabRouteOnMap(true);
}

function toggleStudentGps() {
  const btn = document.getElementById('grabGpsToggleBtn');
  if (studentGpsWatchId !== null) {
    navigator.geolocation.clearWatch(studentGpsWatchId);
    studentGpsWatchId = null;
    if (btn) {
      btn.classList.remove('active');
      btn.textContent = 'Enable GPS';
    }
    renderGrabRouteUI();
    return;
  }

  if (!navigator.geolocation) {
    alert('GPS / Geolocation is not supported in this browser.');
    return;
  }
  if (btn) {
    btn.classList.add('active');
    btn.textContent = 'GPS Live';
  }
  studentGpsWatchId = navigator.geolocation.watchPosition(
    (pos) => {
      studentGpsPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      updateStudentGpsMarker();
      checkAutoArrivalForActiveRoute();
    },
    (err) => {
      console.warn('GPS error:', err);
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
  );
}

function centerOnUserOrRefresh() {
  if (activeMapFilter === 'Route') {
    if (studentGpsPos && leafletMap) {
      leafletMap.panTo([studentGpsPos.lat, studentGpsPos.lng], { animate: true });
    } else {
      toggleStudentGps();
    }
    return;
  }
  loadMapLocations();
}

function updateStudentGpsMarker() {
  if (!leafletMap || !studentGpsPos || !window.L) return;
  if (!studentGpsMarker) {
    const icon = window.L.divIcon({
      className: 'custom-leaflet-pin-wrap',
      html: '<div class="grab-user-dot"></div>',
      iconSize: [18, 18],
      iconAnchor: [9, 9]
    });
    studentGpsMarker = window.L.marker([studentGpsPos.lat, studentGpsPos.lng], { icon, zIndexOffset: 900 }).addTo(leafletMap);
  } else {
    studentGpsMarker.setLatLng([studentGpsPos.lat, studentGpsPos.lng]);
  }
}

function checkAutoArrivalForActiveRoute() {
  if (activeMapFilter !== 'Route' || !studentGpsPos) return;
  const route = _getActiveRoute();
  if (!route || !route.stops) return;
  const doneSet = _getCompletedSet(route);
  const nextStop = route.stops.find(s => !doneSet.has(s.location_id));
  if (!nextStop) return;

  const dist = _haversineMeters(studentGpsPos.lat, studentGpsPos.lng, nextStop.latitude, nextStop.longitude);
  if (dist <= 60) {
    markRouteStopReached(nextStop.location_id, true);
  } else {
    renderGrabRouteUI();
  }
}

function renderMapBottomCard() {
  const bottomCard = document.getElementById('mapBottomCard');
  const comingSoonCard = document.getElementById('mapComingSoonCard');
  const normalPanel = document.getElementById('normalMapPanel');
  const grabPanel = document.getElementById('grabRoutePanel');
  if (normalPanel) normalPanel.style.display = 'block';
  if (grabPanel) grabPanel.style.display = 'none';

  if (!filteredMapLocations || filteredMapLocations.length === 0) {
    bottomCard.style.display = 'none';
    comingSoonCard.style.display = 'block';
    const msgEn = mapLocations.length === 0
      ? 'No map landmarks have been added yet.'
      : `No locations mapped for "${activeMapFilter}".`;
    const msgVi = mapLocations.length === 0
      ? 'Chưa có địa điểm nào trên bản đồ.'
      : 'Chưa có địa điểm nào cho bộ lọc này.';
    comingSoonCard.innerHTML = getComingSoonHtml(msgEn, msgVi);
    return;
  }

  comingSoonCard.style.display = 'none';
  bottomCard.style.display = 'block';

  const loc = filteredMapLocations[selectedMapIndex];
  const chipsContainer = document.getElementById('mapPinChips');
  if (chipsContainer) {
    chipsContainer.innerHTML = filteredMapLocations.map((item, idx) => `
      <button class="map-pin-chip ${idx === selectedMapIndex ? 'active' : ''}" onclick="selectMapLocation(${idx})">
        ${idx + 1}. ${escapeHtml(item.map_reference || item.name)}
      </button>
    `).join('');
  }

  document.getElementById('mapPinNumber').textContent = String(selectedMapIndex + 1);
  document.getElementById('mapPinName').textContent = loc.name;
  document.getElementById('mapPinSub').textContent = loc.address || loc.map_reference || 'Can Tho';

  document.getElementById('mapDirectionsBtn').onclick = () => showLocationDetailsModal(loc);
  document.getElementById('mapAskBtn').onclick = () => askAboutPlace(`Tell me about ${loc.name}`);
}

function selectMapLocation(index) {
  if (index < 0 || index >= filteredMapLocations.length) return;
  selectedMapIndex = index;
  renderMapBottomCard();
  renderMapPins(false);
  const loc = filteredMapLocations[index];
  if (leafletMap && typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
    leafletMap.panTo([loc.latitude, loc.longitude], { animate: true });
  }
}

function showLocationDetailsModal(loc) {
  const existing = document.getElementById('locDetailOverlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'locDetailOverlay';
  overlay.style.cssText = `
    position: fixed; inset: 0; background: rgba(0,0,0,0.45);
    z-index: 999; display: flex; align-items: flex-end; justify-content: center;
  `;
  overlay.innerHTML = `
    <div style="
      background: var(--color-card); border-radius: 24px 24px 0 0;
      padding: 24px 22px 32px; max-width: 480px; width: 100%;
    ">
      ${loc.image_url ? `<img src="${escapeHtml(loc.image_url)}" alt="${escapeHtml(loc.name)}" style="width:100%;height:170px;object-fit:cover;border-radius:16px;margin-bottom:12px;">` : ''}
      <h3 style="font-family:'Fraunces',serif; font-size:21px; font-weight:700; color:var(--color-ink); margin-bottom:4px;">
        ${escapeHtml(loc.name)}
      </h3>
      <div style="font-size:13px; color:var(--color-muted); margin-bottom:12px;">
        ${escapeHtml(loc.address || 'Can Tho, Vietnam')}
      </div>
      <p style="font-size:14px; line-height:1.5; color:var(--color-ink); margin-bottom:12px;">
        ${escapeHtml(loc.description || 'Registered program destination.')}
      </p>
      ${loc.latitude && loc.longitude ? `
        <div style="font-size:12px; color:var(--color-delta-blue); font-weight:700; margin-bottom:16px;">
          Coordinates: ${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}
        </div>
      ` : ''}
      <button onclick="document.getElementById('locDetailOverlay').remove()" style="
        width:100%; padding:13px; background:var(--color-river-green); color:white;
        border:none; border-radius:16px; font-weight:700; font-size:14px; cursor:pointer;
      ">Close</button>
    </div>
  `;
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
}

function askAboutPlace(query) {
  switchNav(2);
  submitGuideQuery(query);
}

// ================= MORE / PROFILE TAB =================

async function loadMoreTabCounts() {
  try {
    const res = await fetch(`${API_BASE}/api/culture/articles`);
    const articles = res.ok ? await res.json() : [];
    const count = articles ? articles.length : 0;

    const titleEl = document.getElementById('approvedArticlesCountTitle');
    if (titleEl) {
      titleEl.textContent = `${count} approved article${count !== 1 ? 's' : ''}`;
    }

    const descEl = document.getElementById('approvedArticlesSourcesDesc');
    if (descEl) {
      if (count > 0) {
        const sources = [...new Set(articles.map(a => a.source_label).filter(Boolean))];
        descEl.textContent = sources.slice(0, 2).join(', ') + (sources.length > 2 ? ` +${sources.length - 2} more` : '');
      } else {
        descEl.textContent = 'Coming soon · Sắp ra mắt';
      }
    }
  } catch (_) {}
}

// ================= ASK THE GUIDE (AI) =================

function seedInitialChat() {
  const thread = document.getElementById('chatThread');
  if (!thread) return;
  thread.innerHTML = `
    <div style="text-align: center; padding: 24px 12px; color: var(--color-muted);">
      <div style="font-family: 'Fraunces', serif; font-size: 20px; font-weight: 700; color: var(--color-ink); margin-bottom: 6px;">
        Automated Can Tho Guide
      </div>
      <div style="font-size: 13px; line-height: 1.5;">
        Ask about the exchange itinerary or verified Can Tho culture.<br>
        <em>Hỏi về lịch trình giao lưu hoặc văn hóa Cần Thơ đã kiểm duyệt.</em>
      </div>
    </div>
  `;
}

async function submitGuideQuery(query) {
  if (!query) return;
  const thread = document.getElementById('chatThread');

  const userDiv = document.createElement('div');
  userDiv.className = 'user-bubble';
  userDiv.textContent = query;
  thread.appendChild(userDiv);
  thread.scrollTop = thread.scrollHeight;

  try {
    const res = await fetch(`${API_BASE}/api/guide/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: query, offline_mode: isOffline })
    });
    const data = await res.json();
    renderGuideResponse(data);
  } catch (err) {
    renderGuideResponse({
      question: query,
      answer: "Unable to reach the guide server right now. Check your connection.\n\nKhông thể kết nối đến máy chủ hướng dẫn.",
      source_type: 'schedule',
      source_stub: null,
      status: 'offline',
      steps: ['Server unreachable: please check your network connection.'],
      try_next: []
    });
  }
}

function renderGuideResponse(data) {
  const thread = document.getElementById('chatThread');
  const card = document.createElement('div');
  card.className = 'guide-card';

  const isUnsupported = data.status === 'not_in_sources';
  const isOfflineStatus = data.status === 'offline';

  let headerHtml = '';
  if (isUnsupported) {
    headerHtml = `<span class="status-chip chip-straw" style="align-self: flex-start;">Not in my sources</span>`;
  } else if (isOfflineStatus) {
    headerHtml = `<div class="guide-meta-stub"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg><span>From the saved schedule</span></div>`;
  } else {
    headerHtml = `<div class="guide-meta-stub"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect></svg><span>${data.source_type === 'culture' ? 'From Can Tho articles' : 'From the itinerary'}</span></div>`;
  }

  let stepsHtml = '';
  if (data.steps && data.steps.length > 0) {
    stepsHtml = data.steps.map((s, idx) => `
      <div class="step-row"><span class="step-num">${idx + 1}</span><span>${escapeHtml(s)}</span></div>
    `).join('');
  }

  let tryNextHtml = '';
  if (data.try_next && data.try_next.length > 0) {
    tryNextHtml = `
      <div style="font-size: 12px; color: var(--color-muted); font-weight: 600; margin-top: 6px;">${isUnsupported ? 'Try asking' : 'Try next'}</div>
      <div class="quick-chips-row" style="padding: 4px 0 0 0;">
        ${data.try_next.map(t => `<button class="chip" onclick='submitGuideQuery(${JSON.stringify(t)})'>${escapeHtml(t)}</button>`).join('')}
      </div>
    `;
  }

  card.innerHTML = `
    ${headerHtml}
    <div class="guide-answer" style="white-space: pre-line;">${escapeHtml(data.answer)}</div>
    ${data.source_stub && !isUnsupported ? `<div class="ticket-stub"><span class="stub-code">1</span><span class="stub-name">${escapeHtml(data.source_stub)}</span></div>` : ''}
    ${data.note ? `<div style="font-size: 12px; color: var(--color-muted); font-style: italic;">${escapeHtml(data.note)}</div>` : ''}
    ${isUnsupported ? `<div style="font-size: 12.5px; color: var(--color-river-green); font-weight: 700;">Contact your exchange coordinator for external info.</div>` : ''}
    ${showSteps && stepsHtml ? `
      <details style="margin-top: 4px;">
        <summary style="font-size: 13px; font-weight: 700; color: var(--color-delta-blue); cursor: pointer;">How I answered ⌵</summary>
        <div class="guide-steps-box mt-2">${stepsHtml}</div>
      </details>
    ` : ''}
    ${tryNextHtml}
  `;

  thread.appendChild(card);
  thread.scrollTop = thread.scrollHeight;
  runAnime({
    targets: card,
    translateY: [14, 0],
    opacity: [0, 1],
    duration: 300,
    easing: 'easeOutCubic'
  });
}

function handleSendGuide() {
  const input = document.getElementById('guideInput');
  const val = input.value.trim();
  if (val) {
    input.value = '';
    submitGuideQuery(val);
  }
}

function toggleGuideOffline() {
  isOffline = !isOffline;
  const pill = document.getElementById('aiStatusPill');
  const text = document.getElementById('aiStatusText');
  const banner = document.getElementById('offlineAlertBanner');

  if (isOffline) {
    pill.classList.add('offline');
    text.textContent = 'Offline';
    banner.style.display = 'flex';
    document.getElementById('guideInput').placeholder = 'Type a date or a place name';
  } else {
    pill.classList.remove('offline');
    text.textContent = 'Online';
    banner.style.display = 'none';
    document.getElementById('guideInput').placeholder = 'Ask about the schedule or Can Tho';
  }
}

// ================= CANVAS ARTWORK & DYNAMIC MAP =================

function drawMekongCanvas(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  // Soft warm peach-to-cream sky gradient matching reference
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  skyGrad.addColorStop(0, '#FBE2C4');
  skyGrad.addColorStop(1, '#FFF3E4');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft sun
  ctx.fillStyle = 'rgba(240, 175, 86, 0.38)';
  ctx.beginPath();
  ctx.arc(w * 0.76, h * 0.30, h * 0.23, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#F2B95E';
  ctx.beginPath();
  ctx.arc(w * 0.76, h * 0.30, h * 0.14, 0, Math.PI * 2);
  ctx.fill();

  // Distant sage hills
  ctx.fillStyle = '#B7C794';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.60);
  ctx.quadraticCurveTo(w * 0.22, h * 0.44, w * 0.48, h * 0.56);
  ctx.quadraticCurveTo(w * 0.76, h * 0.42, w, h * 0.58);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Mid olive bank
  ctx.fillStyle = '#8AA45B';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.65);
  ctx.quadraticCurveTo(w * 0.35, h * 0.57, w * 0.65, h * 0.64);
  ctx.quadraticCurveTo(w * 0.86, h * 0.68, w, h * 0.62);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Mekong / Hau River water
  const riverGrad = ctx.createLinearGradient(0, h * 0.68, 0, h);
  riverGrad.addColorStop(0, '#729CB1');
  riverGrad.addColorStop(1, '#558198');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(0, h * 0.68, w, h * 0.32);

  // Subtle water ripples
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(w * 0.08, h * 0.78);
  ctx.quadraticCurveTo(w * 0.25, h * 0.76, w * 0.42, h * 0.78);
  ctx.moveTo(w * 0.56, h * 0.85);
  ctx.quadraticCurveTo(w * 0.75, h * 0.83, w * 0.92, h * 0.85);
  ctx.stroke();

  // Foliage clusters (olive/moss tones)
  ctx.fillStyle = '#5F7A3D';
  ctx.beginPath();
  ctx.arc(w * 0.10, h * 0.56, 22, 0, Math.PI * 2);
  ctx.arc(w * 0.18, h * 0.60, 16, 0, Math.PI * 2);
  ctx.arc(w * 0.90, h * 0.56, 20, 0, Math.PI * 2);
  ctx.fill();

  // Boat 1 (Warm terracotta canopy boat)
  ctx.fillStyle = '#7A4C2C';
  ctx.beginPath();
  ctx.moveTo(w * 0.58, h * 0.80);
  ctx.lineTo(w * 0.90, h * 0.80);
  ctx.lineTo(w * 0.84, h * 0.90);
  ctx.lineTo(w * 0.64, h * 0.90);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#C2643F';
  ctx.beginPath();
  ctx.roundRect(w * 0.64, h * 0.66, w * 0.20, h * 0.14, [10, 10, 0, 0]);
  ctx.fill();

  // Cây bẹo pole on boat
  ctx.strokeStyle = '#5A3821';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.61, h * 0.80); ctx.lineTo(w * 0.61, h * 0.44);
  ctx.moveTo(w * 0.56, h * 0.47); ctx.lineTo(w * 0.66, h * 0.47);
  ctx.stroke();
  ctx.fillStyle = '#E4A93B';
  ctx.beginPath(); ctx.arc(w * 0.56, h * 0.53, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#C2643F';
  ctx.beginPath(); ctx.arc(w * 0.66, h * 0.54, 4.5, 0, Math.PI * 2); ctx.fill();
}

function initLeafletMap() {
  if (mapInitialized || typeof window.L === 'undefined') return;
  const mapEl = document.getElementById('leafletMap');
  if (!mapEl) return;

  leafletMap = window.L.map('leafletMap', {
    zoomControl: false
  }).setView([10.0341, 105.7832], 14);

  window.L.control.zoom({ position: 'topright' }).addTo(leafletMap);

  window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(leafletMap);

  mapInitialized = true;
}

function _clearMapLayers() {
  leafletMarkers.forEach(m => leafletMap.removeLayer(m));
  leafletMarkers = [];
  if (leafletRouteLine) {
    leafletMap.removeLayer(leafletRouteLine);
    leafletRouteLine = null;
  }
  if (grabCompletedLine) {
    leafletMap.removeLayer(grabCompletedLine);
    grabCompletedLine = null;
  }
  if (grabRemainingLine) {
    leafletMap.removeLayer(grabRemainingLine);
    grabRemainingLine = null;
  }
}

async function _fetchStudentStreetCoords(waypoints) {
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

async function renderGrabRouteOnMap(fitBounds = true) {
  if (!mapInitialized) initLeafletMap();
  if (!leafletMap || typeof window.L === 'undefined') return;
  _clearMapLayers();
  updateStudentGpsMarker();

  const route = _getActiveRoute();
  if (!route || !route.stops || route.stops.length === 0) return;

  const doneSet = _getCompletedSet(route);
  const stops = route.stops;
  const nextIdx = stops.findIndex(s => !doneSet.has(s.location_id));

  const allCoords = [];
  const completedCoords = [];
  const remainingCoords = [];

  stops.forEach((s, idx) => {
    const lat = typeof s.latitude === 'number' ? s.latitude : 10.0341;
    const lng = typeof s.longitude === 'number' ? s.longitude : 105.7832;
    const isDone = doneSet.has(s.location_id);
    const isCurrent = !isDone && idx === nextIdx;

    const pinCls = isDone ? 'grab-done' : (isCurrent ? 'grab-active' : 'grab-upcoming');
    const pinLabel = isDone ? '✓' : String(idx + 1);
    const icon = window.L.divIcon({
      className: 'custom-leaflet-pin-wrap',
      html: `<div class="custom-leaflet-pin ${pinCls}">${pinLabel}</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });

    const marker = window.L.marker([lat, lng], { icon, zIndexOffset: isCurrent ? 500 : (isDone ? 50 : 200) }).addTo(leafletMap);
    marker.bindTooltip(`${idx + 1}. ${escapeHtml(s.name)}${isDone ? ' (Reached)' : ''}`, {
      direction: 'top',
      offset: [0, -14]
    });
    marker.on('click', () => focusRouteStop(idx));
    leafletMarkers.push(marker);

    allCoords.push([lat, lng]);
    if (nextIdx === -1 || idx < nextIdx) {
      completedCoords.push([lat, lng]);
    } else {
      remainingCoords.push([lat, lng]);
    }
  });

  // Connect last completed stop to next active stop cleanly
  if (completedCoords.length > 0 && remainingCoords.length > 0) {
    completedCoords.push(remainingCoords[0]);
  }
  // If live GPS is available and route isn't finished, prepend user's position to remaining Grab route
  if (studentGpsPos && remainingCoords.length > 0) {
    remainingCoords.unshift([studentGpsPos.lat, studentGpsPos.lng]);
  }

  if (completedCoords.length >= 2) {
    grabCompletedLine = window.L.polyline(completedCoords, {
      color: '#9CA3AF',
      weight: 4,
      opacity: 0.75,
      dashArray: '7, 7'
    }).addTo(leafletMap);
  }

  if (remainingCoords.length >= 2) {
    grabRemainingLine = window.L.polyline(remainingCoords, {
      color: '#00B14F',
      weight: 5,
      opacity: 0.92
    }).addTo(leafletMap);

    const activeRouteSnapshot = activeRouteDay;
    const streetCoords = await _fetchStudentStreetCoords(remainingCoords);
    if (activeMapFilter === 'Route' && activeRouteDay === activeRouteSnapshot && grabRemainingLine && streetCoords.length > 1) {
      grabRemainingLine.setLatLngs(streetCoords);
    }
  }

  if (fitBounds && allCoords.length > 0) {
    const bounds = window.L.latLngBounds(allCoords);
    leafletMap.fitBounds(bounds, { padding: [85, 85], maxZoom: 15 });
  }
}

function renderMapPins(fitBounds = true) {
  if (activeMapFilter === 'Route') {
    renderGrabRouteOnMap(fitBounds);
    return;
  }
  if (!mapInitialized) initLeafletMap();
  if (!leafletMap || typeof window.L === 'undefined') return;

  _clearMapLayers();

  if (!filteredMapLocations || filteredMapLocations.length === 0) {
    return;
  }

  const coords = [];
  filteredMapLocations.forEach((loc, idx) => {
    const lat = typeof loc.latitude === 'number' ? loc.latitude : 10.0341;
    const lng = typeof loc.longitude === 'number' ? loc.longitude : 105.7832;
    const isSelected = idx === selectedMapIndex;

    const icon = window.L.divIcon({
      className: 'custom-leaflet-pin-wrap',
      html: `<div class="custom-leaflet-pin ${isSelected ? 'active' : ''}">${idx + 1}</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });

    const marker = window.L.marker([lat, lng], { icon }).addTo(leafletMap);
    marker.bindTooltip(escapeHtml(loc.map_reference || loc.name), {
      direction: 'top',
      offset: [0, -14]
    });
    marker.on('click', () => selectMapLocation(idx));
    leafletMarkers.push(marker);
    coords.push([lat, lng]);
  });

  if (coords.length > 1) {
    leafletRouteLine = window.L.polyline(coords, {
      color: '#4F6B2C',
      weight: 2.5,
      opacity: 0.65,
      dashArray: '6, 6'
    }).addTo(leafletMap);
  }

  if (fitBounds && coords.length > 0) {
    if (coords.length === 1) {
      leafletMap.setView(coords[0], 15);
    } else {
      const bounds = window.L.latLngBounds(coords);
      leafletMap.fitBounds(bounds, { padding: [70, 70], maxZoom: 15 });
    }
  }
}

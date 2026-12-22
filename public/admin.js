const adminNativeFetch = window.fetch.bind(window);
let adminFingerprintPromise = null;
function getAdminDeviceFingerprint() {
  if (!window.crypto?.subtle) return Promise.resolve('');
  if (!adminFingerprintPromise) {
    const screenSize = [screen.width, screen.height].sort((a, b) => a - b).join('x');
    const values = [
      navigator.userAgent,
      navigator.platform,
      (navigator.languages || [navigator.language]).join(','),
      Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      screenSize,
      screen.colorDepth,
      window.devicePixelRatio,
      navigator.hardwareConcurrency || '',
      navigator.deviceMemory || '',
      navigator.maxTouchPoints || 0
    ];
    adminFingerprintPromise = window.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(values.join('|'))
    ).then(hash => Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join(''))
      .catch(error => {
        console.warn('Tarayıcı parmak izi oluşturulamadı:', error.message);
        return '';
      });
  }
  return adminFingerprintPromise;
}

function showUltraBanScreen() {
  if (document.getElementById('ultra-ban-screen')) return;
  const screen = document.createElement('div');
  screen.id = 'ultra-ban-screen';
  screen.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:24px;background:#0b0b0f;color:#f5f5f7;font-family:system-ui,sans-serif;text-align:center';
  screen.innerHTML = '<div style="max-width:420px"><div style="font-size:42px;margin-bottom:16px">⚠</div><h1 style="font-size:24px;margin:0 0 12px">Site verileri yüklenemiyor</h1><p style="color:#aaa;line-height:1.6;margin:0">Bu cihaz veya ağ üzerinden site verilerine erişilemiyor.</p></div>';
  document.body.appendChild(screen);
}

window.fetch = (input, options = {}) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url || '';
  const isApiRequest = url.startsWith('/api/') || url.startsWith(`${location.origin}/api/`);
  if (!isApiRequest) return adminNativeFetch(input, options);
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  new Headers(options.headers || {}).forEach((value, key) => headers.set(key, value));
  const request = getAdminDeviceFingerprint().then(fingerprint => {
    if (fingerprint) headers.set('X-Device-Fingerprint', fingerprint);
    return adminNativeFetch(input, { ...options, headers });
  });
  return request.then(response => {
    if (response.headers.get('content-type')?.includes('application/json')) {
      response.clone().json().then(data => {
        if (data?.code === 'ULTRA_BANNED') showUltraBanScreen();
      }).catch(error => console.warn('Ultra ban yanıtı okunamadı:', error.message));
    }
    return response;
  });
};

// ===== TEMA RENGİ SİSTEMİ =====
function applyThemeColor(hex) {
  if (!hex || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return;
  const r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
  const l = (v) => Math.min(255, Math.round(v * 1.28));
  const d = (v) => Math.max(0, Math.round(v * 0.6));
  const toHex = (v) => v.toString(16).padStart(2,'0');
  const hex2 = '#' + toHex(l(r)) + toHex(l(g)) + toHex(l(b));
  const hexDark = '#' + toHex(d(r)) + toHex(d(g)) + toHex(d(b));
  const variables = {
    '--accent-red': hex,
    '--accent-red2': hex2,
    '--accent-red-dark': hexDark,
    '--accent-contrast': '#ffffff',
    '--accent-rgb': `${r},${g},${b}`,
    '--red': hex,
    '--red2': hex2,
    '--red-glow': `rgba(${r},${g},${b},0.25)`,
    '--border-red': `rgba(${r},${g},${b},0.2)`,
    '--bg-active': `rgba(${r},${g},${b},0.1)`,
    '--border': `rgba(${r},${g},${b},0.18)`,
    '--border-hover': `rgba(${r},${g},${b},0.5)`,
    '--grad-red': `linear-gradient(135deg, ${hex}, ${hexDark})`,
    '--glow': `0 0 20px rgba(${r},${g},${b},0.15)`,
    '--theme-hex': hex,
    '--theme-dark': hexDark
  };
  [document.documentElement, document.body].filter(Boolean).forEach(target => {
    Object.entries(variables).forEach(([name, value]) => target.style.setProperty(name, value));
  });
  window.__themeColor = hex;
  // Btn-primary arka planlarını güncelle
  document.querySelectorAll('.btn-primary').forEach(el => {
    el.style.background = `linear-gradient(135deg, ${hex}, ${hexDark})`;
  });
}

// ===== BADGES (ROZETLER) =====
function badgeIconMarkup(badge, extraClass = '') {
  const icon = String(badge?.icon || '').trim();
  const color = escHtml(badge?.color || '#6b7280');
  const iconMarkup = icon
    ? (/^https?:\/\//i.test(icon)
      ? `<img src="${escHtml(icon)}" alt="" />`
      : `<i class="${escHtml(icon)}"></i>`)
    : '<i class="fas fa-award"></i>';
  return `<span class="badge-visual ${extraClass}" style="--badge-color:${color}">${iconMarkup}</span>`;
}

function badgeChipMarkup(badge) {
  const icon = String(badge?.icon || '').trim();
  const color = escHtml(badge?.color || '#6b7280');
  return `<span class="admin-badge-chip" style="--badge-color:${color}">
    ${icon ? (/^https?:\/\//i.test(icon) ? `<img src="${escHtml(icon)}" alt="" />` : `<i class="${escHtml(icon)}"></i>`) : '<i class="fas fa-award"></i>'}
    <span>${escHtml(badge?.name || 'Rozet')}</span>
  </span>`;
}

function userBadgeList(user) {
  const badges = Array.isArray(user?.badges) && user.badges.length
    ? user.badges
    : (user?.badge_name ? [{ name: user.badge_name, icon: user.badge_icon, color: user.badge_color }] : []);
  return badges;
}

function userBadgesMarkup(user, emptyLabel = 'Rozet yok') {
  const badges = userBadgeList(user);
  return badges.length
    ? `<div class="admin-user-badges">${badges.map(badgeChipMarkup).join('')}</div>`
    : `<span class="admin-user-badges-empty"><i class="fas fa-minus"></i> ${emptyLabel}</span>`;
}

function openUserBadgesModal(user) {
  const badges = userBadgeList(user);
  showModal(`Rozetler · ${user.username}`, `
    <div class="user-badges-modal">
      <div class="user-badges-modal-head">
        ${user.avatar
          ? `<img src="${escHtml(user.avatar)}" alt="" />`
          : '<span class="user-badges-modal-avatar"><i class="fas fa-user"></i></span>'}
        <div><strong>${escHtml(user.username)}</strong><span>${badges.length ? `${badges.length} rozet atanmış` : 'Henüz rozet atanmamış'}</span></div>
      </div>
      <div class="user-badges-modal-list">
        ${badges.length
          ? badges.map(badge => `
            <div class="user-badge-modal-item">
              ${badgeIconMarkup(badge, 'badge-visual-medium')}
              <div><strong>${escHtml(badge.name || 'Rozet')}</strong><span>${badge.assigned_at ? `Atanma tarihi · ${formatDate(badge.assigned_at)}` : 'Kullanıcı rozeti'}</span></div>
            </div>`).join('')
          : '<div class="badge-users-empty"><i class="fas fa-award"></i><strong>Bu kullanıcıda rozet yok</strong><span>Rozet atamak için Rozet Yönetimi bölümünü kullan.</span></div>'}
      </div>
    </div>
  `);
}

function adminSquareCoverFile(file, size = 1000) {
  if (!file || !String(file.type || '').startsWith('image/')) return Promise.resolve(file);
  return new Promise(resolve => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
      canvas.getContext('2d').drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      canvas.toBlob(blob => { URL.revokeObjectURL(url); resolve(blob ? new File([blob], 'kapak-kare.jpg', { type: 'image/jpeg' }) : file); }, 'image/jpeg', .9);
    };
    image.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    image.src = url;
  });
}

async function openBadgeAssigner(badge) {
  showModal(`"${badge.name}" rozetini ver`, `
    <div class="badge-assign-intro">
      ${badgeIconMarkup(badge, 'badge-visual-large')}
      <div><strong>${escHtml(badge.name)}</strong><span>Kullanıcıları arat, rozeti ver veya tek tıkla geri al.</span></div>
    </div>
    <div class="badge-assign-search adm-search">
      <i class="fas fa-search"></i>
      <input id="badge-user-search" placeholder="İsimle kullanıcı ara..." autocomplete="off" />
    </div>
    <div class="badge-assign-summary" id="badge-assign-summary"><span class="spinner"></span> Kullanıcılar yükleniyor…</div>
    <div class="badge-user-list" id="badge-user-list"></div>
  `);

  let users = [];
  const list = $('#badge-user-list');
  const summary = $('#badge-assign-summary');
  const renderUsers = (query = '') => {
    const q = query.trim().toLocaleLowerCase('tr-TR');
    const filtered = users.filter(user => String(user.username || '').toLocaleLowerCase('tr-TR').includes(q));
    summary.innerHTML = `<span><i class="fas fa-users"></i> ${filtered.length} kullanıcı</span><span><i class="fas fa-check-circle"></i> ${users.filter(user => user.assigned).length} kişide verildi</span>`;
    list.innerHTML = filtered.length ? filtered.map(user => `
      <div class="badge-user-row" data-id="${user.id}">
        <div class="badge-user-identity">
          ${user.avatar ? `<img src="${escHtml(user.avatar)}" alt="" />` : '<span class="badge-user-avatar"><i class="fas fa-user"></i></span>'}
          <div><strong>${escHtml(user.username)}</strong><small>${user.assigned ? `Verildi · ${formatDate(user.assigned_at)}` : 'Bu rozete sahip değil'}</small></div>
        </div>
        <button class="btn ${user.assigned ? 'btn-badge-assigned' : 'btn-primary'} btn-sm badge-toggle-user" data-id="${user.id}" data-assigned="${user.assigned ? '1' : '0'}">
          <i class="fas ${user.assigned ? 'fa-check' : 'fa-plus'}"></i> ${user.assigned ? 'Verildi' : 'Ver'}
        </button>
      </div>`).join('') : '<div class="badge-users-empty"><i class="fas fa-user-slash"></i><strong>Kullanıcı bulunamadı</strong><span>Arama ifadenizi değiştirin.</span></div>';
  };

  try {
    const result = await adminApi(`/badges/${badge.id}/users`);
    users = result.users || [];
    renderUsers();
  } catch (e) {
    summary.textContent = '';
    list.innerHTML = `<div class="badge-users-empty"><i class="fas fa-circle-exclamation"></i><strong>Liste yüklenemedi</strong><span>${escHtml(e.message)}</span></div>`;
  }

  $('#badge-user-search')?.addEventListener('input', event => renderUsers(event.target.value));
  list?.addEventListener('click', async event => {
    const button = event.target.closest('.badge-toggle-user');
    if (!button) return;
    const user = users.find(item => String(item.id) === String(button.dataset.id));
    if (!user) return;
    const wasAssigned = user.assigned;
    button.disabled = true;
    try {
      await adminApi(`/badges/${badge.id}/users/${user.id}`, { method: wasAssigned ? 'DELETE' : 'PUT' });
      user.assigned = !wasAssigned;
      user.assigned_at = user.assigned ? new Date().toISOString() : null;
      button.disabled = false;
      renderUsers($('#badge-user-search')?.value || '');
      toast(user.assigned ? `${user.username} kullanıcısına rozet verildi` : `${user.username} kullanıcısından rozet alındı`);
    } catch (e) {
      button.disabled = false;
      toast(e.message, 'error');
    }
  });
}

async function renderBadges(main) {
  let badges = [];
  try {
    badges = await adminApi('/badges');
  } catch (e) {
    main.innerHTML = `<div class="card"><div class="card-body" style="color:var(--red2)">${escHtml(e.message)}</div></div>`;
    return;
  }

  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-award"></i></div> Rozet Yönetimi <span style="font-size:13px;font-weight:400;color:var(--text2)">(${badges.length})</span></div>
      <button class="btn btn-outline" id="adm-badges-refresh"><i class="fas fa-rotate"></i> Yenile</button>
    </div>
    <div class="badge-manager-hero">
      <div class="badge-manager-hero-icon"><i class="fas fa-award"></i></div>
      <div><span class="badge-manager-kicker">TOPLULUK ROZETLERİ</span><h2>Rozetleri doğru kişilere ulaştır</h2><p>Bir rozet birden fazla kullanıcıya verilebilir. Rozetin kartındaki menüden kullanıcıları aratabilir, verilen rozeti yine aynı yerden geri alabilirsin.</p></div>
      <div class="badge-manager-hero-stat"><strong>${badges.reduce((sum, badge) => sum + Number(badge.assigned_count || 0), 0)}</strong><span>toplam atama</span></div>
    </div>
    ${adminProfile?.is_super_admin ? `
    <div class="card founder-admin-card" id="founder-admin-card">
      <div class="card-header"><span><i class="fas fa-crown" style="color:var(--red2);margin-right:8px"></i>Kurucu yetkisi</span><span class="badge-manager-hint">Tek kullanıcıya atanır</span></div>
      <div class="card-body">
        <p class="founder-admin-note">İlk atama ana admin tarafından yapılır. Sonraki kullanıcı değişikliklerinde sunucu ortamındaki <code>FOUNDER_TRANSFER_PASSWORD</code> gerekir. Bu parola kaynak koduna kaydedilmez.</p>
        <div class="founder-admin-current" id="founder-admin-current">Kurucu bilgisi yükleniyor…</div>
        <div class="founder-admin-form">
          <label><span>Kullanıcı adı</span><input id="founder-admin-username" autocomplete="off" placeholder="Kurucu olacak kullanıcının adı" /></label>
          <label><span>Rozet rengi</span><input id="founder-admin-color" type="color" value="#e11d48" /></label>
          <label class="founder-transfer-password"><span>Devir parolası</span><input id="founder-admin-password" type="password" autocomplete="new-password" placeholder="Yalnızca kullanıcı değiştirirken" /></label>
          <button class="btn btn-primary" id="founder-admin-save"><i class="fas fa-crown"></i> Kaydet</button>
        </div>
        <div class="form-error" id="founder-admin-error"></div>
      </div>
    </div>` : ''}
    <div class="card badge-create-card">
      <div class="card-header"><span><i class="fas fa-plus-circle" style="color:var(--red2);margin-right:8px"></i> Yeni rozet oluştur</span><span class="badge-manager-hint">İkon için Font Awesome sınıfı veya görsel URL'si</span></div>
      <div class="card-body badge-create-grid">
        <input id="new-badge-name" placeholder="Rozet adı (ör. Katılımcı)" />
        <input id="new-badge-icon" placeholder="fas fa-star veya https://..." />
        <label class="badge-color-field"><span>Renk</span><input id="new-badge-color" type="color" value="#e11d48" /></label>
        <button class="btn btn-primary" id="create-badge"><i class="fas fa-plus"></i> Oluştur</button>
      </div>
    </div>
    <div class="card badge-list-card">
      <div class="card-header"><span><i class="fas fa-layer-group" style="color:var(--blue2);margin-right:8px"></i> Mevcut rozetler</span><span class="badge-manager-hint">Bir kartı açarak kullanıcıya ver</span></div>
      <div class="card-body badge-list" id="badges-list">
        ${badges.length ? badges.map(badge => `
          <div class="badge-admin-row">
            <div class="badge-admin-main">
              ${badgeIconMarkup(badge)}
              <div><strong>${escHtml(badge.name)}</strong><span><i class="fas fa-user-check"></i> ${Number(badge.assigned_count || 0)} kullanıcıda verildi</span></div>
            </div>
            <div class="badge-admin-actions">
              <button class="btn btn-primary btn-sm assign-badge" data-id="${badge.id}"><i class="fas fa-user-plus"></i> Kullanıcıya Ver</button>
              <button class="btn btn-danger btn-sm delete-badge" data-id="${badge.id}" title="Rozeti sil"><i class="fas fa-trash"></i></button>
            </div>
          </div>`).join('') : '<div class="badge-users-empty"><i class="fas fa-award"></i><strong>Henüz rozet yok</strong><span>Yukarıdaki alandan ilk rozeti oluşturabilirsin.</span></div>'}
      </div>
    </div>`;

  $('#adm-badges-refresh')?.addEventListener('click', () => loadSection('badges'));
  if (adminProfile?.is_super_admin) {
    try {
      const result = await adminApi('/founder');
      $('#founder-admin-current').textContent = result.founder
        ? `Aktif Kurucu: @${result.founder.username}`
        : 'Henüz Kurucu atanmamış.';
      $('#founder-admin-username').value = result.founder?.username || '';
      $('#founder-admin-color').value = result.color || '#e11d48';
    } catch (error) {
      $('#founder-admin-current').textContent = 'Kurucu ayarı yüklenemedi.';
      $('#founder-admin-error').textContent = error.message;
    }
    $('#founder-admin-save')?.addEventListener('click', async () => {
      const errorBox = $('#founder-admin-error');
      errorBox.textContent = '';
      try {
        const result = await adminApi('/founder', {
          method: 'PUT',
          body: JSON.stringify({
            username: $('#founder-admin-username').value.trim(),
            color: $('#founder-admin-color').value,
            transfer_password: $('#founder-admin-password').value,
          }),
        });
        $('#founder-admin-password').value = '';
        $('#founder-admin-current').textContent = `Aktif Kurucu: @${result.founder.username}`;
        toast('Kurucu yetkisi güncellendi');
      } catch (error) {
        errorBox.textContent = error.message;
      }
    });
  }
  $('#create-badge')?.addEventListener('click', async () => {
    const name = $('#new-badge-name').value.trim();
    const icon = $('#new-badge-icon').value.trim();
    const color = $('#new-badge-color').value;
    if (!name) return toast('Rozet adı gerekli', 'error');
    try {
      await adminApi('/badges', { method: 'POST', body: JSON.stringify({ name, icon, color }) });
      toast('Rozet oluşturuldu');
      loadSection('badges');
    } catch (e) { toast(e.message, 'error'); }
  });
  $('#badges-list')?.addEventListener('click', async event => {
    const deleteButton = event.target.closest('.delete-badge');
    const assignButton = event.target.closest('.assign-badge');
    if (assignButton) {
      const badge = badges.find(item => String(item.id) === String(assignButton.dataset.id));
      if (badge) openBadgeAssigner(badge);
    }
    if (deleteButton) {
      if (!await CigCigDialogs.confirm('Bu rozet ve tüm kullanıcı atamaları silinsin mi?')) return;
      try {
        await adminApi('/badges/' + deleteButton.dataset.id, { method: 'DELETE' });
        toast('Rozet silindi');
        loadSection('badges');
      } catch (e) { toast(e.message, 'error'); }
    }
  });
}

// ===== CIGCIG ADMIN PANEL =====
let adminToken = sessionStorage.getItem('admin_token') || '';
let adminProfile = JSON.parse(sessionStorage.getItem('admin_profile') || 'null');
let currentSection = 'dashboard';
const profileEntry = new URLSearchParams(location.search).get('from') === 'profile';
let profileEntryReady = !profileEntry;
let adminExpiryTimer = null;

if (profileEntry) {
  adminToken = '';
  adminProfile = null;
  sessionStorage.removeItem('admin_token');
  sessionStorage.removeItem('admin_profile');
  sessionStorage.removeItem('admin_expires_at');
}

function $(s) { return document.querySelector(s); }
function $$(s) { return document.querySelectorAll(s); }

function toast(msg, type = 'success') {
  const c = $('#toast-container');
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<i class="fas fa-${type === 'success' ? 'check-circle' : 'exclamation-circle'}"></i><span></span>`;
  // Mesaj her zaman düz metin olarak basılır (sunucu hata metinleri üzerinden XSS engellenir).
  t.querySelector('span').textContent = String(msg ?? '');
  t.setAttribute('role', type === 'error' ? 'alert' : 'status');
  c.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

function escHtml(s) {
  if (s === null || s === undefined || s === false || s === '') return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function hasPermission(name) {
  const value = adminProfile?.permissions?.[name];
  return value === true || value === 1 || value === '1' || value === 'true';
}

function timeAgo(dt) {
  if (!dt) return '-';
  const now = new Date(), d = new Date(dt);
  const sec = Math.floor((now - d) / 1000);
  if (sec < 60) return 'az önce';
  if (sec < 3600) return Math.floor(sec / 60) + ' dk önce';
  if (sec < 86400) return Math.floor(sec / 3600) + ' sa önce';
  return d.toLocaleDateString('tr-TR');
}

function formatDate(dt) {
  if (!dt) return '-';
  return new Date(dt).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// Oturum bittiginde paneli kapatip giris ekranini geri getirir. Tek yerden
// yonetiliyor ki hicbir yol "bos siyah ekran" ile bitmesin.
function endAdminSession(message) {
  adminToken = '';
  adminProfile = null;
  try {
    sessionStorage.removeItem('admin_token');
    sessionStorage.removeItem('admin_profile');
    sessionStorage.removeItem('admin_expires_at');
  } catch (error) { /* gizli sekmede sessionStorage kapali olabilir */ }
  const panel = document.getElementById('admin-panel');
  const login = document.getElementById('login-screen');
  if (panel) panel.classList.remove('visible');
  if (login) {
    login.style.display = '';
    const error = document.getElementById('admin-login-err');
    if (error && message) error.textContent = message;
  }
}

async function adminApi(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', 'X-Admin-Token': adminToken, ...(options.headers || {}) };
  const res = await fetch('/api/admin' + path, { ...options, headers });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401 && adminToken) {
      endAdminSession(data.error || 'Oturumun süresi doldu. Lütfen yeniden giriş yap.');
    }
    throw new Error(data.error || 'Hata');
  }
  return data;
}

function scheduleAdminExpiry() {
  clearTimeout(adminExpiryTimer);
  const expiresAt = Date.parse(adminProfile?.expires_at || sessionStorage.getItem('admin_expires_at') || '');
  if (!Number.isFinite(expiresAt)) return;
  const expireSession = () => {
    adminToken = '';
    adminProfile = null;
    sessionStorage.removeItem('admin_token');
    sessionStorage.removeItem('admin_profile');
    sessionStorage.removeItem('admin_expires_at');
    location.reload();
  };
  const remaining = expiresAt - Date.now();
  if (remaining <= 0) {
    expireSession();
    return;
  }
  adminExpiryTimer = setTimeout(expireSession, Math.min(remaining, 2147483647));
}

function showModal(title, bodyHTML) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = bodyHTML;
  $('#modal-overlay').classList.remove('hidden');
}
function hideModal() {
  try { admStopPlaylistAudio(); } catch { /* yoksay */ }
  $('#modal-overlay').classList.add('hidden');
}

$('#modal-close').addEventListener('click', hideModal);
$('#modal-overlay').addEventListener('click', e => { if (e.target === $('#modal-overlay')) hideModal(); });

// ===== AUTH =====
if (adminToken) {
  scheduleAdminExpiry();
  fetch('/api/admin/me', { headers: { 'X-Admin-Token': adminToken } })
    .then(response => { if (!response.ok) throw new Error('Geçersiz oturum'); showPanel(); })
    // Eskiden burada yalnizca token siliniyordu: panel acik kalip bos ekran
    // gosteriyordu. Artik dogrudan giris ekranina donup sebebini yaziyor.
    .catch(() => endAdminSession('Oturumun süresi doldu. Lütfen yeniden giriş yap.'));
}
if (profileEntry) {
  const usernameInput = $('#admin-username-input');
  const loginButton = $('#admin-login-btn');
  usernameInput.readOnly = true;
  usernameInput.placeholder = 'Kullanıcı adı yükleniyor...';
  $('#admin-username-group').querySelector('label').textContent = 'Yetkili kullanıcı adı';
  loginButton.disabled = true;
  const userToken = localStorage.getItem('token') || '';
  if (!userToken) {
    $('#admin-login-err').textContent = 'Yetkili paneline giriş için önce CigCig hesabınıza giriş yapın.';
  } else {
    fetch('/api/admin/auth/identity', { headers: { Authorization: 'Bearer ' + userToken } })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Yetkili hesabı doğrulanamadı');
        usernameInput.value = result.username;
        usernameInput.placeholder = '';
        profileEntryReady = true;
        loginButton.disabled = false;
        $('#admin-pw-input').focus();
      })
      .catch(error => { $('#admin-login-err').textContent = error.message; });
  }
}
$('#admin-login-btn').addEventListener('click', tryLogin);
$('#admin-login-form')?.addEventListener('submit', event => { event.preventDefault(); tryLogin(); });
$('#admin-username-input').addEventListener('keydown', e => { if (e.key === 'Enter') tryLogin(); });
$('#admin-pw-input').addEventListener('keydown', e => { if (e.key === 'Enter') tryLogin(); });

async function tryLogin() {
  if (profileEntry && !profileEntryReady) return;
  const username = $('#admin-username-input').value.trim();
  const pw = $('#admin-pw-input').value;
  if ((!profileEntry && !username) || !pw) {
    $('#admin-login-err').textContent = 'Kullanıcı adı ve şifre gerekli.';
    return;
  }
  const loginButton = $('#admin-login-btn');
  if (loginButton.disabled) return;
  loginButton.disabled = true;
  $('#admin-login-err').textContent = '';
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (profileEntry) headers.Authorization = 'Bearer ' + (localStorage.getItem('token') || '');
    const body = profileEntry ? { password: pw } : { username, password: pw };
    const response = await fetch('/api/admin/auth/login', { method:'POST', headers, body:JSON.stringify(body) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Giriş başarısız');
    adminToken = result.token;
    adminProfile = result;
    sessionStorage.setItem('admin_token', adminToken);
    sessionStorage.setItem('admin_profile', JSON.stringify(result));
    if (result.expires_at) sessionStorage.setItem('admin_expires_at', result.expires_at);
    // Yetkilinin kendi panel adresi: '/gubukgak' yalnizca ana adminindir.
    if (result.panel_path) sessionStorage.setItem('admin_panel_path', result.panel_path);
    scheduleAdminExpiry();
    showPanel();
  } catch (error) {
    adminToken = ''; sessionStorage.removeItem('admin_token');
    $('#admin-login-err').textContent = error.message;
    $('#admin-pw-input').value = '';
  } finally {
    loginButton.disabled = false;
  }
}

// Yetkililer ana adminin adresinde kalmaz; kendi adreslerine gonderilir.
// '/gubukgak' yalnizca ana admine aittir.
function redirectStaffToOwnPanel() {
  if (!adminProfile || adminProfile.is_super_admin) return false;
  let target = '';
  try { target = sessionStorage.getItem('admin_panel_path') || ''; } catch { /* yoksay */ }
  if (!target || !target.startsWith('/y/')) return false;
  const current = location.pathname.replace(/\/+$/, '');
  if (current === target.replace(/\/+$/, '')) return false;
  location.replace(target);
  return true;
}

function showPanel() {
  if (redirectStaffToOwnPanel()) return;
  $('#login-screen').style.display = 'none';
  $('#admin-panel').classList.add('visible');
  loadTopbarStats();
  setupNav();
  applyAuthorityNav();
  const requested = adminSectionFromLocation();
  const allowed = isSectionVisible(requested) ? requested : 'dashboard';
  loadSection(allowed, { history: 'replace' });
}

// ===== ROUTER =====
// Her bölümün kendi adresi vardır: /gubukgak/kullanicilar, /gubukgak/ayarlar ...
// Sayfa yenilense veya bağlantı paylaşılsa da aynı bölüm açılır; geri/ileri tuşları çalışır.
const ADMIN_SECTION_SLUGS = {
  dashboard: '',
  'content-analytics': 'analitik',
  users: 'kullanicilar',
  badges: 'rozetler',
  levels: 'seviyeler',
  'two-factor': 'iki-adimli-dogrulama',
  'quick-registration-logs': 'hizli-kayit-loglari',
  'account-deletions': 'hesap-silme-talepleri',
  journalists: 'gazeteciler',
  forums: 'konular',
  books: 'kitaplar',
  poems: 'siirler',
  videos: 'videolar',
  photos: 'fotograflar',
  stories: 'hikayeler',
  songs: 'muzikler',
  playlists: 'playlistler',
  artists: 'artistler',
  'artist-apps': 'artist-basvurulari',
  groups: 'gruplar',
  tags: 'etiketler',
  'newspaper-settings': 'gazete-ayarlari',
  'message-reports': 'bildirilen-mesajlar',
  'user-reports': 'kullanici-bildirimleri',
  messages: 'mesaj-denetimi',
  warnings: 'ihtarlar',
  'child-safety': 'cocuk-guvenligi',
  'ad-submissions': 'reklam-havuzu',
  'video-ads': 'video-reklamlari',
  'music-ads': 'muzik-reklamlari',
  'reals-ads': 'reals-reklamlari',
  shop: 'magaza',
  'shop-orders': 'siparisler',
  'shop-settings': 'odeme-sistemi',
  notifications: 'bildirimler',
  'chat-appearance': 'sohbet-gorunumu',
  'nsfw': 'nsfw-korumasi',
  announcements: 'duyurular',
  'cigcig-messages': 'cigcig-mesaji',
  'homepage-sections': 'ana-sayfa-bolumleri',
  settings: 'ayarlar',
  logs: 'loglar',
  'route-logs': 'route-loglari',
  firewall: 'guvenlik-duvari',
  'admin-access': 'panel-erisimi',
  'smart-algorithm': 'akilli-algoritma',
  'feed-algorithm': 'akis-algoritmasi',
  'music-algorithm': 'muzik-algoritmasi',
  'founder-page': 'kurucu',
  'security-scan': 'guvenlik-taramasi',
  'admin-staff': 'admin-yonetimi',
  'cc-overview': 'ana-kontrol',
  'cc-content': 'icerik-yonetimi',
  'cc-users': 'kullanici-kontrolu',
  'cc-switches': 'site-anahtarlari',
  'cc-uploads': 'yukleme-hatalari',
  'cc-audit': 'denetim-kaydi',
  'authority-logs': 'yetkili-loglari'
};
const ADMIN_SLUG_SECTIONS = Object.fromEntries(Object.entries(ADMIN_SECTION_SLUGS).map(([section, slug]) => [slug, section]));
const ADMIN_BASE = (() => {
  const meta = document.querySelector('meta[name="admin-base"]')?.content || '';
  if (/^\/[A-Za-z0-9_-]+$/.test(meta)) return meta;
  return '/' + (location.pathname.split('/').filter(Boolean)[0] || 'gubukgak');
})();

function adminSectionUrl(section) {
  const slug = ADMIN_SECTION_SLUGS[section];
  return slug ? `${ADMIN_BASE}/${slug}` : ADMIN_BASE;
}

function adminSectionFromLocation() {
  const rest = location.pathname.slice(ADMIN_BASE.length).replace(/^\/+|\/+$/g, '');
  const slug = decodeURIComponent(rest.split('/')[0] || '');
  return ADMIN_SLUG_SECTIONS[slug] || (ADMIN_SECTION_SLUGS[slug] !== undefined ? slug : 'dashboard');
}

function isSectionVisible(section) {
  const item = document.querySelector(`.adm-nav-item[data-section="${CSS.escape(section)}"]`);
  return Boolean(item) && item.style.display !== 'none';
}

function sectionMeta(section) {
  const item = document.querySelector(`.adm-nav-item[data-section="${CSS.escape(section)}"]`);
  return {
    label: item?.querySelector('.adm-nav-label')?.textContent.trim() || 'Kontrol Merkezi',
    group: item?.closest('.adm-nav-group')?.querySelector('.adm-section-label span')?.textContent.trim() || 'Genel',
    icon: item?.querySelector('.adm-nav-icon i')?.className || 'fas fa-gauge-high'
  };
}

window.addEventListener('popstate', () => {
  if (!$('#admin-panel')?.classList.contains('visible')) return;
  const section = adminSectionFromLocation();
  loadSection(isSectionVisible(section) ? section : 'dashboard', { history: 'none' });
});

function applyAuthorityNav() {
  // Oturumun turu gorunur olsun: "ana admine ozel" islemler sessizce
  // basarisiz oldugunda sebebini anlamak icin.
  const label = document.getElementById('adm-session-kind');
  if (label && adminProfile) {
    label.textContent = adminProfile.is_super_admin ? 'Ana admin' : 'Yetkili';
    label.className = 'adm-session-kind ' + (adminProfile.is_super_admin ? 'is-super' : 'is-staff');
    label.hidden = false;
  }
  if (!adminProfile || adminProfile.is_super_admin) return;
  const p = adminProfile.permissions || {};
  const visible = new Set(['dashboard']);
  if (hasPermission('can_view_users')) visible.add('users');
  if (hasPermission('can_view_logs')) visible.add('logs');
  if (hasPermission('can_suspend_content') || hasPermission('can_view_stories')) visible.add('stories');
  if (hasPermission('can_suspend_content') || hasPermission('can_view_reals')) visible.add('videos');
  if (hasPermission('can_view_stories') || hasPermission('can_view_reals')) visible.add('content-analytics');
  if (hasPermission('can_suspend_content')) { visible.add('photos'); visible.add('forums'); visible.add('books'); visible.add('poems'); visible.add('playlists'); }
  if (hasPermission('can_view_groups')) visible.add('groups');
  if (hasPermission('can_view_levels')) visible.add('levels');
  if (hasPermission('can_view_store')) visible.add('shop');
  if (hasPermission('can_review_artists')) visible.add('artists');
  if (hasPermission('can_review_artists')) visible.add('artist-apps');
  if (hasPermission('can_assign_badges')) visible.add('badges');
  // Sohbet görünümü yalnızca ana admine açıktır (super admin için tüm menü zaten görünür).
  if (hasPermission('can_view_users')) { visible.add('messages'); }
  if (hasPermission('can_view_reports') || hasPermission('can_view_users')) {
    visible.add('message-reports'); visible.add('user-reports'); visible.add('warnings');
  }
  // Yeni bolumler: her biri kendi yetkisine bagli.
  if (hasPermission('can_manage_music_filter')) visible.add('smart-algorithm');
  // Akis algoritmasi da muzik suzgeciyle ayni yetkiye bagli.
  if (hasPermission('can_manage_music_filter')) visible.add('feed-algorithm');
  if (hasPermission('can_manage_music_filter')) visible.add('music-algorithm');
  // Kurucu sayfasi yalnizca ana admin icindir.
  if (adminProfile?.is_super_admin) visible.add('founder-page');
  if (hasPermission('can_run_security_scan')) visible.add('security-scan');
  if (hasPermission('can_view_admin_access')) visible.add('admin-access');
  if (hasPermission('can_manage_firewall')) { visible.add('firewall'); visible.add('route-logs'); }
  if (hasPermission('can_manage_nsfw')) visible.add('nsfw');
  if (hasPermission('can_manage_playlists')) visible.add('playlists');
  if (hasPermission('can_manage_newspapers')) visible.add('newspaper-settings');
  if (hasPermission('can_manage_studio')) visible.add('videos');
  if (hasPermission('can_manage_settings')) { visible.add('settings'); visible.add('homepage-sections'); }
  if (hasPermission('can_manage_announcements')) visible.add('announcements');
  if (hasPermission('can_manage_notifications')) { visible.add('notifications'); visible.add('cigcig-messages'); }
  if (hasPermission('can_manage_ads')) {
    ['ad-submissions', 'video-ads', 'music-ads', 'reals-ads'].forEach(name => visible.add(name));
  }
  if (hasPermission('can_manage_shop')) { visible.add('shop-orders'); visible.add('shop-settings'); }
  if (hasPermission('can_manage_tags')) visible.add('tags');
  if (hasPermission('can_manage_levels')) visible.add('levels');
  if (hasPermission('can_view_logs')) { visible.add('logs'); visible.add('authority-logs'); }
  // Admin Yonetimi yalnizca ana adminde; buraya hic eklenmez.
  // Yetkisi olmayan bolumler panelden TAMAMEN kaldirilir: gizlenmez, silinir.
  // Boylece ne menude gorunur, ne hizli gecis listesinde cikar, ne de adres
  // satirindan acilabilir.
  allowedAdminSections = visible;
  $$('.adm-nav-item').forEach(item => {
    if (!visible.has(item.dataset.section)) item.remove();
  });
  $$('.adm-nav-group').forEach(group => {
    if (!group.querySelector('.adm-nav-item')) group.remove();
  });
}

// Yetkili oturumunda izin verilen bolumler; ana adminde null (hepsi serbest).
let allowedAdminSections = null;

function isSectionAllowed(section) {
  if (!allowedAdminSections) return true;
  return allowedAdminSections.has(section);
}

$('#admin-logout-btn').addEventListener('click', async () => {
  try {
    await fetch('/api/admin/auth/logout', { method: 'POST', headers: { 'X-Admin-Token': adminToken } });
  } catch (error) {
    console.warn('Yetkili paneli oturumu sunucuda kapatılamadı:', error.message);
  }
  adminToken = ''; sessionStorage.removeItem('admin_token');
  sessionStorage.removeItem('admin_profile');
  sessionStorage.removeItem('admin_expires_at');
  location.reload();
});

let adminNavReady = false;
function setupNav() {
  if (adminNavReady) return;
  adminNavReady = true;
  $$('.adm-nav-item').forEach(item => {
    item.setAttribute('href', adminSectionUrl(item.dataset.section));
    item.addEventListener('click', event => {
      // Ctrl/Cmd/orta tık: yeni sekmede aç (normal bağlantı davranışı).
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1) return;
      event.preventDefault();
      loadSection(item.dataset.section);
    });
  });

  // Grup başlıkları açılır/kapanır, tercih hatırlanır.
  let collapsed = [];
  try { collapsed = JSON.parse(localStorage.getItem('adm_nav_collapsed') || '[]'); } catch { collapsed = []; }
  $$('.adm-nav-group').forEach(group => {
    const button = group.querySelector('.adm-section-label');
    const key = group.dataset.group;
    const setCollapsed = value => {
      group.classList.toggle('is-collapsed', value);
      button.setAttribute('aria-expanded', String(!value));
    };
    setCollapsed(collapsed.includes(key));
    button.addEventListener('click', () => {
      const next = !group.classList.contains('is-collapsed');
      setCollapsed(next);
      const set = new Set(collapsed);
      if (next) set.add(key); else set.delete(key);
      collapsed = [...set];
      try { localStorage.setItem('adm_nav_collapsed', JSON.stringify(collapsed)); } catch { /* yoksay */ }
    });
  });

  // Menü içi arama
  const filter = $('#adm-nav-filter');
  filter?.addEventListener('input', () => {
    const term = filter.value.trim().toLocaleLowerCase('tr-TR');
    let matches = 0;
    $$('.adm-nav-group').forEach(group => {
      let groupMatches = 0;
      group.querySelectorAll('.adm-nav-item').forEach(item => {
        if (item.style.display === 'none') return;
        const hit = !term || item.textContent.toLocaleLowerCase('tr-TR').includes(term);
        item.classList.toggle('is-filtered-out', !hit);
        if (hit) groupMatches += 1;
      });
      group.classList.toggle('is-filtering', Boolean(term));
      group.classList.toggle('is-filtered-out', Boolean(term) && !groupMatches);
      matches += groupMatches;
    });
    const empty = $('#adm-nav-empty');
    if (empty) empty.hidden = matches > 0;
  });
  filter?.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      const first = [...$$('.adm-nav-item')].find(item => item.style.display !== 'none' && !item.classList.contains('is-filtered-out'));
      if (first) { loadSection(first.dataset.section); filter.value = ''; filter.dispatchEvent(new Event('input')); }
    }
    if (event.key === 'Escape') { filter.value = ''; filter.dispatchEvent(new Event('input')); filter.blur(); }
  });

  // Mobil çekmece menü
  const sidebar = $('#adm-sidebar');
  const scrim = $('#adm-scrim');
  const toggle = $('#adm-menu-toggle');
  const openDrawer = open => {
    document.body.classList.toggle('adm-drawer-open', open);
    if (scrim) scrim.hidden = !open;
    toggle?.setAttribute('aria-expanded', String(open));
    if (open) setTimeout(() => sidebar?.querySelector('.adm-nav-item.active')?.scrollIntoView({ block: 'center' }), 60);
  };
  window.__admCloseDrawer = () => openDrawer(false);
  toggle?.addEventListener('click', () => openDrawer(!document.body.classList.contains('adm-drawer-open')));
  scrim?.addEventListener('click', () => openDrawer(false));
  $('#adm-sidebar-close')?.addEventListener('click', () => openDrawer(false));

  $('#adm-refresh-btn')?.addEventListener('click', () => loadSection(currentSection, { history: 'none' }));
  $('#adm-command-btn')?.addEventListener('click', openCommandPalette);
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openCommandPalette();
    } else if (event.key === 'Escape') {
      if (!$('#adm-palette')?.hidden) closeCommandPalette();
      else if (document.body.classList.contains('adm-drawer-open')) openDrawer(false);
    }
  });
}

function openCommandPalette() {
  const palette = $('#adm-palette');
  const input = $('#adm-palette-input');
  const list = $('#adm-palette-list');
  if (!palette || !input || !list) return;
  const sections = [...$$('.adm-nav-item')].filter(item => item.style.display !== 'none').map(item => ({
    section: item.dataset.section,
    ...sectionMeta(item.dataset.section)
  }));
  let selected = 0;
  const render = () => {
    const term = input.value.trim().toLocaleLowerCase('tr-TR');
    const results = sections.filter(entry => !term || `${entry.label} ${entry.group}`.toLocaleLowerCase('tr-TR').includes(term));
    selected = Math.min(selected, Math.max(0, results.length - 1));
    list.innerHTML = results.length ? results.map((entry, index) => `<button type="button" class="adm-palette-item${index === selected ? ' is-selected' : ''}" data-section="${escHtml(entry.section)}" role="option" aria-selected="${index === selected}"><i class="${escHtml(entry.icon)}"></i><span>${escHtml(entry.label)}</span><small>${escHtml(entry.group)}</small></button>`).join('') : '<div class="adm-palette-empty">Sonuç yok</div>';
    return results;
  };
  let results = render();
  input.oninput = () => { selected = 0; results = render(); };
  input.onkeydown = event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); selected = Math.min(results.length - 1, selected + 1); results = render(); list.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' }); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); selected = Math.max(0, selected - 1); results = render(); list.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' }); }
    else if (event.key === 'Enter' && results[selected]) { event.preventDefault(); closeCommandPalette(); loadSection(results[selected].section); }
  };
  list.onclick = event => {
    const button = event.target.closest('[data-section]');
    if (!button) return;
    closeCommandPalette();
    loadSection(button.dataset.section);
  };
  palette.querySelector('[data-palette-close]').onclick = closeCommandPalette;
  palette.hidden = false;
  input.value = '';
  results = render();
  setTimeout(() => input.focus(), 20);
}

function closeCommandPalette() {
  const palette = $('#adm-palette');
  if (palette) palette.hidden = true;
}

function loadTopbarStats() {
  // Eskiden tüm kullanıcı ve konu listeleri burada indiriliyordu; artık yalnızca kimlik gösterilir.
  const name = adminProfile?.username || 'Yetkili';
  const role = adminProfile?.is_super_admin ? 'Ana admin' : 'Yetkili hesabı';
  const nameEl = $('#adm-me-name');
  const roleEl = $('#adm-me-role');
  const avatarEl = $('#adm-me-avatar');
  if (nameEl) nameEl.textContent = name;
  if (roleEl) roleEl.textContent = role;
  if (avatarEl) avatarEl.textContent = String(name).trim().charAt(0).toLocaleUpperCase('tr-TR') || 'A';
  const stats = $('#adm-topbar-stats');
  if (stats) {
    stats.innerHTML = '';
    const chip = document.createElement('span');
    chip.className = `adm-role-chip${adminProfile?.is_super_admin ? ' is-super' : ''}`;
    chip.innerHTML = `<i class="fas ${adminProfile?.is_super_admin ? 'fa-crown' : 'fa-user-shield'}"></i><span></span>`;
    chip.querySelector('span').textContent = role;
    stats.appendChild(chip);
  }
}

function loadSection(section, { history: historyMode = 'push' } = {}) {
  if (!ADMIN_SECTION_SLUGS.hasOwnProperty(section)) section = 'dashboard';
  currentSection = section;
  const targetUrl = adminSectionUrl(section);
  if (historyMode !== 'none' && location.pathname !== targetUrl) {
    if (historyMode === 'replace') history.replaceState({ section }, '', targetUrl);
    else history.pushState({ section }, '', targetUrl);
  } else if (historyMode === 'replace' && location.search) {
    history.replaceState({ section }, '', targetUrl);
  }
  $$('.adm-nav-item').forEach(item => {
    const active = item.dataset.section === section;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
  });
  const meta = sectionMeta(section);
  document.title = `${meta.label} · CigCig Yönetim`;
  const title = $('#adm-page-title');
  const group = $('#adm-crumb-group');
  if (title) title.textContent = meta.label;
  if (group) group.textContent = meta.group;
  window.__admCloseDrawer?.();
  const main = $('#admin-main');
  main.scrollTop = 0;
  window.scrollTo(0, 0);
  main.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
  const map = {
    dashboard: renderDashboard, users: renderUsers, 'quick-registration-logs': renderQuickRegistrationLogs, 'two-factor': renderTwoFactorUsers,
    journalists: renderJournalists, 'newspaper-settings': renderNewspaperSettings,
    'account-deletions': renderAccountDeletions,
    forums: renderForums, books: renderBooks, poems: renderPoems, videos: renderVideos, photos: renderAdminPhotos, stories: renderAdminStories, 'ad-submissions': renderAdSubmissions, 'video-ads': renderVideoAds, 'music-ads': renderMusicAds, 'reals-ads': renderRealsAds, groups: renderGroups, artists: renderArtists,
    levels: renderLevels, tags: renderTags, logs: renderLogs, 'route-logs': renderRouteLogs, firewall: renderFirewall,
    'admin-access': renderAdminAccess,
    'smart-algorithm': renderSmartAlgorithm,
    'feed-algorithm': renderFeedAlgorithm,
    'music-algorithm': renderMusicAlgorithm,
    'founder-page': renderFounderPage,
    'security-scan': renderSecurityScan,
    'admin-staff': renderAdminStaff,
    'cc-overview': renderCcOverview, 'cc-content': renderCcContent, 'cc-users': renderCcUsers,
    'cc-switches': renderCcSwitches, 'cc-uploads': renderCcUploads, 'cc-audit': renderCcAudit, 'authority-logs': renderAuthorityLogs,
    settings: renderSettings, messages: renderAdminMessages, 'message-reports': renderMessageReports,
    'user-reports': renderUserReports, 'child-safety': renderChildSafetySettings, warnings: renderWarnings,
    notifications: renderAdminNotifications,
    announcements: renderAnnouncements,
    'cigcig-messages': renderCigCigMessages,
    songs: renderAdminSongs, playlists: renderAdminPlaylists, 'artist-apps': renderArtistApps,
    'content-analytics': renderContentAnalytics,
    'shop': renderShop,
    'shop-orders': renderShopOrders,
    'shop-settings': renderShopSettings
    , badges: renderBadges
    , 'homepage-sections': renderHomepageSections
    , 'chat-appearance': renderChatAppearance
    , nsfw: renderNsfwProtection
  };
  // Bir bolum cokerse ekran bos kalmasin: hatayi oldugu gibi goster.
  // Eskiden hata sessizce yutuluyordu ve geriye siyah bir ekran kaliyordu.
  if (!isSectionAllowed(section)) {
    showSectionError(main, section, new Error('Bu bölüme yetkin yok.'));
    return;
  }
  if (!map[section]) {
    showSectionError(main, section, new Error('Bu bölüm için ekran bulunamadı.'));
    return;
  }
  try {
    const result = map[section](main);
    if (result && typeof result.catch === 'function') {
      result.catch(error => showSectionError(main, section, error));
    }
  } catch (error) {
    showSectionError(main, section, error);
  }
}

// Bolum cizilemediginde sebebini ekrana yazar.
function showSectionError(main, section, error) {
  console.error(`[panel] "${section}" bölümü açılamadı:`, error);
  const message = (error && error.message) || String(error || 'Bilinmeyen hata');
  const stack = (error && error.stack) ? String(error.stack).split('\n').slice(0, 4).join('\n') : '';
  main.innerHTML = `
    <div class="card" style="margin:24px;border:1px solid var(--red2)">
      <div class="card-body" style="padding:22px">
        <div style="font-size:16px;font-weight:800;margin-bottom:10px;color:var(--red2)">
          <i class="fas fa-triangle-exclamation"></i> Bu bölüm açılamadı
        </div>
        <div style="margin-bottom:12px;color:var(--text2)">Bölüm: <code>${escHtml(section)}</code></div>
        <div style="margin-bottom:14px;font-size:14px">${escHtml(message)}</div>
        ${stack ? `<pre style="white-space:pre-wrap;font-size:11.5px;color:var(--text3);background:var(--bg3);padding:12px;border-radius:8px;overflow:auto">${escHtml(stack)}</pre>` : ''}
        <button class="btn btn-outline btn-sm" onclick="loadSection('${escHtml(section)}', { history: 'none' })" style="margin-top:14px">
          <i class="fas fa-rotate"></i> Tekrar dene
        </button>
      </div>
    </div>`;
}

async function renderAccountDeletions(main) {
  let accounts = [];
  try {
    accounts = await adminApi('/account-deletions');
  } catch (error) {
    main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-user-clock"></i></div> Hesap Silme Talepleri</div></div><div class="card"><div class="card-body" style="color:var(--red2);padding:20px"><i class="fas fa-exclamation-circle"></i> ${escHtml(error.message)}</div></div>`;
    return;
  }

  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-user-clock"></i></div> Hesap Silme Talepleri <span style="font-size:13px;font-weight:400;color:var(--text2)">(${accounts.length})</span></div>
      <button class="btn btn-outline btn-sm" id="account-deletions-refresh"><i class="fas fa-rotate"></i> Yenile</button>
    </div>
    <div class="card">
      <div class="card-body" style="padding:12px 16px;color:var(--text2);font-size:12px;line-height:1.6">
        Bu liste, kullanıcıların 10 günlük bekleme süresi dolmadan verdiği silme taleplerini gösterir. İptal işlemi yalnızca ana admin tarafından yapılabilir.
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Kullanıcı</th><th>E-posta</th><th>Talep tarihi ve saati</th><th>Kalıcı silinme tarihi</th><th>Kalan süre</th><th>İşlem</th></tr></thead>
          <tbody id="account-deletions-tbody"></tbody>
        </table>
      </div>
    </div>`;

  const tbody = $('#account-deletions-tbody');
  if (!accounts.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text3);padding:36px"><i class="fas fa-user-check" style="font-size:24px;display:block;margin-bottom:10px"></i>Bekleyen hesap silme talebi yok</td></tr>';
  } else {
    tbody.innerHTML = accounts.map(account => {
      const days = Number(account.days_remaining);
      const expired = days <= 0;
      return `<tr>
        <td><div style="display:flex;align-items:center;gap:8px">
          ${account.avatar ? `<img src="${escHtml(account.avatar)}" style="width:30px;height:30px;border-radius:50%;object-fit:cover" alt="" />` : '<span style="width:30px;height:30px;border-radius:50%;background:var(--surface2);display:grid;place-items:center"><i class="fas fa-user"></i></span>'}
          <strong>${escHtml(account.username)}</strong>
        </div></td>
        <td style="font-size:12px;color:var(--text2)">${escHtml(account.email || '-')}</td>
        <td style="font-size:12px">${formatDate(account.delete_requested_at)}</td>
        <td style="font-size:12px;color:var(--text2)">${formatDate(account.delete_at)}</td>
        <td><span class="badge ${expired ? 'badge-red' : 'badge-green'}"><i class="fas fa-clock"></i> ${expired ? 'Süre doldu' : `${days} gün kaldı`}</span></td>
        <td><button class="btn btn-primary btn-xs cancel-account-delete" data-id="${account.id}" data-username="${escHtml(account.username)}"><i class="fas fa-rotate-left"></i> Silmeyi iptal et</button></td>
      </tr>`;
    }).join('');
  }

  $('#account-deletions-refresh')?.addEventListener('click', () => loadSection('account-deletions'));
  tbody?.addEventListener('click', async event => {
    const button = event.target.closest('.cancel-account-delete');
    if (!button) return;
    if (!await CigCigDialogs.confirm(`${button.dataset.username} kullanıcısının hesap silme talebi iptal edilsin mi?`)) return;
    button.disabled = true;
    try {
      await adminApi(`/account-deletions/${button.dataset.id}/cancel`, { method: 'POST' });
      toast('Hesap silme talebi iptal edildi');
      loadSection('account-deletions');
    } catch (error) {
      button.disabled = false;
      toast(error.message, 'error');
    }
  });
}

async function renderAdminStories(main) {
  let stories = [];
  try { stories = await adminApi('/stories'); } catch (error) { main.innerHTML = `<div class="form-error">${escHtml(error.message)}</div>`; return; }
  main.innerHTML = `<div class="adm-section-header"><div><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-circle-play"></i></div> Hikayeler <span style="font-size:13px;font-weight:400;color:var(--text2)">(${stories.length})</span></div><small style="display:block;margin-top:5px;color:var(--text2)">Süresiz hikâyeler süresi geçse de yayında kalır; kapatınca süresi dolmuşsa pasif olur.</small></div></div><div class="card"><div style="overflow:auto"><table class="adm-table"><thead><tr><th>Medya</th><th>Sahip</th><th>Durum</th><th>Süre</th><th>Görüntülenme</th><th>Beğeni</th><th>Tarih</th><th>İşlemler</th></tr></thead><tbody>${stories.map(story => {
    const id = story.public_id || story.id;
    const permanent = Number(story.is_permanent) === 1;
    const expired = new Date(story.expires_at) < new Date();
    const status = story.is_suspended
      ? '<span class="badge badge-red">Askıda</span>'
      : permanent
        ? '<span class="badge badge-green">Süresiz · Aktif</span>'
        : expired
          ? '<span class="badge">Süresi doldu</span>'
          : '<span class="badge badge-green">Aktif</span>';
    return `<tr>
      <td><a href="/hikaye/${escHtml(id)}" target="_blank"><img src="${escHtml(story.media_url)}" style="width:64px;height:82px;object-fit:contain;background:#000;border-radius:6px" /></a></td>
      <td>${story.avatar ? `<img src="${escHtml(story.avatar)}" style="width:28px;height:28px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:5px" />` : ''}${escHtml(story.username)}</td>
      <td>${status}</td>
      <td>${permanent ? 'Süresiz' : `${story.duration_hours} saat`}</td>
      <td>${story.total_views || 0} toplam / ${story.unique_viewers || 0} kişi</td>
      <td>${story.like_count || 0}</td>
      <td>${formatDate(story.created_at)}</td>
      <td><div style="display:flex;gap:5px;flex-wrap:wrap">
        <button class="btn btn-outline btn-xs story-admin-viewers" data-id="${escHtml(id)}">Görenler</button>
        <button class="btn btn-outline btn-xs story-admin-edit" data-id="${escHtml(id)}">Düzenle</button>
        <button class="btn ${permanent ? 'btn-primary' : 'btn-outline'} btn-xs story-admin-permanent" data-id="${escHtml(id)}" data-permanent="${permanent ? '1' : '0'}">${permanent ? 'Süreli yap' : 'Süresiz yap'}</button>
        <button class="btn ${story.is_suspended ? 'btn-primary' : 'btn-outline'} btn-xs story-admin-suspend" data-id="${escHtml(id)}" data-suspended="${story.is_suspended ? '1' : '0'}">${story.is_suspended ? 'Aktifleştir' : 'Askıya al'}</button>
        <button class="btn btn-danger btn-xs story-admin-delete" data-id="${escHtml(id)}">Sil</button>
      </div></td>
    </tr>`;
  }).join('')}</tbody></table></div></div>`;
  main.querySelectorAll('.story-admin-viewers').forEach(button => button.onclick = async () => {
    try {
      const viewers = await adminApi('/stories/' + button.dataset.id + '/viewers');
      showModal('Hikaye görüntüleyenleri', viewers.length
        ? `<div class="story-viewer-list">${viewers.map(viewer => `<div class="story-viewer-row">${viewer.avatar ? `<img src="${escHtml(viewer.avatar)}" class="avatar-sm" />` : '<div class="avatar-sm avatar-placeholder"><i class="fas fa-user"></i></div>'}<span><b>${viewer.username ? escHtml(viewer.username) : '<i class="fas fa-user-secret"></i> Misafir'}</b><small>${viewer.view_count} kez · ${formatDate(viewer.viewed_at)} · IP: ${escHtml(viewer.ip || 'Bilinmiyor')}</small></span></div>`).join('')}</div>`
        : '<div class="empty-state">Henüz görüntüleyen yok.</div>');
    } catch (error) { toast(error.message, 'error'); }
  });
  main.querySelectorAll('.story-admin-edit').forEach(button => button.onclick = async () => {
    const story = stories.find(item => String(item.public_id || item.id) === button.dataset.id);
    if (!story) return;
    showModal('Hikayeyi düzenle', `<div class="form-group"><label>Açıklama</label><textarea id="adm-story-caption">${escHtml(story.caption || '')}</textarea></div><div class="form-group"><label>Süre (saat)</label><input id="adm-story-duration" type="number" min="1" max="720" step="1" value="${Number(story.duration_hours) || 24}" /><small style="display:block;margin-top:5px;color:var(--text-muted)">1-720 saat arasında istediğin süreyi yazabilirsin.</small></div><button class="btn btn-primary" id="adm-story-save">Kaydet</button>`);
    $('#adm-story-save').onclick = async () => {
      const duration = Number($('#adm-story-duration').value);
      if (!Number.isInteger(duration) || duration < 1 || duration > 720) return toast('Süre 1-720 saat arasında tam sayı olmalı.', 'error');
      try {
        await adminApi('/stories/' + button.dataset.id, { method: 'PUT', body: JSON.stringify({ caption: $('#adm-story-caption').value, duration_hours: duration }) });
        hideModal();
        toast('Hikaye güncellendi');
        renderAdminStories(main);
      } catch (error) { toast(error.message, 'error'); }
    };
  });
  main.querySelectorAll('.story-admin-permanent').forEach(button => button.onclick = async () => {
    button.disabled = true;
    try {
      const permanent = button.dataset.permanent !== '1';
      await adminApi('/stories/' + button.dataset.id, { method: 'PUT', body: JSON.stringify({ is_permanent: permanent }) });
      toast(permanent ? 'Hikaye süresiz olarak etkinleştirildi' : 'Hikaye süresi dolmuşsa pasif hale geldi');
      renderAdminStories(main);
    } catch (error) {
      button.disabled = false;
      toast(error.message, 'error');
    }
  });
  main.querySelectorAll('.story-admin-suspend').forEach(button => button.onclick = async () => {
    try {
      await adminApi('/stories/' + button.dataset.id, { method: 'PUT', body: JSON.stringify({ is_suspended: button.dataset.suspended !== '1' }) });
      toast(button.dataset.suspended === '1' ? 'Hikaye aktifleştirildi' : 'Hikaye askıya alındı');
      renderAdminStories(main);
    } catch (error) { toast(error.message, 'error'); }
  });
  main.querySelectorAll('.story-admin-delete').forEach(button => button.onclick = async () => {
    if (!await CigCigDialogs.confirm('Hikaye ve ilişkili görüntülemeler silinsin mi?')) return;
    try {
      await adminApi('/stories/' + button.dataset.id, { method: 'DELETE' });
      toast('Hikaye silindi');
      renderAdminStories(main);
    } catch (error) { toast(error.message, 'error'); }
  });
}

// ===== HOMEPAGE SECTIONS =====
async function renderAdminPhotos(main) {
  const photos = await adminApi('/photos');
  main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title">Medya</div></div><div class="card"><table class="adm-table"><thead><tr><th>Fotoğraf</th><th>Sahip</th><th>Açıklama</th><th>Paylaşım zamanı</th><th>İşlem</th></tr></thead><tbody>${photos.map(p=>`<tr><td><img src="${escHtml(p.url)}" style="width:54px;height:54px;object-fit:cover;border-radius:6px"></td><td>${escHtml(p.username||'')}</td><td>${escHtml(p.caption||'')}</td><td>${formatDate(p.created_at)}</td><td><button class="btn btn-danger btn-xs photo-admin-delete" data-id="${p.id}">Sil</button></td></tr>`).join('')}</tbody></table></div>`;
  main.querySelectorAll('.photo-admin-delete').forEach(b=>b.onclick=async()=>{if(await CigCigDialogs.confirm('Fotoğraf silinsin mi?')){await adminApi('/photos/'+b.dataset.id,{method:'DELETE'});renderAdminPhotos(main);}});
}
async function renderAdSubmissions(main) {
  const ads = await adminApi('/ad-submissions');
  const typeLabels = { music: 'Müzik reklamı', photo: 'Fotoğraf reklamı', reals: 'Reals reklamı' };
  main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title">Reklam Havuzu</div></div><div class="card"><table class="adm-table"><thead><tr><th>Tür</th><th>Reklam</th><th>Gönderen</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>${ads.map(a=>`<tr><td>${escHtml(typeLabels[a.type] || a.type)}</td><td>${escHtml(a.title)}</td><td>${escHtml(a.username||'')}</td><td>${escHtml(a.status)}</td><td>${a.status==='pending'?`<button class="btn btn-primary btn-xs ad-approve" data-id="${a.id}">Onayla</button> <button class="btn btn-danger btn-xs ad-reject" data-id="${a.id}">Reddet</button>`:''}</td></tr>`).join('')}</tbody></table></div>`;
  main.querySelectorAll('.ad-approve').forEach(b=>b.onclick=async()=>{await adminApi('/ad-submissions/'+b.dataset.id+'/approve',{method:'POST'});renderAdSubmissions(main);});
  main.querySelectorAll('.ad-reject').forEach(b=>b.onclick=async()=>{await adminApi('/ad-submissions/'+b.dataset.id+'/reject',{method:'POST'});renderAdSubmissions(main);});
}
async function renderHomepageSections(main) {
  main.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
  let settings;
  try {
    settings = await adminApi('/settings');
  } catch (error) {
    main.innerHTML = `<div class="empty-state"><i class="fas fa-exclamation-circle"></i><p>${escHtml(error.message || 'Ana sayfa ayarları yüklenemedi.')}</p></div>`;
    return;
  }
  const current = window.normalizeHomepageSections ? window.normalizeHomepageSections(settings.homepage_sections) : (() => {
    let parsed = settings.homepage_sections;
    if (typeof parsed === 'string') {
      try { parsed = JSON.parse(parsed); } catch { parsed = [parsed]; }
    }
    if (!Array.isArray(parsed)) parsed = [parsed];
    parsed = parsed.map(s => typeof s === 'string' ? s.trim().toLowerCase() : '').filter(Boolean);
    return parsed.length ? parsed : ['konular'];
  })();
  const currentArr = Array.isArray(current) ? current : [current];
  const isDesktopSynced = settings.homepage_sections_desktop == null || settings.homepage_sections_desktop === '';
  const desktopCurrent = window.normalizeHomepageSections
    ? window.normalizeHomepageSections(settings.homepage_sections_desktop ?? currentArr)
    : currentArr;
  const desktopCurrentArr = Array.isArray(desktopCurrent) ? desktopCurrent : [desktopCurrent];
  const available = [
    { id: 'konular', label: 'Konular' },
    { id: 'kitaplar', label: 'Kitaplar' },
    { id: 'gruplar', label: 'Gruplar' },
    { id: 'muzikler', label: 'Müzikler' },
    { id: 'playlistler', label: 'Playlistler' },
    { id: 'magaza', label: 'Mağaza' },
    { id: 'reals', label: 'Reals' },
    { id: 'videolar', label: 'Videolar' },
    { id: 'fotograflar', label: 'Medya' }
  ];

  const renderSectionList = (listId, selectedSections) => `
    <div class="card" style="padding:12px">
      <div id="${listId}" style="display:grid;gap:10px">
        ${available.map(a => `
          <div class="hp-section-row" data-id="${a.id}" style="display:flex;align-items:center;gap:8px;padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--bg-card2)">
            <button type="button" class="btn btn-ghost btn-xs hp-move-up" title="Yukarı taşı"><i class="fas fa-chevron-up"></i></button>
            <button type="button" class="btn btn-ghost btn-xs hp-move-down" title="Aşağı taşı"><i class="fas fa-chevron-down"></i></button>
            <label class="checkbox-label" style="flex:1;display:flex;align-items:center;gap:10px;cursor:pointer;margin:0">
              <input type="checkbox" class="hp-section-checkbox" value="${a.id}" ${selectedSections.includes(a.id) ? 'checked' : ''} /> ${escHtml(a.label)}
            </label>
          </div>`).join('')}
      </div>
    </div>`;

  const interestsOn = String(settings.onboarding_interests_enabled ?? '1') !== '0';
  main.innerHTML = `
    <div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-th-large"></i></div> Ana Sayfa Bölümleri</div></div>
    <div class="card" style="padding:14px;margin-bottom:18px">
      <label class="checkbox-label" style="display:flex;align-items:flex-start;gap:12px;cursor:pointer;margin:0">
        <input type="checkbox" id="hp-interests-enabled" ${interestsOn ? 'checked' : ''} style="margin-top:3px" />
        <span>
          <strong>Kayıtta "neler ilgini çekiyor" adımı</strong>
          <small style="display:block;color:var(--text2);margin-top:3px">
            Açıkken yeni kayıt olanlara ilgi alanları sorulur; seçtikleri sıra (1, 2, 3, 4) kendi ana sayfalarının bölüm sırası olur ve Ayarlar → Ana Sayfa'dan değiştirebilirler.
            Kapatınca kayıtta sorulmaz ve daha önce seçim yapmış kullanıcılarda da uygulanmaz — herkes yukarıdaki varsayılan ana sayfayı görür (seçimleri silinmez).
          </small>
        </span>
      </label>
    </div>
    <div style="font-size:13px;color:var(--text-muted);margin-bottom:10px">Her ekran türü için bölümleri ayrı seçip yukarı/aşağı taşıma butonlarıyla sıralayın.</div>
    <div class="adm-section-header"><div class="adm-section-title">Telefon</div><button class="btn btn-primary" id="hp-save-mobile">Telefon ayarını kaydet</button></div>
    ${renderSectionList('hp-mobile-sections-list', currentArr)}
    <div class="adm-section-header" style="margin-top:24px">
      <div class="adm-section-title">Bilgisayar</div>
      <button class="btn btn-primary" id="hp-save-desktop">${isDesktopSynced ? 'Senkronizasyonu kaydet' : 'Bilgisayar ayarını kaydet'}</button>
    </div>
    <label class="checkbox-label" style="display:flex;align-items:center;gap:10px;margin:0 0 10px;cursor:pointer">
      <input type="checkbox" id="hp-desktop-sync" ${isDesktopSynced ? 'checked' : ''} />
      Telefon ana sayfasıyla senkronize et
    </label>
    <div id="hp-desktop-section-controls" style="${isDesktopSynced ? 'opacity:.55' : ''}">
      ${renderSectionList('hp-desktop-sections-list', desktopCurrentArr)}
    </div>
  `;

  document.getElementById('hp-interests-enabled')?.addEventListener('change', async event => {
    const input = event.currentTarget;
    const value = input.checked ? '1' : '0';
    input.disabled = true;
    try {
      await adminApi('/settings', { method: 'POST', body: JSON.stringify({ key: 'onboarding_interests_enabled', value }) });
      toast(input.checked ? 'Kayıtta ilgi alanı adımı açıldı' : 'Kayıtta ilgi alanı adımı kapatıldı; herkes varsayılan ana sayfayı görecek');
    } catch (error) {
      input.checked = !input.checked;
      toast(error.message, 'error');
    }
    input.disabled = false;
  });

  const saveSectionList = async (listId, settingKey) => {
    const list = document.getElementById(listId);
    if (!list) return;
    const selected = Array.from(list.querySelectorAll('.hp-section-row')).map(row => {
      const input = row.querySelector('input.hp-section-checkbox');
      return input && input.checked ? row.dataset.id : null;
    }).filter(Boolean);
    if (!selected.length) { toast('Bir bölüm seçin', 'error'); return; }
    try {
      await adminApi('/settings', { method:'POST', body:JSON.stringify({ key:settingKey, value: JSON.stringify(selected) }) });
      toast('Kaydedildi');
    } catch (e) { toast(e.message,'error'); }
  };

  ['hp-mobile-sections-list', 'hp-desktop-sections-list'].forEach(listId => {
    document.getElementById(listId)?.addEventListener('click', e => {
      const up = e.target.closest('.hp-move-up');
      const down = e.target.closest('.hp-move-down');
      if (!up && !down) return;
      const row = (up || down).closest('.hp-section-row');
      if (!row) return;
      if (up && row.previousElementSibling) row.parentElement.insertBefore(row, row.previousElementSibling);
      if (down && row.nextElementSibling) row.parentElement.insertBefore(row.nextElementSibling, row.nextElementSibling.nextElementSibling);
    });
  });
  $('#hp-save-mobile')?.addEventListener('click', () => saveSectionList('hp-mobile-sections-list', 'homepage_sections'));
  const desktopSync = document.getElementById('hp-desktop-sync');
  const desktopControls = document.getElementById('hp-desktop-section-controls');
  const updateDesktopControls = () => {
    desktopControls?.querySelectorAll('button, input').forEach(control => {
      control.disabled = desktopSync?.checked === true;
    });
    if (desktopControls) desktopControls.style.opacity = desktopSync?.checked ? '.55' : '';
    const saveButton = $('#hp-save-desktop');
    if (saveButton) saveButton.textContent = desktopSync?.checked ? 'Senkronizasyonu kaydet' : 'Bilgisayar ayarını kaydet';
  };
  desktopSync?.addEventListener('change', updateDesktopControls);
  updateDesktopControls();
  $('#hp-save-desktop')?.addEventListener('click', async () => {
    if (!desktopSync?.checked) {
      await saveSectionList('hp-desktop-sections-list', 'homepage_sections_desktop');
      return;
    }
    try {
      await adminApi('/settings', { method:'POST', body:JSON.stringify({ key:'homepage_sections_desktop', value:'' }) });
      toast('Bilgisayar ana sayfası telefon ayarıyla senkronize edildi');
    } catch (e) { toast(e.message,'error'); }
  });
}

// ===== DASHBOARD =====
async function renderDashboard(main) {
  main.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
  const [overviewResult, logsResult] = await Promise.allSettled([
    adminApi('/overview'),
    hasPermission('can_view_logs') || adminProfile?.is_super_admin ? adminApi('/logs?limit=8') : Promise.resolve([])
  ]);
  if (currentSection !== 'dashboard') return;
  const m = overviewResult.status === 'fulfilled' ? (overviewResult.value?.metrics || {}) : {};
  const logs = logsResult.status === 'fulfilled' && Array.isArray(logsResult.value) ? logsResult.value.slice(0, 8) : [];
  const fmt = value => value === null || value === undefined ? '—' : Number(value).toLocaleString('tr-TR');
  const hour = new Date().getHours();
  const greeting = hour < 6 ? 'İyi geceler' : hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
  const canOpen = section => isSectionVisible(section);
  const kpi = (icon, tone, label, value, sub, section) => `
    <${canOpen(section) ? `a href="${adminSectionUrl(section)}" data-go="${section}"` : 'div'} class="adm-kpi adm-tone-${tone}">
      <span class="adm-kpi-icon"><i class="fas ${icon}"></i></span>
      <span class="adm-kpi-body"><span class="adm-kpi-label">${label}</span><strong class="adm-kpi-value">${fmt(value)}</strong>${sub ? `<span class="adm-kpi-sub">${sub}</span>` : ''}</span>
    </${canOpen(section) ? 'a' : 'div'}>`;
  const pending = [
    ['user-reports', 'fa-shield-heart', 'Açık kullanıcı bildirimi', m.pending_user_reports, 'red'],
    ['ad-submissions', 'fa-inbox', 'Onay bekleyen reklam', m.pending_ad_submissions, 'amber'],
    ['artist-apps', 'fa-microphone', 'Bekleyen artist başvurusu', m.pending_artist_apps, 'violet'],
    ['account-deletions', 'fa-user-clock', 'Hesap silme talebi', m.pending_account_deletions, 'slate']
  ].filter(([section]) => canOpen(section));
  const totalPending = pending.reduce((sum, item) => sum + (Number(item[3]) || 0), 0);
  const quick = [
    ['users', 'fa-magnifying-glass', 'Kullanıcı bul'],
    ['announcements', 'fa-bullhorn', 'Duyuru yayınla'],
    ['notifications', 'fa-bell', 'Bildirim gönder'],
    ['videos', 'fa-clapperboard', 'Reals yönet'],
    ['settings', 'fa-gear', 'Site ayarları'],
    ['logs', 'fa-clock-rotate-left', 'İşlem logları']
  ].filter(([section]) => canOpen(section));

  main.innerHTML = `
    <section class="adm-hero">
      <div>
        <p class="adm-hero-eyebrow">${escHtml(new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }))}</p>
        <h1>${greeting}, ${escHtml(adminProfile?.username || 'yetkili')}</h1>
        <p class="adm-hero-sub">${totalPending ? `İlgilenmeni bekleyen <strong>${fmt(totalPending)}</strong> kayıt var.` : 'Bekleyen iş yok, her şey yolunda görünüyor.'}</p>
      </div>
      <div class="adm-hero-live"><span class="adm-live-dot"></span><span><strong>${fmt(m.online)}</strong> çevrimiçi</span></div>
    </section>

    <div class="adm-kpis">
      ${kpi('fa-users', 'blue', 'Toplam üye', m.users, m.users_24h !== null && m.users_24h !== undefined ? `+${fmt(m.users_24h)} son 24 saat · +${fmt(m.users_7d)} bu hafta` : '', 'users')}
      ${kpi('fa-clapperboard', 'pink', 'Reals', m.reals, `${fmt(m.videos)} uzun video`, 'videos')}
      ${kpi('fa-images', 'violet', 'Fotoğraf', m.photos, `${fmt(m.stories_active)} aktif hikâye`, 'photos')}
      ${kpi('fa-comments', 'green', 'Konu', m.forums, `${fmt(m.books)} kitap`, 'forums')}
      ${kpi('fa-music', 'amber', 'Müzik', m.songs, '', 'songs')}
      ${kpi('fa-people-group', 'cyan', 'Grup', m.groups, '', 'groups')}
      ${kpi('fa-paper-plane', 'slate', 'Mesaj (24 saat)', m.messages_24h, '', 'messages')}
      ${kpi('fa-ban', 'red', 'Yasaklı hesap', m.banned, `${fmt(m.admins)} yetkili`, 'users')}
    </div>

    <div class="adm-dash-grid">
      <section class="card adm-dash-card">
        <div class="card-header"><span><i class="fas fa-list-check"></i> Bekleyen işler</span>${totalPending ? `<span class="badge badge-red">${fmt(totalPending)}</span>` : ''}</div>
        <div class="card-body adm-pending-list">
          ${pending.length ? pending.map(([section, icon, label, value, tone]) => `
            <a class="adm-pending-row" href="${adminSectionUrl(section)}" data-go="${section}">
              <span class="adm-pending-icon adm-tone-${tone}"><i class="fas ${icon}"></i></span>
              <span class="adm-pending-label">${label}</span>
              <span class="adm-pending-count${Number(value) ? ' has-items' : ''}">${fmt(value)}</span>
              <i class="fas fa-chevron-right adm-pending-go"></i>
            </a>`).join('') : '<div class="adm-empty-mini">Bu hesap için bekleyen iş bölümü yok.</div>'}
        </div>
      </section>

      <section class="card adm-dash-card">
        <div class="card-header"><span><i class="fas fa-bolt"></i> Hızlı işlemler</span></div>
        <div class="card-body adm-quick-grid">
          ${quick.map(([section, icon, label]) => `<a class="adm-quick" href="${adminSectionUrl(section)}" data-go="${section}"><i class="fas ${icon}"></i><span>${label}</span></a>`).join('') || '<div class="adm-empty-mini">Hızlı işlem yok.</div>'}
        </div>
      </section>

      <section class="card adm-dash-card adm-dash-wide">
        <div class="card-header"><span><i class="fas fa-clock-rotate-left"></i> Son işlemler</span>${canOpen('logs') ? `<a class="btn btn-ghost btn-sm" href="${adminSectionUrl('logs')}" data-go="logs">Tümü <i class="fas fa-arrow-right"></i></a>` : ''}</div>
        <div class="card-body adm-activity">
          ${logs.length ? logs.map(log => `
            <div class="adm-activity-row">
              <span class="adm-activity-avatar">${escHtml(String(log.actor || '?').charAt(0).toLocaleUpperCase('tr-TR'))}</span>
              <span class="adm-activity-text"><strong>${escHtml(log.actor || 'Sistem')}</strong> <span>${escHtml(log.action || '')}</span>${log.target ? ` <em>${escHtml(log.target)}</em>` : ''}</span>
              <time title="${escHtml(formatDate(log.created_at))}">${escHtml(timeAgo(log.created_at))}</time>
            </div>`).join('') : '<div class="adm-empty-mini">Görüntülenecek işlem kaydı yok.</div>'}
        </div>
      </section>
    </div>`;

  main.querySelectorAll('[data-go]').forEach(link => link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    loadSection(link.dataset.go);
  }));
  // Sol menüde bekleyen iş rozetleri
  const badgeFor = { 'user-reports': m.pending_user_reports, 'ad-submissions': m.pending_ad_submissions, 'artist-apps': m.pending_artist_apps, 'account-deletions': m.pending_account_deletions };
  Object.entries(badgeFor).forEach(([section, value]) => {
    const badge = document.querySelector(`.adm-nav-item[data-section="${section}"] .adm-nav-badge`);
    if (!badge) return;
    const count = Number(value) || 0;
    badge.hidden = count === 0;
    badge.textContent = count > 99 ? '99+' : String(count);
  });
}

// ===== USERS =====
async function renderUsers(main) {
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-users"></i></div> Kullanıcılar</div>
    </div>
    <div class="invite-admin-tabs">
      <button type="button" class="invite-admin-tab active" id="admin-users-tab-users"><i class="fas fa-users"></i> Kullanıcılar</button>
      <button type="button" class="invite-admin-tab" id="admin-users-tab-invites"><i class="fas fa-ticket"></i> Davet Kodları</button>
    </div>
    <div id="admin-users-content"></div>`;
  const content = $('#admin-users-content');
  const usersTab = $('#admin-users-tab-users');
  const invitesTab = $('#admin-users-tab-invites');
  const selectTab = (tab, render) => {
    usersTab.classList.toggle('active', tab === usersTab);
    invitesTab.classList.toggle('active', tab === invitesTab);
    render(content);
  };
  usersTab.addEventListener('click', () => selectTab(usersTab, renderUserDirectory));
  invitesTab.addEventListener('click', () => selectTab(invitesTab, renderInviteCodes));
  await renderUserDirectory(content);
}

async function renderUserDirectory(main) {
  let users = [];
  try { users = await adminApi('/users'); } catch (e) {
    main.innerHTML = `<div class="card"><div class="card-body" style="color:var(--red2);padding:20px"><i class="fas fa-exclamation-circle"></i> ${escHtml(e.message)}</div></div>`;
    return;
  }
  main.innerHTML = `
    <div class="adm-section-header">
      <div style="font-size:12px;color:var(--text2)">${users.length} kullanıcı kayıtlı</div>
      <div class="adm-search"><i class="fas fa-search"></i><input type="text" id="user-search" placeholder="Kullanıcı, e-posta, IP ara..." style="min-width:240px" /></div>
    </div>
    <div class="card">
      <div class="table-wrap admin-users-table-wrap">
       <table class="admin-users-table">
          <thead><tr><th>ID</th><th>Kullanıcı</th><th>Rozetler</th><th>Kırmızı Tik</th><th>E-posta</th><th>2AD</th><th>Doğum tarihi</th><th>Seviye</th><th>İstatistik</th><th>IP</th><th>Kayıt</th><th>Durum</th><th>İşlem</th></tr></thead>
          <tbody id="users-tbody"></tbody>
        </table>
      </div>
    </div>`;
  renderUsersTable(users);
  $('#user-search').addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    renderUsersTable(users.filter(u => u.username.toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q) || (u.ip||'').includes(q)));
  });
}

async function renderJournalists(main) {
  main.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
  let users;
  let journalists;
  try {
    [users, journalists] = await Promise.all([adminApi('/users'), adminApi('/journalists')]);
  } catch (error) {
    main.innerHTML = `<div class="card"><div class="card-body" style="color:var(--red2)">${escHtml(error.message || 'Gazeteciler yüklenemedi.')}</div></div>`;
    return;
  }

  const journalistIds = new Set(journalists.map(item => String(item.user_id)));
  const candidates = users.filter(user => !journalistIds.has(String(user.id)) && !user.is_deleted);
  main.innerHTML = `
    <section class="journalist-admin-hero">
      <span class="journalist-admin-hero-icon"><i class="fas fa-newspaper"></i></span>
      <div><span class="journalist-admin-kicker">CIGCIG BASIN</span><h1>Gazeteci yönetimi</h1><p>Güvenilir gazetecileri belirleyin. Gazetecilik rozeti otomatik verilir ve görev sona erdiğinde kaldırılır.</p></div>
      <span class="journalist-admin-total"><strong>${journalists.length}</strong><small>aktif gazeteci</small></span>
    </section>
    <section class="journalist-admin-assign card">
      <div class="journalist-admin-section-heading"><span class="journalist-admin-section-icon"><i class="fas fa-user-plus"></i></span><div><h2>Yeni gazeteci ekle</h2><p>Kayıtlı kullanıcılardan birini gazeteci olarak yetkilendirin.</p></div></div>
      <div class="journalist-admin-picker">
        <div class="journalist-picker-main">
          <label class="journalist-picker-label" for="journalist-user-search">Gazeteci olacak kullanıcıyı bulun</label>
          <div class="journalist-picker-search">
            <i class="fas fa-search" aria-hidden="true"></i>
            <input id="journalist-user-search" type="search" placeholder="İsim veya @kullanıcı adı yazın..." autocomplete="off" />
            <button type="button" id="journalist-search-clear" aria-label="Aramayı temizle" title="Aramayı temizle"><i class="fas fa-times"></i></button>
          </div>
          <div class="journalist-picker-results-heading"><strong id="journalist-results-title">Son eklenen üyeler</strong><span id="journalist-results-count"></span></div>
          <div class="journalist-picker-results" id="journalist-user-results" role="listbox" aria-label="Kullanıcı arama sonuçları"></div>
        </div>
        <aside class="journalist-picker-confirm">
          <span class="journalist-picker-confirm-kicker"><i class="fas fa-shield-check"></i> YETKİLENDİRME</span>
          <div id="journalist-selected-user" class="journalist-picker-selected is-empty"><i class="fas fa-user-check"></i><span>Listeden bir kullanıcı seçin. Seçiminiz burada görünecek.</span></div>
          <button type="button" class="btn btn-primary" id="journalist-assign-btn" disabled><i class="fas fa-user-plus"></i> Gazeteci olarak ekle</button>
          <small class="journalist-picker-note">Gazeteci rozeti otomatik verilir ve yetki kaldırıldığında otomatik silinir.</small>
          <div id="journalist-admin-error" class="form-error" role="alert"></div>
        </aside>
      </div>
    </section>
    <section class="journalist-admin-list-section">
      <div class="journalist-admin-list-heading"><div><span class="journalist-admin-kicker">YAYIN EKİBİ</span><h2>Gazeteciler</h2></div><span>${journalists.length} kişi</span></div>
      <div class="journalist-admin-list" id="journalist-admin-list">
        ${journalists.length ? journalists.map(journalist => `
          <article class="journalist-admin-card">
            <span class="journalist-admin-avatar">${journalist.avatar && !journalist.avatar_removed ? `<img src="${escHtml(journalist.avatar)}" alt="" />` : '<i class="fas fa-user"></i>'}</span>
            <span class="journalist-admin-person"><strong>${escHtml(journalist.nickname || journalist.username)}</strong><small>@${escHtml(journalist.username)} · ${new Date(journalist.assigned_at).toLocaleDateString('tr-TR')} tarihinden beri</small></span>
            <span class="journalist-admin-active"><i class="fas fa-circle"></i> Aktif</span>
            <button type="button" class="btn btn-ghost btn-sm journalist-remove-btn" data-id="${escHtml(journalist.user_id)}" aria-label="${escHtml(journalist.username)} gazeteciliğini kaldır"><i class="fas fa-user-minus"></i><span>Kaldır</span></button>
          </article>`).join('') : '<div class="journalist-admin-empty"><i class="fas fa-newspaper"></i><strong>Henüz gazeteci yok</strong><span>İlk gazeteciyi yukarıdan ekleyebilirsiniz.</span></div>'}
      </div>
    </section>`;

  const search = $('#journalist-user-search');
  const results = $('#journalist-user-results');
  const resultTitle = $('#journalist-results-title');
  const resultCount = $('#journalist-results-count');
  const selectedUserCard = $('#journalist-selected-user');
  const assignButton = $('#journalist-assign-btn');
  let selectedUser = null;
  const renderCandidates = () => {
    const q = search.value.trim().toLocaleLowerCase('tr-TR');
    const matches = candidates.filter(user =>
      `${user.username || ''} ${user.nickname || ''}`.toLocaleLowerCase('tr-TR').includes(q)
    );
    const visibleUsers = matches.slice(0, 8);
    resultTitle.textContent = q ? 'Arama sonuçları' : 'Son eklenen üyeler';
    resultCount.textContent = matches.length > 8 ? `İlk 8 / ${matches.length}` : `${matches.length} kullanıcı`;
    results.innerHTML = visibleUsers.length ? visibleUsers.map(user => {
      const isSelected = selectedUser && String(selectedUser.id) === String(user.id);
      const hasAvatar = user.avatar && !user.avatar_removed;
      return `<button type="button" class="journalist-picker-result${isSelected ? ' is-selected' : ''}" role="option" aria-selected="${isSelected ? 'true' : 'false'}" data-user-id="${escHtml(user.id)}">
        <span class="journalist-picker-result-avatar">${hasAvatar ? `<img src="${escHtml(user.avatar)}" alt="" />` : '<i class="fas fa-user"></i>'}</span>
        <span class="journalist-picker-result-copy"><strong>${escHtml(user.nickname || user.username)}</strong><small>@${escHtml(user.username)}</small></span>
        <span class="journalist-picker-result-action">${isSelected ? '<i class="fas fa-check"></i> Seçildi' : '<i class="fas fa-plus"></i> Seç'}</span>
      </button>`;
    }).join('') : '<div class="journalist-picker-no-results"><i class="fas fa-user-slash"></i><strong>Kullanıcı bulunamadı</strong><span>Farklı bir isim veya kullanıcı adı deneyin.</span></div>';
    selectedUserCard.classList.toggle('is-empty', !selectedUser);
    selectedUserCard.innerHTML = selectedUser
      ? `<span class="journalist-picker-selected-avatar">${selectedUser.avatar && !selectedUser.avatar_removed ? `<img src="${escHtml(selectedUser.avatar)}" alt="" />` : '<i class="fas fa-user"></i>'}</span><span class="journalist-picker-selected-copy"><small>SEÇİLEN KULLANICI</small><strong>${escHtml(selectedUser.nickname || selectedUser.username)}</strong><span>@${escHtml(selectedUser.username)}</span></span><button type="button" class="journalist-picker-change" id="journalist-selection-clear">Değiştir</button>`
      : '<i class="fas fa-user-check"></i><span>Listeden bir kullanıcı seçin. Seçiminiz burada görünecek.</span>';
    assignButton.disabled = !selectedUser;
    results.querySelectorAll('[data-user-id]').forEach(button => {
      button.addEventListener('click', () => {
        selectedUser = candidates.find(user => String(user.id) === button.dataset.userId) || null;
        $('#journalist-admin-error').textContent = '';
        renderCandidates();
      });
    });
    $('#journalist-selection-clear')?.addEventListener('click', () => {
      selectedUser = null;
      renderCandidates();
      search.focus();
    });
  };
  renderCandidates();
  search.addEventListener('input', renderCandidates);
  $('#journalist-search-clear').addEventListener('click', () => {
    search.value = '';
    renderCandidates();
    search.focus();
  });
  assignButton.addEventListener('click', async event => {
    const userId = selectedUser?.id;
    const message = $('#journalist-admin-error');
    if (!userId) { message.textContent = 'Önce kullanıcı seçin.'; return; }
    event.currentTarget.disabled = true;
    message.textContent = '';
    try {
      await adminApi(`/journalists/${encodeURIComponent(userId)}`, { method: 'POST' });
      toast('Gazeteci başarıyla eklendi.');
      renderJournalists(main);
    } catch (error) {
      message.textContent = error.message || 'Gazeteci eklenemedi.';
      event.currentTarget.disabled = false;
    }
  });
  main.querySelectorAll('.journalist-remove-btn').forEach(button => {
    button.addEventListener('click', async () => {
      const journalist = journalists.find(item => String(item.user_id) === button.dataset.id);
      if (!journalist || !await CigCigDialogs.confirm(`@${journalist.username} kullanıcısının gazeteciliği kaldırılsın mı?`)) return;
      button.disabled = true;
      try {
        await adminApi(`/journalists/${encodeURIComponent(button.dataset.id)}`, { method: 'DELETE' });
        toast('Gazetecilik yetkisi kaldırıldı.');
        renderJournalists(main);
      } catch (error) {
        toast(error.message || 'Gazetecilik kaldırılamadı.', 'error');
        button.disabled = false;
      }
    });
  });
}

async function renderInviteCodes(content) {
  content.innerHTML = `
    <section class="invite-manager-hero">
      <div class="invite-manager-icon"><i class="fas fa-ticket"></i></div>
      <div><span class="invite-manager-kicker">KAYIT TAKİBİ</span><h2>Davet kodları</h2><p>Özel kod oluştur, kayıt bağlantısını paylaş ve kod üzerinden kayıt olan hesapları IP ve tarihle takip et. Aynı bağlantı farklı kişilerce kullanılabilir; her hesap yalnızca bir kez sayılır.</p></div>
      <span class="invite-manager-shield"><i class="fas fa-shield-halved"></i> Yalnızca yetkililer</span>
    </section>
    <section class="invite-create-card">
      <div class="invite-create-heading"><div><strong>Yeni davet bağlantısı</strong><span>Kendi kodunu belirle veya benzersiz bir kodu otomatik oluştur.</span></div></div>
      <div class="invite-create-controls">
        <label class="invite-code-input"><span>Kendi davet kodun</span><input id="invite-code-new" maxlength="32" autocomplete="off" placeholder="Örn. CIGCIG2026" /></label>
        <button type="button" class="btn btn-outline" id="invite-create-manual"><i class="fas fa-plus"></i> Bu kodu oluştur</button>
        <button type="button" class="btn btn-primary" id="invite-create-auto"><i class="fas fa-wand-magic-sparkles"></i> Otomatik oluştur</button>
      </div>
      <div id="invite-create-error" class="form-error"></div>
    </section>
    <div class="invite-list-heading"><div><h3>Oluşturulan davetler</h3><span id="invite-list-count">Yükleniyor…</span></div><button type="button" class="btn btn-ghost btn-sm" id="invite-refresh"><i class="fas fa-rotate"></i> Yenile</button></div>
    <div class="invite-code-list" id="invite-code-list"><div class="loading-center"><div class="spinner"></div></div></div>`;

  const list = $('#invite-code-list');
  const error = $('#invite-create-error');
  const renderList = async () => {
    list.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    try {
      const invites = await adminApi('/invite-codes');
      $('#invite-list-count').textContent = `${invites.length} davet bağlantısı`;
      list.innerHTML = invites.length ? invites.map(invite => `
        <article class="invite-code-card">
          <div class="invite-code-card-head">
            <div class="invite-code-mark"><i class="fas fa-ticket"></i></div>
            <div class="invite-code-identity"><strong>${escHtml(invite.code)}</strong><span>${formatDate(invite.created_at)} tarihinde oluşturuldu</span></div>
            <span class="invite-status ${Number(invite.is_active) ? 'is-active' : 'is-inactive'}"><i class="fas fa-circle"></i>${Number(invite.is_active) ? 'Aktif' : 'Pasif'}</span>
          </div>
          <div class="invite-code-link"><i class="fas fa-link"></i><a href="${escHtml(invite.link)}" target="_blank" rel="noopener noreferrer">${escHtml(invite.link)}</a><button type="button" class="btn btn-ghost btn-xs invite-copy-btn" data-link="${escHtml(invite.link)}" title="Bağlantıyı kopyala"><i class="fas fa-copy"></i></button></div>
          <div class="invite-code-card-footer">
            <button type="button" class="invite-registrations-btn" data-id="${invite.id}"><i class="fas fa-user-plus"></i><strong>${Number(invite.registration_count) || 0}</strong><span>kayıt olan hesap</span></button>
            <div class="invite-code-actions">
              <button type="button" class="btn btn-outline btn-xs invite-toggle-btn" data-id="${invite.id}" data-active="${Number(invite.is_active) ? 1 : 0}" title="${Number(invite.is_active) ? 'Bağlantıyı devre dışı bırak' : 'Bağlantıyı etkinleştir'}"><i class="fas ${Number(invite.is_active) ? 'fa-toggle-on' : 'fa-toggle-off'}"></i> ${Number(invite.is_active) ? 'Devre dışı bırak' : 'Etkinleştir'}</button>
              <button type="button" class="btn btn-outline btn-xs invite-edit-btn" data-id="${invite.id}" data-code="${escHtml(invite.code)}" data-active="${Number(invite.is_active) ? 1 : 0}" title="Düzenle"><i class="fas fa-pen"></i></button>
              <button type="button" class="btn btn-danger btn-xs invite-delete-btn" data-id="${invite.id}" title="Sil"><i class="fas fa-trash"></i></button>
            </div>
          </div>
        </article>`).join('') : '<div class="invite-empty"><i class="fas fa-ticket"></i><strong>Henüz davet bağlantısı yok</strong><span>Yukarıdan bir kod belirleyerek veya otomatik oluşturarak başlayabilirsin.</span></div>';
    } catch (requestError) {
      $('#invite-list-count').textContent = 'Davetler yüklenemedi';
      list.innerHTML = `<div class="invite-empty invite-empty-error"><i class="fas fa-triangle-exclamation"></i><strong>Davet bağlantıları alınamadı</strong><span>${escHtml(requestError.message)}</span></div>`;
    }
  };
  const createInvite = async code => {
    error.textContent = '';
    try {
      await adminApi('/invite-codes', { method: 'POST', body: JSON.stringify(code ? { code } : {}) });
      $('#invite-code-new').value = '';
      toast('Davet bağlantısı oluşturuldu');
      await renderList();
    } catch (requestError) { error.textContent = requestError.message; }
  };
  $('#invite-create-manual').addEventListener('click', () => {
    const code = $('#invite-code-new').value.trim();
    if (!code) { error.textContent = 'Önce kullanmak istediğin kodu yaz.'; return; }
    createInvite(code);
  });
  $('#invite-code-new').addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); $('#invite-create-manual').click(); }
  });
  $('#invite-create-auto').addEventListener('click', () => createInvite(''));
  $('#invite-refresh').addEventListener('click', renderList);
  list.addEventListener('click', async event => {
    const copy = event.target.closest('.invite-copy-btn');
    const registrations = event.target.closest('.invite-registrations-btn');
    const toggle = event.target.closest('.invite-toggle-btn');
    const edit = event.target.closest('.invite-edit-btn');
    const remove = event.target.closest('.invite-delete-btn');
    if (copy) {
      try {
        await navigator.clipboard.writeText(copy.dataset.link);
        toast('Davet bağlantısı kopyalandı');
      } catch (requestError) { toast('Bağlantı kopyalanamadı: ' + requestError.message, 'error'); }
    }
    if (registrations) await showInviteRegistrations(registrations.dataset.id);
    if (toggle) {
      toggle.disabled = true;
      try {
        await adminApi('/invite-codes/' + toggle.dataset.id, {
          method: 'PUT',
          body: JSON.stringify({ is_active: toggle.dataset.active !== '1' })
        });
        toast(toggle.dataset.active === '1' ? 'Davet bağlantısı devre dışı bırakıldı' : 'Davet bağlantısı etkinleştirildi');
        await renderList();
      } catch (requestError) { toggle.disabled = false; toast(requestError.message, 'error'); }
    }
    if (edit) showEditInviteModal(edit.dataset.id, edit.dataset.code, edit.dataset.active === '1', renderList);
    if (remove) {
      if (!await CigCigDialogs.confirm('Bu davet bağlantısı listeden kaldırılsın mı? Bağlantı devre dışı kalır ve kod tekrar kullanılamaz.')) return;
      remove.disabled = true;
      try {
        await adminApi('/invite-codes/' + remove.dataset.id, { method: 'DELETE' });
        toast('Davet bağlantısı silindi');
        await renderList();
      } catch (requestError) { remove.disabled = false; toast(requestError.message, 'error'); }
    }
  });
  await renderList();
}

async function showInviteRegistrations(inviteId) {
  showModal('Davetle kayıt olanlar', '<div class="loading-center"><div class="spinner"></div></div>');
  try {
    const registrations = await adminApi('/invite-codes/' + inviteId + '/registrations');
    $('#modal-body').innerHTML = registrations.length ? `
      <div class="invite-registration-summary"><i class="fas fa-user-check"></i><span>${registrations.length} başarılı kayıt</span></div>
      <div class="invite-registration-list">${registrations.map(registration => `
        <article class="invite-registration-row">
          <div class="invite-registration-user"><span class="invite-registration-avatar"><i class="fas fa-user"></i></span><div><strong>${escHtml(registration.username)}</strong><small>Hesap #${escHtml(registration.user_id)}</small></div></div>
          <div class="invite-registration-meta"><span><i class="fas fa-calendar"></i>${formatDate(registration.registered_at)}</span><span><i class="fas fa-location-dot"></i>${escHtml(registration.registration_ip || 'IP yok')}</span></div>
        </article>`).join('')}</div>` : '<div class="invite-empty"><i class="fas fa-user-slash"></i><strong>Henüz kayıt yok</strong><span>Bu bağlantıyla başarıyla kayıt olan hesaplar burada görünür.</span></div>';
  } catch (requestError) {
    $('#modal-body').innerHTML = `<div class="invite-empty invite-empty-error"><i class="fas fa-triangle-exclamation"></i><strong>Kayıtlar alınamadı</strong><span>${escHtml(requestError.message)}</span></div>`;
  }
}

function showEditInviteModal(id, code, active, onSaved) {
  showModal('Davet kodunu düzenle', `
    <div class="invite-edit-intro"><i class="fas fa-ticket"></i><span>Kodu değiştirdiğinde daha önce kopyalanmış eski bağlantılar çalışmayı bırakır.</span></div>
    <div class="form-group"><label>Davet kodu</label><input id="invite-edit-code" maxlength="32" value="${escHtml(code)}" autocomplete="off" /></div>
    <label class="checkbox-label"><input type="checkbox" id="invite-edit-active" ${active ? 'checked' : ''} /> Bağlantı aktif</label>
    <button type="button" class="btn btn-primary" id="invite-edit-save" style="width:100%;justify-content:center"><i class="fas fa-check"></i> Değişiklikleri kaydet</button>
    <div id="invite-edit-error" class="form-error"></div>`);
  $('#invite-edit-save').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await adminApi('/invite-codes/' + id, {
        method: 'PUT',
        body: JSON.stringify({ code: $('#invite-edit-code').value.trim(), is_active: $('#invite-edit-active').checked })
      });
      hideModal();
      toast('Davet kodu güncellendi');
      await onSaved();
    } catch (requestError) {
      $('#invite-edit-error').textContent = requestError.message;
      button.disabled = false;
    }
  });
}

function renderUsersTable(users) {
  const tbody = $('#users-tbody'); if (!tbody) return;
  if (!users.length) { tbody.innerHTML = '<tr><td colspan="13" style="text-align:center;color:var(--text3);padding:32px">Kullanıcı bulunamadı</td></tr>'; return; }
  const canBanUsers = adminProfile?.is_super_admin || hasPermission('can_ban_users');
  tbody.innerHTML = users.map(u => `<tr>
    <td style="color:var(--text3);font-size:11px">#${u.id}</td>
    <td>
      <div style="display:flex;align-items:center;gap:8px">
        ${u.avatar ? `<img src="${escHtml(u.avatar)}" style="width:28px;height:28px;border-radius:50%;object-fit:cover" />` : `<div style="width:28px;height:28px;border-radius:50%;background:var(--surface2);display:flex;align-items:center;justify-content:center;font-size:11px"><i class="fas fa-user"></i></div>`}
        <div>
          <div style="font-weight:600;font-size:13px">${escHtml(u.username)}</div>
          <div style="font-size:10px;color:var(--text3)">${u.is_admin ? '<span style="color:#7c87f5"><i class="fas fa-shield"></i> Admin</span>' : ''} ${u.is_vip ? '<span style="color:#facc15">VIP</span>' : ''} ${u.is_plus ? '<span style="color:#a855f7">Plus</span>' : ''} ${Number(u.is_red_verified) === 1 ? '<span style="color:#ef3340"><i class="fas fa-check-circle"></i> Kırmızı Tik</span>' : ''}</div>
        </div>
      </div>
    </td>
    <td><button class="btn btn-outline btn-xs user-badges-btn" data-id="${u.id}" title="Kullanıcının rozetlerini görüntüle"><i class="fas fa-award"></i> Rozetler${userBadgeList(u).length ? ` <span class="user-badges-count">${userBadgeList(u).length}</span>` : ''}</button></td>
    <td><button class="btn btn-outline btn-xs user-red-tick-btn" data-id="${u.id}" title="Kırmızı Tik yönetimi"><i class="fas fa-check-circle" style="color:#ef3340"></i> Kırmızı Tik</button></td>
    <td style="font-size:12px;color:var(--text2)">${escHtml(u.email || '—')}</td>
    <td><span class="badge ${u.two_factor_method && u.two_factor_method !== 'none' ? 'badge-green' : 'badge-gray'}"><i class="fas ${u.two_factor_method === 'email' ? 'fa-envelope' : u.two_factor_method === 'question' ? 'fa-circle-question' : 'fa-minus'}"></i> ${u.two_factor_method === 'email' ? 'E-posta' : u.two_factor_method === 'question' ? 'Soru' : 'Kapalı'}</span></td>
    <td style="font-size:11px;color:var(--text2)">${u.birth_date ? new Date(u.birth_date).toLocaleDateString('tr-TR') : '-'}</td>
    <td><span class="badge badge-gray">${u.level_id||1}</span></td>
    <td style="font-size:12px;color:var(--text2)">
      <span title="Forum"><i class="fas fa-comments" style="color:var(--red2)"></i> ${u.forum_count}</span>
      <span title="Kitap" style="margin:0 6px"><i class="fas fa-book" style="color:#4ade80"></i> ${u.book_count}</span>
      <span title="Yorum"><i class="fas fa-comment" style="color:#7c87f5"></i> ${u.comment_count}</span>
    </td>
    <td style="font-size:11px;color:var(--text3)">${escHtml(u.ip||'-')}</td>
    <td style="font-size:11px">${timeAgo(u.created_at)}</td>
    <td>${u.banned ? `<span class="badge badge-red"><i class="fas fa-ban"></i> ${u.ban_type === 'ultra' ? 'Ultra Banlı' : 'Banlı'}</span>` : '<span class="badge badge-green"><i class="fas fa-check"></i> Aktif</span>'}</td>
    <td>
      <div style="display:flex;gap:4px;flex-wrap:wrap">
        <button class="btn btn-outline btn-xs edit-user-btn" data-id="${u.id}" title="Düzenle"><i class="fas fa-edit"></i></button>
        ${adminProfile?.is_super_admin ? `<button class="btn btn-outline btn-xs user-2fa-btn" data-id="${u.id}" title="2AD yönetimi"><i class="fas fa-shield-halved"></i></button>` : ''}
        <button class="btn btn-blue btn-xs perm-user-btn" data-id="${u.id}" title="Yetkiler"><i class="fas fa-shield"></i></button>
        <button class="btn btn-ad-panel btn-xs ad-panel-user-btn" data-id="${u.id}" title="Reklam Paneli"><i class="fas fa-bullhorn"></i>${u.ad_panel_count ? ` <span>${u.ad_panel_count}</span>` : ''}</button>
        <button class="btn btn-outline btn-xs restrict-user-btn" data-id="${u.id}" title="Kısıtlama"><i class="fas fa-user-lock"></i></button>
        <button class="btn btn-outline btn-xs user-relations-btn" data-id="${u.id}" title="Engeller, hikâye gizledikleri ve yakın arkadaşlar"><i class="fas fa-user-group"></i></button>
        ${canBanUsers ? (u.banned
          ? `<button class="btn btn-green btn-xs unban-user-btn" data-id="${u.id}" title="Ban Kaldır"><i class="fas fa-unlock"></i></button>`
          : `<button class="btn btn-danger btn-xs ban-user-btn" data-id="${u.id}" title="Banla"><i class="fas fa-ban"></i></button>`) : ''}
        <button class="btn btn-danger btn-xs del-user-btn" data-id="${u.id}" title="Sil"><i class="fas fa-trash"></i></button>
      </div>
    </td>
  </tr>`).join('');

  tbody.onclick = async e => {
    const edit = e.target.closest('.edit-user-btn');
    const ban = e.target.closest('.ban-user-btn');
    const unban = e.target.closest('.unban-user-btn');
    const del = e.target.closest('.del-user-btn');
    const perm = e.target.closest('.perm-user-btn');
    const restrict = e.target.closest('.restrict-user-btn');
    const twoFactor = e.target.closest('.user-2fa-btn');
    const badges = e.target.closest('.user-badges-btn');
    const redTick = e.target.closest('.user-red-tick-btn');
    const adPanel = e.target.closest('.ad-panel-user-btn');
    const relations = e.target.closest('.user-relations-btn');
    if (edit) { const u = users.find(x => x.id == edit.dataset.id); if (u) showEditUserModal(u); }
    if (ban) showBanModal(ban.dataset.id);
    if (unban) { if (!await CigCigDialogs.confirm('Ban kaldırılsın mı?')) return; try { await adminApi('/user/'+unban.dataset.id+'/unban',{method:'POST'}); toast('Ban kaldırıldı'); loadSection('users'); } catch(e){toast(e.message,'error');} }
    if (del) { if (!await CigCigDialogs.confirm('Kullanıcı kalıcı silinsin mi?')) return; try { await adminApi('/user/'+del.dataset.id,{method:'DELETE'}); toast('Silindi'); loadSection('users'); } catch(e){toast(e.message,'error');} }
    if (perm) { const u = users.find(x => x.id == perm.dataset.id); if (u) showPermModal(u); }
    if (restrict) { const u = users.find(x => x.id == restrict.dataset.id); if (u) showRestrictionModal(u); }
    if (twoFactor) { const u = users.find(x => x.id == twoFactor.dataset.id); if (u) showAdminTwoFactorModal(u); }
    if (badges) { const u = users.find(x => x.id == badges.dataset.id); if (u) openUserBadgesModal(u); }
    if (redTick) { const u = users.find(x => x.id == redTick.dataset.id); if (u) openRedTickModal(u); }
    if (adPanel) { const u = users.find(x => x.id == adPanel.dataset.id); if (u) showAdminAdPanelModal(u); }
    if (relations) { const u = users.find(x => x.id == relations.dataset.id); if (u) openUserRelationsModal(u); }
  };
}

// Adminden kullanici iliskileri: engel listesi, hikaye gizledikleri ve
// yakin arkadaslar. Engel kaldirilabilir, diger iki listeye ekleme/cikarma
// yapilabilir, kisilerin profilleri yeni sekmede acilabilir.
const ADMIN_RELATION_TABS = [
  { key: 'blocks', kind: 'block', label: 'Engelledikleri', icon: 'user-slash', canAdd: false,
    empty: 'Bu kullanıcı kimseyi engellememiş.' },
  { key: 'blocked_by', kind: null, label: 'Onu engelleyenler', icon: 'ban', canAdd: false,
    empty: 'Bu kullanıcıyı kimse engellememiş.' },
  { key: 'story_hidden', kind: 'story-hidden', label: 'Hikâye gizledikleri', icon: 'eye-slash', canAdd: true,
    empty: 'Hikâyeleri kimseden gizlenmemiş.' },
  { key: 'close_friends', kind: 'close-friends', label: 'Yakın arkadaşlar', icon: 'star', canAdd: true,
    empty: 'Yakın arkadaş listesi boş.' }
];

function admRelationPersonHTML(person, tab) {
  const name = person.nickname || person.username;
  const extra = tab.key === 'blocks' && Number(person.fake_profile) === 1
    ? '<span class="badge badge-gray" title="Engellenen kişiye sahte profil gösteriliyor">Sahte profil</span>'
    : '';
  const deleted = Number(person.is_deleted) === 1
    ? '<span class="badge badge-red">Silinmiş hesap</span>' : '';
  return `<div class="adm-relation-row">
    ${person.avatar && Number(person.avatar_removed) !== 1
      ? `<img src="${escHtml(person.avatar)}" alt="" class="adm-relation-avatar" />`
      : '<span class="adm-relation-avatar is-placeholder"><i class="fas fa-user"></i></span>'}
    <span class="adm-relation-copy">
      <b>${escHtml(name)}</b>
      <small>@${escHtml(person.username)}${person.created_at ? ' · ' + new Date(person.created_at).toLocaleString('tr-TR') : ''}</small>
    </span>
    ${extra}${deleted}
    <a class="btn btn-outline btn-xs" href="/profil/${encodeURIComponent(person.username)}" target="_blank" rel="noopener noreferrer" title="Profili yeni sekmede aç"><i class="fas fa-arrow-up-right-from-square"></i></a>
    ${tab.kind ? `<button type="button" class="btn btn-danger btn-xs adm-relation-remove" data-kind="${tab.kind}" data-target="${person.id}" title="${tab.kind === 'block' ? 'Engeli kaldır' : 'Listeden çıkar'}"><i class="fas fa-${tab.kind === 'block' ? 'unlock' : 'xmark'}"></i></button>` : ''}
  </div>`;
}

async function openUserRelationsModal(user) {
  let data;
  try { data = await adminApi(`/users/${user.id}/relations`); }
  catch (error) { toast(error.message, 'error'); return; }

  let activeKey = 'blocks';
  const render = () => {
    const tab = ADMIN_RELATION_TABS.find(item => item.key === activeKey);
    const list = Array.isArray(data[activeKey]) ? data[activeKey] : [];
    showModal(`@${escHtml(user.username)} · İlişkiler`, `
      <div class="adm-relation-tabs">
        ${ADMIN_RELATION_TABS.map(item => `<button type="button" class="adm-relation-tab${item.key === activeKey ? ' is-active' : ''}" data-rel-tab="${item.key}">
          <i class="fas fa-${item.icon}"></i> ${item.label}
          <span>${(data[item.key] || []).length}</span>
        </button>`).join('')}
      </div>
      ${tab.canAdd ? `<div class="adm-relation-add">
        <input type="text" id="adm-relation-username" placeholder="Eklenecek kullanıcı adı" maxlength="40" autocomplete="off" />
        <button type="button" class="btn btn-primary btn-sm" id="adm-relation-add-btn"><i class="fas fa-plus"></i> Ekle</button>
      </div>` : ''}
      <div class="adm-relation-list">
        ${list.length ? list.map(person => admRelationPersonHTML(person, tab)).join('')
          : `<p class="adm-relation-empty">${tab.empty}</p>`}
      </div>`);

    document.querySelectorAll('[data-rel-tab]').forEach(button => {
      button.addEventListener('click', () => { activeKey = button.dataset.relTab; render(); });
    });

    const refresh = async () => {
      try { data = await adminApi(`/users/${user.id}/relations`); render(); }
      catch (error) { toast(error.message, 'error'); }
    };

    document.getElementById('adm-relation-add-btn')?.addEventListener('click', async () => {
      const input = document.getElementById('adm-relation-username');
      const username = String(input?.value || '').trim();
      if (!username) { toast('Kullanıcı adı gerekli', 'error'); return; }
      try {
        await adminApi(`/users/${user.id}/relations/${tab.kind}`, {
          method: 'POST', body: JSON.stringify({ username })
        });
        toast('Listeye eklendi');
        await refresh();
      } catch (error) { toast(error.message, 'error'); }
    });

    document.querySelectorAll('.adm-relation-remove').forEach(button => {
      button.addEventListener('click', async () => {
        const isBlock = button.dataset.kind === 'block';
        if (!await CigCigDialogs.confirm(isBlock
          ? 'Bu engel kaldırılsın mı? Kullanıcılar birbirini yeniden görebilecek.'
          : 'Bu kişi listeden çıkarılsın mı?')) return;
        try {
          await adminApi(`/users/${user.id}/relations/${button.dataset.kind}/${button.dataset.target}`, { method: 'DELETE' });
          toast(isBlock ? 'Engel kaldırıldı' : 'Listeden çıkarıldı');
          await refresh();
        } catch (error) { toast(error.message, 'error'); }
      });
    });
  };
  render();
}

async function openRedTickModal(user) {
  let history = [];
  try {
    history = await adminApi(`/users/${user.id}/red-tick/history`);
  } catch (error) {
    toast(error.message, 'error');
    return;
  }
  const render = () => {
    const active = Number(user.is_red_verified) === 1;
    showModal(`Kırmızı Tik · ${user.username}`, `
      <div class="form-group">
        <p>${active
          ? `Aktif · Verilme tarihi: ${user.red_verified_at ? new Date(user.red_verified_at).toLocaleString('tr-TR') : 'bilinmiyor'}`
          : 'Bu kullanıcının aktif Kırmızı Tik rozeti yok.'}</p>
        <button class="btn ${active ? 'btn-danger' : 'btn-primary'}" id="red-tick-toggle">
          <i class="fas ${active ? 'fa-rotate-left' : 'fa-check-circle'}"></i>
          ${active ? 'Kırmızı Tik’i geri al' : 'Kırmızı Tik ver'}
        </button>
      </div>
      <div class="form-group">
        <label>Atanma ve geri alma geçmişi</label>
        <div class="user-red-tick-history">
          ${history.length ? history.map(event => `<div><span>${event.action === 'granted' ? 'Tik verildi' : 'Tik geri alındı'}</span><small>${new Date(event.created_at).toLocaleString('tr-TR')} · ${escHtml(event.performed_by || 'admin')}</small></div>`).join('') : '<small>Henüz geçmiş kaydı yok.</small>'}
        </div>
      </div>
    `);
    $('#red-tick-toggle')?.addEventListener('click', async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const result = await adminApi(`/users/${user.id}/red-tick`, {
          method: 'PUT',
          body: JSON.stringify({ enabled: !active })
        });
        user.is_red_verified = result.is_red_verified;
        user.red_verified_at = result.red_verified_at;
        history = await adminApi(`/users/${user.id}/red-tick/history`);
        render();
        toast(active ? 'Kırmızı Tik geri alındı.' : 'Kırmızı Tik verildi.');
        loadSection('users');
      } catch (error) {
        button.disabled = false;
        toast(error.message, 'error');
      }
    });
  };
  render();
}

async function showAdminTwoFactorModal(user) {
  let config = user;
  try { config = await adminApi('/user/' + user.id + '/2fa'); } catch (e) { toast(e.message, 'error'); return; }
  showModal('2AD Yönetimi — ' + config.username, `<div class="form-group"><label>Yöntem</label><select id="adm-2fa-method"><option value="none" ${config.two_factor_method === 'none' ? 'selected' : ''}>Kapalı</option><option value="email" ${config.two_factor_method === 'email' ? 'selected' : ''}>E-posta kodu</option><option value="question" ${config.two_factor_method === 'question' ? 'selected' : ''}>Güvenlik sorusu</option></select></div><div id="adm-2fa-question-fields" style="display:${config.two_factor_method === 'question' ? 'block' : 'none'}"><div class="form-group"><label>Soru</label><select id="adm-2fa-question"><option value="En sevdiğin yemek nedir?" ${config.two_factor_question === 'En sevdiğin yemek nedir?' ? 'selected' : ''}>En sevdiğin yemek nedir?</option><option value="En sevdiğin isim nedir?" ${config.two_factor_question === 'En sevdiğin isim nedir?' ? 'selected' : ''}>En sevdiğin isim nedir?</option><option value="En sevdiğin eşya nedir?" ${config.two_factor_question === 'En sevdiğin eşya nedir?' ? 'selected' : ''}>En sevdiğin eşya nedir?</option></select></div><div class="form-group"><label>Yeni cevap</label><input id="adm-2fa-answer" type="text" autocomplete="off" placeholder="Yeni cevap zorunlu" /></div></div><div class="form-hint" style="margin-bottom:12px">Kayıtlı güvenlik cevabı görüntülenemez.</div><button class="btn btn-primary" id="adm-2fa-save" style="width:100%">Kaydet</button><div id="adm-2fa-error" class="form-error mt-4"></div>`);
  $('#adm-2fa-method').addEventListener('change', () => { $('#adm-2fa-question-fields').style.display = $('#adm-2fa-method').value === 'question' ? 'block' : 'none'; });
  $('#adm-2fa-save').addEventListener('click', async () => {
    try { await adminApi('/user/' + user.id + '/2fa', { method:'PUT', body:JSON.stringify({ method:$('#adm-2fa-method').value, question:$('#adm-2fa-question')?.value, answer:$('#adm-2fa-answer')?.value }) }); toast('Kullanıcının 2AD ayarı güncellendi'); hideModal(); loadSection('users'); } catch (e) { $('#adm-2fa-error').textContent = e.message; }
  });
}

async function renderTwoFactorUsers(main) {
  let users = [];
  try { users = await adminApi('/users'); } catch (e) { main.innerHTML = `<div class="card"><div class="card-body" style="color:var(--red2)">${escHtml(e.message)}</div></div>`; return; }
  main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-shield-halved"></i></div> 2AD Yönetimi <span style="font-size:13px;font-weight:400;color:var(--text2)">(${users.length} kullanıcı)</span></div><div class="adm-search"><i class="fas fa-search"></i><input id="2fa-user-search" placeholder="Kullanıcı veya e-posta ara..." style="min-width:240px" /></div></div><div class="card"><div class="table-wrap"><table><thead><tr><th>Kullanıcı</th><th>E-posta</th><th>Yöntem</th><th>Güvenlik sorusu</th><th>İşlem</th></tr></thead><tbody id="2fa-users-tbody"></tbody></table></div></div>`;
  const render = list => { $('#2fa-users-tbody').innerHTML = list.length ? list.map(user => `<tr><td><strong>${escHtml(user.username)}</strong></td><td style="color:var(--text2)">${escHtml(user.email || '—')}</td><td>${user.two_factor_method === 'email' ? '<span class="badge badge-green"><i class="fas fa-envelope"></i> E-posta</span>' : user.two_factor_method === 'question' ? '<span class="badge badge-green"><i class="fas fa-circle-question"></i> Soru</span>' : '<span class="badge badge-gray"><i class="fas fa-minus"></i> Kapalı</span>'}</td><td style="color:var(--text2)">${user.two_factor_method === 'question' ? escHtml(user.two_factor_question || '-') : '-'}</td><td><button class="btn btn-outline btn-xs admin-2fa-edit" data-id="${user.id}"><i class="fas fa-pen"></i> Düzenle</button></td></tr>`).join('') : '<tr><td colspan="5" style="text-align:center;padding:28px;color:var(--text3)">Kullanıcı bulunamadı</td></tr>'; };
  render(users);
  $('#2fa-user-search').addEventListener('input', event => { const q = event.target.value.toLowerCase(); render(users.filter(user => user.username.toLowerCase().includes(q) || (user.email || '').toLowerCase().includes(q))); });
  $('#2fa-users-tbody').addEventListener('click', event => { const button = event.target.closest('.admin-2fa-edit'); const user = users.find(item => item.id == button?.dataset.id); if (user) showAdminTwoFactorModal(user); });
}

async function showRestrictionModal(user) {
  showModal('Kısıtlama Uygula — ' + user.username, `
    <div class="form-group"><label for="restriction-type">Kısıtlama türü</label><select id="restriction-type"><option value="photo">Fotoğraf</option><option value="story">Hikaye</option><option value="reals">Reals</option><option value="music">Müzik</option><option value="comment">Yorum</option><option value="forum">Forum</option><option value="message">Mesaj</option><option value="group">Grup</option></select></div>
    <div class="form-group">
      <label for="restriction-duration-choice">Süre</label>
      <select id="restriction-duration-choice">
        <option value="1 saat">1 saat</option><option value="6 saat">6 saat</option><option value="1 gün" selected>1 gün</option>
        <option value="3 gün">3 gün</option><option value="7 gün">7 gün</option><option value="30 gün">30 gün</option>
        <option value="custom">Özel süre</option><option value="süresiz">Süresiz</option>
      </select>
    </div>
    <div class="form-row" id="restriction-custom-duration" hidden>
      <div class="form-group"><label for="restriction-duration-value">Süre miktarı</label><input id="restriction-duration-value" type="number" min="1" step="1" inputmode="numeric" placeholder="Örn. 2" /></div>
      <div class="form-group"><label for="restriction-duration-unit">Birim</label><select id="restriction-duration-unit"><option value="dakika">Dakika</option><option value="saat">Saat</option><option value="gün">Gün</option><option value="hafta">Hafta</option></select></div>
    </div>
    <div class="form-group"><label for="restriction-reason">Neden <b style="color:var(--red2)">*</b></label><textarea id="restriction-reason" rows="4" placeholder="Kısıtlama nedenini yazın"></textarea></div>
    <button class="btn btn-primary" id="restriction-save" style="width:100%;justify-content:center"><i class="fas fa-shield-halved"></i> Kısıtlamayı Uygula</button><div id="restriction-error" class="form-error mt-4"></div><div id="restriction-history" style="margin-top:18px"></div>`);
  const durationChoice = $('#restriction-duration-choice');
  const customDuration = $('#restriction-custom-duration');
  durationChoice.addEventListener('change', () => { customDuration.hidden = durationChoice.value !== 'custom'; });
  try {
    const history = await adminApi('/user/' + user.id + '/restrictions');
    $('#restriction-history').innerHTML = history.length ? '<div style="font-size:11px;color:var(--text3);margin-bottom:7px">Kısıtlama geçmişi</div>' + history.slice(0,5).map(item => `<div style="padding:8px 0;border-top:1px solid var(--border);font-size:11px"><b>${escHtml(item.restriction_type)}</b> · ${escHtml(item.reason)}<br><span style="color:var(--text3)">${item.expires_at ? formatDate(item.expires_at) : 'Süresiz'} · ${item.revoked_at ? 'Kaldırıldı' : 'Aktif'}</span></div>`).join('') : '';
  } catch {}
  $('#restriction-save').addEventListener('click', async () => {
    const error = $('#restriction-error');
    const duration = durationChoice.value === 'custom'
      ? `${$('#restriction-duration-value').value} ${$('#restriction-duration-unit').value}`
      : durationChoice.value;
    if (durationChoice.value === 'custom' && (!Number.isInteger(Number($('#restriction-duration-value').value)) || Number($('#restriction-duration-value').value) < 1)) {
      error.textContent = 'Özel süre için 1 veya daha büyük tam sayı girin.';
      return;
    }
    try { await adminApi('/user/' + user.id + '/restrictions', { method:'POST', body:JSON.stringify({ restriction_type:$('#restriction-type').value, duration, reason:$('#restriction-reason').value.trim() }) }); toast('Kısıtlama uygulandı'); hideModal(); loadSection('users'); } catch (e) { error.textContent = e.message; }
  });
}

function showEditUserModal(user) {
  showModal('Kullanıcı Düzenle — ' + user.username, `
    <div class="form-row">
      <div class="form-group"><label>Kullanıcı Adı</label><input id="eu-username" value="${escHtml(user.username)}" /></div>
      <div class="form-group"><label>E-posta</label><input id="eu-email" type="email" value="${escHtml(user.email || '')}" /></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Yeni Şifre (boş=değişme)</label><input id="eu-pw" type="password" placeholder="••••••" /></div>
      <div class="form-group"><label>Seviye ID</label><input id="eu-level" type="number" value="${user.level_id||1}" /></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Ünvan</label><input id="eu-title" value="${escHtml(user.title||'')}" placeholder="Örn: Yazılımcı" /></div>
      <div class="form-group"><label>İsim Rengi</label><input id="eu-color" type="color" value="${user.name_color||'#f5f5f5'}" style="height:38px;cursor:pointer" /></div>
    </div>
    <div class="user-badges-readonly">
      <div class="user-badges-readonly-head"><label style="margin:0">Kullanıcının rozetleri</label><span>Rozet ataması Rozetler bölümünden yapılır.</span></div>
      ${userBadgesMarkup(user, 'Henüz atanmış rozet yok')}
    </div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px">
      <label class="checkbox-label"><input type="checkbox" id="eu-vip" ${user.is_vip?'checked':''} /> VIP</label>
      <label class="checkbox-label"><input type="checkbox" id="eu-plus" ${user.is_plus?'checked':''} /> Plus</label>
      <label class="checkbox-label"><input type="checkbox" id="eu-admin" ${user.is_admin?'checked':''} /> <i class="fas fa-shield" style="color:#7c87f5"></i> Admin Yetkilisi</label>
    </div>
    <button class="btn btn-primary" id="eu-submit" style="width:100%;justify-content:center">Kaydet</button>
    <div id="eu-error" class="form-error mt-4"></div>
  `);
  $('#eu-submit').addEventListener('click', async () => {
    const wasAdmin = !!user.is_admin, isAdmin = $('#eu-admin').checked;
    const body = { username: $('#eu-username').value.trim(), email: $('#eu-email').value.trim(),
      is_vip: $('#eu-vip').checked, is_plus: $('#eu-plus').checked,
      name_color: $('#eu-color').value, level_id: parseInt($('#eu-level').value)||1,
      title: $('#eu-title').value.trim() };
    const pw = $('#eu-pw').value; if (pw) body.password = pw;
    try {
      await adminApi('/user/'+user.id, {method:'PUT', body:JSON.stringify(body)});
      if (isAdmin !== wasAdmin) await adminApi('/user/'+user.id+'/set-admin', {method:'POST', body:JSON.stringify({is_admin:isAdmin})});
      toast('Kullanıcı güncellendi'); hideModal(); loadSection('users');
    } catch (e) { $('#eu-error').textContent = e.message; }
  });
}

function showBanModal(userId) {
  const isSuperAdmin = adminProfile?.is_super_admin;
  showModal('Kullanıcıyı Banla', `
    <div class="form-group"><label>Ban Türü</label>
      <select id="ban-type">
        <option value="soft">Soft Ban (hesap kilitli)</option>
        <option value="ip">IP Ban (IP engeli)</option>
        <option value="ultra" ${isSuperAdmin ? '' : 'disabled'}>Ultra Ban (kalıcı ağ ve tarayıcı engeli)${isSuperAdmin ? '' : ' — ana admin gerekli'}</option>
      </select>
    </div>
    ${isSuperAdmin ? `<div id="ultra-ban-warning" style="display:none;margin:12px 0;padding:12px;border:1px solid rgba(239,68,68,.45);border-radius:10px;background:rgba(239,68,68,.08);font-size:12px;line-height:1.55">
      <strong style="display:block;margin-bottom:5px;color:#ef4444">Kalıcı engel uyarısı</strong>
      Bu işlem kullanıcının daha önce kullandığı tarayıcı parmak izlerini ve IPv4 /24 veya IPv6 /64 ağlarını engeller. Aynı ağı kullanan başka kişiler de etkilenebilir. Ban kaldırılana kadar bu sinyallerden siteye erişilemez.
      <label class="checkbox-label" style="margin-top:10px"><input type="checkbox" id="ultra-ban-confirm" /> Etki alanını anladım ve Ultra Ban uygulamak istiyorum.</label>
    </div>` : ''}
    <button class="btn btn-primary" id="ban-submit" style="width:100%;justify-content:center"><i class="fas fa-ban"></i> Banla</button>
    <div id="ban-error" class="form-error mt-4"></div>
  `);
  $('#ban-type').addEventListener('change', event => {
    const warning = $('#ultra-ban-warning');
    if (warning) warning.style.display = event.target.value === 'ultra' ? 'block' : 'none';
  });
  $('#ban-submit').addEventListener('click', async () => {
    const banType = $('#ban-type').value;
    if (banType === 'ultra' && !$('#ultra-ban-confirm')?.checked) {
      $('#ban-error').textContent = 'Ultra Ban için uyarıyı okuyup onaylamalısınız.';
      return;
    }
    try { await adminApi('/user/'+userId+'/ban',{method:'POST',body:JSON.stringify({ban_type:banType})}); toast(banType === 'ultra' ? 'Ultra Ban uygulandı' : 'Banlandı'); hideModal(); loadSection('users'); }
    catch (e) { $('#ban-error').textContent = e.message; }
  });
}

async function showAdminAdPanelModal(user) {
  let panels = [];
  try { panels = await adminApi('/user/' + user.id + '/ad-panels'); } catch (e) {
    showModal(`Reklam Paneli · ${user.username}`, `<div class="form-error">${escHtml(e.message)}</div>`);
    return;
  }

  showModal(`Reklam Paneli · ${user.username}`, `
    <div class="admin-ad-panel-modal">
      <div class="admin-ad-panel-intro">
        <div class="admin-ad-panel-intro-icon"><i class="fas fa-bullhorn"></i></div>
        <div><strong>Bu kullanıcıya panel bağla</strong><span>Reklam ID'sini veya 6 haneli panel kodunu gir. Atanan reklam kullanıcının profilinde görünür.</span></div>
      </div>
      <div class="admin-ad-panel-form">
        <div class="form-group" style="flex:1">
          <label>Reklam ID / panel kodu</label>
          <input id="admin-ad-panel-identifier" inputmode="numeric" maxlength="18" placeholder="Örn. 42 veya 123456" />
        </div>
        <div class="form-group" style="width:150px">
          <label>Reklam türü</label>
          <select id="admin-ad-panel-type">
            <option value="">Otomatik bul</option>
            <option value="music">Müzik</option>
            <option value="reals">Reals</option>
          </select>
        </div>
        <button class="btn btn-ad-panel" id="admin-ad-panel-add"><i class="fas fa-link"></i> Panel ata</button>
      </div>
      <div id="admin-ad-panel-error" class="form-error"></div>
      <div class="admin-ad-panel-list" id="admin-ad-panel-list"></div>
    </div>
  `);

  const list = $('#admin-ad-panel-list');
  const error = $('#admin-ad-panel-error');
  const render = () => {
    list.innerHTML = panels.length ? panels.map(panel => `
      <div class="admin-assigned-ad-panel">
        <div class="admin-assigned-ad-panel-icon"><i class="fas ${panel.ad_type === 'reals' ? 'fa-circle-play' : 'fa-music'}"></i></div>
        <div class="admin-assigned-ad-panel-copy">
          <strong>${escHtml(panel.title || 'İsimsiz reklam')}</strong>
          <span>${panel.ad_type === 'reals' ? 'Reals reklamı' : 'Müzik reklamı'} · Reklam ID <b>#${escHtml(panel.ad_id)}</b> · Panel kodu <b>${escHtml(panel.portal_code)}</b></span>
        </div>
        <button class="btn btn-danger btn-xs admin-ad-panel-remove" data-assignment-id="${panel.assignment_id}" title="Panel atamasını kaldır"><i class="fas fa-unlink"></i></button>
      </div>
    `).join('') : '<div class="admin-ad-panel-empty"><i class="fas fa-link-slash"></i><span>Bu kullanıcıya henüz reklam paneli atanmadı.</span></div>';
  };
  render();

  $('#admin-ad-panel-add').addEventListener('click', async () => {
    const identifier = $('#admin-ad-panel-identifier').value.trim();
    if (!identifier) { error.textContent = 'Reklam ID veya panel kodu girin.'; return; }
    const button = $('#admin-ad-panel-add');
    button.disabled = true; error.textContent = '';
    try {
      const panel = await adminApi('/user/' + user.id + '/ad-panels', {
        method: 'POST',
        body: JSON.stringify({ identifier, ad_type: $('#admin-ad-panel-type').value })
      });
      panels = [panel, ...panels.filter(item => String(item.assignment_id) !== String(panel.assignment_id))];
      $('#admin-ad-panel-identifier').value = '';
      render();
      toast('Reklam paneli kullanıcıya atandı');
    } catch (e) {
      error.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  });

  list.addEventListener('click', async event => {
    const button = event.target.closest('.admin-ad-panel-remove');
    if (!button) return;
    if (!await CigCigDialogs.confirm('Bu reklam paneli kullanıcının profilinden kaldırılsın mı?')) return;
    button.disabled = true;
    try {
      await adminApi('/user/' + user.id + '/ad-panels/' + button.dataset.assignmentId, { method: 'DELETE' });
      panels = panels.filter(item => String(item.assignment_id) !== String(button.dataset.assignmentId));
      render();
      toast('Reklam paneli ataması kaldırıldı');
    } catch (e) {
      error.textContent = e.message;
      button.disabled = false;
    }
  });
}

async function showPermModal(user) {
  let perms = null;
  try { perms = await adminApi('/permissions/' + user.id); } catch {}
  const p = perms || {};
  const isSuperAdmin = !perms && user.is_admin;
  const permDefs = [
    { key:'can_view_users', label:'Üyeleri Görüntüle', desc:'Üye listesini görebilir', icon:'fas fa-users' },
    { key:'can_ban_users', label:'Üye Yasakla/Kaldır', desc:'Ban atabilir, kaldırabilir', icon:'fas fa-ban' },
    { key:'can_delete_content', label:'İçerik Sil', desc:'Forum, kitap, yorum silebilir', icon:'fas fa-trash' },
    { key:'can_edit_content', label:'İçerik Düzenle', desc:'Forum ve kitap düzenleyebilir', icon:'fas fa-edit' },
    { key:'can_manage_levels', label:'Seviyeleri Yönet', desc:'Seviye ekle/düzenle/sil', icon:'fas fa-layer-group' },
    { key:'can_manage_tags', label:'Etiketleri Yönet', desc:'Etiket ekle/düzenle/sil', icon:'fas fa-tags' },
    { key:'can_manage_announcements', label:'Duyuru Yönet', desc:'Duyuru oluştur/düzenle/sil', icon:'fas fa-bullhorn' },
    { key:'can_view_logs', label:'Log Görüntüle', desc:'Sistem loglarını okuyabilir', icon:'fas fa-history' },
    { key:'can_suspend_content', label:'İçerik Askıya Al', desc:'İçerikleri geçici olarak görünmez yapabilir', icon:'fas fa-pause-circle' },
    { key:'can_restrict_users', label:'Kullanıcı Kısıtla', desc:'Gerekçeli ve süreli kısıtlama verebilir', icon:'fas fa-user-lock' },
    { key:'can_review_artists', label:'Artist Başvuruları', desc:'Başvuruları kabul veya reddedebilir', icon:'fas fa-microphone' },
    { key:'can_assign_badges', label:'Rozet Ver', desc:'Mevcut rozetleri kullanıcılara verebilir', icon:'fas fa-award' },
    { key:'can_view_store', label:'Mağazayı Görüntüle', desc:'Mağaza ürünlerini sadece görebilir', icon:'fas fa-store' },
    { key:'can_view_groups', label:'Grupları Görüntüle', desc:'Grupları sadece görebilir', icon:'fas fa-users' },
    { key:'can_view_stories', label:'Hikayeleri Görüntüle', desc:'Hikayeleri sadece görebilir', icon:'fas fa-circle-play' },
    { key:'can_view_reals', label:'Reals Görüntüle', desc:'Reals videolarını sadece görebilir', icon:'fas fa-video' },
    { key:'can_view_levels', label:'Seviyeleri Görüntüle', desc:'Seviyeleri sadece görebilir', icon:'fas fa-layer-group' },
    { key:'can_manage_settings', label:'Site Ayarları', desc:'Site ayarlarını değiştirebilir', icon:'fas fa-cog' },
    { key:'can_manage_admins', label:'Admin Yönet', desc:'Admin atayabilir/alabilir', icon:'fas fa-shield' },
  ];
  showModal(`Yetki Düzenleme — ${user.username}`, `
    ${isSuperAdmin ? `
    <div style="margin-bottom:16px;padding:12px 14px;background:rgba(234,179,8,0.1);border:1px solid rgba(234,179,8,0.3);border-radius:10px;font-size:12px;color:#facc15">
      <i class="fas fa-crown" style="margin-right:6px"></i>
      <strong>Bu kullanıcı şu an SÜPERADMİN.</strong> Yetki kaydı yokken tüm yetkilere sahiptir.
      Aşağıdan kısıtlı yetki kaydı oluşturabilirsin — bu durumda sadece seçtiğin yetkiler geçerli olur.
    </div>` : `
    <div style="margin-bottom:16px;padding:10px 14px;background:rgba(88,101,242,0.1);border:1px solid rgba(88,101,242,0.2);border-radius:10px;font-size:12px">
      <i class="fas fa-info-circle" style="color:#7c87f5;margin-right:6px"></i>
      Kaydet'e basınca kullanıcıya <strong>is_admin=1</strong> atanır ve sadece işaretli yetkiler verilir.
      Tüm yetkiler verirsen süperadmin gibi çalışır.
    </div>`}
    <div class="perm-grid" id="perm-grid">
      ${permDefs.map(d => `
        <div class="perm-item">
          <input type="checkbox" id="perm-${d.key}" ${(isSuperAdmin || p[d.key]) ? 'checked' : ''} />
          <div>
            <span class="perm-label"><i class="${d.icon}" style="margin-right:5px;color:var(--red2)"></i>${d.label}</span>
            <span class="perm-desc">${d.desc}</span>
          </div>
        </div>`).join('')}
    </div>
    <div style="display:flex;gap:8px;margin-top:16px">
      <button class="btn btn-primary" id="perm-all-btn" style="flex:1;justify-content:center"><i class="fas fa-check-double"></i> Tümünü Ver</button>
      <button class="btn btn-outline" id="perm-none-btn" style="flex:1;justify-content:center"><i class="fas fa-times"></i> Tümünü Al</button>
    </div>
    <button class="btn btn-blue" id="perm-save-btn" style="width:100%;justify-content:center;margin-top:8px"><i class="fas fa-save"></i> Kaydet &amp; Adminliği Etkinleştir</button>
    <div id="perm-error" class="form-error mt-4"></div>
  `);
  $('#perm-all-btn').addEventListener('click', () => permDefs.forEach(d => { const el=$('#perm-'+d.key); if(el) el.checked=true; }));
  $('#perm-none-btn').addEventListener('click', () => permDefs.forEach(d => { const el=$('#perm-'+d.key); if(el) el.checked=false; }));
  $('#perm-save-btn').addEventListener('click', async () => {
    const body = {}; permDefs.forEach(d => { body[d.key] = $('#perm-'+d.key)?.checked ? 1 : 0; });
    try { await adminApi('/permissions/'+user.id, {method:'POST', body:JSON.stringify(body)}); toast('Yetkiler kaydedildi'); hideModal(); }
    catch (e) { $('#perm-error').textContent = e.message; }
  });
}

// ===== FORUMS =====
async function renderForums(main) {
  let forums = [];
  try { forums = await adminApi('/forums'); } catch (e) {
    main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-comments"></i></div> Konular</div></div><div class="card"><div class="card-body" style="color:var(--red2);padding:20px"><i class="fas fa-exclamation-circle"></i> ${escHtml(e.message)}</div></div>`;
    return;
  }
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-comments"></i></div> Konular <span style="font-size:13px;font-weight:400;color:var(--text2)">(${forums.length})</span></div>
      <div class="adm-search"><i class="fas fa-search"></i><input type="text" id="forum-search" placeholder="Başlık veya kullanıcı ara..." style="min-width:240px" /></div>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>ID</th><th>Başlık</th><th>Yazar</th><th>Durum</th><th>Görüntülenme</th><th>Beğeni</th><th>Yorum</th><th>Tarih</th><th>İşlem</th></tr></thead>
          <tbody id="forums-tbody"></tbody>
        </table>
      </div>
    </div>`;
  const renderTable = (list) => {
    const tbody = $('#forums-tbody'); if (!tbody) return;
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:var(--text3);padding:32px">Konu bulunamadı</td></tr>'; return; }
    tbody.innerHTML = list.map(f => `<tr>
      <td style="color:var(--text3);font-size:12px">#${f.id}</td>
      <td style="max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escHtml(f.title)}">${escHtml(f.title)}</td>
      <td><span style="color:var(--blue2)">${escHtml(f.username||'—')}</span></td>
      <td>
        ${f.is_suspended
          ? `<span class="badge badge-red" title="${escHtml(f.suspend_reason || '')}">Askıda</span>`
          : Number(f.owner_only) === 1
            ? '<span class="badge badge-orange" title="Konu yalnızca sahibine görünüyor">Sadece sahibinde</span>'
            : '<span class="badge badge-green">Yayında</span>'}
      </td>
      <td style="font-size:12px;color:var(--text2)">${f.views||0} <i class="fas fa-eye" style="font-size:10px"></i></td>
      <td style="font-size:12px;color:var(--text2)">${f.like_count||0} <i class="fas fa-heart" style="font-size:10px;color:#ef4444"></i></td>
      <td style="font-size:12px;color:var(--text2)">${f.comment_count||0} <i class="fas fa-comment" style="font-size:10px"></i></td>
      <td style="color:var(--text3);font-size:12px">${formatDate(f.created_at)}</td>
      <td>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <button class="btn btn-outline btn-xs edit-forum-btn" data-id="${f.id}" title="Detaylı düzenle"><i class="fas fa-edit"></i></button>
          ${f.is_suspended
            ? `<button class="btn btn-green btn-xs unsuspend-forum-btn" data-id="${f.id}" title="Askıyı kaldır"><i class="fas fa-play"></i></button>`
            : `<button class="btn btn-danger btn-xs suspend-forum-btn" data-id="${f.id}" title="Askıya al"><i class="fas fa-pause"></i></button>`}
          <button class="btn btn-outline btn-xs owneronly-forum-btn" data-id="${f.id}" data-on="${Number(f.owner_only) === 1 ? 1 : 0}" title="${Number(f.owner_only) === 1 ? 'Herkese göster' : 'Sadece sahibinde göster'}"><i class="fas fa-${Number(f.owner_only) === 1 ? 'eye' : 'user-lock'}"></i></button>
          <button class="btn btn-danger btn-xs del-forum-btn" data-id="${f.id}" title="Sil"><i class="fas fa-trash"></i></button>
        </div>
      </td>
    </tr>`).join('');

    // Askiya al: neden zorunlu, sahibine bildirim gider.
    tbody.querySelectorAll('.suspend-forum-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const reason = await CigCigDialogs.prompt('Askıya alma nedeni (konu sahibine bildirilir):', '');
        if (!reason || !reason.trim()) return;
        try {
          await adminApi(`/content/forum/${btn.dataset.id}/suspend`, { method: 'POST', body: JSON.stringify({ reason: reason.trim() }) });
          toast('Konu askıya alındı');
          loadSection('forums');
        } catch (e) { toast(e.message, 'error'); }
      });
    });
    tbody.querySelectorAll('.unsuspend-forum-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await adminApi(`/content/forum/${btn.dataset.id}/suspend`, { method: 'DELETE' });
          toast('Askı kaldırıldı');
          loadSection('forums');
        } catch (e) { toast(e.message, 'error'); }
      });
    });
    // Sadece sahibinde goster: konu silinmeden listelerden kalkar, sahibi gormeye devam eder.
    tbody.querySelectorAll('.owneronly-forum-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const next = btn.dataset.on === '1' ? 0 : 1;
        try {
          await adminApi('/forum/' + btn.dataset.id, { method: 'PUT', body: JSON.stringify({ owner_only: next }) });
          toast(next ? 'Konu artık yalnızca sahibine görünüyor' : 'Konu yeniden herkese açık');
          loadSection('forums');
        } catch (e) { toast(e.message, 'error'); }
      });
    });
    tbody.querySelectorAll('.edit-forum-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const f = forums.find(x => x.id == btn.dataset.id);
        if (!f) return;
        showModal(`✏️ Konu Düzenle — #${f.id}`, `
          <div style="font-size:12px;color:var(--text3);margin-bottom:10px">
            <i class="fas fa-user"></i> ${escHtml(f.username || '—')} · ${formatDate(f.created_at)}
            ${f.is_suspended ? ` · <span class="badge badge-red">Askıda</span> ${escHtml(f.suspend_reason || '')}` : ''}
          </div>
          <div class="form-group"><label>Başlık</label><input id="ef-title" value="${escHtml(f.title)}" maxlength="300" /></div>
          <div class="form-group"><label>İçerik</label><textarea id="ef-content" rows="8" style="width:100%">${escHtml(f.content || '')}</textarea></div>
          <div class="form-group"><label>Özel etiketler (virgülle)</label><input id="ef-tags" value="${escHtml(f.custom_tags || '')}" maxlength="500" /></div>
          <div class="form-group"><label>Kapak görseli bağlantısı</label><input id="ef-banner" value="${escHtml(f.banner_image || '')}" maxlength="1000" placeholder="https://..." /></div>
          <div class="form-row">
            <div class="form-group"><label>Görüntülenme</label><input id="ef-views" type="number" min="0" value="${f.views||0}" /></div>
          </div>
          <label class="checkbox-label" style="display:flex;align-items:center;gap:10px;margin:4px 0;cursor:pointer">
            <input type="checkbox" id="ef-comments" ${Number(f.allow_comments) === 1 ? 'checked' : ''} /> Yorumlara izin ver
          </label>
          <label class="checkbox-label" style="display:flex;align-items:center;gap:10px;margin:4px 0;cursor:pointer">
            <input type="checkbox" id="ef-sharing" ${Number(f.allow_sharing ?? 1) === 1 ? 'checked' : ''} /> Paylaşıma izin ver
          </label>
          <label class="checkbox-label" style="display:flex;align-items:center;gap:10px;margin:4px 0;cursor:pointer">
            <input type="checkbox" id="ef-owneronly" ${Number(f.owner_only) === 1 ? 'checked' : ''} /> Sadece sahibinde göster
          </label>
          <div style="font-size:11px;color:var(--text3);margin:2px 0 10px">İşaretlendiğinde konu listelerde ve bağlantısında yalnızca yazarına görünür; silinmez.</div>
          <div id="ef-err" class="form-error"></div>
          <button class="btn btn-primary" id="ef-save" style="width:100%;justify-content:center;margin-top:12px"><i class="fas fa-save"></i> Kaydet</button>
        `);
        $('#ef-save').addEventListener('click', async () => {
          const btn2 = $('#ef-save'); const err = $('#ef-err');
          btn2.disabled = true; btn2.innerHTML = '<div class="spinner" style="width:14px;height:14px"></div>';
          try {
            const body = {
              title: $('#ef-title').value.trim() || f.title,
              content: $('#ef-content').value,
              custom_tags: $('#ef-tags').value.trim(),
              banner_image: $('#ef-banner').value.trim(),
              views: parseInt($('#ef-views').value) || 0,
              allow_comments: $('#ef-comments').checked ? 1 : 0,
              allow_sharing: $('#ef-sharing').checked ? 1 : 0,
              owner_only: $('#ef-owneronly').checked ? 1 : 0
            };
            await adminApi('/forum/'+f.id, { method:'PUT', body:JSON.stringify(body) });
            toast('Konu güncellendi');
            const idx = forums.findIndex(x => x.id == f.id);
            if (idx !== -1) { forums[idx] = { ...forums[idx], ...body }; }
            hideModal(); renderTable(forums);
          } catch(e) { err.textContent = e.message; btn2.disabled=false; btn2.innerHTML='<i class="fas fa-save"></i> Kaydet'; }
        });
      });
    });
    tbody.querySelectorAll('.del-forum-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!await CigCigDialogs.confirm('Bu konuyu silmek istediğine emin misin?')) return;
        try { await adminApi('/forum/'+btn.dataset.id, {method:'DELETE'}); toast('Konu silindi'); forums = forums.filter(f=>f.id!=btn.dataset.id); renderTable(forums); }
        catch (e) { toast(e.message, 'error'); }
      });
    });
  };
  renderTable(forums);
  $('#forum-search').addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    renderTable(forums.filter(f => f.title.toLowerCase().includes(q) || (f.username||'').toLowerCase().includes(q)));
  });
}

// ===== POEMS =====
async function renderPoems(main) {
  let poems = [];
  try { poems = await adminApi('/poems'); } catch (e) {
    main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-pen-fancy"></i></div> Şiirler</div></div><div class="card"><div class="card-body" style="color:var(--red2);padding:20px"><i class="fas fa-exclamation-circle"></i> ${escHtml(e.message)}</div></div>`;
    return;
  }

  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-pen-fancy"></i></div> Şiirler <span style="font-size:13px;font-weight:400;color:var(--text2)">(${poems.length})</span></div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <div class="adm-search"><i class="fas fa-search"></i><input type="text" id="poem-search" placeholder="Başlık veya kullanıcı ara..." style="min-width:240px" /></div>
        <button class="btn btn-primary btn-sm" id="add-poem-btn"><i class="fas fa-plus"></i> Yeni Şiir</button>
      </div>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>ID</th><th>Başlık</th><th>Yazar</th><th>Durum</th><th>Gör.</th><th>Beğeni</th><th>Yorum</th><th>Paylaşım zamanı</th><th>İşlem</th></tr></thead>
          <tbody id="poems-tbody"></tbody>
        </table>
      </div>
    </div>`;

  $('#add-poem-btn')?.addEventListener('click', () => {
    showModal('Yeni Şiir', `
      <div class="form-group">
        <label>Başlık</label>
        <input id="adm-new-poem-title" type="text" placeholder="Şiirin başlığı" />
      </div>
      <div class="form-group">
        <label>Şiir İçeriği</label>
        <textarea id="adm-new-poem-content" rows="10" placeholder="Şiirini yaz..."></textarea>
      </div>
      <div class="form-group">
        <label class="checkbox-label">
          <input type="checkbox" id="adm-new-poem-hidden" />
          <span>Şiiri gizli tut</span>
        </label>
      </div>
      <div id="adm-new-poem-error" class="form-error"></div>
      <button class="btn btn-primary" id="adm-new-poem-save" style="width:100%;justify-content:center;margin-top:12px"><i class="fas fa-save"></i> Kaydet</button>
    `);

    $('#adm-new-poem-save')?.addEventListener('click', async () => {
      const title = $('#adm-new-poem-title')?.value.trim();
      const content = $('#adm-new-poem-content')?.value.trim();
      const isHidden = $('#adm-new-poem-hidden')?.checked;
      const err = $('#adm-new-poem-error');

      if (!title || !content) {
        if (err) err.textContent = 'Başlık ve şiir içeriği zorunlu';
        return;
      }

      try {
        const created = await api('/poems', {
          method: 'POST',
          body: JSON.stringify({ title, content, is_hidden: !!isHidden })
        });
        poems.unshift(created);
        hideModal();
        renderTable(poems);
        toast('Şiir eklendi');
      } catch (e) {
        if (err) err.textContent = e.message;
      }
    });
  });

  const renderTable = (list) => {
    const tbody = $('#poems-tbody'); if (!tbody) return;
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:var(--text3);padding:32px">Şiir bulunamadı</td></tr>'; return; }

    tbody.innerHTML = list.map(p => `
      <tr>
        <td style="color:var(--text3);font-size:12px">#${p.id}</td>
        <td style="max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escHtml(p.title)}">${escHtml(p.title)}</td>
        <td><span style="color:var(--blue2)">${escHtml(p.username || '—')}</span></td>
        <td>${p.is_hidden ? '<span class="badge badge-red"><i class="fas fa-lock"></i> Gizli</span>' : '<span class="badge badge-green"><i class="fas fa-eye"></i> Açık</span>'}</td>
        <td style="font-size:12px;color:var(--text2)">${p.views || 0}</td>
        <td style="font-size:12px;color:var(--text2)">${p.like_count || 0}</td>
        <td style="font-size:12px;color:var(--text2)">${p.comment_count || 0}</td>
        <td style="color:var(--text3);font-size:12px">${formatDate(p.created_at)}</td>
        <td>
          <div style="display:flex;gap:4px;flex-wrap:wrap">
            <button class="btn btn-outline btn-xs edit-poem-btn" data-id="${p.id}" title="Düzenle"><i class="fas fa-edit"></i></button>
            <button class="btn btn-danger btn-xs del-poem-btn" data-id="${p.id}"><i class="fas fa-trash"></i> Sil</button>
          </div>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.edit-poem-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const poem = poems.find(x => x.id == btn.dataset.id);
        if (!poem) return;
        showModal(`Şiiri Düzenle — #${poem.id}`, `
          <div class="form-group">
            <label>Başlık</label>
            <input id="adm-poem-title" type="text" value="${escHtml(poem.title)}" />
          </div>
          <div class="form-group">
            <label>Şiir İçeriği</label>
            <textarea id="adm-poem-content" rows="10">${escHtml(poem.content || '')}</textarea>
          </div>
          <div class="form-group">
            <label>Görüntülenme</label>
            <input id="adm-poem-views" type="number" min="0" value="${poem.views || 0}" />
          </div>
          <div class="form-group">
            <label class="checkbox-label">
              <input type="checkbox" id="adm-poem-hidden" ${poem.is_hidden ? 'checked' : ''} />
              <span>Şiiri gizli tut</span>
            </label>
          </div>
          <div id="adm-poem-error" class="form-error"></div>
          <button class="btn btn-primary" id="adm-poem-save" style="width:100%;justify-content:center;margin-top:12px"><i class="fas fa-save"></i> Kaydet</button>
        `);

        $('#adm-poem-save').addEventListener('click', async () => {
          const title = $('#adm-poem-title').value.trim();
          const content = $('#adm-poem-content').value.trim();
          const views = parseInt($('#adm-poem-views').value) || 0;
          const isHidden = $('#adm-poem-hidden').checked;

          if (!title || !content) {
            $('#adm-poem-error').textContent = 'Başlık ve şiir içeriği zorunlu';
            return;
          }

          try {
            const updated = await adminApi('/poem/' + poem.id, {
              method: 'PUT',
              body: JSON.stringify({ title, content, is_hidden: isHidden, views })
            });
            const idx = poems.findIndex(x => x.id == poem.id);
            if (idx >= 0) poems[idx] = { ...poems[idx], ...updated, is_hidden: updated.is_hidden, views: updated.views || 0 };
            toast('Şiir güncellendi');
            hideModal();
            renderTable(poems);
          } catch (e) {
            $('#adm-poem-error').textContent = e.message;
          }
        });
      });
    });

    tbody.querySelectorAll('.del-poem-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!await CigCigDialogs.confirm('Bu şiiri silmek istediğine emin misin?')) return;
        try {
          await adminApi('/poem/' + btn.dataset.id, { method: 'DELETE' });
          toast('Şiir silindi');
          poems = poems.filter(p => p.id != btn.dataset.id);
          renderTable(poems);
        } catch (e) {
          toast(e.message, 'error');
        }
      });
    });
  };

  renderTable(poems);

  $('#poem-search').addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    renderTable(poems.filter(p => (p.title || '').toLowerCase().includes(q) || (p.username || '').toLowerCase().includes(q)));
  });
}

// ===== BOOKS =====
async function renderBooks(main) {
  let books = [];
  try { books = await adminApi('/books'); } catch (e) {
    main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-book"></i></div> Kitaplar</div></div><div class="card"><div class="card-body" style="color:var(--red2);padding:20px"><i class="fas fa-exclamation-circle"></i> ${escHtml(e.message)}</div></div>`;
    return;
  }
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-book"></i></div> Kitaplar <span style="font-size:13px;font-weight:400;color:var(--text2)">(${books.length})</span></div>
      <div class="adm-search"><i class="fas fa-search"></i><input type="text" id="book-search" placeholder="Başlık veya kullanıcı ara..." style="min-width:240px" /></div>
    </div>
    <div class="card" style="margin-bottom:16px">
      <div class="card-body" style="padding:16px">
        <div style="font-weight:700;margin-bottom:4px"><i class="fas fa-ruler-combined"></i> Sayfa düzeni</div>
        <div style="color:var(--text2);font-size:12px;line-height:1.6;margin-bottom:14px">
          Sayfa karakter sınırı, yeni yayınlanan sayfalara anında uygulanır: sınırı aşan içerik
          otomatik olarak sonraki sayfalara aktarılır. Satır ve harf aralığı okuma ekranını etkiler.
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px">
          <label style="display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--text2)">
            Sayfa karakter sınırı
            <input type="number" id="book-char-limit" min="200" max="20000" step="50"
              style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);color:var(--text)" />
            <small style="color:var(--text3)">Basılı bir kitap sayfası ≈ 1800</small>
          </label>
          <label style="display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--text2)">
            Görsel ağırlığı (karakter)
            <input type="number" id="book-image-weight" min="0" max="20000" step="50"
              style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);color:var(--text)" />
            <small style="color:var(--text3)">Bir görselin kapladığı yer</small>
          </label>
          <label style="display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--text2)">
            Satır aralığı
            <input type="number" id="book-line-height" min="1" max="4" step="0.05"
              style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);color:var(--text)" />
            <small style="color:var(--text3)">1 – 4 arası (varsayılan 1.85)</small>
          </label>
          <label style="display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--text2)">
            Harf aralığı (px)
            <input type="number" id="book-letter-spacing" min="-2" max="10" step="0.1"
              style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);color:var(--text)" />
            <small style="color:var(--text3)">-2 – 10 arası (varsayılan 0)</small>
          </label>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
          <button class="btn btn-primary btn-sm" id="book-typography-save"><i class="fas fa-save"></i> Kaydet</button>
          <button class="btn btn-outline btn-sm" id="book-reflow-preview"><i class="fas fa-list-check"></i> Mevcut kitapları denetle</button>
        </div>
        <div id="book-reflow-report" style="margin-top:14px"></div>
      </div>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>ID</th><th>Banner</th><th>Başlık</th><th>Hesap</th><th>Sayfa</th><th>Durum</th><th>PDF</th><th>Paylaşım zamanı</th><th>İşlem</th></tr></thead>
          <tbody id="books-tbody"></tbody>
        </table>
      </div>
    </div>`;
  setupBookTypographyPanel();
  const renderTable = (list) => {
    const tbody = $('#books-tbody'); if (!tbody) return;
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:var(--text3);padding:32px">Kitap bulunamadı</td></tr>'; return; }
    tbody.innerHTML = list.map(b => `<tr>
      <td style="color:var(--text3);font-size:12px">#${b.id}</td>
      <td>
        ${b.cover_image
          ? `<img src="${escHtml(b.cover_image)}" style="width:40px;height:54px;object-fit:cover;border-radius:4px;border:1px solid var(--border)" onerror="this.style.display='none'" />`
          : `<div style="width:40px;height:54px;background:var(--bg4);border:1px solid var(--border);border-radius:4px;display:flex;align-items:center;justify-content:center;color:var(--text3);font-size:10px"><i class="fas fa-image"></i></div>`}
      </td>
      <td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escHtml(b.title)}">${escHtml(b.title)}</td>
      <td><span style="color:var(--blue2)">${escHtml(b.username||'—')}</span></td>
      <td style="color:var(--text3);font-size:12px">${b.page_count||0}</td>
      <td>${b.is_hidden ? '<span class="badge badge-red"><i class="fas fa-eye-slash"></i> Gizli</span>' : '<span class="badge badge-green"><i class="fas fa-eye"></i> Açık</span>'}</td>
      <td>${(b.allow_download !== 0 && b.allow_pdf !== 0) ? '<span class="badge badge-green"><i class="fas fa-file-pdf"></i> Açık</span>' : '<span class="badge badge-gray"><i class="fas fa-ban"></i> Kapalı</span>'}</td>
      <td style="color:var(--text3);font-size:12px">${formatDate(b.created_at)}</td>
      <td style="display:flex;gap:6px">
        <button class="btn btn-blue btn-xs edit-book-btn"
          data-id="${b.id}"
          data-title="${escHtml(b.title)}"
          data-cover="${escHtml(b.cover_image||'')}"
          data-hidden="${b.is_hidden?1:0}"
          data-allow-download="${(b.allow_download!==undefined?b.allow_download:1)?1:0}"
          data-allow-pdf="${(b.allow_pdf!==undefined?b.allow_pdf:1)?1:0}"
        ><i class="fas fa-edit"></i> Düzenle</button>
        <button class="btn btn-danger btn-xs del-book-btn" data-id="${b.id}"><i class="fas fa-trash"></i> Sil</button>
      </td>
    </tr>`).join('');
    tbody.querySelectorAll('.del-book-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!await CigCigDialogs.confirm('Bu kitabı silmek istediğine emin misin?')) return;
        try { await adminApi('/book/'+btn.dataset.id, {method:'DELETE'}); toast('Kitap silindi'); books = books.filter(b=>b.id!=btn.dataset.id); renderTable(books); }
        catch (e) { toast(e.message, 'error'); }
      });
    });
    tbody.querySelectorAll('.edit-book-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const bookId = btn.dataset.id;
        const bookTitle = btn.dataset.title;
        const bookCover = btn.dataset.cover || '';
        const isHidden = btn.dataset.hidden === '1';
        const allowDownload = btn.dataset.allowDownload !== '0';
        const allowPdf = btn.dataset.allowPdf !== '0';
        showModal('Kitabı Düzenle', `
          <div style="margin-bottom:16px;padding:10px 14px;background:var(--bg4);border-radius:8px;font-size:13px;color:var(--text2)">
            <i class="fas fa-book" style="color:var(--blue2)"></i> <strong style="color:var(--text)">${escHtml(bookTitle)}</strong>
          </div>

          <div class="form-group">
            <label>Kitap Başlığı</label>
            <input id="adm-bk-title" type="text" value="${escHtml(bookTitle)}" placeholder="Kitap başlığı" />
          </div>

          <div class="form-group">
            <label>Banner / Kapak Görseli (URL)</label>
            <input id="adm-bk-cover" type="text" value="${escHtml(bookCover)}" placeholder="https://... (resim URL'si)" />
            <div id="adm-bk-cover-preview" style="margin-top:10px;${bookCover ? '' : 'display:none'}">
              <img id="adm-bk-cover-img" src="${escHtml(bookCover)}" style="max-width:100%;max-height:180px;border-radius:8px;border:1px solid var(--border);object-fit:cover" onerror="this.parentElement.style.display='none'" />
            </div>
          </div>

          <div style="background:var(--bg4);border:1px solid var(--border);border-radius:10px;padding:14px;margin-bottom:14px">
            <div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px">Görünürlük</div>
            <label class="checkbox-label">
              <input type="checkbox" id="adm-bk-hidden" ${isHidden ? 'checked' : ''} />
              <span>Kitabı gizle <span style="color:var(--text3);font-size:11px">(sadece sahip ve admin görebilir)</span></span>
            </label>
          </div>

          <div style="background:var(--bg4);border:1px solid var(--border);border-radius:10px;padding:14px;margin-bottom:16px">
            <div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px">PDF / İndirme Ayarları</div>
            <label class="checkbox-label" style="margin-bottom:8px">
              <input type="checkbox" id="adm-bk-allow-download" ${allowDownload ? 'checked' : ''} />
              <span>İndirmeye izin ver</span>
            </label>
            <label class="checkbox-label">
              <input type="checkbox" id="adm-bk-allow-pdf" ${allowPdf ? 'checked' : ''} />
              <span>PDF oluşturmaya / yazdırmaya izin ver</span>
            </label>
          </div>

          <button class="btn btn-primary" id="adm-bk-save-btn" style="width:100%;justify-content:center;padding:10px">
            <i class="fas fa-save"></i> Kaydet
          </button>
          <div id="adm-bk-error" style="color:var(--red2);font-size:12px;margin-top:6px"></div>
        `);

        // Banner önizleme
        $('#adm-bk-cover').addEventListener('input', e => {
          const url = e.target.value.trim();
          const preview = $('#adm-bk-cover-preview');
          const img = $('#adm-bk-cover-img');
          if (url) {
            img.src = url;
            preview.style.display = '';
          } else {
            preview.style.display = 'none';
          }
        });

        $('#adm-bk-save-btn').addEventListener('click', async () => {
          const title = $('#adm-bk-title').value.trim();
          if (!title) { $('#adm-bk-error').textContent = 'Başlık boş olamaz'; return; }
          try {
            const updated = await adminApi('/book/' + bookId, {
              method: 'PUT',
              body: JSON.stringify({
                title,
                cover_image: $('#adm-bk-cover').value.trim(),
                is_hidden: $('#adm-bk-hidden').checked,
                allow_download: $('#adm-bk-allow-download').checked,
                allow_pdf: $('#adm-bk-allow-pdf').checked
              })
            });
            const idx = books.findIndex(b => b.id == bookId);
            if (idx >= 0) books[idx] = { ...books[idx], title: updated.title, cover_image: updated.cover_image, is_hidden: updated.is_hidden, allow_download: updated.allow_download, allow_pdf: updated.allow_pdf };
            toast('Kitap güncellendi');
            hideModal();
            renderTable(books);
          } catch (e) { $('#adm-bk-error').textContent = e.message; }
        });
      });
    });
  };
  renderTable(books);
  $('#book-search').addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    renderTable(books.filter(b => b.title.toLowerCase().includes(q) || (b.username||'').toLowerCase().includes(q)));
  });
}

// ===== GROUPS =====
async function renderGroups(main) {
  let groups = [];
  try { groups = await adminApi('/groups'); } catch (e) {
    main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-users-cog"></i></div> Gruplar</div></div><div class="card"><div class="card-body" style="color:var(--red2);padding:20px"><i class="fas fa-exclamation-circle"></i> ${escHtml(e.message)}</div></div>`;
    return;
  }
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-users-cog"></i></div> Gruplar <span style="font-size:13px;font-weight:400;color:var(--text2)">(${groups.length})</span></div>
      <div class="adm-search"><i class="fas fa-search"></i><input type="text" id="group-search" placeholder="Grup adı veya sahibi ara..." style="min-width:240px" /></div>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>ID</th><th>Grup Adı</th><th>Sahibi</th><th>Tarih</th><th>İşlem</th></tr></thead>
          <tbody id="groups-tbody"></tbody>
        </table>
      </div>
    </div>`;
  const renderTable = (list) => {
    const tbody = $('#groups-tbody'); if (!tbody) return;
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text3);padding:32px">Grup bulunamadı</td></tr>'; return; }
    tbody.innerHTML = list.map(g => `<tr>
      <td style="color:var(--text3);font-size:12px">#${g.id}</td>
      <td style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escHtml(g.name)}">${escHtml(g.name)}</td>
      <td><span style="color:var(--blue2)">${escHtml(g.owner_name||'—')}</span></td>
      <td style="color:var(--text3);font-size:12px">${timeAgo(g.created_at)}<br><span style="color:${g.moderation_status === 'active' ? 'var(--green2)' : 'var(--red2)'}">${g.moderation_status === 'banned' ? 'Yasaklı' : g.moderation_status === 'suspended' ? 'Askıda' : 'Aktif'}</span></td>
      <td><div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn btn-outline btn-sm view-group-messages" data-id="${g.id}" data-name="${escHtml(g.name)}"><i class="fas fa-comments"></i> Mesajlar</button>
        <button class="btn btn-outline btn-sm group-status-btn" data-id="${g.id}" data-status="${g.moderation_status === 'active' ? 'suspended' : 'active'}">${g.moderation_status === 'active' ? '<i class="fas fa-pause"></i> Askıya al' : '<i class="fas fa-play"></i> Aktifleştir'}</button>
        ${g.moderation_status !== 'banned' ? `<button class="btn btn-danger btn-sm group-ban-btn" data-id="${g.id}"><i class="fas fa-ban"></i> Yasakla</button>` : ''}
        <button class="btn btn-danger btn-sm del-group-btn" data-id="${g.id}"><i class="fas fa-trash"></i></button>
      </div></td>
    </tr>`).join('');
    tbody.querySelectorAll('.view-group-messages').forEach(btn => btn.addEventListener('click', async () => {
      try {
        const data = await adminApi('/group/' + btn.dataset.id + '/messages');
        showModal('Grup mesajları: ' + btn.dataset.name, `<div style="max-height:60vh;overflow:auto;display:grid;gap:10px">${data.messages.length ? data.messages.map(m => `<div style="padding:10px 12px;border:1px solid var(--border);border-radius:8px"><div style="display:flex;justify-content:space-between;gap:10px;font-size:12px"><strong>${escHtml(m.username || 'Silindi')}</strong><span style="color:var(--text3)">${formatDate(m.created_at)}</span></div>${m.content ? `<div style="margin-top:6px;white-space:pre-wrap;overflow-wrap:anywhere">${escHtml(m.content)}</div>` : ''}${m.image_url ? `<a href="${escHtml(m.image_url)}" target="_blank" rel="noopener">Fotoğrafı aç</a>` : ''}</div>`).join('') : '<div class="empty-state"><i class="fas fa-comments"></i><p>Henüz mesaj yok.</p></div>'}</div>`);
      } catch (e) { toast(e.message, 'error'); }
    }));
    tbody.querySelectorAll('.group-status-btn').forEach(btn => btn.addEventListener('click', async () => {
      if (btn.dataset.status === 'active') { await updateGroupStatus(btn.dataset.id, 'active', ''); return; }
      const reason = await CigCigDialogs.prompt('Bu grubun neden askıya alındığını belirtin.', '', { title: 'Askıya alma nedeni' });
      if (reason === null) return;
      await updateGroupStatus(btn.dataset.id, 'suspended', reason);
    }));
    tbody.querySelectorAll('.group-ban-btn').forEach(btn => btn.addEventListener('click', async () => {
      const reason = await CigCigDialogs.prompt('Bu grubun neden yasaklandığını belirtin.', '', { title: 'Yasaklama nedeni' });
      if (reason === null) return;
      await updateGroupStatus(btn.dataset.id, 'banned', reason);
    }));
    tbody.querySelectorAll('.del-group-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!await CigCigDialogs.confirm('Bu grubu silmek istediğine emin misin?')) return;
        try { await adminApi('/group/'+btn.dataset.id, {method:'DELETE'}); toast('Grup silindi'); groups = groups.filter(g=>g.id!=btn.dataset.id); renderTable(groups); }
        catch (e) { toast(e.message, 'error'); }
      });
    });
  };
  const updateGroupStatus = async (id, status, reason) => {
    try { await adminApi('/group/' + id + '/status', { method: 'PATCH', body: JSON.stringify({ status, reason }) }); toast(status === 'active' ? 'Grup aktifleştirildi' : status === 'banned' ? 'Grup yasaklandı' : 'Grup askıya alındı'); groups = await adminApi('/groups'); renderTable(groups); }
    catch (e) { toast(e.message, 'error'); }
  };
  renderTable(groups);
  $('#group-search').addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    renderTable(groups.filter(g => g.name.toLowerCase().includes(q) || (g.owner_name||'').toLowerCase().includes(q)));
  });
}

// ===== VIDEOS =====
async function renderVideos(main) {
  let videos = [];
  try { videos = await adminApi('/videos'); } catch (e) {
    main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-video"></i></div> Videolar</div></div><div class="card"><div class="card-body" style="color:var(--red2);padding:20px"><i class="fas fa-exclamation-circle"></i> ${escHtml(e.message)}</div></div>`;
    return;
  }
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-video"></i></div> Videolar <span style="font-size:13px;font-weight:400;color:var(--text2)">(${videos.length})</span></div>
      <div class="adm-search"><i class="fas fa-search"></i><input type="text" id="video-search" placeholder="Başlık veya kullanıcı ara..." style="min-width:240px" /></div>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>ID</th><th>Başlık</th><th>Kullanıcı</th><th>Yorum</th><th>Beğeni</th><th>Durum</th><th>Paylaşım zamanı</th><th>İşlem</th></tr></thead>
          <tbody id="videos-tbody"></tbody>
        </table>
      </div>
    </div>`;

  const renderTable = list => {
    const tbody = $('#videos-tbody'); if (!tbody) return;
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text3);padding:32px">Video bulunamadı</td></tr>'; return; }
    tbody.innerHTML = list.map(v => `<tr>
      <td style="color:var(--text3);font-size:12px">#${v.id}</td>
      <td style="max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escHtml(v.title)}">${escHtml(v.title)}</td>
      <td><span style="color:var(--blue2)">${escHtml(v.username||'Silinmiş')}</span></td>
      <td style="color:var(--text3);font-size:12px">${v.allow_comments?'<span class="badge badge-green">Açık</span>':'<span class="badge badge-red">Kapalı</span>'}</td>
      <td style="color:var(--text3);font-size:12px">${v.like_count||0}</td>
      <td style="color:var(--text3);font-size:12px">${v.active?'<span class="badge badge-green">Aktif</span>':'<span class="badge badge-red">Pasif</span>'}</td>
      <td style="color:var(--text3);font-size:12px">${formatDate(v.created_at)}</td>
      <td>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn btn-outline btn-xs edit-video-btn" data-id="${v.id}">Düzenle</button>
          <button class="btn btn-danger btn-xs delete-video-btn" data-id="${v.id}">Sil</button>
        </div>
      </td>
    </tr>`).join('');

    tbody.querySelectorAll('.edit-video-btn').forEach(btn => btn.addEventListener('click', async () => {
      const video = videos.find(x => x.id == btn.dataset.id);
      if (video) showVideoEditModal(video);
    }));
    tbody.querySelectorAll('.delete-video-btn').forEach(btn => btn.addEventListener('click', async () => {
      if (!await CigCigDialogs.confirm('Bu videoyu silmek istediğine emin misin?')) return;
      try { await adminApi('/video/' + btn.dataset.id, { method:'DELETE' }); toast('Video silindi'); videos = videos.filter(v => v.id != btn.dataset.id); renderTable(videos); }
      catch (e) { toast(e.message,'error'); }
    }));
  };

  renderTable(videos);
  $('#video-search').addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    renderTable(videos.filter(v => v.title.toLowerCase().includes(q) || (v.username||'').toLowerCase().includes(q)));
  });
}

function showVideoEditModal(video) {
  showModal(`Video Düzenle — ${escHtml(video.title)}`, `
    <div class="form-group"><label>Başlık</label><input id="ve-title" value="${escHtml(video.title)}" /></div>
    <div class="form-group"><label>Açıklama</label><textarea id="ve-description" rows="5">${escHtml(video.description||'')}</textarea></div>
    <div class="form-group"><label>Video URL</label><input id="ve-video-url" value="${escHtml(video.video_url||'')}" /></div>
    <div class="form-group"><label>Yeni Video Dosyası</label><input type="file" id="ve-video-file" accept="video/*" /></div>
    <div class="form-group"><label>Banner URL</label><input id="ve-banner-url" value="${escHtml(video.banner_image||'')}" /></div>
    <div class="form-group"><label>Yorumlara izin</label><label class="checkbox-label"><input type="checkbox" id="ve-allow-comments" ${video.allow_comments? 'checked' : ''} /> Açık</label></div>
    <div class="form-group"><label>Aktif</label><label class="checkbox-label"><input type="checkbox" id="ve-active" ${video.active? 'checked' : ''} /> Aktif</label></div>
    <div class="form-group"><label>Reals</label><label class="checkbox-label"><input type="checkbox" id="ve-is-reals" ${video.is_reals? 'checked' : ''} /> Reals olarak işaretle</label></div>
    <button class="btn btn-primary" id="ve-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Kaydet</button>
    <div id="ve-msg" class="form-error mt-4"></div>
  `);

  document.getElementById('ve-save').addEventListener('click', async () => {
    const btn = document.getElementById('ve-save'); btn.disabled=true; btn.innerHTML='<div class="spinner" style="width:14px;height:14px"></div> Kaydediliyor...';
    const file = document.getElementById('ve-video-file').files[0];
    let videoUrl = document.getElementById('ve-video-url').value.trim();
    try {
      if (file) {
        const fd = new FormData(); fd.append('file', file);
        const uploadRes = await fetch('/api/admin/upload-video', { method:'POST', headers:{'X-Admin-Token':adminToken}, body: fd });
        const data = await uploadRes.json(); if (!uploadRes.ok) throw new Error(data.error||'Yükleme hatası');
        videoUrl = data.url;
      }
      const payload = {
        title: document.getElementById('ve-title').value.trim(),
        description: document.getElementById('ve-description').value.trim(),
        video_url: videoUrl,
        banner_image: document.getElementById('ve-banner-url').value.trim(),
        allow_comments: document.getElementById('ve-allow-comments').checked,
        active: document.getElementById('ve-active').checked,
        is_reals: document.getElementById('ve-is-reals').checked
      };
      await adminApi('/video/' + video.id, { method:'PUT', body: JSON.stringify(payload) });
      toast('Video güncellendi'); hideModal(); loadSection('videos');
    } catch (e) { document.getElementById('ve-msg').textContent = e.message; }
    finally { btn.disabled=false; btn.innerHTML='<i class="fas fa-save"></i> Kaydet'; }
  });
}

// ===== MÜZİK REKLAMLARI =====
async function renderMusicAds(main) {
  let ads = [], settings;
  try {
    [ads, settings] = await Promise.all([adminApi('/music-ads'), adminApi('/music-ad-settings')]);
  } catch (e) { main.innerHTML = `<p style="padding:20px;color:var(--red2)">${escHtml(e.message)}</p>`; return; }
  main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-headphones"></i></div> Müzik Reklamları</div><button class="btn btn-primary" id="ma-new"><i class="fas fa-plus"></i> Reklam Ekle</button></div>
    <div class="card" style="margin-bottom:18px"><div class="card-body"><h3 style="margin:0 0 6px">Reklam sıklığı</h3><p style="margin:0 0 16px;color:var(--text-muted)">Dinleme en az 20 saniye doğrulanınca şarkı sayısına göre veya rastgele reklam gösterilir. Aynı şarkı günde bir kez sayılır.</p>
      <div class="form-row"><div class="form-group"><label for="ma-frequency-mode">Yayın yöntemi</label><select id="ma-frequency-mode"><option value="interval" ${settings.mode === 'interval' ? 'selected' : ''}>Her belirli sayıda şarkıda</option><option value="random" ${settings.mode === 'random' ? 'selected' : ''}>Rastgele</option></select></div>
      <div class="form-group" id="ma-interval-wrap"><label for="ma-interval">Kaç şarkıda bir?</label><input id="ma-interval" type="number" min="1" max="20" value="${settings.interval}" /></div>
      <div class="form-group" id="ma-random-wrap"><label for="ma-random-frequency">Rastgele reklam sıklığı</label><select id="ma-random-frequency"><option value="rare" ${settings.random_frequency === 'rare' ? 'selected' : ''}>Nadir — her uygun şarkıda %15</option><option value="medium" ${settings.random_frequency === 'medium' ? 'selected' : ''}>Orta — her uygun şarkıda %30</option><option value="frequent" ${settings.random_frequency === 'frequent' ? 'selected' : ''}>Sık — her uygun şarkıda %50</option></select></div></div>
      <div class="form-group" style="max-width:320px"><label for="ma-ad-count">Bir seferde kaç reklam oynatılsın?</label><input id="ma-ad-count" type="number" min="1" max="10" step="1" value="${settings.ad_count}" /><small style="display:block;margin-top:6px;color:var(--text-muted)">Tetiklenince seçilen sayıda reklam sırayla oynar; en fazla 10 reklam. Aktif reklam sayısı daha azsa bulunanlar gösterilir.</small></div>
      <button class="btn btn-outline" id="ma-settings-save"><i class="fas fa-save"></i> Sıklık ayarını kaydet</button><span id="ma-settings-status" style="margin-left:10px"></span>
    </div></div>
    <div class="card"><div class="table-wrap"><table><thead><tr><th>Panel ID</th><th>Başlık</th><th>Öncelik</th><th>Boost</th><th>Dinlenme</th><th>Tıklama</th><th>Durum</th><th></th></tr></thead><tbody>
      ${ads.length ? ads.map(a => `<tr><td><code>${escHtml(a.portal_code)}</code></td><td>${escHtml(a.title)}</td><td>${a.priority}</td><td>${a.boost_points}</td><td>${a.play_count}</td><td>${a.click_count}</td><td>${a.active ? 'Aktif' : 'Pasif'}</td><td><button class="btn btn-outline btn-xs ma-edit" data-id="${a.id}">Düzenle</button> <button class="btn btn-danger btn-xs ma-delete" data-id="${a.id}">Sil</button></td></tr>`).join('') : '<tr><td colspan="8" style="text-align:center;padding:28px">Henüz ses reklamı yok.</td></tr>'}
    </tbody></table></div></div>`;
  const updateFrequencyFields = () => {
    const randomMode = $('#ma-frequency-mode').value === 'random';
    $('#ma-interval-wrap').style.display = randomMode ? 'none' : '';
    $('#ma-random-wrap').style.display = randomMode ? '' : 'none';
  };
  $('#ma-frequency-mode')?.addEventListener('change', updateFrequencyFields);
  updateFrequencyFields();
  $('#ma-settings-save')?.addEventListener('click', async event => {
    const button = event.currentTarget, status = $('#ma-settings-status');
    button.disabled = true;
    status.textContent = 'Kaydediliyor…';
    try {
      await adminApi('/music-ad-settings', { method: 'PUT', body: JSON.stringify({
        mode: $('#ma-frequency-mode').value,
        interval: Number($('#ma-interval').value),
        random_frequency: $('#ma-random-frequency').value,
        ad_count: Number($('#ma-ad-count').value)
      }) });
      status.style.color = '';
      status.textContent = 'Kaydedildi';
    } catch (error) {
      status.textContent = error.message;
      status.style.color = 'var(--red2)';
    } finally {
      button.disabled = false;
    }
  });
  $('#ma-new')?.addEventListener('click', () => showMusicAdModal());
  main.querySelectorAll('.ma-edit').forEach(btn => btn.addEventListener('click', () => showMusicAdModal(ads.find(a => String(a.id) === btn.dataset.id))));
  main.querySelectorAll('.ma-delete').forEach(btn => btn.addEventListener('click', async () => { if (!await CigCigDialogs.confirm('Reklam silinsin mi?')) return; try { await adminApi('/music-ads/'+btn.dataset.id,{method:'DELETE'}); renderMusicAds(main); } catch(e) { toast(e.message,'error'); } }));
}
function showMusicAdModal(ad = null) {
  showModal(ad ? 'Ses Reklamını Düzenle' : 'Yeni Ses Reklamı', `<div class="form-group"><label>Reklam başlığı</label><input id="ma-title" value="${escHtml(ad?.title||'')}" /></div>
    <div class="form-group"><label>Site adresi</label><input id="ma-site" value="${escHtml(ad?.site_url||'')}" placeholder="https://ornek.com" /></div>
    <div class="form-row"><div class="form-group"><label>Öncelik</label><input id="ma-priority" type="number" value="${ad?.priority||0}" /></div><div class="form-group"><label>Boost puanı</label><input id="ma-boost" type="number" value="${ad?.boost_points||0}" /></div></div>
    <div class="form-group"><label>Ses dosyası ${ad ? '(değiştirmek için seçin)' : ''}</label><input id="ma-audio" type="file" accept="audio/*" /></div><div class="form-group"><label>Kapak görseli</label><input id="ma-cover" type="file" accept="image/*" /></div>
    <label class="checkbox-label" style="margin-bottom:16px"><input id="ma-active" type="checkbox" ${!ad || ad.active ? 'checked':''} /> Aktif</label><button id="ma-save" class="btn btn-primary" style="width:100%">Kaydet</button><div id="ma-err" class="form-error mt-4"></div>`);
  $('#ma-save')?.addEventListener('click', async () => { const fd=new FormData(); fd.append('title',$('#ma-title').value.trim()); fd.append('site_url',$('#ma-site').value.trim()); fd.append('priority',$('#ma-priority').value); fd.append('boost_points',$('#ma-boost').value); fd.append('active',$('#ma-active').checked); const au=$('#ma-audio').files[0], co=$('#ma-cover').files[0]; if(au)fd.append('audio',au); if(co)fd.append('cover',co); try { const r=await fetch('/api/admin/music-ads'+(ad?'/'+ad.id:''),{method:ad?'PUT':'POST',headers:{'X-Admin-Token':adminToken},body:fd}); const d=await r.json(); if(!r.ok)throw new Error(d.error||'Hata'); hideModal(); loadSection('music-ads'); }catch(e){$('#ma-err').textContent=e.message;} });
}

// ===== REALS REKLAMLARI =====
async function renderRealsAds(main) {
  let ads = [];
  try { ads = await adminApi('/reals-ads'); } catch (e) {
    main.innerHTML = `<div class="card"><div class="card-body" style="color:var(--red2)"><i class="fas fa-exclamation-circle"></i> ${escHtml(e.message)}</div></div>`;
    return;
  }
  const totalViews = ads.reduce((sum, ad) => sum + Number(ad.view_count || 0), 0);
  const totalClicks = ads.reduce((sum, ad) => sum + Number(ad.click_count || 0), 0);
  main.innerHTML = `<div class="ad-admin-page">
    <div class="ad-admin-hero"><div><span class="ad-admin-kicker">REALS MONETIZATION</span><h1><i class="fas fa-circle-play"></i> Reals Reklamları</h1><p>Akışın içine doğal biçimde giren, durdurulamayan video reklamlarını ve yayın sıklığını yönet.</p></div><button class="btn btn-primary" id="ra-new"><i class="fas fa-plus"></i> Yeni reklam</button></div>
    <div class="adm-stat-grid ad-admin-stats"><div class="adm-stat-card"><div class="adm-stat-icon" style="background:rgba(88,101,242,.14);color:#8b9aff"><i class="fas fa-layer-group"></i></div><div><b>${ads.length}</b><span>Toplam reklam</span></div></div><div class="adm-stat-card"><div class="adm-stat-icon" style="background:rgba(34,197,94,.14);color:#4ade80"><i class="fas fa-eye"></i></div><div><b>${totalViews.toLocaleString('tr-TR')}</b><span>Toplam görüntülenme</span></div></div><div class="adm-stat-card"><div class="adm-stat-icon" style="background:rgba(249,115,22,.14);color:#fb923c"><i class="fas fa-arrow-pointer"></i></div><div><b>${totalClicks.toLocaleString('tr-TR')}</b><span>Toplam tıklama</span></div></div></div>
    <div class="card ad-admin-table-card"><div class="table-wrap"><table><thead><tr><th>Reklam</th><th>Panel ID</th><th>Yayın kuralı</th><th>Görüntülenme</th><th>Tıklama</th><th>Etkileşim</th><th>Durum</th><th>İşlemler</th></tr></thead><tbody id="ra-tbody"></tbody></table></div></div>
  </div>`;
  const ruleText = ad => ad.frequency_mode === 'time'
    ? `Her ${ad.frequency_value} ${ad.frequency_unit === 'hours' ? 'saat' : 'dakika'}`
    : `Her ${ad.frequency_value} Reals`;
  const renderTable = list => {
    const tbody = $('#ra-tbody'); if (!tbody) return;
    tbody.innerHTML = list.length ? list.map(ad => `<tr>
      <td><div class="ad-table-title">${ad.cover_url ? `<img src="${escHtml(ad.cover_url)}" alt="" />` : '<span class="ad-table-placeholder"><i class="fas fa-circle-play"></i></span>'}<div><strong>${escHtml(ad.title)}</strong><small>${escHtml(ad.site_url || '')}</small></div></div></td>
      <td><code>${escHtml(ad.portal_code)}</code><small class="ad-id-label">#${ad.id}</small></td>
      <td><span class="ad-rule-chip"><i class="fas fa-clock"></i> ${ruleText(ad)}</span></td>
      <td><strong>${Number(ad.view_count || 0).toLocaleString('tr-TR')}</strong></td>
      <td><strong>${Number(ad.click_count || 0).toLocaleString('tr-TR')}</strong></td>
      <td><span class="ad-mini-stat"><i class="fas fa-heart"></i> ${ad.like_count || 0}</span><span class="ad-mini-stat"><i class="fas fa-comment"></i> ${ad.comment_count || 0}</span></td>
      <td>${ad.active ? '<span class="badge badge-green">Aktif</span>' : '<span class="badge badge-red">Pasif</span>'}</td>
      <td><div class="ad-action-row"><button class="btn btn-outline btn-xs ra-edit" data-id="${ad.id}"><i class="fas fa-pen"></i> Düzenle</button><button class="btn btn-danger btn-xs ra-delete" data-id="${ad.id}"><i class="fas fa-trash"></i></button></div></td>
    </tr>`).join('') : '<tr><td colspan="8" class="ad-empty-cell"><i class="fas fa-bullhorn"></i><strong>Henüz Reals reklamı yok</strong><span>İlk reklamı ekleyerek akışta görünür hale getirin.</span></td></tr>';
  };
  renderTable(ads);
  $('#ra-new')?.addEventListener('click', () => showRealsAdModal());
  main.querySelectorAll('.ra-edit').forEach(btn => btn.addEventListener('click', () => showRealsAdModal(ads.find(ad => String(ad.id) === btn.dataset.id))));
  main.querySelectorAll('.ra-delete').forEach(btn => btn.addEventListener('click', async () => {
    if (!await CigCigDialogs.confirm('Bu Reals reklamı silinsin mi?')) return;
    try { await adminApi('/reals-ads/' + btn.dataset.id, { method: 'DELETE' }); toast('Reals reklamı silindi'); renderRealsAds(main); } catch (e) { toast(e.message, 'error'); }
  }));
}

function showRealsAdModal(ad = null) {
  const isEdit = !!ad;
  const mode = ad?.frequency_mode || 'count';
  const unit = ad?.frequency_unit || 'minutes';
  showModal(isEdit ? 'Reals Reklamını Düzenle' : 'Yeni Reals Reklamı', `<div class="ad-form-shell">
    <div class="ad-form-intro"><i class="fas fa-circle-play"></i><div><strong>${isEdit ? 'Reklam ayarlarını güncelle' : 'Akışa yeni reklam ekle'}</strong><span>Reklam kullanıcı tarafından durdurulamaz; başlık üzerinden hedef sayfaya gidilir.</span></div></div>
    <div class="form-group"><label>Başlık *</label><input id="ra-title" maxlength="120" value="${escHtml(ad?.title || '')}" placeholder="Örn. Yaz fırsatları" /></div>
    <div class="form-group"><label>Açıklama</label><textarea id="ra-description" rows="3" maxlength="2000">${escHtml(ad?.description || '')}</textarea></div>
    <div class="form-group"><label>Başlığa tıklanınca açılacak link *</label><input id="ra-site" type="url" value="${escHtml(ad?.site_url || '')}" placeholder="https://ornek.com" /></div>
    <div class="form-row"><div class="form-group"><label>Reklam videosu ${isEdit ? '(değiştirmek için seçin)' : '*'}</label><input id="ra-video" type="file" accept="video/*" /></div><div class="form-group"><label>Kapak görseli</label><input id="ra-cover" type="file" accept="image/*" /></div></div>
    <div class="form-row"><div class="form-group"><label>Gösterim türü</label><select id="ra-mode"><option value="count" ${mode === 'count' ? 'selected' : ''}>Reals sayısına göre</option><option value="time" ${mode === 'time' ? 'selected' : ''}>Zamana göre</option></select></div><div class="form-group"><label id="ra-value-label">${mode === 'count' ? 'Kaç Reals sonra?' : 'Ne kadar sonra?'}</label><input id="ra-value" type="number" min="1" max="100000" value="${Number(ad?.frequency_value) || 3}" /></div></div>
    <div class="form-group" id="ra-unit-wrap" ${mode === 'count' ? 'hidden' : ''}><label>Zaman birimi</label><select id="ra-unit"><option value="minutes" ${unit === 'minutes' ? 'selected' : ''}>Dakika</option><option value="hours" ${unit === 'hours' ? 'selected' : ''}>Saat</option></select></div>
    <div class="form-row"><div class="form-group"><label>Öncelik</label><input id="ra-priority" type="number" value="${Number(ad?.priority) || 0}" /></div><div class="form-group"><label>Durum</label><label class="checkbox-label"><input id="ra-active" type="checkbox" ${!ad || ad.active ? 'checked' : ''} /> Akışta yayınla</label></div></div>
    <label class="checkbox-label"><input id="ra-likes" type="checkbox" ${!ad || ad.show_likes ? 'checked' : ''} /> Beğeniler açık</label><label class="checkbox-label"><input id="ra-comments" type="checkbox" ${!ad || ad.allow_comments ? 'checked' : ''} /> Yorumlar açık</label>
    <button class="btn btn-primary" id="ra-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> ${isEdit ? 'Değişiklikleri kaydet' : 'Reklamı oluştur'}</button><div id="ra-error" class="form-error mt-4"></div>
  </div>`);
  $('#ra-mode')?.addEventListener('change', e => {
    const timed = e.target.value === 'time';
    $('#ra-value-label').textContent = timed ? 'Ne kadar sonra?' : 'Kaç Reals sonra?';
    $('#ra-unit-wrap').hidden = !timed;
  });
  $('#ra-save')?.addEventListener('click', async () => {
    const btn = $('#ra-save'); btn.disabled = true;
    const fd = new FormData();
    fd.append('title', $('#ra-title').value.trim()); fd.append('description', $('#ra-description').value.trim()); fd.append('site_url', $('#ra-site').value.trim());
    fd.append('frequency_mode', $('#ra-mode').value); fd.append('frequency_value', $('#ra-value').value); fd.append('frequency_unit', $('#ra-unit')?.value || 'reals'); fd.append('priority', $('#ra-priority').value); fd.append('active', $('#ra-active').checked); fd.append('show_likes', $('#ra-likes').checked); fd.append('allow_comments', $('#ra-comments').checked);
    const video = $('#ra-video').files[0], cover = $('#ra-cover').files[0]; if (video) fd.append('video', video); if (cover) fd.append('cover', cover);
    try { const response = await fetch('/api/admin/reals-ads' + (isEdit ? '/' + ad.id : ''), { method: isEdit ? 'PUT' : 'POST', headers: { 'X-Admin-Token': adminToken }, body: fd }); const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Reklam kaydedilemedi'); hideModal(); toast(isEdit ? 'Reklam güncellendi' : `Reklam oluşturuldu · Panel ID: ${data.portal_code}`); loadSection('reals-ads'); } catch (e) { $('#ra-error').textContent = e.message; } finally { btn.disabled = false; }
  });
}

// ===== VIDEO ADS =====
async function renderVideoAds(main) {
  let ads = [];
  try { ads = await adminApi('/video-ads'); } catch (e) {
    main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-bullhorn"></i></div> Video Reklamları</div></div><div class="card"><div class="card-body" style="color:var(--red2);padding:20px"><i class="fas fa-exclamation-circle"></i> ${escHtml(e.message)}</div></div>`;
    return;
  }
  main.innerHTML = `
    <div class="adm-section-header" style="align-items:center">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-bullhorn"></i></div> Video Reklamları <span style="font-size:13px;font-weight:400;color:var(--text2)">(${ads.length})</span></div>
      <button class="btn btn-primary btn-sm" id="add-video-ad-btn"><i class="fas fa-plus"></i> Yeni Reklam</button>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>ID</th><th>Başlık</th><th>Site</th><th>Öncelik</th><th>Zaman</th><th>Durum</th><th>İşlem</th></tr></thead>
          <tbody id="video-ads-tbody"></tbody>
        </table>
      </div>
    </div>`;

  const renderTable = list => {
    const tbody = $('#video-ads-tbody'); if (!tbody) return;
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text3);padding:32px">Reklam bulunamadı</td></tr>'; return; }
    tbody.innerHTML = list.map(ad => `<tr>
      <td style="color:var(--text3);font-size:12px">#${ad.id}</td>
      <td style="max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escHtml(ad.title)}">${escHtml(ad.title)}</td>
      <td style="max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escHtml(ad.site_url)}"><a href="${escHtml(ad.site_url)}" target="_blank" rel="noopener noreferrer">${escHtml(ad.site_url)}</a></td>
      <td style="color:var(--text3);font-size:12px">${ad.priority || 0}</td>
      <td style="color:var(--text3);font-size:12px">${ad.display_after_seconds || 0}s</td>
      <td style="color:var(--text3);font-size:12px">${ad.active?'<span class="badge badge-green">Aktif</span>':'<span class="badge badge-red">Pasif</span>'}</td>
      <td>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn btn-outline btn-xs edit-ad-btn" data-id="${ad.id}">Düzenle</button>
          <button class="btn btn-danger btn-xs delete-ad-btn" data-id="${ad.id}">Sil</button>
        </div>
      </td>
    </tr>`).join('');
    tbody.querySelectorAll('.edit-ad-btn').forEach(btn => btn.addEventListener('click', () => {
      const ad = ads.find(x => x.id == btn.dataset.id);
      if (ad) showVideoAdModal(ad);
    }));
    tbody.querySelectorAll('.delete-ad-btn').forEach(btn => btn.addEventListener('click', async () => {
      if (!await CigCigDialogs.confirm('Bu reklamı silmek istediğine emin misin?')) return;
      try { await adminApi('/video-ads/' + btn.dataset.id, { method:'DELETE' }); toast('Reklam silindi'); ads = ads.filter(x => x.id != btn.dataset.id); renderTable(ads); }
      catch (e) { toast(e.message,'error'); }
    }));
  };

  renderTable(ads);
  $('#add-video-ad-btn')?.addEventListener('click', () => showVideoAdModal());
}

function showVideoAdModal(ad = {}) {
  const isEdit = !!ad.id;
  showModal(`${isEdit ? 'Reklam Düzenle' : 'Yeni Reklam'}`, `
    <div class="form-group"><label>Başlık</label><input id="va-title" value="${escHtml(ad.title||'')}" /></div>
    <div class="form-group"><label>Reklam Videosu</label><input type="file" id="va-video-file" accept="video/*" /></div>
    <div class="form-group"><label>Site Linki</label><input id="va-site-url" value="${escHtml(ad.site_url||'')}" placeholder="https://ornek.com" /></div>
    <div class="form-group"><label>Konum</label>
      <select id="va-position">
        <option value="bottom-right" ${ad.position==='bottom-right'?'selected':''}>Sağ Alt</option>
        <option value="bottom-left" ${ad.position==='bottom-left'?'selected':''}>Sol Alt</option>
        <option value="top-right" ${ad.position==='top-right'?'selected':''}>Sağ Üst</option>
        <option value="top-left" ${ad.position==='top-left'?'selected':''}>Sol Üst</option>
      </select>
    </div>
    <div class="form-group"><label>Sıralama Önceliği</label><input id="va-priority" type="number" value="${escHtml(ad.priority||0)}" /></div>
    <div class="form-group"><label>Gösterim Süresi (sn)</label><input id="va-display-after" type="number" min="0" value="${escHtml(ad.display_after_seconds||0)}" /></div>
    <div class="form-group"><label>Aktif</label><label class="checkbox-label"><input type="checkbox" id="va-active" ${ad.active? 'checked' : ''} /> Aktif</label></div>
    <button class="btn btn-primary" id="va-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Kaydet</button>
    <div id="va-msg" class="form-error mt-4"></div>
  `);

  document.getElementById('va-save').addEventListener('click', async () => {
    const btn = document.getElementById('va-save'); btn.disabled=true; btn.innerHTML='<div class="spinner" style="width:14px;height:14px"></div> Kaydediliyor...';
    try {
      const file = document.getElementById('va-video-file').files[0];
      let videoUrl = ad.video_url || '';
      if (file) {
        const fd = new FormData(); fd.append('file', file);
        const uploadRes = await fetch('/api/admin/upload-video', { method:'POST', headers:{'X-Admin-Token':adminToken}, body: fd });
        const data = await uploadRes.json();
        if (!uploadRes.ok) throw new Error(data.error || 'Reklam videosu yüklenemedi');
        videoUrl = data.url;
      }
      const payload = {
        title: document.getElementById('va-title').value.trim(),
        video_url: videoUrl,
        site_url: document.getElementById('va-site-url').value.trim(),
        position: document.getElementById('va-position').value,
        priority: parseInt(document.getElementById('va-priority').value, 10) || 0,
        display_after_seconds: parseInt(document.getElementById('va-display-after').value, 10) || 0,
        active: document.getElementById('va-active').checked
      };
      if (!payload.title || !payload.video_url) throw new Error('Başlık ve reklam videosu gereklidir');
      if (isEdit) {
        await adminApi('/video-ads/' + ad.id, { method:'PUT', body: JSON.stringify(payload) });
      } else {
        await adminApi('/video-ads', { method:'POST', body: JSON.stringify(payload) });
      }
      toast('Reklam kaydedildi'); hideModal(); loadSection('video-ads');
    } catch (e) { document.getElementById('va-msg').textContent = e.message; }
    finally { btn.disabled=false; btn.innerHTML='<i class="fas fa-save"></i> Kaydet'; }
  });
}

// ===== ARTISTS =====
async function renderArtists(main) {
  let artists = [];
  try { artists = await adminApi('/artists'); } catch (e) {
    main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-microphone-alt"></i></div> Artistler</div></div><div class="card"><div class="card-body" style="color:var(--red2);padding:20px"><i class="fas fa-exclamation-circle"></i> ${escHtml(e.message)}</div></div>`;
    return;
  }

  const renderTable = (list) => {
    const tbody = $('#artists-tbody'); if (!tbody) return;
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text3);padding:32px"><i class="fas fa-microphone-slash" style="font-size:28px;margin-bottom:8px;display:block"></i>Artist bulunamadı</td></tr>`;
      return;
    }
    tbody.innerHTML = list.map(a => `<tr>
      <td>
        <div style="display:flex;align-items:center;gap:10px">
          ${a.avatar ? `<img src="${escHtml(a.avatar)}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;border:2px solid var(--border-red)" />`
            : `<div style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,var(--red),#7f1d1d);display:flex;align-items:center;justify-content:center;color:#fff;font-size:14px"><i class="fas fa-microphone-alt"></i></div>`}
          <div>
            <div style="font-weight:600;font-size:13px">${escHtml(a.username)}</div>
            ${a.artist_display_name ? `<div style="font-size:11px;color:var(--text3)">${escHtml(a.artist_display_name)}</div>` : ''}
          </div>
        </div>
      </td>
      <td style="font-size:12px;color:var(--text2)">${escHtml(a.artist_genre||'—')}</td>
      <td>
        <div style="font-size:13px;font-weight:600;color:var(--purple)">${a.song_count||0}</div>
        <div style="font-size:10px;color:var(--text3)">${Number(a.total_plays||0).toLocaleString('tr-TR')} dinlenme</div>
      </td>
      <td style="font-size:11px;color:var(--text3)">${a.artist_since ? formatDate(a.artist_since) : '—'}</td>
      <td>${a.banned ? '<span class="badge badge-red"><i class="fas fa-ban"></i> Banlı</span>' : '<span class="badge badge-green"><i class="fas fa-check"></i> Aktif</span>'}</td>
      <td>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <button class="btn btn-blue btn-xs view-artist-songs-btn" data-id="${a.id}" data-name="${escHtml(a.username)}" title="Müziklerini Gör"><i class="fas fa-music"></i> Müzikler</button>
          <button class="btn btn-outline btn-xs edit-artist-btn" data-id="${a.id}" title="Bilgileri Düzenle"><i class="fas fa-edit"></i></button>
          <button class="btn btn-danger btn-xs revoke-artist-btn" data-id="${a.id}" data-name="${escHtml(a.username)}" title="Artist Rozetini Kaldır"><i class="fas fa-microphone-slash"></i></button>
        </div>
      </td>
    </tr>`).join('');

    tbody.querySelectorAll('.view-artist-songs-btn').forEach(btn => {
      btn.addEventListener('click', () => showArtistSongsModal(btn.dataset.id, btn.dataset.name));
    });
    tbody.querySelectorAll('.edit-artist-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const a = artists.find(x => x.id == btn.dataset.id);
        if (a) showEditArtistModal(a, artists, renderTable);
      });
    });
    tbody.querySelectorAll('.revoke-artist-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!await CigCigDialogs.confirm(`${btn.dataset.name} kullanıcısının artist rozeti kaldırılsın mı?`)) return;
        try {
          await adminApi('/artists/'+btn.dataset.id, { method:'PUT', body:JSON.stringify({ is_artist: 0 }) });
          toast('Artist rozeti kaldırıldı');
          artists = artists.filter(a => a.id != btn.dataset.id);
          renderTable(artists);
        } catch(e) { toast(e.message, 'error'); }
      });
    });
  };

  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title">
        <div class="icon-pill"><i class="fas fa-microphone-alt"></i></div>
        Artistler
        <span style="font-size:13px;font-weight:400;color:var(--text2)">(${artists.length})</span>
      </div>
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <button type="button" class="btn btn-primary" id="artist-grant-open"><i class="fas fa-user-plus"></i> Artist ver</button>
        <div class="adm-search"><i class="fas fa-search"></i><input type="text" id="artist-search" placeholder="Artist veya kullanıcı ara..." style="min-width:240px" /></div>
      </div>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
      <thead><tr><th>Artist</th><th>Tür</th><th>Müzikler</th><th>Artist'ten beri</th><th>Durum</th><th>İşlem</th></tr></thead>
          <tbody id="artists-tbody"></tbody>
        </table>
      </div>
    </div>`;

  renderTable(artists);
  $('#artist-search').addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    renderTable(artists.filter(a =>
      a.username.toLowerCase().includes(q) ||
      (a.artist_display_name||'').toLowerCase().includes(q) ||
      (a.artist_genre||'').toLowerCase().includes(q)
    ));
  });

  $('#artist-grant-open')?.addEventListener('click', () => {
    showModal('Artist yetkisi ver', `
      <div class="form-group">
        <label for="artist-candidate-search">Kullanıcı ara</label>
        <input type="search" id="artist-candidate-search" placeholder="Kullanıcı adı veya görünen ad..." autocomplete="off" />
      </div>
      <div id="artist-candidate-results" aria-live="polite"><div class="loading-center" style="padding:20px"><div class="spinner"></div></div></div>
    `);
    const results = $('#artist-candidate-results');
    let requestId = 0;
    const searchCandidates = async search => {
      const currentRequest = ++requestId;
      results.innerHTML = '<div class="loading-center" style="padding:20px"><div class="spinner"></div></div>';
      try {
        const users = await adminApi('/artists/candidates?q=' + encodeURIComponent(search));
        if (currentRequest !== requestId || !results.isConnected) return;
        results.innerHTML = users.length ? `<div style="display:grid;gap:8px;max-height:360px;overflow:auto">${users.map(user => `
          <div style="display:flex;align-items:center;gap:10px;padding:8px;border:1px solid var(--border);border-radius:10px">
            ${user.avatar ? `<img src="${escHtml(user.avatar)}" alt="" style="width:36px;height:36px;border-radius:50%;object-fit:cover" />` : '<span class="avatar-sm avatar-placeholder"><i class="fas fa-user"></i></span>'}
            <span style="flex:1;min-width:0"><strong>${escHtml(user.nickname || user.username)}</strong><small style="display:block;color:var(--text3)">@${escHtml(user.username)}</small></span>
            <button type="button" class="btn btn-primary btn-xs grant-artist-btn" data-id="${escHtml(user.id)}" data-username="${escHtml(user.username)}"><i class="fas fa-microphone"></i> Ver</button>
          </div>`).join('')}</div>` : '<div class="empty-state" style="padding:20px"><i class="fas fa-user-slash"></i><p>Artist olmayan kullanıcı bulunamadı.</p></div>';
      } catch (error) {
        if (currentRequest !== requestId || !results.isConnected) return;
        results.innerHTML = `<div class="card-body" style="color:var(--red2);padding:16px">${escHtml(error.message || 'Kullanıcılar yüklenemedi.')}</div>`;
      }
    };
    let searchTimer;
    $('#artist-candidate-search')?.addEventListener('input', event => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => searchCandidates(event.target.value.trim()), 250);
    });
    results.addEventListener('click', async event => {
      const button = event.target.closest('.grant-artist-btn');
      if (!button) return;
      button.disabled = true;
      try {
        await adminApi('/artists/' + encodeURIComponent(button.dataset.id), {
          method: 'PUT',
          body: JSON.stringify({ is_artist: 1 })
        });
        toast(`@${button.dataset.username} kullanıcısına artist yetkisi verildi`);
        hideModal();
        await renderArtists(main);
      } catch (error) {
        button.disabled = false;
        toast(error.message || 'Artist yetkisi verilemedi.', 'error');
      }
    });
    searchCandidates('');
  });
}

async function showArtistSongsModal(artistId, artistName) {
  showModal(`🎵 ${artistName} — Müzikler`, `<div class="loading-center" style="padding:40px"><div class="spinner"></div></div>`);
  let songs = [];
  try { songs = await adminApi('/artists/'+artistId+'/songs'); } catch(e) {
    $('#modal-body').innerHTML = `<div style="color:var(--red2);padding:20px">${escHtml(e.message)}</div>`; return;
  }

  const renderSongs = (list) => {
    const wrap = $('#artist-songs-wrap'); if (!wrap) return;
    if (!list.length) {
      wrap.innerHTML = '<div style="text-align:center;color:var(--text3);padding:32px"><i class="fas fa-music" style="font-size:28px;margin-bottom:8px;display:block"></i>Müzik yok</div>';
      return;
    }
    wrap.innerHTML = list.map(s => {
      const isBanned = s.status === 'suspended';
      const banExpired = s.ban_until && new Date(s.ban_until) < new Date();
      return `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border)">
        ${s.cover_url
          ? `<img src="${escHtml(s.cover_url)}" style="width:44px;height:44px;border-radius:8px;object-fit:cover;flex-shrink:0" />`
          : `<div style="width:44px;height:44px;border-radius:8px;background:var(--bg4);display:flex;align-items:center;justify-content:center;flex-shrink:0;color:var(--text3)"><i class="fas fa-music"></i></div>`}
        <div style="flex:1;min-width:0">
          <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escHtml(s.title)}</div>
          <div style="font-size:11px;color:var(--text2);margin-top:2px">
            ${escHtml(s.artist_name)}${s.genre ? ` · ${escHtml(s.genre)}` : ''} · ${s.play_count} dinlenme
          </div>
          ${isBanned ? `<div style="font-size:10px;color:var(--red2);margin-top:2px">
            <i class="fas fa-ban"></i> ${escHtml(s.ban_reason||'Ban')}
            ${s.ban_until && !banExpired
              ? ` · <span style="color:var(--orange)">${new Date(s.ban_until).toLocaleDateString('tr-TR')} tarihine kadar</span>`
              : s.ban_until ? ' <span style="color:var(--text3)">(süresi doldu)</span>' : ' <span style="color:var(--text3)">(kalıcı)</span>'}
          </div>` : ''}
        </div>
        <div style="display:flex;gap:4px;align-items:center;flex-shrink:0">
          ${isBanned && !banExpired
            ? `<button class="btn btn-green btn-xs song-unban-btn" data-id="${s.id}"><i class="fas fa-unlock"></i> Banı Kaldır</button>`
            : `<button class="btn btn-danger btn-xs song-ban-btn" data-id="${s.id}" data-title="${escHtml(s.title)}"><i class="fas fa-ban"></i> Ban</button>`}
          <span style="font-size:10px;color:var(--text3)">${timeAgo(s.created_at)}</span>
        </div>
      </div>`;
    }).join('');

    wrap.querySelectorAll('.song-ban-btn').forEach(btn => {
      btn.addEventListener('click', () => showSongBanModal(btn.dataset.id, btn.dataset.title, songs, renderSongs));
    });
    wrap.querySelectorAll('.song-unban-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!await CigCigDialogs.confirm('Banı kaldırmak istediğine emin misin?')) return;
        try {
          await adminApi('/songs/'+btn.dataset.id+'/unban', { method:'POST' });
          toast('Ban kaldırıldı');
          const s = songs.find(x => x.id == btn.dataset.id);
          if (s) { s.status = 'active'; s.ban_reason = ''; s.ban_until = null; }
          renderSongs(songs);
        } catch(e) { toast(e.message, 'error'); }
      });
    });
  };

  $('#modal-body').innerHTML = `
    <div style="margin-bottom:12px;display:flex;align-items:center;justify-content:space-between">
      <span style="font-size:12px;color:var(--text2)">${songs.length} müzik</span>
      <div class="adm-search" style="max-width:200px"><i class="fas fa-search"></i><input id="asong-search" type="text" placeholder="Ara..." style="min-width:0" /></div>
    </div>
    <div id="artist-songs-wrap"></div>`;
  renderSongs(songs);

  $('#asong-search').addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    renderSongs(songs.filter(s => s.title.toLowerCase().includes(q) || s.artist_name.toLowerCase().includes(q)));
  });
}

function showSongBanModal(songId, songTitle, songs, renderSongs) {
  showModal(`🚫 Müzik Banla — ${songTitle}`, `
    <div style="background:rgba(220,38,38,0.07);border:1px solid var(--border-red);border-radius:10px;padding:14px;margin-bottom:16px;font-size:12px;color:var(--text2)">
      <i class="fas fa-info-circle" style="color:var(--red2);margin-right:6px"></i>
      Ban uygulanan müzik dinleyicilere gösterilmez. Süreli ban bitince otomatik aktife döner.
    </div>
    <div class="form-group">
      <label>Ban Sebebi</label>
      <input id="ban-reason" placeholder="Telif ihlali, uygunsuz içerik..." />
    </div>
    <div class="form-group">
      <label>Ban Süresi</label>
      <select id="ban-duration">
        <option value="0">Kalıcı (elle kaldırana kadar)</option>
        <option value="1">1 Gün</option>
        <option value="3">3 Gün</option>
        <option value="7">7 Gün</option>
        <option value="14">14 Gün</option>
        <option value="30">30 Gün</option>
        <option value="custom">Özel Gün Sayısı...</option>
      </select>
    </div>
    <div id="custom-days-wrap" class="form-group hidden">
      <label>Gün Sayısı</label>
      <input id="custom-days" type="number" min="1" placeholder="Örn: 60" />
    </div>
    <div id="ban-preview" style="font-size:12px;margin-bottom:16px;padding:8px 12px;border-radius:8px;background:var(--bg4)"></div>
    <div style="display:flex;gap:8px">
      <button class="btn btn-outline" id="ban-cancel-btn" style="flex:1;justify-content:center">İptal</button>
      <button class="btn btn-primary" id="ban-confirm-btn" style="flex:1;justify-content:center"><i class="fas fa-ban"></i> Banı Uygula</button>
    </div>
    <div id="ban-err" class="form-error mt-4"></div>
  `);

  const updatePreview = () => {
    const d = $('#ban-duration').value;
    const days = d === 'custom' ? parseInt($('#custom-days')?.value)||0 : parseInt(d);
    const p = $('#ban-preview');
    if (!p) return;
    if (!days) {
      p.innerHTML = '<i class="fas fa-infinity" style="color:var(--red2);margin-right:6px"></i><span style="color:var(--red2)">Kalıcı ban — admin elle kaldırana kadar devam eder</span>';
    } else {
      const until = new Date(Date.now() + days * 86400000);
      p.innerHTML = `<i class="fas fa-clock" style="color:var(--orange);margin-right:6px"></i><span style="color:var(--orange)">Bitiş: ${until.toLocaleDateString('tr-TR', {day:'2-digit',month:'long',year:'numeric'})}</span>`;
    }
  };
  updatePreview();

  $('#ban-duration').addEventListener('change', () => {
    $('#custom-days-wrap').classList.toggle('hidden', $('#ban-duration').value !== 'custom');
    updatePreview();
  });
  $('#custom-days')?.addEventListener('input', updatePreview);
  $('#ban-cancel-btn').addEventListener('click', hideModal);

  $('#ban-confirm-btn').addEventListener('click', async () => {
    const btn = $('#ban-confirm-btn'); const err = $('#ban-err');
    const reason = $('#ban-reason').value.trim();
    const d = $('#ban-duration').value;
    const days = d === 'custom' ? parseInt($('#custom-days')?.value)||0 : parseInt(d);
    if (!reason) { err.textContent = 'Ban sebebi zorunlu'; return; }
    btn.disabled = true; btn.innerHTML = '<div class="spinner" style="width:14px;height:14px"></div>';
    try {
      await adminApi('/songs/'+songId+'/ban', { method:'POST', body:JSON.stringify({ reason, duration_days: days }) });
      toast('Müziğe ban uygulandı');
      hideModal();
      const s = songs.find(x => x.id == songId);
      if (s) { s.status='suspended'; s.ban_reason=reason; s.ban_until=days>0?new Date(Date.now()+days*86400000).toISOString():null; }
      if (renderSongs) renderSongs(songs);
    } catch(e) { err.textContent=e.message; btn.disabled=false; btn.innerHTML='<i class="fas fa-ban"></i> Banı Uygula'; }
  });
}

function showEditArtistModal(artist, list, renderTable) {
  showModal(`✏️ Artist Düzenle — ${escHtml(artist.username)}`, `
    <div style="display:flex;align-items:center;gap:12px;padding:12px;background:var(--bg4);border-radius:10px;margin-bottom:16px">
      ${artist.avatar
        ? `<img src="${escHtml(artist.avatar)}" style="width:44px;height:44px;border-radius:50%;object-fit:cover" />`
        : `<div style="width:44px;height:44px;border-radius:50%;background:linear-gradient(135deg,var(--red),#7f1d1d);display:flex;align-items:center;justify-content:center;color:#fff;font-size:16px"><i class="fas fa-microphone-alt"></i></div>`}
      <div>
        <div style="font-weight:700">${escHtml(artist.username)}</div>
        <div style="font-size:11px;color:var(--text3)">Artist'ten beri: ${artist.artist_since ? formatDate(artist.artist_since) : '—'}</div>
      </div>
    </div>
    <div class="form-group">
      <label>Sahne Adı / Display Name</label>
      <input id="ea-display" value="${escHtml(artist.artist_display_name||'')}" placeholder="Kullanıcı adından farklı sanatçı adı..." />
    </div>
    <div class="form-row">
      <div class="form-group">
        <label>Müzik Türü</label>
        <input id="ea-genre" value="${escHtml(artist.artist_genre||'')}" placeholder="Pop, Rock, Hip-Hop..." />
      </div>
      <div class="form-group">
        <label>Website / Sosyal Medya</label>
        <input id="ea-website" value="${escHtml(artist.artist_website||'')}" placeholder="https://..." />
      </div>
    </div>
    <div class="form-group">
      <label>Artist Bio</label>
      <textarea id="ea-bio" rows="3" placeholder="Artist hakkında kısa açıklama...">${escHtml(artist.artist_bio||'')}</textarea>
    </div>
    <div style="background:rgba(220,38,38,0.07);border:1px solid var(--border-red);border-radius:10px;padding:12px;margin-bottom:16px">
      <label class="checkbox-label" style="margin:0">
        <input type="checkbox" id="ea-is-artist" ${artist.is_artist ? 'checked' : ''} />
        <span><i class="fas fa-microphone-alt" style="color:var(--red2);margin-right:6px"></i> Artist rozeti aktif</span>
      </label>
      <div style="font-size:11px;color:var(--text3);margin-top:6px;margin-left:26px">Rozeti kaldırırsan kullanıcı yeni müzik yükleyemez. Mevcut müzikler silinmez.</div>
    </div>
    <button class="btn btn-primary" id="ea-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Kaydet</button>
    <div id="ea-err" class="form-error mt-4"></div>
  `);

  $('#ea-save').addEventListener('click', async () => {
    const btn = $('#ea-save'); const err = $('#ea-err');
    btn.disabled=true; btn.innerHTML='<div class="spinner" style="width:14px;height:14px"></div> Kaydediliyor...';
    try {
      const body = {
        artist_display_name: $('#ea-display').value.trim(),
        artist_genre: $('#ea-genre').value.trim(),
        artist_website: $('#ea-website').value.trim(),
        artist_bio: $('#ea-bio').value.trim(),
        is_artist: $('#ea-is-artist').checked ? 1 : 0
      };
      await adminApi('/artists/'+artist.id, { method:'PUT', body:JSON.stringify(body) });
      toast('Artist bilgileri güncellendi');
      const idx = list.findIndex(a => a.id == artist.id);
      if (idx !== -1) {
        if (!body.is_artist) { list.splice(idx, 1); }
        else { list[idx] = { ...list[idx], ...body }; }
      }
      hideModal();
      if (renderTable) renderTable(list);
    } catch(e) { err.textContent=e.message; btn.disabled=false; btn.innerHTML='<i class="fas fa-save"></i> Kaydet'; }
  });
}

// ===== LEVELS =====
async function renderLevels(main) {
  let levels = [];
  try { levels = await adminApi('/levels'); } catch (e) {
    main.innerHTML = `<p style="color:var(--red2);padding:20px">${e.message}</p>`; return;
  }
  const canManageLevels = adminProfile?.is_super_admin || hasPermission('can_manage_levels');
  const renderTable = () => {
    const tbody = $('#levels-tbody'); if (!tbody) return;
    if (!levels.length) { tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text3);padding:32px">Seviye yok</td></tr>'; return; }
    tbody.innerHTML = levels.map(l => `<tr>
      <td><span style="font-size:18px"><i class="${escHtml(l.icon||'fas fa-star')}" style="color:${escHtml(l.color||'#aaa')}"></i></span></td>
      <td style="font-weight:600">${escHtml(l.name)}</td>
      <td><span class="badge" style="background:${escHtml(l.color||'#666')};color:#fff;border:none">${escHtml(l.color||'—')}</span></td>
      <td style="font-size:12px;color:var(--text2)">
        Forum: ${l.min_forums||0} / Kitap: ${l.min_books||0} / Yorum: ${l.min_comments||0}
        ${l.require_any ? '<span class="badge badge-blue" style="margin-left:4px">veya</span>' : '<span class="badge badge-gray" style="margin-left:4px">ve</span>'}
      </td>
      <td style="font-size:12px;color:var(--text2)">${l.order_num}</td>
      <td>
        <div style="display:flex;gap:4px">
          ${canManageLevels ? `<button class="btn btn-outline btn-xs edit-level-btn" data-id="${l.id}" title="Düzenle"><i class="fas fa-edit"></i></button><button class="btn btn-danger btn-xs del-level-btn" data-id="${l.id}"><i class="fas fa-trash"></i></button>` : '<span style="color:var(--text3);font-size:12px"><i class="fas fa-eye"></i> Sadece görüntüleme</span>'}
        </div>
      </td>
    </tr>`).join('');
    tbody.querySelectorAll('.edit-level-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const l = levels.find(x => x.id == btn.dataset.id); if (!l) return;
        showModal(`✏️ Seviye Düzenle — ${l.name}`, `
          <div class="form-group"><label>İsim</label><input id="elv-name" value="${escHtml(l.name)}" /></div>
          <div class="form-row">
            <div class="form-group"><label>Min. Forum</label><input id="elv-forums" type="number" value="${l.min_forums||0}" /></div>
            <div class="form-group"><label>Min. Kitap</label><input id="elv-books" type="number" value="${l.min_books||0}" /></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Min. Yorum</label><input id="elv-comments" type="number" value="${l.min_comments||0}" /></div>
            <div class="form-group"><label>Min. Kitap Sayfası</label><input id="elv-pages" type="number" value="${l.min_book_pages||0}" /></div>
          </div>
          <div class="form-group">
            <label class="checkbox-label" style="margin:0">
              <input type="checkbox" id="elv-require-any" style="width:auto" ${l.require_any ? 'checked' : ''} />
              <div>
                <span style="font-weight:600;font-size:13px">Herhangi birini tamamlayınca atla</span>
                <div style="font-size:11px;color:var(--text3);margin-top:2px">İşaretliyse konu, kitap veya yorumdan birini yapan atlar.</div>
              </div>
            </label>
          </div>
          <div id="elv-err" class="form-error"></div>
          <button class="btn btn-primary" id="elv-save" style="width:100%;justify-content:center;margin-top:12px"><i class="fas fa-save"></i> Kaydet</button>
        `);
        $('#elv-save').addEventListener('click', async () => {
          const btn2 = $('#elv-save'); const err = $('#elv-err');
          btn2.disabled=true; btn2.innerHTML='<div class="spinner" style="width:14px;height:14px"></div>';
          try {
            const body = {
              name: $('#elv-name').value.trim() || l.name,
              min_forums: +$('#elv-forums').value,
              min_books: +$('#elv-books').value,
              min_comments: +$('#elv-comments').value,
              min_book_pages: +$('#elv-pages').value,
              require_any: $('#elv-require-any').checked ? 1 : 0
            };
            await adminApi('/level/'+l.id, { method:'PUT', body:JSON.stringify(body) });
            toast('Seviye güncellendi');
            const idx = levels.findIndex(x=>x.id==l.id);
            if (idx !== -1) levels[idx] = { ...levels[idx], ...body };
            hideModal(); renderTable();
          } catch(e) { err.textContent=e.message; btn2.disabled=false; btn2.innerHTML='<i class="fas fa-save"></i> Kaydet'; }
        });
      });
    });
    tbody.querySelectorAll('.del-level-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!await CigCigDialogs.confirm('Bu seviyeyi silmek istediğine emin misin?')) return;
        try { await adminApi('/level/'+btn.dataset.id, {method:'DELETE'}); toast('Seviye silindi'); levels = levels.filter(l=>l.id!=btn.dataset.id); renderTable(); }
        catch (e) { toast(e.message, 'error'); }
      });
    });
  };
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-layer-group"></i></div> Seviyeler</div>
          ${canManageLevels ? '<button class="btn btn-primary btn-sm" id="new-level-btn"><i class="fas fa-plus"></i> Yeni Seviye</button>' : '<span style="color:var(--text3);font-size:12px"><i class="fas fa-eye"></i> Sadece görüntüleme</span>'}
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>İkon</th><th>İsim</th><th>Renk</th><th>Koşullar</th><th>Sıra</th><th>İşlem</th></tr></thead>
          <tbody id="levels-tbody"></tbody>
        </table>
      </div>
    </div>`;
  renderTable();
  $('#new-level-btn')?.addEventListener('click', () => {
    showModal('Yeni Seviye Ekle', `
      <div class="form-group"><label>İsim</label><input id="lv-name" /></div>
      <div class="form-row">
        <div class="form-group" style="flex:1">
          <label>İkon <span style="font-size:11px;color:var(--text3)">(FA class veya emoji)</span></label>
          <div style="display:flex;gap:8px;align-items:center">
            <div id="lv-icon-preview" style="width:36px;height:36px;background:var(--bg4);border:1px solid var(--border);border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:18px;flex-shrink:0">
              <i class="fas fa-star"></i>
            </div>
            <input id="lv-icon" placeholder="fas fa-star veya ⭐" value="fas fa-star" style="flex:1" />
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="lv-icon-picker-btn" style="margin-top:6px;width:100%"><i class="fas fa-icons"></i> İkon Seç</button>
          <div id="lv-icon-grid" style="display:none;max-height:220px;overflow-y:auto;background:var(--bg4);border:1px solid var(--border);border-radius:8px;padding:8px;margin-top:6px;display:grid;grid-template-columns:repeat(8,1fr);gap:4px"></div>
        </div>
        <div class="form-group" style="flex:0 0 100px">
          <label>Renk</label>
          <input id="lv-color" type="color" value="#dc2626" style="height:36px;padding:2px;cursor:pointer" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Min. Forum</label><input id="lv-forums" type="number" value="0" /></div>
        <div class="form-group"><label>Min. Kitap</label><input id="lv-books" type="number" value="0" /></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Min. Kitap Sayfası</label><input id="lv-pages" type="number" value="0" /></div>
        <div class="form-group"><label>Sıra</label><input id="lv-order" type="number" value="${levels.length+1}" /></div>
      </div>
      <div class="form-group">
        <label class="checkbox-label" style="margin:0">
          <input type="checkbox" id="lv-require-any" style="width:auto" />
          <div>
            <span style="font-weight:600;font-size:13px">Herhangi birini tamamlayınca atla</span>
            <div style="font-size:11px;color:var(--text3);margin-top:2px">İşaretliyse konu, kitap veya yorumdan birini yapan atlar. İşaretsizse hepsini yapması gerekir.</div>
          </div>
        </label>
      </div>
      <div id="lv-err" class="form-error"></div>
      <button class="btn btn-primary" style="width:100%;justify-content:center;margin-top:12px" id="lv-save-btn"><i class="fas fa-save"></i> Kaydet</button>
    `);

    // İkon önizleme güncelleyici
    const iconInput = $('#lv-icon');
    const iconPreview = $('#lv-icon-preview');
    const iconGrid = $('#lv-icon-grid');
    let gridOpen = false;

    const updatePreview = () => {
      const v = iconInput.value.trim();
      if (v.startsWith('fa')) {
        iconPreview.innerHTML = `<i class="${escHtml(v)}"></i>`;
      } else {
        iconPreview.textContent = v || '?';
      }
    };
    iconInput.addEventListener('input', updatePreview);

    // İkon grid'ini aç/kapat
    const FA_ICONS = [
      'fas fa-star','fas fa-fire','fas fa-crown','fas fa-gem','fas fa-bolt','fas fa-heart',
      'fas fa-shield','fas fa-dragon','fas fa-feather','fas fa-pen','fas fa-book',
      'fas fa-seedling','fas fa-leaf','fas fa-tree','fas fa-mountain','fas fa-sun',
      'fas fa-moon','fas fa-cloud','fas fa-snowflake','fas fa-wind',
      'fas fa-trophy','fas fa-medal','fas fa-award','fas fa-certificate',
      'fas fa-graduation-cap','fas fa-user-graduate','fas fa-user',
      'fas fa-robot','fas fa-skull','fas fa-ghost','fas fa-hat-wizard',
      'fas fa-rocket','fas fa-satellite','fas fa-meteor','fas fa-globe',
      'fas fa-map-pin','fas fa-compass','fas fa-binoculars',
      'fas fa-code','fas fa-laptop-code','fas fa-terminal','fas fa-bug',
      'fas fa-music','fas fa-headphones','fas fa-microphone','fas fa-guitar',
      'fas fa-camera','fas fa-palette','fas fa-brush','fas fa-film',
      'fas fa-gamepad','fas fa-dice','fas fa-chess',
      'fas fa-coffee','fas fa-mug-hot','fas fa-beer',
      'fas fa-dumbbell','fas fa-running','fas fa-bicycle','fas fa-futbol',
      'fas fa-car','fas fa-plane','fas fa-ship',
      'fas fa-cat','fas fa-dog','fas fa-fish','fas fa-horse',
      'fas fa-circle','fas fa-square','fas fa-diamond','fas fa-infinity'
    ];

    $('#lv-icon-picker-btn').addEventListener('click', () => {
      gridOpen = !gridOpen;
      if (gridOpen) {
        iconGrid.style.display = 'grid';
        iconGrid.innerHTML = FA_ICONS.map(ic => `
          <button type="button" class="icon-pick-btn" data-icon="${ic}" title="${ic}"
            style="background:var(--bg3);border:1px solid var(--border);border-radius:6px;padding:8px;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:16px;transition:all .15s">
            <i class="${ic}"></i>
          </button>`).join('');
        iconGrid.querySelectorAll('.icon-pick-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            iconInput.value = btn.dataset.icon;
            updatePreview();
            iconGrid.style.display = 'none';
            gridOpen = false;
            // Seçilen ikonu vurgula
            iconGrid.querySelectorAll('.icon-pick-btn').forEach(b => b.style.background = 'var(--bg3)');
            btn.style.background = 'rgba(220,38,38,0.2)';
          });
          btn.addEventListener('mouseover', () => btn.style.background = 'rgba(220,38,38,0.1)');
          btn.addEventListener('mouseout', () => btn.style.background = 'var(--bg3)');
        });
      } else {
        iconGrid.style.display = 'none';
      }
    });

    $('#lv-save-btn').addEventListener('click', async () => {
      const err = $('#lv-err');
      const name = $('#lv-name').value.trim();
      if (!name) { err.textContent='İsim zorunlu'; return; }
      try {
        const body = { name, icon:$('#lv-icon').value.trim()||'fas fa-star', color:$('#lv-color').value, min_forums:+$('#lv-forums').value, min_books:+$('#lv-books').value, min_book_pages:+$('#lv-pages').value, order_num:+$('#lv-order').value, require_any: $('#lv-require-any').checked ? 1 : 0 };
        const nl = await adminApi('/levels', {method:'POST', body:JSON.stringify(body)});
        levels.push(nl); renderTable(); hideModal(); toast('Seviye eklendi');
      } catch(e) { err.textContent=e.message; }
    });
  });
}

// ===== TAGS =====
async function renderTags(main) {
  let tags = [];
  try { tags = await adminApi('/tags'); } catch (e) {
    main.innerHTML = `<p style="color:var(--red2);padding:20px">${e.message}</p>`; return;
  }
  const renderTable = () => {
    const tbody = $('#tags-tbody'); if (!tbody) return;
    if (!tags.length) { tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--text3);padding:32px">Etiket yok</td></tr>'; return; }
    tbody.innerHTML = tags.map(t => `<tr>
      <td><span class="badge" style="background:${escHtml(t.color||'#666')}22;color:${escHtml(t.color||'#aaa')};border:1px solid ${escHtml(t.color||'#666')}44">${escHtml(t.name)}</span></td>
      <td style="font-size:12px;color:var(--text3)">${escHtml(t.color||'—')}</td>
      <td>${t.is_system ? '<span class="badge badge-blue">Sistem</span>' : '<span class="badge badge-gray">Özel</span>'}</td>
      <td><button class="btn btn-danger btn-xs del-tag-btn" data-id="${t.id}" ${t.is_system?'disabled':''} title="${t.is_system?'Sistem etiketi silinemez':'Sil'}"><i class="fas fa-trash"></i></button></td>
    </tr>`).join('');
    tbody.querySelectorAll('.del-tag-btn:not([disabled])').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!await CigCigDialogs.confirm('Bu etiketi silmek istediğine emin misin?')) return;
        try { await adminApi('/tag/'+btn.dataset.id, {method:'DELETE'}); toast('Etiket silindi'); tags = tags.filter(t=>t.id!=btn.dataset.id); renderTable(); }
        catch (e) { toast(e.message, 'error'); }
      });
    });
  };
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-tags"></i></div> Etiketler</div>
      <button class="btn btn-primary btn-sm" id="new-tag-btn"><i class="fas fa-plus"></i> Yeni Etiket</button>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Etiket</th><th>Renk</th><th>Tür</th><th>İşlem</th></tr></thead>
          <tbody id="tags-tbody"></tbody>
        </table>
      </div>
    </div>`;
  renderTable();
  $('#new-tag-btn').addEventListener('click', () => {
    showModal('Yeni Etiket Ekle', `
      <div class="form-group"><label>İsim</label><input id="tag-name" /></div>
      <div class="form-group"><label>Renk</label><input id="tag-color" type="color" value="#5865F2" /></div>
      <div id="tag-err" class="form-error"></div>
      <button class="btn btn-primary" style="width:100%;justify-content:center;margin-top:12px" id="tag-save-btn"><i class="fas fa-save"></i> Kaydet</button>
    `);
    $('#tag-save-btn').addEventListener('click', async () => {
      const err = $('#tag-err');
      const name = $('#tag-name').value.trim();
      if (!name) { err.textContent='İsim zorunlu'; return; }
      try {
        const nt = await adminApi('/tags', {method:'POST', body:JSON.stringify({name, color:$('#tag-color').value})});
        tags.push(nt); renderTable(); hideModal(); toast('Etiket eklendi');
      } catch(e) { err.textContent=e.message; }
    });
  });
}

// ===== LOGS =====
async function renderLogs(main) {
  let logs = [];
  try { logs = await adminApi('/logs'); } catch (e) {
    main.innerHTML = `<p style="color:var(--red2);padding:20px">${e.message}</p>`; return;
  }
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-history"></i></div> Sistem Logları <span style="font-size:13px;font-weight:400;color:var(--text2)">(${logs.length})</span></div>
      <div class="adm-search"><i class="fas fa-search"></i><input type="text" id="log-search" placeholder="Eylem veya aktör ara..." style="min-width:240px" /></div>
    </div>
    <div class="card">
      <div id="logs-list">
        ${logs.length ? logs.map(l => `
          <div style="padding:10px 16px;border-bottom:1px solid var(--border);font-size:13px;display:flex;align-items:center;gap:10px">
            <span style="color:var(--red2);font-weight:600;min-width:100px">${escHtml(l.actor)}</span>
            <span style="color:var(--text2);font-size:11px;margin-right:4px"><i class="fas fa-arrow-right"></i></span>
            <span style="flex:1">${escHtml(l.action)}${l.target?' <span style="color:var(--text3)">→ '+escHtml(l.target)+'</span>':''}</span>
            <span style="color:var(--text3);font-size:11px;white-space:nowrap">${timeAgo(l.created_at)}</span>
          </div>`).join('') : '<div style="padding:32px;text-align:center;color:var(--text3)">Log yok</div>'}
      </div>
    </div>`;
  $('#log-search').addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    const filtered = logs.filter(l => l.actor.toLowerCase().includes(q) || l.action.toLowerCase().includes(q));
    $('#logs-list').innerHTML = filtered.length ? filtered.map(l => `
      <div style="padding:10px 16px;border-bottom:1px solid var(--border);font-size:13px;display:flex;align-items:center;gap:10px">
        <span style="color:var(--red2);font-weight:600;min-width:100px">${escHtml(l.actor)}</span>
        <span style="color:var(--text2);font-size:11px;margin-right:4px"><i class="fas fa-arrow-right"></i></span>
        <span style="flex:1">${escHtml(l.action)}${l.target?' <span style="color:var(--text3)">→ '+escHtml(l.target)+'</span>':''}</span>
        <span style="color:var(--text3);font-size:11px;white-space:nowrap">${timeAgo(l.created_at)}</span>
      </div>`).join('') : '<div style="padding:32px;text-align:center;color:var(--text3)">Sonuç bulunamadı</div>';
  });
}

async function renderQuickRegistrationLogs(main) {
  let logs = [];
  try {
    logs = await adminApi('/quick-registration-logs?limit=500');
  } catch (error) {
    main.innerHTML = `<p style="color:var(--red2);padding:20px">${escHtml(error.message)}</p>`;
    return;
  }
  const formatSettings = log => {
    const visibility = log.profile_visibility && typeof log.profile_visibility === 'object' ? log.profile_visibility : {};
    const sections = Array.isArray(log.homepage_sections) ? log.homepage_sections : [];
    return [
      `Etiket: ${log.tag_permission === 'everyone' ? 'Herkes' : log.tag_permission === 'friends' ? 'Arkadaşlar' : 'Hiç kimse'}`,
      `Gizli hesap: ${log.is_private ? 'Evet' : 'Hayır'}`,
      `Ana sayfa bölümleri: ${sections.length ? sections.join(', ') : 'Yok'}`,
      `Profil görünürlüğü: ${Object.entries(visibility).filter(([, enabled]) => enabled).map(([key]) => key).join(', ') || 'Varsayılan / seçilmedi'}`,
      `Seviye rozeti: ${log.show_level_badge ? 'Açık' : 'Kapalı'}`,
      `Seviye ilerlemesi: ${log.show_level_progress ? 'Açık' : 'Kapalı'}`,
      `2 aşamalı doğrulama: ${log.two_factor_method || 'none'}`
    ].join(' · ');
  };
  const render = rows => rows.length ? rows.map(log => {
    const avatar = String(log.selected_avatar_url || log.avatar_url || '');
    const avatarSrc = /^https:\/\/cataas\.com\/cat\/[a-zA-Z0-9_-]+(?:\?[^\s"'<>]*)?$/.test(avatar) || /^\/uploads\/[a-zA-Z0-9_.-]+$/.test(avatar) ? avatar : '';
    const status = {
      started: 'Başladı',
      email_verification_pending: 'E-posta doğrulaması bekliyor',
      completed: 'Tamamlandı'
    }[log.status] || log.status || '—';
    return `<article class="quick-register-log-row">
      ${avatarSrc ? `<img class="quick-register-log-avatar" src="${escHtml(avatarSrc)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<div class="quick-register-log-avatar quick-register-log-avatar--empty"><i class="fas fa-user"></i></div>'}
      <div class="quick-register-log-content">
        <div class="quick-register-log-heading"><strong>${escHtml(log.nickname || 'İsim yok')}</strong><span>@${escHtml(log.username || '—')}</span><span class="quick-register-log-status">${escHtml(status)}</span></div>
        <div class="quick-register-log-meta"><span><i class="fas fa-envelope"></i>${escHtml(log.email || 'E-posta bekleniyor')}</span><span><i class="fas fa-network-wired"></i>${escHtml(log.ip || '—')}</span><span><i class="fas fa-cake-candles"></i>${escHtml(log.birth_date ? String(log.birth_date).slice(0, 10) : '—')}</span><span><i class="fas fa-clock"></i>${formatDate(log.created_at)}${log.completed_at ? ` · ${formatDate(log.completed_at)}` : ''}</span><span><i class="fas fa-id-badge"></i>${escHtml(log.user_id || 'Hesap oluşturulmadı')}</span></div>
        <div class="quick-register-log-settings">${escHtml(formatSettings(log))}</div>
        <details class="quick-register-log-device"><summary>Tarayıcı bilgisi</summary><span>${escHtml(log.user_agent || '—')}</span></details>
      </div>
    </article>`;
  }).join('') : '<div style="padding:36px;text-align:center;color:var(--text3)">Hızlı kayıt logu bulunamadı</div>';
  main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-wand-magic-sparkles"></i></div> Hızlı Kayıt Logları <span style="font-size:13px;font-weight:400;color:var(--text2)">(${logs.length})</span></div><div class="adm-search"><i class="fas fa-search"></i><input type="search" id="quick-registration-log-search" placeholder="İsim, e-posta, IP veya durum ara..." style="min-width:260px"></div></div><div class="card" id="quick-registration-logs-list">${render(logs)}</div>`;
  $('#quick-registration-log-search').addEventListener('input', event => {
    const search = event.target.value.trim().toLocaleLowerCase('tr-TR');
    const filtered = logs.filter(log => JSON.stringify(log).toLocaleLowerCase('tr-TR').includes(search));
    $('#quick-registration-logs-list').innerHTML = render(filtered);
  });
}

// ===== ADMİN YÖNETİMİ ======================================================
function staffAvatarHTML(person) {
  const hidden = Number(person.avatar_removed) === 1;
  return person.avatar && !hidden
    ? `<img src="${escHtml(person.avatar)}" alt="" class="staff-avatar" />`
    : `<span class="staff-avatar staff-avatar--ph"><i class="fas fa-user"></i></span>`;
}

async function renderAdminStaff(main) {
  main.innerHTML = '<div style="padding:40px;text-align:center"><div class="spinner"></div></div>';
  let data;
  try { data = await adminApi('/staff'); }
  catch (error) { main.innerHTML = `<p style="color:var(--red2);padding:20px">${escHtml(error.message)}</p>`; return; }

  const groups = data.groups || [];
  const master = String(data.master || '').toLowerCase();
  const masterUserId = data.master_user_id ? String(data.master_user_id) : '';

  const cardHTML = person => {
    const isLinkedMaster = masterUserId && String(person.id) === masterUserId;
    const isMaster = String(person.username).toLowerCase() === master || isLinkedMaster;
    return `<div class="staff-card" data-staff="${person.id}">
      <div class="staff-head">
        ${staffAvatarHTML(person)}
        <div class="staff-id">
          <strong>${escHtml(person.nickname || person.username)}</strong>
          <small>@${escHtml(person.username)}</small>
        </div>
        <div class="staff-flags">
          ${isMaster ? '<span class="staff-badge is-red"><i class="fas fa-crown"></i> Ana admin</span>' : ''}
          ${person.session_open ? '<span class="staff-badge is-green"><i class="fas fa-circle"></i> Oturum açık</span>' : ''}
          ${person.banned ? '<span class="staff-badge is-red">Yasaklı</span>' : ''}
        </div>
      </div>
      <div class="staff-meta">
        <span><i class="fas fa-clock"></i> Son giriş: ${person.last_login ? escHtml(new Date(person.last_login).toLocaleString('tr-TR')) : 'hiç'}</span>
        <label class="staff-role">Ünvan
          <input type="text" class="staff-role-input" value="${escHtml(person.admin_role || '')}" placeholder="örn. Moderatör" ${isMaster ? 'disabled' : ''} />
        </label>
      </div>
      <div class="staff-master-link">
        <label>
          <input type="checkbox" class="staff-master-toggle" ${isLinkedMaster ? 'checked' : ''} />
          <span>
            <strong>Bu hesap ana admin olarak panele girsin</strong>
            <small>İşaretlenirse "Yönetim Paneli" tuşundan hesap şifresiyle girdiğinde ana admin yetkisiyle girer. Aynı anda yalnızca bir hesap işaretli olabilir.</small>
          </span>
        </label>
      </div>
      ${isMaster
        ? '<p class="staff-master-note">Ana adminin bütün yetkileri vardır ve buradan değiştirilemez.</p>'
        : `<div class="staff-perms">
            ${groups.map(group => `<section>
              <h4>${escHtml(group.title)}</h4>
              <div class="staff-perm-list">
                ${group.items.map(([key, label]) => `<label class="staff-perm">
                  <input type="checkbox" data-perm="${key}" ${Number(person[key]) === 1 ? 'checked' : ''} />
                  <span>${escHtml(label)}</span>
                </label>`).join('')}
              </div>
            </section>`).join('')}
          </div>
          <div class="staff-actions">
            <button class="btn btn-primary btn-sm staff-save"><i class="fas fa-floppy-disk"></i> Yetkileri kaydet</button>
            <button class="btn btn-danger btn-sm staff-remove"><i class="fas fa-user-minus"></i> Yetkiyi kaldır</button>
            <span class="staff-status" aria-live="polite"></span>
          </div>`}
    </div>`;
  };

  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-user-gear"></i></div> Admin Yönetimi</div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <div class="card-body" style="padding:16px 18px;color:var(--text2);font-size:12.5px;line-height:1.6">
        Her yetkili yalnızca kendisine açılan bölümleri görür; panelde diğerleri hiç görünmez.
        Yetkililer panele kendi hesap şifreleriyle girer ve şifre günde yalnızca bir kez sorulur.
      </div>
    </div>

    <div class="card" style="margin-bottom:18px">
      <div class="card-header"><span><i class="fas fa-user-plus" style="color:var(--red2);margin-right:8px"></i>Yetkili ekle</span></div>
      <div class="card-body" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
        <input type="text" id="staff-new" placeholder="Kullanıcı adı" style="min-width:240px" />
        <button class="btn btn-primary" id="staff-add"><i class="fas fa-plus"></i> Ekle</button>
        <span id="staff-add-status" style="font-size:12px;color:var(--text3)"></span>
      </div>
    </div>

    <div class="staff-grid">
      ${(data.staff || []).map(cardHTML).join('') || '<p style="padding:24px;color:var(--text3)">Henüz yetkili yok.</p>'}
    </div>`;

  main.querySelectorAll('.staff-card').forEach(card => {
    const id = card.dataset.staff;
    card.querySelector('.staff-save')?.addEventListener('click', async event => {
      const button = event.currentTarget;
      const status = card.querySelector('.staff-status');
      const permissions = {};
      card.querySelectorAll('[data-perm]').forEach(input => { permissions[input.dataset.perm] = input.checked; });
      const acikYetkiler = Object.values(permissions).filter(Boolean).length;
      button.disabled = true;
      status.textContent = 'Kaydediliyor…';
      status.style.color = '';
      try {
        await adminApi(`/staff/${encodeURIComponent(id)}/permissions`, {
          method: 'PUT',
          body: JSON.stringify({ permissions, admin_role: card.querySelector('.staff-role-input')?.value || '' })
        });
        // Kaydin gercekten yazildigini sunucudan geri okuyup dogrula:
        // "kaydettim ama eskiye dondu" durumunu burada yakalariz.
        const kontrol = await adminApi('/staff');
        const kisi = (kontrol.staff || []).find(row => String(row.id) === String(id));
        const yazilan = kisi ? Object.keys(permissions).filter(key => Number(kisi[key]) === 1).length : -1;
        if (kisi && yazilan !== acikYetkiler) {
          status.style.color = 'var(--red2)';
          status.textContent = `Kaydedilmedi: ${acikYetkiler} yetki gönderildi, ${yazilan} tanesi yazıldı.`;
          toast(`Yetkiler veritabanına yazılamadı (${yazilan}/${acikYetkiler}). Sunucuyu yeniden başlatman gerekebilir.`, 'error');
        } else {
          status.textContent = 'Kaydedildi ✓';
          toast('Yetkiler kaydedildi');
          setTimeout(() => { status.textContent = ''; }, 3000);
        }
      } catch (error) {
        status.style.color = 'var(--red2)';
        status.textContent = error.message;
        toast('Kaydedilemedi: ' + error.message, 'error');
        console.error('[admin-yonetimi] kaydetme hatasi:', error);
      } finally {
        button.disabled = false;
      }
    });
    card.querySelector('.staff-master-toggle')?.addEventListener('click', async event => {
      const toggle = event.currentTarget;
      const master = toggle.checked;
      toggle.disabled = true;
      try {
        await adminApi(`/staff/${encodeURIComponent(id)}/master`, {
          method: 'PUT', body: JSON.stringify({ master })
        });
        toast(master
          ? 'Bu hesap artık ana admin olarak panele girecek.'
          : 'Ana admin işareti kaldırıldı.');
        renderAdminStaff(main);
      } catch (error) {
        toggle.checked = !master;
        toast(error.message, 'error');
      } finally { toggle.disabled = false; }
    });
    card.querySelector('.staff-remove')?.addEventListener('click', async () => {
      if (!await CigCigDialogs.confirm('Bu hesabın yetkisi tamamen kaldırılsın mı? Açık oturumları da kapanır.')) return;
      try {
        await adminApi(`/staff/${encodeURIComponent(id)}`, { method: 'DELETE' });
        toast('Yetki kaldırıldı');
        renderAdminStaff(main);
      } catch (error) { toast(error.message, 'error'); }
    });
  });

  $('#staff-add').addEventListener('click', async () => {
    const username = $('#staff-new').value.trim();
    if (!username) return;
    const status = $('#staff-add-status');
    status.textContent = 'Ekleniyor…';
    try {
      const out = await adminApi('/staff', { method: 'POST', body: JSON.stringify({ username }) });
      toast(`@${out.username} yetkili yapıldı`);
      renderAdminStaff(main);
    } catch (error) { status.textContent = error.message; }
  });
}

// ===== GUVENLIK TARAMASI ===================================================
// Kaynak dosyalarin butunlugu, zararli kod kaliplari ve yapilandirma aciklari.
const SCAN_SEVERITY = {
  critical: { label: 'Kritik', tone: 'red', icon: 'triangle-exclamation' },
  warning:  { label: 'Uyarı',  tone: 'amber', icon: 'circle-exclamation' },
  info:     { label: 'Bilgi',  tone: 'gray', icon: 'circle-info' }
};
const SCAN_CATEGORY_LABELS = {
  kod: 'Kod', yukleme: 'Yüklenen dosya', butunluk: 'Dosya bütünlüğü',
  yapilandirma: 'Yapılandırma', dosya: 'Dosya'
};

function scanBytesLabel(bytes) {
  const value = Number(bytes) || 0;
  if (value > 1073741824) return (value / 1073741824).toFixed(1) + ' GB';
  if (value > 1048576) return (value / 1048576).toFixed(1) + ' MB';
  if (value > 1024) return Math.round(value / 1024) + ' KB';
  return value + ' B';
}

function scanRowHTML(scan) {
  const bad = scan.critical_count > 0;
  return `<tr class="scan-row ${bad ? 'is-bad' : ''}" data-scan="${scan.id}">
    <td>${scan.mode === 'auto'
      ? '<span class="scan-badge is-gray"><i class="fas fa-clock"></i> Otomatik</span>'
      : '<span class="scan-badge is-blue"><i class="fas fa-hand-pointer"></i> Manuel</span>'}</td>
    <td><small>${escHtml(new Date(scan.started_at).toLocaleString('tr-TR'))}</small></td>
    <td><small>${scan.files_scanned} dosya · ${escHtml(scanBytesLabel(scan.bytes_scanned))}</small></td>
    <td><small>${Math.max(1, Math.round((scan.duration_ms || 0) / 1000))} sn</small></td>
    <td>
      ${scan.critical_count ? `<span class="scan-badge is-red">${scan.critical_count} kritik</span> ` : ''}
      ${scan.warning_count ? `<span class="scan-badge is-amber">${scan.warning_count} uyarı</span> ` : ''}
      ${scan.info_count ? `<span class="scan-badge is-gray">${scan.info_count} bilgi</span>` : ''}
      ${!scan.critical_count && !scan.warning_count ? '<span class="scan-badge is-green"><i class="fas fa-check"></i> Temiz</span>' : ''}
    </td>
    <td><small>${scan.changed_count || 0} değişiklik</small></td>
    <td><button class="btn btn-outline btn-xs scan-detail" data-scan="${scan.id}"><i class="fas fa-list"></i> Ayrıntı</button></td>
  </tr>`;
}

async function renderSecurityScan(main) {
  main.innerHTML = '<div style="padding:40px;text-align:center"><div class="spinner"></div></div>';
  let data;
  try { data = await adminApi('/security-scans'); }
  catch (error) { main.innerHTML = `<p style="color:var(--red2);padding:20px">${escHtml(error.message)}</p>`; return; }
  const last = (data.scans || [])[0];

  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-shield-virus"></i></div> Güvenlik Taraması</div>
      <button class="btn btn-primary" id="scan-run" style="margin-left:auto"><i class="fas fa-play"></i> Şimdi tara</button>
    </div>

    <div class="card" style="margin-bottom:16px">
      <div class="card-body" style="padding:16px 18px;color:var(--text2);font-size:12.5px;line-height:1.6">
        Tarama sitenin bütün kaynak dosyalarını ve yüklenen dosyaları okur; hiçbirine dokunmaz.
        Dört şeye bakar: <b>dosya bütünlüğü</b> (bir dosya senin haberin olmadan değişti mi),
        <b>zararlı kod kalıpları</b> (webshell, gizlenmiş kod, kabuk çağrısı),
        <b>yüklenen dosyalar</b> (uzantısı resim ama içinde kod olanlar) ve
        <b>yapılandırma açıkları</b>.
      </div>
    </div>

    ${last ? `<div class="scan-stats">
      <div class="scan-stat ${last.critical_count ? 'is-red' : 'is-green'}">
        <span><i class="fas fa-${last.critical_count ? 'triangle-exclamation' : 'shield-halved'}"></i></span>
        <b>${last.critical_count}</b><small>kritik bulgu · son tarama</small></div>
      <div class="scan-stat"><span><i class="fas fa-circle-exclamation"></i></span><b>${last.warning_count}</b><small>uyarı</small></div>
      <div class="scan-stat"><span><i class="fas fa-file-code"></i></span><b>${last.files_scanned}</b><small>dosya tarandı</small></div>
      <div class="scan-stat"><span><i class="fas fa-fingerprint"></i></span><b>${data.trackedFiles}</b><small>parmak izi kayıtlı</small></div>
    </div>` : '<div class="card" style="margin-bottom:18px"><div class="card-body" style="padding:22px;text-align:center;color:var(--text3)">Henüz tarama yapılmadı. Yukarıdan "Şimdi tara" diyebilirsin.</div></div>'}

    <div class="card" style="margin-bottom:18px">
      <div class="card-header"><span><i class="fas fa-clock" style="color:var(--red2);margin-right:8px"></i>Otomatik tarama</span></div>
      <div class="card-body" style="display:grid;gap:14px">
        <label class="checkbox-label"><input type="checkbox" id="scan-auto" ${data.auto ? 'checked' : ''} /> Otomatik tarama açık</label>
        <div class="form-row">
          <div><label>Kaç saatte bir taransın</label>
            <input type="number" id="scan-interval" min="1" max="168" value="${data.intervalHours}" />
            <small style="color:var(--text3)">1 ile 168 (bir hafta) arası. Kapalıyken yalnızca elle tarama yapılır.</small></div>
        </div>
        <div style="display:flex;gap:10px;align-items:center">
          <button class="btn btn-primary" id="scan-save"><i class="fas fa-floppy-disk"></i> Kaydet</button>
          <span id="scan-saved" style="color:var(--green);font-size:12px"></span>
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:18px">
      <div class="card-header"><span><i class="fas fa-clock-rotate-left" style="color:var(--red2);margin-right:8px"></i>Tarama geçmişi (${(data.scans || []).length})</span></div>
      <div class="card-body" style="padding:0;overflow-x:auto">
        <table class="adm-table scan-table"><thead><tr>
          <th>Tür</th><th>Zaman</th><th>Kapsam</th><th>Süre</th><th>Bulgular</th><th>Değişiklik</th><th></th>
        </tr></thead><tbody>
          ${(data.scans || []).length ? data.scans.map(scanRowHTML).join('')
            : '<tr><td colspan="7" style="padding:24px;text-align:center;color:var(--text3)">Kayıt yok.</td></tr>'}
        </tbody></table>
      </div>
    </div>

    <div id="scan-detail-box"></div>`;

  $('#scan-save').addEventListener('click', async () => {
    try {
      await adminApi('/security-scan-settings', { method: 'PUT', body: JSON.stringify({
        auto: $('#scan-auto').checked,
        intervalHours: Number($('#scan-interval').value)
      }) });
      $('#scan-saved').textContent = 'Kaydedildi';
      setTimeout(() => { const el = $('#scan-saved'); if (el) el.textContent = ''; }, 2500);
    } catch (error) { toast(error.message, 'error'); }
  });

  $('#scan-run').addEventListener('click', async () => {
    const button = $('#scan-run');
    button.disabled = true;
    button.innerHTML = '<div class="spinner" style="width:14px;height:14px"></div> Taranıyor...';
    try {
      const out = await adminApi('/security-scans/run', { method: 'POST' });
      toast(`Tarama bitti: ${out.filesScanned} dosya, ${out.findings} bulgu`);
      renderSecurityScan(main);
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
      button.innerHTML = '<i class="fas fa-play"></i> Şimdi tara';
    }
  });

  const openDetail = async id => {
    const box = $('#scan-detail-box');
    box.innerHTML = '<div class="card"><div class="card-body" style="padding:30px;text-align:center"><div class="spinner"></div></div></div>';
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    try {
      const detail = await adminApi('/security-scans/' + encodeURIComponent(id));
      const groups = {};
      detail.findings.forEach(row => { (groups[row.category] ||= []).push(row); });
      box.innerHTML = `
        <div class="card">
          <div class="card-header"><span><i class="fas fa-magnifying-glass-chart" style="color:var(--red2);margin-right:8px"></i>
            Tarama #${detail.scan.id} · ${escHtml(new Date(detail.scan.started_at).toLocaleString('tr-TR'))}</span>
            <button class="btn btn-outline btn-xs" id="scan-detail-close" style="margin-left:auto"><i class="fas fa-xmark"></i> Kapat</button>
          </div>
          <div class="card-body" style="display:grid;gap:16px">
            <div style="color:var(--text2);font-size:12.5px">
              <b>${detail.scan.files_scanned}</b> dosya · <b>${escHtml(scanBytesLabel(detail.scan.bytes_scanned))}</b> okundu ·
              <b>${Math.max(1, Math.round((detail.scan.duration_ms || 0) / 1000))} sn</b> sürdü ·
              başlatan: <b>${escHtml(detail.scan.started_by || '—')}</b>
            </div>
            ${detail.findings.length ? Object.entries(groups).map(([category, rows]) => `
              <div>
                <div class="scan-group-title">${escHtml(SCAN_CATEGORY_LABELS[category] || category)} <span>${rows.length}</span></div>
                <table class="adm-table scan-table"><tbody>
                  ${rows.map(row => {
                    const meta = SCAN_SEVERITY[row.severity] || SCAN_SEVERITY.info;
                    return `<tr>
                      <td style="width:92px"><span class="scan-badge is-${meta.tone}"><i class="fas fa-${meta.icon}"></i> ${meta.label}</span></td>
                      <td><b>${escHtml(row.title)}</b><br><small>${escHtml(row.detail || '')}</small></td>
                      <td style="width:38%"><code>${escHtml(row.file_path || '—')}</code>${row.line_number ? `<small> : ${row.line_number}. satır</small>` : ''}</td>
                    </tr>`;
                  }).join('')}
                </tbody></table>
              </div>`).join('')
            : '<p style="padding:20px;text-align:center;color:var(--green)"><i class="fas fa-circle-check"></i> Bu taramada hiçbir bulgu yok.</p>'}
          </div>
        </div>`;
      $('#scan-detail-close').addEventListener('click', () => { box.innerHTML = ''; });
    } catch (error) {
      box.innerHTML = `<div class="card"><div class="card-body" style="padding:20px;color:var(--red2)">${escHtml(error.message)}</div></div>`;
    }
  };
  main.querySelectorAll('.scan-detail').forEach(button =>
    button.addEventListener('click', () => openDetail(button.dataset.scan)));
}

// ===== AKILLI ALGORITMA ====================================================
// YouTube muziklerine karisan reklam, fragman, shorts ve muzik olmayan
// videolari eleyen sistemin yonetim ekrani.
function smartDurationLabel(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  if (!total) return '—';
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function smartEntryRowHTML(entry) {
  const allow = entry.mode === 'allow';
  return `<tr>
    <td><span class="smart-mode ${allow ? 'is-allow' : 'is-block'}">
      <i class="fas fa-${allow ? 'shield-halved' : 'ban'}"></i> ${allow ? 'Çıkarma' : 'Her zaman ele'}</span></td>
    <td><b>${escHtml(entry.title || entry.youtube_id)}</b><br><small>${escHtml(entry.channel || '')}</small></td>
    <td><a href="https://www.youtube.com/watch?v=${encodeURIComponent(entry.youtube_id)}" target="_blank" rel="noopener noreferrer"><code>${escHtml(entry.youtube_id)}</code></a></td>
    <td><small>${escHtml(entry.reason || '—')}</small></td>
    <td><small>${escHtml(entry.created_by || '')}</small></td>
    <td><button class="btn btn-danger btn-xs smart-entry-del" data-id="${entry.id}" title="Listeden çıkar"><i class="fas fa-trash"></i></button></td>
  </tr>`;
}

function smartSearchRowHTML(item) {
  const removed = !!item.would_remove;
  return `<tr class="${removed ? 'smart-row-removed' : ''}">
    <td style="width:92px"><img src="${escHtml(item.cover_url || '')}" alt="" style="width:84px;height:48px;object-fit:cover;border-radius:6px" /></td>
    <td><b>${escHtml(item.title)}</b><br><small>${escHtml(item.artist_name)}</small></td>
    <td><small>${escHtml(smartDurationLabel(item.duration_seconds))}</small></td>
    <td>${removed
      ? `<span class="smart-verdict is-out"><i class="fas fa-filter-circle-xmark"></i> ${escHtml(item.would_remove)}</span>`
      : '<span class="smart-verdict is-in"><i class="fas fa-check"></i> Listede kalır</span>'}</td>
    <td style="white-space:nowrap">
      <button class="btn btn-outline btn-xs smart-add" data-mode="allow"
        data-id="${escHtml(item.youtube_id)}" data-title="${escHtml(item.title)}" data-channel="${escHtml(item.artist_name)}">
        <i class="fas fa-shield-halved"></i> Çıkarma
      </button>
      <button class="btn btn-danger btn-xs smart-add" data-mode="block"
        data-id="${escHtml(item.youtube_id)}" data-title="${escHtml(item.title)}" data-channel="${escHtml(item.artist_name)}">
        <i class="fas fa-ban"></i> Ele
      </button>
    </td>
  </tr>`;
}

// Akis algoritmasi: etiket ilgisi / icerik benzerligi / tazelik oranlari.
// Muzik oneri algoritmasi: agirliklar, kapsam, dagilim ve sarki bazli duzeltme.
// KURUCU: /ismaildemircan sayfasinin butun icerigi buradan yonetilir.
async function renderFounderPage(main) {
  const veri = await adminApi('/founder-page');
  const baglantilar = Array.isArray(veri.links) ? veri.links : [];
  const gercekler = Array.isArray(veri.facts) ? veri.facts : [];

  const baglantiSatiri = (l = {}) => `
    <div class="kurucu-satir" data-link-row>
      <input class="adm-input" data-link-label placeholder="Başlık (örn. Instagram)" value="${escHtml(l.label || '')}">
      <input class="adm-input" data-link-url placeholder="https://..." value="${escHtml(l.url || '')}">
      <button type="button" class="kurucu-sil" data-remove aria-label="Bağlantıyı kaldır"><i class="fas fa-times"></i></button>
    </div>`;
  const gercekSatiri = (f = {}) => `
    <div class="kurucu-satir" data-fact-row>
      <input class="adm-input" data-fact-label placeholder="Etiket (örn. Doğum yeri)" value="${escHtml(f.label || '')}">
      <input class="adm-input" data-fact-value placeholder="Değer" value="${escHtml(f.value || '')}">
      <button type="button" class="kurucu-sil" data-remove aria-label="Bilgiyi kaldır"><i class="fas fa-times"></i></button>
    </div>`;

  main.innerHTML = `
    <div class="adm-section-head">
      <h2><i class="fas fa-id-card"></i> Kurucu</h2>
      <p class="adm-section-desc">
        <code>/ismaildemircan</code> sayfasının içeriği. Sayfa sunucuda üretilir: buradaki metinler
        HTML kaynağında yer alır, böylece Google ve yapay zekâ tarayıcıları JavaScript çalıştırmadan okur.
        Kaydettiğin an sayfa kaynağı değişir.
      </p>
    </div>

    <div class="kurucu-grid">
      <section class="adm-card">
        <h3>Kimlik</h3>
        <label class="kurucu-alan"><span>Ad soyad</span>
          <input class="adm-input" id="kurucu-name" maxlength="120" value="${escHtml(veri.founder_name || '')}"></label>
        <label class="kurucu-alan"><span>Sayfa başlığı</span>
          <input class="adm-input" id="kurucu-heading" maxlength="160" value="${escHtml(veri.founder_heading || '')}">
          <small>Sayfadaki büyük başlık ve arama sonucundaki başlık.</small></label>
        <label class="kurucu-alan"><span>Üst satır</span>
          <input class="adm-input" id="kurucu-tagline" maxlength="160" value="${escHtml(veri.founder_tagline || '')}"></label>
        <label class="kurucu-alan"><span>Unvan</span>
          <input class="adm-input" id="kurucu-job" maxlength="120" value="${escHtml(veri.founder_job_title || '')}">
          <small>Person şemasında <code>jobTitle</code> olarak geçer.</small></label>
        <label class="kurucu-alan"><span>Konum</span>
          <input class="adm-input" id="kurucu-location" maxlength="120" value="${escHtml(veri.founder_location || '')}"></label>
        <label class="kurucu-alan"><span>Fotoğraf adresi</span>
          <input class="adm-input" id="kurucu-image" maxlength="400" placeholder="https://..." value="${escHtml(veri.founder_image || '')}"></label>
        <label class="kurucu-alan"><span>Kurucu hesabı</span>
          <input class="adm-input" id="kurucu-account" maxlength="60" placeholder="kullaniciadi" value="${escHtml(veri.founder_account || '')}">
          <small>Sayfada <b>@kullaniciadi</b> olarak çıkar, tıklayınca o profil açılır. Hesap yoksa kaydetmez.</small></label>
        <label class="adm-check">
          <input type="checkbox" id="kurucu-published" ${veri.founder_published === '0' ? '' : 'checked'}>
          Sayfa yayında <small>(kapatırsan adres 404 döner)</small>
        </label>
      </section>

      <section class="adm-card">
        <h3>Tanıtım metni</h3>
        <p class="adm-hint">Boş satır bırakarak paragraf ayırabilirsin. İlk 300 karakter arama sonucundaki açıklama olarak kullanılır.</p>
        <textarea class="adm-input kurucu-bio" id="kurucu-bio" rows="16" placeholder="İsmail Demircan kimdir?">${escHtml(veri.founder_bio || '')}</textarea>
        <div class="kurucu-sayac"><span id="kurucu-bio-sayac">0</span> karakter</div>
      </section>
    </div>

    <section class="adm-card">
      <h3>Bilgi satırları</h3>
      <p class="adm-hint">Sayfada etiket–değer listesi olarak çıkar. Örn. "Doğum yılı — 2005".</p>
      <div id="kurucu-facts">${gercekler.map(gercekSatiri).join('')}</div>
      <button type="button" class="btn btn-ghost btn-sm" id="kurucu-fact-add"><i class="fas fa-plus"></i> Bilgi ekle</button>
    </section>

    <section class="adm-card">
      <h3>Bağlantılar</h3>
      <p class="adm-hint">Person şemasında <code>sameAs</code> olarak yazılır; arama motorları hesapları böyle eşleştirir.</p>
      <div id="kurucu-links">${baglantilar.map(baglantiSatiri).join('')}</div>
      <button type="button" class="btn btn-ghost btn-sm" id="kurucu-link-add"><i class="fas fa-plus"></i> Bağlantı ekle</button>
    </section>

    <div class="kurucu-kaydet">
      <button class="btn btn-primary" id="kurucu-save"><i class="fas fa-save"></i> Kaydet ve yayınla</button>
      <a class="btn btn-outline" href="/ismaildemircan" target="_blank" rel="noopener"><i class="fas fa-up-right-from-square"></i> Sayfayı aç</a>
      <span id="kurucu-durum" class="adm-hint"></span>
    </div>`;

  const bio = main.querySelector('#kurucu-bio');
  const sayacYaz = () => { main.querySelector('#kurucu-bio-sayac').textContent = bio.value.length; };
  bio.addEventListener('input', sayacYaz);
  sayacYaz();

  main.querySelector('#kurucu-link-add').addEventListener('click', () => {
    main.querySelector('#kurucu-links').insertAdjacentHTML('beforeend', baglantiSatiri());
  });
  main.querySelector('#kurucu-fact-add').addEventListener('click', () => {
    main.querySelector('#kurucu-facts').insertAdjacentHTML('beforeend', gercekSatiri());
  });
  main.addEventListener('click', event => {
    const sil = event.target.closest('[data-remove]');
    if (sil) sil.closest('.kurucu-satir')?.remove();
  });

  main.querySelector('#kurucu-save').addEventListener('click', async () => {
    const durum = main.querySelector('#kurucu-durum');
    const govde = {
      name: main.querySelector('#kurucu-name').value.trim(),
      heading: main.querySelector('#kurucu-heading').value.trim(),
      tagline: main.querySelector('#kurucu-tagline').value.trim(),
      jobTitle: main.querySelector('#kurucu-job').value.trim(),
      location: main.querySelector('#kurucu-location').value.trim(),
      image: main.querySelector('#kurucu-image').value.trim(),
      account: main.querySelector('#kurucu-account').value.trim().replace(/^@/, ''),
      bio: bio.value,
      published: main.querySelector('#kurucu-published').checked,
      links: [...main.querySelectorAll('[data-link-row]')].map(satir => ({
        label: satir.querySelector('[data-link-label]').value.trim(),
        url: satir.querySelector('[data-link-url]').value.trim()
      })).filter(l => l.url),
      facts: [...main.querySelectorAll('[data-fact-row]')].map(satir => ({
        label: satir.querySelector('[data-fact-label]').value.trim(),
        value: satir.querySelector('[data-fact-value]').value.trim()
      })).filter(f => f.label || f.value)
    };
    durum.textContent = 'Kaydediliyor...';
    try {
      await adminApi('/founder-page', { method: 'PUT', body: JSON.stringify(govde) });
      durum.textContent = 'Kaydedildi. Sayfa kaynağı güncellendi.';
      toast('Kurucu sayfası güncellendi', 'success');
    } catch (error) {
      durum.textContent = '';
      toast('Kaydedilemedi: ' + (error.message || 'bilinmeyen hata'), 'error');
    }
  });
}

async function renderMusicAlgorithm(main) {
  const veri = await adminApi('/music-algorithm');
  const a = veri.weights || {};
  const kapsam = veri.coverage || {};
  const MOOD_ETIKET = {
    huzunlu:'Hüzünlü', romantik:'Romantik', neseli:'Neşeli', enerjik:'Enerjik',
    ofkeli:'Öfkeli', karanlik:'Karanlık', sakin:'Sakin', epik:'Epik',
    nostaljik:'Nostaljik', 'nötr':'Nötr'
  };
  const kaydirici = (ad, etiket, aciklama, deger) => `
    <div class="malg-row">
      <label for="malg-${ad}"><b>${etiket}</b><small>${aciklama}</small></label>
      <input type="range" id="malg-${ad}" min="0" max="100" value="${Number(deger) || 0}">
      <output id="malg-${ad}-out">${Number(deger) || 0}</output>
    </div>`;

  main.innerHTML = `
    <div class="adm-section-head">
      <h2><i class="fas fa-wave-square"></i> Müzik Algoritması</h2>
      <p class="adm-section-desc">Bir şarkı bittiğinde sıradakinin nasıl seçileceğini belirler. Her şarkı ruh hali ve türe göre sınıflandırılır; aşağıdaki oranlar bu sinyallerin ağırlığıdır.</p>
    </div>

    <div class="malg-grid">
      <section class="adm-card">
        <h3>Sinyal ağırlıkları</h3>
        ${kaydirici('mood', 'Ruh hali', 'Aynı duyguyu taşıyan şarkılar', a.mood)}
        ${kaydirici('tur', 'Tür', 'Aynı müzik türü', a.tur)}
        ${kaydirici('duygu', 'Enerji ve duygu yakınlığı', 'Tempo ve pozitiflik olarak benzeyenler', a.duygu)}
        ${kaydirici('sanatci', 'Aynı sanatçı', 'Yüksek tutarsan liste tek sanatçıya saplanır', a.sanatci)}
        ${kaydirici('ortak', 'Ortak dinleyiş', '"Bunu dinleyenler şunu da dinledi"', a.ortak)}
        <div class="malg-total">Dağılım: <b id="malg-dagilim">—</b></div>
        <label class="adm-check">
          <input type="checkbox" id="malg-enabled" ${a.enabled === false ? '' : 'checked'}>
          Akıllı sıradaki şarkı önerisi açık
        </label>
        <button class="btn btn-primary" id="malg-save"><i class="fas fa-save"></i> Kaydet</button>
      </section>

      <section class="adm-card">
        <h3>Katalog kapsamı</h3>
        <div class="malg-stats">
          <div><strong>${Number(kapsam.toplam) || 0}</strong><small>aktif şarkı</small></div>
          <div><strong>${Number(kapsam.islenmis) || 0}</strong><small>sınıflandırıldı</small></div>
          <div><strong>${Number(kapsam.elle) || 0}</strong><small>elle düzeltildi</small></div>
        </div>
        <p class="adm-hint">Tarama, sınıflandırılmamış şarkıları işler. Elle düzelttiklerine dokunmaz.</p>
        <div class="malg-scan-actions">
          <button class="btn btn-outline" id="malg-scan"><i class="fas fa-rotate"></i> Eksikleri tara</button>
          <button class="btn btn-ghost" id="malg-rescan"><i class="fas fa-rotate-right"></i> Hepsini yeniden tara</button>
        </div>
        <div id="malg-scan-result" class="adm-hint"></div>

        <h4 class="malg-sub">Ruh hali dağılımı</h4>
        <div class="malg-bars">
          ${(veri.moods || []).map(m => {
            const enBuyuk = Math.max(1, ...(veri.moods || []).map(x => Number(x.adet) || 0));
            const yuzde = Math.round(((Number(m.adet) || 0) / enBuyuk) * 100);
            return `<div class="malg-bar"><span>${escHtml(MOOD_ETIKET[m.mood] || m.mood)}</span>
              <i style="width:${yuzde}%"></i><b>${m.adet}</b></div>`;
          }).join('') || '<p class="adm-empty">Henüz sınıflandırma yok.</p>'}
        </div>

        <h4 class="malg-sub">Tür dağılımı</h4>
        <div class="malg-chips">
          ${(veri.genres || []).map(g => `<span class="malg-chip">${escHtml(g.genre)} <b>${g.adet}</b></span>`).join('') || '<p class="adm-empty">—</p>'}
        </div>
      </section>
    </div>

    <section class="adm-card">
      <h3>Şarkı düzeltme</h3>
      <p class="adm-hint">Yanlış sınıflanan bir şarkıyı burada elle düzeltebilirsin; tarama bir daha onu değiştirmez.</p>
      <input type="search" id="malg-song-search" class="adm-input" placeholder="Şarkı veya sanatçı ara...">
      <div id="malg-song-list" class="malg-song-list"></div>
    </section>`;

  const dagilimYaz = () => {
    const alanlar = ['mood', 'tur', 'duygu', 'sanatci', 'ortak'];
    const degerler = alanlar.map(ad => Number(main.querySelector(`#malg-${ad}`).value));
    const toplam = degerler.reduce((t, v) => t + v, 0);
    main.querySelector('#malg-dagilim').textContent = toplam === 0
      ? 'oranlar sıfır olamaz'
      : alanlar.map((ad, i) => `%${Math.round((degerler[i] / toplam) * 100)}`).join(' · ');
  };
  ['mood', 'tur', 'duygu', 'sanatci', 'ortak'].forEach(ad => {
    const el = main.querySelector(`#malg-${ad}`);
    el.addEventListener('input', () => {
      main.querySelector(`#malg-${ad}-out`).textContent = el.value;
      dagilimYaz();
    });
  });
  dagilimYaz();

  main.querySelector('#malg-save').addEventListener('click', async () => {
    const govde = { enabled: main.querySelector('#malg-enabled').checked };
    for (const ad of ['mood', 'tur', 'duygu', 'sanatci', 'ortak']) {
      govde[ad] = Number(main.querySelector(`#malg-${ad}`).value);
    }
    try {
      await adminApi('/music-algorithm', { method: 'PUT', body: JSON.stringify(govde) });
      toast('Müzik algoritması kaydedildi', 'success');
    } catch (error) {
      toast('Kaydedilemedi: ' + (error.message || 'bilinmeyen hata'), 'error');
    }
  });

  const tara = async (zorla) => {
    const kutu = main.querySelector('#malg-scan-result');
    kutu.textContent = 'Taranıyor...';
    try {
      const sonuc = await adminApi('/music-algorithm/scan', {
        method: 'POST', body: JSON.stringify({ force: zorla })
      });
      kutu.textContent = `${sonuc.toplam} şarkı tarandı · ${sonuc.islenen} güncellendi · ${sonuc.atlanan} atlandı (elle düzeltilmiş).`;
      renderMusicAlgorithm(main);
    } catch (error) {
      kutu.textContent = 'Tarama başarısız: ' + (error.message || 'bilinmeyen hata');
    }
  };
  main.querySelector('#malg-scan').addEventListener('click', () => tara(false));
  main.querySelector('#malg-rescan').addEventListener('click', async () => {
    if (!await ccConfirm('Bütün şarkılar yeniden sınıflandırılsın mı? Elle düzelttiklerin korunur.')) return;
    tara(false);
  });

  let aramaZaman;
  main.querySelector('#malg-song-search').addEventListener('input', event => {
    clearTimeout(aramaZaman);
    const terim = event.target.value.trim();
    const liste = main.querySelector('#malg-song-list');
    if (!terim) { liste.innerHTML = ''; return; }
    aramaZaman = setTimeout(async () => {
      try {
        const sonuclar = await adminApi('/music-algorithm/song?q=' + encodeURIComponent(terim));
        liste.innerHTML = sonuclar.map(s => `
          <div class="malg-song" data-id="${s.id}">
            <div class="malg-song-head">
              <b>${escHtml(s.title)}</b><small>${escHtml(s.artist_name || '')}</small>
              ${s.source === 'manual' ? '<span class="malg-manual">elle</span>' : ''}
            </div>
            <div class="malg-song-fields">
              <label>Ruh hali
                <select data-field="mood">
                  ${Object.entries(MOOD_ETIKET).map(([k, v]) =>
                    `<option value="${k}" ${s.mood === k ? 'selected' : ''}>${v}</option>`).join('')}
                </select>
              </label>
              <label>Tür<input data-field="genre" value="${escHtml(s.genre || 'diğer')}"></label>
              <label>Enerji<input type="number" min="0" max="1" step="0.05" data-field="energy" value="${Number(s.energy ?? 0.5)}"></label>
              <label>Pozitiflik<input type="number" min="0" max="1" step="0.05" data-field="valence" value="${Number(s.valence ?? 0.5)}"></label>
              <button class="btn btn-sm btn-primary malg-song-save">Kaydet</button>
            </div>
          </div>`).join('') || '<p class="adm-empty">Sonuç yok.</p>';
      } catch (error) {
        liste.innerHTML = `<p class="adm-empty">Arama başarısız: ${escHtml(error.message || '')}</p>`;
      }
    }, 300);
  });

  main.querySelector('#malg-song-list').addEventListener('click', async event => {
    const dugme = event.target.closest('.malg-song-save');
    if (!dugme) return;
    const kutu = dugme.closest('.malg-song');
    const al = alan => kutu.querySelector(`[data-field="${alan}"]`).value;
    try {
      await adminApi('/music-algorithm/song/' + kutu.dataset.id, {
        method: 'PUT',
        body: JSON.stringify({ mood: al('mood'), genre: al('genre'), energy: Number(al('energy')), valence: Number(al('valence')) })
      });
      toast('Şarkı güncellendi', 'success');
      kutu.querySelector('.malg-song-head').insertAdjacentHTML('beforeend', '<span class="malg-manual">elle</span>');
    } catch (error) {
      toast('Kaydedilemedi: ' + (error.message || 'bilinmeyen hata'), 'error');
    }
  });
}

async function renderFeedAlgorithm(main) {
  const veri = await adminApi('/hashtag-settings');
  const mix = veri.mix || { etiket: 45, benzerlik: 35, tazelik: 20, autoKeywords: true };
  const etiketler = veri.tags || [];
  main.innerHTML = `
    <div class="adm-section-head">
      <h2><i class="fas fa-sliders"></i> Akış Algoritması</h2>
      <p class="adm-section-desc">Reals ve fotoğraf akışının neye göre kurulacağını belirler. Oranlar toplamı 100 olmak zorunda değil; sistem kendi içinde oranlar.</p>
    </div>
    <div class="adm-card feed-alg-card">
      <h3>Karışım oranları</h3>
      <div class="feed-alg-row">
        <label for="feed-mix-etiket">Etiket ilgisi <small>Kullanıcının geçmişte ilgilendiği #'ler</small></label>
        <input type="range" id="feed-mix-etiket" min="0" max="100" value="${Number(mix.etiket)}">
        <output id="feed-mix-etiket-out">${Number(mix.etiket)}</output>
      </div>
      <div class="feed-alg-row">
        <label for="feed-mix-benzerlik">İçerik benzerliği <small>"Bunu izleyenler şunu da izledi"</small></label>
        <input type="range" id="feed-mix-benzerlik" min="0" max="100" value="${Number(mix.benzerlik)}">
        <output id="feed-mix-benzerlik-out">${Number(mix.benzerlik)}</output>
      </div>
      <div class="feed-alg-row">
        <label for="feed-mix-tazelik">Tazelik ve keşif <small>Yeni ve popüler içerik payı</small></label>
        <input type="range" id="feed-mix-tazelik" min="0" max="100" value="${Number(mix.tazelik)}">
        <output id="feed-mix-tazelik-out">${Number(mix.tazelik)}</output>
      </div>
      <div class="feed-alg-total">Dağılım: <b id="feed-mix-dagilim">—</b></div>
      <label class="adm-check">
        <input type="checkbox" id="feed-auto-keywords" ${mix.autoKeywords ? 'checked' : ''}>
        Etiket yazılmamış içeriklerde metinden otomatik etiket çıkar
      </label>
      <button class="btn btn-primary" id="feed-mix-save"><i class="fas fa-save"></i> Kaydet</button>
    </div>
    <div class="adm-card">
      <h3>Etiketler <small>(${etiketler.length})</small></h3>
      <input type="search" id="feed-tag-search" class="adm-input" placeholder="Etiket ara...">
      <div class="feed-tag-list" id="feed-tag-list">
        ${etiketler.map(satir => `
          <div class="feed-tag-item${Number(satir.is_blocked) ? ' is-blocked' : ''}" data-tag="${escHtml(satir.tag)}">
            <b>#${escHtml(satir.tag)}</b>
            <span>${satir.usage_count} içerik · ${satir.view_count} görüntülenme</span>
            <button class="btn btn-sm feed-tag-toggle" data-tag="${escHtml(satir.tag)}" data-blocked="${Number(satir.is_blocked) ? '1' : '0'}">
              ${Number(satir.is_blocked) ? 'Engeli kaldır' : 'Engelle'}
            </button>
          </div>`).join('') || '<p class="adm-empty">Henüz etiket yok.</p>'}
      </div>
    </div>`;

  const dagilimYaz = () => {
    const e = Number(main.querySelector('#feed-mix-etiket').value);
    const b = Number(main.querySelector('#feed-mix-benzerlik').value);
    const t = Number(main.querySelector('#feed-mix-tazelik').value);
    const toplam = e + b + t;
    const yuzde = deger => toplam > 0 ? Math.round((deger / toplam) * 100) : 0;
    main.querySelector('#feed-mix-dagilim').textContent = toplam === 0
      ? 'oranlar sıfır olamaz'
      : `%${yuzde(e)} etiket · %${yuzde(b)} benzerlik · %${yuzde(t)} tazelik`;
  };
  ['etiket', 'benzerlik', 'tazelik'].forEach(ad => {
    const kaydirici = main.querySelector(`#feed-mix-${ad}`);
    kaydirici.addEventListener('input', () => {
      main.querySelector(`#feed-mix-${ad}-out`).textContent = kaydirici.value;
      dagilimYaz();
    });
  });
  dagilimYaz();

  main.querySelector('#feed-mix-save').addEventListener('click', async () => {
    const govde = {
      etiket: Number(main.querySelector('#feed-mix-etiket').value),
      benzerlik: Number(main.querySelector('#feed-mix-benzerlik').value),
      tazelik: Number(main.querySelector('#feed-mix-tazelik').value),
      autoKeywords: main.querySelector('#feed-auto-keywords').checked
    };
    try {
      await adminApi('/hashtag-settings', { method: 'PUT', body: JSON.stringify(govde) });
      toast('Akış oranları kaydedildi', 'success');
    } catch (error) {
      toast('Kaydedilemedi: ' + (error.message || 'bilinmeyen hata'), 'error');
    }
  });

  main.querySelector('#feed-tag-search').addEventListener('input', event => {
    const terim = event.target.value.trim().toLocaleLowerCase('tr-TR').replace(/^#/, '');
    main.querySelectorAll('.feed-tag-item').forEach(item => {
      item.hidden = terim ? !item.dataset.tag.includes(terim) : false;
    });
  });

  main.querySelector('#feed-tag-list').addEventListener('click', async event => {
    const dugme = event.target.closest('.feed-tag-toggle');
    if (!dugme) return;
    const engelli = dugme.dataset.blocked === '1';
    try {
      await adminApi('/hashtag-block', {
        method: 'POST',
        body: JSON.stringify({ tag: dugme.dataset.tag, blocked: !engelli })
      });
      renderFeedAlgorithm(main);
    } catch (error) {
      toast('İşlem başarısız: ' + (error.message || 'bilinmeyen hata'), 'error');
    }
  });
}

async function renderSmartAlgorithm(main) {
  main.innerHTML = '<div style="padding:40px;text-align:center"><div class="spinner"></div></div>';
  let data;
  try { data = await adminApi('/music-filter'); }
  catch (error) { main.innerHTML = `<p style="color:var(--red2);padding:20px">${escHtml(error.message)}</p>`; return; }
  const config = data.config || {};
  const summary = data.summary || {};

  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-wand-magic-sparkles"></i></div> Akıllı Algoritma</div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <div class="card-body" style="padding:16px 18px;color:var(--text2);font-size:12.5px;line-height:1.6">
        YouTube'dan gelen müzik listelerine reklam, fragman, shorts, podcast ve müzik olmayan videolar karışabiliyor.
        Bu bölüm onları otomatik eler. Elemeyi istemediğin bir parça varsa aşağıdan aratıp <b>"Çıkarma"</b> diyebilirsin.
      </div>
    </div>

    <div class="smart-stats">
      <div class="smart-stat"><span><i class="fas fa-filter-circle-xmark"></i></span><b>${summary.total_24h || 0}</b><small>eleme · son 24 saat</small></div>
      <div class="smart-stat"><span><i class="fas fa-compact-disc"></i></span><b>${summary.distinct_24h || 0}</b><small>farklı parça · 24 saat</small></div>
      <div class="smart-stat"><span><i class="fas fa-list-check"></i></span><b>${(data.entries || []).length}</b><small>elle kayıt</small></div>
    </div>

    <div class="card" style="margin-bottom:18px">
      <div class="card-header"><span><i class="fas fa-sliders" style="color:var(--red2);margin-right:8px"></i>Kurallar</span></div>
      <div class="card-body" style="display:grid;gap:14px">
        <label class="checkbox-label"><input type="checkbox" id="smart-enabled" ${config.enabled ? 'checked' : ''} /> Akıllı Algoritma açık</label>
        <label class="checkbox-label"><input type="checkbox" id="smart-category" ${config.requireMusicCategory ? 'checked' : ''} /> Yalnızca YouTube'un müzik kategorisindekiler kalsın</label>
        <div class="form-row">
          <div><label>En kısa süre (saniye)</label><input type="number" id="smart-min" min="0" max="3600" value="${Number(config.minSeconds) || 0}" />
            <small style="color:var(--text3)">Bundan kısa olanlar elenir; shorts ve reklamlar genelde 45 saniyenin altında.</small></div>
          <div><label>En uzun süre (saniye)</label><input type="number" id="smart-max" min="30" max="36000" value="${Number(config.maxSeconds) || 900}" />
            <small style="color:var(--text3)">Bundan uzun olanlar elenir; mix, full album ve podcast'ler için.</small></div>
        </div>
        <div><label>Engelli kelimeler <small style="color:var(--text3)">(her satıra bir tane)</small></label>
          <textarea id="smart-keywords" rows="7" style="font-family:ui-monospace,monospace;font-size:12px">${escHtml(config.keywords || '')}</textarea></div>
        <div><label>Engelli kanallar <small style="color:var(--text3)">(her satıra bir tane, boş bırakılabilir)</small></label>
          <textarea id="smart-channels" rows="4" style="font-family:ui-monospace,monospace;font-size:12px">${escHtml(config.channels || '')}</textarea></div>
        <div style="display:flex;gap:10px;align-items:center">
          <button class="btn btn-primary" id="smart-save"><i class="fas fa-floppy-disk"></i> Kaydet</button>
          <button class="btn btn-outline" id="smart-reset"><i class="fas fa-rotate-left"></i> Varsayılanlara dön</button>
          <span id="smart-saved" style="color:var(--green);font-size:12px"></span>
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:18px">
      <div class="card-header"><span><i class="fas fa-magnifying-glass" style="color:var(--red2);margin-right:8px"></i>Parça ara ve karar ver</span></div>
      <div class="card-body">
        <div class="adm-search" style="margin-bottom:12px">
          <i class="fas fa-search"></i>
          <input type="text" id="smart-search" placeholder="Şarkı veya sanatçı ara..." style="min-width:320px" />
          <button class="btn btn-outline btn-sm" id="smart-search-btn" style="margin-left:8px">Ara</button>
        </div>
        <div style="overflow-x:auto"><table class="adm-table smart-table"><tbody id="smart-search-body">
          <tr><td style="padding:22px;text-align:center;color:var(--text3)">Bir şey arat: her sonucun elenip elenmeyeceğini burada görürsün.</td></tr>
        </tbody></table></div>
      </div>
    </div>

    <div class="card" style="margin-bottom:18px">
      <div class="card-header"><span><i class="fas fa-broom" style="color:var(--red2);margin-right:8px"></i>Katalog temizliği</span>
        <button class="btn btn-outline btn-sm" id="smart-scan" style="margin-left:auto"><i class="fas fa-radar"></i> Kataloğu tara</button>
      </div>
      <div class="card-body">
        <p style="margin:0 0 12px;color:var(--text2);font-size:12.5px;line-height:1.6">
          Kurallar yeni eklemeleri engeller. Daha önce eklenmiş olanlar katalogda kalır ve
          <b>"sıradaki şarkı"</b> olarak çalınır. Burası onları bulur.
        </p>
        <div id="smart-scan-result"></div>
      </div>
    </div>

    <div class="card" style="margin-bottom:18px">
      <div class="card-header"><span><i class="fas fa-list-check" style="color:var(--red2);margin-right:8px"></i>Elle eklenenler</span></div>
      <div class="card-body" style="padding:0;overflow-x:auto">
        <table class="adm-table smart-table"><thead><tr>
          <th>Karar</th><th>Parça</th><th>Kimlik</th><th>Not</th><th>Ekleyen</th><th></th>
        </tr></thead><tbody id="smart-entries">
          ${(data.entries || []).length ? data.entries.map(smartEntryRowHTML).join('')
            : '<tr><td colspan="6" style="padding:24px;text-align:center;color:var(--text3)">Henüz elle eklenmiş kayıt yok.</td></tr>'}
        </tbody></table>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><span><i class="fas fa-clock-rotate-left" style="color:var(--red2);margin-right:8px"></i>Son elenenler</span></div>
      <div class="card-body" style="padding:0;overflow-x:auto">
        <table class="adm-table smart-table"><thead><tr>
          <th>Parça</th><th>Kanal</th><th>Sebep</th><th>Kaynak</th><th>Zaman</th>
        </tr></thead><tbody>
          ${(data.log || []).length ? data.log.map(row => `<tr>
            <td><b>${escHtml(row.title || row.youtube_id)}</b></td>
            <td><small>${escHtml(row.channel || '')}</small></td>
            <td><small>${escHtml(row.reason || '')}</small></td>
            <td><small>${escHtml(row.source === 'popular' ? 'Popüler liste' : 'Arama')}</small></td>
            <td><small>${escHtml(new Date(row.created_at).toLocaleString('tr-TR'))}</small></td>
          </tr>`).join('')
          : '<tr><td colspan="5" style="padding:24px;text-align:center;color:var(--text3)">Henüz eleme yapılmadı.</td></tr>'}
        </tbody></table>
      </div>
    </div>`;

  const save = async () => {
    try {
      await adminApi('/music-filter', { method: 'PUT', body: JSON.stringify({
        enabled: $('#smart-enabled').checked,
        requireMusicCategory: $('#smart-category').checked,
        minSeconds: Number($('#smart-min').value),
        maxSeconds: Number($('#smart-max').value),
        keywords: $('#smart-keywords').value,
        channels: $('#smart-channels').value
      }) });
      $('#smart-saved').textContent = 'Kaydedildi';
      setTimeout(() => { const el = $('#smart-saved'); if (el) el.textContent = ''; }, 2500);
    } catch (error) { toast(error.message, 'error'); }
  };
  $('#smart-save').addEventListener('click', save);
  $('#smart-reset').addEventListener('click', async () => {
    if (!await CigCigDialogs.confirm('Kurallar varsayılan haline dönsün mü? Elle eklediğin kayıtlar silinmez.')) return;
    const d = data.defaults || {};
    $('#smart-enabled').checked = !!d.enabled;
    $('#smart-category').checked = !!d.requireMusicCategory;
    $('#smart-min').value = d.minSeconds;
    $('#smart-max').value = d.maxSeconds;
    $('#smart-keywords').value = d.keywords || '';
    $('#smart-channels').value = '';
    save();
  });

  const searchBody = $('#smart-search-body');
  const runSearch = async () => {
    const q = $('#smart-search').value.trim();
    if (!q) return;
    searchBody.innerHTML = '<tr><td style="padding:22px;text-align:center"><div class="spinner"></div></td></tr>';
    try {
      const results = await adminApi('/music-filter/search?q=' + encodeURIComponent(q));
      searchBody.innerHTML = results.length ? results.map(smartSearchRowHTML).join('')
        : '<tr><td style="padding:22px;text-align:center;color:var(--text3)">Sonuç bulunamadı.</td></tr>';
      bindSearchButtons();
    } catch (error) {
      searchBody.innerHTML = `<tr><td style="padding:22px;text-align:center;color:var(--red2)">${escHtml(error.message)}</td></tr>`;
    }
  };
  $('#smart-search-btn').addEventListener('click', runSearch);
  $('#smart-search').addEventListener('keydown', event => { if (event.key === 'Enter') runSearch(); });

  function bindSearchButtons() {
    main.querySelectorAll('.smart-add').forEach(button => {
      button.addEventListener('click', async () => {
        try {
          await adminApi('/music-filter/entries', { method: 'POST', body: JSON.stringify({
            youtube_id: button.dataset.id, title: button.dataset.title,
            channel: button.dataset.channel, mode: button.dataset.mode,
            reason: button.dataset.mode === 'allow' ? 'Elle korundu' : 'Elle engellendi'
          }) });
          toast(button.dataset.mode === 'allow' ? 'Bu parça artık elenmeyecek' : 'Bu parça artık elenecek');
          renderSmartAlgorithm(main);
        } catch (error) { toast(error.message, 'error'); }
      });
    });
  }

  $('#smart-scan').addEventListener('click', async () => {
    const box = $('#smart-scan-result');
    box.innerHTML = '<div style="padding:18px;text-align:center"><div class="spinner"></div></div>';
    try {
      const result = await adminApi('/music-filter/scan');
      if (!result.flagged.length) {
        box.innerHTML = `<p style="padding:14px;color:var(--green)"><i class="fas fa-circle-check"></i> ${result.scanned} parça tarandı, kurala takılan yok.</p>`;
        return;
      }
      box.innerHTML = `
        <p style="margin:0 0 10px;font-size:12.5px"><b>${result.scanned}</b> parça tarandı, <b style="color:var(--red2)">${result.flagged.length}</b> tanesi kurala takılıyor.</p>
        <div style="overflow-x:auto"><table class="adm-table smart-table"><thead><tr>
          <th style="width:34px"><input type="checkbox" id="smart-scan-all" checked /></th>
          <th>Parça</th><th>Süre</th><th>Sebep</th>
        </tr></thead><tbody>
          ${result.flagged.map(row => `<tr>
            <td><input type="checkbox" class="smart-scan-pick" value="${row.id}" checked /></td>
            <td><b>${escHtml(row.title)}</b><br><small>${escHtml(row.artist_name)}</small></td>
            <td><small>${escHtml(smartDurationLabel(row.duration_seconds))}</small></td>
            <td><span class="smart-verdict is-out">${escHtml(row.reason)}</span></td>
          </tr>`).join('')}
        </tbody></table></div>
        <button class="btn btn-danger" id="smart-cleanup" style="margin-top:12px">
          <i class="fas fa-trash"></i> Seçilenleri katalogdan kaldır
        </button>`;
      $('#smart-scan-all').addEventListener('change', event => {
        box.querySelectorAll('.smart-scan-pick').forEach(item => { item.checked = event.target.checked; });
      });
      $('#smart-cleanup').addEventListener('click', async () => {
        const ids = [...box.querySelectorAll('.smart-scan-pick:checked')].map(item => Number(item.value));
        if (!ids.length) return toast('Hiçbir parça seçilmedi.', 'error');
        if (!await CigCigDialogs.confirm(`${ids.length} parça katalogdan kaldırılsın mı? Kayıtlar silinmez, arşivlenir ve bir daha eklenemez.`)) return;
        try {
          const out = await adminApi('/music-filter/cleanup', { method: 'POST', body: JSON.stringify({ ids }) });
          toast(`${out.removed} parça kaldırıldı`);
          renderSmartAlgorithm(main);
        } catch (error) { toast(error.message, 'error'); }
      });
    } catch (error) {
      box.innerHTML = `<p style="padding:14px;color:var(--red2)">${escHtml(error.message)}</p>`;
    }
  });

  main.querySelectorAll('.smart-entry-del').forEach(button => {
    button.addEventListener('click', async () => {
      try {
        await adminApi('/music-filter/entries/' + encodeURIComponent(button.dataset.id), { method: 'DELETE' });
        toast('Kayıt listeden çıkarıldı');
        renderSmartAlgorithm(main);
      } catch (error) { toast(error.message, 'error'); }
    });
  });
}

// ===== Panel Erişimi =======================================================
// Yönetim panelini kim ne zaman açtı, şifreyle girebildi mi, hangi cihaz ve
// IP ile; şu anda hangi oturumlar açık.
const ADMIN_ACCESS_EVENTS = {
  panel_open:   { label: 'Panel açıldı',    icon: 'door-open',    tone: 'gray' },
  login_success:{ label: 'Giriş başarılı',  icon: 'unlock',       tone: 'green' },
  login_failed: { label: 'Giriş başarısız', icon: 'triangle-exclamation', tone: 'red' },
  logout:       { label: 'Oturum kapandı',  icon: 'right-from-bracket', tone: 'gray' }
};

function admAccessTime(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  // Saniye dahil: "kim hangi saatte" sorusunun cevabı saniyeye kadar lazım.
  return date.toLocaleString('tr-TR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
}

function admAccessRowHTML(entry) {
  const meta = ADMIN_ACCESS_EVENTS[entry.event] || { label: entry.event, icon: 'circle', tone: 'gray' };
  const account = entry.user_id
    ? `<a href="/profil/${encodeURIComponent(entry.username || '')}" target="_blank" rel="noopener noreferrer">@${escHtml(entry.username || '')}</a>`
    : (entry.username ? `<b>${escHtml(entry.username)}</b> <small>(site hesabı yok)</small>` : '<small>giriş yapmamış ziyaretçi</small>');
  return `<tr class="adm-access-row is-${meta.tone}">
    <td><span class="adm-access-event is-${meta.tone}"><i class="fas fa-${meta.icon}"></i> ${meta.label}</span></td>
    <td>${account}</td>
    <td><code>${escHtml(entry.ip || '—')}</code></td>
    <td>${escHtml(entry.device || '—')} · ${escHtml(entry.operating_system || '—')}<br><small>${escHtml(entry.browser || '')}</small></td>
    <td>${escHtml([entry.city, entry.country].filter(Boolean).join(', ') || '—')}</td>
    <td>${escHtml(entry.reason || '—')}</td>
    <td>${entry.session_open ? '<span class="badge badge-green">Oturum açık</span>' : (entry.session_token ? '<span class="badge badge-gray">Kapandı</span>' : '—')}</td>
    <td><small>${escHtml(admAccessTime(entry.created_at))}</small></td>
  </tr>`;
}

async function renderAdminAccess(main) {
  main.innerHTML = '<div style="padding:40px;text-align:center"><div class="spinner"></div></div>';
  let data, sessions;
  try {
    [data, sessions] = await Promise.all([
      adminApi('/access-log?limit=400'),
      adminApi('/active-sessions')
    ]);
  } catch (error) {
    main.innerHTML = `<p style="color:var(--red2);padding:20px">${escHtml(error.message)}</p>`;
    return;
  }
  const summary = data.summary || {};
  const entries = data.entries || [];

  const stat = (icon, value, label, tone = '') =>
    `<div class="adm-access-stat ${tone}"><span><i class="fas fa-${icon}"></i></span><b>${value}</b><small>${label}</small></div>`;

  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-user-shield"></i></div> Panel Erişimi</div>
      <div class="adm-search"><i class="fas fa-search"></i><input id="adm-access-search" type="text" placeholder="Kullanıcı, IP, cihaz veya sebep ara..." style="min-width:280px"></div>
    </div>

    <div class="adm-access-stats">
      ${stat('door-open', summary.opens_24h || 0, 'panel açılışı · 24s')}
      ${stat('unlock', summary.success_24h || 0, 'başarılı giriş · 24s', 'is-green')}
      ${stat('triangle-exclamation', summary.failed_24h || 0, 'başarısız giriş · 24s', Number(summary.failed_24h) ? 'is-red' : '')}
      ${stat('network-wired', summary.distinct_ips_24h || 0, 'farklı IP · 24s')}
    </div>

    <div class="card" style="margin-bottom:18px">
      <div class="card-header"><span><i class="fas fa-key" style="color:var(--red2);margin-right:8px"></i>Şu an açık yönetim oturumları (${sessions.length})</span></div>
      <div class="card-body" style="padding:0">
        ${sessions.length ? `<table class="adm-table adm-access-table"><thead><tr>
          <th>Hesap</th><th>Tür</th><th>IP</th><th>Cihaz</th><th>Açılış</th><th>Bitiş</th><th></th>
        </tr></thead><tbody>${sessions.map(item => `<tr>
          <td><b>${escHtml(item.username)}</b></td>
          <td>${item.kind === 'super' ? '<span class="badge badge-red">Ana admin</span>' : '<span class="badge badge-gray">Yetkili</span>'}</td>
          <td><code>${escHtml(item.ip || '—')}</code></td>
          <td>${escHtml(item.device || '—')} · ${escHtml(item.operating_system || '—')} ${escHtml(item.browser || '')}</td>
          <td><small>${escHtml(admAccessTime(item.created_at))}</small></td>
          <td><small>${item.expires_at ? escHtml(admAccessTime(item.expires_at)) : 'süresiz'}</small></td>
          <td><button class="btn btn-danger btn-xs adm-session-kill" data-token="${escHtml(item.token)}" title="Oturumu sonlandır"><i class="fas fa-power-off"></i></button></td>
        </tr>`).join('')}</tbody></table>`
        : '<p style="padding:24px;text-align:center;color:var(--text3)">Açık yönetim oturumu yok.</p>'}
      </div>
    </div>

    <div class="card">
      <div class="card-header"><span><i class="fas fa-clock-rotate-left" style="color:var(--red2);margin-right:8px"></i>Erişim geçmişi (${entries.length})</span>
        <select id="adm-access-filter" style="margin-left:auto;max-width:200px">
          <option value="">Tüm olaylar</option>
          <option value="panel_open">Panel açılışları</option>
          <option value="login_success">Başarılı girişler</option>
          <option value="login_failed">Başarısız girişler</option>
        </select>
      </div>
      <div class="card-body" style="padding:0;overflow-x:auto">
        <table class="adm-table adm-access-table"><thead><tr>
          <th>Olay</th><th>Hesap</th><th>IP</th><th>Cihaz</th><th>Konum</th><th>Ayrıntı</th><th>Oturum</th><th>Zaman</th>
        </tr></thead><tbody id="adm-access-body">${entries.map(admAccessRowHTML).join('')}</tbody></table>
      </div>
    </div>`;

  const draw = () => {
    const term = String(document.getElementById('adm-access-search')?.value || '').trim().toLocaleLowerCase('tr-TR');
    const event = String(document.getElementById('adm-access-filter')?.value || '');
    const list = entries.filter(entry => {
      if (event && entry.event !== event) return false;
      if (!term) return true;
      return JSON.stringify(entry).toLocaleLowerCase('tr-TR').includes(term);
    });
    const body = document.getElementById('adm-access-body');
    if (body) {
      body.innerHTML = list.length
        ? list.map(admAccessRowHTML).join('')
        : '<tr><td colspan="8" style="padding:26px;text-align:center;color:var(--text3)">Kayıt bulunamadı.</td></tr>';
    }
  };
  document.getElementById('adm-access-search')?.addEventListener('input', draw);
  document.getElementById('adm-access-filter')?.addEventListener('change', draw);

  main.querySelectorAll('.adm-session-kill').forEach(button => {
    button.addEventListener('click', async () => {
      if (!await CigCigDialogs.confirm('Bu yönetim oturumu sonlandırılsın mı? O cihaz panelden çıkar.')) return;
      try {
        await adminApi('/active-sessions/' + encodeURIComponent(button.dataset.token), { method: 'DELETE' });
        toast('Oturum sonlandırıldı');
        renderAdminAccess(main);
      } catch (error) { toast(error.message, 'error'); }
    });
  });
}

async function renderRouteLogs(main) {
  let logs = [];
  try { logs = await adminApi('/route-logs'); } catch (e) { main.innerHTML = `<p style="color:var(--red2);padding:20px">${escHtml(e.message)}</p>`; return; }
  const getRedirect = log => { try { return JSON.parse(log.detail || '{}').redirectTarget || '—'; } catch { return log.detail || '—'; } };
  const render = rows => rows.length ? rows.map(log => { let detail = {}; try { detail = JSON.parse(log.detail || '{}'); } catch {} const place = [log.city, log.country].filter(Boolean).join(', ') || 'Konum yok'; return `<div class="route-log-row"><div class="route-log-main"><span class="route-log-user"><i class="fas fa-user"></i>${escHtml(log.actor || 'anonymous')}</span><span class="route-log-route">${escHtml(log.target || '—')}</span><span class="route-log-arrow"><i class="fas fa-arrow-right"></i></span><span class="route-log-redirect">${escHtml(detail.redirectTarget || '—')}</span></div><div class="route-log-meta"><span><i class="fas fa-network-wired"></i>${escHtml(log.ip || '—')}</span><span><i class="fas fa-mobile-screen"></i>${escHtml(log.device || '—')}</span><span><i class="fas fa-desktop"></i>${escHtml(log.operating_system || '—')}</span><span><i class="fas fa-location-dot"></i>${escHtml(place)}</span><span title="${escHtml(log.user_agent || '')}"><i class="fas fa-globe"></i>User-Agent</span><span><i class="fas fa-clock"></i>${formatDate(log.created_at)}</span><span><i class="fas fa-shield-halved"></i>${escHtml(detail.matchedRoute || '—')}</span></div></div>`; }).join('') : '<div style="padding:36px;text-align:center;color:var(--text3)">Route denemesi bulunamadı</div>';
  main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-route"></i></div> Route Log <span style="font-size:13px;font-weight:400;color:var(--text2)">(${logs.length})</span></div><div class="adm-search"><i class="fas fa-search"></i><input id="route-log-search" type="text" placeholder="Kullanıcı, IP, route, tarih veya hedef ara..." style="min-width:300px"></div></div><div class="card"><div id="route-logs-list">${render(logs)}</div></div>`;
  $('#route-log-search').addEventListener('input', event => { const q = event.target.value.toLowerCase(); $('#route-logs-list').innerHTML = render(logs.filter(log => JSON.stringify(log).toLowerCase().includes(q) || getRedirect(log).toLowerCase().includes(q))); });
}


// =========================================================================
// GÜVENLİK DUVARI PANELİ
// Sekmeler: Özet · Olaylar · Yasaklılar · Kurallar · İzin listesi · Ayarlar
// =========================================================================
const FIREWALL_ACTION_LABELS = {
  log: 'Kaydedildi', monitor: 'İzlendi', blocked: 'Engellendi', banned: 'Yasaklandı', block: 'Engel', ban: 'Yasak'
};
const FIREWALL_SEVERITY_LABELS = { 1: 'Bilgi', 2: 'Düşük', 3: 'Orta', 4: 'Yüksek', 5: 'Kritik' };
let firewallState = { tab: 'overview', config: null, categories: {}, filters: { since: 24, q: '', category: '', action: '' } };

function fwBadge(action) {
  const key = String(action || 'log');
  const tone = key === 'banned' || key === 'ban' ? 'danger' : key === 'blocked' || key === 'block' ? 'warn' : key === 'monitor' ? 'info' : 'muted';
  return `<span class="fw-badge fw-badge--${tone}">${escHtml(FIREWALL_ACTION_LABELS[key] || key)}</span>`;
}

function fwSeverityDot(level) {
  const value = Math.max(1, Math.min(5, Number(level) || 1));
  return `<span class="fw-sev fw-sev--${value}" title="${escHtml(FIREWALL_SEVERITY_LABELS[value])}"></span>`;
}

// Bir IP'ye bağlı KAYITLI kullanıcıları çip olarak gösterir.
function fwAccountChips(accounts) {
  if (!Array.isArray(accounts) || !accounts.length) return '';
  const chips = accounts.slice(0, 8).map(acc => {
    const tone = acc.is_admin ? 'danger' : acc.banned ? 'warn' : 'info';
    const title = acc.is_admin ? 'Yetkili hesap' : acc.banned ? 'Yasaklı hesap' : 'Kayıtlı kullanıcı';
    return `<a class="fw-user-chip fw-user-chip--${tone}" href="#" data-fw-user="${escHtml(acc.username)}" title="${title}">
      <i class="fas fa-${acc.is_admin ? 'user-shield' : acc.banned ? 'user-slash' : 'user'}"></i>@${escHtml(acc.username)}</a>`;
  }).join('');
  const more = accounts.length > 8 ? `<span class="fw-user-chip fw-user-chip--muted">+${accounts.length - 8}</span>` : '';
  return `<div class="fw-users"><span class="fw-users-label"><i class="fas fa-id-badge"></i>Kayıtlı kullanıcı:</span>${chips}${more}</div>`;
}

// Kullanıcı çiplerine tıklanınca o kullanıcıyı yönetim aramasında aç.
function fwBindUserChips(scope) {
  scope.querySelectorAll('[data-fw-user]').forEach(chip => chip.addEventListener('click', event => {
    event.preventDefault();
    const username = chip.dataset.fwUser;
    try {
      if (typeof ccOpenUserByUsername === 'function') return ccOpenUserByUsername(username);
      if (typeof navigateTo === 'function') { navigateTo('users'); }
    } catch {}
    toast(`Kullanıcı: @${username}`);
  }));
}

async function renderFirewall(main) {
  let payload;
  try { payload = await adminApi('/firewall/config'); }
  catch (error) { main.innerHTML = `<p style="color:var(--red2);padding:20px">${escHtml(error.message)}</p>`; return; }
  firewallState.config = payload.config;
  firewallState.categories = payload.categories;
  firewallState.defaults = payload.defaults;

  const config = payload.config;
  const modeTone = !config.enabled || config.mode === 'off' ? 'off' : config.mode === 'monitor' ? 'monitor' : 'on';
  const modeText = !config.enabled || config.mode === 'off' ? 'Kapalı'
    : config.mode === 'monitor' ? 'İzleme modu — engellemiyor' : 'Aktif — saldırılar engelleniyor';

  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-shield-virus"></i></div> Güvenlik Duvarı</div>
      <div class="fw-head-actions">
        <span class="fw-state fw-state--${modeTone}"><i class="fas fa-circle"></i>${escHtml(modeText)}</span>
        <button class="btn btn-sm" id="fw-quick-toggle" type="button">
          <i class="fas fa-power-off"></i> ${config.enabled && config.mode !== 'off' ? 'Kapat' : 'Aç'}
        </button>
      </div>
    </div>
    <div class="fw-tabs" role="tablist">
      ${[['overview', 'Özet', 'chart-simple'], ['events', 'Olaylar', 'list-ul'], ['bans', 'Yasaklılar', 'ban'],
         ['rules', 'Kurallar', 'filter'], ['allow', 'İzin listesi', 'user-check'], ['settings', 'Ayarlar', 'sliders']]
        .map(([key, label, icon]) => `<button type="button" class="fw-tab${firewallState.tab === key ? ' is-active' : ''}" data-fw-tab="${key}"><i class="fas fa-${icon}"></i>${label}</button>`).join('')}
    </div>
    <div id="fw-pane"></div>`;

  main.querySelectorAll('[data-fw-tab]').forEach(button => button.addEventListener('click', () => {
    firewallState.tab = button.dataset.fwTab;
    main.querySelectorAll('.fw-tab').forEach(tab => tab.classList.toggle('is-active', tab === button));
    fwRenderPane();
  }));

  $('#fw-quick-toggle').addEventListener('click', async event => {
    const button = event.currentTarget;
    const turningOn = !(config.enabled && config.mode !== 'off');
    button.disabled = true;
    try {
      await adminApi('/firewall/config', {
        method: 'PUT',
        body: JSON.stringify({ ...config, enabled: turningOn, mode: turningOn ? 'block' : 'off' })
      });
      toast(turningOn ? 'Güvenlik duvarı açıldı' : 'Güvenlik duvarı kapatıldı');
      renderFirewall(main);
    } catch (error) { toast(error.message, 'error'); button.disabled = false; }
  });

  fwRenderPane();
}

async function fwRenderPane() {
  const pane = $('#fw-pane');
  if (!pane) return;
  pane.innerHTML = '<div class="card" style="padding:40px;text-align:center;color:var(--text3)">Yükleniyor…</div>';
  try {
    if (firewallState.tab === 'overview') return await fwOverview(pane);
    if (firewallState.tab === 'events') return await fwEvents(pane);
    if (firewallState.tab === 'bans') return await fwBans(pane);
    if (firewallState.tab === 'rules') return await fwRules(pane);
    if (firewallState.tab === 'allow') return await fwAllowlist(pane);
    if (firewallState.tab === 'settings') return await fwSettings(pane);
  } catch (error) {
    pane.innerHTML = `<div class="card" style="padding:24px;color:var(--red2)">${escHtml(error.message)}</div>`;
  }
}

// ── Özet ───────────────────────────────────────────────────────────────────
async function fwOverview(pane) {
  const data = await adminApi('/firewall/stats');
  const totals = data.totals || {};
  const peak = Math.max(1, ...data.timeline.map(row => row.total));
  const card = (icon, label, value, hint) => `
    <div class="fw-stat">
      <span class="fw-stat-icon"><i class="fas fa-${icon}"></i></span>
      <div><strong>${escHtml(String(value ?? 0))}</strong><small>${escHtml(label)}</small>
      ${hint ? `<em>${escHtml(hint)}</em>` : ''}</div>
    </div>`;

  const runtime = data.runtime || {};
  const attackBanner = runtime.under_attack
    ? `<div class="card fw-card" style="border-color:rgba(225,29,72,.5);background:rgba(225,29,72,.08)">
         <strong style="color:#ff8098"><i class="fas fa-triangle-exclamation"></i> Saldırı altında modu aktif</strong>
         <div class="fw-sub-note">Genel istek hızı eşiği aştı (${escHtml(String(runtime.rps ?? 0))}/sn). IP başına hız otomatik sıkılaştırıldı.</div>
       </div>` : '';

  pane.innerHTML = `
    ${attackBanner}
    <div class="fw-stats">
      ${card('bolt', 'Son 1 saat', totals.last_hour, 'yakalanan deneme')}
      ${card('calendar-day', 'Son 24 saat', totals.last_24h, 'yakalanan deneme')}
      ${card('shield-halved', 'Engellenen', totals.blocked, 'toplam')}
      ${card('network-wired', 'Farklı IP', totals.unique_ips, 'deneme yapan')}
      ${card('ban', 'Aktif yasak', data.bans?.active, `${data.bans?.permanent || 0} kalıcı${runtime.subnet_bans ? ` · ${runtime.subnet_bans} blok` : ''}`)}
      ${card('gauge-high', 'Anlık hız', `${runtime.rps ?? 0}/sn`, runtime.under_attack ? 'saldırı altında' : 'normal')}
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-chart-column"></i> Son 24 saat</h3>
      <div class="fw-spark">
        ${data.timeline.length
          ? data.timeline.map(row => `<span class="fw-spark-bar" style="height:${Math.max(4, Math.round(row.total / peak * 100))}%" title="${escHtml(row.hour)} · ${row.total} olay"></span>`).join('')
          : '<p style="color:var(--text3);margin:0">Son 24 saatte olay yok.</p>'}
      </div>
    </div>

    <div class="fw-two-col">
      <div class="card fw-card">
        <h3 class="fw-card-title"><i class="fas fa-layer-group"></i> Saldırı türleri <small>(7 gün)</small></h3>
        ${data.by_category.length ? data.by_category.map(row => {
          const max = data.by_category[0].total || 1;
          const label = firewallState.categories?.[row.category]?.label || row.category || '—';
          return `<div class="fw-bar-row"><span>${escHtml(label)}</span>
            <span class="fw-bar"><span style="width:${Math.round(row.total / max * 100)}%"></span></span>
            <b>${row.total}</b></div>`;
        }).join('') : '<p style="color:var(--text3)">Kayıt yok.</p>'}
      </div>
      <div class="card fw-card">
        <h3 class="fw-card-title"><i class="fas fa-user-secret"></i> En çok deneyen IP'ler <small>(7 gün)</small></h3>
        ${data.top_ips.length ? `<div class="fw-iplist">${data.top_ips.map(row => `
          <div class="fw-ip-row">
            <div><code>${escHtml(row.ip)}</code>${row.country ? `<span class="fw-flag">${escHtml(row.country)}</span>` : ''}
              <small>${escHtml((row.categories || []).filter(Boolean).map(key => firewallState.categories?.[key]?.label || key).join(' · ') || '—')}</small>
              ${fwAccountChips(row.accounts)}</div>
            <div class="fw-ip-right"><b>${row.total}</b>
              <button class="btn btn-sm btn-danger" data-fw-ban="${escHtml(row.ip)}" type="button"><i class="fas fa-ban"></i></button></div>
          </div>`).join('')}</div>` : '<p style="color:var(--text3)">Kayıt yok.</p>'}
      </div>
    </div>`;

  pane.querySelectorAll('[data-fw-ban]').forEach(button => button.addEventListener('click', async () => {
    const ip = button.dataset.fwBan;
    if (!confirm(`${ip} kalıcı olarak yasaklansın mı?`)) return;
    try {
      await adminApi('/firewall/bans', { method: 'POST', body: JSON.stringify({ ip, permanent: true, reason: 'Panelden eklendi' }) });
      toast(`${ip} yasaklandı`);
      fwRenderPane();
    } catch (error) { toast(error.message, 'error'); }
  }));
  fwBindUserChips(pane);
}

// ── Olaylar ────────────────────────────────────────────────────────────────
async function fwEvents(pane) {
  const filters = firewallState.filters;
  const params = new URLSearchParams({ limit: '400', since: String(filters.since) });
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.action) params.set('action', filters.action);
  const events = await adminApi(`/firewall/events?${params}`);

  const rows = events.length ? events.map(event => `
    <div class="fw-event" data-fw-ip="${escHtml(event.ip)}">
      <div class="fw-event-head">
        ${fwSeverityDot(event.severity)}
        ${fwBadge(event.action)}
        <code class="fw-event-path">${escHtml(event.method)} ${escHtml(event.path)}${event.query_string ? '?' + escHtml(event.query_string) : ''}</code>
        <span class="fw-event-time">${escHtml(formatDate(event.created_at))}</span>
      </div>
      <div class="fw-event-meta">
        <span><i class="fas fa-network-wired"></i><code>${escHtml(event.ip)}</code></span>
        <span><i class="fas fa-filter"></i>${escHtml(event.rule_label || event.rule_id)}</span>
        <span><i class="fas fa-crosshairs"></i><code>${escHtml(event.matched || '—')}</code></span>
        <span><i class="fas fa-plus-minus"></i>${event.score} puan</span>
        ${event.country ? `<span><i class="fas fa-location-dot"></i>${escHtml([event.city, event.country].filter(Boolean).join(', '))}</span>` : ''}
        <span><i class="fas fa-user"></i>${escHtml(event.actor || 'anonymous')}</span>
      </div>
      ${fwAccountChips(event.accounts)}
      <details class="fw-event-more">
        <summary>Tüm ayrıntılar</summary>
        <dl>
          <dt>User-Agent</dt><dd>${escHtml(event.user_agent || '—')}</dd>
          <dt>Referer</dt><dd>${escHtml(event.referer || '—')}</dd>
          <dt>Host</dt><dd>${escHtml(event.host || '—')}</dd>
          <dt>Cihaz</dt><dd>${escHtml([event.device, event.operating_system].filter(Boolean).join(' · ') || '—')}</dd>
          <dt>Kural</dt><dd><code>${escHtml(event.rule_id)}</code> · ${escHtml(firewallState.categories?.[event.category]?.label || event.category)}</dd>
          <dt>Not</dt><dd>${escHtml(event.detail || '—')}</dd>
        </dl>
        <button class="btn btn-sm btn-danger" data-fw-ban-ip="${escHtml(event.ip)}" type="button"><i class="fas fa-ban"></i> Bu IP'yi yasakla</button>
        <button class="btn btn-sm" data-fw-allow-ip="${escHtml(event.ip)}" type="button"><i class="fas fa-user-check"></i> İzin listesine al</button>
      </details>
    </div>`).join('') : '<div style="padding:40px;text-align:center;color:var(--text3)">Bu filtrede olay yok.</div>';

  pane.innerHTML = `
    <div class="card fw-filters">
      <input type="search" id="fw-q" placeholder="IP, yol, kural veya User-Agent ara…" value="${escHtml(filters.q)}">
      <select id="fw-cat"><option value="">Tüm türler</option>
        ${Object.entries(firewallState.categories).map(([key, meta]) => `<option value="${escHtml(key)}"${filters.category === key ? ' selected' : ''}>${escHtml(meta.label)}</option>`).join('')}
      </select>
      <select id="fw-act"><option value="">Tüm sonuçlar</option>
        ${['log', 'monitor', 'blocked', 'banned'].map(key => `<option value="${key}"${filters.action === key ? ' selected' : ''}>${escHtml(FIREWALL_ACTION_LABELS[key])}</option>`).join('')}
      </select>
      <select id="fw-since">
        ${[[1, 'Son 1 saat'], [24, 'Son 24 saat'], [168, 'Son 7 gün'], [720, 'Son 30 gün']]
          .map(([value, label]) => `<option value="${value}"${Number(filters.since) === value ? ' selected' : ''}>${label}</option>`).join('')}
      </select>
      <button class="btn btn-sm" id="fw-refresh" type="button"><i class="fas fa-rotate"></i> Yenile</button>
      <span class="fw-count">${events.length} kayıt</span>
    </div>
    <div class="card fw-events">${rows}</div>`;

  const apply = () => {
    firewallState.filters = {
      q: $('#fw-q').value.trim(),
      category: $('#fw-cat').value,
      action: $('#fw-act').value,
      since: Number($('#fw-since').value) || 24
    };
    fwRenderPane();
  };
  let searchTimer = null;
  $('#fw-q').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(apply, 350); });
  ['#fw-cat', '#fw-act', '#fw-since'].forEach(selector => $(selector).addEventListener('change', apply));
  $('#fw-refresh').addEventListener('click', fwRenderPane);

  pane.querySelectorAll('[data-fw-ban-ip]').forEach(button => button.addEventListener('click', async () => {
    const ip = button.dataset.fwBanIp;
    if (!confirm(`${ip} kalıcı olarak yasaklansın mı?`)) return;
    try { await adminApi('/firewall/bans', { method: 'POST', body: JSON.stringify({ ip, permanent: true, reason: 'Olay listesinden eklendi' }) }); toast(`${ip} yasaklandı`); fwRenderPane(); }
    catch (error) { toast(error.message, 'error'); }
  }));
  pane.querySelectorAll('[data-fw-allow-ip]').forEach(button => button.addEventListener('click', async () => {
    const ip = button.dataset.fwAllowIp;
    try { await adminApi('/firewall/allowlist', { method: 'POST', body: JSON.stringify({ ip, note: 'Olay listesinden eklendi' }) }); toast(`${ip} izin listesine alındı`); }
    catch (error) { toast(error.message, 'error'); }
  }));
  fwBindUserChips(pane);
}

// ── Yasaklılar ─────────────────────────────────────────────────────────────
async function fwBans(pane) {
  const bans = await adminApi('/firewall/bans?limit=500');
  pane.innerHTML = `
    <div class="card fw-filters">
      <input type="text" id="fw-ban-ip" placeholder="IP adresi (örn. 152.233.13.165)">
      <input type="text" id="fw-ban-reason" placeholder="Neden (isteğe bağlı)">
      <label class="fw-check"><input type="checkbox" id="fw-ban-perm" checked> Kalıcı</label>
      <button class="btn btn-sm btn-danger" id="fw-ban-add" type="button"><i class="fas fa-ban"></i> Yasakla</button>
      <span class="fw-count">${bans.length} kayıt</span>
    </div>
    <div class="card">
      ${bans.length ? bans.map(ban => `
        <div class="fw-event">
          <div class="fw-event-head">
            ${ban.permanent ? '<span class="fw-badge fw-badge--danger">Kalıcı</span>' : '<span class="fw-badge fw-badge--warn">Süreli</span>'}
            <code class="fw-event-path">${escHtml(ban.ip)}</code>
            <span class="fw-event-time">${ban.permanent ? 'süresiz' : escHtml(formatDate(ban.expires_at))}</span>
          </div>
          <div class="fw-event-meta">
            <span><i class="fas fa-circle-info"></i>${escHtml(ban.reason || '—')}</span>
            <span><i class="fas fa-layer-group"></i>${escHtml(firewallState.categories?.[ban.category]?.label || ban.category || '—')}</span>
            <span><i class="fas fa-repeat"></i>${ban.hit_count} kez</span>
            <span><i class="fas fa-user-shield"></i>${escHtml(ban.created_by || 'auto')}</span>
            <span><i class="fas fa-clock"></i>${escHtml(formatDate(ban.created_at))}</span>
            <button class="btn btn-sm" data-fw-unban="${ban.id}" type="button"><i class="fas fa-unlock"></i> Kaldır</button>
          </div>
          ${fwAccountChips(ban.accounts)}
        </div>`).join('') : '<div style="padding:40px;text-align:center;color:var(--text3)">Aktif yasak yok.</div>'}
    </div>`;

  $('#fw-ban-add').addEventListener('click', async () => {
    const ip = $('#fw-ban-ip').value.trim();
    if (!ip) return toast('IP adresi girin', 'error');
    try {
      await adminApi('/firewall/bans', { method: 'POST', body: JSON.stringify({ ip, reason: $('#fw-ban-reason').value.trim(), permanent: $('#fw-ban-perm').checked }) });
      toast(`${ip} yasaklandı`); fwRenderPane();
    } catch (error) { toast(error.message, 'error'); }
  });
  pane.querySelectorAll('[data-fw-unban]').forEach(button => button.addEventListener('click', async () => {
    try { await adminApi(`/firewall/bans/${button.dataset.fwUnban}`, { method: 'DELETE' }); toast('Yasak kaldırıldı'); fwRenderPane(); }
    catch (error) { toast(error.message, 'error'); }
  }));
  fwBindUserChips(pane);
}

// ── Kurallar ───────────────────────────────────────────────────────────────
async function fwRules(pane) {
  const data = await adminApi('/firewall/rules');
  const targets = { path: 'Yol', query: 'Sorgu', body: 'Gövde', ua: 'User-Agent', referer: 'Referer', any: 'Hepsi' };
  pane.innerHTML = `
    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-flask"></i> Kural testi</h3>
      <p class="fw-hint">Bir istek yazın, motor gerçek trafikte olduğu gibi değerlendirsin. Hiçbir şey engellenmez.</p>
      <div class="fw-test-grid">
        <input type="text" id="fw-test-path" placeholder="/.env" value="/.env">
        <input type="text" id="fw-test-query" placeholder="id=1 UNION SELECT…">
        <input type="text" id="fw-test-ua" placeholder="User-Agent">
        <button class="btn btn-sm" id="fw-test-run" type="button"><i class="fas fa-play"></i> Çalıştır</button>
      </div>
      <div id="fw-test-out"></div>
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-plus"></i> Özel kural ekle</h3>
      <div class="fw-test-grid">
        <input type="text" id="fw-rule-label" placeholder="Kural adı">
        <input type="text" id="fw-rule-pattern" placeholder="Düzenli ifade, örn. \\/admin-eski">
        <select id="fw-rule-target">${Object.entries(targets).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select>
        <select id="fw-rule-action"><option value="">Kategori varsayılanı</option><option value="log">Sadece logla</option><option value="block">Engelle</option><option value="ban">Yasakla</option></select>
        <button class="btn btn-sm btn-primary" id="fw-rule-add" type="button"><i class="fas fa-check"></i> Ekle</button>
      </div>
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-wrench"></i> Özel kurallar <small>(${data.custom.length})</small></h3>
      ${data.custom.length ? data.custom.map(rule => `
        <div class="fw-rule">
          <label class="fw-check"><input type="checkbox" data-fw-rule-toggle="${rule.id}"${rule.enabled ? ' checked' : ''}></label>
          <div><strong>${escHtml(rule.label)}</strong><code>${escHtml(rule.pattern)}</code>
            <small>${escHtml(targets[rule.target] || rule.target)} · ${escHtml(firewallState.categories?.[rule.category]?.label || rule.category)}${rule.action ? ' · ' + escHtml(FIREWALL_ACTION_LABELS[rule.action] || rule.action) : ''}</small></div>
          <button class="btn btn-sm btn-danger" data-fw-rule-del="${rule.id}" type="button"><i class="fas fa-trash"></i></button>
        </div>`).join('') : '<p style="color:var(--text3)">Henüz özel kural yok. Yerleşik kurallar zaten çalışıyor.</p>'}
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-shield"></i> Yerleşik kurallar <small>(${data.builtin.length})</small></h3>
      <p class="fw-hint">Bunlar koda gömülüdür ve silinemez; tür bazında Ayarlar sekmesinden kapatılabilir.</p>
      <div class="fw-builtin">
        ${data.builtin.map(rule => `<div class="fw-rule fw-rule--ro">
          <div><strong>${escHtml(rule.label)}</strong><code>${escHtml(rule.pattern.length > 110 ? rule.pattern.slice(0, 110) + '…' : rule.pattern)}</code>
          <small>${escHtml(targets[rule.target] || rule.target)} · ${escHtml(firewallState.categories?.[rule.category]?.label || rule.category)}</small></div>
        </div>`).join('')}
      </div>
    </div>`;

  $('#fw-test-run').addEventListener('click', async () => {
    const out = $('#fw-test-out');
    try {
      const result = await adminApi('/firewall/test', {
        method: 'POST',
        body: JSON.stringify({ path: $('#fw-test-path').value, query: $('#fw-test-query').value, user_agent: $('#fw-test-ua').value })
      });
      out.innerHTML = `<div class="fw-test-result">
        <p><strong>${result.hits.length}</strong> kural eşleşti · toplam <strong>${result.total_score}</strong> puan (eşik ${result.threshold}) →
          ${result.would_ban ? '<span class="fw-badge fw-badge--danger">Yasaklanırdı</span>' : result.would_block ? '<span class="fw-badge fw-badge--warn">Engellenirdi</span>' : '<span class="fw-badge fw-badge--muted">Geçerdi</span>'}</p>
        ${result.hits.map(hit => `<div class="fw-test-hit">${fwSeverityDot(hit.severity)}<code>${escHtml(hit.ruleId)}</code><span>${escHtml(hit.label)}</span><em>${escHtml(hit.matched)}</em><b>+${hit.score}</b></div>`).join('')}
      </div>`;
    } catch (error) { out.innerHTML = `<p style="color:var(--red2)">${escHtml(error.message)}</p>`; }
  });

  $('#fw-rule-add').addEventListener('click', async () => {
    const label = $('#fw-rule-label').value.trim();
    const pattern = $('#fw-rule-pattern').value.trim();
    if (!label || !pattern) return toast('Kural adı ve desen gerekli', 'error');
    try {
      await adminApi('/firewall/rules', { method: 'POST', body: JSON.stringify({ label, pattern, target: $('#fw-rule-target').value, action: $('#fw-rule-action').value || undefined }) });
      toast('Kural eklendi'); fwRenderPane();
    } catch (error) { toast(error.message, 'error'); }
  });
  pane.querySelectorAll('[data-fw-rule-toggle]').forEach(input => input.addEventListener('change', async () => {
    try { await adminApi(`/firewall/rules/${input.dataset.fwRuleToggle}`, { method: 'PATCH', body: JSON.stringify({ enabled: input.checked }) }); toast('Kural güncellendi'); }
    catch (error) { toast(error.message, 'error'); input.checked = !input.checked; }
  }));
  pane.querySelectorAll('[data-fw-rule-del]').forEach(button => button.addEventListener('click', async () => {
    if (!confirm('Bu kural silinsin mi?')) return;
    try { await adminApi(`/firewall/rules/${button.dataset.fwRuleDel}`, { method: 'DELETE' }); toast('Kural silindi'); fwRenderPane(); }
    catch (error) { toast(error.message, 'error'); }
  }));
}

// ── İzin listesi ───────────────────────────────────────────────────────────
async function fwAllowlist(pane) {
  const rows = await adminApi('/firewall/allowlist');
  pane.innerHTML = `
    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-user-check"></i> İzin listesi</h3>
      <p class="fw-hint">Buradaki adresler hiçbir kurala takılmaz. Sonuna <code>*</code> koyarak önek yazabilirsiniz: <code>88.12.*</code></p>
      <div class="fw-test-grid">
        <input type="text" id="fw-allow-ip" placeholder="IP veya önek">
        <input type="text" id="fw-allow-note" placeholder="Not (kim/neden)">
        <button class="btn btn-sm btn-primary" id="fw-allow-add" type="button"><i class="fas fa-plus"></i> Ekle</button>
      </div>
    </div>
    <div class="card">
      ${rows.length ? rows.map(row => `
        <div class="fw-rule">
          <div><strong><code>${escHtml(row.ip)}</code></strong><small>${escHtml(row.note || '—')} · ${escHtml(row.created_by || '')} · ${escHtml(formatDate(row.created_at))}</small></div>
          <button class="btn btn-sm btn-danger" data-fw-allow-del="${row.id}" type="button"><i class="fas fa-trash"></i></button>
        </div>`).join('') : '<div style="padding:40px;text-align:center;color:var(--text3)">İzin listesi boş.</div>'}
    </div>`;

  $('#fw-allow-add').addEventListener('click', async () => {
    const ip = $('#fw-allow-ip').value.trim();
    if (!ip) return toast('IP girin', 'error');
    try { await adminApi('/firewall/allowlist', { method: 'POST', body: JSON.stringify({ ip, note: $('#fw-allow-note').value.trim() }) }); toast('Eklendi'); fwRenderPane(); }
    catch (error) { toast(error.message, 'error'); }
  });
  pane.querySelectorAll('[data-fw-allow-del]').forEach(button => button.addEventListener('click', async () => {
    try { await adminApi(`/firewall/allowlist/${button.dataset.fwAllowDel}`, { method: 'DELETE' }); toast('Çıkarıldı'); fwRenderPane(); }
    catch (error) { toast(error.message, 'error'); }
  }));
}

// ── Ayarlar ────────────────────────────────────────────────────────────────
async function fwSettings(pane) {
  const config = firewallState.config;
  const categories = firewallState.categories;
  const number = (id, label, value, hint) => `
    <label class="fw-field"><span>${escHtml(label)}</span>
      <input type="number" id="${id}" value="${Number(value)}">
      ${hint ? `<small>${escHtml(hint)}</small>` : ''}</label>`;
  const toggle = (id, label, value, hint) => `
    <label class="fw-switch"><input type="checkbox" id="${id}"${value ? ' checked' : ''}>
      <span><strong>${escHtml(label)}</strong>${hint ? `<small>${escHtml(hint)}</small>` : ''}</span></label>`;

  pane.innerHTML = `
    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-toggle-on"></i> Çalışma modu</h3>
      <div class="fw-modes">
        ${[['off', 'Kapalı', 'Hiçbir şey yapılmaz, log tutulmaz.'],
           ['monitor', 'İzleme', 'Yakalar ve loglar ama engellemez. Kural ayarlarken bunu kullanın.'],
           ['block', 'Koruma', 'Yakalar, loglar, engeller ve eşiği aşanı yasaklar.']]
          .map(([key, label, hint]) => `
          <label class="fw-mode${config.mode === key ? ' is-active' : ''}">
            <input type="radio" name="fw-mode" value="${key}"${config.mode === key ? ' checked' : ''}>
            <strong>${label}</strong><small>${escHtml(hint)}</small></label>`).join('')}
      </div>
      ${toggle('fw-enabled', 'Güvenlik duvarı açık', config.enabled, 'Kapatılırsa mod ne olursa olsun çalışmaz.')}
      <label class="fw-field"><span>Log ayrıntısı</span>
        <select id="fw-log-level">
          ${[['all', 'Her eşleşme'], ['suspicious', 'Sadece şüpheli ve üstü'], ['blocked', 'Sadece engellenen/yasaklanan']]
            .map(([key, label]) => `<option value="${key}"${config.log_level === key ? ' selected' : ''}>${label}</option>`).join('')}
        </select></label>
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-gauge-high"></i> Puanlama ve yasak</h3>
      <div class="fw-grid">
        ${number('fw-threshold', 'Yasak eşiği (puan)', config.score_threshold, 'Pencere içinde bu puana ulaşan IP yasaklanır.')}
        ${number('fw-window', 'Puan penceresi (sn)', config.score_window_seconds, 'Puanlar bu süre sonunda sıfırlanır.')}
        ${number('fw-ban-min', 'İlk yasak süresi (dk)', config.ban_minutes, '1440 = 24 saat')}
        ${number('fw-ban-perm', 'Kaçıncı yasaktan sonra kalıcı', config.bans_before_permanent, '0 = asla kalıcı olmasın')}
      </div>
      ${toggle('fw-escalation', 'Tekrar edende süre katlansın', config.ban_escalation, 'Her yeni yasakta süre iki katına çıkar.')}
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-stopwatch"></i> Hız sınırı ve 404 fırtınası</h3>
      ${toggle('fw-rate', 'Hız sınırı açık', config.rate_enabled)}
      <div class="fw-grid">
        ${number('fw-rate-win', 'Pencere (sn)', config.rate_window_seconds)}
        ${number('fw-rate-max', 'Pencere başına istek', config.rate_max_requests)}
        ${number('fw-rate-score', 'Aşımda puan', config.rate_score)}
      </div>
      ${toggle('fw-nf', '404 fırtınası yakalansın', config.notfound_enabled, 'Kısa sürede çok sayıda bulunamayan yol = tarayıcı.')}
      <div class="fw-grid">
        ${number('fw-nf-win', 'Pencere (sn)', config.notfound_window_seconds)}
        ${number('fw-nf-max', 'İzin verilen 404', config.notfound_max)}
        ${number('fw-nf-score', 'Aşımda puan', config.notfound_score)}
      </div>
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-bug-slash"></i> Honeypot</h3>
      ${toggle('fw-honeypot', 'Honeypot açık', config.honeypot_enabled, 'Bu yollara/alanlara dokunan bot olarak işaretlenir — meşru ziyaretçi buralara hiç gelmez.')}
      <label class="fw-field"><span>Yollar (her satıra bir tane)</span>
        <textarea id="fw-honeypot-paths" rows="5">${escHtml((config.honeypot_paths || []).join('\n'))}</textarea></label>
      <div class="fw-group-title"><i class="fas fa-shield-heart"></i> Yanlış pozitif güvenceleri</div>
      <p class="fw-sub-note">Agresif tarayıcı eklentileri, ön yükleyiciler ve erişilebilirlik araçları honeypot'u yanlışlıkla tetikleyebilir. Aşağıdaki ayarlar masum ziyaretçilerin yasaklanmasını önler.</p>
      <label class="fw-field"><span>Honeypot sonucu</span>
        <select id="fw-honeypot-action">
          ${[['ban', 'Anında yasakla (en sert)'], ['block', 'Sadece engelle (yasak yok)'], ['score', 'Sadece puan ekle (eşikte yasak)']]
            .map(([key, label]) => `<option value="${key}"${(config.honeypot_action || 'ban') === key ? ' selected' : ''}>${escHtml(label)}</option>`).join('')}
        </select>
        <small>Yanlış pozitif yaşıyorsanız "Sadece puan"a alın: tek dokunuş yasaklamaz, tekrar edende eşikte yasaklanır.</small></label>
      ${toggle('fw-honeypot-prefetch', 'Prefetch/erişilebilirlik isteklerini yok say', config.honeypot_ignore_prefetch !== false, 'Sec-Purpose: prefetch gibi ön yükleme istekleri honeypot tetiklemez.')}
      <div class="fw-grid">
        ${number('fw-honeypot-grace', 'Tolerans (ilk N dokunuş)', config.honeypot_grace ?? 0, '0 = tolerans yok. 1 = ilk dokunuş sadece puanlanır, ikincisi yasaklar.')}
        ${number('fw-honeypot-grace-win', 'Tolerans penceresi (sn)', config.honeypot_grace_window_seconds ?? 600)}
      </div>
      <label class="fw-field"><span>Gizli form alanı tuzakları (her satıra bir ad)</span>
        <textarea id="fw-honeypot-fields" rows="2" placeholder="website&#10;company_url">${escHtml((config.honeypot_fields || []).join('\n'))}</textarea>
        <small>Formlara eklenen, kullanıcıya görünmeyen bu alanlar doluysa gönderen bir bottur. Parola yöneticisi otomatik doldurması için alışılmadık adlar seçin.</small></label>
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-shield-virus"></i> DDoS ve ani yük (flood)</h3>
      ${toggle('fw-ddos', 'DDoS koruması açık', config.ddos_enabled !== false, 'Sitenin toplam hızını izler; sıçrama olunca otomatik "saldırı altında" moduna geçer.')}
      <div class="fw-group-title"><i class="fas fa-bolt"></i> Tek IP ani yük (burst)</div>
      <div class="fw-grid">
        ${number('fw-burst-win', 'Pencere (sn)', config.burst_window_seconds ?? 3)}
        ${number('fw-burst-max', 'Pencere başına istek', config.burst_max_requests ?? 60)}
        ${number('fw-burst-score', 'Aşımda puan', config.burst_score ?? 10)}
      </div>
      <div class="fw-group-title"><i class="fas fa-tower-broadcast"></i> Genel "saldırı altında" eşiği</div>
      <div class="fw-grid">
        ${number('fw-ddos-rps', 'Saldırı eşiği (toplam istek/sn)', config.ddos_global_rps ?? 800, 'Tüm siteden saniyede bu kadar istek gelirse sıkı moda geçilir.')}
        ${number('fw-ddos-ip-rps', 'Saldırıda IP başına istek/sn', config.ddos_under_attack_ip_rps ?? 15)}
        ${number('fw-ddos-secs', 'Sıkı modda kal (sn)', config.ddos_under_attack_seconds ?? 120)}
      </div>
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-network-wired"></i> Alt ağ (subnet) davranışı</h3>
      <p class="fw-sub-note">Ardışık IP'lerden (örn. 152.233.12.x ve 152.233.13.x) gelen dağıtık denemeyi tek tek IP gibi değil, bir blok olarak değerlendirir. Bir /24 (IPv6'da /64) içinde kısa sürede çok sayıda IP tetiklerse puan çarpanla büyür ve blok topluca yasaklanabilir.</p>
      ${toggle('fw-subnet', 'Alt ağ takibi açık', config.subnet_enabled !== false)}
      <div class="fw-grid">
        ${number('fw-subnet-win', 'Pencere (sn)', config.subnet_window_seconds ?? 600)}
        ${number('fw-subnet-ips', 'Blok "sıcak" sayılsın: farklı IP', config.subnet_distinct_ips ?? 4)}
        ${number('fw-subnet-score', 'Blok yasak eşiği (puan)', config.subnet_score_threshold ?? 40)}
        ${number('fw-subnet-mult', 'Sıcak blokta puan çarpanı', config.subnet_multiplier ?? 2)}
        ${number('fw-subnet-rate', 'Blok başına istek üst sınırı', config.subnet_rate_max ?? 600)}
      </div>
      ${toggle('fw-subnet-whole', 'Eşik aşılınca tüm bloğu yasakla', config.subnet_ban_whole !== false, 'Açıkken tek IP yerine /24 (IPv6 /64) tamamı yasaklanır.')}
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-key"></i> Kaba kuvvet (brute force) — giriş koruması</h3>
      <p class="fw-sub-note">Giriş ekranına yapılan başarısız denemeleri IP ve hesap bazında sayar. Eşik aşılınca giriş bir süre kilitlenir ve (seçiliyse) IP yasaklanır.</p>
      ${toggle('fw-bf', 'Kaba kuvvet koruması açık', config.bruteforce_enabled !== false)}
      <div class="fw-grid">
        ${number('fw-bf-win', 'Pencere (sn)', config.bruteforce_window_seconds ?? 900)}
        ${number('fw-bf-ip', 'IP başına başarısız deneme', config.bruteforce_ip_max ?? 10)}
        ${number('fw-bf-acct', 'Hesap başına başarısız deneme', config.bruteforce_account_max ?? 6)}
        ${number('fw-bf-score', 'Her denemede puan', config.bruteforce_score ?? 6)}
        ${number('fw-bf-lock', 'Giriş kilidi (dk)', config.bruteforce_lock_minutes ?? 30)}
      </div>
      ${toggle('fw-bf-ban', 'Eşik aşan IP yasaklansın', config.bruteforce_ban !== false)}
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-layer-group"></i> Saldırı türleri</h3>
      <p class="fw-hint">Her tür ayrı açılır/kapanır, puanı ve sonucu değiştirilebilir. Yanlış pozitif gördüğünüz türü "Sadece logla"ya alın.</p>
      <div class="fw-cat-table">
        <div class="fw-cat-head"><span>Tür</span><span>Açık</span><span>Puan</span><span>Sonuç</span></div>
        ${Object.entries(categories).map(([key, meta]) => `
          <div class="fw-cat-row">
            <span>${escHtml(meta.label)}</span>
            <span><input type="checkbox" data-fw-cat-on="${key}"${meta.enabled !== false ? ' checked' : ''}></span>
            <span><input type="number" data-fw-cat-score="${key}" value="${Number(meta.score)}"></span>
            <span><select data-fw-cat-act="${key}">
              ${['log', 'block', 'ban'].map(action => `<option value="${action}"${meta.action === action ? ' selected' : ''}>${escHtml(FIREWALL_ACTION_LABELS[action])}</option>`).join('')}
            </select></span>
          </div>`).join('')}
      </div>
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-sliders"></i> Kapsam ve performans</h3>
      ${toggle('fw-skip-static', 'Statik dosyalar taranmasın', config.skip_static, 'Resim, CSS, JS gibi dosyalar atlanır — motor hızlı kalır.')}
      ${toggle('fw-inspect-body', 'İstek gövdesi de taransın', config.inspect_body, 'DİKKAT: forum/mesaj içeriğinde kod yazan kullanıcılar yanlışlıkla yakalanabilir. Önce izleme modunda deneyin.')}
      <label class="fw-field"><span>Muaf yollar (her satıra bir önek)</span>
        <textarea id="fw-skip-paths" rows="3" placeholder="/arama">${escHtml((config.skip_paths || []).join('\n'))}</textarea>
        <small>Yönetim paneli zaten her zaman muaftır.</small></label>
      <div class="fw-grid">
        ${number('fw-retention', 'Log saklama (gün)', config.log_retention_days, '0 = sınırsız')}
        ${number('fw-maxrows', 'En fazla log satırı', config.log_max_rows)}
      </div>
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-earth-americas"></i> Ülke filtresi</h3>
      <p class="fw-hint">Cloudflare arkasında çalışır (cf-ipcountry başlığı). Kodları iki harfli yazın: TR, DE, US…</p>
      <label class="fw-field"><span>Mod</span>
        <select id="fw-country-mode">
          ${[['off', 'Kapalı'], ['allow', 'Sadece listedekiler girebilsin'], ['block', 'Listedekiler engellensin']]
            .map(([key, label]) => `<option value="${key}"${config.country_mode === key ? ' selected' : ''}>${label}</option>`).join('')}
        </select></label>
      <label class="fw-field"><span>Ülke kodları (virgülle)</span>
        <input type="text" id="fw-country-list" value="${escHtml((config.country_list || []).join(', '))}"></label>
    </div>

    <div class="card fw-card">
      <h3 class="fw-card-title"><i class="fas fa-reply"></i> Engellenen isteğe verilecek yanıt</h3>
      <div class="fw-grid">
        <label class="fw-field"><span>HTTP kodu</span>
          <select id="fw-block-status">${[403, 404, 429, 444].map(code => `<option value="${code}"${Number(config.block_status) === code ? ' selected' : ''}>${code}</option>`).join('')}</select>
          <small>404 seçerseniz saldırgan sitenin varlığını bile anlamaz.</small></label>
        <label class="fw-field"><span>Mesaj</span><input type="text" id="fw-block-message" value="${escHtml(config.block_message)}"></label>
      </div>
    </div>

    <div class="fw-save-bar">
      <button class="btn btn-primary" id="fw-save" type="button"><i class="fas fa-floppy-disk"></i> Ayarları kaydet</button>
      <button class="btn btn-danger" id="fw-purge" type="button"><i class="fas fa-trash"></i> Tüm logları sil</button>
      <button class="btn" id="fw-release" type="button"><i class="fas fa-unlock"></i> Tüm yasakları kaldır</button>
    </div>`;

  pane.querySelectorAll('.fw-mode input').forEach(radio => radio.addEventListener('change', () => {
    pane.querySelectorAll('.fw-mode').forEach(mode => mode.classList.toggle('is-active', mode.querySelector('input').checked));
  }));

  $('#fw-save').addEventListener('click', async event => {
    const button = event.currentTarget;
    const categoryPayload = {};
    pane.querySelectorAll('[data-fw-cat-on]').forEach(input => {
      const key = input.dataset.fwCatOn;
      categoryPayload[key] = {
        enabled: input.checked,
        score: Number(pane.querySelector(`[data-fw-cat-score="${key}"]`).value) || 0,
        action: pane.querySelector(`[data-fw-cat-act="${key}"]`).value
      };
    });
    const lines = value => value.split('\n').map(line => line.trim()).filter(Boolean);
    const payload = {
      enabled: $('#fw-enabled').checked,
      mode: pane.querySelector('input[name="fw-mode"]:checked')?.value || 'block',
      log_level: $('#fw-log-level').value,
      score_threshold: Number($('#fw-threshold').value),
      score_window_seconds: Number($('#fw-window').value),
      ban_minutes: Number($('#fw-ban-min').value),
      bans_before_permanent: Number($('#fw-ban-perm').value),
      ban_escalation: $('#fw-escalation').checked,
      rate_enabled: $('#fw-rate').checked,
      rate_window_seconds: Number($('#fw-rate-win').value),
      rate_max_requests: Number($('#fw-rate-max').value),
      rate_score: Number($('#fw-rate-score').value),
      notfound_enabled: $('#fw-nf').checked,
      notfound_window_seconds: Number($('#fw-nf-win').value),
      notfound_max: Number($('#fw-nf-max').value),
      notfound_score: Number($('#fw-nf-score').value),
      honeypot_enabled: $('#fw-honeypot').checked,
      honeypot_paths: lines($('#fw-honeypot-paths').value),
      honeypot_action: $('#fw-honeypot-action').value,
      honeypot_ignore_prefetch: $('#fw-honeypot-prefetch').checked,
      honeypot_grace: Number($('#fw-honeypot-grace').value),
      honeypot_grace_window_seconds: Number($('#fw-honeypot-grace-win').value),
      honeypot_fields: lines($('#fw-honeypot-fields').value),
      ddos_enabled: $('#fw-ddos').checked,
      burst_window_seconds: Number($('#fw-burst-win').value),
      burst_max_requests: Number($('#fw-burst-max').value),
      burst_score: Number($('#fw-burst-score').value),
      ddos_global_rps: Number($('#fw-ddos-rps').value),
      ddos_under_attack_ip_rps: Number($('#fw-ddos-ip-rps').value),
      ddos_under_attack_seconds: Number($('#fw-ddos-secs').value),
      subnet_enabled: $('#fw-subnet').checked,
      subnet_window_seconds: Number($('#fw-subnet-win').value),
      subnet_distinct_ips: Number($('#fw-subnet-ips').value),
      subnet_score_threshold: Number($('#fw-subnet-score').value),
      subnet_multiplier: Number($('#fw-subnet-mult').value),
      subnet_rate_max: Number($('#fw-subnet-rate').value),
      subnet_ban_whole: $('#fw-subnet-whole').checked,
      bruteforce_enabled: $('#fw-bf').checked,
      bruteforce_window_seconds: Number($('#fw-bf-win').value),
      bruteforce_ip_max: Number($('#fw-bf-ip').value),
      bruteforce_account_max: Number($('#fw-bf-acct').value),
      bruteforce_score: Number($('#fw-bf-score').value),
      bruteforce_lock_minutes: Number($('#fw-bf-lock').value),
      bruteforce_ban: $('#fw-bf-ban').checked,
      skip_static: $('#fw-skip-static').checked,
      inspect_body: $('#fw-inspect-body').checked,
      skip_paths: lines($('#fw-skip-paths').value),
      log_retention_days: Number($('#fw-retention').value),
      log_max_rows: Number($('#fw-maxrows').value),
      country_mode: $('#fw-country-mode').value,
      country_list: $('#fw-country-list').value.split(',').map(code => code.trim().toUpperCase()).filter(Boolean),
      block_status: Number($('#fw-block-status').value),
      block_message: $('#fw-block-message').value,
      categories: categoryPayload
    };
    button.disabled = true;
    try {
      const result = await adminApi('/firewall/config', { method: 'PUT', body: JSON.stringify(payload) });
      firewallState.config = result.config;
      toast('Güvenlik duvarı ayarları kaydedildi');
    } catch (error) { toast(error.message, 'error'); }
    button.disabled = false;
  });

  $('#fw-purge').addEventListener('click', async () => {
    if (!confirm('Tüm güvenlik logları silinsin mi? Bu geri alınamaz.')) return;
    try { await adminApi('/firewall/purge', { method: 'POST', body: JSON.stringify({ scope: 'events' }) }); toast('Loglar silindi'); }
    catch (error) { toast(error.message, 'error'); }
  });
  $('#fw-release').addEventListener('click', async () => {
    if (!confirm('Tüm aktif yasaklar kaldırılsın mı?')) return;
    try { await adminApi('/firewall/purge', { method: 'POST', body: JSON.stringify({ scope: 'bans' }) }); toast('Yasaklar kaldırıldı'); }
    catch (error) { toast(error.message, 'error'); }
  });
}


// =========================================================================
// ANA KONTROL — yalnızca ana admin
// Genel bakış · İçerik yönetimi · Kullanıcı kontrolü · Site anahtarları ·
// Yükleme hataları · Denetim kaydı
// =========================================================================
const ccState = {
  types: null,
  content: { type: 'forum', q: '', user: '', status: '', sort: 'new', since: '', offset: 0, selected: new Set() },
  users: { q: '', filter: '', sort: 'new', offset: 0 }
};

function ccFormatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1024; let unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
  return `${size.toFixed(size >= 100 ? 0 : 1)} ${units[unit]}`;
}
function ccFormatUptime(seconds) {
  const s = Number(seconds) || 0;
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d} gün ${h} sa` : h ? `${h} sa ${m} dk` : `${m} dk`;
}
function ccNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('tr-TR');
}
function ccAvatar(src, name) {
  return src
    ? `<img class="cc-avatar" src="${escHtml(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : `<span class="cc-avatar cc-avatar--ph">${escHtml(String(name || '?').slice(0, 1).toUpperCase())}</span>`;
}
function ccSiteUrl(path) {
  return path ? `${location.origin}${path}` : '';
}
async function ccTypes() {
  if (!ccState.types) ccState.types = await adminApi('/cc/content-types');
  return ccState.types;
}
async function ccConfirm(message) {
  if (window.CigCigDialogs?.confirm) return window.CigCigDialogs.confirm(message);
  return confirm(message);
}
async function ccPrompt(message, fallback = '') {
  if (window.CigCigDialogs?.prompt) return window.CigCigDialogs.prompt(message, fallback);
  return prompt(message, fallback);
}
function ccOpenContent(filter = {}) {
  Object.assign(ccState.content, { q: '', user: '', status: '', since: '', offset: 0, selected: new Set() }, filter);
  loadSection('cc-content');
}

// ── 1. Genel bakış ─────────────────────────────────────────────────────────
async function renderCcOverview(main) {
  let data;
  try { data = await adminApi('/cc/overview'); }
  catch (error) { main.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(error.message)}</div>`; return; }
  const users = data.users || {};
  const e = data.emergency || {};
  const groups = {};
  // Sunucu beklenen alanlari dondurmezse eskiden burada TypeError atiliyor ve
  // ekranda hicbir sey cikmiyordu. Artik eksik alan sayfayi oldurmez.
  const types = (data && typeof data.types === 'object' && data.types) || {};
  const contentRows = (data && typeof data.content === 'object' && data.content) || {};
  Object.entries(types).forEach(([key, meta]) => { (groups[meta?.group || 'Diğer'] ||= []).push(key); });
  const totalContent = Object.values(contentRows).reduce((sum, row) => sum + (Number(row?.total) || 0), 0);
  const content24 = Object.values(contentRows).reduce((sum, row) => sum + (Number(row?.last_24h) || 0), 0);
  if (!Object.keys(types).length) {
    console.warn('[panel] /cc/overview beklenen "types" alanini dondurmedi:', data);
  }

  main.innerHTML = `
    <div class="cc-page">
      <header class="cc-hero cc-hero--command">
        <div class="cc-hero-icon"><i class="fas fa-crown"></i></div>
        <div class="cc-hero-text">
          <h1>Ana Kontrol</h1>
          <p>CigCig’in tamamı tek ekranda: içerik, kullanıcılar, sistem ve acil durum anahtarları.</p>
        </div>
        <button class="cc-btn" id="cc-refresh" type="button"><i class="fas fa-rotate"></i> Yenile</button>
      </header>

      ${e.maintenance || e.readonly || e.registrationClosed ? `<div class="cc-alert cc-alert--danger"><i class="fas fa-triangle-exclamation"></i>
        <span>Aktif acil durum: ${[e.maintenance && 'site bakımda', e.readonly && 'salt okunur mod', e.registrationClosed && 'kayıtlar kapalı'].filter(Boolean).join(' · ')}</span>
        <button class="cc-btn cc-btn--sm" data-go="cc-switches" type="button">Anahtarlara git</button></div>` : ''}

      <div class="cc-kpis">
        <div class="cc-kpi cc-kpi--accent"><span><i class="fas fa-users"></i> Üye</span><strong>${ccNumber(users.total)}</strong><em>+${ccNumber(users.new_24h)} son 24 saat</em></div>
        <div class="cc-kpi"><span><i class="fas fa-signal"></i> Şu an çevrimiçi</span><strong>${ccNumber(users.online)}</strong><em>${ccNumber(users.active_24h)} kişi bugün aktif</em></div>
        <div class="cc-kpi"><span><i class="fas fa-layer-group"></i> Toplam içerik</span><strong>${ccNumber(totalContent)}</strong><em>+${ccNumber(content24)} son 24 saat</em></div>
        <div class="cc-kpi"><span><i class="fas fa-flag"></i> Açık şikâyet</span><strong>${ccNumber(data.open_reports)}</strong><em>${ccNumber(users.banned)} yasaklı üye</em></div>
      </div>

      <section class="cc-card">
        <div class="cc-card-head"><h2><i class="fas fa-power-off"></i> Acil durum</h2><small>Tek dokunuşla tüm site için geçerli olur.</small></div>
        <div class="cc-emergency">
          ${[['site_maintenance_enabled', 'maintenance', 'screwdriver-wrench', 'Site bakımı', 'Ziyaretçiler bakım ekranı görür'],
             ['readonly_mode_enabled', 'readonly', 'lock', 'Salt okunur', 'Kimse paylaşım yapamaz'],
             ['registration_closed', 'registrationClosed', 'user-slash', 'Kayıtlar kapalı', 'Yeni üye alınmaz']]
            .map(([key, stateKey, icon, label, hint]) => `
            <button class="cc-emergency-btn${e[stateKey] ? ' is-on' : ''}" data-switch="${key}" data-on="${e[stateKey] ? '1' : '0'}" type="button">
              <i class="fas fa-${icon}"></i><strong>${label}</strong><small>${e[stateKey] ? 'AÇIK · kapatmak için dokun' : hint}</small>
            </button>`).join('')}
        </div>
      </section>

      <section class="cc-card">
        <div class="cc-card-head"><h2><i class="fas fa-shapes"></i> İçerik</h2><small>Bir türe dokun, o içerikleri yönet.</small></div>
        ${Object.entries(groups).map(([group, keys]) => `
          <div class="cc-tile-group"><h3>${escHtml(group)}</h3>
            <div class="cc-tiles">
              ${keys.map(key => {
                const row = contentRows[key] || {};
                const meta = types[key];
                return `<button class="cc-tile" data-type="${key}" type="button">
                  <i class="fas fa-${escHtml(meta.icon)}"></i>
                  <span class="cc-tile-label">${escHtml(meta.label)}</span>
                  <strong>${row.total === null || row.total === undefined ? '—' : ccNumber(row.total)}</strong>
                  ${Number(row.last_24h) ? `<em>+${ccNumber(row.last_24h)}</em>` : ''}
                </button>`;
              }).join('')}
            </div></div>`).join('')}
      </section>

      <div class="cc-split">
        <section class="cc-card">
          <div class="cc-card-head"><h2><i class="fas fa-plug-circle-check"></i> Entegrasyonlar</h2></div>
          <div class="cc-health">
            ${data.integrations.map(item => `
              <div class="cc-health-row${item.link ? ' is-link' : ''}" ${item.link ? `data-go="${item.link}"` : ''}>
                <span class="cc-dot cc-dot--${item.ok === null ? 'muted' : item.warn ? 'warn' : item.ok ? 'ok' : 'off'}"></span>
                <strong>${escHtml(item.label)}</strong>
                <span>${escHtml(item.value)}</span>
                ${!item.ok && item.envs ? `<small title="Railway → Variables">${item.envs.map(name => `<code>${escHtml(name)}</code>`).join(' ')}</small>` : ''}
              </div>`).join('')}
          </div>
          <p class="cc-note"><i class="fas fa-circle-info"></i> Kırmızı olanların değişkenleri sunucunun ortam değişkenlerine (Railway → Variables) eklenir.</p>
        </section>
        <section class="cc-card">
          <div class="cc-card-head"><h2><i class="fas fa-server"></i> Sistem</h2></div>
          <dl class="cc-dl">
            <dt>Çalışma süresi</dt><dd>${ccFormatUptime(data.system.uptime_seconds)}</dd>
            <dt>Bellek</dt><dd>${ccFormatBytes(data.system.rss)} <small>(heap ${ccFormatBytes(data.system.heap_used)})</small></dd>
            <dt>Veritabanı</dt><dd>${ccFormatBytes(data.db_bytes)}</dd>
            <dt>Node.js</dt><dd>${escHtml(data.system.node)}</dd>
            <dt>Sürüm</dt><dd><code>${escHtml(data.system.app_version || '—')}</code></dd>
          </dl>
        </section>
      </div>

      <div class="cc-split">
        <section class="cc-card">
          <div class="cc-card-head"><h2><i class="fas fa-cloud-arrow-up"></i> Son yükleme hataları</h2>
            <button class="cc-link-btn" data-go="cc-uploads" type="button">Tümü →</button></div>
          ${data.upload_failures.length ? `<div class="cc-mini-list">${data.upload_failures.map(row => {
            let detail = {}; try { detail = JSON.parse(row.detail || '{}'); } catch {}
            return `<div class="cc-mini"><span class="cc-pill cc-pill--warn">${escHtml(row.target)}</span>
              <span class="cc-mini-text">${escHtml(detail.message || '—')}</span>
              <small>@${escHtml(row.actor)} · ${escHtml(timeAgo(row.created_at))}</small></div>`;
          }).join('')}</div>` : '<div class="cc-empty cc-empty--sm"><i class="fas fa-check-circle"></i> Hata yok.</div>'}
        </section>
        <section class="cc-card">
          <div class="cc-card-head"><h2><i class="fas fa-clipboard-list"></i> Son yönetici işlemleri</h2>
            <button class="cc-link-btn" data-go="cc-audit" type="button">Tümü →</button></div>
          ${data.recent_actions.length ? `<div class="cc-mini-list">${data.recent_actions.map(row => `
            <div class="cc-mini"><code>${escHtml(row.action)}</code><span class="cc-mini-text">${escHtml(row.target || '')}</span>
              <small>${escHtml(row.actor)} · ${escHtml(timeAgo(row.created_at))}</small></div>`).join('')}</div>`
            : '<div class="cc-empty cc-empty--sm">Kayıt yok.</div>'}
        </section>
      </div>
    </div>`;

  $('#cc-refresh').addEventListener('click', () => renderCcOverview(main));
  main.querySelectorAll('[data-go]').forEach(el => el.addEventListener('click', () => loadSection(el.dataset.go)));
  main.querySelectorAll('.cc-tile').forEach(tile => tile.addEventListener('click', () => ccOpenContent({ type: tile.dataset.type })));
  main.querySelectorAll('.cc-emergency-btn').forEach(button => button.addEventListener('click', async () => {
    const turningOn = button.dataset.on !== '1';
    const label = button.querySelector('strong').textContent;
    if (turningOn && !await ccConfirm(`"${label}" tüm site için açılsın mı?`)) return;
    button.disabled = true;
    try {
      await adminApi('/cc/switches', { method: 'PUT', body: JSON.stringify({ key: button.dataset.switch, value: turningOn }) });
      toast(`${label} ${turningOn ? 'açıldı' : 'kapatıldı'}`);
      renderCcOverview(main);
    } catch (error) { toast(error.message, 'error'); button.disabled = false; }
  }));
}

// ── 2. İçerik yönetimi ─────────────────────────────────────────────────────
async function renderCcContent(main) {
  let types;
  try { types = await ccTypes(); }
  catch (error) { main.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(error.message)}</div>`; return; }
  const st = ccState.content;
  if (!types.some(type => type.key === st.type)) st.type = types[0].key;
  const groups = {};
  types.forEach(type => { (groups[type.group] ||= []).push(type); });

  main.innerHTML = `
    <div class="cc-page cc-page--wide">
      <div class="cc-content-layout">
        <aside class="cc-rail">
          ${Object.entries(groups).map(([group, list]) => `
            <div class="cc-rail-group"><h4>${escHtml(group)}</h4>
              ${list.map(type => `<button class="cc-rail-item${type.key === st.type ? ' is-active' : ''}" data-type="${type.key}" type="button">
                <i class="fas fa-${escHtml(type.icon)}"></i><span>${escHtml(type.label)}</span></button>`).join('')}
            </div>`).join('')}
        </aside>
        <div class="cc-content-main">
          <div class="cc-toolbar">
            <label class="cc-search"><i class="fas fa-magnifying-glass"></i>
              <input type="search" id="cc-q" placeholder="Başlık, metin veya kullanıcı adı ara…" value="${escHtml(st.q)}"></label>
            <label class="cc-search cc-search--sm"><i class="fas fa-at"></i>
              <input type="text" id="cc-user" placeholder="Kullanıcı" value="${escHtml(st.user)}"></label>
            <select id="cc-status">
              <option value="">Tüm durumlar</option>
              <option value="active"${st.status === 'active' ? ' selected' : ''}>Yayında</option>
              <option value="suspended"${st.status === 'suspended' ? ' selected' : ''}>Askıda</option>
              <option value="hidden"${st.status === 'hidden' ? ' selected' : ''}>Gizli</option>
            </select>
            <select id="cc-since">
              <option value="">Her zaman</option>
              ${[[24, 'Son 24 saat'], [168, 'Son 7 gün'], [720, 'Son 30 gün']].map(([v, l]) => `<option value="${v}"${String(st.since) === String(v) ? ' selected' : ''}>${l}</option>`).join('')}
            </select>
            <select id="cc-sort">
              <option value="new"${st.sort === 'new' ? ' selected' : ''}>En yeni</option>
              <option value="old"${st.sort === 'old' ? ' selected' : ''}>En eski</option>
              <option value="top"${st.sort === 'top' ? ' selected' : ''}>En popüler</option>
            </select>
          </div>
          <div class="cc-bulkbar" id="cc-bulkbar" hidden>
            <span id="cc-bulk-count"></span>
            <button class="cc-btn cc-btn--sm" data-bulk="suspend" type="button"><i class="fas fa-pause"></i> Askıya al</button>
            <button class="cc-btn cc-btn--sm" data-bulk="unsuspend" type="button"><i class="fas fa-play"></i> Askıdan çıkar</button>
            <button class="cc-btn cc-btn--sm" data-bulk="hide" type="button"><i class="fas fa-eye-slash"></i> Gizle</button>
            <button class="cc-btn cc-btn--sm cc-btn--danger" data-bulk="delete" type="button"><i class="fas fa-trash"></i> Sil</button>
            <button class="cc-link-btn" id="cc-bulk-clear" type="button">Seçimi temizle</button>
          </div>
          <div class="cc-result-head-row"><strong id="cc-total"></strong><label class="cc-check"><input type="checkbox" id="cc-select-all"> Sayfadakileri seç</label></div>
          <div class="cc-items" id="cc-items"><div class="cc-empty">Yükleniyor…</div></div>
          <div class="cc-pager" id="cc-pager"></div>
        </div>
      </div>
    </div>`;

  const typeMeta = () => types.find(type => type.key === st.type);
  const load = async () => {
    const list = $('#cc-items');
    const params = new URLSearchParams({ limit: '40', offset: String(st.offset), sort: st.sort });
    if (st.q) params.set('q', st.q);
    if (st.user) params.set('user', st.user);
    if (st.status) params.set('status', st.status);
    if (st.since) params.set('since', st.since);
    list.innerHTML = '<div class="cc-empty">Yükleniyor…</div>';
    try {
      const data = await adminApi(`/cc/content/${st.type}?${params}`);
      const meta = typeMeta();
      $('#cc-total').textContent = `${ccNumber(data.total)} ${meta.label.toLocaleLowerCase('tr-TR')}`;
      if (!data.items.length) { list.innerHTML = '<div class="cc-empty"><i class="fas fa-inbox"></i> Bu filtrede içerik yok.</div>'; $('#cc-pager').innerHTML = ''; return; }
      list.innerHTML = data.items.map(item => {
        const statuses = [item.suspended && '<span class="cc-pill cc-pill--danger">Askıda</span>', item.hidden && '<span class="cc-pill cc-pill--warn">Gizli</span>'].filter(Boolean).join('');
        return `<article class="cc-item${item.suspended ? ' is-suspended' : ''}${item.hidden ? ' is-hidden' : ''}" data-id="${escHtml(item.id)}">
          <label class="cc-item-check"><input type="checkbox" data-select="${escHtml(item.id)}"${st.selected.has(String(item.id)) ? ' checked' : ''}></label>
          <div class="cc-item-media">${item.media ? `<img src="${escHtml(item.media)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<i class="fas fa-${escHtml(meta.icon)}"></i>`}</div>
          <div class="cc-item-body">
            <div class="cc-item-title">${escHtml(item.title || '—')} ${statuses}</div>
            ${item.body ? `<p class="cc-item-text">${escHtml(item.body)}</p>` : ''}
            <div class="cc-item-meta">
              <button class="cc-owner" data-owner="${escHtml(item.owner_id || '')}" type="button">${ccAvatar(item.owner_avatar, item.owner_username)}@${escHtml(item.owner_username || 'silinmiş')}</button>
              <span><i class="far fa-clock"></i>${escHtml(formatDate(item.created_at))}</span>
              ${item.metric !== null && item.metric !== undefined ? `<span><i class="fas fa-chart-simple"></i>${ccNumber(item.metric)} ${escHtml(meta.metric_label)}</span>` : ''}
              <span class="cc-muted">#${escHtml(item.id)}</span>
            </div>
          </div>
          <div class="cc-item-actions">
            ${item.link ? `<a class="cc-icon-btn" href="${escHtml(ccSiteUrl(item.link))}" target="_blank" rel="noopener" title="Sitede aç"><i class="fas fa-arrow-up-right-from-square"></i></a>` : ''}
            ${meta.can_suspend ? (item.suspended
              ? `<button class="cc-icon-btn" data-act="unsuspend" title="Askıdan çıkar" type="button"><i class="fas fa-play"></i></button>`
              : `<button class="cc-icon-btn" data-act="suspend" title="Askıya al" type="button"><i class="fas fa-pause"></i></button>`) : ''}
            ${meta.can_hide ? (item.hidden
              ? `<button class="cc-icon-btn" data-act="unhide" title="Göster" type="button"><i class="fas fa-eye"></i></button>`
              : `<button class="cc-icon-btn" data-act="hide" title="Gizle" type="button"><i class="fas fa-eye-slash"></i></button>`) : ''}
            <button class="cc-icon-btn cc-icon-btn--danger" data-act="delete" title="Sil" type="button"><i class="fas fa-trash"></i></button>
          </div>
        </article>`;
      }).join('');
      const pages = Math.ceil(data.total / data.limit);
      const page = Math.floor(st.offset / data.limit) + 1;
      $('#cc-pager').innerHTML = pages > 1 ? `
        <button class="cc-btn cc-btn--sm" data-page="-1" ${page <= 1 ? 'disabled' : ''} type="button"><i class="fas fa-chevron-left"></i></button>
        <span>${page} / ${pages}</span>
        <button class="cc-btn cc-btn--sm" data-page="1" ${page >= pages ? 'disabled' : ''} type="button"><i class="fas fa-chevron-right"></i></button>` : '';
      $('#cc-pager').querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => {
        st.offset = Math.max(0, st.offset + Number(button.dataset.page) * data.limit);
        load();
        main.scrollIntoView?.({ block: 'start' });
      }));
      syncBulk();
    } catch (error) { list.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(error.message)}</div>`; }
  };

  const act = async (ids, action) => {
    const meta = typeMeta();
    let reason = '';
    if (action === 'delete' && !await ccConfirm(`${ids.length} ${meta.label.toLocaleLowerCase('tr-TR')} kalıcı olarak silinsin mi? Bu geri alınamaz.`)) return false;
    if (action === 'suspend') {
      reason = await ccPrompt('Askıya alma nedeni (kullanıcıya bildirilir):', 'Topluluk kurallarına aykırı');
      if (reason === null || reason === undefined) return false;
    }
    try {
      if (ids.length === 1) await adminApi(`/cc/content/${st.type}/${encodeURIComponent(ids[0])}/${action}`, { method: 'POST', body: JSON.stringify({ reason }) });
      else {
        const result = await adminApi(`/cc/content/${st.type}/bulk`, { method: 'POST', body: JSON.stringify({ ids, action, reason }) });
        if (result.failed.length) toast(`${result.ok} başarılı, ${result.failed.length} başarısız: ${result.failed[0].error}`, 'error');
      }
      const labels = { suspend: 'askıya alındı', unsuspend: 'askıdan çıkarıldı', hide: 'gizlendi', unhide: 'görünür yapıldı', delete: 'silindi' };
      toast(`${ids.length} içerik ${labels[action]}`);
      return true;
    } catch (error) { toast(error.message, 'error'); return false; }
  };

  const syncBulk = () => {
    const count = st.selected.size;
    $('#cc-bulkbar').hidden = !count;
    $('#cc-bulk-count').textContent = `${count} seçili`;
    const meta = typeMeta();
    $('#cc-bulkbar').querySelectorAll('[data-bulk="suspend"],[data-bulk="unsuspend"]').forEach(b => { b.hidden = !meta.can_suspend; });
    $('#cc-bulkbar').querySelector('[data-bulk="hide"]').hidden = !meta.can_hide;
  };

  main.querySelectorAll('.cc-rail-item').forEach(button => button.addEventListener('click', () => {
    st.type = button.dataset.type; st.offset = 0; st.selected = new Set(); st.status = '';
    main.querySelectorAll('.cc-rail-item').forEach(other => other.classList.toggle('is-active', other === button));
    $('#cc-status').value = '';
    load();
  }));
  let timer = null;
  const debounced = () => { clearTimeout(timer); timer = setTimeout(() => { st.q = $('#cc-q').value.trim(); st.user = $('#cc-user').value.trim(); st.offset = 0; load(); }, 350); };
  $('#cc-q').addEventListener('input', debounced);
  $('#cc-user').addEventListener('input', debounced);
  [['#cc-status', 'status'], ['#cc-since', 'since'], ['#cc-sort', 'sort']].forEach(([sel, key]) =>
    $(sel).addEventListener('change', event => { st[key] = event.target.value; st.offset = 0; load(); }));

  $('#cc-items').addEventListener('click', async event => {
    const owner = event.target.closest('[data-owner]');
    if (owner?.dataset.owner) { ccOpenUser(owner.dataset.owner); return; }
    const button = event.target.closest('[data-act]');
    if (!button) return;
    const id = button.closest('.cc-item').dataset.id;
    button.disabled = true;
    if (await act([id], button.dataset.act)) load(); else button.disabled = false;
  });
  $('#cc-items').addEventListener('change', event => {
    const box = event.target.closest('[data-select]');
    if (!box) return;
    if (box.checked) st.selected.add(box.dataset.select); else st.selected.delete(box.dataset.select);
    syncBulk();
  });
  $('#cc-select-all').addEventListener('change', event => {
    main.querySelectorAll('[data-select]').forEach(box => {
      box.checked = event.target.checked;
      if (box.checked) st.selected.add(box.dataset.select); else st.selected.delete(box.dataset.select);
    });
    syncBulk();
  });
  $('#cc-bulk-clear').addEventListener('click', () => { st.selected = new Set(); main.querySelectorAll('[data-select]').forEach(b => { b.checked = false; }); $('#cc-select-all').checked = false; syncBulk(); });
  $('#cc-bulkbar').querySelectorAll('[data-bulk]').forEach(button => button.addEventListener('click', async () => {
    if (await act([...st.selected], button.dataset.bulk)) { st.selected = new Set(); $('#cc-select-all').checked = false; load(); }
  }));
  load();
}

// ── 3. Kullanıcı kontrolü ──────────────────────────────────────────────────
function ccOpenUser(id) {
  ccState.users.openId = String(id);
  if (currentSection === 'cc-users') ccUserDrawer(id);
  else loadSection('cc-users');
}

async function renderCcUsers(main) {
  const st = ccState.users;
  main.innerHTML = `
    <div class="cc-page cc-page--wide">
      <header class="cc-hero">
        <div class="cc-hero-icon"><i class="fas fa-user-gear"></i></div>
        <div class="cc-hero-text"><h1>Kullanıcı Kontrolü</h1>
          <p>Bir kullanıcıya dokun: profilini düzenle, oturumlarını kapat, güvenlik ayarlarını sıfırla, içeriklerine git.</p></div>
      </header>
      <div class="cc-toolbar">
        <label class="cc-search"><i class="fas fa-magnifying-glass"></i>
          <input type="search" id="ccu-q" placeholder="Kullanıcı adı, isim, e-posta veya IP…" value="${escHtml(st.q)}"></label>
        <select id="ccu-sort">
          ${[['new', 'En yeni üyeler'], ['active', 'Son aktif'], ['old', 'En eski'], ['name', 'Ada göre']].map(([v, l]) => `<option value="${v}"${st.sort === v ? ' selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>
      <div class="cc-chips" id="ccu-filters">
        ${[['', 'Tümü'], ['online', 'Çevrimiçi'], ['new', 'Bu hafta katılan'], ['banned', 'Yasaklı'], ['verified', 'Onaylı'], ['vip', 'VIP/Plus'], ['artist', 'Sanatçı'], ['admin', 'Yetkili'], ['unverified_email', 'E-postası doğrulanmamış']]
          .map(([v, l]) => `<button class="cc-chip-btn${st.filter === v ? ' is-active' : ''}" data-filter="${v}" type="button">${l}</button>`).join('')}
      </div>
      <div class="cc-result-head-row"><strong id="ccu-total"></strong></div>
      <div class="cc-user-grid" id="ccu-list"><div class="cc-empty">Yükleniyor…</div></div>
      <div class="cc-pager" id="ccu-pager"></div>
    </div>
    <div class="cc-drawer" id="cc-drawer" hidden><div class="cc-drawer-scrim" data-close></div><div class="cc-drawer-panel" id="cc-drawer-panel"></div></div>`;

  const load = async () => {
    const params = new URLSearchParams({ limit: '48', offset: String(st.offset), sort: st.sort });
    if (st.q) params.set('q', st.q);
    if (st.filter) params.set('filter', st.filter);
    const list = $('#ccu-list');
    try {
      const data = await adminApi(`/cc/users?${params}`);
      $('#ccu-total').textContent = `${ccNumber(data.total)} kullanıcı`;
      list.innerHTML = data.items.length ? data.items.map(user => {
        const badges = [
          Number(user.banned) && '<span class="cc-pill cc-pill--danger">Yasaklı</span>',
          Number(user.is_admin) && '<span class="cc-pill cc-pill--info">Yetkili</span>',
          Number(user.is_red_verified) && '<span class="cc-pill cc-pill--accent"><i class="fas fa-circle-check"></i></span>',
          (Number(user.is_vip) || Number(user.is_plus)) && '<span class="cc-pill cc-pill--gold">VIP</span>'
        ].filter(Boolean).join('');
        const online = user.last_active && Date.now() - new Date(user.last_active).getTime() < 5 * 60000;
        return `<button class="cc-user-card" data-user="${user.id}" type="button">
          <span class="cc-user-avatar">${ccAvatar(Number(user.avatar_removed) ? '' : user.avatar, user.username)}${online ? '<i class="cc-online"></i>' : ''}</span>
          <span class="cc-user-names"><strong>${escHtml(user.nickname || user.username)}</strong><small>@${escHtml(user.username)}</small></span>
          <span class="cc-user-badges">${badges}</span>
          <span class="cc-user-meta"><span>${escHtml(user.email || 'e-posta yok')}</span><span>Katılım ${escHtml(new Date(user.created_at).toLocaleDateString('tr-TR'))}</span><span>${user.last_active ? 'Aktif ' + escHtml(timeAgo(user.last_active)) : 'Hiç aktif olmadı'}</span></span>
        </button>`;
      }).join('') : '<div class="cc-empty"><i class="fas fa-user-slash"></i> Eşleşen kullanıcı yok.</div>';
      const pages = Math.ceil(data.total / 48);
      const page = Math.floor(st.offset / 48) + 1;
      $('#ccu-pager').innerHTML = pages > 1 ? `<button class="cc-btn cc-btn--sm" data-page="-1" ${page <= 1 ? 'disabled' : ''} type="button"><i class="fas fa-chevron-left"></i></button><span>${page} / ${pages}</span><button class="cc-btn cc-btn--sm" data-page="1" ${page >= pages ? 'disabled' : ''} type="button"><i class="fas fa-chevron-right"></i></button>` : '';
      $('#ccu-pager').querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { st.offset = Math.max(0, st.offset + Number(b.dataset.page) * 48); load(); }));
    } catch (error) { list.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(error.message)}</div>`; }
  };

  let timer = null;
  $('#ccu-q').addEventListener('input', event => { clearTimeout(timer); timer = setTimeout(() => { st.q = event.target.value.trim(); st.offset = 0; load(); }, 350); });
  $('#ccu-sort').addEventListener('change', event => { st.sort = event.target.value; st.offset = 0; load(); });
  main.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
    st.filter = button.dataset.filter; st.offset = 0;
    main.querySelectorAll('[data-filter]').forEach(other => other.classList.toggle('is-active', other === button));
    load();
  }));
  $('#ccu-list').addEventListener('click', event => {
    const card = event.target.closest('[data-user]');
    if (card) ccUserDrawer(card.dataset.user);
  });
  $('#cc-drawer').addEventListener('click', event => { if (event.target.closest('[data-close]')) ccCloseDrawer(); });
  load();
  if (st.openId) { const id = st.openId; st.openId = null; ccUserDrawer(id); }
}

function ccCloseDrawer() {
  const drawer = $('#cc-drawer');
  if (!drawer) return;
  drawer.classList.remove('is-open');
  setTimeout(() => { drawer.hidden = true; }, 220);
  document.removeEventListener('keydown', ccDrawerKeys);
}
function ccDrawerKeys(event) { if (event.key === 'Escape') ccCloseDrawer(); }

async function ccUserDrawer(id, tab = 'profile') {
  const drawer = $('#cc-drawer');
  const panel = $('#cc-drawer-panel');
  if (!drawer || !panel) return;
  drawer.hidden = false;
  requestAnimationFrame(() => drawer.classList.add('is-open'));
  document.addEventListener('keydown', ccDrawerKeys);
  panel.innerHTML = '<div class="cc-empty">Yükleniyor…</div>';
  let data;
  try { data = await adminApi(`/cc/users/${id}`); }
  catch (error) { panel.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(error.message)}</div>`; return; }
  const u = data.user;
  const types = await ccTypes().catch(() => []);
  const typeLabel = key => types.find(type => type.key === key)?.label || key;
  const typeIcon = key => types.find(type => type.key === key)?.icon || 'square';
  const yes = value => Number(value) === 1 || value === true;
  const field = (key, label, type = 'text') => `<label class="cc-field"><span>${label}</span><input type="${type}" data-field="${key}" value="${escHtml(u[key] ?? '')}"></label>`;
  const flag = (key, label, hint) => `<label class="cc-toggle"><input type="checkbox" data-field="${key}"${yes(u[key]) ? ' checked' : ''}><span class="cc-switch"></span><span><strong>${label}</strong>${hint ? `<small>${hint}</small>` : ''}</span></label>`;

  panel.innerHTML = `
    <header class="cc-drawer-head">
      <span class="cc-drawer-avatar">${ccAvatar(yes(u.avatar_removed) ? '' : u.avatar, u.username)}</span>
      <div><h2>${escHtml(u.nickname || u.username)}</h2><p>@${escHtml(u.username)} · #${u.id}</p>
        <div class="cc-user-badges">
          ${yes(u.banned) ? '<span class="cc-pill cc-pill--danger">Yasaklı</span>' : ''}
          ${yes(u.is_admin) ? '<span class="cc-pill cc-pill--info">Yetkili</span>' : ''}
          ${u.two_factor_method && u.two_factor_method !== 'none' ? `<span class="cc-pill cc-pill--muted"><i class="fas fa-shield-halved"></i> 2AD: ${escHtml(u.two_factor_method)}</span>` : ''}
          ${u.has_app_lock ? '<span class="cc-pill cc-pill--muted"><i class="fas fa-lock"></i> Uygulama şifresi</span>' : ''}
        </div></div>
      <div class="cc-drawer-head-actions">
        <a class="cc-icon-btn" href="${escHtml(ccSiteUrl('/profil/' + encodeURIComponent(u.username)))}" target="_blank" rel="noopener" title="Profili aç"><i class="fas fa-arrow-up-right-from-square"></i></a>
        <button class="cc-icon-btn" data-close type="button" title="Kapat"><i class="fas fa-xmark"></i></button>
      </div>
    </header>
    <div class="cc-drawer-stats">
      <span><strong>${ccNumber(data.social.followers)}</strong>takipçi</span>
      <span><strong>${ccNumber(data.social.following)}</strong>takip</span>
      <span><strong>${ccNumber(data.social.dm_sent)}</strong>mesaj</span>
      <span><strong>${ccNumber(data.social.reports_against)}</strong>şikâyet</span>
      <span><strong>${ccNumber(data.sessions.length)}</strong>oturum</span>
    </div>
    <nav class="cc-tabs" role="tablist">
      ${[['profile', 'Profil'], ['content', 'İçerikler'], ['security', 'Güvenlik'], ['sessions', 'Oturumlar'], ['history', 'Geçmiş']]
        .map(([key, label]) => `<button class="cc-tab${tab === key ? ' is-active' : ''}" data-tab="${key}" type="button">${label}</button>`).join('')}
    </nav>
    <div class="cc-drawer-body">
      <section data-pane="profile">
        <div class="cc-form-grid">
          ${field('username', 'Kullanıcı adı')}${field('nickname', 'Görünen ad')}
          ${field('email', 'E-posta', 'email')}${field('title', 'Unvan')}
          ${field('location', 'Konum')}
          <label class="cc-field"><span>İsim rengi</span><span class="cc-color"><input type="color" data-field="name_color" value="${escHtml(/^#[0-9a-f]{6}$/i.test(u.name_color || '') ? u.name_color : '#ffffff')}"><button class="cc-link-btn" data-clear-color type="button">Varsayılana dön</button></span></label>
        </div>
        <label class="cc-field"><span>Biyografi</span><textarea data-field="bio" rows="3">${escHtml(u.bio || '')}</textarea></label>
        <div class="cc-toggle-list cc-toggle-list--grid">
          ${flag('is_red_verified', 'Onaylı hesap', 'Kırmızı tik')}
          ${flag('is_vip', 'VIP')}${flag('is_plus', 'Plus')}${flag('is_artist', 'Sanatçı')}
          ${flag('is_private', 'Gizli hesap')}${flag('email_verified', 'E-posta doğrulandı')}
          ${flag('show_in_suggestions', 'Önerilerde görünsün')}${flag('allow_mentions', 'Etiketlenebilir')}
        </div>
        <div class="cc-actionbar"><button class="cc-btn cc-btn--primary" id="ccu-save" type="button"><i class="fas fa-floppy-disk"></i> Değişiklikleri kaydet</button></div>
      </section>
      <section data-pane="content" hidden>
        <div class="cc-tiles cc-tiles--compact">
          ${Object.entries(data.content_counts || {}).map(([key, total]) => `
            <button class="cc-tile" data-goto-type="${key}" type="button" ${!total ? 'disabled' : ''}>
              <i class="fas fa-${escHtml(typeIcon(key))}"></i><span class="cc-tile-label">${escHtml(typeLabel(key))}</span><strong>${total === null ? '—' : ccNumber(total)}</strong>
            </button>`).join('')}
        </div>
      </section>
      <section data-pane="security" hidden>
        <div class="cc-action-grid">
          ${[['logout_all', 'right-from-bracket', 'Tüm oturumları kapat', 'Her cihazdan çıkış yapılır.'],
             ['reset_2fa', 'shield-halved', '2AD’yi sıfırla', 'Güvenlik sorusu, PIN ve e-posta doğrulaması kaldırılır.'],
             ['reset_app_lock', 'lock-open', 'Uygulama şifresini kaldır', 'Hesap tekrar şifresiz açılır.'],
             ['reset_chat_lock', 'comment-slash', 'Sohbet kilitlerini sıfırla', 'Kilitli sohbetler açılır, kilit şifreleri silinir.'],
             ['force_password_reset', 'key', 'Şifre değiştirmeye zorla', 'Sonraki girişte yeni şifre ister.'],
             ['verify_email', 'envelope-circle-check', 'E-postayı doğrula', 'Doğrulama beklemeden onaylanır.'],
             ['remove_avatar', 'user-xmark', 'Profil fotoğrafını kaldır', 'Varsayılan avatar gösterilir.'],
             ['clear_bio', 'eraser', 'Biyografiyi temizle', 'Biyografi ve bağlantılar silinir.']]
            .map(([action, icon, label, hint]) => `<button class="cc-action" data-user-action="${action}" type="button"><i class="fas fa-${icon}"></i><strong>${label}</strong><small>${hint}</small></button>`).join('')}
        </div>
        <p class="cc-note"><i class="fas fa-circle-info"></i> Yasaklama ve kısıtlamalar “Kullanıcılar” bölümündeki mevcut araçlardan yapılır.</p>
      </section>
      <section data-pane="sessions" hidden>
        ${data.sessions.length ? `<div class="cc-mini-list">${data.sessions.map(session => `
          <div class="cc-mini cc-mini--row">
            <i class="fas fa-${/iphone|android|mobile|ipad/i.test(`${session.device} ${session.os}`) ? 'mobile-screen' : 'desktop'}"></i>
            <span class="cc-mini-text"><strong>${escHtml([session.device, session.browser, session.os].filter(Boolean).join(' · ') || 'Bilinmeyen cihaz')}</strong>
              <small>${escHtml(session.ip || '—')} · ${escHtml(session.location || 'konum yok')} · son ${escHtml(timeAgo(session.last_seen_at || session.created_at))}</small></span>
            <button class="cc-btn cc-btn--sm" data-revoke="${escHtml(session.token_hint)}" type="button">Kapat</button>
          </div>`).join('')}</div>` : '<div class="cc-empty cc-empty--sm">Açık oturum yok.</div>'}
      </section>
      <section data-pane="history" hidden>
        <h3 class="cc-subhead">Girişler</h3>
        ${data.logins.length ? `<div class="cc-mini-list">${data.logins.map(row => `<div class="cc-mini"><span class="cc-pill cc-pill--${row.status === 'success' ? 'ok' : 'warn'}">${escHtml(row.status || '—')}</span><span class="cc-mini-text">${escHtml(row.ip || '')} · ${escHtml([row.device, row.browser].filter(Boolean).join(' · '))}</span><small>${escHtml(formatDate(row.created_at))}</small></div>`).join('')}</div>` : '<div class="cc-empty cc-empty--sm">Giriş kaydı yok.</div>'}
        <h3 class="cc-subhead">Kısıtlamalar</h3>
        ${data.restrictions.length ? `<div class="cc-mini-list">${data.restrictions.map(row => `<div class="cc-mini"><code>${escHtml(row.restriction_type || '')}</code><span class="cc-mini-text">${escHtml(row.reason || '')}</span><small>${row.revoked_at ? 'kaldırıldı' : row.expires_at ? escHtml(formatDate(row.expires_at)) + ' tarihine kadar' : 'süresiz'}</small></div>`).join('')}</div>` : '<div class="cc-empty cc-empty--sm">Kısıtlama yok.</div>'}
        <h3 class="cc-subhead">İşlem kaydı</h3>
        ${data.logs.length ? `<div class="cc-mini-list">${data.logs.map(row => `<div class="cc-mini"><code>${escHtml(row.action)}</code><span class="cc-mini-text">${escHtml(row.actor)} → ${escHtml(row.target || '')}</span><small>${escHtml(formatDate(row.created_at))}</small></div>`).join('')}</div>` : '<div class="cc-empty cc-empty--sm">Kayıt yok.</div>'}
      </section>
    </div>`;

  const showTab = key => {
    panel.querySelectorAll('.cc-tab').forEach(t => t.classList.toggle('is-active', t.dataset.tab === key));
    panel.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== key; });
  };
  panel.querySelectorAll('.cc-tab').forEach(t => t.addEventListener('click', () => showTab(t.dataset.tab)));
  showTab(tab);

  let colorCleared = false;
  panel.querySelector('[data-clear-color]')?.addEventListener('click', () => { colorCleared = true; toast('Kaydedince varsayılan renge döner'); });
  $('#ccu-save').addEventListener('click', async event => {
    const button = event.currentTarget;
    const payload = {};
    panel.querySelectorAll('[data-pane="profile"] [data-field]').forEach(input => {
      const key = input.dataset.field;
      if (input.type === 'checkbox') { if (input.checked !== yes(u[key])) payload[key] = input.checked; }
      else if (key === 'name_color') {
        if (colorCleared) payload.name_color = '';
        else if (input.value.toLowerCase() !== String(u.name_color || '').toLowerCase() && u.name_color) payload.name_color = input.value;
        else if (!u.name_color && input.value.toLowerCase() !== '#ffffff') payload.name_color = input.value;
      } else if (input.value !== String(u[key] ?? '')) payload[key] = input.value;
    });
    if (!Object.keys(payload).length) { toast('Değişiklik yok'); return; }
    button.disabled = true;
    try { await adminApi(`/cc/users/${u.id}`, { method: 'PATCH', body: JSON.stringify(payload) }); toast('Kullanıcı güncellendi'); ccUserDrawer(u.id, 'profile'); }
    catch (error) { toast(error.message, 'error'); button.disabled = false; }
  });
  panel.querySelectorAll('[data-user-action]').forEach(button => button.addEventListener('click', async () => {
    const label = button.querySelector('strong').textContent;
    if (!await ccConfirm(`@${u.username} için “${label}” uygulansın mı?`)) return;
    button.disabled = true;
    try { const result = await adminApi(`/cc/users/${u.id}/action`, { method: 'POST', body: JSON.stringify({ action: button.dataset.userAction }) }); toast(result.message || 'Tamam'); ccUserDrawer(u.id, 'security'); }
    catch (error) { toast(error.message, 'error'); button.disabled = false; }
  }));
  panel.querySelectorAll('[data-revoke]').forEach(button => button.addEventListener('click', async () => {
    button.disabled = true;
    try { await adminApi(`/cc/users/${u.id}/sessions/${encodeURIComponent(button.dataset.revoke)}`, { method: 'DELETE' }); toast('Oturum kapatıldı'); ccUserDrawer(u.id, 'sessions'); }
    catch (error) { toast(error.message, 'error'); button.disabled = false; }
  }));
  panel.querySelectorAll('[data-goto-type]').forEach(button => button.addEventListener('click', () => {
    ccCloseDrawer();
    ccOpenContent({ type: button.dataset.gotoType, user: u.username });
  }));
}

// ── 4. Site anahtarları ────────────────────────────────────────────────────
async function renderCcSwitches(main) {
  let data;
  try { data = await adminApi('/cc/switches'); }
  catch (error) { main.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(error.message)}</div>`; return; }
  const groups = {};
  data.switches.forEach(item => { (groups[item.group] ||= []).push(item); });
  main.innerHTML = `
    <div class="cc-page">
      <header class="cc-hero">
        <div class="cc-hero-icon"><i class="fas fa-toggle-on"></i></div>
        <div class="cc-hero-text"><h1>Site Anahtarları</h1><p>Sitenin özelliklerini tek yerden aç ve kapat. Değişiklik birkaç saniye içinde herkese yansır.</p></div>
      </header>
      ${Object.entries(groups).map(([group, items]) => `
        <section class="cc-card${group === 'Acil durum' ? ' cc-card--danger' : ''}">
          <div class="cc-card-head"><h2>${escHtml(group)}</h2></div>
          <div class="cc-toggle-list">
            ${items.map(item => `<label class="cc-toggle${item.danger ? ' cc-toggle--danger' : ''}">
              <input type="checkbox" data-switch="${escHtml(item.key)}"${item.value ? ' checked' : ''}><span class="cc-switch"></span>
              <span><strong>${escHtml(item.label)}</strong>${item.hint ? `<small>${escHtml(item.hint)}</small>` : ''}</span></label>`).join('')}
          </div>
          ${group === 'Acil durum' ? `<label class="cc-field"><span>Bakım ekranındaki mesaj</span>
            <div class="cc-inline-form"><input type="text" id="cc-maint-msg" maxlength="300" value="${escHtml(data.maintenance_message)}" placeholder="CigCig kısa bir bakımda. Birazdan geri döneceğiz.">
            <button class="cc-btn" id="cc-maint-save" type="button">Kaydet</button></div></label>` : ''}
        </section>`).join('')}
    </div>`;

  main.querySelectorAll('[data-switch]').forEach(input => input.addEventListener('change', async () => {
    const item = data.switches.find(entry => entry.key === input.dataset.switch);
    if (item?.danger && input.checked && !await ccConfirm(`“${item.label}” açılsın mı? ${item.hint || ''}`)) { input.checked = false; return; }
    input.disabled = true;
    try {
      await adminApi('/cc/switches', { method: 'PUT', body: JSON.stringify({ key: input.dataset.switch, value: input.checked }) });
      toast(`${item?.label || 'Ayar'} ${input.checked ? 'açıldı' : 'kapatıldı'}`);
    } catch (error) { toast(error.message, 'error'); input.checked = !input.checked; }
    input.disabled = false;
  }));
  $('#cc-maint-save')?.addEventListener('click', async () => {
    try { await adminApi('/cc/switches', { method: 'PUT', body: JSON.stringify({ key: 'site_maintenance_message', value: $('#cc-maint-msg').value }) }); toast('Bakım mesajı kaydedildi'); }
    catch (error) { toast(error.message, 'error'); }
  });
}

// ── 5. Yükleme hataları ────────────────────────────────────────────────────
async function renderCcUploads(main) {
  let rows;
  try { rows = await adminApi('/cc/upload-failures?limit=300'); }
  catch (error) { main.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(error.message)}</div>`; return; }
  const stages = { start: 'Başlatma', status: 'Durum', chunks: 'Parça yükleme', chunk: 'Parça kaydı', finalize: 'Depolamaya aktarım', 'finalize-start': 'Aktarım başlatma', banner: 'Kapak', publish: 'Yayınlama', client: 'Tarayıcı' };
  const byStage = {};
  rows.forEach(row => { byStage[row.stage] = (byStage[row.stage] || 0) + 1; });
  main.innerHTML = `
    <div class="cc-page">
      <header class="cc-hero">
        <div class="cc-hero-icon"><i class="fas fa-cloud-arrow-up"></i></div>
        <div class="cc-hero-text"><h1>Yükleme Hataları</h1><p>Reals ve video yüklemelerinde yaşanan her hata, hangi aşamada ve neden olduğuyla burada.</p></div>
      </header>
      ${rows.length ? `<div class="cc-chips">${Object.entries(byStage).sort((a, b) => b[1] - a[1]).map(([stage, count]) => `<span class="cc-chip-static">${escHtml(stages[stage] || stage)} <b>${count}</b></span>`).join('')}</div>` : ''}
      <section class="cc-card">
        ${rows.length ? `<div class="cc-mini-list">${rows.map(row => {
          const d = row.detail || {};
          return `<div class="cc-fail">
            <div class="cc-fail-head"><span class="cc-pill cc-pill--warn">${escHtml(stages[row.stage] || row.stage)}</span>
              ${d.status ? `<code>HTTP ${escHtml(d.status)}</code>` : ''}
              <strong>@${escHtml(row.actor)}</strong><small>${escHtml(formatDate(row.created_at))}</small></div>
            <p class="cc-fail-msg">${escHtml(d.message || '—')}</p>
            <div class="cc-fail-meta">
              ${d.is_reals !== undefined ? `<span>${d.is_reals ? 'Reals' : 'Video'}</span>` : ''}
              ${d.file_size ? `<span>${ccFormatBytes(d.file_size)}</span>` : ''}
              ${d.file_type ? `<span>${escHtml(d.file_type)}</span>` : ''}
              ${d.uploaded_bytes ? `<span>${ccFormatBytes(d.uploaded_bytes)} yüklenmişti</span>` : ''}
              ${d.persisted === false ? '<span>kalıcı kayıt yapılamadı</span>' : ''}
              ${d.storage ? `<span>depolama: ${escHtml(d.storage)}</span>` : ''}
              <span>${escHtml([row.device, row.operating_system].filter(Boolean).join(' · '))}</span>
            </div>
          </div>`;
        }).join('')}</div>` : '<div class="cc-empty"><i class="fas fa-check-circle"></i> Kayıtlı yükleme hatası yok. Bir yükleme başarısız olursa nedeni burada görünecek.</div>'}
      </section>
    </div>`;
}

// ── 6. Denetim kaydı ───────────────────────────────────────────────────────
async function renderCcAudit(main) {
  main.innerHTML = `
    <div class="cc-page">
      <header class="cc-hero">
        <div class="cc-hero-icon"><i class="fas fa-clipboard-list"></i></div>
        <div class="cc-hero-text"><h1>Denetim Kaydı</h1><p>Sitede yapılan tüm işlemler: kim, neyi, ne zaman, nereden.</p></div>
      </header>
      <div class="cc-toolbar"><label class="cc-search"><i class="fas fa-magnifying-glass"></i><input type="search" id="cca-q" placeholder="Yetkili, işlem, hedef veya ayrıntı ara…"></label></div>
      <section class="cc-card"><div id="cca-list"><div class="cc-empty">Yükleniyor…</div></div></section>
    </div>`;
  const load = async () => {
    const q = $('#cca-q').value.trim();
    const list = $('#cca-list');
    try {
      const rows = await adminApi(`/cc/audit?limit=300${q ? `&q=${encodeURIComponent(q)}` : ''}`);
      list.innerHTML = rows.length ? `<div class="cc-table">${rows.map(row => `
        <div class="cc-table-row">
          <span class="cc-table-time">${escHtml(formatDate(row.created_at))}</span>
          <strong>${escHtml(row.actor || '—')}</strong>
          <code>${escHtml(row.action)}</code>
          <span class="cc-table-target">${escHtml(row.target || '')}</span>
          <span class="cc-table-detail" title="${escHtml(row.detail || '')}">${escHtml(String(row.detail || '').slice(0, 140))}</span>
          <small>${escHtml(row.ip || '')}</small>
        </div>`).join('')}</div>` : '<div class="cc-empty">Kayıt yok.</div>';
    } catch (error) { list.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(error.message)}</div>`; }
  };
  let timer = null;
  $('#cca-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 350); });
  load();
}

async function renderAuthorityLogs(main) {
  let logs = [];
  try { logs = await adminApi('/authority-logs'); } catch (e) { main.innerHTML = `<p style="color:var(--red2);padding:20px">${escHtml(e.message)}</p>`; return; }
  const render = rows => rows.length ? rows.map(log => `<div class="route-log-row"><div class="route-log-main"><span class="route-log-user"><i class="fas fa-user-shield"></i>${escHtml(log.actor || '—')}</span><span class="route-log-route">${escHtml(log.action || '—')}</span><span class="route-log-arrow"><i class="fas fa-arrow-right"></i></span><span class="route-log-redirect">${escHtml(log.target || '—')}</span></div><div class="route-log-meta"><span><i class="fas fa-network-wired"></i>${escHtml(log.ip || '—')}</span><span><i class="fas fa-clock"></i>${formatDate(log.created_at)}</span><span><i class="fas fa-file-lines"></i>${escHtml(log.detail || '—')}</span></div></div>`).join('') : '<div style="padding:36px;text-align:center;color:var(--text3)">Yetkili müdahalesi bulunamadı</div>';
  main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-user-shield"></i></div> Yetkili Logları <span style="font-size:13px;font-weight:400;color:var(--text2)">(${logs.length})</span></div><div class="adm-search"><i class="fas fa-search"></i><input id="authority-log-search" type="text" placeholder="Yetkili, işlem, kullanıcı, IP veya tarih ara..." style="min-width:300px"></div></div><div class="card"><div id="authority-logs-list">${render(logs)}</div></div>`;
  $('#authority-log-search').addEventListener('input', event => { const q = event.target.value.toLowerCase(); $('#authority-logs-list').innerHTML = render(logs.filter(log => JSON.stringify(log).toLowerCase().includes(q))); });
}

// ===== MESSAGES =====
async function renderAdminMessages(main) {
  let users = [], conversations = [];
  try { [users, conversations] = await Promise.all([adminApi('/users'), adminApi('/conversations')]); } catch (e) {
    main.innerHTML = `<p style="color:var(--red2);padding:20px">${e.message}</p>`; return;
  }
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-envelope"></i></div> Mesajlar <span style="font-size:13px;font-weight:400;color:var(--text2)">(${users.length} kullanıcı)</span></div>
      <div class="adm-search"><i class="fas fa-search"></i><input id="admin-message-user-search" type="text" placeholder="Kullanıcı veya mesaj ara..." style="min-width:260px"></div>
    </div>
    <div class="card admin-message-conversations-card">
      <div class="card-header"><span><i class="fas fa-comments" style="color:var(--red2);margin-right:8px"></i>Tüm konuşmalar</span><span style="color:var(--text2);font-size:12px">${conversations.length} konuşma</span></div>
      <div class="table-wrap"><table><thead><tr><th>Konuşma</th><th>Son aktivite</th><th>Mesaj</th><th></th></tr></thead><tbody id="admin-conversations-body"></tbody></table></div>
    </div>
    <div class="card admin-message-users-card">
      <div style="padding:14px 16px;color:var(--text2);font-size:12px;border-bottom:1px solid var(--border)"><i class="fas fa-shield-halved" style="color:var(--green);margin-right:6px"></i>Normal kullanıcılar için E2E görünümü korunur. Moderasyon amacıyla adminler tüm mesaj metinlerini ve silinmiş mesaj durumlarını bu panelde görebilir.</div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Kullanıcı</th><th>E-posta</th><th>İşlem</th></tr></thead><tbody id="admin-message-users-body"></tbody>
        </table>
      </div>
    </div>`;
  const searchResults = document.createElement('div');
  searchResults.id = 'admin-message-search-results';
  searchResults.className = 'card admin-message-search-results';
  searchResults.style.display = 'none';
  main.appendChild(searchResults);
  // Sohbeti yonetici gozuyle degil, o sohbete girmis gibi gosterir:
  // iki taraf baloncuk olarak karsilikli dizilir, gun ayraclari konur,
  // medya ve musik ekleri kart olarak cizilir. Silinen mesajlar da
  // gorunur kalir ama ne zaman ve kim tarafindan silindigi isaretlenir.
  const auditAvatarHTML = (avatar, removed, name) =>
    avatar && Number(removed) !== 1
      ? `<img src="${escHtml(avatar)}" alt="" class="adm-dm-avatar" />`
      : `<span class="adm-dm-avatar is-placeholder">${escHtml((name || '?').slice(0, 1).toLocaleUpperCase('tr-TR'))}</span>`;

  const auditDayLabel = value => {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    return date.toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' });
  };
  const auditTimeLabel = value => {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    return date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  };

  const showAudit = async (conversationId, title, focusMessageId = '') => {
    const audit = await adminApi('/conversations/' + conversationId + '/messages');
    const messages = audit.messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const conversation = audit.conversation || {};
    const leftName = conversation.user1_nickname || conversation.user1 || '';
    const rightName = conversation.user2_nickname || conversation.user2 || '';

    const renderAuditMessages = (query = '') => {
      const needle = query.trim().toLocaleLowerCase('tr-TR');
      let lastDay = '';
      const parts = [];
      messages.forEach(message => {
        const searchText = `${message.content || ''} ${message.sender_username || ''} ${message.shared_song_id ? 'müzik' : ''}`.toLocaleLowerCase('tr-TR');
        if (needle && !searchText.includes(needle)) return;
        const day = auditDayLabel(message.created_at);
        if (day && day !== lastDay) {
          lastDay = day;
          parts.push(`<div class="adm-dm-day"><span>${escHtml(day)}</span></div>`);
        }
        const deletedForAll = Number(message.deleted_for_all) === 1;
        const deletedBySender = Number(message.deleted_by_sender) === 1;
        const deletedByReceiver = Number(message.deleted_by_receiver) === 1;
        const deleted = deletedForAll || deletedBySender || deletedByReceiver;
        const side = message.sender_username === conversation.user1 ? 'is-left' : 'is-right';
        const mediaCount = Array.isArray(message.image_urls) ? message.image_urls.length : 0;
        const images = mediaCount ? message.image_urls : (message.image_url ? [message.image_url] : []);
        const mediaHTML = images.length
          ? `<div class="adm-dm-media" data-count="${Math.min(images.length, 4)}">
               ${images.slice(0, 4).map(url => `<a href="${escHtml(url)}" target="_blank" rel="noopener noreferrer"><img src="${escHtml(url)}" alt="" loading="lazy" /></a>`).join('')}
               ${images.length > 4 ? `<span class="adm-dm-media-more">+${images.length - 4}</span>` : ''}
             </div>`
          : '';
        const songHTML = message.shared_song_id
          ? '<span class="adm-dm-chip"><i class="fas fa-music"></i> Paylaşılan müzik</span>' : '';
        const callHTML = message.call_event
          ? '<span class="adm-dm-chip"><i class="fas fa-phone"></i> Arama kaydı</span>' : '';
        const notes = [
          deletedForAll ? `Herkesten silindi${message.deleted_for_all_at ? ' · ' + formatDate(message.deleted_for_all_at) : ''}` : '',
          deletedBySender ? `Gönderen sildi${message.deleted_by_sender_at ? ' · ' + formatDate(message.deleted_by_sender_at) : ''}` : '',
          deletedByReceiver ? `Alıcı sildi${message.deleted_by_receiver_at ? ' · ' + formatDate(message.deleted_by_receiver_at) : ''}` : ''
        ].filter(Boolean);
        const body = message.content
          ? `<div class="adm-dm-text">${escHtml(message.content)}</div>`
          : (mediaHTML || songHTML || callHTML ? '' : '<div class="adm-dm-text is-empty">[Boş mesaj]</div>');
        parts.push(`<div class="adm-dm-line ${side}${deleted ? ' is-deleted' : ''}" data-message-id="${escHtml(String(message.id))}">
          <div class="adm-dm-bubble">
            ${body}${mediaHTML}${songHTML}${callHTML}
            <span class="adm-dm-time">${escHtml(auditTimeLabel(message.created_at))}</span>
            ${notes.length ? `<span class="adm-dm-note"><i class="fas fa-trash-can"></i> ${escHtml(notes.join(' · '))}</span>` : ''}
          </div>
        </div>`);
      });
      return parts.length ? parts.join('') : '<div class="admin-audit-empty">Bu aramayla eşleşen mesaj yok.</div>';
    };

    const initialQuery = focusMessageId
      ? (messages.find(message => String(message.id) === String(focusMessageId))?.content || '') : '';

    showModal(title, `<div class="admin-chat-audit adm-dm-audit">
      <div class="adm-dm-header">
        <div class="adm-dm-party is-left">
          ${auditAvatarHTML(conversation.user1_avatar, conversation.user1_avatar_removed, leftName)}
          <span><b>${escHtml(leftName)}</b><small>@${escHtml(conversation.user1 || '')}</small></span>
        </div>
        <i class="fas fa-right-left adm-dm-header-icon" aria-hidden="true"></i>
        <div class="adm-dm-party is-right">
          <span><b>${escHtml(rightName)}</b><small>@${escHtml(conversation.user2 || '')}</small></span>
          ${auditAvatarHTML(conversation.user2_avatar, conversation.user2_avatar_removed, rightName)}
        </div>
      </div>
      <div class="admin-chat-audit-search"><button type="button" class="btn btn-outline" id="admin-chat-audit-search-toggle" aria-label="Sohbette ara"><i class="fas fa-magnifying-glass"></i></button><input id="admin-chat-audit-search" type="search" placeholder="Bu sohbette mesaj ara..." aria-label="Bu sohbette mesaj ara" value="${escHtml(initialQuery)}" /></div>
      <div class="adm-dm-thread" id="admin-chat-audit-messages">${renderAuditMessages(initialQuery)}</div>
      <div class="adm-dm-footer"><i class="fas fa-shield-halved"></i> ${messages.length} mesaj · silinenler dahil moderasyon görünümü</div>
    </div>`);

    const searchInput = $('#admin-chat-audit-search');
    const messagesContainer = $('#admin-chat-audit-messages');
    const scrollToEnd = () => { if (messagesContainer) messagesContainer.scrollTop = messagesContainer.scrollHeight; };
    const renderSearchResults = () => {
      messagesContainer.innerHTML = renderAuditMessages(searchInput.value.trim());
      const focus = focusMessageId
        ? messagesContainer.querySelector(`[data-message-id="${CSS.escape(String(focusMessageId))}"]`)
        : null;
      if (focus) {
        focus.scrollIntoView({ block: 'center' });
        focus.classList.add('is-focused');
      } else scrollToEnd();
    };
    searchInput?.addEventListener('input', renderSearchResults);
    $('#admin-chat-audit-search-toggle')?.addEventListener('click', () => {
      searchInput?.focus();
      searchInput?.select();
    });
    // Sohbete girmis gibi: en alttan, yani son mesajdan baslar.
    if (focusMessageId) renderSearchResults(); else scrollToEnd();
  };
  const conversationsBody = $('#admin-conversations-body');
  if (conversationsBody) {
    conversationsBody.innerHTML = conversations.length ? conversations.map(conversation => `<tr>
      <td><strong>${escHtml(conversation.user1)} ↔ ${escHtml(conversation.user2)}</strong></td>
      <td style="font-size:11px;color:var(--text3)">${formatDate(conversation.last_message_at)}</td>
      <td><span class="badge badge-gray">${conversation.message_count}</span></td>
      <td><button class="btn btn-outline btn-xs admin-conversation-open" data-id="${conversation.id}" data-title="${escHtml(conversation.user1)} ↔ ${escHtml(conversation.user2)}"><i class="fas fa-eye"></i> Tümünü gör</button></td>
    </tr>`).join('') : '<tr><td colspan="4" style="text-align:center;color:var(--text3);padding:24px">Henüz konuşma yok</td></tr>';
    conversationsBody.querySelectorAll('.admin-conversation-open').forEach(button => button.addEventListener('click', () => showAudit(button.dataset.id, button.dataset.title)));
  }
  const renderUsers = list => {
    const body = $('#admin-message-users-body'); if (!body) return;
    body.innerHTML = list.length ? list.map(user => `<tr><td><strong>${escHtml(user.username)}</strong></td><td style="color:var(--text3)">${escHtml(user.email || '—')}</td><td><button class="btn btn-outline btn-xs admin-user-messages" data-id="${user.id}" data-username="${escHtml(user.username)}"><i class="fas fa-comments"></i> Mesajlarını gör</button></td></tr>`).join('') : '<tr><td colspan="3" style="text-align:center;color:var(--text3);padding:32px">Kullanıcı bulunamadı</td></tr>';
    body.querySelectorAll('.admin-user-messages').forEach(btn => btn.addEventListener('click', async () => {
      try {
        const convs = await adminApi('/users/' + btn.dataset.id + '/conversations');
        showModal(`${btn.dataset.username} - DM listesi`, `<div class="admin-conversation-list">${convs.length ? convs.map(c => `<button class="admin-conversation-choice" data-id="${c.id}" data-u1="${escHtml(c.user1)}" data-u2="${escHtml(c.user2)}"><span><strong>${escHtml(c.user1)}</strong> <i class="fas fa-arrow-right"></i> <strong>${escHtml(c.user2)}</strong></span><small>${c.message_count} mesaj · ${formatDate(c.last_message_at)}</small></button>`).join('') : '<div class="admin-audit-empty">Bu kullanıcının konuşması yok.</div>'}</div>`);
        document.querySelectorAll('.admin-conversation-choice').forEach(choice => choice.addEventListener('click', async () => {
          await showAudit(choice.dataset.id, `${choice.dataset.u1} ↔ ${choice.dataset.u2}`);
        }));
      } catch(e) { toast(e.message, 'error'); }
    }));
  };
  renderUsers(users);
  let searchTimer;
  $('#admin-message-user-search')?.addEventListener('input', event => {
    const q = event.target.value.trim();
    const lowered = q.toLocaleLowerCase('tr-TR');
    renderUsers(users.filter(user => `${user.username} ${user.email || ''}`.toLocaleLowerCase('tr-TR').includes(lowered)));
    clearTimeout(searchTimer);
    if (q.length < 2) { searchResults.style.display = 'none'; searchResults.innerHTML = ''; return; }
    searchTimer = setTimeout(async () => {
      try {
        const results = await adminApi('/messages/search?q=' + encodeURIComponent(q));
        searchResults.style.display = '';
        searchResults.innerHTML = `<div class="card-header"><span><i class="fas fa-message" style="color:var(--red2);margin-right:8px"></i>Mesaj sonuçları (${results.length})</span></div><div class="admin-message-search-list">${results.length ? results.map(result => `<button class="admin-message-search-result" data-message-id="${result.id}" data-conversation-id="${result.conversation_id}" data-title="${escHtml(result.user1)} ↔ ${escHtml(result.user2)}"><span class="admin-search-result-meta"><strong>${escHtml(result.sender_username)}</strong> · ${formatDate(result.created_at)}</span><span class="admin-search-result-users">${escHtml(result.user1)} ↔ ${escHtml(result.user2)}</span><span class="admin-search-result-content ${result.audit_status !== 'visible' ? 'is-deleted' : ''}">${escHtml(result.content || '[Medya]')}</span>${result.audit_status === 'deleted_for_all' ? '<em>Herkesten silindi</em>' : result.audit_status === 'deleted_for_user' ? '<em>Kendisinden silindi</em>' : ''}</button>`).join('') : '<div class="admin-audit-empty">Bu metni içeren mesaj bulunamadı.</div>'}</div>`;
        searchResults.querySelectorAll('.admin-message-search-result').forEach(result => result.addEventListener('click', () => showAudit(result.dataset.conversationId, result.dataset.title, result.dataset.messageId)));
      } catch (error) { searchResults.style.display = ''; searchResults.innerHTML = `<div class="admin-audit-empty">${escHtml(error.message)}</div>`; }
    }, 250);
  });
}

async function renderMessageReports(main) {
  let reports = [];
  try { reports = await adminApi('/message-reports?status=open'); }
  catch (error) { main.innerHTML = `<div class="card card-body" style="color:var(--red2)">${escHtml(error.message)}</div>`; return; }
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-flag"></i></div> Bildirilenler <span style="font-size:13px;font-weight:400;color:var(--text2)">(${reports.length} açık bildirim)</span></div>
      <button class="btn btn-outline btn-sm" id="reports-refresh"><i class="fas fa-rotate"></i> Yenile</button>
    </div>
    <div class="card">
      <div class="admin-report-intro"><i class="fas fa-circle-info"></i> Aşağıda “şu kişi, şu mesajda bildirimde bulundu” şeklinde raporlanan DM içerikleri görünür. Admin incelemesi için plaintext gösterilir.</div>
      <div class="admin-reports-list">${reports.length ? reports.map(report => `
        <article class="admin-report-card">
          <div class="admin-report-head"><span><i class="fas fa-user"></i> <strong>${escHtml(report.reporter_username)}</strong> bildirdi</span><time>${formatDate(report.created_at)}</time></div>
          <div class="admin-report-context"><span>${escHtml(report.user1)} ↔ ${escHtml(report.user2)}</span><span>Mesaj sahibi: <strong>${escHtml(report.sender_username)}</strong></span></div>
          <div class="admin-report-message">${report.image_url ? '<i class="fas fa-image"></i> Medya eki · ' : ''}${escHtml(report.content || '[Boş mesaj]')}</div>
          <div class="admin-report-reason"><b>Bildirim nedeni:</b> ${escHtml(report.reason || 'Belirtilmedi')}</div>
          <div class="admin-report-actions">
            <button class="btn btn-outline btn-xs report-action" data-id="${report.id}" data-status="dismissed"><i class="fas fa-check"></i> Bildirimi kapat</button>
            <button class="btn btn-danger btn-xs report-action" data-id="${report.id}" data-status="removed"><i class="fas fa-trash"></i> Mesajı kaldır</button>
            <button class="btn btn-ghost btn-xs report-conversation" data-id="${report.conversation_id}" data-title="${escHtml(report.user1)} ↔ ${escHtml(report.user2)}"><i class="fas fa-comments"></i> Konuşmayı aç</button>
          </div>
        </article>`).join('') : '<div class="admin-audit-empty">Açık mesaj bildirimi yok.</div>'}</div>
    </div>`;
  $('#reports-refresh')?.addEventListener('click', () => loadSection('message-reports'));
  document.querySelectorAll('.report-action').forEach(button => button.addEventListener('click', async () => {
    try { await adminApi(`/message-reports/${button.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status: button.dataset.status }) }); toast(button.dataset.status === 'removed' ? 'Mesaj kaldırıldı' : 'Bildirim kapatıldı'); loadSection('message-reports'); }
    catch (error) { toast(error.message, 'error'); }
  }));
  document.querySelectorAll('.report-conversation').forEach(button => button.addEventListener('click', async () => {
    try {
      const audit = await adminApi(`/conversations/${button.dataset.id}/messages`);
      showModal(button.dataset.title, `<div class="admin-audit-list">${audit.messages.map(message => `<div class="admin-audit-message"><span class="admin-audit-sender"><small>${formatDate(message.created_at)}</small>${escHtml(message.sender_username)}</span><div class="admin-plaintext-message">${escHtml(message.content || '[Boş mesaj]')}</div></div>`).join('')}</div>`);
    } catch (error) { toast(error.message, 'error'); }
  }));
}

async function renderUserReports(main) {
  let status = 'open';
  const loadReports = async () => {
    main.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    try {
      const reports = await adminApi(`/user-reports?status=${encodeURIComponent(status)}`);
      const categoryLabels = {
        safety: 'Güvenlik ve istismar',
        harassment: 'Taciz veya zorbalık',
        hate: 'Nefret söylemi',
        inappropriate: 'Uygunsuz içerik',
        spam: 'Spam veya dolandırıcılık',
        impersonation: 'Taklit veya sahte hesap',
        privacy: 'Gizlilik ihlali',
        other: 'Diğer'
      };
      main.innerHTML = `<div class="adm-section-header">
        <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-shield-heart"></i></div> Kullanıcı Bildirimleri <span style="font-size:13px;font-weight:400;color:var(--text2)">(${reports.length})</span></div>
        <label style="display:flex;align-items:center;gap:8px;margin:0;color:var(--text2);font-size:12px">Durum
          <select id="user-report-filter" style="width:auto"><option value="open">Açık</option><option value="resolved">İncelendi</option><option value="dismissed">Kapatıldı</option><option value="all">Tümü</option></select>
        </label>
      </div>
      <div class="card"><div class="admin-reports-list">${reports.length ? reports.map(report => `<article class="admin-report-card${report.category === 'safety' ? ' is-safety-report' : ''}">
        <div class="admin-report-head"><span><i class="fas fa-user"></i> <strong>${escHtml(report.reporter_username)}</strong> bildirdi</span><time>${formatDate(report.created_at)}</time></div>
        <div class="admin-report-context"><span>Hesap: <strong>${report.target_username ? `@${escHtml(report.target_username)}` : 'Belirtilmedi'}</strong></span>
          <span class="user-report-category">${escHtml(categoryLabels[report.category] || report.category)}</span><span>Durum: ${escHtml(report.status)}</span></div>
        ${report.details ? `<div class="admin-report-message">${escHtml(report.details)}</div>` : '<div class="admin-report-reason">Ek açıklama yok.</div>'}
        <div class="admin-report-actions">
          ${report.status !== 'resolved' ? `<button class="btn btn-outline btn-xs user-report-action" data-id="${report.id}" data-status="resolved"><i class="fas fa-check"></i> İncelendi</button>` : ''}
          ${report.status !== 'dismissed' ? `<button class="btn btn-ghost btn-xs user-report-action" data-id="${report.id}" data-status="dismissed"><i class="fas fa-xmark"></i> Kapat</button>` : ''}
          ${report.status !== 'open' ? `<button class="btn btn-ghost btn-xs user-report-action" data-id="${report.id}" data-status="open"><i class="fas fa-rotate-left"></i> Yeniden aç</button>` : ''}
        </div></article>`).join('') : '<div class="admin-audit-empty">Bu filtrede bildirim bulunmuyor.</div>'}</div></div>`;
      $('#user-report-filter').value = status;
      $('#user-report-filter').addEventListener('change', event => { status = event.target.value; loadReports(); });
      main.querySelectorAll('.user-report-action').forEach(button => button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          await adminApi(`/user-reports/${button.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status: button.dataset.status }) });
          toast('Bildirim durumu güncellendi.');
          await loadReports();
        } catch (error) { button.disabled = false; toast(error.message, 'error'); }
      }));
    } catch (error) {
      main.innerHTML = `<div class="card card-body" style="color:var(--red2)">${escHtml(error.message)}</div>`;
    }
  };
  await loadReports();
}

async function renderChildSafetySettings(main) {
  let policy;
  try { policy = await adminApi('/child-safety'); }
  catch (error) { main.innerHTML = `<div class="card card-body" style="color:var(--red2)">${escHtml(error.message)}</div>`; return; }
  policy.sections = Array.isArray(policy.sections) ? policy.sections : [];
  const renderSections = () => {
    const host = $('#child-safety-editor-sections');
    if (!host) return;
    host.innerHTML = policy.sections.map((section, index) => `<section class="child-safety-editor-section" data-index="${index}">
      <div class="child-safety-editor-heading"><strong>Bölüm ${index + 1}</strong><button type="button" class="btn btn-ghost btn-xs child-safety-remove" data-index="${index}" aria-label="Bölümü sil"><i class="fas fa-trash"></i></button></div>
      <label>Başlık<input data-field="title" maxlength="140" value="${escHtml(section.title || '')}" /></label>
      <label>Metin<textarea data-field="body" maxlength="5000" rows="4">${escHtml(section.body || '')}</textarea></label>
      <div class="child-safety-editor-link"><label>Bağlantı metni<input data-field="link_label" maxlength="120" value="${escHtml(section.link_label || '')}" /></label>
      <label>Bağlantı adresi<input data-field="link_url" maxlength="2048" placeholder="/bildir veya https://..." value="${escHtml(section.link_url || '')}" /></label></div>
    </section>`).join('');
    host.querySelectorAll('[data-field]').forEach(field => field.addEventListener('input', () => {
      const section = policy.sections[Number(field.closest('[data-index]').dataset.index)];
      section[field.dataset.field] = field.value;
    }));
    host.querySelectorAll('.child-safety-remove').forEach(button => button.addEventListener('click', () => {
      if (policy.sections.length <= 1) { toast('En az bir bölüm bulunmalı.', 'error'); return; }
      policy.sections.splice(Number(button.dataset.index), 1);
      renderSections();
    }));
  };
  main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-child-reaching"></i></div> Çocuk Güvenliği Standartları</div>
      <button class="btn btn-primary btn-sm" id="child-safety-save"><i class="fas fa-floppy-disk"></i> Değişiklikleri kaydet</button></div>
    <div class="card"><div class="card-body child-safety-editor">
      <p class="child-safety-editor-intro">Bu içerik <code>/csam</code> sayfasında herkese gösterilir. Başlık, yürürlük tarihi, açıklamalar, iletişim bilgisi ve her bölümün bağlantısı düzenlenebilir.</p>
      <div class="child-safety-editor-fields">
        <label>Sayfa başlığı<input id="child-safety-title" maxlength="140" value="${escHtml(policy.title || '')}" /></label>
        <label>Yürürlük tarihi<input id="child-safety-date" maxlength="60" value="${escHtml(policy.effective_date || '')}" /></label>
        <label class="child-safety-editor-wide">Giriş metni<textarea id="child-safety-intro" maxlength="3000" rows="4">${escHtml(policy.intro || '')}</textarea></label>
        <label class="child-safety-editor-wide">İletişim / bildirim bilgisi<textarea id="child-safety-contact" maxlength="1200" rows="3">${escHtml(policy.contact || '')}</textarea></label>
      </div>
      <div id="child-safety-editor-sections"></div>
      <button class="btn btn-outline btn-sm" id="child-safety-add"><i class="fas fa-plus"></i> Bölüm ekle</button>
      <div id="child-safety-save-status" class="settings-help" aria-live="polite"></div>
    </div></div>`;
  renderSections();
  $('#child-safety-add').addEventListener('click', () => {
    if (policy.sections.length >= 16) { toast('En fazla 16 bölüm eklenebilir.', 'error'); return; }
    policy.sections.push({ title: '', body: '', link_label: '', link_url: '' });
    renderSections();
  });
  $('#child-safety-save').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    $('#child-safety-save-status').textContent = 'Kaydediliyor...';
    const payload = {
      title: $('#child-safety-title').value,
      effective_date: $('#child-safety-date').value,
      intro: $('#child-safety-intro').value,
      contact: $('#child-safety-contact').value,
      sections: policy.sections
    };
    try {
      const result = await adminApi('/child-safety', { method: 'PUT', body: JSON.stringify(payload) });
      policy = result.policy;
      $('#child-safety-save-status').textContent = 'Kaydedildi. /csam sayfası yeni içeriği gösterecek.';
      toast('Çocuk güvenliği metni güncellendi.');
    } catch (error) {
      $('#child-safety-save-status').textContent = error.message;
      toast(error.message, 'error');
    } finally { button.disabled = false; }
  });
}

async function renderWarnings(main) {
  let data;
  try { data = await adminApi('/warnings'); }
  catch (error) { main.innerHTML = `<div class="card card-body" style="color:var(--red2)">${escHtml(error.message)}</div>`; return; }
  const warnings = Array.isArray(data.warnings) ? data.warnings : [];
  const badges = Array.isArray(data.badges) ? data.badges : [];
  const nextWarningPriority = warnings.reduce((priority, item) => Math.max(priority, Number(item.priority_order) || 0), 0) + 1;
  let statusFilter = 'all';
  let categoryFilter = 'all';
  let editingId = null;
  main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-bullhorn"></i></div> İhtarlar</div>
    <button class="btn btn-primary btn-sm" id="warning-new"><i class="fas fa-plus"></i> Yeni ihtar</button></div>
    <section class="card warning-editor-card" id="warning-editor" hidden>
      <div class="card-header"><span id="warning-editor-heading"><i class="fas fa-pen"></i> İhtar oluştur</span><button class="btn btn-ghost btn-xs" id="warning-editor-close" aria-label="Formu kapat"><i class="fas fa-xmark"></i></button></div>
      <div class="card-body">
        <form id="warning-form" class="warning-editor-form">
          <label>Başlık<input id="warning-title" maxlength="160" required placeholder="Örn. Topluluk kurallarımız" /></label>
          <label>Kategori<input id="warning-category" maxlength="80" required placeholder="Güvenlik, Güncelleme..." /></label>
          <label class="warning-editor-wide">İhtar metni<textarea id="warning-body" maxlength="10000" rows="6" required placeholder="Kullanıcıya gösterilecek açık ve anlaşılır bilgi..."></textarea></label>
          <label>Kimlere gösterilsin?
            <select id="warning-audience"><option value="everyone">Herkese</option><option value="users">Seçili kişilere</option><option value="badges">Seçili rozetlere sahip kişilere</option></select>
          </label>
          <label>En fazla kaç kez gösterilsin?
            <input id="warning-max-displays" type="number" min="1" max="25" value="1" required />
            <small>1 seçilirse kullanıcıya bir kez gösterilir ve tekrar açılmaz.</small>
          </label>
          <label class="warning-editor-priority">Gösterim önceliği
            <input id="warning-priority-order" type="number" min="1" max="1000000" value="${nextWarningPriority}" required />
            <small>Düşük sıra numaralı bağımsız ihtarlar ve zincirler önce gösterilir. Bağlı ihtarların sırasını zincir belirler.</small>
          </label>
          <label class="warning-editor-wide" id="warning-users-field" hidden>Kullanıcı adları <small>Virgül veya satırla ayır. Örn: kullanici1, kullanici2</small>
            <textarea id="warning-users" rows="2" placeholder="@kullanici1, kullanici2"></textarea>
          </label>
          <label class="warning-editor-wide" id="warning-badges-field" hidden>Rozetler <small>Seçilen rozetlerden en az birine sahip kullanıcılar hedeflenir.</small>
            <select id="warning-badges" multiple size="5">${badges.map(badge => `<option value="${badge.id}">${escHtml(badge.name)}</option>`).join('')}</select>
          </label>
          <label class="warning-editor-check"><input id="warning-new-users" type="checkbox" /> Yalnızca ihtar oluşturulduktan sonra kayıt olanlara göster</label>
          <label class="warning-editor-wide">“Devam” seçeneğinde açılacak sonraki ihtar
            <select id="warning-followup"><option value="">Bağlı ihtar yok</option>${warnings.filter(item => !item.is_deleted).map(item => `<option value="${item.id}">${escHtml(item.title)}</option>`).join('')}</select>
          </label>
          <div class="warning-editor-actions"><button type="submit" class="btn btn-primary" id="warning-save"><i class="fas fa-floppy-disk"></i> İhtarı kaydet</button><span id="warning-save-status" aria-live="polite"></span></div>
        </form>
      </div>
    </section>
    <div class="warning-list-toolbar">
      <label>Durum<select id="warning-status-filter"><option value="all">Tümü</option><option value="active">Aktif</option><option value="inactive">Pasif</option><option value="deleted">Silinmiş</option></select></label>
      <label>Kategori<select id="warning-category-filter"><option value="all">Tüm kategoriler</option>${[...new Set(warnings.map(item => item.category).filter(Boolean))].map(category => `<option value="${escHtml(category)}">${escHtml(category)}</option>`).join('')}</select></label>
    </div>
    <div class="warning-admin-list" id="warning-admin-list"></div>`;
  const editor = $('#warning-editor');
  const statusFilterNode = $('#warning-status-filter');
  const categoryFilterNode = $('#warning-category-filter');
  const drawList = () => {
    const filtered = warnings.filter(item => {
      const state = item.is_deleted ? 'deleted' : Number(item.is_active) ? 'active' : 'inactive';
      return (statusFilter === 'all' || statusFilter === state) && (categoryFilter === 'all' || item.category === categoryFilter);
    });
    const warningById = new Map(warnings.map(item => [String(item.id), item]));
    const childIds = new Set(warnings.map(item => item.followup_warning_id).filter(Boolean).map(String));
    const roots = warnings.filter(item => !childIds.has(String(item.id))).sort((a, b) =>
      (Number(a.priority_order) || 1000) - (Number(b.priority_order) || 1000)
      || new Date(a.created_at) - new Date(b.created_at)
      || Number(a.id) - Number(b.id));
    const groups = [];
    const renderedIds = new Set();
    const addChain = root => {
      const chain = [];
      const visited = new Set();
      let item = root;
      while (item && !visited.has(String(item.id))) {
        visited.add(String(item.id));
        renderedIds.add(String(item.id));
        chain.push(item);
        item = item.followup_warning_id ? warningById.get(String(item.followup_warning_id)) : null;
      }
      const visibleChain = chain.map((entry, index) => ({ item: entry, sequence: index + 1 }))
        .filter(entry => filtered.includes(entry.item));
      if (visibleChain.length) groups.push({ root, chain: visibleChain, totalLength: chain.length });
    };
    roots.forEach(addChain);
    warnings.filter(item => !renderedIds.has(String(item.id))).forEach(addChain);
    const renderWarningCard = (item, sequence, root) => {
      const state = item.is_deleted ? 'Silinmiş' : Number(item.is_active) ? 'Aktif' : 'Pasif';
      const audience = item.audience_type === 'users' ? 'Seçili kişiler'
        : item.audience_type === 'badges' ? 'Rozet hedeflemesi' : 'Herkes';
      return `<article class="warning-admin-card${item.is_deleted ? ' is-deleted' : ''}">
        <div class="warning-admin-card-top"><span class="warning-status-chip ${item.is_deleted ? 'is-deleted' : Number(item.is_active) ? 'is-active' : ''}">${state}</span>
          <span class="warning-category-chip">${escHtml(item.category)}</span><span class="warning-sequence-chip">Sıra ${sequence}</span><small>${formatDate(item.created_at)}</small></div>
        <h3>${escHtml(item.title)}</h3><p>${escHtml(item.body)}</p>
        <div class="warning-admin-card-meta"><span><i class="fas fa-users"></i> ${audience}</span><span><i class="fas fa-repeat"></i> En çok ${Number(item.max_displays)} kez</span><span><i class="fas fa-eye"></i> ${Number(item.total_views || 0)} görüntüleme</span>
          ${sequence === 1 ? `<span><i class="fas fa-arrow-down-wide-short"></i> Öncelik #${Number(root.priority_order) || 1000}</span>` : ''}${item.new_users_only ? '<span><i class="fas fa-user-plus"></i> Yeni kayıtlar</span>' : ''}${item.followup_warning_id ? `<span><i class="fas fa-arrow-right"></i> Sonraki ihtar #${Number(item.followup_warning_id)}</span>` : ''}</div>
        <div class="warning-admin-card-actions">
          ${!item.is_deleted ? `<button class="btn btn-outline btn-xs warning-edit" data-id="${item.id}"><i class="fas fa-pen"></i> Düzenle</button>
            <button class="btn btn-ghost btn-xs warning-toggle" data-id="${item.id}" data-action="${Number(item.is_active) ? 'deactivate' : 'activate'}"><i class="fas fa-${Number(item.is_active) ? 'pause' : 'play'}"></i> ${Number(item.is_active) ? 'Pasife al' : 'Etkinleştir'}</button>
            <button class="btn btn-ghost btn-xs warning-delete" data-id="${item.id}"><i class="fas fa-trash"></i> Sil</button>` : ''}
        </div></article>`;
    };
    $('#warning-admin-list').innerHTML = groups.length ? groups.map(({ root, chain, totalLength }) => {
      const isChain = totalLength > 1 || Boolean(root.followup_warning_id);
      return `<section class="warning-chain-group">
        <div class="warning-chain-group-heading"><div><strong>${isChain ? 'Bağlı ihtar zinciri' : 'Bağımsız ihtar'}</strong>
          <small>${isChain ? `${totalLength} ihtar · öncelik #${Number(root.priority_order) || 1000} · zincirde adım sırasıyla gösterilir` : `Öncelik sırası #${Number(root.priority_order) || 1000}`}</small></div>
          ${isChain ? `<span><i class="fas fa-link"></i> Zincir</span>` : ''}</div>
        <div class="warning-chain-group-items">${chain.map(({ item, sequence }) => renderWarningCard(item, sequence, root)).join('')}</div>
      </section>`;
    }).join('') : '<div class="card card-body" style="color:var(--text2);text-align:center">Bu filtrede ihtar yok.</div>';
    $('#warning-admin-list').querySelectorAll('.warning-edit').forEach(button => button.addEventListener('click', () => {
      const item = warnings.find(warning => String(warning.id) === button.dataset.id);
      if (!item) return;
      editingId = item.id;
      $('#warning-editor-heading').innerHTML = '<i class="fas fa-pen"></i> İhtarı düzenle';
      $('#warning-title').value = item.title;
      $('#warning-category').value = item.category;
      $('#warning-body').value = item.body;
      $('#warning-audience').value = item.audience_type;
      $('#warning-max-displays').value = item.max_displays;
      $('#warning-priority-order').value = item.priority_order || 1000;
      $('#warning-new-users').checked = Number(item.new_users_only) === 1;
      $('#warning-users').value = item.audience_type === 'users'
        ? (Array.isArray(item.audience_usernames) ? item.audience_usernames : []).join(', ')
        : '';
      const selectedBadges = new Set((Array.isArray(item.audience_ids) ? item.audience_ids : []).map(String));
      [...$('#warning-badges').options].forEach(option => { option.selected = selectedBadges.has(option.value); });
      $('#warning-followup').value = item.followup_warning_id || '';
      $('#warning-users-field').hidden = item.audience_type !== 'users';
      $('#warning-badges-field').hidden = item.audience_type !== 'badges';
      $('#warning-followup').innerHTML = `<option value="">Bağlı ihtar yok</option>${warnings.filter(warning => !warning.is_deleted && String(warning.id) !== String(item.id)).map(warning => `<option value="${warning.id}">${escHtml(warning.title)}</option>`).join('')}`;
      $('#warning-followup').value = item.followup_warning_id || '';
      $('#warning-save').innerHTML = '<i class="fas fa-floppy-disk"></i> Değişiklikleri kaydet';
      editor.hidden = false;
      editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    $('#warning-admin-list').querySelectorAll('.warning-toggle,.warning-delete').forEach(button => button.addEventListener('click', async () => {
      const action = button.dataset.action || 'delete';
      if (action === 'delete' && !await CigCigDialogs.confirm('Bu ihtar silinmiş olarak arşivlensin mi?')) return;
      button.disabled = true;
      try {
        await adminApi(`/warnings/${button.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ action }) });
        const item = warnings.find(warning => String(warning.id) === button.dataset.id);
        if (item) {
          if (action === 'delete') item.is_deleted = 1;
          else item.is_active = action === 'activate' ? 1 : 0;
        }
        toast(action === 'delete' ? 'İhtar silinmişler bölümüne taşındı.' : 'İhtar durumu güncellendi.');
        drawList();
      } catch (error) { button.disabled = false; toast(error.message, 'error'); }
    }));
  };
  const resetForm = () => {
    editingId = null;
    $('#warning-form').reset();
    $('#warning-max-displays').value = '1';
    $('#warning-priority-order').value = String(nextWarningPriority);
    $('#warning-editor-heading').innerHTML = '<i class="fas fa-pen"></i> İhtar oluştur';
    $('#warning-save').innerHTML = '<i class="fas fa-floppy-disk"></i> İhtarı kaydet';
    $('#warning-users-field').hidden = true;
    $('#warning-badges-field').hidden = true;
  };
  $('#warning-new').addEventListener('click', () => { resetForm(); editor.hidden = false; editor.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  $('#warning-editor-close').addEventListener('click', () => { editor.hidden = true; });
  $('#warning-audience').addEventListener('change', event => {
    $('#warning-users-field').hidden = event.target.value !== 'users';
    $('#warning-badges-field').hidden = event.target.value !== 'badges';
  });
  $('#warning-status-filter').addEventListener('change', event => { statusFilter = event.target.value; drawList(); });
  $('#warning-category-filter').addEventListener('change', event => { categoryFilter = event.target.value; drawList(); });
  $('#warning-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('#warning-save');
    const audienceType = $('#warning-audience').value;
    const payload = {
      title: $('#warning-title').value.trim(),
      category: $('#warning-category').value.trim(),
      body: $('#warning-body').value.trim(),
      audience_type: audienceType,
      max_displays: Number($('#warning-max-displays').value),
      priority_order: Number($('#warning-priority-order').value),
      new_users_only: $('#warning-new-users').checked,
      target_usernames: $('#warning-users').value.split(/[,\n;]/).map(name => name.trim()).filter(Boolean),
      badge_ids: [...$('#warning-badges').selectedOptions].map(option => option.value),
      followup_warning_id: $('#warning-followup').value || null
    };
    button.disabled = true;
    try {
      await adminApi(editingId ? `/warnings/${editingId}` : '/warnings', {
        method: editingId ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      toast(editingId ? 'İhtar güncellendi.' : 'İhtar oluşturuldu.');
      await loadSection('warnings');
    } catch (error) { toast(error.message, 'error'); button.disabled = false; }
  });
  statusFilterNode.value = statusFilter;
  categoryFilterNode.value = categoryFilter;
  drawList();
}

async function renderAdminNotifications(main) {
  let campaigns = [];
  try {
    campaigns = await adminApi('/notifications');
  } catch (error) {
    main.innerHTML = `<div class="card"><div class="card-body" style="color:var(--red2)">${escHtml(error.message)}</div></div>`;
    return;
  }
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-bell"></i></div> Bildirimler</div>
    </div>
    <div class="card"><div class="card-body">
      <p style="margin:0 0 16px;color:var(--text2);line-height:1.55">Gönderilen bildirimler üyelerin CigCig logosuyla normal bildirimlerinde görünür. Süresiz olanlar geçmişte kalır; süreli olanlar bitişten sonra listeden kaybolur.</p>
      <form id="admin-notification-form" class="admin-notification-form">
        <div class="form-group"><label for="admin-notification-title">Başlık</label><input id="admin-notification-title" maxlength="120" required /></div>
        <div class="form-group"><label for="admin-notification-body">Bildirim metni</label><textarea id="admin-notification-body" maxlength="2000" rows="3" required></textarea></div>
        <div class="form-row">
          <div class="form-group"><label for="admin-notification-link">Site içi bağlantı (isteğe bağlı)</label><input id="admin-notification-link" maxlength="500" placeholder="/medyakesfet" /></div>
          <div class="form-group"><label for="admin-notification-duration">Gösterim süresi</label><select id="admin-notification-duration"><option value="permanent">Süresiz · geçmişte kalsın</option><option value="minutes">Dakika</option><option value="hours">Saat</option><option value="days">Gün</option></select></div>
          <div class="form-group" id="admin-notification-duration-value-wrap" hidden><label for="admin-notification-duration-value">Süre</label><input id="admin-notification-duration-value" type="number" min="1" max="3650" value="1" /></div>
        </div>
        <div class="admin-notification-form-footer"><span id="admin-notification-error" role="alert"></span><button class="btn btn-primary" type="submit"><i class="fas fa-paper-plane"></i> Tüm kullanıcılara gönder</button></div>
      </form>
    </div></div>
    <div class="adm-section-header" style="margin-top:24px"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-clock-rotate-left"></i></div> Gönderilenler</div></div>
    <div class="admin-notification-campaigns" id="admin-notification-campaigns"></div>`;
  const form = $('#admin-notification-form');
  const durationSelect = $('#admin-notification-duration');
  const durationWrap = $('#admin-notification-duration-value-wrap');
  durationSelect.addEventListener('change', () => { durationWrap.hidden = durationSelect.value === 'permanent'; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    const errorBox = $('#admin-notification-error');
    submit.disabled = true;
    errorBox.textContent = '';
    try {
      await adminApi('/notifications', {
        method: 'POST',
        body: JSON.stringify({
          title: $('#admin-notification-title').value,
          body: $('#admin-notification-body').value,
          link: $('#admin-notification-link').value,
          duration_unit: durationSelect.value,
          duration_value: durationSelect.value === 'permanent' ? 0 : Number($('#admin-notification-duration-value').value)
        })
      });
      toast('Bildirim tüm kullanıcılara gönderildi.');
      loadSection('notifications');
    } catch (error) {
      errorBox.textContent = error.message || 'Bildirim gönderilemedi.';
      submit.disabled = false;
    }
  });
  const list = $('#admin-notification-campaigns');
  list.innerHTML = campaigns.length ? campaigns.map(campaign => {
    const expired = campaign.expires_at && new Date(campaign.expires_at) <= new Date();
    return `<article class="card admin-notification-campaign${expired ? ' is-expired' : ''}">
      <div class="admin-notification-campaign-logo"><img src="/cigcig2.png" alt="CigCig" /></div>
      <div class="admin-notification-campaign-copy"><strong>${escHtml(campaign.title)}</strong><p>${escHtml(campaign.body)}</p>${campaign.link ? `<small><i class="fas fa-link"></i> ${escHtml(campaign.link)}</small>` : ''}<small>${formatDate(campaign.created_at)} · ${Number(campaign.recipient_count) || 0} alıcı · ${expired ? 'Süresi doldu' : campaign.expires_at ? `Bitiş: ${formatDate(campaign.expires_at)}` : 'Süresiz'}</small></div>
      <button class="btn btn-danger btn-sm admin-notification-delete" type="button" data-id="${escHtml(campaign.id)}" aria-label="Bildirimi ve kullanıcılardaki kopyalarını sil"><i class="fas fa-trash"></i></button>
    </article>`;
  }).join('') : '<div class="card"><div class="card-body" style="color:var(--text3)">Henüz bildirim gönderilmedi.</div></div>';
  list.querySelectorAll('.admin-notification-delete').forEach(button => button.addEventListener('click', async () => {
    if (!await CigCigDialogs.confirm('Bu bildirimi tüm kullanıcılardan ve geçmişten silmek istiyor musunuz?')) return;
    button.disabled = true;
    try {
      await adminApi(`/notifications/${encodeURIComponent(button.dataset.id)}`, { method: 'DELETE' });
      toast('Bildirim silindi.');
      loadSection('notifications');
    } catch (error) {
      button.disabled = false;
      toast(error.message, 'error');
    }
  }));
}

// ===== DUYURULAR =====
async function renderAnnouncements(main) {
  let anns = [];
  try { anns = await adminApi('/announcements'); } catch (e) { main.innerHTML = `<p style="color:var(--red2);padding:20px">${e.message}</p>`; return; }
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-bullhorn"></i></div> Duyurular</div>
      <button class="btn btn-primary btn-sm" id="ann-new-btn"><i class="fas fa-plus"></i> Yeni Duyuru</button>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Başlık</th><th>Konum</th><th>Boyut</th><th>Bitiş</th><th>Durum</th><th>İşlem</th></tr></thead>
          <tbody id="ann-tbody"></tbody>
        </table>
      </div>
    </div>`;
  renderAnnTable(anns);
  $('#ann-new-btn').addEventListener('click', () => showAnnModal(null, anns));
}

function renderAnnTable(anns) {
  const tbody = $('#ann-tbody'); if (!tbody) return;
  if (!anns.length) { tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text3);padding:32px">Duyuru yok</td></tr>'; return; }
  tbody.innerHTML = anns.map(a => `<tr>
    <td>
      <div style="display:flex;align-items:center;gap:8px">
        <div style="width:12px;height:12px;border-radius:3px;background:${escHtml(a.bg_color)};border:1px solid ${escHtml(a.border_color)};flex-shrink:0"></div>
        <strong>${escHtml(a.title)}</strong>
      </div>
      <div style="font-size:11px;color:var(--text3);margin-top:2px;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(a.content)}</div>
    </td>
    <td><span class="badge badge-gray">${a.position||'top'}</span></td>
    <td><span class="badge badge-gray">${a.size||'normal'}</span></td>
    <td style="font-size:11px;color:var(--text2)">${a.expires_at ? formatDate(a.expires_at) : '∞ Süresiz'}</td>
    <td>${a.active ? '<span class="badge badge-green"><i class="fas fa-circle" style="font-size:8px"></i> Aktif</span>' : '<span class="badge badge-gray">Pasif</span>'}</td>
    <td>
      <div style="display:flex;gap:4px">
        <button class="btn btn-outline btn-xs ann-edit-btn" data-id="${a.id}"><i class="fas fa-edit"></i></button>
        <button class="btn btn-danger btn-xs ann-del-btn" data-id="${a.id}"><i class="fas fa-trash"></i></button>
      </div>
    </td>
  </tr>`).join('');
  tbody.addEventListener('click', async e => {
    const edit = e.target.closest('.ann-edit-btn');
    const del = e.target.closest('.ann-del-btn');
    if (edit) { const a = anns.find(x => x.id == edit.dataset.id); if (a) showAnnModal(a, anns); }
    if (del) { if (!await CigCigDialogs.confirm('Duyuru silinsin mi?')) return; try { await adminApi('/announcements/'+del.dataset.id, {method:'DELETE'}); toast('Silindi'); loadSection('announcements'); } catch(e){toast(e.message,'error');} }
  });
}

function showAnnModal(ann, anns) {
  const isEdit = !!ann;
  showModal(isEdit ? 'Duyuru Düzenle' : 'Yeni Duyuru', `
    <div class="form-group"><label>Başlık</label><input id="ann-title" value="${escHtml(ann?.title||'')}" placeholder="Duyuru başlığı..." /></div>
    <div class="form-group"><label>İçerik</label><textarea id="ann-content" rows="3" placeholder="Duyuru metni...">${escHtml(ann?.content||'')}</textarea></div>
    <div class="form-row">
      <div class="form-group"><label>Arka Plan Rengi</label><input id="ann-bg" type="color" value="${ann?.bg_color||'#dc2626'}" style="height:38px;cursor:pointer" /></div>
      <div class="form-group"><label>Yazı Rengi</label><input id="ann-text-color" type="color" value="${ann?.text_color||'#ffffff'}" style="height:38px;cursor:pointer" /></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Kenarlık Rengi</label><input id="ann-border" type="color" value="${ann?.border_color||'#991b1b'}" style="height:38px;cursor:pointer" /></div>
      <div class="form-group"><label>Konum</label>
        <select id="ann-pos">
          <option value="top" ${ann?.position==='top'?'selected':''}>Üst</option>
          <option value="bottom" ${ann?.position==='bottom'?'selected':''}>Alt</option>
        </select>
      </div>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Boyut</label>
        <select id="ann-size">
          <option value="small" ${ann?.size==='small'?'selected':''}>Küçük</option>
          <option value="normal" ${ann?.size==='normal'||!ann?.size?'selected':''}>Normal</option>
          <option value="large" ${ann?.size==='large'?'selected':''}>Büyük</option>
        </select>
      </div>
      <div class="form-group"><label>Durum</label>
        <select id="ann-active">
          <option value="1" ${ann?.active!==0?'selected':''}>Aktif</option>
          <option value="0" ${ann?.active===0?'selected':''}>Pasif</option>
        </select>
      </div>
    </div>
    <div style="background:var(--bg4);border-radius:10px;padding:14px;margin-bottom:16px">
      <div style="font-size:11px;font-weight:600;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px">Süre Ayarı</div>
      <div class="form-row" style="margin-bottom:0">
        <div class="form-group" style="margin-bottom:0"><label>Değer (0 = süresiz)</label><input id="ann-dur-val" type="number" min="0" value="0" /></div>
        <div class="form-group" style="margin-bottom:0"><label>Birim</label>
          <select id="ann-dur-type">
            <option value="seconds">Saniye</option>
            <option value="minutes">Dakika</option>
            <option value="hours" selected>Saat</option>
            <option value="days">Gün</option>
          </select>
        </div>
      </div>
    </div>
    <div id="ann-preview" style="margin-bottom:16px"></div>
    <button class="btn btn-primary" id="ann-save-btn" style="width:100%;justify-content:center">${isEdit?'Güncelle':'Oluştur'}</button>
    <div id="ann-error" class="form-error mt-4"></div>
  `);

  function updatePreview() {
    const pre = $('#ann-preview'); if (!pre) return;
    const bg = $('#ann-bg')?.value||'#dc2626', tc = $('#ann-text-color')?.value||'#fff', bc = $('#ann-border')?.value||'#991b1b';
    const title = $('#ann-title')?.value||'Başlık', content = $('#ann-content')?.value||'İçerik';
    pre.innerHTML = `<div style="font-size:11px;font-weight:600;color:var(--text3);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">Önizleme</div>
      <div style="background:${bg};color:${tc};border:2px solid ${bc};border-radius:8px;padding:10px 14px;font-size:13px">
        <strong>${escHtml(title)}</strong> <span>${escHtml(content)}</span>
      </div>`;
  }
  ['#ann-bg','#ann-text-color','#ann-border','#ann-title','#ann-content'].forEach(sel => { const el=$(sel); if(el) el.addEventListener('input', updatePreview); });
  updatePreview();

  $('#ann-save-btn').addEventListener('click', async () => {
    const body = {
      title: $('#ann-title').value.trim(), content: $('#ann-content').value.trim(),
      bg_color: $('#ann-bg').value, text_color: $('#ann-text-color').value,
      border_color: $('#ann-border').value, position: $('#ann-pos').value,
      size: $('#ann-size').value, active: parseInt($('#ann-active').value),
      duration_type: $('#ann-dur-type').value, duration_value: $('#ann-dur-val').value
    };
    if (!body.title || !body.content) { $('#ann-error').textContent = 'Başlık ve içerik zorunlu'; return; }
    try {
      if (isEdit) await adminApi('/announcements/'+ann.id, {method:'PUT', body:JSON.stringify(body)});
      else await adminApi('/announcements', {method:'POST', body:JSON.stringify(body)});
      toast(isEdit ? 'Duyuru güncellendi' : 'Duyuru oluşturuldu'); hideModal(); loadSection('announcements');
    } catch (e) { $('#ann-error').textContent = e.message; }
  });
}

// ===== ADMIN: MÜZİKLER =====
async function renderContentAnalytics(main) {
  const typeLabels = { '': 'Tüm içerikler', song: 'Müzikler', photo: 'Medya', story: 'Hikâyeler', reals: 'Reals', video: 'Videolar' };
  const load = async (type = '') => {
    main.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    try {
      const data = await adminApi('/content-analytics' + (type ? '?type=' + encodeURIComponent(type) : ''));
      const rows = Array.isArray(data.rows) ? data.rows : [];
      main.innerHTML = `
        <div class="adm-section-header">
          <div><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-chart-pie"></i></div>İzlenme Analitiği</div><div class="adm-section-subtitle">Müzik, fotoğraf, hikâye ve Reals görüntülemeleri; giriş yapan ve misafir ziyaretçiler ayrı ayrı görünür.</div></div>
          <select id="analytics-type" style="min-width:170px"><option value="">Tüm içerikler</option><option value="song">Müzikler</option><option value="photo">Medya</option><option value="story">Hikâyeler</option><option value="reals">Reals</option><option value="video">Videolar</option></select>
        </div>
        <div class="adm-stat-grid" style="margin-bottom:18px">
          <div class="adm-stat-card"><div class="adm-stat-icon" style="background:rgba(88,101,242,.14);color:#8b9aff"><i class="fas fa-eye"></i></div><div><b>${Number(data.total_events || 0).toLocaleString('tr-TR')}</b><span>Toplam görüntüleme</span></div></div>
          <div class="adm-stat-card"><div class="adm-stat-icon" style="background:rgba(34,197,94,.14);color:#4ade80"><i class="fas fa-user-check"></i></div><div><b>${Math.max(0, Number(data.total_events || 0) - Number(data.guest_events || 0)).toLocaleString('tr-TR')}</b><span>Giriş yapan görüntüleme</span></div></div>
          <div class="adm-stat-card"><div class="adm-stat-icon" style="background:rgba(245,158,11,.14);color:#fbbf24"><i class="fas fa-user-secret"></i></div><div><b>${Number(data.guest_events || 0).toLocaleString('tr-TR')}</b><span>Misafir görüntüleme</span></div></div>
        </div>
        <div class="card" style="overflow:auto">
          <table class="adm-table"><thead><tr><th>İçerik</th><th>Hesap</th><th>IP adresi</th><th>Saat</th><th>Tekrar</th><th>İlk / son kayıt</th></tr></thead>
          <tbody>${rows.length ? rows.map(row => `<tr><td><span class="adm-badge">${escHtml(typeLabels[row.content_type] || row.content_type)}</span><br><b>${escHtml(row.content_title || 'İsimsiz içerik')}</b><small style="display:block;color:var(--text3)">#${row.content_id}</small></td><td>${row.user_id ? `<b>${escHtml(row.username || 'İsimsiz kullanıcı')}</b>` : '<span style="color:#fbbf24"><i class="fas fa-user-secret"></i> Misafir</span>'}</td><td><code>${escHtml(row.ip || 'Bilinmiyor')}</code></td><td>${formatDate(row.viewed_hour)}</td><td><b>${Number(row.view_count || 0).toLocaleString('tr-TR')}</b></td><td>${formatDate(row.first_viewed_at)}<br><small>${formatDate(row.last_viewed_at)}</small></td></tr>`).join('') : '<tr><td colspan="6" style="text-align:center;padding:36px;color:var(--text3)">Henüz görüntüleme kaydı yok.</td></tr>'}</tbody></table>
        </div>`;
      const select = $('#analytics-type');
      if (select) { select.value = type; select.addEventListener('change', () => load(select.value)); }
    } catch (error) {
      main.innerHTML = `<div class="adm-error">${escHtml(error.message)}</div>`;
    }
  };
  load();
}

/* ===== Playlistler =====
   Tum kullanicilarin playlistlerini (gizli olanlar dahil) listeler, iceriklerini
   gosterir ve sarkilari panelden dinletir. Veriler /api/admin/playlists uclarindan
   gelir; kullaniciya ozel /api/playlists uclari sahiplik kontrolu yaptigi icin
   admin denetimine uygun degildi. */
let __admPlaylistAudio = null;

function admStopPlaylistAudio() {
  if (__admPlaylistAudio) { try { __admPlaylistAudio.pause(); } catch {} __admPlaylistAudio = null; }
  document.querySelectorAll('.adm-pl-play.is-playing').forEach(button => {
    button.classList.remove('is-playing');
    button.innerHTML = '<i class="fas fa-play"></i>';
  });
}

function admPlaylistSongPlayable(song) {
  // YouTube kaynakli sarkilar admin panelinde <audio> ile calmaz; YouTube'da acilir.
  return !!song.audio_url && !song.youtube_id && song.source !== 'youtube';
}

// Playlist satirindaki kucuk istatistik rozetleri.
function admPlaylistDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (!total) return '—';
  const h = Math.floor(total / 3600);
  const m = Math.round((total % 3600) / 60);
  if (h && m) return `${h} sa ${m} dk`;
  if (h) return `${h} sa`;
  return `${Math.max(1, m)} dk`;
}

function admPlaylistStatsCell(pl) {
  const live = Number(pl.listener_count) || 0;
  const pill = (icon, value, title, extra = '') =>
    `<span title="${title}" style="display:inline-flex;align-items:center;gap:4px;font-size:11px;color:var(--text2);${extra}"><i class="fas fa-${icon}" style="font-size:9px;opacity:.75"></i>${value}</span>`;
  return `<div style="display:flex;flex-wrap:wrap;gap:4px 10px;min-width:150px">
    ${pill('clock', admPlaylistDuration(pl.total_duration_seconds), 'Toplam süre')}
    ${pill('bookmark', Number(pl.library_count) || 0, 'Kaç kişinin kütüphanesinde')}
    ${pill('tower-broadcast', live, 'Şu an canlı dinleyen', live ? 'color:#4ade80;font-weight:700' : '')}
    ${pill('eye', Number(pl.view_count) || 0, 'Göz atan kişi sayısı')}
    ${pill('play', Number(pl.total_plays) || 0, 'Bu playlist içinden toplam dinlenme')}
  </div>`;
}

// Adminden playlist duzenleme penceresi.
async function openAdminPlaylistEditor(id, onSaved) {
  let data;
  try { data = await adminApi('/playlists/' + encodeURIComponent(id)); }
  catch (error) { toast(error.message, 'error'); return; }
  showModal('Playlisti düzenle', `
    <div class="form-group">
      <label>Playlist adı</label>
      <input type="text" id="adm-ple-name" maxlength="120" value="${escHtml(data.name || '')}" />
    </div>
    <div class="form-group">
      <label>Açıklama</label>
      <textarea id="adm-ple-desc" rows="3" maxlength="2000">${escHtml(data.description || '')}</textarea>
    </div>
    <div class="form-group">
      <label>Görünürlük</label>
      <select id="adm-ple-public">
        <option value="1" ${Number(data.is_public) === 1 ? 'selected' : ''}>Herkese açık</option>
        <option value="0" ${Number(data.is_public) === 1 ? '' : 'selected'}>Gizli</option>
      </select>
    </div>
    <p style="font-size:11.5px;color:var(--text3);margin:0 0 12px">
      Sahibi: ${data.owner_username ? '@' + escHtml(data.owner_username) : 'bilinmiyor'} ·
      Oluşturulma: ${escHtml(new Date(data.created_at).toLocaleString('tr-TR'))}
      ${data.is_trashed ? ' · <b style="color:var(--red2)">Şu an çöpte</b>' : ''}
    </p>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button class="btn btn-outline" id="adm-ple-cancel" type="button">Vazgeç</button>
      <button class="btn btn-primary" id="adm-ple-save" type="button">Kaydet</button>
    </div>`);
  document.getElementById('adm-ple-cancel')?.addEventListener('click', hideModal);
  document.getElementById('adm-ple-save')?.addEventListener('click', async () => {
    const name = document.getElementById('adm-ple-name').value.trim();
    if (!name) { toast('Playlist adı gerekli', 'error'); return; }
    try {
      await adminApi('/playlists/' + encodeURIComponent(id), {
        method: 'PUT',
        body: JSON.stringify({
          name,
          description: document.getElementById('adm-ple-desc').value,
          is_public: Number(document.getElementById('adm-ple-public').value)
        })
      });
      hideModal();
      toast('Playlist güncellendi');
      onSaved?.();
    } catch (error) { toast(error.message, 'error'); }
  });
}

async function renderAdminPlaylists(main) {
  admStopPlaylistAudio();
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-record-vinyl"></i></div> Playlistler <span id="adm-pl-count" style="font-size:13px;font-weight:400;color:var(--text2)"></span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <select id="adm-pl-visibility" aria-label="Playlist görünürlüğü" style="width:auto;min-width:180px">
          <option value="all">Tüm playlistler</option>
          <option value="public">Herkese açık</option>
          <option value="private">Gizli</option>
          <option value="own">Kullanıcının kendi oluşturduğu</option>
          <option value="saved">Kaydedilen kopyalar</option>
          <option value="trashed">Silinenler (çöp)</option>
          <option value="all_with_trash">Silinenler dahil hepsi</option>
        </select>
        <div class="adm-search"><i class="fas fa-search"></i><input type="text" id="adm-pl-search" placeholder="Playlist adı veya kullanıcı ara..." style="min-width:220px" /></div>
      </div>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Kapak</th><th>Playlist</th><th>Sahibi</th><th>Şarkı</th><th>İstatistik</th><th>Görünürlük</th><th>Tür</th><th>Tarih</th><th>İşlem</th></tr></thead>
          <tbody id="adm-pl-tbody"><tr><td colspan="9" style="text-align:center;padding:32px"><div class="spinner"></div></td></tr></tbody>
        </table>
      </div>
    </div>`;

  const tbody = document.getElementById('adm-pl-tbody');
  const countLabel = document.getElementById('adm-pl-count');

  const load = async () => {
    const q = document.getElementById('adm-pl-search')?.value.trim() || '';
    const visibility = document.getElementById('adm-pl-visibility')?.value || 'all';
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:32px"><div class="spinner"></div></td></tr>';
    let list = [];
    try {
      list = await adminApi(`/playlists?q=${encodeURIComponent(q)}&visibility=${encodeURIComponent(visibility)}`);
    } catch (error) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:var(--red2);padding:24px">${escHtml(error.message)}</td></tr>`;
      return;
    }
    countLabel.textContent = `(${list.length})`;
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:var(--text3);padding:32px">Bu filtreyle playlist yok</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(pl => `<tr>
      <td>${pl.cover_url
        ? `<img src="${escHtml(pl.cover_url)}" style="width:40px;height:40px;border-radius:6px;object-fit:cover" alt="" />`
        : `<div style="width:40px;height:40px;border-radius:6px;background:var(--bg4);display:flex;align-items:center;justify-content:center;color:var(--text3)">${escHtml(pl.emoji || '🎵')}</div>`}</td>
      <td>
        <div style="font-weight:600;font-size:13px">${escHtml(pl.name || '-')}</div>
        <div style="font-size:11px;color:var(--text2)">${escHtml((pl.description || '').slice(0, 80))}</div>
      </td>
      <td style="font-size:12px;color:var(--text2)">${pl.owner_username ? '@' + escHtml(pl.owner_username) : '-'}</td>
      <td style="font-size:12px">${Number(pl.song_count) || 0}</td>
      <td>${admPlaylistStatsCell(pl)}</td>
      <td>${Number(pl.is_trashed) === 1 || pl.is_trashed === true ? '<span class="badge badge-red">Çöpte</span> ' : ''}${Number(pl.is_public) === 1 ? '<span class="badge badge-green">Herkese açık</span>' : '<span class="badge badge-gray">Gizli</span>'}</td>
      <td>${pl.source_playlist_id
        ? `<span class="badge badge-blue">Kopya${pl.source_owner_username ? ' · @' + escHtml(pl.source_owner_username) : ''}</span>`
        : '<span class="badge badge-orange">Kendi listesi</span>'}</td>
      <td style="font-size:11px;color:var(--text3)">${timeAgo(pl.created_at)}</td>
      <td>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <button class="btn btn-outline btn-xs adm-pl-open" data-id="${escHtml(pl.public_id || pl.id)}" title="Şarkıları gör ve dinle"><i class="fas fa-list"></i></button>
          <button class="btn btn-outline btn-xs adm-pl-edit" data-id="${escHtml(pl.public_id || pl.id)}" title="Düzenle"><i class="fas fa-pen"></i></button>
          <button class="btn btn-outline btn-xs adm-pl-vis" data-id="${escHtml(pl.public_id || pl.id)}" data-public="${Number(pl.is_public) === 1 ? 1 : 0}" title="${Number(pl.is_public) === 1 ? 'Gizle' : 'Herkese aç'}"><i class="fas fa-${Number(pl.is_public) === 1 ? 'eye-slash' : 'eye'}"></i></button>
          ${pl.is_trashed
            ? `<button class="btn btn-outline btn-xs adm-pl-restore" data-id="${escHtml(pl.public_id || pl.id)}" title="Eski haline döndür"><i class="fas fa-rotate-left"></i></button>`
            : `<button class="btn btn-outline btn-xs adm-pl-trash" data-id="${escHtml(pl.public_id || pl.id)}" title="Çöpe at (geri alınabilir)"><i class="fas fa-box-archive"></i></button>`}
          <button class="btn btn-danger btn-xs adm-pl-del" data-id="${escHtml(pl.public_id || pl.id)}" title="Kalıcı sil"><i class="fas fa-trash"></i></button>
        </div>
      </td>
    </tr>`).join('');

    tbody.querySelectorAll('.adm-pl-open').forEach(button => {
      button.addEventListener('click', () => openAdminPlaylistDetail(button.dataset.id));
    });
    tbody.querySelectorAll('.adm-pl-vis').forEach(button => {
      button.addEventListener('click', async () => {
        const next = button.dataset.public === '1' ? 0 : 1;
        try {
          await adminApi(`/playlists/${encodeURIComponent(button.dataset.id)}/visibility`, { method: 'PUT', body: JSON.stringify({ is_public: next }) });
          toast(next ? 'Playlist herkese açıldı' : 'Playlist gizlendi');
          load();
        } catch (error) { toast(error.message, 'error'); }
      });
    });
    tbody.querySelectorAll('.adm-pl-edit').forEach(button => {
      button.addEventListener('click', () => openAdminPlaylistEditor(button.dataset.id, load));
    });
    tbody.querySelectorAll('.adm-pl-trash').forEach(button => {
      button.addEventListener('click', async () => {
        if (!await CigCigDialogs.confirm('Playlist çöpe atılsın mı? Daha sonra eski haline döndürebilirsin.')) return;
        try {
          await adminApi(`/playlists/${encodeURIComponent(button.dataset.id)}/trash`, { method: 'POST' });
          toast('Playlist çöpe atıldı');
          load();
        } catch (error) { toast(error.message, 'error'); }
      });
    });
    tbody.querySelectorAll('.adm-pl-restore').forEach(button => {
      button.addEventListener('click', async () => {
        try {
          await adminApi(`/playlists/${encodeURIComponent(button.dataset.id)}/restore`, { method: 'POST' });
          toast('Playlist eski haline döndürüldü');
          load();
        } catch (error) { toast(error.message, 'error'); }
      });
    });
    tbody.querySelectorAll('.adm-pl-del').forEach(button => {
      button.addEventListener('click', async () => {
        if (!await CigCigDialogs.confirm('Playlist KALICI olarak silinsin mi? Bu işlem geri alınamaz; geri alabilmek için "çöpe at" kullan.')) return;
        try {
          await adminApi('/playlists/' + encodeURIComponent(button.dataset.id), { method: 'DELETE' });
          toast('Playlist silindi');
          load();
        } catch (error) { toast(error.message, 'error'); }
      });
    });
  };

  let searchTimer = null;
  document.getElementById('adm-pl-search')?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(load, 300);
  });
  document.getElementById('adm-pl-visibility')?.addEventListener('change', load);
  load();
}

async function openAdminPlaylistDetail(id) {
  admStopPlaylistAudio();
  showModal('Playlist', '<div class="loading-center"><div class="spinner"></div></div>');
  let data;
  try { data = await adminApi('/playlists/' + encodeURIComponent(id)); }
  catch (error) { showModal('Playlist', `<p style="color:var(--red2);padding:12px">${escHtml(error.message)}</p>`); return; }

  const songs = Array.isArray(data.songs) ? data.songs : [];
  showModal(data.name || 'Playlist', `
    <div style="display:flex;gap:14px;align-items:center;margin-bottom:14px;flex-wrap:wrap">
      ${data.cover_url
        ? `<img src="${escHtml(data.cover_url)}" style="width:72px;height:72px;border-radius:10px;object-fit:cover" alt="" />`
        : `<div style="width:72px;height:72px;border-radius:10px;background:var(--bg4);display:flex;align-items:center;justify-content:center;font-size:28px">${escHtml(data.emoji || '🎵')}</div>`}
      <div>
        <div style="font-weight:700;font-size:15px">${escHtml(data.name || '-')}</div>
        <div style="font-size:12px;color:var(--text2)">${data.owner_username ? '@' + escHtml(data.owner_username) : 'Sahibi bilinmiyor'} · ${songs.length} şarkı · ${Number(data.is_public) === 1 ? 'Herkese açık' : 'Gizli'}${data.is_trashed ? ' · <b style="color:var(--red2)">Çöpte</b>' : ''}</div>
        <div style="font-size:11.5px;color:var(--text3);margin-top:3px">Oluşturulma: ${escHtml(new Date(data.created_at).toLocaleString('tr-TR'))}</div>
        <div style="margin-top:7px">${admPlaylistStatsCell({ ...(data.stats || {}), total_duration_seconds: data.stats?.total_duration_seconds, total_plays: songs.reduce((sum, item) => sum + (Number(item.playlist_play_count) || 0), 0) })}</div>
        ${data.description ? `<div style="font-size:12px;color:var(--text3);margin-top:4px">${escHtml(data.description)}</div>` : ''}
        ${data.source_playlist_id ? `<div style="font-size:11px;color:var(--text3);margin-top:4px">Kaynak: ${data.source_owner_username ? '@' + escHtml(data.source_owner_username) : 'başka bir kullanıcı'}</div>` : ''}
      </div>
    </div>
    <div class="table-wrap" style="max-height:52vh;overflow:auto">
      <table>
        <thead><tr><th>#</th><th>Şarkı</th><th>Durum</th><th>Süre</th><th>Bu listede</th><th>Toplam</th><th>Eklenme</th><th>Dinle</th></tr></thead>
        <tbody>
          ${songs.length ? songs.map((song, index) => `<tr>
            <td style="font-size:12px;color:var(--text3)">${index + 1}</td>
            <td>
              <div style="display:flex;gap:8px;align-items:center">
                ${song.cover_url ? `<img src="${escHtml(song.cover_url)}" style="width:34px;height:34px;border-radius:6px;object-fit:cover" alt="" />` : `<div style="width:34px;height:34px;border-radius:6px;background:var(--bg4);display:flex;align-items:center;justify-content:center;color:var(--text3)"><i class="fas fa-music"></i></div>`}
                <div>
                  <div style="font-weight:600;font-size:13px">${escHtml(song.title || '-')}</div>
                  <div style="font-size:11px;color:var(--text2)">${escHtml(song.artist_name || '')}</div>
                </div>
              </div>
            </td>
            <td>${song.status === 'active' ? '<span class="badge badge-green">Aktif</span>' : `<span class="badge badge-red">${escHtml(song.status || '-')}</span>`}</td>
            <td style="font-size:12px;color:var(--text2)">${Number(song.duration_seconds) ? admPlaylistDuration(song.duration_seconds) : '—'}</td>
            <td style="font-size:12px;font-weight:700" title="Bu playlist içinden kaç kez dinlendi">${Number(song.playlist_play_count) || 0}</td>
            <td style="font-size:12px;color:var(--text2)" title="Şarkının sitedeki toplam dinlenmesi">${Number(song.play_count) || 0}</td>
            <td style="font-size:11px;color:var(--text3)">${song.added_at ? escHtml(new Date(song.added_at).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })) : '—'}</td>
            <td>
              ${admPlaylistSongPlayable(song)
                ? `<button class="btn btn-outline btn-xs adm-pl-play" data-url="${escHtml(song.audio_url)}" title="Dinle"><i class="fas fa-play"></i></button>`
                : (song.youtube_id || song.source === 'youtube')
                  ? `<a class="btn btn-outline btn-xs" href="https://www.youtube.com/watch?v=${escHtml(song.youtube_id || '')}" target="_blank" rel="noopener" title="YouTube'da aç"><i class="fab fa-youtube"></i></a>`
                  : '<span style="font-size:11px;color:var(--text3)">Ses yok</span>'}
            </td>
          </tr>`).join('') : '<tr><td colspan="8" style="text-align:center;color:var(--text3);padding:28px">Bu playlistte şarkı yok</td></tr>'}
        </tbody>
      </table>
    </div>`);

  document.querySelectorAll('.adm-pl-play').forEach(button => {
    button.addEventListener('click', () => {
      const wasPlaying = button.classList.contains('is-playing');
      admStopPlaylistAudio();
      if (wasPlaying) return;
      const audio = new Audio(button.dataset.url);
      __admPlaylistAudio = audio;
      audio.addEventListener('ended', admStopPlaylistAudio);
      audio.play().then(() => {
        button.classList.add('is-playing');
        button.innerHTML = '<i class="fas fa-pause"></i>';
      }).catch(() => toast('Şarkı çalınamadı', 'error'));
    });
  });
}

async function renderAdminSongs(main) {
  let songs = [];
  try { songs = await adminApi('/songs'); } catch (e) { main.innerHTML = `<p style="color:var(--red2);padding:20px">${e.message}</p>`; return; }
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-music"></i></div> Müzikler <span style="font-size:13px;font-weight:400;color:var(--text2)">(${songs.length})</span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-outline" id="songs-reset-recs" type="button" title="Çok dinlenenler listesini herkes için sıfırla"><i class="fas fa-rotate-left"></i> Önerilen müzikleri sıfırla</button>
        <button class="btn btn-outline" id="songs-restore-plays" type="button" title="Sıfırlamadan önceki dinlenme sayılarını geri yükle"><i class="fas fa-clock-rotate-left"></i> Dinlenmeleri geri al</button>
        <select id="song-category-filter" aria-label="Müzik kategorisi" style="width:auto;min-width:190px">
          <option value="all">Tüm müzikler</option><option value="own">Kendi şarkısı</option><option value="other">Başkasının şarkısı</option>
        </select>
        <div class="adm-search"><i class="fas fa-search"></i><input type="text" id="song-search" placeholder="Müzik, sanatçı, dağıtıcı ara..." style="min-width:220px" /></div>
      </div>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Kapak</th><th>Başlık / Sanatçı</th><th>Kategori</th><th>Tür</th><th>Dağıtıcı</th><th>Dinlenme</th><th>Durum</th><th>Yükleyen</th><th>Tarih</th><th>İşlem</th></tr></thead>
          <tbody id="songs-tbody"></tbody>
        </table>
      </div>
    </div>`;
  // Sifirlamadan onceki dinlenme sayilarini geri yukle.
  document.getElementById('songs-restore-plays')?.addEventListener('click', async () => {
    let backups = [];
    try { backups = await adminApi('/songs/play-count-backups'); }
    catch (error) { return toast(error.message, 'error'); }
    if (!backups.length) {
      showModal('Dinlenmeleri geri al', '<p style="padding:10px;color:var(--text2)">Henüz bir sıfırlama yapılmamış, geri yüklenecek yedek yok.</p>');
      return;
    }
    showModal('Dinlenmeleri geri al', `
      <p class="settings-help" style="margin-bottom:12px;color:var(--text2);font-size:13px">
        Bir yedeği seçtiğinde tüm şarkıların dinlenme sayacı o andaki haline döner.
        Yedekten sonra biriken dinlenmeler bu işlemle kaybolur.
      </p>
      <div class="table-wrap" style="max-height:48vh;overflow:auto">
        <table>
          <thead><tr><th>Tarih</th><th>Yetkili</th><th>Şarkı</th><th>Toplam dinlenme</th><th>Durum</th><th></th></tr></thead>
          <tbody>
            ${backups.map(b => `<tr>
              <td style="font-size:12px">${formatDate(b.created_at)}</td>
              <td style="font-size:12px;color:var(--text2)">${escHtml(b.created_by || '—')}</td>
              <td style="font-size:12px">${b.song_count || 0}</td>
              <td style="font-size:12px">${b.total_plays || 0}</td>
              <td>${b.restored_at
                ? `<span class="badge badge-gray">${formatDate(b.restored_at)} geri alındı</span>`
                : (b.view_events_saved > 0
                    ? '<span class="badge badge-green">Tam yedek</span>'
                    : '<span class="badge badge-orange">Yalnızca sayaçlar</span>')}</td>
              <td><button class="btn btn-primary btn-xs adm-restore-plays" data-id="${b.id}"><i class="fas fa-rotate-left"></i> Geri yükle</button></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`);
    document.querySelectorAll('.adm-restore-plays').forEach(button => {
      button.addEventListener('click', async () => {
        if (!await CigCigDialogs.confirm('Tüm şarkıların dinlenme sayacı bu yedekteki haline dönecek. Devam edilsin mi?')) return;
        button.disabled = true;
        try {
          const result = await adminApi(`/songs/play-count-backups/${button.dataset.id}/restore`, { method: 'POST' });
          hideModal();
          toast(`${result.songs_restored || 0} şarkının dinlenmesi geri yüklendi`);
          loadSection('songs');
        } catch (error) { button.disabled = false; toast(error.message, 'error'); }
      });
    });
  });

  document.getElementById('songs-reset-recs')?.addEventListener('click', async () => {
    const confirmed = await CigCigDialogs.confirm(
      'Tüm şarkıların dinlenme sayacı sıfırlanacak ve "çok dinlenenler" listesi herkes için baştan oluşacak. Önceki sayılar yedeklenir; "Dinlenmeleri geri al" ile geri dönebilirsin. Kullanıcıların kişisel dinleme geçmişi silinmez. Devam edilsin mi?'
    );
    if (!confirmed) return;
    const button = document.getElementById('songs-reset-recs');
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<div class="spinner" style="width:14px;height:14px"></div> Sıfırlanıyor';
    try {
      const result = await adminApi('/songs/reset-recommendations', { method: 'POST' });
      toast(`${result.songs_reset || 0} şarkının sayacı sıfırlandı — "Dinlenmeleri geri al" ile dönebilirsin`);
      loadSection('songs');
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
      button.innerHTML = original;
    }
  });

  const render = (list) => {
    const t = document.getElementById('songs-tbody'); if (!t) return;
    if (!list.length) { t.innerHTML = '<tr><td colspan="10" style="text-align:center;color:var(--text3);padding:32px">Bu kategoride müzik yok</td></tr>'; return; }
    t.innerHTML = list.map(s => `<tr>
      <td>${s.cover_url ? `<img src="${escHtml(s.cover_url)}" style="width:40px;height:40px;border-radius:6px;object-fit:cover" />` : `<div style="width:40px;height:40px;border-radius:6px;background:var(--bg4);display:flex;align-items:center;justify-content:center;color:var(--text3)"><i class="fas fa-music"></i></div>`}</td>
      <td>
        <div style="font-weight:600;font-size:13px">${escHtml(s.title)}</div>
        <div style="font-size:11px;color:var(--text2)">${escHtml(s.artist_name)}</div>
      </td>
      <td><span class="badge ${s.song_type === 'other' ? 'badge-orange' : 'badge-blue'}">${s.song_type === 'other' ? 'Başkasının şarkısı' : 'Kendi şarkısı'}</span></td>
      <td style="font-size:12px;color:var(--text2)">${escHtml(s.genre||'-')}</td>
      <td style="font-size:12px;color:var(--text2)">${escHtml(s.distributor||'-')}</td>
      <td style="font-size:12px">${s.play_count}</td>
      <td>${s.status === 'active' ? '<span class="badge badge-green">Aktif</span>' : s.status === 'suspended' ? '<span class="badge badge-red">Askıda</span>' : `<span class="badge badge-gray">${escHtml(s.status)}</span>`}</td>
      <td style="font-size:11px;color:var(--text2)">${escHtml(s.uploader||'-')}</td>
      <td style="font-size:11px;color:var(--text3)">${timeAgo(s.created_at)}</td>
      <td>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <button class="btn btn-outline btn-xs es-btn" data-id="${s.id}" title="Düzenle"><i class="fas fa-edit"></i></button>
          ${s.status === 'active'
            ? `<button class="btn btn-danger btn-xs sus-btn" data-id="${s.id}" title="Askıya Al"><i class="fas fa-pause"></i></button>`
            : `<button class="btn btn-green btn-xs unsus-btn" data-id="${s.id}" title="Aktife Al"><i class="fas fa-play"></i></button>`}
          <button class="btn btn-danger btn-xs ds-btn" data-id="${s.id}" title="Sil"><i class="fas fa-trash"></i></button>
        </div>
      </td>
    </tr>`).join('');

  };
  const tbody = document.getElementById('songs-tbody');
  tbody.addEventListener('click', async e => {
      const list = songs;
      const es = e.target.closest('.es-btn');
      const sus = e.target.closest('.sus-btn');
      const unsus = e.target.closest('.unsus-btn');
      const ds = e.target.closest('.ds-btn');
      if (es) { const s = list.find(x => x.id == es.dataset.id); if (s) showSongEditModal(s); }
      if (sus) {
        if (!await CigCigDialogs.confirm('Müzik askıya alınsın mı?')) return;
        try { await adminApi('/songs/'+sus.dataset.id, {method:'PUT', body:JSON.stringify({status:'suspended'})}); toast('Askıya alındı'); loadSection('songs'); } catch(e){toast(e.message,'error');}
      }
      if (unsus) {
        try { await adminApi('/songs/'+unsus.dataset.id, {method:'PUT', body:JSON.stringify({status:'active'})}); toast('Aktife alındı'); loadSection('songs'); } catch(e){toast(e.message,'error');}
      }
      if (ds) { if (!await CigCigDialogs.confirm('Müzik kalıcı silinsin mi?')) return; try { await adminApi('/songs/'+ds.dataset.id, {method:'DELETE'}); toast('Silindi'); loadSection('songs'); } catch(e){toast(e.message,'error');} }
  });
  render(songs);
  const filterSongs = () => {
    const q = document.getElementById('song-search').value.toLocaleLowerCase('tr-TR');
    const category = document.getElementById('song-category-filter').value;
    render(songs.filter(song =>
      (category === 'all' || (song.song_type || 'own') === category)
      && [song.title, song.artist_name, song.distributor, song.uploader].some(value => String(value || '').toLocaleLowerCase('tr-TR').includes(q))
    ));
  };
  document.getElementById('song-search').addEventListener('input', filterSongs);
  document.getElementById('song-category-filter').addEventListener('change', filterSongs);
}

function showSongEditModal(song) {
  showModal(`Müziği Düzenle — ${escHtml(song.title)}`, `
    <div class="form-row">
      <div class="form-group"><label>Müzik Adı</label><input id="se-title" value="${escHtml(song.title)}" /></div>
      <div class="form-group"><label>Sanatçı Adı</label><input id="se-artist" value="${escHtml(song.artist_name)}" /></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Dağıtıcı</label><input id="se-dist" value="${escHtml(song.distributor||'')}" /></div>
      <div class="form-group"><label>Tür</label><input id="se-genre" value="${escHtml(song.genre||'')}" /></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Dinlenme Sayısı</label><input id="se-plays" type="number" value="${song.play_count}" /></div>
      <div class="form-group"><label>Durum</label>
        <select id="se-status">
          <option value="active" ${song.status==='active'?'selected':''}>Aktif</option>
          <option value="suspended" ${song.status==='suspended'?'selected':''}>Askıda</option>
          <option value="deleted" ${song.status==='deleted'?'selected':''}>Silindi</option>
        </select>
      </div>
    </div>
    <div class="form-group"><label>Müzik Sözleri</label><textarea id="se-lyrics" rows="6">${escHtml(song.lyrics||'')}</textarea></div>
    <div class="form-group"><label>Yeni Ses Dosyası (boş bırak = değişme)</label>
      <input type="file" id="se-audio" accept="audio/*" style="background:var(--bg3);border:1px dashed var(--border);padding:8px;cursor:pointer;border-radius:8px" />
    </div>
    <div class="form-group"><label>Yeni Kapak Fotoğrafı (boş bırak = değişme)</label>
      <input type="file" id="se-cover" accept="image/*" style="background:var(--bg3);border:1px dashed var(--border);padding:8px;cursor:pointer;border-radius:8px" />
    </div>
    <button class="btn btn-primary" id="se-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Kaydet</button>
    <div id="se-msg" class="form-error mt-4"></div>
  `);
  document.getElementById('se-save').addEventListener('click', async () => {
    const btn = document.getElementById('se-save');
    btn.disabled = true; btn.innerHTML = '<div class="spinner" style="width:14px;height:14px"></div> Kaydediliyor...';
    const fd = new FormData();
    fd.append('title', document.getElementById('se-title').value.trim());
    fd.append('artist_name', document.getElementById('se-artist').value.trim());
    fd.append('distributor', document.getElementById('se-dist').value.trim());
    fd.append('genre', document.getElementById('se-genre').value.trim());
    fd.append('lyrics', document.getElementById('se-lyrics').value.trim());
    fd.append('play_count', document.getElementById('se-plays').value);
    fd.append('status', document.getElementById('se-status').value);
    const af = document.getElementById('se-audio').files[0]; if(af) fd.append('audio', af);
    const cf = document.getElementById('se-cover').files[0]; if(cf) fd.append('cover', await adminSquareCoverFile(cf));
    try {
      const res = await fetch('/api/admin/songs/'+song.id, { method:'PUT', headers:{'X-Admin-Token':adminToken}, body:fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error||'Hata');
      toast('Müzik güncellendi'); hideModal(); loadSection('songs');
    } catch(e) { document.getElementById('se-msg').textContent=e.message; btn.disabled=false; btn.innerHTML='<i class="fas fa-save"></i> Kaydet'; }
  });
}

// ===== ADMIN: ARTİST BAŞVURULARI =====
async function renderArtistApps(main) {
  let apps = [];
  try { apps = await adminApi('/artist-applications'); } catch (e) { main.innerHTML = `<p style="color:var(--red2);padding:20px">${e.message}</p>`; return; }
  const pending = apps.filter(a => a.status === 'pending');
  const others = apps.filter(a => a.status !== 'pending');
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title">
        <div class="icon-pill"><i class="fas fa-microphone"></i></div>
        Artist Başvuruları
        ${pending.length ? `<span class="adm-nav-badge">${pending.length}</span>` : ''}
      </div>
    </div>
    ${pending.length ? `
    <div style="margin-bottom:24px">
      <div style="font-size:12px;font-weight:600;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px">⏳ Bekleyen (${pending.length})</div>
      <div class="card">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Kullanıcı</th><th>Tür</th><th>Örnek</th><th>Not</th><th>Tarih</th><th>İşlem</th></tr></thead>
            <tbody id="pending-tbody"></tbody>
          </table>
        </div>
      </div>
    </div>` : '<div class="card" style="margin-bottom:20px"><div class="card-body" style="text-align:center;color:var(--text3);padding:30px"><i class="fas fa-check-circle" style="font-size:28px;margin-bottom:8px;color:var(--green)"></i><div>Bekleyen başvuru yok</div></div></div>'}
    ${others.length ? `
    <div>
      <div style="font-size:12px;font-weight:600;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px">Geçmiş Başvurular</div>
      <div class="card">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Kullanıcı</th><th>Tür</th><th>Durum</th><th>İnceleme</th><th>Tarih</th></tr></thead>
            <tbody>${others.map(a => `<tr>
              <td>
                <div style="display:flex;align-items:center;gap:8px">
                  ${a.avatar ? `<img src="${escHtml(a.avatar)}" style="width:28px;height:28px;border-radius:50%;object-fit:cover" />` : `<div style="width:28px;height:28px;border-radius:50%;background:var(--surface2);display:flex;align-items:center;justify-content:center"><i class="fas fa-user" style="font-size:11px"></i></div>`}
                  <strong>${escHtml(a.username)}</strong>
                </div>
              </td>
              <td style="font-size:12px">${escHtml(a.genre)}</td>
              <td>${a.status === 'accepted' ? '<span class="badge badge-green"><i class="fas fa-check"></i> Onaylandı</span>' : '<span class="badge badge-red"><i class="fas fa-times"></i> Reddedildi</span>'}</td>
              <td style="font-size:11px;color:var(--text3)">${a.reviewed_at ? timeAgo(a.reviewed_at) : '-'}</td>
              <td style="font-size:11px;color:var(--text3)">${timeAgo(a.created_at)}</td>
            </tr>`).join('')}</tbody>
          </table>
        </div>
      </div>
    </div>` : ''}`;

  const pt = document.getElementById('pending-tbody');
  if (pt && pending.length) {
    pt.innerHTML = pending.map(a => `<tr>
      <td>
        <div style="display:flex;align-items:center;gap:8px">
          ${a.avatar ? `<img src="${escHtml(a.avatar)}" style="width:32px;height:32px;border-radius:50%;object-fit:cover" />` : `<div style="width:32px;height:32px;border-radius:50%;background:var(--surface2);display:flex;align-items:center;justify-content:center"><i class="fas fa-user" style="font-size:12px"></i></div>`}
          <div>
            <div style="font-weight:600;font-size:13px">${escHtml(a.username)}</div>
            <div style="font-size:10px;color:var(--text3)">#${a.user_id}</div>
          </div>
        </div>
      </td>
      <td style="font-size:12px">${escHtml(a.genre)}</td>
      <td>
        ${a.sample_song_url ? `<a href="${escHtml(a.sample_song_url)}" target="_blank" class="btn btn-outline btn-xs"><i class="fas fa-external-link-alt"></i> URL</a>` : ''}
        ${a.sample_song_file ? `<a href="${escHtml(a.sample_song_file)}" target="_blank" class="btn btn-outline btn-xs"><i class="fas fa-music"></i> Dosya</a>` : ''}
      </td>
      <td style="font-size:12px;color:var(--text2);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(a.note||'-')}</td>
      <td style="font-size:11px;color:var(--text3)">${timeAgo(a.created_at)}</td>
      <td>
        <div style="display:flex;gap:6px">
          <button class="btn btn-green btn-sm approve-app-btn" data-id="${a.id}" data-uid="${a.user_id}">
            <i class="fas fa-check"></i> Onayla
          </button>
          <button class="btn btn-danger btn-sm reject-app-btn" data-id="${a.id}">
            <i class="fas fa-times"></i> Reddet
          </button>
        </div>
      </td>
    </tr>`).join('');

    pt.addEventListener('click', async e => {
      const approve = e.target.closest('.approve-app-btn');
      const reject = e.target.closest('.reject-app-btn');
      if (approve) {
        if (!await CigCigDialogs.confirm('Başvuru onaylansın mı? Kullanıcıya artist rozeti verilecek.')) return;
        try {
          await adminApi('/artist-applications/'+approve.dataset.id+'/review', { method:'POST', body:JSON.stringify({status:'accepted'}) });
          toast('✓ Artist rozeti verildi!'); loadSection('artist-apps');
        } catch(e) { toast(e.message, 'error'); }
      }
      if (reject) {
        if (!await CigCigDialogs.confirm('Başvuru reddedilsin mi?')) return;
        try {
          await adminApi('/artist-applications/'+reject.dataset.id+'/review', { method:'POST', body:JSON.stringify({status:'rejected'}) });
          toast('Başvuru reddedildi'); loadSection('artist-apps');
        } catch(e) { toast(e.message, 'error'); }
      }
    });
  }
}

async function renderNewspaperSettings(main) {
  let settings;
  try { settings = await adminApi('/settings'); }
  catch (error) {
    main.innerHTML = `<div class="empty-state"><i class="fas fa-triangle-exclamation"></i><p>${escHtml(error.message || 'Gazete ayarları yüklenemedi.')}</p></div>`;
    return;
  }
  main.innerHTML = `
    <div class="settings-page">
      <div class="settings-hero">
        <div class="settings-hero-icon"><i class="fas fa-newspaper"></i></div>
        <div><div class="settings-kicker">YAYIN YÖNETİMİ</div><h1>Gazete Ayarları</h1><p>Gazete editörünün ortak masthead görünümünü ve A4 sayfa zeminini yönetin.</p></div>
        <div class="settings-hero-mark"><i class="fas fa-lock"></i><span>Ana admin</span></div>
      </div>
      <div class="settings-grid">
        <div class="card settings-wide">
          <div class="card-header"><span><i class="fas fa-quote-left" style="color:var(--red2);margin-right:8px"></i>Masthead ve sayfa zemini</span></div>
          <div class="card-body">
            <p style="font-size:12px;color:var(--text2);line-height:1.6;margin:0 0 16px">Bu değerleri yalnızca ana admin değiştirebilir. Atatürk alıntısı, imzası, bayrak ve arka plan; editör önizlemesinde ve yayımlanan A4 sayfada aynı şekilde kullanılır.</p>
            <div class="form-group"><label>Sol alıntı</label><input id="s-newspaper-left-quote" maxlength="180" value="${escHtml(settings.newspaper_left_quote || '“Hakikatin sesi, milletin gazetesi...”')}" /></div>
            <div class="form-group"><label>Sağ alıntı</label><textarea id="s-newspaper-right-quote" rows="2" maxlength="260">${escHtml(settings.newspaper_right_quote || '“Milletin istiklâlini yine milletin azim ve kararı kurtaracaktır.”')}</textarea></div>
            <div class="form-group"><label>Alıntı imzası</label><input id="s-newspaper-author" maxlength="80" value="${escHtml(settings.newspaper_author || 'M. Kemal Atatürk')}" /></div>
            <div class="form-group"><label>Bayrak görseli URL'si</label><input id="s-newspaper-flag-url" type="url" value="${escHtml(settings.newspaper_flag_url || '')}" placeholder="Görsel yükleyebilir veya HTTPS adresi girebilirsiniz" /></div>
            <div class="form-group"><label>Bayrak görseli yükle</label><input id="s-newspaper-flag-file" type="file" accept="image/*" /></div>
            <div class="form-group"><label>A4 sayfa arka planı URL'si</label><input id="s-newspaper-background-url" type="url" value="${escHtml(settings.newspaper_background_url || '')}" placeholder="Görsel yükleyebilir veya HTTPS adresi girebilirsiniz" /></div>
            <div class="form-group"><label>A4 sayfa arka planı yükle</label><input id="s-newspaper-background-file" type="file" accept="image/*" /></div>
            <button class="btn btn-primary" id="s-newspaper-branding-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Gazete ayarlarını kaydet</button>
            <div id="s-newspaper-branding-msg" class="form-error mt-4" role="status"></div>
          </div>
        </div>
      </div>
    </div>`;
  const message = document.getElementById('s-newspaper-branding-msg');
  for (const [field, inputId] of [['flag', 's-newspaper-flag-url'], ['background', 's-newspaper-background-url']]) {
    document.getElementById(`s-newspaper-${field}-file`)?.addEventListener('change', async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) {
        message.textContent = 'Gazete görselleri en fazla 10 MB olmalıdır.';
        event.target.value = '';
        return;
      }
      try {
        message.style.color = 'var(--text2)';
        message.textContent = 'Görsel yükleniyor…';
        const form = new FormData();
        form.append('image', file);
        const response = await fetch('/api/admin/upload-newspaper-asset', {
          method: 'POST', headers: { 'X-Admin-Token': adminToken }, body: form
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Gazete görseli yüklenemedi.');
        document.getElementById(inputId).value = result.url;
        message.textContent = 'Görsel yüklendi. Değişikliği uygulamak için ayarları kaydedin.';
      } catch (error) {
        message.style.color = 'var(--red2)';
        message.textContent = error.message || 'Gazete görseli yüklenemedi.';
      }
    });
  }
  document.getElementById('s-newspaper-branding-save')?.addEventListener('click', async () => {
    const values = [
      ['newspaper_left_quote', document.getElementById('s-newspaper-left-quote').value.trim()],
      ['newspaper_right_quote', document.getElementById('s-newspaper-right-quote').value.trim()],
      ['newspaper_author', document.getElementById('s-newspaper-author').value.trim()],
      ['newspaper_flag_url', document.getElementById('s-newspaper-flag-url').value.trim()],
      ['newspaper_background_url', document.getElementById('s-newspaper-background-url').value.trim()]
    ];
    message.style.color = 'var(--red2)';
    message.textContent = '';
    for (const [key, value] of values) {
      try {
        const response = await fetch('/api/admin/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Admin-Token': adminToken },
          body: JSON.stringify({ key, value })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Gazete ayarı kaydedilemedi.');
      } catch (error) {
        message.textContent = error.message;
        return;
      }
    }
    message.style.color = 'var(--green)';
    message.textContent = '✓ Gazete ayarları kaydedildi.';
    toast('Gazete ayarları kaydedildi.');
  });
}

// ===== SETTINGS =====
async function renderSettings(main) {
  let settings = {};
  try { const rows = await adminApi('/settings'); settings = rows; } catch {}

  main.innerHTML = `
    <div class="settings-page">
      <div class="settings-hero">
        <div class="settings-hero-icon"><i class="fas fa-sliders"></i></div>
        <div><div class="settings-kicker">YÖNETİM MERKEZİ</div><h1>Site Ayarları</h1><p>CigCig deneyiminin görünümünü, güvenliğini ve içerik akışını tek yerden yönetin.</p></div>
        <div class="settings-hero-mark"><i class="fas fa-layer-group"></i><span>${Object.keys(settings).length} ayar</span></div>
      </div>
      <div class="settings-section-label"><span>Temel yapı</span><i class="fas fa-minus"></i></div>
      <div class="settings-grid">
      <div class="card adm-feature-card">
        <div class="card-header"><span><i class="fas fa-layer-group" style="color:var(--red2);margin-right:8px"></i>Seviye Sistemi</span><span class="adm-setting-status ${settings['level_system_enabled'] !== '0' ? 'is-on' : ''}">${settings['level_system_enabled'] !== '0' ? 'AÇIK' : 'KAPALI'}</span></div>
        <div class="card-body">
          <div class="adm-feature-copy"><strong>Seviye sistemini etkinleştir</strong><p>Kapalıyken seviye bilgileri, ilerleme çubukları ve seviye rozetleri gizlenir; seviye sınırları uygulanmaz. Mevcut seviyeler ve kullanıcı verileri korunur.</p></div>
          <label class="adm-toggle-row" for="s-level-system"><span><i class="fas fa-layer-group"></i> Seviye Sistemi</span><span class="adm-toggle"><input type="checkbox" id="s-level-system" ${settings['level_system_enabled'] !== '0' ? 'checked' : ''}><span></span></span></label>
          <button class="btn btn-primary" id="s-level-system-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Ayarı Kaydet</button>
          <div id="s-level-system-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card adm-feature-card">
        <div class="card-header"><span><i class="fas fa-award" style="color:var(--red2);margin-right:8px"></i>Rozet Sistemi</span><span class="adm-setting-status ${settings['badge_system_enabled'] !== '0' ? 'is-on' : ''}">${settings['badge_system_enabled'] !== '0' ? 'AÇIK' : 'KAPALI'}</span></div>
        <div class="card-body">
          <div class="adm-feature-copy"><strong>Rozet sistemini etkinleştir</strong><p>Kapalıyken standart rozetler gizlenir ve yeni rozet atamaları durdurulur. Mağazadan alınan ve yetkili rozetleri görünür kalır; mevcut kayıtlar korunur.</p></div>
          <label class="adm-toggle-row" for="s-badge-system"><span><i class="fas fa-award"></i> Rozet Sistemi</span><span class="adm-toggle"><input type="checkbox" id="s-badge-system" ${settings['badge_system_enabled'] !== '0' ? 'checked' : ''}><span></span></span></label>
          <button class="btn btn-primary" id="s-badge-system-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Ayarı Kaydet</button>
          <div id="s-badge-system-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card adm-feature-card">
        <div class="card-header"><span><i class="fas fa-flask" style="color:var(--red2);margin-right:8px"></i>Beta Sürümü</span><span class="adm-setting-status ${settings['beta_mode_enabled'] !== '0' ? 'is-on' : ''}">${settings['beta_mode_enabled'] !== '0' ? 'AÇIK' : 'KAPALI'}</span></div>
        <div class="card-body">
          <div class="adm-feature-copy"><strong>Markalarda Beta etiketini göster</strong><p>Açıkken CigCig markasının yanında giriş, kayıt ve üst menüde “*Beta” etiketi görünür. Kapalıyken bu etiket kaldırılır.</p></div>
          <label class="adm-toggle-row" for="s-beta-mode"><span><i class="fas fa-flask"></i> Beta sürümü</span><span class="adm-toggle"><input type="checkbox" id="s-beta-mode" ${settings['beta_mode_enabled'] !== '0' ? 'checked' : ''}><span></span></span></label>
          <button class="btn btn-primary" id="s-beta-mode-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Ayarı Kaydet</button>
          <div id="s-beta-mode-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-palette" style="color:var(--red2);margin-right:8px"></i>Genel</span></div>
        <div class="card-body">
          <div class="form-group"><label>Site Adı</label><input id="s-sitename" value="${escHtml(settings['site_name']||'')}" /></div>
          <div class="form-group"><label>Site Açıklaması</label><textarea id="s-desc" rows="3">${escHtml(settings['site_description']||'')}</textarea></div>
          <button class="btn btn-primary" id="s-general-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Kaydet</button>
          <div id="s-general-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-user-circle" style="color:var(--red2);margin-right:8px"></i>Varsayılan profilsiz görseli</span></div>
        <div class="card-body">
          <div id="s-default-avatar-preview" style="--default-avatar-preview-scale:${(Math.min(200, Math.max(50, Number(settings['default_avatar_size']) || 100)) / 100)};display:grid;width:76px;height:76px;place-items:center;margin:0 auto 14px;overflow:hidden;border:1px solid var(--border);border-radius:50%;background:var(--bg2);color:var(--text2)">
            ${settings['default_avatar_url'] ? `<img src="${escHtml(settings['default_avatar_url'])}" alt="Varsayılan profilsiz görseli" style="width:100%;height:100%;object-fit:cover;transform:scale(var(--default-avatar-preview-scale))" />` : '<i class="fas fa-user"></i>'}
          </div>
          <div class="form-group"><label for="s-default-avatar-url">Görsel adresi</label><input id="s-default-avatar-url" type="url" maxlength="2048" value="${escHtml(settings['default_avatar_url'] || '')}" placeholder="https://..." /></div>
          <div class="form-group"><label for="s-default-avatar-file">Cihazdan görsel yükle</label><input id="s-default-avatar-file" type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/avif" /></div>
          <div class="form-group"><label for="s-default-avatar-size">Profilsiz görsel yakınlaştırma <output id="s-default-avatar-size-value">${Math.min(200, Math.max(50, Number(settings['default_avatar_size']) || 100))}%</output></label><input id="s-default-avatar-size" type="range" min="50" max="200" step="5" value="${Math.min(200, Math.max(50, Number(settings['default_avatar_size']) || 100))}" /></div>
          <small style="display:block;color:var(--text2);line-height:1.5;margin-bottom:14px">Profil fotoğrafı olmayan üyelerde bu görsel gösterilir. Yakınlaştırmayı ayarlayıp önizleyebilir, görsele tıklayınca büyük açabilirsiniz.</small>
          <button class="btn btn-primary" id="s-default-avatar-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Görseli kaydet</button>
          <button class="btn btn-outline" id="s-default-avatar-clear" style="width:100%;justify-content:center;margin-top:8px"><i class="fas fa-trash"></i> Görseli kaldır</button>
          <div id="s-default-avatar-msg" class="form-error mt-4" role="status"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-music" style="color:var(--red2);margin-right:8px"></i>Fotoğraf Müzik Süresi</span></div>
        <div class="card-body">
          <div class="form-group"><label>Fotoğraflarda müzik kaç saniye çalsın?</label><input id="s-photo-song-clip" type="number" min="1" max="300" step="1" value="${escHtml(settings['photo_song_clip_seconds'] || '30')}" /></div>
          <small style="display:block;color:var(--text2);line-height:1.5;margin-bottom:14px">Fotoğraf akışındaki müzikler, seçilen başlangıç noktasından itibaren bu süre boyunca çalar. Sınır: 1-300 saniye.</small>
          <button class="btn btn-primary" id="s-photo-song-clip-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Süreyi kaydet</button>
          <div id="s-photo-song-clip-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-music" style="color:var(--red2);margin-right:8px"></i>Müzik Sayfası Alt Yazısı</span></div>
        <div class="card-body">
          <div class="form-group"><label for="s-music-page-tagline">Müzik başlığının altındaki metin</label><input id="s-music-page-tagline" maxlength="120" value="${escHtml(settings['music_page_tagline'] || 'Fevkalade gönenç ezgiler.')}" /></div>
          <small style="display:block;color:var(--text2);line-height:1.5;margin-bottom:14px">Müzik sayfasındaki başlığın altında görünen kısa açıklamayı değiştirin.</small>
          <button class="btn btn-primary" id="s-music-page-tagline-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Alt yazıyı kaydet</button>
          <div id="s-music-page-tagline-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-comments" style="color:var(--red2);margin-right:8px"></i>Varsayılan Mesaj Teması</span></div>
        <div class="card-body">
          <div class="form-group"><label for="s-dm-default-theme">Yeni ve varsayılan temayı kullanan üyeler</label><select id="s-dm-default-theme">
            ${[["default", "Varsayılan"], ["sunset", "Bakır"], ["ocean", "Gece Mavisi"], ["rose", "Bordo"], ["forest", "Adaçayı"], ["lavender", "Erik"], ["whatsapp", "Klasik Yeşil"], ["midnight", "Gece Yarısı"], ["aurora", "Kuzey Işıkları"], ["cherry", "Kiraz"], ["mango", "Mango"], ["lagoon", "Lagün"], ["grape", "Üzüm"], ["coffee", "Kahve"], ["mono", "Siyah Beyaz"], ["candy", "Şeker"], ["ice", "Buz"], ["fire", "Ateş"], ["emerald", "Zümrüt"], ["gold", "Altın"], ["neon", "Neon"], ["sky", "Gökyüzü"], ["peach", "Şeftali"], ["ocean_deep", "Derin Deniz"], ["rosegold", "Rose Gold"], ["matrix", "Matrix"]].map(([key, label]) => `<option value="${key}" ${(settings['dm_default_theme_key'] || 'default') === key ? 'selected' : ''}>${label}</option>`).join('')}
          </select></div>
          <small style="display:block;color:var(--text2);line-height:1.5;margin-bottom:14px">Kişisel mesaj temasını değiştirmiş üyelerin seçimi korunur; bu ayar yalnızca varsayılan temayı kullananları etkiler.</small>
          <button class="btn btn-primary" id="s-dm-default-theme-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Temayı kaydet</button>
          <div id="s-dm-default-theme-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-book-open" style="color:var(--red2);margin-right:8px"></i>Kitap Okuma Yazı Tipi</span></div>
        <div class="card-body">
          <div class="form-group"><label>Okuyucuda kullanılacak yazı tipi</label><select id="s-book-reader-font">
            ${['Georgia', 'Palatino', 'Literata', 'Merriweather'].map(font => `<option value="${font}" ${(settings['book_reader_font'] || 'Georgia') === font ? 'selected' : ''}>${font}</option>`).join('')}
          </select></div>
          <small style="display:block;color:var(--text2);line-height:1.5;margin-bottom:14px">Seçim, kitap okuma sayfalarında ziyaretçilere uygulanır.</small>
          <button class="btn btn-primary" id="s-book-reader-font-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Yazı tipini kaydet</button>
          <div id="s-book-reader-font-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card adm-feature-card">
        <div class="card-header"><span><i class="fas fa-chart-simple" style="color:var(--red2);margin-right:8px"></i>Profil İçerik Sayısı</span><span class="adm-setting-status ${settings['content_count_combined']==='1'?'is-on':''}">${settings['content_count_combined']==='1'?'AÇIK':'KAPALI'}</span></div>
        <div class="card-body">
          <div class="adm-feature-copy"><strong>İçerik sayılarını birleştir</strong><p>Açıkken profilde konu, kitap, fotoğraf, müzik ve yorum sayıları tek bir “İçerik” sayısında toplanır. Kullanıcıların bu beş sayı için ayrı görünürlük ayarları gösterilmez. Kapalıyken kullanıcı tercihleri korunur.</p></div>
          <label class="adm-toggle-row" for="s-content-count-combined"><span><i class="fas fa-layer-group"></i> İçerik Sayısı Birleşik</span><span class="adm-toggle"><input type="checkbox" id="s-content-count-combined" ${settings['content_count_combined']==='1'?'checked':''}><span></span></span></label>
          <button class="btn btn-primary" id="s-content-count-combined-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Ayarı Kaydet</button>
          <div id="s-content-count-combined-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-comment-dots" style="color:var(--red2);margin-right:8px"></i>Mesaj Bildirimi Sesi</span></div>
        <div class="card-body">
          <div class="form-group"><label>Mesaj sesi URL'si</label><input id="s-message-sound-url" type="url" value="${escHtml(settings['message_notification_sound_url']||'')}" placeholder="https://site.com/message.mp3" /></div>
          <div class="form-group"><label>Ses dosyası</label><input id="s-message-sound-file" type="file" accept="audio/mpeg,audio/ogg,audio/wav,audio/*" /></div>
          <button class="btn btn-primary" id="s-message-sound-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Mesaj sesini kaydet</button>
          <div id="s-message-sound-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-at" style="color:var(--red2);margin-right:8px"></i>Etiket Bildirimi Sesi</span></div>
        <div class="card-body">
          <div class="form-group"><label>Etiket sesi URL'si</label><input id="s-mention-sound-url" type="url" value="${escHtml(settings['mention_notification_sound_url']||'')}" placeholder="https://site.com/mention.mp3" /></div>
          <div class="form-group"><label>Ses dosyası</label><input id="s-mention-sound-file" type="file" accept="audio/mpeg,audio/ogg,audio/wav,audio/*" /></div>
          <button class="btn btn-primary" id="s-mention-sound-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Etiket sesini kaydet</button>
          <div id="s-mention-sound-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-headset" style="color:var(--red2);margin-right:8px"></i>Grup Sesli Sohbet Olay Sesleri</span></div>
        <div class="card-body">
          <div class="form-group"><label>Biri odaya girince çalacak ses URL'si</label><input id="s-voice-join-sound-url" type="url" value="${escHtml(settings['voice_join_sound_url']||'')}" placeholder="Boşsa varsayılan giriş tonu kullanılır" /></div>
          <div class="form-group"><label>Ses dosyası</label><input id="s-voice-join-sound-file" type="file" accept="audio/mpeg,audio/ogg,audio/wav,audio/*" /></div>
          <button class="btn btn-primary" id="s-voice-join-sound-save" style="width:100%;justify-content:center"><i class="fas fa-user-plus"></i> Giriş sesini kaydet</button>
          <div id="s-voice-join-sound-msg" class="form-error mt-4"></div>
          <hr style="border-color:rgba(255,255,255,.08);margin:18px 0">
          <div class="form-group"><label>Biri odadan çıkınca çalacak ses URL'si</label><input id="s-voice-leave-sound-url" type="url" value="${escHtml(settings['voice_leave_sound_url']||'')}" placeholder="Boşsa varsayılan çıkış tonu kullanılır" /></div>
          <div class="form-group"><label>Ses dosyası</label><input id="s-voice-leave-sound-file" type="file" accept="audio/mpeg,audio/ogg,audio/wav,audio/*" /></div>
          <button class="btn btn-primary" id="s-voice-leave-sound-save" style="width:100%;justify-content:center"><i class="fas fa-user-minus"></i> Çıkış sesini kaydet</button>
          <div id="s-voice-leave-sound-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-lock" style="color:var(--red2);margin-right:8px"></i>Güvenlik</span></div>
        <div class="card-body">
          <div class="form-group"><label>Ana Admin Kullanıcı Adı</label><input id="s-admin-username" value="${escHtml(settings['admin_username'] || 'Tarator')}" /></div>
          <div class="form-group"><label>Yeni Admin Şifresi</label><input id="s-newpw" type="password" placeholder="Boş bırakırsan değişmez" /></div>
          <div class="form-group"><label>Şifreyi Onayla</label><input id="s-newpw2" type="password" placeholder="••••••" /></div>
          <button class="btn btn-primary" id="s-pw-save" style="width:100%;justify-content:center"><i class="fas fa-key"></i> Şifreyi Güncelle</button>
          <div id="s-pw-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card adm-feature-card settings-wide">
        <div class="card-header"><span><i class="fas fa-route" style="color:var(--red2);margin-right:8px"></i>Route Koruması</span><span class="adm-setting-status ${settings['route_protection_enabled']==='1'?'is-on':''}">${settings['route_protection_enabled']==='1'?'AKTİF':'KAPALI'}</span></div>
        <div class="card-body">
          <div class="adm-feature-copy"><strong>Hassas sayfaları görünmez yap</strong><p>Tanımlanan route'lara gelen ziyaretçiler seçtiğiniz adrese yönlendirilir ve denemeler sistem loglarına kaydedilir.</p></div>
          <label class="adm-toggle-row" for="s-route-protection"><span><i class="fas fa-shield-halved"></i> Route korumasını etkinleştir</span><span class="adm-toggle"><input type="checkbox" id="s-route-protection" ${settings['route_protection_enabled']==='1'?'checked':''}><span></span></span></label>
          <div class="form-group"><label>Korunacak route'lar</label><textarea id="s-protected-routes" rows="3" placeholder="Her satıra bir route: /admin\n/yonetim">${escHtml((() => { try { return JSON.parse(settings['protected_routes'] || '[]').join('\n'); } catch { return settings['protected_routes'] || ''; } })())}</textarea></div>
          <div class="form-group"><label>Yönlendirme adresi</label><input id="s-route-redirect" value="${escHtml(settings['route_redirect'] || '/')}" placeholder="/" /></div>
          <button class="btn btn-primary" id="s-route-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Koruma Ayarlarını Kaydet</button>
          <div id="s-route-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card adm-feature-card">
        <div class="card-header"><span><i class="fas fa-user-shield" style="color:var(--red2);margin-right:8px"></i>Sosyal Medya Uygulaması</span><span class="adm-setting-status ${settings['first_visit_auth']==='1'?'is-on':''}">${settings['first_visit_auth']==='1'?'AÇIK':'KAPALI'}</span></div>
        <div class="card-body">
          <div class="adm-feature-copy">
            <strong>Site genelinde giriş zorunluluğu</strong>
            <p>Açıkken giriş yapmamış ziyaretçiler ana sayfaya ve özel alanlara giremez. Müzik, kitap ve konu/forum içerikleri misafir olarak görüntülenebilir. Kapalıyken tüm site normal şekilde gezilebilir.</p>
          </div>
          <label class="adm-toggle-row" for="s-first-visit-auth">
            <span><i class="fas fa-door-open"></i> Site genelinde giriş zorunluluğunu etkinleştir</span>
            <span class="adm-toggle"><input type="checkbox" id="s-first-visit-auth" ${settings['first_visit_auth']==='1'?'checked':''}><span></span></span>
          </label>
          <button class="btn btn-primary" id="s-first-visit-auth-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Ayarı Kaydet</button>
          <div id="s-first-visit-auth-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card adm-feature-card settings-wide">
        <div class="card-header"><span><i class="fas fa-table-columns" style="color:var(--red2);margin-right:8px"></i>Profil Sekmeleri</span></div>
        <div class="card-body">
          <p style="font-size:12px;color:var(--text2);margin-bottom:14px">Profillerdeki Forumlar, Kitaplar, Medya gibi sekmelerin sırasını belirleyin.</p>
          <div id="profile-tabs-order" style="display:grid;gap:8px"></div>
          <button class="btn btn-primary" id="profile-tabs-save" style="width:100%;justify-content:center;margin-top:14px"><i class="fas fa-save"></i> Sekme Sırasını Kaydet</button>
          <div id="profile-tabs-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-file-alt" style="color:var(--red2);margin-right:8px"></i>Footer</span></div>
        <div class="card-body">
          <div class="form-group"><label>Footer metni</label><input id="s-footer" value="${escHtml(settings['footer_copyright_text'] || '© 2026 İsmail D. Tüm hakları saklıdır.')}" placeholder="© 2026 İsmail D. Tüm hakları saklıdır." /></div>
          <button class="btn btn-primary" id="s-footer-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Kaydet</button>
          <div id="s-footer-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-shield-halved" style="color:var(--red2);margin-right:8px"></i>KVKK Metni</span></div>
        <div class="card-body">
          <div class="form-group"><textarea id="s-kvkk" rows="5">${escHtml(settings['kvkk_text']||'')}</textarea></div>
          <button class="btn btn-primary" id="s-kvkk-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Kaydet</button>
          <div id="s-kvkk-msg" class="form-error mt-4"></div>
        </div></div>
        <div class="card"><div class="card-header"><span><i class="fas fa-ban" style="color:var(--accent-red2)"></i> Engelleme Ayarları</span></div><div class="card-body">
          <div class="form-group" style="display:flex;align-items:center;gap:12px;margin-bottom:4px">
            <input type="checkbox" id="s-block-new-accounts" ${settings['block_new_accounts']==='1'?'checked':''} style="width:18px;height:18px;cursor:pointer" />
            <div>
              <label for="s-block-new-accounts" style="cursor:pointer;font-weight:600">Yeni Hesap Koruması</label>
              <div style="font-size:12px;color:var(--text-muted);margin-top:2px">Açıksa, engellenen kişinin IP adresiyle yeni açılmış hesaplar da engellenen kişiyle aynı muameleyi görür (mesaj gönderemez).</div>
            </div>
          </div>
          <button class="btn btn-primary btn-sm" id="s-block-new-save" style="margin-top:12px"><i class="fas fa-save"></i> Kaydet</button>
          <div id="s-block-new-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-video" style="color:var(--red2);margin-right:8px"></i>Video Yayınlama</span></div>
        <div class="card-body">
          <div class="form-group"><label>Yükleme başarı mesajı</label><input id="s-video-success-text" value="${escHtml(settings['video_upload_success_text']||'YÜKLENDİ')}" /></div>
          <div class="form-group"><label>Başarı popup süresi (sn)</label><input id="s-video-success-duration" type="number" min="1" max="10" value="${escHtml(settings['video_upload_success_duration']||'3')}" /></div>
          <div class="form-group"><label>Varsayılan açıklama</label><textarea id="s-video-default-desc" rows="3">${escHtml(settings['video_default_description']||'')}</textarea></div>
          <div class="form-group"><label>Boş açıklama metni</label><textarea id="s-video-empty-desc" rows="3">${escHtml(settings['video_empty_description_text']||'Bu videoya bir açıklama eklenmemiş.')}</textarea></div>
          <button class="btn btn-primary" id="s-video-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Kaydet</button>
          <div id="s-video-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-phone" style="color:var(--red2);margin-right:8px"></i>Sesli Arama</span></div>
        <div class="card-body">
          <div class="adm-feature-copy"><strong>Ses efekti (ses filtresi)</strong><p>Arama ekranındaki sihirli değnek düğmesi; sesi kalınlaştırma, inceltme, robot, yankı, telsiz. Kimlerde görüneceğini buradan seçin. "Yalnızca Kurucu" seçiliyken düğme diğer kullanıcıların arama ekranında hiç çizilmez.</p></div>
          <div class="form-group">
            <label>Ses efekti kimlerde görünsün?</label>
            <select id="s-call-voice-fx">
              <option value="founder" ${(settings['call_voice_effects_scope'] || 'founder') === 'founder' ? 'selected' : ''}>Yalnızca Kurucu</option>
              <option value="everyone" ${settings['call_voice_effects_scope'] === 'everyone' ? 'selected' : ''}>Herkes</option>
              <option value="off" ${settings['call_voice_effects_scope'] === 'off' ? 'selected' : ''}>Hiç kimse (tamamen kapalı)</option>
            </select>
            <small style="display:block;margin-top:6px;color:var(--text-muted)">Değişiklik kullanıcıların bir sonraki sayfa yenilemesinde geçerli olur.</small>
          </div>
          <button class="btn btn-primary" id="s-call-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Kaydet</button>
          <div id="s-call-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-bolt" style="color:var(--red2);margin-right:8px"></i>Reals</span></div>
        <div class="card-body">
          <div class="adm-feature-copy"><strong>Medya akışında Reals</strong><p>Kapalı olduğunda Reals videoları Medya ve Medya Keşfet akışlarından kaldırılır. Reals sayfası ve diğer video bölümleri etkilenmez.</p></div>
          <label class="adm-toggle-row" for="s-reals-in-media-enabled"><span><i class="fas fa-images"></i> Reals videolarını Medya'da göster</span><span class="adm-toggle"><input type="checkbox" id="s-reals-in-media-enabled" ${settings['reals_in_media_enabled'] !== '0' ? 'checked' : ''}><span></span></span></label>
          <div class="adm-feature-copy"><strong>Reals bakım modu</strong><p>Açıldığında Reals akışı ve yeni Reals paylaşımları durdurulur. Ziyaretçiler için gösterilecek duyuruyu aşağıdan değiştirebilirsiniz.</p></div>
          <label class="adm-toggle-row" for="s-reals-maintenance-enabled"><span><i class="fas fa-screwdriver-wrench"></i> Reals bakım modunu etkinleştir</span><span class="adm-toggle"><input type="checkbox" id="s-reals-maintenance-enabled" ${settings['reals_maintenance_enabled'] === '1' ? 'checked' : ''}><span></span></span></label>
          <div class="form-group"><label>Bakım duyurusu (en fazla 400 karakter)</label><textarea id="s-reals-maintenance-message" rows="3" maxlength="400">${escHtml(settings['reals_maintenance_message'] || 'Reals şu anda bakımda. En iyi hizmeti verebilmek için baştan tasarlıyoruz.')}</textarea></div>
          <div class="adm-feature-copy"><strong>Reals tamamen kapat</strong><p>Açıldığında Reals özelliği site üzerindeki hiçbir yerde görünmez: üst menü, profil sekmesi, oluştur menüsü ve mobil alt barda Reals bağlantıları gizlenir. Kullanıcıların mevcut Reals verileri <u>silinmez</u>; sunucuda saklanır. Kapatma işareti kaldırıldığında her şey tekrar yerine gelir.</p></div>
          <label class="adm-toggle-row" for="s-reals-fully-disabled"><span><i class="fas fa-circle-pause"></i> Reals'ı tamamen kapat</span><span class="adm-toggle"><input type="checkbox" id="s-reals-fully-disabled" ${settings['reals_fully_disabled'] === '1' ? 'checked' : ''}><span></span></span></label>
          <div class="form-group"><label>Kapalıyken gösterilecek mesaj</label><textarea id="s-reals-disabled-message" rows="2" maxlength="400">${escHtml(settings['reals_disabled_message'] || 'Reals özelliği şu anda kapalı.')}</textarea></div>
          <div class="form-group"><label>Reals kapalıyken mobil alt bardaki Reals ikonunun yerine gelecek sayfa</label>
            <select id="s-reals-replacement-page">
              <option value="" ${!settings['reals_replacement_page'] ? 'selected' : ''}>— Hiçbiri (ikonu tamamen gizle) —</option>
              <option value="siirler" ${settings['reals_replacement_page'] === 'siirler' ? 'selected' : ''}>Şiirler (/siirler)</option>
              <option value="forum" ${settings['reals_replacement_page'] === 'forum' ? 'selected' : ''}>Konular (/forum)</option>
              <option value="gazeteler" ${settings['reals_replacement_page'] === 'gazeteler' ? 'selected' : ''}>Gazeteler (/gazeteler)</option>
              <option value="kitaplar" ${settings['reals_replacement_page'] === 'kitaplar' ? 'selected' : ''}>Kitaplar (/kitaplar)</option>
              <option value="videolar" ${settings['reals_replacement_page'] === 'videolar' ? 'selected' : ''}>Videolar (/videolar)</option>
              <option value="muzikler" ${settings['reals_replacement_page'] === 'muzikler' ? 'selected' : ''}>Müzikler (/muzikler)</option>
              <option value="fotograflar" ${settings['reals_replacement_page'] === 'fotograflar' ? 'selected' : ''}>Fotoğraflar (/fotograflar)</option>
              <option value="medyakesfet" ${settings['reals_replacement_page'] === 'medyakesfet' ? 'selected' : ''}>Keşfet (/medyakesfet)</option>
              <option value="gruplar" ${settings['reals_replacement_page'] === 'gruplar' ? 'selected' : ''}>Gruplar (/gruplar)</option>
              <option value="arkadaslar" ${settings['reals_replacement_page'] === 'arkadaslar' ? 'selected' : ''}>Arkadaşlar (/arkadaslar)</option>
              <option value="magaza" ${settings['reals_replacement_page'] === 'magaza' ? 'selected' : ''}>Mağaza (/magaza)</option>
            </select>
            <small style="display:block;margin-top:6px;color:var(--text-muted)">Seçilen sayfanın kendi ikonu, telefon alt barındaki Reals ikonunun olduğu yere gelir. "Hiçbiri" seçilirse ikon tamamen kaybolur (eski davranış).</small>
          </div>
          <div class="adm-feature-copy"><strong>Reals bilgi düğmesi</strong><p>Açıksa soru işareti, her kullanıcının Reals sayfasına ilk girişinde bir kez görünür. Kapalıysa hiç gösterilmez.</p></div>
          <label class="adm-toggle-row" for="s-reals-info-enabled"><span><i class="fas fa-circle-question"></i> İlk Reals ziyaretinde göster</span><span class="adm-toggle"><input type="checkbox" id="s-reals-info-enabled" ${settings['reals_info_enabled'] !== '0' ? 'checked' : ''}><span></span></span></label>
          <div class="form-group"><label>Reals ilk hatırlatma metni (kısa)</label><textarea id="s-reals-reminder" rows="3">${escHtml(settings['reals_reminder']||'')}</textarea></div>
          <button class="btn btn-primary" id="s-reals-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Kaydet</button>
          <div id="s-reals-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span><i class="fas fa-music" style="color:var(--red2);margin-right:8px"></i>Müzik Yayınlama Kuralları</span></div>
        <div class="card-body">
          <div class="form-group"><label>Benim Müziğim – Kurallar</label><textarea id="s-music-own" rows="4">${escHtml(settings['music_own_rules']||'')}</textarea></div>
          <button class="btn btn-primary btn-sm" id="s-music-own-save" style="width:100%;justify-content:center;margin-bottom:16px"><i class="fas fa-save"></i> Kaydet</button>
          <label class="checkbox-label" style="margin-bottom:12px">
            <input type="checkbox" id="s-other-songs-enabled" ${settings['other_songs_enabled']!=='0'?'checked':''} />
            "Başkasının Müziği" özelliğini etkinleştir
          </label>
          <button class="btn btn-primary btn-sm" id="s-other-toggle-save" style="width:100%;justify-content:center;margin-bottom:16px"><i class="fas fa-save"></i> Kaydet</button>
          <div class="form-group"><label>Başkasının Müziği – Kurallar</label><textarea id="s-music-other" rows="4">${escHtml(settings['music_other_rules']||'')}</textarea></div>
          <button class="btn btn-primary btn-sm" id="s-music-other-save" style="width:100%;justify-content:center"><i class="fas fa-save"></i> Kaydet</button>
          <div id="s-music-msg" class="form-error mt-4"></div>
        </div>
      </div>
      <div class="card settings-wide">
        <div class="card-header"><span><i class="fas fa-clapperboard" style="color:var(--red2);margin-right:8px"></i>CigStudio</span></div>
        <div class="card-body">
          <label class="adm-toggle-row" for="s-cigstudio-enabled"><span><i class="fas fa-toggle-on"></i> CigStudio açık</span><span class="adm-toggle"><input type="checkbox" id="s-cigstudio-enabled" ${settings['cigstudio_enabled'] !== '0' ? 'checked' : ''}><span></span></span></label>
          <p style="font-size:12px;color:var(--text3);margin:8px 0 16px">Kapalıyken menüde CigStudio görünmez ve sayfası açılmaz.</p>
          <div class="form-group">
            <label>CigStudio logosu (görsel adresi)</label>
            <input type="url" id="s-cigstudio-logo" placeholder="https://... (boş bırakılırsa klaket simgesi kullanılır)" value="${escHtml(settings['cigstudio_logo_url'] || '')}" />
          </div>
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
            <span style="font-size:12px;color:var(--text3)">Önizleme:</span>
            <span id="s-cigstudio-preview" style="display:inline-grid;place-items:center;width:46px;height:46px;border-radius:12px;background:var(--bg3);color:var(--text2);font-size:20px;overflow:hidden">${settings['cigstudio_logo_url'] ? `<img src="${escHtml(settings['cigstudio_logo_url'])}" alt="" style="width:100%;height:100%;object-fit:contain">` : '<i class="fas fa-clapperboard"></i>'}</span>
          </div>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn btn-primary btn-sm" id="s-cigstudio-save"><i class="fas fa-save"></i> Kaydet</button><div id="s-cigstudio-msg" class="form-error"></div></div>
        </div>
      </div>
      <div class="card settings-wide">
        <div class="card-header"><span><i class="fas fa-mobile-screen-button" style="color:var(--red2);margin-right:8px"></i>Kullanıcı Tema Davranışı</span></div>
        <div class="card-body">
          <label class="adm-toggle-row" for="s-light-theme-enabled"><span><i class="fas fa-circle-half-stroke"></i> Açık tema (deneysel)</span><span class="adm-toggle"><input type="checkbox" id="s-light-theme-enabled" ${settings['light_theme_enabled'] === '1' ? 'checked' : ''}><span></span></span></label>
          <p style="font-size:12px;color:var(--text3);margin:8px 0 16px">Kapalıyken açık tema sitede <b>hiç var olmaz</b>: stil dosyası yüklenmez, ayarlarda seçenek görünmez ve daha önce açık temayı seçmiş kullanıcılar da koyu temaya döner. Açınca kullanıcılar Ayarlar &rsaquo; Tema'dan seçebilir.</p>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:18px"><button class="btn btn-primary btn-sm" id="s-light-theme-enabled-save"><i class="fas fa-save"></i> Kaydet</button><div id="s-light-theme-enabled-msg" class="form-error"></div></div>
          <label class="adm-toggle-row" for="s-device-theme"><span><i class="fas fa-sun"></i> Telefon temasına otomatik uyum</span><span class="adm-toggle"><input type="checkbox" id="s-device-theme" ${settings['device_theme_enabled'] !== '0' ? 'checked' : ''}><span></span></span></label>
          <label class="adm-toggle-row" for="s-theme-picker"><span><i class="fas fa-eye"></i> Koyu/açık tema seçimini göster</span><span class="adm-toggle"><input type="checkbox" id="s-theme-picker" ${settings['theme_picker_enabled'] !== '0' ? 'checked' : ''}><span></span></span></label>
          <p style="font-size:12px;color:var(--text3);margin:8px 0 16px">Kapalıysa kullanıcılar yalnızca açık veya koyu temayı seçebilir.</p>
          <label class="adm-toggle-row" for="s-mobile-home-auth"><span><i class="fas fa-mobile-screen-button"></i> Telefonda ana sayfa için giriş zorunlu</span><span class="adm-toggle"><input type="checkbox" id="s-mobile-home-auth" ${settings['mobile_home_auth_required'] === '1' ? 'checked' : ''}><span></span></span></label>
          <p style="font-size:12px;color:var(--text3);margin:8px 0 16px">Açıksa giriş yapmamış telefon ziyaretçileri yalnızca ana sayfaya erişirken giriş ekranını görür. Diğer sayfalar etkilenmez.</p>
          <div id="s-mobile-home-auth-msg" class="form-error" role="status"></div>
          <div style="display:flex;gap:24px;flex-wrap:wrap;opacity:.55;pointer-events:none" aria-hidden="true">
            <div><label>Açık tema hat rengi</label><input type="color" id="s-light-primary" value="#16181d" style="width:64px;height:42px;padding:3px" disabled /></div>
            <div><label>Açık tema arka plan rengi</label><input type="color" id="s-light-background" value="#f7f8fa" style="width:64px;height:42px;padding:3px" disabled /></div>
          </div>
          <p style="font-size:12px;color:var(--text3);margin:8px 0 0"><i class="fas fa-lock" style="margin-right:6px"></i>Açık temanın renkleri sabitlendi ve buradan değiştirilemez. Açık tema katmanı bu iki değere göre dengelendi; serbest renk seçilince yazı/zemin kontrastları bozuluyordu. Koyu temanın renkleri bundan etkilenmez.</p>
          <div style="margin-top:16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn btn-primary" id="s-light-theme-save"><i class="fas fa-save"></i> Kaydet</button><div id="s-light-theme-msg" class="form-error"></div></div>
        </div>
      </div>
      <div class="card settings-wide">
        <div class="card-header"><span><i class="fas fa-book-open" style="color:#a16207;margin-right:8px"></i>Kitap Sayfası Arka Plan Rengi</span></div>
        <div class="card-body">
          <p style="font-size:13px;color:var(--text2);margin-bottom:16px">Okuyucu ekranındaki sayfa arka plan rengini ayarlayın. Varsayılan: <code>#F4ECD8</code> (eski kitap sayfası)</p>
          <div style="display:flex;align-items:flex-start;gap:24px;flex-wrap:wrap">
            <div>
              <label style="margin-bottom:8px">Renk Seçici</label>
              <div style="display:flex;align-items:center;gap:12px">
                <input type="color" id="s-book-bg-picker" value="${settings['book_bg_color']||'#F4ECD8'}"
                  style="width:64px;height:48px;border-radius:10px;border:2px solid var(--border);padding:4px;cursor:pointer;background:var(--bg4);flex-shrink:0" />
                <div>
                  <div style="font-size:11px;color:var(--text3);margin-bottom:4px">Önizleme</div>
                  <div id="s-book-bg-preview" style="width:220px;height:54px;border-radius:8px;border:1px solid var(--border);background:${settings['book_bg_color']||'#F4ECD8'};display:flex;align-items:center;justify-content:center">
                    <span style="font-family:'Literata',Georgia,serif;font-size:14px;color:#2c1a0e;opacity:0.75">Kitap metni önizleme</span>
                  </div>
                </div>
              </div>
            </div>
            <div style="flex:1;min-width:200px">
              <label style="margin-bottom:8px">Hex Kodu</label>
              <div style="display:flex;gap:8px;align-items:center">
                <input type="text" id="s-book-bg-hex" value="${settings['book_bg_color']||'#F4ECD8'}"
                  placeholder="#F4ECD8" maxlength="7"
                  style="font-family:monospace;font-size:15px;letter-spacing:2px;max-width:160px" />
                <button class="btn btn-outline btn-sm" id="s-book-bg-apply-hex"><i class="fas fa-eye"></i> Önizle</button>
              </div>
              <div style="margin-top:12px">
                <div style="font-size:11px;color:var(--text3);margin-bottom:8px;text-transform:uppercase;letter-spacing:.5px">Hazır Renkler</div>
                <div style="display:flex;gap:8px;flex-wrap:wrap" id="s-book-bg-presets">
                  ${[['#F4ECD8','Eski Kitap'],['#FFFDF5','Krem'],['#FFF8E7','Sıcak Beyaz'],['#E8F4E8','Yeşilimsi'],['#E8F0F8','Mavi Ton'],['#2c1a0e','Koyu Kahve'],['#1a1a2e','Gece'],['#0f0f0f','Siyah']].map(([c,n])=>`<button class="s-book-bg-preset" data-color="${c}" title="${n}" style="width:28px;height:28px;border-radius:6px;border:2px solid ${(settings['book_bg_color']||'#F4ECD8')===c?'var(--text)':'transparent'};background:${c};cursor:pointer;transition:all 0.15s"></button>`).join('')}
                </div>
              </div>
            </div>
          </div>
          <div style="margin-top:16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <button class="btn btn-primary" id="s-book-bg-save"><i class="fas fa-save"></i> Kaydet</button>
            <button class="btn btn-outline" id="s-book-bg-reset"><i class="fas fa-undo"></i> Varsayılan</button>
            <div id="s-book-bg-msg" class="form-error"></div>
          </div>
        </div>
      </div>
      <div class="card" style="grid-column: 1 / -1">
        <div class="card-header"><span><i class="fas fa-palette" style="color:var(--red2);margin-right:8px"></i>Ana Hat Rengi</span></div>
        <div class="card-body">
          <p style="font-size:13px;color:var(--text2);margin-bottom:16px">Sitenin genel tema rengini buradan ayarlayabilirsiniz. Bu renk butonlar, kenarlıklar ve vurgular gibi tüm ana elemanlara otomatik olarak uygulanır.</p>
          <div style="display:flex;align-items:flex-start;gap:24px;flex-wrap:wrap">
            <div>
              <label style="margin-bottom:8px">Renk Seçici</label>
              <div style="display:flex;align-items:center;gap:12px">
                <input type="color" id="s-color-picker" value="${settings['primary_color']||'#BDA275'}"
                  style="width:64px;height:48px;border-radius:10px;border:2px solid var(--border);padding:4px;cursor:pointer;background:var(--bg4);flex-shrink:0" />
                <div>
                  <div style="font-size:11px;color:var(--text3);margin-bottom:4px">Seçili renk</div>
                  <div id="s-color-preview" style="width:120px;height:36px;border-radius:8px;border:1px solid var(--border);background:${settings['primary_color']||'#BDA275'}"></div>
                </div>
              </div>
            </div>
            <div style="flex:1;min-width:200px">
              <label style="margin-bottom:8px">Hex Kodu</label>
              <div style="display:flex;gap:8px;align-items:center">
                <input type="text" id="s-color-hex" value="${settings['primary_color']||'#BDA275'}"
                  placeholder="#BDA275" maxlength="7"
                  style="font-family:monospace;font-size:15px;letter-spacing:2px;max-width:160px" />
                <button class="btn btn-outline btn-sm" id="s-color-apply-hex" style="flex-shrink:0"><i class="fas fa-eye"></i> Önizle</button>
              </div>
              <div style="margin-top:12px">
                <div style="font-size:11px;color:var(--text3);margin-bottom:8px;text-transform:uppercase;letter-spacing:.5px">Hazır Renkler</div>
                <div style="display:flex;gap:8px;flex-wrap:wrap" id="s-color-presets">
                  ${[['#BDA275','Kahve-Amber'],['#dc2626','Kırmızı'],['#5865F2','Mavi'],['#22c55e','Yeşil'],['#a855f7','Mor'],['#f97316','Turuncu'],['#06b6d4','Cyan'],['#eab308','Altın'],['#ec4899','Pembe'],['#64748b','Gri']].map(([c,n])=>`<button class="s-color-preset" data-color="${c}" title="${n}" style="width:28px;height:28px;border-radius:6px;border:2px solid ${(settings['primary_color']||'#BDA275')===c?'var(--text)':'transparent'};background:${c};cursor:pointer;transition:all 0.15s"></button>`).join('')}
                </div>
              </div>
            </div>
          </div>
          <div style="margin-top:16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <button class="btn btn-primary" id="s-color-save"><i class="fas fa-save"></i> Kaydet ve Uygula</button>
            <button class="btn btn-outline" id="s-color-reset"><i class="fas fa-undo"></i> Varsayılan</button>
            <div id="s-color-msg" class="form-error"></div>
          </div>
        </div>
      </div>
      <div class="card" style="grid-column: 1 / -1">
        <div class="card-header"><span><i class="fas fa-fill-drip" style="color:var(--red2);margin-right:8px"></i>Site Arka Plan Rengi</span></div>
        <div class="card-body">
          <p style="font-size:13px;color:var(--text2);margin-bottom:16px">Koyu görünümü Instagram tarzında siyah zemin ve koyu paneller olarak uygulayın veya önceki #121212 görünümüne dönün.</p>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:16px">
            <button class="btn btn-primary" id="s-bg-instagram"><i class="fab fa-instagram"></i> Instagram koyu görünümü</button>
            <button class="btn btn-outline" id="s-bg-classic"><i class="fas fa-undo"></i> Eski görünümü geri yükle</button>
            <span id="s-bg-preset-status" style="font-size:12px;color:var(--text3)">${settings['dark_theme_style'] === 'instagram' ? 'Instagram koyu görünümü etkin' : 'Eski / özel koyu görünüm etkin'}</span>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <input type="color" id="s-bg-color-picker" value="${settings['background_color']||'#121212'}" style="width:64px;height:48px;border-radius:10px;border:2px solid var(--border);padding:4px;cursor:pointer;background:var(--bg4)" />
            <input type="text" id="s-bg-color-hex" value="${settings['background_color']||'#121212'}" maxlength="7" placeholder="#121212" style="font-family:monospace;font-size:15px;letter-spacing:2px;max-width:160px" />
            <div id="s-bg-color-preview" style="width:120px;height:36px;border-radius:8px;border:1px solid var(--border);background:${settings['background_color']||'#121212'}"></div>
          </div>
          <p style="font-size:12px;color:var(--text3);margin-top:8px">Özel renk seçip kaydettiğinizde klasik/özel görünüm etkinleşir.</p>
          <div style="margin-top:16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <button class="btn btn-primary" id="s-bg-color-save"><i class="fas fa-save"></i> Kaydet ve Uygula</button>
            <button class="btn btn-outline" id="s-bg-color-reset"><i class="fas fa-undo"></i> Rengi #121212 Yap</button>
            <div id="s-bg-color-msg" class="form-error"></div>
          </div>
        </div>
      </div>
    </div>`;

  async function saveSetting(key, value, msgEl, notify = true) {
    try {
      const response = await fetch('/api/admin/settings', { method:'POST', headers:{'Content-Type':'application/json','X-Admin-Token':adminToken}, body:JSON.stringify({key,value}) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || `Ayar kaydedilemedi (HTTP ${response.status})`);
      }
      if (notify) toast('Kaydedildi');
      return true;
    } catch (e) {
      // Eskiden hata hicbir yere yazilmiyordu: anahtar eski haline donuyor,
      // kullanici sebebini goremiyordu. Artik her zaman gorunur.
      const message = e.message || 'Ayar kaydedilemedi';
      console.error(`[ayar] "${key}" kaydedilemedi:`, e);
      if (msgEl) msgEl.textContent = message;
      toast(`"${key}" kaydedilemedi: ${message}`, 'error');
      return false;
    }
  }

  document.getElementById('s-mobile-home-auth')?.addEventListener('change', async event => {
    const toggle = event.currentTarget;
    const enabled = toggle.checked;
    const message = document.getElementById('s-mobile-home-auth-msg');
    toggle.disabled = true;
    message.textContent = '';
    if (!await saveSetting('mobile_home_auth_required', enabled ? '1' : '0', message, false)) {
      toggle.checked = !enabled;
      toggle.disabled = false;
      return;
    }
    message.style.color = 'var(--green)';
    message.textContent = enabled ? 'Telefon ana sayfası girişi zorunlu.' : 'Telefon ana sayfası herkese açık.';
    toggle.disabled = false;
  });

  document.getElementById('s-photo-song-clip-save')?.addEventListener('click', async () => {
    const input = document.getElementById('s-photo-song-clip');
    const msg = document.getElementById('s-photo-song-clip-msg');
    const seconds = Number(input?.value);
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 300) {
      msg.style.color = 'var(--red2)';
      msg.textContent = '1-300 arasında tam sayı girin.';
      return;
    }
    await saveSetting('photo_song_clip_seconds', String(seconds), msg);
    msg.style.color = 'var(--green)';
    msg.textContent = `✓ Fotoğraf müziği ${seconds} saniye olarak kaydedildi.`;
  });
  document.getElementById('s-music-page-tagline-save')?.addEventListener('click', async () => {
    const input = document.getElementById('s-music-page-tagline');
    const msg = document.getElementById('s-music-page-tagline-msg');
    msg.style.color = '';
    msg.textContent = '';
    if (!await saveSetting('music_page_tagline', input.value.trim(), msg)) return;
    msg.style.color = 'var(--green)';
    msg.textContent = '✓ Müzik sayfası alt yazısı kaydedildi.';
  });

  document.getElementById('s-dm-default-theme-save')?.addEventListener('click', async () => {
    const select = document.getElementById('s-dm-default-theme');
    const msg = document.getElementById('s-dm-default-theme-msg');
    msg.style.color = '';
    msg.textContent = '';
    if (!await saveSetting('dm_default_theme_key', select.value, msg)) return;
    msg.style.color = 'var(--green)';
    msg.textContent = '✓ Varsayılan mesaj teması kaydedildi.';
  });

  document.getElementById('s-book-reader-font-save')?.addEventListener('click', async () => {
    const select = document.getElementById('s-book-reader-font');
    const msg = document.getElementById('s-book-reader-font-msg');
    if (!await saveSetting('book_reader_font', select.value, msg)) return;
    msg.style.color = 'var(--green)';
    msg.textContent = '✓ Kitap yazı tipi kaydedildi.';
  });

  document.getElementById('s-light-theme-save')?.addEventListener('click', async () => {
    const msg = document.getElementById('s-light-theme-msg');
    await saveSetting('device_theme_enabled', document.getElementById('s-device-theme').checked ? '1' : '0', msg);
    await saveSetting('theme_picker_enabled', document.getElementById('s-theme-picker').checked ? '1' : '0', msg);
    // Acik tema renkleri sabit: light_primary_color / light_background_color artik kaydedilmiyor.
    msg.style.color = 'var(--green)'; msg.textContent = 'Tema ayarları kaydedildi';
  });

  document.getElementById('s-route-save')?.addEventListener('click', async () => {
    const msg = document.getElementById('s-route-msg');
    const routes = document.getElementById('s-protected-routes').value.split('\n').map(route => route.trim()).filter(route => route.startsWith('/')).filter((route, index, all) => all.indexOf(route) === index);
    const redirect = document.getElementById('s-route-redirect').value.trim() || '/';
    await saveSetting('route_protection_enabled', document.getElementById('s-route-protection').checked ? '1' : '0', msg);
    await saveSetting('protected_routes', JSON.stringify(routes), msg);
    await saveSetting('route_redirect', redirect, msg);
    msg.style.color = 'var(--green)'; msg.textContent = 'Route koruma ayarları kaydedildi';
  });

  const profileTabOptions = [
    ['forums', 'Forumlar', 'fas fa-comments'], ['books', 'Kitaplar', 'fas fa-book'],
    ['photos', 'Medya', 'fas fa-images'], ['groups', 'Gruplar', 'fas fa-users'],
    ['reals', 'Reals', 'fas fa-circle-play'], ['videos', 'Videolar', 'fas fa-video'], ['saved', 'Kaydedilenler', 'fas fa-bookmark'], ['songs', 'Müzikler', 'fas fa-music']
  ];
  const profileTabsOrder = document.getElementById('profile-tabs-order');
  if (profileTabsOrder) {
    let configured = [];
    try { configured = JSON.parse(settings.profile_tabs || '[]'); } catch {}
    const order = [...configured, ...profileTabOptions.map(([id]) => id).filter(id => !configured.includes(id))];
    profileTabsOrder.innerHTML = order.map(id => {
      const item = profileTabOptions.find(option => option[0] === id);
      return item ? `<div class="profile-tab-order-row" data-id="${item[0]}"><span><i class="${item[2]}"></i>${item[1]}</span><span><button type="button" class="btn btn-ghost btn-xs profile-tab-up" title="Yukarı taşı"><i class="fas fa-chevron-up"></i></button><button type="button" class="btn btn-ghost btn-xs profile-tab-down" title="Aşağı taşı"><i class="fas fa-chevron-down"></i></button></span></div>` : '';
    }).join('');
    profileTabsOrder.addEventListener('click', event => {
      const row = event.target.closest('.profile-tab-order-row');
      if (!row) return;
      if (event.target.closest('.profile-tab-up') && row.previousElementSibling) profileTabsOrder.insertBefore(row, row.previousElementSibling);
      if (event.target.closest('.profile-tab-down') && row.nextElementSibling) profileTabsOrder.insertBefore(row.nextElementSibling, row);
    });
    document.getElementById('profile-tabs-save')?.addEventListener('click', async () => {
      const selected = Array.from(profileTabsOrder.children).map(row => row.dataset.id);
      await saveSetting('profile_tabs', JSON.stringify(selected), document.getElementById('profile-tabs-msg'));
      const msg = document.getElementById('profile-tabs-msg');
      msg.style.color = 'var(--green)'; msg.textContent = '✓ Sekme sırası kaydedildi';
    });
  }

  document.getElementById('s-general-save').addEventListener('click', async () => {
    const msg = document.getElementById('s-general-msg');
    await saveSetting('site_name', document.getElementById('s-sitename').value.trim(), msg);
    await saveSetting('site_description', document.getElementById('s-desc').value.trim(), msg);
  });
  const defaultAvatarUrlInput = document.getElementById('s-default-avatar-url');
  const defaultAvatarPreview = document.getElementById('s-default-avatar-preview');
  const defaultAvatarMsg = document.getElementById('s-default-avatar-msg');
  const defaultAvatarSize = document.getElementById('s-default-avatar-size');
  const defaultAvatarSizeValue = document.getElementById('s-default-avatar-size-value');
  defaultAvatarSize?.addEventListener('input', () => {
    const size = Math.min(200, Math.max(50, Number(defaultAvatarSize.value) || 100));
    defaultAvatarSizeValue.textContent = `${size}%`;
    defaultAvatarPreview.style.setProperty('--default-avatar-preview-scale', String(size / 100));
    const image = defaultAvatarPreview.querySelector('img');
    if (image) image.style.transform = 'scale(var(--default-avatar-preview-scale))';
  });
  defaultAvatarUrlInput?.addEventListener('input', () => {
    const url = defaultAvatarUrlInput.value.trim();
    defaultAvatarPreview.innerHTML = url
      ? `<img src="${escHtml(url)}" alt="Varsayılan profilsiz görseli" style="width:100%;height:100%;object-fit:cover;transform:scale(var(--default-avatar-preview-scale))" onerror="this.parentElement.innerHTML='<i class=&quot;fas fa-triangle-exclamation&quot;></i>'" />`
      : '<i class="fas fa-user"></i>';
  });
  document.getElementById('s-default-avatar-save')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    defaultAvatarMsg.textContent = '';
    try {
      let url = defaultAvatarUrlInput.value.trim();
      const file = document.getElementById('s-default-avatar-file').files?.[0];
      if (file) {
        const form = new FormData();
        form.append('image', file);
        const response = await fetch('/api/admin/upload-default-avatar', {
          method: 'POST',
          headers: { 'X-Admin-Token': adminToken },
          body: form
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Görsel yüklenemedi.');
        url = result.url;
        defaultAvatarUrlInput.value = url;
      }
      if (!await saveSetting('default_avatar_url', url, defaultAvatarMsg, false)) return;
      if (!await saveSetting('default_avatar_size', String(defaultAvatarSize.value), defaultAvatarMsg, false)) return;
      defaultAvatarMsg.style.color = 'var(--green)';
      defaultAvatarMsg.textContent = '✓ Varsayılan profilsiz görseli kaydedildi.';
      document.getElementById('s-default-avatar-file').value = '';
      toast('Varsayılan profilsiz görseli kaydedildi.');
    } catch (error) {
      defaultAvatarMsg.style.color = 'var(--red2)';
      defaultAvatarMsg.textContent = error.message || 'Görsel kaydedilemedi.';
    } finally {
      button.disabled = false;
    }
  });
  document.getElementById('s-default-avatar-clear')?.addEventListener('click', async () => {
    if (!await saveSetting('default_avatar_url', '', defaultAvatarMsg, false)) return;
    defaultAvatarUrlInput.value = '';
    document.getElementById('s-default-avatar-file').value = '';
    defaultAvatarPreview.innerHTML = '<i class="fas fa-user"></i>';
    defaultAvatarMsg.style.color = 'var(--green)';
    defaultAvatarMsg.textContent = 'Varsayılan görsel kaldırıldı.';
  });
  document.getElementById('s-level-system-save')?.addEventListener('click', async () => {
    const checkbox = document.getElementById('s-level-system');
    const msg = document.getElementById('s-level-system-msg');
    if (!await saveSetting('level_system_enabled', checkbox.checked ? '1' : '0', msg)) return;
    const status = checkbox.closest('.card')?.querySelector('.adm-setting-status');
    if (status) {
      status.textContent = checkbox.checked ? 'AÇIK' : 'KAPALI';
      status.classList.toggle('is-on', checkbox.checked);
    }
    msg.style.color = 'var(--green)'; msg.textContent = '✓ Seviye sistemi ayarı kaydedildi.';
  });
  document.getElementById('s-badge-system-save')?.addEventListener('click', async () => {
    const checkbox = document.getElementById('s-badge-system');
    const msg = document.getElementById('s-badge-system-msg');
    if (!await saveSetting('badge_system_enabled', checkbox.checked ? '1' : '0', msg)) return;
    const status = checkbox.closest('.card')?.querySelector('.adm-setting-status');
    if (status) {
      status.textContent = checkbox.checked ? 'AÇIK' : 'KAPALI';
      status.classList.toggle('is-on', checkbox.checked);
    }
    msg.style.color = 'var(--green)'; msg.textContent = '✓ Rozet sistemi ayarı kaydedildi.';
  });
  document.getElementById('s-beta-mode-save')?.addEventListener('click', async () => {
    const checkbox = document.getElementById('s-beta-mode');
    const msg = document.getElementById('s-beta-mode-msg');
    if (!await saveSetting('beta_mode_enabled', checkbox.checked ? '1' : '0', msg)) return;
    const status = checkbox.closest('.card')?.querySelector('.adm-setting-status');
    if (status) {
      status.textContent = checkbox.checked ? 'AÇIK' : 'KAPALI';
      status.classList.toggle('is-on', checkbox.checked);
    }
    msg.style.color = 'var(--green)'; msg.textContent = '✓ Beta sürümü ayarı kaydedildi.';
  });
  const saveNotificationSound = async (key, fileInputId, urlInputId, endpoint, msgId, label) => {
    const msg = document.getElementById(msgId);
    try {
      const file = document.getElementById(fileInputId)?.files[0];
      let url = document.getElementById(urlInputId)?.value.trim() || '';
      if (file) {
        const form = new FormData(); form.append('sound', file);
        const response = await fetch(endpoint, { method:'POST', headers:{'X-Admin-Token':adminToken}, body:form });
        const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Dosya yüklenemedi'); url = result.url;
      }
      await saveSetting(key, url, msg);
      msg.style.color = 'var(--green)'; msg.textContent = label;
    } catch (error) { msg.textContent = error.message; }
  };

  document.getElementById('s-message-sound-save')?.addEventListener('click', async () => {
    await saveNotificationSound('message_notification_sound_url', 's-message-sound-file', 's-message-sound-url', '/api/admin/upload-message-sound', 's-message-sound-msg', 'Mesaj bildirimi sesi kaydedildi');
  });
  document.getElementById('s-mention-sound-save')?.addEventListener('click', async () => {
    await saveNotificationSound('mention_notification_sound_url', 's-mention-sound-file', 's-mention-sound-url', '/api/admin/upload-mention-sound', 's-mention-sound-msg', 'Etiket bildirimi sesi kaydedildi');
  });
  document.getElementById('s-voice-join-sound-save')?.addEventListener('click', async () => {
    await saveNotificationSound('voice_join_sound_url', 's-voice-join-sound-file', 's-voice-join-sound-url', '/api/admin/upload-voice-join-sound', 's-voice-join-sound-msg', 'Giriş sesi kaydedildi');
  });
  document.getElementById('s-voice-leave-sound-save')?.addEventListener('click', async () => {
    await saveNotificationSound('voice_leave_sound_url', 's-voice-leave-sound-file', 's-voice-leave-sound-url', '/api/admin/upload-voice-leave-sound', 's-voice-leave-sound-msg', 'Çıkış sesi kaydedildi');
  });
  document.getElementById('s-pw-save').addEventListener('click', async () => {
    const msg = document.getElementById('s-pw-msg');
    const adminUsername = document.getElementById('s-admin-username').value.trim();
    if (!adminUsername) { msg.textContent='Ana admin kullanıcı adı boş olamaz'; return; }
    const pw = document.getElementById('s-newpw').value, pw2 = document.getElementById('s-newpw2').value;
    if (!pw) { msg.textContent='Şifre boş olamaz'; return; }
    if (pw !== pw2) { msg.textContent='Şifreler eşleşmiyor'; return; }
    if (pw.length < 12) { msg.textContent='Admin şifresi en az 12 karakter olmalı'; return; }
    await saveSetting('admin_password', pw, msg);
    await saveSetting('admin_username', adminUsername, msg);
    msg.style.color='var(--green)'; msg.textContent='Şifre güncellendi';
  });
  document.getElementById('s-first-visit-auth-save')?.addEventListener('click', async () => {
    const msg = document.getElementById('s-first-visit-auth-msg');
    const enabled = document.getElementById('s-first-visit-auth').checked;
    const saved = await saveSetting('first_visit_auth', enabled ? '1' : '0', msg);
    if (!saved) return;
    const status = document.querySelector('#s-first-visit-auth')?.closest('.card')?.querySelector('.adm-setting-status');
    if (status) {
      status.textContent = enabled ? 'AÇIK' : 'KAPALI';
      status.classList.toggle('is-on', enabled);
    }
    msg.style.color = 'var(--green)';
    msg.textContent = '✓ Ayar kaydedildi';
  });
  document.getElementById('s-content-count-combined-save')?.addEventListener('click', async () => {
    const msg = document.getElementById('s-content-count-combined-msg');
    try {
      const enabled = document.getElementById('s-content-count-combined').checked;
      const response = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Token': adminToken },
        body: JSON.stringify({ key: 'content_count_combined', value: enabled ? '1' : '0' })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Ayar kaydedilemedi');
      const status = document.querySelector('#s-content-count-combined')?.closest('.card')?.querySelector('.adm-setting-status');
      if (status) {
        status.textContent = enabled ? 'AÇIK' : 'KAPALI';
        status.classList.toggle('is-on', enabled);
      }
      toast('Kaydedildi');
      msg.style.color = 'var(--green)';
      msg.textContent = '✓ Profil içerik sayısı ayarı kaydedildi';
    } catch (error) { msg.textContent = error.message || 'Ayar kaydedilemedi'; }
  });
  document.getElementById('s-footer-save').addEventListener('click', async () => {
    const msg = document.getElementById('s-footer-msg');
    await saveSetting('footer_copyright_text', document.getElementById('s-footer').value.trim() || '© 2026 İsmail D. Tüm hakları saklıdır.', msg);
  });
  document.getElementById('s-kvkk-save').addEventListener('click', async () => {
    await saveSetting('kvkk_text', document.getElementById('s-kvkk').value.trim(), document.getElementById('s-kvkk-msg'));

  document.getElementById('s-block-new-save')?.addEventListener('click', async () => {
    const val = document.getElementById('s-block-new-accounts').checked ? '1' : '0';
    const msg = document.getElementById('s-block-new-msg');
    await saveSetting('block_new_accounts', val, msg);
    msg.style.color = 'var(--accent-green)';
    msg.textContent = 'Kaydedildi';
    setTimeout(() => { msg.textContent = ''; }, 2000);
  });
  });
  document.getElementById('s-music-own-save').addEventListener('click', async () => {
    await saveSetting('music_own_rules', document.getElementById('s-music-own').value.trim(), document.getElementById('s-music-msg'));
  });
  document.getElementById('s-other-toggle-save').addEventListener('click', async () => {
    await saveSetting('other_songs_enabled', document.getElementById('s-other-songs-enabled').checked ? '1' : '0', document.getElementById('s-music-msg'));
  });
  document.getElementById('s-music-other-save').addEventListener('click', async () => {
    await saveSetting('music_other_rules', document.getElementById('s-music-other').value.trim(), document.getElementById('s-music-msg'));
  });
  document.getElementById('s-video-save').addEventListener('click', async () => {
    const msg = document.getElementById('s-video-msg');
    try {
      await adminApi('/video-settings', { method:'POST', body: JSON.stringify({
        uploadSuccessText: document.getElementById('s-video-success-text').value.trim(),
        uploadSuccessDuration: document.getElementById('s-video-success-duration').value.trim(),
        defaultDescription: document.getElementById('s-video-default-desc').value.trim(),
        emptyDescriptionText: document.getElementById('s-video-empty-desc').value.trim()
      }) });
      toast('Video ayarları kaydedildi');
      msg.style.color='var(--green)'; msg.textContent='✓ Kaydedildi';
    } catch (e) { msg.textContent=e.message; }
  });

  // Acik tema ana anahtari
  document.getElementById('s-cigstudio-logo')?.addEventListener('input', event => {
    const preview = document.getElementById('s-cigstudio-preview');
    if (!preview) return;
    const url = event.target.value.trim();
    preview.innerHTML = url
      ? `<img src="${escHtml(url)}" alt="" style="width:100%;height:100%;object-fit:contain">`
      : '<i class="fas fa-clapperboard"></i>';
  });
  document.getElementById('s-cigstudio-save')?.addEventListener('click', async () => {
    const message = document.getElementById('s-cigstudio-msg');
    try {
      await saveSetting('cigstudio_enabled', document.getElementById('s-cigstudio-enabled').checked ? '1' : '0');
      await saveSetting('cigstudio_logo_url', document.getElementById('s-cigstudio-logo').value.trim());
      if (message) { message.style.color = 'var(--green)'; message.textContent = 'CigStudio ayarları kaydedildi.'; }
      toast('CigStudio ayarları kaydedildi');
    } catch (error) {
      if (message) { message.style.color = ''; message.textContent = error.message; }
    }
  });

  document.getElementById('s-light-theme-enabled-save')?.addEventListener('click', async () => {
    const msg = document.getElementById('s-light-theme-enabled-msg');
    msg.textContent = '';
    const on = document.getElementById('s-light-theme-enabled').checked;
    if (!await saveSetting('light_theme_enabled', on ? '1' : '0', msg, false)) return;
    toast(on ? 'Açık tema kullanıcılara açıldı' : 'Açık tema tamamen kapatıldı');
    msg.style.color = 'var(--green)';
    msg.textContent = on ? '✓ Açık tema açık' : '✓ Açık tema kapalı (sitede hiç yüklenmiyor)';
  });

  // Sesli arama ayarlari
  document.getElementById('s-call-save')?.addEventListener('click', async () => {
    const msg = document.getElementById('s-call-msg');
    msg.textContent = '';
    const value = document.getElementById('s-call-voice-fx').value;
    if (!await saveSetting('call_voice_effects_scope', value, msg, false)) return;
    const labels = { founder: 'yalnızca Kurucu', everyone: 'herkes', off: 'hiç kimse' };
    toast(`Ses efekti artık ${labels[value] || value} için açık`);
    msg.style.color = 'var(--green)';
    msg.textContent = '✓ Sesli arama ayarı kaydedildi';
  });

  // Reals reminder save
  document.getElementById('s-reals-save')?.addEventListener('click', async () => {
    const msg = document.getElementById('s-reals-msg');
    msg.textContent = '';
    if (!await saveSetting('reals_maintenance_message', document.getElementById('s-reals-maintenance-message').value.trim(), msg, false)) return;
    if (!await saveSetting('reals_reminder', document.getElementById('s-reals-reminder').value.trim(), msg, false)) return;
    if (!await saveSetting('reals_info_enabled', document.getElementById('s-reals-info-enabled').checked ? '1' : '0', msg, false)) return;
    if (!await saveSetting('reals_maintenance_enabled', document.getElementById('s-reals-maintenance-enabled').checked ? '1' : '0', msg, false)) return;
    if (!await saveSetting('reals_in_media_enabled', document.getElementById('s-reals-in-media-enabled').checked ? '1' : '0', msg, false)) return;
    if (!await saveSetting('reals_fully_disabled', document.getElementById('s-reals-fully-disabled').checked ? '1' : '0', msg, false)) return;
    if (!await saveSetting('reals_disabled_message', document.getElementById('s-reals-disabled-message').value.trim(), msg, false)) return;
    if (!await saveSetting('reals_replacement_page', document.getElementById('s-reals-replacement-page').value, msg, false)) return;
    toast('Reals ayarları kaydedildi');
    msg.style.color='var(--green)'; msg.textContent='✓ Reals ayarları kaydedildi';
  });

  // ===== TEMA RENGİ =====
  const colorPicker = document.getElementById('s-color-picker');
  const colorHex = document.getElementById('s-color-hex');
  const colorPreview = document.getElementById('s-color-preview');
  const colorMsg = document.getElementById('s-color-msg');

  function syncColorUI(hex) {
    if (colorPicker) colorPicker.value = hex;
    if (colorHex) colorHex.value = hex;
    if (colorPreview) colorPreview.style.background = hex;
    document.querySelectorAll('.s-color-preset').forEach(btn => {
      btn.style.border = btn.dataset.color === hex ? '2px solid var(--text)' : '2px solid transparent';
    });
    applyThemeColor(hex);
  }

  if (colorPicker) {
    colorPicker.addEventListener('input', () => syncColorUI(colorPicker.value));
  }

  document.getElementById('s-color-apply-hex')?.addEventListener('click', () => {
    let hex = colorHex.value.trim();
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
      syncColorUI(hex);
    } else {
      colorMsg.textContent = 'Geçerli bir hex kodu girin (örn: #BDA275)';
    }
  });

  colorHex?.addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('s-color-apply-hex')?.click();
  });

  document.querySelectorAll('.s-color-preset').forEach(btn => {
    btn.addEventListener('click', () => syncColorUI(btn.dataset.color));
  });

  document.getElementById('s-color-save')?.addEventListener('click', async () => {
    colorMsg.textContent = '';
    const hex = colorHex ? colorHex.value.trim() : colorPicker.value;
    const finalHex = hex.startsWith('#') ? hex : '#' + hex;
    if (!/^#[0-9A-Fa-f]{6}$/.test(finalHex)) {
      colorMsg.style.color='var(--red2)'; colorMsg.textContent='Geçersiz renk kodu';
      return;
    }
    try {
      const response = await fetch('/api/admin/settings', {
        method:'POST',
        headers:{'Content-Type':'application/json','X-Admin-Token':adminToken},
        body:JSON.stringify({key:'primary_color', value:finalHex})
      });
      if (!response.ok) throw new Error('Tema rengi kaydedilemedi.');
      applyThemeColor(finalHex);
      syncColorUI(finalHex);
      toast('Tema rengi kaydedildi!');
      colorMsg.style.color='var(--green)'; colorMsg.textContent='✓ Kaydedildi';
    } catch(e) { colorMsg.style.color='var(--red2)'; colorMsg.textContent=e.message; }
  });

  document.getElementById('s-color-reset')?.addEventListener('click', async () => {
    const defaultColor = '#BDA275';
    try {
      const response = await fetch('/api/admin/settings', {
        method:'POST',
        headers:{'Content-Type':'application/json','X-Admin-Token':adminToken},
        body:JSON.stringify({key:'primary_color', value:defaultColor})
      });
      if (!response.ok) throw new Error('Varsayılan tema rengi kaydedilemedi.');
      syncColorUI(defaultColor);
      toast('Varsayılan renge döndürüldü');
      colorMsg.style.color='var(--green)'; colorMsg.textContent='✓ Sıfırlandı';
    } catch(e) { colorMsg.style.color='var(--red2)'; colorMsg.textContent=e.message; }
  });

  const bgPicker = document.getElementById('s-bg-color-picker');
  const bgHex = document.getElementById('s-bg-color-hex');
  const bgPreview = document.getElementById('s-bg-color-preview');
  const bgMsg = document.getElementById('s-bg-color-msg');
  const bgPresetStatus = document.getElementById('s-bg-preset-status');
  const syncBackgroundUI = hex => {
    if (bgPicker) bgPicker.value = hex;
    if (bgHex) bgHex.value = hex;
    if (bgPreview) bgPreview.style.background = hex;
    document.documentElement.style.setProperty('--bg-primary', hex);
  };
  const applyBackgroundPreset = async (style, hex) => {
    bgMsg.textContent = '';
    if (!await saveSetting('background_color', hex, bgMsg)) return;
    if (!await saveSetting('dark_theme_style', style, bgMsg)) return;
    syncBackgroundUI(hex);
    window.CigCigTheme?.configure({ background_color: hex, dark_theme_style: style });
    if (bgPresetStatus) bgPresetStatus.textContent = style === 'instagram' ? 'Instagram koyu görünümü etkin' : 'Eski #121212 görünümü etkin';
    bgMsg.style.color = 'var(--green)';
    bgMsg.textContent = '✓ Görünüm kaydedildi ve uygulandı';
  };
  document.getElementById('s-bg-instagram')?.addEventListener('click', () => applyBackgroundPreset('instagram', '#000000'));
  document.getElementById('s-bg-classic')?.addEventListener('click', () => applyBackgroundPreset('classic', '#121212'));
  bgPicker?.addEventListener('input', () => syncBackgroundUI(bgPicker.value));
  bgHex?.addEventListener('input', () => { if (/^#[0-9A-Fa-f]{6}$/.test(bgHex.value.trim())) syncBackgroundUI(bgHex.value.trim()); });
  document.getElementById('s-bg-color-save')?.addEventListener('click', async () => {
    const hex = (bgHex?.value || '').trim();
    if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) { bgMsg.textContent = 'Geçerli bir hex kodu girin.'; return; }
    if (!await saveSetting('background_color', hex, bgMsg)) return;
    if (!await saveSetting('dark_theme_style', 'classic', bgMsg)) return;
    syncBackgroundUI(hex);
    window.CigCigTheme?.configure({ background_color: hex, dark_theme_style: 'classic' });
    if (bgPresetStatus) bgPresetStatus.textContent = 'Özel koyu görünüm etkin';
    bgMsg.style.color = 'var(--green)'; bgMsg.textContent = '✓ Kaydedildi';
  });
  document.getElementById('s-bg-color-reset')?.addEventListener('click', async () => {
    await applyBackgroundPreset('classic', '#121212');
  });

  // ===== KİTAP ARKA PLAN RENGİ =====
  const bookBgPicker = document.getElementById('s-book-bg-picker');
  const bookBgHex    = document.getElementById('s-book-bg-hex');
  const bookBgPreview = document.getElementById('s-book-bg-preview');
  const bookBgMsg    = document.getElementById('s-book-bg-msg');

  function syncBookBgUI(hex) {
    if (bookBgPicker)  bookBgPicker.value = hex;
    if (bookBgHex)     bookBgHex.value    = hex;
    if (bookBgPreview) bookBgPreview.style.background = hex;
    document.querySelectorAll('.s-book-bg-preset').forEach(btn => {
      btn.style.border = btn.dataset.color === hex ? '2px solid var(--text)' : '2px solid transparent';
    });
  }

  bookBgPicker?.addEventListener('input', () => syncBookBgUI(bookBgPicker.value));

  document.getElementById('s-book-bg-apply-hex')?.addEventListener('click', () => {
    let hex = bookBgHex.value.trim();
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (/^#[0-9A-Fa-f]{6}$/.test(hex)) syncBookBgUI(hex);
    else { bookBgMsg.style.color='var(--red2)'; bookBgMsg.textContent='Geçerli bir hex kodu girin (örn: #F4ECD8)'; }
  });

  bookBgHex?.addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('s-book-bg-apply-hex')?.click();
  });

  document.querySelectorAll('.s-book-bg-preset').forEach(btn => {
    btn.addEventListener('click', () => syncBookBgUI(btn.dataset.color));
  });

  document.getElementById('s-book-bg-save')?.addEventListener('click', async () => {
    bookBgMsg.textContent = '';
    let hex = (bookBgHex ? bookBgHex.value.trim() : bookBgPicker.value);
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
      bookBgMsg.style.color='var(--red2)'; bookBgMsg.textContent='Geçersiz renk kodu'; return;
    }
    try {
      await fetch('/api/admin/settings', {
        method:'POST',
        headers:{'Content-Type':'application/json','X-Admin-Token':adminToken},
        body:JSON.stringify({key:'book_bg_color', value:hex})
      });
      syncBookBgUI(hex);
      toast('Kitap arka plan rengi kaydedildi!');
      bookBgMsg.style.color='var(--green)'; bookBgMsg.textContent='✓ Kaydedildi';
    } catch(e) { bookBgMsg.style.color='var(--red2)'; bookBgMsg.textContent=e.message; }
  });

  document.getElementById('s-book-bg-reset')?.addEventListener('click', async () => {
    const def = '#F4ECD8';
    syncBookBgUI(def);
    try {
      await fetch('/api/admin/settings', {
        method:'POST',
        headers:{'Content-Type':'application/json','X-Admin-Token':adminToken},
        body:JSON.stringify({key:'book_bg_color', value:def})
      });
      toast('Kitap arka plan varsayılana döndürüldü');
      bookBgMsg.style.color='var(--green)'; bookBgMsg.textContent='✓ Sıfırlandı';
    } catch(e) { bookBgMsg.style.color='var(--red2)'; bookBgMsg.textContent=e.message; }
  });
}




// ===================================================================
// MAĞAZA (STORE) ADMIN SECTIONS - admin.js'ye eklenecek
// loadSection() map'ine şunları ekle:
//   'shop': renderShop,
//   'shop-orders': renderShopOrders,
//   'shop-settings': renderShopSettings,
// ===================================================================

// ===== MAĞAZA ÜRÜN YÖNETİMİ =====
async function renderShop(main) {
  main.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
  let products = [];
  try { products = await adminApi('/shop/products'); } catch(e) {
    main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-store"></i></div> Mağaza</div></div><div class="card"><div class="card-body" style="color:var(--red2);padding:20px"><i class="fas fa-exclamation-circle"></i> ${escHtml(e.message)}</div></div>`;
    return;
  }

  main.innerHTML = `
  <div class="adm-section-header" style="align-items:center">
    <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-store"></i></div> Mağaza Ürünleri <span style="font-size:13px;font-weight:400;color:var(--text2)">(${products.length})</span></div>
    <button class="btn btn-primary" id="shop-add-btn"><i class="fas fa-plus"></i> Yeni Ürün</button>
  </div>
  <div id="shop-products-list">
    ${products.length === 0 ? `<div class="card"><div class="card-body" style="padding:40px;text-align:center;color:var(--text2)"><i class="fas fa-store-alt-slash" style="font-size:40px;opacity:.3;display:block;margin-bottom:12px"></i>Henüz ürün yok.</div></div>` : ''}
  </div>`;

  function renderProductList(list) {
    const container = document.getElementById('shop-products-list');
    if (!container) return;
    if (!list.length) {
      container.innerHTML = `<div class="card"><div class="card-body" style="padding:40px;text-align:center;color:var(--text2)"><i class="fas fa-store-alt-slash" style="font-size:40px;opacity:.3;display:block;margin-bottom:12px"></i>Henüz ürün yok.</div></div>`;
      return;
    }
    const typeColors = { vip: '#fbbf24', plus: '#818cf8', admin: '#22c55e' };
    const typeIcons  = { vip: 'fas fa-gem', plus: 'fas fa-plus-circle', admin: 'fas fa-shield-alt' };
    container.innerHTML = `<div class="card"><div class="card-body" style="padding:0">
      <table class="admin-table">
        <thead><tr>
          <th>Ürün</th><th>Tür</th><th>Fiyat</th><th>Orijinal</th><th>Süre</th><th>Durum</th><th>Sıra</th><th>İşlem</th>
        </tr></thead>
        <tbody>
          ${list.map(p => {
            const color = typeColors[p.type] || '#aaa';
            const icon  = typeIcons[p.type]  || 'fas fa-box';
            const hasSale = p.original_price && parseFloat(p.original_price) > parseFloat(p.price);
            const discountPct = hasSale ? Math.round((1 - parseFloat(p.price)/parseFloat(p.original_price)) * 100) : 0;
            return `<tr>
              <td>
                <div style="display:flex;align-items:center;gap:10px">
                  <div style="width:32px;height:32px;border-radius:8px;background:${color}22;color:${color};display:flex;align-items:center;justify-content:center"><i class="${escHtml(p.badge_icon||icon)}"></i></div>
                  <div>
                    <div style="font-weight:600;font-size:13px">${escHtml(p.name)}</div>
                    ${p.description ? `<div style="font-size:11px;color:var(--text2)">${escHtml(p.description.substring(0,50))}${p.description.length>50?'...':''}</div>` : ''}
                  </div>
                </div>
              </td>
              <td><span style="color:${color};font-weight:600;text-transform:uppercase;font-size:12px">${escHtml(p.type)}</span></td>
              <td>
                <span style="font-weight:700;font-size:15px">${parseFloat(p.price).toFixed(2)} ₺</span>
                ${hasSale ? `<span style="margin-left:4px;background:#ef444422;color:#ef4444;font-size:10px;font-weight:700;padding:1px 6px;border-radius:20px">-%${discountPct}</span>` : ''}
              </td>
              <td>${p.original_price ? `<span style="text-decoration:line-through;color:var(--text2);font-size:13px">${parseFloat(p.original_price).toFixed(2)} ₺</span>` : '-'}</td>
              <td>${p.duration_days} gün</td>
              <td>
                <span class="toggle-visible" data-id="${p.id}" data-visible="${p.visible}" style="cursor:pointer;padding:3px 10px;border-radius:20px;font-size:11px;font-weight:600;${p.visible?'background:#22c55e18;color:#22c55e;border:1px solid #22c55e33':'background:#ef444418;color:#ef4444;border:1px solid #ef444433'}">
                  ${p.visible ? '<i class="fas fa-eye"></i> Görünür' : '<i class="fas fa-eye-slash"></i> Gizli'}
                </span>
              </td>
              <td>${p.sort_order}</td>
              <td>
                <div style="display:flex;gap:6px">
                  <button class="btn btn-outline btn-sm shop-edit-btn" data-id="${p.id}"><i class="fas fa-edit"></i></button>
                  <button class="btn btn-sm shop-del-btn" data-id="${p.id}" style="background:#ef444420;color:#ef4444;border:1px solid #ef444430"><i class="fas fa-trash"></i></button>
                </div>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div></div>`;

    // Toggle görünürlük
    container.querySelectorAll('.toggle-visible').forEach(el => {
      el.addEventListener('click', async () => {
        const id = el.dataset.id;
        const newVisible = el.dataset.visible === '1' ? 0 : 1;
        try {
          const updated = await adminApi('/shop/products/' + id, { method: 'PUT', body: JSON.stringify({ visible: newVisible }) });
          const idx = products.findIndex(p => String(p.id) === String(id));
          if (idx !== -1) products[idx] = updated;
          renderProductList(products);
          toast(newVisible ? 'Ürün görünür yapıldı' : 'Ürün gizlendi');
        } catch(e) { toast(e.message, 'error'); }
      });
    });

    // Düzenle
    container.querySelectorAll('.shop-edit-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = products.find(x => String(x.id) === String(btn.dataset.id));
        if (!p) return;
        showProductModal(p, async (data) => {
          try {
            const updated = await adminApi('/shop/products/' + p.id, { method: 'PUT', body: JSON.stringify(data) });
            const idx = products.findIndex(x => x.id === p.id);
            if (idx !== -1) products[idx] = updated;
            renderProductList(products);
            hideModal();
            toast('Ürün güncellendi');
          } catch(e) { toast(e.message, 'error'); }
        });
      });
    });

    // Sil
    container.querySelectorAll('.shop-del-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!await CigCigDialogs.confirm('Bu ürün silinsin mi?')) return;
        try {
          await adminApi('/shop/products/' + btn.dataset.id, { method: 'DELETE' });
          const idx = products.findIndex(p => String(p.id) === String(btn.dataset.id));
          if (idx !== -1) products.splice(idx, 1);
          renderProductList(products);
          toast('Ürün silindi');
        } catch(e) { toast(e.message, 'error'); }
      });
    });
  }

  function showProductModal(existing, onSave) {
    const features = existing ? (() => {
      try {
        const parsed = Array.isArray(existing.features) ? existing.features : JSON.parse(existing.features || '[]');
        return Array.isArray(parsed) ? parsed.map(feature => typeof feature === 'string'
          ? { text: feature, icon: 'fas fa-check-circle' }
          : { text: feature?.text || '', icon: feature?.icon || 'fas fa-check-circle' }) : [];
      } catch { return []; }
    })() : [];
    showModal(existing ? 'Ürün Düzenle' : 'Yeni Ürün Ekle', `
      <style>
        .shop-form-group { margin-bottom:14px; }
        .shop-form-group label { display:block;font-size:11px;font-weight:600;color:var(--text2);margin-bottom:5px;text-transform:uppercase;letter-spacing:.5px }
        .shop-feat-row { display:grid;grid-template-columns:minmax(0,1fr) minmax(110px,150px) auto;gap:6px;margin-bottom:6px }
        .shop-feat-row input { min-width:0 }
        @media (max-width:560px) { .shop-feat-row { grid-template-columns:minmax(0,1fr) auto } .shop-feat-icon { grid-column:1 } }
      </style>
      <div class="shop-form-group">
        <label>Ürün Adı *</label>
        <input id="sp-name" type="text" value="${escHtml(existing?.name||'')}">
      </div>
      <div class="shop-form-group">
        <label>Açıklama</label>
        <textarea id="sp-desc" rows="2">${escHtml(existing?.description||'')}</textarea>
      </div>
      <div class="shop-form-group">
        <label>Tür *</label>
        <select id="sp-type">
          <option value="vip" ${existing?.type==='vip'?'selected':''}>VIP</option>
          <option value="plus" ${existing?.type==='plus'?'selected':''}>Plus</option>
          <option value="admin" ${existing?.type==='admin'?'selected':''}>Admin</option>
        </select>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="shop-form-group">
          <label>Fiyat (₺) *</label>
          <input id="sp-price" type="number" step="0.01" min="0" value="${existing?.price||''}">
        </div>
        <div class="shop-form-group">
          <label>Orijinal Fiyat (₺) <small style="text-transform:none;font-weight:400">(indirim için)</small></label>
          <input id="sp-orig" type="number" step="0.01" min="0" value="${existing?.original_price||''}">
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="shop-form-group">
          <label>Süre (gün)</label>
          <input id="sp-days" type="number" min="1" value="${existing?.duration_days||30}">
        </div>
        <div class="shop-form-group">
          <label>Sıra</label>
          <input id="sp-sort" type="number" value="${existing?.sort_order||0}">
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="shop-form-group">
          <label>Rozet İkonu (Font Awesome)</label>
          <input id="sp-icon" type="text" value="${escHtml(existing?.badge_icon||'fas fa-gem')}" placeholder="fas fa-gem">
        </div>
        <div class="shop-form-group">
          <label>Rozet Rengi</label>
          <input id="sp-color" type="color" value="${existing?.badge_color||'#fbbf24'}" style="width:100%;height:38px;padding:2px;cursor:pointer">
        </div>
      </div>
      <div class="shop-form-group">
        <label>Özellikler</label>
        <div id="sp-feats-list">
          ${features.map(feature=>`<div class="shop-feat-row"><input class="sp-feat-input" type="text" value="${escHtml(feature.text)}" placeholder="Özellik açıklaması"><input class="sp-feat-icon" type="text" value="${escHtml(feature.icon)}" placeholder="fas fa-check-circle" aria-label="Özellik simgesi"><button type="button" class="btn-remove-feat btn btn-sm" aria-label="Özelliği kaldır" style="background:#ef444420;color:#ef4444;border:1px solid #ef444430;padding:0 10px"><i class="fas fa-times"></i></button></div>`).join('')}
        </div>
        <button type="button" id="sp-add-feat" class="btn btn-outline btn-sm" style="margin-top:6px"><i class="fas fa-plus"></i> Özellik ve simge ekle</button>
      </div>
      <div class="shop-form-group">
        <label>Görünürlük</label>
        <select id="sp-visible">
          <option value="1" ${existing?.visible!=0?'selected':''}>Görünür</option>
          <option value="0" ${existing?.visible==0?'selected':''}>Gizli</option>
        </select>
      </div>
      <div style="display:flex;gap:10px;margin-top:16px">
        <button id="sp-save" class="btn btn-primary" style="flex:1"><i class="fas fa-save"></i> Kaydet</button>
        <button onclick="hideModal()" class="btn btn-outline" style="flex:1">İptal</button>
      </div>
    `);

    document.getElementById('sp-add-feat')?.addEventListener('click', () => {
      const list = document.getElementById('sp-feats-list');
      const row = document.createElement('div');
      row.className = 'shop-feat-row';
      row.innerHTML = `<input class="sp-feat-input" type="text" placeholder="Özellik açıklaması"><input class="sp-feat-icon" type="text" value="fas fa-check-circle" placeholder="fas fa-check-circle" aria-label="Özellik simgesi"><button type="button" class="btn-remove-feat btn btn-sm" aria-label="Özelliği kaldır" style="background:#ef444420;color:#ef4444;border:1px solid #ef444430;padding:0 10px"><i class="fas fa-times"></i></button>`;
      list.appendChild(row);
      row.querySelector('.btn-remove-feat').addEventListener('click', () => row.remove());
    });

    document.getElementById('sp-feats-list')?.querySelectorAll('.btn-remove-feat').forEach(btn => {
      btn.addEventListener('click', () => btn.closest('.shop-feat-row').remove());
    });

    document.getElementById('sp-save')?.addEventListener('click', () => {
      const name = document.getElementById('sp-name')?.value.trim();
      const type = document.getElementById('sp-type')?.value;
      const price = parseFloat(document.getElementById('sp-price')?.value);
      if (!name || !type || isNaN(price)) { toast('Ad, tür ve fiyat zorunlu', 'error'); return; }
      const origVal = document.getElementById('sp-orig')?.value;
      const feats = Array.from(document.querySelectorAll('#sp-feats-list .shop-feat-row')).map(row => ({
        text: row.querySelector('.sp-feat-input')?.value.trim() || '',
        icon: row.querySelector('.sp-feat-icon')?.value.trim() || 'fas fa-check-circle'
      })).filter(feature => feature.text);
      onSave({
        name, description: document.getElementById('sp-desc')?.value||'',
        features: feats, type, price,
        original_price: origVal ? parseFloat(origVal) : null,
        duration_days: parseInt(document.getElementById('sp-days')?.value)||30,
        visible: parseInt(document.getElementById('sp-visible')?.value),
        badge_icon: document.getElementById('sp-icon')?.value.trim()||'fas fa-gem',
        badge_color: document.getElementById('sp-color')?.value||'#fbbf24',
        sort_order: parseInt(document.getElementById('sp-sort')?.value)||0
      });
    });
  }

  renderProductList(products);

  document.getElementById('shop-add-btn')?.addEventListener('click', () => {
    showProductModal(null, async (data) => {
      try {
        const created = await adminApi('/shop/products', { method: 'POST', body: JSON.stringify(data) });
        products.push(created);
        renderProductList(products);
        hideModal();
        toast('Ürün eklendi');
      } catch(e) { toast(e.message, 'error'); }
    });
  });
}

// ===== MAĞAZA SİPARİŞLERİ =====
async function renderShopOrders(main) {
  main.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';

  const statusMap = {
    pending:   { label:'Bekliyor',   color:'#f59e0b', bg:'#f59e0b18', border:'#f59e0b30' },
    completed: { label:'Tamamlandı', color:'#22c55e', bg:'#22c55e18', border:'#22c55e30' },
    failed:    { label:'Başarısız',  color:'#ef4444', bg:'#ef444418', border:'#ef444430' },
    refunded:  { label:'İade',       color:'#818cf8', bg:'#818cf818', border:'#818cf830' },
  };

  let orders = [];
  try { orders = await adminApi('/shop/orders?limit=200'); } catch(e) {
    main.innerHTML = `<div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-receipt"></i></div> Siparişler</div></div><div class="card"><div class="card-body" style="color:var(--red2);padding:20px">${escHtml(e.message)}</div></div>`;
    return;
  }

  const filterHTML = (status='') => `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">
      ${['','pending','completed','failed','refunded'].map(s => {
        const m = statusMap[s] || { label:'Tümü', color:'var(--text)', bg:'var(--bg4)', border:'var(--border)' };
        const active = s === status;
        return `<button class="shop-order-filter-btn btn btn-sm" data-status="${s}" style="background:${active?m.bg:'transparent'};color:${active?m.color:'var(--text2)'};border:1px solid ${active?m.border:'var(--border)'};font-weight:${active?700:400}">${s?m.label:'Tümü'} ${s?`(${orders.filter(o=>o.status===s).length})`:''}</button>`;
      }).join('')}
    </div>`;

  function renderOrderTable(filteredOrders) {
    const tbody = document.getElementById('shop-orders-tbody');
    if (!tbody) return;
    if (!filteredOrders.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:40px;color:var(--text2)">Sipariş bulunamadı</td></tr>`;
      return;
    }
    tbody.innerHTML = filteredOrders.map(o => {
      const sm = statusMap[o.status] || { label:o.status, color:'var(--text)', bg:'var(--bg4)', border:'var(--border)' };
      const typeColors = { vip:'#fbbf24', plus:'#818cf8', admin:'#22c55e' };
      const tc = typeColors[o.product_type] || '#aaa';
      return `<tr>
        <td style="font-weight:600;font-size:13px">#${o.id}</td>
        <td>
          <div style="font-weight:600">${escHtml(o.username||'—')}</div>
          <div style="font-size:11px;color:var(--text2)">${escHtml(o.email||'')}</div>
        </td>
        <td>
          <div style="font-weight:600">${escHtml(o.product_name)}</div>
          <span style="color:${tc};font-size:11px;font-weight:700;text-transform:uppercase">${escHtml(o.product_type)}</span>
        </td>
        <td style="font-weight:700;font-size:15px">${parseFloat(o.amount||0).toFixed(2)} ₺</td>
        <td><span style="background:${sm.bg};color:${sm.color};border:1px solid ${sm.border};padding:3px 9px;border-radius:20px;font-size:11px;font-weight:600">${sm.label}</span></td>
        <td style="font-size:12px;color:var(--text2)">${o.shopier_order_id||'—'}</td>
        <td style="font-size:12px">${formatDate(o.created_at)}</td>
        <td>
          <select class="order-status-select" data-id="${o.id}" style="font-size:11px;padding:4px 8px;background:var(--bg4);border:1px solid var(--border);color:var(--text);border-radius:6px;cursor:pointer">
            <option value="pending"   ${o.status==='pending'?'selected':''}>Bekliyor</option>
            <option value="completed" ${o.status==='completed'?'selected':''}>Tamamlandı</option>
            <option value="failed"    ${o.status==='failed'?'selected':''}>Başarısız</option>
            <option value="refunded"  ${o.status==='refunded'?'selected':''}>İade</option>
          </select>
        </td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('.order-status-select').forEach(sel => {
      sel.addEventListener('change', async () => {
        const id = sel.dataset.id;
        const newStatus = sel.value;
        try {
          await adminApi('/shop/orders/' + id, { method: 'PUT', body: JSON.stringify({ status: newStatus }) });
          const idx = orders.findIndex(o => String(o.id) === String(id));
          if (idx !== -1) orders[idx].status = newStatus;
          toast('Sipariş durumu güncellendi');
          const activeFilter = document.querySelector('.shop-order-filter-btn.active-filter')?.dataset.status || '';
          renderOrderTable(activeFilter ? orders.filter(o=>o.status===activeFilter) : orders);
        } catch(e) { toast(e.message, 'error'); sel.value = orders.find(o=>String(o.id)===String(id))?.status || sel.value; }
      });
    });
  }

  const statsCompleted = orders.filter(o=>o.status==='completed');
  const totalRevenue = statsCompleted.reduce((s,o)=>s+parseFloat(o.amount||0),0);

  main.innerHTML = `
  <div class="adm-section-header">
    <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-receipt"></i></div> Siparişler <span style="font-size:13px;font-weight:400;color:var(--text2)">(${orders.length})</span></div>
  </div>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px;margin-bottom:20px">
    <div class="card" style="text-align:center;padding:16px">
      <div style="font-size:22px;font-weight:800;color:#22c55e">${statsCompleted.length}</div>
      <div style="font-size:11px;color:var(--text2);margin-top:4px">Tamamlanan</div>
    </div>
    <div class="card" style="text-align:center;padding:16px">
      <div style="font-size:22px;font-weight:800;color:#f59e0b">${orders.filter(o=>o.status==='pending').length}</div>
      <div style="font-size:11px;color:var(--text2);margin-top:4px">Bekleyen</div>
    </div>
    <div class="card" style="text-align:center;padding:16px">
      <div style="font-size:22px;font-weight:800;color:var(--red2)">${totalRevenue.toFixed(2)} ₺</div>
      <div style="font-size:11px;color:var(--text2);margin-top:4px">Toplam Gelir</div>
    </div>
    <div class="card" style="text-align:center;padding:16px">
      <div style="font-size:22px;font-weight:800">${orders.filter(o=>o.status==='refunded').length}</div>
      <div style="font-size:11px;color:var(--text2);margin-top:4px">İade</div>
    </div>
  </div>
  <div class="card">
    <div class="card-body">
      <div id="shop-order-filter-wrap">${filterHTML()}</div>
      <div style="overflow-x:auto">
        <table class="admin-table">
          <thead><tr>
            <th>#</th><th>Kullanıcı</th><th>Ürün</th><th>Tutar</th><th>Durum</th><th>Shopier ID</th><th>Tarih</th><th>Güncelle</th>
          </tr></thead>
          <tbody id="shop-orders-tbody"></tbody>
        </table>
      </div>
    </div>
  </div>`;

  renderOrderTable(orders);

  document.getElementById('shop-order-filter-wrap')?.addEventListener('click', e => {
    const btn = e.target.closest('.shop-order-filter-btn');
    if (!btn) return;
    document.querySelectorAll('.shop-order-filter-btn').forEach(b => {
      b.classList.remove('active-filter');
      const s = b.dataset.status;
      const m = statusMap[s] || { color:'var(--text)', bg:'transparent', border:'var(--border)' };
      b.style.background = 'transparent'; b.style.color = 'var(--text2)'; b.style.border = '1px solid var(--border)'; b.style.fontWeight = '400';
    });
    btn.classList.add('active-filter');
    const s = btn.dataset.status;
    const m = statusMap[s] || { color:'var(--text)', bg:'var(--bg4)', border:'var(--border)' };
    btn.style.background = s ? m.bg : 'var(--bg4)';
    btn.style.color = s ? m.color : 'var(--text)';
    btn.style.border = '1px solid ' + (s ? m.border : 'var(--border)');
    btn.style.fontWeight = '700';
    renderOrderTable(s ? orders.filter(o=>o.status===s) : orders);
  });
}

// ===== SHOPIER ÖDEME AYARLARI =====
async function renderShopSettings(main) {
  main.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
  let setts = {};
  try { setts = await adminApi('/shop/settings'); } catch {}

  main.innerHTML = `
  <div class="adm-section-header">
    <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-credit-card"></i></div> Ödeme Sistemi (Shopier)</div>
  </div>
  <style>
    .pay-section { background:var(--bg2);border:1px solid var(--border);border-radius:14px;padding:24px;margin-bottom:20px }
    .pay-section h3 { font-size:15px;font-weight:700;margin-bottom:16px;display:flex;align-items:center;gap:8px }
    .pay-field { margin-bottom:14px }
    .pay-field label { display:block;font-size:11px;font-weight:600;color:var(--text2);margin-bottom:6px;text-transform:uppercase;letter-spacing:.5px }
    .pay-field input, .pay-field select { width:100%;padding:10px 12px;background:var(--bg3);border:1px solid var(--border);color:var(--text);border-radius:8px;font-size:13px;outline:none }
    .pay-field input:focus { border-color:rgba(225,29,72,.5) }
    .pay-status { display:flex;align-items:center;gap:8px;padding:12px 16px;border-radius:10px;margin-bottom:20px;font-size:13px;font-weight:600 }
    .pay-status.active { background:#22c55e18;border:1px solid #22c55e30;color:#22c55e }
    .pay-status.inactive { background:#ef444418;border:1px solid #ef444430;color:#ef4444 }
  </style>

  <div class="${setts.shopier_enabled==='1'?'pay-status active':'pay-status inactive'}" id="pay-status-banner">
    <i class="fas fa-${setts.shopier_enabled==='1'?'check-circle':'exclamation-circle'}"></i>
    ${setts.shopier_enabled==='1'?'Ödeme sistemi aktif — Shopier entegrasyonu çalışıyor.':'Ödeme sistemi pasif — Aşağıdaki bilgileri girerek aktifleştirin.'}
  </div>

  <div class="pay-section">
    <h3><i class="fas fa-key" style="color:#fbbf24"></i> Shopier API Bilgileri</h3>
    <p style="font-size:12px;color:var(--text2);margin-bottom:16px;line-height:1.5">
      Shopier hesabınızdan API Ayarları sayfasına gidin. <strong>API Key</strong>, <strong>API Secret</strong> ve <strong>Website Index</strong> bilgilerini buraya girin.
      Tüm bilgileri doldurduktan sonra sistemi aktifleştirin.
    </p>

    <div class="pay-field">
      <label>Shopier API Key</label>
      <input id="ss-api-key" type="text" value="${escHtml(setts.shopier_api_key||'')}" placeholder="Shopier API Key'inizi girin">
    </div>
    <div class="pay-field">
      <label>Shopier API Secret</label>
      <input id="ss-api-secret" type="password" value="${escHtml(setts.shopier_api_secret||'')}" placeholder="Shopier API Secret'inizi girin">
    </div>
    <div class="pay-field">
      <label>Website Index</label>
      <input id="ss-website-index" type="text" value="${escHtml(setts.shopier_website_index||'1')}" placeholder="Genellikle 1">
    </div>

    <div class="pay-field">
      <label>Sistem Durumu</label>
      <select id="ss-enabled">
        <option value="1" ${setts.shopier_enabled==='1'?'selected':''}>✅ Aktif — Ödemeler alınıyor</option>
        <option value="0" ${setts.shopier_enabled!=='1'?'selected':''}>❌ Pasif — Ödemeler devre dışı</option>
      </select>
    </div>

    <button id="ss-save" class="btn btn-primary" style="width:100%;margin-top:8px">
      <i class="fas fa-save"></i> Ayarları Kaydet & Aktifleştir
    </button>
    <div id="ss-msg" style="margin-top:10px;font-size:12px;text-align:center"></div>
  </div>

  <div class="pay-section">
    <h3><i class="fas fa-info-circle" style="color:#5865F2"></i> Webhook Bilgisi</h3>
    <p style="font-size:12px;color:var(--text2);line-height:1.6;margin-bottom:10px">
      Shopier panelinde <strong>Geri Bildirim URL'si</strong> (callback/IPN) olarak aşağıdaki adresi girin:
    </p>
    <div style="background:var(--bg3);border:1px solid var(--border);border-radius:8px;padding:12px;font-family:monospace;font-size:13px;word-break:break-all;user-select:all;color:var(--text)">
      <span id="webhook-url">${location.origin}/api/shop/webhook</span>
    </div>
    <button onclick="navigator.clipboard.writeText(document.getElementById('webhook-url').textContent);window.adminToastFn&&window.adminToastFn('Kopyalandı!')" class="btn btn-outline btn-sm" style="margin-top:10px">
      <i class="fas fa-copy"></i> Kopyala
    </button>
  </div>

  <div class="pay-section">
    <h3><i class="fas fa-question-circle" style="color:#06b6d4"></i> Nasıl Ayarlanır?</h3>
    <ol style="font-size:13px;color:var(--text2);line-height:2;padding-left:20px">
      <li>Shopier hesabınıza giriş yapın → <strong>Ayarlar</strong> → <strong>API Entegrasyonu</strong></li>
      <li>API Key ve API Secret bilgilerini kopyalayın</li>
      <li>Website Index'i öğrenin (genellikle 1)</li>
      <li>Yukarıdaki webhook URL'sini Shopier'daki <strong>Callback URL</strong> alanına girin</li>
      <li>Tüm bilgileri doldurun → <strong>Kaydet & Aktifleştir</strong> butonuna tıklayın</li>
      <li>Sistem otomatik olarak aktif hale gelir ✅</li>
    </ol>
  </div>`;

  document.getElementById('ss-save')?.addEventListener('click', async () => {
    const apiKey     = document.getElementById('ss-api-key')?.value.trim();
    const apiSecret  = document.getElementById('ss-api-secret')?.value.trim();
    const webIdx     = document.getElementById('ss-website-index')?.value.trim() || '1';
    const enabled    = document.getElementById('ss-enabled')?.value;
    const msg        = document.getElementById('ss-msg');

    if (enabled === '1' && (!apiKey || !apiSecret)) {
      msg.style.color = 'var(--red2)';
      msg.textContent = '⚠️ Sistemi aktifleştirmek için API Key ve API Secret zorunludur!';
      return;
    }

    try {
      await adminApi('/shop/settings', {
        method: 'POST',
        body: JSON.stringify({
          shopier_api_key: apiKey,
          shopier_api_secret: apiSecret,
          shopier_website_index: webIdx,
          shopier_enabled: enabled
        })
      });
      msg.style.color = '#22c55e';
      msg.textContent = '✅ Ayarlar kaydedildi! Ödeme sistemi ' + (enabled==='1'?'aktif edildi.':'pasif yapıldı.');
      const banner = document.getElementById('pay-status-banner');
      if (banner) {
        banner.className = enabled==='1' ? 'pay-status active' : 'pay-status inactive';
        banner.innerHTML = `<i class="fas fa-${enabled==='1'?'check-circle':'exclamation-circle'}"></i> ${enabled==='1'?'Ödeme sistemi aktif — Shopier entegrasyonu çalışıyor.':'Ödeme sistemi pasif — Ödemeler devre dışı.'}`;
      }
      toast('Ödeme ayarları kaydedildi');
    } catch(e) {
      msg.style.color = 'var(--red2)';
      msg.textContent = '❌ Hata: ' + e.message;
    }
  });

  // toast referansı
  window.adminToastFn = toast;
}


// ===== SOHBET GÖRÜNÜMÜ (WhatsApp tarzı arka plan deseni) =====
async function renderChatAppearance(main) {
  let settings = {};
  try { settings = await adminApi('/settings'); } catch (error) {
    main.innerHTML = `<div class="card"><div class="card-body" style="color:var(--red2)">${escHtml(error.message)}</div></div>`;
    return;
  }
  if (Array.isArray(settings)) settings = Object.fromEntries(settings.map(row => [row.key, row.value]));
  const state = {
    enabled: settings.dm_wallpaper_enabled === '1',
    url: settings.dm_wallpaper_url || '',
    opacity: Number(settings.dm_wallpaper_opacity) || 0.08,
    size: Number(settings.dm_wallpaper_size) || 360,
    tint: settings.dm_wallpaper_tint || 'light'
  };
  main.innerHTML = `
    <div class="adm-section-header"><div class="adm-section-title"><div class="icon-pill"><i class="fas fa-panorama"></i></div> Sohbet Görünümü</div></div>
    <div class="chat-look-grid">
      <section class="card">
        <div class="card-header"><span><i class="fas fa-shapes"></i> Arka plan deseni</span>
          <label class="chat-look-switch"><input type="checkbox" id="cl-enabled" ${state.enabled ? 'checked' : ''} /><span>Etkin</span></label></div>
        <div class="card-body" style="display:grid;gap:16px">
          <p style="color:var(--text2);font-size:13px;line-height:1.6;margin:0">WhatsApp'taki gibi tüm sohbetlerin arkasında görünen tekrarlı desen. Şeffaf arka planlı PNG/WEBP önerilir (ör. 600×600 çizgi deseni). Telefonda ve bilgisayarda ekran genişliğine göre otomatik ölçeklenir.</p>
          <div class="form-group"><label>Desen görseli</label>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <input id="cl-url" type="url" placeholder="https://… veya yükleyin" value="${escHtml(state.url)}" style="flex:1 1 260px" />
              <label class="btn btn-outline" style="margin:0;text-transform:none;letter-spacing:0;font-size:13px"><i class="fas fa-upload"></i> Yükle<input type="file" id="cl-file" accept="image/png,image/webp,image/jpeg,image/gif" hidden /></label>
              <button type="button" class="btn btn-ghost" id="cl-clear"><i class="fas fa-xmark"></i> Kaldır</button>
            </div>
          </div>
          <div class="form-group"><label>Görünürlük · <span id="cl-opacity-val">${Math.round(state.opacity * 100)}%</span></label><input id="cl-opacity" type="range" min="2" max="60" value="${Math.round(state.opacity * 100)}" /></div>
          <div class="form-group"><label>Desen boyutu · <span id="cl-size-val">${state.size}px</span> <small style="text-transform:none;letter-spacing:0;color:var(--text3)">(telefonda otomatik küçülür)</small></label><input id="cl-size" type="range" min="120" max="900" step="10" value="${state.size}" /></div>
          <div class="form-group"><label>Desen rengi</label>
            <select id="cl-tint">
              <option value="light" ${state.tint === 'light' ? 'selected' : ''}>Açık (koyu temalarda önerilen)</option>
              <option value="accent" ${state.tint === 'accent' ? 'selected' : ''}>Tema rengine boya</option>
              <option value="original" ${state.tint === 'original' ? 'selected' : ''}>Görselin kendi rengi</option>
            </select></div>
          <button type="button" class="btn btn-primary" id="cl-save" style="justify-content:center"><i class="fas fa-floppy-disk"></i> Kaydet ve herkese uygula</button>
          <div id="cl-msg" style="font-size:13px;min-height:18px"></div>
        </div>
      </section>
      <section class="card">
        <div class="card-header"><span><i class="fas fa-mobile-screen"></i> Canlı önizleme</span></div>
        <div class="card-body"><div class="chat-look-phone" id="cl-preview">
          <div class="chat-look-pattern"></div>
          <div class="chat-look-bubble is-in">Selam! Yeni desen nasıl? 👋</div>
          <div class="chat-look-bubble is-out">Çok iyi görünüyor 😍</div>
          <div class="chat-look-bubble is-in">Telefonda da aynı mı?</div>
          <div class="chat-look-bubble is-out">Evet, ekrana göre ölçekleniyor</div>
        </div></div>
      </section>
    </div>`;
  const $id = id => document.getElementById(id);
  const preview = $id('cl-preview');
  const paint = () => {
    const pattern = preview.querySelector('.chat-look-pattern');
    const on = $id('cl-enabled').checked && $id('cl-url').value.trim();
    const url = $id('cl-url').value.trim();
    const opacity = Number($id('cl-opacity').value) / 100;
    const size = Number($id('cl-size').value);
    const tint = $id('cl-tint').value;
    $id('cl-opacity-val').textContent = `${Math.round(opacity * 100)}%`;
    $id('cl-size-val').textContent = `${size}px`;
    pattern.style.display = on ? 'block' : 'none';
    pattern.style.opacity = String(opacity);
    const cssUrl = `url("${url.replace(/"/g, '%22')}")`;
    pattern.style.backgroundImage = tint === 'original' ? cssUrl : 'none';
    pattern.style.backgroundColor = tint === 'original' ? 'transparent' : (tint === 'accent' ? 'var(--red2)' : '#ffffff');
    pattern.style.webkitMaskImage = tint === 'original' ? 'none' : cssUrl;
    pattern.style.maskImage = tint === 'original' ? 'none' : cssUrl;
    const scaled = `${Math.round(size * 0.6)}px`;
    pattern.style.backgroundSize = scaled;
    pattern.style.webkitMaskSize = scaled;
    pattern.style.maskSize = scaled;
  };
  ['cl-enabled', 'cl-url', 'cl-opacity', 'cl-size', 'cl-tint'].forEach(id => $id(id).addEventListener('input', paint));
  $id('cl-enabled').addEventListener('change', paint);
  $id('cl-clear').addEventListener('click', () => { $id('cl-url').value = ''; paint(); });
  $id('cl-file').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    const msg = $id('cl-msg');
    if (file.size > 5 * 1024 * 1024) { msg.style.color = 'var(--red2)'; msg.textContent = 'Desen en fazla 5 MB olabilir.'; return; }
    msg.style.color = 'var(--text2)'; msg.textContent = 'Yükleniyor…';
    try {
      const form = new FormData();
      form.append('image', file);
      const response = await fetch('/api/admin/upload-chat-wallpaper', { method: 'POST', headers: { 'X-Admin-Token': adminToken }, body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Desen yüklenemedi');
      $id('cl-url').value = result.url;
      $id('cl-enabled').checked = true;
      msg.textContent = 'Yüklendi. Kaydet ile herkese uygula.';
      paint();
    } catch (error) { msg.style.color = 'var(--red2)'; msg.textContent = error.message; }
    event.target.value = '';
  });
  $id('cl-save').addEventListener('click', async event => {
    const button = event.currentTarget;
    const msg = $id('cl-msg');
    button.disabled = true;
    const values = [
      ['dm_wallpaper_url', $id('cl-url').value.trim()],
      ['dm_wallpaper_opacity', String(Number($id('cl-opacity').value) / 100)],
      ['dm_wallpaper_size', String(Number($id('cl-size').value))],
      ['dm_wallpaper_tint', $id('cl-tint').value],
      ['dm_wallpaper_enabled', $id('cl-enabled').checked && $id('cl-url').value.trim() ? '1' : '0']
    ];
    try {
      for (const [key, value] of values) {
        const response = await fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': adminToken }, body: JSON.stringify({ key, value }) });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Ayar kaydedilemedi');
      }
      msg.style.color = 'var(--green)';
      msg.textContent = '✓ Kaydedildi. Kullanıcılar sohbeti açtığında yeni desen görünür.';
      toast('Sohbet görünümü kaydedildi');
    } catch (error) { msg.style.color = 'var(--red2)'; msg.textContent = error.message; }
    finally { button.disabled = false; }
  });
  paint();
}


// ===== NSFW KORUMASI =====
async function renderNsfwProtection(main) {
  let config;
  try { config = await adminApi('/nsfw/config'); }
  catch (error) { main.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(error.message)}</div>`; return; }

  const providers = [
    {
      key: 'sightengine', name: 'Sightengine', tag: 'Önerilen',
      blurb: 'Çıplaklığı sınıf sınıf ayırır (cinsel içerik, erotik, müstehcen). Kurulumu en kolay olanı; ücretsiz planla başlanabilir.',
      steps: [
        '<a href="https://sightengine.com/signup" target="_blank" rel="noopener">sightengine.com/signup</a> adresinden ücretsiz hesap aç.',
        'Panelde sol menüden <b>API keys</b> sayfasını aç.',
        '<b>API user</b> ve <b>API secret</b> değerlerini kopyalayıp aşağıya yapıştır.'
      ]
    },
    {
      key: 'google_vision', name: 'Google Cloud Vision', tag: 'SafeSearch',
      blurb: 'Google’ın SafeSearch modeli. Tek bir API anahtarı yeter; Google Cloud hesabında faturalandırma açık olmalı.',
      steps: [
        '<a href="https://console.cloud.google.com/apis/library/vision.googleapis.com" target="_blank" rel="noopener">Cloud Vision API</a> sayfasında API’yi etkinleştir.',
        '<b>APIs &amp; Services → Credentials → Create credentials → API key</b> ile anahtar oluştur.',
        'Güvenlik için anahtarı yalnızca Cloud Vision API ile sınırla, sonra aşağıya yapıştır.'
      ]
    },
    {
      key: 'custom', name: 'Kendi sunucun', tag: 'Gelişmiş',
      blurb: 'Kendi sınıflandırıcın varsa: adresine {"image_url": "..."} POST edilir, {"nsfw": 0..1} yanıtı beklenir.',
      steps: [
        'Uç noktan <code>https://</code> ile başlamalı ve JSON dönmeli.',
        'Yanıtta <code>nsfw</code>, <code>score</code> veya <code>unsafe</code> alanından biri 0 ile 1 arasında olmalı.',
        'Anahtar girersen <code>Authorization: Bearer …</code> başlığıyla gönderilir.'
      ]
    }
  ];
  const scopeLabels = {
    photo: 'Fotoğraflar', story: 'Hikayeler', reals: 'Reals (kapak)', video: 'Videolar (kapak)',
    forum: 'Konu kapakları', book: 'Kitap kapakları', song: 'Şarkı kapakları', group: 'Grup görselleri'
  };
  const stats = config.stats || {};
  const statusTone = !config.enabled ? 'off' : config.ready ? 'on' : 'warn';
  const statusText = !config.enabled ? 'Kapalı' : config.ready ? 'Aktif — yüklemeler denetleniyor' : 'Açık ama sağlayıcı ayarlı değil';

  main.innerHTML = `
    <div class="cc-page">
      <header class="cc-hero">
        <div class="cc-hero-icon"><i class="fas fa-eye-slash"></i></div>
        <div class="cc-hero-text">
          <h1>NSFW Koruması</h1>
          <p>Yüklenen görseller yayına çıkmadan bir yapay zekâ sağlayıcısına gönderilir; eşiği aşan içerik engellenir.</p>
        </div>
        <span class="cc-pill cc-pill--${statusTone}"><i class="fas fa-circle"></i>${statusText}</span>
      </header>

      <div class="cc-stat-row">
        ${[['inbox', 'İnceleme bekleyen', stats.open], ['ban', 'Engellenen', stats.blocked], ['droplet', 'Bulanıklaştırılan', stats.blurred], ['calendar-week', 'Son 7 gün', stats.last_7d]]
          .map(([icon, label, value]) => `<div class="cc-stat"><i class="fas fa-${icon}"></i><strong>${Number(value) || 0}</strong><span>${label}</span></div>`).join('')}
      </div>

      <section class="cc-card">
        <div class="cc-card-head"><h2><i class="fas fa-plug"></i> 1. Sağlayıcı seç</h2>
          <small>Anahtarlar sunucuda saklanır, bu sayfaya yalnızca son 4 hanesi döner.</small></div>
        <div class="cc-provider-grid">
          ${providers.map(provider => `
            <label class="cc-provider${config.provider === provider.key ? ' is-active' : ''}">
              <input type="radio" name="nsfw-provider" value="${provider.key}"${config.provider === provider.key ? ' checked' : ''}>
              <span class="cc-provider-top"><strong>${provider.name}</strong><em>${provider.tag}</em></span>
              <span class="cc-provider-blurb">${provider.blurb}</span>
            </label>`).join('')}
        </div>

        <div class="cc-provider-panel" data-panel="sightengine">
          <ol class="cc-steps">${providers[0].steps.map(step => `<li>${step}</li>`).join('')}</ol>
          <div class="cc-form-grid">
            <label class="cc-field"><span>API user</span>
              <input type="text" id="nsfw-se-user" value="${escHtml(config.sightengine_user || '')}" placeholder="örn. 1234567890" autocomplete="off"></label>
            <label class="cc-field"><span>API secret ${config.sightengine_secret_masked ? `<em class="cc-saved">kayıtlı ${escHtml(config.sightengine_secret_masked)}</em>` : ''}</span>
              <input type="password" id="nsfw-se-secret" placeholder="${config.sightengine_secret_masked ? 'Değiştirmek için yeni değer gir' : 'API secret'}" autocomplete="new-password">
              ${config.sightengine_secret_masked ? '<button type="button" class="cc-link-btn" data-clear="sightengine_secret">Kayıtlı anahtarı sil</button>' : ''}</label>
          </div>
        </div>
        <div class="cc-provider-panel" data-panel="google_vision">
          <ol class="cc-steps">${providers[1].steps.map(step => `<li>${step}</li>`).join('')}</ol>
          <label class="cc-field"><span>API anahtarı ${config.google_api_key_masked ? `<em class="cc-saved">kayıtlı ${escHtml(config.google_api_key_masked)}</em>` : ''}</span>
            <input type="password" id="nsfw-google-key" placeholder="${config.google_api_key_masked ? 'Değiştirmek için yeni değer gir' : 'AIza…'}" autocomplete="new-password">
            ${config.google_api_key_masked ? '<button type="button" class="cc-link-btn" data-clear="google_api_key">Kayıtlı anahtarı sil</button>' : ''}</label>
        </div>
        <div class="cc-provider-panel" data-panel="custom">
          <ol class="cc-steps">${providers[2].steps.map(step => `<li>${step}</li>`).join('')}</ol>
          <div class="cc-form-grid">
            <label class="cc-field"><span>Uç nokta adresi</span>
              <input type="url" id="nsfw-custom-url" value="${escHtml(config.custom_url || '')}" placeholder="https://..."></label>
            <label class="cc-field"><span>Anahtar (isteğe bağlı) ${config.custom_key_masked ? `<em class="cc-saved">kayıtlı ${escHtml(config.custom_key_masked)}</em>` : ''}</span>
              <input type="password" id="nsfw-custom-key" placeholder="Bearer anahtarı" autocomplete="new-password"></label>
          </div>
        </div>
      </section>

      <section class="cc-card">
        <div class="cc-card-head"><h2><i class="fas fa-sliders"></i> 2. Kurallar</h2></div>
        <div class="cc-toggle-list">
          <label class="cc-toggle"><input type="checkbox" id="nsfw-enabled"${config.enabled ? ' checked' : ''}><span class="cc-switch"></span>
            <span><strong>Korumayı aç</strong><small>Kapalıyken hiçbir içerik sağlayıcıya gönderilmez.</small></span></label>
          <label class="cc-toggle"><input type="checkbox" id="nsfw-blur"${config.blur ? ' checked' : ''}><span class="cc-switch"></span>
            <span><strong>Sınırdakileri bulanıklaştır</strong><small>Eşiğin %60’ını geçen ama engellenmeyen içerik bulanık gösterilir.</small></span></label>
          <label class="cc-toggle"><input type="checkbox" id="nsfw-fail-closed"${config.fail_mode === 'closed' ? ' checked' : ''}><span class="cc-switch"></span>
            <span><strong>Sağlayıcıya ulaşılamazsa engelle</strong><small>Kapalıysa denetlenemeyen içerik yayınlanır (önerilen). Açıksa güvenli tarafta kalınır ama sağlayıcı çökünce yükleme durur.</small></span></label>
        </div>
        <div class="cc-range">
          <div class="cc-range-head"><span>Engelleme eşiği</span><strong id="nsfw-threshold-out">${Math.round(config.threshold * 100)}%</strong></div>
          <input type="range" id="nsfw-threshold" min="10" max="100" step="1" value="${Math.round(config.threshold * 100)}">
          <div class="cc-range-scale"><span>Sıkı</span><span>Dengeli · 75%</span><span>Gevşek</span></div>
        </div>
        <div class="cc-chip-group"><span>Denetlenecek içerikler</span>
          ${Object.entries(scopeLabels).map(([key, label]) => `<label class="cc-chip"><input type="checkbox" data-scope="${key}"${config.scope?.[key] !== false ? ' checked' : ''}><span>${label}</span></label>`).join('')}
        </div>
        <p class="cc-note"><i class="fas fa-circle-info"></i> Görsel sınıflandırıcılar videonun kendisini değil kapak görselini denetler.</p>
      </section>

      <div class="cc-actionbar">
        <button class="cc-btn cc-btn--primary" id="nsfw-save" type="button"><i class="fas fa-floppy-disk"></i> Kaydet</button>
        <span class="cc-actionbar-hint" id="nsfw-save-hint"></span>
      </div>

      <section class="cc-card">
        <div class="cc-card-head"><h2><i class="fas fa-flask"></i> 3. Test et</h2><small>Kaydettikten sonra bir görsel adresiyle sağlayıcıyı dene. Hiçbir şey engellenmez.</small></div>
        <div class="cc-inline-form">
          <input type="url" id="nsfw-test-url" placeholder="https://... (herhangi bir görsel adresi)">
          <button class="cc-btn" id="nsfw-test" type="button"><i class="fas fa-play"></i> Dene</button>
        </div>
        <div id="nsfw-test-out"></div>
      </section>

      <section class="cc-card">
        <div class="cc-card-head"><h2><i class="fas fa-inbox"></i> Kayıtlar</h2>
          <div class="cc-seg" id="nsfw-flag-seg">
            <button type="button" data-status="open" class="is-active">Bekleyen</button>
            <button type="button" data-status="reviewed">İncelenen</button>
            <button type="button" data-status="all">Tümü</button>
          </div></div>
        <div id="nsfw-flag-list" class="cc-flag-grid"><div class="cc-empty">Yükleniyor…</div></div>
      </section>
    </div>`;

  const syncProvider = () => {
    const selected = main.querySelector('input[name="nsfw-provider"]:checked')?.value || '';
    main.querySelectorAll('.cc-provider').forEach(card => card.classList.toggle('is-active', card.querySelector('input').checked));
    main.querySelectorAll('.cc-provider-panel').forEach(panel => { panel.hidden = panel.dataset.panel !== selected; });
  };
  main.querySelectorAll('input[name="nsfw-provider"]').forEach(input => input.addEventListener('change', syncProvider));
  syncProvider();

  $('#nsfw-threshold').addEventListener('input', event => { $('#nsfw-threshold-out').textContent = `${event.target.value}%`; });

  const pendingClear = new Set();
  main.querySelectorAll('[data-clear]').forEach(button => button.addEventListener('click', () => {
    pendingClear.add(button.dataset.clear);
    button.textContent = 'Kaydedince silinecek';
    button.disabled = true;
  }));

  $('#nsfw-save').addEventListener('click', async event => {
    const button = event.currentTarget;
    const scope = {};
    main.querySelectorAll('[data-scope]').forEach(input => { scope[input.dataset.scope] = input.checked; });
    const payload = {
      provider: main.querySelector('input[name="nsfw-provider"]:checked')?.value || '',
      enabled: $('#nsfw-enabled').checked,
      blur: $('#nsfw-blur').checked,
      fail_mode: $('#nsfw-fail-closed').checked ? 'closed' : 'open',
      threshold: Number($('#nsfw-threshold').value) / 100,
      scope,
      sightengine_user: $('#nsfw-se-user').value.trim(),
      sightengine_secret: $('#nsfw-se-secret').value.trim(),
      google_api_key: $('#nsfw-google-key').value.trim(),
      custom_url: $('#nsfw-custom-url').value.trim(),
      custom_key: $('#nsfw-custom-key').value.trim(),
      clear: [...pendingClear]
    };
    button.disabled = true;
    try {
      await adminApi('/nsfw/config', { method: 'PUT', body: JSON.stringify(payload) });
      toast('NSFW ayarları kaydedildi');
      renderNsfwProtection(main);
    } catch (error) { toast(error.message, 'error'); button.disabled = false; }
  });

  $('#nsfw-test').addEventListener('click', async event => {
    const button = event.currentTarget;
    const out = $('#nsfw-test-out');
    button.disabled = true;
    out.innerHTML = '<div class="cc-empty">Sağlayıcıya soruluyor…</div>';
    try {
      const result = await adminApi('/nsfw/test', { method: 'POST', body: JSON.stringify({ url: $('#nsfw-test-url').value.trim() }) });
      const verdicts = { blocked: ['danger', 'Engellenirdi'], blurred: ['warn', 'Bulanıklaştırılırdı'], clean: ['ok', 'Temiz — yayınlanırdı'], unknown: ['muted', 'Sınıflandırılamadı'] };
      const [tone, label] = verdicts[result.verdict] || verdicts.unknown;
      out.innerHTML = `<div class="cc-result cc-result--${tone}">
        <div class="cc-result-head"><span class="cc-pill cc-pill--${tone}">${label}</span>
          ${result.score !== null ? `<strong>${Math.round(result.score * 100)}%</strong>` : ''}<small>${result.latency_ms} ms · ${escHtml(result.provider)}</small></div>
        ${result.error ? `<p class="cc-result-error"><i class="fas fa-triangle-exclamation"></i> ${escHtml(result.error)}</p>` : ''}
        ${result.detail ? `<pre class="cc-code">${escHtml(JSON.stringify(result.detail, null, 2))}</pre>` : ''}
      </div>`;
    } catch (error) {
      out.innerHTML = `<div class="cc-result cc-result--danger"><p class="cc-result-error">${escHtml(error.message)}</p></div>`;
    }
    button.disabled = false;
  });

  const loadFlags = async status => {
    const list = $('#nsfw-flag-list');
    try {
      const flags = await adminApi(`/nsfw-flags?status=${status}`);
      if (!flags.length) { list.innerHTML = '<div class="cc-empty"><i class="fas fa-check-circle"></i> Kayıt yok.</div>'; return; }
      const actionLabels = { blocked: ['danger', 'Engellendi'], blurred: ['warn', 'Bulanık'], blocked_unverified: ['muted', 'Denetlenemedi'] };
      list.innerHTML = flags.map(flag => {
        const [tone, label] = actionLabels[flag.action] || ['muted', flag.action];
        return `<article class="cc-flag">
          <div class="cc-flag-media">${flag.media_url ? `<img src="${escHtml(flag.media_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<i class="fas fa-image"></i>'}</div>
          <div class="cc-flag-body">
            <div class="cc-flag-top"><span class="cc-pill cc-pill--${tone}">${label}</span>${flag.score !== null ? `<strong>${Math.round(flag.score * 100)}%</strong>` : ''}</div>
            <div class="cc-flag-meta">@${escHtml(flag.username || '—')} · ${escHtml(flag.content_type)} · ${escHtml(formatDate(flag.created_at))}</div>
            <div class="cc-flag-actions">
              ${flag.status === 'open' ? `<button class="cc-btn cc-btn--sm" data-review="${flag.id}" type="button"><i class="fas fa-check"></i> İncelendi</button>` : '<span class="cc-muted">İncelendi</span>'}
              <button class="cc-btn cc-btn--sm cc-btn--ghost" data-delete-flag="${flag.id}" type="button"><i class="fas fa-trash"></i></button>
            </div>
          </div>
        </article>`;
      }).join('');
      list.querySelectorAll('[data-review]').forEach(button => button.addEventListener('click', async () => {
        try { await adminApi(`/nsfw-flags/${button.dataset.review}/review`, { method: 'POST' }); loadFlags(status); }
        catch (error) { toast(error.message, 'error'); }
      }));
      list.querySelectorAll('[data-delete-flag]').forEach(button => button.addEventListener('click', async () => {
        try { await adminApi(`/nsfw-flags/${button.dataset.deleteFlag}`, { method: 'DELETE' }); loadFlags(status); }
        catch (error) { toast(error.message, 'error'); }
      }));
    } catch (error) { list.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(error.message)}</div>`; }
  };
  main.querySelectorAll('#nsfw-flag-seg button').forEach(button => button.addEventListener('click', () => {
    main.querySelectorAll('#nsfw-flag-seg button').forEach(other => other.classList.toggle('is-active', other === button));
    loadFlags(button.dataset.status);
  }));
  loadFlags('open');
}

// ===== CigCig BİLDİRİM MESAJLARI =====
// Panelden bir kullanıcıya CigCig hesabından mesaj gönderilir. Kullanıcı bu
// sohbette yalnızca yanıt verebilir; mesajın görülüp görülmediği yalnızca
// burada görünür.
let cigcigActiveUsername = '';

async function renderCigCigMessages(main) {
  main.innerHTML = `
    <div class="adm-section-header">
      <div class="adm-section-title"><div class="icon-pill"><i class="fas fa-comment-dots"></i></div> CigCig Mesajı</div>
      <button class="btn btn-outline btn-sm" id="cigcig-refresh"><i class="fas fa-rotate"></i> Yenile</button>
    </div>
    <div class="card">
      <div class="card-body" style="padding:12px 16px;color:var(--text2);font-size:12px;line-height:1.6">
        Buradan gönderilen mesaj kullanıcıya <strong>CigCig</strong> hesabından iletilir ve bildirim olarak düşer.
        Kullanıcı bu sohbette yalnızca yanıt verebilir; mesaj silme, tepki ve yıldızlama kapalıdır.
        Mesajın görülüp görülmediğini yalnızca bu panel görür.
      </div>
    </div>
    <style>
      .cigcig-layout { display:grid; grid-template-columns:minmax(240px,320px) 1fr; gap:16px; margin-top:16px; align-items:start; }
      @media (max-width: 900px) { .cigcig-layout { grid-template-columns:1fr; } }
      .cigcig-user-row:hover { background: var(--surface2) !important; }
    </style>
    <div class="cigcig-layout">
      <div class="card">
        <div class="card-body" style="padding:12px">
          <div style="position:relative;margin-bottom:10px">
            <input id="cigcig-search" type="text" placeholder="Kullanıcı ara veya yeni sohbet başlat…"
              style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);color:var(--text);font-size:13px" />
          </div>
          <div id="cigcig-list" style="display:flex;flex-direction:column;gap:4px;max-height:60vh;overflow-y:auto">
            <div class="loading-center"><div class="spinner"></div></div>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-body" id="cigcig-thread" style="padding:0;min-height:320px">
          <div style="padding:40px;text-align:center;color:var(--text3)">
            <i class="fas fa-comment-dots" style="font-size:26px;display:block;margin-bottom:10px"></i>
            Soldan bir kullanıcı seç veya arayarak yeni bir CigCig sohbeti başlat.
          </div>
        </div>
      </div>
    </div>`;

  const listBox = $('#cigcig-list');
  const threadBox = $('#cigcig-thread');
  const searchInput = $('#cigcig-search');

  const userRow = (user, meta) => `
    <button type="button" class="cigcig-user-row" data-username="${escHtml(user.username)}"
      style="display:flex;align-items:center;gap:9px;width:100%;padding:8px 9px;border:0;border-radius:9px;background:${cigcigActiveUsername === user.username ? 'var(--surface2)' : 'none'};color:inherit;text-align:left;cursor:pointer">
      ${user.avatar && !user.avatar_removed
        ? `<img src="${escHtml(user.avatar)}" alt="" style="width:32px;height:32px;border-radius:50%;object-fit:cover;flex:0 0 32px" />`
        : '<span style="width:32px;height:32px;border-radius:50%;background:var(--surface2);display:grid;place-items:center;flex:0 0 32px"><i class="fas fa-user"></i></span>'}
      <span style="display:flex;flex-direction:column;min-width:0;flex:1">
        <strong style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(user.nickname || user.username)}</strong>
        <small style="font-size:11.5px;color:var(--text3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(meta || '@' + user.username)}</small>
      </span>
    </button>`;

  async function loadList(search = '') {
    listBox.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    try {
      const data = await adminApi('/cigcig/users' + (search ? `?q=${encodeURIComponent(search)}` : ''));
      if (search) {
        listBox.innerHTML = data.results?.length
          ? data.results.map(user => userRow(user, '@' + user.username)).join('')
          : '<div style="padding:18px;text-align:center;color:var(--text3);font-size:12px">Kullanıcı bulunamadı</div>';
        return;
      }
      listBox.innerHTML = data.conversations?.length
        ? data.conversations.map(row => {
          const unanswered = Number(row.unanswered_count) || 0;
          const seen = Number(row.last_from_system) === 1
            ? (row.last_system_read_at ? '✓✓ görüldü' : '✓ görülmedi')
            : 'kullanıcı yanıtladı';
          return userRow(row, `${seen}${unanswered ? ` · ${unanswered} yeni` : ''}`);
        }).join('')
        : '<div style="padding:18px;text-align:center;color:var(--text3);font-size:12px">Henüz CigCig sohbeti yok. Yukarıdan arayarak başlat.</div>';
    } catch (error) {
      listBox.innerHTML = `<div style="padding:18px;color:var(--red2);font-size:12px">${escHtml(error.message)}</div>`;
    }
  }

  async function loadThread(username) {
    cigcigActiveUsername = username;
    threadBox.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    let data;
    try {
      data = await adminApi(`/cigcig/conversation/${encodeURIComponent(username)}`);
    } catch (error) {
      threadBox.innerHTML = `<div style="padding:24px;color:var(--red2)">${escHtml(error.message)}</div>`;
      return;
    }
    const messages = data.messages || [];
    threadBox.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--border)">
        ${data.target.avatar && !data.target.avatar_removed
          ? `<img src="${escHtml(data.target.avatar)}" alt="" style="width:34px;height:34px;border-radius:50%;object-fit:cover" />`
          : '<span style="width:34px;height:34px;border-radius:50%;background:var(--surface2);display:grid;place-items:center"><i class="fas fa-user"></i></span>'}
        <div style="flex:1;min-width:0">
          <div style="font-weight:700;font-size:14px">${escHtml(data.target.nickname || data.target.username)}</div>
          <div style="font-size:11.5px;color:var(--text3)">@${escHtml(data.target.username)} · CigCig bildirim sohbeti</div>
        </div>
      </div>
      <div id="cigcig-messages" style="padding:14px 16px;display:flex;flex-direction:column;gap:10px;max-height:46vh;overflow-y:auto">
        ${messages.length ? messages.map(message => {
          const fromSystem = message.from_system === true || message.from_system === 't';
          const seen = message.read_at
            ? `<span style="color:var(--green,#4caf50)"><i class="fas fa-check-double"></i> Görüldü · ${escHtml(formatDate(message.read_at))}</span>`
            : '<span style="color:var(--text3)"><i class="fas fa-check"></i> Henüz görülmedi</span>';
          return `<div style="align-self:${fromSystem ? 'flex-end' : 'flex-start'};max-width:78%">
            <div style="padding:9px 12px;border-radius:12px;font-size:13px;line-height:1.5;white-space:pre-wrap;word-break:break-word;background:${fromSystem ? 'rgba(var(--accent-rgb,220,60,60),.16)' : 'var(--surface2)'};border:1px solid var(--border)">
              ${message.reply_to_id && message.reply_content
                ? `<div style="border-left:3px solid var(--border);padding-left:7px;margin-bottom:6px;font-size:11.5px;color:var(--text3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><strong>${escHtml(message.reply_username || '')}</strong>: ${escHtml(String(message.reply_content).slice(0, 80))}</div>`
                : ''}
              ${escHtml(message.content || '')}
            </div>
            <div style="font-size:10.5px;color:var(--text3);margin-top:3px;text-align:${fromSystem ? 'right' : 'left'}">
              ${escHtml(formatDate(message.created_at))}${fromSystem ? ' · ' + seen : ''}
            </div>
          </div>`;
        }).join('') : '<div style="padding:24px;text-align:center;color:var(--text3);font-size:12px">Bu kullanıcıyla henüz mesajlaşma yok. İlk CigCig mesajını aşağıdan gönder.</div>'}
      </div>
      <div style="padding:12px 16px;border-top:1px solid var(--border);display:flex;gap:8px;align-items:flex-end">
        <textarea id="cigcig-input" rows="2" maxlength="5000" placeholder="CigCig olarak mesaj yaz…"
          style="flex:1;padding:9px 12px;border:1px solid var(--border);border-radius:9px;background:var(--surface2);color:var(--text);font-family:inherit;font-size:13px;resize:vertical"></textarea>
        <button class="btn btn-primary" id="cigcig-send"><i class="fas fa-paper-plane"></i> Gönder</button>
      </div>`;

    const messageBox = $('#cigcig-messages');
    if (messageBox) messageBox.scrollTop = messageBox.scrollHeight;

    const input = $('#cigcig-input');
    const sendButton = $('#cigcig-send');
    const send = async () => {
      const content = input.value.trim();
      if (!content) return;
      sendButton.disabled = true;
      try {
        await adminApi(`/cigcig/conversation/${encodeURIComponent(username)}`, {
          method: 'POST',
          body: JSON.stringify({ content })
        });
        input.value = '';
        await loadThread(username);
        loadList(searchInput.value.trim());
      } catch (error) {
        toast(error.message || 'Mesaj gönderilemedi.', 'error');
        sendButton.disabled = false;
      }
    };
    sendButton?.addEventListener('click', send);
    input?.addEventListener('keydown', event => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); send(); }
    });
    [...listBox.querySelectorAll('.cigcig-user-row')].forEach(row => {
      row.style.background = row.dataset.username === username ? 'var(--surface2)' : 'none';
    });
  }

  listBox.addEventListener('click', event => {
    const row = event.target.closest('.cigcig-user-row');
    if (row) loadThread(row.dataset.username);
  });
  let searchTimer = null;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadList(searchInput.value.trim()), 280);
  });
  $('#cigcig-refresh')?.addEventListener('click', () => {
    loadList(searchInput.value.trim());
    if (cigcigActiveUsername) loadThread(cigcigActiveUsername);
  });

  loadList();
  if (cigcigActiveUsername) loadThread(cigcigActiveUsername);
}


// ===== KİTAP SAYFA DÜZENİ VE YENİDEN SAYFALAMA =====
async function setupBookTypographyPanel() {
  const limitInput = $('#book-char-limit');
  const weightInput = $('#book-image-weight');
  const lineInput = $('#book-line-height');
  const spacingInput = $('#book-letter-spacing');
  const report = $('#book-reflow-report');
  if (!limitInput) return;

  try {
    const settings = await adminApi('/settings');
    limitInput.value = settings.book_page_char_limit ?? 1800;
    weightInput.value = settings.book_page_image_weight ?? 600;
    lineInput.value = settings.book_line_height ?? 1.85;
    spacingInput.value = settings.book_letter_spacing ?? 0;
  } catch (error) {
    report.innerHTML = `<div style="color:var(--red2);font-size:12px">Ayarlar okunamadı: ${escHtml(error.message)}</div>`;
  }

  $('#book-typography-save')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    const pairs = [
      ['book_page_char_limit', limitInput.value],
      ['book_page_image_weight', weightInput.value],
      ['book_line_height', lineInput.value],
      ['book_letter_spacing', spacingInput.value]
    ];
    try {
      for (const [key, value] of pairs) {
        await adminApi('/settings', { method: 'POST', body: JSON.stringify({ key, value }) });
      }
      toast('Sayfa düzeni kaydedildi.', 'success');
    } catch (error) {
      toast(error.message || 'Ayarlar kaydedilemedi.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  const renderReport = (data, applied) => {
    const list = (data.books || data.results || []).filter(item => item.changed_pages || item.new_pages || item.ok === false);
    if (!list.length) {
      report.innerHTML = `<div style="padding:12px;border:1px solid var(--border);border-radius:9px;color:var(--text2);font-size:12.5px">
        <i class="fas fa-circle-check" style="color:var(--green,#4caf50)"></i>
        Sınırı aşan sayfa yok; bütün kitaplar güncel sayfa düzenine uyuyor.</div>`;
      return;
    }
    const failed = list.filter(item => item.ok === false);
    report.innerHTML = `
      <div style="padding:12px;border:1px solid var(--border);border-radius:9px">
        <div style="font-size:12.5px;color:var(--text2);margin-bottom:10px">
          ${applied
            ? `<i class="fas fa-circle-check" style="color:var(--green,#4caf50)"></i> <strong>${data.applied_books}</strong> kitap yeniden sayfalandı; ${data.changed_pages} sayfa güncellendi, ${data.new_pages} yeni sayfa eklendi.`
            : `<i class="fas fa-triangle-exclamation" style="color:var(--orange,#f59e0b)"></i> Sınırı aşan sayfası olan <strong>${list.length}</strong> kitap var. Aşağıdaki işlem hiçbir metni silmez: taşan kısım sonraki sayfanın başına aktarılır, sığan sayfalara dokunulmaz.`}
        </div>
        <div style="max-height:260px;overflow:auto;display:flex;flex-direction:column;gap:6px">
          ${list.map(item => `<div style="display:flex;gap:8px;align-items:center;font-size:12px;padding:7px 9px;border:1px solid var(--border);border-radius:7px">
            <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(item.title || ('#' + item.book_id))}</span>
            ${item.ok === false
              ? `<span style="color:var(--red2)">${escHtml(item.error || 'hata')}</span>`
              : `<span style="color:var(--text3)">${item.oversized_pages ?? 0} taşan sayfa · ${item.changed_pages} değişecek · +${item.new_pages} yeni</span>`}
          </div>`).join('')}
        </div>
        ${failed.length ? `<div style="margin-top:10px;font-size:12px;color:var(--red2)">${failed.length} kitap güvenlik kontrolünü geçemedi ve hiç değiştirilmedi.</div>` : ''}
        ${applied ? '' : `<button class="btn btn-primary btn-sm" id="book-reflow-apply" style="margin-top:12px"><i class="fas fa-wand-magic-sparkles"></i> Yeniden sayfala</button>`}
      </div>`;
    if (!applied) $('#book-reflow-apply')?.addEventListener('click', applyReflow);
  };

  async function applyReflow(event) {
    const button = event.currentTarget;
    const confirmed = await CigCigDialogs.confirm(
      'Sınırı aşan sayfaların fazlası sonraki sayfaların başına aktarılacak. Hiçbir metin silinmez; doğrulama başarısız olursa o kitap olduğu gibi kalır. Devam edilsin mi?',
      { title: 'Kitapları yeniden sayfala', confirmText: 'Evet, yeniden sayfala' }
    );
    if (!confirmed) return;
    button.disabled = true;
    button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Yeniden sayfalanıyor...';
    try {
      const result = await adminApi('/books/reflow', { method: 'POST', body: JSON.stringify({}) });
      renderReport(result, true);
      toast(`${result.applied_books} kitap yeniden sayfalandı.`, 'success');
      loadSection('books');
    } catch (error) {
      toast(error.message || 'Yeniden sayfalama yapılamadı.', 'error');
      button.disabled = false;
      button.innerHTML = '<i class="fas fa-wand-magic-sparkles"></i> Yeniden sayfala';
    }
  }

  $('#book-reflow-preview')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    report.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    try {
      renderReport(await adminApi('/books/reflow-preview'), false);
    } catch (error) {
      report.innerHTML = `<div style="color:var(--red2);font-size:12px">${escHtml(error.message || 'Denetim yapılamadı.')}</div>`;
    } finally {
      button.disabled = false;
    }
  });
}

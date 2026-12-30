import './style.css';
import { ArenaGame } from './game.js';
import {
  ARSENAL_ORDER,
  CASE_DEFINITIONS,
  DEFAULT_TEAM_NAMES,
  MOLOTOV,
  MODES,
  SKINS,
  WEAPONS,
  WEAPON_ORDER,
  normalizeTeamNames,
} from './data.js';
import { isTouchDevice, setupTouchControls } from './touchControls.js';
import { weaponIcon } from './weaponIcons.js';
import backgroundMusicUrl from './assets/audio/winter.opus?url';

const sceneContainer = document.querySelector('#scene');
const menuScreen = document.querySelector('#menu-screen');
const gameUI = document.querySelector('#game-ui');
const pauseMenu = document.querySelector('#pause-menu');
const loadingScreen = document.querySelector('#loading-screen');
const loadingMode = document.querySelector('#loading-mode');
const loadingStatus = document.querySelector('#loading-status');
const loadingProgress = document.querySelector('#loading-progress');
const lockHint = document.querySelector('#lock-hint');
const hud = {
  mode: document.querySelector('#hud-mode'),
  objective: document.querySelector('#hud-objective'),
  health: document.querySelector('#hud-health'),
  kills: document.querySelector('#hud-kills'),
  deaths: document.querySelector('#hud-deaths'),
  weapon: document.querySelector('#hud-weapon'),
  weaponSlots: document.querySelector('#hud-weapon-slots'),
  weaponSwitch: document.querySelector('#weapon-switch-button'),
  ammo: document.querySelector('#hud-ammo'),
  message: document.querySelector('#hud-message'),
  profileNickname: document.querySelector('#hud-profile-nickname'),
  profileLevel: document.querySelector('#hud-profile-level'),
  profileCredits: document.querySelector('#hud-profile-credits'),
  teamBlueScore: document.querySelector('#hud-team-blue-score'),
  teamRedScore: document.querySelector('#hud-team-red-score'),
  teamBlueName: document.querySelector('#hud-team-blue-name'),
  teamRedName: document.querySelector('#hud-team-red-name'),
  matchTime: document.querySelector('#hud-match-time'),
  matchCaption: document.querySelector('#hud-match-caption'),
  scoreboard: document.querySelector('#scoreboard'),
  scoreboardSummary: document.querySelector('#scoreboard-summary'),
  scoreboardRows: document.querySelector('#scoreboard-rows'),
  pauseScoreboard: document.querySelector('#pause-scoreboard'),
  pauseScoreboardSummary: document.querySelector('#pause-scoreboard-summary'),
  pauseScoreboardRows: document.querySelector('#pause-scoreboard-rows'),
};

document.body.classList.toggle('touch-device', isTouchDevice);

const STORAGE_KEY = 'taktika-web-profile-v1';
const AUTH_STORAGE_KEY = 'taktika-web-auth-v1';
const AUTH_SESSION_KEY = 'taktika-web-auth-session-v1';
const AUTH_HASH_ITERATIONS = 100000;
const WIN_LEVEL_REWARD = 10000;
const ADMIN_LEVEL_REQUIRED = 1000;
const defaultProfile = () => ({
  nickname: 'Игрок',
  level: 1,
  credits: 2500,
  ownedWeapons: ['pistol'],
  selectedWeapon: 'pistol',
  skins: ['pistol-standard'],
  selectedSkins: { pistol: 'pistol-standard' },
  teamNames: { ...DEFAULT_TEAM_NAMES },
  selectedTeam: 0,
  sensitivity: 1,
  volume: 0.7,
  fullscreen: false,
});

function loadProfile() {
  const fallback = defaultProfile();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || typeof saved !== 'object') return fallback;
    const owned = Array.isArray(saved.ownedWeapons)
      ? saved.ownedWeapons.filter((id) => WEAPON_ORDER.includes(id))
      : ['pistol'];
    if (!owned.includes('pistol')) owned.unshift('pistol');
    const uniqueOwned = [...new Set(owned)];
    const ownedSkins = Array.isArray(saved.skins) ? saved.skins.filter((id) => SKINS[id]) : ['pistol-standard'];
    if (!ownedSkins.includes('pistol-standard')) ownedSkins.unshift('pistol-standard');
    const uniqueSkins = [...new Set(ownedSkins)];
    const selectedSkins = saved.selectedSkins && typeof saved.selectedSkins === 'object' ? { ...saved.selectedSkins } : {};
    for (const [weaponId, skinId] of Object.entries(selectedSkins)) {
      const skin = SKINS[skinId];
      if (!skin || skin.weapon !== weaponId || !uniqueSkins.includes(skinId) || !uniqueOwned.includes(weaponId)) {
        delete selectedSkins[weaponId];
      }
    }
    if (!selectedSkins.pistol) selectedSkins.pistol = 'pistol-standard';
    return {
      nickname: typeof saved.nickname === 'string' && saved.nickname.trim()
        ? saved.nickname.trim().slice(0, 24)
        : fallback.nickname,
      level: Number.isFinite(Number(saved.level)) ? Math.max(1, Math.floor(Number(saved.level))) : fallback.level,
      credits: Number.isFinite(Number(saved.credits)) ? Math.max(0, Math.floor(Number(saved.credits))) : fallback.credits,
      ownedWeapons: uniqueOwned,
      selectedWeapon: uniqueOwned.includes(saved.selectedWeapon) || saved.selectedWeapon === 'molotov'
        ? saved.selectedWeapon
        : 'pistol',
      skins: uniqueSkins,
      selectedSkins,
      teamNames: normalizeTeamNames(saved.teamNames),
      selectedTeam: saved.selectedTeam === 1 ? 1 : 0,
      sensitivity: Math.min(2.5, Math.max(0.3, Number(saved.sensitivity) || 1)),
      volume: Math.min(1, Math.max(0, Number.isFinite(Number(saved.volume)) ? Number(saved.volume) : 0.7)),
      fullscreen: Boolean(saved.fullscreen),
    };
  } catch {
    return fallback;
  }
}

let profile = loadProfile();

function isWeaponOwned(id) {
  // The molotov is a match consumable, not a purchased firearm. It stays in
  // the arsenal without changing the admin arsenal counter or shop balance.
  return id === 'molotov' || profile.ownedWeapons.includes(id);
}

function showcaseStatsTemplate(weapon) {
  if (weapon.throwable) {
    return `<span>ЗАПАС <strong>${MOLOTOV.count}</strong></span><span>БРОСОК <strong>ЛКМ</strong></span>`;
  }
  return `<span>УРОН <strong>${weapon.damage}</strong></span><span>ОБОЙМА <strong>${weapon.magazine}</strong></span>`;
}

function weaponCardStatsTemplate(weapon) {
  if (weapon.throwable) {
    return `<span>Запас <strong>${MOLOTOV.count}</strong></span><span>Бросок <strong>ЛКМ</strong></span><span>Тип <strong>Огонь</strong></span>`;
  }
  return `<span>Урон <strong>${weapon.damage}</strong></span><span>Обойма <strong>${weapon.magazine}</strong></span><span>Запас <strong>${weapon.reserve}</strong></span>`;
}

function canAccessAdmin() {
  return profile.level >= ADMIN_LEVEL_REQUIRED;
}

updateProfileHud();
let activeGame = null;
let loadingSequence = 0;
let currentMode = '';
let pendingMode = '';
let authMode = 'login';
let authBusy = false;
let screenName = 'menu';
let shopMessage = '';
let shopPreviewWeapon = '';
let caseMessage = '';
let adminMessage = '';
let adminMessageType = 'success';
let adminBalanceMessage = '';
let adminBalanceMessageType = 'success';
let adminLevelMessage = '';
let adminLevelMessageType = 'success';
let notice = '';
const backgroundMusic = new Audio(backgroundMusicUrl);
backgroundMusic.loop = true;
backgroundMusic.preload = 'auto';
backgroundMusic.volume = 0.18 * profile.volume;
let musicEnabled = false;

function updateMusicButton() {
  const button = menuScreen.querySelector('[data-action="toggle-music"]');
  if (!button) return;
  button.textContent = musicEnabled ? '⏸ Музыка вкл.' : '▶︎ Музыка';
  button.setAttribute('aria-pressed', String(musicEnabled));
}

function setMusicEnabled(enabled) {
  musicEnabled = enabled;
  if (enabled) {
    backgroundMusic.play().catch(() => {
      musicEnabled = false;
      updateMusicButton();
      notice = 'Браузер не разрешил воспроизведение музыки.';
    });
  } else {
    backgroundMusic.pause();
  }
  updateMusicButton();
}

function updateProfileHud() {
  if (!hud.profileNickname || !hud.profileLevel || !hud.profileCredits) return;
  hud.profileNickname.textContent = profile.nickname;
  hud.profileNickname.title = profile.nickname;
  hud.profileLevel.textContent = String(profile.level);
  hud.profileCredits.textContent = String(profile.credits);
}

function saveProfile() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // The game still works when storage is disabled by the browser.
  }
  updateProfileHud();
}

function normalizeAuthNickname(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 24);
}

function authNicknameKey(value) {
  return normalizeAuthNickname(value).toLocaleLowerCase();
}

function readAuthAccount() {
  try {
    const saved = JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY));
    if (!saved || typeof saved !== 'object') return null;
    const nickname = normalizeAuthNickname(saved.nickname);
    if (!nickname || typeof saved.salt !== 'string' || typeof saved.passwordHash !== 'string') return null;
    const savedIterations = Number(saved.iterations);
    return {
      nickname,
      nicknameKey: authNicknameKey(nickname),
      salt: saved.salt,
      passwordHash: saved.passwordHash,
      iterations: Number.isFinite(savedIterations) && savedIterations >= 1000
        ? Math.floor(savedIterations)
        : AUTH_HASH_ITERATIONS,
    };
  } catch {
    return null;
  }
}

function readAuthSession() {
  try {
    return sessionStorage.getItem(AUTH_SESSION_KEY);
  } catch {
    return null;
  }
}

function clearAuthSession() {
  try {
    sessionStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // Authentication is still required on the next load when storage is blocked.
  }
}

function createAuthSalt() {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Браузер не поддерживает безопасную авторизацию.');
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hashAuthPassword(password, salt, iterations = AUTH_HASH_ITERATIONS) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Браузер не поддерживает безопасную авторизацию.');
  }
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await globalThis.crypto.subtle.deriveBits({
    name: 'PBKDF2',
    salt: encoder.encode(salt),
    iterations,
    hash: 'SHA-256',
  }, key, 256);
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function applyAuthenticatedProfile(account) {
  if (profile.nickname === defaultProfile().nickname && profile.nickname !== account.nickname) {
    profile.nickname = account.nickname;
    saveProfile();
  }
}

function startAuthenticatedSession(account) {
  try {
    sessionStorage.setItem(AUTH_SESSION_KEY, account.nickname);
  } catch {
    // The current tab can continue even when session storage is unavailable.
  }
  applyAuthenticatedProfile(account);
  showMainMenu();
}

function initializeAuth() {
  const account = readAuthAccount();
  const session = readAuthSession();
  if (account && session && authNicknameKey(session) === account.nicknameKey) {
    startAuthenticatedSession(account);
    return;
  }
  clearAuthSession();
  showAuth(account ? 'login' : 'register');
}

function destroyGame() {
  loadingSequence += 1;
  loadingScreen.classList.add('hidden');
  if (activeGame) {
    activeGame.destroy();
    activeGame = null;
  }
  pauseMenu.classList.add('hidden');
  lockHint.classList.add('hidden');
  hud.scoreboard.classList.add('hidden');
  hud.pauseScoreboard.classList.add('hidden');
  document.body.classList.remove('scoreboard-open');
}

function snowfallTemplate() {
  const flakes = Array.from({ length: 30 }, (_, index) => {
    const left = (index * 47 + 13) % 100;
    const size = 8 + (index % 4) * 3;
    const duration = 9 + (index % 5) * 2;
    const delay = -((index % 9) * 1.4);
    const drift = index % 2 === 0 ? 28 : -28;
    const reverseDrift = -drift;
    const symbol = index % 4 === 0 ? '✦' : '❄';
    return `<span class="snowflake" style="--left:${left}%;--size:${size}px;--duration:${duration}s;--delay:${delay}s;--drift:${drift}px;--drift-reverse:${reverseDrift}px">${symbol}</span>`;
  }).join('');
  return `<div class="snowfall" aria-hidden="true">${flakes}</div>`;
}

function garlandTemplate() {
  const colors = ['#ffd166', '#ff6b6b', '#65dda4', '#55c7ed', '#b28cff'];
  const wire = Array.from({ length: 8 }, (_, index) => `Q${index * 150 + 75} 78 ${(index + 1) * 150} 18`).join(' ');
  const bulbs = Array.from({ length: 16 }, (_, index) => {
    const x = 40 + index * 72;
    const t = (x % 150) / 150;
    const y = 18 + 120 * t * (1 - t);
    const color = colors[index % colors.length];
    const delay = (index % 5) * 0.32;
    return `<g class="garland-bulb" style="--delay:${delay}s;--bulb-color:${color}" transform="translate(${x} ${y})">
      <line x1="0" y1="0" x2="0" y2="8" stroke="#bec8d5" stroke-opacity=".45" stroke-width="2" vector-effect="non-scaling-stroke" />
      <circle class="garland-halo" cx="0" cy="13" r="15" fill="${color}" />
      <circle class="garland-core" cx="0" cy="13" r="5" fill="${color}" />
      <circle cx="-1.5" cy="11" r="1.4" fill="#ffffff" fill-opacity=".85" />
    </g>`;
  }).join('');
  return `<svg class="garland" viewBox="0 0 1200 100" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 18 ${wire}" fill="none" stroke="#bec8d5" stroke-opacity=".38" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke" />
    ${bulbs}
  </svg>`;
}

function showMenu(content, name) {
  destroyGame();
  screenName = name;
  sceneContainer.classList.add('hidden');
  gameUI.classList.add('hidden');
  menuScreen.classList.remove('hidden');
  menuScreen.innerHTML = content;
  menuScreen.querySelectorAll('.topline').forEach((line) => {
    line.innerHTML = garlandTemplate();
  });
  updateMusicButton();
  menuScreen.insertAdjacentHTML('afterbegin', snowfallTemplate());
  menuScreen.scrollTop = 0;
}

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (character) => entities[character]);
}

function mainMenuTemplate() {
  const currentWeaponId = WEAPONS[profile.selectedWeapon] ? profile.selectedWeapon : 'pistol';
  const currentWeapon = WEAPONS[currentWeaponId];
  const currentSkin = SKINS[profile.selectedSkins[currentWeaponId]];
  const showcaseColor = currentSkin?.cssColor || currentWeapon.cssColor;
  return `
    <div class="menu-shell">
      <div class="topline"></div>
      <div class="brand-row">
        <div class="brand">
          <h1>Counter Strike 2.33 <span>WEB</span></h1>
          <p>Выбирай режим. Стреляй. Побеждай.</p>
        </div>
        <div class="version">
          <button class="button music-button" data-action="toggle-music" aria-pressed="false" title="Winter — Alexander Nakarada · CC BY 4.0">▶︎ Музыка</button>
          <span>BROWSER BUILD · v0.1</span>
        </div>
      </div>
      ${notice ? `<div class="shop-message">${notice}</div>` : ''}
      <div class="menu-grid">
        <div class="menu-actions">
          <button class="button primary" data-action="play">Играть</button>
          <div class="menu-button-grid">
            <button class="button secondary" data-action="shop">Магазин</button>
            <button class="button secondary" data-action="inventory">Инвентарь</button>
            <button class="button secondary menu-switch-weapon" data-action="switch-weapon">Смена оружия и молотова</button>
            <button class="button secondary" data-action="cases">Кейсы</button>
            <button class="button secondary" data-action="settings">Настройки</button>
            ${canAccessAdmin() ? '<button class="button secondary admin-menu-button" data-action="admin">Админ-панель</button>' : ''}
          </div>
        </div>
        <aside class="info-card menu-showcase" style="--card-color:${showcaseColor}" aria-label="Holographic arsenal">
          <div class="menu-showcase-visual" aria-hidden="true">
            <span class="menu-showcase-grid"></span>
            <span class="menu-showcase-orbit menu-showcase-orbit-a"></span>
            <span class="menu-showcase-orbit menu-showcase-orbit-b"></span>
            <span class="menu-showcase-weapon">${weaponIcon(currentWeaponId)}</span>
            <span class="menu-showcase-scan"></span>
            <span class="menu-showcase-label">ARSENAL // ONLINE</span>
            <span class="menu-showcase-model">${currentWeapon.shortName}</span>
          </div>
          <div class="menu-showcase-copy">
            <div class="eyebrow">ТЕКУЩИЙ ЗАГРУЗ</div>
            <h2>${currentWeapon.name}</h2>
            <p>${currentWeapon.throwable ? `Запас: ${MOLOTOV.count} шт. на раунд` : currentSkin ? currentSkin.name : 'Стандартный скин'}</p>
            <div class="menu-showcase-stats">
              ${showcaseStatsTemplate(currentWeapon)}
            </div>
          </div>
          <div class="menu-profile" role="group" aria-label="Профиль игрока">
            <div class="menu-profile-heading">ПРОФИЛЬ</div>
            <div class="menu-profile-nickname">${escapeHtml(profile.nickname)}</div>
            <div class="menu-profile-stats">
              <span>УРОВЕНЬ <strong>${profile.level}</strong></span>
              <span>БАЛАНС <strong>${profile.credits}</strong> кр.</span>
            </div>
          </div>
          <div class="info-note">Браузерная 3D-версия с локальным профилем.<br />Для игры нужна клавиатура и мышь.</div>
        </aside>
      </div>
    </div>`;
}

function showMainMenu(message = '') {
  currentMode = '';
  pendingMode = '';
  notice = message;
  showMenu(mainMenuTemplate(), 'menu');
}

function showAuth(mode = authMode, message = '') {
  const account = readAuthAccount();
  const registering = mode === 'register';
  authMode = registering ? 'register' : 'login';
  const nickname = account?.nickname || profile.nickname;
  showMenu(`
    <div class="menu-shell auth-shell">
      <div class="topline"></div>
      <section class="auth-card" aria-labelledby="auth-title">
        <div class="eyebrow">Counter Strike 2.33 / WEB</div>
        <h1 id="auth-title">${registering ? 'РЕГИСТРАЦИЯ' : 'ВХОД В ИГРУ'}</h1>
        <p>${registering ? 'Создайте локальный аккаунт, чтобы начать игру.' : 'Введите никнейм и пароль, чтобы продолжить.'}</p>
        <form id="auth-form" class="auth-form">
          <label for="auth-nickname">Никнейм</label>
          <input id="auth-nickname" name="nickname" type="text" maxlength="24" required autocomplete="username" value="${escapeHtml(nickname)}" />
          <label for="auth-password">Пароль</label>
          <input id="auth-password" name="password" type="password" required autocomplete="${registering ? 'new-password' : 'current-password'}" />
          <div id="auth-message" class="auth-message ${message ? 'error' : 'hidden'}" role="alert">${escapeHtml(message)}</div>
          <button class="button primary" type="submit">${registering ? 'Создать аккаунт' : 'Войти'}</button>
        </form>
        <div class="auth-switch">
          <span>${registering ? 'Уже есть аккаунт?' : account ? 'Нужен другой аккаунт?' : 'Нет аккаунта?'}</span>
          <button type="button" class="button secondary" data-action="auth-switch">${registering ? 'Войти' : 'Регистрация'}</button>
        </div>
        <p class="auth-note">${registering && account ? 'В этом браузере уже есть локальный аккаунт. Новая регистрация заменит его после подтверждения; игровой прогресс сохранится.' : 'Локальная авторизация работает в этом браузере. Пароль сохраняется только в виде PBKDF2-хеша; игровой прогресс остаётся в локальном профиле.'}</p>
      </section>
    </div>`, 'auth');
}

function showAuthError(message) {
  const element = menuScreen.querySelector('#auth-message');
  if (element) {
    element.textContent = message;
    element.className = 'auth-message error';
  }
}

async function handleAuthSubmit(form) {
  if (authBusy) return;
  const nickname = normalizeAuthNickname(form.elements.nickname.value);
  const password = form.elements.password.value;
  if (!nickname || !password) {
    showAuthError('Заполните никнейм и пароль.');
    return;
  }
  const mode = authMode;
  const submitButton = form.querySelector('[type="submit"]');
  authBusy = true;
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = 'Проверка...';
  }
  try {
    const account = readAuthAccount();
    if (mode === 'register') {
      if (account && !globalThis.confirm(
        'В этом браузере уже есть локальный аккаунт. Заменить его новым? Игровой прогресс сохранится.',
      )) {
        showAuthError('Регистрация отменена. Существующий аккаунт не изменён.');
        return;
      }
      const salt = createAuthSalt();
      const passwordHash = await hashAuthPassword(password, salt);
      const newAccount = {
        nickname,
        nicknameKey: authNicknameKey(nickname),
        salt,
        passwordHash,
        iterations: AUTH_HASH_ITERATIONS,
      };
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(newAccount));
      startAuthenticatedSession(newAccount);
    } else {
      if (!account) {
        showAuthError('Аккаунт не найден. Создайте его через «Создать аккаунт».');
        return;
      }
      if (account.nicknameKey !== authNicknameKey(nickname)) {
        showAuthError('Неверный никнейм или пароль.');
        return;
      }
      const passwordHash = await hashAuthPassword(password, account.salt, account.iterations);
      if (passwordHash !== account.passwordHash) {
        showAuthError('Неверный никнейм или пароль.');
        return;
      }
      startAuthenticatedSession(account);
    }
  } catch {
    showAuthError('Не удалось выполнить авторизацию. Проверьте хранилище браузера и попробуйте снова.');
  } finally {
    authBusy = false;
    if (submitButton?.isConnected) {
      submitButton.disabled = false;
      submitButton.textContent = mode === 'register' ? 'Создать аккаунт' : 'Войти';
    }
  }
}

function showModes() {
  pendingMode = '';
  const cards = Object.entries(MODES).map(([id, mode], index) => `
    <article class="mode-card">
      <div>
        <span class="mode-number">РЕЖИМ 0${index + 1}</span>
        <button class="button ${index === 0 ? 'primary' : 'secondary'}" data-action="start" data-mode="${id}">${mode.name}</button>
      </div>
      <p>${mode.description}</p>
    </article>`).join('');
  showMenu(`
    <div class="menu-shell">
      <div class="topline"></div>
      <div class="page-header">
        <div class="eyebrow">Counter Strike 2.33 / ВЫБОР МАТЧА</div>
        <h1>ВЫБЕРИ РЕЖИМ</h1>
        <p>После выбора режима укажите, за какую команду вы хотите играть.</p>
      </div>
      <div class="mode-list">${cards}</div>
      <button class="button secondary back-button" data-action="menu">← Назад</button>
    </div>`, 'modes');
}

function showTeamSelection(mode) {
  if (!MODES[mode]) return;
  pendingMode = mode;
  const modeData = MODES[mode];
  const teamChoice = (team) => {
    const selected = profile.selectedTeam === team;
    const blue = team === 0;
    return `
      <button type="button" class="team-choice ${blue ? 'team-choice-blue' : 'team-choice-red'} ${selected ? 'selected' : ''}"
        data-action="select-team" data-mode="${mode}" data-team="${team}" aria-pressed="${selected}">
        <span class="team-choice-dot" aria-hidden="true"></span>
        <span class="team-choice-copy">
          <strong>${escapeHtml(blue ? profile.teamNames.blue : profile.teamNames.red)}</strong>
          <small>${blue ? 'Синие' : 'Красные'} · войти за эту команду</small>
        </span>
        <span class="team-choice-check" aria-hidden="true">${selected ? '✓' : ''}</span>
      </button>`;
  };
  showMenu(`
    <div class="menu-shell team-selection-shell">
      <div class="topline"></div>
      <div class="page-header">
        <div class="eyebrow">Counter Strike 2.33 / ${escapeHtml(modeData.name)}</div>
        <h1>ЗА КОМАНДУ?</h1>
        <p>${escapeHtml(modeData.name)} · выберите сторону, чтобы начать матч.</p>
      </div>
      <section class="team-select-card" aria-label="Выбор команды перед матчем">
        <div class="eyebrow">ВОЙТИ ЗА КОМАНДУ</div>
        <div class="team-choice-grid">${teamChoice(0)}${teamChoice(1)}</div>
        <p class="team-selection-hint">Нажатие на команду сразу запустит матч. Выбор сохранится в профиле.</p>
      </section>
      <button class="button secondary back-button" data-action="play">← К режимам</button>
    </div>`, 'team-selection');
}

function showShop() {
  if (!WEAPONS[shopPreviewWeapon]) {
    shopPreviewWeapon = WEAPONS[profile.selectedWeapon] ? profile.selectedWeapon : 'pistol';
  }
  const previewWeapon = WEAPONS[shopPreviewWeapon];
  const previewOwned = isWeaponOwned(shopPreviewWeapon);
  const previewSelected = profile.selectedWeapon === shopPreviewWeapon;
  const previewLabel = previewSelected ? 'Выбрано' : previewOwned ? 'Выбрать' : `Купить · ${previewWeapon.price} кр.`;
  const previewTabs = ARSENAL_ORDER.map((id) => {
    const weapon = WEAPONS[id];
    const active = id === shopPreviewWeapon;
    return `<button type="button" class="shop-preview-tab ${active ? 'active' : ''}" style="--card-color:${weapon.cssColor}" data-action="shop-preview" data-weapon="${id}" aria-pressed="${active}">${weaponIcon(id)}<span>${weapon.shortName}</span></button>`;
  }).join('');
  showMenu(`
    <div class="menu-shell">
      <div class="topline"></div>
      <div class="page-header shop-heading">
        <div><div class="eyebrow">Counter Strike 2.33 / ЭКИПИРОВКА</div><h1>МАГАЗИН</h1></div>
        <div class="shop-balance">Кредиты: ${profile.credits}</div>
      </div>
      <div class="shop-message">${shopMessage}</div>
      <section class="shop-showcase" style="--card-color:${previewWeapon.cssColor}" aria-label="Holographic weapon showcase">
        <div class="shop-showcase-main">
          <div class="menu-showcase-visual shop-showcase-visual" aria-hidden="true">
            <span class="menu-showcase-grid"></span>
            <span class="menu-showcase-orbit menu-showcase-orbit-a"></span>
            <span class="menu-showcase-orbit menu-showcase-orbit-b"></span>
            <span class="menu-showcase-weapon">${weaponIcon(shopPreviewWeapon)}</span>
            <span class="menu-showcase-scan"></span>
            <span class="menu-showcase-label">ARSENAL // ONLINE</span>
            <span class="menu-showcase-model">${previewWeapon.shortName}</span>
          </div>
          <div class="shop-showcase-copy">
            <div class="eyebrow">ARSENAL // PREVIEW</div>
            <h2>${previewWeapon.name}</h2>
            <p>${previewWeapon.description}</p>
            <div class="menu-showcase-stats">
              ${showcaseStatsTemplate(previewWeapon)}
            </div>
            <div class="shop-showcase-purchase">
              <span class="shop-showcase-price">${previewWeapon.throwable ? `${MOLOTOV.count} ШТ. В МАТЧЕ` : previewOwned ? 'УЖЕ В ИНВЕНТАРЕ' : `${previewWeapon.price} КРЕДИТОВ`}</span>
              <button class="button ${previewOwned ? 'secondary' : 'primary'} shop-showcase-buy" data-action="shop-preview-buy" data-weapon="${shopPreviewWeapon}" ${previewSelected ? 'disabled' : ''}>${previewLabel}</button>
            </div>
          </div>
        </div>
        <div class="shop-preview-tabs" role="group" aria-label="Выбор оружия для витрины">${previewTabs}</div>
      </section>
      <button class="button secondary back-button" data-action="menu">← Назад</button>
    </div>`, 'shop');
}

function buyOrSelectWeapon(id) {
  if (!WEAPONS[id]) return;
  shopPreviewWeapon = id;
  if (isWeaponOwned(id)) {
    profile.selectedWeapon = id;
    shopMessage = `Оружие выбрано: ${WEAPONS[id].name}`;
  } else {
    const price = WEAPONS[id].price;
    if (profile.credits < price) {
      shopMessage = 'Недостаточно кредитов. Заверши матч, чтобы получить награды.';
    } else {
      profile.credits -= price;
      profile.ownedWeapons.push(id);
      profile.selectedWeapon = id;
      shopMessage = `Куплено: ${WEAPONS[id].name}`;
    }
  }
  saveProfile();
  showShop();
}

function showInventory() {
  const ownedWeaponIds = ARSENAL_ORDER.filter((id) => isWeaponOwned(id));
  const ownedSkins = Object.values(SKINS).filter((skin) => profile.skins.includes(skin.id));
  const currentWeaponId = WEAPONS[profile.selectedWeapon] ? profile.selectedWeapon : 'pistol';
  const currentWeapon = WEAPONS[currentWeaponId];
  const currentSkin = SKINS[profile.selectedSkins[currentWeaponId]]
    || Object.values(SKINS).find((skin) => skin.weapon === currentWeaponId && skin.default);
  const weaponCards = ownedWeaponIds.map((id) => {
    const weapon = WEAPONS[id];
    const selected = profile.selectedWeapon === id;
    const activeSkin = SKINS[profile.selectedSkins[id]]
      || Object.values(SKINS).find((skin) => skin.weapon === id && skin.default);
    return `
      <article class="inventory-card weapon-card collection-card ${selected ? 'equipped' : ''}" style="--card-color:${weapon.cssColor}" data-weapon-card="${id}">
        <div class="collection-card-art inventory-card-art" aria-hidden="true">
          <span class="inventory-card-icon">${weaponIcon(id)}</span>
          <span class="collection-card-art-weapon">${weapon.shortName}</span>
          ${selected ? '<span class="inventory-equipped-badge">В загрузе</span>' : ''}
        </div>
        <div class="collection-card-content">
          <div class="collection-card-meta">
            <span class="weapon-type-badge">${weapon.type || (weapon.automatic ? 'АВТОМАТ' : 'ПИСТОЛЕТ')}</span>
            <span class="collection-card-weapon">${weapon.shortName}</span>
          </div>
          <h3 class="collection-card-title">${weapon.name}</h3>
          <p class="weapon-card-description">${weapon.description}</p>
          <div class="weapon-card-stats">
            ${weaponCardStatsTemplate(weapon)}
          </div>
          <p class="inventory-card-skin">${weapon.throwable ? `Запас: <strong>${MOLOTOV.count} шт. на раунд</strong>` : `Скин: <strong>${activeSkin?.name || 'Стандартный'}</strong>`}</p>
          <button class="button small collection-card-button ${selected ? 'primary' : 'secondary'}" data-action="equip-weapon" data-weapon="${id}" aria-pressed="${selected}" ${selected ? 'disabled' : ''}>${selected ? 'Экипировано' : 'Экипировать'}</button>
        </div>
      </article>`;
  }).join('');
  const skinCards = ownedSkins.map((skin) => {
    const weapon = WEAPONS[skin.weapon];
    const canEquip = isWeaponOwned(skin.weapon);
    const equipped = profile.selectedSkins[skin.weapon] === skin.id;
    const label = equipped ? 'Экипировано' : canEquip ? 'Экипировать' : `Нужно ${weapon.shortName}`;
    return `
      <article class="inventory-card skin-card collection-card ${equipped ? 'equipped' : ''}" style="--card-color:${skin.cssColor}" data-skin-card="${skin.id}">
        <div class="skin-card-art collection-card-art" aria-hidden="true">
          <span class="skin-card-weapon-icon">${weaponIcon(skin.weapon)}</span>
          <span class="skin-card-swatch"></span>
          <span class="skin-card-art-weapon collection-card-art-weapon">${weapon.shortName}</span>
        </div>
        <div class="skin-card-content collection-card-content">
          <div class="skin-card-meta collection-card-meta">
            <span class="rarity-badge ${skin.rarity}">${skin.rarityName}</span>
            <span class="skin-card-weapon collection-card-weapon">${weapon.shortName}</span>
          </div>
          <h3 class="collection-card-title">${skin.name}</h3>
          <p class="skin-card-note">${canEquip ? 'Доступен для экипировки' : `Нужно ${weapon.shortName} в магазине`}</p>
          <button class="button small collection-card-button ${equipped ? 'primary' : 'secondary'}" data-action="equip-skin" data-skin="${skin.id}" aria-pressed="${equipped}" ${!canEquip || equipped ? 'disabled' : ''}>${label}</button>
        </div>
      </article>`;
  }).join('');
  showMenu(`
    <div class="menu-shell inventory-shell">
      <div class="topline"></div>
      <div class="page-header inventory-header">
        <div><div class="eyebrow">Counter Strike 2.33 / КОЛЛЕКЦИЯ</div><h1>ИНВЕНТАРЬ</h1><p>Выбери оружие и скин для следующего матча.</p></div>
        <div class="inventory-balance"><span>БАЛАНС</span><strong>${profile.credits} кр.</strong></div>
      </div>
      <section class="inventory-loadout" style="--card-color:${currentWeapon.cssColor}" aria-label="Текущий загруз">
        <div class="inventory-loadout-art" aria-hidden="true">
          <span class="inventory-loadout-icon">${weaponIcon(currentWeaponId)}</span>
          <span class="collection-card-art-weapon">${currentWeapon.shortName}</span>
        </div>
        <div class="inventory-loadout-copy">
          <div class="eyebrow">ТЕКУЩИЙ ЗАГРУЗ</div>
          <h2>${currentWeapon.name}</h2>
          <p>${currentWeapon.throwable ? `Запас: ${MOLOTOV.count} шт. на раунд` : currentSkin ? `Скин: ${currentSkin.name}` : 'Стандартный скин'}</p>
        </div>
        <div class="inventory-loadout-stats">
          ${showcaseStatsTemplate(currentWeapon)}
        </div>
      </section>
      <div class="inventory-section-heading">
        <h2 class="section-title">ОРУЖИЕ</h2>
        <span>${ownedWeaponIds.length} из ${ARSENAL_ORDER.length}</span>
      </div>
      <div class="inventory-list weapon-grid">${weaponCards || '<div class="inventory-empty">Оружия пока нет.</div>'}</div>
      <div class="inventory-section-heading">
        <h2 class="section-title">СКИНЫ</h2>
        <span>${ownedSkins.length} в коллекции</span>
      </div>
      <div class="skin-grid">${skinCards || '<div class="inventory-empty">Скинов пока нет. Откройте кейс, чтобы пополнить коллекцию.</div>'}</div>
      <p class="inventory-note">Экипированное оружие и скин будут использоваться в следующем матче.</p>
      <div class="result-actions back-actions">
        <button class="button secondary" data-action="menu">← Назад</button>
        <button class="button secondary" data-action="shop">Магазин оружия</button>
        <button class="button primary" data-action="cases">Открыть кейсы</button>
      </div>
    </div>`, 'inventory');
}

function equipWeapon(id) {
  if (!isWeaponOwned(id) || !WEAPONS[id]) return;
  profile.selectedWeapon = id;
  saveProfile();
  showInventory();
}

function switchPurchasedWeapon() {
  const ownedWeaponIds = ARSENAL_ORDER.filter((id) => isWeaponOwned(id));
  if (ownedWeaponIds.length < 2) {
    const currentWeapon = WEAPONS[profile.selectedWeapon] || WEAPONS.pistol;
    showMainMenu(`Куплено только: ${currentWeapon.name}. Купите другое оружие в магазине.`);
    return;
  }
  const currentIndex = ownedWeaponIds.indexOf(profile.selectedWeapon);
  const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % ownedWeaponIds.length;
  profile.selectedWeapon = ownedWeaponIds[nextIndex];
  saveProfile();
  showMainMenu(`Текущее оружие: ${WEAPONS[profile.selectedWeapon].name}. В матче переключай цифрами или колесом мыши.`);
}

function equipSkin(id) {
  const skin = SKINS[id];
  if (!skin || !profile.skins.includes(id) || !isWeaponOwned(skin.weapon)) return;
  profile.selectedSkins[skin.weapon] = id;
  profile.selectedWeapon = skin.weapon;
  saveProfile();
  showInventory();
}

function showCases() {
  const cards = CASE_DEFINITIONS.map((caseDefinition) => {
    const rewards = caseDefinition.rewards.map((id) => {
      const skin = SKINS[id];
      const weapon = WEAPONS[skin.weapon];
      return `<span class="case-reward" style="--card-color:${weapon.cssColor}"><span class="case-reward-icon">${weaponIcon(skin.weapon)}</span><span style="color:${skin.cssColor}">${skin.name}</span></span>`;
    }).join('');
    return `
      <article class="case-card">
        <div><div class="eyebrow">CASE / ${caseDefinition.id === 'elite-case' ? 'ELITE' : 'DUST'}</div><h3>${caseDefinition.name}</h3><p>${caseDefinition.description}</p><div class="case-rewards">${rewards}</div></div>
        <div class="case-buy"><strong>${caseDefinition.price}</strong><span>кредитов</span><button class="button primary" data-action="open-case" data-case="${caseDefinition.id}">Открыть кейс</button></div>
      </article>`;
  }).join('');
  showMenu(`
    <div class="menu-shell">
      <div class="topline"></div>
      <div class="page-header shop-heading">
        <div><div class="eyebrow">Counter Strike 2.33 / УДАЧА</div><h1>КЕЙСЫ</h1><p>Открывай кейсы и пополняй инвентарь скинами.</p></div>
        <div class="shop-balance">Кредиты: ${profile.credits}</div>
      </div>
      <div class="shop-message">${caseMessage}</div>
      <div class="case-list">${cards}</div>
      <div class="result-actions back-actions"><button class="button secondary" data-action="menu">← Назад</button><button class="button secondary" data-action="inventory">Мой инвентарь</button></div>
    </div>`, 'cases');
}

function openCase(caseId) {
  const caseDefinition = CASE_DEFINITIONS.find((item) => item.id === caseId);
  if (!caseDefinition) return;
  if (profile.credits < caseDefinition.price) {
    caseMessage = 'Недостаточно кредитов для этого кейса. Заверши матч, чтобы получить награды.';
    showCases();
    return;
  }
  const rewardId = caseDefinition.rewards[Math.floor(Math.random() * caseDefinition.rewards.length)];
  const duplicate = profile.skins.includes(rewardId);
  const refund = duplicate ? Math.floor(caseDefinition.price * 0.25) : 0;
  profile.credits -= caseDefinition.price;
  if (duplicate) profile.credits += refund;
  else profile.skins.push(rewardId);
  caseMessage = '';
  saveProfile();
  showCaseResult(caseDefinition, rewardId, duplicate, refund);
}

function showCaseResult(caseDefinition, rewardId, duplicate, refund) {
  const reward = SKINS[rewardId];
  const canEquip = isWeaponOwned(reward.weapon);
  const rewardNote = duplicate
    ? `Дубль обменян на +${refund} кредитов.`
    : canEquip
      ? 'Скин добавлен в инвентарь и доступен для экипировки.'
      : `Скин добавлен в инвентарь. Купи ${WEAPONS[reward.weapon].shortName} в магазине, чтобы экипировать его.`;
  showMenu(`
    <div class="menu-shell">
      <div class="topline"></div>
      <div class="page-header"><div class="eyebrow">КЕЙС ОТКРЫТ</div><h1>${caseDefinition.name}</h1></div>
      <div class="case-result-card" style="border-color:${reward.cssColor}">
        <span class="skin-swatch large" style="background:${reward.cssColor}"></span>
        <div class="eyebrow">${duplicate ? 'ДУБЛЬ' : 'НОВЫЙ СКИН'}</div>
        <h2 style="color:${reward.cssColor}">${reward.name}</h2>
        <p>${reward.rarityName} · ${WEAPONS[reward.weapon].name}</p>
        <div class="reward-note">${rewardNote}</div>
        <div class="result-actions">
          <button class="button primary" data-action="open-case" data-case="${caseDefinition.id}">Открыть ещё · ${caseDefinition.price}</button>
          <button class="button secondary" data-action="inventory">В инвентарь</button>
          <button class="button secondary" data-action="menu">В меню</button>
        </div>
      </div>
    </div>`, 'case-result');
}

function showSettings() {
  showMenu(`
    <div class="menu-shell">
      <div class="topline"></div>
      <div class="page-header">
        <div class="eyebrow">Counter Strike 2.33 / ПАРАМЕТРЫ</div>
        <h1>НАСТРОЙКИ</h1>
        <p>Изменения сохраняются в этом браузере.</p>
      </div>
      <div id="settings-notice" class="shop-message">${notice}</div>
      <div class="settings-card">
        <div class="setting">
          <label for="nickname">Никнейм</label>
          <input id="nickname" data-setting="nickname" type="text" maxlength="24" autocomplete="nickname" />
          <span></span>
        </div>
        <div class="setting team-name-setting">
          <label for="team-blue-name">Название синей команды</label>
          <input id="team-blue-name" data-setting="team-blue" type="text" maxlength="24" autocomplete="off" value="${escapeHtml(profile.teamNames.blue)}" />
          <span class="team-name-hint team-name-blue">СИНИЕ</span>
        </div>
        <div class="setting team-name-setting">
          <label for="team-red-name">Название красной команды</label>
          <input id="team-red-name" data-setting="team-red" type="text" maxlength="24" autocomplete="off" value="${escapeHtml(profile.teamNames.red)}" />
          <span class="team-name-hint team-name-red">КРАСНЫЕ</span>
        </div>
        <div class="setting">
          <label for="sensitivity">Чувствительность мыши</label>
          <input id="sensitivity" data-setting="sensitivity" type="range" min="0.3" max="2.5" step="0.1" value="${profile.sensitivity}" />
          <output data-output="sensitivity">× ${Number(profile.sensitivity).toFixed(1)}</output>
        </div>
        <div class="setting">
          <label for="volume">Громкость</label>
          <input id="volume" data-setting="volume" type="range" min="0" max="1" step="0.05" value="${profile.volume}" />
          <output data-output="volume">${Math.round(profile.volume * 100)} %</output>
        </div>
        <div class="setting">
          <span>Полноэкранный режим</span>
          <label class="check-setting"><input data-setting="fullscreen" type="checkbox" ${profile.fullscreen ? 'checked' : ''} /> Включить</label>
          <span></span>
        </div>
        <p class="controls-note">Названия команд появятся в HUD, таблице счёта и результате матча. По умолчанию красные — Террористы, синие — Спецназ.<br />Управление: WASD — движение, мышь — обзор, Shift — медленная ходьба, Space — прыжок, Tab — счёт, LMB — огонь, R — перезарядка, E — действие, 1–4 — купленное оружие, колесо — смена оружия, G — молотов, F — осмотр, P / Esc — пауза с таблицей игроков.<br />Если браузер блокирует захват курсора, зажми левую кнопку мыши на арене и двигай мышью.</p>
      </div>
      <button class="button secondary back-button" data-action="menu">← Назад</button>
    </div>`, 'settings');
  const nicknameInput = menuScreen.querySelector('#nickname');
  if (nicknameInput) nicknameInput.value = profile.nickname;
}

function setAdminMessage(message, type = 'success', target = 'weapon') {
  if (target === 'balance') {
    adminBalanceMessage = message;
    adminBalanceMessageType = type;
  } else if (target === 'level') {
    adminLevelMessage = message;
    adminLevelMessageType = type;
  } else {
    adminMessage = message;
    adminMessageType = type;
  }
  const selector = target === 'balance'
    ? '#admin-balance-message'
    : target === 'level' ? '#admin-level-message' : '#admin-message';
  const element = menuScreen.querySelector(selector);
  if (element) {
    element.textContent = message;
    element.className = `admin-message ${type}`;
  }
}

function normalizeAdminNickname(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

function isAdminProfileNickname(value) {
  return normalizeAdminNickname(value).toLocaleLowerCase() === normalizeAdminNickname(profile.nickname).toLocaleLowerCase();
}

function adminProfileSummaryTemplate() {
  return `Текущий профиль: <strong>${escapeHtml(profile.nickname)}</strong> · баланс: ${profile.credits} кр. · в инвентаре: ${profile.ownedWeapons.length} оружия`;
}

function updateAdminProfileSummary() {
  const summary = menuScreen.querySelector('.admin-profile-summary');
  if (summary) summary.innerHTML = adminProfileSummaryTemplate();
  const values = {
    nickname: profile.nickname,
    credits: profile.credits,
    level: profile.level,
    arsenal: profile.ownedWeapons.length,
  };
  for (const [key, value] of Object.entries(values)) {
    menuScreen.querySelectorAll(`[data-admin-stat="${key}"]`).forEach((element) => {
      element.textContent = value;
    });
  }
  const weaponSelect = menuScreen.querySelector('#admin-weapon');
  updateAdminWeaponPreview(weaponSelect?.value || profile.selectedWeapon);
}

function adminWeaponPreviewTemplate(weaponId) {
  const resolvedId = WEAPONS[weaponId] ? weaponId : 'pistol';
  const weapon = WEAPONS[resolvedId];
  const owned = profile.ownedWeapons.includes(resolvedId);
  return `
    <section class="admin-weapon-preview" style="--card-color:${weapon.cssColor}" aria-label="Предпросмотр оружия">
      <div class="admin-weapon-preview-visual menu-showcase-visual" aria-hidden="true">
        <span class="menu-showcase-grid"></span>
        <span class="menu-showcase-orbit menu-showcase-orbit-a"></span>
        <span class="menu-showcase-orbit menu-showcase-orbit-b"></span>
        <span class="menu-showcase-weapon admin-weapon-preview-icon">${weaponIcon(resolvedId)}</span>
        <span class="menu-showcase-scan"></span>
        <span class="menu-showcase-label">ADMIN // SCAN</span>
        <span class="menu-showcase-model" data-admin-preview="model">${weapon.shortName}</span>
      </div>
      <div class="admin-weapon-preview-copy">
        <div class="eyebrow">WEAPON // PREVIEW</div>
        <h2 data-admin-preview="name">${weapon.name}</h2>
        <p data-admin-preview="description">${weapon.description}</p>
        <div class="menu-showcase-stats">
          <span>УРОН <strong data-admin-preview="damage">${weapon.damage}</strong></span>
          <span>ОБОЙМА <strong data-admin-preview="magazine">${weapon.magazine}</strong></span>
        </div>
        <div class="admin-preview-status ${owned ? 'is-owned' : ''}" data-admin-preview="status">${owned ? 'В АРСЕНАЛЕ' : 'ДОСТУПНО ДЛЯ ВЫДАЧИ'}</div>
      </div>
    </section>`;
}

function updateAdminWeaponPreview(weaponId) {
  const preview = menuScreen.querySelector('.admin-weapon-preview');
  const weapon = WEAPONS[weaponId];
  if (!preview || !weapon) return;
  preview.style.setProperty('--card-color', weapon.cssColor);
  const icon = preview.querySelector('.admin-weapon-preview-icon');
  if (icon) icon.innerHTML = weaponIcon(weaponId);
  const fields = {
    model: weapon.shortName,
    name: weapon.name,
    description: weapon.description,
    damage: weapon.damage,
    magazine: weapon.magazine,
  };
  for (const [key, value] of Object.entries(fields)) {
    const element = preview.querySelector(`[data-admin-preview="${key}"]`);
    if (element) element.textContent = value;
  }
  const status = preview.querySelector('[data-admin-preview="status"]');
  if (status) {
    const owned = profile.ownedWeapons.includes(weaponId);
    status.textContent = owned ? 'В АРСЕНАЛЕ' : 'ДОСТУПНО ДЛЯ ВЫДАЧИ';
    status.classList.toggle('is-owned', owned);
  }
}

function showAdmin() {
  if (!canAccessAdmin()) return;
  const selectedWeapon = WEAPON_ORDER.includes(profile.selectedWeapon) ? profile.selectedWeapon : 'pistol';
  const weaponOptions = WEAPON_ORDER.map((id) => {
    const weapon = WEAPONS[id];
    return `<option value="${id}" ${id === selectedWeapon ? 'selected' : ''}>${escapeHtml(weapon.name)}</option>`;
  }).join('');
  showMenu(`
    <div class="menu-shell admin-shell">
      <div class="topline"></div>
      <div class="page-header admin-header">
        <div>
          <div class="eyebrow">Counter Strike 2.33 / ADMIN CONSOLE</div>
          <h1>АДМИН-ПАНЕЛЬ</h1>
          <p>Управление профилем и арсеналом в одном месте</p>
        </div>
        <div class="admin-system-status"><span class="admin-status-dot" aria-hidden="true"></span>LOCAL // ONLINE</div>
      </div>
      <section class="admin-dashboard" aria-label="Holographic admin dashboard">
        ${adminWeaponPreviewTemplate(selectedWeapon)}
        <div class="admin-overview">
          <div class="admin-overview-heading"><span>PROFILE // SYNC</span><span class="admin-sync-status">SYNCED</span></div>
          <div class="admin-profile-identity">
            <span class="admin-profile-avatar" aria-hidden="true">${weaponIcon(selectedWeapon)}</span>
            <div class="admin-profile-identity-copy">
              <span class="admin-overview-label">ТЕКУЩИЙ ПРОФИЛЬ</span>
              <strong data-admin-stat="nickname">${escapeHtml(profile.nickname)}</strong>
              <small>ЛОКАЛЬНЫЙ АККАУНТ</small>
            </div>
          </div>
          <div class="admin-stat-grid">
            <div class="admin-stat admin-stat-credits"><span>БАЛАНС</span><strong data-admin-stat="credits">${profile.credits}</strong><small>КРЕДИТОВ</small></div>
            <div class="admin-stat"><span>УРОВЕНЬ</span><strong data-admin-stat="level">${profile.level}</strong><small>PLAYER</small></div>
            <div class="admin-stat"><span>АРСЕНАЛ</span><strong data-admin-stat="arsenal">${profile.ownedWeapons.length}</strong><small>ЕДИНИЦ</small></div>
          </div>
          <div class="admin-profile-summary">${adminProfileSummaryTemplate()}</div>
        </div>
      </section>
      <div class="admin-actions-grid">
        <section class="admin-card admin-weapon-card" aria-label="Выдача оружия">
          <div class="admin-card-heading">
            <span class="admin-badge">LOCAL ADMIN</span>
            <h2>Выдать оружие</h2>
            <p>Введите ник сохранённого профиля и выберите оружие.</p>
          </div>
          <form id="admin-weapon-form" class="admin-form">
            <label for="admin-nickname">Никнейм игрока</label>
            <input id="admin-nickname" name="nickname" type="text" maxlength="24" autocomplete="off" spellcheck="false" required value="${escapeHtml(profile.nickname)}" />
            <label for="admin-weapon">Оружие</label>
            <select id="admin-weapon" name="weapon">${weaponOptions}</select>
            <button class="button primary admin-grant-button" type="submit">Выдать оружие</button>
          </form>
          <div id="admin-message" class="admin-message ${adminMessageType} ${adminMessage ? '' : 'hidden'}" role="status">${escapeHtml(adminMessage)}</div>
          <div class="admin-note">Локальная панель: оружие выдаётся профилю, сохранённому в этом браузере.</div>
        </section>
        <section class="admin-card admin-balance-card" aria-label="Выдача баланса">
          <div class="admin-card-heading">
            <span class="admin-badge">LOCAL ADMIN</span>
            <h2>Выдать баланс</h2>
            <p>Укажите ник и количество кредитов. Сумма прибавится к текущему балансу.</p>
          </div>
          <form id="admin-balance-form" class="admin-form" novalidate>
            <label for="admin-balance-nickname">Никнейм игрока</label>
            <input id="admin-balance-nickname" name="nickname" type="text" maxlength="24" autocomplete="off" spellcheck="false" required value="${escapeHtml(profile.nickname)}" />
            <label for="admin-balance-amount">Сумма кредитов</label>
            <input id="admin-balance-amount" name="amount" type="number" min="1" step="1" inputmode="numeric" placeholder="1000" required />
            <button class="button primary admin-balance-grant-button" type="submit">Выдать баланс</button>
          </form>
          <div id="admin-balance-message" class="admin-message ${adminBalanceMessageType} ${adminBalanceMessage ? '' : 'hidden'}" role="status">${escapeHtml(adminBalanceMessage)}</div>
          <div class="admin-note">Баланс выдаётся тому же локальному профилю, который сохранён в этом браузере.</div>
        </section>
        <section class="admin-card admin-level-card" aria-label="Выдача уровня">
          <div class="admin-card-heading">
            <span class="admin-badge">LOCAL ADMIN</span>
            <h2>Выдать уровень</h2>
            <p>Добавьте или уменьшите уровни сохранённого профиля. Текущий уровень виден в сводке выше.</p>
          </div>
          <form id="admin-level-form" class="admin-form" novalidate>
            <label for="admin-level-nickname">Никнейм игрока</label>
            <input id="admin-level-nickname" name="nickname" type="text" maxlength="24" autocomplete="off" spellcheck="false" required value="${escapeHtml(profile.nickname)}" />
            <label for="admin-level-amount">Количество уровней</label>
            <input id="admin-level-amount" name="amount" type="number" min="1" step="1" inputmode="numeric" placeholder="1" required />
            <div class="admin-level-actions">
              <button class="button primary admin-level-grant-button" type="submit">Выдать уровень</button>
              <button class="button secondary admin-level-decrease-button" type="button" data-action="decrease-level">Уменьшить уровень</button>
            </div>
          </form>
          <div id="admin-level-message" class="admin-message ${adminLevelMessageType} ${adminLevelMessage ? '' : 'hidden'}" role="status">${escapeHtml(adminLevelMessage)}</div>
          <div class="admin-note">Уровень изменится у того же локального профиля, который сохранён в этом браузере. Минимальный уровень — 1.</div>
        </section>
      </div>
      <button class="button secondary back-button" data-action="menu">← Назад</button>
    </div>`, 'admin');
}

function grantWeaponFromAdmin() {
  if (!canAccessAdmin()) return;
  const form = menuScreen.querySelector('#admin-weapon-form');
  if (!form) return;
  const nickname = normalizeAdminNickname(form.elements.nickname.value);
  const weaponId = form.elements.weapon.value;
  if (!nickname) {
    setAdminMessage('Введите никнейм игрока.', 'error');
    return;
  }
  if (!WEAPONS[weaponId]) {
    setAdminMessage('Выберите существующее оружие.', 'error');
    return;
  }
  if (!isAdminProfileNickname(nickname)) {
    setAdminMessage(`Профиль «${nickname}» не найден на этом устройстве.`, 'error');
    return;
  }

  const weapon = WEAPONS[weaponId];
  const alreadyOwned = profile.ownedWeapons.includes(weaponId);
  if (!alreadyOwned) profile.ownedWeapons.push(weaponId);
  saveProfile();
  updateAdminProfileSummary();
  setAdminMessage(alreadyOwned
    ? `У никнейма ${profile.nickname} уже есть ${weapon.name}.`
    : `Оружие ${weapon.name} выдано нику ${profile.nickname}.`, 'success');
}

function grantBalanceFromAdmin() {
  if (!canAccessAdmin()) return;
  const form = menuScreen.querySelector('#admin-balance-form');
  if (!form) return;
  const nickname = normalizeAdminNickname(form.elements.nickname.value);
  const amount = Number(form.elements.amount.value);
  if (!nickname) {
    setAdminMessage('Введите никнейм игрока.', 'error', 'balance');
    return;
  }
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    setAdminMessage('Укажите положительное целое число кредитов.', 'error', 'balance');
    return;
  }
  if (!isAdminProfileNickname(nickname)) {
    setAdminMessage(`Профиль «${nickname}» не найден на этом устройстве.`, 'error', 'balance');
    return;
  }
  const nextCredits = profile.credits + amount;
  if (!Number.isSafeInteger(nextCredits)) {
    setAdminMessage('Сумма слишком большая. Введите меньшее количество кредитов.', 'error', 'balance');
    return;
  }

  profile.credits = nextCredits;
  saveProfile();
  updateAdminProfileSummary();
  setAdminMessage(`Баланс ника ${profile.nickname} пополнен на ${amount} кр. Текущий баланс: ${profile.credits} кр.`, 'success', 'balance');
}

function changeLevelFromAdmin(direction) {
  if (!canAccessAdmin()) return;
  const form = menuScreen.querySelector('#admin-level-form');
  if (!form) return;
  const nickname = normalizeAdminNickname(form.elements.nickname.value);
  const amount = Number(form.elements.amount.value);
  if (!nickname) {
    setAdminMessage('Введите никнейм игрока.', 'error', 'level');
    return;
  }
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    setAdminMessage('Укажите положительное целое число уровней.', 'error', 'level');
    return;
  }
  if (!isAdminProfileNickname(nickname)) {
    setAdminMessage(`Профиль «${nickname}» не найден на этом устройстве.`, 'error', 'level');
    return;
  }
  const nextLevel = direction === 'decrease' ? profile.level - amount : profile.level + amount;
  if (!Number.isSafeInteger(nextLevel)) {
    setAdminMessage('Количество уровней слишком большое. Введите меньшее значение.', 'error', 'level');
    return;
  }
  if (nextLevel < 1) {
    setAdminMessage('Уровень не может быть ниже 1.', 'error', 'level');
    return;
  }

  profile.level = nextLevel;
  saveProfile();
  if (!canAccessAdmin()) {
    adminLevelMessage = '';
    showMainMenu(`Доступ к админ-панели закрыт: минимальный уровень — ${ADMIN_LEVEL_REQUIRED}.`);
    return;
  }
  updateAdminProfileSummary();
  setAdminMessage(direction === 'decrease'
    ? `Уровень ника ${profile.nickname} понижен на ${amount}. Текущий уровень: ${profile.level}.`
    : `Уровень ника ${profile.nickname} повышен на ${amount}. Текущий уровень: ${profile.level}.`, 'success', 'level');
}

function grantLevelFromAdmin() {
  changeLevelFromAdmin('increase');
}

function decreaseLevelFromAdmin() {
  changeLevelFromAdmin('decrease');
}

function getTeamScores(data) {
  const playerTeam = data.playerTeam === 1 ? 1 : 0;
  if (Number.isFinite(data.blue) && Number.isFinite(data.red)) {
    return { playerTeam, blue: data.blue, red: data.red };
  }
  const playerScore = data.scorePlayer ?? 0;
  const enemyScore = data.scoreEnemy ?? 0;
  return {
    playerTeam,
    blue: playerTeam === 0 ? playerScore : enemyScore,
    red: playerTeam === 0 ? enemyScore : playerScore,
  };
}

function showResult(result) {
  const won = result.won;
  const draw = Boolean(result.draw);
  const rankReward = won && !draw ? WIN_LEVEL_REWARD : 0;
  if (rankReward) profile.level += rankReward;
  const reward = result.kills * 100 + (result.won ? 250 : 50);
  profile.credits += reward;
  saveProfile();
  currentMode = result.mode;
  const scoreLabel = result.mode === 'duel' ? 'Счёт дуэли' : result.mode === 'bomb' ? 'Счёт раундов' : 'Счёт команды';
  const teamScores = getTeamScores(result);
  const resultTeamNames = result.teamNames || profile.teamNames;
  showMenu(`
    <div class="menu-shell">
      <div class="topline"></div>
      <div class="page-header">
        <div class="eyebrow">РЕЗУЛЬТАТ МАТЧА</div>
        <h1>${MODES[result.mode]?.name || 'Матч'}</h1>
      </div>
      <div class="result-card">
        <h2 class="${draw ? 'draw' : won ? 'win' : 'loss'}">${draw ? 'НИЧЬЯ' : won ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ'}</h2>
        <div class="result-mode">${scoreLabel}: ${teamScores.blue} : ${teamScores.red}</div>
        <div class="result-mode result-team-order">Синие: ${escapeHtml(resultTeamNames.blue)} · Красные: ${escapeHtml(resultTeamNames.red)}</div>
        <div class="result-team-names">
          <span class="team-name-blue">${escapeHtml(result.teamNames?.blue || profile.teamNames.blue)}</span>
          <span class="team-name-red">${escapeHtml(result.teamNames?.red || profile.teamNames.red)}</span>
        </div>
        <div class="result-stats">
          <div class="stat"><strong>${result.kills}</strong><span>Убийства</span></div>
          <div class="stat"><strong>${result.deaths}</strong><span>Смерти</span></div>
          <div class="stat"><strong>+${reward}</strong><span>Кредитов</span></div>
        </div>
        ${rankReward ? `<div class="reward-note">+${rankReward} к уровню за победу</div>` : ''}
        <div class="result-actions">
          <button class="button primary" data-action="replay">Играть снова</button>
          <button class="button secondary" data-action="menu">В главное меню</button>
        </div>
      </div>
    </div>`, 'result');
}

function renderScoreboardRows(tbody, data) {
  if (!tbody) return;
  const rows = data.rows.map((row) => {
    const tableRow = document.createElement('tr');
    tableRow.className = `${row.isPlayer ? 'is-player ' : ''}team-${row.team}`;
    const values = [
      row.name,
      row.team === 0
        ? (data.teamNames?.blue || profile.teamNames.blue)
        : (data.teamNames?.red || profile.teamNames.red),
      row.kills,
      row.deaths,
      row.alive ? `${row.health} HP` : '—',
    ];
    for (const value of values) {
      const cell = document.createElement('td');
      cell.textContent = value;
      tableRow.append(cell);
    }
    return tableRow;
  });
  tbody.replaceChildren(...rows);
}

function renderScoreboard(data) {
  const round = data.totalRounds > 1 ? ` · раунд ${data.roundNumber}/${data.totalRounds}` : '';
  const scores = getTeamScores(data.scoreboard || data);
  const summary = `${data.mode} · Синие ${scores.blue} : ${scores.red} Красные${round} · ${data.timeLeft}`;
  if (hud.scoreboardSummary) hud.scoreboardSummary.textContent = summary;
  if (hud.pauseScoreboardSummary) hud.pauseScoreboardSummary.textContent = summary;
  renderScoreboardRows(hud.scoreboardRows, data);
  renderScoreboardRows(hud.pauseScoreboardRows, data);
}

function updateWeaponSlots(data) {
  if (!hud.weaponSlots) return;
  const slots = Array.isArray(data.weaponSlots) ? data.weaponSlots : [];
  const signature = slots.map((slot) => `${slot.slot}:${slot.id}`).join('|');
  if (hud.weaponSlots.dataset.signature !== signature) {
    hud.weaponSlots.dataset.signature = signature;
    hud.weaponSlots.replaceChildren(...slots.map((slot) => {
      const item = document.createElement('span');
      item.className = 'hud-weapon-slot';
      item.dataset.weapon = slot.id;
      const key = document.createElement('kbd');
      key.textContent = String(slot.slot);
      item.append(key, document.createTextNode(slot.name));
      return item;
    }));
  }
  for (const item of hud.weaponSlots.children) {
    const activeWeapon = data.molotovEquipped ? 'molotov' : data.currentWeapon;
    item.classList.toggle('is-active', item.dataset.weapon === activeWeapon);
  }
  if (hud.weaponSwitch) {
    hud.weaponSwitch.disabled = !data.canSwitchWeapon;
    hud.weaponSwitch.title = data.canSwitchWeapon
      ? 'Сменить оружие или молотова · колесо мыши'
      : 'Доступно в матче при наличии нескольких предметов';
  }
}

function updateHud(data) {
  hud.mode.textContent = data.mode;
  hud.objective.textContent = data.objective;
  hud.health.textContent = data.alive ? data.health : '—';
  hud.health.style.color = data.alive ? 'var(--green)' : 'var(--red)';
  hud.kills.textContent = data.kills ?? 0;
  hud.deaths.textContent = data.deaths ?? 0;
  hud.weapon.textContent = data.molotovEquipped ? 'Молотов' : data.weapon;
  updateWeaponSlots(data);
  hud.ammo.textContent = data.molotovEquipped ? `${data.molotovs} шт.` : data.ammo;
  hud.message.textContent = data.message;
  const scores = getTeamScores(data);
  if (hud.teamBlueScore) hud.teamBlueScore.textContent = String(scores.blue);
  if (hud.teamRedScore) hud.teamRedScore.textContent = String(scores.red);
  const teamNames = data.teamNames || profile.teamNames;
  if (hud.teamBlueName) hud.teamBlueName.textContent = teamNames.blue;
  if (hud.teamRedName) hud.teamRedName.textContent = teamNames.red;
  if (hud.matchTime) hud.matchTime.textContent = data.matchTime || '00:00';
  if (hud.matchCaption) hud.matchCaption.textContent = data.matchCaption || 'МАТЧ';
  const showScoreboard = Boolean(data.scoreboardVisible && data.scoreboard && !data.paused);
  const showPauseScoreboard = Boolean(data.paused && data.scoreboard);
  hud.scoreboard.classList.toggle('hidden', !showScoreboard);
  hud.pauseScoreboard.classList.toggle('hidden', !showPauseScoreboard);
  document.body.classList.toggle('scoreboard-open', showScoreboard || showPauseScoreboard);
  if (showScoreboard || showPauseScoreboard) renderScoreboard(data.scoreboard);
}

async function startGame(mode) {
  if (!MODES[mode]) return;
  pendingMode = '';
  destroyGame();
  updateProfileHud();
  notice = '';
  currentMode = mode;
  screenName = 'loading';
  menuScreen.classList.add('hidden');
  sceneContainer.classList.add('hidden');
  gameUI.classList.add('hidden');
  pauseMenu.classList.add('hidden');
  lockHint.classList.add('hidden');
  hud.scoreboard.classList.add('hidden');
  hud.pauseScoreboard.classList.add('hidden');
  hud.kills.textContent = '0';
  hud.deaths.textContent = '0';
  hud.mode.textContent = `Dust 2 · ${MODES[mode].name}`;
  hud.objective.textContent = '';
  hud.health.textContent = '100';
  hud.weapon.textContent = WEAPONS[profile.selectedWeapon].shortName;
  hud.ammo.textContent = '—';
  hud.message.textContent = '';

  const sequence = ++loadingSequence;
  loadingMode.textContent = MODES[mode].name;
  loadingStatus.textContent = 'подбор игры...';
  loadingProgress.style.width = '14%';
  loadingScreen.classList.remove('hidden');

  await new Promise((resolve) => setTimeout(resolve, 550));
  if (sequence !== loadingSequence) return;
  loadingStatus.textContent = 'загрузка режима...';
  loadingProgress.style.width = '68%';
  await new Promise((resolve) => setTimeout(resolve, 650));
  if (sequence !== loadingSequence) return;

  try {
    activeGame = new ArenaGame(sceneContainer, {
      mode,
      weapon: profile.selectedWeapon,
      ownedWeapons: profile.ownedWeapons,
      selectedSkins: profile.selectedSkins,
      teamNames: profile.teamNames,
      playerTeam: profile.selectedTeam,
      sensitivity: profile.sensitivity,
      volume: profile.volume,
      touchDevice: isTouchDevice,
      minimapCanvas: document.querySelector('#minimap-canvas'),
    }, {
      onHud: updateHud,
      onPause: (paused) => pauseMenu.classList.toggle('hidden', !paused),
      onExit: showMainMenu,
      onEnd: showResult,
      onLockChange: (locked) => lockHint.classList.toggle('hidden', isTouchDevice || locked),
    });
    if (sequence !== loadingSequence) {
      activeGame.destroy();
      activeGame = null;
      return;
    }
    loadingStatus.textContent = 'игра готова';
    loadingProgress.style.width = '100%';
    loadingScreen.classList.add('hidden');
    sceneContainer.classList.remove('hidden');
    gameUI.classList.remove('hidden');
    screenName = 'game';
    activeGame.resize();
    activeGame.emitHud();
  } catch (error) {
    if (sequence !== loadingSequence) return;
    console.error('Не удалось запустить веб-арену:', error);
    activeGame?.destroy();
    activeGame = null;
    currentMode = '';
    notice = 'Не удалось запустить 3D-арену. Проверь, что браузер поддерживает WebGL.';
    showMenu(mainMenuTemplate(), 'menu');
  }
}

gameUI.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-action="switch-weapon"]');
  if (!button || !activeGame) return;
  event.preventDefault();
  activeGame.cycleWeapon(1);
});

menuScreen.addEventListener('click', (event) => {
  const button = event.target.closest?.('button');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'auth-switch') {
    if (authBusy) return;
    showAuth(authMode === 'register' ? 'login' : 'register');
  } else if (action === 'play') showModes();
  else if (action === 'toggle-music') setMusicEnabled(!musicEnabled);
  else if (action === 'switch-weapon') switchPurchasedWeapon();
  else if (action === 'shop') { shopMessage = ''; shopPreviewWeapon = profile.selectedWeapon; showShop(); }
  else if (action === 'inventory') showInventory();
  else if (action === 'cases') { caseMessage = ''; showCases(); }
  else if (action === 'settings') { notice = ''; showSettings(); }
  else if (action === 'decrease-level') decreaseLevelFromAdmin();
  else if (action === 'admin' && canAccessAdmin()) showAdmin();
  else if (action === 'select-team') {
    const mode = button.dataset.mode || pendingMode;
    profile.selectedTeam = Number(button.dataset.team) === 1 ? 1 : 0;
    saveProfile();
    if (MODES[mode]) {
      pendingMode = '';
      startGame(mode);
    } else {
      showModes();
    }
  }
  else if (action === 'menu') showMainMenu();
  else if (action === 'start') {
    const mode = button.dataset.mode || pendingMode;
    if (MODES[mode]) showTeamSelection(mode);
  }
  else if (action === 'shop-preview') {
    if (WEAPONS[button.dataset.weapon]) {
      shopPreviewWeapon = button.dataset.weapon;
      shopMessage = '';
      showShop();
    }
  }
  else if (action === 'shop-preview-buy' || action === 'buy') buyOrSelectWeapon(button.dataset.weapon);
  else if (action === 'equip-weapon') equipWeapon(button.dataset.weapon);
  else if (action === 'equip-skin') equipSkin(button.dataset.skin);
  else if (action === 'open-case') openCase(button.dataset.case);
  else if (action === 'replay' && MODES[currentMode]) showTeamSelection(currentMode);
});

menuScreen.addEventListener('submit', async (event) => {
  if (event.target.id === 'auth-form') {
    event.preventDefault();
    await handleAuthSubmit(event.target);
    return;
  }
  if (event.target.id === 'admin-weapon-form') {
    event.preventDefault();
    grantWeaponFromAdmin();
    return;
  }
  if (event.target.id === 'admin-balance-form') {
    event.preventDefault();
    grantBalanceFromAdmin();
    return;
  }
  if (event.target.id === 'admin-level-form') {
    event.preventDefault();
    grantLevelFromAdmin();
  }
});

menuScreen.addEventListener('input', (event) => {
  if (event.target.closest?.('#auth-form')) {
    menuScreen.querySelector('#auth-message')?.classList.add('hidden');
    return;
  }
  if (event.target.closest?.('#admin-weapon-form')) {
    adminMessage = '';
    menuScreen.querySelector('#admin-message')?.classList.add('hidden');
    return;
  }
  if (event.target.closest?.('#admin-balance-form')) {
    adminBalanceMessage = '';
    menuScreen.querySelector('#admin-balance-message')?.classList.add('hidden');
    return;
  }
  if (event.target.closest?.('#admin-level-form')) {
    adminLevelMessage = '';
    menuScreen.querySelector('#admin-level-message')?.classList.add('hidden');
    return;
  }
  const setting = event.target.dataset.setting;
  if (setting === 'team-blue' || setting === 'team-red') {
    const key = setting === 'team-blue' ? 'blue' : 'red';
    profile.teamNames = normalizeTeamNames({ ...profile.teamNames, [key]: event.target.value });
    saveProfile();
    return;
  }
  if (setting === 'sensitivity') {
    profile.sensitivity = Number(event.target.value);
    const output = menuScreen.querySelector('[data-output="sensitivity"]');
    if (output) output.textContent = `× ${profile.sensitivity.toFixed(1)}`;
    saveProfile();
  } else if (setting === 'volume') {
    profile.volume = Number(event.target.value);
    activeGame?.setVolume(profile.volume);
    backgroundMusic.volume = 0.18 * profile.volume;
    const output = menuScreen.querySelector('[data-output="volume"]');
    if (output) output.textContent = `${Math.round(profile.volume * 100)} %`;
    saveProfile();
  }
});

menuScreen.addEventListener('change', (event) => {
  if (event.target.id === 'admin-weapon') {
    updateAdminWeaponPreview(event.target.value);
    return;
  }
  const setting = event.target.dataset.setting;
  if (setting === 'team-blue' || setting === 'team-red') {
    const key = setting === 'team-blue' ? 'blue' : 'red';
    profile.teamNames = normalizeTeamNames({ ...profile.teamNames, [key]: event.target.value });
    event.target.value = profile.teamNames[key];
    saveProfile();
    return;
  }
  if (setting === 'nickname') {
    const nickname = event.target.value.trim().slice(0, 24);
    profile.nickname = nickname || defaultProfile().nickname;
    event.target.value = profile.nickname;
    saveProfile();
    return;
  }
  if (setting !== 'fullscreen') return;
  profile.fullscreen = event.target.checked;
  saveProfile();
  const enable = async () => {
    try {
      if (profile.fullscreen && !document.fullscreenElement) await document.documentElement.requestFullscreen();
      else if (!profile.fullscreen && document.fullscreenElement) await document.exitFullscreen();
    } catch {
      profile.fullscreen = false;
      saveProfile();
      event.target.checked = false;
      notice = 'Браузер запретил полноэкранный режим.';
      const settingsNotice = document.querySelector('#settings-notice');
      if (settingsNotice) settingsNotice.textContent = notice;
    }
  };
  enable();
});

document.addEventListener('fullscreenchange', () => {
  profile.fullscreen = Boolean(document.fullscreenElement);
  saveProfile();
  const checkbox = menuScreen.querySelector('[data-setting="fullscreen"]');
  if (checkbox) checkbox.checked = profile.fullscreen;
});

document.querySelector('#resume-button').addEventListener('click', () => activeGame?.togglePause());
document.querySelector('#pause-exit-button').addEventListener('click', () => activeGame?.requestExit());

setupTouchControls(() => activeGame);
initializeAuth();

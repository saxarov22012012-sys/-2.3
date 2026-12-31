import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  ARMS_SEQUENCE,
  ARSENAL_ORDER,
  MOLOTOV,
  MODES,
  WEAPONS,
  WEAPON_ORDER,
  getTeamName,
  getWeaponSkin,
  normalizeTeamNames,
} from './data.js';
import { CharacterAnimator, CharacterModelLibrary } from './characterModels.js';
import { WeaponModelLibrary } from './weaponModels.js';

const UP = new THREE.Vector3(0, 1, 0);
// Keep the original number-key layout: 4 is the molotov, 5 is the shotgun.
const SLOT_WEAPON_ORDER = ['pistol', 'smg', 'rifle', 'molotov', 'shotgun'];
const rand = (min, max) => min + Math.random() * (max - min);
const distance2D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const formatTime = (seconds) => String(Math.max(0, Math.ceil(seconds))).padStart(2, '0');
const formatClock = (seconds) => {
  const total = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};
const SHOT_SOUNDS = {
  pistol: {
    duration: 0.14,
    startFrequency: 190,
    endFrequency: 65,
    wave: 'triangle',
    volume: 0.20,
    noiseFrequency: 1100,
    noiseVolume: 0.80,
    filterType: 'bandpass',
    filterQ: 0.7,
    effectDuration: 0.32,
    crackVolume: 0.42,
    clickDelay: 0.045,
    clickFrequency: 2100,
    clickVolume: 0.10,
    reflections: [0.045, 0.09, 0.15],
    reflectionVolume: 0.08,
    tailVolume: 0.10,
    tailDecay: 15,
  },
  smg: {
    duration: 0.075,
    startFrequency: 260,
    endFrequency: 110,
    wave: 'triangle',
    volume: 0.12,
    noiseFrequency: 1800,
    noiseVolume: 0.65,
    filterType: 'bandpass',
    filterQ: 0.9,
    effectDuration: 0.24,
    crackVolume: 0.32,
    clickDelay: 0.035,
    clickFrequency: 2600,
    clickVolume: 0.07,
    reflections: [0.035, 0.07, 0.12],
    reflectionVolume: 0.05,
    tailVolume: 0.06,
    tailDecay: 20,
  },
  rifle: {
    duration: 0.22,
    startFrequency: 125,
    endFrequency: 42,
    wave: 'sine',
    volume: 0.24,
    noiseFrequency: 750,
    noiseVolume: 1.0,
    filterType: 'lowpass',
    filterQ: 0.8,
    effectDuration: 0.65,
    crackVolume: 0.55,
    clickDelay: 0.055,
    clickFrequency: 1700,
    clickVolume: 0.12,
    reflections: [0.055, 0.11, 0.19, 0.29],
    reflectionVolume: 0.13,
    tailVolume: 0.18,
    tailDecay: 9,
  },
  shotgun: {
    duration: 0.28,
    startFrequency: 105,
    endFrequency: 35,
    wave: 'sine',
    volume: 0.28,
    noiseFrequency: 600,
    noiseVolume: 1.0,
    filterType: 'lowpass',
    filterQ: 0.7,
    effectDuration: 0.75,
    crackVolume: 0.60,
    clickDelay: 0.065,
    clickFrequency: 1400,
    clickVolume: 0.14,
    reflections: [0.065, 0.13, 0.23, 0.36],
    reflectionVolume: 0.16,
    tailVolume: 0.22,
    tailDecay: 8,
  },
};

// A gunshot is more than a tone plus white noise. The blast layer supplies the
// body, while the effects layer adds a high-frequency crack, bolt/action click,
// early reflections and a short room tail. All randomness is seeded so a shot
// remains deterministic without calling Math.random() in the game loop.
function createShotSoundBuffer(context, profile, weaponId, layer, sequence) {
  const sampleRate = context.sampleRate || 44100;
  const duration = layer === 'effects'
    ? profile.effectDuration
    : Math.max(0.08, profile.duration * 1.35);
  const frameCount = Math.max(1, Math.floor(sampleRate * duration));
  const buffer = context.createBuffer(1, frameCount, sampleRate);
  const samples = buffer.getChannelData(0);
  const weaponSeed = weaponId === 'rifle' ? 0x51f15e : weaponId === 'smg' ? 0x2c1b3d : 0x71a4c3;
  let seed = (weaponSeed ^ Math.imul(sequence + 1, 0x9e3779b9) ^ (layer === 'effects' ? 0x6d2b79f5 : 0)) >>> 0;
  let low = 0;
  let previous = 0;
  const smoothing = 1 - Math.exp(-2 * Math.PI * profile.noiseFrequency / sampleRate);
  const reflections = profile.reflections || [];

  for (let index = 0; index < samples.length; index += 1) {
    const time = index / sampleRate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const white = (seed / 4294967296) * 2 - 1;
    const high = white - previous;
    previous = white;
    low += (white - low) * smoothing;
    let sample = 0;

    if (layer === 'blast') {
      const attack = Math.min(1, time / 0.001);
      const body = Math.exp(-time * 42) + Math.exp(-time * 10) * 0.12;
      sample = (low * 0.85 + high * 0.15) * body * attack;
    } else {
      const attack = Math.min(1, time / 0.0005);
      sample = high * Math.exp(-time * 180) * attack * profile.crackVolume;

      if (time >= profile.clickDelay) {
        const clickTime = time - profile.clickDelay;
        const clickAttack = Math.min(1, clickTime / 0.0004);
        const clickEnvelope = Math.exp(-clickTime * 260) * clickAttack;
        const metallic = Math.sin(clickTime * Math.PI * 2 * profile.clickFrequency);
        sample += (high * 0.65 + metallic * 0.35) * clickEnvelope * profile.clickVolume;
      }

      for (let reflection = 0; reflection < reflections.length; reflection += 1) {
        const delay = reflections[reflection];
        if (time < delay) continue;
        const reflectedTime = time - delay;
        const envelope = Math.exp(-reflectedTime * 42) * Math.min(1, reflectedTime / 0.002);
        sample += low * envelope * profile.reflectionVolume / (reflection + 1);
      }

      const tailAttack = Math.min(1, time / 0.008);
      sample += low * Math.exp(-time * profile.tailDecay) * tailAttack * profile.tailVolume;
    }

    samples[index] = Math.max(-1, Math.min(1, sample));
  }

  return { buffer, duration };
}

const BASE_FOV = 75;
const AIM_FOV = { pistol: 60, smg: 56, rifle: 46, shotgun: 55 };
const WEAPON_VIEWS = {
  pistol: { x: 0.32, y: -0.28, z: -0.90, scale: 0.62, yaw: 0.32 },
  smg: { x: 0.32, y: -0.38, z: -0.90, scale: 0.68, yaw: 0.32 },
  rifle: { x: 0.32, y: -0.35, z: -1.05, scale: 0.70, yaw: 0.45 },
  shotgun: { x: 0.34, y: -0.34, z: -1.02, scale: 0.72, yaw: 0.30 },
};
// GLB models are normalized differently from the fallback meshes. Keep the
// sight line centered for both while the detailed model is loading.
const AIM_VIEWS = {
  pistol: { x: 0, y: -0.10, z: -0.72, detailedY: -0.111 },
  smg: { x: 0, y: -0.153, z: -0.76, detailedY: -0.0212 },
  rifle: { x: 0, y: -0.175, z: -0.88, detailedY: -0.1176 },
  // Full GLB sights sit at a different height than the procedural fallback.
  shotgun: { x: 0, y: -0.13, z: -0.84, detailedY: -0.0425 },
};
const BOT_WEAPON_IDS = ['pistol', 'smg', 'rifle'];
const BOT_WEAPON_LAYOUTS = {
  pistol: { scale: 0.65, position: [0, -0.15, -0.15] },
  smg: { scale: 0.58, position: [0, -0.15, -0.15] },
  rifle: { scale: 0.50, position: [0, -0.15, -0.15] },
};
const RECOIL = {
  pistol: { pitch: 0.035, yaw: 0.008, distance: 0.080, tilt: 0.12 },
  smg: { pitch: 0.018, yaw: 0.006, distance: 0.055, tilt: 0.075 },
  rifle: { pitch: 0.055, yaw: 0.010, distance: 0.110, tilt: 0.16 },
  shotgun: { pitch: 0.075, yaw: 0.014, distance: 0.140, tilt: 0.20 },
};
// The residential district is deliberately larger than the original Dust 2
// arena. Keep the old local coordinates for spawns and lanes, and use the
// newly added outer ring for apartment blocks and streets.
const MAP_HALF = 48;
const MAP_SCALE = 1.25;
const MAP_WORLD_HALF = MAP_HALF * MAP_SCALE;
const mapPosition = (x, y, z) => new THREE.Vector3(x * MAP_SCALE, y, z * MAP_SCALE);
// Landmarks used only when a bot has no living enemy to chase. The A* grid
// still checks every segment, so these points never let bots walk through walls.
const BOT_PATROL_LAYOUT = [
  [0, 18], [-22, 16], [-22, -10], [0, -14], [22, -10], [22, 16],
  [-33, 0], [33, 0], [-20, 32], [20, 32], [-20, -32], [20, -32],
];
const WALL_HEIGHT = 4.2;
// The outer wall ring rises above the apartment roofs so it remains visible
// opposite the residential facades without changing any interior passages.
const PERIMETER_WALL_HEIGHT = 18;
const WALL_COLOR = 0xa9b6c2;
const SNOW_COLOR = 0xf2f7fc;
const CRATE_COLOR = 0x8a6a45;
const BOT_RADIUS = 0.38;
const NAV_CELL_SIZE = 1.5;
const NAV_DIRECTIONS = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
  [-1, -1], [-1, 1], [1, -1], [1, 1],
];

function disposeMaterial(material) {
  const ownedSlots = material.userData?.taktikaOwnedTextureSlots;
  if (Array.isArray(ownedSlots)) {
    for (const slot of ownedSlots) material[slot]?.dispose();
  } else {
    material.map?.dispose();
  }
  material.dispose();
}

export class ArenaGame {
  constructor(container, options, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.mode = MODES[options.mode] ? options.mode : 'tdm';
    this.selectedWeapon = WEAPONS[options.weapon] ? options.weapon : 'pistol';
    this.ownedWeapons = Array.isArray(options.ownedWeapons) ? [...options.ownedWeapons] : ['pistol'];
    this.selectedSkins = options.selectedSkins && typeof options.selectedSkins === 'object' ? options.selectedSkins : {};
    this.teamNames = normalizeTeamNames(options.teamNames);
    this.playerTeam = options.playerTeam === 1 ? 1 : 0;
    this.enemyTeam = this.playerTeam === 0 ? 1 : 0;
    this.sensitivity = Number(options.sensitivity) || 1;
    this.volume = THREE.MathUtils.clamp(Number(options.volume) || 0, 0, 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07101d);
    this.scene.fog = new THREE.Fog(0x07101d, 28, 68);
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.05, 260);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !options.touchDevice;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.id = 'arena-canvas';
    this.renderer.domElement.tabIndex = 0;
    this.container.appendChild(this.renderer.domElement);

    this.mapScale = MAP_SCALE;
    this.minimapCanvas = options.minimapCanvas || null;
    this.minimapContext = this.minimapCanvas?.getContext('2d') || null;
    this.minimapTimer = 0;
    this.lastPauseToggleAt = -Infinity;
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.mapWorld = new THREE.Group();
    this.mapWorld.scale.set(this.mapScale, 1, this.mapScale);
    this.world.add(this.mapWorld);
    this.worldShootables = [];
    this.obstacles = [];
    this.apartmentBuildings = [];
    this.navigation = null;
    this.bots = [];
    this.botId = 0;
    this.raycaster = new THREE.Raycaster();
    this.clock = new THREE.Clock();
    this.listeners = [];
    this.keys = Object.create(null);

    this.playableHalf = MAP_WORLD_HALF - 0.6;
    this.playerSpawn = this.playerTeam === 0 ? mapPosition(0, 0, 26) : mapPosition(0, 0, -26);
    this.playerSpawnYaw = this.playerTeam === 0 ? 0 : Math.PI;
    this.player = {
      position: this.playerSpawn.clone(),
      team: this.playerTeam,
      yaw: this.playerSpawnYaw,
      pitch: 0,
      health: 100,
      alive: true,
      verticalVelocity: 0,
      onGround: true,
    };
    this.playerRespawnTimer = 0;
    this.mapName = 'Dust 2';
    const bombSiteZ = this.playerTeam === 0 ? -18 : 18;
    this.bombSiteLayout = [
      { id: 'A', position: new THREE.Vector3(-18, 0, bombSiteZ) },
      { id: 'B', position: new THREE.Vector3(18, 0, bombSiteZ) },
    ];
    this.bombSites = this.bombSiteLayout.map((site) => ({
      id: site.id,
      position: mapPosition(site.position.x, site.position.y, site.position.z),
    }));
    this.bombSite = this.bombSites[0].position;
    this.bombSiteId = 'A';
    this.playerIsAttacker = true;
    this.enemyPlantTimer = 0;
    this.playerDefusing = false;
    this.playerDefuseProgress = 0;
    this.bombPlanted = false;
    this.bombTimer = MODES.bomb.bombTime;
    this.defuseProgress = 0;
    this.bombMesh = null;
    this.molotovCount = MOLOTOV.count;
    this.molotovCooldown = 0;
    this.molotovEquipped = false;
    this.projectiles = [];
    this.firePools = [];

    const ownedFirearms = WEAPON_ORDER.filter((weaponId) => this.ownedWeapons.includes(weaponId));
    const fallbackWeapon = ownedFirearms[0] || 'pistol';
    this.currentWeapon = this.mode === 'arms'
      ? ARMS_SEQUENCE[0]
      : this.selectedWeapon === 'molotov' ? fallbackWeapon : this.selectedWeapon;
    this.armsStage = 0;
    this.ammo = 0;
    this.reserve = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadDuration = 1.35;
    this.inspectActive = false;
    this.inspectTimer = 0;
    this.inspectDuration = 0.45;
    this.inspectYaw = 0;
    this.inspectPitch = 0;
    this.inspectZoom = 1;
    this.aimActive = false;
    this.rightMouseDown = false;
    this.aimAmount = 0;
    this.aimDuration = 0.16;
    this.shotCooldown = 0;
    this.recoil = { pitch: 0, yaw: 0, kick: 0 };
    this.inputLock = 0.35;
    this.mouseDown = false;
    this.touchDevice = Boolean(options.touchDevice);
    this.touchMove = { x: 0, y: 0 };
    this.touchFire = false;
    this.touchJumpQueued = false;
    this.dragging = false;
    this.pointerLocked = false;
    this.ignoreMouseUntil = 0;
    this.lastMouseX = 0;
    this.lastMouseY = 0;

    this.running = true;
    this.paused = false;
    this.scoreboardVisible = false;
    this.destroyed = false;
    this.kills = 0;
    this.deaths = 0;
    this.scorePlayer = 0;
    this.scoreEnemy = 0;
    this.totalRounds = this.mode === 'bomb' ? MODES.bomb.rounds : 1;
    this.roundNumber = 1;
    this.roundActive = true;
    this.roundTransitionTimer = 0;
    this.timeLeft = this.mode === 'bomb' ? MODES.bomb.roundTime : this.mode === 'arms' ? 300 : 180;
    this.message = '';
    this.messageTimer = 0;
    this.hudTimer = 0;
    this.walkTime = 0;

    this.audioContext = null;
    this.masterGain = null;
    this.shotSoundSequence = 0;
    this.shotSoundBuffers = new Map();
    this.characterModels = new CharacterModelLibrary();
    this.characterModelLoads = 0;
    this.characterModelErrors = 0;
    this.weaponModels = new WeaponModelLibrary();
    this.weaponView = null;
    this.weaponModelDetailed = false;
    this.weaponModelRequest = 0;
    this.weaponModelLoads = 0;
    this.weaponModelErrors = 0;
    this.weaponModelPreloads = Promise.all(Object.keys(WEAPONS)
      .filter((id) => this.weaponModels.has(id))
      .map((id) => this.weaponModels.load(id).catch(() => null)));

    this.buildWorld();
    this.buildPlayer();
    this.spawnBots();
    this.resetWeapon(this.selectedWeapon === 'molotov' && this.mode !== 'arms');
    this.bindEvents();
    this.resize();
    this.updateCamera();
    this.emitHud();
    this.loadCharacterModels();
    this.animate = this.animate.bind(this);
    this.animationFrame = requestAnimationFrame(this.animate);
  }

  listen(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    this.listeners.push([target, type, handler, options]);
  }

  bindEvents() {
    const canvas = this.renderer.domElement;
    this.listen(window, 'resize', () => this.resize());
    this.listen(window, 'keydown', (event) => {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyR', 'KeyE', 'KeyF', 'Tab', 'Escape'].includes(event.code)) {
        event.preventDefault();
      }
      if (event.code === 'Escape') {
        // Some browsers unlock the pointer before delivering Escape. The
        // pointerlockchange handler and this key handler share a debounce so
        // one Esc press cannot pause and immediately resume the match.
        if (!event.repeat && this.running && !this.destroyed
          && performance.now() - this.lastPauseToggleAt > 250) this.togglePause();
        return;
      }
      if (event.code === 'KeyP') {
        if (!event.repeat && this.running && !this.destroyed) this.togglePause();
        return;
      }
      if (event.code === 'Tab') {
        if (!event.repeat && this.running && !this.paused && !this.destroyed) this.setScoreboardVisible(true);
        return;
      }
      if (!this.running || this.paused) return;
      if (!event.repeat && event.code === 'KeyR') this.startReload();
      if (!event.repeat && event.code === 'KeyE') this.interact();
      if (!event.repeat && event.code === 'KeyF') this.inspectWeapon();
      if (!event.repeat && /^Digit[1-5]$/.test(event.code)) this.selectWeaponSlot(Number(event.code.slice(-1)));
      if (!event.repeat && event.code === 'KeyG') this.toggleMolotov();
      this.keys[event.code] = true;
    });
    this.listen(window, 'keyup', (event) => {
      if (event.code === 'Tab') {
        event.preventDefault();
        this.setScoreboardVisible(false);
      }
      this.keys[event.code] = false;
    });
    this.listen(window, 'blur', () => {
      this.keys = Object.create(null);
      this.mouseDown = false;
      this.dragging = false;
      this.resetAim();
      this.resetTouchInput();
      this.setScoreboardVisible(false);
    });
    this.listen(canvas, 'mousedown', (event) => {
      if (event.button === 2) {
        event.preventDefault();
        this.startAim();
        return;
      }
      if (event.button !== 0 || !this.running || this.paused) return;
      this.ensureAudio();
      this.dragging = true;
      this.lastMouseX = event.clientX;
      this.lastMouseY = event.clientY;
      if (this.inspectActive) {
        this.requestLock();
        return;
      }
      if (this.molotovEquipped) {
        this.throwMolotov();
        return;
      }
      this.mouseDown = true;
      this.requestLock();
    });
    this.listen(canvas, 'contextmenu', (event) => event.preventDefault());
    this.listen(canvas, 'wheel', (event) => {
      if (!this.running || this.paused || this.destroyed || !this.player.alive) return;
      if (this.inspectActive) {
        event.preventDefault();
        this.inspectZoom = THREE.MathUtils.clamp(this.inspectZoom + Math.sign(event.deltaY) * 0.08, 0.72, 1.35);
        return;
      }
      if (event.deltaY === 0 || this.scoreboardVisible) return;
      event.preventDefault();
      this.cycleWeapon(event.deltaY > 0 ? 1 : -1);
    }, { passive: false });
    this.listen(window, 'mouseup', (event) => {
      if (event.button === 0) {
        this.mouseDown = false;
        this.dragging = false;
      }
      if (event.button === 2) this.stopAim();
    });
    this.listen(window, 'mousemove', (event) => {
      if (!this.running || this.paused || !this.player.alive) return;
      let dx = 0;
      let dy = 0;
      if (document.pointerLockElement === canvas) {
        if (performance.now() < this.ignoreMouseUntil) return;
        dx = THREE.MathUtils.clamp(event.movementX || 0, -120, 120);
        dy = THREE.MathUtils.clamp(event.movementY || 0, -120, 120);
      } else if (this.dragging) {
        dx = event.clientX - this.lastMouseX;
        dy = event.clientY - this.lastMouseY;
        this.lastMouseX = event.clientX;
        this.lastMouseY = event.clientY;
      } else {
        return;
      }
      if (this.inspectActive) {
        const sensitivity = 0.008 * this.sensitivity;
        this.inspectYaw -= dx * sensitivity;
        this.inspectPitch = THREE.MathUtils.clamp(this.inspectPitch - dy * sensitivity, -1.2, 1.2);
        return;
      }
      const aimSensitivity = THREE.MathUtils.lerp(1, 0.65, this.aimAmount || 0);
      const sensitivity = 0.0022 * this.sensitivity * aimSensitivity;
      this.player.yaw -= dx * sensitivity;
      this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - dy * sensitivity, -1.35, 1.35);
    });
    this.listen(document, 'pointerlockchange', () => {
      const wasLocked = this.pointerLocked;
      this.pointerLocked = document.pointerLockElement === canvas;
      if (this.pointerLocked) {
        this.dragging = false;
        this.ignoreMouseUntil = performance.now() + 180;
      } else if (wasLocked && this.running && !this.paused && !this.destroyed) {
        // Esc can be consumed by the browser while it releases pointer lock.
        // Treat that as a pause with the player table, not as a menu exit.
        this.togglePause();
      }
      this.callbacks.onLockChange?.(this.pointerLocked);
    });
    this.listen(canvas, 'contextmenu', (event) => event.preventDefault());
  }

  requestLock() {
    if (!this.running || this.paused || this.destroyed || this.touchDevice) return;
    this.ignoreMouseUntil = performance.now() + 180;
    try {
      this.renderer.domElement.focus();
      const result = this.renderer.domElement.requestPointerLock?.();
      if (result?.catch) result.catch(() => {});
    } catch {
      // Drag-to-look remains available when pointer lock is blocked by a browser or iframe.
    }
  }

  exitLock() {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
  }

  resize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  buildWorld() {
    // Snow-covered Dust 2 expanded into a residential district. The original
    // lanes remain in the centre; apartment blocks and streets fill the larger
    // outer ring without changing the established spawn and bomb-site layout.
    this.scene.background.set(0x050b18);
    this.scene.fog.color.set(0x101c30);
    this.scene.fog.near = 56 * MAP_SCALE;
    this.scene.fog.far = 190 * MAP_SCALE;
    this.createNightSky();
    const hemisphere = new THREE.HemisphereLight(0x91add8, 0x26364a, 1.45);
    this.scene.add(hemisphere);
    const moonLight = new THREE.DirectionalLight(0xbcd4ff, 1.65);
    moonLight.position.set(-30 * MAP_SCALE, 46, -22 * MAP_SCALE);
    moonLight.castShadow = !this.touchDevice;
    moonLight.shadow.mapSize.set(1024, 1024);
    const shadowExtent = MAP_WORLD_HALF + 8;
    moonLight.shadow.camera.left = -shadowExtent;
    moonLight.shadow.camera.right = shadowExtent;
    moonLight.shadow.camera.top = shadowExtent;
    moonLight.shadow.camera.bottom = -shadowExtent;
    moonLight.shadow.camera.near = 1;
    moonLight.shadow.camera.far = 150 * MAP_SCALE;
    moonLight.shadow.bias = -0.0006;
    this.scene.add(moonLight);

    // A wide snow field around the arena keeps the winter landscape grounded.
    const outerSnow = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600),
      new THREE.MeshStandardMaterial({ color: 0xe8f0f8, roughness: 1 }),
    );
    outerSnow.rotation.x = -Math.PI / 2;
    outerSnow.position.y = -0.12;
    outerSnow.receiveShadow = true;
    this.mapWorld.add(outerSnow);

    const floor = this.addBox([MAP_HALF * 2, 0.2, MAP_HALF * 2], [0, -0.1, 0], 0xeef4fa, false, true);
    floor.material.map = this.makeSnowTexture();
    floor.material.needsUpdate = true;

    // Tall perimeter walls with snow caps and buttresses on the face turned
    // toward the apartment blocks. They enclose the map without adding any
    // new collisions to the streets between the buildings.
    const half = MAP_HALF;
    const perimeterHeight = PERIMETER_WALL_HEIGHT;
    const perimeter = [
      { size: [half * 2, perimeterHeight, 0.8], at: [0, perimeterHeight / 2, -half], cap: [half * 2, 0.18, 1.1], capAt: [0, perimeterHeight + 0.09, -half] },
      { size: [half * 2, perimeterHeight, 0.8], at: [0, perimeterHeight / 2, half], cap: [half * 2, 0.18, 1.1], capAt: [0, perimeterHeight + 0.09, half] },
      { size: [0.8, perimeterHeight, half * 2], at: [-half, perimeterHeight / 2, 0], cap: [1.1, 0.18, half * 2], capAt: [-half, perimeterHeight + 0.09, 0] },
      { size: [0.8, perimeterHeight, half * 2], at: [half, perimeterHeight / 2, 0], cap: [1.1, 0.18, half * 2], capAt: [half, perimeterHeight + 0.09, 0] },
    ];
    for (const wall of perimeter) {
      this.addBox(wall.size, wall.at, WALL_COLOR);
      this.addBox(wall.cap, wall.capAt, SNOW_COLOR, false, false);
    }
    const buttressHeight = perimeterHeight - 0.4;
    for (const z of [-44, -34, -24, -14, -4, 6, 16, 26, 36, 44]) {
      for (const side of [-1, 1]) {
        this.addBox([0.9, buttressHeight, 1.2], [side * (half - 0.45), buttressHeight / 2, z], 0x93a2b0, false, false);
      }
    }
    for (const x of [-44, -34, -24, -14, -4, 6, 16, 26, 36, 44]) {
      for (const side of [-1, 1]) {
        this.addBox([1.2, buttressHeight, 0.9], [x, buttressHeight / 2, side * (half - 0.45)], 0x93a2b0, false, false);
      }
    }

    // LONG A: a long covered corridor on the left with arches and crate cover.
    this.addCorridorZ(-22, 20, -12, 3.2, [20, 16, 6, -4]);
    this.addCrate([-23.1, 0.45, 10], [0.9, 0.9, 0.9]);
    this.addCrate([-20.9, 0.45, -2], [0.9, 0.9, 0.9]);

    // TUNNELS B: a narrow passage on the right with its own arches.
    this.addCorridorZ(22, 20, -8, 2.4, [20, 14, 2, -8]);
    this.addCrate([22.9, 0.3, 8], [0.6, 0.6, 0.6]);
    this.addCrate([21.1, 0.3, -2], [0.6, 0.6, 0.6]);

    // MID is intentionally open: the old central wall and its arches were
    // removed so players and bots can cross the middle without detours.
    const midRing = new THREE.Mesh(
      new THREE.RingGeometry(2.4, 2.55, 48),
      new THREE.MeshBasicMaterial({ color: 0xdfeaf6, transparent: true, opacity: 0.65, side: THREE.DoubleSide }),
    );
    midRing.rotation.x = -Math.PI / 2;
    midRing.position.set(0, 0.075, 14);
    this.mapWorld.add(midRing);
    this.makeGroundLabel('MID', new THREE.Vector3(0, 0.09, 14), '#e8f2ff', 2.4);

    // BIG BUILDINGS: a northern warehouse and a southern barracks with wide
    // open fronts, window rows and snow-covered roofs, like in CS2.
    this.addLargeBuilding({ x1: -20, x2: 20, z1: -30.5, z2: -20, height: 6, openSide: 'south' });
    this.addLargeBuilding({ x1: -16, x2: 16, z1: 20, z2: 30.5, height: 6, openSide: 'north', sideWallRange: [27, 30.5] });

    // A full residential ring around the original combat lanes. These are
    // solid apartment blocks, not just decorative boxes: their footprints are
    // registered with the same collision and navigation system as other walls.
    this.addResidentialDistrict();

    // A decorated Christmas tree marks the centre of the now-open Mid lane.
    this.createChristmasTree();
    this.createFestiveGarlands();
    this.createFireworks();

    for (const [x, z] of [[-16, -28.5], [-8, -28.5], [8, -28.5], [16, -28.5], [-10, 28.5], [10, 28.5]]) {
      this.addCrate([x, 0.75, z], [1.5, 1.5, 1.5]);
    }

    // Crate cover across mid, both lanes and the plant zones.
    const crates = [
      [-10, 0.8, 10, 1.6], [-8.2, 0.6, 10, 1.2], [10, 0.8, 10, 1.6], [8.2, 1.0, 10, 2.0],
      [-10, 0.7, -2, 1.4], [10, 0.7, -2, 1.4], [2.5, 0.6, 12, 1.2],
      [-8, 0.8, 22, 1.6], [8, 0.8, 22, 1.6], [-14, 0.7, 16, 1.4], [14, 0.7, 16, 1.4],
      [-6, 0.7, -12, 1.4], [6, 0.7, -12, 1.4],
      [-22, 0.75, -18, 1.5], [-14, 0.75, -20, 1.5], [-18, 0.75, -23, 1.5],
      [22, 0.75, -18, 1.5], [14, 0.75, -20, 1.5], [18, 0.75, -23, 1.5],
    ];
    for (const [x, y, z, size] of crates) this.addCrate([x, y, z], [size, size, size]);

    for (const site of this.bombSiteLayout) {
      const color = site.id === 'A' ? 0xf27a1a : 0xf2c14e;
      const [x, , z] = site.position.toArray();
      this.addBox([5.5, 0.04, 5.5], [x, 0.03, z], color, false, false);
      this.addBox([5.8, 0.05, 0.12], [x, 0.06, z - 2.85], color, false, false);
      this.addBox([5.8, 0.05, 0.12], [x, 0.06, z + 2.85], color, false, false);
      this.addBox([0.12, 0.05, 5.8], [x - 2.85, 0.06, z], color, false, false);
      this.addBox([0.12, 0.05, 5.8], [x + 2.85, 0.06, z], color, false, false);
      this.makeGroundLabel(site.id, site.position.clone().add(new THREE.Vector3(0, 0.09, 0)), site.id === 'A' ? '#fff4e2' : '#fff8e0', 3.2);
      this.makeTextSprite(`ПЛЕНТ ${site.id}`, site.position.clone().add(new THREE.Vector3(0, 2.4, 0)), site.id === 'A' ? '#ffb15c' : '#ffe08a', 4.8);
    }

    this.makeTextSprite('LONG A', new THREE.Vector3(-22, 2.8, 18), '#eaf4ff', 4.0);
    this.makeTextSprite('MID', new THREE.Vector3(0, 3.2, 14), '#eaf4ff', 3.0);
    this.makeTextSprite('TUNNELS B', new THREE.Vector3(22, 2.8, 18), '#eaf4ff', 4.6);
    this.addBox([5, 0.03, 4], [0, 0.02, 26], 0x315f73, false, false);
    this.makeTextSprite(this.playerTeam === 0 ? 'СВОЙ СПАВН' : 'ПРОТИВНИК', new THREE.Vector3(0, 1.8, 29), '#65c9f2', 4.2);
    this.makeTextSprite(this.playerTeam === 0 ? 'ПРОТИВНИК' : 'СВОЙ СПАВН', new THREE.Vector3(0, 1.8, -29), '#f28c7a', 4.2);

    // Snow drifts piled against walls and in open corners.
    const driftMaterial = new THREE.MeshStandardMaterial({ color: 0xf4f9fd, roughness: 1 });
    const drifts = [
      [-28, 24, 3.2, 2.2], [28, 24, 3.0, 2.0], [-28, -24, 3.4, 2.4], [28, -26, 3.2, 2.2],
      [-20, 30, 2.6, 1.8], [20, 30, 2.8, 1.9], [-24, -30, 3.0, 2.0], [24, -30, 2.8, 1.9],
      [-16, 1, 2.2, 1.6], [16, 1, 2.2, 1.6], [-25, 8, 1.8, 3.0], [25, 8, 1.8, 3.0],
    ];
    for (const [x, z, scaleX, scaleZ] of drifts) {
      const drift = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), driftMaterial);
      drift.position.set(x, -0.05, z);
      drift.scale.set(scaleX, 0.32, scaleZ);
      this.mapWorld.add(drift);
    }

    // Distant snowy hills and pine trees beyond the playable perimeter.
    const hillMaterial = new THREE.MeshStandardMaterial({ color: 0xe4edf6, roughness: 1 });
    for (const [x, z, scale] of [[-68, -18, 1.6], [68, -20, 1.8], [-68, 20, 1.4], [68, 22, 1.5], [0, -68, 2.0], [0, 68, 1.7]]) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(8, 16, 8), hillMaterial);
      hill.position.set(x, -1.2, z);
      hill.scale.set(scale, 0.5, scale);
      this.mapWorld.add(hill);
    }
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x5b4632, roughness: 1 });
    const needlesMaterial = new THREE.MeshStandardMaterial({ color: 0x2f5d4a, roughness: 1 });
    const trunkGeometry = new THREE.CylinderGeometry(0.22, 0.32, 2.4, 8);
    const needlesGeometry = new THREE.ConeGeometry(1.7, 4.2, 10);
    const snowConeGeometry = new THREE.ConeGeometry(1.45, 2.6, 10);
    const trees = [
      [-52, -30, 1.1], [-54, -12, 1.3], [-52, 8, 1.0], [-54, 28, 1.2],
      [52, -30, 1.2], [54, -10, 1.1], [52, 10, 1.3], [54, 30, 1.0],
      [-24, -52, 1.2], [-6, -54, 1.0], [12, -52, 1.3], [28, -52, 1.1],
      [-20, 52, 1.1], [0, 54, 1.3], [20, 52, 1.0],
      // A few courtyard trees remain visible inside the expanded district.
      [-31, 30, 0.85], [31, 30, 0.85], [-31, -30, 0.85], [31, -30, 0.85],
    ];
    for (const [x, z, scale] of trees) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
      trunk.position.y = 1.2;
      const needles = new THREE.Mesh(needlesGeometry, needlesMaterial);
      needles.position.y = 3.6;
      const snowCone = new THREE.Mesh(snowConeGeometry, driftMaterial);
      snowCone.position.y = 4.9;
      tree.add(trunk, needles, snowCone);
      tree.position.set(x, 0, z);
      tree.scale.setScalar(scale);
      this.mapWorld.add(tree);
    }

    this.createSnowfall();
  }

  makeSnowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    context.fillStyle = '#eef4fa';
    context.fillRect(0, 0, 128, 128);
    let seed = 23;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let index = 0; index < 2200; index += 1) {
      context.fillStyle = random() > 0.5 ? 'rgba(255, 255, 255, 0.35)' : 'rgba(150, 175, 200, 0.16)';
      const size = random() * 2 + 0.5;
      context.fillRect(random() * 128, random() * 128, size, size);
    }
    // Faint wind ripples and boot tracks in the snow.
    context.strokeStyle = 'rgba(140, 165, 190, 0.18)';
    context.lineWidth = 1.4;
    for (let y = 10; y < 128; y += 22) {
      context.beginPath();
      context.moveTo(0, y);
      context.bezierCurveTo(32, y - 4, 96, y + 4, 128, y);
      context.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    const repeat = 14 * (MAP_HALF / 32) * MAP_SCALE;
    texture.repeat.set(repeat, repeat);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  segmentRuns(from, to, archPositions, gap) {
    const sorted = [...archPositions].sort((a, b) => a - b);
    const runs = [];
    let cursor = from;
    for (const arch of sorted) {
      const start = arch - gap;
      const end = arch + gap;
      if (start > cursor) runs.push([cursor, Math.min(start, to)]);
      cursor = Math.max(cursor, end);
    }
    if (cursor < to) runs.push([cursor, to]);
    return runs.filter(([start, end]) => end - start > 0.05);
  }

  addCorridorZ(centerX, zStart, zEnd, innerWidth, archPositions = []) {
    const offset = innerWidth / 2 + 0.4;
    const from = Math.min(zStart, zEnd);
    const to = Math.max(zStart, zEnd);
    for (const side of [-1, 1]) {
      const x = centerX + side * offset;
      for (const [start, end] of this.segmentRuns(from, to, archPositions, 0.6)) {
        const length = end - start;
        const centerZ = (start + end) / 2;
        this.addBox([0.8, WALL_HEIGHT, length], [x, WALL_HEIGHT / 2, centerZ], WALL_COLOR);
        this.addBox([1.0, 0.16, length], [x, WALL_HEIGHT + 0.08, centerZ], SNOW_COLOR, false, false);
      }
    }
    for (const z of archPositions) {
      this.addArch(centerX, z, innerWidth + 0.8, WALL_HEIGHT, 1.2, WALL_COLOR, SNOW_COLOR);
    }
  }

  addResidentialDistrict() {
    // Ten apartment buildings form a readable residential ring around the
    // original lanes. The two courtyard towers make the district visible from
    // Mid as well as from the new outer streets.
    const buildings = [
      { id: 'west-north', x1: -44, x2: -35, z1: -27, z2: -7, height: 16, floors: 5, color: 0xb18b72, entrance: 'east' },
      { id: 'west-south', x1: -44, x2: -35, z1: 7, z2: 27, height: 14, floors: 4, color: 0xc2a07d, entrance: 'east' },
      { id: 'east-north', x1: 35, x2: 44, z1: -27, z2: -7, height: 15, floors: 5, color: 0x9caeb9, entrance: 'west' },
      { id: 'east-south', x1: 35, x2: 44, z1: 7, z2: 27, height: 16, floors: 5, color: 0xb7836d, entrance: 'west' },
      { id: 'north-west', x1: -27, x2: -7, z1: -44, z2: -35, height: 13, floors: 4, color: 0xc1b08e, entrance: 'south' },
      { id: 'north-east', x1: 7, x2: 27, z1: -44, z2: -35, height: 15, floors: 5, color: 0xa8b5bd, entrance: 'south' },
      { id: 'south-west', x1: -27, x2: -7, z1: 35, z2: 44, height: 14, floors: 4, color: 0xb99a82, entrance: 'north' },
      { id: 'south-east', x1: 7, x2: 27, z1: 35, z2: 44, height: 16, floors: 5, color: 0xc4ad8d, entrance: 'north' },
      { id: 'west-courtyard', x1: -32, x2: -28, z1: -5, z2: 5, height: 10.5, floors: 3, color: 0x9fb3c0, entrance: 'east' },
      { id: 'east-courtyard', x1: 28, x2: 32, z1: -5, z2: 5, height: 10.5, floors: 3, color: 0xb59a83, entrance: 'west' },
    ];
    for (const building of buildings) this.addApartmentBuilding(building);

    // Dark, snow-edged streets make the larger playable area feel like a
    // quarter rather than an empty extension of the old arena.
    const roads = [
      [-32, 32, -34.4, -31.2],
      [-32, 32, 31.2, 34.4],
      [-34.6, -32.4, -30, 30],
      [32.4, 34.6, -30, 30],
    ];
    for (const [x1, x2, z1, z2] of roads) {
      this.addBox(
        [x2 - x1, 0.035, z2 - z1],
        [(x1 + x2) / 2, 0.025, (z1 + z2) / 2],
        0x667681,
        false,
        false,
      );
    }
    // Thin snow strips along the roads keep the winter palette consistent.
    for (const z of [-31.15, -34.45, 31.15, 34.45]) {
      this.addBox([64, 0.045, 0.16], [0, 0.055, z], SNOW_COLOR, false, false);
    }
    for (const x of [-32.35, -34.65, 32.35, 34.65]) {
      this.addBox([0.16, 0.045, 60], [x, 0.055, 0], SNOW_COLOR, false, false);
    }
    this.makeGroundLabel('КВАРТАЛ', new THREE.Vector3(0, 0.09, 32.8), '#e8f2ff', 3.8);
    this.makeTextSprite('ЖИЛОЙ КВАРТАЛ', new THREE.Vector3(0, 2.2, 32.8), '#eaf4ff', 5.2);
  }

  addApartmentBuilding({ id, x1, x2, z1, z2, height, floors, color, entrance = 'south' }) {
    const width = x2 - x1;
    const depth = z2 - z1;
    const centerX = (x1 + x2) / 2;
    const centerZ = (z1 + z2) / 2;
    const floorHeight = height / floors;
    const body = this.addBox([width, height, depth], [centerX, height / 2, centerZ], color);
    body.name = `apartment-${id}`;
    body.userData.apartment = true;
    body.userData.floors = floors;
    this.apartmentBuildings.push({ id, x1, x2, z1, z2, height, floors, entrance, mesh: body });

    // Repeated facade pieces are batched into a handful of InstancedMeshes.
    // Only the solid body participates in collision and bullet raycasts; the
    // thin decorative pieces must not create hundreds of navigation obstacles.
    const batches = new Map();
    const detail = (size, position, detailColor) => {
      if (!batches.has(detailColor)) batches.set(detailColor, []);
      batches.get(detailColor).push({ size, position });
    };
    const frameColor = 0xd8e0e5;
    const glassColor = 0x294556;
    const sillColor = 0xe8eef2;
    const balconyColor = 0x87949c;
    const railColor = 0x4e606c;
    const doorColor = 0x354854;
    const roofColor = 0x7f8e98;
    const windowHeight = Math.min(1.55, floorHeight * 0.48);

    // Foundation, flat roof, snow and a small roof access/chimney silhouette.
    detail([width + 0.3, 0.35, depth + 0.3], [centerX, 0.175, centerZ], 0x788892);
    detail([width + 0.5, 0.3, depth + 0.5], [centerX, height + 0.15, centerZ], roofColor);
    detail([width + 0.7, 0.18, depth + 0.7], [centerX, height + 0.39, centerZ], SNOW_COLOR);
    detail([0.75, 1.35, 0.75], [x1 + 1.25, height + 0.95, z1 + 1.25], roofColor);
    detail([0.9, 0.14, 0.9], [x1 + 1.25, height + 1.69, z1 + 1.25], SNOW_COLOR);

    const positionsAlong = (length) => {
      const count = Math.max(1, Math.floor((length - 1.4) / 3));
      const usable = Math.max(0, length - 2.4);
      return Array.from({ length: count }, (_, index) => (
        count === 1 ? 0 : -usable / 2 + usable * index / (count - 1)
      ));
    };
    const addWindowZ = (x, z, facing, y) => {
      detail([1.65, windowHeight + 0.25, 0.16], [x, y, z + facing * 0.09], frameColor);
      detail([1.35, windowHeight, 0.18], [x, y, z + facing * 0.18], glassColor);
      detail([1.8, 0.12, 0.42], [x, y - windowHeight / 2 - 0.15, z + facing * 0.18], sillColor);
      detail([0.08, windowHeight, 0.2], [x, y, z + facing * 0.29], frameColor);
    };
    const addWindowX = (x, z, facing, y) => {
      detail([0.16, windowHeight + 0.25, 1.65], [x + facing * 0.09, y, z], frameColor);
      detail([0.18, windowHeight, 1.35], [x + facing * 0.18, y, z], glassColor);
      detail([0.42, 0.12, 1.8], [x + facing * 0.18, y - windowHeight / 2 - 0.15, z], sillColor);
      detail([0.2, windowHeight, 0.08], [x + facing * 0.29, y, z], frameColor);
    };
    const addBalconyZ = (x, z, facing, y) => {
      const bottom = y - windowHeight / 2 - 0.18;
      detail([2.0, 0.16, 0.85], [x, bottom, z + facing * 0.48], balconyColor);
      detail([2.0, 0.08, 0.08], [x, bottom + 0.72, z + facing * 0.9], railColor);
      for (const side of [-1, 1]) {
        detail([0.08, 0.72, 0.08], [x + side * 0.96, bottom + 0.36, z + facing * 0.9], railColor);
        detail([0.08, 0.08, 0.85], [x + side * 0.96, bottom + 0.72, z + facing * 0.48], railColor);
      }
    };
    const addBalconyX = (x, z, facing, y) => {
      const bottom = y - windowHeight / 2 - 0.18;
      detail([0.85, 0.16, 2.0], [x + facing * 0.48, bottom, z], balconyColor);
      detail([0.08, 0.08, 2.0], [x + facing * 0.9, bottom + 0.72, z], railColor);
      for (const side of [-1, 1]) {
        detail([0.08, 0.72, 0.08], [x + facing * 0.9, bottom + 0.36, z + side * 0.96], railColor);
        detail([0.85, 0.08, 0.08], [x + facing * 0.48, bottom + 0.72, z + side * 0.96], railColor);
      }
    };
    const addDoorZ = (x, z, facing) => {
      detail([1.65, 2.65, 0.18], [x, 1.325, z + facing * 0.12], frameColor);
      detail([1.35, 2.4, 0.2], [x, 1.2, z + facing * 0.23], doorColor);
      detail([0.12, 0.12, 0.12], [x + 0.45, 1.25, z + facing * 0.36], sillColor);
      detail([2.1, 0.18, 0.8], [x, 0.09, z + facing * 0.45], sillColor);
    };
    const addDoorX = (x, z, facing) => {
      detail([0.18, 2.65, 1.65], [x + facing * 0.12, 1.325, z], frameColor);
      detail([0.2, 2.4, 1.35], [x + facing * 0.23, 1.2, z], doorColor);
      detail([0.12, 0.12, 0.12], [x + facing * 0.36, 1.25, z + 0.45], sillColor);
      detail([0.8, 0.18, 2.1], [x + facing * 0.45, 0.09, z], sillColor);
    };

    const xPositions = positionsAlong(width).map((offset) => centerX + offset);
    const zPositions = positionsAlong(depth).map((offset) => centerZ + offset);
    for (let floor = 0; floor < floors; floor += 1) {
      const y = (floor + 0.58) * floorHeight;
      // Horizontal floor bands make the number of storeys legible from afar.
      if (floor > 0) {
        const bandY = floor * floorHeight;
        detail([width + 0.16, 0.12, 0.22], [centerX, bandY, z1 - 0.02], frameColor);
        detail([width + 0.16, 0.12, 0.22], [centerX, bandY, z2 + 0.02], frameColor);
        detail([0.22, 0.12, depth + 0.16], [x1 - 0.02, bandY, centerZ], frameColor);
        detail([0.22, 0.12, depth + 0.16], [x2 + 0.02, bandY, centerZ], frameColor);
      }
      xPositions.forEach((x, index) => {
        for (const [z, facing] of [[z1, -1], [z2, 1]]) {
          const isEntrance = floor === 0
            && ((entrance === 'south' && z === z2) || (entrance === 'north' && z === z1))
            && Math.abs(x - centerX) < 1;
          if (!isEntrance) addWindowZ(x, z, facing, y);
          if (floor > 0 && index % 2 === 0) addBalconyZ(x, z, facing, y);
        }
      });
      zPositions.forEach((z, index) => {
        for (const [x, facing] of [[x1, -1], [x2, 1]]) {
          const isEntrance = floor === 0
            && ((entrance === 'east' && x === x2) || (entrance === 'west' && x === x1))
            && Math.abs(z - centerZ) < 1;
          if (!isEntrance) addWindowX(x, z, facing, y);
          if (floor > 0 && index % 2 === 0) addBalconyX(x, z, facing, y);
        }
      });
    }

    if (entrance === 'east') addDoorX(x2, centerZ, 1);
    else if (entrance === 'west') addDoorX(x1, centerZ, -1);
    else if (entrance === 'north') addDoorZ(centerX, z1, -1);
    else addDoorZ(centerX, z2, 1);

    for (const [detailColor, items] of batches) {
      const isGlass = detailColor === glassColor;
      const material = new THREE.MeshStandardMaterial({
        color: detailColor,
        roughness: isGlass ? 0.28 : 0.82,
        metalness: isGlass ? 0.18 : detailColor === railColor ? 0.24 : 0.02,
        emissive: isGlass ? 0xd98b3c : 0x000000,
        emissiveIntensity: isGlass ? 0.85 : 0,
      });
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, items.length);
      const matrix = new THREE.Matrix4();
      const identity = new THREE.Quaternion();
      items.forEach(({ size, position }, index) => {
        matrix.compose(new THREE.Vector3(...position), identity, new THREE.Vector3(...size));
        mesh.setMatrixAt(index, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.name = `apartment-${id}-details`;
      mesh.userData.apartmentDetails = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.mapWorld.add(mesh);
    }
  }

  addLargeBuilding({ x1, x2, z1, z2, height = 6, openSide = 'south', sideWallRange = null }) {
    const width = x2 - x1;
    const depth = z2 - z1;
    const centerX = (x1 + x2) / 2;
    const centerZ = (z1 + z2) / 2;
    const wallColor = 0x9fb0bf;
    const windowColor = 0x2c3e50;
    const frameColor = 0xc5d0d9;
    const sillColor = 0xd4dde5;
    // A concrete floor and ceiling beams give the interior a building-like
    // depth while the snow remains visible around the walls.
    this.addBox([width - 1, 0.025, depth - 1], [centerX, 0.015, centerZ], 0xd9e2ea, false, false);
    for (let z = z1 + 3; z < z2 - 1; z += 3) {
      this.addBox([width - 0.8, 0.16, 0.18], [centerX, height - 0.18, z], 0x718391, false, false);
    }
    // Flat roof with a thick layer of snow.
    this.addBox([width, 0.3, depth], [centerX, height + 0.15, centerZ], 0x8fa0b0, false, false);
    this.addBox([width + 0.5, 0.2, depth + 0.5], [centerX, height + 0.4, centerZ], SNOW_COLOR, false, false);
    // Side walls with snow caps and window rows.
    const [wallFrom, wallTo] = sideWallRange || [z1, z2];
    for (const x of [x1, x2]) {
      const length = wallTo - wallFrom;
      if (length <= 0.1) continue;
      const wallCenterZ = (wallFrom + wallTo) / 2;
      this.addBox([0.5, height, length], [x, height / 2, wallCenterZ], wallColor);
      this.addBox([0.7, 0.18, length], [x, height + 0.09, wallCenterZ], SNOW_COLOR, false, false);
      for (let z = wallFrom + 1.6; z < wallTo - 1; z += 3.2) {
        this.addBox([0.72, 1.38, 1.78], [x, 3.2, z], frameColor, false, false);
        this.addBox([0.78, 1.2, 1.6], [x, 3.2, z], windowColor, false, false);
        this.addBox([0.9, 0.1, 1.85], [x, 2.52, z], sillColor, false, false);
      }
    }
    // Back facade with windows, rising above the perimeter wall.
    const backZ = openSide === 'south' ? z1 : z2;
    this.addBox([width, height, 0.5], [centerX, height / 2, backZ], wallColor);
    this.addBox([width + 0.2, 0.18, 0.7], [centerX, height + 0.09, backZ], SNOW_COLOR, false, false);
    for (let x = x1 + 2; x < x2 - 1; x += 4) {
      this.addBox([1.78, 1.38, 0.72], [x, 3.2, backZ], frameColor, false, false);
      this.addBox([1.6, 1.2, 0.78], [x, 3.2, backZ], windowColor, false, false);
      this.addBox([1.85, 0.1, 0.9], [x, 2.52, backZ], sillColor, false, false);
    }
    // Wide entrance: a beam over the open side and two pillars.
    const openZ = openSide === 'south' ? z2 : z1;
    this.addBox([width, 1.2, 0.5], [centerX, height - 0.6, openZ], wallColor, false, false);
    this.addBox([width + 0.2, 0.18, 0.7], [centerX, height + 0.09, openZ], SNOW_COLOR, false, false);
    for (const x of [x1 + 0.25, x2 - 0.25]) {
      this.addBox([0.5, height, 0.5], [x, height / 2, openZ], wallColor);
    }
  }

  createFestiveGarlands() {
    const wirePositions = [];
    const lightPositions = [];
    const lightColors = [];
    const lightPhases = [];
    const palette = [0xff5364, 0xffd166, 0x65c9f2, 0xb28dff, 0x7ee787].map(color => new THREE.Color(color));
    let swagIndex = 0;
    const addSwag = (start, end, sag = 0.65, segments = 14) => {
      let previous = null;
      for (let index = 0; index <= segments; index += 1) {
        const t = index / segments;
        const point = new THREE.Vector3(
          THREE.MathUtils.lerp(start.x, end.x, t),
          THREE.MathUtils.lerp(start.y, end.y, t) - Math.sin(Math.PI * t) * sag,
          THREE.MathUtils.lerp(start.z, end.z, t),
        );
        if (previous) wirePositions.push(previous.x, previous.y, previous.z, point.x, point.y, point.z);
        if (index % 2 === 0 || index === segments) {
          const lightIndex = lightPhases.length;
          const color = palette[(swagIndex + lightIndex) % palette.length];
          lightPositions.push(point.x, point.y, point.z);
          lightColors.push(color.r, color.g, color.b);
          lightPhases.push(lightIndex * 0.37 + swagIndex * 0.11);
        }
        previous = point;
      }
      swagIndex += 1;
    };

    // Garlands on the inner face of all four tall perimeter walls.
    const wallY = 11.5;
    for (let start = -44; start < 44; start += 8) {
      const end = Math.min(start + 8, 44);
      addSwag(new THREE.Vector3(start, wallY, -47.45), new THREE.Vector3(end, wallY, -47.45), 0.75, 12);
      addSwag(new THREE.Vector3(start, wallY, 47.45), new THREE.Vector3(end, wallY, 47.45), 0.75, 12);
      addSwag(new THREE.Vector3(-47.45, wallY, start), new THREE.Vector3(-47.45, wallY, end), 0.75, 12);
      addSwag(new THREE.Vector3(47.45, wallY, start), new THREE.Vector3(47.45, wallY, end), 0.75, 12);
    }

    // Every apartment gets garlands on all four facades and an additional
    // lower swag above its entrance.
    for (const building of this.apartmentBuildings) {
      const y = Math.min(building.height - 1, 5 + (building.floors % 3) * 1.4);
      const inset = 0.45;
      const offset = 0.28;
      const facades = {
        north: [
          new THREE.Vector3(building.x1 + inset, y, building.z1 - offset),
          new THREE.Vector3(building.x2 - inset, y, building.z1 - offset),
        ],
        south: [
          new THREE.Vector3(building.x1 + inset, y, building.z2 + offset),
          new THREE.Vector3(building.x2 - inset, y, building.z2 + offset),
        ],
        west: [
          new THREE.Vector3(building.x1 - offset, y, building.z1 + inset),
          new THREE.Vector3(building.x1 - offset, y, building.z2 - inset),
        ],
        east: [
          new THREE.Vector3(building.x2 + offset, y, building.z1 + inset),
          new THREE.Vector3(building.x2 + offset, y, building.z2 - inset),
        ],
      };
      for (const [start, end] of Object.values(facades)) addSwag(start, end, 0.55, 12);
      const entrance = facades[building.entrance] || facades.south;
      addSwag(entrance[0].clone().setY(2.8), entrance[1].clone().setY(2.8), 0.45, 12);
    }

    // The two large buildings and both covered lanes join the decoration too.
    addSwag(new THREE.Vector3(-19, 5.2, -30.8), new THREE.Vector3(19, 5.2, -30.8), 0.7, 20);
    addSwag(new THREE.Vector3(-15, 5.2, 30.8), new THREE.Vector3(15, 5.2, 30.8), 0.7, 20);
    for (const x of [-23.55, -20.45]) {
      addSwag(new THREE.Vector3(x, 3.4, -10), new THREE.Vector3(x, 3.4, 18), 0.5, 24);
    }
    for (const x of [20.85, 23.15]) {
      addSwag(new THREE.Vector3(x, 3.4, -8), new THREE.Vector3(x, 3.4, 18), 0.5, 24);
    }

    const group = new THREE.Group();
    group.name = 'festive-wall-garlands';
    this.mapWorld.add(group);
    const wire = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wirePositions, 3)),
      new THREE.LineBasicMaterial({ color: 0x8a6a45, transparent: true, opacity: 0.65 }),
    );
    wire.name = 'festive-garland-wires';
    group.add(wire);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(lightPositions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(lightColors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.26,
      map: this.christmasTree?.lightMaterial.map || null,
      transparent: true,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const points = new THREE.Points(geometry, material);
    points.name = 'festive-garland-lights';
    points.frustumCulled = false;
    group.add(points);
    this.festiveGarlands = {
      points,
      material,
      baseColors: new Float32Array(lightColors),
      phases: new Float32Array(lightPhases),
      time: 0,
    };
    this.updateFestiveGarlands(0);
  }

  createFireworks() {
    const maxParticles = 720;
    const positions = new Float32Array(maxParticles * 3);
    const colors = new Float32Array(maxParticles * 3);
    const baseColors = new Float32Array(maxParticles * 3);
    const velocities = new Float32Array(maxParticles * 3);
    const life = new Float32Array(maxParticles);
    for (let index = 0; index < maxParticles; index += 1) positions[index * 3 + 1] = -1000;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.46,
      map: this.christmasTree?.lightMaterial.map || null,
      transparent: true,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geometry, material);
    points.name = 'animated-fireworks';
    points.frustumCulled = false;
    this.world.add(points);

    // Use the browser's local timezone for the entire New Year show.
    const showStart = new Date(2027, 0, 1, 0, 10, 0, 0).getTime();
    const showEnd = new Date(2027, 0, 2, 0, 0, 0, 0).getTime();
    this.fireworks = {
      points,
      positions,
      colors,
      baseColors,
      velocities,
      life,
      cursor: 0,
      burst: 0,
      startAt: showStart,
      endAt: showEnd,
      nextBurstAt: showStart,
      showStarted: false,
      time: 0,
      palette: [0xff5364, 0xffd166, 0x65c9f2, 0x7ee787, 0xb28dff, 0xffffff]
        .map(color => new THREE.Color(color)),
    };
  }

  spawnFirework(center = null) {
    const fireworks = this.fireworks;
    if (!fireworks) return;
    const origin = center || new THREE.Vector3(rand(-42, 42), rand(30, 48), rand(-42, 42));
    const count = 80;
    for (let particle = 0; particle < count; particle += 1) {
      const index = fireworks.cursor;
      fireworks.cursor = (fireworks.cursor + 1) % fireworks.life.length;
      const offset = index * 3;
      fireworks.positions[offset] = origin.x;
      fireworks.positions[offset + 1] = origin.y;
      fireworks.positions[offset + 2] = origin.z;

      const theta = rand(0, Math.PI * 2);
      const vertical = rand(-1, 1);
      const radial = Math.sqrt(1 - vertical * vertical);
      const speed = rand(3.5, 8.5);
      fireworks.velocities[offset] = Math.cos(theta) * radial * speed;
      fireworks.velocities[offset + 1] = vertical * speed + 1.2;
      fireworks.velocities[offset + 2] = Math.sin(theta) * radial * speed;
      fireworks.life[index] = rand(1.2, 2.2);

      const color = fireworks.palette[(fireworks.burst + particle) % fireworks.palette.length];
      const brightness = rand(0.75, 1);
      fireworks.baseColors[offset] = color.r * brightness;
      fireworks.baseColors[offset + 1] = color.g * brightness;
      fireworks.baseColors[offset + 2] = color.b * brightness;
      fireworks.colors[offset] = fireworks.baseColors[offset];
      fireworks.colors[offset + 1] = fireworks.baseColors[offset + 1];
      fireworks.colors[offset + 2] = fireworks.baseColors[offset + 2];
    }
    fireworks.burst += 1;
  }

  clearFireworks() {
    const fireworks = this.fireworks;
    if (!fireworks) return;
    fireworks.life.fill(0);
    for (let index = 0; index < fireworks.life.length; index += 1) {
      const offset = index * 3;
      fireworks.positions[offset + 1] = -1000;
      fireworks.colors[offset] = 0;
      fireworks.colors[offset + 1] = 0;
      fireworks.colors[offset + 2] = 0;
    }
    fireworks.points.geometry.attributes.position.needsUpdate = true;
    fireworks.points.geometry.attributes.color.needsUpdate = true;
  }

  updateFireworks(dt) {
    const fireworks = this.fireworks;
    if (!fireworks) return;
    fireworks.time += dt;
    const now = Date.now();
    const inShow = now >= fireworks.startAt && now < fireworks.endAt;
    if (!inShow) {
      if (fireworks.showStarted) {
        fireworks.showStarted = false;
        fireworks.nextBurstAt = fireworks.startAt;
        this.clearFireworks();
      }
    } else {
      if (!fireworks.showStarted) {
        fireworks.showStarted = true;
        fireworks.nextBurstAt = now;
      }
      if (now >= fireworks.nextBurstAt) {
        this.spawnFirework();
        fireworks.nextBurstAt = now + rand(900, 1600);
      }
    }

    const { positions, colors, baseColors, velocities, life } = fireworks;
    for (let index = 0; index < life.length; index += 1) {
      if (life[index] <= 0) continue;
      const offset = index * 3;
      life[index] -= dt;
      if (life[index] <= 0) {
        positions[offset + 1] = -1000;
        colors[offset] = 0;
        colors[offset + 1] = 0;
        colors[offset + 2] = 0;
        continue;
      }
      velocities[offset + 1] -= 4.8 * dt;
      positions[offset] += velocities[offset] * dt;
      positions[offset + 1] += velocities[offset + 1] * dt;
      positions[offset + 2] += velocities[offset + 2] * dt;
      const fade = Math.min(1, life[index] / 0.45);
      colors[offset] = baseColors[offset] * fade;
      colors[offset + 1] = baseColors[offset + 1] * fade;
      colors[offset + 2] = baseColors[offset + 2] * fade;
    }
    fireworks.points.geometry.attributes.position.needsUpdate = true;
    fireworks.points.geometry.attributes.color.needsUpdate = true;
  }

  createChristmasTree() {
    const tree = new THREE.Group();
    tree.name = 'christmas-tree';
    tree.userData.christmasTree = true;
    this.mapWorld.add(tree);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.55, 2.2, 10),
      new THREE.MeshStandardMaterial({ color: 0x5b4632, roughness: 1 }),
    );
    trunk.position.y = 1.1;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tree.add(trunk);
    this.worldShootables.push(trunk);

    const layers = [
      { radius: 3.2, height: 4.0, y: 2.3, color: 0x174c3a },
      { radius: 2.55, height: 3.6, y: 4.1, color: 0x1d5b42 },
      { radius: 1.85, height: 3.2, y: 5.8, color: 0x236548 },
      { radius: 1.1, height: 2.8, y: 7.3, color: 0x2b7350 },
    ];
    for (const layer of layers) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(layer.radius, layer.height, 20),
        new THREE.MeshStandardMaterial({ color: layer.color, roughness: 0.92, metalness: 0.02 }),
      );
      cone.position.y = layer.y;
      cone.castShadow = true;
      cone.receiveShadow = true;
      tree.add(cone);
      this.worldShootables.push(cone);

      // A thin snow rim keeps the tree consistent with the winter map.
      const snowRim = new THREE.Mesh(
        new THREE.ConeGeometry(layer.radius * 1.015, 0.18, 20),
        new THREE.MeshStandardMaterial({ color: SNOW_COLOR, roughness: 1 }),
      );
      snowRim.position.y = layer.y - layer.height / 2 + 0.09;
      tree.add(snowRim);
    }

    const ornamentColors = [0xff5364, 0xffd166, 0x65c9f2, 0xb28dff, 0x7ee787];
    const ornamentBatches = new Map();
    const addOrnament = (position, colorIndex) => {
      if (!ornamentBatches.has(colorIndex)) ornamentBatches.set(colorIndex, []);
      ornamentBatches.get(colorIndex).push(position);
    };
    layers.forEach((layer, layerIndex) => {
      const count = [18, 15, 12, 8][layerIndex];
      const baseY = layer.y - layer.height / 2;
      for (let index = 0; index < count; index += 1) {
        const t = (index + 0.5) / count;
        const y = baseY + 0.45 + t * (layer.height - 0.9);
        const coneRadius = layer.radius * (1 - (y - baseY) / layer.height);
        const angle = index * 2.399963 + layerIndex * 0.7;
        const radius = coneRadius + 0.16;
        addOrnament(
          new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius),
          (index + layerIndex) % ornamentColors.length,
        );
      }
    });
    const ornamentGeometry = new THREE.SphereGeometry(0.19, 12, 8);
    const ornamentMatrix = new THREE.Matrix4();
    for (const [colorIndex, positions] of ornamentBatches) {
      const color = ornamentColors[colorIndex];
      const mesh = new THREE.InstancedMesh(
        ornamentGeometry,
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.25,
          metalness: 0.35,
          emissive: color,
          emissiveIntensity: 0.22,
        }),
        positions.length,
      );
      positions.forEach((position, index) => {
        ornamentMatrix.makeTranslation(position.x, position.y, position.z);
        mesh.setMatrixAt(index, ornamentMatrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.name = `christmas-ornaments-${colorIndex}`;
      mesh.userData.christmasOrnament = true;
      tree.add(mesh);
    }

    // A spiral wire and additive points form a garland that can chase colours
    // around the tree without allocating objects in the animation loop.
    const garland = new THREE.Group();
    garland.name = 'christmas-garland';
    tree.add(garland);
    const wirePoints = [];
    const lightPositions = [];
    const samples = 144;
    for (let index = 0; index <= samples; index += 1) {
      const t = index / samples;
      const y = 1.0 + t * 7.2;
      const radius = Math.max(0.32, 3.05 * (1 - t) + 0.18);
      const angle = t * Math.PI * 2 * 6;
      const point = new THREE.Vector3(
        Math.cos(angle) * (radius + 0.18),
        y,
        Math.sin(angle) * (radius + 0.18),
      );
      wirePoints.push(point);
      if (index % 3 === 0) lightPositions.push(point);
    }
    const wire = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(wirePoints),
      new THREE.LineBasicMaterial({ color: 0x8a6a45, transparent: true, opacity: 0.75 }),
    );
    garland.add(wire);

    const lightArray = new Float32Array(lightPositions.length * 3);
    lightPositions.forEach((point, index) => point.toArray(lightArray, index * 3));
    const lightColors = new Float32Array(lightPositions.length * 3);
    const lightGeometry = new THREE.BufferGeometry();
    lightGeometry.setAttribute('position', new THREE.BufferAttribute(lightArray, 3));
    lightGeometry.setAttribute('color', new THREE.BufferAttribute(lightColors, 3));
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 64;
    glowCanvas.height = 64;
    const glowContext = glowCanvas.getContext('2d');
    const glowGradient = glowContext.createRadialGradient(32, 32, 1, 32, 32, 31);
    glowGradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
    glowGradient.addColorStop(0.25, 'rgba(255, 255, 255, 0.9)');
    glowGradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
    glowContext.fillStyle = glowGradient;
    glowContext.fillRect(0, 0, 64, 64);
    const glowTexture = new THREE.CanvasTexture(glowCanvas);
    glowTexture.colorSpace = THREE.SRGBColorSpace;
    const lightMaterial = new THREE.PointsMaterial({
      size: 0.38,
      map: glowTexture,
      transparent: true,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const lights = new THREE.Points(lightGeometry, lightMaterial);
    lights.name = 'christmas-garland-lights';
    garland.add(lights);

    const starCanvas = document.createElement('canvas');
    starCanvas.width = 128;
    starCanvas.height = 128;
    const starContext = starCanvas.getContext('2d');
    const starGlow = starContext.createRadialGradient(64, 64, 4, 64, 64, 62);
    starGlow.addColorStop(0, 'rgba(255, 239, 160, 0.65)');
    starGlow.addColorStop(1, 'rgba(255, 210, 90, 0)');
    starContext.fillStyle = starGlow;
    starContext.fillRect(0, 0, 128, 128);
    starContext.beginPath();
    for (let index = 0; index < 10; index += 1) {
      const angle = -Math.PI / 2 + index * Math.PI / 5;
      const radius = index % 2 === 0 ? 46 : 20;
      const x = 64 + Math.cos(angle) * radius;
      const y = 64 + Math.sin(angle) * radius;
      if (index === 0) starContext.moveTo(x, y);
      else starContext.lineTo(x, y);
    }
    starContext.closePath();
    starContext.fillStyle = '#fff2a6';
    starContext.shadowColor = '#ffd166';
    starContext.shadowBlur = 12;
    starContext.fill();
    const starTexture = new THREE.CanvasTexture(starCanvas);
    starTexture.colorSpace = THREE.SRGBColorSpace;
    const star = new THREE.Sprite(new THREE.SpriteMaterial({
      map: starTexture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }));
    star.name = 'christmas-star';
    star.position.set(0, 9.0, 0);
    star.scale.set(2.2, 2.2, 1);
    tree.add(star);

    const treeLight = new THREE.PointLight(0xffc46b, 1.2, 14, 2);
    treeLight.position.set(0, 4.2, 0);
    tree.add(treeLight);

    // The collision follows the lower foliage, not the decorative outer tips.
    // Navigation can route around it while spawns and bomb sites stay clear.
    const radius = 2.2 * this.mapScale;
    this.obstacles.push({
      minX: -radius,
      maxX: radius,
      minZ: -radius,
      maxZ: radius,
      height: 8.8,
    });
    this.navigation = null;

    this.christmasTree = {
      tree,
      garland,
      lights,
      lightGeometry,
      lightMaterial,
      lightCount: lightPositions.length,
      star,
      treeLight,
      time: 0,
      color: new THREE.Color(),
    };
    this.updateChristmasTree(0);
  }

  createNightSky() {
    // The sky dome follows the player horizontally, like a skybox, while the
    // procedural stars and moon stay fixed relative to the viewing direction.
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 1024;
    skyCanvas.height = 512;
    const skyContext = skyCanvas.getContext('2d');
    const gradient = skyContext.createLinearGradient(0, 0, 0, skyCanvas.height);
    gradient.addColorStop(0, '#02040d');
    gradient.addColorStop(0.48, '#071329');
    gradient.addColorStop(0.76, '#172a44');
    gradient.addColorStop(1, '#31465c');
    skyContext.fillStyle = gradient;
    skyContext.fillRect(0, 0, skyCanvas.width, skyCanvas.height);

    let seed = 73;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let index = 0; index < 520; index += 1) {
      const x = random() * skyCanvas.width;
      const y = random() * skyCanvas.height * 0.78;
      const radius = random() * 1.15 + 0.35;
      const alpha = random() * 0.65 + 0.25;
      skyContext.fillStyle = `rgba(220, 234, 255, ${alpha})`;
      skyContext.beginPath();
      skyContext.arc(x, y, radius, 0, Math.PI * 2);
      skyContext.fill();
      if (index % 37 === 0) {
        skyContext.strokeStyle = `rgba(220, 234, 255, ${alpha * 0.45})`;
        skyContext.lineWidth = 0.7;
        skyContext.beginPath();
        skyContext.moveTo(x - 4, y);
        skyContext.lineTo(x + 4, y);
        skyContext.moveTo(x, y - 4);
        skyContext.lineTo(x, y + 4);
        skyContext.stroke();
      }
    }
    const skyTexture = new THREE.CanvasTexture(skyCanvas);
    skyTexture.colorSpace = THREE.SRGBColorSpace;

    const sky = new THREE.Group();
    sky.name = 'night-sky';
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(170, 32, 16),
      new THREE.MeshBasicMaterial({
        map: skyTexture,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      }),
    );
    dome.name = 'night-sky-dome';
    dome.renderOrder = -1000;
    dome.frustumCulled = false;
    sky.add(dome);

    const moonCanvas = document.createElement('canvas');
    moonCanvas.width = 256;
    moonCanvas.height = 256;
    const moonContext = moonCanvas.getContext('2d');
    const halo = moonContext.createRadialGradient(128, 128, 42, 128, 128, 126);
    halo.addColorStop(0, 'rgba(190, 215, 255, 0.24)');
    halo.addColorStop(0.45, 'rgba(160, 194, 240, 0.10)');
    halo.addColorStop(1, 'rgba(140, 180, 235, 0)');
    moonContext.fillStyle = halo;
    moonContext.fillRect(0, 0, 256, 256);
    const moonGradient = moonContext.createRadialGradient(105, 100, 8, 128, 128, 58);
    moonGradient.addColorStop(0, '#fffde8');
    moonGradient.addColorStop(0.65, '#e4edff');
    moonGradient.addColorStop(1, '#a9bdd8');
    moonContext.fillStyle = moonGradient;
    moonContext.beginPath();
    moonContext.arc(128, 128, 52, 0, Math.PI * 2);
    moonContext.fill();
    moonContext.fillStyle = 'rgba(105, 130, 165, 0.13)';
    for (const [x, y, radius] of [[108, 112, 10], [145, 105, 7], [143, 148, 12], [105, 153, 6]]) {
      moonContext.beginPath();
      moonContext.arc(x, y, radius, 0, Math.PI * 2);
      moonContext.fill();
    }
    const moonTexture = new THREE.CanvasTexture(moonCanvas);
    moonTexture.colorSpace = THREE.SRGBColorSpace;
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonTexture,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      toneMapped: false,
    }));
    moon.name = 'night-moon';
    moon.position.set(-52, 64, -120);
    moon.scale.set(16, 16, 1);
    moon.renderOrder = -999;
    sky.add(moon);

    sky.position.set(this.player.position.x, 0, this.player.position.z);
    this.scene.add(sky);
    this.nightSky = sky;
  }

  createSnowfall() {
    const count = this.touchDevice ? 1600 : 3200;
    const range = MAP_WORLD_HALF + 6;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = this.player.position.x + rand(-range, range);
      positions[index * 3 + 1] = rand(0.4, 26);
      positions[index * 3 + 2] = this.player.position.z + rand(-range, range);
      speeds[index] = rand(1.4, 3.2);
      phases[index] = rand(0, Math.PI * 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    // Soft round flakes instead of square points.
    const flakeCanvas = document.createElement('canvas');
    flakeCanvas.width = 64;
    flakeCanvas.height = 64;
    const flakeContext = flakeCanvas.getContext('2d');
    const gradient = flakeContext.createRadialGradient(32, 32, 2, 32, 32, 30);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
    gradient.addColorStop(0.45, 'rgba(255, 255, 255, 0.85)');
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
    flakeContext.fillStyle = gradient;
    flakeContext.fillRect(0, 0, 64, 64);
    const flakeTexture = new THREE.CanvasTexture(flakeCanvas);
    flakeTexture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.PointsMaterial({
      color: 0xf4f8ff,
      size: this.touchDevice ? 0.34 : 0.42,
      map: flakeTexture,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geometry, material);
    points.name = 'animated-snowfall';
    points.frustumCulled = false;
    this.scene.add(points);
    this.snowfall = { points, positions, speeds, phases, count, range };
    this.snowTime = 0;
  }

  updateFestiveGarlands(dt) {
    const garlands = this.festiveGarlands;
    if (!garlands) return;
    garlands.time += dt;
    const colors = garlands.points.geometry.attributes.color;
    for (let index = 0; index < garlands.phases.length; index += 1) {
      const pulse = 0.65 + 0.35 * Math.sin(garlands.time * 2.4 + garlands.phases[index]);
      const offset = index * 3;
      colors.setXYZ(
        index,
        garlands.baseColors[offset] * pulse,
        garlands.baseColors[offset + 1] * pulse,
        garlands.baseColors[offset + 2] * pulse,
      );
    }
    colors.needsUpdate = true;
    garlands.material.size = 0.25 + Math.sin(garlands.time * 1.7) * 0.025;
  }

  updateChristmasTree(dt) {
    const christmas = this.christmasTree;
    if (!christmas) return;
    christmas.time += dt;
    const time = christmas.time;
    christmas.garland.rotation.y = time * 0.12;
    const colors = christmas.lightGeometry.attributes.color;
    for (let index = 0; index < christmas.lightCount; index += 1) {
      const hue = (index / christmas.lightCount + time * 0.08) % 1;
      const pulse = 0.72 + 0.28 * Math.sin(time * 3 + index * 0.55);
      christmas.color.setHSL(hue, 0.85, 0.35 + pulse * 0.3);
      colors.setXYZ(index, christmas.color.r, christmas.color.g, christmas.color.b);
    }
    colors.needsUpdate = true;
    christmas.lightMaterial.size = 0.36 + Math.sin(time * 2.4) * 0.05;
    christmas.treeLight.intensity = 1.1 + Math.sin(time * 2.1) * 0.25;
    christmas.star.material.rotation = Math.sin(time * 1.5) * 0.08;
    const starScale = 2.2 + Math.sin(time * 2) * 0.12;
    christmas.star.scale.set(starScale, starScale, 1);
  }

  updateSnowfall(dt) {
    if (!this.snowfall) return;
    this.snowTime += dt;
    const { points, positions, speeds, phases, count, range } = this.snowfall;
    const center = this.player.position;
    const wind = 0.35 + Math.sin(this.snowTime * 0.22) * 0.45;
    for (let index = 0; index < count; index += 1) {
      const offset = index * 3;
      positions[offset + 1] -= speeds[index] * dt;
      positions[offset] += (wind + Math.sin(this.snowTime * 0.9 + phases[index]) * 0.38) * dt;
      positions[offset + 2] += (0.18 + Math.cos(this.snowTime * 0.7 + phases[index]) * 0.24) * dt;
      if (positions[offset + 1] < 0.05) {
        positions[offset + 1] = rand(22, 26);
        positions[offset] = center.x + rand(-range + 2, range - 2);
        positions[offset + 2] = center.z + rand(-range + 2, range - 2);
      }
      // Keep the snow volume centred on the player so it never runs out.
      if (positions[offset] - center.x > range) positions[offset] -= range * 2;
      else if (positions[offset] - center.x < -range) positions[offset] += range * 2;
      if (positions[offset + 2] - center.z > range) positions[offset + 2] -= range * 2;
      else if (positions[offset + 2] - center.z < -range) positions[offset + 2] += range * 2;
    }
    points.geometry.attributes.position.needsUpdate = true;
  }

  addArch(x, z, width, height = 3.4, depth = 0.8, color = WALL_COLOR, capColor = SNOW_COLOR) {
    const pillarWidth = 0.8;
    const pillarHeight = height - 0.65;
    this.addBox([pillarWidth, pillarHeight, depth], [x - width / 2, pillarHeight / 2, z], color);
    this.addBox([pillarWidth, pillarHeight, depth], [x + width / 2, pillarHeight / 2, z], color);
    this.addBox([width + pillarWidth, 0.65, depth], [x, height - 0.325, z], capColor, false, true);
    this.addBox([pillarWidth + 0.15, 0.16, depth + 0.15], [x - width / 2, pillarHeight + 0.08, z], capColor, false, false);
    this.addBox([pillarWidth + 0.15, 0.16, depth + 0.15], [x + width / 2, pillarHeight + 0.08, z], capColor, false, false);
    // A thick layer of snow settles on top of every arch.
    this.addBox([width + pillarWidth + 0.2, 0.14, depth + 0.2], [x, height + 0.07, z], SNOW_COLOR, false, false);
  }

  addBox(size, position, color, solid = true, shootable = true) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...size),
      new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0.04 }),
    );
    mesh.position.set(...position);
    mesh.castShadow = solid;
    mesh.receiveShadow = true;
    this.mapWorld.add(mesh);
    if (shootable) this.worldShootables.push(mesh);
    if (solid) {
      const centerX = position[0] * this.mapScale;
      const centerZ = position[2] * this.mapScale;
      const halfWidth = size[0] * this.mapScale / 2;
      const halfDepth = size[2] * this.mapScale / 2;
      this.obstacles.push({
        minX: centerX - halfWidth,
        maxX: centerX + halfWidth,
        minZ: centerZ - halfDepth,
        maxZ: centerZ + halfDepth,
        height: position[1] + size[1] / 2,
      });
      this.navigation = null;
    }
    return mesh;
  }

  addCrate(position, size) {
    this.addBox(size, position, CRATE_COLOR);
    const [width, height, depth] = size;
    const [x, y, z] = position;
    const frontZ = z + depth / 2 + 0.025;
    const trimColor = 0x5f4932;
    this.addBox([width + 0.04, 0.08, 0.08], [x, y + height / 2 - 0.12, frontZ], trimColor, false, false);
    this.addBox([width + 0.04, 0.08, 0.08], [x, y - height / 2 + 0.12, frontZ], trimColor, false, false);
    this.addBox([0.08, height, 0.08], [x - width / 2 + 0.12, y, frontZ], trimColor, false, false);
    this.addBox([0.08, height, 0.08], [x + width / 2 - 0.12, y, frontZ], trimColor, false, false);
    // Snow settles on the crate lid.
    this.addBox([width + 0.08, 0.12, depth + 0.08], [x, y + height / 2 + 0.06, z], SNOW_COLOR, false, false);
  }

  makeGroundLabel(text, position, color, scale = 3) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.font = 'bold 180px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = color;
    context.fillText(text, canvas.width / 2, canvas.height / 2 + 8);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(scale, scale),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(position);
    mesh.renderOrder = 2;
    this.mapWorld.add(mesh);
    return mesh;
  }

  makeTextSprite(text, position, color, scale = 5) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.font = 'bold 38px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.shadowColor = '#000000';
    context.shadowBlur = 10;
    context.fillStyle = color;
    context.fillText(text, canvas.width / 2, canvas.height / 2);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.position.set(position.x * this.mapScale, position.y, position.z * this.mapScale);
    sprite.scale.set(scale, scale / 4, 1);
    sprite.renderOrder = 10;
    this.world.add(sprite);
    return sprite;
  }

  buildPlayer() {
    const hitMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    hitMaterial.colorWrite = false;
    this.playerHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.8, 0.7), hitMaterial);
    this.playerHitbox.userData.player = true;
    this.scene.add(this.playerHitbox);

    this.weaponGroup = new THREE.Group();
    this.camera.add(this.weaponGroup);
    this.muzzleFlash = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9 }),
    );
    this.muzzleFlash.position.set(0.34, -0.18, -1.08);
    this.muzzleFlash.visible = false;
    this.camera.add(this.muzzleFlash);
    this.flashTimer = 0;
    this.updateWeaponModel();
  }

  resetRecoil() {
    this.recoil.pitch = 0;
    this.recoil.yaw = 0;
    this.recoil.kick = 0;
  }

  updateRecoil(dt) {
    const cameraRecovery = Math.exp(-dt * 9);
    this.recoil.pitch *= cameraRecovery;
    this.recoil.yaw *= cameraRecovery;
    this.recoil.kick *= Math.exp(-dt * 16);
    if (Math.abs(this.recoil.pitch) < 0.00001) this.recoil.pitch = 0;
    if (Math.abs(this.recoil.yaw) < 0.00001) this.recoil.yaw = 0;
    if (this.recoil.kick < 0.001) this.recoil.kick = 0;
  }

  updateWeaponModel() {
    if (!this.weaponGroup) return;
    this.weaponModelDetailed = false;
    this.resetRecoil();
    this.weaponGroup.rotation.set(0, 0, 0);
    const request = ++this.weaponModelRequest;
    while (this.weaponGroup.children.length) {
      const child = this.weaponGroup.children[0];
      this.weaponGroup.remove(child);
      this.disposeObject(child);
    }
    if (this.molotovEquipped) {
      this.weaponView = null;
      const bottle = this.createMolotovMesh();
      bottle.scale.setScalar(0.75);
      bottle.position.set(0, 0, -0.25);
      bottle.rotation.z = -0.25;
      this.weaponGroup.add(bottle);
      this.weaponGroup.position.set(0.32, -0.25, -0.72);
      this.weaponGroup.scale.setScalar(0.72);
      return;
    }
    const weaponId = this.currentWeapon;
    const data = WEAPONS[weaponId];
    const skin = getWeaponSkin(weaponId, this.selectedSkins);
    const skinColor = skin?.color ?? data.color;
    const view = WEAPON_VIEWS[weaponId] || WEAPON_VIEWS.pistol;
    this.weaponView = view;
    const model = this.createWeaponModel(weaponId, skinColor);
    const bounds = new THREE.Box3().setFromObject(model);
    model.userData.muzzleLocal = new THREE.Vector3(0, bounds.getCenter(new THREE.Vector3()).y, bounds.min.z);
    model.rotation.y = view.yaw;
    this.weaponGroup.add(model);
    this.weaponGroup.position.set(view.x, view.y, view.z);
    this.weaponGroup.scale.setScalar(view.scale);
    this.updateMuzzleFlash(model);
    this.loadDetailedWeaponModel(weaponId, skinColor, request);
  }

  async loadDetailedWeaponModel(weaponId, skinColor, request) {
    if (!this.weaponModels.has(weaponId)) return;
    try {
      const model = await this.weaponModels.create(weaponId, skinColor);
      if (this.destroyed || request !== this.weaponModelRequest || this.molotovEquipped || this.currentWeapon !== weaponId) {
        this.disposeObject(model);
        return;
      }
      const fallback = this.weaponGroup.children[0];
      if (fallback) {
        this.weaponGroup.remove(fallback);
        this.disposeObject(fallback);
      }
      model.rotation.y = this.weaponView?.yaw ?? 0.32;
      this.weaponGroup.add(model);
      this.weaponModelDetailed = true;
      this.updateMuzzleFlash(model);
      this.weaponModelLoads += 1;
    } catch (error) {
      if (request === this.weaponModelRequest) {
        this.weaponModelErrors += 1;
        console.warn(`Could not load ${weaponId} model; keeping the fallback mesh.`, error);
      }
    }
  }

  updateMuzzleFlash(model) {
    if (!model || this.molotovEquipped) return;
    const point = model.userData.muzzleLocal?.clone() || new THREE.Vector3(0, 0, -1);
    this.camera.updateMatrixWorld(true);
    const worldPoint = model.localToWorld(point);
    this.muzzleFlash.position.copy(this.camera.worldToLocal(worldPoint));
  }

  createWeaponModel(weaponId, skinColor) {
    const group = new THREE.Group();
    group.name = `${weaponId}-model`;
    group.userData.weaponId = weaponId;
    const skinMaterial = new THREE.MeshPhysicalMaterial({
      color: skinColor,
      roughness: 0.24,
      metalness: 0.62,
      clearcoat: 0.35,
      clearcoatRoughness: 0.24,
      emissive: skinColor,
      emissiveIntensity: 0.025,
    });
    const darkMetal = new THREE.MeshPhysicalMaterial({ color: 0x26313d, roughness: 0.24, metalness: 0.82, clearcoat: 0.18, clearcoatRoughness: 0.3 });
    const polymer = new THREE.MeshStandardMaterial({ color: 0x35414a, roughness: 0.72, metalness: 0.08 });
    const accent = new THREE.MeshStandardMaterial({ color: 0x111820, roughness: 0.42, metalness: 0.48 });
    const sightMaterial = new THREE.MeshBasicMaterial({ color: 0xb9f3ff });
    const lensMaterial = new THREE.MeshPhysicalMaterial({ color: 0x24677e, emissive: 0x55c7ed, emissiveIntensity: 0.35, roughness: 0.12, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
    const part = (geometry, material, position, rotation = [0, 0, 0]) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      mesh.rotation.set(...rotation);
      group.add(mesh);
      return mesh;
    };
    const box = (size, material, position, rotation, radius = 0.018) => part(
      new RoundedBoxGeometry(...size, 2, Math.min(radius, Math.min(...size) * 0.45)),
      material,
      position,
      rotation,
    );
    const cylinder = (radius, length, material, position, rotation = [Math.PI / 2, 0, 0], segments = 20) => (
      part(new THREE.CylinderGeometry(radius, radius, length, segments), material, position, rotation)
    );
    const muzzle = (radius, position) => part(new THREE.TorusGeometry(radius, 0.012, 8, 24), darkMetal, position);
    const rail = (length, z, y, count) => {
      box([0.09, 0.035, length], accent, [0, y, z]);
      for (let index = 0; index < count; index += 1) {
        const toothZ = z - length / 2 + (index + 0.5) * length / count;
        box([0.10, 0.025, 0.022], darkMetal, [0, y + 0.026, toothZ]);
      }
    };
    const screw = (x, y, z) => cylinder(0.018, 0.018, accent, [x, y, z], [0, 0, Math.PI / 2], 12);
    const ejectionPort = (x, y, z) => {
      box([0.014, 0.075, 0.18], accent, [x, y, z]);
      box([0.016, 0.025, 0.12], darkMetal, [x + Math.sign(x) * 0.008, y, z]);
    };

    if (weaponId === 'pistol') {
      box([0.18, 0.15, 0.58], skinMaterial, [0, 0.04, -0.30]);
      box([0.16, 0.10, 0.48], polymer, [0, -0.07, -0.25]);
      box([0.19, 0.035, 0.50], darkMetal, [0, 0.125, -0.30]);
      cylinder(0.035, 0.20, darkMetal, [0, 0.035, -0.66]);
      muzzle(0.05, [0, 0.035, -0.765]);
      box([0.14, 0.30, 0.15], polymer, [0, -0.25, -0.08], [-0.18, 0, 0]);
      box([0.15, 0.035, 0.16], accent, [0, -0.405, -0.08], [-0.18, 0, 0]);
      box([0.035, 0.09, 0.035], darkMetal, [0, -0.10, -0.20], [-0.2, 0, 0]);
      box([0.12, 0.025, 0.16], darkMetal, [0, -0.16, -0.22]);
      box([0.12, 0.10, 0.025], darkMetal, [0, -0.11, -0.30]);
      box([0.12, 0.035, 0.035], accent, [0, 0.145, -0.06]);
      box([0.025, 0.045, 0.035], accent, [0, 0.145, -0.54]);
      box([0.012, 0.07, 0.30], accent, [0.091, 0.04, -0.30]);
      box([0.012, 0.07, 0.30], accent, [-0.091, 0.04, -0.30]);
      for (let index = 0; index < 4; index += 1) {
        box([0.185, 0.012, 0.018], accent, [0, 0.125, -0.10 - index * 0.035]);
      }
      ejectionPort(0.098, 0.06, -0.30);
      screw(0.098, 0.02, -0.10);
      screw(0.098, 0.02, -0.48);
      cylinder(0.045, 0.025, darkMetal, [0, 0.035, -0.57]);
      box([0.04, 0.018, 0.018], sightMaterial, [0, 0.17, -0.54]);
    } else if (weaponId === 'smg') {
      box([0.20, 0.17, 0.62], skinMaterial, [0, 0.03, -0.30]);
      box([0.16, 0.06, 0.50], darkMetal, [0, 0.14, -0.30]);
      box([0.17, 0.14, 0.32], polymer, [0, 0.02, -0.58]);
      cylinder(0.035, 0.30, darkMetal, [0, 0.04, -0.78]);
      muzzle(0.05, [0, 0.04, -0.94]);
      box([0.11, 0.11, 0.20], polymer, [0, 0.02, 0.06]);
      box([0.13, 0.15, 0.035], accent, [0, 0.02, 0.17]);
      box([0.13, 0.28, 0.15], polymer, [0, -0.23, -0.04], [-0.18, 0, 0]);
      box([0.13, 0.34, 0.16], darkMetal, [0, -0.25, -0.29], [-0.12, 0, 0]);
      box([0.14, 0.035, 0.17], skinMaterial, [0, -0.425, -0.31], [-0.12, 0, 0]);
      box([0.09, 0.20, 0.10], polymer, [0, -0.15, -0.53], [0.15, 0, 0]);
      rail(0.42, -0.30, 0.19, 6);
      box([0.12, 0.035, 0.035], accent, [0, 0.225, -0.08]);
      box([0.025, 0.045, 0.035], accent, [0, 0.225, -0.52]);
      box([0.012, 0.09, 0.32], accent, [0.106, 0.03, -0.30]);
      box([0.012, 0.09, 0.32], accent, [-0.106, 0.03, -0.30]);
      ejectionPort(0.114, 0.06, -0.30);
      screw(0.114, 0.02, -0.10);
      screw(0.114, 0.02, -0.50);
      cylinder(0.045, 0.035, darkMetal, [0, 0.04, -0.88]);
      for (let index = 0; index < 3; index += 1) {
        box([0.014, 0.018, 0.17], accent, [0.071, -0.16 - index * 0.07, -0.29], [-0.12, 0, 0]);
      }
      box([0.035, 0.09, 0.035], darkMetal, [0, -0.10, -0.18], [-0.2, 0, 0]);
    } else if (weaponId === 'shotgun') {
      box([0.22, 0.18, 0.70], skinMaterial, [0, 0.03, -0.38]);
      cylinder(0.045, 0.82, darkMetal, [0, 0.07, -1.00]);
      cylinder(0.035, 0.68, darkMetal, [0, -0.055, -0.96]);
      muzzle(0.06, [0, 0.07, -1.43]);
      box([0.21, 0.14, 0.32], polymer, [0, -0.08, -0.82]);
      for (let index = 0; index < 4; index += 1) {
        box([0.215, 0.018, 0.025], accent, [0, -0.08, -0.72 - index * 0.065]);
      }
      box([0.16, 0.18, 0.34], polymer, [0, 0.01, 0.18]);
      box([0.19, 0.24, 0.09], accent, [0, 0.01, 0.38]);
      box([0.13, 0.30, 0.16], polymer, [0, -0.25, 0.02], [-0.18, 0, 0]);
      box([0.12, 0.035, 0.18], accent, [0, -0.13, -0.12]);
      rail(0.28, -0.34, 0.15, 4);
      ejectionPort(0.116, 0.06, -0.36);
      screw(0.116, 0.02, -0.16);
      screw(0.116, 0.02, -0.56);
      for (let index = 0; index < 3; index += 1) {
        cylinder(0.022, 0.09, index === 1 ? skinMaterial : accent, [0.13, -0.02, -0.20 - index * 0.10], [0, 0, Math.PI / 2], 12);
      }
      box([0.025, 0.045, 0.035], accent, [0, 0.15, -1.20]);
      box([0.04, 0.018, 0.018], sightMaterial, [0, 0.18, -1.20]);
    } else if (weaponId === 'rifle') {
      box([0.20, 0.18, 0.72], skinMaterial, [0, 0.03, -0.36]);
      rail(0.62, -0.36, 0.15, 8);
      box([0.17, 0.15, 0.40], polymer, [0, 0.02, -0.69]);
      cylinder(0.035, 0.46, darkMetal, [0, 0.04, -0.96]);
      box([0.12, 0.10, 0.16], accent, [0, 0.04, -1.25]);
      muzzle(0.055, [0, 0.04, -1.34]);
      box([0.12, 0.12, 0.20], darkMetal, [0, 0.03, 0.06]);
      box([0.14, 0.15, 0.20], polymer, [0, 0.02, 0.16]);
      box([0.15, 0.17, 0.035], accent, [0, 0.02, 0.28]);
      box([0.13, 0.28, 0.15], polymer, [0, -0.25, -0.05], [-0.18, 0, 0]);
      box([0.14, 0.36, 0.18], darkMetal, [0, -0.27, -0.32], [-0.18, 0, 0]);
      box([0.15, 0.035, 0.19], skinMaterial, [0, -0.45, -0.35], [-0.18, 0, 0]);
      box([0.035, 0.09, 0.035], darkMetal, [0, -0.10, -0.20], [-0.2, 0, 0]);
      box([0.012, 0.10, 0.36], accent, [0.106, 0.03, -0.36]);
      box([0.012, 0.10, 0.36], accent, [-0.106, 0.03, -0.36]);
      ejectionPort(0.114, 0.06, -0.36);
      screw(0.114, 0.02, -0.12);
      screw(0.114, 0.02, -0.58);
      cylinder(0.045, 0.04, darkMetal, [0, 0.04, -1.15]);
      for (let index = 0; index < 3; index += 1) {
        box([0.014, 0.018, 0.19], accent, [0.076, -0.17 - index * 0.075, -0.32], [-0.18, 0, 0]);
      }
      cylinder(0.065, 0.30, darkMetal, [0, 0.25, -0.36]);
      cylinder(0.052, 0.012, lensMaterial, [0, 0.25, -0.516]);
      cylinder(0.052, 0.012, lensMaterial, [0, 0.25, -0.204]);
      box([0.025, 0.10, 0.05], accent, [0.055, 0.17, -0.30]);
      box([0.025, 0.10, 0.05], accent, [-0.055, 0.17, -0.30]);
      box([0.025, 0.10, 0.05], accent, [0.055, 0.17, -0.48]);
      box([0.025, 0.10, 0.05], accent, [-0.055, 0.17, -0.48]);
      box([0.025, 0.045, 0.035], accent, [0, 0.14, -0.88]);
      box([0.04, 0.018, 0.018], sightMaterial, [0, 0.17, -0.88]);
    }
    return group;
  }

  spawnBots() {
    if (this.mode === 'duel') {
      const position = this.enemyTeam === 0 ? mapPosition(0, 0, 26) : mapPosition(0, 0, -26);
      this.spawnBot(this.enemyTeam, position);
      return;
    }
    if (this.mode !== 'arms') {
      const allySpawns = this.playerTeam === 0
        ? [mapPosition(-6, 0, 27), mapPosition(6, 0, 27)]
        : [mapPosition(-6, 0, -27), mapPosition(6, 0, -27)];
      for (const position of allySpawns) this.spawnBot(this.playerTeam, position);
    }
    const enemySpawns = this.enemyTeam === 0
      ? [mapPosition(-12, 0, 27), mapPosition(0, 0, 27), mapPosition(12, 0, 27)]
      : [mapPosition(-12, 0, -26), mapPosition(0, 0, -27), mapPosition(12, 0, -26)];
    for (const position of enemySpawns) this.spawnBot(this.enemyTeam, position);
  }

  spawnBot(team, position) {
    const botId = ++this.botId;
    const bot = {
      id: botId,
      team,
      group: new THREE.Group(),
      meshes: [],
      weaponId: BOT_WEAPON_IDS[(botId - 1) % BOT_WEAPON_IDS.length],
      weapon: null,
      weaponAnchor: null,
      weaponHand: null,
      weaponRequest: 0,
      weaponRecoil: 0,
      health: 100,
      kills: 0,
      deaths: 0,
      dead: false,
      respawnTimer: 0,
      spawn: position.clone(),
      cooldown: rand(0.3, 1),
      think: 0,
      target: null,
      avoidanceTimer: 0,
      avoidanceSign: 1,
      path: null,
      pathIndex: 0,
      pathGoal: null,
      pathTimer: 0,
      strafeTimer: 0,
      strafeSign: 1,
      stuckTimer: 0,
      sightTimer: 0,
      hasSight: false,
      sightTarget: null,
      patrolGoal: null,
      patrolIndex: botId % BOT_PATROL_LAYOUT.length,
      patrolTimer: 0,
      modelId: 'hero',
      model: null,
      animator: null,
      deathTimer: 0,
      fallbackMaterials: new Set(),
    };
    const modelIds = team === 0 ? ['hero', 'knight'] : ['soldier', 'robot', 'zombie'];
    bot.modelId = modelIds[(bot.id - 1) % modelIds.length];
    const color = team === 0 ? 0x42a9ef : 0xf04f45;
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
    const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x172231, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.15, 16), material);
    body.position.y = 0.72;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), material);
    head.position.y = 1.52;
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.65), darkMaterial);
    gun.position.set(0.34, 1.0, -0.36);
    for (const mesh of [body, head, gun]) {
      mesh.castShadow = true;
      mesh.userData.bot = bot;
      bot.meshes.push(mesh);
      bot.fallbackMaterials.add(mesh.material);
      bot.group.add(mesh);
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.43, 0.53, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.65, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.025;
    bot.group.add(ring);
    bot.group.position.copy(position);
    this.scene.add(bot.group);
    this.bots.push(bot);
  }

  loadCharacterModels() {
    return Promise.all(this.bots.map(async (bot) => {
      try {
        const { model, animations } = await this.characterModels.create(bot.modelId);
        if (this.destroyed || !this.bots.includes(bot)) return;
        this.attachCharacterModel(bot, model, animations);
      } catch (error) {
        this.characterModelErrors += 1;
        console.warn(`Could not load character model ${bot.modelId}; keeping the fallback mesh.`, error);
      }
    })).catch((error) => {
      this.characterModelErrors += 1;
      console.warn('Could not initialize character models; keeping fallback meshes.', error);
    });
  }

  attachCharacterModel(bot, model, animations) {
    bot.model = model;
    bot.animator = new CharacterAnimator(model, animations);
    bot.group.add(model);

    let rightHand = null;
    model.traverse((object) => {
      if (!rightHand && object.isBone && object.name.includes('RightHand')) rightHand = object;
    });
    if (rightHand) this.attachBotWeapon(bot, rightHand);
    this.playBotAnimation(bot, bot.dead ? 'death' : 'idle', bot.dead);

    // Keep the original meshes as raycast hitboxes, but hide their fallback art.
    for (const material of bot.fallbackMaterials) {
      material.transparent = true;
      material.opacity = 0;
      material.depthWrite = false;
      material.colorWrite = false;
      material.needsUpdate = true;
    }
    this.characterModelLoads += 1;
  }

  attachBotWeapon(bot, hand) {
    const layout = BOT_WEAPON_LAYOUTS[bot.weaponId] || BOT_WEAPON_LAYOUTS.pistol;
    const anchor = new THREE.Group();
    anchor.name = 'bot-weapon-anchor';
    // Some GLB packs (including Soldier.glb) keep a 0.01 root scale. Keep
    // weapons and their offsets in world-sized units instead of inheriting it.
    const handScale = hand.getWorldScale(new THREE.Vector3());
    const scaleCompensation = Math.abs(handScale.x) > 0.0001 ? 1 / Math.abs(handScale.x) : 1;
    anchor.scale.setScalar(scaleCompensation);
    anchor.position.set(...layout.position).multiplyScalar(scaleCompensation);
    hand.add(anchor);
    bot.weaponHand = hand;
    bot.weaponAnchor = anchor;

    const request = ++bot.weaponRequest;
    const skinColor = WEAPONS[bot.weaponId].color;
    this.setBotWeaponModel(bot, this.createWeaponModel(bot.weaponId, skinColor));
    this.loadBotWeaponModel(bot, request);
  }

  setBotWeaponModel(bot, model) {
    if (!bot.weaponAnchor) {
      this.disposeObject(model);
      return;
    }
    if (bot.weapon) {
      bot.weaponAnchor.remove(bot.weapon);
      this.disposeObject(bot.weapon);
    }
    const layout = BOT_WEAPON_LAYOUTS[bot.weaponId] || BOT_WEAPON_LAYOUTS.pistol;
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    model.scale.setScalar(layout.scale);
    model.userData.botWeapon = true;
    bot.weaponAnchor.add(model);
    bot.weapon = model;
    this.updateBotWeapon(bot);
  }

  async loadBotWeaponModel(bot, request) {
    try {
      const model = await this.weaponModels.create(bot.weaponId, WEAPONS[bot.weaponId].color);
      if (this.destroyed || request !== bot.weaponRequest || !this.bots.includes(bot) || !bot.weaponAnchor) {
        this.disposeObject(model);
        return;
      }
      this.setBotWeaponModel(bot, model);
    } catch (error) {
      if (request === bot.weaponRequest && !this.destroyed) {
        console.warn(`Could not load ${bot.weaponId} bot weapon; keeping the fallback mesh.`, error);
      }
    }
  }

  updateBotWeapon(bot) {
    const recoil = RECOIL[bot.weaponId] || RECOIL.pistol;
    const kick = bot.weaponRecoil || 0;
    if (bot.weapon) bot.weapon.position.set(0, 0, kick * recoil.distance);

    const anchor = bot.weaponAnchor;
    const hand = bot.weaponHand;
    if (!anchor || !hand || !bot.model) return;

    // Keep the barrel forward and the sights up while the hand follows the clip.
    const handQuaternion = hand.getWorldQuaternion(hand.quaternion.clone());
    const botQuaternion = bot.group.getWorldQuaternion(bot.group.quaternion.clone());
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(botQuaternion).normalize();
    const zAxis = forward.clone().negate();
    const yAxis = new THREE.Vector3(0, 1, 0);
    yAxis.addScaledVector(zAxis, -yAxis.dot(zAxis)).normalize();
    const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
    const desiredQuaternion = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis),
    );
    anchor.quaternion.copy(handQuaternion.invert().multiply(desiredQuaternion));
  }

  playBotAnimation(bot, name, once = false) {
    if (!bot.animator) return;
    // Models without a death clip fall over procedurally instead of freezing.
    if (name === 'death' && !bot.animator.actions.has('death')) {
      bot.animator.play('idle', true);
      if (bot.model) {
        bot.model.rotation.z = Math.PI * 0.46;
        bot.model.position.y = 0.18;
      }
      return;
    }
    if (bot.model && (name === 'idle' || name === 'walk')) {
      bot.model.rotation.z = 0;
      bot.model.position.y = 0;
    }
    bot.animator.play(name, once);
  }

  resetWeapon(molotovEquipped = false) {
    this.molotovEquipped = molotovEquipped;
    this.resetAim();
    const data = WEAPONS[this.currentWeapon];
    this.ammo = data.magazine;
    this.reserve = data.reserve;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadDuration = 1.35;
    this.resetInspect();
    this.shotCooldown = 0.2;
    this.updateWeaponModel();
  }

  toggleMolotov() {
    if (!this.running || this.paused || !this.roundActive || !this.player.alive || this.scoreboardVisible) return;
    if (!this.molotovEquipped && this.molotovCount <= 0) {
      this.showMessage('Молотов закончились', 1.5);
      return;
    }
    this.molotovEquipped = !this.molotovEquipped;
    this.mouseDown = false;
    this.touchFire = false;
    this.reloading = false;
    this.reloadTimer = 0;
    this.resetAim();
    this.resetInspect();
    this.updateWeaponModel();
    this.showMessage(this.molotovEquipped ? 'Молотов выбран. ЛКМ — бросок' : WEAPONS[this.currentWeapon].name, 1.5);
    this.emitHud();
  }

  getOwnedWeaponIds() {
    return WEAPON_ORDER.filter((weaponId) => this.ownedWeapons.includes(weaponId) && WEAPONS[weaponId]);
  }

  getSwitchableWeaponIds() {
    if (this.mode === 'arms') return this.getOwnedWeaponIds();
    return ARSENAL_ORDER.filter((weaponId) => {
      if (weaponId === 'molotov') return this.molotovCount > 0 || this.molotovEquipped;
      return this.ownedWeapons.includes(weaponId);
    });
  }

  getSlotWeaponIds() {
    if (this.mode === 'arms') return this.getOwnedWeaponIds();
    // Numeric slots stay stable even when the molotov is temporarily empty.
    return SLOT_WEAPON_ORDER.filter((weaponId) => weaponId === 'molotov' || this.ownedWeapons.includes(weaponId));
  }

  selectWeaponSlot(slot) {
    const ownedWeapons = this.getSlotWeaponIds();
    const slotWeapon = ownedWeapons[slot - 1];
    if (slotWeapon) {
      if (slotWeapon === 'molotov') this.toggleMolotov();
      else this.switchWeapon(slotWeapon);
      return;
    }
    // Keep legacy aliases for profiles with fewer purchased weapons.
    // The slot list above keeps the molotov in slot 4; G is always available.
    const legacyWeapon = { 1: 'pistol', 2: 'smg', 3: 'rifle', 5: 'shotgun' }[slot];
    if (legacyWeapon) this.switchWeapon(legacyWeapon);
    if (slot === 4) this.toggleMolotov();
  }

  cycleWeapon(direction = 1) {
    if (!this.running || this.paused || !this.roundActive || !this.player.alive || this.mode === 'arms') return;
    const ownedWeapons = this.getSwitchableWeaponIds();
    if (!ownedWeapons.length) return;
    const currentId = this.molotovEquipped ? 'molotov' : this.currentWeapon;
    const currentIndex = ownedWeapons.indexOf(currentId);
    const step = direction < 0 ? -1 : 1;
    const nextIndex = currentIndex < 0
      ? (step > 0 ? 0 : ownedWeapons.length - 1)
      : (currentIndex + step + ownedWeapons.length) % ownedWeapons.length;
    this.switchWeapon(ownedWeapons[nextIndex]);
  }

  switchWeapon(weaponId) {
    if (!this.running || this.paused || !this.roundActive || !this.player.alive || this.mode === 'arms') return;
    if (weaponId === 'molotov') {
      if (!this.molotovEquipped) this.toggleMolotov();
      return;
    }
    if (!WEAPON_ORDER.includes(weaponId) || !this.ownedWeapons.includes(weaponId)) return;
    this.currentWeapon = weaponId;
    this.resetWeapon(false);
    this.showMessage(WEAPONS[weaponId].name, 1.5);
    this.emitHud();
  }

  startReload() {
    if (!this.running || this.paused || !this.roundActive || !this.player.alive || this.reloading || this.molotovEquipped) return;
    const data = WEAPONS[this.currentWeapon];
    if (this.ammo >= data.magazine || this.reserve <= 0) return;
    const reloadTime = data.reloadTime || 1.35;
    this.reloading = true;
    this.reloadDuration = reloadTime;
    this.reloadTimer = reloadTime;
    this.resetAim();
    this.resetInspect();
    this.mouseDown = false;
    this.touchFire = false;
    this.showMessage('Перезарядка...', reloadTime);
    this.emitHud();
  }

  finishReload() {
    const data = WEAPONS[this.currentWeapon];
    const needed = data.magazine - this.ammo;
    const loaded = Math.min(needed, this.reserve);
    this.ammo += loaded;
    this.reserve -= loaded;
    this.reloading = false;
    this.reloadTimer = 0;
    this.emitHud();
  }

  resetAim() {
    this.aimActive = false;
    this.rightMouseDown = false;
    this.aimAmount = 0;
  }

  startAim() {
    if (!this.running || this.paused || !this.roundActive || !this.player.alive
      || this.scoreboardVisible || this.reloading || this.molotovEquipped) return;
    if (this.aimActive) return;
    this.resetInspect();
    this.aimActive = true;
    this.rightMouseDown = true;
    this.requestLock();
    this.emitHud();
  }

  stopAim() {
    this.rightMouseDown = false;
    this.aimActive = false;
  }

  updateAim(dt) {
    const eligible = this.running && !this.paused && this.roundActive && this.player.alive
      && !this.scoreboardVisible && !this.reloading && !this.molotovEquipped && !this.inspectActive;
    if (!eligible) this.aimActive = false;
    const target = this.aimActive ? 1 : 0;
    const duration = target > this.aimAmount ? this.aimDuration : 0.12;
    const step = dt / duration;
    this.aimAmount = target > this.aimAmount
      ? Math.min(target, this.aimAmount + step)
      : Math.max(target, this.aimAmount - step);
  }

  resetInspect() {
    this.inspectActive = false;
    this.inspectTimer = 0;
    this.inspectYaw = 0;
    this.inspectPitch = 0;
    this.inspectZoom = 1;
  }

  inspectWeapon() {
    if (!this.running || this.paused || !this.roundActive || !this.player.alive) return;
    if (this.inspectActive) {
      this.inspectActive = false;
      this.mouseDown = false;
      this.touchFire = false;
      this.dragging = false;
      this.showMessage(WEAPONS[this.currentWeapon].name, 1);
      this.emitHud();
      return;
    }
    if (this.reloading || this.molotovEquipped || this.scoreboardVisible || this.inspectTimer > 0) return;
    this.resetAim();
    this.inspectActive = true;
    this.inspectTimer = 0;
    this.inspectYaw = 0.35;
    this.inspectPitch = 0;
    this.inspectZoom = 1;
    this.mouseDown = false;
    this.touchFire = false;
    this.showMessage('Осмотр: мышь — поворот, колесо — масштаб, F — выход', 2.5);
    this.requestLock();
    this.emitHud();
  }

  shoot() {
    if (!this.roundActive) return;
    if (this.molotovEquipped) {
      this.throwMolotov();
      return;
    }
    if (this.inspectActive) {
      this.inspectActive = false;
      this.mouseDown = false;
      this.touchFire = false;
      this.dragging = false;
      return;
    }
    if (!this.running || this.paused || !this.player.alive || this.reloading || this.shotCooldown > 0) return;
    const weaponId = this.currentWeapon;
    const data = WEAPONS[weaponId];
    if (this.ammo <= 0) {
      this.startReload();
      return;
    }
    this.ammo -= 1;
    this.shotCooldown = data.rate;
    this.playTone('player', weaponId);
    this.updateMuzzleFlash(this.weaponGroup.children[0]);
    this.muzzleFlash.visible = true;
    this.flashTimer = 0.055;

    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(direction);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    direction.addScaledVector(right, rand(-data.spread, data.spread));
    direction.addScaledVector(up, rand(-data.spread, data.spread));
    direction.normalize();
    this.raycaster.set(origin, direction);
    this.raycaster.far = 100;
    const hits = this.raycaster.intersectObjects(this.getRaycastObjects(false), false);
    const hit = this.firstValidHit(hits, null);
    this.applyPlayerRecoil(weaponId);
    if (hit) {
      const bot = hit.object.userData.bot;
      if (bot && !bot.dead && bot.team === this.enemyTeam) {
        this.playTone('hit');
        this.damageBot(bot, data.damage, 'player');
      }
    }
    this.emitHud();
  }

  applyPlayerRecoil(weaponId = this.currentWeapon) {
    if (this.molotovEquipped || weaponId !== this.currentWeapon) return;
    const recoil = RECOIL[weaponId];
    if (!recoil) return;
    this.recoil.pitch = Math.min(0.22, this.recoil.pitch + recoil.pitch);
    this.recoil.yaw = THREE.MathUtils.clamp(
      this.recoil.yaw + rand(-recoil.yaw, recoil.yaw), -0.08, 0.08,
    );
    this.recoil.kick = Math.min(1.5, this.recoil.kick + 1);
    this.updateCamera();
    this.updateMuzzleFlash(this.weaponGroup.children[0]);
  }

  getRaycastObjects(includePlayer) {
    this.scene.updateMatrixWorld(true);
    const objects = [...this.worldShootables];
    for (const bot of this.bots) {
      if (!bot.dead) objects.push(...bot.meshes);
    }
    if (includePlayer && this.player.alive) objects.push(this.playerHitbox);
    return objects;
  }

  firstValidHit(hits, shooter) {
    for (const hit of hits) {
      const bot = hit.object.userData.bot;
      if (bot === shooter || (bot && bot.dead)) continue;
      if (hit.object.userData.player && !this.player.alive) continue;
      return hit;
    }
    return null;
  }

  throwMolotov() {
    if (!this.running || this.paused || !this.roundActive || !this.player.alive || this.scoreboardVisible || this.molotovCooldown > 0) return;
    if (this.molotovCount <= 0) {
      this.showMessage('Молотов закончились', 1.5);
      return;
    }
    this.molotovCount -= 1;
    this.molotovCooldown = 0.65;

    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(direction);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    origin.addScaledVector(direction, 0.65).addScaledVector(right, 0.18);
    origin.y -= 0.12;
    const velocity = direction.clone().multiplyScalar(MOLOTOV.speed);
    velocity.y += MOLOTOV.lift;

    const mesh = this.createMolotovMesh();
    mesh.position.copy(origin);
    this.world.add(mesh);
    this.projectiles.push({ mesh, velocity, radius: 0.16, age: 0 });
    this.playTone('molotov');
    this.showMessage(`Молотов брошен. Осталось: ${this.molotovCount}`, 1.2);
    this.emitHud();
  }

  createMolotovMesh() {
    const group = new THREE.Group();
    group.name = 'molotov-model';
    group.userData.isMolotov = true;
    // Keep the procedural bottle as an immediately available fallback. The
    // detailed GLB replaces only its parts; the animated flames stay intact.
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0x4b8a68,
      roughness: 0.12,
      metalness: 0.05,
      transparent: true,
      opacity: 0.68,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const liquid = new THREE.MeshStandardMaterial({
      color: 0xb96b18,
      emissive: 0x3b1402,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.05,
    });
    const paper = new THREE.MeshStandardMaterial({ color: 0xe4d3a3, roughness: 0.82, side: THREE.DoubleSide });
    const labelAccent = new THREE.MeshStandardMaterial({ color: 0x8f2f24, roughness: 0.7, side: THREE.DoubleSide });
    const cloth = new THREE.MeshStandardMaterial({ color: 0xd8c29a, roughness: 1 });
    const addMesh = (geometry, material, name, position = [0, 0, 0], rotation = [0, 0, 0]) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.position.set(...position);
      mesh.rotation.set(...rotation);
      group.add(mesh);
      return mesh;
    };

    addMesh(new THREE.CylinderGeometry(0.13, 0.15, 0.36, 20), glass, 'molotov-glass-body', [0, -0.06, 0]);
    const shoulder = addMesh(
      new THREE.SphereGeometry(0.13, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      glass,
      'molotov-glass-shoulder',
      [0, 0.12, 0],
    );
    shoulder.scale.y = 0.75;
    addMesh(new THREE.CylinderGeometry(0.055, 0.07, 0.18, 16), glass, 'molotov-glass-neck', [0, 0.30, 0]);
    addMesh(new THREE.TorusGeometry(0.065, 0.012, 8, 20), glass, 'molotov-glass-lip', [0, 0.39, 0], [Math.PI / 2, 0, 0]);
    addMesh(new THREE.CylinderGeometry(0.105, 0.12, 0.22, 16), liquid, 'molotov-liquid', [0, -0.11, 0]);
    addMesh(new THREE.CylinderGeometry(0.153, 0.153, 0.12, 20, 1, true), paper, 'molotov-label', [0, -0.06, 0]);
    addMesh(new THREE.CylinderGeometry(0.155, 0.155, 0.025, 20, 1, true), labelAccent, 'molotov-label-stripe', [0, -0.06, 0]);
    addMesh(new THREE.TorusGeometry(0.072, 0.018, 8, 16), cloth, 'molotov-rag-wrap-low', [0, 0.34, 0], [Math.PI / 2, 0, 0]);
    addMesh(new THREE.TorusGeometry(0.072, 0.018, 8, 16), cloth, 'molotov-rag-wrap-high', [0, 0.37, 0], [Math.PI / 2, 0, 0]);
    addMesh(new THREE.ConeGeometry(0.045, 0.18, 8), cloth, 'molotov-rag-tail', [0.065, 0.46, 0], [0, 0, -0.45]);

    const flameMaterial = new THREE.MeshBasicMaterial({
      color: 0xff6a00,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const innerFlameMaterial = new THREE.MeshBasicMaterial({
      color: 0xffe66a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const flameOuter = addMesh(new THREE.ConeGeometry(0.065, 0.22, 12), flameMaterial, 'molotov-flame-outer', [0, 0.75, 0]);
    const flameInner = addMesh(new THREE.ConeGeometry(0.035, 0.14, 10), innerFlameMaterial, 'molotov-flame-inner', [0, 0.72, 0]);
    // Flames stay at the root while the procedural bottle parts are replaced.
    group.userData.flameOuter = flameOuter;
    group.userData.flameInner = flameInner;
    group.userData.molotovBottleParts = group.children.filter((child) => child !== flameOuter && child !== flameInner);
    this.loadMolotovModel(group);
    return group;
  }

  async loadMolotovModel(root) {
    const request = (root.userData.molotovLoadRequest || 0) + 1;
    root.userData.molotovLoadRequest = request;
    try {
      const model = await this.weaponModels.create('molotov');
      if (this.destroyed || root.userData.molotovDisposed || root.userData.molotovLoadRequest !== request) {
        this.disposeObject(model);
        return;
      }
      const fallbackParts = root.userData.molotovBottleParts || [];
      if (fallbackParts.length) {
        // Move the parts into a temporary owner so shared fallback materials
        // are disposed once, while the public root keeps its original layout.
        const fallback = new THREE.Group();
        for (const part of fallbackParts) fallback.add(part);
        this.disposeObject(fallback);
      }
      root.userData.molotovBottleParts = [];
      model.name = 'molotov-detailed-model';
      root.add(model);
      root.userData.molotovDetailed = model;
    } catch (error) {
      if (!this.destroyed && !root.userData.molotovDisposed && root.userData.molotovLoadRequest === request) {
        console.warn('Could not load the molotov model; keeping the procedural bottle.', error);
      }
    }
  }

  updateMolotovFlames(dt) {
    this.molotovFlameTime = (this.molotovFlameTime || 0) + dt;
    const animateFlame = (root) => {
      const outer = root.userData?.flameOuter;
      if (!outer) return;
      const phase = this.molotovFlameTime * 18 + root.id * 0.37;
      const flicker = 1 + Math.sin(phase) * 0.08 + Math.sin(phase * 1.7) * 0.04;
      outer.scale.set(1 + Math.sin(phase * 1.3) * 0.06, flicker, 1 + Math.cos(phase) * 0.06);
      outer.rotation.y += dt * 2.5;
      const inner = root.userData.flameInner;
      if (inner) {
        inner.scale.y = 1 + Math.sin(phase * 1.4 + 1) * 0.12;
        inner.position.x = Math.sin(phase * 0.7) * 0.008;
      }
    };
    for (const child of this.weaponGroup?.children || []) animateFlame(child);
    for (const projectile of this.projectiles) animateFlame(projectile.mesh);
  }

  updateProjectiles(dt) {
    for (let index = this.projectiles.length - 1; index >= 0; index -= 1) {
      const projectile = this.projectiles[index];
      projectile.age += dt;
      const steps = Math.max(1, Math.ceil(projectile.velocity.length() * dt / 0.12));
      const stepDt = dt / steps;
      let shattered = false;
      for (let step = 0; step < steps; step += 1) {
        projectile.velocity.y -= 9.8 * stepDt;
        const next = projectile.mesh.position.clone().addScaledVector(projectile.velocity, stepDt);
        if (this.collides(next.x, next.z, next.y, projectile.radius)) {
          this.shatterMolotov(projectile, projectile.mesh.position);
          shattered = true;
          break;
        }
        const ground = this.getGroundHeight(next.x, next.z);
        if (next.y - projectile.radius <= ground) {
          next.y = ground + projectile.radius;
          projectile.mesh.position.copy(next);
          this.shatterMolotov(projectile, next);
          shattered = true;
          break;
        }
        projectile.mesh.position.copy(next);
        projectile.mesh.rotation.x += stepDt * 8;
        projectile.mesh.rotation.z += stepDt * 5;
      }
      if (shattered) continue;
      if (projectile.age >= 5 || Math.abs(projectile.mesh.position.x) > 19.5 || Math.abs(projectile.mesh.position.z) > 19.5) {
        this.shatterMolotov(projectile, projectile.mesh.position);
      }
    }
  }

  shatterMolotov(projectile, impact) {
    if (!this.projectiles.includes(projectile)) return;
    const position = impact.clone();
    position.x = THREE.MathUtils.clamp(position.x, -this.playableHalf + 0.2, this.playableHalf - 0.2);
    position.z = THREE.MathUtils.clamp(position.z, -this.playableHalf + 0.2, this.playableHalf - 0.2);
    position.y = this.getGroundHeight(position.x, position.z) + 0.04;
    this.removeProjectile(projectile);
    this.createFirePool(position);
    this.playTone('fire');
    this.showMessage('Молотов разбился — огонь!', 1.2);
  }

  createFirePool(position) {
    const group = new THREE.Group();
    group.position.copy(position);
    const poolMaterial = new THREE.MeshBasicMaterial({
      color: 0xff5a12,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(MOLOTOV.radius, 32), poolMaterial);
    pool.rotation.x = -Math.PI / 2;
    group.add(pool);
    const inner = new THREE.Mesh(
      new THREE.CircleGeometry(MOLOTOV.radius * 0.65, 24),
      new THREE.MeshBasicMaterial({ color: 0xffc34d, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }),
    );
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.012;
    group.add(inner);

    const flames = [];
    for (let index = 0; index < 10; index += 1) {
      const angle = (index / 10) * Math.PI * 2 + rand(-0.2, 0.2);
      const distance = rand(0.25, MOLOTOV.radius * 0.7);
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(rand(0.1, 0.18), rand(0.45, 0.8), 8),
        new THREE.MeshBasicMaterial({
          color: index % 3 === 0 ? 0xffd36a : 0xff6a1a,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
        }),
      );
      flame.position.set(Math.cos(angle) * distance, rand(0.3, 0.55), Math.sin(angle) * distance);
      flame.scale.y = rand(0.8, 1.3);
      group.add(flame);
      flames.push(flame);
    }
    const light = new THREE.PointLight(0xff6a1a, 2.2, 7, 2);
    light.position.y = 0.8;
    group.add(light);
    this.world.add(group);
    this.firePools.push({
      group,
      position: position.clone(),
      radius: MOLOTOV.radius,
      remaining: MOLOTOV.duration,
      duration: MOLOTOV.duration,
      tick: 0.25,
      age: 0,
      flames,
      light,
      poolMaterial,
    });
  }

  updateFirePools(dt) {
    for (let index = this.firePools.length - 1; index >= 0; index -= 1) {
      const pool = this.firePools[index];
      pool.age += dt;
      pool.remaining -= dt;
      if (pool.remaining <= 0) {
        this.removeFirePool(pool);
        continue;
      }
      pool.light.intensity = 2.1 + Math.sin(pool.age * 18) * 0.35 + Math.sin(pool.age * 31) * 0.15;
      pool.poolMaterial.opacity = 0.55 * Math.min(1, pool.remaining / 1.5);
      pool.flames.forEach((flame, flameIndex) => {
        flame.scale.y = 1 + Math.sin(pool.age * 12 + flameIndex) * 0.18;
        flame.rotation.y += dt * (flameIndex % 2 === 0 ? 1 : -1);
      });
      pool.tick -= dt;
      if (pool.tick <= 0) {
        pool.tick += MOLOTOV.damageTick;
        this.applyFireDamage(pool);
        if (!this.running || !this.roundActive) return;
      }
    }
  }

  applyFireDamage(pool) {
    const inFire = (position) => (
      distance2D(position, pool.position) <= pool.radius
      && Math.abs(position.y - pool.position.y) < 1.25
    );
    for (const bot of this.bots) {
      if (!this.running || !this.roundActive) return;
      if (bot.dead || bot.team !== this.enemyTeam || !inFire(bot.group.position)) continue;
      this.damageBot(bot, 7, 'player');
    }
    if (this.running && this.roundActive && this.player.alive && inFire(this.player.position)) {
      this.damagePlayer(5, 'fire');
    }
  }

  removeProjectile(projectile) {
    const index = this.projectiles.indexOf(projectile);
    if (index === -1) return;
    this.projectiles.splice(index, 1);
    this.world.remove(projectile.mesh);
    this.disposeObject(projectile.mesh);
  }

  removeFirePool(pool) {
    const index = this.firePools.indexOf(pool);
    if (index === -1) return;
    this.firePools.splice(index, 1);
    this.world.remove(pool.group);
    this.disposeObject(pool.group);
  }

  clearGrenades() {
    for (const projectile of [...this.projectiles]) this.removeProjectile(projectile);
    for (const pool of [...this.firePools]) this.removeFirePool(pool);
  }

  disposeObject(root) {
    // A molotov GLB can finish loading after its fallback has been disposed.
    // Mark the root so that late load cannot attach a model to a dead object.
    if (root.userData?.isMolotov) root.userData.molotovDisposed = true;
    const geometries = new Set();
    const materials = new Set();
    root.traverse((object) => {
      if (object.geometry) geometries.add(object.geometry);
      const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of objectMaterials) if (material) materials.add(material);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) disposeMaterial(material);
  }

  botFire(bot, target) {
    if (!this.running || this.paused || !this.roundActive || !this.isTargetValid(target)) return;
    bot.weaponRecoil = Math.min(1.5, (bot.weaponRecoil || 0) + 1);
    this.playTone('bot', bot.weaponId);
    const origin = bot.group.position.clone().add(new THREE.Vector3(0, 1.2, 0));
    const targetPosition = this.getTargetPosition(target).clone();
    targetPosition.y += 1.0;
    const direction = targetPosition.sub(origin).normalize();
    direction.x += rand(-0.025, 0.025);
    direction.y += rand(-0.018, 0.018);
    direction.z += rand(-0.025, 0.025);
    direction.normalize();
    this.raycaster.set(origin, direction);
    this.raycaster.far = 45;
    const hits = this.raycaster.intersectObjects(this.getRaycastObjects(true), false);
    const hit = this.firstValidHit(hits, bot);
    if (!hit) return;
    const hitBot = hit.object.userData.bot;
    const weapon = WEAPONS[bot.weaponId] || WEAPONS.pistol;
    const damage = Math.max(5, Math.round(weapon.damage * rand(0.38, 0.52)));
    if (target === 'player' && hit.object.userData.player) {
      this.damagePlayer(damage, bot);
    } else if (target !== 'player' && hitBot === target) {
      this.damageBot(target, damage, bot);
    }
  }

  setTouchMove(x, y) {
    if (!this.running || this.paused || !this.player.alive || this.scoreboardVisible) {
      this.touchMove.x = 0;
      this.touchMove.y = 0;
      return;
    }
    const length = Math.hypot(x, y);
    if (length < 0.12) {
      this.touchMove.x = 0;
      this.touchMove.y = 0;
      return;
    }
    const scale = length > 1 ? 1 / length : 1;
    this.touchMove.x = x * scale;
    this.touchMove.y = y * scale;
  }

  setTouchFire(active) {
    if (!active) {
      this.touchFire = false;
      return;
    }
    if (this.molotovEquipped) {
      this.touchFire = false;
      this.throwMolotov();
      return;
    }
    if (!this.running || this.paused || !this.player.alive || this.scoreboardVisible || this.inspectActive) return;
    this.ensureAudio();
    this.touchFire = true;
  }

  queueTouchJump() {
    if (this.running && !this.paused && this.player.alive && !this.scoreboardVisible) this.touchJumpQueued = true;
  }

  lookTouch(dx, dy) {
    if (!this.running || this.paused || !this.player.alive || this.scoreboardVisible) return;
    if (this.inspectActive) {
      const sensitivity = 0.008 * this.sensitivity;
      this.inspectYaw -= dx * sensitivity;
      this.inspectPitch = THREE.MathUtils.clamp(this.inspectPitch - dy * sensitivity, -1.2, 1.2);
      return;
    }
    const sensitivity = 0.004 * this.sensitivity;
    this.player.yaw -= dx * sensitivity;
    this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - dy * sensitivity, -1.35, 1.35);
  }

  toggleTouchScoreboard() {
    if (!this.running || this.paused) return;
    this.setScoreboardVisible(!this.scoreboardVisible);
  }

  resetTouchInput() {
    this.touchMove.x = 0;
    this.touchMove.y = 0;
    this.touchFire = false;
    this.touchJumpQueued = false;
  }

  updatePlayer(dt) {
    if (!this.player.alive) return;
    const forward = (this.keys.KeyW ? 1 : 0) - (this.keys.KeyS ? 1 : 0) + this.touchMove.y;
    const strafe = (this.keys.KeyD ? 1 : 0) - (this.keys.KeyA ? 1 : 0) + this.touchMove.x;
    const direction = new THREE.Vector3(strafe, 0, -forward);
    if (direction.lengthSq() > 1) direction.normalize();
    direction.applyAxisAngle(UP, this.player.yaw);
    const speed = this.keys.ShiftLeft || this.keys.ShiftRight ? 2.4 : 5.2;
    const moving = direction.lengthSq() > 0;
    if (moving) {
      this.movePlayer(direction.x * speed * dt, direction.z * speed * dt);
      this.walkTime += dt * speed;
    }

    if ((this.keys.Space || this.touchJumpQueued) && this.player.onGround) {
      this.player.verticalVelocity = 5.5;
      this.player.onGround = false;
      this.touchJumpQueued = false;
    }
    this.player.verticalVelocity -= 9.8 * dt;
    this.player.position.y += this.player.verticalVelocity * dt;
    const ground = this.getGroundHeight(this.player.position.x, this.player.position.z);
    if (this.player.position.y <= ground && this.player.verticalVelocity <= 0) {
      this.player.position.y = ground;
      this.player.verticalVelocity = 0;
      this.player.onGround = true;
    } else {
      this.player.onGround = false;
    }
    this.updateCamera(moving ? Math.sin(this.walkTime * 2.5) * 0.018 : 0);
  }

  movePlayer(dx, dz) {
    const position = this.player.position;
    const limit = this.playableHalf;
    const nextX = THREE.MathUtils.clamp(position.x + dx, -limit, limit);
    if (!this.collides(nextX, position.z, position.y, 0.35)) position.x = nextX;
    const nextZ = THREE.MathUtils.clamp(position.z + dz, -limit, limit);
    if (!this.collides(position.x, nextZ, position.y, 0.35)) position.z = nextZ;
  }

  moveBot(bot, dx, dz) {
    const position = bot.group.position;
    const limit = this.playableHalf;
    const nextX = THREE.MathUtils.clamp(position.x + dx, -limit, limit);
    if (!this.collides(nextX, position.z, 0, BOT_RADIUS)) position.x = nextX;
    const nextZ = THREE.MathUtils.clamp(position.z + dz, -limit, limit);
    if (!this.collides(position.x, nextZ, 0, BOT_RADIUS)) position.z = nextZ;
  }

  collides(x, z, y, radius) {
    return this.obstacles.some((obstacle) => (
      y < obstacle.height - 0.05
      && x > obstacle.minX - radius
      && x < obstacle.maxX + radius
      && z > obstacle.minZ - radius
      && z < obstacle.maxZ + radius
    ));
  }

  getGroundHeight(x, z) {
    let height = 0;
    for (const obstacle of this.obstacles) {
      if (x >= obstacle.minX && x <= obstacle.maxX && z >= obstacle.minZ && z <= obstacle.maxZ) {
        height = Math.max(height, obstacle.height);
      }
    }
    return height;
  }

  createNavigationGrid() {
    const cellSize = NAV_CELL_SIZE;
    const columns = Math.floor((this.playableHalf * 2) / cellSize) + 1;
    const min = -((columns - 1) * cellSize) / 2;
    const blocked = new Uint8Array(columns * columns);
    for (let row = 0; row < columns; row += 1) {
      for (let col = 0; col < columns; col += 1) {
        const x = min + col * cellSize;
        const z = min + row * cellSize;
        blocked[row * columns + col] = this.collides(x, z, 0, BOT_RADIUS) ? 1 : 0;
      }
    }
    return { cellSize, columns, min, blocked, sourceObstacles: this.obstacles };
  }

  getNavigation() {
    if (!this.navigation || this.navigation.sourceObstacles !== this.obstacles) {
      this.navigation = this.createNavigationGrid();
    }
    return this.navigation;
  }

  navigationCell(position) {
    const navigation = this.getNavigation();
    return {
      col: THREE.MathUtils.clamp(Math.round((position.x - navigation.min) / navigation.cellSize), 0, navigation.columns - 1),
      row: THREE.MathUtils.clamp(Math.round((position.z - navigation.min) / navigation.cellSize), 0, navigation.columns - 1),
    };
  }

  nearestNavigationCell(col, row, excluded = null) {
    const navigation = this.getNavigation();
    const isOpen = (nextCol, nextRow) => (
      nextCol >= 0 && nextCol < navigation.columns
      && nextRow >= 0 && nextRow < navigation.columns
      && (!excluded || nextCol !== excluded.col || nextRow !== excluded.row)
      && !navigation.blocked[nextRow * navigation.columns + nextCol]
    );
    if (isOpen(col, row)) return { col, row };
    for (let radius = 1; radius <= 6; radius += 1) {
      let best = null;
      let bestDistance = Infinity;
      for (let offsetRow = -radius; offsetRow <= radius; offsetRow += 1) {
        for (let offsetCol = -radius; offsetCol <= radius; offsetCol += 1) {
          if (Math.max(Math.abs(offsetCol), Math.abs(offsetRow)) !== radius) continue;
          const nextCol = col + offsetCol;
          const nextRow = row + offsetRow;
          if (!isOpen(nextCol, nextRow)) continue;
          const distance = offsetCol * offsetCol + offsetRow * offsetRow;
          if (distance < bestDistance) {
            bestDistance = distance;
            best = { col: nextCol, row: nextRow };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  isNavigationSegmentClear(start, end) {
    const distance = distance2D(start, end);
    const steps = Math.max(1, Math.ceil(distance / 0.45));
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const x = THREE.MathUtils.lerp(start.x, end.x, t);
      const z = THREE.MathUtils.lerp(start.z, end.z, t);
      if (this.collides(x, z, 0, BOT_RADIUS)) return false;
    }
    return true;
  }

  smoothNavigationPath(start, points) {
    if (points.length < 2) return points;
    const smoothed = [];
    let anchor = { x: start.x, z: start.z };
    let index = 0;
    while (index < points.length) {
      let furthest = -1;
      for (let candidate = points.length - 1; candidate >= index; candidate -= 1) {
        if (this.isNavigationSegmentClear(anchor, points[candidate])) {
          furthest = candidate;
          break;
        }
      }
      if (furthest < 0) return null;
      smoothed.push(points[furthest]);
      anchor = points[furthest];
      index = furthest + 1;
    }
    return smoothed;
  }

  findBotPath(start, goal) {
    const navigation = this.getNavigation();
    if (this.isNavigationSegmentClear(start, goal)) return [];
    const startRaw = this.navigationCell(start);
    const goalRaw = this.navigationCell(goal);
    let startCell = this.nearestNavigationCell(startRaw.col, startRaw.row);
    let goalCell = this.nearestNavigationCell(goalRaw.col, goalRaw.row);
    if (!startCell || !goalCell) return null;
    const { columns, cellSize, min, blocked } = navigation;
    let startIndex = startCell.row * columns + startCell.col;
    let goalIndex = goalCell.row * columns + goalCell.col;
    if (startIndex === goalIndex) {
      // A thin obstacle can fit inside one grid cell. Pick a different open
      // cell instead of letting the bot walk straight through that obstacle.
      const alternateGoal = this.nearestNavigationCell(goalRaw.col, goalRaw.row, startCell);
      const alternateStart = this.nearestNavigationCell(startRaw.col, startRaw.row, goalCell);
      if (alternateGoal) goalCell = alternateGoal;
      else if (alternateStart) startCell = alternateStart;
      else return null;
      startIndex = startCell.row * columns + startCell.col;
      goalIndex = goalCell.row * columns + goalCell.col;
      if (startIndex === goalIndex) return null;
    }
    const total = columns * columns;
    const gScore = new Float32Array(total);
    const fScore = new Float32Array(total);
    const cameFrom = new Int32Array(total);
    const closed = new Uint8Array(total);
    gScore.fill(Infinity);
    fScore.fill(Infinity);
    cameFrom.fill(-1);
    const heuristic = (index) => {
      const col = index % columns;
      const row = Math.floor(index / columns);
      const dx = Math.abs(col - goalCell.col);
      const dy = Math.abs(row - goalCell.row);
      return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
    };
    const heap = [];
    const push = (index) => {
      let position = heap.length;
      heap.push(index);
      while (position > 0) {
        const parent = (position - 1) >> 1;
        if (fScore[heap[parent]] <= fScore[heap[position]]) break;
        [heap[parent], heap[position]] = [heap[position], heap[parent]];
        position = parent;
      }
    };
    const pop = () => {
      const root = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let position = 0;
        while (true) {
          const left = position * 2 + 1;
          const right = left + 1;
          let smallest = position;
          if (left < heap.length && fScore[heap[left]] < fScore[heap[smallest]]) smallest = left;
          if (right < heap.length && fScore[heap[right]] < fScore[heap[smallest]]) smallest = right;
          if (smallest === position) break;
          [heap[position], heap[smallest]] = [heap[smallest], heap[position]];
          position = smallest;
        }
      }
      return root;
    };
    gScore[startIndex] = 0;
    fScore[startIndex] = heuristic(startIndex);
    push(startIndex);
    let found = false;
    while (heap.length) {
      const current = pop();
      if (closed[current]) continue;
      if (current === goalIndex) {
        found = true;
        break;
      }
      closed[current] = 1;
      const col = current % columns;
      const row = Math.floor(current / columns);
      for (const [offsetCol, offsetRow] of NAV_DIRECTIONS) {
        const nextCol = col + offsetCol;
        const nextRow = row + offsetRow;
        if (nextCol < 0 || nextCol >= columns || nextRow < 0 || nextRow >= columns) continue;
        const neighbor = nextRow * columns + nextCol;
        if (blocked[neighbor] || closed[neighbor]) continue;
        if (offsetCol && offsetRow) {
          const sideA = row * columns + nextCol;
          const sideB = nextRow * columns + col;
          if (blocked[sideA] || blocked[sideB]) continue;
        }
        const from = { x: min + col * cellSize, z: min + row * cellSize };
        const to = { x: min + nextCol * cellSize, z: min + nextRow * cellSize };
        if (!this.isNavigationSegmentClear(from, to)) continue;
        const step = offsetCol && offsetRow ? Math.SQRT2 : 1;
        const tentative = gScore[current] + step;
        if (tentative >= gScore[neighbor]) continue;
        cameFrom[neighbor] = current;
        gScore[neighbor] = tentative;
        fScore[neighbor] = tentative + heuristic(neighbor);
        push(neighbor);
      }
    }
    if (!found) return null;
    const cells = [];
    let current = goalIndex;
    while (current !== startIndex) {
      cells.push(current);
      current = cameFrom[current];
      if (current < 0) return null;
    }
    cells.push(startIndex);
    cells.reverse();
    const points = cells.map((index) => ({
      x: min + (index % columns) * cellSize,
      z: min + Math.floor(index / columns) * cellSize,
    }));
    const last = points[points.length - 1];
    if (!this.collides(goal.x, goal.z, 0, BOT_RADIUS) && distance2D(last, goal) > 0.2) {
      points.push({ x: goal.x, z: goal.z });
    }
    return this.smoothNavigationPath(start, points);
  }

  hasLineOfSight(bot, target) {
    if (!this.isTargetValid(target, bot)) return false;
    const origin = bot.group.position.clone().add(new THREE.Vector3(0, 1.2, 0));
    const targetPosition = this.getTargetPosition(target).clone();
    targetPosition.y += 1;
    const direction = targetPosition.sub(origin);
    const distance = direction.length();
    if (distance < 0.01) return true;
    direction.normalize();
    this.raycaster.set(origin, direction);
    this.raycaster.far = distance;
    const hits = this.raycaster.intersectObjects(this.getRaycastObjects(true), false);
    const hit = this.firstValidHit(hits, bot);
    if (!hit) return false;
    return target === 'player' ? Boolean(hit.object.userData.player) : hit.object.userData.bot === target;
  }

  updateCamera(bob = 0) {
    const recoil = this.molotovEquipped ? null : RECOIL[this.currentWeapon];
    const kick = recoil ? this.recoil.kick : 0;
    const aimAmount = THREE.MathUtils.smoothstep(this.aimAmount || 0, 0, 1);
    this.camera.position.set(
      this.player.position.x,
      this.player.position.y + 1.65 + bob,
      this.player.position.z,
    );
    this.camera.rotation.x = THREE.MathUtils.clamp(
      this.player.pitch + (recoil ? this.recoil.pitch : 0), -1.35, 1.35,
    );
    this.camera.rotation.y = this.player.yaw + (recoil ? this.recoil.yaw : 0);
    this.camera.rotation.z = 0;
    this.playerHitbox.position.set(this.player.position.x, this.player.position.y + 0.9, this.player.position.z);
    this.playerHitbox.visible = this.player.alive;
    this.weaponGroup.visible = this.player.alive;
    const portraitTouch = this.touchDevice && this.container.clientWidth < this.container.clientHeight;
    const view = this.weaponView;
    const aimView = AIM_VIEWS[this.currentWeapon] || AIM_VIEWS.pistol;
    const aimY = this.weaponModelDetailed ? (aimView.detailedY ?? aimView.y) : aimView.y;
    const baseScale = this.molotovEquipped ? 0.72 : (view?.scale ?? 0.72);
    const hipX = portraitTouch ? 0.20 : (view?.x ?? 0.32);
    const hipY = (view?.y ?? -0.25) + bob * 0.5 * (1 - aimAmount * 0.8);
    const hipZ = recoil ? (view?.z ?? -0.90) : -0.72;
    this.weaponGroup.scale.setScalar(baseScale);
    this.weaponGroup.position.x = THREE.MathUtils.lerp(hipX, aimView.x, aimAmount);
    this.weaponGroup.position.y = THREE.MathUtils.lerp(hipY, aimY, aimAmount);
    this.weaponGroup.position.z = THREE.MathUtils.lerp(hipZ, aimView.z, aimAmount);
    this.weaponGroup.rotation.x = 0;
    this.weaponGroup.rotation.y = aimAmount > 0 ? -(view?.yaw ?? 0) * aimAmount : 0;
    this.weaponGroup.rotation.z = 0;
    if (recoil) {
      this.weaponGroup.position.z += kick * recoil.distance;
      this.weaponGroup.rotation.x = kick * recoil.tilt;
    }

    if (!this.molotovEquipped && this.reloading) {
      const duration = this.reloadDuration || 1.35;
      const progress = THREE.MathUtils.clamp(1 - this.reloadTimer / duration, 0, 1);
      const dip = Math.sin(progress * Math.PI);
      this.weaponGroup.position.y -= dip * 0.26;
      this.weaponGroup.position.z += dip * 0.10;
      this.weaponGroup.rotation.x += dip * 0.52;
      this.weaponGroup.rotation.z += Math.sin(progress * Math.PI * 2) * 0.10;
    }

    const inspectProgress = THREE.MathUtils.clamp(
      this.inspectTimer / (this.inspectDuration || 0.45), 0, 1,
    );
    const inspectAmount = THREE.MathUtils.smoothstep(inspectProgress, 0, 1);
    if (!this.molotovEquipped && inspectAmount > 0) {
      this.weaponGroup.position.x = THREE.MathUtils.lerp(this.weaponGroup.position.x, 0, inspectAmount);
      this.weaponGroup.position.y += inspectAmount * 0.18;
      this.weaponGroup.position.z += inspectAmount * 0.25;
      this.weaponGroup.rotation.x += this.inspectPitch * inspectAmount - inspectAmount * 0.08;
      this.weaponGroup.rotation.y += this.inspectYaw * inspectAmount;
      this.weaponGroup.rotation.z += inspectAmount * 0.12;
      this.weaponGroup.scale.setScalar(baseScale * (1 + (this.inspectZoom - 1) * inspectAmount));
    }

    const targetFov = THREE.MathUtils.lerp(BASE_FOV, AIM_FOV[this.currentWeapon] || 55, aimAmount);
    if (Math.abs(this.camera.fov - targetFov) > 0.001) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
  }

  updateBots(dt) {
    for (const bot of this.bots) {
      bot.weaponRecoil *= Math.exp(-dt * 14);
      if (bot.weaponRecoil < 0.001) bot.weaponRecoil = 0;
      // Mixers must keep running during the death animation as well.
      bot.animator?.update(dt);
      if (bot.dead) continue;
      bot.cooldown -= dt;
      bot.think -= dt;
      bot.pathTimer -= dt;
      bot.strafeTimer -= dt;
      bot.sightTimer -= dt;
      bot.patrolTimer -= dt;
      bot.avoidanceTimer = Math.max(0, bot.avoidanceTimer - dt);
      if (bot.think <= 0 || !this.isTargetValid(bot.target, bot)) {
        bot.target = this.getTargetForBot(bot);
        bot.think = rand(0.25, 0.5);
      }
      const target = bot.target;
      const hasTarget = this.isTargetValid(target, bot);
      if (!hasTarget) {
        bot.target = null;
        bot.think = 0;
      }
      // With no living enemy, patrol between map landmarks instead of standing
      // still. The usual navigation code below handles walls and corners.
      const targetPosition = hasTarget
        ? this.getTargetPosition(target).clone()
        : this.getBotPatrolGoal(bot);
      let movePosition = targetPosition;
      let siteDistance = 9999;
      // Enemy bots always hold the bomb objective in this mode. Before the
      // plant they defend/approach the site; afterwards attackers defend the
      // bomb while defenders try to defuse it.
      const enemyObjective = hasTarget && this.mode === 'bomb' && bot.team === this.enemyTeam;
      if (enemyObjective) {
        movePosition = this.bombSite;
        siteDistance = distance2D(bot.group.position, this.bombSite);
      }
      const targetDistance = hasTarget ? distance2D(bot.group.position, targetPosition) : 0;
      const moveDistance = distance2D(bot.group.position, movePosition);
      const shouldDefuse = this.mode === 'bomb' && this.playerIsAttacker && this.bombPlanted && bot.team === this.enemyTeam && siteDistance < 2.4;
      const shouldPlant = this.mode === 'bomb' && !this.playerIsAttacker && !this.bombPlanted && bot.team === this.enemyTeam && siteDistance < 2.4;
      const shouldUseObjective = shouldDefuse || shouldPlant;
      if (bot.sightTarget !== target || bot.sightTimer <= 0) {
        bot.hasSight = hasTarget && targetDistance < 28 && this.hasLineOfSight(bot, target);
        bot.sightTarget = target;
        bot.sightTimer = rand(0.12, 0.2);
      }
      const hasSight = hasTarget && bot.hasSight && targetDistance < 28;
      let direction = null;
      const speed = 3.6;

      if (!shouldUseObjective && !enemyObjective && hasTarget && hasSight && targetDistance < 18) {
        // Strafe in combat and keep a useful firing distance instead of
        // standing still or running directly into the target.
        if (bot.strafeTimer <= 0) {
          bot.strafeSign *= -1;
          bot.strafeTimer = rand(0.7, 1.4);
        }
        const toTarget = targetPosition.clone().sub(bot.group.position);
        toTarget.y = 0;
        if (toTarget.lengthSq() > 0.001) {
          toTarget.normalize();
          const strafe = new THREE.Vector3(-toTarget.z, 0, toTarget.x).multiplyScalar(bot.strafeSign);
          const radial = targetDistance < 6 ? -0.8 : targetDistance > 13 ? 0.65 : 0;
          direction = strafe.multiplyScalar(0.9).add(toTarget.multiplyScalar(radial));
        }
      } else if (!shouldUseObjective) {
        const goalChanged = !bot.pathGoal || distance2D(bot.pathGoal, movePosition) > 1.5;
        if (goalChanged || bot.pathTimer <= 0) {
          bot.path = this.findBotPath(bot.group.position, movePosition);
          bot.pathIndex = 0;
          bot.pathGoal = movePosition.clone();
          bot.pathTimer = rand(0.7, 1.1);
        }
        while (bot.path && bot.pathIndex < bot.path.length && distance2D(bot.group.position, bot.path[bot.pathIndex]) < 0.55) {
          const nextPoint = bot.path[bot.pathIndex + 1];
          if (nextPoint && !this.isNavigationSegmentClear(bot.group.position, nextPoint)) {
            bot.path = null;
            bot.pathGoal = null;
            bot.pathTimer = 0;
            break;
          }
          bot.pathIndex += 1;
        }
        const stopDistance = !hasTarget ? 0.8 : enemyObjective ? 1.4 : hasSight ? 6 : 0.8;
        let pathTarget = null;
        if (bot.path?.length) {
          pathTarget = bot.path[bot.pathIndex] || null;
          if (!pathTarget && this.isNavigationSegmentClear(bot.group.position, movePosition)) pathTarget = movePosition;
        } else if (this.isNavigationSegmentClear(bot.group.position, movePosition)) {
          // An empty path means that the direct route was clear when planned.
          pathTarget = movePosition;
        } else if (bot.path) {
          bot.path = null;
          bot.pathGoal = null;
          bot.pathTimer = 0;
        }
        if (!pathTarget && bot.path && moveDistance > stopDistance) {
          bot.path = null;
          bot.pathGoal = null;
          bot.pathTimer = 0;
        }
        if (pathTarget && moveDistance > stopDistance) {
          direction = new THREE.Vector3(pathTarget.x, 0, pathTarget.z).sub(bot.group.position);
          direction.y = 0;
          if (direction.lengthSq() > 0.001) direction.normalize();
        }
      }

      let moving = false;
      if (direction && direction.lengthSq() > 0.001) {
        if (bot.avoidanceTimer > 0) {
          const side = new THREE.Vector3(-direction.z, 0, direction.x).multiplyScalar(bot.avoidanceSign);
          direction.lerp(side, 0.7).normalize();
        }
        // A small separation force prevents bots from stacking on one point.
        for (const other of this.bots) {
          if (other === bot || other.dead) continue;
          const away = bot.group.position.clone().sub(other.group.position);
          away.y = 0;
          const distance = away.length();
          if (distance > 0.001 && distance < 1) {
            direction.add(away.normalize().multiplyScalar((1 - distance) * 1.4));
          }
        }
        if (direction.lengthSq() > 0.001) direction.normalize();
        const oldX = bot.group.position.x;
        const oldZ = bot.group.position.z;
        this.moveBot(bot, direction.x * speed * dt, direction.z * speed * dt);
        const moved = Math.hypot(bot.group.position.x - oldX, bot.group.position.z - oldZ);
        moving = moved > 0.0001;
        if (moving) {
          bot.stuckTimer = 0;
        } else {
          bot.stuckTimer += dt;
          if (bot.stuckTimer > 0.3) {
            bot.path = null;
            bot.pathGoal = null;
            bot.pathTimer = 0;
            bot.strafeSign *= -1;
            bot.avoidanceTimer = 0.45;
            bot.avoidanceSign *= -1;
            bot.stuckTimer = 0;
          }
        }
      }

      this.playBotAnimation(bot, moving ? 'walk' : 'idle');
      const look = (hasTarget ? targetPosition : movePosition).clone().sub(bot.group.position);
      look.y = 0;
      if (look.lengthSq() > 0.01) bot.group.rotation.y = Math.atan2(-look.x, -look.z);
      if (hasTarget && targetDistance < 24 && bot.cooldown <= 0 && !shouldUseObjective && hasSight) {
        this.botFire(bot, target);
        const weapon = WEAPONS[bot.weaponId] || WEAPONS.pistol;
        // Pistols keep a deliberate pace; automatic weapons use shorter bursts.
        bot.cooldown = Math.max(0.32, weapon.rate * 2.5) * rand(1.1, 1.8);
      }
      if (!this.running || !this.roundActive) return;
    }
  }

  getBotPatrolGoal(bot) {
    const reached = bot.patrolGoal && distance2D(bot.group.position, bot.patrolGoal) < 0.9;
    if (!bot.patrolGoal || reached || bot.patrolTimer <= 0) {
      if (bot.patrolGoal) bot.patrolIndex = (bot.patrolIndex + 1) % BOT_PATROL_LAYOUT.length;
      const [x, z] = BOT_PATROL_LAYOUT[bot.patrolIndex];
      bot.patrolGoal = mapPosition(x, 0, z);
      bot.patrolTimer = rand(10, 16);
      this.resetBotNavigation(bot);
    }
    return bot.patrolGoal;
  }

  isTargetValid(target, shooter = null) {
    if (target === 'player') {
      return this.player.alive && (!shooter || shooter.team === this.enemyTeam);
    }
    return Boolean(
      target && !target.dead && this.bots.includes(target)
      && (!shooter || target.team !== shooter.team),
    );
  }

  getTargetPosition(target) {
    return target === 'player' ? this.player.position : target.group.position;
  }

  getTargetForBot(bot) {
    const candidates = [];
    if (this.player.alive && bot.team === this.enemyTeam) candidates.push('player');
    for (const other of this.bots) {
      if (other !== bot && !other.dead && other.team !== bot.team) candidates.push(other);
    }
    if (!candidates.length) return null;
    let nearest = null;
    let bestDistance = Infinity;
    for (const candidate of candidates) {
      const distance = bot.group.position.distanceToSquared(this.getTargetPosition(candidate));
      // The human player is a valid priority target, not someone hidden behind
      // the nearest allied bot. This keeps idle-player matches active while
      // bots still fight every other opposing bot when it is closer.
      const priorityDistance = candidate === 'player' ? distance * 0.55 : distance;
      if (priorityDistance < bestDistance) {
        bestDistance = priorityDistance;
        nearest = candidate;
      }
    }
    return nearest;
  }

  damageBot(bot, amount, attacker) {
    if (bot.dead || !this.running || !this.roundActive) return;
    if (attacker && typeof attacker === 'object' && attacker.team === bot.team) return;
    bot.health -= amount;
    if (bot.health <= 0) {
      bot.health = 0;
      bot.dead = true;
      bot.deathTimer = 2;
      bot.group.visible = true;
      this.playBotAnimation(bot, 'death', true);
      bot.respawnTimer = this.mode === 'bomb' ? 8 : 3;
      this.onBotKilled(bot, attacker);
    }
  }

  onBotKilled(bot, attacker) {
    if (!this.running) return;
    const killerTeam = attacker === 'player' ? this.playerTeam : attacker?.team ?? -1;
    bot.deaths += 1;
    if (attacker === 'player') this.kills += 1;
    else if (attacker && typeof attacker === 'object') attacker.kills += 1;
    if (this.mode === 'tdm' || this.mode === 'duel') {
      if (killerTeam === this.playerTeam) this.scorePlayer += 1;
      if (killerTeam === this.enemyTeam) this.scoreEnemy += 1;
    }
    if (this.mode === 'bomb') {
      this.checkBombElimination();
      if (!this.roundActive) return;
    }
    if (this.mode === 'arms' && attacker === 'player') {
      if (this.armsStage >= ARMS_SEQUENCE.length - 1) {
        this.endGame(true);
        return;
      }
      this.armsStage += 1;
      this.currentWeapon = ARMS_SEQUENCE[this.armsStage];
      this.resetWeapon();
      this.showMessage(`Новое оружие: ${WEAPONS[this.currentWeapon].name}`, 3);
    } else if (attacker === 'player') {
      this.showMessage('Убийство!', 1.5);
    }
    if (this.mode === 'tdm') this.checkTdmScore();
    else if (this.mode === 'duel') this.checkDuelScore();
    this.emitHud();
  }

  damagePlayer(amount, attacker) {
    if (!this.player.alive || !this.running || !this.roundActive) return;
    if (attacker && typeof attacker === 'object' && attacker.team === this.playerTeam) return;
    this.player.health = Math.max(0, this.player.health - amount);
    if (this.player.health <= 0) this.onPlayerKilled(attacker);
    this.emitHud();
  }

  onPlayerKilled(attacker) {
    if (!this.player.alive || !this.roundActive) return;
    this.player.alive = false;
    this.player.health = 0;
    this.deaths += 1;
    if (attacker && typeof attacker === 'object') attacker.kills += 1;
    this.mouseDown = false;
    this.resetAim();
    this.resetInspect();
    this.resetTouchInput();
    this.playerHitbox.visible = false;
    this.weaponGroup.visible = false;
    this.resetRecoil();
    if (this.mode === 'tdm' || this.mode === 'duel') {
      this.scoreEnemy += 1;
      if (this.mode === 'tdm') this.checkTdmScore();
      else this.checkDuelScore();
      if (!this.running) return;
    }
    if (this.mode === 'bomb') {
      this.playerDefusing = false;
      this.playerDefuseProgress = 0;
      this.finishBombRound(false);
      return;
    }
    this.playerRespawnTimer = 2.5;
    this.showMessage('Ты погиб. Возрождение через несколько секунд...', 2.5);
  }

  respawnPlayer() {
    this.player.alive = true;
    this.player.health = 100;
    this.player.position.copy(this.playerSpawn);
    this.player.yaw = this.playerSpawnYaw;
    this.player.pitch = 0;
    this.player.verticalVelocity = 0;
    this.player.onGround = true;
    this.playerHitbox.visible = true;
    this.weaponGroup.visible = true;
    this.inputLock = 0.5;
    this.molotovCount = MOLOTOV.count;
    this.molotovCooldown = 0;
    this.resetRecoil();
    this.updateCamera();
    this.showMessage('Возрождение!', 1.5);
  }

  resetBotNavigation(bot) {
    bot.path = null;
    bot.pathIndex = 0;
    bot.pathGoal = null;
    bot.pathTimer = 0;
    bot.strafeTimer = 0;
    bot.strafeSign = 1;
    bot.stuckTimer = 0;
    bot.sightTimer = 0;
    bot.hasSight = false;
    bot.sightTarget = null;
  }

  respawnBot(bot) {
    if (!this.running || !bot.dead) return;
    this.resetBotNavigation(bot);
    bot.patrolGoal = null;
    bot.patrolTimer = 0;
    bot.dead = false;
    bot.health = 100;
    bot.deathTimer = 0;
    bot.group.visible = true;
    this.playBotAnimation(bot, 'idle');
    bot.group.position.copy(bot.spawn).add(new THREE.Vector3(rand(-1.5, 1.5), 0, rand(-1.5, 1.5)));
    bot.target = null;
    bot.think = 0;
    bot.avoidanceTimer = 0;
    bot.cooldown = rand(0.2, 0.8);
    bot.weaponRecoil = 0;
  }

  finishBombRound(won) {
    if (this.mode !== 'bomb' || !this.running || !this.roundActive) return;
    this.roundActive = false;
    this.setScoreboardVisible(false);
    this.resetAim();
    this.resetTouchInput();
    this.keys = Object.create(null);
    this.mouseDown = false;
    this.dragging = false;
    this.playerDefusing = false;
    this.playerDefuseProgress = 0;
    this.clearGrenades();
    if (won) this.scorePlayer += 1;
    else this.scoreEnemy += 1;

    if (this.roundNumber >= this.totalRounds) {
      const draw = this.scorePlayer === this.scoreEnemy;
      this.endGame(this.scorePlayer > this.scoreEnemy, draw);
      return;
    }
    this.roundTransitionTimer = MODES.bomb.roundTransition;
    this.showMessage(
      `Раунд ${this.roundNumber}: ${won ? 'победа' : 'поражение'}. Следующий раунд через ${MODES.bomb.roundTransition} секунды.`,
      MODES.bomb.roundTransition,
    );
  }

  startNextBombRound() {
    if (this.mode !== 'bomb' || !this.running || this.roundActive || this.roundNumber >= this.totalRounds) return;
    this.roundNumber += 1;
    this.roundActive = true;
    this.roundTransitionTimer = 0;
    this.resetBombRound();
    this.showMessage(`Раунд ${this.roundNumber} / ${this.totalRounds} · ${this.playerIsAttacker ? 'атака' : 'защита'}`, 2);
  }

  resetBombRound() {
    this.clearGrenades();
    this.resetTouchInput();
    this.keys = Object.create(null);
    this.mouseDown = false;
    this.dragging = false;
    if (this.bombMesh) {
      this.world.remove(this.bombMesh);
      this.disposeObject(this.bombMesh);
      this.bombMesh = null;
    }
    this.playerIsAttacker = this.roundNumber % 2 === 1;
    const siteIndex = Math.floor((this.roundNumber - 1) / 2) % this.bombSites.length;
    this.bombSite = this.bombSites[siteIndex].position;
    this.bombSiteId = this.bombSites[siteIndex].id;
    this.enemyPlantTimer = this.playerIsAttacker ? 0 : MODES.bomb.enemyPlantDelay;
    this.playerDefusing = false;
    this.playerDefuseProgress = 0;
    this.bombPlanted = false;
    this.bombTimer = MODES.bomb.bombTime;
    this.defuseProgress = 0;
    this.timeLeft = MODES.bomb.roundTime;
    this.playerRespawnTimer = 0;
    this.player.alive = true;
    this.player.health = 100;
    this.player.position.copy(this.playerSpawn);
    this.player.yaw = this.playerSpawnYaw;
    this.player.pitch = 0;
    this.player.verticalVelocity = 0;
    this.player.onGround = true;
    this.playerHitbox.visible = true;
    this.weaponGroup.visible = true;
    this.inputLock = 0.5;
    this.molotovCount = MOLOTOV.count;
    this.molotovCooldown = 0;
    this.flashTimer = 0;
    this.muzzleFlash.visible = false;
    this.resetWeapon();

    for (const bot of this.bots) {
      this.resetBotNavigation(bot);
      bot.patrolGoal = null;
      bot.patrolTimer = 0;
      bot.dead = false;
      bot.health = 100;
      bot.deathTimer = 0;
      bot.respawnTimer = 0;
      bot.group.visible = true;
      bot.group.position.copy(bot.spawn);
      bot.group.rotation.set(0, 0, 0);
      bot.target = null;
      bot.think = 0;
      bot.cooldown = rand(0.3, 1);
      bot.avoidanceTimer = 0;
      bot.avoidanceSign = 1;
      bot.weaponRecoil = 0;
      this.playBotAnimation(bot, 'idle');
      this.updateBotWeapon(bot);
    }
    this.updateCamera();
    this.emitHud();
  }

  checkBombElimination() {
    if (this.mode !== 'bomb' || !this.roundActive) return;
    const enemiesAlive = this.bots.some((bot) => bot.team === this.enemyTeam && !bot.dead);
    if (!enemiesAlive) this.finishBombRound(true);
  }

  checkTdmScore() {
    if (this.scorePlayer >= 20) this.endGame(true);
    else if (this.scoreEnemy >= 20) this.endGame(false);
  }

  checkDuelScore() {
    const target = MODES.duel.scoreToWin;
    if (this.scorePlayer >= target) this.endGame(true);
    else if (this.scoreEnemy >= target) this.endGame(false);
  }

  timeExpired() {
    if (this.mode === 'bomb') {
      this.finishBombRound(!this.playerIsAttacker);
      return;
    }
    if ((this.mode === 'tdm' || this.mode === 'duel') && this.scorePlayer > this.scoreEnemy) this.endGame(true);
    else this.endGame(false);
  }

  interact() {
    if (this.mode !== 'bomb' || !this.running || this.paused || !this.roundActive || !this.player.alive) return;
    const distance = distance2D(this.player.position, this.bombSite);
    if (!this.playerIsAttacker) {
      if (!this.bombPlanted) {
        this.showMessage(`Противники закладывают бомбу в зоне ${this.bombSiteId}. Подготовься к разминированию.`, 2);
        return;
      }
      if (distance >= 3.5) {
        this.showMessage('Подойди к бомбе и нажми E для разминирования.', 2);
        return;
      }
      if (this.playerDefusing) {
        this.playerDefusing = false;
        this.playerDefuseProgress = 0;
        this.showMessage('Разминирование отменено.', 1.5);
      } else {
        this.playerDefusing = true;
        this.playerDefuseProgress = 0;
        this.showMessage('Разминирование начато. Оставайся рядом с бомбой!', MODES.bomb.defuseTime);
      }
      return;
    }
    if (this.bombPlanted) {
      this.showMessage(distance < 3.5 ? 'Бомба уже заложена. Защищай зону!' : 'Подойди к заложенной бомбе.', 2);
      return;
    }
    const nearbySite = this.bombSites.find((site) => distance2D(this.player.position, site.position) < 3.5);
    if (nearbySite) {
      this.bombSite = nearbySite.position;
      this.bombSiteId = nearbySite.id;
      this.plantBomb();
    } else {
      this.showMessage('Подойди к зоне A или B и нажми E.', 2);
    }
  }

  plantBomb() {
    if (this.mode !== 'bomb' || !this.roundActive || this.bombPlanted) return false;
    this.bombPlanted = true;
    this.bombTimer = MODES.bomb.bombTime;
    this.defuseProgress = 0;
    this.enemyPlantTimer = 0;
    this.playerDefusing = false;
    this.playerDefuseProgress = 0;
    this.createBomb();
    if (this.playerIsAttacker) {
      this.showMessage(`Бомба заложена в зоне ${this.bombSiteId}! Защищай ${MODES.bomb.bombTime} секунд.`, 4);
    } else {
      this.showMessage(`Противники заложили бомбу в зоне ${this.bombSiteId}! Разминируй её до взрыва.`, 4);
    }
    return true;
  }

  createBomb() {
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0x303944, roughness: 0.38, metalness: 0.72 });
    const accentMaterial = new THREE.MeshStandardMaterial({ color: 0xf21f18, emissive: 0x8f0905, emissiveIntensity: 0.8, roughness: 0.3, metalness: 0.35 });
    const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x151c25, roughness: 0.42, metalness: 0.65 });
    this.bombMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.62, 20), bodyMaterial);
    this.bombMesh.name = 'medium-bomb';
    this.bombMesh.userData.modelSize = 'medium';

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.12, 20), accentMaterial);
    band.position.y = 0.05;
    this.bombMesh.add(band);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.12, 20), darkMaterial);
    cap.position.y = 0.36;
    this.bombMesh.add(cap);

    const indicator = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2418 }),
    );
    indicator.position.y = 0.46;
    this.bombMesh.add(indicator);

    this.bombMesh.position.copy(this.bombSite).add(new THREE.Vector3(0, 0.4, 0));
    const light = new THREE.PointLight(0xff2418, 1.5, 5);
    light.position.y = 0.48;
    this.bombMesh.add(light);
    this.world.add(this.bombMesh);
  }

  updateMode(dt) {
    if (this.mode !== 'bomb') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) this.timeExpired();
      return;
    }
    this.checkBombElimination();
    if (!this.roundActive) return;
    if (!this.bombPlanted) {
      if (!this.playerIsAttacker) {
        this.enemyPlantTimer = Math.max(0, this.enemyPlantTimer - dt);
        const planter = this.bots.some((bot) => (
          bot.team === this.enemyTeam && !bot.dead && distance2D(bot.group.position, this.bombSite) < 2.4
        ));
        if (this.enemyPlantTimer === 0 && planter) {
          this.plantBomb();
          return;
        }
      }
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) this.timeExpired();
      return;
    }
    this.bombTimer -= dt;
    if (this.bombTimer <= 0) {
      this.finishBombRound(this.playerIsAttacker);
      return;
    }
    if (!this.playerIsAttacker && this.playerDefusing) {
      if (!this.player.alive || distance2D(this.player.position, this.bombSite) >= 3.5) {
        this.playerDefusing = false;
        this.playerDefuseProgress = 0;
        this.showMessage('Разминирование прервано.', 1.5);
      } else {
        this.playerDefuseProgress += dt;
        if (this.playerDefuseProgress >= MODES.bomb.defuseTime) {
          this.finishBombRound(true);
          return;
        }
      }
    }
    const defusing = this.playerIsAttacker && this.bots.some((bot) => (
      !bot.dead && bot.team === this.enemyTeam && distance2D(bot.group.position, this.bombSite) < 2.4
    ));
    if (defusing) {
      this.defuseProgress += dt;
      if (this.defuseProgress >= MODES.bomb.defuseTime) {
        this.finishBombRound(false);
        return;
      }
    } else {
      this.defuseProgress = Math.max(0, this.defuseProgress - dt);
    }
  }

  update(dt) {
    this.updateAim(dt);
    if (!this.roundActive) {
      this.roundTransitionTimer = Math.max(0, this.roundTransitionTimer - dt);
      this.updateCamera();
      this.hudTimer -= dt;
      if (this.hudTimer <= 0) {
        this.emitHud();
        this.hudTimer = 0.1;
      }
      if (this.roundTransitionTimer === 0) this.startNextBombRound();
      return;
    }
    this.inputLock = Math.max(0, this.inputLock - dt);
    this.shotCooldown = Math.max(0, this.shotCooldown - dt);
    this.molotovCooldown = Math.max(0, this.molotovCooldown - dt);
    this.updateRecoil(dt);
    this.messageTimer = Math.max(0, this.messageTimer - dt);
    this.flashTimer = Math.max(0, this.flashTimer - dt);
    this.muzzleFlash.visible = this.flashTimer > 0;
    if (this.inspectActive && !this.reloading && !this.molotovEquipped) {
      this.inspectTimer = Math.min(this.inspectDuration, this.inspectTimer + dt);
    } else if (!this.inspectActive && this.inspectTimer > 0) {
      this.inspectTimer = Math.max(0, this.inspectTimer - dt);
    }
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) this.finishReload();
    }

    this.updateProjectiles(dt);
    this.updateFirePools(dt);
    if (!this.running || !this.roundActive) return;
    this.updatePlayer(dt);
    this.updateBots(dt);
    if (!this.running || !this.roundActive) return;
    this.updateMode(dt);
    if (!this.running || !this.roundActive) return;

    if (!this.player.alive) {
      this.playerRespawnTimer -= dt;
      if (this.playerRespawnTimer <= 0 && this.mode !== 'bomb') this.respawnPlayer();
    }
    for (const bot of this.bots) {
      if (bot.dead) {
        if (bot.deathTimer > 0) {
          bot.deathTimer = Math.max(0, bot.deathTimer - dt);
          if (bot.deathTimer === 0) bot.group.visible = false;
        }
        bot.respawnTimer -= dt;
        // Bomb rounds do not respawn bots: eliminating the whole enemy team
        // must remain a valid round-winning condition.
        if (bot.respawnTimer <= 0 && this.mode !== 'bomb') this.respawnBot(bot);
      }
    }
    if ((this.mouseDown || this.touchFire) && this.inputLock <= 0 && this.player.alive) this.shoot();
    this.updateCamera();
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.emitHud();
      this.hudTimer = 0.1;
    }
  }

  updateMinimap(dt) {
    if (this.destroyed || !this.minimapContext) return;
    this.minimapTimer -= dt;
    if (this.minimapTimer > 0) return;
    this.minimapTimer = 0.08;

    const canvas = this.minimapCanvas;
    const context = this.minimapContext;
    const width = canvas.width;
    const height = canvas.height;
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(width, height) / 2 - 3;
    const scale = (Math.min(width, height) - 24) / (MAP_WORLD_HALF * 2);
    const point = (x, z) => ({ x: centerX + x * scale, y: centerY + z * scale });

    context.clearRect(0, 0, width, height);
    context.save();
    context.beginPath();
    context.arc(centerX, centerY, radius, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = '#0b1a28';
    context.fillRect(0, 0, width, height);

    context.strokeStyle = 'rgba(116, 163, 201, 0.13)';
    context.lineWidth = 1;
    for (let value = -MAP_WORLD_HALF; value <= MAP_WORLD_HALF; value += 10) {
      const vertical = point(value, 0);
      context.beginPath();
      context.moveTo(vertical.x, 0);
      context.lineTo(vertical.x, height);
      context.stroke();
      const horizontal = point(0, value);
      context.beginPath();
      context.moveTo(0, horizontal.y);
      context.lineTo(width, horizontal.y);
      context.stroke();
    }

    const topLeft = point(-MAP_WORLD_HALF, -MAP_WORLD_HALF);
    const bottomRight = point(MAP_WORLD_HALF, MAP_WORLD_HALF);
    context.strokeStyle = 'rgba(151, 205, 235, 0.38)';
    context.strokeRect(topLeft.x, topLeft.y, bottomRight.x - topLeft.x, bottomRight.y - topLeft.y);

    for (const obstacle of this.obstacles) {
      const start = point(obstacle.minX, obstacle.minZ);
      const end = point(obstacle.maxX, obstacle.maxZ);
      context.fillStyle = obstacle.height >= 3 ? 'rgba(164, 187, 204, 0.78)' : 'rgba(190, 157, 111, 0.72)';
      context.fillRect(start.x, start.y, Math.max(1, end.x - start.x), Math.max(1, end.y - start.y));
    }

    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = 'bold 11px Arial, sans-serif';
    for (const site of this.bombSites) {
      const sitePoint = point(site.position.x, site.position.z);
      context.beginPath();
      context.arc(sitePoint.x, sitePoint.y, 9, 0, Math.PI * 2);
      context.fillStyle = site.id === 'A' ? 'rgba(245, 163, 75, 0.92)' : 'rgba(255, 211, 59, 0.92)';
      context.fill();
      context.fillStyle = '#07101d';
      context.fillText(site.id, sitePoint.x, sitePoint.y + 0.5);
    }

    for (const bot of this.bots) {
      if (bot.dead) continue;
      const botPoint = point(bot.group.position.x, bot.group.position.z);
      context.beginPath();
      context.arc(botPoint.x, botPoint.y, 4, 0, Math.PI * 2);
      context.fillStyle = bot.team === 0 ? '#65c9f2' : '#ff7168';
      context.fill();
      context.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      context.lineWidth = 1;
      context.stroke();
    }

    if (this.player.alive) {
      const playerPoint = point(this.player.position.x, this.player.position.z);
      context.save();
      context.translate(playerPoint.x, playerPoint.y);
      context.rotate(-this.player.yaw);
      context.beginPath();
      context.moveTo(0, -10);
      context.lineTo(7, 8);
      context.lineTo(0, 5);
      context.lineTo(-7, 8);
      context.closePath();
      context.fillStyle = this.playerTeam === 0 ? '#8be7ff' : '#ff9a91';
      context.fill();
      context.strokeStyle = '#ffffff';
      context.lineWidth = 1.5;
      context.stroke();
      context.restore();
    }
    context.restore();

    context.beginPath();
    context.arc(centerX, centerY, radius, 0, Math.PI * 2);
    context.strokeStyle = 'rgba(151, 205, 235, 0.7)';
    context.lineWidth = 2;
    context.stroke();
  }

  animate() {
    if (this.destroyed) return;
    const dt = Math.min(this.clock.getDelta(), 0.1);
    if (this.running && !this.paused) this.update(dt);
    if (this.nightSky) {
      this.nightSky.position.x = this.camera.position.x;
      this.nightSky.position.z = this.camera.position.z;
    }
    // Snow, festive lights, fireworks and molotov flames keep animating even
    // while the match is paused.
    this.updateSnowfall(dt);
    this.updateFestiveGarlands(dt);
    this.updateChristmasTree(dt);
    this.updateFireworks(dt);
    this.updateMolotovFlames(dt);
    this.updateMinimap(dt);
    if (!this.destroyed) {
      for (const bot of this.bots) this.updateBotWeapon(bot);
      this.renderer.render(this.scene, this.camera);
    }
    if (!this.destroyed) this.animationFrame = requestAnimationFrame(this.animate);
  }

  showMessage(text, duration = 2) {
    this.message = text;
    this.messageTimer = duration;
    this.emitHud();
  }

  setScoreboardVisible(visible) {
    const next = Boolean(visible);
    if (this.scoreboardVisible === next) return;
    this.scoreboardVisible = next;
    if (next) {
      this.resetAim();
      this.resetInspect();
      this.resetTouchInput();
    }
    this.emitHud();
  }

  getColorScores() {
    return {
      blue: this.playerTeam === 0 ? this.scorePlayer : this.scoreEnemy,
      red: this.playerTeam === 0 ? this.scoreEnemy : this.scorePlayer,
    };
  }

  getScoreboardData() {
    const rows = [{
      name: 'Вы',
      team: this.playerTeam,
      kills: this.kills,
      deaths: this.deaths,
      health: Math.ceil(this.player.health),
      alive: this.player.alive,
      isPlayer: true,
    }, ...this.bots.map((bot) => ({
      name: `Бот ${bot.id}`,
      team: bot.team,
      kills: bot.kills,
      deaths: bot.deaths,
      health: Math.ceil(bot.health),
      alive: !bot.dead,
      isPlayer: false,
    }))];
    return {
      mode: MODES[this.mode].name,
      teamNames: { ...this.teamNames },
      playerTeam: this.playerTeam,
      scorePlayer: this.scorePlayer,
      scoreEnemy: this.scoreEnemy,
      ...this.getColorScores(),
      roundNumber: this.roundNumber,
      totalRounds: this.totalRounds,
      timeLeft: formatTime(this.timeLeft),
      rows,
    };
  }

  getHudData() {
    let objective = '';
    let score = '';
    if (this.mode === 'bomb') {
      const colorScores = this.getColorScores();
      const roundLabel = `Раунд ${this.roundNumber}/${this.totalRounds} · синие ${colorScores.blue}:${colorScores.red} красные`;
      const roleLabel = this.playerIsAttacker ? 'Атака' : 'Защита';
      if (!this.roundActive) {
        objective = `Раунд ${this.roundNumber} завершён. Следующий раунд через ${Math.max(0, Math.ceil(this.roundTransitionTimer))} с.`;
        score = `Синие ${colorScores.blue}:${colorScores.red} Красные`;
      } else if (this.bombPlanted) {
        if (!this.playerIsAttacker && this.playerDefusing) {
          const progress = Math.min(100, Math.floor(this.playerDefuseProgress / MODES.bomb.defuseTime * 100));
          objective = `${roundLabel} · ${roleLabel} · разминирование ${progress}% — оставайся рядом с бомбой.`;
        } else if (!this.playerIsAttacker) {
          objective = `${roundLabel} · ${roleLabel} · зона ${this.bombSiteId}: E — разминирование или убей всех противников.`;
        } else if (this.defuseProgress > 0) {
          const progress = Math.min(100, Math.floor(this.defuseProgress / MODES.bomb.defuseTime * 100));
          objective = `${roundLabel} · ${roleLabel} · противники разминируют бомбу ${progress}%!`;
        } else {
          objective = `${roundLabel} · ${roleLabel} · зона ${this.bombSiteId}: защищи бомбу или убей всех противников.`;
        }
        score = `ВЗРЫВ ${formatTime(this.bombTimer)}`;
      } else if (this.playerIsAttacker) {
        objective = `${roundLabel} · атака: заложи бомбу (E) или убей всех противников.`;
        score = `ЗАКЛАДКА ${formatTime(this.timeLeft)}`;
      } else {
        objective = `${roundLabel} · защита: противники закладывают бомбу; убей всех или разминируй её.`;
        score = `ПОИСК ${formatTime(this.timeLeft)}`;
      }
    } else if (this.mode === 'tdm' || this.mode === 'duel') {
      objective = this.mode === 'duel'
        ? `Один на один с одним ботом. Первый до ${MODES.duel.scoreToWin} убийств побеждает.`
        : `${getTeamName(this.playerTeam, this.teamNames)} — своя команда. ${getTeamName(this.enemyTeam, this.teamNames)} — противники. До 20 очков.`;
      const colorScores = this.getColorScores();
      score = `Синие ${colorScores.blue} : ${colorScores.red} Красные · ${formatTime(this.timeLeft)}`;
    } else {
      objective = 'Каждое убийство даёт следующее оружие.';
      score = `ЭТАП ${this.armsStage + 1} / ${ARMS_SEQUENCE.length}`;
    }
    const matchTime = this.mode === 'bomb' && !this.roundActive
      ? this.roundTransitionTimer
      : this.mode === 'bomb' && this.bombPlanted ? this.bombTimer : this.timeLeft;
    const matchCaption = this.mode === 'bomb'
      ? (this.roundActive ? `РАУНД ${this.roundNumber}/${this.totalRounds}` : 'СЛЕДУЮЩИЙ РАУНД')
      : this.mode === 'arms' ? `ЭТАП ${this.armsStage + 1}/${ARMS_SEQUENCE.length}` : `ДО ${this.mode === 'duel' ? MODES.duel.scoreToWin : 20}`;
    const weapon = WEAPONS[this.currentWeapon];
    const switchableWeaponIds = this.mode === 'arms' ? [] : this.getSwitchableWeaponIds();
    const slotWeaponIds = this.mode === 'arms' ? [] : this.getSlotWeaponIds();
    return {
      mode: `${this.mapName} · ${MODES[this.mode].name}`,
      teamNames: { ...this.teamNames },
      playerTeam: this.playerTeam,
      objective,
      score,
      health: Math.ceil(this.player.health),
      alive: this.player.alive,
      weapon: weapon.shortName,
      currentWeapon: this.currentWeapon,
      weaponSlots: slotWeaponIds.map((weaponId, index) => ({
        id: weaponId,
        slot: index + 1,
        name: WEAPONS[weaponId].shortName,
      })),
      canSwitchWeapon: this.mode !== 'arms' && switchableWeaponIds.length > 1
        && this.roundActive && this.player.alive && !this.paused && !this.scoreboardVisible,
      ammo: this.reloading ? 'ПЕРЕЗАРЯДКА...' : `${this.ammo} / ${this.reserve}`,
      molotovs: this.molotovCount,
      molotovEquipped: this.molotovEquipped,
      message: this.messageTimer > 0 ? this.message : '',
      kills: this.kills,
      deaths: this.deaths,
      scorePlayer: this.scorePlayer,
      scoreEnemy: this.scoreEnemy,
      ...this.getColorScores(),
      matchTime: formatClock(matchTime),
      matchCaption,
      roundNumber: this.roundNumber,
      totalRounds: this.totalRounds,
      roundActive: this.roundActive,
      roundTransitionTimer: this.roundTransitionTimer,
      paused: this.paused,
      scoreboardVisible: this.scoreboardVisible,
      scoreboard: this.scoreboardVisible || this.paused ? this.getScoreboardData() : null,
    };
  }

  emitHud() {
    if (!this.destroyed) this.callbacks.onHud?.(this.getHudData());
  }

  togglePause() {
    if (!this.running) return;
    this.lastPauseToggleAt = performance.now();
    this.setScoreboardVisible(false);
    this.paused = !this.paused;
    this.keys = Object.create(null);
    this.resetTouchInput();
    this.mouseDown = false;
    this.dragging = false;
    this.resetAim();
    if (this.paused) this.resetInspect();
    if (this.paused) this.exitLock();
    else this.requestLock();
    this.callbacks.onPause?.(this.paused);
    this.emitHud();
  }

  requestExit() {
    if (!this.running || this.destroyed) return;
    this.setScoreboardVisible(false);
    this.resetAim();
    this.resetTouchInput();
    this.clearGrenades();
    this.running = false;
    this.exitLock();
    this.callbacks.onExit?.();
  }

  endGame(won, draw = false) {
    if (!this.running) return;
    this.roundActive = false;
    this.setScoreboardVisible(false);
    this.resetAim();
    this.resetTouchInput();
    this.clearGrenades();
    this.running = false;
    this.mouseDown = false;
    this.exitLock();
    this.callbacks.onEnd?.({
      won,
      draw,
      mode: this.mode,
      teamNames: { ...this.teamNames },
      playerTeam: this.playerTeam,
      kills: this.kills,
      deaths: this.deaths,
      scorePlayer: this.scorePlayer,
      scoreEnemy: this.scoreEnemy,
      ...this.getColorScores(),
      roundNumber: this.roundNumber,
      totalRounds: this.totalRounds,
    });
  }

  ensureAudio() {
    if (!this.audioContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      this.audioContext = new AudioContextClass();
      this.shotSoundBuffers?.clear();
      this.masterGain = this.audioContext.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.audioContext.destination);
    }
    if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => {});
    return this.audioContext;
  }

  setVolume(value) {
    this.volume = THREE.MathUtils.clamp(value, 0, 1);
    if (this.masterGain) this.masterGain.gain.value = this.volume;
  }

  playTone(kind, weaponId = null) {
    if (kind === 'player' || kind === 'bot') {
      const shotWeapon = weaponId || (kind === 'player' ? this.currentWeapon : 'pistol');
      if (shotWeapon) {
        this.playShotSound(shotWeapon, kind === 'bot');
        return;
      }
    }
    const context = this.ensureAudio();
    if (!context || !this.masterGain) return;
    const now = context.currentTime;
    let duration = 0.08;
    let startFrequency = 150;
    let endFrequency = 45;
    let volume = 0.18;
    let type = 'sawtooth';
    if (kind === 'hit') {
      duration = 0.05;
      startFrequency = 650;
      endFrequency = 240;
      type = 'square';
    } else if (kind === 'molotov') {
      duration = 0.16;
      startFrequency = 280;
      endFrequency = 120;
      type = 'triangle';
    } else if (kind === 'fire') {
      duration = 0.32;
      startFrequency = 90;
      endFrequency = 55;
      volume = 0.12;
    }
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(startFrequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.masterGain);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  playShotSound(weaponId, isBot = false) {
    const context = this.ensureAudio();
    if (!context || !this.masterGain) return;
    const soundWeapon = SHOT_SOUNDS[weaponId] ? weaponId : 'pistol';
    const profile = SHOT_SOUNDS[soundWeapon];
    const now = context.currentTime;
    const volume = profile.volume * (isBot ? 0.65 : 1);
    const oscillator = context.createOscillator();
    const oscillatorGain = context.createGain();
    oscillator.type = profile.wave;
    oscillator.frequency.setValueAtTime(profile.startFrequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(profile.endFrequency, now + profile.duration);
    oscillatorGain.gain.setValueAtTime(volume, now);
    oscillatorGain.gain.exponentialRampToValueAtTime(0.001, now + profile.duration);
    oscillator.connect(oscillatorGain);
    oscillatorGain.connect(this.masterGain);
    oscillator.start(now);
    oscillator.stop(now + profile.duration + 0.02);

    const sequence = this.shotSoundSequence || 0;
    this.shotSoundSequence = sequence + 1;
    const variation = sequence % 2;
    const sampleRate = context.sampleRate || 44100;
    const bufferCache = this.shotSoundBuffers || (this.shotSoundBuffers = new Map());
    const getBuffer = (layer) => {
      const key = `${soundWeapon}:${layer}:${sampleRate}:${variation}`;
      if (!bufferCache.has(key)) {
        bufferCache.set(key, createShotSoundBuffer(context, profile, soundWeapon, layer, variation));
      }
      return bufferCache.get(key);
    };
    const blast = getBuffer('blast');
    const noiseDuration = blast.duration;
    const noise = context.createBufferSource();
    noise.buffer = blast.buffer;
    const filter = context.createBiquadFilter();
    filter.type = profile.filterType;
    filter.frequency.setValueAtTime(profile.noiseFrequency, now);
    filter.Q.setValueAtTime(profile.filterQ, now);
    const noiseGain = context.createGain();
    noiseGain.gain.setValueAtTime(volume * profile.noiseVolume, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + noiseDuration);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + noiseDuration + 0.02);

    // The unfiltered transient layer keeps the initial crack sharp; the
    // filtered blast supplies weight, and the effects layer adds reflections.
    const effects = getBuffer('effects');
    const effectsSource = context.createBufferSource();
    effectsSource.buffer = effects.buffer;
    const effectsGain = context.createGain();
    effectsGain.gain.setValueAtTime(volume * 0.85, now);
    effectsSource.connect(effectsGain);
    effectsGain.connect(this.masterGain);
    effectsSource.start(now);
    effectsSource.stop(now + effects.duration + 0.02);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.weaponModelRequest += 1;
    this.running = false;
    this.scoreboardVisible = false;
    this.resetAim();
    this.resetTouchInput();
    this.clearGrenades();
    cancelAnimationFrame(this.animationFrame);
    for (const [target, type, handler, options] of this.listeners) {
      target.removeEventListener(type, handler, options);
    }
    this.listeners = [];
    this.exitLock();
    this.scene.traverse((object) => {
      object.geometry?.dispose();
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) disposeMaterial(material);
      }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.shotSoundBuffers?.clear();
    if (this.audioContext) this.audioContext.close().catch(() => {});
  }
}
